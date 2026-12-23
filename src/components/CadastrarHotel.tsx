// Cadastro de hotel (Daniel, 23/12/2026): o link da Booking é o caminho principal. Ao colar, o site tira o nome do link,
// localiza o hotel no mapa gratuito e a pessoa só confirma. Nome e Mapa ficam como alternativas.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ClipboardPaste, ExternalLink, LocateFixed, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import HotelMap from "@/components/HotelMap";
import { Segmentado } from "@/components/PriceVisuals";
import { supabase } from "@/integrations/supabase/client";
import { linkNoNavegador, tipoAparelho } from "@/lib/app";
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
export type LinkConfirmado = HotelDoLink & { osm?: OsmHotel | null; juntarA?: string };

/** Campo de link com botão "Colar" (lê a área de transferência com um toque). */
export function CampoLink({ id, rotulo, valor, onChange, placeholder }: { id: string; rotulo: string; valor: string; onChange: (v: string) => void; placeholder: string }) {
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
        <Input id={id} type="text" inputMode="url" autoComplete="off" autoCapitalize="none" className="min-w-0 flex-1" placeholder={placeholder} value={valor} onChange={(e) => onChange(e.target.value)} />
        <Button type="button" className="h-11 shrink-0" onClick={() => void colar()}><ClipboardPaste className="mr-1 h-4 w-4" aria-hidden />Colar</Button>
      </div>
    </div>
  );
}

function PorLink({ texto, setTexto, hoteis, onSalvarLink, onProcurarNome }: {
  texto: string; setTexto: (v: string) => void; hoteis: HotelSalvo[]; onSalvarLink: (h: LinkConfirmado) => Promise<unknown>; onProcurarNome: (nome: string, cidade: string) => void;
}) {
  const link = interpretarLink(texto);
  const problema = problemaLink(texto);
  return (
    <div className="space-y-3">
      <CampoLink id="h-link" rotulo="Link do hotel na Booking" valor={texto} onChange={setTexto} placeholder="booking.com/hotel/…" />
      {problema && <p className="rounded-[10px] bg-amber-100 p-2.5 text-sm text-amber-950" role="alert">{problema}</p>}
      {link ? (
        <ConfirmarLink key={link.curto ?? link.booking_url ?? link.tripadvisor_key ?? link.nome} link={link} nomeNoTexto={link.fonte === "Booking.com" ? nomeDoTexto(texto) : ""} hoteis={hoteis} onProcurarNome={onProcurarNome}
          onSalvar={async (h) => { await onSalvarLink(h); setTexto(""); }} />
      ) : (
        <div className="space-y-2 rounded-[10px] bg-suave p-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Abra o hotel na Booking, no app ou no site.</li>
            <li>Toque em <b>Compartilhar</b> e em <b>Copiar</b>.</li>
            <li>Volte aqui e toque em <b>Colar</b>.</li>
          </ol>
          <Button type="button" size="sm" variant="outline" asChild><a href="https://www.booking.com/index.pt-br.html" target="_blank" rel="noreferrer">Abrir a Booking <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden /></a></Button>
          <p className="text-xs text-muted-foreground">Também aceita link do TripAdvisor.</p>
        </div>
      )}
    </div>
  );
}

