import { fmtExibir } from "./cambio";
export type FlightLinksInput = {
  origin: string; destination: string; depart_at?: string | null; return_at?: string | null;
  google_flights_url?: string | null; primary_link?: string | null; skyscanner_url?: string | null;
  momondo_url?: string | null; kayak_url?: string | null; decolar_url?: string | null; airline_site?: string | null; kiwi_url?: string | null;
};

export type Engine = "google" | "skyscanner" | "momondo" | "kayak" | "decolar" | "airline";
export const ENGINES: Array<{ key: Engine; label: string }> = [
  { key: "google", label: "Google Voos" },
  { key: "skyscanner", label: "Skyscanner" },
  { key: "momondo", label: "Momondo" },
  { key: "kayak", label: "Kayak" },
  { key: "decolar", label: "Decolar" },
  { key: "airline", label: "Site da companhia" },
];
export const engineLabel = (k: string) => ENGINES.find((e) => e.key === k)?.label ?? "Google Voos";
export const isEngine = (k: unknown): k is Engine => ENGINES.some((e) => e.key === k);

/** Gera os links dos 6 buscadores (todos em R$, com as datas da oferta). */
export function allLinks(input: FlightLinksInput): Record<Engine, string | null> {
  const dep = input.depart_at?.slice(0, 10) || "";
  const ret = input.return_at?.slice(0, 10) || "";
  const o = input.origin.toUpperCase();
  const d = input.destination.toUpperCase();
  const yymmdd = (x: string) => x.slice(2, 4) + x.slice(5, 7) + x.slice(8, 10);
  const query = `Flights from ${o} to ${d} on ${dep}${ret ? ` through ${ret}` : ""}`;
  const site = input.airline_site ? (input.airline_site.startsWith("http") ? input.airline_site : `https://${input.airline_site}`) : null;
  return {
    google: input.google_flights_url || input.primary_link || `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&curr=BRL&hl=pt-BR&gl=BR`,
    skyscanner: input.skyscanner_url || `https://www.skyscanner.com.br/transporte/passagens-aereas/${o.toLowerCase()}/${d.toLowerCase()}/${yymmdd(dep)}/${ret ? `${yymmdd(ret)}/` : ""}?adultsv2=1&cabinclass=economy&preferdirects=false&currency=BRL`,
    momondo: input.momondo_url || `https://www.momondo.com.br/flight-search/${o}-${d}/${dep}${ret ? `/${ret}` : ""}?sort=price_a`,
    kayak: input.kayak_url || `https://www.kayak.com.br/flights/${o}-${d}/${dep}${ret ? `/${ret}` : ""}?sort=price_a&currency=BRL`,
    decolar: input.decolar_url || `https://www.decolar.com/shop/flights/results/${ret ? "roundtrip" : "oneway"}/${o}/${d}/${dep}${ret ? `/${ret}` : ""}/1/0/0`,
    airline: site,
  };
}

/** Link do buscador preferido; sem site da companhia cai para Google Voos. */
export function getPreferredLink(input: FlightLinksInput, pref: string) {
  const links = allLinks(input);
  // Preço achado na Kiwi só existe lá: o botão principal abre a oferta certa.
  if (input.kiwi_url) return { key: "kiwi" as const, label: "Kiwi.com", url: input.kiwi_url, links };
  const key: Engine = isEngine(pref) && links[pref] ? pref : "google";
  return { key, label: engineLabel(key), url: links[key] as string, links };
}

/** De onde veio o preço ao vivo; null quando é da Travelpayouts. */
export const fonteAoVivo = (source?: string | null) => source === "google_live" ? "Google Voos (ao vivo)" : source === "kiwi" ? "Kiwi.com (ao vivo)" : null;

/** Compatibilidade com o código antigo. */
export function flightLinks(input: FlightLinksInput) {
  const l = allLinks(input);
  return { google: l.google!, skyscanner: l.skyscanner!, momondo: l.momondo!, kayak: l.kayak!, decolar: l.decolar! };
}

/** Preço (em reais na origem) na moeda escolhida no topo do site: R$ ou US$ (PTAX do Banco Central). */
export const brl = (n: number) => fmtExibir(Number(n), "BRL");
export const shortDate = (s?: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "—";
export const flightNumberText = (label?: string | null) => !label || /^Nº/.test(label) ? "Nº do voo não informado pela fonte" : `Voo ${label}`;
