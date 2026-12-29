import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FILTROS_PADRAO,
  agruparPorMes,
  agruparPorViagem,
  compararAlvo,
  filtrarSaidas,
  linkCompraSaida,
  linksOrdenadosSaida,
  opcoesAgrupadas,
  PROMOCOES,
  linksDaSaida,
  periodoSaida,
  linksDeBusca,
  resumoHistorico,
  situacaoNavio,
  type Monitorado,
  type Navio,
  type Preco,
  type Saida,
} from "../src/lib/cruzeiros";

const saida = (o: Partial<Saida>): Saida => ({
  id: o.id ?? Math.random().toString(36), sailing_key: "k", line: "MSC", ship: "MSC Musica", embark_port: "Santos", embark_country: "Brasil",
  embark_date: "2027-01-10", disembark_port: "Santos", disembark_country: "Brasil", disembark_date: "2027-01-14", nights: 4, itinerary: [],
  kind: "temporada", brazil_role: "embarque_desembarque", region: "brasil", official_url: null, source_url: "https://fonte", notes: null, updated_at: "", ...o,
});

const HOJE = "2026-12-02";
const base = [
  saida({ id: "a", embark_date: "2027-01-10" }),
  saida({ id: "b", ship: "MSC Virtuosa", embark_port: "Southampton", embark_country: "Reino Unido", embark_date: "2026-11-07", disembark_date: "2026-12-05", nights: 25, kind: "reposicionamento", brazil_role: "desembarque", itinerary: ["Southampton", "Salvador", "Santos"] }),
  saida({ id: "c", line: "Costa", ship: "Costa Diadema", embark_date: "2027-04-05", disembark_port: "Kiel", disembark_country: "Alemanha", disembark_date: "2027-04-30", nights: 26, kind: "reposicionamento", brazil_role: "embarque", itinerary: ["Santos", "Rio de Janeiro", "Kiel"] }),
  saida({ id: "d", line: "Celebrity", ship: "Celebrity Equinox", embark_port: "Rio de Janeiro", embark_date: "2027-02-01", disembark_port: null, disembark_date: null, nights: null, kind: "escala", brazil_role: "escala" }),
  saida({ id: "e", embark_date: "2026-11-20", disembark_date: "2026-11-24" }), // já passou
];

test("filtro: só embarques futuros, ordenados por data", () => {
  const r = filtrarSaidas(base, FILTROS_PADRAO, HOJE);
  assert.deepEqual(r.map((s) => s.id), ["a", "d", "c"]);
  // reposicionamento que chega ao Brasil continua aparecendo se ainda vai embarcar
  assert.deepEqual(filtrarSaidas(base, FILTROS_PADRAO, "2026-11-01").map((s) => s.id), ["b", "e", "a", "d", "c"]);
});

test("filtros rápidos: chegando ao Brasil, saídas do Brasil, portos diferentes, ida e volta", () => {
  const f = (rapido: typeof FILTROS_PADRAO.rapido) => filtrarSaidas(base, { ...FILTROS_PADRAO, rapido }, "2026-11-01").map((s) => s.id);
  assert.deepEqual(f("chegadas_brasil"), ["b"]);
  assert.deepEqual(f("saidas_brasil"), ["e", "a", "c"]);
  assert.deepEqual(f("portos_diferentes"), ["b", "c"]);
  assert.deepEqual(f("ida_volta"), ["e", "a"]);
  assert.deepEqual(f("reposicionamento"), ["b", "c"]);
});

test("filtros: porto sem acento, escala desejada, escala evitada, noites e companhia", () => {
  const H = "2026-11-01";
  assert.deepEqual(filtrarSaidas(base, { ...FILTROS_PADRAO, destino: "salvador" }, H).map((s) => s.id), ["b"]);
  assert.deepEqual(filtrarSaidas(base, { ...FILTROS_PADRAO, excluir: "kiel" }, H).map((s) => s.id), ["b", "e", "a", "d"]);
  assert.deepEqual(filtrarSaidas(base, { ...FILTROS_PADRAO, noitesMin: 20 }, H).map((s) => s.id), ["b", "c"]);
  assert.deepEqual(filtrarSaidas(base, { ...FILTROS_PADRAO, companhia: "costa" }, HOJE).map((s) => s.id), ["c"]);
  assert.deepEqual(filtrarSaidas(base, { ...FILTROS_PADRAO, porto: "rio de janeiro" }, HOJE).map((s) => s.id), ["d"]);
});

