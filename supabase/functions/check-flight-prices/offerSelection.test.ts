import { describe, expect, test } from "bun:test";
import { mergeOfferLevels, priceSummary } from "./offerSelection.ts";

const one = { price: 705, depart_at: "2027-02-28", return_at: null, one_way_fallback: true };
const faithful = { price: 1800, depart_at: "2027-02-01", return_at: "2027-02-08" };
const relaxed = { price: 1500, depart_at: "2027-02-10", return_at: "2027-02-22" };
describe("roundtrip price rules", () => {
  test("SAO MVD 7±2 keeps faithful roundtrips when supplementing relaxed levels", () => {
    expect(mergeOfferLevels([[faithful], [relaxed, one]], true)).toEqual([faithful, relaxed, one]);
  });
  test("one-way price cannot become roundtrip best or period minimum/average", () => {
    expect(priceSummary([faithful, one], true)).toEqual({ best: faithful, avg: 1800, min: 1800, samples: 1 });
  });
  test("without roundtrips no best price is available for history or notification", () => {
    expect(priceSummary([one], true)).toEqual({ best: null, avg: null, min: null, samples: 0 });
  });
  test("monthly reference with invented return is not a compatible roundtrip", () => {
    expect(priceSummary([{ ...faithful, source: "month_stats" }], true).best).toBeNull();
  });
  test("requested one-way trips still have valid prices", () => {
    expect(priceSummary([{ ...one, one_way_fallback: false }], false).min).toBe(705);
  });
});