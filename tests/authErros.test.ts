import { test } from "node:test";
import assert from "node:assert/strict";
import { ehFalhaServidor } from "../src/lib/authErros";

test("servidor fora do ar não é senha errada", () => {
  assert.equal(ehFalhaServidor("Failed to fetch"), true);
  assert.equal(ehFalhaServidor("Load failed"), true); // Safari/iPhone
  assert.equal(ehFalhaServidor("{}"), true);
  assert.equal(ehFalhaServidor("", undefined), true);
  assert.equal(ehFalhaServidor("qualquer", 503), true);
  assert.equal(ehFalhaServidor("qualquer", 0), true);
  assert.equal(ehFalhaServidor("database is paused"), true);
});

test("senha errada continua sendo senha errada", () => {
  assert.equal(ehFalhaServidor("Invalid login credentials", 400), false);
  assert.equal(ehFalhaServidor("Email not confirmed", 400), false);
  assert.equal(ehFalhaServidor("For security purposes, you can only request this after 42 seconds.", 429), false);
});
