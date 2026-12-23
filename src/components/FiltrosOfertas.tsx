// Filtros das abas "Ofertas" (Passagens, Hotéis, Cruzeiros): pílulas pequenas de múltipla escolha,
// no mesmo estilo de Meus alertas. Nenhuma marcada = tudo. Linhas: Viagem, Destino e Situação do preço.
import { useState } from "react";
import { Chip, Organizar } from "@/components/PriceVisuals";

export interface LinhaFiltro { chave: string; titulo: string; opcoes: { id: string; nome: string; qtd: number }[] }
export type SelecaoFiltros = Record<string, Set<string>>;

const SITUACOES = ["atingido", "perto", "acima", "sem_alvo", "nao_comparavel", "sem_preco"];

/** Monta as linhas a partir dos itens (só mostra a linha se tiver 2+ opções). */
export function linhasFiltro<T>(itens: T[], def: { viagem: (i: T) => string | null; destino: (i: T) => string; situacao: (i: T) => string; rotuloSituacao: (s: string) => string; rotuloDestino: string }): LinhaFiltro[] {
  const contar = (f: (i: T) => string) => {
    const m = new Map<string, number>();
    for (const i of itens) m.set(f(i), (m.get(f(i)) ?? 0) + 1);
    return m;
  };
  const viagens = contar((i) => def.viagem(i) ?? "__sem");
  const destinos = contar(def.destino);
  const sits = contar(def.situacao);
  const linhas: LinhaFiltro[] = [
    { chave: "viagem", titulo: "Viagem", opcoes: [...viagens].sort(([a], [b]) => (a === "__sem" ? 1 : b === "__sem" ? -1 : a.localeCompare(b, "pt-BR"))).map(([id, qtd]) => ({ id, nome: id === "__sem" ? "Sem viagem" : id, qtd })) },
    { chave: "destino", titulo: def.rotuloDestino, opcoes: [...destinos].sort(([a], [b]) => a.localeCompare(b, "pt-BR")).map(([id, qtd]) => ({ id, nome: id, qtd })) },
    { chave: "situacao", titulo: "Situação", opcoes: SITUACOES.filter((s) => sits.has(s)).map((s) => ({ id: s, nome: def.rotuloSituacao(s), qtd: sits.get(s)! })) },
  ];
  return linhas.filter((l) => l.opcoes.length > 1);
}

/** Aplica a seleção: cada linha marcada restringe; dentro da linha, qualquer opção marcada vale. */
export function aplicarFiltros<T>(itens: T[], sel: SelecaoFiltros, def: { viagem: (i: T) => string | null; destino: (i: T) => string; situacao: (i: T) => string }): T[] {
  const ok = (k: string, v: string) => !sel[k]?.size || sel[k].has(v);
  return itens.filter((i) => ok("viagem", def.viagem(i) ?? "__sem") && ok("destino", def.destino(i)) && ok("situacao", def.situacao(i)));
}

export function useFiltrosOfertas() {
  const [sel, setSel] = useState<SelecaoFiltros>({});
  const alternar = (chave: string, id: string) => setSel((s) => {
    const n = new Set(s[chave] ?? []);
    if (n.has(id)) n.delete(id); else n.add(id);
    return { ...s, [chave]: n };
  });
  const limpar = () => setSel({});
  const ativos = Object.values(sel).reduce((t, s) => t + s.size, 0);
  return { sel, alternar, limpar, ativos };
}

/** Nova estrutura: "Todas" + as viagens como pílulas; agrupar, destino e situação ficam em "Filtros". */
export default function FiltrosOfertas({ linhas, sel, alternar, limpar, ativos, children }: { linhas: LinhaFiltro[]; children?: React.ReactNode } & ReturnType<typeof useFiltrosOfertas>) {
  const viagens = linhas.find((l) => l.chave === "viagem");
  const outras = linhas.filter((l) => l.chave !== "viagem");
  const nasOutras = outras.reduce((t, l) => t + (sel[l.chave]?.size ?? 0), 0);
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar ofertas">
      <Chip ligado={!ativos} onClick={limpar}>Todas</Chip>
      {viagens?.opcoes.map((o) => <Chip key={o.id} ligado={!!sel.viagem?.has(o.id)} onClick={() => alternar("viagem", o.id)}><span className="truncate">{o.nome}</span></Chip>)}
      <Organizar titulo="Filtros" ativos={nasOutras}>
        {children}
        {outras.map((l) => (
          <div key={l.chave} className="space-y-1.5" role="group" aria-label={`Filtrar por ${l.titulo}`}>
            <span className="text-xs font-semibold text-muted-foreground">{l.titulo}</span>
            <div className="flex flex-wrap gap-1.5">{l.opcoes.map((o) => <Chip key={o.id} ligado={!!sel[l.chave]?.has(o.id)} onClick={() => alternar(l.chave, o.id)}><span className="truncate">{o.nome}</span> {o.qtd}</Chip>)}</div>
          </div>
        ))}
      </Organizar>
    </div>
  );
}
