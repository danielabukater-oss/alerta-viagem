// Parte pura (sem banco) da lista de números do robô CallMeBot — testada em tests/callmebot.test.ts.
// Números do robô CallMeBot (WhatsApp) mostrados no passo a passo.
// A lista fica em app_settings.callmebot_numeros (leitura pública) e é
// atualizada de 5 em 5 minutos pelo próprio banco, que lê as páginas oficiais
// da CallMeBot (docs/sql/callmebot_numeros.sql e callmebot_paginas.sql). Sem a lista no banco, usa o número abaixo.
export type NumeroRobo = {
  numero: string; // "+34 610 08 06 60"
  fonte?: string; // página da CallMeBot onde apareceu
  visto_em?: string; // data ISO em que a página mostrava o número
  situacao?: "disponivel" | "sem_aviso" | "cheio";
  obs?: string;
};
export type ListaRobos = { atualizado_em?: string; numeros: NumeroRobo[] };

export const CMB_MSG = "I allow callmebot to send me messages";
/** Último número que a própria CallMeBot divulgou antes de esconder (robô cheio). Mostrado com esse aviso quando
 *  não há vaga (Daniel, 23/12/2026: quer sempre um número para tentar). A lista do banco tem prioridade. */
export const ULTIMO_DIVULGADO = "+34 610 08 06 60";
export const NUMEROS_PADRAO: NumeroRobo[] = [{ numero: "+34 610 08 06 60", fonte: "https://www.callmebot.com/blog/free-api-whatsapp-messages/", situacao: "sem_aviso" }];

export const soDigitos = (n: string) => n.replace(/\D/g, "");
export const linkWhatsApp = (n: string) => `https://wa.me/${soDigitos(n)}?text=${encodeURIComponent(CMB_MSG)}`;

/** Lista válida, sem repetidos e sem números marcados como cheios (no máximo 3). */
export function limparLista(v: unknown): NumeroRobo[] {
  const bruto = (v && typeof v === "object" && Array.isArray((v as ListaRobos).numeros)) ? (v as ListaRobos).numeros : [];
  const vistos = new Set<string>();
  const ok = bruto.filter((x): x is NumeroRobo => !!x && typeof x.numero === "string" && soDigitos(x.numero).length >= 8)
    .filter((x) => x.situacao !== "cheio")
    .filter((x) => { const d = soDigitos(x.numero); if (vistos.has(d)) return false; vistos.add(d); return true; });
  return ok.slice(0, 3);
}


/** Sem vaga: qual número oferecer para tentar mesmo assim (o mais recente marcado "cheio"; senão o último divulgado). */
export function numeroParaTentar(v: unknown): string {
  const lista = v && typeof v === "object" && Array.isArray((v as ListaRobos).numeros) ? (v as ListaRobos).numeros : [];
  const cheios = lista.filter((x) => x && typeof x.numero === "string" && soDigitos(x.numero).length >= 8).sort((a, b) => (b.visto_em ?? "").localeCompare(a.visto_em ?? ""));
  return cheios[0]?.numero ?? ULTIMO_DIVULGADO;
}
