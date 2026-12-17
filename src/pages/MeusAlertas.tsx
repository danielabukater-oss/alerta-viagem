// Página /meus-alertas — a "gerência" de cada usuário: todos os alertas (passagens, hotéis e cruzeiros) numa lista só,
// agrupados pela viagem. A pessoa marca os alertas e vê quanto a viagem custaria com os preços atuais (sem inventar
// preço: item sem preço aparece como "sem preço ainda"; cruzeiro é estimado = preço por pessoa × passageiros).
import ConjuntoAlertas from "@/components/ConjuntoAlertas";
import { agruparPorChave, ordenarPorPreco } from "@/lib/agruparAlertas";
import { situacaoPreco, type Situacao } from "@/components/PriceVisuals";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { BedDouble, Bell, CalendarDays, CheckSquare, ChevronDown, Clock, FileDown, Pause, Play, Trash2, ExternalLink, Lightbulb, Plane, Ship, Square, Tag, Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import HeroSecao from "@/components/HeroSecao";
import CampoNumero from "@/components/CampoNumero";
import { useFlightAlerts, destLabel, departOf } from "@/components/AlertsPanel";
import { offerLinkInput } from "@/components/OfferCard";
import { allLinks, flightNumberText } from "@/lib/flightLinks";
import { exportarPdf } from "@/lib/exportarPdf";
import { atingiuAlvoVoo, passageirosDe, rotuloAlvoVoo } from "@/lib/alvo";
import { fmtDuplo, garantirCotacao, textoCotacao, useCambio } from "@/lib/cambio";
import { obsDoAlerta, useHotelAlerts } from "@/components/HotelAlertsPanel";
import { ChaveAgrupar, encerrado, lerPreferencia, gravarPreferencia, type ModoAgrupar } from "@/components/PriceVisuals";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { FILTROS_PADRAO, fimDaSaida, linksDaSaida, linksDeBusca, periodoSaida, rotuloBaseAlvo, type Monitorado, type Saida } from "@/lib/cruzeiros";
import { linksComparacao } from "@/lib/hotelBuscaLocal";
import { useLinksCruzeiros } from "@/lib/linksCruzeiros";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Tipo = "passagem" | "hotel" | "cruzeiro";
interface Item {
  id: string; // tipo:id
  tipo: Tipo;
  titulo: string;
  detalhe: string;
  viagem: string | null;
  ativo: boolean;
  preco: number | null; // preço atual na moeda abaixo
  moeda: string;
  base: string; // o que o preço representa
  porPessoa: boolean; // passagem: multiplica pela quantidade de pessoas escolhida
  pessoas: number; // cruzeiro: passageiros do alerta
  alvo: number | null;
  noAlvo: boolean; // preço atual dentro do alvo do alerta
  inicio: string | null; // 1º dia (AAAA-MM-DD)
  fim: string | null; // último dia
  flex: boolean; // datas flexíveis: período aproximado
  duracao: string | null; // "10 dias", "4 noites"
  data: string | null; // para ordenar
  pagina: { rota: string; chave: string };
  pausado: boolean; // pausado pela pessoa (dá para reativar)
  ficha: [string, string][]; // todos os detalhes, para o PDF
  links: { nome: string; url: string }[];
}

const dataHora = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const horaVoo = (s: string | null | undefined) => (s ? (s.length > 10 ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : fmtData(s)) : "—");
const duracaoMin = (m: number | null | undefined) => (m ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : null);
const paradasTxt = (n: number | null | undefined, lista?: { code: string; name?: string }[]) =>
  n == null ? null : n === 0 ? "direto" : `${n} parada${n > 1 ? "s" : ""}${lista?.length ? ` (${lista.map((x) => x.name || x.code).join(", ")})` : ""}`;
const somaDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const difDias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const fmtData = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
// Fichas do PDF: real e dólar lado a lado (PTAX do Banco Central). Na tela, usa ver() = moeda escolhida (R$/US$).
const dinheiro = (v: number, moeda = "BRL") => fmtDuplo(v, moeda);

const PLURAL: Record<Tipo, string> = { passagem: "Passagens", hotel: "Hotéis", cruzeiro: "Cruzeiros" };
// Cores por categoria (iguais às dos sites: azul passagens, laranja hotéis, verde-água cruzeiros).
const COR_TIPO: Record<Tipo, { nome: string; cls: string; Icone: typeof Plane; borda: string; fundo: string; bola: string; chipOn: string; chipOff: string }> = {
  passagem: { nome: "Passagem", cls: "bg-blue-100 text-blue-900", Icone: Plane, borda: "border-l-blue-500", fundo: "bg-blue-50/60", bola: "bg-gradient-to-br from-blue-500 to-violet-600", chipOn: "bg-blue-600 text-white border-blue-600", chipOff: "border-blue-300 bg-white text-blue-800" },
  hotel: { nome: "Hotel", cls: "bg-amber-100 text-amber-900", Icone: BedDouble, borda: "border-l-amber-500", fundo: "bg-amber-50/60", bola: "bg-gradient-to-br from-amber-500 to-rose-500", chipOn: "bg-amber-500 text-white border-amber-500", chipOff: "border-amber-300 bg-white text-amber-800" },
  cruzeiro: { nome: "Cruzeiro", cls: "bg-teal-100 text-teal-900", Icone: Ship, borda: "border-l-teal-500", fundo: "bg-teal-50/60", bola: "bg-gradient-to-br from-sky-500 to-teal-600", chipOn: "bg-teal-600 text-white border-teal-600", chipOff: "border-teal-300 bg-white text-teal-800" },
};

export default function MeusAlertas() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Moeda da tela (R$ padrão, US$ opcional) e cotação PTAX do Banco Central para converter e somar.
  const cambio = useCambio();
  const ver = (v: number, moeda = "BRL") => cambio.fmt(v, moeda);
  const emReais = (v: number | null, moeda: string) => (v == null ? null : cambio.paraBRL(v, moeda));
  const [pessoasPassagem, setPessoasPassagem] = useState<Record<string, number>>({});
  // Filtros fixos (linhas de botões), lembrados no navegador.

  // Filtros de seleção múltipla: categorias e viagens marcadas. Conjunto vazio = mostra tudo.
  const [cats, setCats] = useState<Set<Tipo>>(new Set());
  const [viagensSel, setViagensSel] = useState<Set<string>>(new Set());
  const alternarCat = (t: Tipo) => setCats((x) => { const n = new Set(x); if (n.has(t)) n.delete(t); else n.add(t); return n; });
  const alternarViagem = (v: string) => setViagensSel((x) => { const n = new Set(x); if (n.has(v)) n.delete(v); else n.add(v); return n; });
  const soAtivos = false; // a central mostra ativos e pausados (para poder reativar)
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("meus-alertas-agrupar", "viagem"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("meus-alertas-agrupar", v); };
  const ordem = "data" as "data" | "menor" | "maior"; // ordem por data (os sites têm os outros filtros)
  const [fechados, setFechados] = useState<Record<string, boolean>>({});

  useLinksCruzeiros(); // links de cruzeiro quebrados (verificador automático do site) vão para o fim
  const voos = useFlightAlerts();
  const hoteis = useHotelAlerts();
  const cruzeiros = useQuery({
    queryKey: ["cruise-alerts", user?.id], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await db.from("cruise_alerts").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as (Monitorado & { best_sailing_id?: string | null })[];
    },
  });

  // Datas das saídas dos cruzeiros (tabela pública do calendário) para saber o período e as noites.
  // Alerta de busca flexível: a saída é a mais barata achada na última verificação (best_sailing_id).
  const idsSaidas = [...new Set((cruzeiros.data ?? []).map((m) => m.sailing_id ?? m.best_sailing_id).filter(Boolean) as string[])];
  const saidasCruzeiro = useQuery({
    queryKey: ["cruise-sailings-alertas", idsSaidas.join(",")], enabled: idsSaidas.length > 0,
    queryFn: async () => {
      const [{ data, error }, { data: pr }] = await Promise.all([
        db.from("cruise_sailings").select("id, ship, line, embark_port, embark_country, embark_date, disembark_port, disembark_date, nights, itinerary, official_url, source_url").in("id", idsSaidas),
        db.from("cruise_prices").select("sailing_id, price, currency, basis, source, source_url, observed_at").in("sailing_id", idsSaidas).order("observed_at", { ascending: false }).limit(500),
      ]);
      if (error) throw error;
      return {
        saidas: (data ?? []) as { id: string; ship: string; line: string | null; embark_port: string | null; embark_country: string | null; embark_date: string; disembark_port: string | null; disembark_date: string | null; nights: number | null; itinerary: string[] | null; official_url: string | null }[],
        precos: (pr ?? []) as { sailing_id: string; price: number; currency: string; basis: string | null; source: string; source_url: string | null; observed_at: string }[],
      };
    },
  });

  const itens = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const a of voos.data?.alerts ?? []) {
      const ida = departOf(a);
      const precisaVolta = !!(a.search_mode === "flexible" ? a.trip_days : a.return_date);
      const o = [...(a.last_offers ?? [])].filter((x) => !x.one_way_fallback && x.source !== "month_stats" && (!precisaVolta || !!x.return_at)).sort((x, y) => x.price - y.price)[0];
      const lk = allLinks(o ? offerLinkInput(o, a.origin) : { origin: a.origin, destination: a.destination, depart_at: ida ?? null, return_at: a.return_date ?? null });
      const fichaVoo: [string, string][] = [
        ["Rota", `${a.origin} → ${destLabel(a)}${o?.city ? ` (${o.city})` : ""}`],
        ["Tipo", precisaVolta ? "Ida e volta" : "Só ida"],
        ["Datas monitoradas", a.search_mode === "flexible" ? `Ida entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)}${a.trip_days ? ` · ${a.trip_days} dias` : ""}` : `${fmtData(a.departure_date)}${a.return_date ? ` → ${fmtData(a.return_date)}` : ""}`],
        ...(o ? ([
          ["Companhia", o.airline_name || o.airline || "não informada"],
          ["Voo", flightNumberText(o.flight_number_label)],
          ["Ida", `${horaVoo(o.out_depart ?? o.depart_at)}${o.out_arrive ? ` → chega ${horaVoo(o.out_arrive)}` : ""}${duracaoMin(o.out_duration_min) ? ` · ${duracaoMin(o.out_duration_min)}` : ""}${paradasTxt(o.out_transfers ?? o.transfers, o.stops_out) ? ` · ${paradasTxt(o.out_transfers ?? o.transfers, o.stops_out)}` : ""}`],
          ...(o.return_at ? [["Volta", `${horaVoo(o.back_depart ?? o.return_at)}${o.back_arrive ? ` → chega ${horaVoo(o.back_arrive)}` : ""}${duracaoMin(o.back_duration_min) ? ` · ${duracaoMin(o.back_duration_min)}` : ""}${paradasTxt(o.back_transfers, o.stops_back) ? ` · ${paradasTxt(o.back_transfers, o.stops_back)}` : ""}`]] : []),
          ["Preço por pessoa", dinheiro(o.price)],
          ["Fonte do preço", o.source === "google_live" ? "Google Voos (ao vivo)" : o.source || "Travelpayouts"],
        ] as [string, string][]) : [["Oferta", "ainda sem oferta encontrada"] as [string, string]]),
        ["Bagagem / escalas pedidas", (() => {
          const ex = a as unknown as { checked_baggage?: string | null; max_stops?: string | null };
          const bag = ex.checked_baggage === "included" ? "bagagem despachada incluída" : ex.checked_baggage === "not-required" ? "sem bagagem despachada" : "qualquer bagagem";
          const esc = ex.max_stops === "0" ? "só voos diretos" : ex.max_stops === "1" ? "até 1 escala" : ex.max_stops === "2" ? "até 2 escalas" : "qualquer nº de escalas";
          return `${bag} · ${esc}`;
        })()],
        ["Preço-alvo", rotuloAlvoVoo(a, (v) => dinheiro(v))],
        ["Cotado em", dataHora(a.last_checked_at)],
      ];
      const linksVoo = [
        { nome: "Google Voos", url: lk.google }, { nome: "Skyscanner", url: lk.skyscanner }, { nome: "Kayak", url: lk.kayak },
        { nome: "Decolar", url: lk.decolar }, ...(lk.airline ? [{ nome: "Site da companhia", url: lk.airline }] : []),
      ].filter((l): l is { nome: string; url: string } => !!l.url);
      out.push({
        ficha: fichaVoo, links: linksVoo,
        id: `passagem:${a.id}`, tipo: "passagem", titulo: `${a.origin} → ${destLabel(a)}`,
        detalhe: a.search_mode === "flexible" ? `Ida entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)}${a.trip_days ? ` · ${a.trip_days} dias` : ""}` : `${fmtData(a.departure_date)}${a.return_date ? ` → ${fmtData(a.return_date)}` : " · só ida"}`,
        viagem: a.trip_name ?? null, ativo: a.status === "active" && !encerrado(a.monitor_until), pausado: a.status !== "active",
        preco: a.last_price == null ? null : Number(a.last_price), moeda: "BRL", base: "por pessoa", porPessoa: true, pessoas: passageirosDe(a),
        alvo: a.target_price == null ? null : Number(a.target_price), data: ida ?? null, pagina: { rota: "/", chave: "passagens-aba" },
        noAlvo: atingiuAlvoVoo(a, a.last_price),
        ...(a.search_mode === "flexible"
          ? { inicio: a.depart_from ?? null, fim: a.depart_from && a.trip_days ? somaDias(a.depart_from, a.trip_days) : a.depart_from ?? null, flex: true, duracao: a.trip_days ? `${a.trip_days} dias` : "só ida" }
          : { inicio: a.departure_date ?? null, fim: a.return_date ?? a.departure_date ?? null, flex: false, duracao: a.return_date && a.departure_date ? `${difDias(a.departure_date, a.return_date) + 1} dias` : "só ida" }),
      });
    }
    const hist = hoteis.data?.hist ?? [];
    for (const a of hoteis.data?.alerts ?? []) {
      // Menor total válido: o salvo no alerta ou a observação recente da Booking para as datas atuais.
      const desde = Date.now() - 3 * 864e5;
      const obs = hist.filter((h) => h.alert_id === a.id && h.price_total != null && Date.parse(h.checked_at) >= desde && obsDoAlerta(a, h.check_in, h.check_out)).map((h) => Number(h.price_total));
      const totais = [...obs, ...(a.last_price != null ? [Number(a.last_price)] : [])];
      const pax = a.adults + (a.children_ages?.length ?? 0);
      const menor = totais.length ? Math.min(...totais) : null;
      const noites = a.check_in && a.check_out ? Math.max(1, Math.round((Date.parse(a.check_out) - Date.parse(a.check_in)) / 864e5)) : null;
      // Alvo por diária só dá para comparar com o total quando as datas são fixas (noites conhecidas).
      const alvoTotal = a.target_price == null ? null : a.target_type === "total" ? Number(a.target_price) : noites ? Number(a.target_price) * noites : null;
      // Melhor oferta válida (última verificação ou Booking recente) com fonte, link e data.
      type Of = { fonte: string; total: number; diaria: number | null; url: string | null; quando: string | null; ci: string; co: string };
      const ofertasH: Of[] = [
        ...((a.last_result?.ofertas ?? []) as { source: string; price_total: number | null; price_night: number | null; url: string | null; check_in: string; check_out: string }[])
          .filter((o) => o.price_total != null && obsDoAlerta(a, o.check_in, o.check_out))
          .map((o) => ({ fonte: o.source, total: Number(o.price_total), diaria: o.price_night, url: o.url, quando: a.last_checked_at, ci: o.check_in, co: o.check_out })),
        ...hist.filter((h) => h.alert_id === a.id && h.price_total != null && Date.parse(h.checked_at) >= desde && obsDoAlerta(a, h.check_in, h.check_out))
          .map((h) => ({ fonte: h.source || "Booking.com", total: Number(h.price_total), diaria: h.price_night ?? null, url: h.url ?? null, quando: h.checked_at, ci: h.check_in!, co: h.check_out! })),
      ].sort((x, y) => x.total - y.total);
      const mo = ofertasH[0];
      const nMo = mo ? difDias(mo.ci, mo.co) : null;
      const fichaHotel: [string, string][] = [
        ["Hotel", a.hotels?.name ?? "—"],
        ...(a.hotels?.city ? [["Cidade", a.hotels.city] as [string, string]] : []),
        ...(a.hotels?.address ? [["Endereço", a.hotels.address] as [string, string]] : []),
        ["Datas monitoradas", a.search_mode === "flexible" ? `Check-in entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)} · ${a.nights_min}–${a.nights_max} noites` : `${fmtData(a.check_in)} → ${fmtData(a.check_out)}${noites ? ` · ${noites} noite${noites > 1 ? "s" : ""}` : ""}`],
        ["Hóspedes", `${a.adults} adulto(s)${a.children_ages?.length ? ` + ${a.children_ages.length} criança(s) de ${a.children_ages.join(", ")} anos` : ""} · ${a.rooms} quarto(s)`],
        ...(mo ? ([
          ["Melhor oferta", `${fmtData(mo.ci)} → ${fmtData(mo.co)}${nMo ? ` · ${nMo} noite${nMo > 1 ? "s" : ""}` : ""}`],
          ["Total da estadia", dinheiro(mo.total)],
          ["Diária", dinheiro(mo.diaria ?? (nMo ? mo.total / nMo : mo.total))],
          ["Fonte do preço", mo.fonte],
          ["Cotado em", dataHora(mo.quando)],
        ] as [string, string][]) : ([["Oferta", "ainda sem preço"], ["Última verificação", dataHora(a.last_checked_at)]] as [string, string][])),
        ["Preço-alvo", a.target_price != null ? `${dinheiro(Number(a.target_price))} ${a.target_type === "total" ? "no total" : "por noite"}` : "—"],
      ];
      const linksHotel = [
        ...(mo?.url ? [{ nome: `Oferta (${mo.fonte})`, url: mo.url }] : []),
        ...(a.hotels?.booking_url ? [{ nome: "Booking.com", url: a.hotels.booking_url }] : []),
        ...(a.hotels?.official_url ? [{ nome: "Site oficial", url: a.hotels.official_url }] : []),
        ...(a.hotels?.tripadvisor_key ? [{ nome: "TripAdvisor", url: `https://www.tripadvisor.com.br/Hotel_Review-${a.hotels.tripadvisor_key}` }] : []),
        // Opções de compra já com as datas e hóspedes (melhor oferta, datas fixas ou 1ª data da busca flexível).
        ...(() => {
          const ci = mo?.ci ?? a.check_in ?? a.depart_from ?? null;
          const co = mo?.co ?? a.check_out ?? (ci ? somaDias(ci, a.nights_min ?? 1) : null);
          if (!ci || !co || !a.hotels?.name) return [];
          return linksComparacao(a.hotels.name, a.hotels.city ?? null, { check_in: ci, check_out: co, adults: a.adults, children_ages: a.children_ages ?? [], rooms: a.rooms })
            .map((l) => ({ nome: `${l.source} (${fmtData(ci)} > ${fmtData(co)})`, url: l.url }));
        })(),
      ].filter((l, i, arr) => arr.findIndex((x) => x.url === l.url) === i);
      out.push({
        ficha: fichaHotel, links: linksHotel,
        noAlvo: menor != null && alvoTotal != null && menor <= alvoTotal,
        ...(a.search_mode === "flexible"
          ? { inicio: a.depart_from ?? null, fim: a.depart_from ? somaDias(a.depart_from, a.nights_max ?? a.nights_min ?? 1) : null, flex: true, duracao: `${a.nights_min}–${a.nights_max} noites` }
          : { inicio: a.check_in ?? null, fim: a.check_out ?? null, flex: false, duracao: noites ? `${noites} noite${noites > 1 ? "s" : ""}` : null }),
        id: `hotel:${a.id}`, tipo: "hotel", titulo: a.hotels?.name ?? "Hotel",
        detalhe: `${a.search_mode === "flexible" ? `Check-in entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)} · ${a.nights_min}–${a.nights_max} noites` : `${fmtData(a.check_in)} → ${fmtData(a.check_out)}`} · ${pax} pessoa(s) · ${a.rooms} quarto(s)`,
        viagem: a.trip_name ?? null, ativo: a.status === "active" && !encerrado(a.monitor_until), pausado: a.status !== "active",
        preco: totais.length ? Math.min(...totais) : null, moeda: "BRL", base: "total da estadia", porPessoa: false, pessoas: pax,
        alvo: a.target_price == null ? null : Number(a.target_price), data: a.check_in ?? a.depart_from ?? null, pagina: { rota: "/hoteis", chave: "hoteis-aba" },
      });
    }
    const porSaida = new Map((saidasCruzeiro.data?.saidas ?? []).map((x) => [x.id, x]));
    const precoPorSaida = new Map<string, NonNullable<typeof saidasCruzeiro.data>["precos"][number]>();
    for (const x of saidasCruzeiro.data?.precos ?? []) if (!precoPorSaida.has(x.sailing_id)) precoPorSaida.set(x.sailing_id, x);
    for (const m of cruzeiros.data ?? []) {
      const sid = m.sailing_id ?? m.best_sailing_id ?? null;
      const saida = sid ? porSaida.get(sid) : undefined;
      const pax = m.adults + (m.children_ages?.length ?? 0);
      const pc = sid ? precoPorSaida.get(sid) : undefined;
      const fichaCruzeiro: [string, string][] = [
        ...(saida ? ([
          ...(!m.sailing_id ? [["Alerta", "busca flexível · saída mais barata encontrada:"] as [string, string]] : []),
          ["Navio", `${saida.ship}${saida.line ? ` · ${saida.line}` : ""}`],
          ["Período", `${saida.embark_port ?? "—"} → ${saida.disembark_port ?? "—"} · ${periodoSaida(saida)}`],
          ...(saida.itinerary?.length ? [["Roteiro", saida.itinerary.join(" → ")] as [string, string]] : []),
        ] as [string, string][]) : ([["Alerta", m.sailing_id ? "saída não encontrada no calendário" : "busca flexível (várias saídas)"]] as [string, string][])),
        ["Passageiros", `${m.adults} adulto(s)${m.children_ages?.length ? ` + ${m.children_ages.length} criança(s) de ${m.children_ages.join(", ")} anos` : ""} · ${m.cabins} cabine(s) · cabine ${m.cabin_type}`],
        ...(m.last_price != null ? ([
          ["Preço por pessoa", `${dinheiro(Number(m.last_price), m.last_price_currency ?? m.currency ?? "BRL")}${pc?.basis ? ` (${pc.basis})` : ""}`],
          ["Total estimado", `${dinheiro(Number(m.last_price) * pax, m.last_price_currency ?? m.currency ?? "BRL")} (por pessoa × ${pax})`],
          ["Fonte do preço", pc?.source ?? "—"],
          ["Cotado em", dataHora(pc?.observed_at ?? m.last_checked_at)],
        ] as [string, string][]) : ([["Preço", "ainda sem preço confirmado"]] as [string, string][])),
        ["Preço-alvo", m.target_price ? `${dinheiro(Number(m.target_price), m.currency)} ${rotuloBaseAlvo(m.target_basis)}` : "—"],
      ];
      const paxL = { adultos: m.adults, criancas: m.children_ages?.length ?? 0 };
      const linksCruzeiro = [
        // Ordem (Daniel): 1º companhia (o 1º é o de comprar), depois sites de promoção, por último buscas e a fonte do preço.
        ...(saida
          ? linksDaSaida({ ...saida, line: saida.line ?? "", itinerary: saida.itinerary ?? [] } as unknown as Saida, paxL).map((l, i) => ({ nome: i === 0 ? `Comprar · ${l.fonte}` : l.fonte, url: l.url }))
          : linksDeBusca({ ...FILTROS_PADRAO, ...(m.search ?? {}) }, paxL).map((l) => ({ nome: l.fonte, url: l.url }))),
        ...(pc?.source_url ? [{ nome: `Fonte do preço (${pc.source})`, url: pc.source_url }] : []),
      ].filter((l, i, arr) => arr.findIndex((x) => x.url === l.url) === i).slice(0, 8);
      out.push({
        ficha: fichaCruzeiro, links: linksCruzeiro,
        id: `cruzeiro:${m.id}`, tipo: "cruzeiro", titulo: m.label,
        detalhe: `${saida ? `${saida.ship} · ${saida.embark_port ?? "—"} ${periodoSaida(saida)} · ` : ""}${m.adults} adulto(s)${m.children_ages?.length ? ` + ${m.children_ages.length} criança(s)` : ""} · ${m.cabins} cabine(s)`,
        viagem: m.trip_name ?? null, ativo: m.status !== "pausado" && !encerrado(m.monitor_until), pausado: m.status === "pausado",
        preco: m.last_price == null ? null : Number(m.last_price) * pax, moeda: m.last_price_currency ?? m.currency ?? "BRL",
        base: `estimado: preço por pessoa × ${pax}`, porPessoa: false, pessoas: pax,
        alvo: null, data: saida?.embark_date ?? null, pagina: { rota: "/cruzeiros", chave: "cruzeiros-aba" }, noAlvo: m.status === "atingido",
        inicio: saida?.embark_date ?? null, fim: saida ? fimDaSaida(saida) : null, flex: !m.sailing_id,
        duracao: saida?.nights ? `${saida.nights} noites` : m.sailing_id ? null : "datas flexíveis",
      });
    }
    // "Jan 27" e "jan27" são a mesma viagem: junta pelo nome sem maiúsculas/espaços e mostra a 1ª grafia.
    const grafia = new Map<string, string>();
    for (const it of out) if (it.viagem) { const k = it.viagem.toLocaleLowerCase("pt-BR").replace(/\s+/g, ""); if (!grafia.has(k)) grafia.set(k, it.viagem); }
    for (const it of out) if (it.viagem) it.viagem = grafia.get(it.viagem.toLocaleLowerCase("pt-BR").replace(/\s+/g, ""))!;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saidasCruzeiro só aparece como tipo; o dado usado é .data
  }, [voos.data, hoteis.data, cruzeiros.data, saidasCruzeiro.data, cambio.taxas]);

  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visiveis = itens.filter((i) =>
    (!cats.size || cats.has(i.tipo))
    && (!viagensSel.size || viagensSel.has(i.viagem ?? "__sem"))
  );

  // Sugestão por preço: o mais barato (em reais) de cada categoria dentro de cada viagem.
  const maisBaratos = useMemo(() => {
    const melhor = new Map<string, Item>();
    for (const i of visiveis) {
      if (emReais(i.preco, i.moeda) == null) continue;
      const k = `${i.viagem ?? "__sem"}|${i.tipo}`;
      const atual = melhor.get(k);
      if (!atual || emReais(i.preco, i.moeda)! < emReais(atual.preco, atual.moeda)!) melhor.set(k, i);
    }
    // Só vale a sugestão quando há mais de uma opção na mesma categoria e viagem.
    const conta = new Map<string, number>();
    for (const i of visiveis) if (emReais(i.preco, i.moeda) != null) { const k = `${i.viagem ?? "__sem"}|${i.tipo}`; conta.set(k, (conta.get(k) ?? 0) + 1); }
    return new Set([...melhor.entries()].filter(([k]) => (conta.get(k) ?? 0) > 1).map(([, i]) => i.id));
  }, [visiveis, cambio.taxas]); // eslint-disable-line react-hooks/exhaustive-deps
  const sugerir = () => {
    const ids = new Set<string>();
    const melhor = new Map<string, Item>();
    for (const i of visiveis) {
      if (emReais(i.preco, i.moeda) == null) continue;
      const k = `${i.viagem ?? "__sem"}|${i.tipo}`;
      const atual = melhor.get(k);
      if (!atual || emReais(i.preco, i.moeda)! < emReais(atual.preco, atual.moeda)!) melhor.set(k, i);
    }
    for (const i of melhor.values()) ids.add(i.id);
    setSel(ids);
  };

  const ordenar = (l: Item[]) => [...l].sort((a, b) => ordem === "data"
    ? (a.data ?? "9").localeCompare(b.data ?? "9")
    : (a.preco == null ? 1 : 0) - (b.preco == null ? 1 : 0) || (ordem === "menor" ? valorOrdem(a) - valorOrdem(b) : valorOrdem(b) - valorOrdem(a)));
  // Em reais (outras moedas pela PTAX); sem cotação, usa o número original.
  function valorOrdem(i: Item) { return emReais(i.preco, i.moeda) ?? i.preco ?? 0; }
  const SIT = [
    { k: "alvo", nome: "No alvo ou abaixo", f: (i: Item) => i.noAlvo },
    { k: "preco", nome: "Com preço, acima do alvo", f: (i: Item) => !i.noAlvo && i.preco != null },
    { k: "sem", nome: "Sem preço ainda", f: (i: Item) => i.preco == null },
  ];
  const viagens = useMemo(() => {
    const grupos = modo === "lista" ? [{ chave: "__todos", nome: "Todos os alertas", itens: visiveis }]
      : modo === "destino" ? (["passagem", "hotel", "cruzeiro"] as Tipo[]).map((t) => ({ chave: t, nome: PLURAL[t], itens: visiveis.filter((i) => i.tipo === t) }))
      : modo === "situacao" ? SIT.map((g) => ({ chave: g.k, nome: g.nome, itens: visiveis.filter(g.f) }))
      : [
          ...[...new Set(visiveis.map((i) => i.viagem).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR")).map((n) => ({ chave: n, nome: n, itens: visiveis.filter((i) => i.viagem === n) })),
          { chave: "__sem", nome: "Sem viagem", itens: visiveis.filter((i) => !i.viagem) },
        ];
    return grupos.filter((g) => g.itens.length).map((g) => ({ ...g, itens: ordenar(g.itens) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiveis, modo, ordem, cambio.taxas]);

  // Resumo do que está marcado: soma por moeda; itens sem preço ficam listados à parte.
  const marcados = visiveis.filter((i) => sel.has(i.id));
  const custo = (i: Item) => (i.preco == null ? null : i.porPessoa ? i.preco * (pessoasPassagem[i.id] ?? i.pessoas) : i.preco);
  // Soma em reais: dólar/euro entram convertidos pela PTAX; sem cotação, ficam à parte ("totais" = fora da soma).
  const totais = new Map<string, number>();
  const porTipo = new Map<Tipo, number>();
  let somaReais = 0;
  for (const i of marcados) {
    const c = custo(i);
    if (c == null) continue;
    const r = emReais(c, i.moeda);
    if (r == null) { totais.set(i.moeda, (totais.get(i.moeda) ?? 0) + c); continue; }
    somaReais += r;
    porTipo.set(i.tipo, (porTipo.get(i.tipo) ?? 0) + r);
  }
  const convertidos = marcados.filter((i) => i.preco != null && i.moeda !== "BRL" && emReais(i.preco, i.moeda) != null);
  const semPreco = marcados.filter((i) => i.preco == null);
  const nomesViagens = [...new Set(itens.map((i) => i.viagem).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));

  // PDF com tudo o que está marcado: ficha de cada alerta (dados, cotação, links) + resumo de gasto e dias.
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const exportar = async () => {
    if (!marcados.length) return;
    setGerandoPdf(true);
    try {
      await garantirCotacao(); // PDF sempre com real e dólar pela PTAX do Banco Central
      const cotacao = textoCotacao();
      const ordenados = [...marcados].sort((a, b) => (a.inicio ?? "9").localeCompare(b.inicio ?? "9"));
      const fichas = ordenados.map((i) => {
        const c = custo(i);
        const pessoas = pessoasPassagem[i.id] ?? i.pessoas;
        const linhas: [string, string][] = [...i.ficha, ...(i.porPessoa && i.preco != null ? ([["Pessoas viajando", String(pessoas)], ["Total da passagem", dinheiro(i.preco * pessoas)]] as [string, string][]) : [])];
        if (i.viagem) linhas.push(["Viagem", i.viagem]);
        return { tipo: i.tipo, titulo: i.titulo, linhas, links: i.links, valor: c != null ? dinheiro(c, i.moeda) : "sem preço ainda" };
      });
      const viagensSel = [...new Set(marcados.map((i) => i.viagem ?? "Sem viagem"))];
      exportarPdf(fichas, {
        titulo: viagensSel.length === 1 ? viagensSel[0] : "Minha viagem",
        total: dinheiro(totalBRL),
        cotacao: cotacao ? cotacao.replace("PTAX do Banco Central", "Câmbio: PTAX do Banco Central") : null,
        porCategoria: (["passagem", "hotel", "cruzeiro"] as Tipo[]).filter((t) => porTipo.get(t)).map((t) => [PLURAL[t], dinheiro(porTipo.get(t)!)] as [string, string]),
        periodo: diasViagem != null ? `${fmtData(iniViagem)} a ${fmtData(fimViagem)} · ${diasViagem} dia${diasViagem > 1 ? "s" : ""}${diasViagem > 1 ? ` / ${diasViagem - 1} noite${diasViagem > 2 ? "s" : ""}` : ""}${aproximado ? " (aproximado)" : ""}` : null,
        porDia: diasViagem && totalBRL ? dinheiro(totalBRL / diasViagem) : null,
        avisos: [
          ...(semPreco.length ? [`Sem preço ainda (fora da soma): ${semPreco.map((i) => i.titulo).join(", ")}.`] : []),
          cotacao ? `Valores em real e em dólar convertidos pela ${cotacao} (venda).` : "Cotação do Banco Central indisponível agora: valores só na moeda original.",
          ...(convertidos.length ? [`Preço publicado em outra moeda e convertido: ${convertidos.map((i) => `${i.titulo} (${i.moeda})`).join(", ")}.`] : []),
          ...[...totais.entries()].map(([m, v]) => `Mais ${dinheiro(v, m)} em outra moeda (sem cotação, fora do total em reais).`),
          ...(aproximado ? ["Período aproximado: há datas flexíveis ou itens sem data."] : []),
          "Passagem: preço por pessoa × pessoas viajando. Hotel: total da estadia. Cruzeiro: estimado (preço por pessoa × passageiros).",
        ],
      });
      toast.success("PDF gerado. Confira seus downloads.");
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setGerandoPdf(false);
    }
  };
  // Tempo da viagem marcada: do 1º dia ao último entre os itens com data.
  const comData = marcados.filter((i) => i.inicio);
  const iniViagem = comData.length ? comData.map((i) => i.inicio!).sort()[0] : null;
  const fimViagem = comData.length ? comData.map((i) => i.fim ?? i.inicio!).sort().slice(-1)[0] : null;
  const diasViagem = iniViagem && fimViagem ? difDias(iniViagem, fimViagem) + 1 : null;
  const aproximado = comData.some((i) => i.flex) || comData.length < marcados.length;
  const noitesHotel = marcados.filter((i) => i.tipo === "hotel" && !i.flex && i.inicio && i.fim).reduce((t, i) => t + difDias(i.inicio!, i.fim!), 0);

  // ---- Central de alertas: pausar / reativar / excluir cada alerta ----
  const qc = useQueryClient();
  const [confirmar, setConfirmar] = useState<Item | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const TABELA: Record<Tipo, { tabela: string; ativo: string; pausado: string; chave: string[] }> = {
    passagem: { tabela: "flight_alerts", ativo: "active", pausado: "paused", chave: ["alerts"] },
    hotel: { tabela: "hotel_alerts", ativo: "active", pausado: "paused", chave: ["hotel-alerts"] },
    cruzeiro: { tabela: "cruise_alerts", ativo: "ativo", pausado: "pausado", chave: ["cruise-alerts"] },
  };
  const idReal = (i: Item) => i.id.split(":")[1];
  const pausarOuReativar = async (i: Item) => {
    const t = TABELA[i.tipo];
    const reativar = i.pausado;
    setOcupado(i.id);
    const extra = reativar && i.tipo === "hotel" ? { fail_count: 0, next_check_at: new Date().toISOString() } : {};
    const { error } = await db.from(t.tabela).update({ status: reativar ? t.ativo : t.pausado, ...extra }).eq("id", idReal(i));
    setOcupado(null);
    if (error) return void toast.error(error.message.includes("Limite") ? "Você chegou ao limite de alertas ativos desse site. Pause outro antes." : "Não foi possível alterar. Tente de novo.");
    toast.success(reativar ? "Alerta reativado" : "Alerta pausado");
    qc.invalidateQueries({ queryKey: t.chave });
  };
  const excluir = async (i: Item) => {
    const t = TABELA[i.tipo];
    setOcupado(i.id);
    const { error } = await db.from(t.tabela).delete().eq("id", idReal(i));
    setOcupado(null);
    if (error) return void toast.error("Não foi possível excluir. Tente de novo.");
    setSel((s) => { const n = new Set(s); n.delete(i.id); return n; });
    toast.success("Alerta excluído");
    qc.invalidateQueries({ queryKey: t.chave });
  };

  const alternar = (ids: string[], marcar: boolean) => setSel((s) => { const n = new Set(s); for (const id of ids) { if (marcar) n.add(id); else n.delete(id); } return n; });
  const abrir = (i: Item) => { try { sessionStorage.setItem(i.pagina.chave, "alertas"); } catch { /* ignora */ } navigate(i.pagina.rota); };

  const carregando = voos.isLoading || hoteis.isLoading || cruzeiros.isLoading;
  const erro = voos.isError || hoteis.isError || cruzeiros.isError;
  const header = <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />;
  const dialogs = <><AuthDialog open={authOpen} onOpenChange={setAuthOpen} /><ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} /></>;

  if (loading) return <div className="min-h-screen bg-background">{header}</div>;
  if (!user) {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <main className="mx-auto max-w-3xl px-3 py-10 text-center text-sm">
          Para ver seus alertas, <button type="button" className="text-blue-700 underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.
        </main>
        {dialogs}
      </div>
    );
  }

  const totalBRL = somaReais;
  // Um cartão de alerta (o mesmo de antes); usado sozinho ou dentro do conjunto do mesmo alerta-base.
  const cartaoItem = (i: Item, embutido = false) => {
                  const t = COR_TIPO[i.tipo];
                  const marcado = sel.has(i.id);
                  const c = custo(i);
                  return (
                    <li key={i.id} className={`rounded-xl border border-l-[6px] p-3 text-sm shadow-sm transition-colors ${t.borda} ${marcado ? "border-y-primary border-r-primary ring-2 ring-primary/40 " + t.fundo : "bg-background"} ${i.ativo ? "" : "opacity-70"}`}>
                      {/* O cartão inteiro marca/desmarca (mais fácil no celular). */}
                      <div className="flex cursor-pointer items-start gap-3" onClick={(e) => { if ((e.target as HTMLElement).closest("button, input, a")) return; alternar([i.id], !marcado); }}>
                        {!embutido && <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow ${t.bola}`}><t.Icone className="h-5 w-5" aria-hidden /></span>}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!embutido && <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${t.cls}`}>{t.nome}</span>}
                            {!i.ativo && <span className="rounded bg-slate-200 px-1.5 text-[11px] font-semibold text-slate-700">{i.pausado ? "pausado" : "encerrado"}</span>}
                            {i.noAlvo && <span className="rounded bg-green-600 px-1.5 text-[11px] font-semibold text-white">No alvo</span>}
                            {maisBaratos.has(i.id) && <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-900"><Tag className="h-3 w-3" aria-hidden />Mais barato{modo === "viagem" && i.viagem ? " da viagem" : ""}</span>}
                          </div>
                          {!embutido && <p className="font-semibold leading-tight">{i.titulo}</p>}
                          {i.duracao && <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-900"><Clock className="h-3 w-3" aria-hidden />{i.duracao}{i.flex ? " · datas flexíveis" : ""}</span>}
                          <p className="text-xs text-muted-foreground">{i.detalhe}</p>
                          {i.porPessoa && marcado && (
                            <div className="flex items-center gap-2 pt-1 text-xs">
                              <span>Pessoas viajando:</span>
                              <div className="w-28"><CampoNumero aria-label="Pessoas viajando" min={1} max={9} value={pessoasPassagem[i.id] ?? i.pessoas} onChange={(n) => setPessoasPassagem((p) => ({ ...p, [i.id]: n }))} /></div>
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                          <input type="checkbox" aria-label={`Incluir ${i.titulo} no resumo`} className="h-5 w-5 accent-primary" checked={marcado} onChange={(e) => alternar([i.id], e.target.checked)} />
                          {i.preco != null ? (
                            <span className={`rounded-lg px-2 py-1 text-white shadow-sm ${i.noAlvo ? "bg-green-600" : "bg-slate-700"}`}>
                              <span className="block text-base font-bold leading-tight">{ver(c ?? i.preco, i.moeda)}</span>
                              <span className="block text-[10px] leading-tight opacity-90">{i.porPessoa ? `${ver(i.preco, i.moeda)}/pessoa` : i.tipo === "hotel" ? "estadia" : "estimado"}</span>
                            </span>
                          ) : <span className="rounded-lg bg-muted px-2 py-1 text-[11px] text-muted-foreground">sem preço ainda</span>}
                          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 underline" onClick={() => abrir(i)}>Abrir <ExternalLink className="h-3 w-3" aria-hidden /></button>
                        </div>
                      </div>
                      <div className="mt-2 flex gap-2 border-t pt-2">
                        <Button type="button" size="sm" variant="outline" className="h-8 flex-1" disabled={ocupado === i.id} onClick={() => pausarOuReativar(i)}>
                          {i.pausado ? <><Play className="mr-1 h-3.5 w-3.5" aria-hidden />Reativar</> : <><Pause className="mr-1 h-3.5 w-3.5" aria-hidden />Pausar</>}
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="h-8 flex-1 text-destructive hover:text-destructive" disabled={ocupado === i.id} onClick={() => setConfirmar(i)}>
                          <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden />Excluir
                        </Button>
                      </div>
                    </li>
                  );
  };

  /** Mesmo alerta-base (mesma rota / hotel / cruzeiro e mesmo tipo) = um cartão só; cada linha mostra só o período e o menor valor. */
  const chaveBase = (i: Item) => `${i.tipo}|${i.titulo}|${i.tipo === "passagem" ? (i.duracao === "só ida" ? "si" : "iv") : ""}`;
  const sitItem = (i: Item): Situacao => {
    if (!i.ativo) return "pausado";
    if (i.noAlvo) return "atingido";
    const s = situacaoPreco(i.preco, i.alvo);
    return s === "atingido" ? "perto" : s;
  };
  const conjuntoItens = (lista: Item[], gk: string) => {
    const i0 = lista[0];
    const t = COR_TIPO[i0.tipo];
    const ord = ordenarPorPreco(lista, (i) => emReais(i.preco, i.moeda));
    const ids = lista.map((i) => i.id);
    const todos = ids.every((id) => sel.has(id));
    return (
      <li key={`${gk}-${chaveBase(i0)}`} className="list-none">
        <ConjuntoAlertas
          titulo={<><span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${t.cls}`}>{t.nome}</span><span className="break-words">{i0.titulo}</span></>}
          comum={i0.tipo === "passagem" ? <>Preço por pessoa · {i0.duracao}</> : null}
          linhas={ord.map((i) => {
            const c = custo(i);
            return {
              id: i.id, periodo: i.detalhe, preco: i.preco != null ? ver(c ?? i.preco, i.moeda) : null, situacao: sitItem(i),
              marca: [sel.has(i.id) && "no resumo", !i.ativo && (i.pausado ? "pausado" : "encerrado")].filter(Boolean).join(" · ") || null,
            };
          })}
          detalhe={(id) => { const i = lista.find((x) => x.id === id); return i ? <ul className="list-none">{cartaoItem(i, true)}</ul> : null; }}
          acoes={<Button size="sm" variant="outline" onClick={() => alternar(ids, !todos)}>
            {todos ? <><CheckSquare className="mr-1 h-4 w-4" aria-hidden />Desmarcar todos</> : <><Square className="mr-1 h-4 w-4" aria-hidden />Marcar todos</>}
          </Button>}
        />
      </li>
    );
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-background pb-24">
      {header}
      <main className="mx-auto max-w-3xl space-y-4 px-3 sm:px-4">
        <div className="pt-1">
          <HeroSecao cor="meus" Icone={Bell} titulo="Meus alertas" subtitulo="Planeje a viagem: escolha passagem, hotel e cruzeiro e veja quanto vai gastar e quantos dias ela dura." numeros={[
            { valor: nomesViagens.length, rotulo: nomesViagens.length === 1 ? "viagem" : "viagens" },
            { valor: itens.filter((i) => i.ativo).length, rotulo: "alertas ativos" },
            { valor: marcados.length ? ver(totalBRL) : "—", rotulo: "total marcado" },
          ]} />
        </div>

        {/* ---------- Planejador: quanto gasta e quanto tempo ---------- */}
        <section className="space-y-3 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-cyan-50 p-3 shadow-sm" aria-labelledby="planeje">
          <h2 id="planeje" className="flex items-center gap-2 text-lg font-bold text-emerald-900"><Wallet className="h-5 w-5" aria-hidden />Planeje sua viagem</h2>
          {nomesViagens.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-emerald-900">Toque numa viagem para marcar tudo dela:</p>
              <div className="flex flex-wrap gap-2">
                {nomesViagens.map((n) => {
                  const ids = itens.filter((i) => i.viagem === n && (!soAtivos || i.ativo)).map((i) => i.id);
                  const ativa = ids.length > 0 && ids.every((id) => sel.has(id)) && sel.size === ids.length;
                  return (
                    <button key={n} type="button" aria-pressed={ativa} onClick={() => setSel(new Set(ids))}
                      className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${ativa ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-300 bg-white text-emerald-900"}`}>
                      {n} <span className="text-xs font-normal opacity-80">({ids.length})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!marcados.length ? (
            <p className="rounded-xl bg-white/70 p-3 text-sm text-emerald-900">
              {nomesViagens.length ? "Escolha uma viagem acima ou marque os alertas na lista abaixo." : "Marque os alertas na lista abaixo (passagem, hotel, cruzeiro) para ver o total e os dias. Dica: dê o mesmo nome de viagem aos alertas para marcar tudo de uma vez."}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-white p-2 shadow-sm"><p className="text-lg font-bold text-emerald-700">{ver(totalBRL)}</p><p className="text-[11px] text-muted-foreground">total estimado</p></div>
                <div className="rounded-xl bg-white p-2 shadow-sm"><p className="text-lg font-bold text-violet-700">{diasViagem != null ? `${diasViagem} dia${diasViagem > 1 ? "s" : ""}` : "—"}</p><p className="text-[11px] text-muted-foreground">{diasViagem != null && diasViagem > 1 ? `${diasViagem - 1} noite${diasViagem > 2 ? "s" : ""}` : "duração"}{aproximado && diasViagem != null ? " · aprox." : ""}</p></div>
                <div className="rounded-xl bg-white p-2 shadow-sm"><p className="text-lg font-bold text-sky-700">{diasViagem && totalBRL ? ver(totalBRL / diasViagem) : "—"}</p><p className="text-[11px] text-muted-foreground">por dia</p></div>
              </div>
              {totalBRL > 0 && (
                <div className="space-y-1">
                  <div className="flex h-3 overflow-hidden rounded-full bg-white" aria-hidden>
                    {(["passagem", "hotel", "cruzeiro"] as Tipo[]).filter((t) => porTipo.get(t)).map((t) => (
                      <div key={t} className={COR_TIPO[t].bola} style={{ width: `${(porTipo.get(t)! / totalBRL) * 100}%` }} />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {(["passagem", "hotel", "cruzeiro"] as Tipo[]).filter((t) => porTipo.get(t)).map((t) => {
                      const T = COR_TIPO[t];
                      return <span key={t} className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-full ${T.bola}`} />{PLURAL[t]}: <b>{ver(porTipo.get(t)!)}</b> ({Math.round((porTipo.get(t)! / totalBRL) * 100)}%)</span>;
                    })}
                  </div>
                </div>
              )}
              {/* Linha do tempo: o que acontece em cada data. */}
              <ol className="space-y-1.5">
                {[...marcados].sort((a, b) => (a.inicio ?? "9").localeCompare(b.inicio ?? "9")).map((i) => {
                  const T = COR_TIPO[i.tipo];
                  const c = custo(i);
                  return (
                    <li key={i.id} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-xs shadow-sm">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white ${T.bola}`}><T.Icone className="h-3.5 w-3.5" aria-hidden /></span>
                      <span className="w-24 shrink-0 font-medium">{i.inicio ? `${fmtData(i.inicio).slice(0, 5)}${i.fim && i.fim !== i.inicio ? ` → ${fmtData(i.fim).slice(0, 5)}` : ""}` : "sem data"}</span>
                      <span className="min-w-0 flex-1 truncate">{i.titulo}{i.duracao ? ` · ${i.duracao}` : ""}</span>
                      <span className="shrink-0 font-semibold">{c != null ? ver(c, i.moeda) : "—"}</span>
                    </li>
                  );
                })}
              </ol>
              {[...totais.entries()].map(([m, v]) => <p key={m} className="text-xs text-amber-800">+ {ver(v, m)} em {m} (sem cotação do Banco Central agora, fora do total).</p>)}
              {!!convertidos.length && <p className="text-[11px] text-muted-foreground">Inclui preço convertido pelo câmbio oficial do Banco Central.</p>}
              {!!semPreco.length && <p className="text-xs text-amber-800">Ainda sem preço (fora da soma): {semPreco.map((i) => i.titulo).join(", ")}.</p>}
              {aproximado && <p className="text-xs text-emerald-900">Período aproximado: há datas flexíveis ou alerta sem data.</p>}
              <p className="text-[11px] text-muted-foreground">Passagem: preço por pessoa × pessoas · hotel: total da estadia · cruzeiro: estimado por pessoa × passageiros. Preços das últimas verificações; confirme o valor final na loja.</p>
              <Button className="w-full bg-gradient-to-r from-emerald-600 to-cyan-700 text-white hover:opacity-90" disabled={gerandoPdf} onClick={exportar}>
                <FileDown className="mr-1 h-4 w-4" aria-hidden />{gerandoPdf ? "Gerando PDF…" : `Exportar PDF (${marcados.length} ${marcados.length === 1 ? "item" : "itens"} + resumo)`}
              </Button>
            </>
          )}
        </section>

        <div className="space-y-3 rounded-2xl border bg-card p-3 text-sm shadow-sm">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Categorias">
              {(["passagem", "hotel", "cruzeiro"] as Tipo[]).map((t) => {
                const T = COR_TIPO[t];
                const on = cats.has(t);
                return (
                  <button key={t} type="button" aria-pressed={on} onClick={() => alternarCat(t)}
                    className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition-colors ${on ? T.chipOn : T.chipOff}`}>
                    <T.Icone className="h-4 w-4" aria-hidden />{PLURAL[t]}
                    <span className={`rounded-full px-1.5 text-[10px] ${on ? "bg-white/25" : "bg-muted text-foreground"}`}>{itens.filter((i) => i.tipo === t).length}</span>
                  </button>
                );
              })}
            </div>
            {nomesViagens.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Viagens">
                {[...nomesViagens, ...(itens.some((i) => !i.viagem) ? ["__sem"] : [])].map((v) => {
                  const on = viagensSel.has(v);
                  return (
                    <button key={v} type="button" aria-pressed={on} onClick={() => alternarViagem(v)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-300 bg-white text-emerald-900"}`}>
                      {v === "__sem" ? "Sem viagem" : v}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              {cats.size || viagensSel.size ? <>Mostrando só o que está marcado. <button type="button" className="text-blue-700 underline" onClick={() => { setCats(new Set()); setViagensSel(new Set()); }}>Mostrar tudo</button></> : "Toque nas categorias ou viagens para ver só elas (dá para escolher mais de uma)."}
            </p>
          </div>
          <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Categoria" />
          <Button className="w-full bg-gradient-to-r from-emerald-600 to-cyan-700 text-white hover:opacity-90" onClick={sugerir} disabled={!visiveis.some((i) => i.preco != null)}>
            <Lightbulb className="mr-1 h-4 w-4" aria-hidden />Sugerir a combinação mais barata
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => alternar(visiveis.map((i) => i.id), true)}><CheckSquare className="mr-1 h-4 w-4" aria-hidden />Marcar todos</Button>
            <Button size="sm" variant="outline" disabled={!sel.size} onClick={() => setSel(new Set())}><Square className="mr-1 h-4 w-4" aria-hidden />Limpar</Button>
            {modo !== "lista" && viagens.length > 1 && <>
              <Button size="sm" variant="ghost" onClick={() => setFechados({})}>Abrir todos</Button>
              <Button size="sm" variant="ghost" onClick={() => setFechados(Object.fromEntries(viagens.map((g) => [g.chave, true])))}>Fechar todos</Button>
            </>}
          </div>
          <p className="text-[11px] text-muted-foreground">Toque num alerta para incluir no resumo. A sugestão marca, em cada viagem, a opção mais barata de cada categoria.</p>
        </div>

        {erro && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar todos os alertas. Recarregue a página.</p>}
        {carregando && <p className="text-sm text-muted-foreground">Carregando seus alertas…</p>}
        {!carregando && !visiveis.length && (
          <div className="rounded-xl border border-dashed p-6 text-center text-sm">
            <p className="font-medium">{itens.length ? "Nenhum alerta ativo." : "Você ainda não tem alertas."}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button asChild size="sm"><Link to="/"><Plane className="mr-1 h-4 w-4" aria-hidden />Passagens</Link></Button>
              <Button asChild size="sm"><Link to="/hoteis"><BedDouble className="mr-1 h-4 w-4" aria-hidden />Hotéis</Link></Button>
              <Button asChild size="sm"><Link to="/cruzeiros"><Ship className="mr-1 h-4 w-4" aria-hidden />Cruzeiros</Link></Button>
            </div>
          </div>
        )}

        {viagens.map((g) => {
          const ids = g.itens.map((i) => i.id);
          const todos = ids.every((id) => sel.has(id));
          const fechado = modo !== "lista" && !!fechados[g.chave];
          const comPreco = g.itens.map((i) => emReais(i.preco, i.moeda)).filter((v): v is number => v != null);
          const menor = comPreco.length ? Math.min(...comPreco) : null;
          const rotuloGrupo = modo === "viagem" ? "viagem" : "grupo";
          return (
            <section key={g.chave} className={`space-y-2 rounded-2xl border p-3 ${modo === "destino" && COR_TIPO[g.chave as Tipo] ? COR_TIPO[g.chave as Tipo].fundo : "bg-card/60"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={!fechado} onClick={() => setFechados((f) => ({ ...f, [g.chave]: !fechado }))}>
                  <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${fechado ? "-rotate-90" : ""}`} aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-semibold">{g.nome} <span className="text-xs font-normal text-muted-foreground">· {g.itens.length} alerta(s)</span></span>
                    {menor != null && <span className="block text-xs text-muted-foreground">a partir de {ver(menor)}</span>}
                  </span>
                </button>
                <Button size="sm" variant="outline" onClick={() => alternar(ids, !todos)}>
                  {todos ? <><CheckSquare className="mr-1 h-4 w-4" aria-hidden />Desmarcar {rotuloGrupo}</> : <><Square className="mr-1 h-4 w-4" aria-hidden />Marcar {rotuloGrupo}</>}
                </Button>
              </div>
              {!fechado && <ul className="space-y-2">
                {agruparPorChave(g.itens, chaveBase).map((c) => c.length === 1 ? cartaoItem(c[0]) : conjuntoItens(c, g.chave))}
              </ul>}
            </section>
          );
        })}
      </main>

      {marcados.length > 0 && (
        <div className="app-acima-barra fixed inset-x-0 bottom-0 z-30 bg-gradient-to-r from-emerald-600 to-cyan-700 text-white shadow-[0_-4px_16px_rgba(0,0,0,0.18)]">
          <button type="button" className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-3 py-2.5 text-left sm:px-4" onClick={() => document.getElementById("planeje")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold"><Wallet className="h-5 w-5 shrink-0" aria-hidden />
              <span className="truncate">{marcados.length} {marcados.length === 1 ? "item" : "itens"}{diasViagem != null ? ` · ${diasViagem} dia${diasViagem > 1 ? "s" : ""}` : ""}{aproximado && diasViagem != null ? " (aprox.)" : ""}</span>
            </span>
            <span className="rounded-lg bg-white/20 px-3 py-1 text-lg font-bold">{ver(totalBRL)}</span>
          </button>
        </div>
      )}
      <AlertDialog open={!!confirmar} onOpenChange={(o) => !o && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir alerta?</AlertDialogTitle>
            <AlertDialogDescription>{confirmar ? `${COR_TIPO[confirmar.tipo].nome}: ${confirmar.titulo}. O histórico de preços sai junto. Se quiser só parar os avisos, use "Pausar".` : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { const i = confirmar; setConfirmar(null); if (i) void excluir(i); }}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {dialogs}
    </div>
  );
}
