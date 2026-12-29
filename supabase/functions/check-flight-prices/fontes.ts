// Fontes gratuitas de passagens usadas quando a Travelpayouts não tem preço (Daniel, 28/12/2026). Módulo puro: sem Deno, testado em tests/fontesVoos.test.ts.
// Ordem de prioridade; a SerpApi (serpReserve.ts) entra na posição "serpapi". Fonte sem chave é pulada.
// Bright Data não entra: para voos o Google devolve só uma página de verificação e a leitura em JSON não existe (testado em 28/12/2026). Serve para hotéis.
export const ORDEM = ["serpapi", "kiwi", "hasdata", "apify", "scrapedo"] as const;
export type Fonte = (typeof ORDEM)[number];
/** Levam cerca de 1 minuto: só na verificação automática, nunca com a pessoa esperando na tela. */
export const LENTAS: readonly Fonte[] = ["apify", "scrapedo"];
export const NOME_FONTE: Record<Fonte, string> = { serpapi: "SerpApi", kiwi: "Kiwi.com", apify: "Apify", scrapedo: "Scrape.do", hasdata: "HasData" };
export type Chaves = { apify?: string; scrapedo?: string; hasdata?: string };
export type Pedido = {
  origem: string; destino: string; ida: string; volta: string | null; aproximado: boolean; maxParadas?: string | null;
  /** Alerta com período: a Kiwi procura no período inteiro de uma vez; as do Google usam a data do meio (ida/volta). */
  periodo?: { de: string; ate: string; noitesDe: number | null; noitesAte: number | null } | null;
};
export type Linha = {
  departure_at: string; return_at: string | null; price: number; airline: string | null; flight_number: string | null; transfers: number; return_transfers?: number;
  duration_to: number | null; duration_back?: number | null; destination: string; _from: string | null; _near: boolean; _arrive: string | null;
  _layovers: { code: string; name: string }[]; _layovers_back?: { code: string; name: string }[]; _kiwi_url?: string | null;
};
type Buscar = typeof fetch;
/** ok = respondeu (mesmo sem voos). bloqueio = parar de chamar por um tempo. */
export type Resposta = { ok: boolean; linhas: Linha[]; bloqueio?: "unauthorized" | "monthly_limit" | "rate_limit"; erro?: string };

const obj = (x: unknown): Record<string, any> => (x && typeof x === "object" ? x as Record<string, any> : {});
const hora = (s: unknown) => { const t = String(s ?? "").replace(" ", "T").replace(/T(\d):/, "T0$1:"); return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t) ? t.slice(0, 16) : null; };

export function bloqueioDe(status: number): Resposta["bloqueio"] {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 402) return "monthly_limit";
  if (status === 429) return "rate_limit";
  return undefined;
}

// ---------- Resposta no formato da SerpApi (Apify, Scrape.do e HasData, esta com nomes em camelCase) ----------
const cobra = (x: any): any => Array.isArray(x) ? x.map(cobra) : x && typeof x === "object"
  ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), cobra(v)])) : x;

export function lerEstiloSerp(corpo: unknown, p: Pedido): Linha[] {
  const b = obj(cobra(corpo));
  // Preço em outra moeda viraria um "alvo atingido" falso: descarta tudo.
  const moeda = obj(b.search_parameters).currency;
  if (moeda && String(moeda).toUpperCase() !== "BRL") return [];
  const ignorados = obj(b.search_metadata).ignored_parameters;
  if (ignorados && JSON.stringify(ignorados).includes("currency")) return [];
  const linhas: Linha[] = [];
  for (const f of [...(Array.isArray(b.best_flights) ? b.best_flights : []), ...(Array.isArray(b.other_flights) ? b.other_flights : [])]) {
    const trechos = Array.isArray(f?.flights) ? f.flights : [];
    if (!(Number(f?.price) > 0) || !trechos.length) continue;
    const a = trechos[0], z = trechos[trechos.length - 1];
    const m = String(a.flight_number ?? "").trim().match(/^([A-Z0-9]{2})\s*(\d.*)$/);
    const saida = hora(a.departure_airport?.time);
    if (saida && saida.slice(0, 10) !== p.ida) continue;
    linhas.push({
      departure_at: saida ?? p.ida, return_at: p.volta, price: Number(f.price), airline: m?.[1] ?? null, flight_number: m?.[2] ?? null,
      transfers: trechos.length - 1, duration_to: Number(f.total_duration) || null, destination: p.destino, _from: a.departure_airport?.id ?? null, _near: p.aproximado,
      _arrive: hora(z.arrival_airport?.time), _layovers: trechos.slice(0, -1).map((t: any) => ({ code: t.arrival_airport?.id ?? "", name: t.arrival_airport?.name ?? t.arrival_airport?.id ?? "" })),
    });
  }
  return linhas;
}

