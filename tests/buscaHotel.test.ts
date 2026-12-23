import assert from "node:assert/strict";
import { test } from "node:test";
import { acharHotel, lerEntendido, naCidade, notaHotel, parecidas } from "../supabase/functions/_shared/buscaHotel";

test("busca de hotel: escrita errada, cidade exata e nota", () => {
  assert.ok(parecidas("monreali", "monreale") && parecidas("casino", "cassino") && !parecidas("campo", "colina"));
  assert.ok(naCidade("São Sebastião, Estado de São Paulo, Brasil", "Sao Sebastiao"));
  assert.ok(naCidade("Av. X, 10 - Centro, Poços de Caldas - MG, 37701-000", "Poços de Caldas"));
  assert.ok(!naCidade("São Sebastião do Rio Verde, Minas Gerais", "São Sebastião"));
  assert.ok(notaHotel("Cassino", "Cassino All Inclusive Resort Poços de Caldas", "Poços de Caldas") >= 0.75);
  assert.ok(notaHotel("Hotel Fazenda Campo dos Sonhos", "Hotel Fazenda Portal dos Sonhos", "Socorro") < 0.75);
  assert.deepEqual(lerEntendido('```json\n{"nome":"Cassino","cidade":"null","uf":"MG"}\n```'), { nome: "Cassino", cidade: null, uf: "MG" });
  assert.equal(lerEntendido("nada"), null);
});

const lugar = (title: string, location: string, d: number) => ({ title, location, link: `https://www.tripadvisor.com.br/Hotel_Review-g1-d${d}-Reviews-x.html` });
const falso = (ia: string | null, places: unknown[], suggestions: unknown[] = []) => (async (u: string) => {
  if (u.includes("generativelanguage")) return ia ? Response.json({ candidates: [{ content: { parts: [{ text: ia }] } }] }) : new Response("", { status: 429 });
  return Response.json(u.includes("engine=tripadvisor") ? { places } : { suggestions });
}) as unknown as typeof fetch;

test("busca de hotel: corrige, fica só na cidade e só com o certo", async () => {
  let n = 0;
  const vaga = async () => { n++; return null; };
  const r = await acharHotel("casino pocos de calda", { serp: "s", gemini: "g", vaga, buscar: falso('{"nome":"Cassino","cidade":"Poços de Caldas","uf":"MG"}', [
    lugar("Palace Hotel", "Poços de Caldas, MG", 1), lugar("Cassino Resort", "Poços de Caldas, MG", 2), lugar("Cassino Tower", "Campinas, SP", 3)]) });
  assert.deepEqual(r.hoteis.map((h) => [h.nome, h.ta, h.certo]), [["Cassino Resort", "g1-d2", true]]);
  assert.equal(n, 1);
});

test("busca de hotel: nome comprido da Booking vai curto, e frase do Google sem endereço não é hotel", async () => {
  const urls: string[] = [];
  const base = falso('{"nome":"Cassino All Inclusive Resort Poços de Caldas By Nacional Inn","cidade":"Poços de Caldas","uf":"MG"}', [], [{ type: "accommodation", value: "cassino all inclusive resort poços de caldas" }]);
  const r = await acharHotel("x cassino", { serp: "s", gemini: "g", vaga: async () => null, buscar: ((u: string) => { urls.push(u); return base(u); }) as unknown as typeof fetch });
  assert.deepEqual(r.hoteis, []);
  assert.equal(new URL(urls[1]).searchParams.get("q"), "Cassino Resort Poços de Caldas");
  assert.ok(notaHotel("Copacabana Palace", "Copacabana Palace, A Belmond Hotel", null) > notaHotel("Copacabana Palace", "Windsor Palace Copacabana", null));
});

test("busca de hotel: sem IA e sem TripAdvisor ainda usa o Google; cota cheia não consulta", async () => {
  const buscar = falso(null, [], [{ type: "accommodation", value: "Pousada Lua", location: "Rua A, Ubatuba - SP" }, { type: "location", value: "Lua" }]);
  assert.deepEqual((await acharHotel("pousada lua", { serp: "s", gemini: "g", vaga: async () => null, buscar })).hoteis.map((h) => h.nome), ["Pousada Lua"]);
  assert.deepEqual(await acharHotel("pousada lua", { serp: "s", vaga: async () => "limit", buscar }), { hoteis: [], entendido: null, motivo: "limit" });
});
