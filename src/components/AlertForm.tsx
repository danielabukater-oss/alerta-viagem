import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, MapPin, DollarSign, Mail, Clock, Plane } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const AlertForm = () => {
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    origin: "",
    destination: "",
    departureDate: "",
    returnDate: "",
    targetPrice: "",
    email: "",
    frequency: "1h",
    maxStops: "any",
    checkedBaggage: "any",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validação básica
    if (!formData.origin || !formData.destination || !formData.targetPrice || !formData.email) {
      toast({
        title: "Campos obrigatórios",
        description: "Por favor, preencha origem, destino, preço-alvo e e-mail.",
        variant: "destructive",
      });
      return;
    }

    // TODO: Integração com backend
    toast({
      title: "Alerta criado com sucesso! ✈️",
      description: "Você receberá um e-mail quando o preço atingir seu objetivo.",
    });

    // Limpar formulário
    setFormData({
      origin: "",
      destination: "",
      departureDate: "",
      returnDate: "",
      targetPrice: "",
      email: "",
      frequency: "1h",
      maxStops: "any",
      checkedBaggage: "any",
    });
  };

  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <Card className="shadow-soft border-border/50 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="text-2xl flex items-center gap-2">
          <Plane className="w-6 h-6 text-primary" />
          Criar Alerta de Preço
        </CardTitle>
        <CardDescription>
          Defina sua rota e preço desejado. Avisaremos quando encontrarmos ofertas!
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="origin" className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary" />
                Origem (IATA)
              </Label>
              <Input
                id="origin"
                placeholder="Ex: GRU, GIG, BSB"
                value={formData.origin}
                onChange={(e) => handleChange("origin", e.target.value.toUpperCase())}
                maxLength={3}
                className="uppercase"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="destination" className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-secondary" />
                Destino (IATA)
              </Label>
              <Input
                id="destination"
                placeholder="Ex: MIA, JFK, LHR"
                value={formData.destination}
                onChange={(e) => handleChange("destination", e.target.value.toUpperCase())}
                maxLength={3}
                className="uppercase"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="departureDate" className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" />
                Data de Ida
              </Label>
              <Input
                id="departureDate"
                type="date"
                value={formData.departureDate}
                onChange={(e) => handleChange("departureDate", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="returnDate" className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-secondary" />
                Data de Volta (opcional)
              </Label>
              <Input
                id="returnDate"
                type="date"
                value={formData.returnDate}
                onChange={(e) => handleChange("returnDate", e.target.value)}
              />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="targetPrice" className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-accent" />
                Preço-Alvo (R$)
              </Label>
              <Input
                id="targetPrice"
                type="number"
                placeholder="Ex: 1500"
                value={formData.targetPrice}
                onChange={(e) => handleChange("targetPrice", e.target.value)}
                min="0"
                step="0.01"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary" />
                E-mail para Alertas
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="seu@email.com"
                value={formData.email}
                onChange={(e) => handleChange("email", e.target.value)}
              />
            </div>
          </div>

          <div className="border-t pt-6">
            <h3 className="font-semibold mb-4 text-sm text-muted-foreground">Preferências Opcionais</h3>
            <div className="grid md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="frequency" className="flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  Frequência
                </Label>
                <Select value={formData.frequency} onValueChange={(value) => handleChange("frequency", value)}>
                  <SelectTrigger id="frequency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30m">30 minutos</SelectItem>
                    <SelectItem value="1h">1 hora</SelectItem>
                    <SelectItem value="2h">2 horas</SelectItem>
                    <SelectItem value="6h">6 horas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="maxStops">Escalas</Label>
                <Select value={formData.maxStops} onValueChange={(value) => handleChange("maxStops", value)}>
                  <SelectTrigger id="maxStops">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Qualquer</SelectItem>
                    <SelectItem value="0">Direto</SelectItem>
                    <SelectItem value="1">Até 1 escala</SelectItem>
                    <SelectItem value="2">Até 2 escalas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="checkedBaggage">Bagagem</Label>
                <Select value={formData.checkedBaggage} onValueChange={(value) => handleChange("checkedBaggage", value)}>
                  <SelectTrigger id="checkedBaggage">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Qualquer</SelectItem>
                    <SelectItem value="included">Incluída</SelectItem>
                    <SelectItem value="not-required">Não necessária</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Button type="submit" className="w-full bg-gradient-sky hover:opacity-90 transition-opacity text-lg py-6">
            Criar Alerta de Preço
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export default AlertForm;
