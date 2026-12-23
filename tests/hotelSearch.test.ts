import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  RAIO_MAXIMO,
  buscarHoteisNoRaio,
  buscarHotelInteligente,
  buscarHotelPorNome,
  distanciaMetros,
  palavrasChave,
  regexSemAcento,
  semelhanca,
  extrairTripadvisorKey,
  formatarDistancia,
  linkGoogleMaps,
  interpretarLink,
  localizarHotelDoLink,
  problemaLink,
  cidadeDoEndereco,
  hoteisDoServidor,
  nomeDoTexto,
  notaNoLugar,
  quaseIgual,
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

test("trava: com HOTEIS_LIBERADO = true os hotéis aparecem também no site publicado", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).window = { location: { hostname: "alerta-viagem.lovable.app", search: "" } };
  assert.equal(hoteisVisiveis(), true);
});

test("palavras-chave ignoram acentos e termos genéricos", () => {
  assert.deepEqual(palavrasChave("Valentina Hotel na Praia de Barequeçaba"), ["valentina", "barequecaba"]);
  assert.equal(regexSemAcento("bare"), "b[aáàâã]r[eéê]");
  assert.ok(semelhanca("Pris Hotel Barequeçaba", "Pris Hotel") >= 0.5);
  assert.equal(semelhanca("Valentina", "Pousada Estrela"), 0);
});

test("busca inteligente: sem o nome direto, acha pela região (Barequeçaba) no Overpass", async () => {
  const overpass: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("photon") && u.includes("q=barequecaba")) {
      return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [-45.436, -23.822] }, properties: { name: "Barequeçaba", osm_type: "N", osm_id: 9, osm_key: "place", osm_value: "suburb" } }] }));
    }
    if (u.includes("photon") || u.includes("nominatim")) return new Response(u.includes("photon") ? JSON.stringify({ features: [] }) : "[]");
    overpass.push(decodeURIComponent(String(init?.body)));
    return new Response(JSON.stringify({ elements: [{ type: "node", id: 77, lat: -23.823, lon: -45.435, tags: { tourism: "hotel", name: "Valentina Hotel" } }] }));
  }) as typeof fetch;
  const r = await buscarHotelInteligente("Valentina Hotel Barequeçaba");
  assert.equal(r.achou, true);
  assert.equal(r.regiao, "Barequeçaba");
  assert.deepEqual(r.hoteis.map((h) => h.name), ["Valentina Hotel"]);
  assert.ok(overpass[0].includes("around:5000") && overpass[0].includes("v[aáàâã]l[eéê]nt[ií]n[aáàâã]"));
});

test("busca no navegador: sem TripAdvisor gera links e o site oficial, sem inventar preço", async () => {
  const { buscarPrecosLocal, combinacoes } = await import("../src/lib/hotelBuscaLocal");
  const r = await buscarPrecosLocal(
    { name: "Valentina Hotel", city: "São Sebastião", tripadvisor_key: null, official_url: "https://valentina.example" },
    [{ check_in: "2027-01-10", check_out: "2027-01-12" }],
    { adults: 2, children_ages: [], rooms: 1 },
  );
  assert.ok(r.ofertas.every((o) => o.price_total === null));
  assert.equal(r.ofertas.filter((o) => o.tipo === "oficial").length, 1);
  assert.equal(r.ofertas.filter((o) => o.tipo === "busca_externa").length, 4);
  assert.ok(r.ofertas.some((o) => o.url?.includes("booking.com") && o.url.includes("checkin=2027-01-10")));
  assert.equal(combinacoes("2027-01-01", "2027-01-31", 2, 4, false, 6, "2026-12-01").length, 6);
});

test("busca no navegador: com TripAdvisor usa o Xotelo e calcula o total pelas noites", async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ result: { rates: [{ name: "Booking.com", rate: 300 }] } }))) as typeof fetch;
  const { buscarPrecosLocal } = await import("../src/lib/hotelBuscaLocal");
  const r = await buscarPrecosLocal(
    { name: "Hotel", city: null, tripadvisor_key: "g1-d2", official_url: null },
    [{ check_in: "2027-01-10", check_out: "2027-01-13" }],
    { adults: 2, children_ages: [], rooms: 1 },
  );
  const ota = r.ofertas.find((o) => o.tipo === "ota_api");
  assert.equal(ota?.price_night, 300);
  assert.equal(ota?.price_total, 900);
});

