import { ChevronDown, Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export const CMB_NUMBER = "+34 644 71 81 99";
export const CMB_MSG = "I allow callmebot to send me messages";
export const CMB_WA = "https://wa.me/34644718199?text=I%20allow%20callmebot%20to%20send%20me%20messages";

export const WhatsAppActions = () => {
  const { toast } = useToast();
  const copy = async (v: string, label: string) => {
    try { await navigator.clipboard.writeText(v); toast({ title: `${label} copiado` }); }
    catch { toast({ title: "Não foi possível copiar", description: v }); }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => copy(CMB_NUMBER, "Número")}><Copy className="w-4 h-4 mr-1" aria-hidden />Copiar número</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => copy(CMB_MSG, "Mensagem")}><Copy className="w-4 h-4 mr-1" aria-hidden />Copiar mensagem</Button>
      <Button type="button" size="sm" asChild><a href={CMB_WA} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-4 h-4 mr-1" aria-hidden />Abrir no WhatsApp</a></Button>
    </div>
  );
};

export const WHATSAPP_STEPS: React.ReactNode[] = [
  <>Salve nos contatos do celular o número do robô CallMeBot: <strong className="text-foreground whitespace-nowrap">{CMB_NUMBER}</strong>.</>,
  <>No WhatsApp, envie para esse contato exatamente: <code className="text-foreground break-words">{CMB_MSG}</code></>,
  <>Em até 2 minutos o robô responde com a sua chave (apikey, só números). Se não responder em 2 minutos, aguarde 24h e envie de novo (limite do CallMeBot).</>,
  <>No site, entre em <strong className="text-foreground">Meu perfil</strong>, informe o celular com DDD e cole a chave em <strong className="text-foreground">Chave CallMeBot</strong>; em <strong className="text-foreground">Canal padrão</strong> escolha WhatsApp ou Ambos e salve.</>,
  <>Toque em <strong className="text-foreground">Enviar mensagem de teste</strong> para confirmar que chega.</>,
  <>Ao criar cada alerta, em <strong className="text-foreground">Receber alerta por</strong> escolha WhatsApp ou Ambos.</>,
];

const WhatsAppGuide = ({ onConfigure }: { onConfigure: () => void }) => (
  <Collapsible asChild><section className="bg-gradient-card backdrop-blur-sm rounded-2xl p-4 sm:p-6 border border-border/50" aria-labelledby="wa-guide">
    <h3 id="wa-guide" className="text-lg sm:text-xl font-bold"><CollapsibleTrigger className="group flex w-full items-center gap-2 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><MessageCircle className="w-5 h-5 text-primary shrink-0" aria-hidden /><span className="flex-1">Alertas no WhatsApp — passo a passo</span><ChevronDown className="w-5 h-5 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden /></CollapsibleTrigger></h3>
    <CollapsibleContent className="pt-4">
    <ol className="space-y-4">
      {WHATSAPP_STEPS.map((s, i) => (
        <li key={i} className="flex gap-3">
          <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">{i + 1}</div>
          <div className="min-w-0 text-sm text-muted-foreground pt-1.5 space-y-2">
            <p>{s}</p>
            {i === 1 && <WhatsAppActions />}
          </div>
        </li>
      ))}
    </ol>
    <Collapsible className="mt-5 rounded-lg bg-muted/50 p-4 text-sm">
      <h4 className="font-semibold"><CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Problemas comuns<ChevronDown className="w-4 h-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden /></CollapsibleTrigger></h4>
      <CollapsibleContent className="pt-2"><ul className="list-disc pl-5 space-y-1 text-muted-foreground">
        <li>Número sem DDD ou sem código do país.</li>
        <li>Chave copiada com espaço antes ou depois.</li>
        <li>Mensagem de ativação diferente do texto exato.</li>
        <li>O aviso só chega quando o preço fica igual ou abaixo do preço-alvo, e no máximo 1 vez por dia por alerta.</li>
        <li>Depois de disparar, o alerta fica "Disparado" e para de monitorar até ser reativado.</li>
      </ul></CollapsibleContent>
    </Collapsible>
    <Button className="mt-5 w-full sm:w-auto" onClick={onConfigure}><MessageCircle className="w-4 h-4 mr-1" aria-hidden />Configurar meu WhatsApp</Button>
    </CollapsibleContent>
  </section></Collapsible>
);

export default WhatsAppGuide;
