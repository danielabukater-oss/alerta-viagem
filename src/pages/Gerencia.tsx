// Página /gerencia — exclusiva de daniel.abukater@gmail.com (a permissão real é checada no banco).
// Abas: Visão geral (saúde dos 3 sites) · Atualizações (histórico das rotinas) · Erros · Usuários.
// Dados de acompanhamento: função public.admin_monitor (docs/sql/gerencia_monitor.sql).
// Usuários: excluir, bloquear, enviar link de nova senha, bloquear e-mail/telefone. Senhas nunca são visíveis.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Activity, AlertTriangle, Smartphone, Ban, BedDouble, CheckCircle2, Clock, KeyRound, ListChecks, Plane, RefreshCw, Ship, ShieldCheck, Trash2, Unlock, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import HeroSecao from "@/components/HeroSecao";
import { AbasSecao } from "@/components/PriceVisuals";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ACOES_ACESSO, isAdminEmail } from "@/lib/admin";
import { normalizePhone } from "@/lib/phone";
import VigiaSaude from "@/components/VigiaSaude";
import GerenciaApp, { contarPendentes, useErrosApp } from "@/components/GerenciaApp";

// As funções admin_* ainda não estão em src/integrations/supabase/types.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

interface Usuario {
  id: string;
  email: string;
  phone: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed: boolean;
  blocked: boolean;
  flight_alerts_total: number;
  flight_alerts_active: number;
  hotel_alerts_total: number;
  logins_30d: number;
}
interface Acesso { at: string; email: string | null; action: string; ip: string | null }
interface Bloqueio { id: string; kind: "email" | "phone"; value: string; note: string | null; created_at: string }

interface Rotina { job: string; agenda: string; ativo: boolean; ultimo_inicio: string | null; ultimo_fim: string | null; ultimo_status: string | null; ultima_msg: string | null; execucoes_24h: number; falhas_7d: number }
interface Execucao { job: string; status: string; inicio: string; fim: string | null; msg: string | null }
interface Monitor {
  agora: string;
  rotinas: Rotina[];
  execucoes: Execucao[];
  http: { total: number; erros: { quando: string; status: number | null; erro: string | null; resposta: string | null }[] };
  passagens: {
    ativos: number; verificados_2h: number; ultima_verificacao: string | null; avisos_7d: number;
    atrasados: { rota: string; email: string | null; ultima: string | null; serpapi: string | null }[];
    serpapi: { status: string; n: number }[];
    uso_api: { provider: string; day: string; count: number; blocked_until: string | null; block_reason: string | null }[];
    precos_dia: { dia: string; n: number }[];
  };
  hoteis: {
    ativos: number; verificados_2h: number; ultima_verificacao: string | null; atrasados: number; avisos_7d: number; leituras_site_hoje: number;
    com_erro: { hotel: string; email: string | null; erro: string | null; falhas: number; status: string; ultima: string | null }[];
    sem_tripadvisor: string[]; booking_ultima: string | null; booking_status: { status: string; n: number }[];
    precos_dia: { dia: string; fonte: string; n: number }[];
  };
  cruzeiros: {
    ultimo_preco: string | null; precos_7d: number; precos_total: number; saidas_futuras: number; saidas_atualizadas: string | null;
    navios: number; navios_atualizados: string | null; alertas_ativos: number; alertas_sem_preco: number; alertas_conferidos_7d: number;
    ia?: { gemini: number; lovable: number; limite_gemini: number; limite_lovable: number; ultima: string | null; resumo: string | null } | null;
  };
  por_usuario: Record<string, { hotel_ativos: number; cruzeiro_total: number; cruzeiro_ativos: number; hoteis_salvos: number }>;
}

type Saude = "ok" | "atencao" | "erro" | "sem_dados";
const COR_SAUDE: Record<Saude, { cls: string; rotulo: string; Icone: typeof CheckCircle2 }> = {
  ok: { cls: "border-green-500 bg-green-50 text-green-900", rotulo: "Funcionando", Icone: CheckCircle2 },
  atencao: { cls: "border-amber-400 bg-amber-50 text-amber-900", rotulo: "Atenção", Icone: AlertTriangle },
  erro: { cls: "border-red-500 bg-red-50 text-red-900", rotulo: "Com problema", Icone: XCircle },
  sem_dados: { cls: "border-slate-300 bg-slate-50 text-slate-700", rotulo: "Sem registro ainda", Icone: Clock },
};

