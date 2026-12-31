// check-hotel-prices — busca e monitoramento de preços de hotel (fases 3, 5 e 6).
// Fontes (custo zero): (A) site oficial / motor de reservas por fetch simples,
// (B) Xotelo /api/rates gratuito (sem RapidAPI) e, sem tarifa nela, Google Hotéis por Bright Data/HasData, (C) links de busca externa.
// Modos: {preview} = BUSCAR AGORA; {alert_id} = atualizar 1 alerta; sem body = cron
// (só roda se app_settings.hoteis_liberado = true). Avisos por CallMeBot (WhatsApp) e Brevo (e-mail).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_PUBLICA, CHAVE_SERVIDOR, SITE } from "../_shared/ambiente.ts";
import { lerDesligados } from "../_shared/buscadores.ts";
import { enviarWhatsApp } from "../_shared/whatsapp.ts";
import { montarAviso, datasCurtas } from "../_shared/avisoPuro.ts";
import { avisarNoCelular } from "../_shared/push.ts";
import { cabeNoGoogle, criarFontesHotel, ORDEM_HOTEL, type Tarifa } from "../_shared/precoHotel.ts";
import { ehBooking, idBooking, linkBooking } from "../_shared/linkHotel.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const UA = `AlertaViagem/1.0 (+${SITE})`;
const LIMITE_LEITURAS_DIA = 4;
const NAO_INFORMADO = "não informado pela fonte";

type Tipo = "oficial" | "ota_api" | "busca_externa";

export interface Oferta {
  source: string;
  tipo: Tipo;
  price_total: number | null;
  price_night: number | null;
  currency: string;
  url: string | null;
  promo_text: string | null;
  checked_at: string;
  check_in: string;
  check_out: string;
  pensao: string;
  estacionamento: string;
  cancelamento: string;
}

export interface Pedido {
  check_in: string; // AAAA-MM-DD
  check_out: string;
  adults: number;
  children_ages: number[];
  rooms: number;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ---------- datas ----------

export function noites(ci: string, co: string): number {
  return Math.round((Date.parse(`${co}T12:00:00Z`) - Date.parse(`${ci}T12:00:00Z`)) / 86400000);
}

function partes(d: string) {
  const [a, m, dia] = d.split("-");
  return { a, m, dia };
}

// ---------- (A) link profundo do motor de reservas ----------

export function linkMotor(engine: string | null, engineId: string | null, site: string | null, p: Pedido): string | null {
  const ci = partes(p.check_in);
  const co = partes(p.check_out);
  const nCh = p.children_ages.length;
  if (engine && engineId) {
    switch (engine) {
      case "omnibees":
        return `https://book.omnibees.com/hotelresults?q=${encodeURIComponent(engineId)}&NRooms=${p.rooms}&ad=${p.adults}&ch=${nCh}` +
          `&ag=${p.children_ages.join(";")}&CheckIn=${ci.dia}${ci.m}${ci.a}&CheckOut=${co.dia}${co.m}${co.a}`;
      case "synxis": {
        const [hotel, chain] = engineId.split(":");
        return `https://be.synxis.com/?hotel=${hotel}${chain ? `&chain=${chain}` : ""}&arrive=${ci.m}/${ci.dia}/${ci.a}` +
          `&depart=${co.m}/${co.dia}/${co.a}&adult=${p.adults}&child=${nCh}&rooms=${p.rooms}`;
      }
      case "cloudbeds":
        return `https://hotels.cloudbeds.com/reservation/${engineId}?checkin=${p.check_in}&checkout=${p.check_out}#adults=${p.adults}&kids=${nCh}`;
      case "mews":
        return `https://app.mews.com/distributor/${engineId}?mewsStart=${p.check_in}&mewsEnd=${p.check_out}&mewsAdultCount=${p.adults}&mewsChildCount=${nCh}`;
    }
  }
  return site;
}

// ---------- (C) links de busca externa ----------

export function linksExternos(nome: string, cidade: string | null, p: Pedido, bookingUrl: string | null = null): { source: string; url: string }[] {
  const q = encodeURIComponent([nome, cidade].filter(Boolean).join(" "));
  return [
    {
      source: "Google Hotels",
      url: `https://www.google.com/travel/search?q=${q}&checkin=${p.check_in}&checkout=${p.check_out}&adults=${p.adults}&hl=pt-BR&gl=br&curr=BRL`,
    },
    {
      source: "Booking.com",
      url: linkBooking({ name: nome, city: cidade, booking_url: bookingUrl }, p),
    },
    { source: "Decolar", url: `https://www.google.com/search?q=${q}+site%3Adecolar.com` },
    { source: "Trivago", url: `https://www.trivago.com.br/pt-BR/srl?search=${q}` },
  ];
}

// ---------- limite de leituras + robots ----------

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

const robotsCache = new Map<string, { allow: boolean; path: string }[]>();

async function permitidoPorRobots(url: string): Promise<boolean> {
  try {
    const u = new URL(url);
    let regras = robotsCache.get(u.origin);
    if (!regras) {
      regras = [];
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
      if (r.ok) {
        let aplica = false;
        let emGrupoUA = false;
        for (const bruta of (await r.text()).split(/\r?\n/)) {
          const l = bruta.replace(/#.*/, "").trim();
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
      }
      robotsCache.set(u.origin, regras);
    }
    const caminho = u.pathname + u.search;
    let melhor: { allow: boolean; path: string } | null = null;
    for (const r2 of regras) if (caminho.startsWith(r2.path) && (!melhor || r2.path.length > melhor.path.length)) melhor = r2;
    return !melhor || melhor.allow;
  } catch {
    return true;
  }
}

async function lerHtml(admin: SupabaseClient, hotelId: string, url: string, erros: string[]): Promise<string | null> {
  if (!(await permitidoPorRobots(url))) {
    erros.push(`robots.txt não permite ler ${new URL(url).pathname}`);
    return null;
  }
  const motivo = await reservarLeitura(admin, hotelId);
  if (motivo) {
    erros.push(motivo);
    return null;
  }
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "pt-BR,pt;q=0.9" },
    redirect: "follow",
    signal: AbortSignal.timeout(10000),
  });
  if (r.status === 403 || r.status === 429) {
    await marcarBloqueio(admin, hotelId, r.status);
    erros.push(`o site respondeu ${r.status} (leituras pausadas por 24h)`);
    return null;
  }
  if (!r.ok) {
    erros.push(`o site respondeu ${r.status}`);
    return null;
  }
  return (await r.text()).slice(0, 1_500_000);
}

