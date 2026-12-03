import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, MapPin, DollarSign, Mail, Clock, Plane, Lock, MessageCircle, AlertTriangle, Search, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import PlaceInput from "@/components/PlaceInput";
import { REGIONS } from "@/lib/regions";
import { dataValida, hojeSP, lerReais, limparReais } from "@/lib/datas";
import { OfferRow, AirlineTable, EngineLinks, EngineSelect, NOTES, NearBadge, airlineText, offerLinkInput, resultLinkInput, type AirlinePrice, type FlightOffer } from "@/components/OfferCard";
import { brl, getPreferredLink } from "@/lib/flightLinks";
import { usePreferredEngine } from "@/hooks/usePreferredEngine";
import { ToastAction } from "@/components/ui/toast";
import { FolderPlus, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import AirlineMultiSelect from "@/components/AirlineMultiSelect";
import CampoNumero from "@/components/CampoNumero";

type Preview = { offers?: FlightOffer[]; top3?: FlightOffer[]; by_airline?: AirlinePrice[]; month_stats?: Array<{month: string; avg: number; min: number; samples: number}>; period_avg?: number | null; period_min?: number | null; samples?: number; best_price?: number | null; best_airline?: string | null; best_link?: string | null; best_flight_number?: string | null; best_google_flights_url?: string | null; best_skyscanner_url?: string | null; best_momondo_url?: string | null; serpapi_active?: boolean; error?: string };
const AIRLINES = [ ["AD", "Azul"], ["LA", "LATAM"], ["G3", "GOL"], ["TP", "TAP"], ["AA", "American"], ["DL", "Delta"], ["UA", "United"], ["AF", "Air France"], ["KL", "KLM"], ["IB", "Iberia"], ["UX", "Air Europa"], ["LH", "Lufthansa"], ["BA", "British"], ["CM", "Copa"], ["AV", "Avianca"], ["EK", "Emirates"], ["QR", "Qatar"], ["TK", "Turkish"] ];

export { normalizePhone } from "@/lib/phone";

const empty = (email = "", channel = "email") => ({
  origin: "", originText: "", destInput: "", destRegion: "", destCode: "", searchMode: "exact",
  departureDate: "", returnDate: "", departFrom: "", departTo: "", month: "",
  tripDays: "", tripFlex: "1", targetPrice: "", targetType: "pessoa", passengers: 1,
  email, frequency: "6h", maxStops: "any", checkedBaggage: "any", notifyChannel: channel, monitorUntil: "",
});

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayStr = () => ymd(new Date());

const AlertForm = ({ onRequireLogin, onOpenProfile }: { onRequireLogin: () => void; onOpenProfile: () => void }) => {
  const { toast } = useToast();
  const { engine } = usePreferredEngine();
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const [f, setF] = useState(empty());
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [airlines, setAirlines] = useState<string[]>([]);
  const requestId = useRef(0);
  const [tripSel, setTripSel] = useState("__none");
  const [newTrip, setNewTrip] = useState("");
  const [savedTrip, setSavedTrip] = useState<string | null>(null);
  const { data: trips = [] } = useQuery({
    queryKey: ["alerts", user?.id, "trips"], enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from("flight_alerts").select("trip_name").not("trip_name", "is", null);
      return [...new Set((data ?? []).map((t) => t.trip_name as string))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    },
  });

  // Troca de conta sem recarregar: o e-mail do aviso passa a ser o da conta nova (não o da anterior).
  const ultimoUsuario = useRef<string | null>(null);
  useEffect(() => {
    const id = user?.id ?? null;
    if (id !== ultimoUsuario.current) {
      ultimoUsuario.current = id;
      setF((p) => ({ ...p, email: user?.email ?? "" }));
    }
  }, [user]);
  useEffect(() => {
    if (profile?.notify_channel) setF((p) => ({ ...p, notifyChannel: profile.notify_channel }));
  }, [profile?.notify_channel]);

  const set = (field: string, value: string | number) => setF((prev) => ({ ...prev, [field]: value }));
  const fail = (description: string) => toast({ title: "Verifique o formulário", description, variant: "destructive" });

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

  const destination = f.destRegion || f.destCode;
  const validDates = f.searchMode === "exact"
    ? !!f.departureDate && f.departureDate >= todayStr() && (!f.returnDate || f.returnDate > f.departureDate)
    : !!f.departFrom && !!f.departTo && f.departFrom >= todayStr() && f.departTo >= f.departFrom && (new Date(f.departTo).getTime() - new Date(f.departFrom).getTime()) / 864e5 <= 62 && (!f.tripDays || (Number.isInteger(Number(f.tripDays)) && Number(f.tripDays) >= 1 && Number(f.tripDays) <= 60));
  const canPreview = /^[A-Z]{3}$/.test(f.origin) && (!!f.destRegion || /^[A-Z]{3}$/.test(f.destCode)) && f.origin !== destination && validDates;
  const previewBody = {
    origin: f.origin, destination, destination_type: f.destRegion ? "region" : "airport", search_mode: f.searchMode,
    departure_date: f.searchMode === "exact" ? f.departureDate : f.departFrom,
    return_date: f.searchMode === "exact" ? f.returnDate || null : null,
    depart_from: f.searchMode === "flexible" ? f.departFrom : null, depart_to: f.searchMode === "flexible" ? f.departTo : null,
    trip_days: f.searchMode === "flexible" && f.tripDays ? Number(f.tripDays) : null,
    trip_days_flex: Number(f.tripFlex), max_stops: f.maxStops,
  };
  const previewKey = JSON.stringify(previewBody);
  const searchPrices = async (key = previewKey) => {
    const id = ++requestId.current;
    setPreviewLoading(true); setPreviewError(""); setPreview(null);
    try {
      const { data, error } = await supabase.functions.invoke("check-flight-prices", { body: { preview: JSON.parse(key) } });
      if (id !== requestId.current) return;
      if (error || data?.error) throw new Error(data?.error || "Não foi possível consultar preços agora.");
      setPreview(data as Preview);
    } catch (e) {
      if (id === requestId.current) setPreviewError(e instanceof Error ? e.message : "Não foi possível consultar preços agora.");
    } finally { if (id === requestId.current) setPreviewLoading(false); }
  };
  useEffect(() => {
    ++requestId.current;
    setPreview(null); setPreviewLoading(false); setPreviewError("");
    if (!canPreview) return;
    const timer = window.setTimeout(() => { void searchPrices(previewKey); }, 800);
    return () => window.clearTimeout(timer);
  }, [previewKey, canPreview]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireLogin();
    const isRegion = !!f.destRegion;
    const dest = isRegion ? f.destRegion : f.destCode;
    if (!/^[A-Z]{3}$/.test(f.origin)) return fail("Escolha a origem na lista (ou digite um código de 3 letras, ex: GRU).");
    if (!isRegion && !/^[A-Z]{3}$/.test(dest)) return fail("Escolha o destino na lista (cidade, aeroporto ou região) ou digite um código de 3 letras.");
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
    const price = lerReais(f.targetPrice) ?? 0;
    if (!(price > 0)) return fail("Informe o preço-alvo em reais. Ex.: 1500 ou 1.500");
    if (price < 50) return fail("Preço-alvo muito baixo. Confira: \"1.500\" são mil e quinhentos reais.");
    const pax = Math.max(1, Math.min(9, Number(f.passengers) || 1));
    if (f.monitorUntil && (!dataValida(f.monitorUntil) || f.monitorUntil < hojeSP())) return fail("\"Monitorar até\" precisa ser uma data válida a partir de hoje.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return fail("Informe um e-mail válido.");
    if (needsWa && !hasWa) return fail("Configure o WhatsApp no seu perfil para receber por WhatsApp.");
    const trip = tripSel === "__new" ? newTrip.trim() : tripSel === "__none" ? "" : tripSel;
    if (tripSel === "__new" && (trip.length < 1 || trip.length > 60)) return fail("O nome da viagem deve ter de 1 a 60 caracteres.");

    setSaving(true);
    const linha = {
      user_id: user.id, user_email: f.email.trim(), origin: f.origin, destination: dest,
      destination_type: isRegion ? "region" : "airport",
      target_price: price, frequency: f.frequency, max_stops: f.maxStops, checked_baggage: f.checkedBaggage,
      status: "active", notify_channel: f.notifyChannel, trip_name: trip || null, ...extra,
      ...(f.monitorUntil ? { monitor_until: f.monitorUntil } : {}),
      // Alvo unitário (por pessoa) ou total (todos os passageiros), como em Hotéis.
      target_type: f.targetType, passengers: pax,
    };
    let { data: created, error } = await supabase.from("flight_alerts").insert(linha as never).select("id").single();
    // Banco ainda sem as colunas novas: alvo por pessoa e 1 passageiro salva igual (nada se perde).
    if (error && /target_type|passengers|schema cache/i.test(error.message) && f.targetType === "pessoa" && pax === 1) {
      const { target_type: _t, passengers: _p, ...semNovas } = linha;
      ({ data: created, error } = await supabase.from("flight_alerts").insert(semNovas as never).select("id").single());
    }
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
    if (created?.id) {
      const orig = f.origin;
      void supabase.functions.invoke("check-flight-prices", { body: { alert_id: created.id } })
        .then(({ data: r, error: firstError }) => {
          if (firstError || r?.error) { console.error("Primeira busca indisponível", firstError ?? r?.error); return; }
          if (r?.best_price == null) return;
          const pref = getPreferredLink(resultLinkInput(r, orig, dest), engine);
          toast({ title: `Melhor preço: ${brl(r.best_price)}`, description: `Abrir no ${pref.label}`,
            action: <ToastAction altText={`Abrir no ${pref.label}`} onClick={() => window.open(pref.url, "_blank", "noopener,noreferrer")}>Abrir</ToastAction> });
          qc.invalidateQueries({ queryKey: ["alerts"] });
        });
      toast({ title: "Primeira busca iniciada" });
    }
    setF(empty(user.email ?? "", profile?.notify_channel ?? "email"));
    setSavedTrip(trip || null); setTripSel("__none"); setNewTrip("");
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };

  return (
    <Card className="shadow-soft border-border/50 backdrop-blur-sm min-w-0 max-w-full">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="text-xl sm:text-2xl flex items-center gap-2">
          <Plane className="w-6 h-6 text-primary" aria-hidden />
          Criar Alerta de Preço
        </CardTitle>
        <CardDescription>Defina sua rota e preço desejado. Avisaremos quando encontrarmos ofertas!</CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 p-4 pt-0 sm:p-6 sm:pt-0">
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2 min-w-0">
              <Label htmlFor="origin" className="flex items-center gap-2"><MapPin className="w-4 h-4 text-primary" aria-hidden />Origem (cidade ou aeroporto)</Label>
              <PlaceInput id="origin" placeholder="Ex: São Paulo ou GRU" text={f.originText}
                onText={(t) => set("originText", t)}
                onPick={(p, label) => setF((prev) => ({ ...prev, origin: p?.code ?? "", originText: label }))} />
            </div>
            <div className="space-y-2 min-w-0">
              <Label htmlFor="destination" className="flex items-center gap-2"><MapPin className="w-4 h-4 text-secondary" aria-hidden />Destino (cidade, aeroporto ou região)</Label>
              <PlaceInput id="destination" withRegions placeholder="Ex: Lisboa, Orlando ou Europa" text={f.destInput}
                onText={(t) => set("destInput", t)}
                onPick={(p, label) => setF((prev) => ({ ...prev, destInput: label,
                  destRegion: p?.kind === "region" ? p.code : "", destCode: p && p.kind !== "region" ? p.code : "" }))} />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Destino flexível por região">
                {Object.entries(REGIONS).map(([code, r]) => (
                  <button key={code} type="button" aria-pressed={f.destRegion === code}
                    onClick={() => setF((prev) => ({ ...prev, destInput: r.label, destRegion: code, destCode: "" }))}
                    className={`rounded-full border px-2.5 py-0.5 text-xs ${f.destRegion === code ? "border-transparent bg-secondary text-secondary-foreground" : "bg-background"}`}>
                    {r.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Toque numa região para buscar o destino mais barato dentro dela.</p>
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
            <div className="space-y-4 rounded-lg border border-border/50 p-3 sm:p-4">
              <div className="space-y-2">
                <Label htmlFor="month">Atalho: mês inteiro</Label>
                <Input id="month" type="month" min={todayStr().slice(0, 7)} value={f.month} onChange={(e) => pickMonth(e.target.value)} />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="departFrom">Ida entre</Label>
                  <Input id="departFrom" type="date" min={todayStr()} value={f.departFrom} onChange={(e) => setF((p) => ({ ...p, departFrom: e.target.value, month: "" }))} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="departTo">e</Label>
                  <Input id="departTo" type="date" min={f.departFrom || todayStr()} value={f.departTo} onChange={(e) => setF((p) => ({ ...p, departTo: e.target.value, month: "" }))} />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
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

          <div className="space-y-3">
            <Button type="button" className="w-full sm:w-auto" disabled={!canPreview || previewLoading} onClick={() => void searchPrices()}>
              {previewLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Search className="w-4 h-4 mr-2" />}Buscar preços agora
            </Button>
            {previewError && <p role="alert" className="text-sm text-destructive">{previewError}</p>}
            <div className="space-y-2">
              <Label htmlFor="airlines">Companhias preferidas</Label>
              <AirlineMultiSelect id="airlines" options={AIRLINES} value={airlines} onChange={setAirlines} />
            </div>
          </div>

          {(previewLoading || preview) && <section className="space-y-4 border-t pt-5 min-w-0 max-w-full" aria-label="Resultado da busca" aria-live="polite">
            <h3 className="text-lg font-bold">Resultado da busca</h3>
            {previewLoading ? <p className="text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Consultando preços…</p> : preview && (() => {
              const options = (preview.top3?.length ? preview.top3 : preview.offers || []).filter((o) => !airlines.length || !!o.airline && airlines.includes(o.airline)).slice(0, 3);
              const rows = (preview.by_airline || []).filter((r) => !airlines.length || !!r.code && airlines.includes(r.code));
              const wantsReturn = f.searchMode === "flexible" ? !!Number(f.tripDays) : !!f.returnDate;
              const cheapest = [...options].filter((o) => !o.one_way_fallback && (!wantsReturn || !!o.return_at && o.source !== "month_stats")).sort((a, b) => a.price - b.price)[0] ?? null;
              const bestOffer = airlines.length ? cheapest : (preview.offers || []).find((o) => o.price === preview.best_price) ?? cheapest;
              const bestPrice = airlines.length ? cheapest?.price : preview.best_price;
              const flexivel = f.searchMode === "flexible";
              const voltaFlex = flexivel && f.departFrom && Number(f.tripDays) ? new Date(Date.parse(`${f.departFrom}T12:00:00Z`) + Number(f.tripDays) * 864e5).toISOString().slice(0, 10) : null;
              const fallback: FlightOffer = { destination: f.destCode || (preview.offers?.[0]?.destination ?? f.destRegion), depart_at: flexivel ? f.departFrom : f.departureDate, return_at: flexivel ? voltaFlex : f.returnDate || null, price: 0 };
              const linkInput = offerLinkInput(bestOffer ?? fallback, f.origin);
              return <div className="space-y-4">
                <EngineSelect id="engine-preview" />
                {bestPrice != null && <div className="space-y-2 rounded-lg border border-accent/30 bg-accent/5 p-3"><p className="text-xl font-bold text-accent">Melhor preço: {brl(bestPrice)}</p><p className="text-sm font-medium">{bestOffer ? airlineText(bestOffer.airline_name, bestOffer.airline, bestOffer.flight_number_label) : `Companhia: ${preview.best_airline || "Não informada"}`}</p>{bestOffer?.near_date && <NearBadge />}<EngineLinks input={linkInput} size="default" mainLabel="Ver melhor preço" /></div>}
                {preview.period_avg != null && <div className="space-y-2 text-sm"><p>Preço médio no período: <strong>{brl(preview.period_avg)}</strong> · Menor: {brl(preview.period_min ?? preview.period_avg)} ({preview.samples ?? 0} preços)</p><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => set("targetPrice", String(Math.round(preview.period_avg ?? 0)))}>Usar média ({brl(preview.period_avg)})</Button><Button type="button" size="sm" variant="outline" onClick={() => set("targetPrice", String(Math.round((preview.period_avg ?? 0) * .9)))}>Usar 10% abaixo da média</Button></div></div>}
                {(preview.month_stats?.length ?? 0) > 1 && <div className="text-xs text-muted-foreground">{preview.month_stats?.map((m) => <p key={m.month}>{m.month}: média {brl(m.avg)} · menor {brl(m.min)} ({m.samples} preços)</p>)}</div>}
                {options.length ? <><h4 className="font-semibold">3 melhores opções</h4><ul className="space-y-2">{options.map((o, i) => <OfferRow key={`${o.airline}-${o.depart_at}-${i}`} offer={o} origin={f.origin} />)}</ul></> : <div className="space-y-2 text-sm"><p>Nenhuma passagem com esses filtros agora — use a média como referência.</p>{preview.month_stats?.map((m) => <p key={m.month}>Média em {m.month}: {brl(m.avg)} (mín {brl(m.min)})</p>)}<EngineLinks input={linkInput} /></div>}
                <Collapsible className="min-w-0"><CollapsibleTrigger className="group flex items-center gap-1 text-sm font-medium text-primary rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Ver mais opções<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden /></CollapsibleTrigger>
                  <CollapsibleContent className="space-y-3 pt-3"><AirlineTable rows={rows} origin={f.origin} />{NOTES}</CollapsibleContent></Collapsible>
              </div>;
            })()}
          </section>}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="targetPrice" className="flex items-center gap-2"><DollarSign className="w-4 h-4 text-accent" aria-hidden />Preço-Alvo (R$)</Label>
              <Input id="targetPrice" inputMode="decimal" placeholder={f.targetType === "total" ? "Ex: 6000" : "Ex: 1500"} value={f.targetPrice}
                onChange={(e) => set("targetPrice", limparReais(e.target.value))} />
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="targetType" className="text-xs">Valor do alvo</Label>
                  <Select value={f.targetType} onValueChange={(v) => set("targetType", v)}>
                    <SelectTrigger id="targetType"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="pessoa">Por pessoa</SelectItem><SelectItem value="total">Total (todos)</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Passageiros</Label>
                  <CampoNumero aria-label="Passageiros" min={1} max={9} value={f.passengers} onChange={(n) => set("passengers", n)} />
                </div>
              </div>
              {f.targetType === "total" && <p className="text-xs text-muted-foreground">Avisamos quando o preço por pessoa × {f.passengers} passageiro(s) ficar no alvo ou abaixo.</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-2"><Mail className="w-4 h-4 text-primary" aria-hidden />E-mail para Alertas</Label>
              <Input id="email" type="email" placeholder="seu@email.com" value={f.email} onChange={(e) => set("email", e.target.value)} />
            </div>
          </div>
          {preview?.period_min != null && Number(f.targetPrice) > 0 && Number(f.targetPrice) < preview.period_min * .5 && <p className="text-sm text-muted-foreground" role="status">Seu preço-alvo está abaixo de 50% do menor preço encontrado. Talvez seja difícil encontrar uma oferta nesse valor.</p>}

          <Collapsible className="border-t pt-6">
            <CollapsibleTrigger className="group flex w-full items-start justify-between gap-2 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0"><span className="block font-semibold text-sm text-muted-foreground">Preferências Opcionais</span>
                <span className="block text-xs text-muted-foreground">{({ "6h": "A cada 6h", "12h": "A cada 12h", "24h": "1 vez por dia" } as Record<string, string>)[f.frequency] ?? f.frequency} · {({ any: "Qualquer escala", "0": "Voo direto", "1": "Até 1 escala", "2": "Até 2 escalas" } as Record<string, string>)[f.maxStops] ?? f.maxStops} · {({ any: "Qualquer bagagem", included: "Bagagem incluída", "not-required": "Sem bagagem" } as Record<string, string>)[f.checkedBaggage] ?? f.checkedBaggage}</span></span>
              <ChevronDown className="h-4 w-4 mt-0.5 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="monitorUntil">Monitorar até (opcional)</Label>
                <Input id="monitorUntil" type="date" min={todayStr()} value={f.monitorUntil} onChange={(e) => set("monitorUntil", e.target.value)} />
                <p className="text-xs text-muted-foreground">Depois dessa data o alerta é pausado sozinho. Vazio = até a data da viagem.</p>
              </div>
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
            </CollapsibleContent>
          </Collapsible>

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

          {user && <div className="space-y-2">
            <Label htmlFor="trip" className="flex items-center gap-2"><FolderPlus className="w-4 h-4" aria-hidden />Viagem (opcional)</Label>
            <Select value={tripSel} onValueChange={setTripSel}>
              <SelectTrigger id="trip"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">Sem viagem</SelectItem>
                {trips.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                <SelectItem value="__new">+ Nova viagem</SelectItem>
              </SelectContent>
            </Select>
            {tripSel === "__new" && <Input aria-label="Nome da nova viagem" maxLength={60} placeholder="Ex: Viagem Outubro" value={newTrip} onChange={(e) => setNewTrip(e.target.value)} />}
          </div>}
          {savedTrip && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/50 p-3 text-sm" role="status"><span className="flex-1">Alerta salvo na viagem <strong>{savedTrip}</strong>.</span><Button type="button" size="sm" variant="outline" onClick={() => { setTripSel(savedTrip); setSavedTrip(null); document.getElementById("origin")?.focus(); }}>Criar outro alerta nesta viagem</Button></div>}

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
