import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { hojeSP } from "@/lib/datas";
import AlertForm from "@/components/AlertForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Bell, Pause, Play, Trash2, TrendingDown, Mail, MessageCircle, Search, Loader2, ChevronDown, FolderOpen, Pencil, Ungroup, FolderInput, FolderPlus } from "lucide-react";
import { useState } from "react";
import { regionLabel } from "@/lib/regions";
import { LineChart, Line, ResponsiveContainer, Tooltip, YAxis, ReferenceLine } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { usePreferredEngine } from "@/hooks/usePreferredEngine";
import OfferCard, { AirlineTable, EngineLinks, EngineSelect, NOTES, airlineText, offerLinkInput, resultLinkInput, type AirlinePrice, type FlightOffer, type SearchResult } from "@/components/OfferCard";
import { brl, getPreferredLink } from "@/lib/flightLinks";
import { alvoPorPessoaVoo, atingiuAlvoVoo, rotuloAlvoVoo, valorParaAlvoVoo } from "@/lib/alvo";
import { salesMayNotBeOpen } from "@/lib/alertAvailability";
import { ToastAction } from "@/components/ui/toast";
import { Checkbox } from "@/components/ui/checkbox";
import { ChaveAgrupar, COR_SITUACAO, LegendaSituacao, MODOS_AGRUPAR, ORDEM_SITUACAO, PrecoDestaque, Segmentado, encerrado, paradoPorOutroMotivo, TXT_AVISADO, gravarPreferencia, lerPreferencia, pctAlvo, situacaoPreco, type ModoAgrupar } from "@/components/PriceVisuals";
import { periodoVoo, precoAlternativoVoo } from "@/lib/agruparAlertas";
import { passageirosDe } from "@/lib/alvo";
import { ExternalLink, ChevronUp } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import PeriodoDialog from "@/components/PeriodoDialog";

type Offer = FlightOffer;
type MonthStat = { month: string; avg: number; min: number; samples: number };
type Alert = {
  id: string; origin: string; destination: string; departure_date: string | null; return_date: string | null;
  target_price: number; target_type?: string | null; passengers?: number | null; last_price: number | null; last_checked_at: string | null; status: string; frequency: string; notify_channel: string;
  destination_type: string; search_mode: string; depart_from: string | null; depart_to: string | null; trip_days: number | null; trip_days_flex: number;
  last_offers: Offer[] | null; month_stats: MonthStat[] | null; trip_name: string | null; serpapi_status?: string | null;
  monitor_until?: string | null;
};
type Hist = { alert_id: string; price: number; checked_at: string };
type Group = { key: string; name: string | null; alerts: Alert[]; nextDate: string; label?: string };

const NONE = "__none";
const NEW = "__new";
const fmtDate = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("pt-BR") : "—");
const monthName = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const freqLabel: Record<string, string> = { "6h": "a cada 6h", "12h": "a cada 12h", "24h": "1x por dia" };
const statusInfo: Record<string, { label: string; cls: string }> = {
  active: { label: "Ativo", cls: "" },
  paused: { label: "Pausado", cls: "bg-muted text-muted-foreground" },
  triggered: { label: "Alvo atingido", cls: "bg-gradient-success text-accent-foreground" },
};
const departOf = (a: Alert) => a.search_mode === "flexible" ? (a.depart_from ?? a.departure_date) : a.departure_date;
const cheapestOffer = (a: Alert) => [...(a.last_offers ?? [])].filter((o) => !o.one_way_fallback && (!(a.search_mode === "flexible" ? a.trip_days : a.return_date) || !!o.return_at && o.source !== "month_stats")).sort((x, y) => x.price - y.price)[0];
const destLabel = (a: Alert) => a.destination_type === "region" ? regionLabel(a.destination) : a.destination;

/** Agrupa por trip_name; viagens pela data de ida mais próxima (futuras primeiro) e "Sem viagem" por último. */
function groupAlerts(alerts: Alert[]): Group[] {
  const today = hojeSP();
  const map = new Map<string, Group>();
  for (const a of alerts) {
    const key = a.trip_name ?? NONE;
    if (!map.has(key)) map.set(key, { key, name: a.trip_name, alerts: [], nextDate: "" });
    map.get(key)!.alerts.push(a);
  }
  const rank = (g: Group) => {
    const dates = g.alerts.map(departOf).filter(Boolean) as string[];
    const future = dates.filter((d) => d >= today).sort();
    return future[0] ?? (dates.sort()[0] ? `9${dates.sort()[0]}` : "99999");
  };
  for (const g of map.values()) g.nextDate = rank(g);
  return [...map.values()].sort((x, y) => (x.key === NONE ? 1 : 0) - (y.key === NONE ? 1 : 0) || x.nextDate.localeCompare(y.nextDate));
}

