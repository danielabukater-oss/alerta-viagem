export interface AlertaGrupo { id: string; secao: "voo" | "hotel" | "cruzeiro"; grupo: string | null; nome: string; sub: string }
export interface GrupoViagem { nome: string | null; alertas: AlertaGrupo[] }
/** "Jan 27" e "jan27" são a mesma viagem (mesma regra da função viagem_chave no banco). */
export const chaveViagem = (s: string) => s.toLocaleLowerCase("pt-BR").replace(/\s+/g, "");
const chave = chaveViagem;
/** Lista única de nomes: o cadastro de Conta › Grupos de viagem mais o que os alertas da tela já têm. */
export function nomesDeViagens(cadastro: string[], dosAlertas: (string | null)[]): string[] {
  const m = new Map<string, string>();
  for (const n of [...cadastro, ...dosAlertas]) if (n?.trim() && !m.has(chave(n))) m.set(chave(n), n.trim());
  return [...m.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Junta os alertas por grupo (sem diferenciar maiúsculas), com os grupos vazios criados à mão; "Sem grupo" no fim. */
export function agruparViagens(alertas: AlertaGrupo[], criados: string[]): GrupoViagem[] {
  const m = new Map<string, GrupoViagem>();
  for (const n of criados) if (n.trim() && !m.has(chave(n))) m.set(chave(n), { nome: n.trim(), alertas: [] });
  const sem: AlertaGrupo[] = [];
  for (const a of alertas) {
    if (!a.grupo?.trim()) { sem.push(a); continue; }
    const k = chave(a.grupo), g = m.get(k) ?? { nome: a.grupo.trim(), alertas: [] };
    g.alertas.push(a); m.set(k, g);
  }
  return [...[...m.values()].sort((a, b) => a.nome!.localeCompare(b.nome!, "pt-BR")), ...(sem.length ? [{ nome: null, alertas: sem }] : [])];
}
/** Nome já usado por outro grupo (devolve como está escrito lá). */
export const grupoIgual = (nome: string, grupos: GrupoViagem[]) => grupos.find((g) => g.nome && chave(g.nome) === chave(nome))?.nome ?? null;