// ---------- Kiwi.com (servidor oficial de busca, sem chave) ----------
export function lerKiwi(texto: string, p: Pedido): Resposta {
  const dado = texto.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).pop() ?? texto;
  let r: any;
  try { r = JSON.parse(dado); } catch { return { ok: false, linhas: [], erro: "resposta ilegível" }; }
  const s = obj(r?.result?.structuredContent);
  if (r?.error || r?.result?.isError || s.error) return { ok: false, linhas: [], erro: String(s.error ?? r?.error?.message ?? "erro").slice(0, 120) };
  if (Array.isArray(s.itineraries) && s.itineraries.length && s.currency !== "BRL") return { ok: false, linhas: [], erro: `moeda ${s.currency}` };
  const paradas = (perna: any) => (Array.isArray(perna?.segments) ? perna.segments : []).slice(0, -1).map((x: any) => ({ code: String(x.to ?? ""), name: String(x.toCity ?? x.toName ?? x.to ?? "") }));
  const linhas: Linha[] = [];
  for (const i of Array.isArray(s.itineraries) ? s.itineraries : []) {
    const ida = i?.outbound, volta = i?.inbound, seg = ida?.segments?.[0];
    const sai = hora(ida?.departureTime);
    const temVolta = !!(p.volta || p.periodo?.noitesDe);
    if (!(Number(i?.price) > 0) || !seg || !sai || (temVolta && !hora(volta?.departureTime))) continue;
    linhas.push({
      departure_at: sai, return_at: volta ? hora(volta.departureTime) : null, price: Math.round(Number(i.price)), airline: seg.carrier ?? null,
      flight_number: seg.flightNumber != null ? String(seg.flightNumber).replace(/^[A-Z0-9]{2}\s*(?=\d)/, (m: string) => m.trim() === seg.carrier ? "" : m) || null : null,
      transfers: ida.segments.length - 1, return_transfers: volta ? Math.max(0, (volta.segments?.length ?? 1) - 1) : 0,
      duration_to: ida.durationSeconds ? Math.round(ida.durationSeconds / 60) : null, duration_back: volta?.durationSeconds ? Math.round(volta.durationSeconds / 60) : null,
      destination: p.destino, _from: seg.from ?? null, _near: false, _arrive: hora(ida.arrivalTime), _layovers: paradas(ida), _layovers_back: volta ? paradas(volta) : [],
      _kiwi_url: /^https:\/\/([a-z0-9-]+\.)*kiwi\.com\//i.test(String(i.bookingUrl ?? "")) ? String(i.bookingUrl) : null,
    });
  }
  return { ok: true, linhas };
}

