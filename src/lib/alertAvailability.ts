export function salesMayNotBeOpen(departure: string | null, now = Date.now()): boolean {
  return !!departure && (new Date(departure).getTime() - now) / 864e5 > 330;
}