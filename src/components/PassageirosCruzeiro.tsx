// Passageiros e cabines do cruzeiro: o mesmo bloco na busca, no "Criar alerta" e no "Editar alerta".
// Começa em 2 adultos e fica sempre à vista, antes de salvar (Daniel, 23/12/2026).
import { Users } from "lucide-react";
import CampoNumero from "@/components/CampoNumero";
import CriancasIdades from "@/components/CriancasIdades";
import { Label } from "@/components/ui/label";
import type { Monitorado } from "@/lib/cruzeiros";

export interface Passageiros { adultos: number; cabines: number; idades: number[]; tipo: Monitorado["cabin_type"] }

export default function PassageirosCruzeiro({ id, valor, onChange }: { id: string; valor: Passageiros; onChange: (v: Passageiros) => void }) {
  const total = valor.adultos + valor.idades.length;
  const set = (x: Partial<Passageiros>) => onChange({ ...valor, ...x });
  return (
    <div className="space-y-2 rounded-[10px] border bg-suave p-3" role="group" aria-label="Passageiros e cabines">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Users className="h-4 w-4 text-primary" aria-hidden />{total} {total === 1 ? "pessoa" : "pessoas"} · {valor.cabines} {valor.cabines === 1 ? "cabine" : "cabines"}</p>
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor={`${id}-ad`} className="text-xs">Adultos</Label><CampoNumero id={`${id}-ad`} min={1} max={12} value={valor.adultos} onChange={(adultos) => set({ adultos })} /></div>
        <div><Label htmlFor={`${id}-cab`} className="text-xs">Cabines</Label><CampoNumero id={`${id}-cab`} min={1} max={6} value={valor.cabines} onChange={(cabines) => set({ cabines })} /></div>
      </div>
      <CriancasIdades id={`${id}-criancas`} idades={valor.idades} onChange={(idades) => set({ idades })} momento="no dia do embarque" />
      <div><Label htmlFor={`${id}-tipo`} className="text-xs">Tipo de cabine</Label>
        <select id={`${id}-tipo`} className="h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm" value={valor.tipo ?? "qualquer"} onChange={(e) => set({ tipo: e.target.value as Monitorado["cabin_type"] })}>
          <option value="qualquer">Qualquer</option><option value="interna">Interna</option><option value="externa">Externa (janela)</option><option value="varanda">Com varanda</option><option value="suite">Suíte</option>
        </select></div>
      {total > valor.cabines * 4 && <p className="text-xs text-amber-800">Mais de 4 pessoas por cabine costuma não ser permitido; aumente as cabines.</p>}
    </div>
  );
}
