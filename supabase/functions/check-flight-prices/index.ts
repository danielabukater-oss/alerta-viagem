import { createClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_PUBLICA, CHAVE_SERVIDOR, SITE } from "../_shared/ambiente.ts";
import { lerDesligados } from "../_shared/buscadores.ts";
import { enviarWhatsApp } from "../_shared/whatsapp.ts";
import { montarAviso, datasCurtas } from "../_shared/avisoPuro.ts";
import { avisarNoCelular } from "../_shared/push.ts";
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
import { compatibleOffers, mergeOfferLevels, priceSummary } from "./offerSelection.ts";
import { airportsFor, createSerpReserve, reserveDates } from "./serpReserve.ts";
import { criarFontes, emOrdem, LENTAS, ORDEM, type Fonte, type Linha, type Pedido } from "./fontes.ts";

const FREQ_MS: Record<string, number> = { "6h": 6 * 3600e3, "12h": 12 * 3600e3, "24h": 24 * 3600e3 };
const DAY = 24 * 3600e3;
const TP = "https://api.travelpayouts.com";
/** O Travelpayouts recusou a chave: sem isto a tela diria "nenhum voo encontrado". */
let chaveRecusada = false;

const REGIONS: Record<string, string[]> = {
  EUROPA: ["LIS", "OPO", "MAD", "BCN", "PAR", "ROM", "MIL", "VCE", "LON", "DUB", "AMS", "BRU", "FRA", "MUC", "BER", "ZRH", "VIE", "PRG", "BUD", "ATH"],
  EUA: ["MIA", "FLL", "ORL", "NYC", "BOS", "WAS", "ATL", "CHI", "DFW", "HOU", "LAS", "LAX", "SFO"],
  MEXICO: ["MEX", "CUN", "GDL", "SJD"],
  CANADA: ["YTO", "YMQ", "YVR"],
  CARIBE: ["PUJ", "SDQ", "HAV", "AUA", "CUR", "MBJ", "NAS", "SJU"],
  AMERICA_DO_SUL: ["BUE", "SCL", "LIM", "BOG", "MDE", "CTG", "MVD", "ASU", "UIO"],
  ASIA: ["TYO", "SEL", "BKK", "SIN", "HKG", "KUL", "BJS", "SHA"],
  ORIENTE_MEDIO: ["DXB", "DOH", "IST", "TLV", "CAI"],
  BRASIL: ["SAO", "RIO", "BSB", "SSA", "REC", "FOR", "NAT", "MCZ", "FLN", "POA", "BEL", "MAO"],
};
const REGION_LABEL: Record<string, string> = {
  EUROPA: "Europa", EUA: "Estados Unidos", MEXICO: "México", CANADA: "Canadá", CARIBE: "Caribe",
  AMERICA_DO_SUL: "América do Sul", ASIA: "Ásia", ORIENTE_MEDIO: "Oriente Médio", BRASIL: "Brasil",
};

const AIRLINES: Record<string, [string, string]> = {
  LA: ["LATAM", "latamairlines.com"], G3: ["GOL", "voegol.com.br"], AD: ["Azul", "voeazul.com.br"], TP: ["TAP", "flytap.com"],
  IB: ["Iberia", "iberia.com"], UX: ["Air Europa", "aireuropa.com"], AF: ["Air France", "airfrance.com.br"], KL: ["KLM", "klm.com.br"],
  LH: ["Lufthansa", "lufthansa.com"], LX: ["Swiss", "swiss.com"], BA: ["British Airways", "britishairways.com"], AZ: ["ITA Airways", "ita-airways.com"],
  TK: ["Turkish Airlines", "turkishairlines.com"], EK: ["Emirates", "emirates.com"], QR: ["Qatar Airways", "qatarairways.com"],
  ET: ["Ethiopian", "ethiopianairlines.com"], AA: ["American Airlines", "aa.com"], UA: ["United", "united.com"], DL: ["Delta", "delta.com"],
  CM: ["Copa", "copaair.com"], AV: ["Avianca", "avianca.com"], AR: ["Aerolíneas Argentinas", "aerolineas.com.ar"], H2: ["Sky", "skyairline.com"],
  JA: ["JetSMART", "jetsmart.com"], DM: ["Arajet", "arajet.com"], AM: ["Aeroméxico", "aeromexico.com"], AC: ["Air Canada", "aircanada.com"],
  LO: ["LOT", "lot.com"], SN: ["Brussels", "brusselsairlines.com"], OS: ["Austrian", "austrian.com"], EY: ["Etihad", "etihad.com"],
  SV: ["Saudia", "saudia.com"], MS: ["EgyptAir", "egyptair.com"], AT: ["Royal Air Maroc", "royalairmaroc.com"], KE: ["Korean", "koreanair.com"],
  NH: ["ANA", "ana.co.jp"], JL: ["JAL", "jal.com"], CX: ["Cathay", "cathaypacific.com"], SQ: ["Singapore", "singaporeair.com"],
  VS: ["Virgin Atlantic", "virginatlantic.com"], B6: ["JetBlue", "jetblue.com"], NK: ["Spirit", "spirit.com"], F9: ["Frontier", "flyfrontier.com"],
  WS: ["WestJet", "westjet.com"], "2Z": ["Voepass", "voepass.com.br"],
};

type Stop = { code: string; name: string };
type Offer = {
  origin: string; destination: string; query_dest: string; city: string; depart_at: string | null; return_at: string | null; days: number | null;
  price: number; airline: string | null; airline_name: string; airline_site: string; transfers: number; exact: boolean;
  out_depart: string | null; out_arrive: string | null; out_duration_min: number | null; out_transfers: number; stops_out: Stop[];
  back_depart: string | null; back_arrive: string | null; back_duration_min: number | null; back_transfers: number | null; stops_back: Stop[];
  flight_number: string | null; raw_link: string | null; link: string; flight_number_label: string; primary_link: string;
  google_flights_url: string; skyscanner_url: string; momondo_url: string; kayak_url: string; decolar_url: string; near_date: boolean; source: string; dd?: number;
  year_avg?: number | null; year_min?: number | null; year_samples?: number; year_basis?: string; one_way_fallback?: boolean;
  price_out?: number; price_back?: number; back_airline?: string | null; kiwi_url?: string | null; provider?: string;
};
type MonthStat = { month: string; avg: number; min: number; samples: number };
type Raw = { price: number; month: string; dest: string };

const brl = (n: number) => `R$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const fmtDT = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}` : "—");
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const dayDiff = (a: string, b: string) => Math.round((new Date(b.slice(0, 10)).getTime() - new Date(a.slice(0, 10)).getTime()) / DAY);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** Hoje em São Paulo: em UTC o dia vira às 21h e alertas de hoje eram pausados antes da hora. */
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const addMin = (naive: string | null, min: number | null) => {
  if (!naive || min == null) return null;
  return new Date(new Date(naive + ":00Z").getTime() + min * 60e3).toISOString().slice(0, 16);
};
const dur = (m: number | null) => (m == null ? "" : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()!); }));
}
function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  const end = to.slice(0, 7);
  while (true) {
    const k = `${y}-${String(m).padStart(2, "0")}`;
    out.push(k);
    if (k >= end || out.length > 12) break;
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}
let desligados = new Set<string>(); // buscadores desligados na Gerência (lidos a cada chamada)
async function getJson(u: string) {
  if (desligados.has("travelpayouts") && u.startsWith(TP) && !u.startsWith(`${TP}/data/`)) return null;
  try { const r = await fetch(u); if (r.status === 401 && u.startsWith(TP)) chaveRecusada = true; if (!r.ok) { console.error(`HTTP ${r.status} ${u.split("?")[0]}`); return null; } return await r.json(); }
  catch (e) { console.error("fetch erro:", e instanceof Error ? e.message : e); return null; }
}

