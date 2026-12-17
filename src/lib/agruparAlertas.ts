// Junta alertas do mesmo "alerta-base" (mesma rota, mesmo hotel, mesma busca de cruzeiro) num único cartão.
// Puro (sem React) para poder testar.

/** Agrupa mantendo a ordem da primeira aparição de cada chave. */
export function agruparPorChave<T>(itens: T[], chave: (x: T) => string): T[][] {
  const mapa = new Map<string, T[]>();
  for (const x of itens) {
    const k = chave(x);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)!.push(x);
  }
  return [...mapa.values()];
}

/** Ordena por preço (sem preço por último), mantendo a ordem original nos empates. */
export function ordenarPorPreco<T>(itens: T[], preco: (x: T) => number | null | undefined): T[] {
  return itens.map((x, i) => ({ x, i, p: preco(x) }))
    .sort((a, b) => (a.p == null ? 1 : 0) - (b.p == null ? 1 : 0) || Number(a.p ?? 0) - Number(b.p ?? 0) || a.i - b.i)
    .map((o) => o.x);
}

type AlertaVoo = {
  origin: string; destination: string; destination_type?: string | null; search_mode?: string | null;
  departure_date?: string | null; return_date?: string | null; depart_from?: string | null; depart_to?: string | null;
  trip_days?: number | null; trip_days_flex?: number | null;
  last_offers?: { price: number; one_way_fallback?: boolean; source?: string }[] | null;
  month_stats?: { min: number }[] | null;
};

const ehFlex = (a: AlertaVoo) => a.search_mode === "flexible" && !!a.depart_from && !!a.depart_to;
const temVolta = (a: AlertaVoo) => (ehFlex(a) ? !!a.trip_days : !!a.return_date);

/** Mesma origem + mesmo destino + mesmo tipo (ida e volta / só ida) = mesmo alerta-base. */
export const chaveRotaVoo = <T extends AlertaVoo>(a: T) => `${a.origin}|${a.destination_type ?? "airport"}|${a.destination}|${temVolta(a) ? "iv" : "si"}`;

const dmy = (d?: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "—");

/** Só o período do alerta, curto para celular. */
export function periodoVoo(a: AlertaVoo): string {
  if (ehFlex(a)) {
    return `Ida ${dmy(a.depart_from)} a ${dmy(a.depart_to)}${a.trip_days ? ` · ${a.trip_days}±${a.trip_days_flex ?? 1} dias` : " · só ida"}`;
  }
  return `${dmy(a.departure_date)}${a.return_date ? ` → ${dmy(a.return_date)}` : " · só ida"}`;
}

/** Quando não há preço de ida e volta: mostra o melhor só ida ou a referência do mês, em vez de "—". */
export function precoAlternativoVoo(a: AlertaVoo, fmt: (n: number) => string): string | null {
  const ofertas = a.last_offers ?? [];
  const soIda = ofertas.filter((o) => o.one_way_fallback && o.source !== "month_stats" && o.price > 0).map((o) => o.price);
  if (soIda.length) return `Só ida a partir de ${fmt(Math.min(...soIda))}`;
  const ref = [...ofertas.filter((o) => o.source === "month_stats" && o.price > 0).map((o) => o.price), ...(a.month_stats ?? []).map((m) => m.min).filter((v) => v > 0)];
  if (ref.length) return `Referência do mês: ${fmt(Math.min(...ref))}`;
  return null;
}