// ---------- extração de promoções ----------

function textoVisivel(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ");
}

export function extrairPromocoes(html: string): string[] {
  const texto = textoVisivel(html);
  const padroes = [
    /[^.!?|]{0,80}\b\d{1,2}\s?%\s?(?:de\s)?(?:off|desconto)[^.!?|]{0,80}/gi,
    /[^.!?|]{0,60}a partir de\s*R\$\s?[\d.]+(?:,\d{2})?[^.!?|]{0,60}/gi,
    /[^.!?|]{0,60}black\s?(?:friday|week)[^.!?|]{0,80}/gi,
    /[^.!?|]{0,60}(?:válid[oa]|valid[oa]) (?:até|de)[^.!?|]{0,60}/gi,
  ];
  const achados = new Set<string>();
  for (const re of padroes) {
    for (const m of texto.matchAll(re)) {
      const s = m[0].trim().replace(/\s+/g, " ").slice(0, 160);
      if (s.length > 10) achados.add(s);
      if (achados.size >= 4) break;
    }
  }
  const lista = [...achados];
  // remove trechos repetidos (um contido no outro)
  return lista.filter((a, i) => !lista.some((b, j) => j !== i && b.length > a.length && b.includes(a))).slice(0, 4);
}

export function linksPromocao(html: string, base: string): string[] {
  const host = new URL(base).hostname;
  const out = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].replace(/&amp;/gi, "&");
    const texto = m[2].replace(/<[^>]+>/g, " ");
    if (!/promo|oferta|pacote|desconto|black/i.test(href + " " + texto)) continue;
    try {
      const u = new URL(href, base);
      if (u.hostname === host && u.toString() !== base) out.add(u.toString());
    } catch { /* ignora */ }
    if (out.size >= 2) break;
  }
  return [...out];
}

// ---------- (B) Xotelo ----------

