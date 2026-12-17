// Página /hoteis — escolha do hotel por um campo único (nome, cidade/bairro ou link da Booking/TripAdvisor) ou no mapa (raio de 300 m a 2 km).
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BedDouble, Bell, BookmarkPlus, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Hotel, LocateFixed, MapPin, Plus, Search, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SalvarAlerta, { NOVA_VIAGEM, SEM_VIAGEM } from "@/components/SalvarAlerta";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { hoteisVisiveis } from "@/lib/features";
import { buscarPrecosLocal, combinacoes, linkBookingHotel, ofertasBooking, type ObsBooking } from "@/lib/hotelBuscaLocal";
import HotelMap from "@/components/HotelMap";
import CampoNumero from "@/components/CampoNumero";
import { hojeSP, lerReais, limparReais } from "@/lib/datas";
import { normalizarBooking, type LinksAuto } from "@/lib/linksAuto";
import CriancasIdades, { idadesOk } from "@/components/CriancasIdades";
import HotelAlertsPanel, { useHotelAlerts } from "@/components/HotelAlertsPanel";
import HotelBestOffers, { contarOfertasHotel, ofertasDeHotel } from "@/components/HotelBestOffers";
import { AbasSecao, encerrado, situacaoPreco } from "@/components/PriceVisuals";
import SiteHeader from "@/components/SiteHeader";
import HeroSecao from "@/components/HeroSecao";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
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

const ROTULO_TIPO_HOSPEDAGEM: Record<string, string> = {
  hotel: "hotel", guest_house: "pousada", hostel: "hostel", motel: "motel", apartment: "apartamento", chalet: "chalé", resort: "resort",
};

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

const chaveOsm = (h: { osm_type: string | null; osm_id: number | null }) => `${h.osm_type}/${h.osm_id}`;

/** Hotel que não está no OpenStreetMap: a pessoa informa nome, lugar e (se quiser) o site. */
export interface HotelManual {
  name: string;
  city: string | null;
  lat: number | null;
  lon: number | null;
  website: string | null;
}

function AdicionarManual({ nomeInicial, ponto, onSalvar, onFechar }: {
  nomeInicial: string;
  ponto: [number, number] | null;
  onSalvar: (h: HotelManual) => Promise<unknown>;
  onFechar: () => void;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [lugar, setLugar] = useState("");
  const [site, setSite] = useState("");
  const [salvando, setSalvando] = useState(false);
  // Não é <form>: este quadro fica dentro do formulário de busca, e formulário dentro de formulário não funciona.
  const salvar = async () => {
    if (salvando) return;
    if (nome.trim().length < 2) return toast.error("Informe o nome do hotel.");
    if (!ponto && lugar.trim().length < 3) return toast.error("Informe a cidade ou praia do hotel.");
    setSalvando(true);
    const c = ponto ? { lat: ponto[0], lon: ponto[1] } : await coordenadasDoLugar(lugar);
    const url = site.trim() ? (/^https?:\/\//i.test(site.trim()) ? site.trim() : `https://${site.trim()}`) : null;
    await onSalvar({ name: nome.trim(), city: lugar.trim() || null, lat: c?.lat ?? null, lon: c?.lon ?? null, website: url });
    setSalvando(false);
    onFechar();
  };
  return (
    <div className="space-y-2 rounded-md border border-dashed p-3" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void salvar(); } }}>
      <p className="text-sm font-medium">{ponto ? "Adicionar hotel neste ponto do mapa" : "Adicionar hotel manualmente"}</p>
      <Input aria-label="Nome do hotel" placeholder="Nome do hotel" value={nome} onChange={(e) => setNome(e.target.value)} />
      <Input aria-label="Cidade ou praia" placeholder={ponto ? "Cidade ou praia (opcional)" : "Cidade ou praia, ex.: Barequeçaba, São Sebastião"} value={lugar} onChange={(e) => setLugar(e.target.value)} />
      <Input aria-label="Site oficial" placeholder="Site oficial (opcional)" value={site} onChange={(e) => setSite(e.target.value)} />
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Adicionar"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onFechar}>Cancelar</Button>
      </div>
    </div>
  );
}

