import { test } from "node:test";
import assert from "node:assert/strict";
import { cidadesAtendidas } from "../src/lib/cidadesSemVoo";

test("cidade sem aeroporto comercial leva ao aeroporto da região", () => {
  assert.deepEqual(cidadesAtendidas("sorocaba").map((c) => [c.cidade, c.code]), [["Sorocaba", "VCP"]]);
  assert.equal(cidadesAtendidas("Poços de").at(0)?.code, "VCP");
  assert.equal(cidadesAtendidas("so").length, 0);
  assert.equal(cidadesAtendidas("Lisboa").length, 0);
});
