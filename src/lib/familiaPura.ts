type Pessoas = { adultos: number; idades: number[] };
const ordem = (v: number[]) => [...v].sort((a, b) => a - b).join(",");

/** Mesma família: mesmo número de adultos e as mesmas idades, em qualquer ordem. */
export const mesmaFamilia = (a: Pessoas, b: Pessoas) => a.adultos === b.adultos && ordem(a.idades) === ordem(b.idades);

/** "2 adultos · 2 crianças (3 e 8 anos)" */
export function resumoFamilia({ adultos, idades }: Pessoas): string {
  const ad = `${adultos} ${adultos === 1 ? "adulto" : "adultos"}`;
  if (!idades.length) return ad;
  const v = [...idades].sort((a, b) => a - b).map((n) => (n === 0 ? "menos de 1" : String(n)));
  const lista = v.length > 1 ? `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}` : v[0];
  return `${ad} · ${idades.length} ${idades.length === 1 ? "criança" : "crianças"} (${lista} ${idades.every((n) => n <= 1) ? "ano" : "anos"})`;
}
