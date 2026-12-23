// Datas e valores no padrão do Brasil, usados em todo o site.

/** Hoje (AAAA-MM-DD) no horário de São Paulo — não usar toISOString, que vira o dia às 21h. */
export const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * Lê um valor digitado em reais: "1.500", "1500", "1.500,50", "350,5", "R$ 2.000" → número.
 * Ponto seguido de 3 dígitos é milhar; vírgula é decimal. Vazio ou inválido → null.
 */
export function lerReais(txt: string): number | null {
  const t = (txt ?? "").replace(/[^\d.,]/g, "");
  if (!t) return null;
  let norm: string;
  if (t.includes(",")) norm = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) norm = t.replace(/\./g, "");
  else norm = t;
  const n = Number(norm);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** Só deixa dígitos, ponto e vírgula enquanto a pessoa digita um valor em reais. */
export const limparReais = (txt: string) => txt.replace(/[^\d.,]/g, "").slice(0, 12);

/** true se "AAAA-MM-DD" é uma data que existe (rejeita 2027-02-31). */
export function dataValida(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const x = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Período resumido: "10–20 jan 2027", "28 jan – 5 fev 2027", "30 dez 2026 – 6 jan 2027"; sem volta: "10 jan 2027 · só ida". */
export function periodoCurto(ini: string | null | undefined, fim: string | null | undefined, semFim = " · só ida"): string {
  if (!ini) return "—";
  const p = (d: string) => ({ a: d.slice(0, 4), m: MESES[Number(d.slice(5, 7)) - 1], d: Number(d.slice(8, 10)) });
  const i = p(ini);
  if (!fim) return `${i.d} ${i.m} ${i.a}${semFim}`;
  const f = p(fim);
  if (i.a !== f.a) return `${i.d} ${i.m} ${i.a} – ${f.d} ${f.m} ${f.a}`;
  return i.m === f.m ? `${i.d}–${f.d} ${f.m} ${f.a}` : `${i.d} ${i.m} – ${f.d} ${f.m} ${f.a}`;
}
