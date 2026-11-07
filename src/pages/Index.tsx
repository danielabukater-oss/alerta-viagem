import { useState } from "react";
import { Plane, LogIn, LogOut, Lightbulb, CalendarX, Briefcase, BellRing, User, ChevronDown } from "lucide-react";
import Hero from "@/components/Hero";
import AlertForm from "@/components/AlertForm";
import AlertsPanel from "@/components/AlertsPanel";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import WhatsAppGuide from "@/components/WhatsAppGuide";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAuth } from "@/hooks/useAuth";

const Index = () => {
  const { user, signOut } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="mx-auto w-full px-3 sm:px-4 py-3 sm:py-4 max-w-3xl flex items-center justify-between gap-3">
        <a href="/" className="flex items-center gap-2 font-bold text-lg">
          <Plane className="w-5 h-5 text-primary" aria-hidden /> Alerta de Viagem
        </a>
        {user ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:inline text-sm text-muted-foreground truncate max-w-[220px]">{user.email}</span>
            <Button variant="outline" size="sm" onClick={() => setProfileOpen(true)} aria-label="Meu perfil"><User className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Meu perfil</span></Button>
            <Button variant="outline" size="sm" onClick={signOut}><LogOut className="w-4 h-4 mr-1" aria-hidden />Sair</Button>
          </div>
        ) : (
          <Button size="sm" onClick={() => setAuthOpen(true)}><LogIn className="w-4 h-4 mr-1" aria-hidden />Entrar</Button>
        )}
      </header>

      <main className="mx-auto w-full px-3 sm:px-4 pb-8 max-w-3xl flex-1 min-w-0">
        <Hero />

        <div className="grid min-w-0 gap-6 sm:gap-8 mb-10 sm:mb-12">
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
        </div>

        <AlertsPanel />
      </main>

      <footer className="border-t border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
        Preços de referência obtidos de fontes públicas; o valor final pode variar no site da companhia.
      </footer>

      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
};

export default Index;