export async function xotelo(key: string, p: Pedido): Promise<{ code: string; name: string; rate: number }[]> {
  const url = `https://data.xotelo.com/api/rates?hotel_key=${encodeURIComponent(key)}&chk_in=${p.check_in}&chk_out=${p.check_out}` +
    `&currency=BRL&adults=${p.adults}&rooms=${p.rooms}` + (p.children_ages.length ? `&age_of_children=${p.children_ages.join(",")}` : "");
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Xotelo respondeu ${r.status}`);
  const j = await r.json();
  if (j?.error) throw new Error(typeof j.error === "string" ? j.error : JSON.stringify(j.error));
  const rates = j?.result?.rates ?? j?.rates ?? [];
  return rates
    .filter((x: any) => typeof x?.rate === "number" && x.rate > 0)
    .map((x: any) => ({ code: String(x.code || x.name), name: String(x.name || x.code), rate: x.rate }));
}

// ---------- (B2) Google Hotéis por fontes gratuitas, só quando a Xotelo não tem tarifa ----------

let desligados = new Set<string>(); // buscadores desligados na Gerência (lidos a cada chamada)
const google = criarFontesHotel({ brightdata: Deno.env.get("BRIGHTDATA_API_KEY"), zona: Deno.env.get("BRIGHTDATA_ZONE"), hasdata: Deno.env.get("HASDATA_API_KEY") });
async function precoGoogle(admin: SupabaseClient, hotel: any, p: Pedido): Promise<{ tarifas: Tarifa[]; erro: string | null }> {
  let erro: string | null = null;
  if (!cabeNoGoogle(p)) return { tarifas: [], erro };
  for (const f of ORDEM_HOTEL) {
    if (!google.ligada(f) || desligados.has(`${f}_hotel`)) continue;
    // Conta antes de chamar; sem resposta do banco, não chama (nunca passa da cota grátis).
    const { data, error } = await admin.rpc("fonte_voo_reserve", { p_fonte: `${f}_hotel` });
    if (error || !data?.allowed) continue;
    const r = await google.consultar(f, hotel.name, hotel.city ?? null, p);
    if (r.bloqueio) await admin.rpc("fonte_voo_reserve", { p_fonte: `${f}_hotel`, p_bloqueio: r.bloqueio });
    if (r.tarifas.length) return { tarifas: r.tarifas, erro: null };
    erro = r.erro ?? `sem tarifas para ${p.check_in} → ${p.check_out}`;
  }
  return { tarifas: [], erro };
}

// ---------- combinações de datas (flexíveis) ----------

function addDias(d: string, n: number): string {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

/** Até 6 combinações check-in/noites dentro do intervalo, sem misturar períodos. */
export function combinacoes(de: string, ate: string, nMin: number, nMax: number, fimDeSemana = false, max = 6): { check_in: string; check_out: string }[] {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (ate < hoje) return [];
  const dias: string[] = [];
  for (let d = de < addDias(hoje, -400) ? hoje : de; d <= ate && dias.length < 800; d = addDias(d, 1)) dias.push(d);
  const noitesLista = [...new Set([nMin, Math.round((nMin + nMax) / 2), nMax])].filter((n) => n >= 1 && n <= 60);
  let candidatos = dias;
  if (fimDeSemana) {
    const fds = dias.filter((d) => [5, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()));
    if (fds.length) candidatos = fds;
  }
  const porNoite = Math.max(1, Math.ceil(max / noitesLista.length));
  const passo = Math.max(1, Math.floor(candidatos.length / porNoite));
  // As datas testadas contam do início do período, não de hoje: assim são as mesmas todo dia e os preços se comparam.
  let escolhidos = candidatos.filter((_, i) => i % passo === 0).slice(0, porNoite).filter((d) => d >= hoje);
  if (!escolhidos.length) escolhidos = candidatos.filter((d) => d >= hoje).slice(0, 1);
  const out: { check_in: string; check_out: string }[] = [];
  for (const ci of escolhidos) for (const n of noitesLista) if (out.length < max) out.push({ check_in: ci, check_out: addDias(ci, n) });
  return out;
}

// ---------- busca completa ----------

const FREQ_MS: Record<string, number> = { "6h": 6 * 3600e3, "12h": 12 * 3600e3, "24h": 24 * 3600e3 };

interface Base { adults: number; children_ages: number[]; rooms: number }

/** Lê o site oficial UMA vez (promoções independem da data) e consulta o Xotelo para cada combinação de datas. */
export async function buscar(admin: SupabaseClient, hotel: any, datas: { check_in: string; check_out: string }[], base: Base) {
  const agora = new Date().toISOString();
  const ofertas: Oferta[] = [];
  const fontes: string[] = [];
  const erros: { fonte: string; erro: string }[] = [];
  const meta = (p: Pedido) => ({ currency: "BRL", checked_at: agora, check_in: p.check_in, check_out: p.check_out, pensao: NAO_INFORMADO, estacionamento: NAO_INFORMADO, cancelamento: NAO_INFORMADO });
  const pedidos: Pedido[] = datas.map((d) => ({ ...d, ...base }));

  // (B) Backup Xotelo — para cada combinação (fonte principal de preço)
  if (hotel.tripadvisor_key && !desligados.has("xotelo")) {
    fontes.push("Xotelo (OTAs)");
    const [g, d] = String(hotel.tripadvisor_key).split("-");
    for (const p of pedidos) {
      try {
        const rates = await xotelo(hotel.tripadvisor_key, p);
        if (!rates.length) erros.push({ fonte: "Xotelo", erro: `sem tarifas para ${p.check_in} → ${p.check_out}` });
        const n = noites(p.check_in, p.check_out);
        for (const r of rates) {
          ofertas.push({ ...meta(p), source: r.name, tipo: "ota_api", price_night: r.rate, price_total: Math.round(r.rate * n * 100) / 100, url: ehBooking(r.name) ? linkBooking(hotel, p) : `https://www.tripadvisor.com.br/Hotel_Review-${g}-${d}`, promo_text: null });
        }
      } catch (e) {
        erros.push({ fonte: "Xotelo", erro: (e as Error).message });
      }
    }
  }

  // (B2) Datas que ficaram sem preço: Google Hotéis, até 3 por verificação para poupar a cota.
  const semPreco = pedidos.filter((p) => !ofertas.some((o) => o.check_in === p.check_in && o.check_out === p.check_out)).slice(0, 3);
  if (semPreco.length && ORDEM_HOTEL.some((f) => google.ligada(f))) {
    fontes.push("Google Hotéis");
    await Promise.all(semPreco.map(async (p) => {
      const r = await precoGoogle(admin, hotel, p);
      const nota = p.children_ages.length ? "Google Hotéis, crianças como adultos" : "Google Hotéis";
      for (const t of r.tarifas) ofertas.push({ ...meta(p), source: `${t.site} (${nota})`, tipo: "ota_api", price_night: t.diaria, price_total: t.total,
        url: ehBooking(t.site) ? linkBooking(hotel, p, idBooking(t.url)) : t.url ?? linksExternos(hotel.name, hotel.city, p)[0]?.url ?? null, promo_text: null });
      if (!r.tarifas.length && r.erro) erros.push({ fonte: "Google Hotéis", erro: r.erro });
    }));
  }

  // Combinação de referência: a mais barata encontrada, senão a primeira.
  const maisBarata = ofertas.filter((o) => o.price_total !== null).sort((a, b) => a.price_total! - b.price_total!)[0];
  const ref: Pedido = maisBarata ? pedidos.find((p) => p.check_in === maisBarata.check_in && p.check_out === maisBarata.check_out) || pedidos[0] : pedidos[0];

  // (A) Site oficial
  let promo: string | null = null;
  if (hotel.official_url) {
    fontes.push("Site oficial");
    const errosOf: string[] = [];
    const promos: string[] = [];
    try {
      const home = await lerHtml(admin, hotel.id, hotel.official_url, errosOf);
      if (home) {
        promos.push(...extrairPromocoes(home));
        for (const link of linksPromocao(home, hotel.official_url)) {
          const pg = await lerHtml(admin, hotel.id, link, errosOf);
          if (pg) promos.push(...extrairPromocoes(pg));
        }
      }
      if (hotel.booking_engine === "omnibees" && hotel.booking_engine_id) {
        const pg = await lerHtml(admin, hotel.id, linkMotor("omnibees", hotel.booking_engine_id, null, ref)!, errosOf);
        // Só valores > 0: "R$ 0,00" é o carrinho vazio do motor, não um preço.
        const m = [...(pg?.matchAll(/R\$\s?([\d.]+,\d{2})/g) ?? [])].find((x) => Number(x[1].replace(/\./g, "").replace(",", ".")) > 0);
        if (m) promos.push(`Leitura experimental no motor: a partir de R$ ${m[1]} (confira no site)`);
      }
    } catch (e) {
      errosOf.push((e as Error).message);
    }
    const unicas = [...new Set(promos)].slice(0, 4);
    promo = unicas.length ? unicas.join(" | ") : null;
    for (const p of pedidos.length > 1 ? [ref, ...pedidos.filter((x) => x !== ref)].slice(0, 3) : pedidos) {
      ofertas.push({
        ...meta(p),
        source: hotel.booking_engine ? `Site oficial (${hotel.booking_engine})` : "Site oficial",
        tipo: "oficial",
        price_total: null,
        price_night: null,
        url: linkMotor(hotel.booking_engine, hotel.booking_engine_id, hotel.official_url, p),
        promo_text: promo,
      });
    }
    for (const e of errosOf) erros.push({ fonte: "Site oficial", erro: e });
  } else {
    erros.push({ fonte: "Site oficial", erro: "site oficial não cadastrado" });
  }

  // (C) Busca externa (preço não confirmado) — datas da combinação de referência
  for (const l of linksExternos(hotel.name, hotel.city, ref, hotel.booking_url)) {
    ofertas.push({ ...meta(ref), source: `${l.source} — busca externa, preço não confirmado`, tipo: "busca_externa", price_total: null, price_night: null, url: l.url, promo_text: null });
  }
  fontes.push("Links de busca externa");

  return { ofertas, fontes, erros, checked_at: agora, combinacoes: datas, promo };
}

