import { test } from "node:test";
import assert from "node:assert/strict";
import { acharSaida, deveGravar, escolherNovos, FONTE_CPC, FONTE_MD, lerCPC, lerFeed, lerTabelasMD, navioIgual } from "../supabase/functions/atualizar-cruzeiros/fontes";
const agora = Date.parse("2026-12-28T20:00:00Z");
const html = (mod: string) => `<script>{"dateModified":"${mod}"}</script><table><tr><th>Navio</th><th>Data de embarque</th><th>Roteiro</th><th>Valor</th></tr>
<tr><td>MSC Divina</td><td>09/02/2027 (3 noites)</td><td>Santos &#8211; Búzios</td><td>A partir de <b>R$ 2.564</b>*</td></tr>
<tr><td>MSC Divina (cruzeiro temático)</td><td>29/12/2026 (4 noites)</td><td>Santos</td><td>A partir de R$ 9.088 (interna)</td></tr>
<tr><td>MSC Musica</td><td>31/11/2026 (1 noite)</td><td>x</td><td>R$ 500</td></tr></table>`;
test("Melhores Destinos: lê a tabela com a data da página", () => {
  const l = lerTabelasMD(html("2026-12-20T10:00:00+00:00"), "https://m", undefined, agora);
  assert.equal(l.length, 2); assert.equal(l[0].price, 2564); assert.equal(l[0].embark_date, "2027-02-09"); assert.equal(l[0].nights, 3); assert.equal(l[0].observed_at, "2026-12-20T10:00:00.000Z");
  assert.match(l[1].basis, /interna/); assert.ok(navioIgual(l[1].ship, "MSC Divina"));
  assert.equal(lerTabelasMD(html("2026-11-25T10:00:00+00:00"), "https://m", undefined, agora).length, 0);
});
const cpc = { pagination: { totalPages: 2 }, data: [{ ship: "MSC DIVINA", departureDate: "2027-02-09", nights: 3, url: "https://cruisepricecheck.com/cruise/1", taxesIncluded: true, fares: [
  { cabin: "balcony", price: 769, currency: "USD", fareBasis: "per_person", occupancy: 2, checkedAt: "2026-12-28T18:00:00Z" }, { cabin: "inside", price: 569, currency: "USD", fareBasis: "per_person", occupancy: 2, checkedAt: "2026-12-28T18:00:00Z" },
  { cabin: "inside", price: 100, currency: "GBP", fareBasis: "per_person", occupancy: 2, checkedAt: "2026-12-28T18:00:00Z" }] }] };
test("Cruise Price Check: menor cabine em dólar, com link da saída", () => {
  const { achados: [a], paginas } = lerCPC(cpc);
  assert.equal(paginas, 2); assert.equal(a.price, 569); assert.match(a.basis, /interna, com impostos/); assert.equal(a.source_url, "https://cruisepricecheck.com/cruise/1");
});
const saidas = [{ id: "a", ship: "MSC Divina", embark_date: "2027-02-09", nights: 3 }, { id: "b", ship: "MSC Divina", embark_date: "2027-03-14", nights: 3 }, { id: "c", ship: "MSC Divina", embark_date: "2027-03-14", nights: 16 }];
test("só casa navio, data e noites iguais", () => {
  const a = lerCPC(cpc).achados[0];
  assert.equal(acharSaida(a, saidas)?.id, "a"); assert.equal(acharSaida({ ...a, nights: 4 }, saidas), null);
  assert.equal(acharSaida({ ...a, embark_date: "2027-03-14", nights: 16 }, saidas)?.id, "c"); assert.equal(acharSaida({ ...a, embark_date: "2027-03-14", nights: null }, saidas), null);
});
test("prioridade: tabela em reais recente antes do dólar", () => {
  const md = lerTabelasMD(html("2026-12-20T10:00:00+00:00"), "https://m", undefined, agora), c = lerCPC(cpc).achados;
  const r = escolherNovos([...md, ...c], saidas, new Map(), agora);
  assert.equal(r.novos.length, 1); assert.equal(r.novos[0].currency, "BRL");
  assert.equal(deveGravar({ price: 2564, currency: "BRL", source: FONTE_MD, observed_at: "2026-12-20T10:00:00Z" }, c[0], agora), false);
  // Preço já gravado mais novo que a tabela: a próxima fonte assume.
  assert.equal(escolherNovos([...md, ...c], saidas, new Map([["a", { price: 500, currency: "USD", source: "CruiseMapper", observed_at: "2026-12-22T00:00:00Z" }]]), agora).novos[0].source, FONTE_CPC);
});
test("preço igual não se repete antes de 6 dias", () => {
  const a = lerCPC(cpc).achados[0], u = { price: 569, currency: "USD", source: FONTE_CPC };
  assert.equal(deveGravar({ ...u, observed_at: "2026-12-27T18:00:00Z" }, a, agora), false);
  assert.equal(deveGravar({ ...u, observed_at: "2026-12-20T18:00:00Z" }, a, agora), true);
});
test("CruiseFeed", () => {
  assert.equal(lerFeed([{ ship_name: "Costa Diadema", departure_date: "2027-02-21", nights: 7, price_amount: 899, price_currency: "EUR" }, { price_amount: 0 }], agora).length, 1);
});
import { robotsPermite } from "../supabase/functions/atualizar-cruzeiros/logica";
test("robots.txt com curinga bloqueia só o que diz", () => {
  const md = "User-agent: *\nDisallow: /*.php$\nDisallow: /tag/\nDisallow: */feed/\nAllow: /wp-admin/admin-ajax.php\n";
  assert.equal(robotsPermite(md, "/cruzeiros-baratos-brasil.html"), true); assert.equal(robotsPermite(md, "/x/y.php"), false);
  assert.equal(robotsPermite(md, "/tag/a"), false); assert.equal(robotsPermite(md, "/a/feed/"), false); assert.equal(robotsPermite("User-agent: *\nDisallow: /", "/a"), false);
});