/** Alertas de passagem do usuário + histórico (mesma consulta usada pelas abas da página). */
export function useFlightAlerts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["alerts", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data: alerts, error } = await supabase.from("flight_alerts").select("*").order("departure_date", { ascending: true });
      if (error) throw error;
      const ids = (alerts ?? []).map((a) => a.id);
      let hist: Hist[] = [];
      if (ids.length) {
        // Os MAIS RECENTES (últimos 120 dias): o banco devolve no máximo 1000 linhas por consulta.
        const { data: h, error: eh } = await supabase.from("flight_price_history").select("alert_id, price, checked_at")
          .in("alert_id", ids).gte("checked_at", new Date(Date.now() - 120 * 864e5).toISOString())
          .order("checked_at", { ascending: false }).limit(1000);
        if (eh) throw eh;
        hist = ((h ?? []) as Hist[]).reverse();
      }
      return { alerts: (alerts ?? []) as unknown as Alert[], hist };
    },
  });
}
export type FlightAlert = Alert;
export { cheapestOffer, destLabel, departOf };

type DialogState = { mode: "rename"; group: Group } | { mode: "move"; alert: Alert } | null;

const AlertsPanel = ({ onOpenProfile }: { onOpenProfile?: () => void } = {}) => {
  const [editando, setEditando] = useState<Alert | null>(null); // "Editar": formulário completo, como ao criar
  const { user } = useAuth();
  const { toast } = useToast();
  const { engine } = usePreferredEngine();
  const qc = useQueryClient();

  const { data, isLoading, isError, refetch } = useFlightAlerts();

  const [busyGroup, setBusyGroup] = useState<string | null>(null);
  const [openOffers, setOpenOffers] = useState<Record<string, boolean>>({});
  // Cada alerta começa resumido (como na aba Ofertas); a seta abre gráfico, melhores opções e ações.
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [periodo, setPeriodo] = useState<Alert | null>(null);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<string>("all");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [nameInput, setNameInput] = useState("");
  const [moveSel, setMoveSel] = useState(NONE);
  const [saving, setSaving] = useState(false);
  const [confirmBox, setConfirmBox] = useState<{ title: string; desc: string; action: string; destructive?: boolean; run: () => Promise<void> } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSel, setNewSel] = useState<Record<string, boolean>>({});
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("passagens-agrupar", "viagem"));
  const [ordem, setOrdemState] = useState<"data" | "preco">(() => lerPreferencia("passagens-ordem", "data"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("passagens-agrupar", v); };
  const setOrdem = (v: "data" | "preco") => { setOrdemState(v); gravarPreferencia("passagens-ordem", v); };

  if (!user) return null;

  const alerts = data?.alerts ?? [];
  const activeCount = alerts.filter((a) => a.status === "active").length;
  const groups = groupAlerts(alerts);
  const tripNames = groups.filter((g) => g.name).map((g) => g.name as string).sort((a, b) => a.localeCompare(b, "pt-BR"));
  // Alvo por pessoa ou total (preço por pessoa × passageiros), como em Hotéis.
  const sitOf = (a: Alert) => situacaoPreco(valorParaAlvoVoo(a, a.last_price), Number(a.target_price), paradoPorOutroMotivo(a));
  const ordenar = (lista: Alert[]) => ordem === "preco"
    ? [...lista].sort((x, y) => (x.last_price == null ? 1 : 0) - (y.last_price == null ? 1 : 0) || Number(x.last_price ?? 0) - Number(y.last_price ?? 0))
    : lista;
  const viewGroups: Group[] = (modo === "viagem" ? groups
    : modo === "lista" ? [{ key: "__todos", name: null, label: "Todos os alertas", alerts, nextDate: "" }]
    : modo === "situacao" ? ORDEM_SITUACAO.map((k) => ({ key: `__sit_${k}`, name: null, label: COR_SITUACAO[k].rotulo, alerts: alerts.filter((a) => sitOf(a) === k), nextDate: "" })).filter((g) => g.alerts.length)
    : [...new Set(alerts.map(destLabel))].sort((x, y) => x.localeCompare(y, "pt-BR")).map((d) => ({ key: `__dest_${d}`, name: null, label: d, alerts: alerts.filter((a) => destLabel(a) === d), nextDate: "" }))
  ).map((g) => ({ ...g, alerts: ordenar(g.alerts) }));
  const shown = modo !== "viagem" || filter === "all" ? viewGroups : viewGroups.filter((g) => g.key === filter);
  // "Buscar agora" (de qualquer grupo) busca TODOS os alertas da tela (sem filtro = todos), não só os daquele grupo.
  const todosNaTela: Group = { key: "__buscar_todos", name: null, label: "Todos", nextDate: "",
    alerts: [...new Map((shown.length ? shown : viewGroups).flatMap((g) => g.alerts).map((a) => [a.id, a])).values()] };
  const refresh = () => qc.invalidateQueries({ queryKey: ["alerts"] });
  const salvarPeriodo = async (a: Alert, d: string | null) => {
    const { error } = await supabase.from("flight_alerts").update({ monitor_until: d } as never).eq("id", a.id);
    toast(error ? { title: "Não foi possível salvar o período", variant: "destructive" } : { title: d ? `Monitorando até ${fmtDate(d)}` : "Período removido" });
    if (!error) setPeriodo(null);
    refresh();
  };
  const validName = (s: string) => { const t = s.trim(); return t.length >= 1 && t.length <= 60 ? t : null; };

  const searchGroup = async (g: Group) => {
    setBusyGroup(g.key);
    const total = g.alerts.length;
    const t = toast({ title: `Atualizando 1 de ${total}…` });
    let best: { price: number; r: SearchResult; a: Alert } | null = null;
    let fails = 0;
    for (let i = 0; i < total; i++) {
      const a = g.alerts[i];
      t.update({ id: t.id, title: `Atualizando ${i + 1} de ${total}…`, description: `${a.origin} → ${destLabel(a)}` });
      const { data: r, error } = await supabase.functions.invoke("check-flight-prices", { body: { alert_id: a.id } });
      if (error || r?.error) { fails++; continue; }
      if (r?.best_price != null && (!best || r.best_price < best.price)) best = { price: Number(r.best_price), r, a };
    }
    setBusyGroup(null);
    refresh();
    const failTxt = fails ? ` · ${fails} sem resposta` : "";
    if (best) {
      const pref = getPreferredLink(resultLinkInput(best.r, best.a.origin, best.a.destination), engine);
      t.update({ id: t.id, title: `Menor preço do grupo: ${brl(best.price)}`,
        description: `${best.a.origin} → ${destLabel(best.a)} · ${total} alerta(s) atualizado(s)${failTxt}`,
        action: <ToastAction altText={`Abrir no ${pref.label}`} onClick={() => window.open(pref.url, "_blank", "noopener,noreferrer")}>Abrir</ToastAction> });
    } else {
      t.update({ id: t.id, title: fails === total ? "Não foi possível buscar agora" : "Nenhuma passagem encontrada com esses filtros.",
        description: fails === total ? "Tente novamente em instantes." : `${total} alerta(s) verificado(s)${failTxt}`, variant: fails === total ? "destructive" : "default" });
    }
  };

  const toggle = async (a: Alert) => {
    const next = a.status === "active" ? "paused" : "active";
    const { error } = await supabase.from("flight_alerts").update({ status: next, ...(next === "active" && encerrado(a.monitor_until) ? { monitor_until: null } : {}) } as never).eq("id", a.id);
    if (error) toast({ title: "Não foi possível alterar", description: error.message.includes("Limite") ? "Você já tem 10 alertas ativos." : "Tente novamente.", variant: "destructive" });
    refresh();
  };

  const pauseGroup = async (g: Group) => {
    const ids = g.alerts.filter((a) => a.status === "active").map((a) => a.id);
    if (!ids.length) return;
    const { error } = await supabase.from("flight_alerts").update({ status: "paused" }).in("id", ids);
    toast(error ? { title: "Não foi possível pausar", description: "Tente novamente.", variant: "destructive" } : { title: `${ids.length} alerta(s) pausado(s)` });
    refresh();
  };

  const reactivateGroup = async (g: Group) => {
    // Inclui os encerrados ("monitorar até" vencido): reativa e apaga a data vencida, senão a pausa automática pausa de novo.
    const targets = g.alerts.filter((a) => a.status !== "active" || encerrado(a.monitor_until));
    if (!targets.length) return;
    let slots = Math.max(0, 10 - activeCount);
    let ok = 0, failed = 0;
    for (const a of targets) {
      const jaAtivo = a.status === "active";
      if (!jaAtivo && slots <= 0) { failed++; continue; }
      const { error } = await supabase.from("flight_alerts").update({ status: "active", ...(encerrado(a.monitor_until) ? { monitor_until: null } : {}) } as never).eq("id", a.id);
      if (error) failed++; else { ok++; if (!jaAtivo) slots--; }
    }
    toast(failed
      ? { title: ok ? `${ok} reativado(s), ${failed} não` : "Nenhum alerta reativado", description: `${failed} alerta(s) não puderam ser reativados: o limite é de 10 alertas ativos.`, variant: "destructive" }
      : { title: `${ok} alerta(s) reativado(s)` });
    refresh();
  };

  const ungroup = async (g: Group) => {
    if (!confirm(`Desfazer a viagem "${g.name}"? Os alertas continuam salvos em "Sem viagem".`)) return;
    const { error } = await supabase.from("flight_alerts").update({ trip_name: null }).in("id", g.alerts.map((a) => a.id));
    toast(error ? { title: "Erro ao desfazer a viagem", variant: "destructive" } : { title: "Viagem desfeita" });
    if (filter === g.key) setFilter("all");
    refresh();
  };

  const remove = async (a: Alert) => {
    if (!confirm(`Excluir o alerta ${a.origin} → ${a.destination}?`)) return;
    const { error } = await supabase.from("flight_alerts").delete().eq("id", a.id);
    toast(error ? { title: "Erro ao excluir", variant: "destructive" } : { title: "Alerta excluído" });
    refresh();
  };

  const deleteGroup = (g: Group) => setConfirmBox({
    title: "Excluir viagem",
    desc: `Excluir a viagem "${g.name}" e os ${g.alerts.length} alertas dela? Esta ação não pode ser desfeita.`,
    action: "Excluir", destructive: true,
    run: async () => {
      // O histórico (flight_price_history) sai junto por FK em cascata.
      const { error } = await supabase.from("flight_alerts").delete().in("id", g.alerts.map((a) => a.id));
      toast(error ? { title: "Erro ao excluir a viagem", description: "Tente novamente.", variant: "destructive" } : { title: `Viagem "${g.name}" excluída` });
      if (!error && filter === g.key) setFilter("all");
      refresh();
    },
  });

  const nameTaken = (name: string, except?: string | null) => tripNames.some((n) => n.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR") && n !== except);

  const openNew = () => { setNewName(""); setNewSel({}); setNewOpen(true); };
  const saveNew = async () => {
    const name = validName(newName);
    if (!name) return toast({ title: "Nome inválido", description: "Use de 1 a 60 caracteres.", variant: "destructive" });
    if (nameTaken(name)) return toast({ title: "Nome já usado", description: "Já existe uma viagem com esse nome.", variant: "destructive" });
    const ids = Object.keys(newSel).filter((k) => newSel[k]);
    if (!ids.length) return toast({ title: "Selecione ao menos 1 alerta", variant: "destructive" });
    setSaving(true);
    const { error } = await supabase.from("flight_alerts").update({ trip_name: name }).in("id", ids);
    setSaving(false);
    if (error) return toast({ title: "Não foi possível criar a viagem", variant: "destructive" });
    toast({ title: `Viagem "${name}" criada` });
    setNewOpen(false);
    refresh();
  };

  const openRename = (g: Group) => { setNameInput(g.name ?? ""); setDialog({ mode: "rename", group: g }); };
  const openMove = (a: Alert) => { setMoveSel(a.trip_name ?? NONE); setNameInput(""); setDialog({ mode: "move", alert: a }); };

  const saveDialog = async () => {
    if (!dialog) return;
    let name: string | null;
    if (dialog.mode === "rename" || moveSel === NEW) {
      name = validName(nameInput);
      if (!name) return toast({ title: "Nome inválido", description: "Use de 1 a 60 caracteres.", variant: "destructive" });
    } else name = moveSel === NONE ? null : moveSel;
    if (dialog.mode === "rename" && name && nameTaken(name, dialog.group.name)) {
      const existing = tripNames.find((n) => n.toLocaleLowerCase("pt-BR") === name!.toLocaleLowerCase("pt-BR"))!;
      const d = dialog;
      setConfirmBox({
        title: "Juntar viagens?",
        desc: `Já existe a viagem "${existing}". Deseja juntar "${d.group.name}" com ela?`,
        action: "Juntar",
        run: async () => {
          const { error } = await supabase.from("flight_alerts").update({ trip_name: existing }).in("id", d.group.alerts.map((a) => a.id));
          toast(error ? { title: "Não foi possível juntar", variant: "destructive" } : { title: `Viagens juntadas em "${existing}"` });
          if (!error) { setDialog(null); if (filter === d.group.key) setFilter(existing); }
          refresh();
        },
      });
      return;
    }
    setSaving(true);
    const ids = dialog.mode === "rename" ? dialog.group.alerts.map((a) => a.id) : [dialog.alert.id];
    const { error } = await supabase.from("flight_alerts").update({ trip_name: name }).in("id", ids);
    setSaving(false);
    if (error) return toast({ title: "Não foi possível salvar", description: "Tente novamente.", variant: "destructive" });
    toast({ title: dialog.mode === "rename" ? "Viagem renomeada" : name ? `Movido para "${name}"` : "Movido para Sem viagem" });
    if (dialog.mode === "rename" && filter === dialog.group.key && name) setFilter(name);
    setDialog(null);
    refresh();
  };

  /** Alerta resumido, no padrão da aba Ofertas; a seta abre o alerta completo. */
  const renderResumo = (a: Alert) => {
    const best = cheapestOffer(a);
    const sit = sitOf(a);
    const pct = pctAlvo(valorParaAlvoVoo(a, a.last_price), Number(a.target_price));
    const pax = passageirosDe(a);
    const link = best ? getPreferredLink(offerLinkInput(best, a.origin), engine) : null;
    const fmtD = (d: string | null | undefined) => (d ? fmtDate(d.slice(0, 10)) : "—");
    return (
      <div key={a.id} className={`space-y-2 rounded-lg p-3 text-sm min-w-0 ${COR_SITUACAO[sit].cartao}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold"><span className="font-mono text-primary">{a.origin}</span> → {best?.city || destLabel(a)}{a.destination_type === "region" ? <span className="text-xs font-normal text-muted-foreground"> ({destLabel(a)})</span> : null}</p>
            <p className="text-xs">{best ? `Ida ${fmtD(best.depart_at)}${best.return_at ? ` · Volta ${fmtD(best.return_at)}` : " · Só ida"}` : periodoVoo(a)}</p>
            {best && <p className="text-xs text-muted-foreground">{airlineText(best.airline_name, best.airline, best.flight_number_label).replace(/^Companhia: /, "")}{best.source === "combo_one_way" ? " · ida e volta separadas" : ""}</p>}
          </div>
          <PrecoDestaque valor={a.last_price != null ? brl(Number(a.last_price) * pax) : null} situacao={sit}
            rotulo={`melhor · total · ${pax} pessoa${pax > 1 ? "s" : ""}`} detalhe={a.last_price != null ? `${brl(Number(a.last_price))}/pessoa` : null}
            semPreco={precoAlternativoVoo(a, brl)} />
        </div>
        <p className={`text-xs font-medium ${COR_SITUACAO[sit].texto}`}>
          {a.status === "paused" ? "Pausado" : encerrado(a.monitor_until) ? "Período de monitoramento encerrado" : `${COR_SITUACAO[sit].rotulo}${a.status === "triggered" ? TXT_AVISADO : ""}`}
          {pct != null && sit !== "pausado" ? ` · ${pct > 0 ? "+" : ""}${pct}% do alvo de ${rotuloAlvoVoo(a, brl)}` : ""}{a.trip_name ? ` · ${a.trip_name}` : ""}
        </p>
        <div className="flex items-center justify-between gap-2">
          {link ? <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">Ver no {link.label} <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> : <span />}
          <Button type="button" size="sm" variant="outline" className="h-8" aria-expanded={false} onClick={() => setAbertos((o) => ({ ...o, [a.id]: true }))}>
            Detalhes <ChevronDown className="ml-1 h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  };

  const renderAlert = (a: Alert, embutido = false) => {
    if (!embutido && !abertos[a.id]) return renderResumo(a);
    const series = (data?.hist ?? []).filter((h) => h.alert_id === a.id).map((h) => ({ price: Number(h.price), t: h.checked_at }));
    const st = statusInfo[a.status] ?? statusInfo.active;
    const hit = atingiuAlvoVoo(a, a.last_price);
    const offers = (a.last_offers ?? []).slice(0, 5);
    const best = cheapestOffer(a);
    const stats = a.month_stats ?? [];
    const isOpen = !!openOffers[a.id];
    const sit = sitOf(a);
    const pct = pctAlvo(valorParaAlvoVoo(a, a.last_price), Number(a.target_price));
    const corpo = (
      <>
          <p className={`text-sm font-semibold ${COR_SITUACAO[sit].texto}`}>
            {encerrado(a.monitor_until) ? "Período de monitoramento encerrado" : `${COR_SITUACAO[sit].rotulo}${a.status === "triggered" ? TXT_AVISADO : ""}`}
            {pct != null && sit !== "pausado" ? ` · ${pct > 0 ? "+" : ""}${pct}% do alvo` : ""}
            <span className="font-normal text-muted-foreground"> · monitora até {a.monitor_until ? fmtDate(a.monitor_until) : "a data da viagem"}</span>
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
            <div><p className="text-muted-foreground mb-1">Preço-alvo</p><p className="font-bold text-accent">{rotuloAlvoVoo(a, brl)}</p></div>
            <div>
              <p className="text-muted-foreground mb-1">Último preço</p>
              <p className="font-bold flex items-center gap-1">
                {a.last_price != null ? brl(a.last_price) : <span className="text-xs font-normal text-muted-foreground">{precoAlternativoVoo(a, brl) ?? "—"}</span>}
                {hit && <TrendingDown className="w-4 h-4 text-accent" aria-label="abaixo do alvo" />}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground mb-1">Última verificação</p>
              <p className="font-medium">{a.last_checked_at ? new Date(a.last_checked_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Aguardando"}</p>
            </div>
          </div>

          {a.serpapi_status === "monthly_limit" && <p className="text-xs text-muted-foreground" role="status">Reserva Google Voos: limite do mês atingido</p>}
          {best && <div className="space-y-1"><p className="text-sm font-medium">{airlineText(best.airline_name, best.airline, best.flight_number_label)}</p>{best.source === "google_live" && <Badge variant="outline">Google Voos (ao vivo)</Badge>}<EngineLinks input={offerLinkInput(best, a.origin)} price={best.price} mainLabel="Ver melhor preço" /></div>}
          {a.last_checked_at && !offers.length && !stats.length && <div className="space-y-2 text-sm" role="status">
            <p className="text-muted-foreground">Sem preços na fonte para essas datas ainda — continuamos verificando{salesMayNotBeOpen(departOf(a)) ? "; as vendas costumam abrir ~11 meses antes" : ""}</p>
            <EngineLinks input={{ origin: a.origin, destination: a.destination, depart_at: departOf(a), return_at: a.search_mode === "flexible" && a.trip_days && departOf(a) ? new Date(new Date(departOf(a) ?? "").getTime() + a.trip_days * 864e5).toISOString().slice(0, 10) : a.return_date }} />
          </div>}
          <div className="h-20 rounded-lg bg-muted/40 p-1" aria-label="Histórico de preços">
            {series.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <YAxis hide domain={["auto", "auto"]} />
                  <ReferenceLine y={alvoPorPessoaVoo(a) ?? Number(a.target_price)} stroke="hsl(var(--accent))" strokeDasharray="4 4" />
                  <Tooltip formatter={(v: number) => brl(v)} labelFormatter={(_, p) => p?.[0] ? new Date(p[0].payload.t).toLocaleString("pt-BR") : ""}
                    contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                  <Line type="monotone" dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="h-full flex items-center justify-center text-xs text-muted-foreground">O gráfico aparece após duas verificações</p>
            )}
          </div>

          {(offers.length > 0 || stats.length > 0) && (
            <div className="rounded-lg border border-border/50">
              <Button type="button" variant="ghost" className={`w-full flex items-center justify-between px-3 py-2 text-sm font-semibold ${isOpen ? "bg-green-700 text-white hover:bg-green-800 hover:text-white" : "bg-green-100 text-green-900 hover:bg-green-200 hover:text-green-900"}`}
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
                      if (!map[key] || o.price < map[key].price) map[key] = { code: o.airline, name: o.airline_name, site: o.airline_site, price: o.price, depart: o.depart_at, return: o.return_at, transfers: o.transfers, stops: o.stops_out, destination: o.destination, city: o.city, flight_number_label: o.flight_number_label, near_date: o.near_date, one_way_fallback: o.one_way_fallback, google_flights_url: o.google_flights_url, skyscanner_url: o.skyscanner_url, momondo_url: o.momondo_url, kayak_url: o.kayak_url, decolar_url: o.decolar_url };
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
          )}

          <div className="flex flex-wrap gap-2 pt-2 border-t">
            <Button size="sm" variant="outline" className="flex-1" onClick={() => openMove(a)}>
              <FolderInput className="w-4 h-4 mr-1 shrink-0" aria-hidden />Mover
            </Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => setEditando(a)}><Pencil className="w-4 h-4 mr-1" aria-hidden />Editar</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => setPeriodo(a)}>Período</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => toggle(a)}>
              {a.status === "active" ? <><Pause className="w-4 h-4 mr-1" aria-hidden />Pausar</> : <><Play className="w-4 h-4 mr-1" aria-hidden />Reativar</>}
            </Button>
            <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => remove(a)} aria-label="Excluir alerta">
              <Trash2 className="w-4 h-4" aria-hidden />
            </Button>
          </div>
      </>
    );
    if (embutido) return <div key={a.id} className="space-y-4">{corpo}</div>;
    return (
      <Card key={a.id} className={`shadow-soft min-w-0 ${COR_SITUACAO[sit].cartao}`}>
        <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <CardTitle className="text-lg sm:text-xl flex flex-wrap items-center gap-2">
                <span className="font-mono text-primary">{a.origin}</span>
                <span className="text-muted-foreground" aria-label="para">→</span>
                <span className={a.destination_type === "region" ? "text-secondary" : "font-mono text-secondary"}>{destLabel(a)}</span>
              </CardTitle>
              <CardDescription>
                {a.search_mode === "flexible"
                  ? `Ida entre ${fmtDate(a.depart_from)} e ${fmtDate(a.depart_to)}${a.trip_days ? ` · ${a.trip_days} dias ±${a.trip_days_flex}` : " · Só ida"}`
                  : `Ida ${fmtDate(a.departure_date)}${a.return_date ? ` · Volta ${fmtDate(a.return_date)}` : " · Só ida"}`} · {freqLabel[a.frequency] ?? a.frequency}
              </CardDescription>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <PrecoDestaque valor={a.last_price != null ? brl(Number(a.last_price)) : null} rotulo="último preço" situacao={sit} semPreco={precoAlternativoVoo(a, brl)} />
              <Badge variant={a.status === "active" ? "default" : "secondary"} className={st.cls}>{st.label}</Badge>
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-expanded onClick={() => setAbertos((o) => ({ ...o, [a.id]: false }))}><ChevronUp className="mr-1 h-4 w-4" aria-hidden />Recolher</Button>
              <span className="flex items-center gap-1 text-xs text-muted-foreground" title="Canal de aviso">
                {a.notify_channel !== "whatsapp" && <Mail className="w-3.5 h-3.5" aria-hidden />}
                {a.notify_channel !== "email" && <MessageCircle className="w-3.5 h-3.5" aria-hidden />}
                {a.notify_channel === "both" ? "E-mail e WhatsApp" : a.notify_channel === "whatsapp" ? "WhatsApp" : "E-mail"}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
          {corpo}
        </CardContent>
      </Card>
    );
  };

  const renderGroup = (g: Group) => {
    const isClosed = !!closed[g.key];
    const priced = g.alerts.filter((a) => a.last_price != null).sort((x, y) => Number(x.last_price) - Number(y.last_price));
    const low = priced[0];
    const lowOffer = low ? cheapestOffer(low) : undefined;
    const active = g.alerts.filter((a) => a.status === "active").length;
    const paused = g.alerts.filter((a) => a.status === "paused").length;
    const triggered = g.alerts.filter((a) => a.status === "triggered").length;
    const statusTxt = [active && `${active} ativo(s)`, paused && `${paused} pausado(s)`, triggered && `${triggered} no alvo (avisado)`].filter(Boolean).join(" · ");
    const running = busyGroup !== null;
    const title = g.label ?? g.name ?? "Sem viagem";
    const headingId = `grupo-${g.key.replace(/[^a-z0-9]/gi, "-")}`;
    return (
      <section key={g.key} className="rounded-xl border border-border/60 bg-card/40 min-w-0" aria-labelledby={headingId}>
        <div className="p-3 sm:p-4 space-y-3">
          <button type="button" className="w-full flex items-start justify-between gap-3 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={!isClosed} onClick={() => setClosed((c) => ({ ...c, [g.key]: !isClosed }))}>
            <div className="min-w-0 space-y-1">
              <h3 id={headingId} className="text-lg font-semibold flex flex-wrap items-center gap-2">
                <FolderOpen className="w-5 h-5 text-primary shrink-0" aria-hidden />
                <span className="break-words">{title}</span>
                <Badge variant="secondary">{g.alerts.length} alerta(s)</Badge>
              </h3>
              <p className="text-sm text-muted-foreground">
                {low ? <>Menor preço: <strong className="text-foreground">{brl(Number(low.last_price))}</strong> · {low.origin} → {destLabel(low)}
                  {lowOffer ? ` · ${airlineText(lowOffer.airline_name, lowOffer.airline, lowOffer.flight_number_label).replace(/^Companhia: /, "")}` : ""}</> : "Ainda sem preço"}
              </p>
              {statusTxt && <p className="text-xs text-muted-foreground">{statusTxt}</p>}
            </div>
            <ChevronDown className={`w-5 h-5 mt-1 shrink-0 transition-transform ${isClosed ? "" : "rotate-180"}`} aria-hidden />
          </button>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="flex-1 min-w-[140px] sm:flex-none" onClick={() => searchGroup(todosNaTela)} disabled={busyGroup !== null}>
              {running ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden /> : <Search className="w-4 h-4 mr-1" aria-hidden />}Buscar agora
            </Button>
            <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => pauseGroup(g)} disabled={!g.alerts.some((a) => a.status === "active")}>
              <Pause className="w-4 h-4 mr-1" aria-hidden />Pausar todos
            </Button>
            <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => reactivateGroup(g)} disabled={!g.alerts.some((a) => a.status !== "active" || encerrado(a.monitor_until))}>
              <Play className="w-4 h-4 mr-1" aria-hidden />Reativar todos
            </Button>
            {modo === "viagem" && g.name && <>
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => openRename(g)}><Pencil className="w-4 h-4 mr-1" aria-hidden />Renomear</Button>
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => ungroup(g)}><Ungroup className="w-4 h-4 mr-1" aria-hidden />Desfazer viagem</Button>
              <Button size="sm" variant="destructive" className="flex-1 sm:flex-none" onClick={() => deleteGroup(g)}><Trash2 className="w-4 h-4 mr-1" aria-hidden />Excluir grupo</Button>
            </>}
          </div>
        </div>
        {!isClosed && <div className="grid gap-4 p-2 sm:p-4 pt-0 sm:pt-0">{g.alerts.map((a) => renderAlert(a))}</div>}
      </section>
    );
  };

  const lastCheck = alerts.filter((x) => x.last_checked_at).map((x) => new Date(x.last_checked_at!).getTime());

  return (
    <section className="space-y-6 min-w-0" aria-labelledby="meus-alertas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="meus-alertas" className="text-2xl sm:text-3xl font-bold flex items-center gap-2">
            <Bell className="w-7 h-7 text-primary" aria-hidden /> Meus alertas
          </h2>
          <p className="text-muted-foreground mt-1">Preços atualizados automaticamente de hora em hora{lastCheck.length ? ` · última verificação ${new Date(Math.max(...lastCheck)).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}</p>
          <div className="mt-2"><EngineSelect id="engine-panel" /></div>
        </div>
        <div className="flex items-center gap-2">
          {alerts.length > 0 && <Button size="sm" onClick={openNew}><FolderPlus className="w-4 h-4 mr-1" aria-hidden />Nova viagem</Button>}
          <Badge variant="secondary" className="text-base px-4 py-2">{activeCount}/10 ativos</Badge>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2 rounded-xl border bg-card/60 p-3">
          <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Destino" />
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Ordenar</span><Segmentado rotulo="Ordenar alertas" opcoes={[{ id: "data", nome: "Data da viagem" }, { id: "preco", nome: "Menor preço" }]} valor={ordem} onChange={(v) => setOrdem(v as "data" | "preco")} /></div>
          <LegendaSituacao />
        </div>
      )}

      {modo === "viagem" && groups.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por viagem">
          {[{ k: "all", l: "Todas" }, ...tripNames.map((n) => ({ k: n, l: n })), ...(groups.some((g) => g.key === NONE) ? [{ k: NONE, l: "Sem viagem" }] : [])].map((o) => (
            <Button key={o.k} size="sm" variant={filter === o.k ? "default" : "outline"} aria-pressed={filter === o.k} onClick={() => setFilter(o.k)} className="max-w-full truncate">{o.l}</Button>
          ))}
        </div>
      )}

      {isError ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar seus alertas. <button type="button" className="underline" onClick={() => refetch()}>Tentar de novo</button></p>
      ) : isLoading ? (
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
        <div className="space-y-5">{(shown.length ? shown : viewGroups).map(renderGroup)}</div>
      )}

      <Dialog open={!!editando} onOpenChange={(o) => !o && setEditando(null)}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto p-0">
          <DialogHeader className="sr-only"><DialogTitle>Editar alerta</DialogTitle><DialogDescription>Altere qualquer informação do alerta.</DialogDescription></DialogHeader>
          {editando && <AlertForm key={editando.id} editar={editando} onFechar={() => setEditando(null)} onRequireLogin={() => setEditando(null)} onOpenProfile={() => onOpenProfile?.()} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog?.mode === "rename" ? "Renomear viagem" : "Mover para viagem"}</DialogTitle>
            <DialogDescription>
              {dialog?.mode === "rename" ? "O novo nome vale para todos os alertas desta viagem." : dialog?.mode === "move" ? `${dialog.alert.origin} → ${destLabel(dialog.alert)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveDialog(); }}>
            {dialog?.mode === "move" && (
              <div className="space-y-1">
                <Label htmlFor="move-trip">Viagem</Label>
                <Select value={moveSel} onValueChange={setMoveSel}>
                  <SelectTrigger id="move-trip"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Nenhuma (Sem viagem)</SelectItem>
                    {tripNames.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
                    <SelectItem value={NEW}>Nova viagem…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {(dialog?.mode === "rename" || moveSel === NEW) && (
              <div className="space-y-1">
                <Label htmlFor="trip-name">Nome da viagem</Label>
                <Input id="trip-name" value={nameInput} maxLength={60} onChange={(e) => setNameInput(e.target.value)} placeholder="Ex.: Viagem Outubro" autoFocus />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancelar</Button>
              <Button type="submit" disabled={saving}>{saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden />}Salvar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nova viagem</DialogTitle>
            <DialogDescription>Dê um nome e escolha os alertas que entram nela. A viagem precisa ter pelo menos 1 alerta.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveNew(); }}>
            <div className="space-y-1">
              <Label htmlFor="new-trip-name">Nome da viagem</Label>
              <Input id="new-trip-name" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="Ex.: Viagem Outubro" autoFocus />
              {newName.trim() && nameTaken(newName.trim()) && <p className="text-xs text-destructive">Já existe uma viagem com esse nome.</p>}
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium mb-1">Alertas</legend>
              {alerts.map((a) => (
                <label key={a.id} className="flex items-start gap-2 rounded-md border border-border/60 p-2 text-sm cursor-pointer">
                  <Checkbox checked={!!newSel[a.id]} onCheckedChange={(v) => setNewSel((s) => ({ ...s, [a.id]: !!v }))} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="font-medium block break-words">{a.origin} → {destLabel(a)}</span>
                    <span className="text-xs text-muted-foreground block">
                      {a.search_mode === "flexible" ? `${fmtDate(a.depart_from)} a ${fmtDate(a.depart_to)}` : `${fmtDate(a.departure_date)}${a.return_date ? ` – ${fmtDate(a.return_date)}` : ""}`} · {a.trip_name ? `Viagem: ${a.trip_name}` : "Sem viagem"}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-muted-foreground">{Object.values(newSel).filter(Boolean).length} selecionado(s)</p>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving || !Object.values(newSel).some(Boolean)}>{saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden />}Criar viagem</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmBox} onOpenChange={(o) => !o && setConfirmBox(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmBox?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmBox?.desc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={confirmBox?.destructive ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""} onClick={() => { const c = confirmBox; setConfirmBox(null); void c?.run(); }}>{confirmBox?.action}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {periodo && <PeriodoDialog key={periodo.id} atual={periodo.monitor_until ?? null} dica="Sem data, vale até a data da viagem." onSalvar={(x) => salvarPeriodo(periodo, x)} onFechar={() => setPeriodo(null)} />}
    </section>
  );
};

export default AlertsPanel;