function datasDoAlerta(a: any): { check_in: string; check_out: string }[] {
  if (a.search_mode === "flexible") return combinacoes(a.depart_from, a.depart_to, a.nights_min || 1, a.nights_max || a.nights_min || 1);
  return [{ check_in: a.check_in, check_out: a.check_out }];
}

function validarPreview(p: any): { datas: { check_in: string; check_out: string }[]; base: Base } | string {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const ages = Array.isArray(p?.children_ages) ? p.children_ages.map(Number) : [];
  if (ages.length > 8 || ages.some((x: number) => !(x >= 0 && x <= 17))) return "idade de criança deve ser de 0 a 17";
  const base: Base = { adults: Math.min(16, Math.max(1, Number(p?.adults) || 2)), children_ages: ages, rooms: Math.min(8, Math.max(1, Number(p?.rooms) || 1)) };
  if (p?.search_mode === "flexible") {
    if (!re.test(p.depart_from || "") || !re.test(p.depart_to || "") || p.depart_to < p.depart_from) return "intervalo de datas inválido";
    const nMin = Math.min(60, Math.max(1, Number(p.nights_min) || 1));
    const nMax = Math.min(60, Math.max(nMin, Number(p.nights_max) || nMin));
    const datas = combinacoes(p.depart_from, p.depart_to, nMin, nMax, !!p.weekends);
    return datas.length ? { datas, base } : "intervalo já passou";
  }
  if (!re.test(p?.check_in || "") || !re.test(p?.check_out || "")) return "datas inválidas";
  if (p.check_out <= p.check_in) return "check-out deve ser depois do check-in";
  return { datas: [{ check_in: p.check_in, check_out: p.check_out }], base };
}

// ---------- histórico ----------

/** Preços da Booking gravados pelo robô diário (últimos 3 dias, mesmas datas do alerta) entram na decisão do aviso. */
async function comBooking(admin: SupabaseClient, a: any, res: Awaited<ReturnType<typeof buscar>>) {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  // Vale o preço da Booking de qualquer alerta do MESMO hotel com os mesmos hóspedes e quartos (alerta novo usa o que o robô já achou).
  const { data: irmaos } = await admin.from("hotel_alerts").select("id, adults, rooms, children_ages").eq("hotel_id", a.hotel_id);
  const mesmaOcupacao = (b: any) => b.adults === a.adults && b.rooms === a.rooms && JSON.stringify(b.children_ages ?? []) === JSON.stringify(a.children_ages ?? []);
  const ids = [a.id, ...((irmaos ?? []) as any[]).filter((b) => b.id !== a.id && mesmaOcupacao(b)).map((b) => b.id)];
  const { data } = await admin.from("hotel_price_history").select("price_total, price_night, currency, url, check_in, check_out, checked_at")
    .in("alert_id", ids).eq("source", "Booking.com").not("price_total", "is", null)
    .gte("checked_at", new Date(Date.now() - 3 * 864e5).toISOString()).gte("check_in", hoje);
  const valeData = (ci: string, co: string) => a.search_mode === "exact" ? ci === a.check_in && co === a.check_out : !!a.depart_from && !!a.depart_to && ci >= a.depart_from && ci <= a.depart_to;
  const extras: Oferta[] = ((data ?? []) as any[]).filter((h) => h.check_in && h.check_out && valeData(h.check_in, h.check_out)).map((h) => ({
    source: "Booking.com", tipo: "ota_api" as Tipo, price_total: Number(h.price_total), price_night: h.price_night != null ? Number(h.price_night) : null,
    currency: h.currency ?? "BRL", url: h.url, promo_text: null, checked_at: h.checked_at, check_in: h.check_in, check_out: h.check_out,
    pensao: NAO_INFORMADO, estacionamento: NAO_INFORMADO, cancelamento: NAO_INFORMADO,
  } as Oferta));
  if (!extras.length) return res;
  // Links de busca (Google Hotels, Booking, Trivago…) com as datas da oferta mais barata da Booking, não as da 1ª combinação.
  const melhor = [...extras].sort((x, y) => (x.price_night ?? x.price_total!) - (y.price_night ?? y.price_total!))[0];
  const hotel = a.hotels ?? {};
  const pedido = { check_in: melhor.check_in, check_out: melhor.check_out, adults: a.adults, children_ages: a.children_ages || [], rooms: a.rooms } as Pedido;
  const externos: Oferta[] = hotel.name ? linksExternos(hotel.name, hotel.city ?? null, pedido, hotel.booking_url).map((l) => ({
    source: `${l.source} — busca externa, preço não confirmado`, tipo: "busca_externa" as Tipo, price_total: null, price_night: null,
    currency: "BRL", url: l.url, promo_text: null, checked_at: melhor.checked_at, check_in: melhor.check_in, check_out: melhor.check_out,
    pensao: NAO_INFORMADO, estacionamento: NAO_INFORMADO, cancelamento: NAO_INFORMADO,
  } as Oferta)) : [];
  return { ...res, ofertas: [...res.ofertas.filter((o) => !(externos.length && o.tipo === "busca_externa")), ...extras, ...externos] };
}