// ---------- Chamadas ----------
/** aeroportos: converte cidade em aeroportos ("GRU,CGH,VCP"), de serpReserve.ts. */
export function criarFontes(ch: Chaves, aeroportos: (c: string) => string, buscar: Buscar = fetch, espera = 1500) {
  const pedir = async (url: string, init: RequestInit, ms: number, ler: (t: string) => Resposta): Promise<Resposta> => {
    try {
      const r = await buscar(url, { ...init, signal: AbortSignal.timeout(ms) });
      const t = await r.text();
      if (!r.ok) return { ok: false, linhas: [], bloqueio: bloqueioDe(r.status), erro: `HTTP ${r.status}` };
      return ler(t);
    } catch (e) { return { ok: false, linhas: [], erro: e instanceof Error ? e.name : "falha" }; }
  };
  const serp = (p: Pedido, tira: (j: any) => unknown = (j) => j) => (t: string): Resposta => {
    let j: any;
    try { j = tira(JSON.parse(t)); } catch { return { ok: false, linhas: [], erro: "resposta ilegível" }; }
    const o = obj(j), linhas = lerEstiloSerp(j, p);
    return { ok: linhas.length > 0 || !o.error, linhas, erro: linhas.length ? undefined : o.error ? String(o.error).slice(0, 120) : undefined };
  };
  // Cidade sem voo (SOD…) vira o primeiro aeroporto que a atende; SAO, RIO… continuam como cidade.
  const umSo = (c: string) => ["SOD", "QSC", "SJK", "SSZ", "GUJ"].includes(c) ? aeroportos(c).split(",")[0] : c;
  const br = (d: string) => d.split("-").reverse().join("/");
  const pronta: Record<Exclude<Fonte, "serpapi">, (p: Pedido) => Promise<Resposta>> = {
    // Servidor instável (28/12/2026: a mesma busca ora traz 15 voos, ora "Something went wrong"): até 3 tentativas espaçadas.
    kiwi: async (p) => {
      const q: Record<string, unknown> = { flyFrom: umSo(p.origem), flyTo: umSo(p.destino), departureDate: br(p.periodo?.de ?? p.ida), currency: "BRL", sort: "price", allow_self_transfer: false };
      if (p.periodo) { q.departureDateTo = br(p.periodo.ate); if (p.periodo.noitesDe) { q.nights_in_dst_from = p.periodo.noitesDe; q.nights_in_dst_to = p.periodo.noitesAte; } }
      else if (p.volta) q.returnDate = br(p.volta);
      if (["0", "1", "2"].includes(String(p.maxParadas))) q.max_sector_stopovers = Number(p.maxParadas);
      let r: Resposta = { ok: false, linhas: [] };
      for (let i = 0; i < 3; i++) {
        if (i) await new Promise((x) => setTimeout(x, espera));
        r = await pedir("https://mcp.kiwi.com", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search-flight", arguments: q } }) }, 12000, (t) => lerKiwi(t, p));
        if (r.ok || r.bloqueio) break;
      }
      return r;
    },
    // maxTotalChargeUsd: trava por busca (uma busca custa US$ 0,003 do crédito grátis).
    apify: (p) => pedir("https://api.apify.com/v2/acts/kuezi~flight-offers-api/run-sync-get-dataset-items?timeout=70&maxTotalChargeUsd=0.02", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ch.apify}` },
      body: JSON.stringify({ engine: "google_flights", departure_id: umSo(p.origem), arrival_id: umSo(p.destino), outbound_date: p.ida, ...(p.volta ? { return_date: p.volta, type: "1" } : { type: "2" }), currency: "BRL", hl: "pt-BR", gl: "br" }) }, 75000, serp(p, (j) => Array.isArray(j) ? j[0] : j)),
    scrapedo: (p) => pedir(`https://api.scrape.do/plugin/google/flights?${new URLSearchParams({ token: ch.scrapedo ?? "", departure_id: aeroportos(p.origem), arrival_id: aeroportos(p.destino), outbound_date: p.ida, ...(p.volta ? { return_date: p.volta } : { type: "2" }), currency: "BRL", hl: "pt-br", gl: "br" })}`, {}, 45000, serp(p)),
    hasdata: (p) => pedir(`https://api.hasdata.com/scrape/google/flights?${new URLSearchParams({ departureId: aeroportos(p.origem), arrivalId: aeroportos(p.destino), outboundDate: p.ida, type: p.volta ? "roundTrip" : "oneWay", ...(p.volta ? { returnDate: p.volta } : {}), currency: "BRL", hl: "pt", gl: "br" })}`, { headers: { "x-api-key": ch.hasdata ?? "" } }, 25000, serp(p)),
  };
  const ligada = (f: Fonte) => f === "kiwi" || (f !== "serpapi" && !!ch[f]);
  return { ligada, consultar: (f: Exclude<Fonte, "serpapi">, p: Pedido) => pronta[f](p) };
}

/** Percorre as fontes na ordem e para na primeira que trouxer preço que serve. */
export async function emOrdem<T>(consultas: { fonte: Fonte; buscar: () => Promise<T[]> }[], prazoMs: number, relogio: () => number = Date.now): Promise<{ fonte: Fonte | null; linhas: T[] }> {
  const fim = relogio() + prazoMs;
  for (const c of consultas) {
    if (relogio() >= fim) break;
    const linhas = await c.buscar();
    if (linhas.length) return { fonte: c.fonte, linhas };
  }
  return { fonte: null, linhas: [] };
}
