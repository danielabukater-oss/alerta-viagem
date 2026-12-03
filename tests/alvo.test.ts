import { test } from "node:test";
import assert from "node:assert/strict";
import { alvoPorPessoaVoo, atingiuAlvoVoo, rotuloAlvoVoo, valorParaAlvoVoo } from "../src/lib/alvo";

test("passagem: alvo por pessoa (padrão, alertas antigos sem tipo)", () => {
  const a = { target_price: 1500 };
  assert.equal(valorParaAlvoVoo(a, 1400), 1400);
  assert.ok(atingiuAlvoVoo(a, 1500));
  assert.ok(!atingiuAlvoVoo(a, 1501));
  assert.equal(rotuloAlvoVoo(a, (v) => `R$ ${v}`), "R$ 1500 por pessoa");
});

test("passagem: alvo total = preço por pessoa × passageiros", () => {
  const a = { target_price: 6000, target_type: "total", passengers: 4 };
  assert.equal(valorParaAlvoVoo(a, 1400), 5600);
  assert.ok(atingiuAlvoVoo(a, 1500));
  assert.ok(!atingiuAlvoVoo(a, 1600));
  assert.equal(alvoPorPessoaVoo(a), 1500);
  assert.equal(rotuloAlvoVoo(a, (v) => `R$ ${v}`), "R$ 6000 no total (4 pessoas)");
});
