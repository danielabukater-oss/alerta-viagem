import Hero from "@/components/Hero";
import AlertForm from "@/components/AlertForm";
import AlertsPanel from "@/components/AlertsPanel";

const Index = () => {
  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <Hero />
        
        <div className="grid lg:grid-cols-2 gap-8 mb-12">
          <AlertForm />
          <div className="space-y-6">
            <div className="bg-gradient-card backdrop-blur-sm rounded-2xl p-6 border border-border/50">
              <h3 className="text-xl font-bold mb-4">Como funciona?</h3>
              <div className="space-y-4">
                <div className="flex gap-3">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">
                    1
                  </div>
                  <div>
                    <h4 className="font-semibold mb-1">Configure seu alerta</h4>
                    <p className="text-sm text-muted-foreground">
                      Defina origem, destino, datas e o preço máximo que deseja pagar
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">
                    2
                  </div>
                  <div>
                    <h4 className="font-semibold mb-1">Monitoramos para você</h4>
                    <p className="text-sm text-muted-foreground">
                      Verificamos múltiplas fontes automaticamente na frequência escolhida
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">
                    3
                  </div>
                  <div>
                    <h4 className="font-semibold mb-1">Receba alertas por e-mail</h4>
                    <p className="text-sm text-muted-foreground">
                      Quando o preço atingir seu alvo, enviamos um e-mail com o link direto
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-muted/50 rounded-2xl p-6 border border-border/50">
              <h3 className="text-lg font-bold mb-3">💡 Dicas para economizar</h3>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex gap-2">
                  <span>✈️</span>
                  <span>Seja flexível com as datas (+/- 3 dias pode fazer diferença)</span>
                </li>
                <li className="flex gap-2">
                  <span>📅</span>
                  <span>Evite feriados e alta temporada quando possível</span>
                </li>
                <li className="flex gap-2">
                  <span>🎒</span>
                  <span>Considere viajar apenas com bagagem de mão</span>
                </li>
                <li className="flex gap-2">
                  <span>🔔</span>
                  <span>Configure múltiplos alertas para comparar rotas alternativas</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <AlertsPanel />
      </div>
    </div>
  );
};

export default Index;
