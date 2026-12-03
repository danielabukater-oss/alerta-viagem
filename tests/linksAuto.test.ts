import { test } from "node:test";
import assert from "node:assert/strict";
import { avaliarCandidato, chaveTripadvisor, normalizarBooking, palavrasChave } from "../src/lib/linksAuto";

// Casos reais conferidos em 02/12/2026 com os conectores da Booking e do TripAdvisor.
const campo = { name: "Campo dos sonhos", city: "Socorro", lat: -22.5468242, lon: -46.5164214 };
const bkCampo = { fonte: "booking" as const, nome: "Hotel Fazenda Campo dos Sonhos", lat: -22.537123, lon: -46.499636, url: "https://www.booking.com/hotel/br/fazenda-campo-dos-sonhos.html" };
const taCampo = { fonte: "tripadvisor" as const, nome: "Hotel Fazenda Campo dos Sonhos", lat: -22.53804, lon: -46.498802, url: "/Hotel_Review-g737068-d2305220-Reviews-x.html" };

test("links: normaliza Booking e lê a chave do TripAdvisor", () => {
  assert.equal(normalizarBooking("https://www.booking.com/hotel/br/cassino-resort-all-inclusive-pocos-de-caldas.pt-br.html?aid=1&label=x"), "https://www.booking.com/hotel/br/cassino-resort-all-inclusive-pocos-de-caldas.html");
  assert.equal(normalizarBooking("https://www.booking.com/searchresults.html?ss=x"), null);
  assert.equal(chaveTripadvisor("https://www.tripadvisor.com.br/Hotel_Review-g303391-d23401274-Reviews-Cassino.html"), "g303391-d23401274");
  assert.equal(chaveTripadvisor("https://www.tripadvisor.com.br/Restaurant_Review-g1-d2"), null);
});

test("links: palavras-chave ignoram tipo de hotel e a cidade", () => {
  assert.deepEqual(palavrasChave("Hotel Fazenda Campo dos Sonhos", "Socorro"), ["campo", "sonhos"]);
  assert.deepEqual(palavrasChave("Cassino All Inclusive Resort Poços de Caldas", "Poços de caldas mg"), ["cassino"]);
});

test("links: confirmação cruzada Booking × TripAdvisor grava sozinho mesmo com ponto salvo impreciso", () => {
  assert.equal(avaliarCandidato(campo, bkCampo, taCampo).nivel, "auto");
  assert.equal(avaliarCandidato(campo, taCampo, bkCampo).nivel, "auto");
  // Sem a outra fonte, a 2 km do ponto salvo, vira sugestão para a pessoa confirmar.
  assert.equal(avaliarCandidato(campo, bkCampo).nivel, "sugestao");
});

test("links: descarta hotel de nome parecido ou de outra cidade", () => {
  const colina = { fonte: "tripadvisor" as const, nome: "Hotel Fazenda Colina Dos Sonhos", lat: -22.58128, lon: -46.491421, url: "/Hotel_Review-g737068-d20035201" };
  assert.equal(avaliarCandidato(campo, colina).nivel, "descartar");
  const golden = { fonte: "tripadvisor" as const, nome: "Hotel Golden Tulip Sao Jose Dos Campos", lat: -23.203636, lon: -45.90952, url: "/Hotel_Review-g1-d8010703" };
  assert.equal(avaliarCandidato(campo, golden).nivel, "descartar");
});

test("links: mesmo nome perto do ponto salvo grava sozinho; Casino = Cassino", () => {
  const casino = { name: "Casino", city: "Poços de caldas mg", lat: -21.833153, lon: -46.505104 };
  const ta = { fonte: "tripadvisor" as const, nome: "Cassino All Inclusive Resort Poços de Caldas", lat: -21.83299, lon: -46.50522, url: "/Hotel_Review-g303391-d23401274" };
  const r = avaliarCandidato(casino, ta);
  assert.equal(r.nivel, "auto");
  assert.ok((r.dist_m ?? 999) < 50);
});
