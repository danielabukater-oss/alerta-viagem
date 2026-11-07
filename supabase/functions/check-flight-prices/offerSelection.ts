export type PricedOffer = { price: number; depart_at: string | null; return_at: string | null; one_way_fallback?: boolean; source?: string };

export const compatibleOffers = <T extends PricedOffer>(offers: T[], wantsReturn: boolean): T[] =>
  offers.filter((o) => o.price > 0 && !o.one_way_fallback && (!wantsReturn || (!!o.return_at && !!o.depart_at && o.return_at > o.depart_at && o.source !== "month_stats")));

/** Preserve the faithful level; supplement it instead of replacing it. */
export function mergeOfferLevels<T extends PricedOffer>(levels: T[][], wantsReturn: boolean): T[] {
  const key = (o: T) => JSON.stringify(o);
  const seen = new Set<string>();
  const chosen: T[] = [];
  const add = (o: T) => { const k = key(o); if (!seen.has(k)) { seen.add(k); chosen.push(o); } };
  for (const level of levels) {
    const valid = compatibleOffers(level, wantsReturn);
    valid.forEach(add);
    if (chosen.length >= 3) break;
  }
  if (chosen.length < 3) for (const level of levels) for (const o of level) {
    if (!compatibleOffers([o], wantsReturn).length) add(o);
  }
  return chosen;
}

export function priceSummary<T extends PricedOffer>(offers: T[], wantsReturn: boolean) {
  const valid = compatibleOffers(offers, wantsReturn);
  const best = [...valid].sort((a, b) => a.price - b.price)[0] ?? null;
  return { best, avg: valid.length ? Math.round(valid.reduce((s, o) => s + o.price, 0) / valid.length) : null, min: best?.price ?? null, samples: valid.length };
}