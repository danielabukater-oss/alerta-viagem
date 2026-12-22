import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BedDouble, ChevronDown, ChevronUp, Copy, ExternalLink, FolderInput, FolderOpen, FolderPlus, Loader2, Pause, Pencil, Play, Search, Trash2, Ungroup } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, Tooltip, YAxis, ReferenceLine } from "recharts";
import { Badge } from "@/components/ui/badge";
import CampoNumero from "@/components/CampoNumero";
import { hojeSP, lerReais, limparReais } from "@/lib/datas";
import CriancasIdades, { idadesOk } from "@/components/CriancasIdades";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToastAction } from "@/components/ui/toast";
import { ChaveAgrupar, COR_SITUACAO, LegendaSituacao, MODOS_AGRUPAR, ORDEM_SITUACAO, PrecoDestaque, Segmentado, encerrado, paradoPorOutroMotivo, TXT_AVISADO, gravarPreferencia, lerPreferencia, pctAlvo, situacaoPreco, type ModoAgrupar } from "@/components/PriceVisuals";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { fmtExibir } from "@/lib/cambio";
import { GraficoPreco, LinksCompra } from "@/components/AlertaVisual";
import CanalAviso from "@/components/CanalAviso";
import { NOVA_VIAGEM, SEM_VIAGEM, viagemEscolhida } from "@/components/SalvarAlerta";
import { linksComparacao } from "@/lib/hotelBuscaLocal";
import PeriodoDialog from "@/components/PeriodoDialog";

// As tabelas de hotéis podem ainda não estar em types.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const LIMITE_ATIVOS = 15;
const NONE = "__none";
const NEW = "__new";

type Oferta = { source: string; tipo: "oficial" | "ota_api" | "busca_externa"; price_total: number | null; price_night: number | null; url: string | null; promo_text: string | null; check_in: string; check_out: string };
export type HotelAlert = {
  id: string; hotel_id: string; trip_name: string | null; search_mode: "exact" | "flexible";
  check_in: string | null; check_out: string | null; depart_from: string | null; depart_to: string | null; nights_min: number | null; nights_max: number | null;
  adults: number; children_ages: number[]; rooms: number; target_type: "diaria" | "total"; target_price: number | null;
  notify_channel: string | null; frequency: "6h" | "12h" | "24h"; status: string; fail_count: number; last_error: string | null;
  last_checked_at: string | null; next_check_at: string | null; last_price: number | null; last_promo_text: string | null;
  last_result: { ofertas?: Oferta[]; erros?: { fonte: string; erro: string }[] } | null;
  hotels: { id: string; name: string; city: string | null; official_url: string | null; official_status: string; tripadvisor_key?: string | null; address?: string | null; booking_url?: string | null } | null;
  monitor_until?: string | null;
};
type Hist = { alert_id: string; price_total: number | null; price_night?: number | null; source?: string | null; url?: string | null; check_in?: string | null; check_out?: string | null; checked_at: string };
export type HotelHist = Hist;
type Group = { key: string; name: string | null; alerts: HotelAlert[]; nextDate: string; label?: string };

// Preços em reais na origem, mostrados na moeda escolhida no topo do site (R$ ou US$).
const brl = (v: number | null | undefined) => v == null ? "—" : fmtExibir(Number(v), "BRL");
const fmtDate = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("pt-BR") : "—");
const fmtDT = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const freqLabel: Record<string, string> = { "6h": "a cada 6h", "12h": "a cada 12h", "24h": "1x por dia" };
const statusInfo: Record<string, { label: string; cls: string }> = {
  active: { label: "Ativo", cls: "" },
  paused: { label: "Pausado", cls: "bg-muted text-muted-foreground" },
  triggered: { label: "Alvo atingido", cls: "bg-gradient-success text-accent-foreground" },
  error: { label: "Com erro", cls: "bg-destructive text-destructive-foreground" },
  expired: { label: "Expirado", cls: "bg-muted text-muted-foreground" },
};
const SELO: Record<Oferta["tipo"], string> = { oficial: "Oficial", ota_api: "OTA", busca_externa: "Busca externa" };
const checkInOf = (a: HotelAlert) => (a.search_mode === "flexible" ? a.depart_from : a.check_in);
/**
 * Traduz o last_error da verificação automática para o cliente:
 * "sem tarifas" (data sem quarto/sem preço numa fonte), site oficial ausente e limite de leituras não são falhas;
 * estadia > 30 noites vira orientação; o resto continua como erro.
 */
function resumoVerificacao(erro: string | null, temPreco: boolean): { tipo: "erro" | "aviso"; texto: string } | null {
  if (!erro) return null;
  const partes = erro.split("; ").map((p) => p.trim()).filter(Boolean);
  const semTarifa = partes.filter((p) => /sem tarifas/i.test(p)).length;
  const longa = partes.some((p) => /less than 1 months|1 month/i.test(p));
  const resto = partes.filter((p) => !/sem tarifas|site oficial não cadastrado|limite de 4 leituras|less than 1 months|1 month/i.test(p));
  if (resto.length) return { tipo: "erro", texto: `Não foi possível consultar: ${resto.join("; ")}` };
  if (longa) return { tipo: "aviso", texto: "Estadias de mais de 30 noites não têm preço automático. Divida em alertas de até 30 noites." };
  if (semTarifa && !temPreco) return { tipo: "aviso", texto: `Ainda sem preço nas ${semTarifa} combinação(ões) de datas testadas (pode faltar quarto à venda ou a loja ainda não abriu as datas). O site tenta de novo na próxima verificação.` };
  return null;
}

const datasTxt = (a: HotelAlert) => a.search_mode === "flexible"
  ? `Check-in entre ${fmtDate(a.depart_from)} e ${fmtDate(a.depart_to)} · ${a.nights_min}–${a.nights_max} noites`
  : `${fmtDate(a.check_in)} → ${fmtDate(a.check_out)}`;
const hospTxt = (a: HotelAlert) => `${a.adults} adulto(s)${a.children_ages.length ? ` + ${a.children_ages.length} criança(s)` : ""} · ${a.rooms} quarto(s)`;


/** Alertas de hotel do usuário + histórico de preços (mesma consulta usada pelas abas da página). */
export function useHotelAlerts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["hotel-alerts", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data: alerts, error } = await db.from("hotel_alerts").select("*, hotels(id, name, city, official_url, official_status, tripadvisor_key, address, booking_url)").order("created_at", { ascending: true });
      if (error) throw error;
      const ids = (alerts ?? []).map((a: HotelAlert) => a.id);
      let hist: Hist[] = [];
      if (ids.length) {
        // Os MAIS RECENTES (últimos 120 dias): o banco devolve no máximo 1000 linhas por consulta.
        const { data: h, error: eh } = await db.from("hotel_price_history").select("alert_id, price_total, price_night, source, url, check_in, check_out, checked_at")
          .in("alert_id", ids).not("price_total", "is", null).gte("checked_at", new Date(Date.now() - 120 * 864e5).toISOString())
          .order("checked_at", { ascending: false }).limit(1000);
        if (eh) throw eh;
        hist = ((h ?? []) as Hist[]).reverse();
      }
      return { alerts: (alerts ?? []) as HotelAlert[], hist };
    },
  });
}

