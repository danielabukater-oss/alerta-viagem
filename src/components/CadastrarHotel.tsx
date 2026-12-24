// Cadastro de hotel (Daniel, 23/12/2026): um campo só, para o nome ou o link; os hotéis vêm do TripAdvisor/Google (SerpApi,
// no servidor) e do mapa gratuito, e a pessoa toca em Cadastrar no hotel certo.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ClipboardPaste, ExternalLink, LocateFixed, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import HotelMap from "@/components/HotelMap";
import { supabase } from "@/integrations/supabase/client";
import { semelhancaNome } from "@/lib/linksAuto";
import {
  ESTADOS_BR, PAISES, RAIOS, buscarComFiltros, buscarHoteisNoRaio, coordenadasDoLugar, formatarDistancia, interpretarLink, linksBuscaExterna, localizarHotelDoLink,
  nomeDoTexto, notaNoLugar, problemaLink, semAcento, semelhanca, type FiltrosHotel, type HotelDoLink, type OsmHotel, type ResultadoBusca,
} from "@/lib/hotelSearch";

const ROTULO_TIPO_HOSPEDAGEM: Record<string, string> = {
  hotel: "hotel", guest_house: "pousada", hostel: "hostel", motel: "motel", apartment: "apartamento", chalet: "chalé", resort: "resort",
};
const chaveOsm = (h: { osm_type: string | null; osm_id: number | null }) => `${h.osm_type}/${h.osm_id}`;

export interface HotelSalvo { id: string; name: string; city: string | null; booking_url?: string | null; tripadvisor_key: string | null }
/** Link já confirmado: com o ponto do mapa (se achou) ou o hotel já cadastrado ao qual ele deve ser ligado. */
export type LinkConfirmado = HotelDoLink & { osm?: OsmHotel | null; juntarA?: string; endereco?: string | null };

/** Campo de link com botão "Colar" (lê a área de transferência com um toque). */
export function CampoLink({ id, rotulo, valor, onChange, placeholder, modo = "url" }: { modo?: "url" | "text"; id: string; rotulo: string; valor: string; onChange: (v: string) => void; placeholder: string }) {
  const colar = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (t) return onChange(t);
      toast.info("Nada copiado ainda. Copie o link do hotel primeiro.");
    } catch {
      document.getElementById(id)?.focus();
      toast.info("Segure o dedo no campo e escolha Colar.");
    }
  };
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{rotulo}</Label>
      <div className="flex gap-2">
        <Input id={id} type="text" inputMode={modo} autoComplete="off" autoCapitalize={modo === "url" ? "none" : "words"} className="min-w-0 flex-1" placeholder={placeholder} value={valor} onChange={(e) => onChange(e.target.value)} />
        <Button type="button" className="h-11 shrink-0" onClick={() => void colar()}><ClipboardPaste className="mr-1 h-4 w-4" aria-hidden />Colar</Button>
      </div>
    </div>
  );
}

interface Achado { nome: string; endereco: string | null; cidade: string | null; pais: string | null; osm: OsmHotel | null; ta: string | null }
interface HotelPeloNome { nome: string; endereco: string | null; cidade: string | null; ta: string | null; certo: boolean }
interface RespostaNome { hoteis: HotelPeloNome[]; entendido: { nome: string; cidade: string | null } | null }
/** Servidor: a IA corrige a escrita e separa a cidade; TripAdvisor/Google acham o hotel. Falha = lista vazia. */
export const buscarHotelPeloNome = async (q: string): Promise<RespostaNome> => {
  const { data } = await supabase.functions.invoke("verify-hotel-site", { body: { buscar_hotel: q } });
  return { hoteis: data?.hoteis ?? [], entendido: data?.entendido ?? null };
};
const espera = <T,>(p: Promise<T>, ms: number, padrao: T) => Promise.race([p.catch(() => padrao), new Promise<T>((r) => setTimeout(() => r(padrao), ms))]);

