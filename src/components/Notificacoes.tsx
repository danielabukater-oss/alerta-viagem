// Conta › Notificações (Daniel, 31/12/2026): aviso na tela do celular quando o preço bate no alvo, no Android e no iPhone.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, LogIn, Send, Smartphone, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import InstalarApp from "@/components/InstalarApp";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import { tipoAparelho } from "@/lib/app";
import { desligarNotificacoes, inscricaoAtual, lerAparelhos, lerSituacao, ligarNotificacoes, tirarAparelho } from "@/lib/notificacoes";
import { useSalvarPerfil } from "@/lib/salvarPerfil";

const SECOES = [{ id: "passagens", nome: "Passagens" }, { id: "hoteis", nome: "Hotéis" }, { id: "cruzeiros", nome: "Cruzeiros" }];
const Bloco = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="space-y-2"><h2 className="text-[15px] font-bold">{titulo}</h2><div className="space-y-3 rounded-[14px] border bg-card p-3.5">{children}</div></section>
);
const Linha = ({ id, nome, sub, ligado, travado, onChange }: { id: string; nome: string; sub?: string; ligado: boolean; travado?: boolean; onChange: (v: boolean) => void }) => (
  <div className="flex min-h-11 items-center justify-between gap-3">
    <label htmlFor={id} className="min-w-0 flex-1 text-sm font-semibold">{nome}{sub && <span className="block text-xs font-normal text-muted-foreground">{sub}</span>}</label>
    <Switch id={id} checked={ligado} disabled={travado} onCheckedChange={onChange} />
  </div>
);

export default function Notificacoes({ onEntrar }: { onEntrar: () => void }) {
  const { user, loading } = useAuth(), qc = useQueryClient();
  const { data: perfil } = useProfile(), salvar = useSalvarPerfil();
  const [situacao, setSituacao] = useState(lerSituacao), [ocupado, setOcupado] = useState(false);
  const aparelhos = useQuery({
    queryKey: ["push-aparelhos", user?.id], enabled: !!user,
    queryFn: async () => { const [lista, s] = await Promise.all([lerAparelhos(), inscricaoAtual()]); return { lista, meu: s ? lista.find((a) => a.endpoint === s.endpoint)?.id ?? null : null }; },
  });
  if (!user) return loading ? null : <div className="space-y-3"><p className="text-sm text-muted-foreground">Receba um aviso na tela do celular quando o preço bater no seu alvo.</p><Button className="w-full" onClick={onEntrar}><LogIn className="mr-1 h-4 w-4" aria-hidden />Entrar para ligar</Button></div>;

  const lista = aparelhos.data?.lista ?? [], ligado = !!aparelhos.data?.meu;
  const secoes = perfil?.push_secoes ?? SECOES.map((s) => s.id);
  const iphone = tipoAparelho() === "iphone";
  const fazer = async (f: () => Promise<void>) => {
    setOcupado(true);
    try { await f(); } catch (e) { toast.error(e instanceof Error && e.message ? e.message : "Não deu certo. Tente de novo."); }
    await qc.invalidateQueries({ queryKey: ["push-aparelhos"] });
    setSituacao(lerSituacao()); setOcupado(false);
  };
  const testar = async () => {
    const { data, error } = await supabase.functions.invoke("notificacoes", { body: { acao: "teste" } });
    if (error || !data?.ok) throw new Error(data?.erro ?? "Não consegui enviar o teste. Tente de novo.");
    toast.success("Teste enviado. Deve chegar em alguns segundos.");
  };
  const alternar = (v: boolean) => fazer(async () => {
    if (!v) { await desligarNotificacoes(); return void toast.success("Notificações desligadas neste aparelho."); }
    if (await ligarNotificacoes(user.id)) await testar();
    else toast.error("Permissão não concedida. Sem ela o aviso não aparece na tela.");
  });

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">Quando o preço bater no seu alvo, o aviso aparece na tela do celular, mesmo com o app fechado.</p>
      <Bloco titulo="Neste aparelho">
        {situacao === "instalar" ? <>
          <p className="text-sm">No iPhone, o aviso só funciona no app instalado na Tela de Início (iOS 16.4 ou mais novo). Instale, abra pelo ícone e volte aqui.</p>
          <InstalarApp variante="link" />
        </> : situacao === "sem-suporte" ? <p className="text-sm">{iphone ? "Este iPhone precisa do iOS 16.4 ou mais novo. Atualize em Ajustes › Geral › Atualização de Software." : "Este navegador não recebe notificações. Abra no Chrome do celular."}</p>
        : situacao === "bloqueada" ? <p className="text-sm">As notificações estão bloqueadas neste aparelho. {iphone ? "Libere em Ajustes › Notificações › Alerta Viagem" : "Libere nas configurações do celular, em Apps › Alerta Viagem (ou Chrome) › Notificações"}, feche e abra o app.</p>
        : <>
          <Linha id="nt-aqui" nome="Receber notificações" sub={ligado ? "Ligado" : "Desligado"} ligado={ligado} travado={ocupado || aparelhos.isLoading} onChange={(v) => void alternar(v)} />
          {aparelhos.isError && <p className="text-xs text-destructive">Não consegui ler seus aparelhos agora.</p>}
          {ligado && <Button variant="outline" className="w-full" disabled={ocupado} onClick={() => void fazer(testar)}>{ocupado ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-1 h-4 w-4" aria-hidden />}Enviar teste</Button>}
        </>}
      </Bloco>
      <Bloco titulo="Avisar sobre">
        {SECOES.map((s) => <Linha key={s.id} id={`nt-${s.id}`} nome={s.nome} ligado={secoes.includes(s.id)} travado={!perfil}
          onChange={(v) => void salvar({ push_secoes: SECOES.map((x) => x.id).filter((x) => x === s.id ? v : secoes.includes(x)) })} />)}
      </Bloco>
      {lista.length > 0 && <Bloco titulo="Aparelhos ligados">
        {lista.map((a) => (
          <div key={a.id} className="flex min-h-11 items-center gap-2 text-sm">
            <Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{a.aparelho}{a.id === aparelhos.data?.meu && <span className="text-muted-foreground"> (este)</span>}</span>
            <Button variant="ghost" size="icon" className="h-11 w-11" disabled={ocupado} aria-label={`Tirar ${a.aparelho}`} onClick={() => void fazer(() => a.id === aparelhos.data?.meu ? desligarNotificacoes() : tirarAparelho(a.id))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
          </div>
        ))}
      </Bloco>}
      <p className="text-xs text-muted-foreground">O e-mail e o WhatsApp continuam funcionando. Para mudar, abra <Link to="/conta#padroes" className="font-semibold text-primary underline">Meus padrões</Link>.</p>
    </div>
  );
}
