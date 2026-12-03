import { test } from "node:test";
import assert from "node:assert/strict";
import { converter, escolherCotacao, fmtDuplo, fmtExibir, paraBRL, textoCotacao, urlPtax, type Taxas } from "../src/lib/cambio";

const taxas: Taxas = {
  USD: { moeda: "USD", venda: 5, compra: 4.99, dataHora: "2026-12-02 13:04:22.123", boletim: "Fechamento" },
  EUR: { moeda: "EUR", venda: 6, compra: 5.99, dataHora: "2026-12-02 13:04:22.123", boletim: "Fechamento" },
};
const nb = (s: string) => s.replace(/ /g, " ");

test("escolhe o último boletim de fechamento (PTAX), não o intermediário", () => {
  const c = escolherCotacao("USD", [
    { cotacaoCompra: 5.1, cotacaoVenda: 5.11, dataHoraCotacao: "2026-12-01 13:05:00.000", tipoBoletim: "Fechamento" },
    { cotacaoCompra: 5.2, cotacaoVenda: 5.21, dataHoraCotacao: "2026-12-02 10:05:00.000", tipoBoletim: "Abertura" },
    { cotacaoCompra: 5.3, cotacaoVenda: 5.31, dataHoraCotacao: "2026-12-02 13:05:00.000", tipoBoletim: "Fechamento" },
    { cotacaoCompra: 5.4, cotacaoVenda: 5.41, dataHoraCotacao: "2026-12-03 10:05:00.000", tipoBoletim: "Abertura" },
  ])!;
  assert.equal(c.venda, 5.31);
  assert.equal(c.boletim, "Fechamento");
  assert.equal(escolherCotacao("USD", []), null);
});

test("converte pelo real (PTAX venda) e não inventa sem cotação", () => {
  assert.equal(paraBRL(100, "USD", taxas), 500);
  assert.equal(converter(500, "BRL", "USD", taxas), 100);
  assert.equal(converter(100, "EUR", "USD", taxas), 120);
  assert.equal(converter(100, "GBP", "BRL", taxas), null);
  assert.equal(converter(100, "USD", "BRL", {}), null);
});

test("formata na moeda escolhida e mostra real e dólar no PDF", () => {
  assert.equal(nb(fmtExibir(1000, "USD", "BRL", taxas)), "R$ 5.000");
  assert.equal(nb(fmtExibir(5000, "BRL", "USD", taxas)), "US$ 1.000");
  assert.equal(nb(fmtExibir(1000, "USD", "BRL", {})), "US$ 1.000"); // sem cotação: moeda original
  assert.equal(nb(fmtDuplo(5000, "BRL", taxas)), "R$ 5.000 · US$ 1.000");
  assert.equal(nb(fmtDuplo(1000, "EUR", taxas)), "R$ 6.000 · US$ 1.200 (original € 1.000)");
  assert.match(textoCotacao(taxas)!, /PTAX do Banco Central de 02\/12\/2026 \(fechamento\): US\$ 1 = R\$ 5,0000/);
});

test("URL da API Olinda do BCB com período de 10 dias", () => {
  const u = urlPtax("USD", new Date(2026, 11, 3));
  assert.match(u, /^https:\/\/olinda\.bcb\.gov\.br\/olinda\/servico\/PTAX\/versao\/v1\/odata\/CotacaoMoedaPeriodo/);
  assert.match(u, /@moeda='USD'&@dataInicial='11-23-2026'&@dataFinalCotacao='12-03-2026'/);
});
