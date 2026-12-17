import { useState, type ReactNode } from "react";
import { ChevronDown, Layers } from "lucide-react";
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
 * Vários alertas do mesmo alerta-base (mesma rota / hotel / busca) num cartão só:
 * cabeçalho com o que é comum e uma linha por alerta com SÓ o período e o menor valor.
 * Tocar numa linha abre o cartão completo daquele alerta (detalhes, ofertas e ações).
 */
export default function ConjuntoAlertas({ titulo, comum, acoes, linhas, detalhe, unidade }: {
  titulo: ReactNode; comum?: ReactNode; acoes?: ReactNode; linhas: LinhaConjunto[]; detalhe: (id: string) => ReactNode; unidade?: string;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  const maisBarata = linhas.find((l) => l.preco != null)?.id;
  const sitTopo = linhas.find((l) => l.id === maisBarata)?.situacao ?? "sem_preco";
  return (
    <section className={`rounded-xl bg-card shadow-soft min-w-0 ${COR_SITUACAO[sitTopo].cartao}`}>
      <div className="p-3 sm:p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <h4 className="text-lg font-semibold flex flex-wrap items-center gap-2">{titulo}</h4>
            {comum && <div className="text-xs text-muted-foreground">{comum}</div>}
          </div>
          <Badge variant="secondary" className="shrink-0"><Layers className="w-3.5 h-3.5 mr-1" aria-hidden />{linhas.length} períodos</Badge>
        </div>
        <ul className="divide-y rounded-lg border bg-background/70" aria-label="Períodos monitorados">
          {linhas.map((l) => {
            const open = aberto === l.id;
            const top = l.id === maisBarata;
            return (
              <li key={l.id}>
                <button type="button" aria-expanded={open} onClick={() => setAberto(open ? null : l.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${top ? "bg-green-50 font-semibold" : ""}`}>
                  <span className="min-w-0">
                    <span className="block break-words">{l.periodo}</span>
                    {(top || l.marca) && <span className="block text-[11px] font-normal text-muted-foreground">{[top && "mais barato", l.marca].filter(Boolean).join(" · ")}</span>}
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    {l.preco != null
                      ? <span className={`rounded px-2 py-0.5 text-sm font-bold text-white ${COR_SITUACAO[l.situacao].pill}`}>{l.preco}{unidade ? <span className="text-[10px] font-normal"> {unidade}</span> : null}</span>
                      : <span className="max-w-[9rem] text-right text-xs text-muted-foreground">{l.semPreco || "sem preço ainda"}</span>}
                    <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                  </span>
                </button>
                {open && <div className="p-2 pt-0">{detalhe(l.id)}</div>}
              </li>
            );
          })}
        </ul>
        {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
      </div>
    </section>
  );
}
