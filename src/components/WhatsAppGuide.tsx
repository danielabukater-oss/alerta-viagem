import { ChevronDown, Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import { CMB_MSG, linkWhatsApp, useNumerosRobo } from "@/lib/callmebot";
import InstalarApp from "@/components/InstalarApp";

export { CMB_MSG };

const useCopiar = () => {
  const { toast } = useToast();
  return async (v: string, label: string) => {
    try { await navigator.clipboard.writeText(v); toast({ title: `${label} copiado` }); }
    catch { toast({ title: "Não foi possível copiar", description: v }); }
  };
};

/** Números do robô (até 3), atualizados toda semana a partir das páginas da CallMeBot. */
export const NumerosRobo = () => {
  const copy = useCopiar();
  const { numeros, atualizado_em, todosCheios } = useNumerosRobo();
  const data = atualizado_em ? new Date(atualizado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null;
  if (todosCheios) return (
    <span className="block mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-foreground">
      No momento o robô da CallMeBot está <strong>cheio</strong> (a própria CallMeBot avisa que libera vagas em alguns dias). O site confere de 5 em 5 minutos e o número novo aparece aqui assim que houver vaga.
      Enquanto isso, escolha <strong>E-mail</strong> em "Avisar por". Quem já tem a chave continua recebendo normalmente.
      {data && <span className="block text-xs text-muted-foreground mt-1">Última conferência: {data}.</span>}
    </span>
  );
  return (
    <span className="block space-y-2 mt-2">
      {numeros.map((n, i) => (
        <span key={n.numero} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground w-14 shrink-0">{numeros.length > 1 ? `${i + 1}ª opção` : "Número"}</span>
          <strong className="text-foreground whitespace-nowrap">{n.numero}</strong>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={() => copy(n.numero, "Número")}><Copy className="w-3.5 h-3.5 mr-1" aria-hidden />Copiar</Button>
          <Button type="button" size="sm" variant={i === 0 ? "default" : "outline"} className="h-7 px-2" asChild><a href={linkWhatsApp(n.numero)} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-3.5 h-3.5 mr-1" aria-hidden />Abrir no WhatsApp</a></Button>
        </span>
      ))}
      {data && <span className="block text-xs text-muted-foreground">Lista conferida nas páginas da CallMeBot em {data} (conferida de 5 em 5 minutos).</span>}
    </span>
  );
};

export const WhatsAppActions = () => {
  const copy = useCopiar();
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => copy(CMB_MSG, "Mensagem")}><Copy className="w-4 h-4 mr-1" aria-hidden />Copiar mensagem</Button>
    </div>
  );
};

export const WHATSAPP_STEPS: React.ReactNode[] = [
  <>Salve nos contatos do celular o número do robô CallMeBot. Comece pela 1ª opção; se o robô disser que está cheio ou não responder em 2 minutos, use a próxima: <NumerosRobo /></>,
  <>No WhatsApp, envie para esse contato exatamente: <code className="text-foreground break-words">{CMB_MSG}</code> (o botão "Abrir no WhatsApp" já preenche a mensagem).</>,
  <>Em até 2 minutos o robô responde com a sua chave (apikey, só números). Se nenhum número responder, aguarde 24h e envie de novo (limite do CallMeBot). A chave continua valendo mesmo se a CallMeBot trocar o número do robô.</>,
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
        <li>Robô "cheio" ou sem resposta: tente a próxima opção de número da lista acima.</li>
        <li>Número sem DDD ou sem código do país.</li>
        <li>Chave copiada com espaço antes ou depois.</li>
        <li>Mensagem de ativação diferente do texto exato.</li>
        <li>O aviso só chega quando o preço fica igual ou abaixo do preço-alvo, e no máximo 1 vez por dia por alerta.</li>
        <li>Depois de disparar, o alerta fica "Disparado" e para de monitorar até ser reativado.</li>
      </ul></CollapsibleContent>
    </Collapsible>
    <Button className="mt-5 w-full sm:w-auto" onClick={onConfigure}><MessageCircle className="w-4 h-4 mr-1" aria-hidden />Configurar meu WhatsApp</Button>
    <div className="mt-3"><InstalarApp variante="link" /></div>
    </CollapsibleContent>
  </section></Collapsible>
);

export default WhatsAppGuide;
