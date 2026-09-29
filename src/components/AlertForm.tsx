import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, MapPin, DollarSign, Mail, Clock, Plane, Lock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

const empty = (email = "") => ({
  origin: "", destination: "", departureDate: "", returnDate: "", targetPrice: "",
  email, frequency: "6h", maxStops: "any", checkedBaggage: "any",
});

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const AlertForm = ({ onRequireLogin }: { onRequireLogin: () => void }) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [formData, setFormData] = useState(empty());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user?.email) setFormData((p) => ({ ...p, email: p.email || user.email! }));
  }, [user]);

  const fail = (description: string) => toast({ title: "Verifique o formulário", description, variant: "destructive" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireLogin();
    const f = formData;
    if (!/^[A-Z]{3}$/.test(f.origin) || !/^[A-Z]{3}$/.test(f.destination))
      return fail("Origem e destino devem ser códigos IATA com 3 letras (ex: GRU).");
    if (f.origin === f.destination) return fail("Origem e destino devem ser diferentes.");
    if (!f.departureDate) return fail("Informe a data de ida.");
    if (f.departureDate < todayStr()) return fail("A data de ida não pode estar no passado.");
    if (f.returnDate && f.returnDate <= f.departureDate) return fail("A volta deve ser depois da ida.");
    const price = Number(f.targetPrice);
    if (!(price > 0)) return fail("O preço-alvo deve ser maior que zero.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return fail("Informe um e-mail válido.");

    setSaving(true);
    const { error } = await supabase.from("flight_alerts").insert({
      user_id: user.id,
      user_email: f.email.trim(),
      origin: f.origin,
      destination: f.destination,
      departure_date: f.departureDate,
      return_date: f.returnDate || null,
      target_price: price,
      frequency: f.frequency,
      max_stops: f.maxStops,
      checked_baggage: f.checkedBaggage,
      status: "active",
    } as never);
    setSaving(false);

    if (error) {
      const limit = error.message.includes("Limite");
      return toast({
        title: limit ? "Limite atingido" : "Erro ao salvar",
        description: limit ? "Você já tem 10 alertas ativos. Pause ou exclua algum para criar outro." : "Tente novamente em instantes.",
        variant: "destructive",
      });
    }
    toast({ title: "Alerta criado com sucesso! ✈️", description: "Você receberá um e-mail quando o preço atingir seu objetivo." });
    setFormData(empty(user.email ?? ""));
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };

  const handleChange = (field: string, value: string) => setFormData((prev) => ({ ...prev, [field]: value }));

  return (
    <Card className="shadow-soft border-border/50 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="text-2xl flex items-center gap-2">
          <Plane className="w-6 h-6 text-primary" aria-hidden />
          Criar Alerta de Preço
        </CardTitle>
        <CardDescription>Defina sua rota e preço desejado. Avisaremos quando encontrarmos ofertas!</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="origin" className="flex items-center gap-2"><MapPin className="w-4 h-4 text-primary" aria-hidden />Origem (IATA)</Label>
              <Input id="origin" placeholder="Ex: GRU, GIG, BSB" value={formData.origin}
                onChange={(e) => handleChange("origin", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} maxLength={3} className="uppercase" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="destination" className="flex items-center gap-2"><MapPin className="w-4 h-4 text-secondary" aria-hidden />Destino (IATA)</Label>
              <Input id="destination" placeholder="Ex: MIA, JFK, LHR" value={formData.destination}
                onChange={(e) => handleChange("destination", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} maxLength={3} className="uppercase" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="departureDate" className="flex items-center gap-2"><Calendar className="w-4 h-4 text-primary" aria-hidden />Data de Ida</Label>
              <Input id="departureDate" type="date" min={todayStr()} value={formData.departureDate} onChange={(e) => handleChange("departureDate", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="returnDate" className="flex items-center gap-2"><Calendar className="w-4 h-4 text-secondary" aria-hidden />Data de Volta (opcional)</Label>
              <Input id="returnDate" type="date" min={formData.departureDate || todayStr()} value={formData.returnDate} onChange={(e) => handleChange("returnDate", e.target.value)} />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="targetPrice" className="flex items-center gap-2"><DollarSign className="w-4 h-4 text-accent" aria-hidden />Preço-Alvo (R$)</Label>
              <Input id="targetPrice" type="number" inputMode="decimal" placeholder="Ex: 1500" value={formData.targetPrice}
                onChange={(e) => handleChange("targetPrice", e.target.value)} min="1" step="0.01" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-2"><Mail className="w-4 h-4 text-primary" aria-hidden />E-mail para Alertas</Label>
              <Input id="email" type="email" placeholder="seu@email.com" value={formData.email} onChange={(e) => handleChange("email", e.target.value)} />
            </div>
          </div>

          <div className="border-t pt-6">
            <h3 className="font-semibold mb-4 text-sm text-muted-foreground">Preferências Opcionais</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="frequency" className="flex items-center gap-2"><Clock className="w-4 h-4" aria-hidden />Frequência</Label>
                <Select value={formData.frequency} onValueChange={(v) => handleChange("frequency", v)}>
                  <SelectTrigger id="frequency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="6h">A cada 6 horas</SelectItem>
                    <SelectItem value="12h">A cada 12 horas</SelectItem>
                    <SelectItem value="24h">1 vez por dia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="maxStops">Escalas</Label>
                <Select value={formData.maxStops} onValueChange={(v) => handleChange("maxStops", v)}>
                  <SelectTrigger id="maxStops"><SelectValue /></SelectTrigger>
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
                <Select value={formData.checkedBaggage} onValueChange={(v) => handleChange("checkedBaggage", v)}>
                  <SelectTrigger id="checkedBaggage"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Qualquer</SelectItem>
                    <SelectItem value="included">Incluída</SelectItem>
                    <SelectItem value="not-required">Não necessária</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Button type="submit" disabled={saving} className="w-full bg-gradient-sky hover:opacity-90 transition-opacity text-lg py-6">
            {!user && <Lock className="w-5 h-5 mr-2" aria-hidden />}
            {user ? (saving ? "Salvando..." : "Criar Alerta de Preço") : "Entre para criar seu alerta"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export default AlertForm;
