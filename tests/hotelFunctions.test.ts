import { test } from "node:test";
import assert from "node:assert/strict";
import {
  avaliarSite, detectarMotor, dominioBase, ehNaoOficial, linkReservaComDatas, linksDuckDuckGo, nomeNaPagina, normalizarUrl,
  robotsPermite, textoPromocao,
} from "../supabase/functions/_shared/hotelWeb";
import {
  MAX_COMBINACOES, combinacoes, linksExternos, melhorPreco, motivoAviso, ofertasXotelo, validarPedido, type Oferta,
} from "../supabase/functions/_shared/hotelPrices";

test("normaliza URLs e calcula o domínio registrável", () => {
  assert.equal(normalizarUrl("www.hotel.com.br"), "https://www.hotel.com.br/");
  assert.equal(normalizarUrl("javascript:alert(1)"), null);
  assert.equal(dominioBase("https://reservas.hotelmar.com.br/x"), "hotelmar.com.br");
  assert.equal(dominioBase("https://www.hotel.pt"), "hotel.pt");
});

test("agências e redes sociais não contam como site oficial", () => {
  for (const u of ["https://www.booking.com/hotel/br/x.html", "https://www.tripadvisor.com.br/Hotel_Review", "https://br.trivago.com/", "https://instagram.com/hotel"]) {
    assert.equal(ehNaoOficial(u), true, u);
  }
  assert.equal(ehNaoOficial("https://www.pousadadomar.com.br/"), false);
  assert.equal(ehNaoOficial("https://bookingcomplex.com.br/"), false);
});

test("reconhece o nome do hotel na página, sem acentos e sem palavras genéricas", () => {
  const html = "<html><head><title>Pousada São Conrado | Ilhabela</title></head><body>Bem-vindo</body></html>";
  assert.equal(nomeNaPagina("Pousada Sao Conrado", html), 1);
  assert.equal(nomeNaPagina("Hotel Copacabana Palace", html), 0);
});

test("detecta motor de reservas e preenche datas no Omnibees", () => {
  const html = `<a href="https://book.omnibees.com/hotelresults?q=1234&lang=pt-BR">Reservar</a>`;
  const r = detectarMotor(html, "https://hotel.com.br/");
  assert.equal(r.motor, "Omnibees");
  const link = new URL(linkReservaComDatas(r.link!, "2027-01-20", "2027-01-23", 2, [5]));
  assert.equal(link.searchParams.get("CheckIn"), "20012027");
  assert.equal(link.searchParams.get("CheckOut"), "23012027");
  assert.equal(link.searchParams.get("ad"), "2");
  assert.equal(link.searchParams.get("ch"), "1");
});

test("preenche datas em campos genéricos respeitando o formato existente", () => {
  const l = new URL(linkReservaComDatas("https://reservas.hotel.com.br/?checkin=01/01/2027&checkout=02/01/2027&adults=1", "2027-02-10", "2027-02-12", 3, []));
  assert.equal(l.searchParams.get("checkin"), "10/02/2027");
  assert.equal(l.searchParams.get("checkout"), "12/02/2027");
  assert.equal(l.searchParams.get("adults"), "3");
  assert.equal(linkReservaComDatas("https://hotel.com.br/reservas", "2027-02-10", "2027-02-12", 2, []), "https://hotel.com.br/reservas");
});

test("encontra texto de promoção e ignora páginas sem promoção", () => {
  assert.match(textoPromocao("<p>Black Friday: 30% OFF em todas as suítes até domingo.</p>")!, /30% OFF/);
  assert.equal(textoPromocao("<p>Café da manhã incluso.</p>"), null);
});

test("robots.txt: respeita Disallow e Allow mais específico", () => {
  const robots = "User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /reservas\nAllow: /reservas/publico\n";
  assert.equal(robotsPermite(robots, "/"), true);
  assert.equal(robotsPermite(robots, "/reservas/x"), false);
  assert.equal(robotsPermite(robots, "/reservas/publico/a"), true);
  assert.equal(robotsPermite("User-agent: *\nDisallow: /", "/"), false);
  assert.equal(robotsPermite(null, "/"), true);
});

test("pontua o site oficial", () => {
  assert.equal(avaliarSite({ nome: 1, mesmoDominioOsm: true, motor: null, registroBr: null, agencia: false }).status, "confirmado");
  assert.equal(avaliarSite({ nome: 1, mesmoDominioOsm: false, motor: null, registroBr: null, agencia: false }).status, "provavel");
  assert.equal(avaliarSite({ nome: 0, mesmoDominioOsm: false, motor: "Omnibees", registroBr: true, agencia: false }).status, "nao_confirmado");
  assert.equal(avaliarSite({ nome: 1, mesmoDominioOsm: true, motor: "X", registroBr: true, agencia: true }).status, "nao_confirmado");
});

test("extrai resultados do DuckDuckGo", () => {
  const html = `<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.hotelx.com.br%2F&rut=1">Hotel X</a>`;
  assert.deepEqual(linksDuckDuckGo(html), ["https://www.hotelx.com.br/"]);
});