test("Booking: link direto do hotel com datas/ocupação e só aceita página de hotel", async () => {
  const { linkBookingHotel } = await import("../src/lib/hotelBuscaLocal");
  const p = { check_in: "2027-02-08", check_out: "2027-02-10", adults: 2, children_ages: [5], rooms: 1 };
  const u = linkBookingHotel("https://www.booking.com/hotel/br/chamonix-plaza.pt-br.html?aid=1&label=x", p)!;
  assert.ok(u.startsWith("https://www.booking.com/hotel/br/chamonix-plaza.html?checkin=2027-02-08&checkout=2027-02-10&group_adults=2&group_children=1"));
  assert.ok(u.endsWith("&age=5"));
  assert.equal(linkBookingHotel("https://www.booking.com/searchresults.html?ss=x", p), null);
});

test("Booking: ofertas do robô só para as mesmas datas e dos últimos 3 dias, a mais nova por data", async () => {
  const { ofertasBooking } = await import("../src/lib/hotelBuscaLocal");
  const agora = Date.parse("2026-12-02T12:00:00Z");
  const o = (ci: string, co: string, v: number, quando: string) => ({ check_in: ci, check_out: co, price_total: v, price_night: v / 2, currency: "BRL", url: "u", checked_at: quando });
  const r = ofertasBooking([
    o("2027-02-08", "2027-02-10", 500, "2026-12-01T10:00:00Z"),
    o("2027-02-08", "2027-02-10", 480, "2026-12-02T10:00:00Z"),
    o("2027-02-08", "2027-02-10", 300, "2026-11-20T10:00:00Z"),
    o("2027-03-01", "2027-03-03", 200, "2026-12-02T10:00:00Z"),
  ], [{ check_in: "2027-02-08", check_out: "2027-02-10" }], agora);
  assert.equal(r.length, 1);
  assert.equal(r[0].price_total, 480);
  assert.equal(r[0].tipo, "ota_api");
});

test("link da Booking no meio de um texto, sem https ou com idioma e datas", () => {
  for (const x of ["Olha que legal: https://www.booking.com/hotel/br/canto-da-riviera.pt-br.html?checkin=2027-01-10&aid=1 !", "booking.com/hotel/br/canto-da-riviera.html", "https://m.booking.com/hotel/br/canto-da-riviera.en-gb.html"]) {
    const l = interpretarLink(x);
    assert.equal(l?.booking_url, "https://www.booking.com/hotel/br/canto-da-riviera.html");
    assert.equal(l?.nome, "Canto da Riviera");
  }
  assert.equal(interpretarLink("Veja https://www.booking.com/Share-AbC123")?.curto, "https://www.booking.com/Share-AbC123");
  assert.equal(interpretarLink("https://www.tripadvisor.com.br/Hotel_Review-g303506-d299108")?.tripadvisor_key, "g303506-d299108");
});

test("explica o que há de errado com o link colado", () => {
  assert.equal(problemaLink(""), null);
  assert.equal(problemaLink("https://www.booking.com/hotel/br/x-y.html"), null);
  assert.match(problemaLink("https://www.booking.com/searchresults.html?ss=ubatuba")!, /lista de resultados/);
  assert.match(problemaLink("https://www.expedia.com/x")!, /Só funciona/);
  assert.equal(problemaLink("Hotel Teste"), null);
  assert.equal(interpretarLink("https://www.booking.com/searchresults.pt-br.html?aid=1&city=-662921&highlighted_hotels=7115242&checkin=2027-02-02")?.curto, "https://www.booking.com/searchresults.html?highlighted_hotels=7115242&city=-662921");
  assert.equal(cidadeDoEndereco("Av. X, 10 - Centro, Poços de Caldas - MG, 37701-000, Brasil"), "Poços de Caldas");
  assert.equal(cidadeDoEndereco("Rua A, 5, Campos do Jordão"), "Campos do Jordão");
  assert.equal(cidadeDoEndereco("Rua das Flores"), null);
  assert.equal(cidadeDoEndereco(null), null);
  assert.equal(hoteisDoServidor([{ nome: "X", endereco: "Poços de Caldas, State of Minas Gerais", ta: "g1-d2" }])[0].cidade, "Poços de Caldas");
});

