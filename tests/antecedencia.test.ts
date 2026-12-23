import { test } from "node:test";
import assert from "node:assert/strict";
import { anosParaVoltar, cedoDemais, mesAno, quandoAbre, voltarAnos } from "../src/lib/antecedencia";

test("passagem além de 11 meses ainda não está à venda", () => {
  const hoje = "2026-12-23";
  assert.equal(cedoDemais("2028-08-10", hoje), true);
  assert.equal(cedoDemais("2027-08-10", hoje), false);
  assert.equal(cedoDemais("", hoje), false);
  assert.equal(anosParaVoltar("2028-08-10", hoje), 1);
  assert.equal(anosParaVoltar("2027-12-20", hoje), null);
  assert.equal(voltarAnos("2028-02-29", 1), "2027-02-28");
  assert.equal(mesAno("2028-08-10"), "agosto de 2028");
  assert.equal(quandoAbre("2028-08-10"), "setembro de 2027");
});
