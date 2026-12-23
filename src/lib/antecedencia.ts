// As companhias aéreas só vendem passagem até cerca de 11 meses antes do voo. Além disso não existe preço em fonte nenhuma.
// (Daniel, 23/12/2026: buscou ago/2028 e jan/2028 e o site só dizia que não achou.)
export const MAX_DIAS = 350; // o mesmo limite está em supabase/functions/check-flight-prices/index.ts
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
const dias = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 864e5);
const comAno = (d: string, menos: number) => {
  const [y, m, dia] = d.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y - menos, m, 0)).getUTCDate();
  return `${y - menos}-${String(m).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
};

export const cedoDemais = (ida: string | null | undefined, hoje: string) => !!ida && /^\d{4}-\d{2}-\d{2}$/.test(ida) && dias(hoje, ida) > MAX_DIAS;

/** Quantos anos voltar para a data já estar à venda (null = não dá sem cair no passado). */
export function anosParaVoltar(ida: string, hoje: string): number | null {
  for (let n = 1; n < 10; n++) { const d = comAno(ida, n); if (d < hoje) return null; if (!cedoDemais(d, hoje)) return n; }
  return null;
}
export const voltarAnos = (d: string, n: number) => (d ? comAno(d, n) : d);

const MES = (d: string) => new Date(ms(d)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
export const mesAno = MES;
/** Mês em que os preços devem começar a aparecer (cerca de 11 meses antes). */
export const quandoAbre = (ida: string) => MES(new Date(ms(ida) - 335 * 864e5).toISOString().slice(0, 10));
