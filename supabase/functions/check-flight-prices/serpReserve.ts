export const SERP_LIMITS = { daily: 8, monthly: 240, accountFloor: 10, horizon: 330 } as const;
const DAY = 86400000;
// O Google Voos (SerpApi) só aceita código de AEROPORTO; os alertas usam muito o código da CIDADE (SAO, RIO, BUE…).
const CITY_AIRPORTS: Record<string, string> = {
  SAO: "GRU,CGH,VCP", RIO: "GIG,SDU", BHZ: "CNF", BUE: "EZE,AEP", NYC: "JFK,EWR,LGA", WAS: "IAD,DCA,BWI", CHI: "ORD,MDW", ORL: "MCO", YTO: "YYZ,YTZ", YMQ: "YUL",
  LON: "LHR,LGW,STN", PAR: "CDG,ORY", ROM: "FCO,CIA", MIL: "MXP,LIN,BGY", STO: "ARN", MOW: "SVO,DME,VKO", REK: "KEF", TYO: "HND,NRT", OSA: "KIX", SEL: "ICN,GMP", BJS: "PEK,PKX", IST: "IST,SAW",
  // Cidades sem voo comercial: aeroportos que atendem a região.
  SOD: "VCP,GRU,CGH", QSC: "VCP,GRU", SJK: "GRU,CGH", SSZ: "GRU,CGH", GUJ: "GRU,CGH",
};
export const airportsFor = (code: string) => CITY_AIRPORTS[code] ?? code;
type Request = { origin: string; destination: string; departure_date?: string | null; return_date?: string | null; search_mode?: string; depart_from?: string; depart_to?: string; trip_days?: number | null; max_stops?: string | null; id?: string };
export function reserveDates(a: Request, now = new Date()) {
  const flex = a.search_mode === "flexible";
  const start = flex ? a.depart_from : a.departure_date;
  if (!start) return null;
  const dep = flex && a.depart_to ? new Date((Date.parse(start) + Date.parse(a.depart_to)) / 2).toISOString().slice(0, 10) : start;
  const days = Math.round((Date.parse(dep) - Date.parse(now.toISOString().slice(0, 10))) / DAY);
  if (!Number.isFinite(days) || days < 0 || days > SERP_LIMITS.horizon) return null;
  const ret = flex && a.trip_days ? new Date(Date.parse(dep) + a.trip_days * DAY).toISOString().slice(0, 10) : flex ? null : a.return_date || null;
  return { dep, ret, near: flex };
}
export function accountLow(body: Record<string, unknown>) {
  const plan = Number(body.plan_searches_left), total = Number(body.total_searches_left);
  return !Number.isFinite(plan) || !Number.isFinite(total) || plan <= SERP_LIMITS.accountFloor || total <= SERP_LIMITS.accountFloor;
}
export function providerBlock(status: number, error: unknown): string | null {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate_limit";
  if (typeof error === "string" && /quota|run out|searches.*(exhaust|limit)|limit.*(search|month)|credits/i.test(error)) return "monthly_limit";
  return null;
}
type Gate = { allowed: boolean; reason?: string; check_account?: boolean };
type Dependencies = { db: any; key?: string; fetcher?: typeof fetch; clock?: () => number };
export function createSerpReserve({ db, key, fetcher = fetch, clock = Date.now }: Dependencies) {
  const cache = new Map<string, { at: number; rows: any[] }>();
  const rpc = async (action: string, alertId?: string, daily = false, reason?: string): Promise<Gate> => {
    try {
      const { data, error } = await db.rpc("serpapi_reserve", { p_action: action, p_alert_id: alertId ?? null, p_daily_alert: daily, p_reason: reason ?? null });
      if (error || !data) return { allowed: false, reason: "storage_unavailable" };
      return data;
    } catch { return { allowed: false, reason: "storage_unavailable" }; }
  };
  const request = async (url: string) => {
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(20000) });
      const body = await response.json();
      const reason = providerBlock(response.status, body?.error);
      if (reason) await rpc("block", undefined, false, reason);
      return { ok: response.ok && !body?.error, body, reason };
    } catch { return { ok: false, body: null, reason: null }; }
  };
  return async (a: Request, scheduled = false): Promise<{ rows: any[]; status: string; active: boolean }> => {
    const empty = (status: string) => ({ rows: [], status, active: false });
    if (!key) return empty("disabled");
    const dates = reserveDates(a, new Date(clock()));
    if (!dates) return empty("outside_horizon");
    const gate = await rpc("account");
    if (!gate.allowed) return empty(gate.reason ?? "blocked");
    if (gate.check_account) {
      const account = await request(`https://serpapi.com/account.json?${new URLSearchParams({ api_key: key })}`);
      if (!account.ok) return empty(account.reason ?? "account_unavailable");
      if (accountLow(account.body)) { await rpc("block", undefined, false, "monthly_limit"); return empty("monthly_limit"); }
      const saved = await rpc("account_ok");
      if (!saved.allowed) return empty(saved.reason ?? "storage_unavailable");
    }
    const ck = `${a.origin}|${a.destination}|${dates.dep}|${dates.ret}|${a.max_stops ?? "any"}`;
    const hit = cache.get(ck);
    if (hit && clock() - hit.at < 6 * 3600000) return { rows: hit.rows, status: "cached", active: hit.rows.length > 0 };
    const slot = await rpc("search", a.id, scheduled);
    if (!slot.allowed) return empty(slot.reason ?? "blocked");
    const params = new URLSearchParams({ engine: "google_flights", departure_id: airportsFor(a.origin), arrival_id: airportsFor(a.destination), outbound_date: dates.dep, type: dates.ret ? "1" : "2", currency: "BRL", hl: "pt-br", gl: "br", api_key: key });
    if (dates.ret) params.set("return_date", dates.ret);
    // SerpApi: 1 = direto, 2 = até 1 parada, 3 = até 2.
    if (["0", "1", "2"].includes(String(a.max_stops))) params.set("stops", String(Number(a.max_stops) + 1));
    const result = await request(`https://serpapi.com/search.json?${params}`);
    if (!result.ok) return empty(result.reason ?? "unavailable");
    const time = (s?: string) => s ? String(s).replace(" ", "T").slice(0, 16) : null;
    const rows = [...(result.body?.best_flights ?? []), ...(result.body?.other_flights ?? [])].filter((f) => Number(f.price) > 0 && f.flights?.length).map((f) => {
      const first = f.flights[0], last = f.flights[f.flights.length - 1];
      const [code, ...number] = String(first.flight_number ?? "").split(" ");
      return { departure_at: time(first.departure_airport?.time) ?? dates.dep, return_at: dates.ret, price: Number(f.price), airline: code || null, flight_number: number.join("") || null,
        transfers: f.flights.length - 1, duration_to: f.total_duration, destination: a.destination, _from: first.departure_airport?.id ?? null, _near: dates.near,
        _arrive: time(last.arrival_airport?.time), _layovers: (f.layovers ?? []).map((l: any) => ({ code: l.id, name: l.name || l.id })) };
    });
    cache.set(ck, { at: clock(), rows });
    return { rows, status: "searched", active: rows.length > 0 };
  };
}