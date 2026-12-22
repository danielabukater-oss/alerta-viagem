import { useState } from "react";
import { Plane, Lightbulb, CalendarX, Briefcase, BellRing, ChevronDown, Plus, Bell, Tag } from "lucide-react";
import HeroSecao from "@/components/HeroSecao";
import AlertForm from "@/components/AlertForm";
import AlertsPanel, { useFlightAlerts } from "@/components/AlertsPanel";
import FlightBestOffers, { contarOfertas } from "@/components/FlightBestOffers";
import { AbasSecao, paradoPorOutroMotivo, situacaoPreco } from "@/components/PriceVisuals";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import WhatsAppGuide from "@/components/WhatsAppGuide";
import SiteHeader from "@/components/SiteHeader";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
  const ofertas = contarOfertas(alertas);
  const alertasAtivos = alertas.filter((a) => a.status === "active");
  const precosAtivos = alertas.filter((a) => !paradoPorOutroMotivo(a)).map((a) => (a.last_price == null ? null : Number(a.last_price))).filter((v): v is number => v != null);
  const menorPreco = precosAtivos.length ? Math.min(...precosAtivos) : null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />

      <main className="mx-auto w-full px-3 sm:px-4 pb-8 max-w-3xl flex-1 min-w-0">
        <div className="mb-4 pt-1">
          <HeroSecao cor="passagens" Icone={Plane} titulo="Passagens" subtitulo="Crie alertas de preço e receba aviso por e-mail ou WhatsApp quando a passagem baixar."
            numeros={user ? [
              { valor: alertasAtivos.length, rotulo: "alertas ativos" },
              { valor: atingidos, rotulo: "no alvo ou abaixo" },
              { valor: menorPreco != null ? fmtExibir(menorPreco, "BRL") : "—", rotulo: "menor preço" },
            ] : [
              { valor: "24h", rotulo: "monitoramento automático" },
              { valor: "Grátis", rotulo: "sem custo" },
              { valor: "2", rotulo: "avisos: e-mail e WhatsApp" },
            ]} />
        </div>

        <AbasSecao className="mb-5" rotulo="Seções de passagens" ativa={aba} onChange={irPara} abas={[
            { id: "ofertas", nome: "Ofertas", Icone: Tag, selo: user ? ofertas.total : null, seloDestaque: ofertas.abaixoDoAlvo, corSelo: "bg-emerald-600" },
            { id: "buscar", nome: "Novo alerta", Icone: Plus },
            { id: "alertas", nome: "Meus alertas", Icone: Bell, selo: user ? alertas.length : null, seloDestaque: atingidos, corSelo: "bg-blue-600" },
          ]} />

        {aba === "buscar" && <div className="grid min-w-0 gap-6 sm:gap-8 mb-10 sm:mb-12">
          <AlertForm onRequireLogin={() => setAuthOpen(true)} onOpenProfile={() => setProfileOpen(true)} />
          <div className="space-y-6">
            <Collapsible className="bg-gradient-card backdrop-blur-sm rounded-2xl p-4 sm:p-6 border border-border/50">
              <h3 className="text-lg sm:text-xl font-bold"><CollapsibleTrigger className="group flex w-full items-center gap-2 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex-1">Como funciona?</span><ChevronDown className="w-5 h-5 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden /></CollapsibleTrigger></h3>
              <CollapsibleContent className="space-y-4 pt-4">
                {[
                  ["Escolha a rota", "Busque por cidade, aeroporto ou região inteira, como Europa."],
                  ["Escolha o período", "Use datas exatas ou período flexível. Em Buscar preços agora, veja o link direto do melhor preço, três opções de companhias diferentes e o menor preço por companhia."],
                  ["Compare preços", "Consulte a média do último ano e compare também no Google Voos ou Kayak."],
                  ["Receba o aviso", "Defina seu preço-alvo e receba um aviso por e-mail ou WhatsApp quando uma oferta atingir esse valor."],
                ].map(([t, d], i) => (
                  <div key={t} className="flex gap-3">
                    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">{i + 1}</div>
                    <div>
                      <h4 className="font-semibold mb-1">{t}</h4>
                      <p className="text-sm text-muted-foreground">{d}</p>
                    </div>
                  </div>
                ))}
              </CollapsibleContent>
            </Collapsible>

            <WhatsAppGuide onConfigure={() => (user ? setProfileOpen(true) : setAuthOpen(true))} />

            <Collapsible className="bg-muted/50 rounded-2xl p-4 sm:p-6 border border-border/50">
              <h3 className="text-lg font-bold"><CollapsibleTrigger className="group flex w-full items-center gap-2 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Lightbulb className="w-5 h-5 text-accent shrink-0" aria-hidden /><span className="flex-1">Dicas para economizar</span><ChevronDown className="w-5 h-5 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden /></CollapsibleTrigger></h3>
              <CollapsibleContent className="pt-3"><ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex gap-2"><Plane className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Seja flexível com as datas (+/- 3 dias pode fazer diferença)</span></li>
                <li className="flex gap-2"><CalendarX className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Evite feriados e alta temporada quando possível</span></li>
                <li className="flex gap-2"><Briefcase className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Considere viajar apenas com bagagem de mão</span></li>
                <li className="flex gap-2"><BellRing className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Configure múltiplos alertas para comparar rotas alternativas</span></li>
              </ul></CollapsibleContent>
            </Collapsible>
          </div>
        </div>}

        {aba === "alertas" && (user ? <AlertsPanel onOpenProfile={() => setProfileOpen(true)} /> : (
          <div className="rounded-xl border p-6 text-center text-sm">Para ver seus alertas, <button type="button" className="text-blue-700 underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.</div>
        ))}
        {aba === "ofertas" && (user ? <FlightBestOffers onCriarAlerta={() => irPara("buscar")} /> : (
          <div className="rounded-xl border p-6 text-center text-sm">Para ver as melhores ofertas dos seus alertas, <button type="button" className="text-blue-700 underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.</div>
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
