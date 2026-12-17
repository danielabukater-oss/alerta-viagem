import { test } from "node:test";
import assert from "node:assert/strict";
import { agruparPorChave, chaveRotaVoo, ordenarPorPreco, periodoVoo, precoAlternativoVoo } from "../src/lib/agruparAlertas";

const base = { origin: "SAO", destination: "MEX", destination_type: "airport", search_mode: "flexible", trip_days: 7, trip_days_flex: 1 };
const jan = { ...base, id: "j", depart_from: "2027-01-01", depart_to: "2027-01-31", last_price: 3809 };
const fev = { ...base, id: "f", depart_from: "2027-02-01", depart_to: "2027-02-28", last_price: 3595 };
const mar = { ...base, id: "m", depart_from: "2027-03-01", depart_to: "2027-03-31", last_price: null };
const igu = { ...base, id: "i", destination: "IGU", depart_from: "2027-01-01", depart_to: "2027-01-31", last_price: 724 };
const soIda = { ...jan, id: "s", trip_days: null };

test("mesma rota (SAO→MEX jan/fev/mar) vira um conjunto; outra rota e só ida ficam separadas", () => {
  const g = agruparPorChave([jan, igu, fev, soIda, mar], chaveRotaVoo);
  assert.deepEqual(g.map((x) => x.map((a) => a.id)), [["j", "f", "m"], ["i"], ["s"]]);
});

test("linhas ordenadas pelo menor valor, sem preço por último", () => {
  assert.deepEqual(ordenarPorPreco([jan, mar, fev], (a) => a.last_price).map((a) => a.id), ["f", "j", "m"]);
});

test("período curto", () => {
  assert.equal(periodoVoo(jan), "Ida 01/01/27 a 31/01/27 · 7±1 dias");
  assert.equal(periodoVoo({ origin: "SAO", destination: "MDZ", search_mode: "exact", departure_date: "2027-06-03", return_date: "2027-06-08" }), "03/06/27 → 08/06/27");
});

test("sem ida e volta: mostra só ida ou referência do mês em vez de nada", () => {
  const f = (n: number) => `R$ ${n}`;
  assert.equal(precoAlternativoVoo({ ...jan, last_offers: [{ price: 841, one_way_fallback: true }, { price: 601, one_way_fallback: true }] }, f), "Só ida a partir de R$ 601");
  assert.equal(precoAlternativoVoo({ ...jan, last_offers: [{ price: 1073, one_way_fallback: true, source: "month_stats" }] }, f), "Referência do mês: R$ 1073");
  assert.equal(precoAlternativoVoo({ ...jan, last_offers: [] }, f), null);
});
