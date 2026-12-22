import { ehFalhaServidor } from "@/lib/authErros";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { DICA_EMAIL, ehLimite, segundosEspera, useEspera } from "@/lib/esperaEmail";
import { endereco } from "@/lib/endereco";

const ResetPassword = () => {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();
  const { toast } = useToast();
  const { session, loading: carregando } = useAuth();
  const [email, setEmail] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const { resta, esperar } = useEspera();
  // Sem sessão de recuperação = link vencido, já usado ou aberto em outro navegador: pede outro link aqui mesmo.
  const semLink = !carregando && !session;

  const reenviar = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setAviso("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Digite o e-mail da sua conta.");
    setEnviando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: endereco("redefinir-senha") });
    setEnviando(false);
    if (error) {
      if (ehLimite(error.message)) { const s = segundosEspera(error.message) ?? 60; esperar(s); return setError(`O servidor só aceita um novo pedido daqui a ${s} segundos. O botão libera sozinho.`); }
      return setError("Não foi possível enviar agora. Tente de novo em instantes.");
    }
    esperar(60);
    setAviso(`Link enviado para ${email.trim()}. ${DICA_EMAIL}`);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (password.length < 6) return setError("A senha deve ter pelo menos 6 caracteres.");
    if (password !== confirm) return setError("As senhas não coincidem.");
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error && ehFalhaServidor(error.message, (error as { status?: number }).status)) return setError("O servidor do site não respondeu agora. Tente de novo em alguns minutos; o link continua valendo por um tempo.");
    if (error) return setError(error.message.toLowerCase().includes("different from the old") ? "A nova senha precisa ser diferente da anterior." : error.message.toLowerCase().includes("weak") || error.message.toLowerCase().includes("pwned") ? "Essa senha é fraca ou já vazou em outro site. Escolha outra." : "Link vencido ou já usado. Peça um novo link logo abaixo.");
    toast({ title: "Senha alterada com sucesso!" });
    nav("/");
  };

  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-soft">
        <CardHeader>
          <CardTitle>Redefinir senha</CardTitle>
          <CardDescription>Escolha uma nova senha para sua conta.</CardDescription>
        </CardHeader>
        <CardContent>
          {semLink ? (
            <form onSubmit={reenviar} className="space-y-4">
              <p className="text-sm text-muted-foreground">Este link venceu, já foi usado ou foi aberto em outro navegador. Peça um novo link: ele chega por e-mail em instantes.</p>
              <div className="space-y-2">
                <Label htmlFor="reset-email">E-mail da conta</Label>
                <Input id="reset-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" />
              </div>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              {aviso && <p className="text-sm text-green-800" role="status">{aviso}</p>}
              <Button type="submit" className="w-full" disabled={enviando || resta > 0}>{enviando ? "Enviando..." : resta > 0 ? `Pedir outro link (${resta}s)` : "Enviar novo link"}</Button>
            </form>
          ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-pass">Nova senha</Label>
              <Input id="new-pass" name="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-pass">Confirmar senha</Label>
              <Input id="confirm-pass" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>{loading ? "Salvando..." : "Salvar nova senha"}</Button>
          </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
};

export default ResetPassword;
