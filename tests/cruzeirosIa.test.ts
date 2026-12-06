import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PADRAO_IA, configDoMes, escolherPaginas, escolherProvedor, lerResposta, navioNoTexto, numerosDoTexto, robotsPermite, textoDeHtml,
  type SaidaRef,
} from "../supabase/functions/atualizar-cruzeiros/logica";

const saidas: SaidaRef[] = [
  { id: "a", ship: "MSC Virtuosa", embark_port: "Santos", embark_date: "2027-01-10", nights: 7 },
  { id: "b", ship: "MSC Virtuosa", embark_port: "Santos", embark_date: "2027-01-17", nights: 7 },
];
const pagina = "MSC Virtuosa itinerary\nJan 10, 2027 Santos 7 nights from $1,043\nJan 17, 2027 Santos 7 nights from R$ 4.590,00";

test("contador zera quando o mês vira e mantém limites salvos", () => {
  const c = configDoMes({ mes: "2026-11", gemini: 20, lovable: 4, limite_gemini: 10 }, "2026-12");
  assert.equal(c.gemini, 0);
  assert.equal(c.lovable, 0);
  assert.equal(c.limite_gemini, 10);
  assert.equal(configDoMes({ mes: "2026-12", gemini: 3 }, "2026-12").gemini, 3);
});

test("ordem: Gemini → Lovable → nenhuma IA", () => {
  const c = { ...PADRAO_IA, mes: "2026-12" };
  const ambas = { gemini: true, lovable: true };
  assert.equal(escolherProvedor(c, ambas, new Set()), "gemini");
  assert.equal(escolherProvedor({ ...c, gemini: c.limite_gemini }, ambas, new Set()), "lovable");
  assert.equal(escolherProvedor(c, ambas, new Set(["gemini"])), "lovable");
  assert.equal(escolherProvedor({ ...c, gemini: 99, lovable: 99 }, ambas, new Set()), null);
  assert.equal(escolherProvedor(c, { gemini: false, lovable: false }, new Set()), null);
});

test("números do texto em vários formatos", () => {
  const n = numerosDoTexto("from $1,043 · R$ 4.590,00 · EUR 2 150 · 899.99 · 12 nights");
  for (const v of [1043, 4590, 2150, 900, 12]) assert.ok(n.has(v), String(v));
});

test("aceita só preço que aparece na página, com o navio", () => {
  const r = lerResposta('{"precos":[{"i":0,"preco":1043,"moeda":"USD"},{"i":1,"preco":4590,"moeda":"brl"}]}', saidas, pagina);
  assert.deepEqual(r.aceitos, [
    { sailing_id: "a", price: 1043, currency: "USD" },
    { sailing_id: "b", price: 4590, currency: "BRL" },
  ]);
});

test("descarta preço inventado, moeda estranha, índice inexistente e navio ausente", () => {
  const r = lerResposta('```json\n{"precos":[{"i":0,"preco":999,"moeda":"USD"},{"i":1,"preco":1043,"moeda":"ARS"},{"i":7,"preco":1043,"moeda":"USD"}]}\n```', saidas, pagina);
  assert.equal(r.aceitos.length, 0);
  assert.equal(r.descartados, 3);
  const outroNavio = lerResposta('{"precos":[{"i":0,"preco":1043,"moeda":"USD"}]}', saidas, "Costa Diadema from $1,043");
  assert.equal(outroNavio.aceitos.length, 0);
  assert.equal(lerResposta("não sei", saidas, pagina).aceitos.length, 0);
});

test("navio sem o nome da companhia", () => {
  assert.ok(navioNoTexto("MSC Virtuosa", "the Virtuosa sails from Santos"));
  assert.ok(!navioNoTexto("MSC Virtuosa", "MSC Seaview"));
});

test("texto de HTML sem scripts", () => {
  const t = textoDeHtml("<html><script>var x=1</script><p>MSC Virtuosa&nbsp;from &#36;1,043</p></html>");
  assert.equal(t, "MSC Virtuosa from $1,043");
});

test("páginas com alerta primeiro, depois preço mais antigo", () => {
  const p = escolherPaginas([
    { url: "https://x.com/1", saidas, temAlerta: false, ultimoPreco: "2026-10-01" },
    { url: "https://x.com/2", saidas, temAlerta: true, ultimoPreco: "2026-12-01" },
    { url: "https://x.com/3", saidas, temAlerta: false, ultimoPreco: null },
    { url: "http://inseguro.com", saidas, temAlerta: true, ultimoPreco: null },
  ], 2);
  assert.deepEqual(p.map((x) => x.url), ["https://x.com/2", "https://x.com/3"]);
});

test("robots.txt", () => {
  const r = "User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /search\nAllow: /search/ok";
  assert.ok(robotsPermite(r, "/ships/MSC-Virtuosa"));
  assert.ok(!robotsPermite(r, "/search?q=1"));
  assert.ok(robotsPermite(r, "/search/ok/1"));
  assert.ok(robotsPermite("", "/qualquer"));
});
