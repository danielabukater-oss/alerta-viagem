import test from "node:test";
import assert from "node:assert/strict";
import { mesmaFamilia, resumoFamilia } from "../src/lib/familiaPura";

test("família: resumo e comparação sem depender da ordem das idades", () => {
  assert.equal(resumoFamilia({ adultos: 2, idades: [8, 3] }), "2 adultos · 2 crianças (3 e 8 anos)");
  assert.equal(resumoFamilia({ adultos: 1, idades: [1] }), "1 adulto · 1 criança (1 ano)");
  assert.equal(resumoFamilia({ adultos: 2, idades: [] }), "2 adultos");
  assert.ok(mesmaFamilia({ adultos: 2, idades: [8, 3] }, { adultos: 2, idades: [3, 8] }));
  assert.ok(!mesmaFamilia({ adultos: 2, idades: [] }, { adultos: 2, idades: [3] }));
});