/** Link reconhecido: localiza no mapa, sugere o hotel e pede só a confirmação. Não é <form> de propósito. */
function ConfirmarLink({ link, nomeNoTexto, hoteis, onSalvar, onProcurarNome }: { link: HotelDoLink; nomeNoTexto: string; hoteis: HotelSalvo[]; onSalvar: (h: LinkConfirmado) => Promise<unknown>; onProcurarNome: (nome: string, cidade: string) => void }) {
  const [real, setReal] = useState<HotelDoLink>(link);
  const [nome, setNome] = useState(nomeNoTexto || link.nome);
  const [cidade, setCidade] = useState(link.cidade ?? "");
  const [achados, setAchados] = useState<OsmHotel[] | null>(null);
  const [daCidade, setDaCidade] = useState<OsmHotel[]>([]);
  const [lugar, setLugar] = useState<{ nome: string; sem: boolean } | null>(null);
  const [filtroCidade, setFiltroCidade] = useState("");
  const [escolhido, setEscolhido] = useState<OsmHotel | null>(null);
  const [estado, setEstado] = useState<"abrindo" | "procurando" | "pronto">(link.curto ? "abrindo" : "procurando");
  const [salvando, setSalvando] = useState(false);
  const pedido = useRef(0);

  const escolher = (h: OsmHotel | null) => { setEscolhido(h); if (h) { setNome(h.name); if (h.city) setCidade(h.city); } };
  const localizar = useCallback(async (n: string, c: string, pais: string | null) => {
    const meu = ++pedido.current;
    setEstado("procurando");
    const r = await localizarHotelDoLink(n, c || null, pais).catch(() => ({ parecidos: [], daCidade: [], cidade: null, semCidade: false }));
    if (meu !== pedido.current) return;
    const l = r.parecidos;
    setAchados(l); setDaCidade(r.daCidade); setFiltroCidade("");
    setLugar(r.cidade ? { nome: r.cidade, sem: !!r.semCidade } : null);
    if (!c && r.cidade) setCidade(r.cidade);
    // Só marca sozinho quando o nome bate mesmo; no resto a pessoa escolhe.
    const certo = l[0] && notaNoLugar(n, l[0].name, r.cidade) >= 0.85 ? l[0] : null;
    setEscolhido(certo);
    if (certo) { setNome(certo.name); if (certo.city) setCidade(certo.city); }
    setEstado("pronto");
  }, []);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      let l = link;
      if (link.curto) {
        // Link do botão Compartilhar: o servidor tenta seguir o redirecionamento. Em 23/12/2026 a Booking barra servidores
        // (202, verificação anti-robô), então o caminho normal é a pessoa dizer o nome; o link curto é guardado como está.
        const { data } = await supabase.functions.invoke("verify-hotel-site", { body: { link_curto: link.curto } }).catch(() => ({ data: null }));
        if (!vivo) return;
        const completo = data?.url ? interpretarLink(String(data.url)) : null;
        if (!completo) return nomeNoTexto ? localizar(nomeNoTexto, "", null) : setEstado("pronto");
        l = completo; setReal(completo); setNome(nomeNoTexto || completo.nome);
      }
      if (!vivo) return;
      if (nomeNoTexto || l.nome) await localizar(nomeNoTexto || l.nome, l.cidade ?? "", l.pais); else setEstado("pronto");
    })();
    return () => { vivo = false; pedido.current++; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- a key do componente muda com o link

  // Já existe um hotel com esse nome sem este tipo de link? Oferece ligar em vez de cadastrar de novo.
  const falta = (h: HotelSalvo) => (real.tripadvisor_key ? !h.tripadvisor_key : !h.booking_url);
  const jaTenho = nome.trim() ? hoteis.find((h) => falta(h) && semelhancaNome(h.name, nome, h.city) >= 0.8) : undefined;
  const salvar = async (juntarA?: string) => {
    if (salvando) return;
    if (nome.trim().length < 2) return toast.error("Escreva o nome do hotel.");
    setSalvando(true);
    try { await onSalvar({ ...real, booking_url: real.booking_url ?? real.curto ?? null, nome: nome.trim(), cidade: cidade.trim() || null, osm: escolhido, juntarA }); } finally { setSalvando(false); }
  };
  // Link curto sem o nome: primeiro a pessoa diz qual é o hotel; depois segue igual aos outros.
  const semHotel = !!real.curto && estado === "pronto" && achados === null;
  const aparelho = tipoAparelho();
  const continuar = () => (nome.trim().length < 3 ? void toast.error("Escreva o nome do hotel.") : cidade.trim().length < 3 ? void toast.error("Escreva a cidade: a busca é feita só nela.") : void localizar(nome.trim(), cidade.trim(), null));

  return (
    <div className="space-y-3 rounded-[10px] border-2 border-primary p-3" aria-live="polite">
      {estado === "abrindo" ? <p className="text-sm font-semibold">Abrindo o link da Booking…</p>
        : semHotel ? (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-1.5 font-bold text-green-800"><Check className="h-4 w-4" aria-hidden />Link da Booking guardado</p>
            <p><b>Qual é o hotel?</b> Esse link do botão Compartilhar não mostra o nome para o site. Escreva o nome como aparece na Booking.</p>
            <Button type="button" size="sm" variant="outline" asChild><a href={real.curto} target="_blank" rel="noreferrer">Ver o nome na Booking <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden /></a></Button>
          </div>
        )
          : <p className="flex items-center gap-1.5 text-sm font-bold text-green-800"><Check className="h-4 w-4" aria-hidden />{nomeNoTexto ? "Hotel" : "Link"} da {real.fonte} reconhecido</p>}

      {estado === "procurando" && <p className="text-sm text-muted-foreground">Localizando o hotel no mapa…</p>}
      {estado === "pronto" && !!achados?.length && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold">É este hotel?</legend>
          {[...achados, null].map((h) => {
            const sel = h ? !!escolhido && chaveOsm(escolhido) === chaveOsm(h) : !escolhido;
            return (
              <label key={h ? chaveOsm(h) : "nenhum"} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2 text-sm ${sel ? "border-primary bg-suave" : "bg-card"}`}>
                <input type="radio" name="hotel-do-link" className="h-4 w-4 shrink-0 accent-current text-primary" checked={sel} onChange={() => escolher(h)} />
                <span className="min-w-0">{h ? <><span className="block font-semibold">{h.name}</span><span className="block text-xs text-muted-foreground">{[h.address ?? h.city, h.country].filter(Boolean).join(" · ")}</span></> : "Nenhum destes"}</span>
              </label>
            );
          })}
        </fieldset>
      )}
      {estado === "pronto" && !semHotel && !achados?.length && !!daCidade.length && (nomeNoTexto || link.nome) && <p className="text-sm text-muted-foreground">O mapa gratuito não tem este hotel em {lugar?.nome}, mas não tem problema: confira o nome e a cidade e toque em <b>Cadastrar hotel</b>.</p>}
      {estado === "pronto" && !semHotel && !!daCidade.length && (
        <details className="rounded-[10px] border px-3" open={!achados?.length && !nomeNoTexto && !link.nome}>
          <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold text-primary">{achados?.length ? `Não é nenhum destes? Ver os ${daCidade.length} de ${lugar?.nome}` : `Escolha na lista de ${lugar?.nome} (${daCidade.length})`}</summary>
          <div className="space-y-2 pb-3">
            {!achados?.length && <p className="text-sm text-muted-foreground">Nenhum tem “{nome.trim()}” no nome. Se o seu hotel estiver aqui, toque nele.</p>}
            {daCidade.length > 8 && <Input aria-label={`Filtrar hotéis de ${lugar?.nome}`} placeholder="Filtrar pelo nome" value={filtroCidade} onChange={(e) => setFiltroCidade(e.target.value)} />}
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {daCidade.filter((h) => semAcento(h.name).includes(semAcento(filtroCidade))).map((h) => {
                const sel = !!escolhido && chaveOsm(escolhido) === chaveOsm(h);
                return <li key={chaveOsm(h)}><button type="button" aria-pressed={sel} onClick={() => escolher(h)} className={`flex min-h-11 w-full items-center gap-2 rounded-[10px] border px-3 py-2 text-left text-sm ${sel ? "border-primary bg-suave font-semibold" : "bg-card"}`}>{sel && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}{h.name}</button></li>;
              })}
            </ul>
          </div>
        </details>
      )}
      {estado === "pronto" && !semHotel && !achados?.length && !daCidade.length && <p className="text-sm text-muted-foreground">{lugar?.sem ? `Não achei a cidade “${lugar.nome}”. Confira a escrita.` : cidade.trim() ? "Não achei no mapa gratuito, mas dá para cadastrar assim mesmo. Confira o nome e a cidade." : "Escreva a cidade e toque em Localizar para procurar só nela."}</p>}

      {estado !== "abrindo" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="hl-nome" className="text-xs">Nome</Label><Input id="hl-nome" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="hl-cidade" className="text-xs">Cidade</Label><Input id="hl-cidade" placeholder="Ex.: Bertioga" value={cidade} onChange={(e) => setCidade(e.target.value)} /></div>
        </div>
      )}
      {estado === "pronto" && !semHotel && !escolhido && nome.trim().length > 2 && <button type="button" className="min-h-9 text-sm font-semibold text-primary underline" onClick={() => void localizar(nome, cidade, real.pais)}>Localizar com este nome e cidade</button>}

      {jaTenho && <Button type="button" className="h-auto min-h-11 w-full whitespace-normal py-2.5" disabled={salvando} onClick={() => void salvar(jaTenho.id)}>Ligar este link a “{jaTenho.name}”, já cadastrado</Button>}
      {semHotel ? <Button type="button" className="w-full" onClick={continuar}>Continuar</Button>
        : <Button type="button" className="w-full" variant={jaTenho ? "outline" : "default"} disabled={salvando || estado !== "pronto"} onClick={() => void salvar()}>{salvando ? "Cadastrando…" : jaTenho ? "Cadastrar como outro hotel" : "Cadastrar hotel"}</Button>}
      {semHotel && (
        <details className="rounded-[10px] border px-3 text-sm">
          <summary className="flex min-h-10 cursor-pointer items-center font-semibold text-primary">Prefiro colar o endereço completo</summary>
          <div className="space-y-2 pb-3">
            {aparelho === "iphone" ? (
              <p>No iPhone, tocar no link abre o app da Booking. Para abrir no navegador, <b>segure o dedo</b> neste link e escolha <b>Abrir no Safari</b> ou <b>Abrir em nova aba</b>: <a className="break-all font-semibold text-primary underline" href={real.curto} target="_blank" rel="noreferrer">{real.curto}</a></p>
            ) : (
              <Button type="button" size="sm" variant="outline" asChild><a href={linkNoNavegador(real.curto!)} target={aparelho === "android" ? undefined : "_blank"} rel="noreferrer">{aparelho === "android" ? "Abrir no Chrome" : "Abrir no navegador"} <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden /></a></Button>
            )}
            <p className="text-xs text-muted-foreground">{aparelho === "android" ? "Abre no Chrome mesmo com o app da Booking instalado. " : ""}Quando a página do hotel abrir, copie o endereço lá da barra (começa com booking.com/hotel) e cole aqui em cima.</p>
          </div>
        </details>
      )}
      {semHotel && <button type="button" className="min-h-9 text-sm font-semibold text-primary underline" onClick={() => onProcurarNome(nome, cidade)}>Procurar sem o link</button>}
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

/** Três caminhos, o mais fácil primeiro: Link (Booking/TripAdvisor) · Nome · Mapa. */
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
      <Segmentado rotulo="Como cadastrar" valor={modo} onChange={(v) => setModo(v as typeof modo)} opcoes={[{ id: "link", nome: "Link Booking" }, { id: "nome", nome: "Nome" }, { id: "mapa", nome: "Mapa" }]} />

      {modo === "link" ? (
        <PorLink texto={textoLink} setTexto={setTextoLink} hoteis={hoteis} onSalvarLink={onSalvarLink} onProcurarNome={(nome, cidade) => { setF((x) => ({ ...x, nome, cidade: cidade || x.cidade })); setModo("nome"); }} />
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