test("agrupa resultados por mês", () => {
  const g = agruparPorMes(filtrarSaidas(base, FILTROS_PADRAO, "2026-11-01"));
  assert.deepEqual(g.map((x) => [x.mes, x.itens.length]), [["2026-11", 2], ["2027-01", 1], ["2027-02", 1], ["2027-04", 1]]);
});

const preco = (o: Partial<Preco>): Preco => ({ id: "p", sailing_id: "a", price: 1000, currency: "BRL", basis: "", source: "x", source_url: null, observed_at: "2026-12-01T00:00:00Z", ...o });

test("histórico: último preço, mínimo, máximo e variação só na mesma moeda", () => {
  const h = resumoHistorico([
    preco({ price: 1200, observed_at: "2026-11-01T00:00:00Z" }),
    preco({ price: 900, observed_at: "2026-12-01T00:00:00Z" }),
    preco({ price: 300, currency: "USD", observed_at: "2026-10-01T00:00:00Z" }),
  ], "a")!;
  assert.equal(h.atual.price, 900);
  assert.equal(h.n, 2);
  assert.equal(h.min, 900);
  assert.equal(h.max, 1200);
  assert.equal(Math.round(h.variacao!), -25);
  assert.equal(resumoHistorico([], "a"), null);
});

test("alvo: por pessoa compara direto; total = por pessoa × passageiros; moeda diferente não compara", () => {
  const p = preco({ price: 1000 });
  assert.deepEqual(compararAlvo(p, 1200, "pessoa", "BRL", 2, 1), { comparavel: true, valor: 1000, estimado: false, atingido: true, diferenca: -200, pct: (-200 / 1200) * 100 });
  const t = compararAlvo(p, 3000, "total", "BRL", 4, 2)!;
  assert.ok(t.comparavel && t.valor === 4000 && t.estimado && !t.atingido);
  const t2 = compararAlvo(p, 4500, "total", "BRL", 4, 2)!;
  assert.ok(t2.comparavel && t2.atingido);
  const u = compararAlvo(preco({ currency: "USD" }), 1000, "pessoa", "BRL", 2, 1)!;
  assert.equal(u.comparavel, false);
});

test("links: filtros da MSC Brasil e Celebrity no formato visto nos sites; mundo sempre tem Google", () => {
  const l = linksDeBusca({ ...FILTROS_PADRAO, regiao: "brasil", porto: "Santos", de: "2027-01-01", ate: "2027-01-31", noitesMin: 3, noitesMax: 7 }, { adultos: 2, criancas: 1 });
  const msc = l.find((x) => x.fonte.startsWith("MSC Cruzeiros"))!;
  assert.ok(msc.url.includes("area=SOA") && msc.url.includes("departureDateFrom=01%2F01%2F2027") && msc.url.includes("passengers=2%7C0%7C0%7C0") && msc.url.includes("embkPort=SSZ") && msc.url.includes("nights=3%2C4%2C5%2C6%2C7"));
  const cel = l.find((x) => x.fonte === "Celebrity Cruises")!;
  assert.ok(cel.url.includes("nights:3~7") && cel.url.includes("startDate:2027-01-01~2027-01-31"));
  assert.ok(l.some((x) => x.tipo === "google" && x.url.includes("Santos")));
  const caribe = linksDeBusca({ ...FILTROS_PADRAO, regiao: "caribe" }, { adultos: 2, criancas: 0 });
  assert.ok(caribe.some((x) => x.url === "https://www.ncl.com/vacations?destinations=CARIBBEAN"));
  assert.ok(!caribe.some((x) => x.fonte.startsWith("MSC Cruzeiros (Brasil)")));
});

test("links da saída: MSC na mesma data e a fonte da data", () => {
  const l = linksDaSaida(base[0], { adultos: 2, criancas: 0 });
  assert.ok(l.some((x) => x.url.includes("departureDateFrom=10%2F01%2F2027")));
  assert.ok(l.some((x) => x.url === "https://fonte"));
});