/** Hotel vindo de um link colado: confirma nome e cidade e adiciona. */
function AdicionarPorLink({ link, onSalvar }: { link: HotelDoLink; onSalvar: (h: HotelDoLink) => Promise<unknown> }) {
  const [nome, setNome] = useState(link.nome);
  const [cidade, setCidade] = useState(link.cidade ?? "");
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    if (salvando) return;
    if (nome.trim().length < 2) return toast.error("Escreva o nome do hotel.");
    setSalvando(true);
    try {
      await onSalvar({ ...link, nome: nome.trim(), cidade: cidade.trim() || null });
    } finally {
      setSalvando(false);
    }
  };
  // Não é <form>: fica dentro do formulário de busca (formulário dentro de formulário não envia).
  return (
    <div className="space-y-2 rounded-md border-2 border-primary/40 bg-primary/5 p-3" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void salvar(); } }}>
      <p className="text-sm font-medium">{link.curto ? "Link curto de compartilhamento da Booking" : `Link da ${link.fonte} reconhecido`}</p>
      <p className="text-[11px] text-muted-foreground">
        {link.curto ? (
          <>Esse tipo de link não mostra qual é o hotel. Escreva o nome e a cidade abaixo, ou <a className="text-blue-700 underline" href={link.curto} target="_blank" rel="noreferrer">abra o link</a> e cole aqui o endereço completo da página (booking.com/hotel/…).</>
        ) : link.tripadvisor_key ? "Com o link do TripAdvisor o site já consegue trazer preços de várias lojas (Booking, Agoda, Trip.com…). Confira o nome e a cidade:" : "Com o link da Booking o site abre o hotel direto com as suas datas. Para ter preço automático, cole também o link do TripAdvisor. Confira o nome e a cidade:"}
      </p>
      <Input aria-label="Nome do hotel" placeholder="Nome do hotel" value={nome} onChange={(e) => setNome(e.target.value)} />
      <Input aria-label="Cidade" placeholder="Cidade (ajuda a achar no mapa)" value={cidade} onChange={(e) => setCidade(e.target.value)} />
      <Button type="button" size="sm" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Adicionando…" : "Adicionar hotel"}</Button>
    </div>
  );
}

