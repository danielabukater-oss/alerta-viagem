// Aba "App" da /gerencia: versões (publicada × a sua), atualização obrigatória remota, erros vindos dos
// celulares/navegadores (agrupados) e relatos das pessoas. Tudo via RPCs admin (docs/sql/app_erros.sql).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bug, CheckCircle2, RefreshCw, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { BUILD_ATUAL, versaoPublicada, type ControleApp } from "@/lib/versao";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await db.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
};
const dataHora = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
/** "20261206-1805" (UTC) → "06/12 15:05" no horário de Brasília. */
export const lerBuild = (b: string | null | undefined) => {
  const m = b?.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/);
  if (!m) return b ?? "—";
  return dataHora(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z`);
};

interface Grupo {
  tipo: string; mensagem: string; n: number; pessoas: number; primeira: string; ultima: string;
  versoes: (string | null)[] | null; paginas: (string | null)[] | null; resolvido: boolean;
  exemplo: { detalhe: string | null; aparelho: string | null; instalado: boolean | null; pagina: string | null } | null;
}
interface Relato { id: number; quando: string; email: string | null; mensagem: string; pagina: string | null; versao: string | null; aparelho: string | null; instalado: boolean | null; resolvido: boolean }
interface Dados { grupos: Grupo[]; relatos: Relato[]; controle: ControleApp | null }

const TIPO: Record<string, string> = { erro: "Erro de código", promessa: "Erro em segundo plano", tela: "Tela quebrou", rede: "Falha de rede" };

export function contarPendentes(d: Dados | undefined): number {
  if (!d) return 0;
  return d.grupos.filter((g) => !g.resolvido).length + d.relatos.filter((r) => !r.resolvido).length;
}

export function useErrosApp(ativo: boolean) {
  return useQuery({ queryKey: ["admin", "app"], enabled: ativo, refetchInterval: 120000, queryFn: () => rpc<Dados>("admin_app_erros", { p_dias: 14 }) });
}

const GerenciaApp = ({ dados, carregando, erro }: { dados: Dados | undefined; carregando: boolean; erro: unknown }) => {
  const qc = useQueryClient();
  const publicada = useQuery({ queryKey: ["admin", "versao"], queryFn: versaoPublicada, refetchInterval: 120000 });
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [verResolvidos, setVerResolvidos] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: ["admin", "app"] });

  const controle = dados?.controle ?? null;
  const exigida = controle?.build_minimo ?? null;
  const alvo = publicada.data ?? null;

  const salvarControle = async (minimo: string | null, mensagem: string) => {
    setOcupado(true);
    try {
      await rpc("admin_app_controle", { p_build_minimo: minimo ?? "", p_mensagem: mensagem });
      toast.success(minimo ? "Pronto: quem estiver com versão anterior vai ser obrigado a atualizar." : "Atualização obrigatória desligada.");
      recarregar();
    } catch (e) { toast.error(e instanceof Error && /acesso negado/.test(e.message) ? "Acesso negado." : "Não foi possível salvar (a parte do banco do App foi instalada?)."); }
    setOcupado(false);
  };
  const resolver = async (args: Record<string, unknown>) => {
    try { await rpc("admin_resolver_erro", args); recarregar(); } catch { toast.error("Não foi possível marcar."); }
  };

  const grupos = (dados?.grupos ?? []).filter((g) => verResolvidos || !g.resolvido);
  const relatos = (dados?.relatos ?? []).filter((r) => verResolvidos || !r.resolvido);

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border p-3">
        <h2 className="flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4" aria-hidden />Versões e atualização remota</h2>
        <ul className="space-y-1 text-sm">
          <li>Versão publicada agora: <b>{alvo ? lerBuild(alvo) : "—"}</b> <span className="text-xs text-muted-foreground">({alvo ?? "sem /version.json — publique o site"})</span></li>
          <li>Versão aberta neste aparelho: <b>{lerBuild(BUILD_ATUAL)}</b></li>
          <li>Atualização obrigatória: {exigida ? <b className="text-amber-800">ligada — mínimo {lerBuild(exigida)}</b> : <b>desligada</b>}{controle?.mensagem ? ` · “${controle.mensagem}”` : ""}</li>
        </ul>
        <p className="text-xs text-muted-foreground">
          Toda publicação (automática a cada envio ao GitHub) vira uma versão nova: quem estiver com o app aberto vê “Nova versão do app disponível — Atualizar”.
          Para corrigir um erro grave, publique e depois use o botão abaixo: quem estiver com versão anterior só continua depois de atualizar.
        </p>
        <Input aria-label="Mensagem do aviso" placeholder="Mensagem do aviso (opcional), ex.: Corrigimos o erro ao salvar alerta de hotel." value={msg} maxLength={300} onChange={(e) => setMsg(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={ocupado || !alvo} onClick={() => void salvarControle(alvo, msg)}>
            <RefreshCw className="mr-1 h-4 w-4" aria-hidden />Obrigar todos a atualizar para {alvo ? lerBuild(alvo) : "a versão publicada"}
          </Button>
          {exigida && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void salvarControle(null, "")}>Desligar obrigatoriedade</Button>}
        </div>
      </section>

      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Bug className="h-4 w-4" aria-hidden />Erros e problemas relatados (14 dias)</h2>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={verResolvidos} onChange={(e) => setVerResolvidos(e.target.checked)} />mostrar resolvidos</label>
      </div>
      {!!erro && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível ler os erros do app (a parte do banco foi instalada?).</p>}
      {carregando && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {dados && !grupos.length && !relatos.length && (
        <p className="rounded-lg border-2 border-green-500 bg-green-50 p-3 text-sm text-green-900"><CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden />Nenhum erro do app pendente.</p>
      )}

      {!!relatos.length && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">Relatos das pessoas</h3>
          {relatos.map((r) => (
            <div key={r.id} className={`rounded border p-2 text-xs ${r.resolvido ? "opacity-60" : "border-amber-300 bg-amber-50"}`}>
              <p className="whitespace-pre-wrap text-sm">{r.mensagem}</p>
              <p className="text-muted-foreground">{dataHora(r.quando)} · {r.email ?? "sem login"} · {r.pagina ?? "—"} · versão {lerBuild(r.versao)} · {r.aparelho ?? "—"}{r.instalado ? " · app instalado" : ""}</p>
              <button type="button" className="mt-1 underline" onClick={() => void resolver({ p_tipo: "relato", p_mensagem: r.mensagem, p_id: r.id, p_resolvido: !r.resolvido })}>{r.resolvido ? "Reabrir" : "Marcar como resolvido"}</button>
            </div>
          ))}
        </section>
      )}

      {!!grupos.length && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">Erros automáticos (agrupados)</h3>
          {grupos.map((g, i) => (
            <details key={i} className={`rounded border p-2 text-xs ${g.resolvido ? "opacity-60" : "border-red-300 bg-red-50"}`}>
              <summary className="cursor-pointer">
                <b>{TIPO[g.tipo] ?? g.tipo}</b>: {g.mensagem}
                <span className="text-muted-foreground"> · {g.n}× · {g.pessoas} pessoa(s) · último {dataHora(g.ultima)}</span>
              </summary>
              <div className="mt-1 space-y-1">
                <p>Páginas: {(g.paginas ?? []).filter(Boolean).join(", ") || "—"} · Versões: {(g.versoes ?? []).filter(Boolean).map(lerBuild).join(", ") || "—"} · Primeiro: {dataHora(g.primeira)}</p>
                {g.exemplo && <p>Exemplo: {g.exemplo.aparelho ?? "—"}{g.exemplo.instalado ? " · app instalado" : ""}</p>}
                {g.exemplo?.detalhe && <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-background p-2 text-[10px]">{g.exemplo.detalhe}</pre>}
                <button type="button" className="underline" onClick={() => void resolver({ p_tipo: g.tipo, p_mensagem: g.mensagem, p_resolvido: !g.resolvido })}>{g.resolvido ? "Reabrir" : "Marcar como resolvido"}</button>
              </div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
};

export default GerenciaApp;
