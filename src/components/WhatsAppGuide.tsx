import { Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

import { CMB_MSG, linkWhatsApp, useNumerosRobo } from "@/lib/callmebot";

export { CMB_MSG };

const useCopiar = () => {
  const { toast } = useToast();
  return async (v: string, label: string) => {
    try { await navigator.clipboard.writeText(v); toast({ title: `${label} copiado` }); }
    catch { toast({ title: "Não foi possível copiar", description: v }); }
  };
};

/** Números do robô com vaga (até 3), conferidos pelo servidor de 5 em 5 minutos nas páginas da CallMeBot. */
export const NumerosRobo = () => {
  const copy = useCopiar();
  const { numeros, atualizado_em, todosCheios, tentar } = useNumerosRobo();
  const data = atualizado_em ? new Date(atualizado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null;
  if (todosCheios) return (
    <span className="mt-2 block space-y-2 rounded-[10px] border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
      <span className="block text-xs font-semibold">Último número divulgado pela CallMeBot</span>
      <strong className="block whitespace-nowrap text-lg text-foreground">{tentar}</strong>
      <span className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="bg-green-700 hover:bg-green-800" asChild><a href={linkWhatsApp(tentar)} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden />Mandar mensagem</a></Button>
        <Button type="button" size="sm" variant="outline" onClick={() => copy(tentar, "Número")}><Copy className="mr-1 h-4 w-4" aria-hidden />Copiar número</Button>
      </span>
      <span className="block text-xs">A CallMeBot avisa que o robô está <strong>cheio</strong> agora, então ele pode não responder. Se não responder em 2 minutos, use <strong>E-mail</strong> por enquanto e tente outro dia. O site confere de 5 em 5 minutos e troca este número assim que abrir vaga{data ? ` (última conferência: ${data})` : ""}.</span>
    </span>
  );
  return (
    <span className="block space-y-2 mt-2">
      {numeros.map((n, i) => (
        <span key={n.numero} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground w-14 shrink-0">{numeros.length > 1 ? `${i + 1}ª opção` : "Número"}</span>
          <strong className="text-foreground whitespace-nowrap">{n.numero}</strong>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={() => copy(n.numero, "Número")}><Copy className="w-3.5 h-3.5 mr-1" aria-hidden />Copiar</Button>
          <Button type="button" size="sm" variant={i === 0 ? "default" : "outline"} className="h-7 px-2" asChild><a href={linkWhatsApp(n.numero)} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-3.5 h-3.5 mr-1" aria-hidden />Mandar mensagem</a></Button>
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
  <>Salve nos contatos do celular o número do robô CallMeBot: <NumerosRobo /></>,
  <>No WhatsApp, envie para esse contato exatamente: <code className="text-foreground break-words">{CMB_MSG}</code> (o botão verde já abre a conversa com a mensagem pronta).</>,
  <>Em até 2 minutos o robô responde com a sua chave (apikey, só números). Se nenhum número responder, aguarde 24h e envie de novo (limite do CallMeBot). A chave continua valendo mesmo se a CallMeBot trocar o número do robô.</>,
  <>No site, abra <strong className="text-foreground">Conta</strong> e toque em <strong className="text-foreground">Editar meus dados</strong>, informe o celular com DDD e cole a chave em <strong className="text-foreground">Chave CallMeBot</strong>; em <strong className="text-foreground">Canal padrão</strong> escolha WhatsApp ou Ambos e salve.</>,
  <>Toque em <strong className="text-foreground">Enviar mensagem de teste</strong> para confirmar que chega.</>,
  <>Ao criar cada alerta, em <strong className="text-foreground">Avisar por</strong> escolha WhatsApp ou Ambos.</>,
];

/** Passo a passo completo, dentro da Ajuda (página Conta). */
export default function WhatsAppPassos() {
  return (
    <div className="space-y-4">
      <ol className="space-y-4">
        {WHATSAPP_STEPS.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
            <div className="min-w-0 space-y-2 pt-1 text-sm text-muted-foreground"><p>{s}</p>{i === 1 && <WhatsAppActions />}</div>
          </li>
        ))}
      </ol>
      <div className="rounded-[10px] bg-muted p-3 text-sm">
        <h4 className="font-semibold">Problemas comuns</h4>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Robô cheio ou sem resposta: use E-mail por enquanto e tente outro dia.</li>
          <li>Número sem DDD ou sem código do país.</li>
          <li>Chave copiada com espaço antes ou depois.</li>
          <li>Mensagem de ativação diferente do texto exato.</li>
          <li>O aviso só chega quando o preço fica igual ou abaixo do preço-alvo, e no máximo 1 vez por dia por alerta.</li>
          <li>Depois de avisar, o alerta fica "No alvo" e para de monitorar até ser reativado.</li>
        </ul>
      </div>
    </div>
  );
}
