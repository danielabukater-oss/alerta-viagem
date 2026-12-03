// Engrenagem de configurações no topo de todas as páginas (fica no SiteHeader), com a moeda dos preços dentro.
// O botão mostra a moeda atual (R$ ou US$) para ser fácil de achar; os preços aparecem numa moeda só.
// A conversão usa a PTAX do Banco Central.
import { Check, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCambio, type MoedaExibicao } from "@/lib/cambio";

const OPCOES: { id: MoedaExibicao; nome: string; simbolo: string }[] = [
  { id: "BRL", nome: "Real", simbolo: "R$" },
  { id: "USD", nome: "Dólar americano", simbolo: "US$" },
];

export default function BotaoMoeda() {
  const { exibir, setExibir, texto, status } = useCambio();
  const atual = OPCOES.find((o) => o.id === exibir)!;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Configurações: preços em ${atual.nome}`} className="gap-1 px-2">
          <Settings className="h-4 w-4" aria-hidden />
          <span className="text-xs font-semibold">{atual.simbolo}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-3">
        <p className="mb-2 text-sm font-semibold">Ver preços em</p>
        <div role="radiogroup" aria-label="Moeda dos preços" className="space-y-1">
          {OPCOES.map((o) => (
            <button key={o.id} type="button" role="radio" aria-checked={exibir === o.id} onClick={() => setExibir(o.id)}
              className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-sm ${exibir === o.id ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-900" : "hover:bg-muted"}`}>
              <span><b className="mr-1">{o.simbolo}</b>{o.nome}</span>
              {exibir === o.id && <Check className="h-4 w-4 text-emerald-700" aria-hidden />}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          {status === "erro" ? "Câmbio do Banco Central indisponível agora: os preços ficam na moeda original."
            : status === "carregando" ? "Buscando o câmbio do Banco Central…"
            : `Conversão pelo câmbio oficial: ${texto ?? ""}${status === "cache" ? " (última cotação salva)" : ""}.`}
        </p>
      </PopoverContent>
    </Popover>
  );
}
