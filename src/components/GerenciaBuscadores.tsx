// Aba "Preços e links" da /gerencia (Daniel, 29/12/2026): checagem dos buscadores e dos links de compra, dois botões de
// conserto (simples e severo) com as implicações embaixo, e liga/desliga de cada buscador. Tudo por RPC de administrador.
import { useState } from "react";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, SearchCheck, ShieldAlert, Wrench } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { BUSCADORES, type Secao, type Situacao } from "../../supabase/functions/_shared/buscadores";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
interface Checagem { quando: string; problemas: number; buscadores: { id: string; ok: boolean; texto: string; dica?: string }[]; links: { secao: Secao; nome: string; url: string; status: number | null; situacao: Situacao }[] }
interface Dados { desligados: string[]; uso: Record<string, { hoje: number; mes: number; bloqueio: string | null }>; checagem: Checagem | null; consertos: { quando: string; tipo: string; feito: string[] }[] }
const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => { const { data, error } = await db.rpc(fn, args ?? {}); if (error) throw new Error(error.message); return data as T; };
export const useBuscadores = (ativo: boolean) => useQuery({ queryKey: ["admin", "buscadores"], enabled: ativo, queryFn: () => rpc<Dados>("admin_buscadores") });

const SECOES: [Secao, string][] = [["voos", "Passagens"], ["hoteis", "Hotéis"], ["cruzeiros", "Cruzeiros"]];
const APOIO: Record<string, string> = { whatsapp: "WhatsApp (CallMeBot)", email: "E-mail (Brevo)", dolar: "Cotação do dólar" };
const SIT: Record<Situacao, [string, string]> = { quebrado: ["Quebrado", "text-red-700"], sem_resposta: ["Não respondeu", "text-amber-700"], robo: ["Recusa robô, abre para pessoas", "text-muted-foreground"], ok: ["Abre", "text-green-700"] };
const hora = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const Titulo = ({ children }: { children: React.ReactNode }) => <h2 className="text-[15px] font-bold">{children}</h2>;
const Lista = ({ itens }: { itens: string[] }) => <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">{itens.map((x) => <li key={x}>{x}</li>)}</ul>;

