// Convite para baixar o app, na primeira visita (Daniel, 23/12/2026): aparece no alto da página inicial e das
// seções até a pessoa instalar ou tocar em "Agora não". Depois disso, a opção continua em Conta.
import { useState } from "react";
import { X } from "lucide-react";
import InstalarApp from "@/components/InstalarApp";
import { conviteDispensado, dispensarConvite, estaInstalado } from "@/lib/app";
import { caminho } from "@/lib/endereco";

export default function ConviteApp() {
  const [visivel, setVisivel] = useState(() => !estaInstalado() && !conviteDispensado());
  if (!visivel) return null;
  const fechar = () => { dispensarConvite(); setVisivel(false); };
  return (
    <section aria-labelledby="convite-app" className="relative rounded-[14px] border border-primary/30 bg-suave p-4">
      <button type="button" onClick={fechar} aria-label="Fechar convite do app" className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground"><X className="h-4 w-4" aria-hidden /></button>
      <div className="flex items-start gap-3 pr-8">
        <img src={caminho("icon-192.png")} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl" />
        <div className="min-w-0">
          <h2 id="convite-app" className="font-bold">Baixe o app Alerta de Viagem</h2>
          <p className="text-sm text-muted-foreground">Grátis, sem loja. Abre pelo ícone, em tela cheia, com os mesmos alertas.</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <InstalarApp variante="convite" onInstalado={() => setVisivel(false)} />
        <button type="button" onClick={fechar} className="h-11 rounded-[10px] border border-input bg-card text-sm font-semibold">Agora não</button>
      </div>
    </section>
  );
}
