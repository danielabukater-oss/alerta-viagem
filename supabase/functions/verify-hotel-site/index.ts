// Verifica (ou procura) o site oficial de um hotel salvo pelo usuário.
// Entrada: { hotel_id, url }. Com url vazia, procura o site na web (DuckDuckGo) e testa até 3 candidatos.
import { clientes, corsHeaders, buscarTexto, json, lerPaginaHotel, quemChamou, type Db } from "../_shared/hotelFetch.ts";
import {
  avaliarSite, detectarMotor, dominioBase, ehNaoOficial, hostDe, linksDuckDuckGo, nomeNaPagina, normalizarUrl, type StatusOficial,
} from "../_shared/hotelWeb.ts";

const ORDEM: Record<StatusOficial, number> = { confirmado: 4, provavel: 3, nao_confirmado: 2, nao_encontrado: 1, nao_verificado: 0 };

async function registroBr(url: string): Promise<boolean | null> {
  const dominio = dominioBase(url);
  if (!dominio.endsWith(".br")) return null;
  try {
    const r = await fetch(`https://rdap.registro.br/domain/${dominio}`, { signal: AbortSignal.timeout(6000), headers: { Accept: "application/rdap+json" } });
    await r.body?.cancel();
    return r.status === 200 ? true : r.status === 404 ? false : null;
  } catch { return null; }
}

// deno-lint-ignore no-explicit-any
async function avaliar(db: Db, hotel: any, candidato: string) {
  if (ehNaoOficial(candidato)) {
    return { url: candidato, ...avaliarSite({ nome: 0, mesmoDominioOsm: false, motor: null, registroBr: null, agencia: true }), motor: null as string | null };
  }
  const leitura = await lerPaginaHotel(db, hotel.id, candidato);
  if (!leitura.ok) return { url: candidato, status: "nao_confirmado" as StatusOficial, motivo: `✗ Não foi possível abrir o site: ${leitura.motivo}.`, motor: null };
  const final = normalizarUrl(leitura.final) ?? candidato;
  const osm = hotel.official_source === "osm" && hotel.official_url ? dominioBase(hotel.official_url) : null;
  const { motor } = detectarMotor(leitura.html, final);
  const r = avaliarSite({
    nome: nomeNaPagina(hotel.name, leitura.html),
    mesmoDominioOsm: !!osm && osm === dominioBase(final),
    motor,
    registroBr: await registroBr(final),
    agencia: ehNaoOficial(final),
  });
  return { url: final, ...r, motor };
}

// deno-lint-ignore no-explicit-any
async function procurarNaWeb(hotel: any): Promise<string[]> {
  const q = `${hotel.name} ${hotel.city ?? ""} site oficial`.trim();
  try {
    const r = await buscarTexto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=br-pt`, 10000);
    if (r.status !== 200) return [];
    const vistos = new Set<string>();
    const out: string[] = [];
    for (const l of linksDuckDuckGo(r.texto)) {
      const u = normalizarUrl(l);
      if (!u || ehNaoOficial(u)) continue;
      const d = dominioBase(u);
      if (vistos.has(d)) continue;
      vistos.add(d);
      out.push(`https://${hostDe(u)}/`);
      if (out.length >= 3) break;
    }
    return out;
  } catch { return []; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const { url, anon, db } = clientes();
  const quem = await quemChamou(req, url, anon);
  if (!quem || quem === "anon") return json({ error: "Entre na sua conta." }, 401);

  let body: { hotel_id?: string; url?: string } = {};
  try { body = await req.json(); } catch { /* corpo vazio */ }
  if (!body.hotel_id || !/^[0-9a-f-]{36}$/i.test(body.hotel_id)) return json({ error: "hotel_id inválido" }, 400);
  const { data: hotel } = await db.from("hotels").select("*").eq("id", body.hotel_id).maybeSingle();
  if (!hotel) return json({ error: "Hotel não encontrado" }, 404);
  if (hotel.user_id !== quem) return json({ error: "Proibido" }, 403);

  const informado = (body.url ?? "").trim();
  const urlInformada = informado ? normalizarUrl(informado) : null;
  if (informado && !urlInformada) return json({ error: "Endereço do site inválido" }, 400);

  const doRobo = !urlInformada && !hotel.official_url;
  const candidatos = urlInformada ? [urlInformada] : hotel.official_url ? [hotel.official_url] : await procurarNaWeb(hotel);

  if (!candidatos.length) {
    await db.from("hotels").update({
      official_status: "nao_encontrado", official_reason: "• Nenhum site próprio do hotel apareceu na busca. Informe o site em “Editar site”.",
      official_checked_at: new Date().toISOString(),
    }).eq("id", hotel.id);
    return json({ official_status: "nao_encontrado", official_url: null });
  }

  let melhor: Awaited<ReturnType<typeof avaliar>> | null = null;
  for (const c of candidatos) {
    const r = await avaliar(db, hotel, c);
    if (!melhor || ORDEM[r.status] > ORDEM[melhor.status]) melhor = r;
    if (r.status === "confirmado") break;
  }
  const m = melhor!;
  // Busca automática só grava o site se ele parecer do hotel; site informado pelo usuário é mantido mesmo sem confirmação.
  const gravarUrl = doRobo ? (m.status === "nao_confirmado" ? null : m.url) : (urlInformada ?? hotel.official_url);
  const status: StatusOficial = doRobo && !gravarUrl ? "nao_encontrado" : m.status;
  const motivo = doRobo && !gravarUrl ? `• Candidatos encontrados não pareceram oficiais.\n${m.motivo}` : m.motivo;
  const { error } = await db.from("hotels").update({
    official_url: gravarUrl,
    official_source: gravarUrl ? (doRobo ? "robo" : hotel.official_source ?? "usuario") : null,
    official_status: status,
    official_reason: motivo,
    official_checked_at: new Date().toISOString(),
    booking_engine: gravarUrl ? m.motor : null,
  }).eq("id", hotel.id);
  if (error) return json({ error: "Não foi possível salvar a verificação" }, 500);
  return json({ official_status: status, official_url: gravarUrl, booking_engine: m.motor, reason: motivo });
});