const NOME_ROTINA: Record<string, { nome: string; site: string; quando: string }> = {
  "check-flight-prices-hourly": { nome: "Preços de passagens", site: "Passagens", quando: "a cada hora (minuto 0)" },
  "check-hotel-prices-hourly": { nome: "Preços de hotéis (Xotelo + site oficial)", site: "Hotéis", quando: "a cada hora (minuto 15)" },
  "pausar-alertas-encerrados": { nome: "Pausar alertas com período encerrado", site: "Passagens", quando: "todo dia às 03:07" },
  "check-cruise-alerts-daily": { nome: "Comparar alvos e avisar", site: "Cruzeiros", quando: "todo dia às 08:41" },
  "atualizar-cruzeiros-semanal": { nome: "Preços com IA (Gemini → Lovable → só o site)", site: "Cruzeiros", quando: "segunda às 06:47" },
  "callmebot": { nome: "Números do robô do WhatsApp", site: "Todos", quando: "a cada 5 minutos" },
};

const dataHora = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";
const minutos = (s: string | null | undefined) => (s ? (Date.now() - Date.parse(s)) / 60000 : Infinity);
const haQuanto = (s: string | null | undefined) => {
  const m = minutos(s);
  if (!Number.isFinite(m)) return "nunca";
  if (m < 1) return "agora";
  if (m < 60) return `há ${Math.round(m)} min`;
  if (m < 48 * 60) return `há ${Math.round(m / 60)} h`;
  return `há ${Math.round(m / 1440)} dias`;
};
// "Sem tarifas" = o hotel não tem quarto à venda naquela data (normal), não é falha do robô.
const ehSemTarifa = (e: string) => /sem tarifas|site oficial não cadastrado|limite de 4 leituras/i.test(e);
const ehTimeout = (e: string | null) => !!e && /timeout/i.test(e);

const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await db.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
};

const erroAmigavel = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (m.includes("acesso negado")) return "Acesso negado.";
  if (m.includes("próprio")) return m.charAt(0).toUpperCase() + m.slice(1) + ".";
  if (m.includes("valor inválido")) return "E-mail ou telefone inválido.";
  if (m.includes("Could not find the function") || m.includes("does not exist")) return "A parte do banco da Gerência ainda não foi instalada.";
  return "Não foi possível concluir. Tente novamente.";
};

type Aba = "geral" | "atualizacoes" | "erros" | "app" | "usuarios";