export default function GerenciaBuscadores({ q }: { q: UseQueryResult<Dados> }) {
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [feito, setFeito] = useState<string[] | null>(null);
  const d = q.data, c = d?.checagem ?? null;
  const recarregar = () => qc.invalidateQueries({ queryKey: ["admin"] });
  const checar = async () => {
    const { data, error } = await supabase.functions.invoke("gerencia", { body: { acao: "checar" } });
    if (error || data?.error) throw new Error("checagem");
    await recarregar();
    return data as Checagem;
  };
  const rodar = async (nome: string, f: () => Promise<void>) => {
    setOcupado(nome);
    try { await f(); } catch (e) {
      const m = e instanceof Error ? e.message : "";
      toast.error(m.includes("aguarde") ? "Esse conserto acabou de ser feito. Simples: espere 5 minutos. Severo: 1 hora." : m.includes("acesso negado") ? "Acesso negado." : m === "checagem" ? "A checagem não terminou. Tente de novo." : "Não consegui concluir. Tente de novo.");
    }
    setOcupado(null);
  };
  const consertar = (nivel: "simples" | "severo") => rodar(nivel, async () => {
    setFeito(null);
    setFeito((await rpc<{ feito: string[] }>("admin_consertar", { p_nivel: nivel })).feito);
    const r = await checar();
    if (r.problemas) toast.warning(`Conserto feito. Sobrou ${r.problemas} ponto(s): veja as dicas abaixo.`); else toast.success("Conserto feito. Tudo respondendo.");
  });
  const alternar = (id: string, nome: string, ligado: boolean) => rodar(id, async () => {
    await rpc("admin_buscador", { p_id: id, p_ligado: ligado });
    await recarregar();
    toast.success(`${nome} ${ligado ? "ligado" : "desligado"}. Vale a partir da próxima busca.`);
  });
  if (q.isError) return <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">Não consegui carregar os buscadores. <button type="button" className="underline" onClick={() => void q.refetch()}>Tentar de novo</button></p>;
  if (!d) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  const teste = (id: string) => c?.buscadores.find((b) => b.id === id);
  const girar = (n: string, I: typeof Wrench) => (ocupado === n ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <I className="mr-1 h-4 w-4" aria-hidden />);

  return (
    <div className="space-y-5">
      <section className={`space-y-2 rounded-[14px] border p-3.5 ${!c ? "bg-card" : c.problemas ? "border-amber-400 bg-amber-50" : "border-green-500 bg-green-50"}`}>
        <p className="flex items-center gap-2 font-bold">{c && (c.problemas ? <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden /> : <CheckCircle2 className="h-5 w-5 text-green-700" aria-hidden />)}
          {!c ? "Ainda sem checagem" : c.problemas ? `${c.problemas} ponto(s) para olhar` : "Buscadores e links respondendo"}</p>
        <p className="text-xs text-muted-foreground">{c ? `Última checagem ${hora(c.quando)}. ` : ""}Roda sozinha todo dia de manhã e não gasta buscas.</p>
        <Button className="w-full" disabled={!!ocupado} onClick={() => void rodar("checar", async () => { const r = await checar(); toast.success(r.problemas ? `Checagem pronta: ${r.problemas} ponto(s).` : "Checagem pronta: tudo respondendo."); })}>{girar("checar", SearchCheck)}{ocupado === "checar" ? "Checando (até 40 s)…" : "Checar agora"}</Button>
      </section>

      <section className="space-y-2">
        <Titulo>Consertar problemas</Titulo>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-[14px] border bg-card p-3.5">
            <Button variant="outline" className="w-full" disabled={!!ocupado} onClick={() => void consertar("simples")}>{girar("simples", Wrench)}Conserto simples</Button>
            <Lista itens={["Religa rotinas desligadas e hotéis parados por erro.", "Solta fonte bloqueada por excesso de pedidos.", "Verifica os alertas que já estão na vez e manda link quebrado para o fim da lista.", "Implicações: nada é apagado. Pode sair aviso de preço normalmente."]} />
          </div>
          <div className="space-y-2 rounded-[14px] border border-red-300 bg-card p-3.5">
            <Button variant="destructive" className="w-full" disabled={!!ocupado} onClick={() => setConfirmar(true)}>{girar("severo", ShieldAlert)}Conserto severo</Button>
            <Lista itens={["Faz o simples, recria as rotinas e solta todas as fontes bloqueadas.", "Esquece os preços guardados dos alertas ativos e busca tudo de novo.", "Implicações: alertas de todos os usuários ficam sem preço por até algumas horas.", "Apaga as leituras de hotel dos últimos 3 dias (somem do gráfico) e gasta mais da cota grátis do dia.", "Não apaga alertas, viagens nem usuários."]} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Nenhum dos dois resolve chave vencida, cota esgotada ou site da fonte fora do ar. Nesses casos, siga a dica do buscador ou desligue-o.</p>
        {feito && <div role="status" className="rounded-[14px] border bg-muted p-3 text-sm"><p className="font-semibold">O que foi feito</p><Lista itens={feito} /></div>}
      </section>

      <section className="space-y-3">
        <Titulo>Buscadores de preço</Titulo>
        {SECOES.map(([s, nome]) => {
          const l = BUSCADORES.filter((b) => b.secao === s), nenhum = l.every((b) => d.desligados.includes(b.id));
          return (
            <div key={s} className="rounded-[14px] border bg-card">
              <p className="px-3.5 pt-3 text-sm font-bold">{nome}</p>
              {nenhum && <p role="alert" className="mx-3.5 mt-1 text-xs font-semibold text-red-700">Todos desligados: esta seção não recebe preço novo.</p>}
              <ul className="divide-y">{l.map((b) => {
                const on = !d.desligados.includes(b.id), t = teste(b.id), u = b.uso ? d.uso[b.uso] : undefined;
                return (
                  <li key={b.id} className="flex items-start gap-3 px-3.5 py-3">
                    <div className="min-w-0 flex-1 text-xs text-muted-foreground"><p className="text-sm font-semibold text-foreground">{b.nome}</p><p>{b.papel}{u ? ` · ${u.hoje} buscas hoje, ${u.mes} no mês` : ""}</p>
                      {!on ? <p>Desligado. {b.semEle}</p> : <>
                        {t && <p className={`font-semibold ${t.ok ? "text-green-700" : "text-red-700"}`}>{t.ok ? "Funcionando" : "Com problema"}: {t.texto}</p>}
                        {u?.bloqueio && <p className="font-semibold text-amber-700">Pausado pelo app: {u.bloqueio === "monthly_limit" ? "cota do mês no fim" : u.bloqueio === "unauthorized" ? "chave recusada" : "excesso de pedidos, volta amanhã"}</p>}
                        {t?.dica && <p>{t.dica}</p>}</>}</div>
                    <Switch checked={on} disabled={!!ocupado} aria-label={`${on ? "Desligar" : "Ligar"} ${b.nome}`} onCheckedChange={(v) => void alternar(b.id, b.nome, v)} />
                  </li>
                );
              })}</ul>
            </div>
          );
        })}
        {c && <div className="rounded-[14px] border bg-card p-3.5 text-xs"><p className="text-sm font-bold">Apoio</p>{Object.entries(APOIO).map(([id, n]) => { const t = teste(id); return t && <p key={id} className="mt-1"><b>{n}:</b> <span className={t.ok ? "text-green-700" : "text-red-700"}>{t.texto}</span>{t.dica ? `. ${t.dica}` : ""}</p>; })}</div>}
      </section>

      {c && <section className="space-y-2">
        <Titulo>Links de compra</Titulo>
        {SECOES.map(([s, nome]) => {
          const ordem = Object.keys(SIT), l = c.links.filter((x) => x.secao === s).sort((a, b) => ordem.indexOf(a.situacao) - ordem.indexOf(b.situacao)), ruins = l.filter((x) => x.situacao === "quebrado").length;
          return (
            <details key={s} open={ruins > 0} className="rounded-[14px] border bg-card px-3.5"><summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-bold">{nome}<span className={`text-xs ${ruins ? "text-red-700" : "font-normal text-muted-foreground"}`}>{ruins ? `${ruins} quebrado(s)` : `${l.length} sem quebra`}</span></summary>
              <ul className="divide-y pb-2">{l.map((x) => <li key={x.url} className="flex items-center gap-2 py-2 text-xs"><span className="min-w-0 flex-1"><span className="block truncate text-sm">{x.nome}</span><span className={SIT[x.situacao][1]}>{SIT[x.situacao][0]}{x.status && x.situacao !== "ok" ? ` (${x.status})` : ""}</span></span>
                <a href={x.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${x.nome}`} className="flex h-11 w-11 items-center justify-center text-primary"><ExternalLink className="h-4 w-4" aria-hidden /></a></li>)}</ul></details>
          );
        })}
        <p className="text-xs text-muted-foreground">A Booking não entra na checagem porque recusa robôs. Confira tocando no link de um alerta.</p>
      </section>}

      {!!d.consertos.length && <section className="space-y-1"><Titulo>Últimos consertos</Titulo>{d.consertos.map((x) => <p key={x.quando} className="text-xs text-muted-foreground"><b>{hora(x.quando)} · {x.tipo === "conserto_severo" ? "Severo" : "Simples"}:</b> {(x.feito ?? []).join("; ")}</p>)}</section>}

      <AlertDialog open={confirmar} onOpenChange={setConfirmar}><AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Fazer o conserto severo?</AlertDialogTitle><AlertDialogDescription>Os alertas ativos de todos os usuários ficam sem preço até a nova verificação, e as leituras de hotel dos últimos 3 dias são apagadas. Isso não tem volta. Tente o simples antes.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void consertar("severo")}>Fazer conserto severo</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent></AlertDialog>
    </div>
  );
}
