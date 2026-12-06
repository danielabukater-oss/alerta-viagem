import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirAtualizacao, ehRuido, limparDados, resumoAparelho } from "../src/lib/appPuro";

test("atualização: igual, nova e obrigatória", () => {
  assert.deepEqual(decidirAtualizacao("20261206-1800", "20261206-1800", null), { tipo: "atual" });
  assert.deepEqual(decidirAtualizacao("20261206-1800", "20261207-0900", null), { tipo: "nova", publicada: "20261207-0900", mensagem: null });
  assert.equal(decidirAtualizacao("20261206-1800", "20261207-0900", { build_minimo: "20261207-0900", mensagem: "Correção no login" }).tipo, "obrigatoria");
  // já está na versão mínima: só "nova" se houver outra publicada
  assert.deepEqual(decidirAtualizacao("20261207-0900", "20261207-0900", { build_minimo: "20261207-0900", mensagem: null }), { tipo: "atual" });
  // sem conseguir ler /version.json (offline) ainda respeita o mínimo
  assert.equal(decidirAtualizacao("20261206-1800", null, { build_minimo: "20261207-0900", mensagem: null }).tipo, "obrigatoria");
  // desenvolvimento nunca é bloqueado
  assert.deepEqual(decidirAtualizacao("dev", "20261207-0900", { build_minimo: "20261207-0900", mensagem: null }), { tipo: "atual" });
});

test("erros: ignora ruído de navegador e queda de internet", () => {
  assert.ok(ehRuido("Script error."));
  assert.ok(ehRuido("ResizeObserver loop completed with undelivered notifications."));
  assert.ok(ehRuido("TypeError: Failed to fetch"));
  assert.ok(ehRuido("x", "at chrome-extension://abc/content.js:1:1"));
  assert.ok(!ehRuido("TypeError: Cannot read properties of undefined (reading 'price')"));
});

test("erros: tira e-mail e telefone da mensagem", () => {
  assert.equal(limparDados("falhou para daniel@gmail.com tel +55 11 99999-8888"), "falhou para [e-mail] tel [número]");
  assert.equal(limparDados("preço 1234 inválido"), "preço 1234 inválido");
});

test("erros: resumo do aparelho sem identificar a pessoa", () => {
  assert.equal(resumoAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"), "iOS 18.1 · Safari");
  assert.equal(resumoAparelho("Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"), "Android 15 · Chrome");
});
