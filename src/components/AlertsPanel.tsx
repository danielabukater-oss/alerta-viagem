import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bell, Pause, Play, Edit, Trash2, TrendingDown } from "lucide-react";

// Mock data para demonstração
const mockAlerts = [
  {
    id: "1",
    origin: "GRU",
    destination: "MIA",
    targetPrice: 3199,
    currentPrice: 3450,
    status: "active",
    nextCheck: "14:30",
    departureDate: "2025-12-15",
  },
  {
    id: "2",
    origin: "GIG",
    destination: "LHR",
    targetPrice: 4200,
    currentPrice: 3980,
    status: "triggered",
    nextCheck: "15:00",
    departureDate: "2025-11-20",
  },
];

const AlertsPanel = () => {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-2">
            <Bell className="w-8 h-8 text-primary" />
            Meus Alertas
          </h2>
          <p className="text-muted-foreground mt-1">
            Gerencie seus alertas de preços de passagens
          </p>
        </div>
        <Badge variant="secondary" className="text-lg px-4 py-2">
          {mockAlerts.length} ativos
        </Badge>
      </div>

      {mockAlerts.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <Bell className="w-16 h-16 mx-auto text-muted-foreground/50 mb-4" />
            <h3 className="text-xl font-semibold mb-2">Nenhum alerta criado</h3>
            <p className="text-muted-foreground">
              Crie seu primeiro alerta acima para começar a monitorar preços
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {mockAlerts.map((alert) => (
            <Card key={alert.id} className="shadow-soft border-border/50 hover:shadow-glow transition-all">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <CardTitle className="text-xl flex items-center gap-2">
                      <span className="font-mono text-primary">{alert.origin}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className="font-mono text-secondary">{alert.destination}</span>
                    </CardTitle>
                    <CardDescription>
                      Partida em {new Date(alert.departureDate).toLocaleDateString('pt-BR')}
                    </CardDescription>
                  </div>
                  <Badge 
                    variant={alert.status === "active" ? "default" : "secondary"}
                    className={alert.status === "triggered" ? "bg-gradient-success" : ""}
                  >
                    {alert.status === "active" ? "Ativo" : "Preço Atingido!"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Preço-alvo</p>
                      <p className="text-lg font-bold text-accent">
                        R$ {alert.targetPrice.toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Último preço</p>
                      <p className="text-lg font-bold flex items-center gap-1">
                        R$ {alert.currentPrice.toLocaleString('pt-BR')}
                        {alert.currentPrice <= alert.targetPrice && (
                          <TrendingDown className="w-4 h-4 text-accent" />
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Diferença</p>
                      <p className={`text-lg font-bold ${alert.currentPrice <= alert.targetPrice ? 'text-accent' : 'text-muted-foreground'}`}>
                        {alert.currentPrice <= alert.targetPrice ? '-' : '+'}
                        R$ {Math.abs(alert.currentPrice - alert.targetPrice).toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Próxima checagem</p>
                      <p className="text-lg font-bold">{alert.nextCheck}</p>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2 border-t">
                    <Button size="sm" variant="outline" className="flex-1">
                      {alert.status === "active" ? (
                        <>
                          <Pause className="w-4 h-4 mr-1" />
                          Pausar
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 mr-1" />
                          Retomar
                        </>
                      )}
                    </Button>
                    <Button size="sm" variant="outline">
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="outline" className="text-destructive hover:text-destructive">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default AlertsPanel;
