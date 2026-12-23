import { test } from "node:test";
import assert from "node:assert/strict";
import { periodoCurto } from "../src/lib/datas";

test("período resumido das telas", () => {
  assert.equal(periodoCurto("2027-01-10", "2027-01-20"), "10–20 jan 2027");
  assert.equal(periodoCurto("2027-01-28T10:00", "2027-02-05"), "28 jan – 5 fev 2027");
  assert.equal(periodoCurto("2026-12-30", "2027-01-06"), "30 dez 2026 – 6 jan 2027");
  assert.equal(periodoCurto("2027-01-10", null), "10 jan 2027 · só ida");
  assert.equal(periodoCurto(null, null), "—");
});
