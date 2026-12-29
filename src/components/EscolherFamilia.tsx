// "Quem vai?": um toque na família preenche as pessoas da busca (passagens, hotéis e cruzeiros).
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { mesmaFamilia, resumoFamilia } from "@/lib/familiaPura";
import { useFamilias, type Familia } from "@/lib/familias";

type Props = { onEscolher: (f: Familia) => void } & ({ adultos: number; idades: number[]; total?: undefined } | { total: number; adultos?: undefined; idades?: undefined });

export default function EscolherFamilia(p: Props) {
  const { user } = useAuth();
  const { data: familias } = useFamilias();
  const { data: perfil } = useProfile();
  const [tocada, setUltima] = useState<string | null>(null);
  const ultima = tocada ?? perfil?.default_family ?? null; // a padrão já vem marcada
  if (!user || !familias) return null;
  // No voo só existe o total de pessoas: fica marcada a que a pessoa tocou, enquanto o total não mudar.
  const combina = (f: Familia) => (p.total !== undefined ? ultima === f.id && Math.min(9, f.adultos + f.idades.length) === p.total : mesmaFamilia(f, { adultos: p.adultos, idades: p.idades }));
  const certas = familias.filter(combina);
  const marcada = certas.find((f) => f.id === ultima) ?? certas[0];
  return (
    <div className="space-y-1.5" role="group" aria-label="Quem vai">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground">Quem vai?</p>
        <Link to="/conta#padroes" className="py-1 text-xs font-semibold text-primary underline">{familias.length ? "Editar famílias" : "Cadastrar família"}</Link>
      </div>
      {!!familias.length && (
        <div className="flex flex-wrap gap-1.5">
          {familias.map((f) => {
            const sel = f.id === marcada?.id;
            return (
              <button key={f.id} type="button" aria-pressed={sel} onClick={() => { setUltima(f.id); p.onEscolher(f); }}
                className={`min-h-10 max-w-full truncate rounded-full border px-3.5 text-sm ${sel ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card"}`}>{f.nome}</button>
            );
          })}
        </div>
      )}
      {marcada && <p className="text-[11px] text-muted-foreground">{resumoFamilia(marcada)}</p>}
    </div>
  );
}