test("agrupar por viagem: grupos em ordem e 'sem grupo' por último", () => {
  const m = (id: string, trip: string | null) => ({ id, trip_name: trip } as Monitorado);
  const g = agruparPorViagem([m("1", null), m("2", "Caribe"), m("3", "Brasil 2027"), m("4", "Caribe")]);
  assert.deepEqual(g.map((x) => [x.nome, x.itens.length]), [["Brasil 2027", 1], ["Caribe", 2], [null, 1]]);
});

test("situação do navio na temporada", () => {
  const n = (s: string | null, e: string | null) => ({ season_start: s, season_end: e } as Navio);
  assert.equal(situacaoNavio(n("2026-12-10", "2027-04-01"), HOJE), "a_caminho");
  assert.equal(situacaoNavio(n("2026-11-10", "2027-04-01"), HOJE), "no_brasil");
  assert.equal(situacaoNavio(n("2026-01-10", "2026-04-01"), HOJE), "foi_embora");
  assert.equal(situacaoNavio(n(null, null), HOJE), "sem_data");
});

test("revisão: região fora do Brasil pelo país; evitar escala olha o desembarque; data final padrão = fim do mês", async () => {
  const { regiaoDoPais, lerValor } = await import("../src/lib/cruzeiros");
  const napoles = saida({ id: "n", embark_date: "2027-03-07", disembark_port: "Naples", disembark_country: "Itália", kind: "reposicionamento", brazil_role: "embarque", itinerary: [] });
  assert.equal(regiaoDoPais("Itália"), "mediterraneo");
  assert.deepEqual(filtrarSaidas([napoles], { ...FILTROS_PADRAO, regiao: "mediterraneo" }, HOJE).map((s) => s.id), ["n"]);
  assert.deepEqual(filtrarSaidas([napoles], { ...FILTROS_PADRAO, excluir: "naples" }, HOJE), []);
  const l = linksDeBusca({ ...FILTROS_PADRAO, de: "2027-01-30" }, { adultos: 2, criancas: 0 });
  assert.ok(l.find((x) => x.fonte.startsWith("MSC Cruzeiros"))!.url.includes("departureDateTo=31%2F01%2F2027"));
  assert.ok(l.some((x) => x.fonte.startsWith("Vacations To Go")));
  assert.equal(lerValor("1.500"), 1500);
  assert.equal(lerValor("1.234,56"), 1234.56);
  assert.equal(lerValor("2500"), 2500);
  assert.equal(lerValor("R$ 980,00"), 980);
  assert.equal(lerValor("0"), null);
  assert.equal(lerValor("abc"), null);
});

test("alvo por cabine ou total também atinge (como hotel: unitário ou total)", () => {
  const c = compararAlvo(preco({ price: 500 }), 3000, "cabine", "BRL", 4, 1)!;
  assert.ok(c.comparavel && c.valor === 2000 && c.estimado && c.atingido);
  const t = compararAlvo(preco({ price: 500 }), 1500, "total", "BRL", 4, 1)!;
  assert.ok(t.comparavel && t.valor === 2000 && !t.atingido);
});

test("destino flexível: várias regiões ao mesmo tempo (Brasil + Mediterrâneo)", () => {
  const nap = saida({ id: "n", embark_date: "2027-03-07", disembark_port: "Naples", disembark_country: "Itália", kind: "reposicionamento", brazil_role: null, region: "internacional" });
  const car = saida({ id: "c", embark_date: "2027-03-07", embark_port: "Miami", embark_country: "EUA", disembark_port: "Miami", disembark_country: "EUA", brazil_role: null, region: "internacional" });
  const br = saida({ id: "b", embark_date: "2027-01-10" });
  const r = filtrarSaidas([nap, car, br], { ...FILTROS_PADRAO, regioes: ["brasil", "mediterraneo"] }, HOJE).map((s) => s.id);
  assert.deepEqual(r, ["b", "n"]);
});

