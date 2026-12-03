// Início padrão das páginas (Passagens, Hotéis, Cruzeiros): cartão com degradê, ícone + título,
// uma frase e três números. Muda só a cor de cada site.
import type { LucideIcon } from "lucide-react";

export const CORES_HERO = {
  passagens: "from-blue-600 to-violet-600",
  hoteis: "from-amber-500 to-rose-600",
  cruzeiros: "from-sky-600 to-teal-600",
  gerencia: "from-slate-700 to-slate-900",
  meus: "from-emerald-600 to-cyan-700",
} as const;

export default function HeroSecao({ Icone, titulo, subtitulo, numeros, cor }: {
  Icone: LucideIcon;
  titulo: string;
  subtitulo: string;
  numeros: { valor: string | number; rotulo: string }[];
  cor: keyof typeof CORES_HERO;
}) {
  return (
    <section className={`rounded-2xl bg-gradient-to-br ${CORES_HERO[cor]} p-4 text-white shadow`}>
      <h1 className="flex items-center gap-2 text-xl font-bold"><Icone className="h-6 w-6 shrink-0" aria-hidden />{titulo}</h1>
      <p className="text-sm opacity-90">{subtitulo}</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {numeros.map((n) => (
          <div key={n.rotulo} className="rounded-lg bg-white/15 p-2">
            <p className="truncate text-lg font-bold">{n.valor}</p>
            <p className="text-[11px] leading-tight">{n.rotulo}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
