import { useState } from "react";
import { Plane, LogIn, LogOut, Lightbulb, CalendarX, Briefcase, BellRing, User } from "lucide-react";
import Hero from "@/components/Hero";
import AlertForm from "@/components/AlertForm";
import AlertsPanel from "@/components/AlertsPanel";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

const Index = () => {
  const { user, signOut } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="container mx-auto px-4 py-4 max-w-7xl flex items-center justify-between gap-3">
        <a href="/" className="flex items-center gap-2 font-bold text-lg">
          <Plane className="w-5 h-5 text-primary" aria-hidden /> Alerta de Passagens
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

      <main className="container mx-auto px-4 pb-8 max-w-7xl flex-1">
        <Hero />

        <div className="grid lg:grid-cols-2 gap-8 mb-12">
          <AlertForm onRequireLogin={() => setAuthOpen(true)} onOpenProfile={() => setProfileOpen(true)} />
          <div className="space-y-6">
            <div className="bg-gradient-card backdrop-blur-sm rounded-2xl p-6 border border-border/50">
              <h3 className="text-xl font-bold mb-4">Como funciona?</h3>
              <div className="space-y-4">
                {[
                  ["Escolha a rota", "Digite a cidade ou aeroporto de origem e o destino — pode ser uma cidade, um aeroporto ou uma região inteira, como Europa"],
                  ["Defina quando e quanto", "Use datas exatas ou um período flexível (mês e duração da viagem) e informe o preço máximo"],
                  ["Monitoramos para você", "Buscamos as melhores opções na frequência escolhida; se não houver passagem, mostramos o preço médio do mês"],
                  ["Receba o aviso", "Quando o preço atingir seu alvo, avisamos por e-mail ou WhatsApp (configure em \"Meu perfil\")"],
                ].map(([t, d], i) => (
                  <div key={t} className="flex gap-3">
                    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">{i + 1}</div>
                    <div>
                      <h4 className="font-semibold mb-1">{t}</h4>
                      <p className="text-sm text-muted-foreground">{d}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-muted/50 rounded-2xl p-6 border border-border/50">
              <h3 className="text-lg font-bold mb-3 flex items-center gap-2"><Lightbulb className="w-5 h-5 text-accent" aria-hidden />Dicas para economizar</h3>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex gap-2"><Plane className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Seja flexível com as datas (+/- 3 dias pode fazer diferença)</span></li>
                <li className="flex gap-2"><CalendarX className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Evite feriados e alta temporada quando possível</span></li>
                <li className="flex gap-2"><Briefcase className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Considere viajar apenas com bagagem de mão</span></li>
                <li className="flex gap-2"><BellRing className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden /><span>Configure múltiplos alertas para comparar rotas alternativas</span></li>
              </ul>
            </div>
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
