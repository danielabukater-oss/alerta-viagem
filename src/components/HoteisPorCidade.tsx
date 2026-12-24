// Hotéis cadastrados agrupados por cidade (Daniel, 23/12/2026): começam sempre fechados e abrem no toque; filtro por cidade em cima.
import { useEffect, useState } from "react";
import { ChevronDown, MapPin } from "lucide-react";
import { agruparPorCidade } from "@/lib/hotelAutomatico";

export default function HoteisPorCidade<T extends { id: string; city: string | null }>({ id, hoteis, abrirDe, classeLista, children }: {
  id: string; hoteis: T[];
  /** Hotel recém-cadastrado: o grupo dele abre sozinho. */
  abrirDe?: string | null;
  classeLista: string; children: (h: T) => React.ReactNode;
}) {
  const grupos = agruparPorCidade(hoteis);
  const [cidade, setCidade] = useState("");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const grupoDe = abrirDe ? grupos.find((g) => g.hoteis.some((h) => h.id === abrirDe))?.chave : undefined;
  useEffect(() => { if (grupoDe) { setAbertos((x) => new Set(x).add(grupoDe)); setCidade(""); } }, [grupoDe, abrirDe]);
  const alternar = (k: string) => setAbertos((x) => { const n = new Set(x); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  // Escolher a cidade no filtro já abre o grupo dela.
  const filtrar = (k: string) => { setCidade(k); if (k) setAbertos((x) => new Set(x).add(k)); };
  const filtro = grupos.some((g) => g.chave === cidade) ? cidade : "";
  const todosAbertos = grupos.every((g) => abertos.has(g.chave));
  return (
    <div className="space-y-2">
      {grupos.length > 1 && (
        <div className="flex items-center gap-2">
          <select aria-label="Filtrar por cidade" className="h-11 min-w-0 flex-1 rounded-[10px] border border-input bg-card px-2.5 text-sm" value={filtro} onChange={(e) => filtrar(e.target.value)}>
            <option value="">Todas as cidades ({hoteis.length})</option>
            {grupos.map((g) => <option key={g.chave} value={g.chave}>{g.nome} ({g.hoteis.length})</option>)}
          </select>
          {!filtro && <button type="button" className="min-h-11 shrink-0 px-1 text-sm font-semibold text-primary underline" onClick={() => setAbertos(new Set(todosAbertos ? [] : grupos.map((g) => g.chave)))}>{todosAbertos ? "Agrupar" : "Desagrupar"}</button>}
        </div>
      )}
      {grupos.filter((g) => !filtro || g.chave === filtro).map((g) => {
        const aberto = abertos.has(g.chave), idLista = `${id}-${g.chave.replace(/\W+/g, "-") || "sem"}`;
        return (
          <section key={g.chave} className="overflow-hidden rounded-[12px] border bg-card" aria-label={g.nome}>
            <button type="button" aria-expanded={aberto} aria-controls={idLista} onClick={() => alternar(g.chave)} className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left">
              <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{g.nome}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{g.hoteis.length} {g.hoteis.length === 1 ? "hotel" : "hotéis"}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {aberto && <ul id={idLista} className={`${classeLista} border-t bg-background p-2`}>{g.hoteis.map(children)}</ul>}
          </section>
        );
      })}
    </div>
  );
}
