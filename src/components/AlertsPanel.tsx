import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bell, Pause, Play, Trash2, TrendingDown, Mail, MessageCircle, Search, Loader2, ChevronDown, ExternalLink } from "lucide-react";
import { useState } from "react";
import { regionLabel, REGIONS } from "@/lib/regions";
import { LineChart, Line, ResponsiveContainer, Tooltip, YAxis, ReferenceLine } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import OfferCard, { AirlineTable, EngineLinks, EngineSelect, NOTES, airlineText, offerLinkInput, type AirlinePrice, type FlightOffer } from "@/components/OfferCard";
import { brl, flightLinks } from "@/lib/flightLinks";
import { ToastAction } from "@/components/ui/toast";

type Offer = FlightOffer;
type MonthStat = { month: string; avg: number; min: number; samples: number };
type Alert = {
  id: string; origin: string; destination: string; departure_date: string | null; return_date: string | null;
  target_price: number; last_price: number | null; last_checked_at: string | null; status: string; frequency: string; notify_channel: string;
  destination_type: string; search_mode: string; depart_from: string | null; depart_to: string | null; trip_days: number | null; trip_days_flex: number;
  last_offers: Offer[] | null; month_stats: MonthStat[] | null;
};
type Hist = { alert_id: string; price: number; checked_at: string };

const fmtDate = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("pt-BR") : "—");
const monthName = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const freqLabel: Record<string, string> = { "6h": "a cada 6h", "12h": "a cada 12h", "24h": "1x por dia" };
const statusInfo: Record<string, { label: string; cls: string }> = {
  active: { label: "Ativo", cls: "" },
  paused: { label: "Pausado", cls: "bg-muted text-muted-foreground" },
  triggered: { label: "Disparado", cls: "bg-gradient-success text-accent-foreground" },
};