// ---------- Dados de referência (cache) ----------
let placesP: Promise<{ airports: Map<string, { name: string; city: string; ok: boolean }>; cities: Map<string, string> }> | null = null;
function places() {
  if (!placesP) placesP = (async () => {
    const [ap, ct] = await Promise.all([getJson(`${TP}/data/pt/airports.json`), getJson(`${TP}/data/pt/cities.json`)]);
    const cities = new Map<string, string>();
    for (const c of Array.isArray(ct) ? ct : []) if (c?.code) cities.set(c.code, c.name || c.name_translations?.en || c.code);
    const airports = new Map<string, { name: string; city: string; ok: boolean }>();
    for (const a of Array.isArray(ap) ? ap : []) if (a?.code) airports.set(a.code, { name: a.name || a.name_translations?.en || a.code, city: a.city_code, ok: a.flightable !== false && (!a.iata_type || a.iata_type === "airport") });
    return { airports, cities };
  })();
  return placesP;
}
async function placeName(code: string) {
  if (code === "MEX" || code === "NLU") return "Cidade do México"; // a lista em português traz "Toluca"
  const { airports, cities } = await places();
  if (cities.has(code)) return cities.get(code)!;
  const a = airports.get(code);
  if (a) return cities.get(a.city) ?? a.name;
  return code;
}
let airlinesP: Promise<Map<string, string>> | null = null;
async function airlineInfo(code: string | null) {
  if (!code) return { name: "Companhia não informada", site: "" };
  const m = AIRLINES[code];
  if (m) return { name: m[0], site: `https://www.${m[1]}` };
  if (!airlinesP) airlinesP = (async () => {
    const d = await getJson(`${TP}/data/pt/airlines.json`);
    const map = new Map<string, string>();
    for (const a of Array.isArray(d) ? d : []) if (a?.code) map.set(a.code, a.name || a.name_translations?.en || a.code);
    return map;
  })();
  const name = (await airlinesP).get(code) ?? code;
  return { name, site: `https://www.google.com/search?q=${encodeURIComponent(`${name} companhia aerea site oficial`)}` };
}

// t=TK1797567000179767410000160 5GRUISTOPO1798...OPOISTGRU
function parseStops(link: string | null): { out: string[]; back: string[] } | null {
  if (!link) return null;
  try {
    const t = new URL("https://x" + link).searchParams.get("t");
    if (!t) return null;
    let s = t.replace(/^[A-Z0-9]{2}(?=\d{26})/, "");
    const segs: string[][] = [];
    const re = /\d{26}([A-Z]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      let letters = m[1];
      const extra = letters.length % 3;
      if (extra) letters = letters.slice(0, letters.length - extra);
      const codes = letters.match(/.{3}/g) ?? [];
      if (codes.length >= 2) segs.push(codes.slice(1, -1));
    }
    if (!segs.length) return null;
    return { out: segs[0], back: segs[1] ?? [] };
  } catch { return null; }
}

function ddmm(d: string) { return d.slice(8, 10) + d.slice(5, 7); }
function buildLinks(o: Offer, marker?: string) {
  const extra = `currency=brl&locale=pt${marker ? `&marker=${encodeURIComponent(marker)}` : ""}`;
  if (o.raw_link) o.link = `https://www.aviasales.com${o.raw_link}${o.raw_link.includes("?") ? "&" : "?"}${extra}`;
  else if (o.depart_at) o.link = `https://www.aviasales.com/search/${o.origin}${ddmm(o.depart_at)}${o.destination}${o.return_at ? ddmm(o.return_at) : ""}1?${extra}`;
  else o.link = `https://www.aviasales.com/?${extra}`;
  const dep = o.depart_at ?? "", ret = o.return_at;
  const q = `Flights from ${o.origin} to ${o.destination} on ${dep}${ret ? ` through ${ret}` : ""}`;
  o.google_flights_url = `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}&curr=BRL&hl=pt-BR&gl=BR`;
  o.primary_link = o.google_flights_url;
  const yymmdd = (d: string) => d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10);
  o.skyscanner_url = `https://www.skyscanner.com.br/transporte/passagens-aereas/${o.origin.toLowerCase()}/${o.destination.toLowerCase()}/${yymmdd(dep)}/${ret ? `${yymmdd(ret)}/` : ""}?adultsv2=1&cabinclass=economy&preferdirects=false`;
  o.momondo_url = `https://www.momondo.com.br/flight-search/${o.origin}-${o.destination}/${dep}${ret ? `/${ret}` : ""}?sort=price_a`;
  o.kayak_url = `https://www.kayak.com.br/flights/${o.origin}-${o.destination}/${dep}${ret ? `/${ret}` : ""}?sort=price_a&currency=BRL`;
  o.decolar_url = `https://www.decolar.com/shop/flights/results/${ret ? "roundtrip" : "oneway"}/${o.origin}/${o.destination}/${dep}${ret ? `/${ret}` : ""}/1/0/0`;
  o.flight_number_label = o.airline && o.flight_number ? `${o.airline} ${o.flight_number}` : "Nº do voo não informado pela fonte";
}

function toOffer(o: any, origin: string, d: string, exactDep?: string | null, exactRet?: string | null): Offer {
  const dep = o.departure_at ? String(o.departure_at).slice(0, 16) : null;
  const ret = o.return_at ? String(o.return_at).slice(0, 16) : null;
  const depD = dep?.slice(0, 10) ?? null, retD = ret?.slice(0, 10) ?? null;
  const dto = o.duration_to != null ? Number(o.duration_to) : null;
  const dback = o.duration_back != null ? Number(o.duration_back) : null;
  return {
    origin, destination: o.destination ?? d, query_dest: d, city: "", depart_at: depD, return_at: retD,
    days: depD && retD ? dayDiff(depD, retD) : null, price: Number(o.price), airline: o.airline ?? null, airline_name: "", airline_site: "",
    transfers: Number(o.transfers ?? 0), exact: !!exactDep && depD === exactDep && (!exactRet || retD === exactRet),
    out_depart: dep && dep.length > 10 ? dep : null, out_arrive: dep && dep.length > 10 ? addMin(dep, dto) : null, out_duration_min: dto,
    out_transfers: Number(o.transfers ?? 0), stops_out: [],
    back_depart: ret && ret.length > 10 ? ret : null, back_arrive: ret && ret.length > 10 ? addMin(ret, dback) : null, back_duration_min: ret ? dback : null,
    back_transfers: ret ? Number(o.return_transfers ?? o.transfers ?? 0) : null, stops_back: [],
    flight_number: o.flight_number != null && String(o.flight_number) !== "" ? String(o.flight_number) : null, raw_link: o.link ?? null, link: "",
    flight_number_label: "", primary_link: "", google_flights_url: "", skyscanner_url: "", momondo_url: "", kayak_url: "", decolar_url: "", near_date: false, source: "travelpayouts",
  };
}

async function enrich(o: Offer, marker?: string) {
  o.city = await placeName(o.destination);
  const ai = await airlineInfo(o.airline);
  o.airline_name = ai.name; o.airline_site = ai.site;
  const st = parseStops(o.raw_link);
  if (st) {
    o.stops_out = await Promise.all(st.out.map(async (c) => ({ code: c, name: await placeName(c) })));
    o.stops_back = await Promise.all(st.back.map(async (c) => ({ code: c, name: await placeName(c) })));
  }
  buildLinks(o, marker);
}

// ---------- Média do último ano ----------
async function upsertStats(supabase: any, origin: string, raw: Raw[]) {
  const today = hojeSP();
  const g = new Map<string, number[]>();
  for (const r of raw) if (r.price > 0 && r.month) { const k = `${r.dest}|${r.month}`; (g.get(k) ?? g.set(k, []).get(k)!).push(r.price); }
  const rows = [...g.entries()].map(([k, ps]) => {
    const [destination, month] = k.split("|");
    return { origin, destination, month, sample_date: today, avg_price: Math.round(ps.reduce((s, x) => s + x, 0) / ps.length), min_price: Math.min(...ps), samples: ps.length, updated_at: new Date().toISOString() };
  });
  if (!rows.length) return;
  const { error } = await supabase.from("route_price_stats").upsert(rows, { onConflict: "origin,destination,month,sample_date" });
  if (error) console.error("route_price_stats:", error.message);
}

const yearCache = new Map<string, Promise<{ year_avg: number | null; year_min: number | null; year_samples: number; year_basis: string }>>();
function yearStats(supabase: any, tp: string, origin: string, dest: string, month: string) {
  const key = `${origin}|${dest}|${month}`;
  if (!yearCache.has(key)) yearCache.set(key, (async () => {
    const [y, m] = month.split("-");
    const prev = `${Number(y) - 1}-${m}`;
    const since = ymd(new Date(Date.now() - 365 * DAY));
    const { data } = await supabase.from("route_price_stats").select("avg_price,min_price,samples,sample_date")
      .eq("origin", origin).eq("destination", dest).in("month", [month, prev]).gte("sample_date", since);
    const rows = (data ?? []) as any[];
    let w = 0, sum = 0, mn = Infinity;
    for (const r of rows) { const n = Number(r.samples) || 1; w += n; sum += Number(r.avg_price) * n; mn = Math.min(mn, Number(r.min_price)); }
    const days = new Set(rows.map((r) => r.sample_date)).size;
    if (days >= 7 && w) return { year_avg: Math.round(sum / w), year_min: mn, year_samples: w, year_basis: "historico" };
    const mm = await getJson(`${TP}/v2/prices/month-matrix?${new URLSearchParams({ currency: "brl", origin, destination: dest, month: `${month}-01`, show_to_affiliates: "true", token: tp })}`);
    for (const o of Array.isArray(mm?.data) ? mm.data : []) { const v = Number(o.value ?? o.price); if (v > 0) { w++; sum += v; mn = Math.min(mn, v); } }
    return w ? { year_avg: Math.round(sum / w), year_min: mn, year_samples: w, year_basis: "referencia_atual" } : { year_avg: null, year_min: null, year_samples: 0, year_basis: "referencia_atual" };
  })());
  return yearCache.get(key)!;
}

