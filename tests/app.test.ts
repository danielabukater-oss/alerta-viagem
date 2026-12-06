import { test } from "node:test";
import assert from "node:assert/strict";
import { deveRegistrar, iphoneForaDoSafari, tipoAparelho } from "../src/lib/app";

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

test("app: reconhece o aparelho", () => {
  assert.equal(tipoAparelho(IPHONE_SAFARI), "iphone");
  assert.equal(tipoAparelho(ANDROID), "android");
  assert.equal(tipoAparelho("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "outro");
});

test("app: iPhone fora do Safari não instala", () => {
  assert.equal(iphoneForaDoSafari(IPHONE_SAFARI), false);
  assert.equal(iphoneForaDoSafari(IPHONE_CHROME), true);
  assert.equal(iphoneForaDoSafari(ANDROID), false);
});

test("app: service worker só no site publicado", () => {
  assert.equal(deveRegistrar("alerta-viagem.lovable.app", false, true), true);
  assert.equal(deveRegistrar("id-preview--ec694bf1.lovable.app", false, true), false);
  assert.equal(deveRegistrar("abc.lovableproject.com", false, true), false);
  assert.equal(deveRegistrar("alerta-viagem.lovable.app", true, true), false);
  assert.equal(deveRegistrar("alerta-viagem.lovable.app", false, false), false);
  assert.equal(deveRegistrar("localhost", false, true), false);
});
