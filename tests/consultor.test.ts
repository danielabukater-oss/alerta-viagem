import { test } from "node:test";
import assert from "node:assert/strict";
import { agendaEventbrite, alertasGdacs, conferirCostumes, compararPreco, conferirEventos, dentro, escolherCidade, estacaoDoAno, eventosDaPagina, janelaDeCompra, lerAnalise, limparTexto, podeLer, resumirClima, riscosSazonais, semDescartados, trechos, urlPublica, type Pagina } from "../supabase/functions/_shared/consultor";

const lugar = (lat: number, lon: number) => ({ nome: "X", pais: null, iso: null, lat, lon });
test("riscos da época: furacão no Caribe em setembro, nada em Lisboa em janeiro", () => {
  const r = riscosSazonais(lugar(18.5, -68.4), "2027-09-10", "2027-09-17");
  assert.ok(r[0].nome.startsWith("Furacões") && r[0].pico);
  assert.deepEqual(riscosSazonais(lugar(38.7, -9.1), "2027-01-10", "2027-01-17"), []);
  assert.deepEqual(riscosSazonais(lugar(18.5, -68.4), "2027-02-10", "2027-02-17"), []);
});
test("alertas ativos: só perto do destino; terremoto leve fora", () => {
  const f = (eventtype: string, alertlevel: string, lon: number, lat: number) => ({ geometry: { coordinates: [lon, lat] }, properties: { eventtype, alertlevel, country: "Y", iscurrent: "true", url: { report: "https://www.gdacs.org/r" } } });
  const r = alertasGdacs({ features: [f("TC", "Red", -68, 20), f("EQ", "Green", -68.4, 18.5), f("FL", "Green", 100, 10)] }, lugar(18.5, -68.4));
  assert.equal(r.length, 1); assert.equal(r[0].nivel, "vermelho");
});
test("polígono do INMET e estação do ano", () => {
  const q = JSON.stringify({ type: "Polygon", coordinates: [[[-48, -24], [-46, -24], [-46, -22], [-48, -22], [-48, -24]]] });
  assert.ok(dentro(-23.5, -46.6, q)); assert.ok(!dentro(-15, -47, q));
  assert.equal(estacaoDoAno(-23.5, "2027-01-10"), "verão"); assert.equal(estacaoDoAno(38.7, "2027-01-10"), "inverno");
});
test("clima histórico resume os mesmos dias de vários anos", () => {
  const time = ["2023", "2024", "2025"].flatMap((a) => Array.from({ length: 31 }, (_, i) => `${a}-01-${String(i + 1).padStart(2, "0")}`)), n = time.length;
  const c = resumirClima({ time, temperature_2m_max: Array(n).fill(30), temperature_2m_min: Array(n).fill(20), precipitation_sum: time.map((_, i) => (i % 2 ? 4 : 0)), relative_humidity_2m_mean: Array(n).fill(70) }, "2027-01-10", "2027-01-17", -23)!;
  assert.equal(c.max, 30); assert.equal(c.min, 20); assert.ok(c.chuvaDiasPct >= 40 && c.chuvaDiasPct <= 60); assert.equal(c.anos, "2023–2025");
});
test("preço: faixa normal, 60 dias, ano passado e alvo", () => {
  const c = compararPreco(1578, { typical_price_range: [970, 1500], price_history: [[1793329200, 1700], [1793415600, 1500]] }, Array.from({ length: 6 }, (_, i) => ({ avg_price: 1200, min_price: 900, samples: 2, sample_date: `2026-02-0${i + 1}` })), 800, "2026-02");
  assert.equal(c.nivel, "alto"); assert.equal(c.media60, 1600); assert.equal(c.anoPassado?.media, 1200); assert.equal(c.alvo, "abaixo");
  const v = compararPreco(500, null, [], null, "2026-02");
  assert.equal(v.nivel, null); assert.equal(v.anoPassado, null);
});
const pag: Pagina = { n: 1, titulo: "NOS Alive", url: "https://nosalive.com/", site: "NOS Alive", resumo: "", texto: "O NOS Alive 2027 regressa nos dias 8, 9 e 10 de julho ao Passeio Marítimo. Bilhetes desde 84 euros. Em 2026 foi de 9 a 11 de julho." };
test("evento da IA só entra com trecho real, dia certo, ano certo e preço que existe na página", () => {
  const e = { nome: "NOS Alive", inicio: "2027-07-08", fim: "2027-07-10", preco: "desde 84 euros", fonte: 1, trecho: "regressa nos dias 8, 9 e 10 de julho" };
  const r = conferirEventos([e], [pag], "2027-07-01", "2027-07-12");
  assert.equal(r.length, 1); assert.ok(r[0].confirmado); assert.equal(r[0].preco, "desde 84 euros");
  assert.equal(conferirEventos([{ ...e, preco: "R$ 999" }], [pag], "2027-07-01", "2027-07-12")[0].preco, null);
  assert.deepEqual(conferirEventos([{ ...e, trecho: "dia 8 de julho com show surpresa" }], [pag], "2027-07-01", "2027-07-12"), []);
  assert.deepEqual(conferirEventos([e], [pag], "2027-08-01", "2027-08-12"), []);
  assert.deepEqual(conferirEventos([{ ...e, fonte: 9 }], [pag], "2027-07-01", "2027-07-12"), []);
});
test("eventos estruturados da página (schema.org)", () => {
  const h = `<script type="application/ld+json">{"@graph":[{"@type":"MusicEvent","name":"Show &amp; Cia","startDate":"2027-05-10T20:00","location":{"name":"Arena","address":{"addressLocality":"Lisboa"}},"offers":{"price":"20","priceCurrency":"EUR"},"url":"/e/1"}]}</script>`;
  const [e] = eventosDaPagina(h, "https://site.pt/a", "Site");
  assert.deepEqual([e.nome, e.inicio, e.local, e.preco, e.url], ["Show & Cia", "2027-05-10", "Arena, Lisboa", "a partir de EUR 20", "https://site.pt/e/1"]);
});
test("texto da IA perde a frase com valor que não está nos dados", () => {
  assert.equal(limparTexto("Vale a pena. Custa R$ 1.578 hoje. Costuma sair por R$ 700.", [1578]), "Vale a pena. Custa R$ 1.578 hoje.");
  assert.equal(lerAnalise({ veredito: "talvez", resumo: "x" }, []), null);
  assert.equal(lerAnalise({ veredito: "sim", resumo: "Bom período.", porques: ["Clima seco"] }, [])?.porques.length, 1);
});
test("robots.txt, endereços internos e trechos do período", () => {
  assert.ok(!podeLer("User-agent: *\nDisallow: /eventos", "/eventos/junho"));
  assert.ok(podeLer("User-agent: Outro\nDisallow: /\n\nUser-agent: *\nDisallow: /admin", "/eventos"));
  assert.ok(podeLer("User-agent: *\nDisallow: /\nAllow: /pt/", "/pt/agenda"));
  assert.equal(urlPublica("http://127.0.0.1/x"), null); assert.equal(urlPublica("http://localhost/"), null); assert.ok(urlPublica("https://nosalive.com"));
  const t = trechos(`${"a ".repeat(600)} 10 de março de 2027 festa ${"b ".repeat(600)}`, "2027-03-05", "2027-03-12");
  assert.ok(t.includes("10 de março de 2027") && t.length < 600);
});
test("eventos de todo ano: só com trecho real e mês certo; agenda da Eventbrite nas datas", () => {
  const p = { ...pag, texto: "Todos os anos, em junho, as Festas de Santo António enchem os bairros de Lisboa." };
  const c = { nome: "Festas de Santo António", quando: "junho", fonte: 1, trecho: "as Festas de Santo António enchem os bairros" };
  assert.equal(conferirCostumes([c], [p], "2027-06-10", "2027-06-15", []).length, 1);
  assert.equal(conferirCostumes([c], [p], "2027-10-10", "2027-10-15", []).length, 0);
  assert.equal(conferirCostumes([{ ...c, trecho: "desfile inventado das marchas" }], [p], "2027-06-10", "2027-06-15", []).length, 0);
  assert.equal(agendaEventbrite([{ url: "https://www.eventbrite.com.br/b/portugal--lisboa/music/" }], "2027-06-10", "2027-06-15")!.url, "https://www.eventbrite.com.br/d/portugal--lisboa/all-events/?start_date=2027-06-10&end_date=2027-06-15");
});
test("melhor período para comprar: por destino, por tipo de voo, situação e feriado", () => {
  const r = janelaDeCompra("GIG", "BR", "BR", "2027-06-15", "2026-12-29")!;
  assert.deepEqual([r.inicio, r.fim, r.situacao, r.rota, r.alta], ["2027-03-22", "2027-04-15", "antes", true, false]);
  assert.equal(janelaDeCompra("MVD", "BR", "UY", "2027-02-02", "2026-12-29")!.situacao, "agora");
  assert.equal(janelaDeCompra("PAR", "BR", "FR", "2027-01-20", "2026-12-29")!.situacao, "passou");
  assert.ok(janelaDeCompra("REC", "BR", "BR", "2027-02-05", "2026-12-29", [{ data: "2027-02-08" }])!.alta);
  assert.equal(janelaDeCompra("LIS", "US", "PT", "2027-06-15", "2026-12-29"), null);
});
test("cidade do hotel: homônimo de outro país não entra (São Sebastião, SP × San Sebastián)", () => {
  const c = (name: string, country_code: string, admin1: string, latitude: number, longitude: number, population: number) => ({ name, country_code, country: country_code === "BR" ? "Brasil" : "X", admin1, latitude, longitude, population });
  const l = [c("São Sebastião", "ES", "País Basco", 43.3, -1.98, 186000), c("São Sebastião", "BR", "São Paulo", -23.76, -45.41, 80000), c("São Sebastião", "BR", "Alagoas", -9.93, -36.55, 32000), c("São Sebastião do Paraíso", "BR", "Minas Gerais", -20.92, -46.99, 70000)];
  assert.equal(escolherCidade("São Sebastião", l, { endereco: "São Sebastião, Estado de São Paulo, Brasil" }).cidade.admin1, "São Paulo");
  assert.equal(escolherCidade("São Sebastião", l, { pais: "BR", endereco: "São Sebastião - SP", ponto: { lat: -20.91, lon: -46.98 } }).cidade.admin1, "São Paulo"); // ponto do mapa errado
  assert.equal(escolherCidade("São Sebastião", l, { ponto: { lat: -9.9, lon: -36.5 } }).cidade.admin1, "Alagoas");
  assert.equal(escolherCidade("São Sebastião", l, { pais: "ES" }).cidade.admin1, "País Basco");
  const d = escolherCidade("São Sebastião", [...l, c("São Sebastião", "BR", "Distrito Federal", -15.9, -47.8, 98000)], {});
  assert.deepEqual(d.duvida.map((x) => x.admin1), ["Distrito Federal", "São Paulo", "Alagoas"]); // pergunta, não chuta
  assert.equal(escolherCidade("São Paulo", [c("São Paulo", "BR", "São Paulo", -23.5, -46.6, 12000000)], { endereco: "São Paulo, São Paulo, Brasil" }).cidade.admin1, "São Paulo");
  assert.equal(escolherCidade("Santiago", [c("Santiago", "BR", "RS", -29, -54, 50000), c("Santiago", "CL", "RM", -33, -70, 5000000)], {}).cidade.country_code, "CL");
});
test("evento descartado some também do texto da análise", () => {
  const ia = { veredito: "depende" as const, resumo: "Verão quente. A Festa do Padroeiro ocorre no período.", porques: ["Festa do Padroeiro de São Sebastião", "Máxima de 30°C"], compra: null, clima: "Leve protetor.", riscos: null, dicas: ["Aproveite a Festa do Padroeiro."] };
  const r = semDescartados(ia, [{ nome: "Festa do Padroeiro de São Sebastião" }], []);
  assert.equal(r.resumo, "Verão quente."); assert.deepEqual(r.porques, ["Máxima de 30°C"]); assert.deepEqual(r.dicas, []);
  assert.equal(semDescartados(ia, [{ nome: "Festa do Padroeiro de São Sebastião" }], [{ nome: "Festa do Padroeiro de São Sebastião" }]).porques.length, 2);
});
