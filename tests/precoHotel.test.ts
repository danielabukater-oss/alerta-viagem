import { test } from "node:test";
import assert from "node:assert/strict";
import { cabeNoGoogle, lerBrightHotel, lerHasHotel, mesmoHotel } from "../supabase/functions/_shared/precoHotel";
const p = { check_in: "2027-03-10", check_out: "2027-03-12", adults: 2, children_ages: [], rooms: 1 };
const corpo = (o: object = {}, currency = "BRL") => ({ overview: { title: "Hotel Casa Grande Resort & Spa", requested: { start_date: p.check_in, end_date: p.check_out }, currency, ...o }, prices: [{ title: "Booking.com", link: "https://www.google.com/x", price: { value: 900, currency }, price_with_tax: { value: 2000, currency } }] });
test("Bright Data: diária com impostos e total da estadia", () => {
  assert.deepEqual(lerBrightHotel(corpo(), "Casa Grande Hotel", "Guarujá", p).tarifas, [{ site: "Booking.com", diaria: 1000, total: 2000, url: "https://www.google.com/x" }]);
});
test("outro hotel, outras datas ou outra moeda não viram preço", () => {
  assert.equal(lerBrightHotel(corpo({ title: "Ibis Guarujá" }), "Casa Grande Hotel", "Guarujá", p).tarifas.length, 0);
  assert.equal(lerBrightHotel(corpo({ requested: { start_date: "2027-03-11", end_date: "2027-03-12" } }), "Casa Grande Hotel", null, p).tarifas.length, 0);
  assert.equal(lerBrightHotel(corpo({}, "USD"), "Casa Grande Hotel", null, p).tarifas.length, 0);
});
test("HasData: tarifa por site ou geral", () => {
  const h = { name: "Casa Grande Hotel", ratePerNight: { extractedLowest: 800 }, totalRate: { extractedLowest: 1600 } };
  assert.equal(lerHasHotel({ properties: [{ name: "Outro", ratePerNight: { extractedLowest: 1 } }, h] }, "Casa Grande Hotel", null, p).tarifas[0].total, 1600);
  assert.equal(lerHasHotel({ ...h, prices: [{ source: "Agoda", ratePerNight: { extractedLowest: 700 } }] }, "Casa Grande Hotel", null, p).tarifas[0].total, 1400);
});
test("HasData sem taxas é avisado", () => {
  const [t] = lerHasHotel({ properties: [{ name: "Casa Grande Hotel", ratePerNight: { extractedBeforeTaxesFees: 500 }, totalRate: { extractedBeforeTaxesFees: 1000 } }] }, "Casa Grande Hotel", null, p).tarifas;
  assert.equal(t.total, 1000); assert.match(t.site, /sem taxas/);
});
test("nome do hotel e ocupação", () => {
  assert.ok(!mesmoHotel("Ibis Santos", "Mercure Santos", "Santos")); assert.ok(mesmoHotel("Copacabana Palace", "Copacabana Palace, A Belmond Hotel", "Rio de Janeiro"));
  assert.ok(!cabeNoGoogle({ ...p, rooms: 2 })); assert.ok(!cabeNoGoogle({ ...p, adults: 6, children_ages: [3] }));
});
