import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { registrarErro } from "@/lib/erros";
import { caminho } from "@/lib/endereco";
import { esquecerAoSair } from "@/lib/notificacoes";

// Marca quando a própria pessoa clicou em "Sair", para diferenciar de login perdido sozinho.
let saidaPedida = false;

type AuthCtx = { user: User | null; session: Session | null; loading: boolean; signOut: () => Promise<void> };
const Ctx = createContext<AuthCtx>({ user: null, session: null, loading: true, signOut: async () => {} });

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let tinhaLogin = false;
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      // Login que sumiu sem a pessoa clicar em Sair (chave de acesso recusada pelo servidor): registra para a Gerência.
      if (e === "SIGNED_OUT" && tinhaLogin && !saidaPedida) {
        void registrarErro("rede", "Login perdido sem clicar em Sair (sessão recusada ao renovar)", navigator.onLine ? "online" : "offline");
      }
      if (e === "SIGNED_OUT") saidaPedida = false;
      tinhaLogin = !!s;
      setSession(s);
      // Link de "esqueci minha senha": se o servidor devolver para outra página (ex.: a inicial), leva para a tela de nova senha.
      if (e === "PASSWORD_RECOVERY" && window.location.pathname.replace(/\/$/, "") !== caminho("redefinir-senha")) {
        window.history.replaceState(null, "", caminho("redefinir-senha"));
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
    });
    supabase.auth.getSession()
      .then(({ data }) => { tinhaLogin = !!data.session; setSession(data.session); })
      .catch(() => { /* sem internet ou servidor fora: segue deslogado nesta abertura, sem apagar nada */ })
      .finally(() => setLoading(false));
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <Ctx.Provider
      value={{ session, user: session?.user ?? null, loading, signOut: async () => { await esquecerAoSair(); saidaPedida = true; await supabase.auth.signOut(); } }}
    >
      {children}
    </Ctx.Provider>
  );
};

export const useAuth = () => useContext(Ctx);
