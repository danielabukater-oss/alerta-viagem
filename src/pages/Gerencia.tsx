// Página /gerencia — exclusiva de daniel.abukater@gmail.com.
// Mostra usuários, acessos e alertas; permite excluir, bloquear, enviar redefinição de senha
// e bloquear e-mail/telefone de cadastro. Senhas não podem ser vistas: o login guarda só um hash.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, KeyRound, ShieldCheck, Trash2, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ACOES_ACESSO, isAdminEmail } from "@/lib/admin";
import { normalizePhone } from "@/lib/phone";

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

const dataHora = (s: string | null) =>
  s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";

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

const Gerencia = () => {
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const admin = isAdminEmail(user?.email);

  const usuarios = useQuery({ queryKey: ["admin", "users"], enabled: admin, queryFn: () => rpc<Usuario[]>("admin_list_users") });
  const acessos = useQuery({ queryKey: ["admin", "log"], enabled: admin, queryFn: () => rpc<Acesso[]>("admin_access_log", { p_limit: 100 }) });
  const bloqueios = useQuery({ queryKey: ["admin", "blocked"], enabled: admin, queryFn: () => rpc<Bloqueio[]>("admin_list_blocked") });

  const [tipo, setTipo] = useState<"email" | "phone">("email");
  const [valor, setValor] = useState("");
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const recarregar = () => qc.invalidateQueries({ queryKey: ["admin"] });

  const executar = async (chave: string, acao: () => Promise<unknown>, ok: string) => {
    setOcupado(chave);
    try {
      await acao();
      toast.success(ok);
      recarregar();
    } catch (e) {
      toast.error(erroAmigavel(e));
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
    executar("block", () => rpc("admin_block_contact", { p_kind: tipo, p_value: tipo === "phone" ? normalizePhone(v) : v, p_note: nota }), "Bloqueio salvo").then(() => {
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
  const totalAtivos = lista.reduce((s, u) => s + u.flight_alerts_active, 0);
  const totalAlertas = lista.reduce((s, u) => s + u.flight_alerts_total + u.hotel_alerts_total, 0);
  const erroGeral = usuarios.error ?? acessos.error ?? bloqueios.error;

  return (
    <div className="min-h-screen bg-background">
      {header}
      <main className="mx-auto max-w-3xl px-3 sm:px-4 pb-10 space-y-6">
        <h1 className="flex items-center gap-2 text-xl font-bold"><ShieldCheck className="w-5 h-5 text-primary" aria-hidden />Gerência</h1>

        {erroGeral && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">{erroAmigavel(erroGeral)}</p>}

        <section className="grid grid-cols-3 gap-2 text-center">
          {[["Usuários", lista.length], ["Alertas", totalAlertas], ["Passagens ativas", totalAtivos]].map(([t, n]) => (
            <div key={t as string} className="rounded-lg border p-3">
              <div className="text-2xl font-bold">{n}</div>
              <div className="text-xs text-muted-foreground">{t}</div>
            </div>
          ))}
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">Usuários</h2>
          <p className="text-xs text-muted-foreground">Senhas não ficam visíveis para ninguém (são guardadas embaralhadas). Use "Nova senha" para enviar um link de redefinição.</p>
          {usuarios.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {lista.map((u) => {
            const eu = u.id === user?.id;
            return (
              <div key={u.id} className={`rounded-lg border p-3 space-y-2 ${u.blocked ? "border-destructive/50 bg-destructive/5" : ""}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium break-all">{u.email}</span>
                  {eu && <span className="rounded bg-primary/10 px-1.5 text-xs text-primary">você</span>}
                  {u.blocked && <span className="rounded bg-destructive/15 px-1.5 text-xs text-destructive">bloqueado</span>}
                  {!u.email_confirmed && <span className="rounded bg-muted px-1.5 text-xs">e-mail não confirmado</span>}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span>Último acesso: <b className="text-foreground">{dataHora(u.last_sign_in_at)}</b></span>
                  <span>Cadastro: {dataHora(u.created_at)}</span>
                  <span>Entradas (30 dias): {u.logins_30d}</span>
                  <span>Telefone: {u.phone ?? "—"}</span>
                  <span>Passagens: {u.flight_alerts_active} ativos / {u.flight_alerts_total}</span>
                  <span>Hotéis: {u.hotel_alerts_total}</span>
                </div>
                {!eu && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => redefinirSenha(u)}><KeyRound className="w-4 h-4 mr-1" aria-hidden />Nova senha</Button>
                    <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => bloquearUsuario(u)}>
                      {u.blocked ? <><Unlock className="w-4 h-4 mr-1" aria-hidden />Desbloquear</> : <><Ban className="w-4 h-4 mr-1" aria-hidden />Bloquear</>}
                    </Button>
                    <Button size="sm" variant="destructive" disabled={!!ocupado} onClick={() => excluir(u)}><Trash2 className="w-4 h-4 mr-1" aria-hidden />Excluir</Button>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">Bloquear e-mail ou telefone de cadastro</h2>
          <p className="text-xs text-muted-foreground">Impede novo cadastro com o e-mail e o uso do telefone no perfil. Quem já usa esse contato tem o login bloqueado.</p>
          <form onSubmit={adicionarBloqueio} className="flex flex-col sm:flex-row gap-2">
            <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as "email" | "phone")} className="h-10 rounded-md border bg-background px-2 text-sm">
              <option value="email">E-mail</option>
              <option value="phone">Telefone</option>
            </select>
            <Input aria-label="E-mail ou telefone" placeholder={tipo === "email" ? "nome@exemplo.com" : "(11) 91234-5678"} value={valor} onChange={(e) => setValor(e.target.value)} />
            <Input aria-label="Motivo (opcional)" placeholder="Motivo (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
            <Button type="submit" disabled={!!ocupado || !valor.trim()}><Ban className="w-4 h-4 mr-1" aria-hidden />Bloquear</Button>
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
      </main>
      {dialogs}
    </div>
  );
};

export default Gerencia;