// ---------- Busca ----------
const cityOf = async (c: string) => (await places()).airports.get(c)?.city || c;

// ---------- Google Voos ao vivo (opcional, SerpAPI) ----------
// Recreated only when configuration changes; persistent quota is never kept in memory.
let serpRunner: ReturnType<typeof createSerpReserve> | undefined;
let serpConfigured = false;
function serpLive(db: any, a: any, scheduled: boolean) {
  const key = Deno.env.get("SERPAPI_KEY");
  if (!serpRunner || serpConfigured !== !!key) {
    serpConfigured = !!key;
    serpRunner = createSerpReserve({ db, key });
  }
  return serpRunner(a, scheduled);
}

// ---------- Outras fontes gratuitas (fontes.ts), na ordem ORDEM ----------
const fontes = criarFontes({ apify: Deno.env.get("APIFY_TOKEN"), hasdata: Deno.env.get("HASDATA_API_KEY") }, airportsFor);
let inicioRodada = 0; // começo da verificação automática (a função morre aos 150 s)
const fontesCache = new Map<string, { em: number; linhas: Linha[] }>();
async function consultarFonte(db: any, f: Exclude<Fonte, "serpapi">, p: Pedido): Promise<Linha[]> {
  if (!fontes.ligada(f)) return [];
  const ck = `${f}|${JSON.stringify(p)}`, g = fontesCache.get(ck);
  if (g && Date.now() - g.em < 6 * 3600e3) return g.linhas;
  // Conta a busca ANTES de chamar; sem resposta do banco, não chama (nunca passa da cota grátis).
  const { data, error } = await db.rpc("fonte_voo_reserve", { p_fonte: f });
  if (error || !data?.allowed) { console.log(`[${f}] pulada: ${error ? "cota indisponível" : data?.reason}`); return []; }
  const r = await fontes.consultar(f, p);
  console.log(`[${f}] ${p.origem}→${p.destino} ${p.ida}: ${r.ok ? `${r.linhas.length} voos` : `falhou (${r.erro})`}`);
  if (r.bloqueio) await db.rpc("fonte_voo_reserve", { p_fonte: f, p_bloqueio: r.bloqueio });
  if (r.ok) fontesCache.set(ck, { em: Date.now(), linhas: r.linhas });
  return r.linhas;
}

// ---------- Variações de aeroporto/cidade ----------
const NEARBY: Record<string, string[]> = { SAO: ["VCP"], GRU: ["VCP"], CGH: ["VCP"], VCP: ["SAO"], MIA: ["FLL"], FLL: ["MIA"],
  // Cidades sem voo comercial regular: procura nos aeroportos que atendem a região.
  SOD: ["VCP", "SAO"], QSC: ["VCP", "SAO"], SJK: ["SAO"], SSZ: ["SAO"], GUJ: ["SAO"] };
async function variants(code: string, max = 6) {
  const c = await cityOf(code);
  const { airports } = await places();
  const aps: string[] = [];
  for (const [k, v] of airports) { if (v.city === c && v.ok) aps.push(k); if (aps.length >= 3) break; }
  return [...new Set([code, c, ...aps, ...(NEARBY[code] ?? []), ...(NEARBY[c] ?? [])])].slice(0, max);
}

// ---------- Endpoints (normalizados para o formato do prices_for_dates) ----------
type Q = { orig: string; dq: string; d: string; m: string; rm: string | null; oneWay: boolean | null; direct: boolean; dep?: string | null; ret?: string | null };
const objVals = (x: any) => (x && typeof x === "object" ? (Array.isArray(x) ? x : Object.values(x)) : []) as any[];
const fromMatrix = (o: any, src: string) => ({
  departure_at: o.depart_date, return_at: o.return_date || null, price: Number(o.value ?? o.price), transfers: o.number_of_changes ?? 0,
  airline: o.airline ?? null, destination: o.destination, _src: src,
});
const ENDPOINTS: Record<string, (tp: string, q: Q) => Promise<any[]>> = {
  prices_for_dates: async (tp, q) => {
    const p: Record<string, string> = { origin: q.orig, destination: q.dq, departure_at: q.m, currency: "brl", sorting: "price", unique: "false", limit: "1000", token: tp };
    if (q.oneWay != null) p.one_way = String(q.oneWay);
    if (q.rm && q.oneWay !== true) p.return_at = q.rm;
    if (q.direct) p.direct = "true";
    const b = await getJson(`${TP}/aviasales/v3/prices_for_dates?${new URLSearchParams(p)}`);
    return (Array.isArray(b?.data) ? b.data : []).map((o: any) => ({ ...o, _src: "prices_for_dates" }));
  },
  grouped_prices: async (tp, q) => {
    const p: Record<string, string> = { origin: q.orig, destination: q.dq, departure_at: q.m, group_by: "departure_at", currency: "brl", token: tp };
    if (q.rm && q.oneWay !== true) p.return_at = q.rm;
    if (q.direct) p.direct = "true";
    const b = await getJson(`${TP}/aviasales/v3/grouped_prices?${new URLSearchParams(p)}`);
    return objVals(b?.data).map((o: any) => ({ ...o, _src: "grouped_prices" }));
  },
  calendar: async (tp, q) => {
    const p: Record<string, string> = { origin: q.orig, destination: q.dq, depart_date: q.m, calendar_type: "departure_date", currency: "brl", token: tp };
    if (q.rm && q.oneWay !== true) p.return_date = q.rm;
    const b = await getJson(`${TP}/v1/prices/calendar?${new URLSearchParams(p)}`);
    return objVals(b?.data).map((o: any) => ({ ...o, _src: "calendar" }));
  },
  latest: async (tp, q) => {
    const p: Record<string, string> = { origin: q.orig, destination: q.dq, beginning_of_period: `${q.m}-01`, period_type: "month", currency: "brl", sorting: "price", limit: "1000", show_to_affiliates: "true", token: tp };
    if (q.oneWay != null) p.one_way = String(q.oneWay);
    const b = await getJson(`${TP}/v2/prices/latest?${new URLSearchParams(p)}`);
    return objVals(b?.data).map((o: any) => fromMatrix(o, "latest"));
  },
  month_matrix: async (tp, q) => {
    const b = await getJson(`${TP}/v2/prices/month-matrix?${new URLSearchParams({ currency: "brl", origin: q.orig, destination: q.dq, month: `${q.m}-01`, show_to_affiliates: "true", token: tp })}`);
    return objVals(b?.data).map((o: any) => fromMatrix(o, "month_matrix"));
  },
  // Versão nova do "latest": agrupa por data e traz combinações que as outras consultas não trazem.
  latest_v3: async (tp, q) => {
    const p: Record<string, string> = { origin: q.orig, destination: q.dq, beginning_of_period: `${q.m}-01`, period_type: "month", group_by: "dates", currency: "brl", sorting: "price", limit: "100", page: "1", token: tp };
    if (q.oneWay != null) p.one_way = String(q.oneWay);
    const b = await getJson(`${TP}/aviasales/v3/get_latest_prices?${new URLSearchParams(p)}`);
    return objVals(b?.data).map((o: any) => fromMatrix(o, "latest_v3"));
  },
  // Semana ao redor das datas pedidas (só com ida e volta exatas).
  week_matrix: async (tp, q) => {
    if (!q.dep || !q.ret) return [];
    const b = await getJson(`${TP}/v2/prices/week-matrix?${new URLSearchParams({ currency: "brl", origin: q.orig, destination: q.dq, depart_date: q.dep, return_date: q.ret, show_to_affiliates: "true", token: tp })}`);
    return objVals(b?.data).map((o: any) => fromMatrix(o, "week_matrix"));
  },
};

