// verify-hotel-site — procura e valida o site oficial de um hotel do usuário.
// Custo zero: Nominatim (/lookup e /search), fetch simples do site, RDAP do Registro.br.
// Não usa Overpass no servidor (o Overpass bloqueia o IP do Supabase).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { acharHotel, type RespostaHotel } from "../_shared/buscaHotel.ts";
import { acharLinks } from "../_shared/linksHotel.ts";
import { CHAVE_PUBLICA, CHAVE_SERVIDOR, SITE } from "../_shared/ambiente.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const UA = `AlertaViagem/1.0 (+${SITE})`;
const LIMITE_LEITURAS_DIA = 4;

const DOMINIOS_BLOQUEADOS = [
  "booking.", "expedia.", "hoteis.com", "hotels.com", "decolar.", "trivago.", "tripadvisor.", "agoda.", "kayak.",
  "airbnb.", "google.", "goo.gl", "facebook.", "fb.com", "instagram.", "maxmilhas.", "123milhas.", "zarpo.", "hurb.",
  "despegar.", "submarinoviagens.", "cvc.com", "viajanet.", "skyscanner.", "momondo.", "hostelworld.", "x.com",
  "twitter.", "tiktok.", "youtube.", "linkedin.", "wa.me", "whatsapp.", "linktr.ee",
];

const MOTORES: { nome: string; host: RegExp }[] = [
  { nome: "omnibees", host: /omnibees\.com$/i },
  { nome: "synxis", host: /synxis\.com$/i },
  { nome: "cloudbeds", host: /cloudbeds\.com$/i },
  { nome: "mews", host: /(mews\.com|mews\.li)$/i },
  { nome: "silbeck", host: /silbeck\.com\.br$/i },
  { nome: "hbook", host: /hbook\.(hsystem\.)?com\.br$|hbook\.com\.br$/i },
  { nome: "letsbook", host: /letsbook\.com\.br$/i },
  { nome: "bookassist", host: /bookassist\.(org|com)$/i },
  { nome: "d-edge", host: /(d-edge\.com|availpro\.com|reservit\.com)$/i },
  { nome: "siteminder", host: /(direct-book\.com|siteminder\.com|thebookingbutton\.com)$/i },
  { nome: "travelclick", host: /(travelclick\.com|ihotelier\.com)$/i },
];

type Status = "confirmado" | "provavel" | "nao_confirmado" | "nao_encontrado";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ---------- texto ----------

const STOP = new Set(["hotel", "hoteis", "pousada", "resort", "inn", "the", "de", "do", "da", "dos", "das", "e", "and", "&", "by", "spa", "hostel", "flat", "suites", "apart"]);

export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function tokens(s: string): string[] {
  const t = normalizar(s).split(" ").filter(Boolean);
  const sig = t.filter((x) => !STOP.has(x) && x.length > 1);
  return sig.length ? sig : t;
}

/** true se ≥ 60% das palavras significativas do nome aparecem no texto. */
export function contemNome(texto: string, nome: string): boolean {
  const alvo = tokens(nome);
  if (!alvo.length) return false;
  const base = " " + normalizar(texto) + " ";
  const achados = alvo.filter((t) => base.includes(` ${t} `)).length;
  return achados / alvo.length >= 0.6;
}