test("preço: filtra por máximo na moeda, ordena (R$ antes de US$) e acha o melhor", async () => {
  const { filtrarPorPreco, ordenarPorPreco, melhorPreco, agruparSaidas, situacaoAlerta } = await import("../src/lib/cruzeiros");
  const a = saida({ id: "a", embark_date: "2027-01-10" }), b = saida({ id: "b", embark_date: "2027-02-10" }), c = saida({ id: "c", embark_date: "2027-03-10" });
  const ps = [preco({ sailing_id: "a", price: 900 }), preco({ sailing_id: "b", price: 300, currency: "USD" }), preco({ sailing_id: "c", price: 700 })];
  assert.deepEqual(filtrarPorPreco([a, b, c], ps, 800, "BRL").map((s) => s.id), ["c"]);
  assert.deepEqual(ordenarPorPreco([a, b, c], ps).map((s) => s.id), ["c", "a", "b"]);
  assert.equal(melhorPreco([a, b, c], ps)!.saida.id, "c");
  assert.deepEqual(agruparSaidas([a, b, c], "navio").map((g) => g.itens.length), [3]);
  assert.deepEqual(agruparSaidas([a, b, c], "mes").map((g) => g.chave), ["2027-01", "2027-02", "2027-03"]);
  assert.equal(situacaoAlerta(ps[0], 1000, "pessoa", "BRL", 2, 1), "atingido");
  assert.equal(situacaoAlerta(ps[0], 850, "pessoa", "BRL", 2, 1), "perto");
  assert.equal(situacaoAlerta(ps[0], 500, "pessoa", "BRL", 2, 1), "acima");
  assert.equal(situacaoAlerta(null, 500, "pessoa", "BRL", 2, 1), "sem_preco");
  assert.equal(situacaoAlerta(ps[1], 500, "pessoa", "BRL", 2, 1), "nao_comparavel");
});

test("alvo por dia e por pessoa divide o preço por pessoa pelas noites", () => {
  const p = { id: "x", sailing_id: "s", price: 2800, currency: "BRL", basis: "a partir de, por pessoa em cabine dupla", source: "t", source_url: null, observed_at: "2026-12-01T00:00:00Z" };
  const c = compararAlvo(p, 400, "dia_pessoa", "BRL", 2, 1, 7)!;
  assert.equal(c.comparavel, true);
  if (c.comparavel) { assert.equal(c.valor, 400); assert.equal(c.atingido, true); assert.equal(c.estimado, false); }
  const acima = compararAlvo(p, 350, "dia_pessoa", "BRL", 2, 1, 7)!;
  if (acima.comparavel) assert.equal(acima.atingido, false);
  assert.equal(compararAlvo(p, 400, "dia_pessoa", "BRL", 2, 1, null)!.comparavel, false);
});

test("alertas escolhem a saída mais barata por dia e por pessoa", async () => {
  const { ordenarPorPreco } = await import("../src/lib/cruzeiros");
  const base = { line: "MSC", embark_port: "Santos", disembark_port: "Santos", kind: "temporada" } as never;
  const s4 = { ...(base as object), id: "a", ship: "Divina", embark_date: "2027-02-01", nights: 4 } as never;
  const s7 = { ...(base as object), id: "b", ship: "Musica", embark_date: "2027-01-24", nights: 7 } as never;
  const pr = (id: string, price: number) => ({ id: "p" + id, sailing_id: id, price, currency: "BRL", basis: "", source: "t", source_url: null, observed_at: "2026-12-01T00:00:00Z" });
  const precos = [pr("a", 549), pr("b", 894)];
  assert.equal((ordenarPorPreco([s4, s7], precos)[0] as { id: string }).id, "a");
  assert.equal((ordenarPorPreco([s4, s7], precos, true)[0] as { id: string }).id, "b");
});

test("valorNaBase converte o preço por pessoa para a unidade do alvo", async () => {
  const { valorNaBase, rotuloUnidade } = await import("../src/lib/cruzeiros");
  assert.equal(valorNaBase(3078, "total", 2, 1, 4), 6156);
  assert.equal(valorNaBase(3078, "dia_pessoa", 2, 1, 4), 769.5);
  assert.equal(valorNaBase(3078, "dia_pessoa", 2, 1, null), null);
  assert.equal(valorNaBase(1000, "cabine", 4, 2, 7), 2000);
  assert.equal(valorNaBase(1000, "pessoa", 4, 2, 7), 1000);
  assert.equal(rotuloUnidade("total", 2, 1), "total · 2 pessoas");
});

