import { test } from "node:test";
import assert from "node:assert/strict";
import { deveRegistrar, iphoneForaDoSafari, linkNoNavegador, tipoAparelho } from "../src/lib/app";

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
  assert.equal(deveRegistrar("danielabukater-oss.github.io", false, true), true);
  assert.equal(deveRegistrar("danielabukater-oss.github.io", true, true), false);
  assert.equal(deveRegistrar("danielabukater-oss.github.io", false, false), false);
  assert.equal(deveRegistrar("localhost", false, true), false);
});

test("link que abre no navegador mesmo com o app da loja instalado", () => {
  const u = "https://www.booking.com/Share-abc";
  assert.equal(linkNoNavegador(u, ANDROID), "intent://www.booking.com/Share-abc#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwww.booking.com%2FShare-abc;end");
  assert.equal(linkNoNavegador(u, IPHONE_SAFARI), u);
});