function Secao({ titulo, aberta = true, children }: { titulo: string; aberta?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(aberta);
  return (
    <section className="rounded-lg border bg-card">
      <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left font-semibold" onClick={() => setOpen(!open)}>
        <span>{titulo}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-3 px-3 pb-3">{children}</div>}
    </section>
  );
}

// ---------------- Escolha do hotel ----------------

const FILTROS_VAZIOS: FiltrosHotel = { nome: "", pais: "Brasil", estado: "", cidade: "", praia: "" };

function EscolherHotel({ onSalvar, onSalvarManual, onSalvarLink }: { onSalvar: (h: OsmHotel) => Promise<unknown>; onSalvarManual: (h: HotelManual) => Promise<unknown>; onSalvarLink: (h: HotelDoLink) => Promise<unknown> }) {
  const [modo, setModo] = useState<"filtros" | "mapa">("filtros");
  const [f, setF] = useState<FiltrosHotel>(() => {
    try { return { ...FILTROS_VAZIOS, ...JSON.parse(localStorage.getItem("hoteis-filtros") || "{}"), nome: "" }; } catch { return FILTROS_VAZIOS; }
  });
  const set = (k: keyof FiltrosHotel, v: string) => setF((x) => ({ ...x, [k]: v, ...(k === "pais" ? { estado: "" } : {}) }));
  const [res, setRes] = useState<(ResultadoBusca & { raio: number | null }) | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [ampliar, setAmpliar] = useState(1);
  const [filtroNome, setFiltroNome] = useState("");
  const [manual, setManual] = useState<"nome" | "ponto" | null>(null);
  const [centro, setCentro] = useState<[number, number]>([-22.9711, -43.1822]);
  const [ponto, setPonto] = useState<[number, number] | null>(null);
  const [raio, setRaio] = useState<number>(500);
  const [noRaio, setNoRaio] = useState<OsmHotel[]>([]);
  const [fonteRaio, setFonteRaio] = useState("");
  const [buscandoRaio, setBuscandoRaio] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const link = interpretarLink(f.nome);
  const brasil = semAcento(f.pais) === "brasil";

  const buscar = async (fator = 1) => {
    if (!f.nome.trim() && !f.cidade.trim() && !f.praia.trim()) return toast.error("Informe o nome do hotel ou a cidade/praia.");
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBuscando(true);
    setAmpliar(fator);
    setFiltroNome("");
    try { localStorage.setItem("hoteis-filtros", JSON.stringify({ pais: f.pais, estado: f.estado, cidade: f.cidade, praia: f.praia })); } catch { /* ignora */ }
    try {
      const r = await buscarComFiltros(f, fator, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setRes(r);
        if (r.centro) setCentro([r.centro.lat, r.centro.lon]);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Os serviços de mapa não responderam. Tente de novo em instantes.");
    } finally {
      if (!ctrl.signal.aborted) setBuscando(false);
    }
  };

  const pedidoRaio = useRef(0);
  const consultarRaio = useCallback(async (lat: number, lon: number, r: number) => {
    const meu = ++pedidoRaio.current; // só a resposta do último toque vale
    setBuscandoRaio(true);
    setNoRaio([]);
    try {
      const resp = await buscarHoteisNoRaio(lat, lon, r);
      if (meu !== pedidoRaio.current) return;
      setNoRaio(resp.hoteis);
      setFonteRaio(resp.fonte);
      if (!resp.hoteis.length) toast.info("Nenhuma hospedagem no mapa gratuito dentro desse raio. Aumente o raio ou cole o link do hotel na Booking/TripAdvisor.");
    } catch {
      if (meu === pedidoRaio.current) toast.error("Serviço de mapa indisponível agora. Tente pela busca.");
    } finally {
      if (meu === pedidoRaio.current) setBuscandoRaio(false);
    }
  }, []);

  const escolherPonto = (lat: number, lon: number) => {
    setPonto([lat, lon]);
    consultarRaio(lat, lon, raio);
  };

  const minhaLocalizacao = () => {
    if (!navigator.geolocation) return toast.error("Seu navegador não informa a localização.");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const c: [number, number] = [p.coords.latitude, p.coords.longitude];
        setCentro(c);
        escolherPonto(c[0], c[1]);
      },
      () => toast.error("Não foi possível obter sua localização."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Só adiciona (para remover, use "Meus hotéis"); marca como adicionado depois de salvar.
  const alternar = async (h: OsmHotel) => {
    const k = chaveOsm(h);
    if (selecionados.has(k)) return;
    await onSalvar(h);
    setSelecionados((s) => new Set(s).add(k));
  };

  const ItemHotel = ({ h }: { h: OsmHotel }) => {
    const sel = selecionados.has(chaveOsm(h));
    const parecido = !!f.nome.trim() && semelhanca(f.nome, h.name) >= 0.5;
    return (
      <li className={`flex items-start gap-2 rounded-md border p-2 text-sm ${parecido ? "border-green-500 bg-green-50" : "bg-background"}`}>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{h.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[h.distance !== undefined ? formatarDistancia(h.distance) : null, h.kind && ROTULO_TIPO_HOSPEDAGEM[h.kind], h.address].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button type="button" size="sm" variant={sel ? "secondary" : "default"} disabled={sel} onClick={() => alternar(h)}>
          {sel ? "Adicionado" : "Adicionar"}
        </Button>
      </li>
    );
  };

  const lista = res ? (filtroNome.trim() ? res.hoteis.filter((h) => semAcento(h.name).includes(semAcento(filtroNome))) : res.hoteis) : [];
  const externos = linksBuscaExterna(f);

  return (
    <Secao titulo="Cadastrar hotel">
      <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1 text-sm">
        {(["filtros", "mapa"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setModo(m)} className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 ${modo === m ? "bg-background font-semibold shadow" : "text-muted-foreground"}`}>
            {m === "filtros" ? <><Search className="h-4 w-4" aria-hidden />Buscar</> : <><MapPin className="h-4 w-4" aria-hidden />No mapa</>}
          </button>
        ))}
      </div>

      {modo === "filtros" ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!link) buscar(1); }}>
          <div className="space-y-1">
            <Label htmlFor="h-nome">Nome do hotel <span className="font-normal text-muted-foreground">(ou cole o link da Booking/TripAdvisor)</span></Label>
            <Input id="h-nome" placeholder="Ex.: Canto da Riviera" value={f.nome} onChange={(e) => set("nome", e.target.value)} />
          </div>

          {link ? (
            <AdicionarPorLink key={link.curto ?? link.booking_url ?? link.tripadvisor_key ?? ""} link={{ ...link, cidade: link.cidade ?? (f.cidade.trim() || null), pais: link.pais ?? f.pais }}
              onSalvar={async (h) => { await onSalvarLink(h); set("nome", ""); }} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-2">
                <div className="space-y-1">
                  <Label htmlFor="h-pais" className="text-xs">País</Label>
                  <Input id="h-pais" list="h-paises" value={f.pais} onChange={(e) => set("pais", e.target.value)} />
                  <datalist id="h-paises">{PAISES.map((p) => <option key={p.codigo} value={p.nome} />)}</datalist>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="h-estado" className="text-xs">Estado</Label>
                  {brasil ? (
                    <select id="h-estado" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.estado} onChange={(e) => set("estado", e.target.value)}>
                      <option value="">Todos</option>
                      {ESTADOS_BR.map((e) => <option key={e.uf} value={e.nome}>{e.uf} — {e.nome}</option>)}
                    </select>
                  ) : (
                    <Input id="h-estado" placeholder="opcional" value={f.estado} onChange={(e) => set("estado", e.target.value)} />
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="h-cidade" className="text-xs">Cidade</Label>
                  <Input id="h-cidade" placeholder="Ex.: Bertioga" value={f.cidade} onChange={(e) => set("cidade", e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="h-praia" className="text-xs">Praia ou bairro</Label>
                  <Input id="h-praia" placeholder="Ex.: Riviera de São Lourenço" value={f.praia} onChange={(e) => set("praia", e.target.value)} />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={buscando}>
                <Search className="mr-2 h-4 w-4" aria-hidden />{buscando ? "Buscando…" : "Buscar hotéis"}
              </Button>

              {res && !buscando && (
                <div className="space-y-2">
                  <div className="rounded-md bg-muted px-2 py-1.5 text-xs">
                    <b>{res.hoteis.length}</b> hospedage{res.hoteis.length === 1 ? "m" : "ns"}
                    {res.regiao ? <> em <b>{res.regiao}</b></> : null}
                    {res.raio ? ` · até ${formatarDistancia(res.raio)} do centro` : ""}
                    {f.nome.trim() && (res.achou ? " · em verde, as de nome parecido" : ` · nenhuma com o nome "${f.nome.trim()}" no mapa gratuito`)}
                  </div>
                  {res.hoteis.length > 8 && (
                    <Input aria-label="Filtrar a lista pelo nome" className="h-8 text-xs" placeholder="Filtrar a lista pelo nome" value={filtroNome} onChange={(e) => setFiltroNome(e.target.value)} />
                  )}
                  <ul className="max-h-96 space-y-1 overflow-y-auto">{lista.map((h) => <ItemHotel key={chaveOsm(h)} h={h} />)}</ul>
                  {res.raio && ampliar < 3 && (
                    <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => buscar(ampliar * 2)}>Ampliar a área da busca</Button>
                  )}
                </div>
              )}

              {res && !buscando && (
                <div className="space-y-2 rounded-lg border border-dashed p-3 text-xs">
                  <p className="font-medium">Não achou o hotel?</p>
                  <p className="text-muted-foreground">O mapa gratuito não tem todos os hotéis. Procure na Booking ou no TripAdvisor, abra a página do hotel, copie o link e cole no campo <b>Nome do hotel</b>; funciona para qualquer hotel e já liga os preços.</p>
                  <div className="flex flex-wrap gap-2">
                    {externos.map((l) => (
                      <a key={l.fonte} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 font-medium hover:bg-muted">
                        Procurar na {l.fonte} <ExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    ))}
                  </div>
                  {manual === "nome" ? (
                    <AdicionarManual nomeInicial={f.nome} ponto={null} onSalvar={onSalvarManual} onFechar={() => setManual(null)} />
                  ) : (
                    <button type="button" className="text-blue-700 underline" onClick={() => setManual("nome")}>Ou adicionar manualmente</button>
                  )}
                </div>
              )}
            </>
          )}
          <p className="text-[11px] text-muted-foreground">Mapa gratuito © OpenStreetMap (Nominatim, Photon, Overpass).</p>
        </form>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Toque no mapa para cravar o ponto e escolha o raio de busca.</p>
          <div className="flex flex-wrap gap-1">
            {RAIOS.map((r) => (
              <Button
                key={r.metros}
                size="sm"
                variant={raio === r.metros ? "default" : "outline"}
                onClick={() => {
                  setRaio(r.metros);
                  if (ponto) consultarRaio(ponto[0], ponto[1], r.metros);
                }}
              >
                {r.rotulo}
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={minhaLocalizacao}>
              <LocateFixed className="mr-1 h-4 w-4" /> Minha localização
            </Button>
          </div>
          <HotelMap
            centro={centro}
            ponto={ponto}
            raio={raio}
            hoteis={noRaio}
            selecionados={selecionados}
            onEscolherPonto={escolherPonto}
            onAlternarHotel={alternar}
          />
          {buscandoRaio && <p className="text-xs text-muted-foreground">Procurando hospedagens no raio…</p>}
          {ponto && !buscandoRaio && (manual === "ponto" ? (
            <AdicionarManual nomeInicial="" ponto={ponto} onSalvar={onSalvarManual} onFechar={() => setManual(null)} />
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => setManual("ponto")}>
              O hotel não aparece? Adicionar neste ponto
            </Button>
          ))}
          {!!noRaio.length && (
            <>
              <p className="text-xs text-muted-foreground">
                {noRaio.length} hospedagem(ns) no raio de {raio} m · fonte: {fonteRaio}
              </p>
              <ul className="max-h-72 space-y-1 overflow-y-auto">{noRaio.map((h) => <ItemHotel key={chaveOsm(h)} h={h} />)}</ul>
            </>
          )}
        </div>
      )}
    </Secao>
  );
}

// ---------------- Links achados automaticamente (Booking / TripAdvisor) ----------------

// Links que um robô antigo achou sozinho (desligado desde 06/12/2026: agora a pessoa cola os links).
// Continua aqui para quem ainda tem uma sugestão pendente ou quer desfazer um link automático.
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
    ...(bk?.auto && hotel.booking_url === bk.url ? { booking_url: null, booking_status: null, booking_name: null } : {}),
    ...(ta?.auto && hotel.tripadvisor_key === ta.key ? { tripadvisor_key: null } : {}),
    links_auto: { ...la, status: "rejeitado", rejeitados, conferido_em: new Date().toISOString() },
  }, "Pronto: links tirados. Se quiser, cole o link certo em \"Editar site / Booking\".");
  const confirmar = () => gravar({
    ...(bk?.url && !hotel.booking_url ? { booking_url: bk.url, booking_status: null } : {}),
    ...(ta?.key && !hotel.tripadvisor_key ? { tripadvisor_key: ta.key } : {}),
    links_auto: { ...la, status: "auto", motivo: `confirmado por você · ${la.motivo ?? ""}`, conferido_em: new Date().toISOString() },
  }, "Links confirmados. Os preços entram na próxima verificação.");
  const nomes = [bk?.nome && `Booking: ${bk.nome}`, ta?.nome && `TripAdvisor: ${ta.nome}`].filter(Boolean).join(" · ");

  if (la.status === "auto") {
    return (
      <div className="mt-2 rounded-md border border-green-200 bg-green-50 p-2 text-xs text-green-900">
        <p><b>Links achados automaticamente</b>{quando && ` em ${quando}`}{nomes && ` — ${nomes}`}.</p>
        {la.motivo && <p className="text-green-800">Conferido: {la.motivo}</p>}
        <button type="button" disabled={salvando} className="mt-1 text-red-700 underline" onClick={naoEEste}>Não é este hotel</button>
      </div>
    );
  }
  if (la.status === "sugestao") {
    return (
      <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
        <p><b>Achei um hotel parecido — é este?</b> {nomes}</p>
        {la.motivo && <p>{la.motivo}</p>}
        <div className="mt-1 flex flex-wrap gap-3">
          {bk?.url && <a className="text-blue-700 underline" href={bk.url} target="_blank" rel="noreferrer">ver na Booking</a>}
          {ta?.key && <a className="text-blue-700 underline" href={`https://www.tripadvisor.com.br/Hotel_Review-${ta.key}`} target="_blank" rel="noreferrer">ver no TripAdvisor</a>}
          <Button size="sm" className="h-7" disabled={salvando} onClick={confirmar}>Sim, é este</Button>
          <Button size="sm" variant="outline" className="h-7" disabled={salvando} onClick={naoEEste}>Não é</Button>
        </div>
      </div>
    );
  }
  return null;
}

// ---------------- Card do hotel (site oficial) ----------------

function CardHotel({ hotel, ativo, onAtivar, onAtualizar, onRemover, onBuscar }: {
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
  const [verMotivo, setVerMotivo] = useState(false);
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
    const key = ta.trim() ? extrairTripadvisorKey(ta) : null;
    if (ta.trim() && !key) return toast.error("Link do TripAdvisor sem o código gNNN-dNNN.");
    const bkUrl = bk.trim() ? normalizarBooking(bk) : "";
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

  return (
    <li className={`rounded-lg border p-3 text-sm ${ativo ? "ring-2 ring-primary" : ""}`}>
      <div className="flex items-start gap-2">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={onAtivar}>
          <p className="truncate font-semibold">{hotel.name}</p>
          <p className="truncate text-xs text-muted-foreground">{[hotel.address, hotel.country].filter(Boolean).join(" · ")}</p>
        </button>
        <Button size="icon" variant="ghost" aria-label="Remover hotel" onClick={onRemover}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {hotel.lat !== null && hotel.lon !== null && (
          <a className="inline-flex items-center gap-1 text-blue-700 underline" href={linkGoogleMaps(hotel.lat, hotel.lon)} target="_blank" rel="noreferrer">
            <MapPin className="h-3 w-3" /> Abrir no Google Maps
          </a>
        )}
        <span className={`rounded border px-2 py-0.5 ${selo.cls}`}>{selo.texto}</span>
        {hotel.booking_engine && <span className="rounded border px-2 py-0.5">Motor: {hotel.booking_engine}</span>}
      </div>

      <p className="mt-1 truncate text-xs">
        Site oficial:{" "}
        {hotel.official_url ? (
          <a className="text-blue-700 underline" href={hotel.official_url} target="_blank" rel="noreferrer">{hotel.official_url}</a>
        ) : (
          <span className="text-muted-foreground">vazio — o robô vai procurar</span>
        )}
      </p>
      <LinksAchados hotel={hotel} onAtualizar={onAtualizar} />
      <p className="mt-1 text-xs">
        Booking:{" "}
        {hotel.booking_url ? (
          <a className="text-green-700 underline" href={hotel.booking_url} target="_blank" rel="noreferrer">link salvo — abre o hotel com as datas do alerta</a>
        ) : (
          <span className="text-amber-700">sem link — cole o link do hotel na Booking em "Editar site / Booking"</span>
        )}
      </p>
      <p className="mt-1 text-xs">
        Preços de várias lojas:{" "}
        {hotel.tripadvisor_key ? (
          <a className="text-green-700 underline" href={`https://www.tripadvisor.com.br/Hotel_Review-${hotel.tripadvisor_key}`} target="_blank" rel="noreferrer">ligado pelo TripAdvisor</a>
        ) : (
          <>
            <span className="text-amber-700">{hotel.links_auto?.status === "nao_encontrado" ? "o robô não achou este hotel no TripAdvisor — cole o link." : "ainda sem TripAdvisor — o robô procura sozinho na próxima rodada (toda madrugada)."}</span>{" "}
            <a className="text-blue-700 underline" target="_blank" rel="noreferrer"
              href={`https://www.google.com/search?q=${encodeURIComponent(`${hotel.name} ${hotel.city ?? ""} tripadvisor Hotel_Review`)}`}>Achar no TripAdvisor</a>
            {" · "}
            <button type="button" className="text-blue-700 underline" onClick={() => setEditando(true)}>colar o link</button>
          </>
        )}
      </p>
      {hotel.official_reason && (
        <button type="button" className="mt-1 text-xs text-muted-foreground underline" onClick={() => setVerMotivo(!verMotivo)}>
          {verMotivo ? "Ocultar motivo" : "Ver motivo"}
        </button>
      )}
      {verMotivo && hotel.official_reason && <p className="mt-1 whitespace-pre-line rounded bg-muted p-2 text-xs">{hotel.official_reason}</p>}

      {editando ? (
        <div className="mt-2 space-y-2">
          <Label className="text-xs">Site oficial</Label>
          <Input value={site} onChange={(e) => setSite(e.target.value)} placeholder="https://www.hotel.com.br" />
          <Label className="text-xs">Link do hotel na Booking (abre o hotel direto com as datas do alerta)</Label>
          <Input value={bk} onChange={(e) => setBk(e.target.value)} placeholder="https://www.booking.com/hotel/br/nome-do-hotel.html" />
          <Label className="text-xs">Link do hotel no TripAdvisor (recomendado: traz preços de Booking, Agoda, Trip.com… na verificação automática)</Label>
          <Input value={ta} onChange={(e) => setTa(e.target.value)} placeholder="https://www.tripadvisor.com.br/Hotel_Review-g303506-d299108-…" />
          {hotel.official_status === "nao_confirmado" && (
            <p className="text-[11px] text-amber-700">Aviso: você pode manter um site não confirmado, mas confira se é mesmo o oficial.</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={salvarEdicao}>Salvar</Button>
            <Button size="sm" variant="outline" onClick={() => setEditando(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1">
          {onBuscar && <Button size="sm" onClick={onBuscar}><Search className="mr-1 h-4 w-4" aria-hidden />Buscar preços</Button>}
          {!hotel.official_url && (
            <Button size="sm" variant="outline" disabled={verificando} onClick={() => verificar("")}>Procurar site oficial</Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditando(true)}>Editar site / Booking</Button>
          {hotel.official_url && (
            <Button size="sm" variant="outline" disabled={verificando} onClick={() => verificar(hotel.official_url || "")}>
              {verificando ? "Validando…" : "Validar de novo"}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

// ---------------- Aba Buscar: escolher um dos hotéis cadastrados ----------------

function EscolherCadastrado({ hoteis, ativoId, onEscolher, onCadastrar }: {
  hoteis: HotelRow[];
  ativoId: string | null;
  onEscolher: (id: string) => void;
  onCadastrar: () => void;
}) {
  if (!hoteis.length) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm">
        <Hotel className="mx-auto mb-2 h-8 w-8 text-amber-600" aria-hidden />
        <p className="font-medium">Nenhum hotel cadastrado ainda</p>
        <p className="mt-1 text-muted-foreground">Cadastre o hotel (pelo nome, mapa ou link da Booking/TripAdvisor) e depois busque os preços aqui.</p>
        <Button className="mt-3" onClick={onCadastrar}><Plus className="mr-1 h-4 w-4" aria-hidden />Cadastrar hotel</Button>
      </div>
    );
  }
  return (
    <section className="space-y-2 rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Hotel className="h-4 w-4 text-amber-600" aria-hidden />Qual hotel?</h2>
        <Button size="sm" variant="ghost" className="h-auto px-2 py-1 text-xs" onClick={onCadastrar}><Plus className="mr-1 h-3.5 w-3.5" aria-hidden />Cadastrar outro</Button>
      </div>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {hoteis.map((h) => {
          const sel = h.id === ativoId;
          return (
            <li key={h.id}>
              <button type="button" aria-pressed={sel} onClick={() => onEscolher(h.id)}
                className={`w-full rounded-md border px-3 py-2 text-left text-sm ${sel ? "border-primary bg-primary/5 ring-2 ring-primary" : "hover:bg-muted"}`}>
                <span className="block truncate font-medium">{h.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[h.city, h.country].filter(Boolean).join(" · ") || "—"}</span>
              </button>
            </li>
          );
        })}
      </ul>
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
  const [freq, setFreq] = useState<"6h" | "12h" | "24h">("12h");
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

  const sel = "h-10 w-full rounded-md border bg-background px-2 text-sm";

  return (
    <Secao titulo={`Preços — ${hotel.name}`}>
      <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1 text-sm">
        {(["exact", "flexible"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setModo(m)} className={`rounded px-2 py-1 ${modo === m ? "bg-background font-semibold shadow" : ""}`}>
            {m === "exact" ? "Datas fixas" : "Datas flexíveis"}
          </button>
        ))}
      </div>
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
      <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-xs" htmlFor="h-adultos">Adultos</Label><CampoNumero id="h-adultos" min={1} max={16} value={adultos} onChange={setAdultos} /></div>
          <div><Label className="text-xs" htmlFor="h-quartos">Quartos</Label><CampoNumero id="h-quartos" min={1} max={8} value={quartos} onChange={setQuartos} /></div>
        </div>
        <CriancasIdades id="h-criancas" idades={idades} onChange={setIdades} momento="no check-in" />
      </div>

      {estadiaLonga && (
        <p className="rounded bg-amber-50 p-2 text-[11px] text-amber-900">Estadias de mais de 30 noites não têm preço automático (as lojas só consultam até 30). Para monitorar, divida em períodos de até 30 noites.</p>
      )}
      <Button className="w-full text-base font-bold" size="lg" disabled={buscando || !podeBuscar} onClick={buscar}>
        <Search className="mr-2 h-5 w-5" /> {buscando ? "Buscando…" : "BUSCAR AGORA"}
      </Button>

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

      <Secao titulo="Salvar alerta" aberta={false}>
        <SalvarAlerta
          alvo={{ valor: alvo, setValor: setAlvo, tipo: alvoTipo, setTipo: (v) => setAlvoTipo(v as "diaria" | "total"),
            opcoesTipo: [{ id: "diaria", nome: "Por diária" }, { id: "total", nome: "Total da estadia" }],
            dica: alvoTipo === "total" ? "Compara com o total da estadia." : "Compara com o valor de cada noite." }}
          canal={{ valor: canal, setValor: setCanal }}
          viagem={{ opcoes: viagens, sel: viagemSel, setSel: setViagemSel, nova: novaViagem, setNova: setNovaViagem }}
          frequencia={{ valor: freq, setValor: (v) => setFreq(v as "6h" | "12h" | "24h") }}
          monitorAte={{ valor: monitorAte, setValor: setMonitorAte, min: hoje, dica: "Depois dessa data o alerta é pausado sozinho." }}
          rodape="O alerta usa as datas e os hóspedes da busca acima."
          botao={{ texto: "Salvar alerta", salvando: salvandoAlerta, disabled: !podeBuscar, onClick: salvarAlerta }}
        />
      </Secao>
    </Secao>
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

function ComoFunciona() {
  const itens: [string, string][] = [
    ["Cadastre o hotel (aba Meus hotéis)", "Digite o nome, a cidade ou o bairro, ou cole o link do hotel na Booking/TripAdvisor. Também dá para tocar no mapa (raio de 300 m a 2 km)."],
    ["Site oficial verificado", "O robô procura o site do próprio hotel e confere sinais (nome no site, domínio do OpenStreetMap, motor de reservas, Registro.br). Você pode corrigir o site a qualquer momento."],
    ["Fontes de preço", "1º o site oficial (link de reserva com suas datas e promoções publicadas); 2º preços por noite de agências via Xotelo, se você informar o link do hotel no TripAdvisor; 3º links de busca no Google Hotels, Booking, Decolar e Trivago (preço não confirmado)."],
    ["Avisos", "Quando o preço atinge o alvo, cai 10% ou surge promoção nova, você recebe e-mail ou WhatsApp (no máximo 1 aviso por dia por alerta)."],
    ["Limites", "O robô lê no máximo 4 páginas por hotel por dia e respeita o robots.txt. Sites que bloqueiam leitura ficam só com o link. Pensão, estacionamento e cancelamento aparecem como “não informado pela fonte” — confira no site."],
  ];
  return (
    <Secao titulo="Como funciona — Hotéis" aberta={false}>
      {itens.map(([t, d], i) => (
        <div key={t} className="flex gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</div>
          <div><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted-foreground">{d}</p></div>
        </div>
      ))}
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [ativoId, setAtivoId] = useState<string | null>(null);
  // Nova estrutura (igual nas 3 seções): Ofertas · Novo alerta · Meus alertas. "Meus hotéis" (cadastro) não é
  // mais aba: abre pelo botão "Meus hotéis (N)" dentro de Novo alerta e tem "Voltar".
  const [aba, setAba] = useState<AbaHotel>(() => {
    try { const v = sessionStorage.getItem("hoteis-aba") as AbaHotel | null; return v && ABAS_HOTEL.includes(v) ? v : "ofertas"; } catch { return "ofertas"; }
  });
  const irPara = (v: AbaHotel) => { setAba(v); try { sessionStorage.setItem("hoteis-aba", v); } catch { /* ignora */ } };
  const { data: dadosAlertas } = useHotelAlerts();
  const alertasHotel = dadosAlertas?.alerts ?? [];
  const contOfertas = contarOfertasHotel(alertasHotel, dadosAlertas?.hist ?? []);
  const diarias = ofertasDeHotel(alertasHotel.filter((a) => a.status === "active"), dadosAlertas?.hist ?? []).map((o) => o.diaria).filter((v) => Number.isFinite(v));
  const menorDiaria = diarias.length ? Math.min(...diarias) : null;
  const atingidosHotel = new Set(ofertasDeHotel(alertasHotel.filter((a) => a.status === "active" && !encerrado(a.monitor_until)), dadosAlertas?.hist ?? [])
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
    setAtivoId(data.id);
    toast.success(`${h.name} cadastrado.`, { action: { label: "Buscar preços", onClick: () => irPara("buscar") } });
    await recarregarHoteis();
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
    setAtivoId(data.id);
    toast.success(`${h.name} cadastrado.`, { action: { label: "Buscar preços", onClick: () => irPara("buscar") } });
    await recarregarHoteis();
  };

  const salvarPorLink = async (h: HotelDoLink) => {
    if (!user) return setAuthOpen(true);
    let q = db.from("hotels").select("id");
    q = h.tripadvisor_key ? q.eq("tripadvisor_key", h.tripadvisor_key) : h.booking_url ? q.eq("booking_url", h.booking_url) : q.ilike("name", semCuringa(h.nome));
    const { data: existente } = await q.limit(1).maybeSingle();
    if (existente) {
      setAtivoId(existente.id);
      toast.info("Esse hotel já está cadastrado em Meus hotéis.");
      return;
    }
    const c = (await coordenadasDoLugar([h.nome, h.cidade].filter(Boolean).join(" "))) ?? (h.cidade ? await coordenadasDoLugar(h.cidade) : null);
    const { data, error } = await db.from("hotels").insert({
      user_id: user.id, name: h.nome, address: null, city: h.cidade, country: h.pais, lat: c?.lat ?? null, lon: c?.lon ?? null,
      osm_id: null, osm_type: null, official_url: null, official_source: null, booking_url: h.booking_url, tripadvisor_key: h.tripadvisor_key,
    }).select("id").single();
    if (error) return toast.error("Não foi possível adicionar. Tente novamente.");
    setAtivoId(data.id);
    toast.success(`${h.nome} cadastrado.`, { action: { label: "Buscar preços", onClick: () => irPara("buscar") } });
    await recarregarHoteis();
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
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </>
  );

  if (!visivel) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />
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
      <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />
      <main className="mx-auto w-full max-w-3xl flex-1 min-w-0 space-y-3 px-3 sm:px-4 pb-8">
        <div className="pt-1">
          <HeroSecao cor="hoteis" Icone={BedDouble} titulo="Hotéis" subtitulo="Escolha o hotel, compare preços de várias lojas e receba aviso quando a diária baixar."
            numeros={[
              { valor: user ? hoteis.length : "—", rotulo: "hotéis salvos" },
              { valor: user ? alertasHotel.filter((a) => a.status === "active").length : "—", rotulo: "alertas ativos" },
              { valor: menorDiaria != null ? brl(menorDiaria) : "—", rotulo: "menor diária" },
            ]} />
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : !user ? (
          <div className="rounded-lg border p-4 text-sm space-y-2">
            <p>Entre na sua conta para usar os alertas de hotel.</p>
            <Button size="sm" onClick={() => setAuthOpen(true)}>Entrar</Button>
          </div>
        ) : (
          <>
            <AbasSecao<AbaHotel> rotulo="Seções de hotéis" ativa={aba === "cadastro" ? "buscar" : aba} onChange={irPara} abas={[
              { id: "ofertas", nome: "Ofertas", Icone: Tag, selo: contOfertas.total + salvas.length, seloDestaque: contOfertas.abaixoDoAlvo, corSelo: "bg-emerald-600" },
              { id: "buscar", nome: "Novo alerta", Icone: Plus },
              { id: "alertas", nome: "Meus alertas", Icone: Bell, selo: alertasHotel.length, seloDestaque: atingidosHotel, corSelo: "bg-blue-600" },
            ]} />
            {aba === "buscar" && <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Escolha um hotel já cadastrado ou cadastre outro em Meus hotéis.</p>
              <Button size="sm" variant="outline" className="h-9 border-amber-300 text-amber-800" onClick={() => irPara("cadastro")}>
                <Hotel className="mr-1 h-4 w-4" aria-hidden />Meus hotéis ({hoteis.length})<ChevronRight className="ml-0.5 h-4 w-4" aria-hidden />
              </Button>
            </div>
            <EscolherCadastrado hoteis={hoteis} ativoId={ativo?.id ?? null} onEscolher={setAtivoId} onCadastrar={() => irPara("cadastro")} />
            {ativo ? (
              <BuscarPrecos key={ativo.id} hotel={ativo} userId={user.id} viagens={viagens} onSalvou={aposSalvar} />
            ) : (
              !!hoteis.length && <p className="text-center text-xs text-muted-foreground">Escolha um hotel acima para buscar preços.</p>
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
            <EscolherHotel onSalvar={salvarHotel} onSalvarManual={salvarManual} onSalvarLink={salvarPorLink} />

            <Secao titulo={`Meus hotéis (${hoteis.length})`}>
              {!hoteis.length ? (
                <p className="text-sm text-muted-foreground">Nenhum hotel selecionado ainda.</p>
              ) : (
                <ul className="space-y-2">
                  {hoteis.map((h) => (
                    <CardHotel
                      key={h.id + (h.official_status || "") + (h.official_url || "")}
                      hotel={h}
                      ativo={h.id === ativoId}
                      onAtivar={() => setAtivoId(h.id)}
                      onAtualizar={recarregarHoteis}
                      onRemover={() => removerHotel(h.id)}
                      onBuscar={() => { setAtivoId(h.id); irPara("buscar"); }}
                    />
                  ))}
                </ul>
              )}
            </Secao>
            </>}
            {aba === "alertas" && <HotelAlertsPanel onEditarSite={editarSite} />}
            {aba === "ofertas" && <>
              <HotelBestOffers onBuscar={() => irPara("buscar")} />
              <OfertasSalvas itens={salvas} onRemover={removerOferta} />
            </>}
          </>
        )}
        {(!user || aba === "buscar" || aba === "cadastro") && <ComoFunciona />}
      </main>
      <footer className="border-t border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
        Mapa e dados de hotéis © OpenStreetMap. Preços de referência; confirme o valor final no site do hotel.
        <div className="mt-2"><BotaoAtualizarVersao compacto /></div>
      </footer>
      {dialogs}
    </div>
  );
}
