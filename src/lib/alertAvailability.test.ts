import { expect, test } from "bun:test";
import { salesMayNotBeOpen } from "./alertAvailability";

test("sales notice applies only more than 330 days before departure", () => {
  const now = Date.UTC(2026, 10, 7);
  expect(salesMayNotBeOpen(new Date(now + 330 * 864e5).toISOString(), now)).toBe(false);
  expect(salesMayNotBeOpen(new Date(now + 331 * 864e5).toISOString(), now)).toBe(true);
  expect(salesMayNotBeOpen(null, now)).toBe(false);
});