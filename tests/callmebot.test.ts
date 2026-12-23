import { test } from "node:test";
import assert from "node:assert/strict";
import { limparLista, linkWhatsApp, numeroParaTentar, ULTIMO_DIVULGADO } from "../src/lib/callmebotPuro";

test("limparLista tira cheios, repetidos e inválidos e limita a 3", () => {
  const r = limparLista({ numeros: [
    { numero: "+34 610 08 06 60" }, { numero: "+34610080660" }, { numero: "+34 644 71 81 99", situacao: "cheio" },
    { numero: "abc" }, { numero: "+34 1" }, { numero: "+34 600 00 00 01" }, { numero: "+34 600 00 00 02" }, { numero: "+34 600 00 00 03" },
  ] });
  assert.deepEqual(r.map((x) => x.numero), ["+34 610 08 06 60", "+34 600 00 00 01", "+34 600 00 00 02"]);
});
test("limparLista aceita valor vazio ou malformado", () => {
  assert.deepEqual(limparLista(null), []);
  assert.deepEqual(limparLista({ numeros: "x" }), []);
});
test("monta o link do WhatsApp com a mensagem", () => {
  assert.equal(linkWhatsApp("+34 610 08 06 60"), "https://wa.me/34610080660?text=I%20allow%20callmebot%20to%20send%20me%20messages");
});
test("sem vaga: oferece o número cheio mais recente, ou o último divulgado", () => {
  assert.equal(numeroParaTentar({ numeros: [] }), ULTIMO_DIVULGADO);
  assert.equal(numeroParaTentar(null), ULTIMO_DIVULGADO);
  assert.equal(numeroParaTentar({ numeros: [{ numero: "+34 600 00 00 01", situacao: "cheio", visto_em: "2026-12-01" }, { numero: "+34 600 00 00 02", situacao: "cheio", visto_em: "2027-01-05" }] }), "+34 600 00 00 02");
});