async function gravarHistorico(admin: SupabaseClient, alertaId: string, res: Awaited<ReturnType<typeof buscar>>) {
  const linhas = res.ofertas
    .filter((o) => o.tipo !== "busca_externa" && (o.price_total !== null || o.promo_text))
    .map((o) => ({ alert_id: alertaId, source: o.source, source_type: o.tipo, check_in: o.check_in, check_out: o.check_out, price_total: o.price_total, price_night: o.price_night, currency: o.currency, url: o.url, promo_text: o.promo_text }));
  if (linhas.length) await admin.from("hotel_price_history").insert(linhas);
}

const menorPreco = (res: Awaited<ReturnType<typeof buscar>>) =>
  res.ofertas.filter((o) => o.price_total !== null).sort((a, b) => a.price_total! - b.price_total!)[0] || null;

// ---------- avisos (CallMeBot + Brevo, mesmos da check-flight-prices) ----------

// Registro de cada envio (tabela notification_log, só service role) para conferir o que a CallMeBot/Brevo respondeu.
async function registrarEnvio(linha: { user_id: string; site: string; alert_id: string; channel: string; ok: boolean; reply: string }) {
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, CHAVE_SERVIDOR);
    await admin.from("notification_log").insert(linha);
  } catch (_e) { /* registro é opcional */ }
}

const brl = (v: number | null | undefined) => v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmtD = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

interface Aviso { motivo: string; preco: number | null; queda: number | null; oferta: Oferta | null; promo: string | null; links: { label: string; url: string }[] }

function montarTexto(a: any, hotel: any, av: Aviso) {
  const hosp = `${a.adults} adulto(s)${a.children_ages?.length ? ` + ${a.children_ages.length} criança(s)` : ""} · ${a.rooms} quarto(s)`;
  const datas = av.oferta ? `${fmtD(av.oferta.check_in)} → ${fmtD(av.oferta.check_out)}` : a.search_mode === "flexible" ? `entre ${fmtD(a.depart_from)} e ${fmtD(a.depart_to)}` : `${fmtD(a.check_in)} → ${fmtD(a.check_out)}`;
  const alvo = a.target_price ? `${brl(a.target_price)} (${a.target_type === "total" ? "total" : "por diária"})` : "sem alvo";
  return { hosp, datas, alvo, titulo: `${a.trip_name ? `[${a.trip_name}] ` : ""}${hotel.name}` };
}

async function sendWhatsApp(phone: string | null, key: string | null, a: any, hotel: any, av: Aviso): Promise<boolean> {
  try {
    if (!phone || !key) { console.error(`Hotel ${a.id}: WhatsApp sem telefone ou chave CallMeBot.`); return false; }
    const t = montarTexto(a, hotel, av);
    const text = [
      `🏨 Alerta de Hotel: ${t.titulo}`,
      av.motivo,
      av.preco != null ? `Preço: ${brl(av.preco)} total${av.oferta?.price_night ? ` (${brl(av.oferta.price_night)}/noite)` : ""} · fonte: ${av.oferta?.source ?? "—"}` : null,
      `Alvo: ${t.alvo}${av.queda ? ` · queda de ${av.queda}%` : ""}`,
      `Datas: ${t.datas} · ${t.hosp}`,
      av.promo ? `Promoção no site oficial: ${av.promo.slice(0, 300)}` : null,
      ...av.links.slice(0, 3).map((l) => `${l.label}: ${l.url}`),
      `${SITE}/hoteis`,
    ].filter(Boolean).join("\n");
    const { ok, status, corpo: body } = await enviarWhatsApp(phone, key, text);
    // Só conta como enviado se a CallMeBot confirmar a fila ("Message queued"); senão o alerta segue ativo e tenta de novo.
    await registrarEnvio({ user_id: a.user_id, site: "hotel", alert_id: a.id, channel: "whatsapp", ok, reply: `${status} ${body.replace(/<[^>]+>/g, " ").slice(0, 300)}` });
    if (!ok) { console.error(`CallMeBot falhou ${a.id}: ${status} ${body.slice(0, 200)}`); return false; }
    return true;
  } catch (e) { console.error(`CallMeBot erro ${a.id}:`, e instanceof Error ? e.message : e); return false; }
}

