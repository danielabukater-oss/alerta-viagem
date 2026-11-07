import { test } from "node:test";
import assert from "node:assert/strict";
import { salesMayNotBeOpen } from "../src/lib/alertAvailability";

test("sales notice applies only more than 330 days before departure", () => {
  const now = Date.UTC(2026, 10, 7);
  assert.equal(salesMayNotBeOpen(new Date(now + 330 * 864e5).toISOString(), now), false);
  assert.equal(salesMayNotBeOpen(new Date(now + 331 * 864e5).toISOString(), now), true);
  assert.equal(salesMayNotBeOpen(null, now), false);
});