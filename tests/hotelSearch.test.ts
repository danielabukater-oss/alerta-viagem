import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  RAIO_MAXIMO,
  buscarHoteisNoRaio,
  buscarHotelPorNome,
  distanciaMetros,
  extrairTripadvisorKey,
  formatarDistancia,
  linkGoogleMaps,
} from "../src/lib/hotelSearch";
import { hoteisVisiveis } from "../src/lib/features";

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (globalThis as any).window;
});

test("distância: ~111 m por 0,001° de latitude e zero no mesmo ponto", () => {
  assert.equal(distanciaMetros(-22.97, -43.18, -22.97, -43.18), 0);
  const d = distanciaMetros(-22.97, -43.18, -22.971, -43.18);
  assert.ok(d > 105 && d < 116, `distância inesperada: ${d}`);
});

test("formata distância em metros e km", () => {
  assert.equal(formatarDistancia(undefined), "");
  assert.equal(formatarDistancia(149.6), "150 m");
  assert.equal(formatarDistancia(1530), "1,5 km");
});

test("extrai o código do TripAdvisor e recusa textos sem ele", () => {
  assert.equal(
    extrairTripadvisorKey("https://www.tripadvisor.com.br/Hotel_Review-g303506-d299108-Reviews-Copacabana.html"),
    "g303506-d299108",
  );
  assert.equal(extrairTripadvisorKey("hotel qualquer"), null);
});

test("link do Google Maps usa as coordenadas", () => {
  assert.equal(linkGoogleMaps(-22.9, -43.1), "https://www.google.com/maps/search/?api=1&query=-22.9,-43.1");
});

test("busca por nome ignora termos curtos sem chamar a rede", async () => {
  let chamadas = 0;
  globalThis.fetch = (async () => { chamadas++; return new Response("[]"); }) as typeof fetch;
  assert.deepEqual(await buscarHotelPorNome("ab"), []);
  assert.equal(chamadas, 0);
});

test("busca por nome converte o retorno do Nominatim", async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify([
      {
        osm_type: "node", osm_id: 42, lat: "-22.97", lon: "-43.18", name: "Hotel Teste", display_name: "Hotel Teste, Rio",
        type: "hotel", address: { road: "Av. Atlântica", house_number: "1702", city: "Rio de Janeiro", country: "Brasil" },
        extratags: { website: "hotelteste.com.br" },
      },
      { osm_type: "invalido", osm_id: 1, lat: "0", lon: "0", display_name: "x" },
    ]))) as typeof fetch;
  const r = await buscarHotelPorNome("Hotel Teste");
  assert.equal(r.length, 1);
  assert.equal(r[0].osm_type, "node");
  assert.equal(r[0].city, "Rio de Janeiro");
  assert.equal(r[0].address, "Av. Atlântica, 1702 – Rio de Janeiro");
  assert.equal(r[0].website, "https://hotelteste.com.br");
});

test("busca no raio limita a 300 m, ordena por distância e usa o próximo servidor se um falhar", async () => {
  const consultas: string[] = [];
  let tentativa = 0;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    consultas.push(decodeURIComponent(String(init?.body)));
    if (tentativa++ === 0) return new Response("erro", { status: 504 });
    return new Response(JSON.stringify({
      elements: [
        { type: "node", id: 2, lat: -22.9718, lon: -43.18, tags: { tourism: "hotel", name: "Longe" } },
        { type: "way", id: 1, center: { lat: -22.9701, lon: -43.18 }, tags: { tourism: "hostel" } },
      ],
    }));
  }) as typeof fetch;
  const r = await buscarHoteisNoRaio(-22.97, -43.18, 5000);
  assert.ok(consultas.every((q) => q.includes(`around:${RAIO_MAXIMO},`)));
  assert.equal(r.fonte, "overpass.kumi.systems");
  assert.equal(r.avisos.length, 1);
  assert.deepEqual(r.hoteis.map((h) => h.name), ["Hospedagem sem nome", "Longe"]);
});

test("trava: hotéis ficam ocultos no site publicado e visíveis na prévia", () => {
  const comHost = (hostname: string, search = "") => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).window = { location: { hostname, search } };
    return hoteisVisiveis();
  };
  assert.equal(comHost("alerta-viagem.lovable.app"), false);
  assert.equal(comHost("id-preview--abc.lovable.app"), true);
  assert.equal(comHost("localhost"), true);
  assert.equal(comHost("alerta-viagem.lovable.app", "?preview=hoteis"), true);
});