function decodificarEntidades(s: string): string {
  return s
    .replace(/&amp;/gi, "&")
    .replace(/&#38;/g, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function textoVisivel(html: string): string {
  return decodificarEntidades(
    html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "),
  ).replace(/\s+/g, " ");
}

function hostDe(u: string): string | null {
  try {
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Domínio registrável aproximado (trata .com.br, .net.br etc.). */
export function dominioRaiz(host: string): string {
  const p = host.split(".");
  if (p.length >= 3 && p[p.length - 1].length === 2 && ["com", "net", "org", "tur", "art", "blog", "eco", "srv"].includes(p[p.length - 2])) {
    return p.slice(-3).join(".");
  }
  return p.slice(-2).join(".");
}

function normalizarUrl(u?: string | null): string | null {
  if (!u) return null;
  const s = u.trim().split(";")[0].trim();
  if (!s) return null;
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).toString();
  } catch {
    return null;
  }
}

// ---------- motor de reservas ----------

export function detectarMotor(htmlBruto: string): { engine: string; id: string | null } | null {
  const html = decodificarEntidades(htmlBruto);
  const urls = html.match(/https?:\/\/[^\s"'<>()\\]+/gi) || [];
  for (const raw of urls) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      continue;
    }
    const host = u.hostname.toLowerCase();
    const m = MOTORES.find((x) => x.host.test(host));
    if (!m) continue;
    const q = new Map<string, string>();
    u.searchParams.forEach((v, k) => q.set(k.toLowerCase(), v));
    const seg = u.pathname.split("/").filter(Boolean);
    let id: string | null = null;
    switch (m.nome) {
      case "synxis": {
        const hotel = q.get("hotel");
        const chain = q.get("chain");
        id = hotel ? (chain ? `${hotel}:${chain}` : hotel) : null;
        break;
      }
      case "omnibees":
        id = q.get("q") || q.get("hotel_id") || q.get("hotelid") || null;
        break;
      case "cloudbeds": {
        const i = seg.indexOf("reservation");
        id = i >= 0 ? seg[i + 1] || null : seg[0] || null;
        break;
      }
      case "mews": {
        const i = seg.indexOf("distributor");
        id = i >= 0 ? seg[i + 1] || null : seg[0] || null;
        break;
      }
      case "travelclick":
        id = seg.find((s) => /^\d+$/.test(s)) || null;
        break;
      default:
        id = q.get("hotel") || q.get("id") || q.get("q") || null;
    }
    return { engine: m.nome, id };
  }
  return null;
}

// ---------- robots.txt ----------

async function permitidoPorRobots(url: string): Promise<boolean> {
  try {
    const u = new URL(url);
    const r = await fetch(`${u.origin}/robots.txt`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return true; // sem robots.txt = permitido
    const linhas = (await r.text()).split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim());
    let aplica = false;
    let emGrupoUA = false;
    const regras: { allow: boolean; path: string }[] = [];
    for (const l of linhas) {
      const [k, ...rest] = l.split(":");
      const chave = (k || "").trim().toLowerCase();
      const valor = rest.join(":").trim();
      if (chave === "user-agent") {
        if (!emGrupoUA) aplica = false;
        emGrupoUA = true;
        if (valor === "*" || valor.toLowerCase().includes("alertaviagem")) aplica = true;
      } else if (chave === "allow" || chave === "disallow") {
        emGrupoUA = false;
        if (aplica && valor) regras.push({ allow: chave === "allow", path: valor.replace(/\*$/, "") });
      }
    }
    const caminho = u.pathname + u.search;
    let melhor: { allow: boolean; path: string } | null = null;
    for (const r2 of regras) {
      if (caminho.startsWith(r2.path) && (!melhor || r2.path.length > melhor.path.length)) melhor = r2;
    }
    return !melhor || melhor.allow;
  } catch {
    return true;
  }
}

// ---------- limite de leituras ----------

function hojeSP(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

async function reservarLeitura(admin: SupabaseClient, hotelId: string): Promise<string | null> {
  const day = hojeSP();
  const { data } = await admin.from("hotel_fetch_log").select("*").eq("hotel_id", hotelId).eq("day", day).maybeSingle();
  if (data?.blocked_until && new Date(data.blocked_until) > new Date()) return `site bloqueou leituras (${data.block_reason || "403/429"})`;
  if ((data?.count ?? 0) >= LIMITE_LEITURAS_DIA) return `limite de ${LIMITE_LEITURAS_DIA} leituras por dia atingido`;
  await admin.from("hotel_fetch_log").upsert(
    { hotel_id: hotelId, day, count: (data?.count ?? 0) + 1, blocked_until: data?.blocked_until ?? null, block_reason: data?.block_reason ?? null },
    { onConflict: "hotel_id,day" },
  );
  return null;
}

async function marcarBloqueio(admin: SupabaseClient, hotelId: string, status: number) {
  const day = hojeSP();
  const { data } = await admin.from("hotel_fetch_log").select("count").eq("hotel_id", hotelId).eq("day", day).maybeSingle();
  await admin.from("hotel_fetch_log").upsert(
    { hotel_id: hotelId, day, count: data?.count ?? LIMITE_LEITURAS_DIA, blocked_until: new Date(Date.now() + 24 * 3600e3).toISOString(), block_reason: `HTTP ${status}` },
    { onConflict: "hotel_id,day" },
  );
}

interface Pagina {
  url: string;
  status: number;
  html: string;
}

async function lerPagina(admin: SupabaseClient, hotelId: string, url: string, erros: string[]): Promise<Pagina | null> {
  if (!(await permitidoPorRobots(url))) {
    erros.push(`robots.txt não permite ler ${url}`);
    return null;
  }
  const motivo = await reservarLeitura(admin, hotelId);
  if (motivo) {
    erros.push(motivo);
    return null;
  }
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "pt-BR,pt;q=0.9" },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    if (r.status === 403 || r.status === 429) {
      await marcarBloqueio(admin, hotelId, r.status);
      erros.push(`o site respondeu ${r.status} (leituras pausadas por 24h)`);
      return null;
    }
    const tipo = r.headers.get("content-type") || "";
    const html = tipo.includes("html") || tipo === "" ? (await r.text()).slice(0, 1_500_000) : "";
    return { url: r.url || url, status: r.status, html };
  } catch (e) {
    erros.push(`falha ao abrir ${url}: ${(e as Error).message}`);
    return null;
  }
}