const AlertsPanel = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["alerts", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data: alerts, error } = await supabase.from("flight_alerts").select("*").order("departure_date", { ascending: true });
      if (error) throw error;
      const ids = (alerts ?? []).map((a) => a.id);
      let hist: Hist[] = [];
      if (ids.length) {
        const { data: h } = await supabase.from("flight_price_history").select("alert_id, price, checked_at")
          .in("alert_id", ids).order("checked_at", { ascending: true }).limit(1000);
        hist = (h ?? []) as Hist[];
      }
      return { alerts: (alerts ?? []) as unknown as Alert[], hist };
    },
  });

  const [busy, setBusy] = useState<string | null>(null);
  const [openOffers, setOpenOffers] = useState<Record<string, boolean>>({});

  if (!user) return null;

  const searchNow = async (a: Alert) => {
    setBusy(a.id);
    const { data: r, error } = await supabase.functions.invoke("check-flight-prices", { body: { alert_id: a.id } });
    setBusy(null);
    if (error || r?.error) toast({ title: "Não foi possível buscar agora", description: "Tente novamente em instantes.", variant: "destructive" });
    else {
      toast({ title: r?.best_price != null ? `Melhor preço: ${brl(r.best_price)}` : "Nenhuma passagem encontrada com esses filtros.",
        action: r?.best_price != null ? <ToastAction altText="Abrir melhor preço" onClick={() => window.open(offerLinkInput && (r.best_google_flights_url || r.best_link), "_blank", "noopener,noreferrer")}>Abrir</ToastAction> : undefined });
      setOpenOffers((o) => ({ ...o, [a.id]: true }));
    }
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };
  const alerts = data?.alerts ?? [];
  const activeCount = alerts.filter((a) => a.status === "active").length;

  const toggle = async (a: Alert) => {
    const next = a.status === "active" ? "paused" : "active";
    const { error } = await supabase.from("flight_alerts").update({ status: next }).eq("id", a.id);
    if (error) {
      toast({ title: "Não foi possível alterar", description: error.message.includes("Limite") ? "Você já tem 10 alertas ativos." : "Tente novamente.", variant: "destructive" });
    }
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };

  const remove = async (a: Alert) => {
    if (!confirm(`Excluir o alerta ${a.origin} → ${a.destination}?`)) return;
    const { error } = await supabase.from("flight_alerts").delete().eq("id", a.id);
    if (error) toast({ title: "Erro ao excluir", variant: "destructive" });
    else toast({ title: "Alerta excluído" });
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };

  return (
    <section className="space-y-6" aria-labelledby="meus-alertas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="meus-alertas" className="text-2xl sm:text-3xl font-bold flex items-center gap-2">
            <Bell className="w-7 h-7 text-primary" aria-hidden /> Meus alertas
          </h2>
          <p className="text-muted-foreground mt-1">Preços atualizados automaticamente de hora em hora{alerts.some((x) => x.last_checked_at) ? ` · última verificação ${new Date(Math.max(...alerts.filter((x) => x.last_checked_at).map((x) => new Date(x.last_checked_at!).getTime()))).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}</p><div className="mt-2"><EngineSelect id="engine-panel" /></div>
        </div>
        <Badge variant="secondary" className="text-base px-4 py-2">{activeCount}/10 ativos</Badge>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Carregando...</p>
      ) : alerts.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <Bell className="w-16 h-16 mx-auto text-muted-foreground/50 mb-4" aria-hidden />
            <h3 className="text-xl font-semibold mb-2">Nenhum alerta criado</h3>
            <p className="text-muted-foreground">Crie seu primeiro alerta acima para começar a monitorar preços</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {alerts.map((a) => {
            const series = (data?.hist ?? []).filter((h) => h.alert_id === a.id).map((h) => ({ price: Number(h.price), t: h.checked_at }));
            const st = statusInfo[a.status] ?? statusInfo.active;
            const hit = a.last_price != null && Number(a.last_price) <= Number(a.target_price);
            const offers = (a.last_offers ?? []).slice(0, 5);
            const best = [...offers].sort((x, y) => x.price - y.price)[0];
            return (
              <Card key={a.id} className="shadow-soft border-border/50">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <CardTitle className="text-xl flex items-center gap-2">
                        <span className="font-mono text-primary">{a.origin}</span>
                        <span className="text-muted-foreground" aria-label="para">→</span>
                        <span className={a.destination_type === "region" ? "text-secondary" : "font-mono text-secondary"}>{a.destination_type === "region" ? regionLabel(a.destination) : a.destination}</span>
                      </CardTitle>
                      <CardDescription>
                        {a.search_mode === "flexible"
                          ? `Ida entre ${fmtDate(a.depart_from)} e ${fmtDate(a.depart_to)}${a.trip_days ? ` · ${a.trip_days} dias ±${a.trip_days_flex}` : " · Só ida"}`
                          : `Ida ${fmtDate(a.departure_date)}${a.return_date ? ` · Volta ${fmtDate(a.return_date)}` : " · Só ida"}`} · {freqLabel[a.frequency] ?? a.frequency}
                      </CardDescription>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Badge variant={a.status === "active" ? "default" : "secondary"} className={st.cls}>{st.label}</Badge>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground" title="Canal de aviso">
                        {a.notify_channel !== "whatsapp" && <Mail className="w-3.5 h-3.5" aria-hidden />}
                        {a.notify_channel !== "email" && <MessageCircle className="w-3.5 h-3.5" aria-hidden />}
                        {a.notify_channel === "both" ? "E-mail e WhatsApp" : a.notify_channel === "whatsapp" ? "WhatsApp" : "E-mail"}
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground mb-1">Preço-alvo</p>
                      <p className="font-bold text-accent">{brl(a.target_price)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground mb-1">Último preço</p>
                      <p className="font-bold flex items-center gap-1">
                        {a.last_price != null ? brl(a.last_price) : "—"}
                        {hit && <TrendingDown className="w-4 h-4 text-accent" aria-label="abaixo do alvo" />}
                      </p>
                      
                    </div>
                    <div>
                      <p className="text-muted-foreground mb-1">Última verificação</p>
                      <p className="font-medium">{a.last_checked_at ? new Date(a.last_checked_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Aguardando"}</p>
                    </div>
                  </div>

                  {best && <div className="space-y-1"><p className="text-sm font-medium">{airlineText(best.airline_name, best.airline, best.flight_number_label)}</p><EngineLinks input={offerLinkInput(best, a.origin)} price={best.price} mainLabel="Ver melhor preço" /></div>}
                  <div className="h-20 rounded-lg bg-muted/40 p-1" aria-label="Histórico de preços">
                    {series.length > 1 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series}>
                          <YAxis hide domain={["auto", "auto"]} />
                          <ReferenceLine y={Number(a.target_price)} stroke="hsl(var(--accent))" strokeDasharray="4 4" />
                          <Tooltip formatter={(v: number) => brl(v)} labelFormatter={(_, p) => p?.[0] ? new Date(p[0].payload.t).toLocaleString("pt-BR") : ""}
                            contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                          <Line type="monotone" dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <p className="h-full flex items-center justify-center text-xs text-muted-foreground">
                        O gráfico aparece após duas verificações
                      </p>
                    )}
                  </div>

                  {(() => {
                    const stats = a.month_stats ?? [];
                    if (!offers.length && !stats.length) return null;
                    const isOpen = !!openOffers[a.id];
                    return (
                      <div className="rounded-lg border border-border/50">
                        <Button type="button" variant="ghost" className="w-full flex items-center justify-between px-3 py-2 text-sm font-semibold"
                          aria-expanded={isOpen} onClick={() => setOpenOffers((o) => ({ ...o, [a.id]: !isOpen }))}>
                          Melhores opções encontradas
                          <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                        </Button>
                        {isOpen && (
                          <div className="px-3 pb-3 space-y-3">
                            {offers.length ? <>
                              {offers.map((o, i) => <OfferCard key={`${o.airline}-${o.depart_at}-${i}`} offer={o} origin={a.origin} />)}
                              <AirlineTable rows={Object.values(offers.reduce<Record<string, AirlinePrice>>((map, o) => {
                                const key = o.airline || "?";
                                if (!map[key] || o.price < map[key].price) map[key] = { code: o.airline, name: o.airline_name, site: o.airline_site, price: o.price, depart: o.depart_at, return: o.return_at, transfers: o.transfers, stops: o.stops_out, destination: o.destination, city: o.city, flight_number_label: o.flight_number_label, near_date: o.near_date, google_flights_url: o.google_flights_url, skyscanner_url: o.skyscanner_url, momondo_url: o.momondo_url, kayak_url: o.kayak_url, decolar_url: o.decolar_url };
                                return map;
                              }, {})).sort((x, y) => x.price - y.price)} origin={a.origin} />{NOTES}
                            </> : (
                              <div className="text-sm text-muted-foreground space-y-1">
                                <p>Nenhuma passagem encontrada com esses filtros.</p>
                                {stats.map((m) => (
                                  <p key={m.month}>Preço médio em {monthName(m.month)}: <strong className="text-foreground">{brl(m.avg)}</strong> (mín {brl(m.min)})</p>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap gap-2 pt-2 border-t">
                    <Button size="sm" className="flex-1 min-w-[130px]" onClick={() => searchNow(a)} disabled={busy === a.id}>
                      {busy === a.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden /> : <Search className="w-4 h-4 mr-1" aria-hidden />}Buscar agora
                    </Button>
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => toggle(a)}>
                      {a.status === "active" ? <><Pause className="w-4 h-4 mr-1" aria-hidden />Pausar</> : <><Play className="w-4 h-4 mr-1" aria-hidden />Reativar</>}
                    </Button>
                    <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => remove(a)} aria-label="Excluir alerta">
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default AlertsPanel;
