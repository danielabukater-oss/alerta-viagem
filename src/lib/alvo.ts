// Preço-alvo de passagem igual ao de hotel: a pessoa crava o valor UNITÁRIO (por pessoa) ou o TOTAL
// (todos os passageiros). O preço das fontes é por pessoa; para comparar com alvo total, multiplica pelos passageiros.
export type TipoAlvoVoo = "pessoa" | "total";
export interface AlvoVoo { target_price: number | string | null; target_type?: string | null; passengers?: number | null }

export const passageirosDe = (a: AlvoVoo) => Math.max(1, Number(a.passengers ?? 1) || 1);
export const tipoAlvoVoo = (a: AlvoVoo): TipoAlvoVoo => (a.target_type === "total" ? "total" : "pessoa");

/** Valor comparável ao alvo a partir do preço por pessoa. */
export function valorParaAlvoVoo(a: AlvoVoo, precoPorPessoa: number | null | undefined): number | null {
  if (precoPorPessoa == null) return null;
  return tipoAlvoVoo(a) === "total" ? Number(precoPorPessoa) * passageirosDe(a) : Number(precoPorPessoa);
}

/** Alvo convertido para "por pessoa" (para a linha do alvo no gráfico, que é por pessoa). */
export function alvoPorPessoaVoo(a: AlvoVoo): number | null {
  if (a.target_price == null) return null;
  return tipoAlvoVoo(a) === "total" ? Number(a.target_price) / passageirosDe(a) : Number(a.target_price);
}

export const atingiuAlvoVoo = (a: AlvoVoo, precoPorPessoa: number | null | undefined) => {
  const v = valorParaAlvoVoo(a, precoPorPessoa);
  return v != null && a.target_price != null && v <= Number(a.target_price);
};

export const rotuloAlvoVoo = (a: AlvoVoo, fmt: (v: number) => string) =>
  a.target_price == null ? "—" : tipoAlvoVoo(a) === "total" ? `${fmt(Number(a.target_price))} no total (${passageirosDe(a)} pessoa${passageirosDe(a) > 1 ? "s" : ""})` : `${fmt(Number(a.target_price))} por pessoa`;
