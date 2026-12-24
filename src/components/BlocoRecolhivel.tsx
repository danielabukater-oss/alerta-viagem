// Bloco cinza padrão dos formulários (Daniel, 23/12/2026): começa fechado mostrando só o resumo e abre no toque.
import { useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";

export default function BlocoRecolhivel({ id, Icone, resumo, manterAberto = false, rotulo, children }: {
  id: string; Icone: LucideIcon; resumo: string; rotulo: string;
  /** Falta algo obrigatório lá dentro: não deixa esconder. */
  manterAberto?: boolean; children: React.ReactNode;
}) {
  const [tocado, setTocado] = useState(false);
  const aberto = tocado || manterAberto;
  return (
    <div className="rounded-[10px] bg-muted" role="group" aria-label={rotulo}>
      <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => { if (!manterAberto) setTocado(!tocado); }} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold">
        <Icone className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{resumo}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {aberto && <div id={id} className="space-y-3 px-3 pb-3">{children}</div>}
    </div>
  );
}
