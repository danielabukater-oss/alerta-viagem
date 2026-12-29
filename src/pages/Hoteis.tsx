// Página /hoteis — escolha do hotel por um campo único (nome, cidade/bairro ou link da Booking/TripAdvisor) ou no mapa (raio de 300 m a 2 km).
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, BedDouble, BookmarkPlus, Check, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Hotel, List, MapPin, Pencil, Plus, Search, Tag, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SalvarAlerta, { NOVA_VIAGEM, SEM_VIAGEM } from "@/components/SalvarAlerta";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { hoteisVisiveis } from "@/lib/features";
import { buscarPrecosLocal, combinacoes, linkBookingHotel, ofertasBooking, type ObsBooking } from "@/lib/hotelBuscaLocal";
import CadastrarHotel, { CampoLink, buscarHotelPeloNome, type HotelManual, type LinkConfirmado } from "@/components/CadastrarHotel";
import BlocoRecolhivel from "@/components/BlocoRecolhivel";
import CampoNumero from "@/components/CampoNumero";
import { hojeSP, lerReais } from "@/lib/datas";
import HoteisPorCidade from "@/components/HoteisPorCidade";
import { alertaAutomatico } from "@/lib/hotelAutomatico";
import { normalizarBooking, type LinksAuto } from "@/lib/linksAuto";
import ConsultorIA from "@/components/ConsultorIA";
import EscolherFamilia from "@/components/EscolherFamilia";
import CriancasIdades, { idadesOk } from "@/components/CriancasIdades";
import HotelAlertsPanel, { useHotelAlerts, type HotelAlert } from "@/components/HotelAlertsPanel";
import HotelBestOffers, { contarOfertasHotel, ofertasDeHotel } from "@/components/HotelBestOffers";
import ConviteApp from "@/components/ConviteApp";
import { AbasSecao, MenuGrupo, Segmentado, situacaoPreco } from "@/components/PriceVisuals";
import SiteHeader from "@/components/SiteHeader";
import HeroSecao from "@/components/HeroSecao";
import AuthDialog from "@/components/AuthDialog";
import { useAuth } from "@/hooks/useAuth";
import { fmtExibir, useCambio } from "@/lib/cambio";
import { BotaoAtualizarVersao } from "@/components/AppRemoto";
import {
  RAIOS,
  buscarHoteisNoRaio,
  coordenadasDoLugar,
  extrairTripadvisorKey,
  formatarDistancia,
  ESTADOS_BR,
  PAISES,
  buscarComFiltros,
  interpretarLink,
  linkGoogleMaps,
  linksBuscaExterna,
  semAcento,
  semelhanca,
  type FiltrosHotel,
  type HotelDoLink,
  type OsmHotel,
  type ResultadoBusca,
} from "@/lib/hotelSearch";

// As tabelas de hotéis podem ainda não estar em src/integrations/supabase/types.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type StatusOficial = "confirmado" | "provavel" | "nao_confirmado" | "nao_verificado" | "nao_encontrado";

interface HotelRow {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
  osm_id: number | null;
  osm_type: string | null;
  tripadvisor_key: string | null;
  official_url: string | null;
  official_status: StatusOficial;
  official_reason: string | null;
  official_source: string | null;
  booking_engine: string | null;
  booking_url?: string | null;
  booking_name?: string | null;
  booking_status?: string | null;
  booking_checked_at?: string | null;
  links_auto?: LinksAuto | null;
}

interface Oferta {
  source: string;
  tipo: "oficial" | "ota_api" | "busca_externa";
  price_total: number | null;
  price_night: number | null;
  currency: string;
  url: string | null;
  promo_text: string | null;
  checked_at: string;
  check_in: string;
  check_out: string;
}

interface RespostaBusca {
  combinacoes?: { check_in: string; check_out: string }[];
  ofertas: Oferta[];
  fontes: string[];
  erros: { fonte: string; erro: string }[];
  checked_at: string;
}

const SELO: Record<StatusOficial, { texto: string; cls: string }> = {
  confirmado: { texto: "Oficial confirmado", cls: "bg-green-100 text-green-800 border-green-300" },
  provavel: { texto: "Provável oficial", cls: "bg-amber-100 text-amber-800 border-amber-300" },
  nao_confirmado: { texto: "Não confirmado", cls: "bg-red-100 text-red-800 border-red-300" },
  nao_encontrado: { texto: "Não encontrado", cls: "bg-slate-100 text-slate-700 border-slate-300" },
  nao_verificado: { texto: "Não verificado", cls: "bg-slate-100 text-slate-700 border-slate-300" },
};

const SELO_TIPO: Record<Oferta["tipo"], string> = {
  oficial: "Oficial",
  ota_api: "OTA",
  busca_externa: "Busca externa",
};

const brl = (v: number | null) =>
  v === null || v === undefined ? "—" : fmtExibir(v, "BRL"); // moeda escolhida no topo (R$ ou US$)

const fmtData = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR") : "—");
const NENHUMA = SEM_VIAGEM;
const NOVA = NOVA_VIAGEM;