async function sendEmail(apiKey: string, sender: string, to: string, a: any, hotel: any, av: Aviso): Promise<boolean> {
  const t = montarTexto(a, hotel, av);
  const links = av.links.slice(0, 3).map((l, i) => i === 0
    ? `<p style="margin:0 0 12px"><a href="${esc(l.url)}" style="display:inline-block;background:#15803d;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(l.label)}</a></p>`
    : `<a href="${esc(l.url)}" style="font-size:13px;color:#3b82f6">${esc(l.label)}</a>`).join(" ");
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 8px">${esc(t.titulo)}</h1>
<p style="font-size:16px;margin:0 0 12px">${esc(av.motivo)}</p>
${av.preco != null ? `<p style="font-size:15px;margin:0 0 6px"><strong style="color:#15803d;font-size:18px">${brl(av.preco)}</strong> total${av.oferta?.price_night ? ` · ${brl(av.oferta.price_night)}/noite` : ""} · ${esc(av.oferta?.source ?? "")}</p>` : ""}
<p style="font-size:14px;margin:0 0 6px">Alvo: ${esc(t.alvo)}${av.queda ? ` · queda de ${av.queda}%` : ""}</p>
<p style="font-size:14px;margin:0 0 6px">Datas: ${esc(t.datas)} · ${esc(t.hosp)}</p>
${av.promo ? `<p style="font-size:14px;margin:0 0 12px;background:#fef3c7;padding:8px;border-radius:6px">Promoção no site oficial: ${esc(av.promo.slice(0, 400))}</p>` : ""}
${links}
<p style="font-size:13px;margin-top:24px"><a href="${SITE}/hoteis" style="color:#3b82f6">Gerenciar meus alertas de hotel</a></p>
<p style="font-size:12px;color:#888">Verificado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Preços de referência; confirme o valor final, pensão, estacionamento e cancelamento no site.</p>
</div></body></html>`;
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { email: sender, name: "Alerta de Viagem" }, to: [{ email: to }], subject: `${t.titulo}: ${av.motivo}`.slice(0, 150), htmlContent: html }),
    });
    const txt = await res.text();
    await registrarEnvio({ user_id: a.user_id, site: "hotel", alert_id: a.id, channel: "email", ok: res.ok, reply: `${res.status} ${txt.slice(0, 300)}` });
    if (!res.ok) { console.error(`Brevo ${res.status}: ${txt}`); return false; }
    return true;
  } catch (e) { console.error("Brevo erro:", e instanceof Error ? e.message : e); return false; }
}

/**
 * Decide se avisa. Com preço-alvo: SÓ avisa quando o alvo é atingido (diária ou total, conforme target_type);
 * queda e promoção entram apenas como informação extra. Sem alvo: queda ≥ 10% ou promoção nova.
 * No máx. 1 aviso/24h (salvo nova queda ≥ 5%). Preço, datas e links da mensagem vêm da MESMA oferta.
 */
export function decidirAviso(a: any, res: { ofertas: Oferta[]; promo: string | null }): Aviso | null {
  const comPreco = res.ofertas.filter((o) => o.price_total !== null);
  const melhorTotal = [...comPreco].sort((x, y) => x.price_total! - y.price_total!)[0] || null;
  const melhorDiaria = [...comPreco].filter((o) => o.price_night !== null).sort((x, y) => x.price_night! - y.price_night!)[0] || null;
  const oferta = a.target_type === "total" ? melhorTotal : melhorDiaria || melhorTotal;
  const valorAlvo = oferta ? (a.target_type === "total" ? oferta.price_total : oferta.price_night) : null;
  const temAlvo = a.target_price != null && Number(a.target_price) > 0;
  const atingiu = temAlvo && valorAlvo != null && valorAlvo <= Number(a.target_price);
  // Queda só vale contra o preço das MESMAS datas na verificação anterior (no alerta flexível as datas testadas mudam).
  const antes = a.search_mode === "flexible" && oferta
    ? Math.min(...((a.last_result?.ofertas ?? []) as Oferta[]).filter((o) => o.price_total !== null && o.check_in === oferta.check_in && o.check_out === oferta.check_out).map((o) => Number(o.price_total)))
    : Number(a.last_price || 0);
  let queda: number | null = null;
  if (oferta && antes && Number.isFinite(antes) && oferta.price_total! < antes) queda = Math.round((1 - oferta.price_total! / antes) * 100);
  // No acompanhamento automático a promoção do site oficial aparece na tela, mas não gera aviso.
  const promoNova = !a.automatico && res.promo && res.promo !== a.last_promo_text ? res.promo : null;
  const motivos: string[] = [];
  if (temAlvo) {
    if (!atingiu) return null; // acima do alvo nunca avisa
    motivos.push("Preço dentro do seu alvo");
  } else {
    if (queda != null && queda >= 10) motivos.push(`Queda de ${queda}% desde a última verificação`);
    if (promoNova) motivos.push("Promoção nova no site oficial");
    if (!motivos.length) return null;
  }

  const recente = a.last_notified_at && Date.now() - new Date(a.last_notified_at).getTime() < 24 * 3600e3;
  if (recente) {
    const novaQueda = oferta && a.last_notified_price && oferta.price_total! <= Number(a.last_notified_price) * 0.95;
    if (!novaQueda) return null;
  }
  const links: { label: string; url: string }[] = [];
  if (oferta?.url) links.push({ label: /tripadvisor\./.test(oferta.url) ? `Ver ${oferta.source} pelo TripAdvisor` : `Ver ${oferta.source}`, url: oferta.url });
  // O link da Booking (hotel e datas certos) vai sempre, mesmo quando o melhor preço é de outro site.
  if (oferta && a.hotels && !ehBooking(oferta.source)) links.push({ label: "Conferir na Booking.com", url: linkBooking(a.hotels, { check_in: oferta.check_in, check_out: oferta.check_out, adults: a.adults, children_ages: a.children_ages || [], rooms: a.rooms }) });
  // Site oficial e buscas externas só com as MESMAS datas da oferta.
  const h = a.hotels;
  const pedido = oferta ? { check_in: oferta.check_in, check_out: oferta.check_out, adults: a.adults, children_ages: a.children_ages || [], rooms: a.rooms } : null;
  const oficialUrl = pedido && h ? linkMotor(h.booking_engine ?? null, h.booking_engine_id ?? null, h.official_url ?? null, pedido)
    : res.ofertas.find((o) => o.tipo === "oficial" && o.url)?.url ?? null;
  if (oficialUrl) links.push({ label: "Reservar no site oficial", url: oficialUrl });
  const externos = pedido && h ? linksExternos(h.name, h.city ?? null, pedido, h.booking_url)
    : res.ofertas.filter((x) => x.tipo === "busca_externa" && x.url).map((x) => ({ source: x.source.split(" — ")[0], url: x.url! }));
  for (const l of externos) if (links.length < 3 && l.source !== "Booking.com") links.push({ label: l.source, url: l.url });
  return { motivo: motivos.join(" · "), preco: oferta?.price_total ?? null, queda: queda && queda > 0 ? queda : null, oferta, promo: promoNova, links };
}

async function avisar(admin: SupabaseClient, a: any, hotel: any, av: Aviso): Promise<boolean> {
  const { data: prof } = await admin.from("profiles").select("*").eq("user_id", a.user_id).maybeSingle();
  const ch = a.notify_channel ?? prof?.notify_channel ?? "email";
  let enviado = false;
  if (ch === "email" || ch === "both") {
    const key = Deno.env.get("BREVO_API_KEY");
    const sender = Deno.env.get("ALERT_SENDER_EMAIL");
    const { data: u } = await admin.auth.admin.getUserById(a.user_id);
    const email = u?.user?.email;
    if (key && sender && email) enviado = (await sendEmail(key, sender, email, a, hotel, av)) || enviado;
    else console.error(`Hotel ${a.id}: e-mail não configurado.`);
  }
  if (ch === "whatsapp" || ch === "both") enviado = (await sendWhatsApp(prof?.whatsapp_phone ?? null, prof?.callmebot_apikey ?? null, a, hotel, av)) || enviado;
  const o = av.oferta, diaria = a.target_type !== "total" && !!o?.price_night;
  const aviso = o && av.preco != null
    ? montarAviso({ secao: "hoteis", lugar: hotel.name, preco: diaria ? o.price_night! : av.preco, unidade: diaria ? "por diária" : "total da estadia", alvo: a.target_price ? Number(a.target_price) : null, motivo: av.motivo, detalhe: `${datasCurtas(o.check_in, o.check_out)} · ${o.source}` })
    : { titulo: `🏨 ${hotel.name}`, corpo: `📣 ${av.motivo}`, secao: "hoteis" as const, cartao: { preco: "Promoção", unidade: "", lugar: hotel.name, detalhe: "Toque para ver", selo: av.motivo } };
  enviado = (await avisarNoCelular(admin, a.user_id, a.id, { ...aviso, pagina: "hoteis?aba=alertas", compra: av.links[0]?.url })) || enviado;
  return enviado;
}

// ---------- monitoramento (cron) ----------

async function rodarCron(admin: SupabaseClient) {
  const { data: cfg } = await admin.from("app_settings").select("value").eq("key", "hoteis_liberado").maybeSingle();
  if (cfg?.value !== true) return { skipped: "nao_liberado" };
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const agora = new Date();
  const { data: alertas, error } = await admin.from("hotel_alerts").select("*, hotels(*)")
    .eq("status", "active").lte("next_check_at", agora.toISOString()).order("next_check_at", { ascending: true }).limit(15);
  if (error) return { error: error.message };
  const resumo = { verificados: 0, avisos: 0, expirados: 0, erros: 0, adiados: 0 };
  const inicio = Date.now();
  for (const a of alertas ?? []) {
    if (Date.now() - inicio > 100_000) { resumo.adiados++; continue; } // fica para a próxima hora
    // Acompanhamento automático não vence: quando a primeira sexta passa, o período anda 4 semanas.
    if (a.automatico && a.search_mode === "flexible" && a.depart_from < hoje) {
      while (a.depart_from < hoje) { a.depart_from = addDias(a.depart_from, 28); a.depart_to = addDias(a.depart_to, 28); }
      await admin.from("hotel_alerts").update({ depart_from: a.depart_from, depart_to: a.depart_to }).eq("id", a.id);
    }
    const ultimoDia = a.search_mode === "flexible" ? a.depart_to : a.check_in;
    if (ultimoDia && ultimoDia < hoje) {
      await admin.from("hotel_alerts").update({ status: "expired" }).eq("id", a.id);
      resumo.expirados++;
      continue;
    }
    try {
      const datas = datasDoAlerta(a);
      if (!datas.length) throw new Error("nenhuma data futura no intervalo");
      const res = await buscar(admin, a.hotels, datas, { adults: a.adults, children_ages: a.children_ages || [], rooms: a.rooms });
      await gravarHistorico(admin, a.id, res);
      const menor = menorPreco(res);
      const semNada = !menor && !res.promo;
      const update: Record<string, unknown> = {
        last_checked_at: res.checked_at,
        next_check_at: new Date(agora.getTime() + (FREQ_MS[a.frequency] ?? FREQ_MS["12h"])).toISOString(),
        last_result: res,
        last_price: menor?.price_total ?? a.last_price,
        last_promo_text: res.promo ?? a.last_promo_text,
        fail_count: 0,
        last_error: semNada && res.erros.length ? res.erros.map((e) => `${e.fonte}: ${e.erro}`).join("; ").slice(0, 500) : null,
      };
      const av = decidirAviso(a, await comBooking(admin, a, res));
      const avisou = !!av && (await avisar(admin, a, a.hotels, av));
      // Aviso não saiu: tenta na próxima hora, uma vez só (falha seguida, ex.: chave errada, volta ao intervalo normal e poupa a cota).
      const vindoDeFalha = a.last_checked_at && agora.getTime() - Date.parse(a.last_checked_at) < 2 * 3600e3;
      if (av && !avisou && !vindoDeFalha) update.next_check_at = new Date(agora.getTime() + 55 * 60e3).toISOString();
      if (av && avisou) {
        update.last_notified_at = res.checked_at;
        update.last_notified_price = av.preco ?? a.last_notified_price;
        if (a.target_price) update.status = "triggered"; // sem alvo continua procurando
        resumo.avisos++;
      }
      await admin.from("hotel_alerts").update(update).eq("id", a.id);
      resumo.verificados++;
    } catch (e) {
      const falhas = (a.fail_count || 0) + 1;
      const espera = 30 * 60e3 * 2 ** Math.min(falhas, 4); // 1h, 2h, 4h, 8h…
      await admin.from("hotel_alerts").update({
        fail_count: falhas,
        last_error: (e as Error).message?.slice(0, 500) || "erro",
        status: falhas >= 3 ? "error" : "active",
        next_check_at: new Date(agora.getTime() + espera).toISOString(),
      }).eq("id", a.id);
      resumo.erros++;
    }
  }
  console.log("Resumo hotéis:", JSON.stringify(resumo));
  return resumo;
}

// ---------- handler ----------

// Rotina automática (pg_cron) protegida (17/12/2026): o modo "rodar todos" só aceita chamadas que tragam o
// cabeçalho x-cron-secret igual ao guardado em public.segredos_internos (chave 'cron', só o banco lê).
// Antes qualquer pessoa com a chave pública do site podia disparar a rodada inteira (gasta cotas das
// APIs). Sem o segredo no banco, recusa.
// deno-lint-ignore no-explicit-any
async function cronAutorizado(req: Request, admin: any): Promise<boolean> {
  try {
    const { data, error } = await admin.from("segredos_internos").select("valor").eq("chave", "cron").maybeSingle();
    if (error || !data?.valor) return false;
    return (req.headers.get("x-cron-secret") ?? "") === data.valor;
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(SUPABASE_URL, CHAVE_SERVIDOR);
    desligados = await lerDesligados(admin);
    const body = await req.json().catch(() => ({}));

    // Modo cron (sem preview/alert_id): só roda com app_settings.hoteis_liberado = true
    if (!body?.preview && !body?.alert_id) {
      if (!(await cronAutorizado(req, admin))) return json({ error: "Rotina automática: acesso negado." }, 403);
      return json(await rodarCron(admin));
    }

    const userClient = createClient(SUPABASE_URL, CHAVE_PUBLICA, {
      global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
    });
    const { data: u } = await userClient.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
    if (!u?.user) return json({ error: "Faça login." }, 401);

    if (body.preview) {
      const v = validarPreview(body.preview);
      if (typeof v === "string") return json({ error: v }, 400);
      const { data: hotel } = await admin.from("hotels").select("*").eq("id", body.preview.hotel_id).eq("user_id", u.user.id).maybeSingle();
      if (!hotel) return json({ error: "Hotel não encontrado." }, 404);
      return json(await buscar(admin, hotel, v.datas, v.base));
    }

    // Por alerta (botão "Buscar agora" do painel) — atualiza e, como na verificação automática, avisa se atingiu o alvo
    const { data: alerta } = await admin.from("hotel_alerts").select("*, hotels(*)").eq("id", body.alert_id).eq("user_id", u.user.id).maybeSingle();
    if (!alerta) return json({ error: "Alerta não encontrado." }, 404);
    const datas = datasDoAlerta(alerta);
    if (!datas.length) return json({ error: "As datas deste alerta já passaram." }, 400);
    const res = await buscar(admin, alerta.hotels, datas, { adults: alerta.adults, children_ages: alerta.children_ages || [], rooms: alerta.rooms });
    await gravarHistorico(admin, alerta.id, res);
    const menor = menorPreco(res);
    const update: Record<string, unknown> = {
      last_checked_at: res.checked_at,
      last_price: menor?.price_total ?? alerta.last_price,
      last_result: res,
      last_promo_text: res.promo ?? alerta.last_promo_text,
      last_error: !menor && !res.promo && res.erros.length ? res.erros.map((e) => `${e.fonte}: ${e.erro}`).join("; ").slice(0, 500) : null,
    };
    let avisado = false;
    if (alerta.status === "active") {
      const av = decidirAviso(alerta, await comBooking(admin, alerta, res));
      if (av && (await avisar(admin, alerta, alerta.hotels, av))) {
        update.last_notified_at = res.checked_at;
        update.last_notified_price = av.preco ?? alerta.last_notified_price;
        if (alerta.target_price) update.status = "triggered"; // sem alvo continua procurando
        avisado = true;
      }
    }
    await admin.from("hotel_alerts").update(update).eq("id", alerta.id);
    return json({ ...res, avisado });
  } catch (e) {
    return json({ error: (e as Error).message || "erro" }, 500);
  }
});
