import { test } from "node:test";
import assert from "node:assert/strict";
import { idadePreco } from "../src/lib/idadePreco";

const agora = Date.parse("2026-12-17T12:00:00Z");
test("idade do preço em minutos, horas e dias", () => {
  assert.equal(idadePreco("2026-12-17T11:59:30Z", agora)?.texto, "atualizado agora há pouco");
  assert.equal(idadePreco("2026-12-17T11:20:00Z", agora)?.texto, "atualizado há 40 min");
  assert.equal(idadePreco("2026-12-17T07:00:00Z", agora)?.texto, "atualizado há 5 h");
  assert.equal(idadePreco("2026-12-16T10:00:00Z", agora)?.texto, "atualizado há 1 dia");
  assert.equal(idadePreco("2026-12-13T12:00:00Z", agora)?.texto, "atualizado há 4 dias");
});
test("marca desatualizado depois de 48 h e ignora datas inválidas", () => {
  assert.equal(idadePreco("2026-12-16T00:00:00Z", agora)?.velho, false);
  assert.equal(idadePreco("2026-12-15T11:00:00Z", agora)?.velho, true);
  assert.equal(idadePreco(null, agora), null);
  assert.equal(idadePreco("lixo", agora), null);
});
test("limite próprio (cruzeiros: 8 dias)", () => { assert.equal(idadePreco("2026-12-13T12:00:00Z", agora, 192)?.velho, false); });