test("localiza o hotel do link só na cidade informada; nome que não bate vira lista da cidade", async () => {
  const el = (id: number, name: string) => ({ type: "node", id, lat: -21.78, lon: -46.56, tags: { tourism: "hotel", name } });
  const foto = (id: number, name: string, lat: number) => ({ geometry: { coordinates: [-46.56, lat] }, properties: { osm_type: "N", osm_id: id, osm_key: "tourism", osm_value: "hotel", name, city: "Outra", country: "Brasil" } });
  const chamadas: string[] = [];
  globalThis.fetch = (async (u: string) => {
    const x = decodeURIComponent(String(u)); chamadas.push(x);
    if (x.includes("layer=city")) return new Response(JSON.stringify({ features: /q=Pocos de Caldas/.test(x) ? [{ geometry: { coordinates: [0, 0] }, properties: { name: "Poços de Caldas", countrycode: "BR" } }] : [] }));
    if (x.includes("photon")) return new Response(JSON.stringify({ features: [foto(9, "Cassino Palace", -10)] }));
    if (x.includes("nominatim")) return new Response(JSON.stringify([{ lat: "-21.8", lon: "-46.57", display_name: "Poços de Caldas, Minas Gerais, Brasil", boundingbox: ["-21.9", "-21.7", "-46.7", "-46.4"] }]));
    return new Response(JSON.stringify({ elements: [el(1, "Palace Hotel"), el(2, "Hotel Lisboa"), el(3, "Alvorada Palace Hotel"), el(4, "Hotel Lisboa"), el(5, "Hotel Fazenda Poços de Caldas")] }));
  }) as unknown as typeof fetch;
  const cassino = await localizarHotelDoLink("Cassino", "Poços de Caldas", null);
  assert.deepEqual(cassino.parecidos, []);
  assert.deepEqual(cassino.daCidade.map((h) => h.name), ["Alvorada Palace Hotel", "Hotel Fazenda Poços de Caldas", "Hotel Lisboa", "Palace Hotel"]);
  assert.equal((await localizarHotelDoLink("Palace Hotel", "Poços de Caldas", null)).parecidos[0].name, "Palace Hotel");
  // Link completo da Booking: a cidade sai do próprio nome.
  const doLink = await localizarHotelDoLink("Palace Pocos de Caldas", null, "Brasil");
  assert.equal(doLink.cidade, "Poços de Caldas");
  assert.equal(doLink.parecidos[0].name, "Palace Hotel");
});

test("nome quase igual e palavras da cidade", () => {
  assert.equal(quaseIgual("cassino", "casino"), true);
  assert.equal(quaseIgual("palace", "praias"), false);
  assert.equal(notaNoLugar("Thermas Poços de Caldas", "Hotel Fazenda Poços de Caldas", "Poços de Caldas"), 0);
});

test("nome do hotel junto do link compartilhado", () => {
  assert.equal(nomeDoTexto("Confira Pousada do Morro na Booking.com: https://www.booking.com/Share-abc"), "Pousada do Morro");
  assert.equal(nomeDoTexto("https://www.booking.com/Share-abc"), "");
  assert.equal(nomeDoTexto("Veja https://www.booking.com/Share-abc Hotel"), "");
  assert.equal(nomeDoTexto("booking.com/hotel/br/pousada-do-morro.html"), "");
  assert.equal(nomeDoTexto("Olha este hotel https://www.booking.com/Share-abc"), "");
});

test("frase que o app da Booking compartilha (com e sem o endereço)", async () => {
  const nome = "Cassino All Inclusive Resort Poços de Caldas By Nacional Inn";
  const frase = `Confira ${nome} na Booking.com!`;
  assert.equal(nomeDoTexto(`${frase} https://www.booking.com/Share-abc?aid=1`), nome);
  assert.equal(interpretarLink(`${frase} ?aid=866831&city=-662921&checkin=2027-02-02&room1=A%2CA%2C3%2C8`)?.nome, nome);
  assert.equal(interpretarLink(`${frase} https://www.booking.com/Share-abc`)?.curto, "https://www.booking.com/Share-abc");
  assert.equal(interpretarLink("Hotel Teste"), null);
  globalThis.fetch = (async (u: string) => {
    const x = decodeURIComponent(String(u));
    if (x.includes("layer=city")) return new Response(JSON.stringify({ features: /q=Poços de Caldas/.test(x) ? [{ geometry: { coordinates: [0, 0] }, properties: { name: "Poços de Caldas", countrycode: "BR" } }] : [] }));
    if (x.includes("photon")) return new Response(JSON.stringify({ features: [] }));
    if (x.includes("nominatim")) return new Response(JSON.stringify([{ lat: "-21.8", lon: "-46.57", display_name: "Poços de Caldas", boundingbox: ["-21.9", "-21.7", "-46.7", "-46.4"] }]));
    return new Response(JSON.stringify({ elements: [{ type: "node", id: 1, lat: -21.78, lon: -46.56, tags: { tourism: "hotel", name: "Hotel Nacional Inn" } }] }));
  }) as unknown as typeof fetch;
  // A cidade tem hotéis no mapa, mas não este: a rede ("Nacional Inn") não pode virar "parecido".
  const r = await localizarHotelDoLink(nome, null, null).then((x) => ({ p: x.parecidos.length, c: x.cidade }));
  assert.deepEqual(r, { p: 0, c: "Poços de Caldas" });
});
