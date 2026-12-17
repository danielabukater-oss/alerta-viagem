import { Clock } from "lucide-react";
import { idadePreco } from "@/lib/idadePreco";

/** Selo pequeno "atualizado há 3 h" (cinza) ou "atualizado há 4 dias · pode ter mudado" (laranja). */
/** limiteH: depois de quantas horas avisar "pode ter mudado" (cruzeiros são coletados por semana: use 8 dias). */
export default function IdadePreco({ quando, className = "", limiteH }: { quando: string | null | undefined; className?: string; limiteH?: number }) {
  const i = idadePreco(quando, Date.now(), limiteH);
  if (!i) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] ${i.velho ? "font-semibold text-orange-800" : "text-muted-foreground"} ${className}`}
      title={quando ? new Date(quando).toLocaleString("pt-BR") : undefined}>
      <Clock className="h-3 w-3" aria-hidden />{i.texto}{i.velho ? " · pode ter mudado" : ""}
    </span>
  );
}
