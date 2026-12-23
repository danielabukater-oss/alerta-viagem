import { describe, expect, test } from "bun:test";
import { accountLow, airportsFor, createSerpReserve, providerBlock, reserveDates, SERP_LIMITS } from "./serpReserve.ts";
const now = new Date("2026-11-08T05:16:00Z");
const trip = { origin: "GRU", destination: "MIA", departure_date: "2027-02-26", return_date: "2027-03-05" };
const flight = { price: 1983, flights: [{ flight_number: "LA 123", departure_airport: { time: "2027-02-26 10:00" }, arrival_airport: { time: "2027-02-26 20:00" } }] };
function fixture(overrides: { missing?: boolean; account?: object; status?: number } = {}) {
  let day = 0, month = 0, checked = false, blocked = "", attempts = new Set<string>();
  const calls: string[] = [];
  const db = { rpc: async (_name: string, p: any) => {
    if (overrides.missing) return { error: new Error("missing") };
    if (p.p_action === "block") blocked = p.p_reason;
    if (blocked) return { data: { allowed: false, reason: blocked } };
    if (p.p_action === "account") return { data: { allowed: true, check_account: !checked } };
    if (p.p_action === "account_ok") checked = true;
    if (p.p_action === "search") {
      if (month >= 240) return { data: { allowed: false, reason: "monthly_limit" } };
      if (day >= 8) return { data: { allowed: false, reason: "daily_limit" } };
      if (p.p_daily_alert && attempts.has(p.p_alert_id)) return { data: { allowed: false, reason: "alert_daily_limit" } };
      day++; month++; if (p.p_alert_id) attempts.add(p.p_alert_id);
    }
    return { data: { allowed: true } };
  } };
  const fetcher = (async (url: string) => {
    const account = url.includes("account.json");
    calls.push(account ? "account" : "search");
    return new Response(JSON.stringify(account ? overrides.account ?? { plan_searches_left: 250, total_searches_left: 250 } : overrides.status ? { error: "blocked" } : { best_flights: [flight] }), { status: account ? 200 : overrides.status ?? 200 });
  }) as typeof fetch;
  return { db, fetcher, clock: () => now.getTime(), calls, setMonth: (n: number) => { month = n; }, nextDay: () => { day = 0; checked = false; attempts = new Set(); } };
}
describe("SerpApi reservation rules", () => {
  test("city codes become airport codes", () => {
    expect(airportsFor("SAO")).toBe("GRU,CGH,VCP");
    expect(airportsFor("MDZ")).toBe("MDZ");
  });
  test("8 searches daily", async () => {
    const f = fixture(), run = createSerpReserve({ ...f, key: "test-only" });
    for (let n = 0; n < 8; n++) expect((await run({ ...trip, origin: `A${n}` })).status).toBe("searched");
    expect((await run({ ...trip, origin: "NEW" })).status).toBe("daily_limit");
    expect(f.calls.filter((c) => c === "search")).toHaveLength(8);
    expect(SERP_LIMITS.daily).toBe(8);
  });
  test("240 monthly shared across workers", async () => {
    const f = fixture(); f.setMonth(239);
    const run = createSerpReserve({ ...f, key: "test-only" });
    await run(trip); f.nextDay();
    expect((await createSerpReserve({ ...f, key: "test-only" })({ ...trip, origin: "SAO" })).status).toBe("monthly_limit");
    expect(f.calls.filter((c) => c === "search")).toHaveLength(1);
    expect(SERP_LIMITS.monthly).toBe(240);
  });
  test("account checked once per day before searches", async () => {
    const f = fixture(), run = createSerpReserve({ ...f, key: "test-only" });
    await run(trip); await run({ ...trip, origin: "SAO" });
    expect(f.calls).toEqual(["account", "search", "search"]);
  });
  test("either account balance at 10 blocks", () => {
    expect(accountLow({ plan_searches_left: 10, total_searches_left: 250 })).toBe(true);
    expect(accountLow({ plan_searches_left: 250, total_searches_left: 10 })).toBe(true);
    expect(accountLow({ plan_searches_left: 11, total_searches_left: 11 })).toBe(false);
  });
  test("401 and 429 prevent subsequent requests", async () => {
    for (const status of [401, 429]) {
      const f = fixture({ status }), run = createSerpReserve({ ...f, key: "test-only" });
      await run(trip); await run({ ...trip, origin: "SAO" });
      expect(f.calls.filter((c) => c === "search")).toHaveLength(1);
    }
    expect(providerBlock(200, "You have run out of searches")).toBe("monthly_limit");
  });
  test("330 days inclusive, 331 days excluded", () => {
    const at = (days: number) => ({ ...trip, departure_date: new Date(now.getTime() + days * 86400000).toISOString().slice(0, 10) });
    expect(reserveDates(at(330), now)).not.toBeNull();
    expect(reserveDates(at(331), now)).toBeNull();
  });
  test("flexible midpoint plus trip days", () => {
    expect(reserveDates({ ...trip, search_mode: "flexible", depart_from: "2027-02-01", depart_to: "2027-02-28", trip_days: 7 }, now)).toEqual({ dep: "2027-02-14", ret: "2027-02-21", near: true });
  });
  test("cron one attempt per alert per UTC day", async () => {
    const f = fixture(), run = createSerpReserve({ ...f, key: "test-only" });
    await run({ ...trip, id: "alert" }, true);
    expect((await run({ ...trip, id: "alert", origin: "SAO" }, true)).status).toBe("alert_daily_limit");
    expect(f.calls.filter((c) => c === "search")).toHaveLength(1);
  });
  test("no key or missing storage never calls provider", async () => {
    const f = fixture({ missing: true });
    expect((await createSerpReserve(f)(trip)).status).toBe("disabled");
    expect((await createSerpReserve({ ...f, key: "test-only" })(trip)).status).toBe("storage_unavailable");
    expect(f.calls).toHaveLength(0);
  });
  test("cached search does not reserve another slot and roundtrip fare stays total", async () => {
    const f = fixture(), run = createSerpReserve({ ...f, key: "test-only" });
    const result = await run(trip);
    expect(result.rows[0].price).toBe(1983);
    expect(result.rows[0].return_at).toBe("2027-03-05");
    expect((await run(trip)).status).toBe("cached");
    expect(f.calls).toEqual(["account", "search"]);
  });
});