import { useState, type ReactNode } from "react";
import { Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { COR_SITUACAO, type Situacao } from "@/components/PriceVisuals";

export type LinhaConjunto = {
  id: string;
  /** Só o período (datas) deste alerta. */
  periodo: string;
  /** Menor valor encontrado, já formatado; null = sem preço. */
  preco: string | null;
  /** Texto curto quando não há preço (ex.: "Só ida a partir de R$ 601"). */
  semPreco?: string | null;
  situacao: Situacao;
  /** Ex.: "Pausado", "Encerrado". */
  marca?: string | null;
};

/**
 * Vários alertas do mesmo alerta-base (mesma rota / hotel / busca) num cartão só (Daniel, 17/12/2026):
 * tudo o que é comum aparece UMA vez; a lista mostra só o período e o menor valor de cada alerta.
 * Tocar num período mostra, uma única vez abaixo da lista, os detalhes daquele período (gráfico,
 * links, ofertas e as ações dele). Começa no período mais barato.
 */
export default function ConjuntoAlertas({ titulo, comum, acoes, linhas, detalhe, unidade }: {
  titulo: ReactNode; comum?: ReactNode; acoes?: ReactNode; linhas: LinhaConjunto[]; detalhe: (id: string) => ReactNode; unidade?: string;
}) {
  const maisBarata = linhas.find((l) => l.preco != null)?.id;
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const atual = linhas.find((l) => l.id === escolhido)?.id ?? maisBarata ?? linhas[0]?.id;
  const sitTopo = linhas.find((l) => l.id === maisBarata)?.situacao ?? "sem_preco";
  const linhaAtual = linhas.find((l) => l.id === atual);
  return (
    <section className={`rounded-xl bg-card shadow-soft min-w-0 ${COR_SITUACAO[sitTopo].cartao}`}>
      <div className="p-3 sm:p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <h4 className="text-lg font-semibold flex flex-wrap items-center gap-2">{titulo}</h4>
            {comum && <div className="text-xs text-muted-foreground">{comum}</div>}
          </div>
          <Badge variant="secondary" className="shrink-0"><Layers className="w-3.5 h-3.5 mr-1" aria-hidden />{linhas.length} períodos</Badge>
        </div>
        <div role="radiogroup" aria-label="Períodos monitorados" className="divide-y rounded-lg border bg-background/70">
          {linhas.map((l) => {
            const sel = l.id === atual;
            const top = l.id === maisBarata;
            return (
              <button key={l.id} type="button" role="radio" aria-checked={sel} onClick={() => setEscolhido(l.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${sel ? "bg-primary/10 ring-2 ring-inset ring-primary/60" : ""}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${sel ? "border-primary bg-primary" : "border-muted-foreground/50"}`} aria-hidden />
                  <span className="min-w-0">
                    <span className={`block break-words ${top ? "font-semibold" : ""}`}>{l.periodo}</span>
                    {(top || l.marca) && <span className="block text-[11px] text-muted-foreground">{[top && "mais barato", l.marca].filter(Boolean).join(" · ")}</span>}
                  </span>
                </span>
                {l.preco != null
                  ? <span className={`shrink-0 rounded px-2 py-0.5 text-sm font-bold text-white ${COR_SITUACAO[l.situacao].pill}`}>{l.preco}{unidade ? <span className="text-[10px] font-normal"> {unidade}</span> : null}</span>
                  : <span className="max-w-[9rem] shrink-0 text-right text-xs text-muted-foreground">{l.semPreco || "sem preço ainda"}</span>}
              </button>
            );
          })}
        </div>
        {linhaAtual && (
          <div className="space-y-2 rounded-lg border border-dashed p-2 sm:p-3">
            <p className="text-xs font-semibold text-muted-foreground">Detalhes do período: <span className="text-foreground">{linhaAtual.periodo}</span></p>
            {detalhe(linhaAtual.id)}
          </div>
        )}
        {acoes && <div className="flex flex-wrap gap-2 border-t pt-2">{acoes}</div>}
      </div>
    </section>
  );
}