/** A observação de preço vale para as datas ATUAIS do alerta (depois de editar, as antigas não contam) e ainda não passou. */
export function obsDoAlerta(a: Pick<HotelAlert, "search_mode" | "check_in" | "check_out" | "depart_from" | "depart_to">, ci: string | null | undefined, co: string | null | undefined): boolean {
  if (!ci || !co || ci < hojeSP()) return false;
  return a.search_mode === "exact" ? ci === a.check_in && co === a.check_out : !!a.depart_from && !!a.depart_to && ci >= a.depart_from && ci <= a.depart_to;
}

function groupAlerts(alerts: HotelAlert[]): Group[] {
  const today = hojeSP();
  const map = new Map<string, Group>();
  for (const a of alerts) {
    const key = a.trip_name ?? NONE;
    if (!map.has(key)) map.set(key, { key, name: a.trip_name, alerts: [], nextDate: "" });
    map.get(key)!.alerts.push(a);
  }
  for (const g of map.values()) {
    const dates = g.alerts.map(checkInOf).filter(Boolean) as string[];
    const future = dates.filter((d) => d >= today).sort();
    g.nextDate = future[0] ?? (dates.sort()[0] ? `9${dates.sort()[0]}` : "99999");
  }
  return [...map.values()].sort((x, y) => (x.key === NONE ? 1 : 0) - (y.key === NONE ? 1 : 0) || x.nextDate.localeCompare(y.nextDate));
}

type DialogState = { mode: "rename"; group: Group } | { mode: "move"; alert: HotelAlert } | null;
type EditState = { alert: HotelAlert; check_in: string; check_out: string; depart_from: string; depart_to: string; nights_min: number; nights_max: number; adults: number; ages: number[]; rooms: number; target_type: "diaria" | "total"; target_price: string; frequency: "6h" | "12h" | "24h"; site: string; canal: string; modo: "exact" | "flexible"; viagemSel: string; novaViagem: string; ate: string } | null;