async function search(supabase: any, a: any, tp: string, marker?: string, maxDests = 20, scheduled = false) {
  const dests: string[] = (a.destination_type === "region" ? (REGIONS[a.destination] ?? []) : [a.destination]).slice(0, maxDests);
  const maxStops = a.max_stops && a.max_stops !== "any" ? Number(a.max_stops) : null;
  const stopsOk = (o: any) => maxStops == null || (Number(o.transfers ?? 0) <= maxStops && Number(o.return_transfers ?? 0) <= maxStops);
  const raw: Raw[] = [];
  let all: Offer[] = [];
  const today = hojeSP();
  const origC = await cityOf(a.origin);
  const origins = [...new Set([a.origin, origC])];

  const flex = a.search_mode === "flexible" && !!a.depart_from && !!a.depart_to;
  const dep0: string | null = flex ? a.depart_from : a.departure_date ?? null;
  const ret0: string | null = flex ? null : a.return_date || null;
  const windowMonths: string[] = flex ? monthsBetween(a.depart_from, a.depart_to) : dep0 ? [dep0.slice(0, 7)] : [];
  const wantRet = flex ? !!a.trip_days : !!ret0;
  const rm = ret0 ? ret0.slice(0, 7) : null;
  const tripDays = Number(a.trip_days ?? 0), tripFlex = Number(a.trip_days_flex ?? 1);

  // Além de ~11 meses as companhias não vendem: nem consulta (mesmo limite em src/lib/antecedencia.ts).
  const cedo = !!dep0 && dayDiff(today, dep0) > 350;

  // Coleta de candidatos
  const cands: { o: any; d: string; orig: string }[] = [];
  const counts: Record<string, number> = {};
  const done = new Set<string>();
  const run = async (ep: string, q: Q) => {
    const k = `${ep}|${q.orig}|${q.dq}|${q.m}|${q.rm}|${q.oneWay}`;
    if (done.has(k) || done.size >= 120) return; // limite total de requisições
    done.add(k);
    const rows = await ENDPOINTS[ep](tp, q);
    counts[ep] = (counts[ep] ?? 0) + rows.length;
    console.log(`[${ep}] ${q.orig}→${q.dq} ${q.m}${q.rm ? `/${q.rm}` : ""}${q.oneWay != null ? ` one_way=${q.oneWay}` : ""}: ${rows.length} linhas${rows[0] ? ` (ex.: ${String(rows[0].departure_at ?? "").slice(0, 10)} R$ ${rows[0].price})` : ""}`);
    for (const o of rows) {
      const dep = String(o.departure_at ?? "").slice(0, 10);
      if (!dep || !(Number(o.price) > 0)) continue;
      raw.push({ price: Number(o.price), month: dep.slice(0, 7), dest: q.d });
      cands.push({ o: { ...o, return_at: o.return_at || null, destination: o.destination ?? q.d }, d: q.d, orig: q.orig });
    }
  };
  const build = async (origs: string[], destVar: (d: string) => Promise<string[]>, oneWays: (boolean | null)[], dl: string[]) => {
    const qs: Q[] = [];
    for (const orig of origs) for (const d of dl) for (const dq of await destVar(d)) for (const m of windowMonths) for (const ow of oneWays)
      qs.push({ orig, dq, d, m, rm, oneWay: ow, direct: a.max_stops === "0", dep: flex ? null : dep0, ret: ret0 });
    return qs.slice(0, 120);
  };

  // Níveis de aceitação (do mais fiel ao mais relaxado)
  const levels = flex ? 5 : 4;
  const accept = (o: any, l: number) => {
    const dep = String(o.departure_at ?? "").slice(0, 10);
    const r = o.return_at ? String(o.return_at).slice(0, 10) : "";
    if (!dep || dep < today || !stopsOk(o)) return false;
    if (r && r <= dep) return false;
    if (flex) {
      if (l < 4 && (dep < a.depart_from || dep > a.depart_to)) return false;
      if (l >= 4) return windowMonths.includes(dep.slice(0, 7));
      if (l === 3) return true; // qualquer duração, inclusive só ida
      if (wantRet && !r) return false;
      if (!tripDays || l === 2) return true;
      const days = dayDiff(dep, r);
      const f = l === 0 ? tripFlex : Math.max(tripFlex, 5);
      return days >= tripDays - f && days <= tripDays + f;
    }
    const tol = l === 0 ? 3 : l === 1 ? 7 : Infinity;
    if (tol === Infinity) { if (dep.slice(0, 7) !== windowMonths[0]) return false; }
    else if (Math.abs(dayDiff(dep0!, dep)) > tol) return false;
    if (ret0 && l < 3) { if (!r) return false; if (tol !== Infinity && Math.abs(dayDiff(ret0, r)) > tol) return false; }
    return true;
  };
  const mk = (c: { o: any; d: string; orig: string }, l: number) => {
    const off = toOffer(c.o, c.orig, c.d, flex ? null : dep0, ret0);
    off.source = c.o._src ?? "travelpayouts";
    off.one_way_fallback = wantRet && !off.return_at;
    if (flex) { off.dd = l; off.near_date = l > 0; }
    else {
      off.dd = off.depart_at ? Math.abs(dayDiff(dep0!, off.depart_at)) : 99;
      const retFar = ret0 ? !off.return_at || Math.abs(dayDiff(ret0, off.return_at)) > 3 : false;
      off.near_date = off.dd > 3 || retFar;
    }
    if (off.one_way_fallback) off.near_date = true;
    return off;
  };
  const pick = () => {
    const seen = new Set<string>();
    const accepted = Array.from({ length: levels }, (_, l) => cands.filter((c) => accept(c.o, l)).map((c) => mk(c, l))
      .filter((o) => { const k = `${o.origin}|${o.destination}|${o.depart_at}|${o.return_at}|${o.airline}|${o.price}`; if (seen.has(k)) return false; seen.add(k); return true; }));
    return mergeOfferLevels(accepted, wantRet);
  };

  // Reserva somente depois de todos os passos da Travelpayouts.
  const liveOffers: Offer[] = [];
  let serpStatus = "not_needed", serpActive = false;
  const take = () => [...liveOffers, ...pick()];

  if (windowMonths.length && !cedo) {
    const self = async (d: string) => [d];
    const base = !wantRet;
    // 1) prices_for_dates, aeroporto pedido
    await pool(await build([a.origin], self, [base], dests), 4, (q) => run("prices_for_dates", q));
    all = take();
    // 2) sem one_way e com one_way invertido (aceita só ida)
    if (compatibleOffers(all, wantRet).length < 5) { await pool(await build([a.origin], self, [null, !base], dests), 4, (q) => run("prices_for_dates", q)); all = take(); }
    // 3) variações de cidade/aeroporto (GRU/CGH/VCP↔SAO, MIA↔FLL…)
    const ov = await variants(a.origin, 4);
    const dv = async (d: string) => variants(d, a.destination_type === "region" ? 2 : 4);
    const dl = dests.slice(0, a.destination_type === "region" ? 5 : 1);
    if (compatibleOffers(all, wantRet).length < 5) { await pool(await build(ov, dv, [base, null], dl), 6, (q) => run("prices_for_dates", q)); all = take(); }
    // 4) outros endpoints
    for (const ep of ["grouped_prices", "calendar", "latest", "latest_v3", "week_matrix", "month_matrix"]) {
      if (compatibleOffers(all, wantRet).length >= 5) break;
      await pool(await build(ov, dv, [ep.startsWith("latest") ? base : null], dl), 6, (q) => run(ep, q));
      all = take();
    }
  }
  console.log("Linhas por endpoint:", JSON.stringify(counts), `candidatos=${cands.length} ofertas=${all.length}`);

  if (!compatibleOffers(all, wantRet).filter((o) => o.source !== "month_stats").length && dests[0]) {
    const datas = cedo ? null : reserveDates(a);
    const noites = flex && tripDays ? { noitesDe: Math.max(1, tripDays - tripFlex), noitesAte: tripDays + tripFlex } : { noitesDe: null, noitesAte: null };
    const serve = (rows: any[]) => rows.filter((o) => stopsOk(o) && (!wantRet || !!o.return_at));
    const achado = !datas ? { fonte: null, linhas: [] as any[] } : await emOrdem<any>(ORDEM.filter((f) => !desligados.has(f)).map((fonte) => ({ fonte, buscar: async () => {
      if (fonte === "serpapi") {
        const reserve = await serpLive(supabase, { ...a, destination: dests[0] }, scheduled);
        serpStatus = reserve.status;
        return serve(reserve.rows);
      }
      if (LENTAS.includes(fonte) && (!scheduled || Date.now() - inicioRodada > 60_000)) return [];
      return serve(await consultarFonte(supabase, fonte, { origem: a.origin, destino: dests[0], ida: datas.dep, volta: datas.ret, aproximado: datas.near, maxParadas: a.max_stops,
        periodo: flex ? { de: a.depart_from < today ? today : a.depart_from, ate: a.depart_to, ...noites } : null }));
    } })), 45_000);
    for (const o of achado.linhas) {
      const off = toOffer(o, o._from ?? a.origin, dests[0], flex ? null : dep0, ret0);
      off.source = achado.fonte === "kiwi" ? "kiwi" : "google_live"; off.near_date = !!o._near;
      off.provider = achado.fonte ?? undefined; off.kiwi_url = o._kiwi_url ?? null;
      if (o._layovers_back) off.stops_back = o._layovers_back;
      off.out_arrive = o._arrive ?? off.out_arrive; off.stops_out = o._layovers; off.dd = 0;
      liveOffers.push(off);
    }
    serpActive = liveOffers.length > 0;
    all = take();
  }

  // Ida e volta compradas separadas: quando a fonte só tem tarifas SÓ IDA, busca a volta (destino→origem)
  // também só ida e soma as duas. Preços reais da Travelpayouts; no máximo 6 chamadas extras por alerta.
  if (wantRet && dep0 && !compatibleOffers(all, wantRet).filter((o) => o.source !== "month_stats").length) {
    const depOk = (dep: string) => dep >= today && (flex ? dep >= a.depart_from && dep <= a.depart_to : Math.abs(dayDiff(dep0, dep)) <= 3);
    const outs = cands.filter((c) => !c.o.return_at && stopsOk(c.o) && depOk(String(c.o.departure_at ?? "").slice(0, 10)))
      .sort((x, y) => Number(x.o.price) - Number(y.o.price));
    const backWin = (dep: string): [string, string] => {
      if (flex) { const lo = Math.max(1, tripDays - tripFlex), hi = tripDays + tripFlex; return [ymd(new Date(new Date(dep).getTime() + lo * DAY)), ymd(new Date(new Date(dep).getTime() + hi * DAY))]; }
      return [ymd(new Date(new Date(ret0!).getTime() - 3 * DAY)), ymd(new Date(new Date(ret0!).getTime() + 3 * DAY))];
    };
    const destsOut = [...new Set(outs.map((c) => String(c.o.destination ?? c.d)))].slice(0, 2);
    const backs: any[] = [];
    let calls = 0;
    for (const d of destsOut) {
      const months = new Set<string>();
      for (const c of outs.filter((x) => String(x.o.destination ?? x.d) === d).slice(0, 5)) {
        const [lo, hi] = backWin(String(c.o.departure_at).slice(0, 10)); months.add(lo.slice(0, 7)); months.add(hi.slice(0, 7));
      }
      for (const m of [...months].slice(0, 2)) for (const to of origins.slice(0, 2)) {
        if (calls >= 6) break;
        calls++;
        try {
          const rows = await ENDPOINTS.prices_for_dates(tp, { orig: d, dq: to, d, m, rm: null, oneWay: true, direct: a.max_stops === "0" });
          for (const r of rows) if (Number(r.price) > 0 && !r.return_at && stopsOk(r)) backs.push({ ...r, _from: d });
        } catch (e) { console.log(`[combo] volta ${d}→${to} ${m} falhou: ${e}`); }
      }
    }
    const combos: Offer[] = [];
    for (const c of outs.slice(0, 30)) {
      const dep = String(c.o.departure_at).slice(0, 10), d = String(c.o.destination ?? c.d);
      const [lo, hi] = backWin(dep);
      const b = backs.filter((r) => r._from === d).filter((r) => { const rd = String(r.departure_at ?? "").slice(0, 10); return rd > dep && rd >= lo && rd <= hi; })
        .sort((x, y) => Number(x.price) - Number(y.price))[0];
      if (!b) continue;
      const off = toOffer({ ...c.o, link: null, return_at: b.departure_at, duration_back: b.duration_to ?? b.duration ?? null, return_transfers: b.transfers ?? 0, price: Number(c.o.price) + Number(b.price) }, c.orig, c.d, flex ? null : dep0, ret0);
      off.source = "combo_one_way"; off.one_way_fallback = false;
      off.price_out = Number(c.o.price); off.price_back = Number(b.price); off.back_airline = b.airline ?? null;
      off.transfers = Math.max(Number(c.o.transfers ?? 0), Number(b.transfers ?? 0));
      if (flex) { off.dd = 0; off.near_date = false; }
      else { off.dd = Math.abs(dayDiff(dep0, dep)); off.near_date = off.dd > 3 || Math.abs(dayDiff(ret0!, off.return_at!)) > 3; }
      combos.push(off);
      if (combos.length >= 10) break;
    }
    console.log(`[combo] idas=${outs.length} voltas=${backs.length} chamadas=${calls} combinações=${combos.length}`);
    if (combos.length) all = [...combos, ...all];
  }

  // Estatísticas do período
  const statsFrom = (rows: Raw[]) => windowMonths.map((m) => {
    const ps = rows.filter((r) => r.month === m && r.price > 0).map((r) => r.price);
    return ps.length ? { month: m, avg: Math.round(ps.reduce((s, x) => s + x, 0) / ps.length), min: Math.min(...ps), samples: ps.length } : null;
  }).filter(Boolean) as MonthStat[];
  let monthStats = statsFrom(raw);
  if (!monthStats.length && windowMonths.length) {
    const fb: Raw[] = [];
    for (const orig of origins) {
      await pool(dests.slice(0, 5).flatMap((d) => windowMonths.map((m) => ({ d, m }))), 4, async ({ d, m }) => {
        const body = await getJson(`${TP}/v2/prices/month-matrix?${new URLSearchParams({ currency: "brl", origin: orig, destination: d, month: `${m}-01`, show_to_affiliates: "true", token: tp })}`);
        for (const o of Array.isArray(body?.data) ? body.data : []) {
          const v = Number(o.value ?? o.price);
          if (v > 0) fb.push({ price: v, month: String(o.depart_date ?? m).slice(0, 7), dest: d });
        }
      });
      if (fb.length) break;
    }
    console.log(`[month_matrix stats] ${fb.length} linhas`);
    monthStats = statsFrom(fb);
  }
  if (!monthStats.length && windowMonths.length) {
    const destSet = new Set(dests);
    for (const d of dests) destSet.add(await cityOf(d));
    const { data } = await supabase.from("route_price_stats").select("month,avg_price,min_price,samples")
      .in("origin", origins).in("destination", [...destSet]).in("month", windowMonths).gte("sample_date", ymd(new Date(Date.now() - 30 * DAY)));
    const rows = (data ?? []) as any[];
    console.log(`[route_price_stats] ${rows.length} linhas`);
    monthStats = windowMonths.map((m) => {
      const rs = rows.filter((r) => r.month === m);
      let w = 0, sum = 0, mn = Infinity;
      for (const r of rs) { const n = Number(r.samples) || 1; w += n; sum += Number(r.avg_price) * n; mn = Math.min(mn, Number(r.min_price)); }
      return w ? { month: m, avg: Math.round(sum / w), min: mn, samples: w } : null;
    }).filter(Boolean) as MonthStat[];
  }
  await upsertStats(supabase, a.origin, raw);

  // Último recurso: oferta de referência a partir do mínimo do mês
  if (!all.length && monthStats.length && dep0) {
    const ms = [...monthStats].sort((x, y) => x.min - y.min)[0];
    const depRef = flex ? a.depart_from : dep0;
    const retRef = null; // Estatísticas mensais não comprovam uma tarifa de ida e volta.
    const ref = toOffer({ departure_at: depRef, return_at: retRef, price: ms.min, airline: null, transfers: 0, destination: dests[0] }, a.origin, dests[0], dep0, ret0);
    ref.near_date = true; ref.source = "month_stats"; ref.dd = 0; ref.one_way_fallback = wantRet;
    console.log(`Oferta de referência (month_stats ${ms.month}): ${ms.min}`);
    all = [ref];
  }

  // Dedupe + ordenação (datas exatas primeiro)
  const seen = new Set<string>();
  all = all.filter((o) => o.price > 0).sort((x, y) => x.price - y.price)
    .filter((o) => { const k = `${o.destination}|${o.depart_at}|${o.return_at}|${o.airline}|${o.price}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const nd = (o: Offer) => (o.near_date ? o.dd ?? 0 : 0);
  const compare = (x: Offer, y: Offer) => Number(!!x.one_way_fallback) - Number(!!y.one_way_fallback) || (Number(y.exact) - Number(x.exact)) || (nd(x) - nd(y)) || (x.price - y.price);
  const ranked = [...all].sort(compare);

  // Top 5: 1 por companhia, depois completar
  const top: Offer[] = [];
  const usedAir = new Set<string>();
  for (const o of ranked) { if (top.length >= 5) break; const k = o.airline ?? "?"; if (!usedAir.has(k)) { usedAir.add(k); top.push(o); } }
  for (const o of ranked) { if (top.length >= 5) break; if (!top.includes(o)) top.push(o); }
  const topSorted = top.sort(compare);
  const summary = priceSummary(all, wantRet);
  if (summary.best && !topSorted.includes(summary.best)) { if (topSorted.length < 5) topSorted.push(summary.best); else topSorted[4] = summary.best; topSorted.sort(compare); }

  // Menor por companhia
  const byAir = new Map<string, Offer>();
  for (const o of [...all].sort((x, y) => Number(!!x.one_way_fallback) - Number(!!y.one_way_fallback) || x.price - y.price)) { const k = o.airline ?? "?"; if (!byAir.has(k)) byAir.set(k, o); }
  const byAirlineOffers = [...byAir.values()].slice(0, 15);

  // Nada para o período pedido: mostra o mais barato de até 4 meses vizinhos (só informação: não vira "melhor preço"
  // nem dispara aviso). Ex.: SAO→MDZ sem preço em junho, com preço em abril.
  const otherDates: Offer[] = [];
  if (!scheduled && dep0 && dests[0] && !summary.best) {
    let [y, m] = dep0.split("-").map(Number);
    // Cedo demais: a referência é a mesma época do ano mais próximo que já está à venda.
    while (cedo && dayDiff(today, `${y}-${String(m).padStart(2, "0")}-01`) > 330) y--;
    const regiao = a.destination_type === "region";
    const alvos = regiao ? dests.slice(0, 4) : [dests[0]];
    const meses = (cedo ? [0, -1, 1] : regiao ? [-1, 1] : [-1, 1, -2, 2]).map((d) => ymd(new Date(Date.UTC(y, m - 1 + d, 15))).slice(0, 7)).filter((k) => k >= today.slice(0, 7) && !windowMonths.includes(k));
    const saidas = (await variants(a.origin, 6)).filter((c) => c === a.origin || c === origC || (NEARBY[a.origin] ?? []).includes(c)).slice(0, regiao ? 1 : 3);
    const dias = ret0 ? dayDiff(dep0, ret0) : tripDays;
    await pool(alvos.flatMap((d) => meses.map((mes) => ({ d, mes }))), 4, async ({ d: alvo, mes }) => {
      const achados: { o: any; orig: string }[] = [];
      for (const ep of ["prices_for_dates", "latest", "latest_v3"]) {
        for (const orig of saidas) {
          const rows = await ENDPOINTS[ep](tp, { orig, dq: alvo, d: alvo, m: mes, rm: null, oneWay: !wantRet, direct: a.max_stops === "0" });
          for (const o of rows) {
            const dep = String(o.departure_at ?? "").slice(0, 10), r = o.return_at ? String(o.return_at).slice(0, 10) : "";
            if (dep < today || dep.slice(0, 7) !== mes || !(Number(o.price) > 0) || !stopsOk(o) || (wantRet && !(r > dep))) continue;
            if (wantRet && dias && Math.abs(dayDiff(dep, r) - dias) > 5) continue;
            achados.push({ o, orig });
          }
        }
        if (achados.length) break;
      }
      const melhor = achados.sort((p, q) => Number(p.o.price) - Number(q.o.price))[0];
      if (melhor) { const off = toOffer(melhor.o, melhor.orig, alvo); off.near_date = true; otherDates.push(off); }
    });
    otherDates.sort((p, q) => p.price - q.price);
    otherDates.splice(5);
  }

  await Promise.all([...new Set([...topSorted, ...byAirlineOffers, ...otherDates])].map((o) => enrich(o, marker)));
  await Promise.all(topSorted.map(async (o) => {
    const ys = await yearStats(supabase, tp, a.origin, o.query_dest, (o.depart_at ?? windowMonths[0] ?? "").slice(0, 7));
    Object.assign(o, ys);
  }));

  const by_airline = byAirlineOffers.map((o) => ({
    code: o.airline, name: o.airline_name, site: o.airline_site, price: o.price, depart: o.depart_at, return: o.return_at,
    transfers: o.transfers, stops: o.stops_out, destination: o.destination, city: o.city, link: o.link, flight_number_label: o.flight_number_label,
    primary_link: o.primary_link, google_flights_url: o.google_flights_url, skyscanner_url: o.skyscanner_url, momondo_url: o.momondo_url, kayak_url: o.kayak_url, decolar_url: o.decolar_url, kiwi_url: o.kiwi_url ?? null, near_date: !!o.near_date, source: o.source, one_way_fallback: !!o.one_way_fallback,
  }));
  const clean = (o: Offer) => { const { raw_link: _r, exact: _e, query_dest: _q, dd: _d, ...rest } = o; return rest; };
  const offers = topSorted.map(clean);
  const cheapest = summary.best;
  return {
    offers, top3: offers.slice(0, 3), by_airline, month_stats: monthStats, period_avg: summary.avg, period_min: summary.min, samples: summary.samples,
    best_price: cheapest?.price ?? null, best_airline: cheapest ? `${cheapest.airline_name} (${cheapest.airline ?? "—"})` : null,
    best_flight_number: cheapest?.flight_number_label ?? null,
    best_link: cheapest?.primary_link ?? null, best_google_flights_url: cheapest?.google_flights_url ?? null,
    best_skyscanner_url: cheapest?.skyscanner_url ?? null, best_momondo_url: cheapest?.momondo_url ?? null,
    best_kayak_url: cheapest?.kayak_url ?? null, best_decolar_url: cheapest?.decolar_url ?? null, best_source: cheapest?.source ?? null,
    other_dates: otherDates.map(clean), too_far: cedo,
    serpapi_active: serpActive, serpapi_status: serpStatus,
  };
}

async function processAlert(supabase: any, a: any, tp: string, opts: { notify: boolean; brevoKey?: string; sender?: string; marker?: string; live?: boolean }) {
  const r = await search(supabase, a, tp, opts.marker, 20, !opts.live);
  const nowIso = new Date().toISOString();
  const update: Record<string, unknown> = { last_checked_at: nowIso, last_offers: r.offers, month_stats: r.month_stats, last_price: r.best_price };
  // Optional schema may still be provisioning: do not let it break Travelpayouts updates.
  if (r.serpapi_status !== "disabled" && r.serpapi_status !== "storage_unavailable") {
    await supabase.from("flight_alerts").update({ serpapi_status: r.serpapi_status }).eq("id", a.id);
  }
  const best = priceSummary(r.offers, a.search_mode === "flexible" ? !!a.trip_days : !!a.return_date).best;
  if (best) {
    update.last_price = best.price;
    await supabase.from("flight_price_history").insert({
      alert_id: a.id, price: best.price, airline: best.airline, stops: best.transfers, source: best.source,
      destination: best.destination, depart_at: best.depart_at, return_at: best.return_at, link: best.primary_link,
    });
    const recently = a.last_notified_at && Date.now() - new Date(a.last_notified_at).getTime() < DAY;
    // Alvo por pessoa ou total (preço por pessoa × passageiros), como em Hotéis.
    const valorAlvo = a.target_type === "total" ? best.price * Math.max(1, Number(a.passengers) || 1) : best.price;
    if (opts.notify && best.source !== "month_stats" && valorAlvo <= Number(a.target_price) && !recently) {
      let prof: any = null;
      if (a.user_id) prof = (await supabase.from("profiles").select("*").eq("user_id", a.user_id).maybeSingle()).data;
      const ch = a.notify_channel ?? prof?.notify_channel ?? "email";
      const eng = String(prof?.preferred_search_engine ?? "google");
      const phone = prof?.whatsapp_phone ?? a.whatsapp_phone;
      const key = prof?.callmebot_apikey ?? a.callmebot_apikey;
      let sent = false;
      if (ch === "email" || ch === "both") {
        // Segurança: envia para o e-mail da CONTA (auth), nunca para um e-mail digitado no alerta.
        let emailConta: string | null = null;
        if (a.user_id) { try { emailConta = (await supabase.auth.admin.getUserById(a.user_id)).data?.user?.email ?? null; } catch { emailConta = null; } }
        if (!emailConta) console.error(`Alerta ${a.id}: conta sem e-mail; aviso por e-mail não enviado.`);
        else if (opts.brevoKey && opts.sender) sent = (await sendEmail(opts.brevoKey, opts.sender, { ...a, user_email: emailConta }, r, eng)) || sent;
        else console.error(`Alerta ${a.id}: e-mail não configurado.`);
      }
      if (ch === "whatsapp" || ch === "both") sent = (await sendWhatsApp(a, phone, key, r, eng)) || sent;
      sent = (await avisarNoCelular(supabase, a.user_id, a.id, {
        ...montarAviso({ secao: "passagens", lugar: `${a.origin} → ${best.city || best.destination}`, preco: valorAlvo, alvo: Number(a.target_price),
          unidade: a.target_type === "total" ? `total, ${Math.max(1, Number(a.passengers) || 1)} pessoa(s)` : "por pessoa", detalhe: `${datasCurtas(best.depart_at, best.return_at)} · ${best.airline_name}` }),
        pagina: "?aba=alertas", compra: prefLink(best, eng).url,
      })) || sent;
      if (sent) { update.last_notified_at = nowIso; update.status = "triggered"; }
    }
  }
  await supabase.from("flight_alerts").update(update).eq("id", a.id);
  return r;
}

function validatePreview(p: any): string | null {
  if (!p || typeof p !== "object") return "Parâmetros inválidos";
  const code = /^[A-Z]{3}$/;
  if (!code.test(p.origin ?? "")) return "Origem inválida";
  if (p.destination_type === "region") { if (!REGIONS[p.destination]) return "Região desconhecida"; }
  else if (!code.test(p.destination ?? "")) return "Destino inválido";
  const today = hojeSP();
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (p.search_mode === "flexible") {
    if (!date.test(p.depart_from ?? "") || !date.test(p.depart_to ?? "")) return "Período inválido";
    if (p.depart_from < today) return "O período deve ser futuro";
    if (p.depart_to < p.depart_from || dayDiff(p.depart_from, p.depart_to) > 62) return "Período máximo de 62 dias";
    if (p.trip_days != null && !(Number.isInteger(p.trip_days) && p.trip_days >= 1 && p.trip_days <= 60)) return "Duração inválida";
  } else {
    if (!date.test(p.departure_date ?? "") || p.departure_date < today) return "Data de ida inválida";
    if (p.return_date && (!date.test(p.return_date) || p.return_date <= p.departure_date)) return "Data de volta inválida";
  }
  if (p.max_stops != null && !["any", "0", "1", "2"].includes(String(p.max_stops))) return "Escalas inválidas";
  return null;
}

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

const waTestHits = new Map<string, number[]>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = CHAVE_PUBLICA;
  const supabase = createClient(url, CHAVE_SERVIDOR);
  desligados = await lerDesligados(supabase);
  const tp = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  const brevoKey = Deno.env.get("BREVO_API_KEY") ?? undefined;
  const sender = Deno.env.get("ALERT_SENDER_EMAIL") ?? undefined;
  const marker = Deno.env.get("TRAVELPAYOUTS_MARKER") ?? undefined;

  let body: any = {};
  try { if (req.method === "POST") body = await req.json(); } catch { body = {}; }

  if (body?.whatsapp_test === true) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token || token === anonKey) return json({ error: "Entre na sua conta para enviar o teste" }, 401);
    const { data: u, error: ue } = await createClient(url, anonKey).auth.getUser(token);
    if (ue || !u?.user) return json({ error: "Sessão inválida. Entre novamente." }, 401);
    const uid = u.user.id;
    const now = Date.now();
    const hits = (waTestHits.get(uid) ?? []).filter((t) => now - t < 10 * 60e3);
    if (hits.length >= 3) return json({ error: "Limite de 3 testes a cada 10 minutos. Tente mais tarde." }, 429);
    hits.push(now); waTestHits.set(uid, hits);
    const { data: prof } = await supabase.from("profiles").select("whatsapp_phone, callmebot_apikey").eq("user_id", uid).maybeSingle();
    const phone = prof?.whatsapp_phone, key = prof?.callmebot_apikey;
    if (!phone || !key) return json({ error: "Celular ou chave CallMeBot ausentes. Salve o perfil primeiro." }, 400);
    const text = "✈️ Alerta de Viagem: teste OK! Você vai receber aqui os avisos quando o preço atingir o seu alvo. " + SITE;
    try {
      const r = await fetch(`https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(String(phone).replace(/^\+/, ""))}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(key)}`);
      const t = await r.text();
      const low = t.toLowerCase();
      if (!r.ok || low.includes("apikey is invalid") || low.includes("invalid apikey") || low.includes("error")) {
        console.error("whatsapp_test:", r.status, t.slice(0, 300));
        if (low.includes("apikey")) return json({ error: "CallMeBot recusou: chave inválida" }, 400);
        return json({ error: `CallMeBot recusou a mensagem (código ${r.status}). Confira o celular e a chave.` }, 502);
      }
      return json({ ok: true });
    } catch (e) {
      console.error("whatsapp_test:", e);
      return json({ error: "Não foi possível falar com o CallMeBot agora. Tente de novo." }, 502);
    }
  }

  if (body?.preview) {
    const p = body.preview;
    const err = validatePreview(p);
    if (err) return json({ error: err }, 400);
    if (!tp) return json({ error: "TRAVELPAYOUTS_TOKEN ausente" }, 503);
    const a = {
      origin: p.origin, destination: p.destination, destination_type: p.destination_type === "region" ? "region" : "airport",
      search_mode: p.search_mode === "flexible" ? "flexible" : "exact", departure_date: p.departure_date ?? null, return_date: p.return_date || null,
      depart_from: p.depart_from ?? null, depart_to: p.depart_to ?? null, trip_days: p.trip_days ?? null, trip_days_flex: Number(p.trip_days_flex ?? 1),
      max_stops: p.max_stops ?? "any",
    };
    try {
      chaveRecusada = false;
      const r = await search(supabase, a, tp, marker, 10);
      if (!r.offers.length && chaveRecusada) return json({ error: "TRAVELPAYOUTS_TOKEN recusado pelo Travelpayouts" }, 503);
      return json(r);
    }
    catch (e) { console.error("preview:", e instanceof Error ? e.message : e); return json({ error: "Falha ao buscar" }, 500); }
  }

  const alertId = typeof body?.alert_id === "string" ? body.alert_id : null;
  if (alertId && !/^[0-9a-f-]{36}$/i.test(alertId)) return json({ error: "alert_id inválido" }, 400);
  if (!tp) {
    console.warn("TRAVELPAYOUTS_TOKEN ausente.");
    return json({ error: "TRAVELPAYOUTS_TOKEN ausente", offers: [], best_price: null, month_stats: [] }, alertId ? 503 : 200);
  }

  if (alertId) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Não autorizado" }, 401);
    // Chave pública (sem login) só vale para a rotina automática com o segredo; antes qualquer pessoa com a
    // chave do site e o id de um alerta conseguia rodar o alerta de outra pessoa.
    const isAnon = token === anonKey;
    if (isAnon && !(await cronAutorizado(req, supabase))) return json({ error: "Não autorizado" }, 401);
    const { data: a, error } = await supabase.from("flight_alerts").select("*").eq("id", alertId).maybeSingle();
    if (error || !a) return json({ error: "Alerta não encontrado" }, 404);
    if (!isAnon) {
      const { data: u, error: ue } = await createClient(url, anonKey).auth.getUser(token);
      if (ue || !u?.user) return json({ error: "Não autorizado" }, 401);
      if (a.user_id !== u.user.id) return json({ error: "Proibido" }, 403);
    }
    try {
      return json(await processAlert(supabase, a, tp, { notify: !(isAnon && Number(a.target_price) < 10), brevoKey, sender, marker, live: true }));
    } catch (e) {
      console.error(`Falha no alerta ${a.id}:`, e instanceof Error ? e.message : e);
      return json({ error: "Falha ao buscar" }, 500);
    }
  }

  // Cron diário: todos os ativos (grava route_price_stats em cada busca)
  if (!(await cronAutorizado(req, supabase))) return json({ error: "Rotina automática: acesso negado." }, 403);
  const summary = { checked: 0, skipped: 0, errors: 0, adiados: 0 };
  const inicio = Date.now();
  inicioRodada = inicio;
  const { data: alerts, error } = await supabase.from("flight_alerts").select("*").eq("status", "active").order("last_checked_at", { ascending: true, nullsFirst: true });
  if (error) return json({ error: error.message }, 500);
  const now = Date.now();
  const today = hojeSP();
  for (const a of alerts ?? []) {
    const freq = FREQ_MS[a.frequency] ?? FREQ_MS["6h"];
    if (a.last_checked_at && now - new Date(a.last_checked_at).getTime() < freq) { summary.skipped++; continue; }
    // O Supabase grátis encerra a função aos 150 s: para antes e deixa o resto para a próxima hora (os mais antigos vão primeiro).
    if (Date.now() - inicio > 100_000) { summary.adiados++; continue; }
    const lastDay = a.search_mode === "flexible" ? a.depart_to : a.departure_date;
    if (lastDay && lastDay < today) {
      await supabase.from("flight_alerts").update({ status: "paused" }).eq("id", a.id);
      summary.skipped++; continue;
    }
    try { await processAlert(supabase, a, tp, { notify: true, brevoKey, sender, marker }); summary.checked++; }
    catch (e) { console.error(`Falha no alerta ${a.id}:`, e instanceof Error ? e.message : e); summary.errors++; }
  }
  console.log("Resumo:", JSON.stringify(summary));
  return json(summary);
});

// ---------- Notificações ----------
type SearchResult = Awaited<ReturnType<typeof search>>;
function routeLabel(a: any) {
  return `${a.trip_name ? `[${a.trip_name}] ` : ""}${a.origin} → ${a.destination_type === "region" ? REGION_LABEL[a.destination] ?? a.destination : a.destination}`;
}
const stopsText = (n: number | null, st: Stop[]) => !n ? "Voo direto" : `${n} parada(s)${st.length ? `: ${st.map((s) => `${s.name} (${s.code})`).join(", ")}` : ""}`;
const flightTxt = (name: string, code: string | null, label: string) => `Companhia: ${name} (${code ?? "—"}) · ${/^Nº/.test(label) ? label : `Voo ${label}`}`;

const ENG_LABEL: Record<string, string> = { google: "Google Voos", skyscanner: "Skyscanner", momondo: "Momondo", kayak: "Kayak", decolar: "Decolar", airline: "Site da companhia" };
type LinkSet = { google_flights_url: string; skyscanner_url: string; momondo_url: string; kayak_url: string; decolar_url: string; kiwi_url?: string | null; airline_site?: string; site?: string };
function engLinks(o: LinkSet) {
  return { google: o.google_flights_url, skyscanner: o.skyscanner_url, momondo: o.momondo_url, kayak: o.kayak_url, decolar: o.decolar_url, airline: o.airline_site || o.site || "" } as Record<string, string>;
}
function prefLink(o: LinkSet, eng: string) {
  // Preço da Kiwi só existe na Kiwi: o botão principal abre a oferta lá.
  if (o.kiwi_url) return { key: "kiwi", label: "Kiwi.com", url: o.kiwi_url };
  const l = engLinks(o);
  const k = ENG_LABEL[eng] && l[eng] ? eng : "google";
  return { key: k, label: ENG_LABEL[k], url: l[k] };
}
const bestOf = (r: SearchResult) => r.offers.find((o) => !o.one_way_fallback && o.price === r.best_price);

async function sendEmail(key: string, sender: string, a: any, r: SearchResult, eng = "google") {
  const route = routeLabel(a);
  const top = r.top3;
  const bo = bestOf(r);
  const bestP = bo ? prefLink(bo, eng) : null;
  const leg = (label: string, d: string | null, ar: string | null, m: number | null, n: number | null, st: Stop[]) =>
    d ? `<br><span style="color:#444;font-size:13px">${label}: sai ${fmtDT(d)} → chega ${fmtDT(ar)}${m ? ` · ${dur(m)}` : ""} · ${esc(stopsText(n, st))}</span>` : "";
  const lk = (u: string, t: string) => `<a href="${esc(u)}" style="font-size:13px;color:#3b82f6">${t}</a>`;
  const rows = top.map((o) => `<tr><td style="padding:12px 0;border-top:1px solid #eee">
<strong style="color:#15803d;font-size:18px">${brl(o.price)}</strong> · <strong>${esc(o.city || o.destination)} (${esc(o.destination)})</strong><br>
<span style="font-size:13px">${esc(flightTxt(o.airline_name, o.airline, o.flight_number_label))}${o.airline_site ? ` · <a href="${esc(o.airline_site)}" style="color:#3b82f6">Site da companhia</a>` : ""}</span>
<br><span style="color:#666;font-size:13px">Ida ${fmt(o.depart_at)}${o.return_at ? ` · Volta ${fmt(o.return_at)}` : " · Só ida"}${o.days ? ` · ${o.days} dias` : ""}</span>
${leg("Ida", o.out_depart, o.out_arrive, o.out_duration_min, o.out_transfers, o.stops_out)}${leg("Volta", o.back_depart, o.back_arrive, o.back_duration_min, o.back_transfers, o.stops_back)}
${o.year_avg ? `<br><span style="color:#666;font-size:13px">Média do último ano: ${brl(o.year_avg)}</span>` : ""}
<br>${(() => { const p = prefLink(o, eng); const ls = engLinks(o); return [lk(p.url, `Ver no ${p.label} (R$)`), ...["google", "skyscanner", "kayak", "decolar", "momondo"].filter((k) => k !== p.key && ls[k]).map((k) => lk(ls[k], ENG_LABEL[k]))].join(" · "); })()}
</td></tr>`).join("");
  const air = r.by_airline.slice(0, 6).map((b) => `<tr><td style="padding:4px 0">${esc(b.name)} (${esc(b.code ?? "—")}) · ${esc(b.flight_number_label)}</td><td style="text-align:right"><a href="${esc(prefLink(b, eng).url)}" style="color:#15803d">${brl(b.price)}</a></td></tr>`).join("");
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 8px">${esc(route)}: o preço caiu!</h1>
<p style="font-size:16px;margin:0 0 16px">Tarifas dentro do seu alvo (${brl(a.target_price)}${a.target_type === "total" ? ` no total, ${Math.max(1, Number(a.passengers) || 1)} pessoa(s)` : " por pessoa"}).${r.best_flight_number ? ` Melhor: ${esc(r.best_airline ?? "")} · ${esc(r.best_flight_number)}` : ""}</p>
${bestP ? `<p style="margin:0 0 20px"><a href="${esc(bestP.url)}" style="display:inline-block;background:#15803d;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Ver melhor preço no ${esc(bestP.label)}: ${brl(r.best_price!)}</a></p>` : ""}
<h2 style="font-size:16px;margin:0">3 melhores opções</h2>
<table style="width:100%;font-size:15px;border-collapse:collapse">${rows}</table>
${air ? `<h2 style="font-size:16px;margin:20px 0 6px">Menor preço por companhia</h2><table style="width:100%;font-size:14px">${air}</table>` : ""}
<p style="font-size:13px;margin-top:24px"><a href="${SITE}" style="color:#3b82f6">Gerenciar meus alertas no Alerta de Viagem</a></p>
<p style="font-size:12px;color:#888">Número do voo do 1º trecho; confirme no site da companhia. Preços de referência de buscas recentes convertidos para R$; confirme o valor final no Google Voos, Kayak, Decolar ou Skyscanner.</p>
</div></body></html>`;
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { email: sender, name: "Alerta de Viagem" }, to: [{ email: a.user_email }], subject: `${route} a partir de ${brl(r.best_price!)} — abaixo do seu alvo`, htmlContent: html }),
    });
    if (!res.ok) { console.error(`Brevo ${res.status}: ${await res.text()}`); return false; }
    return true;
  } catch (e) { console.error("Brevo erro:", e instanceof Error ? e.message : e); return false; }
}

async function sendWhatsApp(a: any, phone: string | null, key: string | null, r: SearchResult, eng = "google") {
  try {
    if (!phone || !key) { console.error(`Alerta ${a.id}: WhatsApp sem telefone ou chave CallMeBot.`); return false; }
    const lines = r.top3.map((o, i) => `${i + 1}) ${brl(o.price)}${o.source === "combo_one_way" ? " (ida e volta compradas separadas)" : ""} · ${flightTxt(o.airline_name, o.airline, o.flight_number_label)} · ${o.city || o.destination} ${fmt(o.depart_at)}${o.return_at ? `–${fmt(o.return_at)}` : ""} · ${stopsText(o.out_transfers, o.stops_out)}${o.out_depart ? ` · sai ${fmtDT(o.out_depart)}` : ""}${o.year_avg ? ` · média ano ${brl(o.year_avg)}` : ""}\n${(() => { const p = prefLink(o, eng); const ls = engLinks(o); return [`${p.label}: ${p.url}`, ...["google", "kayak", "decolar"].filter((k) => k !== p.key).map((k) => `${ENG_LABEL[k]}: ${ls[k]}`)].join("\n"); })()}`).join("\n");
    const air = r.by_airline.slice(0, 6).map((b) => `${b.name} (${b.code ?? "—"}) · ${b.flight_number_label}: ${brl(b.price)}`).join("\n");
    const bo = bestOf(r);
    const bp = bo ? prefLink(bo, eng) : { label: "Google Voos", url: r.best_link };
    const text = `Ver melhor preço no ${bp.label} ${brl(r.best_price!)}: ${bp.url}\n✈️ Alerta de Viagem: ${routeLabel(a)} a partir de ${brl(r.best_price!)} (seu alvo ${brl(a.target_price)}${a.target_type === "total" ? ` no total, ${Math.max(1, Number(a.passengers) || 1)} pessoa(s)` : " por pessoa"})\n${lines}${air ? `\nMenor preço por companhia:\n${air}` : ""}\nNº do voo do 1º trecho; confirme no site da companhia.\n${SITE}`;
    const { ok, status, corpo: body } = await enviarWhatsApp(phone, key, text);
    // Só conta como enviado se a CallMeBot confirmar a fila ("Message queued"); senão tenta de novo na próxima verificação.
    if (!ok) { console.error(`CallMeBot falhou ${a.id}: ${status} ${body.slice(0, 200)}`); return false; }
    return true;
  } catch (e) { console.error(`CallMeBot erro ${a.id}:`, e instanceof Error ? e.message : e); return false; }
}
