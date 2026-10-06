import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

const FREQ_MS: Record<string, number> = { "6h": 6 * 3600e3, "12h": 12 * 3600e3, "24h": 24 * 3600e3 };
const DAY = 24 * 3600e3;
const SITE = "https://alerta-de-viagem.lovable.app";
const TP = "https://api.travelpayouts.com";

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
  google_flights_url: string; skyscanner_url: string; momondo_url: string; near_date: boolean; source: string; dd?: number;
  year_avg?: number | null; year_min?: number | null; year_samples?: number; year_basis?: string;
};
type MonthStat = { month: string; avg: number; min: number; samples: number };
type Raw = { price: number; month: string; dest: string };

const brl = (n: number) => `R$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const fmtDT = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}` : "—");
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const dayDiff = (a: string, b: string) => Math.round((new Date(b.slice(0, 10)).getTime() - new Date(a.slice(0, 10)).getTime()) / DAY);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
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
async function getJson(u: string) {
  try { const r = await fetch(u); if (!r.ok) { console.error(`HTTP ${r.status} ${u.split("?")[0]}`); return null; } return await r.json(); }
  catch (e) { console.error("fetch erro:", e instanceof Error ? e.message : e); return null; }
}

// ---------- Dados de referência (cache) ----------
let placesP: Promise<{ airports: Map<string, { name: string; city: string }>; cities: Map<string, string> }> | null = null;
function places() {
  if (!placesP) placesP = (async () => {
    const [ap, ct] = await Promise.all([getJson(`${TP}/data/pt/airports.json`), getJson(`${TP}/data/pt/cities.json`)]);
    const cities = new Map<string, string>();
    for (const c of Array.isArray(ct) ? ct : []) if (c?.code) cities.set(c.code, c.name || c.name_translations?.en || c.code);
    const airports = new Map<string, { name: string; city: string }>();
    for (const a of Array.isArray(ap) ? ap : []) if (a?.code) airports.set(a.code, { name: a.name || a.name_translations?.en || a.code, city: a.city_code });
    return { airports, cities };
  })();
  return placesP;
}
async function placeName(code: string) {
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
    flight_number_label: "", primary_link: "", google_flights_url: "", skyscanner_url: "", momondo_url: "", near_date: false, source: "travelpayouts",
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
  const today = ymd(new Date());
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
const serpCache = new Map<string, { t: number; v: any[] }>();
let serpDay = "", serpCount = 0;
async function serpLive(orig: string, dest: string, dep: string, ret: string | null): Promise<any[]> {
  const key = Deno.env.get("SERPAPI_KEY");
  if (!key) return [];
  const ck = `${orig}|${dest}|${dep}|${ret}`;
  const c = serpCache.get(ck);
  if (c && Date.now() - c.t < 6 * 3600e3) return c.v;
  const today = ymd(new Date());
  if (serpDay !== today) { serpDay = today; serpCount = 0; }
  if (serpCount >= 8) return [];
  serpCount++;
  const p = new URLSearchParams({ engine: "google_flights", departure_id: orig, arrival_id: dest, outbound_date: dep, type: ret ? "1" : "2", currency: "BRL", hl: "pt-br", gl: "br", api_key: key });
  if (ret) p.set("return_date", ret);
  const body = await getJson(`https://serpapi.com/search.json?${p}`);
  const list = [...(body?.best_flights ?? []), ...(body?.other_flights ?? [])];
  const t = (s?: string) => (s ? String(s).replace(" ", "T").slice(0, 16) : null);
  const v = list.filter((f: any) => f?.price && f.flights?.length).map((f: any) => {
    const first = f.flights[0], last = f.flights[f.flights.length - 1];
    const [code, ...num] = String(first.flight_number ?? "").split(" ");
    return {
      departure_at: t(first.departure_airport?.time), return_at: ret, price: f.price, airline: code || null, flight_number: num.join("") || null,
      transfers: f.flights.length - 1, duration_to: f.total_duration, destination: dest,
      _arrive: t(last.arrival_airport?.time), _layovers: (f.layovers ?? []).map((l: any) => ({ code: l.id, name: l.name || l.id })),
    };
  });
  serpCache.set(ck, { t: Date.now(), v });
  return v;
}

async function search(supabase: any, a: any, tp: string, marker?: string, maxDests = 20, live = false) {
  const dests: string[] = (a.destination_type === "region" ? (REGIONS[a.destination] ?? []) : [a.destination]).slice(0, maxDests);
  const maxStops = a.max_stops && a.max_stops !== "any" ? Number(a.max_stops) : null;
  const stopsOk = (o: any) => maxStops == null || (Number(o.transfers ?? 0) <= maxStops && Number(o.return_transfers ?? 0) <= maxStops);
  const raw: Raw[] = [];
  let all: Offer[] = [];
  const today = ymd(new Date());
  const pfd = async (p: Record<string, string>) => {
    const body = await getJson(`${TP}/aviasales/v3/prices_for_dates?${new URLSearchParams({ ...p, currency: "brl", sorting: "price", unique: "false", limit: "1000", token: tp })}`);
    return Array.isArray(body?.data) ? body.data : [];
  };
  const origC = await cityOf(a.origin);
  const origins = [...new Set([a.origin, origC])];

  let windowMonths: string[] = [];
  if (a.search_mode === "flexible" && a.depart_from && a.depart_to) {
    windowMonths = monthsBetween(a.depart_from, a.depart_to);
    const tasks = dests.flatMap((d) => windowMonths.map((m) => ({ d, m })));
    await pool(tasks, 4, async ({ d, m }) => {
      const p: Record<string, string> = { origin: a.origin, destination: d, departure_at: m, one_way: a.trip_days ? "false" : "true" };
      if (a.max_stops === "0") p.direct = "true";
      for (const o of await pfd(p)) {
        const dep = String(o.departure_at ?? "").slice(0, 10);
        if (!dep) continue;
        raw.push({ price: Number(o.price), month: dep.slice(0, 7), dest: d });
        if (dep < a.depart_from || dep > a.depart_to || !stopsOk(o)) continue;
        const off = toOffer(o, a.origin, d);
        if (a.trip_days) {
          if (off.days == null) continue;
          const flex = Number(a.trip_days_flex ?? 1);
          if (off.days < a.trip_days - flex || off.days > a.trip_days + flex) continue;
        }
        all.push(off);
      }
    });
  } else if (a.departure_date) {
    const dep0: string = a.departure_date, ret0: string | null = a.return_date || null;
    const m0 = dep0.slice(0, 7);
    windowMonths = [m0];
    const cands: { o: any; d: string; orig: string }[] = [];
    const inWin = (o: any, tol: number) => {
      const dep = String(o.departure_at ?? "").slice(0, 10);
      if (!dep || dep < today || !stopsOk(o)) return false;
      if (tol === Infinity) { if (dep.slice(0, 7) !== m0) return false; }
      else if (Math.abs(dayDiff(dep0, dep)) > tol) return false;
      const r = String(o.return_at ?? "").slice(0, 10);
      if (ret0 && tol !== Infinity) { if (!r || Math.abs(dayDiff(ret0, r)) > tol) return false; }
      if (r && r <= dep) return false;
      return true;
    };
    const pick = (tol: number) => cands.filter((c) => inWin(c.o, tol)).map((c) => {
      const off = toOffer(c.o, c.orig, c.d, dep0, ret0);
      off.dd = off.depart_at ? Math.abs(dayDiff(dep0, off.depart_at)) : 99;
      off.near_date = off.dd > 3;
      return off;
    });
    const addRows = (rows: any[], orig: string, d: string) => {
      for (const o of rows) {
        const dep = String(o.departure_at ?? "").slice(0, 10);
        if (dep) raw.push({ price: Number(o.price), month: dep.slice(0, 7), dest: d });
        cands.push({ o: { ...o, destination: o.destination ?? d }, d, orig });
      }
    };
    const fetchPfd = (orig: string, toCity: boolean, oneWay: string | null) => pool(dests, 4, async (d) => {
      const dq = toCity ? await cityOf(d) : d;
      const p: Record<string, string> = { origin: orig, destination: dq, departure_at: m0 };
      if (oneWay != null) p.one_way = oneWay;
      if (ret0 && oneWay !== "true") p.return_at = ret0.slice(0, 7);
      if (a.max_stops === "0") p.direct = "true";
      addRows(await pfd(p), orig, d);
    });

    // Google Voos ao vivo (opcional)
    const liveOffers: Offer[] = [];
    if (live && a.destination_type !== "region") {
      for (const o of await serpLive(a.origin, a.destination, dep0, ret0)) {
        if (!stopsOk(o)) continue;
        const off = toOffer(o, a.origin, a.destination, dep0, ret0);
        off.source = "google_live"; off.out_arrive = o._arrive ?? off.out_arrive; off.stops_out = o._layovers; off.dd = 0;
        liveOffers.push(off);
      }
    }
    const take = (tol: number) => [...liveOffers, ...pick(tol)];

    await fetchPfd(a.origin, false, ret0 ? "false" : "true");
    all = take(3);
    // (a) sem one_way e com one_way invertido
    if (!all.length) { await fetchPfd(a.origin, false, null); await fetchPfd(a.origin, false, ret0 ? "true" : "false"); all = take(3); }
    // (b) código da cidade
    if (!all.length) { await fetchPfd(origC, true, ret0 ? "false" : "true"); await fetchPfd(origC, true, null); all = take(3); }
    // (c) ±7 dias e depois o mês todo
    if (!all.length) all = take(7);
    if (!all.length) all = take(Infinity);
    // (d) calendário e month-matrix (aeroporto e cidade)
    if (!all.length) {
      for (const orig of origins) {
        await pool(dests.slice(0, 10), 4, async (d) => {
          for (const dq of [...new Set([d, await cityOf(d)])]) {
            const p: Record<string, string> = { origin: orig, destination: dq, depart_date: m0, calendar_type: "departure_date", currency: "brl", token: tp };
            if (ret0) p.return_date = ret0.slice(0, 7);
            const body = await getJson(`${TP}/v1/prices/calendar?${new URLSearchParams(p)}`);
            addRows(body?.data && typeof body.data === "object" ? Object.values(body.data) as any[] : [], orig, d);
          }
        });
        all = take(Infinity);
        if (all.length) break;
      }
    }
    if (!all.length) {
      for (const orig of origins) {
        await pool(dests.slice(0, 5), 4, async (d) => {
          for (const dq of [...new Set([d, await cityOf(d)])]) {
            const body = await getJson(`${TP}/v2/prices/month-matrix?${new URLSearchParams({ currency: "brl", origin: orig, destination: dq, month: `${m0}-01`, show_to_affiliates: "true", token: tp })}`);
            addRows((Array.isArray(body?.data) ? body.data : []).map((o: any) => ({
              departure_at: o.depart_date, return_at: o.return_date || null, price: Number(o.value ?? o.price), transfers: o.number_of_changes ?? 0, airline: o.airline ?? null, destination: d,
            })), orig, d);
          }
        });
        all = take(Infinity);
        if (all.length) break;
      }
    }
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
    monthStats = statsFrom(fb);
  }
  if (!monthStats.length && windowMonths.length) {
    const destSet = new Set(dests);
    for (const d of dests) destSet.add(await cityOf(d));
    const { data } = await supabase.from("route_price_stats").select("month,avg_price,min_price,samples")
      .in("origin", origins).in("destination", [...destSet]).in("month", windowMonths).gte("sample_date", ymd(new Date(Date.now() - 30 * DAY)));
    const rows = (data ?? []) as any[];
    monthStats = windowMonths.map((m) => {
      const rs = rows.filter((r) => r.month === m);
      let w = 0, sum = 0, mn = Infinity;
      for (const r of rs) { const n = Number(r.samples) || 1; w += n; sum += Number(r.avg_price) * n; mn = Math.min(mn, Number(r.min_price)); }
      return w ? { month: m, avg: Math.round(sum / w), min: mn, samples: w } : null;
    }).filter(Boolean) as MonthStat[];
  }
  await upsertStats(supabase, a.origin, raw.filter(() => true));

  const pricesIn = all.map((o) => o.price).filter((p) => p > 0);
  const period_avg = pricesIn.length ? Math.round(pricesIn.reduce((s, x) => s + x, 0) / pricesIn.length) : null;
  const period_min = pricesIn.length ? Math.min(...pricesIn) : null;

  // Dedupe + ordenação (datas exatas primeiro)
  const seen = new Set<string>();
  all = all.filter((o) => o.price > 0).sort((x, y) => x.price - y.price)
    .filter((o) => { const k = `${o.destination}|${o.depart_at}|${o.return_at}|${o.airline}|${o.price}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const nd = (o: Offer) => (o.near_date ? o.dd ?? 0 : 0);
  const ranked = [...all].sort((x, y) => (Number(y.exact) - Number(x.exact)) || (nd(x) - nd(y)) || (x.price - y.price));

  // Top 5: 1 por companhia, depois completar
  const top: Offer[] = [];
  const usedAir = new Set<string>();
  for (const o of ranked) { if (top.length >= 5) break; const k = o.airline ?? "?"; if (!usedAir.has(k)) { usedAir.add(k); top.push(o); } }
  for (const o of ranked) { if (top.length >= 5) break; if (!top.includes(o)) top.push(o); }
  const topSorted = [...top.slice(0, 3)].sort((x, y) => (Number(y.exact) - Number(x.exact)) || (nd(x) - nd(y)) || (x.price - y.price)).concat(top.slice(3));

  // Menor por companhia
  const byAir = new Map<string, Offer>();
  for (const o of all) { const k = o.airline ?? "?"; if (!byAir.has(k)) byAir.set(k, o); }
  const byAirlineOffers = [...byAir.values()].slice(0, 15);

  await Promise.all([...new Set([...topSorted, ...byAirlineOffers])].map((o) => enrich(o, marker)));
  await Promise.all(topSorted.map(async (o) => {
    const ys = await yearStats(supabase, tp, a.origin, o.query_dest, (o.depart_at ?? windowMonths[0] ?? "").slice(0, 7));
    Object.assign(o, ys);
  }));

  const by_airline = byAirlineOffers.map((o) => ({
    code: o.airline, name: o.airline_name, site: o.airline_site, price: o.price, depart: o.depart_at, return: o.return_at,
    transfers: o.transfers, stops: o.stops_out, destination: o.destination, city: o.city, link: o.link, flight_number_label: o.flight_number_label,
    primary_link: o.primary_link, google_flights_url: o.google_flights_url, skyscanner_url: o.skyscanner_url, momondo_url: o.momondo_url, near_date: !!o.near_date, source: o.source,
  }));
  const clean = (o: Offer) => { const { raw_link: _r, exact: _e, query_dest: _q, dd: _d, ...rest } = o; return rest; };
  const offers = topSorted.map(clean);
  const cheapest = [...topSorted].sort((x, y) => x.price - y.price)[0];
  return {
    offers, top3: offers.slice(0, 3), by_airline, month_stats: monthStats, period_avg, period_min, samples: pricesIn.length,
    best_price: cheapest?.price ?? null, best_airline: cheapest ? `${cheapest.airline_name} (${cheapest.airline ?? "—"})` : null,
    best_flight_number: cheapest?.flight_number_label ?? null,
    best_link: cheapest?.primary_link ?? null, best_google_flights_url: cheapest?.google_flights_url ?? null,
    best_skyscanner_url: cheapest?.skyscanner_url ?? null, best_momondo_url: cheapest?.momondo_url ?? null,
    serpapi_active: live && !!Deno.env.get("SERPAPI_KEY"),
  };
}

async function processAlert(supabase: any, a: any, tp: string, opts: { notify: boolean; brevoKey?: string; sender?: string; marker?: string; live?: boolean }) {
  const r = await search(supabase, a, tp, opts.marker, 20, !!opts.live);
  const nowIso = new Date().toISOString();
  const update: Record<string, unknown> = { last_checked_at: nowIso, last_offers: r.offers, month_stats: r.month_stats };
  const best = r.offers.length ? [...r.offers].sort((x, y) => x.price - y.price)[0] : null;
  if (best) {
    update.last_price = best.price;
    await supabase.from("flight_price_history").insert({
      alert_id: a.id, price: best.price, airline: best.airline, stops: best.transfers, source: best.source,
      destination: best.destination, depart_at: best.depart_at, return_at: best.return_at, link: best.primary_link,
    });
    const recently = a.last_notified_at && Date.now() - new Date(a.last_notified_at).getTime() < DAY;
    if (opts.notify && best.price <= Number(a.target_price) && !recently) {
      let prof: any = null;
      if (a.user_id) prof = (await supabase.from("profiles").select("*").eq("user_id", a.user_id).maybeSingle()).data;
      const ch = a.notify_channel ?? prof?.notify_channel ?? "email";
      const phone = prof?.whatsapp_phone ?? a.whatsapp_phone;
      const key = prof?.callmebot_apikey ?? a.callmebot_apikey;
      let sent = false;
      if (ch === "email" || ch === "both") {
        if (opts.brevoKey && opts.sender) sent = (await sendEmail(opts.brevoKey, opts.sender, a, r)) || sent;
        else console.error(`Alerta ${a.id}: e-mail não configurado.`);
      }
      if (ch === "whatsapp" || ch === "both") sent = (await sendWhatsApp(a, phone, key, r)) || sent;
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
  const today = ymd(new Date());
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabase = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const tp = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  const brevoKey = Deno.env.get("BREVO_API_KEY") ?? undefined;
  const sender = Deno.env.get("ALERT_SENDER_EMAIL") ?? undefined;
  const marker = Deno.env.get("TRAVELPAYOUTS_MARKER") ?? undefined;

  let body: any = {};
  try { if (req.method === "POST") body = await req.json(); } catch { body = {}; }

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
    try { return json(await search(supabase, a, tp, marker, 10, true)); }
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
    const isAnon = token === anonKey;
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
  const summary = { checked: 0, skipped: 0, errors: 0 };
  const { data: alerts, error } = await supabase.from("flight_alerts").select("*").eq("status", "active");
  if (error) return json({ error: error.message }, 500);
  const now = Date.now();
  const today = ymd(new Date());
  for (const a of alerts ?? []) {
    const freq = FREQ_MS[a.frequency] ?? FREQ_MS["6h"];
    if (a.last_checked_at && now - new Date(a.last_checked_at).getTime() < freq) { summary.skipped++; continue; }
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

async function sendEmail(key: string, sender: string, a: any, r: SearchResult) {
  const route = routeLabel(a);
  const top = r.top3;
  const leg = (label: string, d: string | null, ar: string | null, m: number | null, n: number | null, st: Stop[]) =>
    d ? `<br><span style="color:#444;font-size:13px">${label}: sai ${fmtDT(d)} → chega ${fmtDT(ar)}${m ? ` · ${dur(m)}` : ""} · ${esc(stopsText(n, st))}</span>` : "";
  const lk = (u: string, t: string) => `<a href="${esc(u)}" style="font-size:13px;color:#3b82f6">${t}</a>`;
  const rows = top.map((o) => `<tr><td style="padding:12px 0;border-top:1px solid #eee">
<strong style="color:#15803d;font-size:18px">${brl(o.price)}</strong> · <strong>${esc(o.city || o.destination)} (${esc(o.destination)})</strong><br>
<span style="font-size:13px">${esc(flightTxt(o.airline_name, o.airline, o.flight_number_label))}${o.airline_site ? ` · <a href="${esc(o.airline_site)}" style="color:#3b82f6">Site da companhia</a>` : ""}</span>
<br><span style="color:#666;font-size:13px">Ida ${fmt(o.depart_at)}${o.return_at ? ` · Volta ${fmt(o.return_at)}` : " · Só ida"}${o.days ? ` · ${o.days} dias` : ""}</span>
${leg("Ida", o.out_depart, o.out_arrive, o.out_duration_min, o.out_transfers, o.stops_out)}${leg("Volta", o.back_depart, o.back_arrive, o.back_duration_min, o.back_transfers, o.stops_back)}
${o.year_avg ? `<br><span style="color:#666;font-size:13px">Média do último ano: ${brl(o.year_avg)}</span>` : ""}
<br>${lk(o.primary_link, "Ver no Google Voos (R$)")} · ${lk(o.skyscanner_url, "Skyscanner")} · ${lk(o.momondo_url, "Momondo")}
</td></tr>`).join("");
  const air = r.by_airline.slice(0, 6).map((b) => `<tr><td style="padding:4px 0">${esc(b.name)} (${esc(b.code ?? "—")}) · ${esc(b.flight_number_label)}</td><td style="text-align:right"><a href="${esc(b.primary_link)}" style="color:#15803d">${brl(b.price)}</a></td></tr>`).join("");
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 8px">${esc(route)}: o preço caiu!</h1>
<p style="font-size:16px;margin:0 0 16px">Tarifas dentro do seu alvo (${brl(a.target_price)}).${r.best_flight_number ? ` Melhor: ${esc(r.best_airline ?? "")} · ${esc(r.best_flight_number)}` : ""}</p>
${r.best_link ? `<p style="margin:0 0 20px"><a href="${esc(r.best_link)}" style="display:inline-block;background:#15803d;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Ver melhor preço (R$): ${brl(r.best_price!)}</a></p>` : ""}
<h2 style="font-size:16px;margin:0">3 melhores opções</h2>
<table style="width:100%;font-size:15px;border-collapse:collapse">${rows}</table>
${air ? `<h2 style="font-size:16px;margin:20px 0 6px">Menor preço por companhia</h2><table style="width:100%;font-size:14px">${air}</table>` : ""}
<p style="font-size:13px;margin-top:24px"><a href="${SITE}" style="color:#3b82f6">Gerenciar meus alertas no Alerta de Viagem</a></p>
<p style="font-size:12px;color:#888">Número do voo do 1º trecho; confirme no site da companhia. Preços de referência de buscas recentes convertidos para R$; confirme o valor final no Google Voos, Skyscanner ou Momondo.</p>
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

async function sendWhatsApp(a: any, phone: string | null, key: string | null, r: SearchResult) {
  try {
    if (!phone || !key) { console.error(`Alerta ${a.id}: WhatsApp sem telefone ou chave CallMeBot.`); return false; }
    const lines = r.top3.map((o, i) => `${i + 1}) ${brl(o.price)} · ${flightTxt(o.airline_name, o.airline, o.flight_number_label)} · ${o.city || o.destination} ${fmt(o.depart_at)}${o.return_at ? `–${fmt(o.return_at)}` : ""} · ${stopsText(o.out_transfers, o.stops_out)}${o.out_depart ? ` · sai ${fmtDT(o.out_depart)}` : ""}${o.year_avg ? ` · média ano ${brl(o.year_avg)}` : ""}\nGoogle Voos: ${o.primary_link}\nSkyscanner: ${o.skyscanner_url}\nMomondo: ${o.momondo_url}`).join("\n");
    const air = r.by_airline.slice(0, 6).map((b) => `${b.name} (${b.code ?? "—"}) · ${b.flight_number_label}: ${brl(b.price)}`).join("\n");
    const text = `Ver melhor preço (R$) ${brl(r.best_price!)}: ${r.best_link}\n✈️ Alerta de Viagem: ${routeLabel(a)} a partir de ${brl(r.best_price!)} (seu alvo ${brl(a.target_price)})\n${lines}${air ? `\nMenor preço por companhia:\n${air}` : ""}\nNº do voo do 1º trecho; confirme no site da companhia.\n${SITE}`;
    const res = await fetch(`https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(String(phone).replace(/^\+/, ""))}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(key)}`);
    const body = await res.text();
    if (!res.ok || /error|invalid/i.test(body)) { console.error(`CallMeBot falhou ${a.id}: ${res.status} ${body.slice(0, 200)}`); return false; }
    return true;
  } catch (e) { console.error(`CallMeBot erro ${a.id}:`, e instanceof Error ? e.message : e); return false; }
}
