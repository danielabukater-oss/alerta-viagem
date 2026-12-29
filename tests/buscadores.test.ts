import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUSCADORES, lerDesligados, situacaoLink } from "../supabase/functions/_shared/buscadores";
test("link: só 404/410 e erro do servidor contam como quebrado", () => {
  assert.deepEqual([200, 403, 429, 404, 502, null].map(situacaoLink), ["ok", "robo", "robo", "quebrado", "quebrado", "sem_resposta"]);
});
test("buscadores: a lista da tela é a mesma que o banco aceita, e falha do banco deixa tudo ligado", async () => {
  const sql = readFileSync("supabase/migrations/20261230000000_gerencia_buscadores.sql", "utf8");
  assert.deepEqual(sql.match(/p_id not in \(([^)]+)\)/)![1].replace(/'/g, "").split(",").sort(), BUSCADORES.map((b) => b.id).sort());
  assert.equal((await lerDesligados({ from() { throw new Error("x"); } })).size, 0);
});
