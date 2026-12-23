// Crianças e idades — padrão do site (hotéis e cruzeiros):
// 1) quantas crianças (− / +); 2) uma caixa "Idade da criança N" para cada uma, começando SEM idade
// (a pessoa escolhe, para não passar uma idade errada sem perceber). -1 = idade ainda não escolhida.
import CampoNumero from "@/components/CampoNumero";
import { Label } from "@/components/ui/label";

export const SEM_IDADE = -1;
/** true se todas as crianças têm idade escolhida (0 a 17). */
export const idadesOk = (idades: number[]) => idades.every((i) => i >= 0 && i <= 17);

const rotuloIdade = (n: number) => (n === 0 ? "Menos de 1 ano" : n === 1 ? "1 ano" : `${n} anos`);

export default function CriancasIdades({ id, idades, onChange, max = 8, momento = "na viagem" }: {
  id: string;
  idades: number[];
  onChange: (idades: number[]) => void;
  max?: number;
  /** Ex.: "no check-in", "no embarque". */
  momento?: string;
}) {
  const faltando = idades.filter((i) => i < 0).length;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor={id}>Crianças</Label>
          <p className="text-[11px] text-muted-foreground">0 a 17 anos</p>
        </div>
        <div className="w-32 shrink-0">
          <CampoNumero id={id} min={0} max={max} value={idades.length}
            onChange={(n) => onChange(Array.from({ length: n }, (_, i) => idades[i] ?? SEM_IDADE))} />
        </div>
      </div>
      {idades.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {idades.map((v, i) => (
            <div key={i} className="space-y-1">
              <Label htmlFor={`${id}-${i}`} className="text-xs">Idade da criança {i + 1}</Label>
              <select
                id={`${id}-${i}`}
                value={v}
                onChange={(e) => onChange(idades.map((x, j) => (j === i ? Number(e.target.value) : x)))}
                className={`h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm ${v < 0 ? "border-destructive text-muted-foreground" : ""}`}
              >
                <option value={SEM_IDADE} disabled>Escolha…</option>
                {Array.from({ length: 18 }, (_, n) => <option key={n} value={n}>{rotuloIdade(n)}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      {faltando > 0 && (
        <p className="text-[11px] text-destructive">
          Escolha a idade {faltando > 1 ? "de cada criança" : "da criança"} {momento} — o preço depende dela.
        </p>
      )}
    </div>
  );
}