test("período resumido mostra de quando a quando (com noites) e calcula a volta quando falta", () => {
  assert.equal(periodoSaida({ embark_date: "2026-12-12", disembark_date: "2026-12-19", nights: 7 }), "12/12 a 19/12/2026 · 7 noites");
  assert.equal(periodoSaida({ embark_date: "2026-12-29", disembark_date: null, nights: 7 }), "29/12/2026 a 05/01/2027 · 7 noites");
  assert.equal(periodoSaida({ embark_date: "2026-12-01", disembark_date: "2026-12-01", nights: 0, kind: "escala" }), "01/12/2026");
});

test("link de compra abre a saída: oficial, senão MSC na mesma data, senão busca desta saída", () => {
  const pax = { adultos: 2, criancas: 1 };
  const base = { ship: "MSC Divina", embark_port: "Santos", embark_date: "2026-12-15", nights: 3 };
  assert.equal(linkCompraSaida({ ...base, line: "MSC", official_url: "https://x.example/oferta" }, pax).url, "https://x.example/oferta");
  const msc = new URL(linkCompraSaida({ ...base, line: "MSC", official_url: null }, pax).url);
  assert.equal(msc.hostname, "www.msccruzeiros.com.br");
  assert.equal(msc.searchParams.get("departureDateFrom"), "15/12/2026");
  assert.equal(msc.searchParams.get("departureDateTo"), "15/12/2026");
  assert.equal(msc.searchParams.get("passengers"), "2|0|0|0");
  // Corazul não tem site próprio de venda: vai para o site de promoção (nunca direto para o Google).
  const outro = linkCompraSaida({ ...base, line: "Corazul Cruceros", ship: "Buenavista", official_url: null }, pax);
  assert.equal(outro.url, PROMOCOES.corazul);
});

