// Escolha da moeda dos preços (fica dentro de "Meu perfil", junto de telefone e e-mail).
// Vale na hora para todos os sites (Passagens, Hotéis, Cruzeiros, Meus alertas), numa moeda só:
// real (padrão) ou dólar, convertido pela PTAX do Banco Central. Fica salva no navegador.
import { useCambio, type MoedaExibicao } from "@/lib/cambio";

const OPCOES: { id: MoedaExibicao; nome: string; simbolo: string }[] = [
  { id: "BRL", nome: "Real", simbolo: "R$" },
  { id: "USD", nome: "Dólar", simbolo: "US$" },
];

export default function BotaoMoeda() {
  const { exibir, setExibir, texto, status } = useCambio();
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium" id="pf-moeda">Ver preços em</p>
      <div role="radiogroup" aria-labelledby="pf-moeda" className="grid grid-cols-2 gap-2">
        {OPCOES.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={exibir === o.id} onClick={() => setExibir(o.id)}
            className={`rounded-md border px-3 py-2 text-sm ${exibir === o.id ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-900" : "hover:bg-muted"}`}>
            <b className="mr-1">{o.simbolo}</b>{o.nome}
          </button>
        ))}
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        Vale para todos os sites e muda na hora.{" "}
        {status === "erro" ? "Câmbio do Banco Central indisponível agora: os preços ficam na moeda original."
          : status === "carregando" ? "Buscando o câmbio do Banco Central…"
          : `Conversão pelo câmbio oficial: ${texto ?? ""}${status === "cache" ? " (última cotação salva)" : ""}.`}
      </p>
    </div>
  );
}
