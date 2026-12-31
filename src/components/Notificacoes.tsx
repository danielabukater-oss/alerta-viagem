// Conta › Notificações (Daniel, 31/12/2026): aviso na tela do celular quando o preço bate no alvo, no Android e no iPhone.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BedDouble, BellOff, BellRing, Loader2, LogIn, Plane, Send, Ship, Smartphone, Trash2, type LucideIcon } from "lucide-react";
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
import { caminho } from "@/lib/endereco";
import { EXEMPLOS, montarAviso, type Secao } from "../../supabase/functions/_shared/avisoPuro";

const SECOES: { id: Secao; nome: string; Icone: LucideIcon }[] = [{ id: "passagens", nome: "Passagens", Icone: Plane }, { id: "hoteis", nome: "Hotéis", Icone: BedDouble }, { id: "cruzeiros", nome: "Cruzeiros", Icone: Ship }];
const Bloco = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="space-y-2"><h2 className="text-[15px] font-bold">{titulo}</h2><div className="space-y-3 rounded-[14px] border bg-card p-3.5">{children}</div></section>
);
const Linha = ({ id, secao, nome, Icone, ligado, travado, onChange }: { id: string; secao: Secao; nome: string; Icone: LucideIcon; ligado: boolean; travado?: boolean; onChange: (v: boolean) => void }) => (
  <div data-secao={secao} className="flex min-h-11 items-center gap-3">
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ligado ? "bg-suave text-primary" : "bg-muted text-muted-foreground"}`}><Icone className="h-5 w-5" aria-hidden /></span>
    <label htmlFor={id} className="min-w-0 flex-1 text-sm font-semibold">{nome}</label>
    <Switch id={id} checked={ligado} disabled={travado} onCheckedChange={onChange} />
  </div>
);

/** Prévia do aviso como ele chega. O iPhone mostra só texto e o ícone do app; o Android, também o cartão colorido. */
function Previa({ secao, iphone }: { secao: Secao; iphone: boolean }) {
  const a = montarAviso(EXEMPLOS[secao]), { Icone } = SECOES.find((s) => s.id === secao)!;
  return (
    <div data-secao={secao} className="rounded-[22px] bg-gradient-to-b from-slate-700 to-slate-900 p-3 pt-4" aria-label="Exemplo de aviso">
      <p className="mb-3 text-center text-4xl font-light tabular-nums text-white/90" aria-hidden>9:41</p>
      <div className="overflow-hidden rounded-[18px] bg-white text-slate-900 shadow-lg">
        <div className="flex gap-2.5 p-3">
          <img src={caminho(iphone ? "icon-192.png" : `aviso-${secao}.png`)} alt="" className={`h-10 w-10 shrink-0 ${iphone ? "rounded-[10px]" : "rounded-full"}`} />
          <div className="min-w-0 flex-1">
            <p className="flex justify-between gap-2 text-[11px] text-slate-500"><span>Alerta Viagem</span><span>agora</span></p>
            <p className="truncate text-sm font-bold">{a.titulo}</p>
            <p className="whitespace-pre-line text-[13px] leading-snug text-slate-700">{a.corpo}</p>
          </div>
        </div>
        {!iphone && <>
          <div className="relative overflow-hidden bg-primary p-4 text-white">
            <Icone className="absolute -right-3 top-2 h-32 w-32 opacity-15" aria-hidden />
            <p className="truncate text-sm font-semibold">{a.cartao.lugar}</p>
            <p className="text-4xl font-extrabold leading-tight">{a.cartao.preco}</p>
            <p className="text-xs">{a.cartao.unidade}</p>
            <p className="mt-2 inline-block rounded-full bg-green-200 px-3 py-1 text-xs font-bold text-green-900">{a.cartao.selo}</p>
          </div>
          <div className="flex gap-6 px-4 py-3 text-[13px] font-semibold text-primary" aria-hidden><span>Ver oferta</span><span>Abrir alerta</span></div>
        </>}
      </div>
    </div>
  );
}

export default function Notificacoes({ onEntrar }: { onEntrar: () => void }) {
  const { user, loading } = useAuth(), qc = useQueryClient();
  const { data: perfil } = useProfile(), salvar = useSalvarPerfil();
  const [situacao, setSituacao] = useState(lerSituacao), [ocupado, setOcupado] = useState(false), [previa, setPrevia] = useState<Secao>("passagens");
  const aparelhos = useQuery({
    queryKey: ["push-aparelhos", user?.id], enabled: !!user,
    queryFn: async () => { const [lista, s] = await Promise.all([lerAparelhos(), inscricaoAtual()]); return { lista, meu: s ? lista.find((a) => a.endpoint === s.endpoint)?.id ?? null : null }; },
  });
  if (!user) return loading ? null : <div className="space-y-3"><p className="text-sm text-muted-foreground">Receba um aviso na tela do celular quando o preço bater no seu alvo.</p><Button className="w-full" onClick={onEntrar}><LogIn className="mr-1 h-4 w-4" aria-hidden />Entrar para ligar</Button></div>;

  const lista = aparelhos.data?.lista ?? [], ligado = !!aparelhos.data?.meu;
  const secoes = (perfil?.push_secoes ?? SECOES.map((s) => s.id)) as Secao[];
  const iphone = tipoAparelho() === "iphone";
  const fazer = async (f: () => Promise<void>) => {
    setOcupado(true);
    try { await f(); } catch (e) { toast.error(e instanceof Error && e.message ? e.message : "Não deu certo. Tente de novo."); }
    await qc.invalidateQueries({ queryKey: ["push-aparelhos"] });
    setSituacao(lerSituacao()); setOcupado(false);
  };
  const testar = async () => {
    const { data, error } = await supabase.functions.invoke("notificacoes", { body: { acao: "teste", secao: previa } });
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
      {situacao !== "pronto" && <Bloco titulo="Neste aparelho">
        {situacao === "instalar" ? <>
          <p className="text-sm">No iPhone, o aviso só funciona no app instalado na Tela de Início (iOS 16.4 ou mais novo). Instale, abra pelo ícone e volte aqui.</p>
          <InstalarApp variante="link" />
        </> : situacao === "sem-suporte" ? <p className="text-sm">{iphone ? "Este iPhone precisa do iOS 16.4 ou mais novo. Atualize em Ajustes › Geral › Atualização de Software." : "Este navegador não recebe notificações. Abra no Chrome do celular."}</p>
        : situacao === "bloqueada" ? <p className="text-sm">As notificações estão bloqueadas neste aparelho. {iphone ? "Libere em Ajustes › Notificações › Alerta Viagem" : "Libere nas configurações do celular, em Apps › Alerta Viagem (ou Chrome) › Notificações"}, feche e abra o app.</p>
        : null}
      </Bloco>}
      {situacao === "pronto" && <section className={`rounded-[18px] p-4 ${ligado ? "bg-primary text-primary-foreground" : "border bg-card"}`}>
        <div className="flex items-center gap-3">
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${ligado ? "bg-white/20" : "bg-muted text-muted-foreground"}`}>{ligado ? <BellRing className="h-6 w-6" aria-hidden /> : <BellOff className="h-6 w-6" aria-hidden />}</span>
          <label htmlFor="nt-aqui" className="min-w-0 flex-1"><span className="block text-base font-bold">{ligado ? "Avisos ligados" : "Avisos desligados"}</span><span className={`block text-xs ${ligado ? "" : "text-muted-foreground"}`}>{ligado ? "Você recebe mesmo com o app fechado." : "Ligue para receber neste aparelho."}</span></label>
          {ocupado ? <Loader2 className="h-6 w-6 animate-spin" aria-label="Aguarde" /> : <Switch id="nt-aqui" className="data-[state=checked]:bg-green-500" checked={ligado} disabled={aparelhos.isLoading} onCheckedChange={(v) => void alternar(v)} />}
        </div>
        {aparelhos.isError && <p className="mt-2 text-xs text-destructive">Não consegui ler seus aparelhos agora.</p>}
      </section>}
      <section className="space-y-2">
        <h2 className="text-[15px] font-bold">Como o aviso chega</h2>
        <Previa secao={previa} iphone={iphone} />
        <div className="grid grid-cols-3 gap-2">
          {SECOES.map(({ id, nome, Icone }) => <button key={id} type="button" data-secao={id} aria-pressed={previa === id} onClick={() => setPrevia(id)}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-[13px] font-semibold ${previa === id ? "border-primary bg-primary text-primary-foreground" : "bg-card text-primary"}`}><Icone className="h-4 w-4" aria-hidden />{nome}</button>)}
        </div>
        {ligado && <Button variant="outline" className="h-11 w-full" disabled={ocupado} onClick={() => void fazer(testar)}><Send className="mr-1 h-4 w-4" aria-hidden />Enviar este exemplo para o celular</Button>}
      </section>
      <Bloco titulo="Avisar sobre">
        {SECOES.map((s) => <Linha key={s.id} id={`nt-${s.id}`} secao={s.id} nome={s.nome} Icone={s.Icone} ligado={secoes.includes(s.id)} travado={!perfil}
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
