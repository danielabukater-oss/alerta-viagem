import { useState } from "react";
import { List, Plus, Tag } from "lucide-react";
import HeroSecao from "@/components/HeroSecao";
import AlertForm from "@/components/AlertForm";
import ConviteApp from "@/components/ConviteApp";
import AlertsPanel, { useFlightAlerts } from "@/components/AlertsPanel";
import FlightBestOffers from "@/components/FlightBestOffers";
import { AbasSecao, paradoPorOutroMotivo, situacaoPreco } from "@/components/PriceVisuals";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import SiteHeader from "@/components/SiteHeader";
import { useAuth } from "@/hooks/useAuth";
import { fmtExibir, useCambio } from "@/lib/cambio";
import { valorParaAlvoVoo } from "@/lib/alvo";
import { BotaoAtualizarVersao } from "@/components/AppRemoto";

const Index = () => {
  useCambio(); // re-desenha os preços ao trocar R$/US$ no topo
  const { user, loading } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  // Nova estrutura (igual nas 3 seções): Ofertas · Novo alerta · Meus alertas. Abre em Ofertas;
  // quem não entrou na conta abre em Novo alerta (Ofertas e Meus alertas pedem login).
  const [escolhida, setAba] = useState<"buscar" | "alertas" | "ofertas" | null>(() => {
    try { return (sessionStorage.getItem("passagens-aba") as "buscar" | "alertas" | "ofertas" | null) || null; } catch { return null; }
  });
  const aba = escolhida ?? (!loading && !user ? "buscar" : "ofertas");
  const irPara = (v: "buscar" | "alertas" | "ofertas") => {
    setAba(v);
    try { sessionStorage.setItem("passagens-aba", v); } catch { /* ignora */ }
  };
  const { data } = useFlightAlerts();
  const alertas = data?.alerts ?? [];
  const atingidos = alertas.filter((a) => situacaoPreco(valorParaAlvoVoo(a, a.last_price), Number(a.target_price), paradoPorOutroMotivo(a)) === "atingido").length;
  const alertasAtivos = alertas.filter((a) => a.status === "active");
  const precosAtivos = alertas.filter((a) => !paradoPorOutroMotivo(a)).map((a) => (a.last_price == null ? null : Number(a.last_price))).filter((v): v is number => v != null);
  const menorPreco = precosAtivos.length ? Math.min(...precosAtivos) : null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SiteHeader onLogin={() => setAuthOpen(true)} />

      <main className="mx-auto w-full px-4 pb-8 max-w-3xl flex-1 min-w-0">
        <div className="mb-3 space-y-3">
          <ConviteApp />
          <AbasSecao rotulo="Seções de passagens" ativa={aba} onChange={irPara} abas={[
            { id: "ofertas", nome: "Ofertas", Icone: Tag },
            { id: "buscar", nome: "Novo alerta", Icone: Plus },
            { id: "alertas", nome: "Meus alertas", Icone: List, seloDestaque: atingidos },
          ]} />
          {user ? aba === "ofertas" && <HeroSecao numeros={[
            { valor: alertasAtivos.length, rotulo: "alertas ativos" },
            { valor: atingidos, rotulo: "no alvo", cor: "ok" },
            { valor: menorPreco != null ? fmtExibir(menorPreco, "BRL") : "—", rotulo: "menor preço", cor: "secao" },
          ]} /> : !loading && <p className="text-sm text-muted-foreground">Crie alertas grátis e receba aviso por e-mail ou WhatsApp quando a passagem baixar.</p>}
        </div>

        {aba === "buscar" && <div className="mb-10 grid min-w-0 gap-6">
          <AlertForm onRequireLogin={() => setAuthOpen(true)} onOpenProfile={() => setProfileOpen(true)} />
        </div>}

        {aba === "alertas" && (user ? <AlertsPanel onOpenProfile={() => setProfileOpen(true)} /> : (
          <div className="rounded-[14px] border bg-card p-6 text-center text-sm">Para ver seus alertas, <button type="button" className="text-primary underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.</div>
        ))}
        {aba === "ofertas" && (user ? <FlightBestOffers onCriarAlerta={() => irPara("buscar")} /> : (
          <div className="rounded-[14px] border bg-card p-6 text-center text-sm">Para ver as melhores ofertas dos seus alertas, <button type="button" className="text-primary underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.</div>
        ))}
      </main>

      <footer className="border-t border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
        Preços de referência obtidos de fontes públicas; o valor final pode variar no site da companhia.
        <div className="mt-2"><BotaoAtualizarVersao compacto /></div>
      </footer>

      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
};

export default Index;