test("links da saída: companhia → promoção → busca, Google sempre por último, quebrados no fim", () => {
  const pax = { adultos: 2, criancas: 0 };
  const costa = { line: "Costa", ship: "Costa Diadema", embark_port: "Santos", embark_country: "Brasil", embark_date: "2026-12-20", nights: 7, official_url: null, source_url: "https://www.cruisemapper.com/x" };
  const l = linksOrdenadosSaida(costa, pax, new Set());
  assert.match(l[0].url, /costacruzeiros\.com\/cruises\.html\?page=1#.*exactDates=\d{4}-\d\d-01,.*,MONTH,0.*shipId=DI/);
  assert.equal(l[0].grupo, "companhia");
  const ordem = l.map((x) => x.grupo);
  assert.deepEqual(ordem, [...ordem].sort((a, b) => ["companhia", "promocao", "busca"].indexOf(a) - ["companhia", "promocao", "busca"].indexOf(b)));
  assert.ok(l.findIndex((x) => x.tipo === "google") > l.findIndex((x) => x.grupo === "promocao"));
  const q = linksOrdenadosSaida(costa, pax, new Set(["https://www.costacruzeiros.com/cruises.html"]));
  assert.doesNotMatch(q[0].url, /costacruzeiros/);
  assert.match(q[q.length - 1].url, /costacruzeiros/);
  const msc = linksOrdenadosSaida({ ...costa, line: "MSC", ship: "MSC Divina" }, pax, new Set());
  assert.match(msc[0].url, /^https:\/\/www\.msccruzeiros\.com\.br\/Search-Result\?/);
});

test("melhores opções: junta datas do mesmo cruzeiro com o mesmo preço e compara cada saída com ela mesma", () => {
  const s = (id: string, data: string, o: Partial<Saida> = {}) => saida({ id, embark_date: data, disembark_port: "Santos", nights: 3, kind: "temporada", ...o });
  const p = (sid: string, v: number, quando: string, moeda = "USD") => ({ id: sid + quando, sailing_id: sid, price: v, currency: moeda, basis: "", source: "CruiseMapper", source_url: null, observed_at: quando }) as Preco;
  const saidas = [s("a", "2027-03-19"), s("b", "2027-03-29"), s("c", "2027-03-22", { nights: 4 }), s("d", "2026-12-01")];
  const precos = [
    p("a", 459, "2026-12-01T10:00:00Z"), p("a", 434, "2026-12-06T10:00:00Z"),
    p("b", 434, "2026-12-01T10:00:00Z"), p("b", 434, "2026-12-06T10:00:00Z"),
    p("c", 490, "2026-12-06T10:00:00Z"), p("d", 100, "2026-11-20T10:00:00Z"),
  ];
  const ops = opcoesAgrupadas(saidas, precos, "2026-12-10");
  assert.equal(ops.length, 2); // "d" já partiu; "c" tem outra duração
  assert.deepEqual(ops[0].saidas.map((x) => x.id), ["a", "b"]);
  assert.equal(ops[0].anterior, 459);
  assert.equal(ops[0].mudaram, 1); // só a saída "a" mudou; "b" sempre custou 434
  assert.equal(ops[0].pct, -5.4);
  assert.equal(ops[0].desde, "2026-12-01T10:00:00Z"); // "b" já estava em 434 desde 01/12
  assert.equal(ops[0].menorJa, 434);
  assert.equal(ops[0].maiorJa, 459);
  assert.equal(ops[1].anterior, null);
});

test("link da saída na companhia: navio, data e noites; escala procura a viagem de dias antes", async () => {
  const { linkDaSaidaNaCompanhia: f } = await import("../supabase/functions/_shared/linkCruzeiro");
  const u = new URL(f({ line: "MSC", ship: "MSC Divina", embark_date: "2027-03-14", nights: 3 })!);
  assert.deepEqual(["ships", "nights", "departureDateFrom", "departureDateTo", "passengers", "area"].map((k) => u.searchParams.get(k)), ["DI", "2,3,4", "14/03/2027", "14/03/2027", "2|0|0|0", null]);
  assert.equal(new URL(f({ line: "MSC", ship: "MSC Música", embark_date: "2027-03-14", nights: 1 })!).searchParams.get("nights"), "1,2");
  const e = new URL(f({ line: "MSC", ship: "MSC Musica", embark_date: "2027-03-14", nights: null, kind: "escala" })!);
  assert.equal(e.searchParams.get("departureDateFrom"), "04/03/2027");
  assert.match(f({ line: "Costa", ship: "Costa Serena", embark_date: "2027-04-05", nights: null, kind: "escala" })!, /2027-04-01,2027-04-01,MONTH,0/);
  assert.match(f({ line: "Costa", ship: "Costa Serena", embark_port: "Buenos Aires", embark_date: "2027-04-05", nights: 3 })!, /MONTH,0.*shipId=SE$/);
  assert.match(f({ line: "Costa", ship: "Costa Diadema", embark_port: "Santos", embark_date: "2027-02-21", nights: 7 })!, /2027-02-01,2027-02-01,MONTH,0.*shipId=DI$/);
  assert.equal(f({ line: "Viking", ship: "Viking Sea", embark_date: "2027-04-05", nights: 7 }), null);
});

test("busca com navio, porto e companhia: MSC filtrada primeiro, sem outras companhias; outras datas do navio", () => {
  const f = { ...FILTROS_PADRAO, regiao: "brasil" as const, companhia: "MSC", navio: "MSC Divina", porto: "Santos", de: "2027-01-01", ate: "2027-01-31" };
  const l = linksDeBusca(f, { adultos: 2, criancas: 2 });
  const u = new URL(l[0].url);
  assert.deepEqual(["ships", "embkPort", "passengers"].map((k) => u.searchParams.get(k)), ["DI", "SSZ", "2|0|0|0"]);
  assert.ok(!l.some((x) => /^(Costa|Celebrity|Royal|Princess)/.test(x.fonte)));
  const costa = linksDeBusca({ ...f, companhia: "Costa", navio: "Costa Serena", porto: "" }, { adultos: 2, criancas: 0 });
  assert.match(costa[0].url, /2027-01-01,2027-01-01,MONTH,0.*shipId=SE$/);
  const s = linksOrdenadosSaida({ line: "MSC", ship: "MSC Musica", embark_port: "Paranaguá", embark_country: "Brasil", embark_date: "2027-02-20", nights: 7, official_url: null }, { adultos: 2, criancas: 2 }, new Set());
  const o = new URL(s[1].url);
  assert.deepEqual(["departureDateFrom", "departureDateTo", "ships", "embkPort"].map((k) => o.searchParams.get(k)), ["01/02/2027", "28/02/2027", "MU", "PNG"]);
});
