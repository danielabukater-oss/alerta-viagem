// Página /compartilhar (Daniel, 31/12/2026; antes "Meus alertas", com planejador, filtros e agrupamento, que ele achou
// complexa demais). Um passo só: marcar a viagem inteira (ou abrir e marcar alguns alertas) e enviar mensagem ou PDF.
// Não inventa preço: item sem preço aparece como "sem preço"; cruzeiro é estimado = preço por pessoa × passageiros.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BedDouble, Check, ChevronDown, FileText, Loader2, Minus, Plane, Share2, Ship } from "lucide-react";
import { Button } from "@/components/ui/button";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import { useFlightAlerts, destLabel, departOf } from "@/components/AlertsPanel";
import { offerLinkInput } from "@/components/OfferCard";
import { allLinks, flightNumberText, fonteAoVivo } from "@/lib/flightLinks";
import { exportarPdf } from "@/lib/exportarPdf";
import { atingiuAlvoVoo, passageirosDe, rotuloAlvoVoo, valorParaAlvoVoo } from "@/lib/alvo";
import { fmtDuplo, garantirCotacao, textoCotacao, useCambio } from "@/lib/cambio";
import { obsDoAlerta, useHotelAlerts } from "@/components/HotelAlertsPanel";
import { ChaveAgrupar, Chip, COR_SITUACAO, encerrado, gravarPreferencia, lerPreferencia, ORDEM_SITUACAO, ORDENS, Organizar, paradoPorOutroMotivo, porSituacao, Segmentado, situacaoPreco, type ModoAgrupar, type OrdemAlertas, type Situacao } from "@/components/PriceVisuals";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { FILTROS_PADRAO, fimDaSaida, linksDaSaida, linksDeBusca, periodoSaida, rotuloBaseAlvo, situacaoAlerta, type Monitorado, type Preco, type Saida } from "@/lib/cruzeiros";
import { linksComparacao } from "@/lib/hotelBuscaLocal";
import { useLinksCruzeiros } from "@/lib/linksCruzeiros";
import { tipoAparelho } from "@/lib/app";
import { textoCompartilhar } from "@/lib/textoCompartilhar";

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
  pausado: boolean; // parado por qualquer motivo (dá para reativar)
  situacao: string; // por que está parado
  sit: Situacao; // a mesma situação mostrada na seção do alerta
  lugar: string; // destino do voo, cidade do hotel ou porto do cruzeiro (agrupar por destino)
  vencido: boolean; // "monitorar até" já passou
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
// Cor de cada seção vem de data-secao (src/index.css).
const TIPO: Record<Tipo, { secao: string; emoji: string; Icone: typeof Plane }> = {
  passagem: { secao: "passagens", emoji: "✈️", Icone: Plane }, hotel: { secao: "hoteis", emoji: "🏨", Icone: BedDouble }, cruzeiro: { secao: "cruzeiros", emoji: "🚢", Icone: Ship },
};
const ORDEM: Tipo[] = ["passagem", "hotel", "cruzeiro"];
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Quadradinho de marcar: vazio, com traço (só alguns) ou marcado. */
const Marca = ({ estado }: { estado: "nao" | "alguns" | "sim" }) => (
  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${estado === "nao" ? "border-slate-400 bg-card" : "border-primary bg-primary text-primary-foreground"}`} aria-hidden>
    {estado === "sim" ? <Check className="h-4 w-4" strokeWidth={3} /> : estado === "alguns" ? <Minus className="h-4 w-4" strokeWidth={3} /> : null}
  </span>
);

export default function Compartilhar() {
  const { user, loading } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Moeda da tela (R$ padrão, US$ opcional) e cotação PTAX do Banco Central para converter e somar.
  const cambio = useCambio();
  const ver = (v: number, moeda = "BRL") => cambio.fmt(v, moeda);
  const emReais = (v: number | null, moeda: string) => (v == null ? null : cambio.paraBRL(v, moeda));
  const [abertos, setAbertos] = useState<Set<string>>(new Set()); // viagens abertas para escolher só alguns alertas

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
          ["Fonte do preço", fonteAoVivo(o.source) ? fonteAoVivo(o.source)! : o.source === "combo_one_way" ? "Travelpayouts (ida e volta separadas)" : "Travelpayouts"],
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
        ficha: fichaVoo, links: linksVoo, lugar: destLabel(a),
        sit: situacaoPreco(valorParaAlvoVoo(a, a.last_price), Number(a.target_price), paradoPorOutroMotivo(a)),
        id: `passagem:${a.id}`, tipo: "passagem", titulo: `${a.origin} → ${destLabel(a)}`,
        detalhe: a.search_mode === "flexible" ? `Ida entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)}${a.trip_days ? ` · ${a.trip_days} dias` : ""}` : `${fmtData(a.departure_date)}${a.return_date ? ` → ${fmtData(a.return_date)}` : " · só ida"}`,
        viagem: a.trip_name ?? null, ativo: a.status === "active" && !encerrado(a.monitor_until), pausado: a.status !== "active" || encerrado(a.monitor_until), situacao: a.status === "triggered" ? "alvo atingido · avisado" : a.status === "expired" ? "data passou" : a.status !== "active" ? "pausado" : "encerrado", vencido: encerrado(a.monitor_until),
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
        ...(a.hotels?.official_url ? [{ nome: "Site oficial", url: a.hotels.official_url }] : []),
        ...(a.hotels?.tripadvisor_key ? [{ nome: "TripAdvisor", url: `https://www.tripadvisor.com.br/Hotel_Review-${a.hotels.tripadvisor_key}` }] : []),
        // Opções de compra já com as datas e hóspedes (melhor oferta, datas fixas ou 1ª data da busca flexível).
        ...(() => {
          const ci = mo?.ci ?? a.check_in ?? a.depart_from ?? null;
          const co = mo?.co ?? a.check_out ?? (ci ? somaDias(ci, a.nights_min ?? 1) : null);
          if (!ci || !co || !a.hotels?.name) return [];
          return linksComparacao(a.hotels.name, a.hotels.city ?? null, { check_in: ci, check_out: co, adults: a.adults, children_ages: a.children_ages ?? [], rooms: a.rooms }, a.hotels.booking_url)
            .map((l) => ({ nome: `${l.source} (${fmtData(ci)} > ${fmtData(co)})`, url: l.url }));
        })(),
      ].filter((l, i, arr) => arr.findIndex((x) => x.url === l.url) === i);
      const diarias = ofertasH.map((o) => o.diaria ?? o.total / Math.max(1, difDias(o.ci, o.co)));
      const comparavel = a.target_type === "total" ? menor : diarias.length ? Math.min(...diarias) : menor != null && noites ? menor / noites : null;
      out.push({
        ficha: fichaHotel, links: linksHotel, lugar: a.hotels?.city || a.hotels?.name || "Sem cidade",
        sit: situacaoPreco(comparavel, a.target_price == null ? null : Number(a.target_price), paradoPorOutroMotivo(a)),
        noAlvo: menor != null && alvoTotal != null && menor <= alvoTotal,
        ...(a.search_mode === "flexible"
          ? { inicio: a.depart_from ?? null, fim: a.depart_from ? somaDias(a.depart_from, a.nights_max ?? a.nights_min ?? 1) : null, flex: true, duracao: `${a.nights_min}–${a.nights_max} noites` }
          : { inicio: a.check_in ?? null, fim: a.check_out ?? null, flex: false, duracao: noites ? `${noites} noite${noites > 1 ? "s" : ""}` : null }),
        id: `hotel:${a.id}`, tipo: "hotel", titulo: a.hotels?.name ?? "Hotel",
        detalhe: `${a.search_mode === "flexible" ? `Check-in entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)} · ${a.nights_min}–${a.nights_max} noites` : `${fmtData(a.check_in)} → ${fmtData(a.check_out)}`} · ${pax} pessoa(s) · ${a.rooms} quarto(s)`,
        viagem: a.trip_name ?? null, ativo: a.status === "active" && !encerrado(a.monitor_until), pausado: a.status !== "active" || encerrado(a.monitor_until), situacao: a.status === "triggered" ? "alvo atingido · avisado" : a.status === "expired" ? "data passou" : a.status !== "active" ? "pausado" : "encerrado", vencido: encerrado(a.monitor_until),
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
      const sc = situacaoAlerta(m.last_price == null ? null : { price: Number(m.last_price), currency: m.last_price_currency ?? m.currency ?? "BRL" } as Preco, m.target_price, m.target_basis, m.currency, pax, m.cabins, saida?.nights);
      out.push({
        ficha: fichaCruzeiro, links: linksCruzeiro, lugar: saida?.embark_port ? `Saindo de ${saida.embark_port}` : "Cruzeiro sem saída encontrada",
        sit: m.status === "pausado" || encerrado(m.monitor_until) ? "pausado" : sc === "nao_comparavel" ? "sem_preco" : sc,
        id: `cruzeiro:${m.id}`, tipo: "cruzeiro", titulo: m.label,
        detalhe: `${saida ? `${saida.ship} · ${saida.embark_port ?? "—"} ${periodoSaida(saida)} · ` : ""}${m.adults} adulto(s)${m.children_ages?.length ? ` + ${m.children_ages.length} criança(s)` : ""} · ${m.cabins} cabine(s)`,
        viagem: m.trip_name ?? null, ativo: m.status === "ativo" && !encerrado(m.monitor_until), pausado: m.status !== "ativo" || encerrado(m.monitor_until), situacao: m.status === "atingido" ? "alvo atingido · avisado" : m.status === "pausado" ? "pausado" : "encerrado", vencido: encerrado(m.monitor_until),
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

  // Organizar: as mesmas funções das seções (agrupar, ordenar, mostrar só uma viagem).
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("compartilhar-agrupar", "viagem"));
  const [ordem, setOrdemState] = useState<OrdemAlertas>(() => lerPreferencia<OrdemAlertas>("compartilhar-ordem", "situacao"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("compartilhar-agrupar", v); };
  const setOrdem = (v: OrdemAlertas) => { setOrdemState(v); gravarPreferencia("compartilhar-ordem", v); };
  const [filtro, setFiltro] = useState("todas");
  const porData = [...itens].sort((a, b) => (a.data ?? "9").localeCompare(b.data ?? "9") || ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
  const valor = (i: Item) => emReais(i.preco, i.moeda) ?? i.preco ?? Infinity;
  const ordenados = ordem === "situacao" ? porSituacao(porData, (i) => i.sit) : ordem === "preco" ? [...porData].sort((a, b) => (valor(a) === valor(b) ? 0 : valor(a) - valor(b))) : porData;
  const nomes = (f: (i: Item) => string | null) => [...new Set(itens.map(f).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const viagens = [...nomes((i) => i.viagem).map((n) => ({ chave: n, nome: n })), ...(itens.some((i) => !i.viagem) ? [{ chave: "__sem", nome: "Sem viagem" }] : [])];
  const filtroEf = modo === "viagem" && viagens.some((v) => v.chave === filtro) ? filtro : "todas";
  const grupos = (
    modo === "lista" ? [{ chave: "__todos", nome: "Todos os alertas", itens: ordenados }]
    : modo === "situacao" ? ORDEM_SITUACAO.map((k) => ({ chave: `s:${k}`, nome: COR_SITUACAO[k].rotulo, itens: ordenados.filter((i) => i.sit === k) }))
    : modo === "destino" ? nomes((i) => i.lugar).map((n) => ({ chave: `d:${n}`, nome: n, itens: ordenados.filter((i) => i.lugar === n) }))
    : viagens.filter((v) => filtroEf === "todas" || v.chave === filtroEf).map((v) => ({ ...v, itens: ordenados.filter((i) => (i.viagem ?? "__sem") === v.chave) }))
  ).filter((g) => g.itens.length);
  const marcar = (ids: string[], sim: boolean) => setSel((s) => { const n = new Set(s); for (const id of ids) { if (sim) n.add(id); else n.delete(id); } return n; });

  // O que foi marcado continua marcado ao mudar a organização ou o filtro. Sai na mensagem por viagem.
  const posViagem = (i: Item) => viagens.findIndex((v) => v.chave === (i.viagem ?? "__sem"));
  const marcados = ordenados.filter((i) => sel.has(i.id)).sort((a, b) => posViagem(a) - posViagem(b));
  const naTela = new Set(grupos.flatMap((g) => g.itens.map((i) => i.id)));
  const foraDaTela = marcados.filter((i) => !naTela.has(i.id)).length;
  const custo = (i: Item) => (i.preco == null ? null : i.porPessoa ? i.preco * i.pessoas : i.preco);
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

  const [enviando, setEnviando] = useState<"pdf" | null>(null);
  const baixar = (arquivo: File) => {
    const a = document.createElement("a"), url = URL.createObjectURL(arquivo);
    a.href = url; a.download = arquivo.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  /** Datas curtas: "12/03 a 19/03/2027". Busca flexível de cruzeiro sem saída: "datas flexíveis". */
  const quando = (i: Item) => {
    if (!i.inicio) return i.duracao ?? "sem data";
    const fim = i.fim && i.fim !== i.inicio ? i.fim : null;
    return `${i.flex && i.tipo !== "cruzeiro" ? "a partir de " : ""}${fim && !(i.flex && i.tipo !== "cruzeiro") ? `${dm(i.inicio)} a ${dm(fim)}/${fim.slice(0, 4)}` : fmtData(i.inicio)}${i.flex && i.tipo !== "cruzeiro" && i.duracao ? ` · ${i.duracao}` : ""}`;
  };
  const precoTexto = (i: Item) => (i.preco == null ? null : i.porPessoa ? `${ver(i.preco, i.moeda)} por pessoa` : `${ver(i.preco, i.moeda)} ${i.tipo === "hotel" ? "a estadia" : `para ${i.pessoas} pessoa${i.pessoas > 1 ? "s" : ""} (estimado)`}`);
  // Celular: abre a lista do próprio aparelho (WhatsApp, e-mail…). Computador: WhatsApp Web.
  const enviarMensagem = async () => {
    const texto = textoCompartilhar(marcados.map((i) => ({ emoji: TIPO[i.tipo].emoji, titulo: i.titulo, quando: quando(i), preco: precoTexto(i), viagem: i.viagem, link: i.links[0]?.url ?? null })));
    if (navigator.share && tipoAparelho() !== "outro") {
      try { return void await navigator.share({ text: texto }); }
      catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  };

  // PDF com tudo o que está marcado: ficha de cada alerta (dados, cotação, links) + resumo de gasto e dias.
  const exportar = async () => {
    if (!marcados.length) return;
    setEnviando("pdf");
    try {
      await garantirCotacao(); // PDF sempre com real e dólar pela PTAX do Banco Central
      const cotacao = textoCotacao();
      const ordenados = [...marcados].sort((a, b) => (a.inicio ?? "9").localeCompare(b.inicio ?? "9"));
      const fichas = ordenados.map((i) => {
        const c = custo(i);
        const pessoas = i.pessoas;
        const linhas: [string, string][] = [...i.ficha, ...(i.porPessoa && i.preco != null ? ([["Pessoas viajando", String(pessoas)], ["Total da passagem", dinheiro(i.preco * pessoas)]] as [string, string][]) : [])];
        if (i.viagem) linhas.push(["Viagem", i.viagem]);
        return { tipo: i.tipo, titulo: i.titulo, linhas, links: i.links, valor: c != null ? dinheiro(c, i.moeda) : "sem preço ainda" };
      });
      const viagensSel = [...new Set(marcados.map((i) => i.viagem ?? "Sem viagem"))];
      const pdf = exportarPdf(fichas, {
        titulo: viagensSel.length === 1 ? viagensSel[0] : "Minha viagem",
        total: dinheiro(somaReais),
        cotacao: cotacao ? cotacao.replace("PTAX do Banco Central", "Câmbio: PTAX do Banco Central") : null,
        porCategoria: (["passagem", "hotel", "cruzeiro"] as Tipo[]).filter((t) => porTipo.get(t)).map((t) => [PLURAL[t], dinheiro(porTipo.get(t)!)] as [string, string]),
        periodo: diasViagem != null ? `${fmtData(iniViagem)} a ${fmtData(fimViagem)} · ${diasViagem} dia${diasViagem > 1 ? "s" : ""}${diasViagem > 1 ? ` / ${diasViagem - 1} noite${diasViagem > 2 ? "s" : ""}` : ""}${aproximado ? " (aproximado)" : ""}` : null,
        porDia: diasViagem && somaReais ? dinheiro(somaReais / diasViagem) : null,
        avisos: [
          ...(semPreco.length ? [`Sem preço ainda (fora da soma): ${semPreco.map((i) => i.titulo).join(", ")}.`] : []),
          cotacao ? `Valores em real e em dólar convertidos pela ${cotacao} (venda).` : "Cotação do Banco Central indisponível agora: valores só na moeda original.",
          ...(convertidos.length ? [`Preço publicado em outra moeda e convertido: ${convertidos.map((i) => `${i.titulo} (${i.moeda})`).join(", ")}.`] : []),
          ...[...totais.entries()].map(([m, v]) => `Mais ${dinheiro(v, m)} em outra moeda (sem cotação, fora do total em reais).`),
          ...(aproximado ? ["Período aproximado: há datas flexíveis ou itens sem data."] : []),
          "Passagem: preço por pessoa × pessoas viajando. Hotel: total da estadia. Cruzeiro: estimado (preço por pessoa × passageiros).",
        ],
      });
      const arquivo = new File([pdf.blob], pdf.nome, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [arquivo] }) && tipoAparelho() !== "outro") {
        try { return void await navigator.share({ files: [arquivo], title: pdf.nome }); }
        catch (e) { if ((e as Error).name === "AbortError") return; /* o celular recusou: baixa o arquivo */ }
      }
      baixar(arquivo);
      toast.success("PDF gerado. Confira seus downloads.");
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setEnviando(null);
    }
  };
  // Tempo da viagem marcada: do 1º dia ao último entre os itens com data.
  const comData = marcados.filter((i) => i.inicio);
  const iniViagem = comData.length ? comData.map((i) => i.inicio!).sort()[0] : null;
  const fimViagem = comData.length ? comData.map((i) => i.fim ?? i.inicio!).sort().slice(-1)[0] : null;
  const diasViagem = iniViagem && fimViagem ? difDias(iniViagem, fimViagem) + 1 : null;
  const aproximado = comData.some((i) => i.flex) || comData.length < marcados.length;


  const carregando = voos.isLoading || hoteis.isLoading || cruzeiros.isLoading;
  const erro = voos.isError || hoteis.isError || cruzeiros.isError;
  const header = <SiteHeader onLogin={() => setAuthOpen(true)} />;
  const dialogs = <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />;

  if (loading) return <div className="min-h-screen bg-background">{header}</div>;
  if (!user) {
    return (
      <div className="min-h-screen bg-background">
        {header}
        <main className="mx-auto max-w-3xl px-3 py-10 text-center text-sm">
          Para compartilhar seus alertas, <button type="button" className="text-primary underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.
        </main>
        {dialogs}
      </div>
    );
  }

  return (
    <div className={`min-h-screen overflow-x-clip bg-background ${marcados.length ? "pb-40" : "pb-10"}`}>
      {header}
      <main className="mx-auto max-w-3xl space-y-3 px-4 pt-1">
        {!!itens.length && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">Marque o grupo inteiro ou toque em Escolher.</p>
            <Organizar ativos={filtroEf === "todas" ? 0 : 1}>
              <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Destino" />
              <div className="space-y-1"><span className="text-xs font-semibold text-muted-foreground">Ordenar</span><Segmentado rotulo="Ordenar alertas" opcoes={ORDENS} valor={ordem} onChange={setOrdem} /></div>
              {modo === "viagem" && viagens.length > 1 && (
                <div className="space-y-1.5"><span className="text-xs font-semibold text-muted-foreground">Mostrar só a viagem</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por viagem">
                    {[{ chave: "todas", nome: "Todas" }, ...viagens].map((v) => <Chip key={v.chave} ligado={filtroEf === v.chave} onClick={() => setFiltro(v.chave)}><span className="truncate">{v.nome}</span></Chip>)}
                  </div>
                </div>
              )}
            </Organizar>
          </div>
        )}
        {erro && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar todos os alertas. Recarregue a página.</p>}
        {carregando && <p className="text-sm text-muted-foreground">Carregando seus alertas…</p>}
        {!carregando && !erro && !itens.length && (
          <div className="space-y-3 rounded-[14px] border bg-card p-6 text-center text-sm">
            <p className="font-semibold">Você ainda não tem alertas para compartilhar.</p>
            <Button asChild><Link to="/">Criar um alerta</Link></Button>
          </div>
        )}

        {grupos.map((g) => {
          const ids = g.itens.map((i) => i.id), n = ids.filter((id) => sel.has(id)).length;
          const aberto = abertos.has(g.chave) || grupos.length === 1;
          return (
            <section key={g.chave} className={`overflow-hidden rounded-[14px] border bg-card ${n ? "border-primary" : ""}`}>
              <div className="flex items-stretch">
                <button type="button" role="checkbox" aria-checked={n === ids.length ? true : n ? "mixed" : false} aria-label={`Marcar tudo: ${g.nome}`} onClick={() => marcar(ids, n !== ids.length)}
                  className="flex min-h-16 min-w-0 flex-1 items-center gap-3 p-3.5 text-left">
                  <Marca estado={n === ids.length ? "sim" : n ? "alguns" : "nao"} />
                  <span className="min-w-0"><span className="block truncate text-base font-bold">{g.nome}</span>
                    <span className="block text-xs text-muted-foreground">{n && n < ids.length ? `${n} de ${ids.length} marcados` : `${ids.length} alerta${ids.length > 1 ? "s" : ""}`}</span></span>
                </button>
                {grupos.length > 1 && <button type="button" aria-expanded={aberto} aria-label={`${aberto ? "Fechar" : "Abrir"} ${g.nome}`} onClick={() => setAbertos((s) => { const x = new Set(s); if (x.has(g.chave)) x.delete(g.chave); else x.add(g.chave); return x; })}
                  className="flex items-center gap-1 px-4 text-[13px] font-semibold text-primary">{aberto ? "Fechar" : "Escolher"}<ChevronDown className={`h-4 w-4 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden /></button>}
              </div>
              {aberto && <ul className="border-t">
                {g.itens.map((i) => {
                  const T = TIPO[i.tipo], on = sel.has(i.id);
                  return (
                    <li key={i.id} className="border-b last:border-b-0">
                      <button type="button" role="checkbox" aria-checked={on} onClick={() => marcar([i.id], !on)} className={`flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left ${on ? "bg-suave" : ""}`}>
                        <Marca estado={on ? "sim" : "nao"} />
                        <span data-secao={T.secao} className="shrink-0 text-primary"><T.Icone className="h-5 w-5" aria-hidden /></span>
                        <span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm font-semibold leading-tight">{i.titulo}</span>
                          <span className="block text-xs text-muted-foreground">{quando(i)}{modo !== "viagem" && i.viagem ? ` · ${i.viagem}` : ""}</span>
                          <span className={`block text-xs font-semibold ${COR_SITUACAO[i.sit].texto}`}>{COR_SITUACAO[i.sit].rotulo}</span></span>
                        <span className="shrink-0 text-right">{i.preco == null ? <span className="text-xs text-muted-foreground">sem preço</span> : <>
                          <span className="block text-sm font-bold">{ver(i.preco, i.moeda)}</span>
                          <span className="block text-[11px] text-muted-foreground">{i.porPessoa ? "por pessoa" : i.tipo === "hotel" ? "estadia" : "estimado"}</span></>}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>}
            </section>
          );
        })}
      </main>

      {marcados.length > 0 && (
        <div className="app-acima-barra fixed inset-x-0 bottom-0 z-30 border-t bg-card shadow-[0_-4px_16px_rgba(0,0,0,0.12)]">
          <div className="mx-auto max-w-3xl space-y-2 px-4 py-3">
            <div className="flex items-center justify-between text-sm"><span className="font-bold">{marcados.length} marcado{marcados.length > 1 ? "s" : ""}{foraDaTela ? <span className="font-normal text-muted-foreground"> ({foraDaTela} fora do filtro)</span> : null}</span><button type="button" className="px-2 py-1 font-semibold text-primary" onClick={() => setSel(new Set())}>Limpar</button></div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Button className="h-12 bg-green-700 text-base text-white hover:bg-green-800" onClick={() => void enviarMensagem()}><Share2 className="mr-2 h-5 w-5" aria-hidden />Compartilhar</Button>
              <Button variant="outline" className="h-12 px-5" disabled={!!enviando} onClick={() => void exportar()}>{enviando ? <Loader2 className="mr-1 h-5 w-5 animate-spin" aria-hidden /> : <FileText className="mr-1 h-5 w-5" aria-hidden />}PDF</Button>
            </div>
          </div>
        </div>
      )}
      {dialogs}
    </div>
  );
}
