import { test } from "node:test";
import assert from "node:assert/strict";
import { criarFontes, emOrdem, lerEstiloSerp, lerKiwi, lerPaginaGoogle, montarTfs, ORDEM, type Pedido } from "../supabase/functions/check-flight-prices/fontes";
import { airportsFor } from "../supabase/functions/check-flight-prices/serpReserve";
const p: Pedido = { origem: "SAO", destino: "MDZ", ida: "2027-05-10", volta: "2027-05-17", aproximado: false };
const voo = { price: 1500, total_duration: 300, flights: [{ flight_number: "LA 8010", departure_airport: { id: "GRU", time: "2027-05-10 08:00" }, arrival_airport: { id: "SCL", name: "Santiago", time: "2027-05-10 12:00" } }, { departure_airport: { id: "SCL" }, arrival_airport: { id: "MDZ", time: "2027-05-10 14:00" } }] };
test("ordem de prioridade", () => assert.deepEqual([...ORDEM], ["brightdata", "serpapi", "kiwi", "apify", "scrapedo", "hasdata"]));
test("formato SerpApi e camelCase dão a mesma linha", () => {
  const [l] = lerEstiloSerp({ best_flights: [voo] }, p);
  assert.equal(l.price, 1500); assert.equal(l.airline, "LA"); assert.equal(l.flight_number, "8010"); assert.equal(l.transfers, 1); assert.equal(l._layovers[0].code, "SCL"); assert.equal(l.return_at, "2027-05-17");
  const camel = { bestFlights: [{ price: 1500, totalDuration: 300, flights: [{ flightNumber: "LA 8010", departureAirport: { id: "GRU", time: "2027-05-10 08:00" }, arrivalAirport: { id: "SCL", name: "Santiago", time: "2027-05-10 12:00" } }, { departureAirport: { id: "SCL" }, arrivalAirport: { id: "MDZ", time: "2027-05-10 14:00" } }] }] };
  assert.deepEqual(lerEstiloSerp(camel, p), [l]);
});
test("outra moeda ou outra data nunca vira preço", () => {
  assert.equal(lerEstiloSerp({ search_parameters: { currency: "USD" }, best_flights: [voo] }, p).length, 0);
  assert.equal(lerEstiloSerp({ search_metadata: { ignored_parameters: ["currency"] }, best_flights: [voo] }, p).length, 0);
  assert.equal(lerEstiloSerp({ best_flights: [voo] }, { ...p, ida: "2027-05-11" }).length, 0);
});
test("tfs reproduz o exemplo da documentação (estrutura)", () => {
  const b = Buffer.from(montarTfs(["GRU", "CGH"], ["MDZ"], "2027-05-10", "2027-05-17"), "base64url").toString("latin1");
  assert.ok(b.startsWith("\x08\x1c\x10\x02\x1a")); assert.ok(b.endsWith("\x98\x01\x01"));
  for (const x of ["GRU", "CGH", "MDZ", "2027-05-10", "2027-05-17"]) assert.ok(b.includes(x));
  assert.ok(Buffer.from(montarTfs(["GRU"], ["REC"], "2027-05-10", null), "base64url").toString("latin1").endsWith("\x98\x01\x02"));
});
const pagina = (moeda: string) => {
  const t: any[] = Array(23).fill(null); t[3] = "GRU"; t[4] = "Guarulhos"; t[5] = "Mendoza"; t[6] = "MDZ"; t[8] = [8]; t[10] = [11, 30]; t[20] = [2027, 5, 10]; t[21] = [2027, 5, 10]; t[22] = ["G3", "7460"];
  const f: any[] = Array(10).fill(null); f[2] = [t]; f[9] = 210;
  return `<script>AF_initDataCallback({key: 'ds:1', hash: '2', data:${JSON.stringify([null, null, null, [[[f, [[null, 1234], "x"]]]]])}, sideChannel: {}});</script>${moeda}`;
};
test("página do Google Voos", () => {
  const l = lerPaginaGoogle(pagina("R$ 1.234"), p)!;
  assert.equal(l.length, 1); assert.equal(l[0].price, 1234); assert.equal(l[0].departure_at, "2027-05-10T08:00"); assert.equal(l[0]._arrive, "2027-05-10T11:30"); assert.equal(l[0].airline, "G3");
  assert.equal(lerPaginaGoogle(pagina("US$ 1,234").replace("US$", "USD"), p), null);
  assert.equal(lerPaginaGoogle("<html>captcha</html>", p), null);
});
const kiwi = (currency: string) => `event: message\ndata: ${JSON.stringify({ result: { structuredContent: { currency, itineraries: [{ price: 200, bookingUrl: "https://kiwi.com/u/abc", outbound: { departureTime: "2027-05-10T08:00:00", arrivalTime: "2027-05-10T14:00:00", durationSeconds: 21600, segments: [{ from: "GRU", to: "SCL", toCity: "Santiago", carrier: "LA", flightNumber: "8010" }, { from: "SCL", to: "MDZ", carrier: "LA", flightNumber: "2" }] }, inbound: { departureTime: "2027-05-17T08:00:00", segments: [{}] } }] } } })}\n`;
test("Kiwi: preço em reais, com link próprio", () => {
  const r = lerKiwi(kiwi("BRL"), p);
  assert.equal(r.linhas[0].price, 200); assert.equal(r.linhas[0].transfers, 1); assert.equal(r.linhas[0].return_transfers, 0); assert.equal(r.linhas[0]._kiwi_url, "https://kiwi.com/u/abc");
  assert.equal(lerKiwi(kiwi("EUR"), p).ok, false);
  assert.equal(lerKiwi('data: {"result":{"structuredContent":{"error":"Something went wrong."}}}', p).ok, false);
});
test("fonte sem chave é pulada; chave recusada bloqueia", async () => {
  const f = criarFontes({ hasdata: "x" }, airportsFor, (async () => new Response("{}", { status: 401 })) as typeof fetch);
  assert.equal(f.ligada("brightdata"), false); assert.equal(f.ligada("kiwi"), true);
  assert.equal((await f.consultar("hasdata", p)).bloqueio, "unauthorized");
});
test("Kiwi instável: tenta de novo até 3 vezes", async () => {
  let n = 0;
  const f = criarFontes({}, airportsFor, (async () => new Response(++n < 3 ? 'data: {"result":{"structuredContent":{"error":"x"}}}' : kiwi("BRL"))) as typeof fetch, 0);
  assert.equal((await f.consultar("kiwi", p)).linhas.length, 1); assert.equal(n, 3);
});
test("para na primeira fonte com preço e respeita o prazo", async () => {
  const usadas: string[] = []; let t = 0;
  const c = (fonte: any, n: number) => ({ fonte, buscar: async () => { usadas.push(fonte); t += 10; return Array(n).fill(1); } });
  assert.equal((await emOrdem([c("brightdata", 0), c("serpapi", 2), c("kiwi", 1)], 100, () => t)).fonte, "serpapi");
  assert.deepEqual(usadas, ["brightdata", "serpapi"]);
  assert.equal((await emOrdem([c("brightdata", 0), c("serpapi", 2)], 5, () => t)).fonte, null);
});