/** Um campo só (Daniel, 23/12/2026: "está muito difícil"): nome OU link; o site lista os hotéis e cada um tem o botão Cadastrar. */
function CampoUnico({ texto, setTexto, hoteis, onSalvarLink }: { texto: string; setTexto: (v: string) => void; hoteis: HotelSalvo[]; onSalvarLink: (h: LinkConfirmado) => Promise<unknown> }) {
  const link = interpretarLink(texto);
  const problema = problemaLink(texto);
  const nomeDoLink = link ? (link.fonte === "Booking.com" ? nomeDoTexto(texto) : "") || link.nome : "";
  const chaveLink = link ? link.curto ?? link.booking_url ?? link.tripadvisor_key ?? link.nome : "";
  const faltaNome = !!link && !nomeDoLink;
  const [nome, setNome] = useState("");
  const [busca, setBusca] = useState<{ termo: string; itens: Achado[]; cidade: string | null; certo: boolean } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const pedido = useRef(0);

  const buscar = useCallback(async (termo: string, l: HotelDoLink | null) => {
    if (termo.trim().length < 3) return void toast.error("Escreva o nome do hotel.");
    const meu = ++pedido.current;
    setBuscando(true); setBusca(null);
    const consulta = l?.cidade && !semAcento(termo).includes(semAcento(l.cidade)) ? `${termo} ${l.cidade}` : termo;
    const g = await espera(buscarHotelPeloNome(consulta), 45000, { hoteis: [], entendido: null });
    const nome = g.entendido?.nome ?? termo.trim();
    let cidade = g.entendido?.cidade ?? l?.cidade ?? null, certo = g.hoteis.some((h) => h.certo);
    let itens: Achado[] = g.hoteis.map((h) => ({ ...h, pais: null, osm: null }));
    if (!certo) {
      // Último recurso: o mapa gratuito, só na mesma cidade.
      const m = await espera(localizarHotelDoLink(nome, cidade, l?.pais ?? null), 12000, { parecidos: [], daCidade: [], cidade: null });
      cidade = cidade ?? m.cidade;
      const bons = m.parecidos.filter((h) => notaNoLugar(nome, h.name, h.city) >= 0.75).map((h) => ({ nome: h.name, endereco: h.address, cidade: h.city, pais: h.country, osm: h, ta: null }));
      if (bons.length) { itens = bons; certo = true; }
    }
    if (meu !== pedido.current) return;
    setBusca({ termo: nome, cidade, itens, certo });
    setBuscando(false);
  }, []);

  // Link com o nome dentro: procura sozinho. Link sem nome: a Booking não conta ao site qual é o hotel, a pessoa escreve.
  useEffect(() => {
    pedido.current++; setBusca(null); setBuscando(false); setNome("");
    if (link && nomeDoLink) void buscar(nomeDoLink, link);
  }, [chaveLink, nomeDoLink]); // eslint-disable-line react-hooks/exhaustive-deps -- só quando o link muda

  const salvar = async (x: { nome: string; cidade: string | null; pais?: string | null; endereco?: string | null; osm?: OsmHotel | null; ta?: string | null }, juntarA?: string) => {
    if (salvando) return;
    setSalvando(true);
    const base: HotelDoLink = link ?? { fonte: "Booking.com", nome: "", cidade: null, pais: null, booking_url: null, tripadvisor_key: null };
    try {
      await onSalvarLink({ ...base, booking_url: base.booking_url ?? base.curto ?? null, tripadvisor_key: base.tripadvisor_key ?? x.ta ?? null, nome: x.nome, cidade: x.cidade, pais: base.pais ?? x.pais ?? null, endereco: x.endereco ?? null, osm: x.osm ?? null, juntarA });
      setTexto(""); setNome(""); setBusca(null);
    } finally { setSalvando(false); }
  };
  // Hotel já cadastrado com esse nome e ainda sem este link: oferece ligar em vez de cadastrar de novo.
  const falta = (h: HotelSalvo) => !!link && (link.tripadvisor_key ? !h.tripadvisor_key : !!(link.booking_url || link.curto) && !h.booking_url);
  const jaTenho = busca ? hoteis.find((h) => falta(h) && semelhancaNome(h.name, busca.termo, h.city) >= 0.8) : undefined;
  const mudarTexto = (v: string) => { setTexto(v); if (!interpretarLink(v)) { pedido.current++; setBusca(null); setBuscando(false); } };
  const enter = (f: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); f(); } };
  const pelaCaixa = () => void buscar(texto, null), peloNome = () => void buscar(nome, link);

  return (
    <div className="space-y-3">
      <div onKeyDown={link ? undefined : enter(pelaCaixa)}>
        <CampoLink id="h-link" modo="text" rotulo="Nome do hotel e cidade (ou link)" valor={texto} onChange={mudarTexto} placeholder="Ex.: Cassino Poços de Caldas" />
      </div>
      {problema && <p className="rounded-[10px] bg-amber-100 p-2.5 text-sm text-amber-950" role="alert">{problema}</p>}
      {!link && !problema && <Button type="button" className="w-full" disabled={buscando || texto.trim().length < 3} onClick={pelaCaixa}><Search className="mr-2 h-4 w-4" aria-hidden />Buscar hotel</Button>}

      {faltaNome && (
        <div className="space-y-2 rounded-[10px] bg-muted p-3" onKeyDown={enter(peloNome)}>
          <p className="text-sm">Esse link curto da Booking <b>não mostra qual é o hotel</b>. Ele já ficou guardado; agora diga o hotel:</p>
          <Label htmlFor="hl-nome">Nome do hotel e cidade</Label>
          <Input id="hl-nome" autoFocus placeholder="Ex.: Cassino Poços de Caldas" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Button type="button" className="w-full" disabled={buscando || nome.trim().length < 3} onClick={peloNome}><Search className="mr-2 h-4 w-4" aria-hidden />Buscar hotel</Button>
          {link?.curto && <a className="inline-flex min-h-9 items-center text-sm font-semibold text-primary underline" href={link.curto} target="_blank" rel="noreferrer">Não lembro o nome: ver na Booking</a>}
        </div>
      )}

      <div aria-live="polite" className="space-y-2">
        {buscando && <p className="text-sm text-muted-foreground">Conferindo o nome e procurando o hotel…</p>}
        {jaTenho && busca && <Button type="button" className="h-auto min-h-11 w-full whitespace-normal py-2.5" disabled={salvando} onClick={() => void salvar({ nome: jaTenho.name, cidade: jaTenho.city }, jaTenho.id)}>Ligar este link a “{jaTenho.name}”, já cadastrado</Button>}
        {busca && !!busca.itens.length && <p className="text-sm">{busca.certo ? <b>{busca.itens.length === 1 ? "É este?" : "Qual destes?"}</b> : <>Não achei <b>{busca.termo}</b>{busca.cidade ? ` em ${busca.cidade}` : ""}. É algum destes?</>}</p>}
        {busca && !!busca.itens.length && (
          <ul className="space-y-1.5">
            {busca.itens.map((x) => (
              <li key={`${x.nome}|${x.endereco}`} className="flex items-center gap-2 rounded-[10px] border bg-card p-2.5 text-sm">
                <span className="min-w-0 flex-1"><span className="block font-semibold">{x.nome}</span>{(x.endereco || x.cidade) && <span className="block text-xs text-muted-foreground">{x.endereco ?? x.cidade}</span>}</span>
                <Button type="button" size="sm" className="h-11 shrink-0" disabled={salvando} aria-label={`Cadastrar ${x.nome}`} onClick={() => void salvar(x)}>Cadastrar</Button>
              </li>
            ))}
          </ul>
        )}
        {busca && !busca.itens.length && <p className="text-sm text-muted-foreground">Não achei <b>{busca.termo}</b>{busca.cidade ? ` em ${busca.cidade}` : ""}. Confira o nome e a cidade, ou cadastre assim mesmo.</p>}
        {busca && <Button type="button" variant={busca.itens.length ? "outline" : "default"} className="h-auto min-h-11 w-full whitespace-normal py-2.5" disabled={salvando} onClick={() => void salvar({ nome: busca.termo, cidade: busca.cidade })}>{busca.itens.length ? "Nenhum destes: cadastrar" : "Cadastrar"} “{busca.termo}{busca.cidade ? `, ${busca.cidade}` : ""}”</Button>}
      </div>
    </div>
  );
}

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

