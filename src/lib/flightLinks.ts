export type FlightLinksInput = { origin: string; destination: string; depart_at?: string | null; return_at?: string | null; google_flights_url?: string | null; kayak_url?: string | null };

export function flightLinks(input: FlightLinksInput) {
  const dep = input.depart_at?.slice(0, 10) || "";
  const ret = input.return_at?.slice(0, 10) || "";
  const origin = input.origin.toUpperCase();
  const destination = input.destination.toUpperCase();
  const query = `Flights from ${origin} to ${destination} on ${dep}${ret ? ` through ${ret}` : ""}`;
  return {
    google: input.google_flights_url || `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&curr=BRL&hl=pt-BR`,
    kayak: input.kayak_url || `https://www.kayak.com.br/flights/${origin}-${destination}/${dep}${ret ? `/${ret}` : ""}?sort=price_a`,
  };
}

export const brl = (n: number) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const shortDate = (s?: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "—";