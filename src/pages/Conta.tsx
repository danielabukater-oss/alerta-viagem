// Conta (Daniel, 23/12/2026): página própria com os dados, preferências, aplicativo e a Ajuda (como funciona, dicas,
// WhatsApp). Funciona também para quem ainda não entrou (preferências, app e ajuda).
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, LogIn, LogOut, ShieldCheck, SlidersHorizontal, User } from "lucide-react";
import Ajuda from "@/components/Ajuda";
import { BotaoAtualizarVersao, RelatarProblema } from "@/components/AppRemoto";
import AuthDialog from "@/components/AuthDialog";
import BotaoMoeda from "@/components/BotaoMoeda";
import { AbasSecao } from "@/components/PriceVisuals";
import MeusPadroes from "@/components/MeusPadroes";
import Notificacoes from "@/components/Notificacoes";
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
  // Abas da Conta: Meus dados, Meus padrões (/conta#padroes) e Notificações (/conta#notificacoes).
  const aba = hash === "#padroes" || hash === "#familias" ? "padroes" : hash === "#notificacoes" ? "avisos" : "dados";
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
        <AbasSecao<"dados" | "padroes" | "avisos"> empilhar rotulo="Seções da conta" ativa={aba} onChange={(v) => navigate(v === "padroes" ? "/conta#padroes" : v === "avisos" ? "/conta#notificacoes" : "/conta", { replace: true })}
          abas={[{ id: "dados", nome: "Meus dados", Icone: User }, { id: "padroes", nome: "Meus padrões", Icone: SlidersHorizontal }, { id: "avisos", nome: "Notificações", Icone: Bell }]} />
        {aba === "padroes" ? <MeusPadroes onEntrar={() => setEntrar(true)} /> : aba === "avisos" ? <Notificacoes onEntrar={() => setEntrar(true)} /> : <>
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