// ---------- Nominatim ----------

async function nominatim(path: string): Promise<any[]> {
  const r = await fetch(`https://nominatim.openstreetmap.org${path}`, {
    headers: { "User-Agent": UA, Referer: `${SITE}/`, "Accept-Language": "pt-BR" },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  return await r.json();
}

function siteDasTags(t?: Record<string, string> | null): string | null {
  if (!t) return null;
  return normalizarUrl(t["website"] || t["contact:website"] || t["url"] || null);
}

// ---------- RDAP ----------

async function titularRdap(dominio: string): Promise<string | null> {
  try {
    const r = await fetch(`https://rdap.registro.br/domain/${dominio}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    for (const ent of j.entities || []) {
      if (!(ent.roles || []).includes("registrant")) continue;
      const vcard = ent.vcardArray?.[1] || [];
      const fn = vcard.find((v: unknown[]) => v[0] === "fn");
      if (fn?.[3]) return String(fn[3]);
    }
    return null;
  } catch {
    return null;
  }
}

// ---------- validação ----------

interface Resultado {
  status: Status;
  motivo: string;
  urlFinal: string;
  engine: string | null;
  engineId: string | null;
}

async function validar(admin: SupabaseClient, hotel: any, url: string, dominioOsm: string | null): Promise<Resultado> {
  const host = hostDe(url) || "";
  const fortes: string[] = [];
  const fracos: string[] = [];
  const obs: string[] = [];

  if (DOMINIOS_BLOQUEADOS.some((d) => host.includes(d))) {
    return {
      status: "nao_confirmado",
      motivo: `• ${host} é agência, comparador ou rede social — não é o site do próprio hotel.`,
      urlFinal: url,
      engine: null,
      engineId: null,
    };
  }

  if (dominioOsm && dominioRaiz(dominioOsm) === dominioRaiz(host)) fortes.push(`domínio igual ao cadastrado no OpenStreetMap (${dominioOsm})`);

  let pag = await lerPagina(admin, hotel.id, url, obs);
  if (pag && (pag.status !== 200 || !pag.html)) {
    const raiz = new URL(url).origin + "/";
    if (raiz !== url) {
      const r2 = await lerPagina(admin, hotel.id, raiz, obs);
      if (r2 && r2.html && (r2.status === 200 || !pag.html)) pag = r2;
    }
  }

  let engine: string | null = null;
  let engineId: string | null = null;

  if (pag?.html) {
    const html = pag.html;
    const titulo = decodificarEntidades(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
    const og = decodificarEntidades(html.match(/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']+)/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:site_name/i)?.[1] || "");
    const ld: any[] = [];
    for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const j = JSON.parse(m[1].trim());
        const lista = Array.isArray(j) ? j : j["@graph"] ? j["@graph"] : [j];
        ld.push(...lista);
      } catch { /* JSON-LD inválido: ignora */ }
    }
    const ldHotel = ld.find((x) => {
      const t = ([] as string[]).concat(x?.["@type"] || []).join(" ");
      return /Hotel|LodgingBusiness|Resort|BedAndBreakfast|Hostel|Motel/i.test(t);
    });

    if (contemNome(`${titulo} ${og}`, hotel.name)) fortes.push(`nome do hotel no título/nome do site ("${(og || titulo).slice(0, 80)}")`);
    if (ldHotel) {
      const nomeLd = String(ldHotel.name || "");
      if (nomeLd && contemNome(nomeLd, hotel.name)) fortes.push(`dados estruturados de hotel com o mesmo nome ("${nomeLd.slice(0, 60)}")`);
      else fracos.push("página declara ser um hotel (JSON-LD)");
    }
    const texto = textoVisivel(html);
    const cidade = hotel.city ? normalizar(hotel.city) : "";
    if (cidade && normalizar(texto).includes(cidade)) fracos.push(`cidade (${hotel.city}) citada na página`);
    else if (hotel.address) {
      const rua = String(hotel.address).split(/[–,]/)[0];
      if (rua && rua.length > 5 && normalizar(texto).includes(normalizar(rua))) fracos.push("endereço citado na página");
    }
    const motor = detectarMotor(html);
    if (motor) {
      engine = motor.engine;
      engineId = motor.id;
      fortes.push(`link para motor de reservas próprio (${motor.engine}${motor.id ? ` ${motor.id}` : ""})`);
    }
  } else {
    obs.push("não foi possível ler a página");
  }

  if (host.endsWith(".br")) {
    const titular = await titularRdap(dominioRaiz(host));
    if (titular && contemNome(titular, hotel.name)) fracos.push(`titular do domínio no Registro.br: ${titular}`);
    else if (titular) obs.push(`titular do domínio: ${titular} (não bate com o nome; sinal fraco)`);
    else obs.push("Registro.br não informou o titular (não reprova)");
  }

  const status: Status = fortes.length >= 2 ? "confirmado" : fortes.length === 1 || fracos.length >= 2 ? "provavel" : "nao_confirmado";
  const linhas = [
    ...fortes.map((s) => `✔ ${s}`),
    ...fracos.map((s) => `• ${s}`),
    ...obs.map((s) => `– ${s}`),
  ];
  return { status, motivo: linhas.join("\n") || "Nenhum sinal encontrado.", urlFinal: pag?.url && pag.status === 200 ? pag.url : url, engine, engineId };
}

// ---------- handler ----------

/** Hotel pelo nome digitado (ver _shared/buscaHotel.ts). Só com login e dentro da cota própria (serpapi_hotel_reserve). */
const cacheNomes = new Map<string, RespostaHotel>();
async function hoteisPeloNome(admin: SupabaseClient, termo: string): Promise<RespostaHotel> {
  const ck = normalizar(termo), guardado = cacheNomes.get(ck);
  if (guardado) return guardado;
  const r = await acharHotel(termo, {
    serp: Deno.env.get("SERPAPI_KEY"), gemini: Deno.env.get("GEMINI_API_KEY"), anotar: (t) => console.log("buscar_hotel:", t),
    vaga: async () => { const { data, error } = await admin.rpc("serpapi_hotel_reserve"); return error || !data?.allowed ? data?.reason ?? "indisponivel" : null; },
  });
  if (r.motivo) console.log("buscar_hotel:", r.motivo);
  if (r.hoteis.length && !r.motivo) { if (cacheNomes.size > 200) cacheNomes.clear(); cacheNomes.set(ck, r); }
  return r;
}

/** Completa o cadastro sozinho: link da Booking e site oficial (validado por validar()). Uma vez por hotel; nunca troca o que a pessoa pôs. */
// deno-lint-ignore no-explicit-any
async function completarHotel(admin: SupabaseClient, hotel: any) {
  const la = hotel.links_auto ?? {};
  const temBooking = /\/hotel\/[a-z]{2}\//i.test(hotel.booking_url ?? "");
  if (la.status || (temBooking && hotel.official_url)) return { pulado: true };
  const r = await acharLinks(hotel.name, hotel.city, {
    serp: Deno.env.get("SERPAPI_KEY"),
    vaga: async () => { const { data, error } = await admin.rpc("serpapi_hotel_reserve"); return error || !data?.allowed ? data?.reason ?? "indisponivel" : null; },
  });
  if (r.motivo) { console.log("completar:", r.motivo); return { motivo: r.motivo }; } // sem marcar: tenta de novo outro dia
  const agora = new Date().toISOString(), booking = temBooking ? null : r.booking;
  // O link curto que a pessoa colou fica guardado em "antes": "Não é este hotel" devolve.
  await admin.from("hotels").update({
    ...(booking ? { booking_url: booking.url, booking_name: booking.nome, booking_status: null } : {}),
    links_auto: { status: booking ? "auto" : "nao_encontrado", conferido_em: agora, booking: booking ? { ...booking, auto: true, antes: hotel.booking_url ?? null } : null },
  }).eq("id", hotel.id);
  let site: string | null = null;
  for (const url of hotel.official_url ? [] : r.sites) {
    const v = await validar(admin, hotel, url, null);
    if (v.status !== "confirmado" && v.status !== "provavel") continue;
    await admin.from("hotels").update({ official_url: v.urlFinal, official_status: v.status, official_reason: v.motivo, official_checked_at: agora, official_source: "robo", booking_engine: v.engine, booking_engine_id: v.engineId }).eq("id", hotel.id);
    site = v.urlFinal;
    break;
  }
  return { booking: booking?.url ?? null, site };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const authHeader = req.headers.get("Authorization") || "";
    const userClient = createClient(SUPABASE_URL, CHAVE_PUBLICA, { global: { headers: { Authorization: authHeader } } });
    const { data: u } = await userClient.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
    if (!u?.user) return json({ error: "Faça login." }, 401);
    const admin = createClient(SUPABASE_URL, CHAVE_SERVIDOR);

    if (body.buscar_hotel) return json(await hoteisPeloNome(admin, String(body.buscar_hotel)));

    const hotelId = String(body.hotel_id || "");
    if (!hotelId) return json({ error: "hotel_id obrigatório" }, 400);
    const { data: hotel } = await admin.from("hotels").select("*").eq("id", hotelId).eq("user_id", u.user.id).maybeSingle();
    if (!hotel) return json({ error: "Hotel não encontrado." }, 404);

    if (body.completar) return json(await completarHotel(admin, hotel));

    const urlInformada = normalizarUrl(body.url);
    let url = urlInformada;
    let fonte: "usuario" | "osm" | "robo" = hotel.official_source || "usuario";
    if (urlInformada && urlInformada !== normalizarUrl(hotel.official_url)) fonte = "usuario";

    // Domínio do OSM (para comparar) — só /lookup, sem Overpass.
    let siteOsm: string | null = null;
    if (hotel.osm_id && hotel.osm_type) {
      try {
        const prefixo = hotel.osm_type === "node" ? "N" : hotel.osm_type === "way" ? "W" : "R";
        const r = await nominatim(`/lookup?osm_ids=${prefixo}${hotel.osm_id}&format=jsonv2&extratags=1`);
        siteOsm = siteDasTags(r?.[0]?.extratags);
      } catch { /* segue sem OSM */ }
    }

    if (!url) {
      // Robô procura: 1º /lookup, 2º /search nome+cidade.
      url = siteOsm;
      if (url) fonte = "osm";
      if (!url) {
        try {
          await new Promise((r) => setTimeout(r, 1100)); // 1 req/s no Nominatim
          const q = [hotel.name, hotel.city].filter(Boolean).join(" ");
          const r = await nominatim(`/search?q=${encodeURIComponent(q)}&format=jsonv2&extratags=1&limit=5`);
          const achado = r.find((x: any) => siteDasTags(x.extratags) && contemNome(x.name || x.display_name || "", hotel.name));
          url = achado ? siteDasTags(achado.extratags) : null;
          if (url) fonte = "robo";
        } catch { /* nada */ }
      }
      if (!url) {
        const motivo = "O robô não encontrou o site oficial no OpenStreetMap. Informe o site em 'Editar site'.";
        await admin.from("hotels").update({ official_status: "nao_encontrado", official_reason: motivo, official_checked_at: new Date().toISOString() }).eq("id", hotel.id);
        return json({ official_status: "nao_encontrado", official_reason: motivo });
      }
    }

    const res = await validar(admin, hotel, url, siteOsm ? hostDe(siteOsm) : null);
    const update = {
      official_url: res.urlFinal,
      official_status: res.status,
      official_reason: res.motivo,
      official_checked_at: new Date().toISOString(),
      official_source: fonte,
      booking_engine: res.engine ?? hotel.booking_engine ?? null,
      booking_engine_id: res.engineId ?? hotel.booking_engine_id ?? null,
    };
    await admin.from("hotels").update(update).eq("id", hotel.id);
    return json(update);
  } catch (e) {
    return json({ error: (e as Error).message || "erro" }, 500);
  }
});
