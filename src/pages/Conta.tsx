// Conta (Daniel, 23/12/2026): página própria com os dados, preferências, aplicativo e a Ajuda (como funciona, dicas,
// WhatsApp). Funciona também para quem ainda não entrou (preferências, app e ajuda).
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LogIn, LogOut, ShieldCheck, User, Users } from "lucide-react";
import Ajuda from "@/components/Ajuda";
import { BotaoAtualizarVersao, RelatarProblema } from "@/components/AppRemoto";
import AuthDialog from "@/components/AuthDialog";
import BotaoMoeda from "@/components/BotaoMoeda";
import Familias from "@/components/Familias";
import { AbasSecao } from "@/components/PriceVisuals";
import InstalarApp from "@/components/InstalarApp";
import { DadosConta } from "@/components/ProfileDialog";
import { CMB_MSG, NumerosRobo } from "@/components/WhatsAppGuide";
import SiteHeader from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { isAdminEmail } from "@/lib/admin";
import { useCambio } from "@/lib/cambio";
import { BUILD_ATUAL } from "@/lib/versao";

const Bloco = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="space-y-2"><h2 className="text-[15px] font-bold">{titulo}</h2><div className="space-y-3 rounded-[14px] border bg-card p-3.5">{children}</div></section>
);

export default function Conta() {
  useCambio();
  const { user, loading, signOut } = useAuth();
  const { hash } = useLocation();
  const navigate = useNavigate();
  // Duas abas dentro da Conta: Meus dados e Famílias (/conta#familias). Daniel, 29/12/2026.
  const aba = hash === "#familias" ? "familias" : "dados";
  const [entrar, setEntrar] = useState(false);
  // /conta#whatsapp abre direto o item da Ajuda.
  useEffect(() => {
    const el = hash ? document.getElementById(hash.slice(1)) : null;
    if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView({ block: "start" }); }
  }, [hash]);
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader onLogin={() => setEntrar(true)} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 pb-10 pt-1">
        <AbasSecao<"dados" | "familias"> rotulo="Seções da conta" ativa={aba} onChange={(v) => navigate(v === "familias" ? "/conta#familias" : "/conta", { replace: true })}
          abas={[{ id: "dados", nome: "Meus dados", Icone: User }, { id: "familias", nome: "Famílias", Icone: Users }]} />
        {aba === "familias" ? <Familias onEntrar={() => setEntrar(true)} /> : <>
        {user ? (
          <Bloco titulo="Seus dados">
            <p className="break-all text-sm font-semibold">{user.email}</p>
            <DadosConta />
          </Bloco>
        ) : !loading && (
          <Bloco titulo="Sua conta">
            <p className="text-sm text-muted-foreground">Entre ou crie uma conta grátis para salvar alertas e receber os avisos.</p>
            <Button className="w-full" onClick={() => setEntrar(true)}><LogIn className="mr-1 h-4 w-4" aria-hidden />Entrar ou criar conta</Button>
          </Bloco>
        )}
        <Bloco titulo="Número para ativar o WhatsApp">
          <div className="text-sm text-muted-foreground">
            <p>Mande <strong className="text-foreground">{CMB_MSG}</strong> para o robô CallMeBot. Ele responde com a chave para colar em Seus dados.</p>
            <NumerosRobo />
          </div>
          <Link to="/conta#whatsapp" className="inline-flex min-h-10 items-center text-sm font-semibold text-primary underline">Ver o passo a passo</Link>
        </Bloco>
        <Ajuda />
        <Bloco titulo="Preferências"><BotaoMoeda /></Bloco>
        <Bloco titulo="Aplicativo">
          <InstalarApp variante="link" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Versão {BUILD_ATUAL}</span><BotaoAtualizarVersao /></div>
          <RelatarProblema compacto />
        </Bloco>
        {user && isAdminEmail(user.email) && <Button asChild variant="outline" className="w-full"><Link to="/gerencia"><ShieldCheck className="mr-1 h-4 w-4" aria-hidden />Gerência</Link></Button>}
        {user && <Button variant="outline" className="w-full text-destructive hover:text-destructive" onClick={() => void signOut()}><LogOut className="mr-1 h-4 w-4" aria-hidden />Sair da conta</Button>}
        </>}
      </main>
      <AuthDialog open={entrar && !user} onOpenChange={setEntrar} />
    </div>
  );
}
