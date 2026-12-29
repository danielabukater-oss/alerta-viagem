import { test } from "node:test";
import assert from "node:assert/strict";
import { cabeNoGoogle, lerBrightHotel, lerHasHotel, mesmoHotel } from "../supabase/functions/_shared/precoHotel";
import { idBooking, linkBooking } from "../supabase/functions/_shared/linkHotel";
const p = { check_in: "2027-03-10", check_out: "2027-03-12", adults: 2, children_ages: [], rooms: 1 };
const corpo = (o: object = {}, currency = "BRL") => ({ overview: { title: "Hotel Casa Grande Resort & Spa", requested: { start_date: p.check_in, end_date: p.check_out }, currency, ...o }, prices: [{ title: "Booking.com", link: "https://www.google.com/x", price: { value: 900, currency }, price_with_tax: { value: 2000, currency } }] });
test("Bright Data: diária com impostos e total da estadia", () => {
  assert.deepEqual(lerBrightHotel(corpo(), "Casa Grande Hotel", "Guarujá", p).tarifas, [{ site: "Booking.com", diaria: 1000, total: 2000, url: null }]);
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
test("lista comum traz a diária no campo do total: não divide pelas noites de novo (Portal de Barequeçaba)", () => {
  const q = { check_in: "2027-01-13", check_out: "2027-01-16", adults: 2, children_ages: [5, 8], rooms: 1 };
  const v = (n: number) => ({ value: n, currency: "BRL" });
  const b = (occupancy: number) => ({ overview: { title: "Hotel Portal de Barequeçaba", currency: "BRL", requested: { start_date: q.check_in, end_date: q.check_out, occupancy } }, prices: [
    { title: "Booking.com", link: "https://www.google.com/aclk?sa=l&adurl=", price: v(872), price_with_tax: v(2616) },
    { title: "Booking.com", link: "https://www.google.com/travel/lodging/clk?pc=A&pcurl=https://www.booking.com/searchresults.pt.html?dest_id%3D479319%26highlighted_hotels%3D479319&s=x", price: v(872), price_with_tax: v(872) },
  ] });
  const t = lerBrightHotel(b(4), "Hotel Portal de Barequeçaba", "São Sebastião", q).tarifas;
  assert.equal(t.length, 1); assert.equal(t[0].diaria, 872); assert.equal(t[0].total, 2616);
  assert.equal(idBooking(t[0].url), "479319");
  assert.equal(lerBrightHotel(b(2), "Hotel Portal de Barequeçaba", "São Sebastião", q).tarifas.length, 0);
  const h = { name: "H", city: "C" };
  assert.match(linkBooking({ ...h, booking_url: "https://www.booking.com/hotel/br/portal.pt-br.html?x=1" }, q), /^https:\/\/www\.booking\.com\/hotel\/br\/portal\.html\?checkin=2027-01-13&checkout=2027-01-16&group_adults=2&group_children=2&no_rooms=1&selected_currency=BRL&age=5&age=8$/);
  assert.match(linkBooking({ ...h, booking_url: "https://www.booking.com/Share-abc" }, q, "479319"), /dest_id=479319&dest_type=hotel&highlighted_hotels=479319&checkin=2027-01-13/);
  assert.match(linkBooking(h, q), /ss=H%20C&checkin=2027-01-13/);
});
