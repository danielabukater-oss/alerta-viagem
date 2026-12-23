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

