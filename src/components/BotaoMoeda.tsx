// Botão R$ / US$: troca a moeda em que os preços aparecem (padrão: reais). A cotação é a PTAX do Banco Central.
import { useCambio, type MoedaExibicao } from "@/lib/cambio";

export default function BotaoMoeda({ className = "" }: { className?: string }) {
  const { exibir, setExibir, texto, status } = useCambio();
  const opcoes: { id: MoedaExibicao; nome: string }[] = [{ id: "BRL", nome: "R$ Real" }, { id: "USD", nome: "US$ Dólar" }];
  const aviso = status === "erro" ? "Cotação do Banco Central indisponível agora: preços na moeda original."
    : status === "carregando" ? "Buscando a cotação do Banco Central…"
    : `${texto ?? ""}${status === "cache" ? " (última cotação salva)" : ""}`;
  return (
    <div className={`inline-flex flex-col items-start gap-0.5 ${className}`}>
      <div role="group" aria-label="Moeda dos preços" className="inline-flex rounded-lg border bg-white p-0.5 shadow-sm">
        {opcoes.map((o) => (
          <button key={o.id} type="button" aria-pressed={exibir === o.id} onClick={() => setExibir(o.id)}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${exibir === o.id ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
            {o.nome}
          </button>
        ))}
      </div>
      <span className="text-[10px] leading-tight text-muted-foreground">{aviso}</span>
    </div>
  );
}
