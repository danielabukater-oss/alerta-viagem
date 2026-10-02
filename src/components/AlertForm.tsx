import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, MapPin, DollarSign, Mail, Clock, Plane, Lock, MessageCircle, Globe, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { REGIONS } from "@/lib/regions";

export { normalizePhone } from "@/lib/phone";

const empty = (email = "", channel = "email") => ({
  origin: "", destInput: "", destRegion: "", searchMode: "exact",
  departureDate: "", returnDate: "", departFrom: "", departTo: "", month: "",
  tripDays: "", tripFlex: "1", targetPrice: "",
  email, frequency: "6h", maxStops: "any", checkedBaggage: "any", notifyChannel: channel,
});

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayStr = () => ymd(new Date());

const AlertForm = ({ onRequireLogin, onOpenProfile }: { onRequireLogin: () => void; onOpenProfile: () => void }) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const [f, setF] = useState(empty());
  const [saving, setSaving] = useState(false);
  const [destOpen, setDestOpen] = useState(false);

  useEffect(() => {
    if (user?.email) setF((p) => ({ ...p, email: p.email || user.email! }));
  }, [user]);
  useEffect(() => {
    if (profile?.notify_channel) setF((p) => ({ ...p, notifyChannel: profile.notify_channel }));
  }, [profile?.notify_channel]);

  const set = (field: string, value: string) => setF((prev) => ({ ...prev, [field]: value }));
  const fail = (description: string) => toast({ title: "Verifique o formulário", description, variant: "destructive" });

  const regionMatches = useMemo(() => {
    const q = f.destInput.trim().toLowerCase();
    return Object.entries(REGIONS).filter(([, r]) => !q || r.label.toLowerCase().includes(q) || f.destRegion);
  }, [f.destInput, f.destRegion]);

  const pickMonth = (m: string) => {
    if (!m) return set("month", "");
    const [y, mo] = m.split("-").map(Number);
    const first = ymd(new Date(y, mo - 1, 1));
    const last = ymd(new Date(y, mo, 0));
    const t = todayStr();
    setF((p) => ({ ...p, month: m, departFrom: first < t ? t : first, departTo: last }));
  };

  const hasWa = !!(profile?.whatsapp_phone && profile?.callmebot_apikey);
  const needsWa = f.notifyChannel !== "email";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireLogin();
    const isRegion = !!f.destRegion;
    const dest = isRegion ? f.destRegion : f.destInput.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(f.origin)) return fail("Origem deve ser um código IATA com 3 letras (ex: GRU).");
    if (!isRegion && !/^[A-Z]{3}$/.test(dest)) return fail("Destino deve ser um código IATA de 3 letras ou uma região da lista.");
    if (f.origin === dest) return fail("Origem e destino devem ser diferentes.");
    const t = todayStr();
    let extra: Record<string, unknown>;
    if (f.searchMode === "exact") {
      if (!f.departureDate) return fail("Informe a data de ida.");
      if (f.departureDate < t) return fail("A data de ida não pode estar no passado.");
      if (f.returnDate && f.returnDate <= f.departureDate) return fail("A volta deve ser depois da ida.");
      extra = { search_mode: "exact", departure_date: f.departureDate, return_date: f.returnDate || null };
    } else {
      if (!f.departFrom || !f.departTo) return fail("Informe o período de ida (início e fim).");
      if (f.departFrom < t) return fail("O início do período não pode estar no passado.");
      if (f.departTo < f.departFrom) return fail("O fim do período deve ser depois do início.");
      const span = (new Date(f.departTo).getTime() - new Date(f.departFrom).getTime()) / 864e5;
      if (span > 62) return fail("O período de ida pode ter no máximo 62 dias.");
      const days = f.tripDays ? Number(f.tripDays) : null;
      if (days != null && !(Number.isInteger(days) && days >= 1 && days <= 60)) return fail("A duração deve ser entre 1 e 60 dias.");
      extra = {
        search_mode: "flexible", depart_from: f.departFrom, depart_to: f.departTo,
        departure_date: f.departFrom, return_date: null, trip_days: days, trip_days_flex: Number(f.tripFlex),
      };
    }
    const price = Number(f.targetPrice);
    if (!(price > 0)) return fail("O preço-alvo deve ser maior que zero.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return fail("Informe um e-mail válido.");
    if (needsWa && !hasWa) return fail("Configure o WhatsApp no seu perfil para receber por WhatsApp.");

    setSaving(true);
    const { error } = await supabase.from("flight_alerts").insert({
      user_id: user.id, user_email: f.email.trim(), origin: f.origin, destination: dest,
      destination_type: isRegion ? "region" : "airport",
      target_price: price, frequency: f.frequency, max_stops: f.maxStops, checked_baggage: f.checkedBaggage,
      status: "active", notify_channel: f.notifyChannel, ...extra,
    });
    setSaving(false);

    if (error) {
      const limit = error.message.includes("Limite");
      return toast({
        title: limit ? "Limite atingido" : "Erro ao salvar",
        description: limit ? "Você já tem 10 alertas ativos. Pause ou exclua algum para criar outro." : "Tente novamente em instantes.",
        variant: "destructive",
      });
    }
    toast({ title: "Alerta criado com sucesso!", description: "Avisaremos quando o preço atingir seu objetivo." });
    setF(empty(user.email ?? "", profile?.notify_channel ?? "email"));
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };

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
              <Input id="origin" placeholder="Ex: GRU, GIG, BSB" value={f.origin}
                onChange={(e) => set("origin", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} maxLength={3} className="uppercase" />
            </div>
            <div className="space-y-2 relative">
              <Label htmlFor="destination" className="flex items-center gap-2"><MapPin className="w-4 h-4 text-secondary" aria-hidden />Destino (IATA ou região)</Label>
              <Input id="destination" role="combobox" aria-expanded={destOpen} aria-controls="dest-list" autoComplete="off"
                placeholder="Ex: MIA ou Europa" value={f.destInput}
                onFocus={() => setDestOpen(true)} onBlur={() => setTimeout(() => setDestOpen(false), 150)}
                onChange={(e) => setF((p) => ({ ...p, destInput: e.target.value, destRegion: "" }))} />
              {destOpen && regionMatches.length > 0 && (
                <ul id="dest-list" role="listbox" className="absolute z-20 mt-1 w-full max-h-60 overflow-auto rounded-md border bg-popover text-popover-foreground shadow-md py-1">
                  {regionMatches.map(([key, r]) => (
                    <li key={key} role="option" aria-selected={f.destRegion === key}>
                      <button type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-muted flex items-center gap-2"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { setF((p) => ({ ...p, destRegion: key, destInput: r.label })); setDestOpen(false); }}>
                        <Globe className="w-4 h-4 text-primary" aria-hidden />{r.label} <span className="text-muted-foreground">({r.codes.length} cidades)</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="searchMode">Tipo de busca</Label>
            <Select value={f.searchMode} onValueChange={(v) => set("searchMode", v)}>
              <SelectTrigger id="searchMode"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="exact">Datas exatas</SelectItem>
                <SelectItem value="flexible">Período flexível</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {f.searchMode === "exact" ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="departureDate" className="flex items-center gap-2"><Calendar className="w-4 h-4 text-primary" aria-hidden />Data de Ida</Label>
                <Input id="departureDate" type="date" min={todayStr()} value={f.departureDate} onChange={(e) => set("departureDate", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="returnDate" className="flex items-center gap-2"><Calendar className="w-4 h-4 text-secondary" aria-hidden />Data de Volta (opcional)</Label>
                <Input id="returnDate" type="date" min={f.departureDate || todayStr()} value={f.returnDate} onChange={(e) => set("returnDate", e.target.value)} />
              </div>
            </div>
          ) : (
            <div className="space-y-4 rounded-lg border border-border/50 p-4">
              <div className="space-y-2">
                <Label htmlFor="month">Atalho: mês inteiro</Label>
                <Input id="month" type="month" min={todayStr().slice(0, 7)} value={f.month} onChange={(e) => pickMonth(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="departFrom">Ida entre</Label>
                  <Input id="departFrom" type="date" min={todayStr()} value={f.departFrom} onChange={(e) => setF((p) => ({ ...p, departFrom: e.target.value, month: "" }))} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="departTo">e</Label>
                  <Input id="departTo" type="date" min={f.departFrom || todayStr()} value={f.departTo} onChange={(e) => setF((p) => ({ ...p, departTo: e.target.value, month: "" }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tripDays">Duração da viagem (dias)</Label>
                  <Input id="tripDays" type="number" min={1} max={60} placeholder="Vazio = só ida" value={f.tripDays} onChange={(e) => set("tripDays", e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tripFlex">± tolerância</Label>
                  <Select value={f.tripFlex} onValueChange={(v) => set("tripFlex", v)} disabled={!f.tripDays}>
                    <SelectTrigger id="tripFlex"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["0", "1", "2", "3"].map((n) => <SelectItem key={n} value={n}>± {n} dia{n === "1" ? "" : "s"}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="targetPrice" className="flex items-center gap-2"><DollarSign className="w-4 h-4 text-accent" aria-hidden />Preço-Alvo (R$)</Label>
              <Input id="targetPrice" type="number" inputMode="decimal" placeholder="Ex: 1500" value={f.targetPrice}
                onChange={(e) => set("targetPrice", e.target.value)} min="1" step="0.01" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-2"><Mail className="w-4 h-4 text-primary" aria-hidden />E-mail para Alertas</Label>
              <Input id="email" type="email" placeholder="seu@email.com" value={f.email} onChange={(e) => set("email", e.target.value)} />
            </div>
          </div>

          <div className="border-t pt-6">
            <h3 className="font-semibold mb-4 text-sm text-muted-foreground">Preferências Opcionais</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="frequency" className="flex items-center gap-2"><Clock className="w-4 h-4" aria-hidden />Frequência</Label>
                <Select value={f.frequency} onValueChange={(v) => set("frequency", v)}>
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
                <Select value={f.maxStops} onValueChange={(v) => set("maxStops", v)}>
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
                <Select value={f.checkedBaggage} onValueChange={(v) => set("checkedBaggage", v)}>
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

          <div className="border-t pt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="notifyChannel" className="flex items-center gap-2"><MessageCircle className="w-4 h-4" aria-hidden />Receber alerta por</Label>
              <Select value={f.notifyChannel} onValueChange={(v) => set("notifyChannel", v)}>
                <SelectTrigger id="notifyChannel"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">E-mail</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="both">Ambos</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {user && needsWa && !hasWa && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
                <AlertTriangle className="w-4 h-4 text-destructive shrink-0" aria-hidden />
                <span className="flex-1 min-w-[180px]">Seu perfil ainda não tem celular e Chave CallMeBot.</span>
                <Button type="button" size="sm" variant="outline" onClick={onOpenProfile}>Configurar WhatsApp</Button>
              </div>
            )}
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