// ---------------- Escolha do hotel ----------------

const FILTROS_VAZIOS: FiltrosHotel = { nome: "", pais: "Brasil", estado: "", cidade: "", praia: "" };

/** Campo único (nome ou link) como caminho principal; lista da cidade e mapa ficam atrás de dois links. */
export default function CadastrarHotel({ hoteis, textoInicial = "", onSalvar, onSalvarManual, onSalvarLink }: {
  hoteis: HotelSalvo[]; textoInicial?: string; onSalvar: (h: OsmHotel) => Promise<unknown>; onSalvarManual: (h: HotelManual) => Promise<unknown>; onSalvarLink: (h: LinkConfirmado) => Promise<unknown>;
}) {
  const [modo, setModo] = useState<"link" | "nome" | "mapa">("link");
  const [textoLink, setTextoLink] = useState(textoInicial);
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
  const brasil = semAcento(f.pais) === "brasil";

  const buscar = async (fator = 1) => {
    if (interpretarLink(f.nome)) { setTextoLink(f.nome); set("nome", ""); return setModo("link"); }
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
      <li className={`flex items-start gap-2 rounded-md border p-2 text-sm ${parecido ? "border-green-600 bg-green-50" : "bg-background"}`}>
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
    <section className="space-y-3 rounded-[14px] border bg-card p-3.5 shadow-sm" aria-labelledby="cadastrar-hotel">
      <h3 id="cadastrar-hotel" className="text-[15px] font-bold">Cadastrar hotel</h3>
      {modo !== "link" && <button type="button" className="inline-flex min-h-9 items-center text-sm font-semibold text-primary underline" onClick={() => setModo("link")}>Voltar para a busca simples</button>}

      {modo === "link" ? (
        <>
          <CampoUnico texto={textoLink} setTexto={setTextoLink} hoteis={hoteis} onSalvarLink={onSalvarLink} />
          <div className="flex flex-wrap gap-x-4 border-t pt-1.5">
            <button type="button" className="min-h-9 text-sm font-semibold text-primary underline" onClick={() => setModo("nome")}>Ver hotéis de uma cidade</button>
            <button type="button" className="min-h-9 text-sm font-semibold text-primary underline" onClick={() => setModo("mapa")}>Escolher no mapa</button>
          </div>
        </>
      ) : modo === "nome" ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void buscar(1); }}>
          <div className="space-y-1">
            <Label htmlFor="h-nome">Nome do hotel</Label>
            <Input id="h-nome" placeholder="Ex.: Canto da Riviera" value={f.nome} onChange={(e) => set("nome", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="h-cidade">Cidade</Label>
            <Input id="h-cidade" placeholder="Ex.: Bertioga" value={f.cidade} onChange={(e) => set("cidade", e.target.value)} />
          </div>
          <details className="rounded-[10px] border px-3" open={!!f.estado || !!f.praia || !brasil}>
            <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold text-primary">Praia, estado e país</summary>
            <div className="grid grid-cols-2 gap-2 pb-3">
              <div className="col-span-2 space-y-1">
                <Label htmlFor="h-praia" className="text-xs">Praia ou bairro</Label>
                <Input id="h-praia" placeholder="Ex.: Riviera de São Lourenço" value={f.praia} onChange={(e) => set("praia", e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="h-estado" className="text-xs">Estado</Label>
                {brasil ? (
                  <select id="h-estado" className="h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm" value={f.estado} onChange={(e) => set("estado", e.target.value)}>
                    <option value="">Todos</option>
                    {ESTADOS_BR.map((e) => <option key={e.uf} value={e.nome}>{e.uf} — {e.nome}</option>)}
                  </select>
                ) : (
                  <Input id="h-estado" placeholder="opcional" value={f.estado} onChange={(e) => set("estado", e.target.value)} />
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="h-pais" className="text-xs">País</Label>
                <Input id="h-pais" list="h-paises" value={f.pais} onChange={(e) => set("pais", e.target.value)} />
                <datalist id="h-paises">{PAISES.map((p) => <option key={p.codigo} value={p.nome} />)}</datalist>
              </div>
            </div>
          </details>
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
                    <Input aria-label="Filtrar a lista pelo nome" placeholder="Filtrar a lista pelo nome" value={filtroNome} onChange={(e) => setFiltroNome(e.target.value)} />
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
                  <p className="text-muted-foreground">O mapa gratuito não tem todos os hotéis. Abra o hotel na Booking, copie o link e volte aqui: com o link funciona para qualquer hotel.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" asChild><a href={externos[0].url} target="_blank" rel="noreferrer">Procurar na Booking <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden /></a></Button>
                    <Button type="button" size="sm" onClick={() => setModo("link")}>Colar o link</Button>
                  </div>
                  {manual === "nome" ? (
                    <AdicionarManual nomeInicial={f.nome} ponto={null} onSalvar={onSalvarManual} onFechar={() => setManual(null)} />
                  ) : (
                    <button type="button" className="text-primary underline" onClick={() => setManual("nome")}>Ou adicionar manualmente</button>
                  )}
                </div>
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
    </section>
  );
}