test("valida o pedido da tela", () => {
  const base = { adults: 2, rooms: 1, children_ages: [] };
  assert.equal(validarPedido({ ...base, search_mode: "exact", check_in: "2027-01-10", check_out: "2027-01-12" }, "2026-12-01"), null);
  assert.equal(validarPedido({ ...base, search_mode: "exact", check_in: "2026-11-10", check_out: "2027-01-12" }, "2026-12-01"), "O check-in deve ser hoje ou depois");
  assert.equal(validarPedido({ ...base, search_mode: "exact", check_in: "2027-01-12", check_out: "2027-01-12" }, "2026-12-01"), "O check-out deve ser depois do check-in");
  assert.equal(validarPedido({ ...base, adults: 0, search_mode: "exact", check_in: "2027-01-10", check_out: "2027-01-12" }, "2026-12-01"), "Adultos inválidos");
  assert.equal(validarPedido({ ...base, search_mode: "flexible", depart_from: "2027-01-01", depart_to: "2027-01-31", nights_min: 3, nights_max: 2 }, "2026-12-01"), "Noites inválidas");
});

test("datas flexíveis geram até 6 combinações; fim de semana prioriza sexta/sábado", () => {
  const c = combinacoes({ search_mode: "flexible", depart_from: "2027-01-01", depart_to: "2027-01-31", nights_min: 2, nights_max: 4, adults: 2, children_ages: [], rooms: 1 });
  assert.ok(c.length <= MAX_COMBINACOES && c.length >= 3);
  assert.ok(c.every((x) => x.check_in >= "2027-01-01" && x.check_in <= "2027-01-31" && x.check_out > x.check_in));
  const f = combinacoes({ search_mode: "flexible", depart_from: "2027-01-04", depart_to: "2027-01-17", nights_min: 2, nights_max: 2, weekends: true, adults: 2, children_ages: [], rooms: 1 });
  assert.ok(f.every((x) => [5, 6].includes(new Date(`${x.check_in}T00:00:00Z`).getUTCDay())));
  assert.deepEqual(combinacoes({ search_mode: "exact", check_in: "2027-01-10", check_out: "2027-01-12", adults: 2, children_ages: [], rooms: 1 }), [{ check_in: "2027-01-10", check_out: "2027-01-12" }]);
});

const c = { check_in: "2027-01-10", check_out: "2027-01-13" };

test("Xotelo: diária com taxa, total pelas noites e só em reais", () => {
  const r = ofertasXotelo({ error: null, result: { currency: "BRL", rates: [{ name: "Booking.com", rate: 500, tax: 50 }, { name: "Zero", rate: 0 }] } }, c, "g1-d2", "t");
  assert.equal(r.erro, null);
  assert.equal(r.ofertas.length, 1);
  assert.equal(r.ofertas[0].price_night, 550);
  assert.equal(r.ofertas[0].price_total, 1650);
  assert.equal(r.ofertas[0].url, "https://www.tripadvisor.com.br/Hotel_Review-g1-d2-Reviews.html");
  assert.match(ofertasXotelo({ error: null, result: { currency: "USD", rates: [{ rate: 100 }] } }, c, "g1-d2", "t").erro!, /USD/);
  assert.equal(ofertasXotelo({ error: "Invalid hotel_key" }, c, "g1-d2", "t").erro, "Invalid hotel_key");
});

test("links externos levam datas e hóspedes", () => {
  const l = linksExternos({ name: "Hotel X", city: "Ilhabela" }, c, { adults: 2, children_ages: [4, 9], rooms: 1 }, "t");
  const booking = new URL(l.find((o) => o.source === "Booking.com")!.url!);
  assert.equal(booking.searchParams.get("checkin"), "2027-01-10");
  assert.deepEqual(booking.searchParams.getAll("age"), ["4", "9"]);
  assert.ok(l.every((o) => o.tipo === "busca_externa" && o.price_total === null));
});

test("melhor preço respeita o tipo de alvo e ignora links sem preço", () => {
  const o = (source: string, total: number | null, noite: number | null): Oferta => ({ source, tipo: total ? "ota_api" : "busca_externa", price_total: total, price_night: noite, currency: "BRL", url: null, promo_text: null, checked_at: "", check_in: "", check_out: "" });
  const lista = [o("A", 900, 300), o("B", 800, 400), o("Link", null, null)];
  assert.equal(melhorPreco(lista, "total")!.source, "B");
  assert.equal(melhorPreco(lista, "diaria")!.source, "A");
  assert.equal(melhorPreco([o("Link", null, null)], "total"), null);
});

test("aviso: alvo, queda de 10%, promoção nova e no máximo 1 por dia", () => {
  const agora = Date.parse("2027-01-01T12:00:00Z");
  const a = { target_type: "diaria" as const, target_price: 400, last_price: 500, last_promo_text: null, last_notified_at: null };
  assert.equal(motivoAviso(a, 390, null, agora), "alvo");
  assert.equal(motivoAviso(a, 450, null, agora), "queda");
  assert.equal(motivoAviso(a, 480, null, agora), null);
  assert.equal(motivoAviso(a, 480, "20% off", agora), "promocao");
  assert.equal(motivoAviso({ ...a, last_promo_text: "20% off" }, 480, "20% off", agora), null);
  assert.equal(motivoAviso({ ...a, last_notified_at: "2027-01-01T01:00:00Z" }, 300, null, agora), null);
});
