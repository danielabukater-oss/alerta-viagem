import { useState } from "react";
import { DICA_EMAIL, ehLimite, segundosEspera, useEspera } from "@/lib/esperaEmail";
import { endereco } from "@/lib/endereco";
import { ehFalhaServidor } from "@/lib/authErros";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { Mail } from "lucide-react";

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

const friendly = (msg: string, status?: number) => {
  const m = (msg || "").toLowerCase();
  // Antes do teste de servidor fora do ar: e-mail bloqueado na Gerência chega como erro 500.
  if (m.includes("database error saving new user") || m.includes("cadastro bloqueado")) return "Cadastro não permitido para este e-mail.";
  if (ehFalhaServidor(msg, status)) return "O servidor do site não respondeu agora (não é sua senha). Seus dados e alertas continuam salvos — tente de novo em alguns minutos.";
  if (m.includes("invalid login")) return "E-mail ou senha incorretos.";
  if (m.includes("not confirmed")) return "Seu e-mail ainda não foi confirmado. Abra o link que enviamos.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Este e-mail já tem conta. Use a aba Entrar.";
  if (m.includes("at least 6") || m.includes("should be at least")) return "A senha deve ter pelo menos 6 caracteres.";
  if (m.includes("weak") || m.includes("pwned") || m.includes("leaked")) return "Essa senha é fraca ou já vazou em outro site. Escolha outra.";
  if (m.includes("different from the old")) return "A nova senha precisa ser diferente da anterior.";
  if (m.includes("rate")) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (m.includes("banned")) return "Este acesso está bloqueado.";
  return "Não foi possível concluir. Tente novamente em instantes.";
};

type Mode = "form" | "magic" | "forgot";

const AuthDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) => {
  const [tab, setTab] = useState("login");
  const [mode, setMode] = useState<Mode>("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { resta, esperar } = useEspera();

  const reset = () => { setError(""); setInfo(""); setMode("form"); setPassword(""); };

  const validate = (needPass: boolean) => {
    if (!emailOk(email)) { setError("Informe um e-mail válido."); return false; }
    if (needPass && password.length < 6) { setError("A senha deve ter pelo menos 6 caracteres."); return false; }
    return true;
  };

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (!validate(true)) return;
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setLoading(false);
    if (error) return setError(friendly(error.message, (error as { status?: number }).status));
    onOpenChange(false); reset();
  };

  const signup = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (!validate(true)) return;
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password, options: { emailRedirectTo: endereco() },
    });
    setLoading(false);
    if (error) return setError(friendly(error.message, (error as { status?: number }).status));
    if (data.session) { onOpenChange(false); reset(); return; }
    // Com confirmação de e-mail ligada, e-mail já cadastrado volta sem erro e sem identidades.
    if (data.user && (data.user.identities ?? []).length === 0) return setError("Este e-mail já tem conta. Use a aba Entrar ou \"Esqueci minha senha\".");
    setInfo(`Conta criada! Enviamos um link de confirmação para ${email.trim()}.`);
  };

  const magic = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (!validate(false)) return;
    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: endereco() } });
    setLoading(false);
    if (error) return setError(friendly(error.message, (error as { status?: number }).status));
    setInfo(`Enviamos um link de acesso para ${email.trim()}.`);
  };

  const forgot = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (!validate(false)) return;
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: endereco("redefinir-senha") });
    setLoading(false);
    if (error) {
      // Limite do servidor: mostra quanto falta e libera o botão sozinho (não trava a tela).
      if (ehLimite(error.message)) { const s = segundosEspera(error.message) ?? 60; esperar(s); return setError(`O servidor só aceita um novo pedido daqui a ${s} segundos. O botão libera sozinho.`); }
      return setError(friendly(error.message, (error as { status?: number }).status));
    }
    esperar(60);
    setInfo(`Enviamos um link para redefinir a senha para ${email.trim()}. ${DICA_EMAIL}`);
  };

  const emailField = (id: string) => (
    <div className="space-y-2">
      <Label htmlFor={id}>E-mail</Label>
      <Input id={id} name="email" type="email" autoComplete="username" placeholder="seu@email.com"
        value={email} onChange={(e) => setEmail(e.target.value)} />
    </div>
  );
  const passField = (id: string, ac: string) => (
    <div className="space-y-2">
      <Label htmlFor={id}>Senha</Label>
      <Input id={id} name="password" type="password" autoComplete={ac} placeholder="Mínimo 6 caracteres"
        value={password} onChange={(e) => setPassword(e.target.value)} />
    </div>
  );
  const err = error && <p className="text-sm text-destructive" role="alert">{error}</p>;

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === "magic" ? "Entrar com link mágico" : mode === "forgot" ? "Esqueci minha senha" : "Sua conta"}</DialogTitle>
          <DialogDescription>Cada pessoa vê apenas os próprios alertas.</DialogDescription>
        </DialogHeader>

        {info ? (
          <div className="text-center py-4 space-y-2" role="status">
            <Mail className="w-10 h-10 mx-auto text-primary" aria-hidden />
            <p className="font-semibold">Verifique sua caixa de entrada</p>
            <p className="text-sm text-muted-foreground">{info}</p>
            {mode === "forgot" && <Button variant="outline" size="sm" disabled={loading || resta > 0} onClick={(e) => { setInfo(""); void forgot(e as unknown as React.FormEvent); }}>{resta > 0 ? `Reenviar link (${resta}s)` : "Reenviar link"}</Button>}
            <Button variant="link" onClick={reset}>Voltar</Button>
          </div>
        ) : mode !== "form" ? (
          <form onSubmit={mode === "magic" ? magic : forgot} className="space-y-4">
            {emailField("aux-email")}
            {err}
            <Button type="submit" className="w-full" disabled={loading || resta > 0}>
              {loading ? "Enviando..." : resta > 0 ? `Aguarde ${resta}s` : mode === "magic" ? "Enviar link de acesso" : "Enviar link de redefinição"}
            </Button>
            <Button type="button" variant="link" className="w-full" onClick={reset}>Voltar</Button>
          </form>
        ) : (
          <Tabs value={tab} onValueChange={(v) => { setTab(v); setError(""); }}>
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="login">Entrar</TabsTrigger>
              <TabsTrigger value="signup">Criar conta</TabsTrigger>
            </TabsList>
            <TabsContent value="login">
              <form onSubmit={login} className="space-y-4 pt-2">
                {emailField("login-email")}
                {passField("login-password", "current-password")}
                {err}
                <Button type="submit" className="w-full" disabled={loading}>{loading ? "Entrando..." : "Entrar"}</Button>
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setError(""); setMode("forgot"); }}>Esqueci minha senha</button>
                  <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setError(""); setMode("magic"); }}>Entrar com link mágico</button>
                </div>
              </form>
            </TabsContent>
            <TabsContent value="signup">
              <form onSubmit={signup} className="space-y-4 pt-2">
                {emailField("signup-email")}
                {passField("signup-password", "new-password")}
                {err}
                <Button type="submit" className="w-full" disabled={loading}>{loading ? "Criando..." : "Criar conta"}</Button>
              </form>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AuthDialog;
