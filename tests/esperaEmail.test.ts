import { test } from "node:test";
import assert from "node:assert/strict";
import { ehLimite, segundosEspera } from "../src/lib/esperaEmail";

test("lê os segundos de espera do servidor", () => {
  assert.equal(segundosEspera("For security purposes, you can only request this after 47 seconds."), 47);
  assert.equal(segundosEspera("Email rate limit exceeded"), null);
  assert.ok(ehLimite("Email rate limit exceeded"));
  assert.ok(ehLimite("For security purposes, you can only request this after 5 seconds."));
  assert.ok(!ehLimite("Invalid login credentials"));
});