/** Domínios de lojas/comparadores que não podem ser cadastrados como "site oficial". */
const LOJAS = ["booking.com", "tripadvisor.com", "tripadvisor.com.br", "expedia.com", "expedia.com.br", "hotels.com", "decolar.com", "trivago.com", "trivago.com.br", "agoda.com", "airbnb.com", "airbnb.com.br", "kayak.com", "kayak.com.br", "trip.com", "hurb.com", "google.com"];
function ehSiteDeLoja(url: string): boolean {
  try {
    const host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
    return LOJAS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

/** Para comparar nome com ilike sem que % e _ virem curinga. */
const semCuringa = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

function Secao({ titulo, aberta = true, children }: { titulo: string; aberta?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(aberta);
  return (
    <section className="rounded-[14px] border bg-card">
      <button type="button" className="flex w-full items-center justify-between min-h-11 px-3 py-2 text-left text-sm font-bold" onClick={() => setOpen(!open)}>
        <span>{titulo}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-3 px-3 pb-3">{children}</div>}
    </section>
  );
}

// ---------------- Links achados automaticamente (Booking / TripAdvisor) ----------------

// O link da Booking é achado sozinho ao cadastrar (verify-hotel-site {completar}, 23/12/2026). Aqui a pessoa desfaz, se não for o hotel,
// ou responde a uma sugestão antiga.
// Só grava sozinho quando o nome bate e a localização confere (ou as duas fontes concordam entre si);
// no meio-termo deixa uma sugestão para a pessoa confirmar aqui. "Não é este hotel" desfaz e bloqueia o link.
function LinksAchados({ hotel, onAtualizar }: { hotel: HotelRow; onAtualizar: () => Promise<unknown> }) {
  const la = hotel.links_auto;
  const [salvando, setSalvando] = useState(false);
  if (!la || la.status === "usuario" || la.status === "rejeitado") return null;
  const bk = la.booking, ta = la.tripadvisor;
  const quando = la.conferido_em ? new Date(la.conferido_em).toLocaleDateString("pt-BR") : "";
  const gravar = async (dados: Record<string, unknown>, ok: string) => {
    setSalvando(true);
    const { error } = await db.from("hotels").update(dados).eq("id", hotel.id);
    setSalvando(false);
    if (error) return toast.error("Não foi possível salvar. Tente de novo.");
    toast.success(ok);
    await onAtualizar();
  };
  const rejeitados = [...(la.rejeitados ?? []), ...(bk?.url ? [bk.url] : []), ...(ta?.key ? [ta.key] : [])];
  // Desfaz só o que o robô pôs (link colado pela pessoa fica).
  const naoEEste = () => gravar({
    ...(bk?.auto && hotel.booking_url === bk.url ? { booking_url: bk.antes ?? null, booking_status: null, booking_name: null } : {}),
    ...(ta?.auto && hotel.tripadvisor_key === ta.key ? { tripadvisor_key: null } : {}),
    links_auto: { ...la, status: "rejeitado", rejeitados, conferido_em: new Date().toISOString() },
  }, "Pronto: links tirados. Se quiser, cole o link certo em \"Editar links\".");
  const confirmar = () => gravar({
    ...(bk?.url && !hotel.booking_url ? { booking_url: bk.url, booking_status: null } : {}),
    ...(ta?.key && !hotel.tripadvisor_key ? { tripadvisor_key: ta.key } : {}),
    links_auto: { ...la, status: "auto", motivo: `confirmado por você · ${la.motivo ?? ""}`, conferido_em: new Date().toISOString() },
  }, "Links confirmados. Os preços entram na próxima verificação.");
  const nomes = [bk?.nome && `Booking: ${bk.nome}`, ta?.nome && `TripAdvisor: ${ta.nome}`].filter(Boolean).join(" · ");

  if (la.status === "auto") {
    return bk?.auto && hotel.booking_url === bk.url ? <button type="button" disabled={salvando} className="min-h-8 text-xs text-muted-foreground underline" onClick={naoEEste}>O link da Booking não é deste hotel?</button> : null;
  }
  if (la.status === "sugestao") {
    return (
      <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
        <p><b>Achei um hotel parecido — é este?</b> {nomes}</p>
        {la.motivo && <p>{la.motivo}</p>}
        <div className="mt-1 flex flex-wrap gap-3">
          {bk?.url && <a className="text-primary underline" href={bk.url} target="_blank" rel="noreferrer">ver na Booking</a>}
          {ta?.key && <a className="text-primary underline" href={`https://www.tripadvisor.com.br/Hotel_Review-${ta.key}`} target="_blank" rel="noreferrer">ver no TripAdvisor</a>}
          <Button size="sm" className="h-7" disabled={salvando} onClick={confirmar}>Sim, é este</Button>
          <Button size="sm" variant="outline" className="h-7" disabled={salvando} onClick={naoEEste}>Não é</Button>
        </div>
      </div>
    );
  }
  return null;
}

// ---------------- Card do hotel (site oficial) ----------------

function CardHotel({ hotel, ativo, onAtivar, onAtualizar, onRemover, onBuscar, completando, alerta, procurando, onAcompanhar }: {
  /** Procurando o link da Booking e o site oficial agora. */
  completando: boolean;
  /** Alerta mais recente do hotel (o automático ou o da pessoa), para mostrar o menor preço achado. */
  alerta: HotelAlert | null;
  procurando: boolean;
  onAcompanhar: () => void;
  hotel: HotelRow;
  ativo: boolean;
  onAtivar: () => void;
  /** Aba "Meus hotéis": leva para a aba Buscar com este hotel escolhido. */
  onBuscar?: () => void;
  onAtualizar: () => Promise<unknown>;
  onRemover: () => Promise<unknown>;
}) {
  const [editando, setEditando] = useState(false);
  const [site, setSite] = useState(hotel.official_url || "");
  const [ta, setTa] = useState(hotel.tripadvisor_key || "");
  const [bk, setBk] = useState(hotel.booking_url || "");
  const [verificando, setVerificando] = useState(false);
  const selo = SELO[hotel.official_status] || SELO.nao_verificado;

  const verificar = async (url?: string) => {
    setVerificando(true);
    try {
      const { data, error } = await supabase.functions.invoke("verify-hotel-site", { body: { hotel_id: hotel.id, url: url ?? "" } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success(SELO[data.official_status as StatusOficial]?.texto || "Verificado");
    } catch (e) {
      toast.error("Verificação automática do site ainda indisponível. O link do site oficial continua salvo e aparece na busca.");
    } finally {
      setVerificando(false);
      await onAtualizar();
    }
  };

  const salvarEdicao = async () => {
    const url = site.trim();
    const key = ta.trim() ? extrairTripadvisorKey(ta) : null; // aceita o link ou só o código
    if (ta.trim() && !key) return toast.error("Link do TripAdvisor sem o código gNNN-dNNN.");
    const bkUrl = bk.trim() ? (interpretarLink(bk)?.booking_url ?? interpretarLink(bk)?.curto ?? normalizarBooking(bk)) : "";
    if (bkUrl === null) return toast.error("Cole o link da página do hotel na Booking (booking.com/hotel/...).");
    // Site oficial não pode ser loja/comparador (a Booking não é lida por robô; o link vai no campo da Booking).
    if (url && ehSiteDeLoja(url)) {
      return toast.error("Esse link é de uma loja de hotéis, não do site oficial. Cole links da Booking ou do TripAdvisor nos campos próprios.");
    }
    const siteMudou = url !== (hotel.official_url || "");
    const { error } = await db
      .from("hotels")
      .update({
        tripadvisor_key: key, booking_url: bkUrl || null,
        ...(siteMudou ? { official_url: url || null, official_source: url ? "usuario" : null, official_status: "nao_verificado", official_reason: null } : {}),
        ...(bkUrl !== (hotel.booking_url || "") ? { booking_status: null, booking_name: null } : {}),
        // Links mexidos pela pessoa valem mais que os achados pelo robô (que não sobrescreve depois).
        ...(key !== (hotel.tripadvisor_key || null) || bkUrl !== (hotel.booking_url || "")
          ? { links_auto: { ...(hotel.links_auto ?? {}), status: "usuario", conferido_em: new Date().toISOString() } } : {}),
      })
      .eq("id", hotel.id);
    if (error) return toast.error("Não foi possível salvar. Tente de novo.");
    setEditando(false);
    await onAtualizar();
    if (url && siteMudou) await verificar(url); // revalida só se o site mudou
  };

  const chip = (ok: boolean, sim: string, nao: string, href?: string | null) => {
    const cls = `inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${ok ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-950"}`;
    const dentro = <>{ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}{ok ? sim : nao}</>;
    return ok && href ? <a className={`${cls} underline`} href={href} target="_blank" rel="noreferrer">{dentro}</a> : <span className={cls}>{dentro}</span>;
  };

  return (
    <li id={`hotel-${hotel.id}`} className={`space-y-2.5 rounded-[14px] border bg-card p-3.5 text-sm shadow-sm ${ativo ? "border-2 border-primary" : ""}`}>
      <div className="flex items-start gap-2">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={onAtivar}>
          <p className="break-words text-[15px] font-bold leading-snug">{hotel.name}</p>
          <p className="text-xs text-muted-foreground">{[hotel.address ?? hotel.city, hotel.country].filter(Boolean).join(" · ") || "Cidade não informada"}</p>
        </button>
        <MenuGrupo rotulo={`Mais opções de ${hotel.name}`} itens={[
          { nome: "Editar links", Icone: Pencil, onClick: () => setEditando(true) },
          { nome: hotel.official_url ? "Validar site oficial" : "Procurar site oficial", Icone: Search, onClick: () => void verificar(hotel.official_url || ""), desligado: verificando },
          { nome: "Remover hotel", Icone: Trash2, onClick: () => void onRemover(), perigo: true },
        ]} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chip(!!hotel.tripadvisor_key, "Preços ligados", "Sem preço automático", hotel.tripadvisor_key && `https://www.tripadvisor.com.br/Hotel_Review-${hotel.tripadvisor_key}`)}
        {chip(!!hotel.booking_url, "Booking", "Sem link da Booking", hotel.booking_url)}
        {hotel.official_url && <a className={`inline-flex min-h-8 items-center rounded-full border px-2.5 text-xs font-semibold underline ${selo.cls}`} href={hotel.official_url} target="_blank" rel="noreferrer">Site: {selo.texto}</a>}
        {hotel.lat !== null && hotel.lon !== null && <a className="inline-flex min-h-8 items-center gap-1 rounded-full border bg-card px-2.5 text-xs font-semibold text-primary underline" href={linkGoogleMaps(hotel.lat, hotel.lon)} target="_blank" rel="noreferrer"><MapPin className="h-3.5 w-3.5" aria-hidden />Mapa</a>}
      </div>
      {completando && <p className="text-xs text-muted-foreground" aria-live="polite">Procurando o link da Booking e o site oficial…</p>}
      <LinksAchados hotel={hotel} onAtualizar={onAtualizar} />
      {hotel.tripadvisor_key && <PrecoDoHotel alerta={alerta} procurando={procurando} onAcompanhar={onAcompanhar} />}
      {verificando && <p className="text-xs text-muted-foreground">Conferindo o site oficial…</p>}
      {hotel.official_reason && (
        <details className="text-xs text-muted-foreground"><summary className="cursor-pointer underline">Como o site oficial foi conferido</summary><p className="mt-1 whitespace-pre-line rounded bg-muted p-2">{hotel.official_reason}</p></details>
      )}

      {editando ? (
        <div className="space-y-3 rounded-[10px] border p-3">
          <CampoLink id={`bk-${hotel.id}`} rotulo="Link na Booking" valor={bk} onChange={setBk} placeholder="booking.com/hotel/…" />
          <CampoLink id={`ta-${hotel.id}`} rotulo="Link no TripAdvisor (traz os preços)" valor={ta} onChange={setTa} placeholder="tripadvisor.com.br/Hotel_Review…" />
          <CampoLink id={`site-${hotel.id}`} rotulo="Site oficial (opcional)" valor={site} onChange={setSite} placeholder="hotel.com.br" />
          <div className="flex gap-2">
            <Button className="flex-1" onClick={salvarEdicao}>Salvar</Button>
            <Button className="flex-1" variant="outline" onClick={() => setEditando(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <>
          {!hotel.tripadvisor_key && <LigarPrecos hotel={hotel} onAtualizar={onAtualizar} onLigou={onAcompanhar} />}
          {onBuscar && <Button className="w-full" onClick={onBuscar}><Plus className="mr-1 h-4 w-4" aria-hidden />Escolher minhas datas</Button>}
        </>
      )}
    </li>
  );
}

/** Menor preço achado até agora e o que está sendo acompanhado. */
function PrecoDoHotel({ alerta, procurando, onAcompanhar }: { alerta: HotelAlert | null; procurando: boolean; onAcompanhar: () => void }) {
  if (procurando) return <p className="rounded-[10px] bg-muted p-2.5 text-sm font-semibold" aria-live="polite">Procurando preços agora… leva uns 20 segundos.</p>;
  if (!alerta) return <Button variant="outline" className="w-full" onClick={onAcompanhar}><Search className="mr-2 h-4 w-4" aria-hidden />Procurar preços todo dia</Button>;
  const hoje = hojeSP();
  const melhor = ((alerta.last_result?.ofertas ?? []) as Oferta[]).filter((o) => o.price_night != null && o.check_in >= hoje).sort((a, b) => a.price_night! - b.price_night!)[0];
  const parado = alerta.status !== "active" && alerta.status !== "triggered";
  return (
    <div className="rounded-[10px] bg-muted p-2.5 text-sm">
      {melhor ? <p><b className="text-base">{brl(melhor.price_night)}</b> por noite · {fmtData(melhor.check_in)} a {fmtData(melhor.check_out)} · {melhor.source}</p>
        : <p>{alerta.last_checked_at ? "Ainda sem preço nas datas procuradas." : "A primeira busca de preços sai em até 1 hora."}</p>}
      <p className="text-xs text-muted-foreground">{parado ? "Busca de preços parada. Reative em Meus alertas." : alerta.automatico ? "Procurando todo dia: 6 fins de semana dos próximos meses, 2 adultos. Avisa se cair 10% ou mais." : "Acompanhando as datas do seu alerta."}</p>
    </div>
  );
}

/** Falta o TripAdvisor: é dele que vem o preço automático de várias lojas. Um toque procura; outro escolhe o hotel. Colar o link é o plano B. */
function LigarPrecos({ hotel, onAtualizar, onLigou }: { hotel: HotelRow; onAtualizar: () => Promise<unknown>; onLigou: () => void }) {
  const [texto, setTexto] = useState("");
  const [achados, setAchados] = useState<Awaited<ReturnType<typeof buscarHotelPeloNome>>["hoteis"] | null>(null);
  const [procurando, setProcurando] = useState(false);
  const ligar = async (key: string) => {
    const { error } = await db.from("hotels").update({ tripadvisor_key: key, links_auto: { ...(hotel.links_auto ?? {}), status: "usuario", conferido_em: new Date().toISOString() } }).eq("id", hotel.id);
    if (error) return toast.error("Não foi possível salvar. Tente de novo.");
    toast.success("Preços ligados: Booking, Agoda, Trip.com e outras lojas.");
    await onAtualizar();
    onLigou();
  };
  const mudar = (v: string) => {
    setTexto(v);
    const key = /tripadvisor\./i.test(v) ? extrairTripadvisorKey(v) : null;
    if (key) void ligar(key);
  };
  const procurar = async () => {
    setProcurando(true);
    const q = hotel.city && !semAcento(hotel.name).includes(semAcento(hotel.city)) ? `${hotel.name} ${hotel.city}` : hotel.name;
    setAchados((await buscarHotelPeloNome(q).catch(() => ({ hoteis: [] }))).hoteis.filter((h) => h.ta).slice(0, 4));
    setProcurando(false);
  };
  const errado = texto.trim().length > 12 && !(/tripadvisor\./i.test(texto) && extrairTripadvisorKey(texto));
  return (
    <div className="space-y-2 rounded-[10px] bg-amber-50 p-3 text-amber-950">
      <p className="text-sm font-bold">Falta ligar os preços deste hotel.</p>
      {!achados && <Button className="w-full" disabled={procurando} onClick={() => void procurar()}><Search className="mr-2 h-4 w-4" aria-hidden />{procurando ? "Procurando…" : "Ligar preços"}</Button>}
      {!!achados?.length && (
        <>
          <p className="text-sm">Toque no hotel certo:</p>
          {achados.map((h) => <Button key={h.ta} variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left" onClick={() => void ligar(h.ta!)}><span><b className="block">{h.nome}</b><span className="block text-xs font-normal">{h.endereco}</span></span></Button>)}
        </>
      )}
      {achados && (
        <details open={!achados.length}>
          <summary className="flex min-h-9 cursor-pointer items-center text-sm font-semibold underline">{achados.length ? "Não é nenhum destes" : "Não achei. Colar o link do TripAdvisor"}</summary>
          <div className="space-y-2 pt-1">
            <Button size="sm" variant="outline" asChild><a target="_blank" rel="noreferrer" href={`https://www.google.com/search?q=${encodeURIComponent(`${hotel.name} ${hotel.city ?? ""} tripadvisor Hotel_Review`)}`}>Procurar no Google <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden /></a></Button>
            <CampoLink id={`lp-${hotel.id}`} rotulo="Link do TripAdvisor" valor={texto} onChange={mudar} placeholder="tripadvisor.com.br/Hotel_Review…" />
            {errado && <p className="text-xs font-semibold" role="alert">Esse não é o link da página do hotel no TripAdvisor.</p>}
          </div>
        </details>
      )}
    </div>
  );
}

// ---------------- Aba Buscar: escolher um dos hotéis cadastrados ----------------

function EscolherCadastrado({ hoteis, ativoId, onEscolher, onCadastrar }: {
  hoteis: HotelRow[];
  ativoId: string | null;
  onEscolher: (id: string) => void;
  onCadastrar: () => void;
}) {
  const [trocando, setTrocando] = useState(false);
  if (!hoteis.length) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm">
        <Hotel className="mx-auto mb-2 h-8 w-8 text-primary" aria-hidden />
        <p className="font-medium">Nenhum hotel cadastrado ainda</p>
        <p className="mt-1 text-muted-foreground">Escreva o nome do hotel e a cidade: o site acha o hotel, os links e os preços sozinho.</p>
        <Button className="mt-3" onClick={onCadastrar}><Plus className="mr-1 h-4 w-4" aria-hidden />Cadastrar hotel</Button>
      </div>
    );
  }
  const escolhido = hoteis.find((h) => h.id === ativoId);
  if (escolhido && !trocando) {
    return (
      <section className="flex items-center gap-2 rounded-[12px] border-2 border-primary bg-suave p-3" aria-label="Hotel escolhido">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-bold">{escolhido.name}</p>
          <p className="truncate text-xs text-muted-foreground">{escolhido.city || "Cidade não informada"}</p>
        </div>
        <Button variant="outline" size="sm" className="h-11 shrink-0" onClick={() => setTrocando(true)}>Trocar</Button>
      </section>
    );
  }
  return (
    <section className="space-y-2" aria-label="Hotéis cadastrados">
      <HoteisPorCidade id="escolher" hoteis={hoteis} classeLista="space-y-1.5">
        {(h) => (
          <li key={h.id}>
            <button type="button" aria-pressed={h.id === ativoId} onClick={() => { onEscolher(h.id); setTrocando(false); }}
              className={`min-h-11 w-full rounded-[10px] border px-3 py-2.5 text-left text-sm font-medium ${h.id === ativoId ? "border-2 border-primary bg-suave" : "bg-card"}`}>{h.name}</button>
          </li>
        )}
      </HoteisPorCidade>
      <button type="button" onClick={onCadastrar} className="flex min-h-11 w-full items-center justify-center gap-1 rounded-[10px] border border-dashed border-primary bg-card px-3 text-sm font-semibold text-primary">
        <Plus className="h-4 w-4" aria-hidden />Cadastrar outro hotel
      </button>
    </section>
  );
}

// ---------------- Busca de preços + salvar alerta + ofertas ----------------

type Filtro = "todas" | Oferta["tipo"];
type Ordem = "total" | "diaria";

function BuscarPrecos({ hotel, userId, viagens, onSalvou }: { hotel: HotelRow; userId: string; viagens: string[]; onSalvou: () => void }) {
  const hoje = hojeSP();
  const [modo, setModo] = useState<"exact" | "flexible">("exact");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [nMin, setNMin] = useState(2);
  const [nMax, setNMax] = useState(4);
  const [fds, setFds] = useState(false);
  const [adultos, setAdultos] = useState(2);
  const [idades, setIdades] = useState<number[]>([]);
  const [quartos, setQuartos] = useState(1);
  const [alvoTipo, setAlvoTipo] = useState<"diaria" | "total">("diaria");
  const [alvo, setAlvo] = useState("");
  const [viagemSel, setViagemSel] = useState<string>(NENHUMA);
  const [novaViagem, setNovaViagem] = useState("");
  const [canal, setCanal] = useState("");
  const [freq, setFreq] = useState<"6h" | "12h" | "24h">("24h");
  const [monitorAte, setMonitorAte] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [res, setRes] = useState<RespostaBusca | null>(null);
  const [verMais, setVerMais] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [ordem, setOrdem] = useState<Ordem>("total");
  const [soAbaixo, setSoAbaixo] = useState(false);
  const [salvandoAlerta, setSalvandoAlerta] = useState(false);

  // Resultado antigo some quando datas ou hóspedes mudam (o preço era para outra ocupação).
  useEffect(() => { setRes(null); }, [modo, checkIn, checkOut, de, ate, nMin, nMax, fds, adultos, quartos, idades]);

  const noitesExatas = checkIn && checkOut ? Math.round((Date.parse(`${checkOut}T12:00:00Z`) - Date.parse(`${checkIn}T12:00:00Z`)) / 864e5) : 0;
  const valido = modo === "exact"
    ? !!checkIn && !!checkOut && checkOut > checkIn && checkIn >= hoje
    : !!de && !!ate && ate >= de && nMin >= 1 && nMax >= nMin;
  const estadiaLonga = modo === "exact" ? noitesExatas > 30 : nMax > 30;
  const podeBuscar = valido && idadesOk(idades);

  const buscar = async () => {
    if (!valido) return toast.error("Confira as datas.");
    if (!idadesOk(idades)) return toast.error("Escolha a idade de cada criança.");
    setBuscando(true);
    setRes(null);
    try {
      const preview = modo === "exact"
        ? { hotel_id: hotel.id, search_mode: "exact", check_in: checkIn, check_out: checkOut, adults: adultos, children_ages: idades, rooms: quartos }
        : { hotel_id: hotel.id, search_mode: "flexible", depart_from: de, depart_to: ate, nights_min: nMin, nights_max: nMax, weekends: fds, adults: adultos, children_ages: idades, rooms: quartos };
      let resposta: RespostaBusca | null = null;
      try {
        const { data, error } = await supabase.functions.invoke("check-hotel-prices", { body: { preview } });
        if (!error && !data?.error && Array.isArray(data?.ofertas)) resposta = data as RespostaBusca;
      } catch {
        /* servidor indisponível: usa a busca no navegador abaixo */
      }
      if (!resposta) {
        // Função do servidor fora do ar: busca no navegador (links + Xotelo + site oficial).
        const datas = modo === "exact"
          ? [{ check_in: checkIn, check_out: checkOut }]
          : combinacoes(de, ate, nMin, nMax, fds);
        resposta = await buscarPrecosLocal(hotel, datas, { adults: adultos, children_ages: idades, rooms: quartos });
        toast.info("Busca feita direto no navegador (servidor de hotéis indisponível).");
      }
      // Booking.com: preço verificado pelo robô (últimos 3 dias) + link direto do hotel com as datas.
      const datasPedido = resposta.combinacoes?.length ? resposta.combinacoes : modo === "exact" ? [{ check_in: checkIn, check_out: checkOut }] : combinacoes(de, ate, nMin, nMax, fds);
      // Só alertas com a MESMA ocupação (adultos, quartos e idades das crianças): preço de outra ocupação engana.
      const { data: alertasHotel } = await db.from("hotel_alerts").select("id, adults, rooms, children_ages").eq("hotel_id", hotel.id);
      const chaveOcup = (a: number, q: number, i: number[]) => `${a}|${q}|${[...i].sort((x, y) => x - y).join(",")}`;
      const minha = chaveOcup(adultos, quartos, idades);
      const ids = ((alertasHotel ?? []) as { id: string; adults: number; rooms: number; children_ages: number[] | null }[])
        .filter((a) => chaveOcup(a.adults, a.rooms, a.children_ages ?? []) === minha).map((a) => a.id);
      if (ids.length) {
        const { data: obs } = await db.from("hotel_price_history").select("check_in, check_out, price_total, price_night, currency, url, checked_at")
          .in("alert_id", ids).eq("source", "Booking.com").gte("checked_at", new Date(Date.now() - 3 * 86400000).toISOString());
        const extra = ofertasBooking((obs ?? []) as ObsBooking[], datasPedido);
        if (extra.length) {
          resposta = { ...resposta, ofertas: [...extra, ...resposta.ofertas], fontes: [...resposta.fontes, "Booking.com (robô diário)"] };
        }
      }
      if (hotel.booking_url && datasPedido[0]) {
        const url = linkBookingHotel(hotel.booking_url, { ...datasPedido[0], adults: adultos, children_ages: idades, rooms: quartos });
        const curto = !url && interpretarLink(hotel.booking_url)?.curto;
        if (curto) resposta = { ...resposta, ofertas: [...resposta.ofertas, { source: "Booking.com — página do hotel (escolha as datas lá)", tipo: "busca_externa", price_total: null, price_night: null, currency: "BRL", url: curto, promo_text: null, checked_at: new Date().toISOString(), check_in: datasPedido[0].check_in, check_out: datasPedido[0].check_out }] };
        if (url) resposta = { ...resposta, ofertas: [...resposta.ofertas, { source: "Booking.com — página do hotel (confira o preço)", tipo: "busca_externa", price_total: null, price_night: null, currency: "BRL", url, promo_text: null, checked_at: new Date().toISOString(), check_in: datasPedido[0].check_in, check_out: datasPedido[0].check_out }] };
      }
      setRes(resposta);
    } catch (e) {
      toast.error(`Busca indisponível: ${(e as Error).message}`);
    } finally {
      setBuscando(false);
    }
  };

  const salvarAlerta = async () => {
    if (salvandoAlerta) return;
    if (!valido) return toast.error("Confira as datas.");
    if (!idadesOk(idades)) return toast.error("Escolha a idade de cada criança.");
    if (alvo.trim() && lerReais(alvo) == null) return toast.error("Valor-alvo inválido. Ex.: 750 ou 1.500");
    const trip = viagemSel === NOVA ? novaViagem.trim() || null : viagemSel === NENHUMA ? null : viagemSel;
    const linha = {
      user_id: userId, hotel_id: hotel.id, trip_name: trip, search_mode: modo,
      check_in: modo === "exact" ? checkIn : null, check_out: modo === "exact" ? checkOut : null,
      depart_from: modo === "flexible" ? de : null, depart_to: modo === "flexible" ? ate : null,
      nights_min: modo === "flexible" ? nMin : null, nights_max: modo === "flexible" ? nMax : null,
      adults: adultos, children_ages: idades, rooms: quartos, target_type: alvoTipo,
      target_price: lerReais(alvo), notify_channel: canal || null, frequency: freq, monitor_until: monitorAte || null,
    };
    setSalvandoAlerta(true);
    const { error } = await db.from("hotel_alerts").insert(linha);
    setSalvandoAlerta(false);
    if (error) return toast.error(error.message.includes("Limite") ? "Você já tem 15 alertas de hotel ativos." : "Não foi possível salvar o alerta. Tente de novo.");
    // O alerta da pessoa toma o lugar do acompanhamento automático deste hotel.
    await db.from("hotel_alerts").delete().eq("hotel_id", hotel.id).eq("automatico", true);
    toast.success("Alerta de hotel salvo.");
    onSalvou();
  };

  const salvarOferta = async (o: Oferta) => {
    const { error } = await db.from("hotel_saved_offers").insert({
      user_id: userId, hotel_id: hotel.id, source: o.source, source_type: o.tipo, check_in: o.check_in, check_out: o.check_out,
      price: o.price_total, url: o.url, note: o.promo_text ? o.promo_text.slice(0, 300) : null,
    });
    if (error) return toast.error(error.message);
    toast.success("Oferta salva.");
    onSalvou();
  };

  const alvoNum = lerReais(alvo);
  const abaixoDoAlvo = (o: Oferta) => {
    if (!alvoNum) return false;
    const v = alvoTipo === "total" ? o.price_total : o.price_night;
    return v !== null && v <= alvoNum;
  };
  const ofertas = (res?.ofertas || [])
    .filter((o) => filtro === "todas" || o.tipo === filtro)
    .filter((o) => !soAbaixo || abaixoDoAlvo(o));
  const chave = (o: Oferta) => (ordem === "total" ? o.price_total : o.price_night) ?? Infinity;
  const ordenadas = [...ofertas].sort((a, b) => chave(a) - chave(b) || (a.tipo === "oficial" ? -1 : 0));
  const top = ordenadas.slice(0, 3);
  const resto = ordenadas.slice(3);

  const LinhaOferta = ({ o }: { o: Oferta }) => (
    <li className="flex items-center gap-2 rounded border p-2 text-xs">
      <span className={`rounded border px-1.5 py-0.5 shrink-0 ${abaixoDoAlvo(o) ? "border-green-600 text-green-700" : ""}`}>{SELO_TIPO[o.tipo]}</span>
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-tight">
          {o.price_total !== null ? `${brl(o.price_total)} total` : o.tipo === "busca_externa" ? "preço não confirmado" : "sem leitura de preço"}
          {o.price_night !== null && ` · ${brl(o.price_night)}/noite`}
        </p>
        <p className="truncate text-muted-foreground">{o.source} · {fmtData(o.check_in)} → {fmtData(o.check_out)}{o.promo_text ? ` · ${o.promo_text}` : ""}</p>
      </div>
      {o.tipo !== "busca_externa" && (
        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Salvar oferta" title="Salvar oferta" onClick={() => salvarOferta(o)}>
          <BookmarkPlus className="h-4 w-4" />
        </Button>
      )}
      {o.url && (
        <a href={o.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-primary-foreground shrink-0">
          Abrir <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </li>
  );

  const sel = "h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm";

  return (
    <div className="space-y-3">
      <Segmentado rotulo="Datas" valor={modo} onChange={(v) => setModo(v)} opcoes={[{ id: "exact" as const, nome: "Datas exatas" }, { id: "flexible" as const, nome: "Flexível" }]} />
      {modo === "exact" ? (
        <div className="grid grid-cols-2 gap-2">
          <div><Label className="text-xs">Check-in</Label><Input type="date" min={hoje} value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></div>
          <div><Label className="text-xs">Check-out</Label><Input type="date" min={checkIn || hoje} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></div>
          {!!checkIn && !!checkOut && checkOut <= checkIn && <p className="col-span-2 text-[11px] text-destructive">O check-out precisa ser depois do check-in.</p>}
          {!!checkIn && checkIn < hoje && <p className="col-span-2 text-[11px] text-destructive">O check-in já passou. Escolha uma data a partir de hoje.</p>}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div><Label className="text-xs">Check-in a partir de</Label><Input type="date" min={hoje} value={de} onChange={(e) => setDe(e.target.value)} /></div>
          <div><Label className="text-xs">Check-in até</Label><Input type="date" min={de || hoje} value={ate} onChange={(e) => setAte(e.target.value)} /></div>
          {!!de && !!ate && ate < de && <p className="col-span-2 text-[11px] text-destructive">"Check-in até" precisa ser igual ou depois de "a partir de".</p>}
          <div><Label className="text-xs" htmlFor="h-nmin">Noites mín.</Label><CampoNumero id="h-nmin" min={1} max={60} value={nMin} onChange={setNMin} /></div>
          <div><Label className="text-xs" htmlFor="h-nmax">Noites máx.</Label><CampoNumero id="h-nmax" min={1} max={60} value={nMax} onChange={setNMax} /></div>
          {nMax < nMin && <p className="col-span-2 text-[11px] text-destructive">As noites máx. precisam ser iguais ou maiores que as mín.</p>}
          <label className="col-span-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={fds} onChange={(e) => setFds(e.target.checked)} /> Priorizar check-in na sexta/sábado
          </label>
          <p className="col-span-2 text-[11px] text-muted-foreground">São testadas até 6 combinações de datas; cada oferta mostra as datas exatas.</p>
        </div>
      )}
      <EscolherFamilia adultos={adultos} idades={idades} onEscolher={(x) => { setAdultos(x.adultos); setIdades(x.idades); }} />
      <BlocoRecolhivel id="h-hospedes" rotulo="Hóspedes e quartos" Icone={Users} manterAberto={!idadesOk(idades)}
        resumo={`${adultos + idades.length} ${adultos + idades.length === 1 ? "pessoa" : "pessoas"} · ${quartos} ${quartos === 1 ? "quarto" : "quartos"}`}>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-xs" htmlFor="h-adultos">Adultos</Label><CampoNumero id="h-adultos" min={1} max={16} value={adultos} onChange={setAdultos} /></div>
          <div><Label className="text-xs" htmlFor="h-quartos">Quartos</Label><CampoNumero id="h-quartos" min={1} max={8} value={quartos} onChange={setQuartos} /></div>
        </div>
        <CriancasIdades id="h-criancas" idades={idades} onChange={setIdades} momento="no check-in" />
      </BlocoRecolhivel>

      {estadiaLonga && (
        <p className="rounded bg-amber-50 p-2 text-[11px] text-amber-900">Estadias de mais de 30 noites não têm preço automático (as lojas só consultam até 30). Para monitorar, divida em períodos de até 30 noites.</p>
      )}

      <ConsultorIA pedido={() => !hotel.city ? "Este hotel está sem cidade no cadastro." : !valido ? "Preencha as datas primeiro." : !idadesOk(idades) ? "Escolha a idade de cada criança." : {
        secao: "hoteis", cidade: hotel.city, pais: hotel.country, lat: hotel.lat, lon: hotel.lon, descricao: `Hospedagem no ${hotel.name}`, pessoas: adultos + idades.length, criancas: idades,
        ...(modo === "exact" ? { ida: checkIn, volta: checkOut } : { flexivel: true, de, ate, dias: nMax }) }} />
      <SalvarAlerta
        alvo={{ valor: alvo, setValor: setAlvo, tipo: alvoTipo, setTipo: (v) => setAlvoTipo(v as "diaria" | "total"),
          opcoesTipo: [{ id: "diaria", nome: "Por diária" }, { id: "total", nome: "Total da estadia" }],
          dica: alvoTipo === "total" ? "Compara com o total da estadia." : "Compara com o valor de cada noite." }}
        canal={{ valor: canal, setValor: setCanal }}
        viagem={{ opcoes: viagens, sel: viagemSel, setSel: setViagemSel, nova: novaViagem, setNova: setNovaViagem }}
        frequencia={{ valor: freq, setValor: (v) => setFreq(v as "6h" | "12h" | "24h") }}
        monitorAte={{ valor: monitorAte, setValor: setMonitorAte, min: hoje, dica: "Depois dessa data o alerta é pausado sozinho." }}
        rodape="O alerta usa as datas e os hóspedes da busca acima."
        antesDoBotao={<Button type="button" variant="outline" className="h-12 rounded-xl border-primary text-[15px] font-bold text-primary hover:text-primary" disabled={buscando || !podeBuscar} onClick={buscar}><Search className="mr-1 h-4 w-4" aria-hidden />{buscando ? "Buscando…" : "Ver preços agora"}</Button>}
        botao={{ texto: "Salvar alerta", salvando: salvandoAlerta, disabled: !podeBuscar, onClick: salvarAlerta }}
      />

      {res && (
        <div className="space-y-2">
          <p className="text-[11px] text-muted-foreground">
            Consultado às {new Date(res.checked_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · fontes: {res.fontes.join(", ") || "—"}
            {res.combinacoes && res.combinacoes.length > 1 ? ` · ${res.combinacoes.length} combinações de datas` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {(["todas", "oficial", "ota_api", "busca_externa"] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFiltro(f)} className={`rounded-full border px-2 py-0.5 ${filtro === f ? "bg-primary text-primary-foreground" : ""}`}>
                {f === "todas" ? "Todas" : SELO_TIPO[f]}
              </button>
            ))}
            <select className="ml-auto h-7 rounded border bg-background px-1" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label="Ordenar">
              <option value="total">Menor total</option>
              <option value="diaria">Menor diária</option>
            </select>
            {alvoNum && (
              <label className="flex items-center gap-1"><input type="checkbox" checked={soAbaixo} onChange={(e) => setSoAbaixo(e.target.checked)} /> Abaixo do alvo</label>
            )}
          </div>
          {!ordenadas.length && <p className="text-xs text-muted-foreground">Nenhuma oferta com esses filtros.</p>}
          <ul className="space-y-1">{top.map((o, i) => <LinhaOferta key={i} o={o} />)}</ul>
          {!!resto.length && (
            <>
              <button type="button" className="text-xs underline" onClick={() => setVerMais(!verMais)}>
                {verMais ? "Ocultar" : `Ver mais opções (${resto.length})`}
              </button>
              {verMais && <ul className="space-y-1">{resto.map((o, i) => <LinhaOferta key={i} o={o} />)}</ul>}
            </>
          )}
          {!!res.erros.length && (
            <details className="text-[11px] text-muted-foreground">
              <summary>Fontes com erro ({res.erros.length})</summary>
              <ul>{res.erros.map((e, i) => <li key={i}>{e.fonte}: {e.erro}</li>)}</ul>
            </details>
          )}
        </div>
      )}

    </div>
  );
}

// ---------------- Ofertas salvas ----------------

interface OfertaSalva { id: string; source: string | null; source_type: Oferta["tipo"] | null; check_in: string | null; check_out: string | null; price: number | null; url: string | null; note: string | null; hotels: { name: string } | null }

function OfertasSalvas({ itens, onRemover }: { itens: OfertaSalva[]; onRemover: (id: string) => void }) {
  return (
    <Secao titulo={`Ofertas salvas (${itens.length})`} aberta={false}>
      {!itens.length ? (
        <p className="text-sm text-muted-foreground">Toque no ícone de marcador numa oferta para guardá-la aqui.</p>
      ) : (
        <ul className="space-y-1">
          {itens.map((o) => (
            <li key={o.id} className="flex items-center gap-2 rounded border p-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{o.hotels?.name ?? "Hotel"} · {o.price != null ? `${brl(o.price)} total` : "sem preço"}</p>
                <p className="truncate text-muted-foreground">
                  {o.source_type ? `${SELO_TIPO[o.source_type]} · ` : ""}{o.source} · {o.check_in ? `${fmtData(o.check_in)} → ${fmtData(o.check_out)}` : ""}
                </p>
              </div>
              {o.url && <a href={o.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-primary-foreground shrink-0">Abrir <ExternalLink className="h-3 w-3" /></a>}
              <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Remover oferta salva" onClick={() => onRemover(o.id)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}

// ---------------- Página ----------------

const ABAS_HOTEL = ["buscar", "alertas", "ofertas", "cadastro"] as const;
type AbaHotel = (typeof ABAS_HOTEL)[number];

export default function Hoteis() {
  useCambio(); // re-desenha os preços ao trocar R$/US$ no topo
  const visivel = hoteisVisiveis();
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [ativoId, setAtivoId] = useState<string | null>(null);
  // Android com o app instalado: "Compartilhar" na Booking → Alerta de Viagem abre /hoteis?texto=…&link=… (manifest share_target).
  const [compartilhado] = useState(() => { const q = new URLSearchParams(window.location.search); return ["link", "texto", "titulo"].map((k) => q.get(k)).filter(Boolean).join(" "); });
  useEffect(() => { if (compartilhado) window.history.replaceState(window.history.state, "", window.location.pathname); }, [compartilhado]);
  // Nova estrutura (igual nas 3 seções): Novo alerta · Meus alertas · Ofertas. "Meus hotéis" (cadastro) não é
  // mais aba: abre pelo botão "Meus hotéis (N)" dentro de Novo alerta e tem "Voltar".
  const [aba, setAba] = useState<AbaHotel>(() => {
    if (compartilhado) return "cadastro";
    try { const v = sessionStorage.getItem("hoteis-aba") as AbaHotel | null; return v && ABAS_HOTEL.includes(v) ? v : "buscar"; } catch { return "buscar"; }
  });
  const irPara = (v: AbaHotel) => { setAba(v); try { sessionStorage.setItem("hoteis-aba", v); } catch { /* ignora */ } };
  const { data: dadosAlertas } = useHotelAlerts();
  const alertasHotel = dadosAlertas?.alerts ?? [];
  const contOfertas = contarOfertasHotel(alertasHotel, dadosAlertas?.hist ?? []);
  const diarias = ofertasDeHotel(alertasHotel, dadosAlertas?.hist ?? []).map((o) => o.diaria).filter((v) => Number.isFinite(v));
  const menorDiaria = diarias.length ? Math.min(...diarias) : null;
  const atingidosHotel = new Set(ofertasDeHotel(alertasHotel, dadosAlertas?.hist ?? [])
    .filter((o) => o.alerta.target_price != null && situacaoPreco(o.alerta.target_type === "total" ? o.total : o.diaria, Number(o.alerta.target_price)) === "atingido")
    .map((o) => o.alerta.id)).size;

  const { data: hoteis = [] } = useQuery({
    queryKey: ["hotels", user?.id],
    enabled: !!user && visivel,
    queryFn: async (): Promise<HotelRow[]> => {
      const { data, error } = await db.from("hotels").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const { data: viagens = [] } = useQuery({
    queryKey: ["trip-names", user?.id],
    enabled: !!user && visivel,
    queryFn: async (): Promise<string[]> => {
      const [h, f] = await Promise.all([
        db.from("hotel_alerts").select("trip_name").not("trip_name", "is", null),
        supabase.from("flight_alerts").select("trip_name").not("trip_name", "is", null),
      ]);
      const nomes = [...(h.data || []), ...(f.data || [])].map((r: { trip_name: string | null }) => r.trip_name).filter(Boolean) as string[];
      return [...new Set(nomes)].sort((a, b) => a.localeCompare(b, "pt-BR"));
    },
  });

  const { data: salvas = [] } = useQuery({
    queryKey: ["hotel-saved-offers", user?.id],
    enabled: !!user && visivel,
    queryFn: async (): Promise<OfertaSalva[]> => {
      const { data, error } = await db.from("hotel_saved_offers").select("*, hotels(name)").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const recarregarHoteis = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ["hotels"] });
  }, [qc]);

  const aposSalvar = () => {
    qc.invalidateQueries({ queryKey: ["hotel-alerts"] });
    qc.invalidateQueries({ queryKey: ["trip-names"] });
    qc.invalidateQueries({ queryKey: ["hotel-saved-offers"] });
  };

  // Depois de cadastrar, o resto anda sozinho: links (Booking e site oficial) e a procura diária de preços.
  const [completando, setCompletando] = useState<Set<string>>(new Set());
  const [procurando, setProcurando] = useState<Set<string>>(new Set());
  const marcar = (f: typeof setCompletando, id: string, sim: boolean) => f((x) => { const n = new Set(x); if (sim) n.add(id); else n.delete(id); return n; });
  const completar = useCallback(async (id: string) => {
    marcar(setCompletando, id, true);
    try { await supabase.functions.invoke("verify-hotel-site", { body: { hotel_id: id, completar: true } }); } catch { /* tenta de novo na próxima visita */ }
    marcar(setCompletando, id, false);
    await recarregarHoteis();
  }, [recarregarHoteis]);
  const acompanhar = async (id: string) => {
    if (!user) return;
    marcar(setProcurando, id, true);
    try {
      const { data, error } = await db.from("hotel_alerts").insert(alertaAutomatico(user.id, id, hojeSP())).select("id").single();
      if (error) {
        if (error.code !== "23505") toast.error(error.message.includes("Limite") ? "Você já tem 15 alertas de hotel ativos. Pause um para procurar preços deste." : "Não foi possível começar a procurar os preços. Toque em Procurar preços todo dia.");
        return;
      }
      await supabase.functions.invoke("check-hotel-prices", { body: { alert_id: data.id } });
    } catch { /* a rotina de hora em hora faz a primeira busca */ } finally {
      await qc.invalidateQueries({ queryKey: ["hotel-alerts"] });
      marcar(setProcurando, id, false);
    }
  };
  const alertaDoHotel = (id: string): HotelAlert | null => {
    const l = (dadosAlertas?.alerts ?? []).filter((a) => a.hotel_id === id);
    return l.find((a) => a.status === "active") ?? l[0] ?? null;
  };
  // Hotéis cadastrados antes disso também ganham os links, um por vez (o servidor só faz uma vez por hotel).
  const jaTentou = useRef(new Set<string>());
  useEffect(() => {
    if (aba !== "cadastro" || completando.size) return;
    const h = hoteis.find((x) => !x.links_auto?.status && !jaTentou.current.has(x.id) && (!/\/hotel\/[a-z]{2}\//i.test(x.booking_url ?? "") || !x.official_url));
    if (!h || jaTentou.current.size >= 4) return;
    jaTentou.current.add(h.id);
    void completar(h.id);
  }, [aba, hoteis, completando, completar]);

  // Hotel recém-cadastrado: aparece no alto da lista, com o próximo passo.
  const [novoId, setNovoId] = useState<string | null>(null);
  const mostrarPronto = (id: string) => {
    setAtivoId(id);
    setNovoId(id);
    setTimeout(() => document.getElementById(`hotel-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 150);
  };

  const salvarHotel = async (h: OsmHotel) => {
    if (!user) return setAuthOpen(true);
    // Índice único é parcial (osm_id not null), então o upsert é feito "na mão".
    const { data: existente } = await db.from("hotels").select("id").eq("osm_type", h.osm_type).eq("osm_id", h.osm_id).maybeSingle();
    if (existente) {
      setAtivoId(existente.id);
      toast.info("Esse hotel já está cadastrado em Meus hotéis.");
      return;
    }
    const { data, error } = await db.from("hotels").insert({
      user_id: user.id, name: h.name, address: h.address, city: h.city, country: h.country, lat: h.lat, lon: h.lon,
      osm_id: h.osm_id, osm_type: h.osm_type, official_url: h.website, official_source: h.website ? "osm" : null,
    }).select("id").single();
    if (error) return toast.error(error.message);
    toast.success(`${h.name} cadastrado.`);
    await recarregarHoteis();
    mostrarPronto(data.id);
  };

  const salvarManual = async (h: HotelManual) => {
    if (!user) return setAuthOpen(true);
    const { data: existente } = await db.from("hotels").select("id").is("osm_id", null).ilike("name", semCuringa(h.name)).limit(1).maybeSingle();
    if (existente) {
      setAtivoId(existente.id);
      toast.info("Esse hotel já está cadastrado em Meus hotéis.");
      return;
    }
    const { data, error } = await db.from("hotels").insert({
      user_id: user.id, name: h.name, address: null, city: h.city, country: "Brasil", lat: h.lat, lon: h.lon,
      osm_id: null, osm_type: null, official_url: h.website, official_source: h.website ? "usuario" : null,
    }).select("id").single();
    if (error) return toast.error("Não foi possível adicionar. Tente novamente.");
    toast.success(`${h.name} cadastrado.`);
    await recarregarHoteis();
    mostrarPronto(data.id);
  };

  const salvarPorLink = async (h: LinkConfirmado) => {
    if (!user) return setAuthOpen(true);
    // 1) hotel que a pessoa mandou ligar; 2) mesmo link; 3) mesmo ponto do mapa; 4) mesmo nome na mesma cidade.
    const igual = (x: HotelRow) => (h.juntarA ? x.id === h.juntarA
      : (!!h.booking_url && x.booking_url === h.booking_url) || (!!h.tripadvisor_key && x.tripadvisor_key === h.tripadvisor_key)
        || (!!h.osm && x.osm_id != null && Number(x.osm_id) === h.osm.osm_id && x.osm_type === h.osm.osm_type)
        || (semAcento(x.name) === semAcento(h.nome) && (!x.city || !h.cidade || semAcento(x.city) === semAcento(h.cidade)) && (!x.tripadvisor_key || !h.tripadvisor_key)));
    const existente = hoteis.find(igual);
    if (existente) {
      // Link curto não troca um endereço completo que já estava lá.
      const trocaBooking = !!h.booking_url && h.booking_url !== existente.booking_url && !(h.curto && existente.booking_url);
      const novos = { ...(trocaBooking ? { booking_url: h.booking_url, booking_status: null, booking_name: null } : {}), ...(h.tripadvisor_key && h.tripadvisor_key !== existente.tripadvisor_key ? { tripadvisor_key: h.tripadvisor_key } : {}) };
      if (Object.keys(novos).length) {
        const { error } = await db.from("hotels").update({ ...novos, links_auto: { ...(existente.links_auto ?? {}), status: "usuario", conferido_em: new Date().toISOString() } }).eq("id", existente.id);
        if (error) return toast.error("Não foi possível salvar o link. Tente novamente.");
        toast.success(`Link ligado a ${existente.name}.`);
      } else toast.info("Esse hotel já está cadastrado.");
      await recarregarHoteis();
      return mostrarPronto(existente.id);
    }
    const o = h.osm ?? null;
    const c = o ?? (await coordenadasDoLugar([h.nome, h.cidade].filter(Boolean).join(" "))) ?? (h.cidade ? await coordenadasDoLugar(h.cidade) : null);
    const { data, error } = await db.from("hotels").insert({
      user_id: user.id, name: h.nome, address: o?.address ?? h.endereco ?? null, city: h.cidade, country: h.pais ?? o?.country ?? null, lat: c?.lat ?? null, lon: c?.lon ?? null,
      osm_id: o?.osm_id ?? null, osm_type: o?.osm_type ?? null, official_url: o?.website ?? null, official_source: o?.website ? "osm" : null, booking_url: h.booking_url, tripadvisor_key: h.tripadvisor_key,
    }).select("id").single();
    if (error) return toast.error("Não foi possível cadastrar. Tente novamente.");
    toast.success(`${h.nome} cadastrado.`);
    jaTentou.current.add(data.id);
    if (h.tripadvisor_key) void acompanhar(data.id);
    void completar(data.id);
    await recarregarHoteis();
    mostrarPronto(data.id);
  };

  const removerHotel = async (id: string) => {
    if (!confirm("Remover este hotel e os alertas dele?")) return;
    const { error } = await db.from("hotels").delete().eq("id", id);
    if (error) return toast.error(error.message);
    if (ativoId === id) setAtivoId(null);
    await recarregarHoteis();
    aposSalvar();
  };

  const removerOferta = async (id: string) => {
    const { error } = await db.from("hotel_saved_offers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["hotel-saved-offers"] });
  };

  // Usado pelo "Editar" do painel: troca o site oficial e revalida.
  const editarSite = async (hotelId: string, url: string) => {
    await db.from("hotels").update({ official_url: url || null, official_source: url ? "usuario" : null, official_status: "nao_verificado", official_reason: null }).eq("id", hotelId);
    if (url) await supabase.functions.invoke("verify-hotel-site", { body: { hotel_id: hotelId, url } });
    await recarregarHoteis();
  };

  // Com um hotel só cadastrado, ele já vem escolhido na aba Buscar.
  const ativo = hoteis.find((h) => h.id === ativoId) || (hoteis.length === 1 ? hoteis[0] : null);
  const dialogs = (
    <>
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
    </>
  );

  if (!visivel) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader onLogin={() => setAuthOpen(true)} />
        <main className="mx-auto max-w-3xl px-3 py-10 text-center">
          <BedDouble className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
          <h1 className="text-xl font-bold">Alerta de Hotéis</h1>
          <p className="text-muted-foreground">Em breve.</p>
        </main>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-background flex flex-col">
      <SiteHeader onLogin={() => setAuthOpen(true)} />
      <main className="mx-auto w-full max-w-3xl flex-1 min-w-0 space-y-3 px-4 pb-8">
        <ConviteApp />
        {loading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : !user ? (
          <div className="space-y-3 rounded-[14px] border bg-card p-4 text-sm">
            <p>Escolha o hotel, compare preços de várias lojas e receba aviso quando a diária baixar. Entre na sua conta para usar.</p>
            <Button size="sm" onClick={() => setAuthOpen(true)}>Entrar</Button>
          </div>
        ) : (
          <>
            <AbasSecao<AbaHotel> rotulo="Seções de hotéis" ativa={aba === "cadastro" ? "buscar" : aba} onChange={irPara} abas={[
              { id: "buscar", nome: "Novo alerta", Icone: Plus },
              { id: "alertas", nome: "Meus alertas", Icone: List, seloDestaque: atingidosHotel },
              { id: "ofertas", nome: "Ofertas", Icone: Tag },
            ]} />
            {aba === "ofertas" && <HeroSecao numeros={[
              { valor: alertasHotel.filter((a) => a.status === "active").length, rotulo: "alertas ativos" },
              { valor: atingidosHotel, rotulo: "no alvo", cor: "ok" },
              { valor: menorDiaria != null ? brl(menorDiaria) : "—", rotulo: "menor diária", cor: "secao" },
            ]} />}
            {aba === "buscar" && <>
            <div className="flex min-h-9 items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-muted-foreground">Qual hotel?</h2>
              <button type="button" className="inline-flex min-h-9 items-center text-[13px] font-bold text-primary" onClick={() => irPara("cadastro")}>Meus hotéis ({hoteis.length})<ChevronRight className="h-4 w-4" aria-hidden /></button>
            </div>
            <EscolherCadastrado hoteis={hoteis} ativoId={ativo?.id ?? null} onEscolher={setAtivoId} onCadastrar={() => irPara("cadastro")} />
            {ativo ? (
              <BuscarPrecos key={ativo.id} hotel={ativo} userId={user.id} viagens={viagens} onSalvou={aposSalvar} />
            ) : (
              !!hoteis.length && <p className="text-center text-xs text-muted-foreground">Toque na cidade e escolha o hotel.</p>
            )}
            </>}
            {aba === "cadastro" && <>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="h-9" onClick={() => irPara("buscar")} aria-label="Voltar para Novo alerta">
                <ChevronLeft className="mr-0.5 h-4 w-4" aria-hidden />Voltar
              </Button>
              <h2 className="text-base font-bold">Meus hotéis</h2>
              <span className="text-xs text-muted-foreground">{hoteis.length} cadastrado{hoteis.length === 1 ? "" : "s"}</span>
            </div>
            <CadastrarHotel hoteis={hoteis} textoInicial={compartilhado} onSalvar={salvarHotel} onSalvarManual={salvarManual} onSalvarLink={salvarPorLink} />

            <h3 className="pt-1 text-[15px] font-bold">Cadastrados ({hoteis.length})</h3>
              {!hoteis.length ? (
                <p className="text-sm text-muted-foreground">Nenhum hotel cadastrado ainda. Escreva o nome do hotel acima.</p>
              ) : (
                <HoteisPorCidade id="cadastrados" hoteis={hoteis} abrirDe={novoId} classeLista="space-y-2">
                  {(h) => (
                    <CardHotel
                      key={h.id + (h.official_status || "") + (h.official_url || "")}
                      hotel={h}
                      completando={completando.has(h.id)}
                      procurando={procurando.has(h.id)}
                      alerta={alertaDoHotel(h.id)}
                      onAcompanhar={() => void acompanhar(h.id)}
                      ativo={h.id === ativoId}
                      onAtivar={() => setAtivoId(h.id)}
                      onAtualizar={recarregarHoteis}
                      onRemover={() => removerHotel(h.id)}
                      onBuscar={() => { setAtivoId(h.id); irPara("buscar"); }}
                    />
                  )}
                </HoteisPorCidade>
              )}
            </>}
            {aba === "alertas" && <HotelAlertsPanel onEditarSite={editarSite} />}
            {aba === "ofertas" && <>
              <HotelBestOffers onBuscar={() => irPara("buscar")} />
              <OfertasSalvas itens={salvas} onRemover={removerOferta} />
            </>}
          </>
        )}
      </main>
      <footer className="border-t border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
        Mapa e dados de hotéis © OpenStreetMap. Preços de referência; confirme o valor final no site do hotel.
        <div className="mt-2"><BotaoAtualizarVersao compacto /></div>
      </footer>
      {dialogs}
    </div>
  );
}
