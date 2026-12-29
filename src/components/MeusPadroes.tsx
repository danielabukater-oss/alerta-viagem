// Conta › Meus padrões (Daniel, 29/12/2026): cadastra uma vez e todo alerta novo já vem preenchido. Quem viaja, como receber
// os alertas e a gerência dos grupos de viagem. Cada escolha salva sozinha; no alerta dá para mudar só naquele.
import { useState } from "react";
import { LogIn } from "lucide-react";
import { toast } from "sonner";
import CanalAviso from "@/components/CanalAviso";
import Familias from "@/components/Familias";
import GruposViagem from "@/components/GruposViagem";
import PlaceInput from "@/components/PlaceInput";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useProfile, type Profile } from "@/hooks/useProfile";
import { useSalvarPerfil } from "@/lib/salvarPerfil";

const Bloco = ({ titulo, sub, children }: { titulo: string; sub: string; children: React.ReactNode }) => (
  <section className="space-y-2"><div><h2 className="text-[15px] font-bold">{titulo}</h2><p className="text-xs text-muted-foreground">{sub}</p></div>{children}</section>
);

function ComoReceber() {
  const { data: p } = useProfile(), salvar = useSalvarPerfil();
  const [origem, setOrigem] = useState<string | null>(null); // texto em edição; nulo = o que está salvo
  const mudar = async (c: Partial<Profile>) => { if (await salvar(c)) toast.success("Padrão salvo."); };
  const texto = origem ?? p?.origin_text ?? "";
  return (
    <div className="space-y-3 rounded-[14px] border bg-card p-3.5">
      <div className="grid grid-cols-2 gap-2">
        <CanalAviso id="mp-canal" semPadrao valor={p?.notify_channel ?? "email"} onChange={(v) => {
          if (v !== "email" && !(p?.whatsapp_phone && p?.callmebot_apikey)) return void toast.error("Antes, cadastre o celular e a chave do WhatsApp em Meus dados.");
          void mudar({ notify_channel: v });
        }} />
        <div className="space-y-1"><label htmlFor="mp-freq" className="text-xs font-semibold text-muted-foreground">Verificar</label>
          <select id="mp-freq" className="h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm" value={p?.alert_frequency ?? "24h"} onChange={(e) => void mudar({ alert_frequency: e.target.value })}>
            <option value="24h">1 vez por dia</option><option value="12h">A cada 12 horas</option><option value="6h">A cada 6 horas</option>
          </select></div>
      </div>
      <div className="space-y-1"><label htmlFor="mp-origem" className="text-xs font-semibold text-muted-foreground">Saio de (passagens)</label>
        <PlaceInput id="mp-origem" placeholder="Ex.: São Paulo ou VCP" text={texto} escolhido={origem === null && !!p?.origin_code || !texto} onText={setOrigem}
          onPick={(l, nome) => { if (l && l.code !== p?.origin_code) void salvar({ origin_code: l.code, origin_text: nome.slice(0, 120) }).then((ok) => { if (ok) { setOrigem(null); toast.success("Padrão salvo."); } }); else if (l) setOrigem(null); }} />
        {p?.origin_code && <button type="button" className="py-1 text-xs font-semibold text-primary underline" onClick={() => { setOrigem(null); void mudar({ origin_code: null, origin_text: null }); }}>Limpar origem</button>}</div>
    </div>
  );
}

export default function MeusPadroes({ onEntrar }: { onEntrar: () => void }) {
  const { user, loading } = useAuth();
  if (!user) return loading ? null : <div className="space-y-3"><p className="text-sm text-muted-foreground">Cadastre uma vez e todo alerta novo já vem preenchido.</p><Button className="w-full" onClick={onEntrar}><LogIn className="mr-1 h-4 w-4" aria-hidden />Entrar para cadastrar</Button></div>;
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">Todo alerta novo já vem preenchido com estes dados. Em cada alerta você pode mudar sem alterar o padrão.</p>
      <Bloco titulo="Quem viaja" sub="A família marcada como padrão entra sozinha nas buscas."><Familias /></Bloco>
      <Bloco titulo="Como receber os alertas" sub="Salva sozinho ao escolher."><ComoReceber /></Bloco>
      <Bloco titulo="Grupos de viagem" sub="A mesma lista em Passagens, Hotéis e Cruzeiros: o que muda aqui muda lá, e vice-versa."><GruposViagem /></Bloco>
    </div>
  );
}
