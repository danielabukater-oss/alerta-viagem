export type FlightLinksInput = { origin: string; destination: string; depart_at?: string | null; return_at?: string | null; google_flights_url?: string | null; primary_link?: string | null; skyscanner_url?: string | null; momondo_url?: string | null; kayak_url?: string | null };

export function flightLinks(input: FlightLinksInput) {
  const dep = input.depart_at?.slice(0, 10) || "";
  const ret = input.return_at?.slice(0, 10) || "";
  const origin = input.origin.toUpperCase();
  const destination = input.destination.toUpperCase();
  const query = `Flights from ${origin} to ${destination} on ${dep}${ret ? ` through ${ret}` : ""}`;
  const yymmdd = (d: string) => d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10);
  const google = input.primary_link || input.google_flights_url || `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&curr=BRL&hl=pt-BR&gl=BR`;
  return {
    google,
    skyscanner: input.skyscanner_url || `https://www.skyscanner.com.br/transporte/passagens-aereas/${origin.toLowerCase()}/${destination.toLowerCase()}/${yymmdd(dep)}/${ret ? `${yymmdd(ret)}/` : ""}?adultsv2=1&cabinclass=economy&preferdirects=false`,
    momondo: input.momondo_url || `https://www.momondo.com.br/flight-search/${origin}-${destination}/${dep}${ret ? `/${ret}` : ""}?sort=price_a`,
    /** @deprecated mantido por compatibilidade; aponta para o Momondo */
    kayak: input.momondo_url || `https://www.momondo.com.br/flight-search/${origin}-${destination}/${dep}${ret ? `/${ret}` : ""}?sort=price_a`,
  };
}

export const brl = (n: number) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const shortDate = (s?: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "—";
