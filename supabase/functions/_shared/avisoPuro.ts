// Padrão ÚNICO do aviso no celular nas 3 seções (Daniel, 31/12/2026): preço e lugar no título, alvo na 1ª linha, datas na 2ª.
// Sem imports: usado pelo servidor e pela prévia em Conta › Notificações. O iPhone mostra só texto e o ícone do app; o
// Android mostra também o cartão colorido, desenhado no próprio celular por public/sw.js com `cartao`.
export type Secao = "passagens" | "hoteis" | "cruzeiros";
export interface DadosAviso {
  secao: Secao; lugar: string; /** na unidade do alvo */ preco: number; unidade: string; alvo?: number | null; moeda?: string;
  /** datas e companhia/fonte */ detalhe: string; /** no lugar da linha do alvo, quando o alerta não tem alvo */ motivo?: string | null;
}
export interface Aviso { titulo: string; corpo: string; secao: Secao; cartao: { preco: string; unidade: string; lugar: string; detalhe: string; selo: string } }
export const EMOJI: Record<Secao, string> = { passagens: "✈️", hoteis: "🏨", cruzeiros: "🚢" };
const dinheiro = (v: number, moeda: string) => { try { return v.toLocaleString("pt-BR", { style: "currency", currency: moeda, maximumFractionDigits: 0 }).replace(/\u00a0/g, " "); } catch { return `${moeda} ${Math.round(v)}`; } };

export function montarAviso(d: DadosAviso): Aviso {
  const moeda = d.moeda ?? "BRL", preco = dinheiro(d.preco, moeda);
  const folga = d.alvo ? Math.round(d.alvo) - Math.round(d.preco) : 0;
  const selo = d.alvo ? (folga > 0 ? `${dinheiro(folga, moeda)} abaixo do alvo` : "Chegou no seu alvo") : d.motivo || "Preço caiu";
  const alvo = d.alvo ? `🎯 ${selo}${folga > 0 ? ` de ${dinheiro(d.alvo, moeda)}` : ""} · ${d.unidade}` : `📉 ${selo} · ${d.unidade}`;
  return { titulo: `${EMOJI[d.secao]} ${preco} · ${d.lugar}`, corpo: `${alvo}\n📅 ${d.detalhe}`, secao: d.secao, cartao: { preco, unidade: d.unidade, lugar: d.lugar, detalhe: d.detalhe, selo } };
}
/** "2027-03-12" e "2027-03-19" → "12/03 a 19/03/2027". */
export function datasCurtas(ini: string | null | undefined, fim?: string | null): string {
  if (!ini) return "datas no app";
  const f = (d: string, ano: boolean) => `${d.slice(8, 10)}/${d.slice(5, 7)}${ano ? `/${d.slice(0, 4)}` : ""}`;
  return fim && fim.slice(0, 10) !== ini.slice(0, 10) ? `${f(ini, ini.slice(0, 4) !== fim.slice(0, 4))} a ${f(fim, true)}` : f(ini, true);
}
/** Exemplos da prévia e do botão "Enviar teste": valores inventados, sempre mostrados como exemplo. */
export const EXEMPLOS: Record<Secao, DadosAviso> = {
  passagens: { secao: "passagens", lugar: "GRU → Recife", preco: 890, alvo: 1000, unidade: "por pessoa", detalhe: "12/03 a 19/03 · Exemplo" },
  hoteis: { secao: "hoteis", lugar: "Hotel da Praia", preco: 420, alvo: 500, unidade: "por diária", detalhe: "12/03 a 19/03 · Exemplo" },
  cruzeiros: { secao: "cruzeiros", lugar: "Navio de Santos", preco: 450, alvo: 520, unidade: "por dia, por pessoa", detalhe: "12/03 a 19/03 · Exemplo" },
};