function CartaoSaude({ titulo, Icone, saude, linhas, motivo }: { titulo: string; Icone: typeof Plane; saude: Saude; linhas: [string, string | number][]; motivo?: string }) {
  const c = COR_SAUDE[saude];
  return (
    <div className={`space-y-2 rounded-xl border-2 p-3 text-sm ${c.cls}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold"><Icone className="h-5 w-5 shrink-0" aria-hidden />{titulo}</p>
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/70 px-2 py-0.5 text-xs font-semibold"><c.Icone className="h-3.5 w-3.5" aria-hidden />{c.rotulo}</span>
      </div>
      {motivo && <p className="text-xs">{motivo}</p>}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
        {linhas.map(([k, v]) => (
          <div key={k} className="contents"><dt className="opacity-80">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}

const Gerencia = () => {
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [aba, setAba] = useState<Aba>("geral");
  const [filtroJob, setFiltroJob] = useState<string>("todas");
  const [soFalhas, setSoFalhas] = useState(false);
  const admin = isAdminEmail(user?.email);

  const monitor = useQuery({ queryKey: ["admin", "monitor"], enabled: admin, refetchInterval: 60000, queryFn: () => rpc<Monitor>("admin_monitor") });
  const usuarios = useQuery({ queryKey: ["admin", "users"], enabled: admin, queryFn: () => rpc<Usuario[]>("admin_list_users") });
  const acessos = useQuery({ queryKey: ["admin", "log"], enabled: admin, queryFn: () => rpc<Acesso[]>("admin_access_log", { p_limit: 100 }) });
  const bloqueios = useQuery({ queryKey: ["admin", "blocked"], enabled: admin, queryFn: () => rpc<Bloqueio[]>("admin_list_blocked") });
  const errosApp = useErrosApp(admin);
  const pendentesApp = contarPendentes(errosApp.data);

  const [tipo, setTipo] = useState<"email" | "phone">("email");
  const [valor, setValor] = useState("");
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const recarregar = () => qc.invalidateQueries({ queryKey: ["admin"] });
  const [rodandoIa, setRodandoIa] = useState(false);

  const executar = async (chave: string, acao: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setOcupado(chave);
    try {
      await acao();
      toast.success(ok);
      recarregar();
      return true;
    } catch (e) {
      toast.error(erroAmigavel(e));
      return false;
    } finally {
      setOcupado(null);
    }
  };

  const excluir = (u: Usuario) => {
    const conf = window.prompt(`Excluir ${u.email} e TODOS os alertas dele? Isso não tem volta.\nDigite EXCLUIR para confirmar.`);
    if (conf?.trim().toUpperCase() !== "EXCLUIR") return;
    executar(`del-${u.id}`, () => rpc("admin_delete_user", { p_user: u.id }), "Usuário excluído");
  };

  const bloquearUsuario = (u: Usuario) => {
    if (!u.blocked && !window.confirm(`Bloquear o login de ${u.email}? Os alertas dele param de ser usados até desbloquear.`)) return;
    executar(`ban-${u.id}`, () => rpc("admin_set_user_blocked", { p_user: u.id, p_blocked: !u.blocked }), u.blocked ? "Usuário desbloqueado" : "Usuário bloqueado");
  };

  const redefinirSenha = (u: Usuario) =>
    executar(
      `pwd-${u.id}`,
      async () => {
        const { error } = await supabase.auth.resetPasswordForEmail(u.email, { redirectTo: `${window.location.origin}/redefinir-senha` });
        if (error) throw error;
      },
      `Link de nova senha enviado para ${u.email}`,
    );

  const adicionarBloqueio = (e: React.FormEvent) => {
    e.preventDefault();
    const v = valor.trim();
    if (tipo === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return toast.error("E-mail inválido.");
    if (tipo === "phone" && !normalizePhone(v)) return toast.error("Telefone inválido. Use DDD + número.");
    executar("block", () => rpc("admin_block_contact", { p_kind: tipo, p_value: tipo === "phone" ? normalizePhone(v) : v, p_note: nota }), "Bloqueio salvo").then((salvou) => {
      if (!salvou) return; // em caso de erro, mantém o que foi digitado
      setValor("");
      setNota("");
    });
  };

  const header = <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />;
  const dialogs = (
    <>
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </>
  );

  if (loading) return <div className="min-h-screen bg-background">{header}</div>;
  if (!admin) {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <main className="mx-auto max-w-3xl px-3 sm:px-4 py-10 text-center text-muted-foreground">
          {user ? "Esta página é restrita." : "Entre com a conta de gerência para continuar."}
        </main>
        {dialogs}
      </div>
    );
  }

  const lista = usuarios.data ?? [];
  const m = monitor.data;
  const porUsuario = m?.por_usuario ?? {};
  const erroGeral = monitor.error ?? usuarios.error ?? acessos.error ?? bloqueios.error;

  // ---- Saúde de cada parte ----
  const rotina = (job: string) => m?.rotinas.find((r) => r.job === job);
  // "failed" = falha; "starting"/"running" = ainda rodando (não é problema).
  const saudeRotina = (r: Rotina | undefined, limiteMin: number): Saude =>
    !r || !r.ultimo_inicio ? "sem_dados" : r.ultimo_status === "failed" ? "erro" : minutos(r.ultimo_inicio) > limiteMin ? "erro" : r.falhas_7d > 0 ? "atencao" : "ok";
  // Rotina de hora em hora que não existe ou nunca rodou é problema, não "sem dados".
  const saudeObrigatoria = (r: Rotina | undefined, limiteMin: number): Saude => (!r || !r.ultimo_inicio ? "erro" : saudeRotina(r, limiteMin));
  const pior = (...s: Saude[]): Saude => (s.includes("erro") ? "erro" : s.includes("atencao") ? "atencao" : s.every((x) => x === "sem_dados") ? "sem_dados" : "ok");

  const rFlight = rotina("check-flight-prices-hourly");
  const rHotel = rotina("check-hotel-prices-hourly");
  const serpBloq = (m?.passagens.uso_api ?? []).find((u) => u.blocked_until && Date.parse(u.blocked_until) > Date.now());
  const saudePassagens = m ? pior(saudeObrigatoria(rFlight, 90), m.passagens.atrasados.length || serpBloq ? "atencao" : "ok") : "sem_dados";
  const errosHotelReais = (m?.hoteis.com_erro ?? []).map((h) => ({ ...h, partes: (h.erro ?? "").split("; ").filter((p) => p && !ehSemTarifa(p)) })).filter((h) => h.partes.length || h.status === "error" || h.falhas > 0);
  const avisosHotel = (m?.hoteis.com_erro ?? []).filter((h) => (h.erro ?? "").split("; ").some(ehSemTarifa));
  const saudeHoteis = m ? pior(saudeObrigatoria(rHotel, 90), m.hoteis.atrasados || errosHotelReais.length || m.hoteis.sem_tripadvisor.length ? "atencao" : "ok") : "sem_dados";
  const saudeCruzeiros: Saude = !m ? "sem_dados" : !m.cruzeiros.ultimo_preco ? "sem_dados" : minutos(m.cruzeiros.ultimo_preco) > 14 * 1440 ? "erro" : minutos(m.cruzeiros.ultimo_preco) > 8 * 1440 ? "atencao" : "ok";
  const httpReais = (m?.http.erros ?? []).filter((e) => !ehTimeout(e.erro));
  const httpTimeouts = (m?.http.erros ?? []).filter((e) => ehTimeout(e.erro));
  const nErros = errosHotelReais.length + httpReais.length + (m?.rotinas.reduce((s, r) => s + r.falhas_7d, 0) ?? 0) + (m?.passagens.atrasados.length ?? 0);

  const execucoes = (m?.execucoes ?? []).filter((e) => (filtroJob === "todas" || e.job === filtroJob) && (!soFalhas || e.status === "failed"));

  return (
    <div className="min-h-screen overflow-x-clip bg-background">
      {header}
      <main className="mx-auto max-w-3xl space-y-4 px-3 pb-10 sm:px-4">
        <div className="pt-1">
          <HeroSecao cor="gerencia" Icone={ShieldCheck} titulo="Gerência" subtitulo="Acompanhe as atualizações dos três sites, os erros e os usuários." numeros={[
            { valor: lista.length, rotulo: "usuários" },
            { valor: m ? m.passagens.ativos + m.hoteis.ativos + m.cruzeiros.alertas_ativos : "—", rotulo: "alertas ativos (3 sites)" },
            { valor: m ? nErros : "—", rotulo: "pontos de atenção" },
          ]} />
        </div>

        <AbasSecao<Aba> rotulo="Seções da gerência" ativa={aba} onChange={setAba} abas={[
          { id: "geral", nome: "Visão geral", Icone: Activity },
          { id: "atualizacoes", nome: "Atualizações", Icone: ListChecks, selo: m?.execucoes.length ?? null, corSelo: "bg-slate-600" },
          { id: "erros", nome: "Erros", Icone: AlertTriangle, selo: m ? nErros : null, corSelo: nErros ? "bg-red-600" : "bg-green-600" },
          { id: "app", nome: "App", Icone: Smartphone, selo: errosApp.data ? pendentesApp : null, corSelo: pendentesApp ? "bg-red-600" : "bg-green-600" },
          { id: "usuarios", nome: "Usuários", Icone: Users, selo: lista.length || null, corSelo: "bg-blue-600" },
        ]} />

        {erroGeral && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">{erroAmigavel(erroGeral)}</p>}

        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{m ? `Dados de ${dataHora(m.agora)} · atualiza sozinho a cada minuto` : monitor.isLoading ? "Carregando…" : ""}</span>
          <Button size="sm" variant="outline" onClick={recarregar} disabled={monitor.isFetching}><RefreshCw className={`mr-1 h-4 w-4 ${monitor.isFetching ? "animate-spin" : ""}`} aria-hidden />Atualizar</Button>
        </div>

        {aba === "geral" && m && (
          <div className="space-y-3">
            <VigiaSaude />
            <CartaoSaude titulo="Passagens" Icone={Plane} saude={saudePassagens}
              motivo={saudePassagens === "erro" ? (!rFlight?.ultimo_inicio ? "A rotina de preços de passagens não existe ou nunca rodou." : "A rotina de preços não roda há mais de 1h30 ou a última execução falhou.") : m.passagens.atrasados.length ? `${m.passagens.atrasados.length} alerta(s) ativo(s) sem verificação há mais de 1 dia.` : serpBloq ? `Google Voos (SerpApi) pausado até ${dataHora(serpBloq.blocked_until)}: ${serpBloq.block_reason ?? ""}` : undefined}
              linhas={[
                ["Última rodada", `${haQuanto(rFlight?.ultimo_inicio)} (${dataHora(rFlight?.ultimo_inicio)})`],
                ["Rodadas nas últimas 24h", rFlight?.execucoes_24h ?? 0],
                ["Alertas ativos", m.passagens.ativos],
                ["Verificados nas últimas 2h", m.passagens.verificados_2h],
                ["Preços gravados (7 dias)", m.passagens.precos_dia.reduce((s, d) => s + d.n, 0)],
                ["Avisos enviados (7 dias)", m.passagens.avisos_7d],
              ]} />
            <CartaoSaude titulo="Hotéis — verificação automática" Icone={BedDouble} saude={saudeHoteis}
              motivo={saudeHoteis === "erro" ? (!rHotel?.ultimo_inicio ? "A rotina de preços de hotéis não existe ou nunca rodou." : "A rotina de hotéis não roda há mais de 1h30 ou a última execução falhou.") : m.hoteis.sem_tripadvisor.length ? `Sem link do TripAdvisor (sem preço automático): ${m.hoteis.sem_tripadvisor.join(", ")}.` : errosHotelReais.length ? `${errosHotelReais.length} alerta(s) com erro — veja a aba Erros.` : undefined}
              linhas={[
                ["Última rodada", `${haQuanto(rHotel?.ultimo_inicio)} (${dataHora(rHotel?.ultimo_inicio)})`],
                ["Rodadas nas últimas 24h", rHotel?.execucoes_24h ?? 0],
                ["Alertas ativos", m.hoteis.ativos],
                ["Verificados nas últimas 2h", m.hoteis.verificados_2h],
                ["Atrasados (+2h)", m.hoteis.atrasados],
                ["Leituras de site oficial hoje", m.hoteis.leituras_site_hoje],
                ["Avisos enviados (7 dias)", m.hoteis.avisos_7d],
              ]} />
            <CartaoSaude titulo="Cruzeiros — preços (semanal)" Icone={Ship} saude={saudeCruzeiros}
              motivo={saudeCruzeiros === "atencao" ? "Sem preço novo há mais de 8 dias: veja a última rodada da IA dos cruzeiros (abaixo)." : saudeCruzeiros === "erro" ? "Sem preço novo há mais de 14 dias." : undefined}
              linhas={[
                ["Último preço gravado", `${haQuanto(m.cruzeiros.ultimo_preco)} (${dataHora(m.cruzeiros.ultimo_preco)})`],
                ["Preços novos (7 dias)", m.cruzeiros.precos_7d],
                ["Saídas futuras", m.cruzeiros.saidas_futuras],
                ["Navios", m.cruzeiros.navios],
                ["Calendário atualizado", dataHora(m.cruzeiros.saidas_atualizadas)],
                ["Alertas ativos / sem preço", `${m.cruzeiros.alertas_ativos} / ${m.cruzeiros.alertas_sem_preco}`],
              ]} />

            <section className="space-y-2 rounded-xl border p-3">
              <h2 className="font-semibold">Rotinas automáticas do servidor</h2>
              <ul className="space-y-2">
                {m.rotinas.map((r) => {
                  const info = NOME_ROTINA[r.job];
                  const s = saudeRotina(r, r.job.includes("hourly") ? 90 : 26 * 60);
                  return (
                    <li key={r.job} className={`rounded-lg border-2 p-2 text-xs ${COR_SAUDE[s].cls}`}>
                      <p className="font-semibold">{info?.nome ?? r.job} <span className="font-normal opacity-80">· {info?.site ?? ""} · {info?.quando ?? r.agenda}{r.ativo ? "" : " · DESLIGADA"}</span></p>
                      <p>Última: {dataHora(r.ultimo_inicio)} ({haQuanto(r.ultimo_inicio)}) · {r.ultimo_status === "succeeded" ? "sucesso" : r.ultimo_status === "failed" ? "falhou" : r.ultimo_status ? "rodando agora" : "ainda não rodou"} · 24h: {r.execucoes_24h} · falhas em 7 dias: {r.falhas_7d}</p>
                    </li>
                  );
                })}
                <li className="rounded-lg border-2 border-slate-300 p-2 text-xs">
                  <p className="font-semibold">IA dos cruzeiros <span className="font-normal opacity-80">· Gemini grátis → IA do Lovable → só o site</span></p>
                  <p>Uso do mês: {m.cruzeiros.ia ? `Gemini ${m.cruzeiros.ia.gemini}/${m.cruzeiros.ia.limite_gemini} · Lovable ${m.cruzeiros.ia.lovable}/${m.cruzeiros.ia.limite_lovable}${m.cruzeiros.ia.ultima ? ` · última rodada ${dataHora(m.cruzeiros.ia.ultima)}: ${m.cruzeiros.ia.resumo ?? ""}` : ""}` : "ainda não rodou"}. O robô de hotéis da Booking foi desligado (06/12/2026): os hotéis usam o link que a pessoa cola.</p>
                  <Button size="sm" variant="outline" className="mt-1 h-7" disabled={rodandoIa} onClick={async () => {
                    setRodandoIa(true);
                    const { data, error } = await supabase.functions.invoke("atualizar-cruzeiros", { body: { forcar: true } });
                    setRodandoIa(false);
                    if (error || data?.error) return toast.error(data?.error ?? "Não foi possível rodar agora (a função já foi publicada?).");
                    toast.success(`Cruzeiros: ${data?.resumo ?? "pronto"}`);
                    recarregar();
                  }}>{rodandoIa ? "Atualizando…" : "Atualizar preços de cruzeiros agora"}</Button>
                </li>
              </ul>
            </section>

            <section className="space-y-2 rounded-xl border p-3">
              <h2 className="font-semibold">Preços gravados por dia (7 dias)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-muted-foreground"><th className="py-1">Dia</th><th>Passagens</th><th>Hotéis (Booking)</th><th>Hotéis (outras)</th></tr></thead>
                  <tbody>
                    {[...new Set([...m.passagens.precos_dia.map((d) => d.dia), ...m.hoteis.precos_dia.map((d) => d.dia)])].sort().reverse().map((dia) => (
                      <tr key={dia} className="border-t">
                        <td className="py-1">{new Date(`${dia}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}</td>
                        <td>{m.passagens.precos_dia.find((d) => d.dia === dia)?.n ?? 0}</td>
                        <td>{m.hoteis.precos_dia.find((d) => d.dia === dia && d.fonte.startsWith("Booking"))?.n ?? 0}</td>
                        <td>{m.hoteis.precos_dia.find((d) => d.dia === dia && !d.fonte.startsWith("Booking"))?.n ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!!m.passagens.uso_api.length && (
                <p className="text-xs text-muted-foreground">Uso de APIs: {m.passagens.uso_api.slice(0, 6).map((u) => `${u.provider} ${new Date(`${u.day}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}: ${u.count}`).join(" · ")}</p>
              )}
            </section>
          </div>
        )}

        {aba === "atualizacoes" && m && (
          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Rotina" className="h-9 rounded-md border bg-background px-2 text-sm" value={filtroJob} onChange={(e) => setFiltroJob(e.target.value)}>
                <option value="todas">Todas as rotinas</option>
                {m.rotinas.map((r) => <option key={r.job} value={r.job}>{NOME_ROTINA[r.job]?.nome ?? r.job}</option>)}
              </select>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" className="h-4 w-4" checked={soFalhas} onChange={(e) => setSoFalhas(e.target.checked)} />Só falhas</label>
            </div>
            <p className="text-xs text-muted-foreground">Últimas {m.execucoes.length} execuções das rotinas do servidor. "Sucesso" = a rotina disparou a verificação; o resultado de cada alerta aparece em Erros e nos cartões da Visão geral.</p>
            <ul className="divide-y rounded-lg border text-sm">
              {execucoes.map((e, i) => {
                const ok = e.status !== "failed";
                const rodando = e.status === "starting" || e.status === "running";
                const dur = e.fim ? Math.max(0, (Date.parse(e.fim) - Date.parse(e.inicio)) / 1000) : null;
                return (
                  <li key={`${e.inicio}-${i}`} className="flex items-start gap-2 px-3 py-2">
                    {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" aria-label="Sucesso" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="Falha" />}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{NOME_ROTINA[e.job]?.nome ?? e.job}</p>
                      <p className="text-xs text-muted-foreground">{dataHora(e.inicio)} · {rodando ? "rodando agora" : ok ? "sucesso" : "falhou"}{dur != null ? ` · ${dur < 1 ? "<1" : dur.toFixed(0)} s` : ""}{!ok && e.msg ? ` · ${e.msg}` : ""}</p>
                    </div>
                  </li>
                );
              })}
              {!execucoes.length && <li className="px-3 py-2 text-xs text-muted-foreground">Nenhuma execução com esse filtro.</li>}
            </ul>
          </section>
        )}

        {aba === "erros" && m && (
          <div className="space-y-4">
            {!nErros && <p className="rounded-lg border-2 border-green-500 bg-green-50 p-3 text-sm text-green-900"><CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden />Nenhum erro agora.</p>}

            {m.rotinas.some((r) => r.falhas_7d) && (
              <section className="space-y-1">
                <h2 className="font-semibold">Rotinas com falha (7 dias)</h2>
                {m.rotinas.filter((r) => r.falhas_7d).map((r) => <p key={r.job} className="rounded border border-red-300 bg-red-50 p-2 text-xs">{NOME_ROTINA[r.job]?.nome ?? r.job}: {r.falhas_7d} falha(s). Última mensagem: {r.ultima_msg ?? "—"}</p>)}
              </section>
            )}

            {!!errosHotelReais.length && (
              <section className="space-y-1">
                <h2 className="font-semibold">Hotéis com erro</h2>
                {errosHotelReais.map((h, i) => (
                  <div key={i} className="rounded border border-red-300 bg-red-50 p-2 text-xs">
                    <p className="font-medium">{h.hotel} <span className="font-normal text-muted-foreground">· {h.email ?? "—"} · {dataHora(h.ultima)}{h.falhas ? ` · ${h.falhas} falha(s) seguidas` : ""}</span></p>
                    <ul className="list-disc pl-4">{h.partes.map((p, j) => <li key={j}>{p}</li>)}</ul>
                  </div>
                ))}
              </section>
            )}

            {!!m.passagens.atrasados.length && (
              <section className="space-y-1">
                <h2 className="font-semibold">Passagens sem verificação há mais de 1 dia</h2>
                {m.passagens.atrasados.map((a, i) => <p key={i} className="rounded border border-amber-300 bg-amber-50 p-2 text-xs">{a.rota} · {a.email ?? "—"} · última: {dataHora(a.ultima)}{a.serpapi ? ` · Google Voos: ${a.serpapi}` : ""}</p>)}
              </section>
            )}

            {!!httpReais.length && (
              <section className="space-y-1">
                <h2 className="font-semibold">Chamadas ao servidor com erro</h2>
                {httpReais.map((e, i) => <p key={i} className="rounded border border-red-300 bg-red-50 p-2 text-xs">{dataHora(e.quando)} · {e.status ?? "sem resposta"} · {e.erro ?? e.resposta ?? ""}</p>)}
              </section>
            )}

            {(!!avisosHotel.length || !!httpTimeouts.length) && (
              <section className="space-y-1">
                <h2 className="font-semibold text-muted-foreground">Avisos (não são falhas)</h2>
                {!!httpTimeouts.length && <p className="rounded border p-2 text-xs">{httpTimeouts.length} vez(es) o banco parou de esperar a resposta das rotinas depois de 5 s (última {dataHora(httpTimeouts[0].quando)}). Normal: a verificação continua rodando e termina — veja "Verificados nas últimas 2h".</p>}
                {avisosHotel.map((h, i) => <p key={i} className="rounded border p-2 text-xs">{h.hotel}: algumas datas sem quarto à venda ou sem site oficial cadastrado.</p>)}
              </section>
            )}
          </div>
        )}

        {aba === "app" && <GerenciaApp dados={errosApp.data} carregando={errosApp.isLoading} erro={errosApp.error} />}

        {aba === "usuarios" && (
          <div className="space-y-6">
            <section className="space-y-2">
              <h2 className="font-semibold">Usuários</h2>
              <p className="text-xs text-muted-foreground">Senhas não ficam visíveis para ninguém (são guardadas embaralhadas). Use "Nova senha" para enviar um link de redefinição.</p>
              {usuarios.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
              {lista.map((u) => {
                const eu = u.id === user?.id;
                const pu = porUsuario[u.id];
                return (
                  <div key={u.id} className={`space-y-2 rounded-lg border p-3 ${u.blocked ? "border-destructive/50 bg-destructive/5" : ""}`}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="break-all font-medium">{u.email}</span>
                      {eu && <span className="rounded bg-primary/10 px-1.5 text-xs text-primary">você</span>}
                      {u.blocked && <span className="rounded bg-destructive/15 px-1.5 text-xs text-destructive">bloqueado</span>}
                      {!u.email_confirmed && <span className="rounded bg-muted px-1.5 text-xs">e-mail não confirmado</span>}
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span>Último acesso: <b className="text-foreground">{dataHora(u.last_sign_in_at)}</b></span>
                      <span>Cadastro: {dataHora(u.created_at)}</span>
                      <span>Entradas (30 dias): {u.logins_30d}</span>
                      <span>Telefone: {u.phone ?? "—"}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-md bg-blue-50 p-1.5 text-blue-900"><Plane className="mx-auto h-4 w-4" aria-hidden /><b>{u.flight_alerts_active}</b> ativos / {u.flight_alerts_total}<span className="block">Passagens</span></div>
                      <div className="rounded-md bg-amber-50 p-1.5 text-amber-900"><BedDouble className="mx-auto h-4 w-4" aria-hidden /><b>{pu?.hotel_ativos ?? "—"}</b> ativos / {u.hotel_alerts_total}<span className="block">Hotéis ({pu?.hoteis_salvos ?? 0} salvos)</span></div>
                      <div className="rounded-md bg-teal-50 p-1.5 text-teal-900"><Ship className="mx-auto h-4 w-4" aria-hidden /><b>{pu?.cruzeiro_ativos ?? "—"}</b> ativos / {pu?.cruzeiro_total ?? "—"}<span className="block">Cruzeiros</span></div>
                    </div>
                    {!eu && (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => redefinirSenha(u)}><KeyRound className="mr-1 h-4 w-4" aria-hidden />Nova senha</Button>
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => bloquearUsuario(u)}>
                          {u.blocked ? <><Unlock className="mr-1 h-4 w-4" aria-hidden />Desbloquear</> : <><Ban className="mr-1 h-4 w-4" aria-hidden />Bloquear</>}
                        </Button>
                        <Button size="sm" variant="destructive" disabled={!!ocupado} onClick={() => excluir(u)}><Trash2 className="mr-1 h-4 w-4" aria-hidden />Excluir</Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            <section className="space-y-2">
              <h2 className="font-semibold">Bloquear e-mail ou telefone de cadastro</h2>
              <p className="text-xs text-muted-foreground">Impede novo cadastro com o e-mail e o uso do telefone no perfil. Quem já usa esse contato tem o login bloqueado.</p>
              <form onSubmit={adicionarBloqueio} className="flex flex-col gap-2 sm:flex-row">
                <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as "email" | "phone")} className="h-10 rounded-md border bg-background px-2 text-sm">
                  <option value="email">E-mail</option>
                  <option value="phone">Telefone</option>
                </select>
                <Input aria-label="E-mail ou telefone" placeholder={tipo === "email" ? "nome@exemplo.com" : "(11) 91234-5678"} value={valor} onChange={(e) => setValor(e.target.value)} />
                <Input aria-label="Motivo (opcional)" placeholder="Motivo (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
                <Button type="submit" disabled={!!ocupado || !valor.trim()}><Ban className="mr-1 h-4 w-4" aria-hidden />Bloquear</Button>
              </form>
              {(bloqueios.data ?? []).map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="break-all"><span className="text-muted-foreground">{b.kind === "email" ? "E-mail" : "Telefone"}:</span> {b.kind === "phone" ? `+${b.value}` : b.value}</div>
                    <div className="text-xs text-muted-foreground">{dataHora(b.created_at)}{b.note ? ` · ${b.note}` : ""}</div>
                  </div>
                  <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => executar(`unb-${b.id}`, () => rpc("admin_unblock_contact", { p_id: b.id }), "Bloqueio removido")}>Remover</Button>
                </div>
              ))}
              {bloqueios.data?.length === 0 && <p className="text-xs text-muted-foreground">Nenhum contato bloqueado.</p>}
            </section>

            <section className="space-y-2">
              <h2 className="font-semibold">Acessos recentes</h2>
              {acessos.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
              <ul className="divide-y rounded-lg border text-sm">
                {(acessos.data ?? []).map((a, i) => (
                  <li key={`${a.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
                    <span className="break-all">{a.email ?? "—"}</span>
                    <span className="text-xs text-muted-foreground">{ACOES_ACESSO[a.action] ?? a.action} · {dataHora(a.at)}</span>
                  </li>
                ))}
                {acessos.data?.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">Sem registros.</li>}
              </ul>
            </section>
          </div>
        )}
      </main>
      {dialogs}
    </div>
  );
};

export default Gerencia;