const HotelAlertsPanel = ({ onEditarSite }: { onEditarSite?: (hotelId: string, url: string) => Promise<void> }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useHotelAlerts();

  const [busyGroup, setBusyGroup] = useState<string | null>(null);
  const [openOffers, setOpenOffers] = useState<Record<string, boolean>>({});
  // Cada alerta começa resumido (como na aba Ofertas); a seta abre gráfico, ofertas e ações.
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [periodo, setPeriodo] = useState<HotelAlert | null>(null);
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
  const [edit, setEdit] = useState<EditState>(null);
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("hoteis-agrupar", "viagem"));
  const [ordem, setOrdemState] = useState<"data" | "preco">(() => lerPreferencia("hoteis-ordem", "data"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("hoteis-agrupar", v); };
  const setOrdem = (v: "data" | "preco") => { setOrdemState(v); gravarPreferencia("hoteis-ordem", v); };

  if (!user) return null;

  const alerts = data?.alerts ?? [];
  const activeCount = alerts.filter((a) => a.status === "active").length;
  const groups = groupAlerts(alerts);
  const tripNames = groups.filter((g) => g.name).map((g) => g.name as string).sort((a, b) => a.localeCompare(b, "pt-BR"));
  // Preço comparável ao alvo: diária (menor diária das ofertas/observações recentes) ou total.
  // Alertas do mesmo hotel com os mesmos hóspedes/quartos: o preço da Booking de um vale para os outros (alerta novo já mostra).
  const mesmoHotel = (a: HotelAlert) => new Set(alerts.filter((b) => b.hotel_id === a.hotel_id && b.adults === a.adults && b.rooms === a.rooms
    && JSON.stringify(b.children_ages ?? []) === JSON.stringify(a.children_ages ?? [])).map((b) => b.id));
  const noites = (a: HotelAlert) => (a.check_in && a.check_out ? Math.max(1, Math.round((Date.parse(a.check_out) - Date.parse(a.check_in)) / 864e5)) : null);
  // Menor diária (por noite) das ofertas/observações recentes: é o que a página mostra (gráfico, valores, grupo).
  const menorDiaria = (a: HotelAlert): number | null => {
    const ofs = ((a.last_result?.ofertas ?? []) as Oferta[]).filter((o) => obsDoAlerta(a, o.check_in, o.check_out)).map((o) => o.price_night).filter((v): v is number => v != null);
    const desde = Date.now() - 3 * 864e5;
    const obs = (data?.hist ?? []).filter((h) => (h.alert_id === a.id || (h.source === "Booking.com" && mesmoHotel(a).has(h.alert_id))) && h.price_night != null && Date.parse(h.checked_at) >= desde && obsDoAlerta(a, h.check_in, h.check_out)).map((h) => Number(h.price_night));
    const todas = [...ofs, ...obs];
    if (todas.length) return Math.min(...todas);
    const n = noites(a);
    return a.last_price != null && n ? Number(a.last_price) / n : null;
  };
  const precoComparavel = (a: HotelAlert): number | null =>
    a.target_type === "total" ? (a.last_price == null ? null : Number(a.last_price)) : menorDiaria(a);
  const sitOf = (a: HotelAlert) => situacaoPreco(precoComparavel(a), a.target_price == null ? null : Number(a.target_price), paradoPorOutroMotivo(a));
  const ordenar = (lista: HotelAlert[]) => ordem === "preco"
    ? [...lista].sort((x, y) => (menorDiaria(x) == null ? 1 : 0) - (menorDiaria(y) == null ? 1 : 0) || (menorDiaria(x) ?? 0) - (menorDiaria(y) ?? 0))
    : lista;
  const lugar = (a: HotelAlert) => a.hotels?.city || a.hotels?.name || "Sem cidade";
  const viewGroups: Group[] = (modo === "viagem" ? groups
    : modo === "lista" ? [{ key: "__todos", name: null, label: "Todos os alertas", alerts, nextDate: "" }]
    : modo === "situacao" ? ORDEM_SITUACAO.map((k) => ({ key: `__sit_${k}`, name: null, label: COR_SITUACAO[k].rotulo, alerts: alerts.filter((a) => sitOf(a) === k), nextDate: "" })).filter((g) => g.alerts.length)
    : [...new Set(alerts.map(lugar))].sort((x, y) => x.localeCompare(y, "pt-BR")).map((d) => ({ key: `__dest_${d}`, name: null, label: d, alerts: alerts.filter((a) => lugar(a) === d), nextDate: "" }))
  ).map((g) => ({ ...g, alerts: ordenar(g.alerts) }));
  const shown = modo !== "viagem" || filter === "all" ? viewGroups : viewGroups.filter((g) => g.key === filter);
  // "Buscar agora" (de qualquer grupo) busca TODOS os alertas da tela (sem filtro = todos), não só os daquele grupo.
  const todosNaTela: Group = { key: "__buscar_todos", name: null, label: "Todos", nextDate: "",
    alerts: [...new Map((shown.length ? shown : viewGroups).flatMap((g) => g.alerts).map((a) => [a.id, a])).values()] };
  const refresh = () => qc.invalidateQueries({ queryKey: ["hotel-alerts"] });
  const salvarPeriodo = async (a: HotelAlert, d: string | null) => {
    const { error } = await db.from("hotel_alerts").update({ monitor_until: d }).eq("id", a.id);
    toast(error ? { title: "Não foi possível salvar o período", variant: "destructive" } : { title: d ? `Monitorando até ${fmtDate(d)}` : "Período removido" });
    if (!error) setPeriodo(null);
    refresh();
  };
  const validName = (s: string) => { const t = s.trim(); return t.length >= 1 && t.length <= 60 ? t : null; };
  const nameTaken = (name: string, except?: string | null) => tripNames.some((n) => n.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR") && n !== except);
  const limiteMsg = `Você já tem ${LIMITE_ATIVOS} alertas de hotel ativos.`;

  const searchGroup = async (g: Group) => {
    setBusyGroup(g.key);
    const total = g.alerts.length;
    const t = toast({ title: `Atualizando 1 de ${total}…` });
    let best: { price: number; url: string | null; a: HotelAlert; src: string } | null = null;
    let fails = 0;
    const avisados: string[] = [];
    // 3 hotéis ao mesmo tempo (cada um leva ~20 s): termina antes de a pessoa sair da página.
    let feitos = 0;
    const umAlerta = async (a: HotelAlert) => {
      const { data: r, error } = await supabase.functions.invoke("check-hotel-prices", { body: { alert_id: a.id } });
      feitos++;
      t.update({ id: t.id, title: `Atualizando… ${feitos} de ${total} prontos`, description: a.hotels?.name ?? "" });
      if (r?.avisado) avisados.push(a.hotels?.name ?? "Hotel");
      if (error || r?.error) { fails++; return; }
      const ofertas = (r?.ofertas ?? []) as Oferta[];
      // Compara pela diária (por noite): estadias de tamanhos diferentes ficam comparáveis.
      const diaria = (o: Oferta) => o.price_night != null ? Number(o.price_night) : o.check_in && o.check_out ? o.price_total! / Math.max(1, Math.round((Date.parse(o.check_out) - Date.parse(o.check_in)) / 864e5)) : o.price_total!;
      const m = ofertas.filter((o) => o.price_total != null).sort((x, y) => diaria(x) - diaria(y))[0];
      if (m && (!best || diaria(m) < best.price)) best = { price: diaria(m), url: m.url, a, src: m.source };
      setOpenOffers((o) => ({ ...o, [a.id]: true }));
    };
    const fila = [...g.alerts];
    await Promise.all(Array.from({ length: Math.min(3, fila.length) }, async () => { while (fila.length) await umAlerta(fila.shift()!); }));
    setBusyGroup(null);
    refresh();
    const failTxt = (fails ? ` · ${fails} sem resposta` : "") + (avisados.length ? ` · ALVO ATINGIDO, aviso enviado: ${avisados.join(", ")}` : "");
    if (best) {
      const url = best.url;
      t.update({ id: t.id, title: `Menor diária do grupo: ${brl(best.price)}/noite`, description: `${best.a.hotels?.name ?? ""} · ${best.src} · ${total} alerta(s) atualizado(s)${failTxt}`,
        action: url ? <ToastAction altText="Abrir oferta" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>Abrir</ToastAction> : undefined });
    } else {
      t.update({ id: t.id, title: fails === total ? "Não foi possível buscar agora" : "Sem preço numérico nas fontes",
        description: fails === total ? "Tente novamente em instantes." : `${total} alerta(s) verificado(s)${failTxt}. Veja as promoções e links em cada alerta.`, variant: fails === total ? "destructive" : "default" });
    }
  };

  const toggle = async (a: HotelAlert) => {
    const next = a.status === "active" ? "paused" : "active";
    const { error } = await db.from("hotel_alerts").update({ status: next, ...(next === "active" ? { fail_count: 0, next_check_at: new Date().toISOString(), ...(encerrado(a.monitor_until) ? { monitor_until: null } : {}) } : {}) }).eq("id", a.id);
    if (error) toast({ title: "Não foi possível alterar", description: error.message.includes("Limite") ? limiteMsg : "Tente novamente.", variant: "destructive" });
    refresh();
  };

  const pauseGroup = async (g: Group) => {
    const ids = g.alerts.filter((a) => a.status === "active").map((a) => a.id);
    if (!ids.length) return;
    const { error } = await db.from("hotel_alerts").update({ status: "paused" }).in("id", ids);
    toast(error ? { title: "Não foi possível pausar", variant: "destructive" } : { title: `${ids.length} alerta(s) pausado(s)` });
    refresh();
  };

  const reactivateGroup = async (g: Group) => {
    // Inclui os encerrados ("monitorar até" vencido): reativa e apaga a data vencida (expirado = datas da viagem já passaram, não volta).
    const targets = g.alerts.filter((a) => a.status !== "expired" && (a.status !== "active" || encerrado(a.monitor_until)));
    if (!targets.length) return;
    let slots = Math.max(0, LIMITE_ATIVOS - activeCount);
    let ok = 0, failed = 0;
    for (const a of targets) {
      const jaAtivo = a.status === "active";
      if (!jaAtivo && slots <= 0) { failed++; continue; }
      const { error } = await db.from("hotel_alerts").update({ status: "active", fail_count: 0, next_check_at: new Date().toISOString(), ...(encerrado(a.monitor_until) ? { monitor_until: null } : {}) }).eq("id", a.id);
      if (error) failed++; else { ok++; if (!jaAtivo) slots--; }
    }
    toast(failed
      ? { title: ok ? `${ok} reativado(s), ${failed} não` : "Nenhum alerta reativado", description: `O limite é de ${LIMITE_ATIVOS} alertas de hotel ativos.`, variant: "destructive" }
      : { title: `${ok} alerta(s) reativado(s)` });
    refresh();
  };

  const ungroup = (g: Group) => setConfirmBox({
    title: "Desfazer viagem", desc: `Desfazer a viagem "${g.name}"? Os alertas continuam salvos em "Sem viagem".`, action: "Desfazer viagem",
    run: async () => {
      const { error } = await db.from("hotel_alerts").update({ trip_name: null }).in("id", g.alerts.map((a) => a.id));
      toast(error ? { title: "Erro ao desfazer a viagem", variant: "destructive" } : { title: "Viagem desfeita" });
      if (filter === g.key) setFilter("all");
      refresh();
    },
  });

  const remove = (a: HotelAlert) => setConfirmBox({
    title: "Excluir alerta", desc: `Excluir o alerta de ${a.hotels?.name ?? "hotel"} (${datasTxt(a)})?`, action: "Excluir", destructive: true,
    run: async () => {
      const { error } = await db.from("hotel_alerts").delete().eq("id", a.id);
      toast(error ? { title: "Erro ao excluir", variant: "destructive" } : { title: "Alerta excluído" });
      refresh();
    },
  });

  const duplicate = async (a: HotelAlert) => {
    const { id: _id, hotels: _h, last_result: _r, ...rest } = a;
    void _id; void _h; void _r;
    const copia = {
      ...rest, user_id: user.id, status: activeCount >= LIMITE_ATIVOS ? "paused" : "active", fail_count: 0, last_error: null,
      last_checked_at: null, next_check_at: new Date().toISOString(), last_price: null, last_promo_text: null, last_notified_at: null, last_notified_price: null,
    } as Record<string, unknown>;
    delete copia.created_at; delete copia.updated_at;
    const { error } = await db.from("hotel_alerts").insert(copia);
    toast(error ? { title: "Não foi possível duplicar", description: error.message, variant: "destructive" } : { title: copia.status === "paused" ? "Alerta duplicado (pausado: limite de ativos)" : "Alerta duplicado" });
    refresh();
  };

  const deleteGroup = (g: Group) => setConfirmBox({
    title: "Excluir viagem", desc: `Excluir a viagem "${g.name}" e os ${g.alerts.length} alertas dela? O histórico sai junto. Esta ação não pode ser desfeita.`, action: "Excluir", destructive: true,
    run: async () => {
      const { error } = await db.from("hotel_alerts").delete().in("id", g.alerts.map((a) => a.id));
      toast(error ? { title: "Erro ao excluir a viagem", variant: "destructive" } : { title: `Viagem "${g.name}" excluída` });
      if (!error && filter === g.key) setFilter("all");
      refresh();
    },
  });

  const openNew = () => { setNewName(""); setNewSel({}); setNewOpen(true); };
  const saveNew = async () => {
    const name = validName(newName);
    if (!name) return toast({ title: "Nome inválido", description: "Use de 1 a 60 caracteres.", variant: "destructive" });
    if (nameTaken(name)) return toast({ title: "Nome já usado", description: "Já existe uma viagem com esse nome.", variant: "destructive" });
    const ids = Object.keys(newSel).filter((k) => newSel[k]);
    if (!ids.length) return toast({ title: "Selecione ao menos 1 alerta", variant: "destructive" });
    setSaving(true);
    const { error } = await db.from("hotel_alerts").update({ trip_name: name }).in("id", ids);
    setSaving(false);
    if (error) return toast({ title: "Não foi possível criar a viagem", variant: "destructive" });
    toast({ title: `Viagem "${name}" criada` });
    setNewOpen(false);
    refresh();
  };

  const openRename = (g: Group) => { setNameInput(g.name ?? ""); setDialog({ mode: "rename", group: g }); };
  const openMove = (a: HotelAlert) => { setMoveSel(a.trip_name ?? NONE); setNameInput(""); setDialog({ mode: "move", alert: a }); };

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
        title: "Juntar viagens?", desc: `Já existe a viagem "${existing}". Deseja juntar "${d.group.name}" com ela?`, action: "Juntar",
        run: async () => {
          const { error } = await db.from("hotel_alerts").update({ trip_name: existing }).in("id", d.group.alerts.map((a) => a.id));
          toast(error ? { title: "Não foi possível juntar", variant: "destructive" } : { title: `Viagens juntadas em "${existing}"` });
          if (!error) { setDialog(null); if (filter === d.group.key) setFilter(existing); }
          refresh();
        },
      });
      return;
    }
    setSaving(true);
    const ids = dialog.mode === "rename" ? dialog.group.alerts.map((a) => a.id) : [dialog.alert.id];
    const { error } = await db.from("hotel_alerts").update({ trip_name: name }).in("id", ids);
    setSaving(false);
    if (error) return toast({ title: "Não foi possível salvar", variant: "destructive" });
    toast({ title: dialog.mode === "rename" ? "Viagem renomeada" : name ? `Movido para "${name}"` : "Movido para Sem viagem" });
    if (dialog.mode === "rename" && filter === dialog.group.key && name) setFilter(name);
    setDialog(null);
    refresh();
  };

  const openEdit = (a: HotelAlert) => setEdit({
    alert: a, check_in: a.check_in ?? "", check_out: a.check_out ?? "", depart_from: a.depart_from ?? "", depart_to: a.depart_to ?? "",
    nights_min: a.nights_min ?? 2, nights_max: a.nights_max ?? 4, adults: a.adults, ages: [...a.children_ages], rooms: a.rooms,
    target_type: a.target_type, target_price: a.target_price ? String(a.target_price) : "", frequency: a.frequency, site: a.hotels?.official_url ?? "", canal: a.notify_channel ?? "",
    modo: a.search_mode, viagemSel: a.trip_name ?? SEM_VIAGEM, novaViagem: "", ate: a.monitor_until ?? "",
  });

  const saveEdit = async () => {
    if (!edit) return;
    const a = edit.alert;
    const ages = edit.ages;
    if (!idadesOk(ages)) return toast({ title: "Escolha a idade de cada criança", variant: "destructive" });
    const exact = edit.modo === "exact";
    const viagemNova = viagemEscolhida(edit.viagemSel, edit.novaViagem);
    if (edit.viagemSel === NOVA_VIAGEM && !viagemNova) return toast({ title: "Dê um nome para a nova viagem", variant: "destructive" });
    if (edit.ate && edit.ate < hojeSP()) return toast({ title: "\"Monitorar até\" já passou", description: "Escolha uma data a partir de hoje ou deixe vazio.", variant: "destructive" });
    if (exact && !(edit.check_in && edit.check_out > edit.check_in)) return toast({ title: "Confira as datas", variant: "destructive" });
    if (!exact && !(edit.depart_from && edit.depart_to >= edit.depart_from && edit.nights_max >= edit.nights_min)) return toast({ title: "Confira o intervalo", variant: "destructive" });
    if (edit.target_price.trim() && lerReais(edit.target_price) == null) return toast({ title: "Valor-alvo inválido", description: "Ex.: 750 ou 1.500", variant: "destructive" });
    setSaving(true);
    const { error } = await db.from("hotel_alerts").update({
      search_mode: edit.modo, trip_name: viagemNova || null, monitor_until: edit.ate || null,
      ...(a.status === "triggered" || a.status === "expired" ? { status: "active" } : {}), last_notified_at: null, last_notified_price: null,
      check_in: exact ? edit.check_in : null, check_out: exact ? edit.check_out : null,
      depart_from: exact ? null : edit.depart_from, depart_to: exact ? null : edit.depart_to,
      nights_min: exact ? null : edit.nights_min, nights_max: exact ? null : edit.nights_max,
      adults: edit.adults, children_ages: ages, rooms: edit.rooms, target_type: edit.target_type,
      target_price: lerReais(edit.target_price), frequency: edit.frequency, notify_channel: edit.canal || null,
      next_check_at: new Date().toISOString(), last_price: null, last_result: null, last_error: null, last_promo_text: null,
    }).eq("id", a.id);
    const siteMudou = (edit.site.trim() || null) !== (a.hotels?.official_url ?? null);
    if (!error && siteMudou && a.hotels && onEditarSite) await onEditarSite(a.hotels.id, edit.site.trim());
    setSaving(false);
    if (error) return toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" });
    toast({ title: siteMudou ? "Alerta salvo e site oficial revalidado" : "Alerta salvo" });
    setEdit(null);
    refresh();
    qc.invalidateQueries({ queryKey: ["hotels"] });
  };

  /** Alerta resumido, no padrão da aba Ofertas; a seta abre o alerta completo. */
  const renderResumo = (a: HotelAlert) => {
    const sit = sitOf(a);
    const v = precoComparavel(a);
    const pct = pctAlvo(v, a.target_price == null ? null : Number(a.target_price));
    const ofs = ((a.last_result?.ofertas ?? []) as Oferta[]).filter((o) => o.price_total != null).sort((x, y) => x.price_total! - y.price_total!);
    const melhor = ofs.find((o) => o.url) ?? null;
    const url = melhor?.url ?? a.hotels?.booking_url ?? a.hotels?.official_url ?? null;
    const n = noites(a);
    return (
      <div key={a.id} className={`space-y-2 rounded-lg p-3 text-sm min-w-0 ${COR_SITUACAO[sit].cartao}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold break-words">{a.hotels?.name ?? "Hotel"}{a.hotels?.city ? <span className="text-xs font-normal text-muted-foreground"> · {a.hotels.city}</span> : null}</p>
            <p className="text-xs">{melhor ? `${fmtDate(melhor.check_in)} → ${fmtDate(melhor.check_out)}` : datasTxt(a)}</p>
            <p className="text-xs text-muted-foreground">{hospTxt(a)}{melhor ? ` · ${melhor.source}` : ""}</p>
          </div>
          {a.target_type === "total"
            ? <PrecoDestaque valor={a.last_price != null ? brl(Number(a.last_price)) : null} situacao={sit} rotulo={`melhor · total${n ? ` · ${n} noite(s)` : ""}`} detalhe={menorDiaria(a) != null ? `${brl(menorDiaria(a))}/diária` : null} />
            : <PrecoDestaque valor={menorDiaria(a) != null ? brl(menorDiaria(a)) : null} situacao={sit} rotulo="melhor · diária" detalhe={a.last_price != null ? `total ${brl(Number(a.last_price))}` : null} />}
        </div>
        <p className={`text-xs font-medium ${COR_SITUACAO[sit].texto}`}>
          {a.status === "paused" ? "Pausado" : encerrado(a.monitor_until) ? "Período de monitoramento encerrado" : `${COR_SITUACAO[sit].rotulo}${a.status === "triggered" ? TXT_AVISADO : ""}`}
          {pct != null && sit !== "pausado" && a.target_price != null ? ` · ${pct > 0 ? "+" : ""}${pct}% do alvo de ${brl(a.target_price)}${a.target_type === "total" ? " total" : "/diária"}` : ""}{a.trip_name ? ` · ${a.trip_name}` : ""}
        </p>
        <div className="flex items-center justify-between gap-2">
          {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">Ver melhor preço <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> : <span />}
          <Button type="button" size="sm" variant="outline" className="h-8" aria-expanded={false} onClick={() => setAbertos((o) => ({ ...o, [a.id]: true }))}>
            Detalhes <ChevronDown className="ml-1 h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  };

  const renderAlert = (a: HotelAlert, embutido = false) => {
    if (!embutido && !abertos[a.id]) return renderResumo(a);
    // Gráfico em diária: price_night da fonte, ou total ÷ noites das datas daquela observação.
    const diariaDe = (total: number, night: number | null | undefined, ci: string | null | undefined, co: string | null | undefined) =>
      night != null ? Number(night) : ci && co ? total / Math.max(1, Math.round((Date.parse(co) - Date.parse(ci)) / 864e5)) : null;
    const series = (data?.hist ?? []).filter((h) => h.alert_id === a.id && h.price_total != null)
      .map((h) => ({ price: diariaDe(Number(h.price_total), h.price_night, h.check_in, h.check_out), t: h.checked_at }))
      .filter((x): x is { price: number; t: string } => x.price != null);
    const st = statusInfo[a.status] ?? statusInfo.active;
    // Ofertas da última verificação + preço da Booking do robô diário (últimos 3 dias, a observação mais nova por datas).
    const desde = Date.now() - 3 * 864e5;
    const booking = new Map<string, Oferta>();
    for (const h of (data?.hist ?? []).filter((h) => mesmoHotel(a).has(h.alert_id) && h.source === "Booking.com" && h.price_total != null && Date.parse(h.checked_at) >= desde && obsDoAlerta(a, h.check_in, h.check_out))) {
      booking.set(`${h.check_in}|${h.check_out}`, { source: `Booking.com (robô diário, ${fmtDT(h.checked_at)})`, tipo: "ota_api", price_total: Number(h.price_total), price_night: h.price_night != null ? Number(h.price_night) : null, url: h.url ?? null, promo_text: null, check_in: h.check_in!, check_out: h.check_out! });
    }
    const ofertas = [...((a.last_result?.ofertas ?? []) as Oferta[]), ...booking.values()];
    const comPreco = ofertas.filter((o) => o.price_total != null).sort((x, y) => x.price_total! - y.price_total!);
    const diariaMin = menorDiaria(a);
    // Total da estadia da oferta com a menor diária (mesmas datas); senão diária × noites do alerta, ou o último total.
    const ofMin = [...comPreco].map((o) => ({ o, d: diariaDe(o.price_total!, o.price_night, o.check_in, o.check_out) }))
      .filter((x) => x.d != null).sort((x, y) => x.d! - y.d!)[0]?.o;
    const noitesMin = ofMin?.check_in && ofMin?.check_out ? Math.max(1, Math.round((Date.parse(ofMin.check_out) - Date.parse(ofMin.check_in)) / 864e5)) : noites(a);
    const totalMin = ofMin?.price_total ?? (diariaMin != null && noites(a) ? diariaMin * noites(a)! : a.last_price != null ? Number(a.last_price) : null);
    const verif = resumoVerificacao(a.last_error, comPreco.length > 0 || a.last_price != null);
    const outras = ofertas.filter((o) => o.price_total == null);
    const melhor = [...comPreco].filter((o) => o.url).sort((x, y) => (diariaDe(x.price_total!, x.price_night, x.check_in, x.check_out) ?? 0) - (diariaDe(y.price_total!, y.price_night, y.check_in, y.check_out) ?? 0))[0];
    // Datas dos links: as da melhor oferta; senão as do alerta (flexível: 1º check-in possível + noites mínimas).
    const ciL = melhor?.check_in ?? a.check_in ?? (a.depart_from && a.depart_from > hojeSP() ? a.depart_from : hojeSP());
    const coL = melhor?.check_out ?? a.check_out ?? (ciL ? new Date(Date.parse(`${ciL}T12:00:00Z`) + (a.nights_min ?? 2) * 864e5).toISOString().slice(0, 10) : null);
    const linksHotel = [
      ...(a.hotels?.official_url ? [{ nome: "Site oficial", url: a.hotels.official_url }] : []),
      ...(a.hotels?.booking_url ? [{ nome: "Booking (página do hotel)", url: a.hotels.booking_url }] : []),
      ...(a.hotels && ciL && coL ? linksComparacao(a.hotels.name, a.hotels.city, { check_in: ciL, check_out: coL, adults: a.adults, children_ages: a.children_ages, rooms: a.rooms }).map((l) => ({ nome: l.source, url: l.url })) : []),
    ];
    const isOpen = !!openOffers[a.id];
    const precos = series.map((s) => s.price);
    const min = precos.length ? Math.min(...precos) : null;
    const max = precos.length ? Math.max(...precos) : null;
    const media = precos.length ? precos.reduce((s, x) => s + x, 0) / precos.length : null;
    const variacao = precos.length > 1 ? Math.round(((precos[precos.length - 1] - precos[0]) / precos[0]) * 100) : null;
    // Linha do alvo no gráfico (em diária): alvo por noite, ou alvo total ÷ noites quando as datas são exatas.
    const alvoLinha = !a.target_price ? null : a.target_type === "diaria" ? Number(a.target_price) : noites(a) ? Number(a.target_price) / noites(a)! : null;
    const sit = sitOf(a);
    const comparavel = precoComparavel(a);
    const pct = pctAlvo(comparavel, a.target_price == null ? null : Number(a.target_price));
    const corpo = (
      <>
          <p className={`text-sm font-semibold ${COR_SITUACAO[sit].texto}`}>
            {encerrado(a.monitor_until) ? "Período de monitoramento encerrado" : `${COR_SITUACAO[sit].rotulo}${a.status === "triggered" ? TXT_AVISADO : ""}`}
            {pct != null && sit !== "pausado" ? ` · ${pct > 0 ? "+" : ""}${pct}% do alvo` : ""}
            <span className="font-normal text-muted-foreground"> · monitora até {a.monitor_until ? fmtDate(a.monitor_until) : "o check-in"}</span>
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs sm:text-sm">
            <div><p className="text-muted-foreground">Alvo</p><p className="font-bold text-accent">{a.target_price ? `${brl(a.target_price)} ${a.target_type === "total" ? "total" : "/noite"}` : "—"}</p></div>
            <div><p className="text-muted-foreground">Menor diária</p><p className="font-bold">{diariaMin != null ? `${brl(diariaMin)}/noite` : "—"}</p></div>
            <div><p className="text-muted-foreground">Total da estadia</p><p className="font-bold">{totalMin != null ? `${brl(totalMin)}${noitesMin ? ` · ${noitesMin} noite(s)` : ""}` : "—"}</p></div>
            <div><p className="text-muted-foreground">Última verificação</p><p>{a.last_checked_at ? fmtDT(a.last_checked_at) : "Aguardando"}</p></div>
            <div><p className="text-muted-foreground">Próxima verificação</p><p>{a.status === "active" ? fmtDT(a.next_check_at) : "—"}</p></div>
          </div>
          {verif && (
            <p className={`rounded p-2 text-xs ${verif.tipo === "erro" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>{verif.texto}</p>
          )}
          {a.hotels && !a.hotels.tripadvisor_key && (
            <p className="text-xs rounded bg-amber-50 p-2 text-amber-900">
              Sem preço automático: falta o link do TripAdvisor deste hotel. Em Buscar → Meus hotéis, toque em "Achar no TripAdvisor" e cole o link.
            </p>
          )}
          {a.last_promo_text && <p className="text-xs rounded bg-amber-100 text-amber-900 p-2 dark:bg-amber-900/30 dark:text-amber-100">Promoção no site oficial: {a.last_promo_text}</p>}

          {/* Links de compra, como em Passagens: melhor oferta + outros sites com as mesmas datas e hóspedes. */}
          <LinksCompra principal={melhor?.url ? { rotulo: `Ver melhor preço · ${melhor.source.replace(/\s*\(.*\)$/, "")} ${brl(diariaDe(melhor.price_total!, melhor.price_night, melhor.check_in, melhor.check_out))}/noite`, url: melhor.url } : null}
            outros={linksHotel} />
          <GraficoPreco serie={series} alvo={alvoLinha} formatar={(v) => `${brl(v)}/noite`} rotulo="Histórico da diária"
            rodape={series.length > 1 ? `Diária: menor ${brl(min)} · maior ${brl(max)} · média ${brl(media)}${variacao !== null ? ` · ${variacao > 0 ? "+" : ""}${variacao}% desde o início` : ""}` : null} />

          {ofertas.length > 0 && (
            <div className="rounded-lg border border-border/50">
              <Button type="button" variant="ghost" className={`w-full flex items-center justify-between px-3 py-2 text-sm font-semibold ${isOpen ? "bg-green-700 text-white hover:bg-green-800 hover:text-white" : "bg-green-100 text-green-900 hover:bg-green-200 hover:text-green-900"}`}
                aria-expanded={isOpen} onClick={() => setOpenOffers((o) => ({ ...o, [a.id]: !isOpen }))}>
                Melhores opções encontradas ({comPreco.length} com preço)
                <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
              </Button>
              {isOpen && (
                <ul className="px-3 pb-3 space-y-1">
                  {[...comPreco, ...outras].slice(0, 10).map((o, i) => (
                    <li key={i} className="flex items-center gap-2 rounded border p-2 text-xs">
                      <span className="rounded border px-1.5 py-0.5 shrink-0">{SELO[o.tipo]}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{o.price_total != null ? `${brl(diariaDe(o.price_total, o.price_night, o.check_in, o.check_out))}/noite · total ${brl(o.price_total)}` : o.tipo === "busca_externa" ? "preço não confirmado" : "sem leitura de preço"}</p>
                        <p className="truncate text-muted-foreground">{o.source} · {fmtDate(o.check_in)} → {fmtDate(o.check_out)}</p>
                      </div>
                      {o.url && <a href={o.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-primary-foreground shrink-0">Abrir <ExternalLink className="h-3 w-3" aria-hidden /></a>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2 border-t">
            <Button size="sm" variant="outline" className="flex-1" onClick={() => openMove(a)}><FolderInput className="w-4 h-4 mr-1 shrink-0" aria-hidden />Mover</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => openEdit(a)}><Pencil className="w-4 h-4 mr-1" aria-hidden />Editar</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => setPeriodo(a)}>Período</Button>
            {a.status !== "expired" && (
              <Button size="sm" variant="outline" className="flex-1" onClick={() => toggle(a)}>
                {a.status === "active" ? <><Pause className="w-4 h-4 mr-1" aria-hidden />Pausar</> : <><Play className="w-4 h-4 mr-1" aria-hidden />Reativar</>}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => duplicate(a)} aria-label="Duplicar alerta"><Copy className="w-4 h-4" aria-hidden /></Button>
            <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => remove(a)} aria-label="Excluir alerta"><Trash2 className="w-4 h-4" aria-hidden /></Button>
          </div>
      </>
    );
    if (embutido) return <div key={a.id} className="space-y-4">{corpo}</div>;
    return (
      <Card key={a.id} className={`shadow-soft min-w-0 ${COR_SITUACAO[sit].cartao}`}>
        <CardHeader className="p-3 pb-2 sm:p-5 sm:pb-2">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <CardTitle className="text-base sm:text-lg flex items-center gap-2 min-w-0">
                <BedDouble className="w-4 h-4 text-primary shrink-0" aria-hidden /><span className="truncate">{a.hotels?.name ?? "Hotel"}</span>
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">{datasTxt(a)} · {hospTxt(a)} · {freqLabel[a.frequency]}</CardDescription>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {a.target_type === "total"
                ? <PrecoDestaque valor={totalMin != null ? brl(totalMin) : null} rotulo={`total${noitesMin ? ` · ${noitesMin} noite(s)` : ""}`} detalhe={diariaMin != null ? `${brl(diariaMin)}/diária` : null} situacao={sit} />
                : <PrecoDestaque valor={diariaMin != null ? brl(diariaMin) : null} rotulo="menor diária" detalhe={totalMin != null ? `total ${brl(totalMin)}${noitesMin ? ` · ${noitesMin} noite(s)` : ""}` : null} situacao={sit} />}
              <Badge variant={a.status === "active" ? "default" : "secondary"} className={st.cls}>{st.label}</Badge>
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-expanded onClick={() => setAbertos((o) => ({ ...o, [a.id]: false }))}><ChevronUp className="mr-1 h-4 w-4" aria-hidden />Recolher</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 p-3 pt-0 sm:p-5 sm:pt-0">
          {corpo}
        </CardContent>
      </Card>
    );
  };

  const renderGroup = (g: Group) => {
    const isClosed = !!closed[g.key];
    const low = g.alerts.filter((a) => menorDiaria(a) != null).sort((x, y) => menorDiaria(x)! - menorDiaria(y)!)[0];
    const lowSrc = low ? ((low.last_result?.ofertas ?? []) as Oferta[]).filter((o) => o.price_total != null).sort((x, y) => x.price_total! - y.price_total!)[0]?.source : undefined;
    const cnt = (s: string) => g.alerts.filter((a) => a.status === s).length;
    const statusTxt = [cnt("active") && `${cnt("active")} ativo(s)`, cnt("paused") && `${cnt("paused")} pausado(s)`, cnt("triggered") && `${cnt("triggered")} no alvo (avisado)`, cnt("error") && `${cnt("error")} com erro`, cnt("expired") && `${cnt("expired")} expirado(s)`].filter(Boolean).join(" · ");
    const running = busyGroup !== null;
    const headingId = `hgrupo-${g.key.replace(/[^a-z0-9]/gi, "-")}`;
    return (
      <section key={g.key} className="rounded-xl border border-border/60 bg-card/40 min-w-0" aria-labelledby={headingId}>
        <div className="p-3 sm:p-4 space-y-3">
          <button type="button" className="w-full flex items-start justify-between gap-3 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={!isClosed} onClick={() => setClosed((c) => ({ ...c, [g.key]: !isClosed }))}>
            <div className="min-w-0 space-y-1">
              <h3 id={headingId} className="text-base sm:text-lg font-semibold flex flex-wrap items-center gap-2">
                <FolderOpen className="w-5 h-5 text-primary shrink-0" aria-hidden /><span className="break-words">{g.label ?? g.name ?? "Sem viagem"}</span>
                <Badge variant="secondary">{g.alerts.length} alerta(s)</Badge>
              </h3>
              <p className="text-sm text-muted-foreground">
                {low ? <>Menor diária: <strong className="text-foreground">{brl(menorDiaria(low))}</strong> · {low.hotels?.name}{lowSrc ? ` · ${lowSrc}` : ""}</> : "Ainda sem preço"}
              </p>
              {statusTxt && <p className="text-xs text-muted-foreground">{statusTxt}</p>}
            </div>
            <ChevronDown className={`w-5 h-5 mt-1 shrink-0 transition-transform ${isClosed ? "" : "rotate-180"}`} aria-hidden />
          </button>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="flex-1 min-w-[140px] sm:flex-none" onClick={() => searchGroup(todosNaTela)} disabled={busyGroup !== null}>
              {running ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden /> : <Search className="w-4 h-4 mr-1" aria-hidden />}Buscar agora
            </Button>
            <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => pauseGroup(g)} disabled={!g.alerts.some((a) => a.status === "active")}><Pause className="w-4 h-4 mr-1" aria-hidden />Pausar todos</Button>
            <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => reactivateGroup(g)} disabled={!g.alerts.some((a) => a.status !== "expired" && (a.status !== "active" || encerrado(a.monitor_until)))}><Play className="w-4 h-4 mr-1" aria-hidden />Reativar todos</Button>
            {modo === "viagem" && g.name && <>
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => openRename(g)}><Pencil className="w-4 h-4 mr-1" aria-hidden />Renomear</Button>
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => ungroup(g)}><Ungroup className="w-4 h-4 mr-1" aria-hidden />Desfazer viagem</Button>
              <Button size="sm" variant="destructive" className="flex-1 sm:flex-none" onClick={() => deleteGroup(g)}><Trash2 className="w-4 h-4 mr-1" aria-hidden />Excluir grupo</Button>
            </>}
          </div>
        </div>
        {!isClosed && <div className="grid gap-3 p-2 sm:p-4 pt-0 sm:pt-0">{g.alerts.map((a) => renderAlert(a))}</div>}
      </section>
    );
  };

  return (
    <section className="space-y-4 min-w-0" aria-labelledby="meus-alertas-hotel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="meus-alertas-hotel" className="text-xl sm:text-2xl font-bold flex items-center gap-2"><BedDouble className="w-6 h-6 text-primary" aria-hidden /> Meus alertas de hotel</h2>
          <p className="text-sm text-muted-foreground">Verificados automaticamente na frequência escolhida.</p>
        </div>
        <div className="flex items-center gap-2">
          {alerts.length > 0 && <Button size="sm" onClick={openNew}><FolderPlus className="w-4 h-4 mr-1" aria-hidden />Nova viagem</Button>}
          <Badge variant="secondary" className="px-3 py-1">{activeCount}/{LIMITE_ATIVOS} ativos</Badge>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2 rounded-xl border bg-card/60 p-3">
          <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Cidade" />
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Ordenar</span><Segmentado rotulo="Ordenar alertas de hotel" opcoes={[{ id: "data", nome: "Data do check-in" }, { id: "preco", nome: "Menor preço" }]} valor={ordem} onChange={(v) => setOrdem(v as "data" | "preco")} /></div>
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

      {isLoading ? (
        <p className="text-muted-foreground">Carregando...</p>
      ) : alerts.length === 0 ? (
        <Card className="border-dashed"><CardContent className="py-8 text-center text-sm text-muted-foreground">Nenhum alerta de hotel ainda. Escolha um hotel, busque o preço e toque em “Salvar alerta”.</CardContent></Card>
      ) : (
        <div className="space-y-4">{(shown.length ? shown : viewGroups).map(renderGroup)}</div>
      )}

      <Dialog open={!!dialog} onOpenChange={(o: boolean) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog?.mode === "rename" ? "Renomear viagem" : "Mover para viagem"}</DialogTitle>
            <DialogDescription>{dialog?.mode === "rename" ? "O novo nome vale para todos os alertas desta viagem." : dialog?.mode === "move" ? dialog.alert.hotels?.name : ""}</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveDialog(); }}>
            {dialog?.mode === "move" && (
              <div className="space-y-1">
                <Label htmlFor="hmove-trip">Viagem</Label>
                <Select value={moveSel} onValueChange={setMoveSel}>
                  <SelectTrigger id="hmove-trip"><SelectValue /></SelectTrigger>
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
                <Label htmlFor="htrip-name">Nome da viagem</Label>
                <Input id="htrip-name" value={nameInput} maxLength={60} onChange={(e) => setNameInput(e.target.value)} placeholder="Ex.: Réveillon Rio" autoFocus />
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
            <DialogDescription>Dê um nome e escolha os alertas de hotel que entram nela.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveNew(); }}>
            <div className="space-y-1">
              <Label htmlFor="hnew-trip-name">Nome da viagem</Label>
              <Input id="hnew-trip-name" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="Ex.: Réveillon Rio" autoFocus />
              {newName.trim() && nameTaken(newName.trim()) && <p className="text-xs text-destructive">Já existe uma viagem com esse nome.</p>}
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium mb-1">Alertas</legend>
              {alerts.map((a) => (
                <label key={a.id} className="flex items-start gap-2 rounded-md border border-border/60 p-2 text-sm cursor-pointer">
                  <Checkbox checked={!!newSel[a.id]} onCheckedChange={(v: boolean | "indeterminate") => setNewSel((s) => ({ ...s, [a.id]: !!v }))} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="font-medium block break-words">{a.hotels?.name}</span>
                    <span className="text-xs text-muted-foreground block">{datasTxt(a)} · {a.trip_name ? `Viagem: ${a.trip_name}` : "Sem viagem"}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving || !Object.values(newSel).some(Boolean)}>{saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden />}Criar viagem</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!edit} onOpenChange={(o: boolean) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar alerta</DialogTitle>
            <DialogDescription>{edit?.alert.hotels?.name}</DialogDescription>
          </DialogHeader>
          {edit && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveEdit(); }}>
              <div className="space-y-1">
                <Label className="text-xs">Datas</Label>
                <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={edit.modo} onChange={(e) => {
                  const modo = e.target.value as "exact" | "flexible";
                  // Ao trocar o tipo, aproveita as datas que já existem.
                  setEdit({ ...edit, modo, check_in: edit.check_in || edit.depart_from, check_out: edit.check_out || (edit.depart_from ? new Date(Date.parse(`${edit.depart_from}T12:00:00Z`) + edit.nights_min * 864e5).toISOString().slice(0, 10) : ""),
                    depart_from: edit.depart_from || edit.check_in, depart_to: edit.depart_to || edit.check_in });
                }}>
                  <option value="exact">Datas exatas</option>
                  <option value="flexible">Datas flexíveis (período)</option>
                </select>
              </div>
              {edit.modo === "exact" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div><Label className="text-xs">Check-in</Label><Input type="date" value={edit.check_in} onChange={(e) => setEdit({ ...edit, check_in: e.target.value })} /></div>
                  <div><Label className="text-xs">Check-out</Label><Input type="date" value={edit.check_out} onChange={(e) => setEdit({ ...edit, check_out: e.target.value })} /></div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div><Label className="text-xs">Check-in a partir de</Label><Input type="date" value={edit.depart_from} onChange={(e) => setEdit({ ...edit, depart_from: e.target.value })} /></div>
                  <div><Label className="text-xs">Check-in até</Label><Input type="date" value={edit.depart_to} onChange={(e) => setEdit({ ...edit, depart_to: e.target.value })} /></div>
                  <div><Label className="text-xs">Noites mín.</Label><CampoNumero aria-label="Noites mín." min={1} max={60} value={edit.nights_min} onChange={(n) => setEdit((x) => (x ? { ...x, nights_min: n } : x))} /></div>
                  <div><Label className="text-xs">Noites máx.</Label><CampoNumero aria-label="Noites máx." min={1} max={60} value={edit.nights_max} onChange={(n) => setEdit((x) => (x ? { ...x, nights_max: n } : x))} /></div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div><Label className="text-xs">Adultos</Label><CampoNumero aria-label="Adultos" min={1} max={16} value={edit.adults} onChange={(n) => setEdit((x) => (x ? { ...x, adults: n } : x))} /></div>
                <div><Label className="text-xs">Quartos</Label><CampoNumero aria-label="Quartos" min={1} max={8} value={edit.rooms} onChange={(n) => setEdit((x) => (x ? { ...x, rooms: n } : x))} /></div>
              </div>
              <CriancasIdades id="hedit-criancas" idades={edit.ages} onChange={(v) => setEdit((x) => (x ? { ...x, ages: v } : x))} momento="no check-in" />
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-xs">Alvo por</Label>
                  <Select value={edit.target_type} onValueChange={(v: string) => setEdit({ ...edit, target_type: v as "diaria" | "total" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="diaria">Diária</SelectItem><SelectItem value="total">Total</SelectItem></SelectContent>
                  </Select>
                </div>
                <div><Label className="text-xs">Valor (R$)</Label><Input inputMode="decimal" placeholder="opcional" value={edit.target_price} onChange={(e) => setEdit({ ...edit, target_price: limparReais(e.target.value) })} /></div>
                <div>
                  <Label className="text-xs">Frequência</Label>
                  <Select value={edit.frequency} onValueChange={(v: string) => setEdit({ ...edit, frequency: v as "6h" | "12h" | "24h" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="6h">6h</SelectItem><SelectItem value="12h">12h</SelectItem><SelectItem value="24h">24h</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
              <CanalAviso id="he-canal" valor={edit.canal} onChange={(v) => setEdit({ ...edit, canal: v })} />
              <div className="space-y-1">
                <Label className="text-xs">Viagem</Label>
                <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={edit.viagemSel} onChange={(e) => setEdit({ ...edit, viagemSel: e.target.value })}>
                  <option value={SEM_VIAGEM}>Sem viagem</option>
                  {tripNames.map((n) => <option key={n} value={n}>{n}</option>)}
                  <option value={NOVA_VIAGEM}>+ Nova viagem</option>
                </select>
                {edit.viagemSel === NOVA_VIAGEM && <Input maxLength={60} value={edit.novaViagem} onChange={(e) => setEdit({ ...edit, novaViagem: e.target.value })} placeholder="Nome da viagem" />}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Monitorar até (opcional)</Label>
                <Input type="date" min={hojeSP()} value={edit.ate} onChange={(e) => setEdit({ ...edit, ate: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Site oficial do hotel (ao trocar, é revalidado)</Label>
                <Input value={edit.site} onChange={(e) => setEdit({ ...edit, site: e.target.value })} placeholder="https://www.hotel.com.br" />
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
                <Button type="submit" disabled={saving}>{saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden />}Salvar</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmBox} onOpenChange={(o: boolean) => !o && setConfirmBox(null)}>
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

export default HotelAlertsPanel;
