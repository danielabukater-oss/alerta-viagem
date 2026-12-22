// Página /cruzeiros — fácil de ver preços e criar alertas.
// Abas: Buscar (destino flexível por regiões, período, noites, preço até) · Meus alertas (agrupados) · Ofertas · Temporada.
// Preços sempre com fonte, moeda, base ("a partir de, por pessoa em cabine dupla") e data. Nada é inventado.
import IdadePreco from "@/components/IdadePreco";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Anchor, Bell, Tag, CalendarDays, ChevronDown, ChevronUp, ExternalLink, FolderInput, FolderOpen, FolderPlus, Layers, List, MapPin, Pause, Pencil, Play, Plus, Search, Ship, SlidersHorizontal, Trash2, Ungroup, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import CampoNumero from "@/components/CampoNumero";
import CriancasIdades, { idadesOk } from "@/components/CriancasIdades";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import SiteHeader from "@/components/SiteHeader";
import HeroSecao from "@/components/HeroSecao";
import { converter, moedaExibida, paraBRL, useCambio } from "@/lib/cambio";
import { GraficoPreco, LinksCompra, resumoSerie } from "@/components/AlertaVisual";
import FiltrosOfertas, { aplicarFiltros, linhasFiltro, useFiltrosOfertas } from "@/components/FiltrosOfertas";
import CanalAviso from "@/components/CanalAviso";
import SalvarAlerta, { NOVA_VIAGEM as NOVA_VIAGEM_SA, SEM_VIAGEM as SEM_VIAGEM_SA, viagemEscolhida } from "@/components/SalvarAlerta";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import { supabase } from "@/integrations/supabase/client";
import { AbasSecao, ChaveAgrupar, gravarPreferencia, lerPreferencia, type ModoAgrupar } from "@/components/PriceVisuals";
import { useAuth } from "@/hooks/useAuth";
import { useLinksCruzeiros } from "@/lib/linksCruzeiros";
import {
  AGRUPAMENTOS,
  COR_REGIAO,
  COR_SITUACAO,
  COR_TIPO,
  FILTROS_PADRAO,
  FILTROS_RAPIDOS,
  PORTOS_BRASIL,
  REGIOES,
  ROTULO_PAPEL,
  ROTULO_TIPO,
  agruparPorViagem,
  agruparSaidas,
  compararAlvo,
  valorNaBase,
  rotuloUnidade,
  OPCOES_BASE_ALVO,
  rotuloBaseAlvo,
  filtrarPorPreco,
  filtrarSaidas,
  fmtData,
  fmtPreco,
  lerValor,
  linkCompraSaida,
  opcoesAgrupadas,
  type OpcaoCruzeiro,
  linksDaSaida,
  linksDeBusca,
  periodoSaida,
  melhorPreco,
  nomeMes,
  norm,
  ordenarPorPreco,
  resumoHistorico,
  situacaoAlerta,
  situacaoNavio,
  ultimoPreco,
  type Agrupamento,
  type FiltrosBusca,
  type LinkBusca,
  type Monitorado,
  type Navio,
  type Preco,
  type RegiaoId,
  type Saida,
} from "@/lib/cruzeiros";

// As tabelas de cruzeiros ainda não estão tipadas em src/integrations/supabase/types.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

// Ordena preços em reais (outras moedas convertidas pela PTAX); sem cotação, os de outra moeda vão para o fim.
const ordemReais = (p: Preco | null | undefined) => (p ? paraBRL(p.price, p.currency) ?? 1e12 + p.price : 2e12);
const SIMBOLO: Record<string, string> = { BRL: "R$", USD: "US$", EUR: "€" };
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const dataHora = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const fimDoMes = (aaaamm: string) => new Date(Date.UTC(Number(aaaamm.slice(0, 4)), Number(aaaamm.slice(5, 7)), 0)).toISOString().slice(0, 10);
const somaDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const NOITES = [
  { id: "todas", nome: "Qualquer", min: null, max: null },
  { id: "curto", nome: "1–3 noites", min: 1, max: 3 },
  { id: "medio", nome: "4–5", min: 4, max: 5 },
  { id: "semana", nome: "6–8", min: 6, max: 8 },
  { id: "longo", nome: "9+", min: 9, max: null },
] as const;

const SELO_SITUACAO_NAVIO = {
  a_caminho: { t: "A caminho", c: "bg-blue-100 text-blue-800" },
  no_brasil: { t: "No Brasil agora", c: "bg-green-100 text-green-800" },
  foi_embora: { t: "Já foi embora", c: "bg-slate-200 text-slate-700" },
  sem_data: { t: "Datas não confirmadas", c: "bg-amber-100 text-amber-800" },
} as const;

const SELO_LINK: Record<LinkBusca["tipo"], string> = { filtrado: "com seus filtros", pagina: "página de busca", google: "busca na web" };

// ---------------- Peças pequenas ----------------

function Segmentado<T extends string>({ opcoes, valor, onChange, rotulo }: { opcoes: { id: T; nome: string }[]; valor: T; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => onChange(o.id)}
          className={`rounded-md px-2.5 py-1 text-xs ${valor === o.id ? "bg-background font-semibold text-foreground shadow" : "text-muted-foreground"}`}>
          {o.nome}
        </button>
      ))}
    </div>
  );
}

/** Texto "R$ X unidade" do preço na unidade do alvo (sem noites para por dia: cai para por pessoa). */
function textoNaBase(preco: Preco, base: Monitorado["target_basis"], pax: number, cabines: number, noites?: number | null) {
  const v = valorNaBase(preco.price, base, pax, cabines, noites);
  return v == null ? `${fmtPreco(preco.price, preco.currency)}/pessoa` : `${fmtPreco(v, preco.currency)} ${rotuloUnidade(base, pax, cabines)}`;
}

/**
 * Com `base` (alertas): destaca o preço na unidade do alvo (por dia/pessoa, por pessoa, por cabine ou total)
 * e mostra embaixo o preço por pessoa do cruzeiro inteiro. Sem `base`: "a partir de / pessoa".
 */
function PrecoPill({ preco, grande = false, noites, base, pax = 1, cabines = 1 }: { preco: Preco | null; grande?: boolean; noites?: number | null; base?: Monitorado["target_basis"]; pax?: number; cabines?: number }) {
  if (!preco) return <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">Preço não confirmado</span>;
  // Sem unidade definida: total primeiro (passageiros da busca; Temporada usa cabine dupla = 2), unitário embaixo.
  const b = base ?? "total";
  const valor = b ? valorNaBase(preco.price, b, pax, cabines, noites) : null;
  if (b && valor != null) return (
    <span className="inline-flex flex-col items-end rounded-md bg-emerald-600 px-2.5 py-1 text-right text-white">
      <span className="text-[10px] leading-tight opacity-90">{rotuloUnidade(b, pax, cabines)}</span>
      <span className={`font-bold leading-tight ${grande ? "text-xl" : "text-base"}`}>{fmtPreco(valor, preco.currency)}</span>
      <span className="text-[10px] leading-tight opacity-90">{/* Resumido: as noites e as datas já aparecem na linha do período. */}
        {[b !== "pessoa" && `${fmtPreco(preco.price, preco.currency)}/pessoa`, b !== "dia_pessoa" && noites && `${fmtPreco(preco.price / noites, preco.currency)}/dia`].filter(Boolean).join(" · ")}</span>
    </span>
  );
  return (
    <span className="inline-flex flex-col rounded-md bg-emerald-600 px-2.5 py-1 text-white">
      <span className="text-[10px] leading-tight opacity-90">a partir de / pessoa</span>
      <span className={`font-bold leading-tight ${grande ? "text-xl" : "text-base"}`}>{fmtPreco(preco.price, preco.currency)}</span>
    </span>
  );
}

function LinksLista({ links }: { links: LinkBusca[] }) {
  return (
    <ul className="space-y-1">
      {links.map((l) => (
        <li key={l.url + l.fonte}>
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded border bg-background px-2 py-1.5 text-sm hover:bg-muted">
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 break-words">{l.fonte}</span>
            <span className="shrink-0 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{SELO_LINK[l.tipo]}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Cartão de saída ----------------

function CartaoSaida({ s, precos, pax, onAlertar }: { s: Saida; precos: Preco[]; pax: { adultos: number; criancas: number }; onAlertar: (s: Saida) => void }) {
  const [links, setLinks] = useState(false);
  const h = resumoHistorico(precos, s.id);
  const cor = COR_TIPO[s.kind];
  return (
    <li className={`space-y-2 rounded-lg border border-l-4 ${cor.borda} bg-card p-3 text-sm shadow-sm`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{s.ship} <span className="text-xs font-normal text-muted-foreground">· {s.line}</span></p>
          <p className="mt-0.5 text-xs">
            {s.kind === "escala" ? (
              <>Escala em <b>{s.embark_port}</b> · {fmtData(s.embark_date)}</>
            ) : (
              <><b>{s.embark_port}</b> → <b>{s.disembark_port ?? "?"}</b> · {periodoSaida(s)}</>
            )}
          </p>
        </div>
        {s.kind !== "escala" && <PrecoPill preco={h?.atual ?? null} noites={s.nights} pax={pax.adultos + pax.criancas} />}
      </div>
      <div className="flex flex-wrap gap-1">
        <span className={`rounded px-1.5 text-[11px] ${cor.selo}`}>{ROTULO_TIPO[s.kind]}</span>
        {s.brazil_role && <span className="rounded bg-yellow-100 px-1.5 text-[11px] text-yellow-900">{ROTULO_PAPEL[s.brazil_role]}</span>}
      </div>
      {!!s.itinerary.length && <p className="text-[11px] text-muted-foreground">Roteiro: {s.itinerary.join(" → ")}</p>}
      {h && (
        <p className="text-[11px] text-muted-foreground">
          Fonte: {h.atual.source} · {dataHora(h.atual.observed_at)} · cabine dupla
          {h.n > 1 ? ` · mín ${fmtPreco(h.min, h.atual.currency)} / máx ${fmtPreco(h.max, h.atual.currency)}` : " · histórico em formação"}
        </p>
      )}
      {s.notes && <p className="text-[11px] text-amber-800">{s.notes}</p>}
      <div className="flex flex-wrap gap-2">
        {s.kind !== "escala" && (
          <Button size="sm" onClick={() => onAlertar(s)}><Bell className="mr-1 h-4 w-4" aria-hidden />Criar alerta</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setLinks(!links)}>{links ? "Fechar" : "Ver nos sites"}</Button>
      </div>
      {links && <LinksLista links={linksDaSaida(s, pax)} />}
    </li>
  );
}

// ---------------- Diálogo: criar alerta ----------------

interface PedidoAlerta { saida: Saida | null; filtros: FiltrosBusca | null }

function DialogoAlerta({ pedido, viagens, pax, precoAtual, alvoSugerido, onFechar, onSalvar }: {
  pedido: PedidoAlerta;
  /** "Preço até (por pessoa)" digitado na busca: já vem preenchido como alvo (não pede de novo). */
  alvoSugerido?: { valor: number; moeda: string } | null;
  viagens: string[];
  pax: { adultos: number; idades: number[]; cabines: number; tipo: Monitorado["cabin_type"] };
  precoAtual: Preco | null;
  onFechar: () => void;
  onSalvar: (d: { alvo: number | null; base: Monitorado["target_basis"]; moeda: string; viagem: string | null; ate: string | null; nome: string; canal: string }) => Promise<void>;
}) {
  const s = pedido.saida;
  const nomePadrao = s ? `${s.ship} · ${s.embark_port} ${fmtData(s.embark_date)}` : resumoFiltros(pedido.filtros);
  const [nome, setNome] = useState(nomePadrao);
  const [alvo, setAlvo] = useState(() => {
    if (!alvoSugerido) return "";
    const v = converter(alvoSugerido.valor, alvoSugerido.moeda, moedaExibida());
    return v != null ? String(Math.round(v)) : "";
  });
  const [base, setBase] = useState<Monitorado["target_basis"]>("dia_pessoa");
  const moeda = useCambio().exibir; // alvo na moeda em que a pessoa está vendo os preços
  const [viagemSel, setViagemSel] = useState(SEM_VIAGEM_SA);
  const [novaViagem, setNovaViagem] = useState("");
  const [canal, setCanal] = useState("");
  const [ate, setAte] = useState(() => {
    const sugerida = s ? somaDias(s.embark_date, -1) : pedido.filtros?.ate || "";
    return sugerida && sugerida < hojeSP() ? hojeSP() : sugerida;
  });
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    const valor = alvo.trim() ? lerValor(alvo) : null;
    if (alvo.trim() && valor === null) return void toast.error("Preço-alvo inválido. Ex.: 1.500 ou 1500,00");
    setSalvando(true);
    await onSalvar({ alvo: valor, base, moeda, viagem: viagemEscolhida(viagemSel, novaViagem) || null, ate: ate || null, nome: nome.trim() || nomePadrao, canal });
    setSalvando(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Bell className="h-5 w-5 text-primary" aria-hidden />Criar alerta</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="rounded-md bg-muted p-2 text-xs">
            {s ? <>Monitorar <b>esta saída</b>.</> : <>Monitorar <b>todas as saídas que combinam com a busca</b> (destino flexível). O alerta mostra sempre o melhor preço encontrado.</>}
            {precoAtual && <> Hoje: <b>{fmtPreco(precoAtual.price, precoAtual.currency)}</b> por pessoa ({precoAtual.source}).</>}
          </div>
          <div><Label htmlFor="a-nome">Nome do alerta</Label><Input id="a-nome" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <SalvarAlerta
            alvo={{ valor: alvo, setValor: setAlvo, tipo: base, setTipo: (v) => setBase(v as Monitorado["target_basis"]), simbolo: SIMBOLO[moeda],
              opcoesTipo: OPCOES_BASE_ALVO,
              dica: `${pax.adultos} adulto(s)${pax.idades.length ? ` + crianças de ${pax.idades.join(", ")} anos` : ""} · ${pax.cabines} cabine(s). As fontes publicam "a partir de, por pessoa em cabine dupla"; por dia/pessoa dividimos pelas noites; por cabine e total multiplicamos pelos passageiros.` }}
            canal={{ valor: canal, setValor: setCanal }}
            viagem={{ opcoes: viagens, sel: viagemSel, setSel: setViagemSel, nova: novaViagem, setNova: setNovaViagem }}
            monitorAte={{ valor: ate, setValor: setAte, min: hojeSP(), dica: "Depois dessa data o alerta fica como encerrado (não some)." }}
            botao={{ texto: "Salvar alerta", salvando, onClick: salvar }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function resumoFiltros(f: Partial<FiltrosBusca> | null | undefined): string {
  if (!f) return "Busca";
  const regs = (f.regioes?.length ? f.regioes : f.regiao ? [f.regiao] : []).map((r) => REGIOES.find((x) => x.id === r)?.nome).filter(Boolean);
  const periodo = f.de ? `${fmtData(f.de)}${f.ate ? ` a ${fmtData(f.ate)}` : ""}` : "";
  return [regs.join(" + "), f.porto && `saindo de ${f.porto}`, f.destino && `com ${f.destino}`, periodo, f.noitesMin && `${f.noitesMin}${f.noitesMax ? `–${f.noitesMax}` : "+"} noites`].filter(Boolean).join(" · ") || "Busca";
}

// ---------------- Meus alertas ----------------

// Preço atual de cada alerta: a saída escolhida, ou a melhor saída que combina com a busca salva.
/** Alerta de UMA saída cuja saída sumiu do calendário (sailing_id virou null e não há busca salva). */
const saidaRemovida = (m: Monitorado) => !m.sailing_id && !Object.keys(m.search ?? {}).length;

function avaliarAlertas(itens: Monitorado[], saidas: Saida[], precos: Preco[], hoje: string) {
  const porId = new Map(saidas.map((s) => [s.id, s]));
  return itens.map((m) => {
    const encerrado = !!m.monitor_until && m.monitor_until < hoje;
    if (saidaRemovida(m)) return { m, saida: null, preco: null, qtd: 0, encerrado, casa: [] as Saida[] };
    if (m.sailing_id) {
      const s = porId.get(m.sailing_id);
      return { m, saida: s ?? null, preco: s ? ultimoPreco(precos, s.id) : null, qtd: s ? 1 : 0, encerrado, casa: s ? [s] : [] };
    }
    // "Preço até" antigo salvo na busca é ignorado: quem decide é o alvo do alerta (senão as saídas acima somem e fica "sem preço").
    const f = { ...FILTROS_PADRAO, ...m.search, precoMax: null } as FiltrosBusca;
    const casa = filtrarSaidas(saidas, f, hoje).filter((s) => s.kind !== "escala");
    // O mais barato entre TODAS as moedas (convertidas pela PTAX); antes só olhava as saídas na moeda do alerta e
    // deixava passar uma em dólar mais barata.
    const porDia = m.target_basis === "dia_pessoa";
    const melhor = melhorPreco(casa, precos, porDia);
    return { m, saida: melhor?.saida ?? null, preco: melhor?.preco ?? null, qtd: casa.length, encerrado, casa: ordenarPorPreco(casa, precos, porDia) };
  });
}

const SEM_VIAGEM = "__sem_viagem__";
const STATUS_TXT: Record<Monitorado["status"], string> = { ativo: "Ativo", pausado: "Pausado", atingido: "Alvo atingido" };
type Avaliado = ReturnType<typeof avaliarAlertas>[number];
type Grupo = { chave: string; titulo: string; nome: string | null; itens: Avaliado[] };
type ResultadoBusca = { em: string; ofertas: { saida: Saida; preco: Preco }[]; qtd: number };
/** Uma linha de "Melhores opções encontradas": preço na unidade do alvo, variação da mesma saída e as datas (cada uma com link). */
function OpcaoLinha({ o, m, paxN, pax }: { o: OpcaoCruzeiro; m: Monitorado; paxN: number; pax: { adultos: number; criancas: number } }) {
  const [todas, setTodas] = useState(false);
  const s0 = o.saidas[0];
  const v = (x: number) => valorNaBase(x, m.target_basis, paxN, m.cabins, s0.nights);
  const atual = v(Number(o.preco.price));
  const unidade = rotuloUnidade(m.target_basis, paxN, m.cabins);
  const fmtU = (x: number | null) => (x == null ? "—" : `${fmtPreco(x, o.preco.currency)}`);
  const principal = linkCompraSaida(s0, pax);
  const datas = todas ? o.saidas : o.saidas.slice(0, 6);
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <div className="space-y-1.5 rounded-md border bg-card p-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{s0.ship} <span className="text-xs font-normal text-muted-foreground">· {s0.line}</span></p>
          <p className="text-xs">{s0.embark_port} → {s0.disembark_port ?? "?"}{s0.nights ? ` · ${s0.nights} noites` : ""} · {o.saidas.length} data{o.saidas.length > 1 ? "s" : ""}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-base font-bold leading-tight text-green-700">{fmtU(atual ?? Number(o.preco.price))}</p>
          <p className="text-[10px] leading-tight text-muted-foreground">{atual != null ? unidade : "por pessoa"}{m.target_basis !== "pessoa" ? ` · ${fmtPreco(Number(o.preco.price), o.preco.currency)}/pessoa` : ""}</p>
        </div>
      </div>
      <p className="text-xs">
        {o.pct != null && o.anterior != null ? (
          <span className={o.pct < 0 ? "font-semibold text-green-700" : "font-semibold text-red-700"}>
            {o.pct < 0 ? "↓ baixou" : "↑ subiu"} {Math.abs(o.pct)}% (era {fmtU(v(o.anterior) ?? o.anterior)}){o.mudaram < o.saidas.length ? ` em ${o.mudaram} de ${o.saidas.length} datas` : ""}
          </span>
        ) : <span className="text-muted-foreground">sem mudança de preço</span>}
        <span className="text-muted-foreground"> · neste preço desde {fmtData(o.desde.slice(0, 10))}</span>
        {o.coletas > o.saidas.length && <span className="text-muted-foreground"> · menor já visto {fmtU(v(o.menorJa) ?? o.menorJa)}, maior {fmtU(v(o.maiorJa) ?? o.maiorJa)}</span>}
      </p>
      <div className="flex flex-wrap gap-1">
        {datas.map((s) => (
          <a key={s.id} href={linkCompraSaida(s, pax).url} target="_blank" rel="noopener noreferrer"
            className="rounded-full border border-green-300 bg-green-50 px-2 py-0.5 text-[11px] text-green-900 hover:bg-green-100">
            {dm(s.embark_date)}{s.disembark_date ? ` a ${dm(s.disembark_date)}` : ""}
          </a>
        ))}
        {o.saidas.length > 6 && (
          <button type="button" className="rounded-full border px-2 py-0.5 text-[11px]" onClick={() => setTodas(!todas)}>{todas ? "menos" : `+${o.saidas.length - 6} datas`}</button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href={principal.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-800">
          Ver em {principal.fonte.replace(/ \(mesma data\)| — página oficial desta saída| \(página da companhia\)/, "")} · {dm(s0.embark_date)} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        <span className="text-[11px] text-muted-foreground">{o.preco.source} · coletado {dataHora(o.preco.observed_at)}</span>
      </div>
    </div>
  );
}

/** Uma verificação do alerta (cruise_alert_history), com a saída mais barata daquele dia. */
type HistAlerta = {
  alert_id: string; dia: string; checked_at: string; sailing_id: string | null; price: number; currency: string;
  source: string | null; source_url: string | null;
  cruise_sailings: (Pick<Saida, "ship" | "line" | "embark_port" | "embark_country" | "embark_date" | "disembark_port" | "disembark_date" | "nights" | "official_url" | "source_url">) | null;
};

type Caixa = { titulo: string; texto: string; acao: string; perigo?: boolean; rodar: () => Promise<void> } | null;
type DialogoGrupo = { modo: "renomear"; grupo: Grupo } | { modo: "mover"; ids: string[]; rotulo: string } | { modo: "nova" } | null;

function MeusAlertas({ itens, saidas, precos, onMudou, onBuscar, onRecarregar }: {
  itens: Monitorado[]; saidas: Saida[]; precos: Preco[]; onMudou: () => void; onBuscar: () => void;
  /** Recarrega saídas e preços do banco e devolve os dados novos. */
  onRecarregar: () => Promise<{ saidas: Saida[]; precos: Preco[] }>;
}) {
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("cruzeiros-agrupar-alertas", "viagem"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("cruzeiros-agrupar-alertas", v); };
  const [ordem, setOrdem] = useState<"data" | "preco">("data");
  const [filtro, setFiltro] = useState<string>("todas");
  const [fechados, setFechados] = useState<Record<string, boolean>>({});
  const [buscando, setBuscando] = useState<Set<string>>(new Set());
  const [resultados, setResultados] = useState<Record<string, ResultadoBusca>>({});
  // Cada alerta começa resumido (como na aba Ofertas); a seta abre gráfico, opções e ações.
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [caixa, setCaixa] = useState<Caixa>(null);
  const [dlg, setDlg] = useState<DialogoGrupo>(null);
  const [nomeTxt, setNomeTxt] = useState("");
  const [destino, setDestino] = useState<string>(SEM_VIAGEM);
  const [novaSel, setNovaSel] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<Monitorado | null>(null);
  const [verHist, setVerHist] = useState<Record<string, boolean>>({});
  const [verOpcoes, setVerOpcoes] = useState<Record<string, boolean>>({});
  const [maisOpcoes, setMaisOpcoes] = useState<Record<string, boolean>>({});
  const hoje = hojeSP();
  // Histórico de cada alerta: 1 registro por dia de verificação (gravado pelo banco, ver docs/sql/cruzeiros_historico_links.sql).
  const historico = useQuery({
    queryKey: ["cruise-alert-history", itens.map((i) => i.id).join(",")], enabled: itens.length > 0,
    queryFn: async () => {
      const { data, error } = await db.from("cruise_alert_history")
        .select("alert_id, dia, checked_at, sailing_id, price, currency, source, source_url, cruise_sailings(ship, line, embark_port, embark_country, embark_date, disembark_port, disembark_date, nights, official_url, source_url)")
        .in("alert_id", itens.map((i) => i.id)).order("dia").limit(5000);
      if (error) return [] as HistAlerta[];
      return (data ?? []) as HistAlerta[];
    },
  });
  const histDe = (id: string) => (historico.data ?? []).filter((h) => h.alert_id === id);
  const viagens = useMemo(() => [...new Set(itens.map((i) => i.trip_name).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR")), [itens]);
  const avaliado = useMemo(() => avaliarAlertas(itens, saidas, precos, hoje), [itens, precos, saidas, hoje]);
  const ativos = itens.filter((m) => m.status !== "pausado").length;
  const sitDe = (a: Avaliado) => (a.encerrado ? "sem_preco" : situacaoAlerta(a.preco, a.m.target_price, a.m.target_basis, a.m.currency, a.m.adults + a.m.children_ages.length, a.m.cabins, a.saida?.nights));
  const nomeUsado = (n: string, exceto?: string | null) => viagens.some((v) => v.toLocaleLowerCase("pt-BR") === n.toLocaleLowerCase("pt-BR") && v !== exceto);

  const atualizar = async (ids: string[], campos: Record<string, unknown>, ok: string) => {
    // "europa 2027" e "Europa 2027" são a mesma viagem: reaproveita a grafia que já existe.
    if (typeof campos.trip_name === "string") {
      const igual = viagens.find((v) => v.toLocaleLowerCase("pt-BR") === (campos.trip_name as string).toLocaleLowerCase("pt-BR"));
      if (igual) campos = { ...campos, trip_name: igual };
    }
    const { error } = await db.from("cruise_alerts").update(campos).in("id", ids);
    if (error) { toast.error(error.message.includes("Limite") ? "Limite de 30 alertas de cruzeiro." : "Não foi possível salvar."); return false; }
    if (ok) toast.success(ok);
    onMudou();
    return true;
  };

  // "Buscar agora": recarrega os preços mais recentes, recalcula e salva o melhor preço de cada alerta escolhido.
  const buscarAgora = async (lista: Monitorado[]) => {
    if (!lista.length) return;
    const ids = lista.map((m) => m.id);
    setBuscando(new Set(ids));
    try {
      const dados = await onRecarregar();
      const agora = new Date().toISOString();
      const novos: Record<string, ResultadoBusca> = {};
      const atingidos: string[] = [];
      for (const m of lista) {
        const [a] = avaliarAlertas([m], dados.saidas, dados.precos, hoje);
        const ofertas = a.casa.filter((s) => s.embark_date >= hoje).map((s) => ({ saida: s, preco: ultimoPreco(dados.precos, s.id) })).filter((o): o is { saida: Saida; preco: Preco } => !!o.preco).slice(0, 5);
        novos[m.id] = { em: agora, ofertas, qtd: a.qtd };
        // Grava também a melhor saída (busca flexível): o banco guarda o histórico do alerta a cada verificação
        // (gatilho cruise_alert_historico → cruise_alert_history), que vira o gráfico e o "Histórico de promoções".
        const { error } = await db.from("cruise_alerts").update({ last_price: a.preco?.price ?? null, last_price_currency: a.preco?.currency ?? null, last_checked_at: agora, ...(m.sailing_id ? {} : { best_sailing_id: a.saida?.id ?? null }) }).eq("id", m.id);
        if (error) throw error;
        // Confere no servidor: se o preço está no alvo, avisa (e-mail/WhatsApp do perfil) e marca "atingido".
        if (m.status === "ativo" && m.target_price) {
          const { data: r } = await supabase.functions.invoke("check-cruise-alerts", { body: { alert_id: m.id, sailing_id: a.saida?.id ?? null } });
          if (r?.status === "atingido") atingidos.push(`${m.label}${r.avisado ? " (aviso enviado)" : ""}`);
        }
      }
      setResultados((r) => ({ ...r, ...novos }));
      void historico.refetch(); // o banco acabou de gravar o preço de hoje no histórico do alerta
      if (atingidos.length) toast.success(`Alvo atingido: ${atingidos.join(" · ")}`, { duration: 10000 });
      else toast.success(lista.length > 1 ? `${lista.length} alertas atualizados com os preços mais recentes.` : "Alerta atualizado com os preços mais recentes.");
      onMudou();
    } catch {
      toast.error("Não foi possível buscar agora. Tente de novo em instantes.");
    } finally {
      setBuscando(new Set());
    }
  };

  // Reativar todos: pausados, atingidos e encerrados ("monitorar até" vencido → apaga a data, senão a pausa automática pausa de novo).
  const reativarTodos = async (lista: Avaliado[]) => {
    const alvo = lista.filter((a) => a.m.status !== "ativo" || a.encerrado);
    if (!alvo.length) return;
    const comData = alvo.filter((a) => a.encerrado).map((a) => a.m.id);
    const semData = alvo.filter((a) => !a.encerrado).map((a) => a.m.id);
    if (comData.length) await atualizar(comData, { status: "ativo", monitor_until: null }, "");
    if (semData.length) await atualizar(semData, { status: "ativo" }, "");
    toast.success(`${alvo.length} alerta(s) reativado(s)`);
  };

  const excluir = (lista: Monitorado[]) => setCaixa({
    titulo: lista.length > 1 ? `Excluir ${lista.length} alertas` : "Excluir alerta", perigo: true, acao: "Excluir",
    texto: lista.length > 1 ? `Excluir ${lista.length} alertas? Esta ação não pode ser desfeita.` : `Excluir o alerta "${lista[0].label}"?`,
    rodar: async () => {
      const { error } = await db.from("cruise_alerts").delete().in("id", lista.map((m) => m.id));
      if (error) return void toast.error("Não foi possível excluir.");
      toast.success(lista.length > 1 ? "Alertas excluídos" : "Alerta excluído");
      onMudou();
    },
  });

  const salvarDialogo = async () => {
    if (!dlg) return;
    if (dlg.modo === "nova") {
      const nome = nomeTxt.trim().slice(0, 60);
      if (!nome) return void toast.error("Dê um nome para a viagem.");
      if (nomeUsado(nome)) return void toast.error("Já existe uma viagem com esse nome.");
      if (!novaSel.size) return void toast.error("Escolha ao menos 1 alerta.");
      if (await atualizar([...novaSel], { trip_name: nome }, `Viagem "${nome}" criada`)) setDlg(null);
      return;
    }
    if (dlg.modo === "renomear") {
      const nome = nomeTxt.trim().slice(0, 60);
      if (!nome) return void toast.error("Dê um nome para a viagem.");
      const ids = dlg.grupo.itens.map((a) => a.m.id);
      if (nomeUsado(nome, dlg.grupo.nome)) {
        const existente = viagens.find((v) => v.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))!;
        setCaixa({ titulo: "Juntar viagens?", acao: "Juntar", texto: `Já existe a viagem "${existente}". Juntar "${dlg.grupo.nome}" com ela?`,
          rodar: async () => { if (await atualizar(ids, { trip_name: existente }, `Viagens juntadas em "${existente}"`)) setDlg(null); } });
        return;
      }
      if (await atualizar(ids, { trip_name: nome }, "Viagem renomeada")) { if (filtro === dlg.grupo.chave) setFiltro(nome); setDlg(null); }
      return;
    }
    const nome = destino === "__nova__" ? nomeTxt.trim().slice(0, 60) : destino === SEM_VIAGEM ? null : destino;
    if (destino === "__nova__" && !nome) return void toast.error("Dê um nome para a nova viagem.");
    if (await atualizar(dlg.ids, { trip_name: nome }, nome ? `Movido para "${nome}"` : "Movido para Sem viagem")) setDlg(null);
  };

  const abrirMover = (ids: string[], rotulo: string, atual: string | null) => { setDestino(atual ?? SEM_VIAGEM); setNomeTxt(""); setDlg({ modo: "mover", ids, rotulo }); };

  // Grupos conforme o modo (Viagem / Situação / Porto de saída / Lista).
  const ordenar = (l: Avaliado[]) => ordem === "preco"
    ? [...l].sort((x, y) => (x.preco ? 0 : 1) - (y.preco ? 0 : 1) || ordemReais(x.preco) - ordemReais(y.preco))
    : [...l].sort((x, y) => (x.saida?.embark_date ?? "9").localeCompare(y.saida?.embark_date ?? "9"));
  const ordemSit = ["atingido", "perto", "acima", "sem_alvo", "nao_comparavel", "sem_preco"] as const;
  const portoDe = (a: Avaliado) => a.saida?.embark_port ?? "Sem saída encontrada";
  const grupos: Grupo[] = (
    modo === "lista" ? [{ chave: "todos", titulo: "Todos os alertas", nome: null, itens: avaliado }]
    : modo === "situacao" ? ordemSit.map((k) => ({ chave: k, titulo: COR_SITUACAO[k].rotulo, nome: null, itens: avaliado.filter((a) => sitDe(a) === k) }))
    : modo === "destino" ? [...new Set(avaliado.map(portoDe))].sort().map((p) => ({ chave: p, titulo: `Saindo de ${p}`, nome: null, itens: avaliado.filter((a) => portoDe(a) === p) }))
    : [...viagens.map((v) => ({ chave: v, titulo: v, nome: v as string | null, itens: avaliado.filter((a) => a.m.trip_name === v) })),
       { chave: SEM_VIAGEM, titulo: "Sem viagem", nome: null, itens: avaliado.filter((a) => !a.m.trip_name) }]
  ).filter((g) => g.itens.length).map((g) => ({ ...g, itens: ordenar(g.itens) }));
  // Se a viagem filtrada sumiu (excluída, juntada, esvaziada), volta para "Todas".
  const filtroEf = grupos.some((g) => g.chave === filtro) ? filtro : "todas";
  const visiveis = modo === "viagem" && filtroEf !== "todas" ? grupos.filter((g) => g.chave === filtroEf) : grupos;
  // "Buscar agora" (de qualquer grupo) busca TODOS os alertas da tela (sem filtro = todos), não só os daquele grupo.
  const todosNaTela = [...new Map(visiveis.flatMap((g) => g.itens.map((a) => a.m)).map((m) => [m.id, m])).values()];

  if (!itens.length) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm">
        <Bell className="mx-auto mb-2 h-8 w-8 text-primary" aria-hidden />
        <p className="font-medium">Nenhum alerta ainda</p>
        <p className="mt-1 text-muted-foreground">Faça uma busca e toque em "Criar alerta" num cruzeiro ou em "Alertar esta busca".</p>
        <Button className="mt-3" onClick={onBuscar}><Search className="mr-1 h-4 w-4" aria-hidden />Buscar cruzeiros</Button>
      </div>
    );
  }

  /** Alerta resumido, no padrão da aba Ofertas; a seta abre o alerta completo. */
  const resumo = (a: Avaliado) => {
    const { m, saida, preco, encerrado } = a;
    const sit = sitDe(a);
    const cor = COR_SITUACAO[sit];
    const cmp = compararAlvo(preco, m.target_price, m.target_basis, m.currency, m.adults + m.children_ages.length, m.cabins, saida?.nights);
    const pax = { adultos: m.adults, criancas: m.children_ages.length };
    const compra = saida ? linkCompraSaida(saida, pax) : linksDeBusca({ ...FILTROS_PADRAO, ...m.search } as FiltrosBusca, pax)[0] ?? null;
    return (
      <li key={m.id} className={`space-y-2 rounded-lg border-2 p-3 text-sm ${cor.cartao} ${m.status === "pausado" || encerrado ? "opacity-70" : ""}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold leading-tight break-words">{m.label}</p>
            {saida ? <p className="text-xs">{saida.ship} · {saida.embark_port} → {saida.disembark_port ?? "?"} · {periodoSaida(saida)}</p> : <p className="text-xs text-muted-foreground">Ainda sem saída que combine</p>}
            <p className="text-xs text-muted-foreground">{m.adults} adulto(s){m.children_ages.length ? ` + ${m.children_ages.length} criança(s)` : ""} · {m.cabins} cabine(s)</p>
          </div>
          <PrecoPill preco={preco} grande noites={saida?.nights} base={m.target_basis} pax={m.adults + m.children_ages.length} cabines={m.cabins} />
        </div>
        <p className={`text-xs font-medium ${cor.texto}`}>
          {encerrado ? "Encerrado" : m.status === "pausado" ? "Pausado" : m.status === "atingido" ? "Alvo atingido" : cor.rotulo}
          {cmp && cmp.comparavel && !encerrado && m.status !== "pausado" ? ` · ${cmp.pct > 0 ? "+" : ""}${cmp.pct.toFixed(0)}% do alvo` : ""}{m.target_price ? ` de ${fmtPreco(m.target_price, m.currency)} ${rotuloBaseAlvo(m.target_basis)}` : ""}{m.trip_name ? ` · ${m.trip_name}` : ""}
        </p>
        <div className="flex items-center justify-between gap-2">
          {compra ? <a href={compra.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">Ver em {compra.fonte} <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a> : <span />}
          <Button type="button" size="sm" variant="outline" className="h-8" aria-expanded={false} onClick={() => setAbertos((o) => ({ ...o, [m.id]: true }))}>
            Detalhes <ChevronDown className="ml-1 h-4 w-4" aria-hidden />
          </Button>
        </div>
      </li>
    );
  };

  const cartao = (a: Avaliado, embutido = false) => {
    if (!embutido && !abertos[a.m.id]) return resumo(a);
    const { m, saida, preco, qtd, encerrado, casa } = a;
    const sit = sitDe(a);
    const cor = COR_SITUACAO[sit];
    const cmp = compararAlvo(preco, m.target_price, m.target_basis, m.currency, m.adults + m.children_ages.length, m.cabins, saida?.nights);
    const res = resultados[m.id];
    const pax = { adultos: m.adults, criancas: m.children_ages.length };
    const links = saida ? linksDaSaida(saida, pax) : linksDeBusca({ ...FILTROS_PADRAO, ...m.search } as FiltrosBusca, pax);
    // Botão principal = página de compra da saída (oficial / MSC na mesma data); a página de onde veio o preço fica nos links.
    const compra = saida ? linkCompraSaida(saida, pax) : null;
    return (
      <li key={m.id} className={embutido ? "list-none space-y-2 text-sm" : `space-y-2 rounded-lg border-2 p-3 text-sm ${cor.cartao} ${m.status === "pausado" || encerrado ? "opacity-70" : ""}`}>
        {!embutido && <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">{m.label}</p>
            <p className={`text-xs font-medium ${cor.texto}`}>
              {encerrado ? "Encerrado" : m.status === "pausado" ? "Pausado" : m.status === "atingido" ? "Alvo atingido · aviso enviado (pausado até reativar)" : cor.rotulo}
              {cmp && cmp.comparavel && !encerrado && m.status !== "pausado" ? ` · ${cmp.pct > 0 ? "+" : ""}${cmp.pct.toFixed(0)}% do alvo${cmp.estimado ? " (estimado)" : ""}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <PrecoPill preco={preco} grande noites={saida?.nights} base={m.target_basis} pax={m.adults + m.children_ages.length} cabines={m.cabins} />
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-expanded onClick={() => setAbertos((o) => ({ ...o, [m.id]: false }))}><ChevronUp className="mr-1 h-4 w-4" aria-hidden />Recolher</Button>
          </div>
        </div>}
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span>Alvo: <b className="text-foreground">{m.target_price ? `${fmtPreco(m.target_price, m.currency)} ${rotuloBaseAlvo(m.target_basis)}` : "—"}</b></span>
          <span>Até: <b className="text-foreground">{m.monitor_until ? fmtData(m.monitor_until) : "sem data"}</b></span>
          {saidaRemovida(m) && <span className="col-span-2 font-medium text-amber-800">Esta saída saiu do calendário (mudou ou foi cancelada). Exclua o alerta ou crie outro.</span>}
          {!m.sailing_id && !saidaRemovida(m) && <span className="col-span-2">{qtd} saída(s) combinam{saida ? " · melhor:" : " · melhor: —"}</span>}
          {saida && <span className="col-span-2 text-foreground"><b>{saida.ship}</b> · {saida.embark_port} → {saida.disembark_port ?? "?"} · <b>{periodoSaida(saida)}</b></span>}
          <span className="col-span-2">{m.adults} adulto(s){m.children_ages.length ? ` + ${m.children_ages.length} criança(s) (${m.children_ages.join(", ")} anos)` : ""} · {m.cabins} cabine(s){modo !== "viagem" && m.trip_name ? ` · Viagem: ${m.trip_name}` : ""}</span>
          <span className="col-span-2">{preco ? `Fonte: ${preco.source} · preço de ${dataHora(preco.observed_at)}` : "Ainda sem preço confirmado"}{m.last_checked_at ? ` · conferido ${dataHora(m.last_checked_at)}` : ""}</span>
        </div>
        {/* Links de compra e gráfico, como nos alertas de Passagens. */}
        <LinksCompra principal={compra ? { rotulo: `Ver esta saída · ${compra.fonte.replace(/ \(mesma data\)| — página oficial/, "")}${preco ? ` · ${textoNaBase(preco, m.target_basis, m.adults + m.children_ages.length, m.cabins, saida?.nights)}` : ""}`, url: compra.url }
            : preco?.source_url ? { rotulo: `Ver melhor preço · ${preco.source}`, url: preco.source_url } : null}
          outros={[...(preco?.source_url ? [{ nome: `Fonte do preço (${preco.source})`, url: preco.source_url }] : []), ...links.map((l) => ({ nome: l.fonte, url: l.url }))]} />
        {(() => {
          // "Melhores opções encontradas" (botão verde, como em Passagens): datas do mesmo cruzeiro com o mesmo preço
          // juntas numa linha; a variação compara cada saída com ela mesma (mesmo navio e data) ao longo das coletas.
          const opcoes = opcoesAgrupadas(casa, precos, hoje, m.target_basis === "dia_pessoa");
          if (!opcoes.length) return null;
          const aberto = !!verOpcoes[m.id];
          const lista = maisOpcoes[m.id] ? opcoes : opcoes.slice(0, 5);
          const paxN = m.adults + m.children_ages.length;
          return (
            <div className="rounded-lg border">
              <Button type="button" variant="ghost" aria-expanded={aberto} onClick={() => setVerOpcoes((v) => ({ ...v, [m.id]: !aberto }))}
                className={`flex w-full items-center justify-between px-3 py-2 text-sm font-semibold ${aberto ? "bg-green-700 text-white hover:bg-green-800 hover:text-white" : "bg-green-100 text-green-900 hover:bg-green-200 hover:text-green-900"}`}>
                Melhores opções encontradas ({opcoes.length})
                <ChevronDown className={`h-4 w-4 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden />
              </Button>
              {aberto && (
                <div className="space-y-2 p-2">
                  {lista.map((o) => <OpcaoLinha key={o.chave} o={o} m={m} paxN={paxN} pax={pax} />)}
                  {opcoes.length > 5 && (
                    <Button size="sm" variant="ghost" className="w-full text-xs" onClick={() => setMaisOpcoes((v) => ({ ...v, [m.id]: !v[m.id] }))}>
                      {maisOpcoes[m.id] ? "Mostrar menos" : `Ver mais ${opcoes.length - 5} opções`}
                    </Button>
                  )}
                  <p className="text-[11px] text-muted-foreground">Datas com o mesmo navio, roteiro, noites e preço aparecem juntas. A variação compara cada saída com ela mesma (mesmo navio e mesma data) nas coletas anteriores. Toque numa data para abrir a compra dela.</p>
                </div>
              )}
            </div>
          );
        })()}
        {(() => {
          // Gráfico = histórico do ALERTA (melhor preço de cada dia de verificação, na unidade do alvo);
          // enquanto ele tiver menos de 2 dias, usa o histórico de preços da saída monitorada.
          const paxN = m.adults + m.children_ages.length;
          const hist = histDe(m.id);
          const h = saida ? resumoHistorico(precos, saida.id) : null;
          const moedaSerie = hist[hist.length - 1]?.currency ?? h?.atual.currency ?? m.currency;
          const naMoeda = (v: number, de: string) => (de === moedaSerie ? v : converter(v, de, moedaSerie));
          const serieAlerta = hist.map((x) => {
            const v = naMoeda(Number(x.price), x.currency);
            return { price: v == null ? null : valorNaBase(v, m.target_basis, paxN, m.cabins, x.cruise_sailings?.nights), t: x.checked_at };
          }).filter((p): p is { price: number; t: string } => p.price != null);
          const serie = serieAlerta.length >= 2 ? serieAlerta : (h?.serie ?? []).map((p) => ({ price: valorNaBase(p.price, m.target_basis, paxN, m.cabins, saida?.nights), t: p.observed_at }))
            .filter((p): p is { price: number; t: string } => p.price != null);
          const alvoSerie = m.target_price ? converter(Number(m.target_price), m.currency, moedaSerie) : null;
          const unidade = rotuloUnidade(m.target_basis, paxN, m.cabins);
          const fmtU = (v: number) => `${fmtPreco(v, moedaSerie)} ${unidade}`;
          // Histórico de promoções: os dias em que o melhor preço mudou (ou trocou de saída), mais recentes primeiro.
          const mudancas = hist.map((x, i) => {
            const ant = i > 0 ? hist[i - 1] : null;
            const v = naMoeda(Number(x.price), x.currency);
            const va = ant ? naMoeda(Number(ant.price), ant.currency) : null;
            const valor = v == null ? null : valorNaBase(v, m.target_basis, paxN, m.cabins, x.cruise_sailings?.nights);
            const valorAnt = va == null || !ant ? null : valorNaBase(va, m.target_basis, paxN, m.cabins, ant.cruise_sailings?.nights);
            const pct = valor != null && valorAnt ? Math.round(((valor - valorAnt) / valorAnt) * 100) : null;
            const trocou = !!ant && ant.sailing_id !== x.sailing_id;
            return { x, valor, pct, trocou, primeiro: !ant };
          }).filter((c) => c.primeiro || c.trocou || (c.pct != null && c.pct !== 0)).reverse();
          const aberto = !!verHist[m.id];
          return <>
            <GraficoPreco serie={serie} alvo={alvoSerie} formatar={fmtU} rotulo={`Histórico do preço (${unidade})`} rodape={resumoSerie(serie, (v) => fmtPreco(v, moedaSerie))}
              aviso={serie.length < 2 ? "O gráfico se forma sozinho: o site guarda o melhor preço deste alerta a cada verificação (todo dia e no “Buscar agora”)." : undefined} />
            {!!hist.length && (
              <div className="rounded-md border bg-background">
                <button type="button" className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs font-medium" aria-expanded={aberto}
                  onClick={() => setVerHist((v) => ({ ...v, [m.id]: !aberto }))}>
                  <span>Histórico de promoções ({mudancas.length})</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {aberto && (
                  <ul className="space-y-1 border-t p-2 text-xs">
                    {mudancas.map(({ x, valor, pct, trocou, primeiro }) => {
                      const sx = x.cruise_sailings;
                      const url = sx ? linkCompraSaida(sx, pax).url : x.source_url;
                      return (
                        <li key={x.dia} className="flex items-start justify-between gap-2 rounded border px-2 py-1">
                          <span className="min-w-0">
                            <b>{fmtData(x.dia)}</b>{" · "}
                            {primeiro ? "início do acompanhamento" : trocou ? "nova saída mais barata" : pct != null && pct < 0 ? <span className="font-semibold text-green-700">baixou {Math.abs(pct)}%</span> : <span className="text-red-700">subiu {pct}%</span>}
                            {sx && <span className="block text-[11px] text-muted-foreground">{sx.ship} · {sx.embark_port} · {periodoSaida(sx)}{x.source ? ` · ${x.source}` : ""}</span>}
                          </span>
                          {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="shrink-0 font-semibold text-blue-700 underline">{valor != null ? fmtU(valor) : fmtPreco(Number(x.price), x.currency)}</a>
                            : <b className="shrink-0">{valor != null ? fmtU(valor) : fmtPreco(Number(x.price), x.currency)}</b>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </>;
        })()}
        <div className="flex flex-wrap gap-2 border-t pt-2">
          <Button size="sm" variant="outline" className="flex-1" onClick={() => abrirMover([m.id], m.label, m.trip_name)}><FolderInput className="mr-1 h-4 w-4 shrink-0" aria-hidden />Mover</Button>
          <Button size="sm" variant="outline" className="flex-1" onClick={() => setEditando(m)}><Pencil className="mr-1 h-4 w-4" aria-hidden />Editar</Button>
          <Button size="sm" variant="outline" className="flex-1" onClick={() => setEditando(m)}>Período</Button>
          <Button size="sm" variant="outline" className="flex-1" onClick={() => atualizar([m.id], { status: m.status !== "ativo" ? "ativo" : "pausado", ...(m.status !== "ativo" && encerrado ? { monitor_until: null } : {}) }, m.status !== "ativo" ? "Reativado" : "Pausado")}>
            {m.status !== "ativo" ? <><Play className="mr-1 h-4 w-4" aria-hidden />Reativar</> : <><Pause className="mr-1 h-4 w-4" aria-hidden />Pausar</>}
          </Button>
          <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" aria-label="Excluir alerta" onClick={() => excluir([m])}><Trash2 className="h-4 w-4" aria-hidden /></Button>
        </div>
        {res && (
          <div className="space-y-1 rounded-md border bg-background p-2 text-xs">
            <p className="font-medium">Busca de {dataHora(res.em)}: {res.qtd} saída(s) combinam{res.ofertas.length ? ", as mais baratas com preço:" : ", nenhuma com preço confirmado ainda."}</p>
            <ul className="space-y-1">
              {res.ofertas.map(({ saida: s, preco: p }) => (
                <li key={s.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                  <span className="min-w-0">{s.ship} · {s.embark_port} · {periodoSaida(s)}<span className="block text-[11px] text-muted-foreground">{p.source} · {dataHora(p.observed_at)}</span></span>
                  <a href={linkCompraSaida(s, pax).url} target="_blank" rel="noopener noreferrer" className="shrink-0 font-semibold text-blue-700 underline">{fmtPreco(p.price, p.currency)}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </li>
    );
  };

  const renderGrupo = (g: Grupo) => {
    const fechado = !!fechados[g.chave];
    const comPreco = g.itens.filter((a) => a.preco).sort((x, y) => ordemReais(x.preco) - ordemReais(y.preco));
    const menor = comPreco[0];
    const nAtivos = g.itens.filter((a) => a.m.status === "ativo" && !a.encerrado).length;
    const nPausados = g.itens.length - nAtivos;
    const nAtingidos = g.itens.filter((a) => a.m.status === "atingido").length;
    const ms = g.itens.map((a) => a.m);
    return (
      <section key={g.chave} className="min-w-0 rounded-xl border border-border/60 bg-card/40">
        <div className="space-y-3 p-3">
          <button type="button" className="flex w-full items-start justify-between gap-3 text-left" aria-expanded={!fechado} onClick={() => setFechados((f) => ({ ...f, [g.chave]: !fechado }))}>
            <div className="min-w-0 space-y-1">
              <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                <FolderOpen className="h-5 w-5 shrink-0 text-primary" aria-hidden /><span className="break-words">{g.titulo}</span>
                <Badge variant="secondary">{g.itens.length} alerta(s)</Badge>
              </h3>
              <p className="text-sm text-muted-foreground">{menor ? <>Menor preço: <strong className="text-foreground">{textoNaBase(menor.preco!, menor.m.target_basis, menor.m.adults + menor.m.children_ages.length, menor.m.cabins, menor.saida?.nights)}</strong> · {menor.m.label}</> : "Ainda sem preço"}</p>
              <p className="text-xs text-muted-foreground">{[nAtivos && `${nAtivos} ativo(s)`, nAtingidos && `${nAtingidos} no alvo (avisado)`, nPausados - nAtingidos > 0 && `${nPausados - nAtingidos} pausado(s)`].filter(Boolean).join(" · ")}</p>
            </div>
            <ChevronDown className={`mt-1 h-5 w-5 shrink-0 transition-transform ${fechado ? "" : "rotate-180"}`} aria-hidden />
          </button>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="min-w-[140px] flex-1 sm:flex-none" disabled={buscando.size > 0} onClick={() => buscarAgora(todosNaTela)}>
              <Search className="mr-1 h-4 w-4" aria-hidden />{buscando.size > 0 ? "Buscando…" : "Buscar agora"}
            </Button>
            <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={!nAtivos} onClick={() => atualizar(g.itens.filter((a) => a.m.status === "ativo" && !a.encerrado).map((a) => a.m.id), { status: "pausado" }, "Alertas pausados")}><Pause className="mr-1 h-4 w-4" aria-hidden />Pausar todos</Button>
            <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={!nPausados} onClick={() => reativarTodos(g.itens)}><Play className="mr-1 h-4 w-4" aria-hidden />Reativar todos</Button>
            {modo === "viagem" && g.nome && <>
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => { setNomeTxt(g.nome ?? ""); setDlg({ modo: "renomear", grupo: g }); }}><Pencil className="mr-1 h-4 w-4" aria-hidden />Renomear</Button>
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => setCaixa({ titulo: "Desfazer viagem", acao: "Desfazer viagem", texto: `Desfazer a viagem "${g.nome}"? Os alertas continuam salvos em "Sem viagem".`,
                rodar: async () => { if (await atualizar(ms.map((m) => m.id), { trip_name: null }, "Viagem desfeita") && filtro === g.chave) setFiltro("todas"); } })}><Ungroup className="mr-1 h-4 w-4" aria-hidden />Desfazer viagem</Button>
              <Button size="sm" variant="destructive" className="flex-1 sm:flex-none" onClick={() => excluir(ms)}><Trash2 className="mr-1 h-4 w-4" aria-hidden />Excluir grupo</Button>
            </>}
          </div>
        </div>
        {!fechado && <ul className="grid gap-3 p-2 pt-0">{g.itens.map((a) => cartao(a))}</ul>}
      </section>
    );
  };

  return (
    <section className="min-w-0 space-y-4" aria-labelledby="meus-alertas-cruzeiro">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="meus-alertas-cruzeiro" className="flex items-center gap-2 text-xl font-bold"><Ship className="h-6 w-6 text-primary" aria-hidden />Meus alertas de cruzeiro</h2>
          <p className="text-sm text-muted-foreground">Os preços são atualizados toda segunda-feira e comparados com os alvos todo dia; o "Buscar agora" de cada grupo pega os mais recentes na hora.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => { setNomeTxt(""); setNovaSel(new Set()); setDlg({ modo: "nova" }); }}><FolderPlus className="mr-1 h-4 w-4" aria-hidden />Nova viagem</Button>
          <Badge variant="secondary" className="px-3 py-1">{ativos}/30 ativos</Badge>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border bg-card/60 p-3">
        <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Porto de saída" />
        <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Ordenar</span>
          <Segmentado rotulo="Ordenar alertas" valor={ordem} onChange={(v) => setOrdem(v as "data" | "preco")} opcoes={[{ id: "data", nome: "Data de embarque" }, { id: "preco", nome: "Menor preço" }]} />
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          {(["atingido", "perto", "acima", "sem_alvo", "sem_preco"] as const).map((k) => (
            <span key={k} className={`rounded border-2 px-1.5 ${COR_SITUACAO[k].cartao} ${COR_SITUACAO[k].texto}`}>{COR_SITUACAO[k].rotulo}</span>
          ))}
        </div>
      </div>

      {modo === "viagem" && grupos.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por viagem">
          {[{ k: "todas", l: "Todas" }, ...grupos.map((g) => ({ k: g.chave, l: g.titulo }))].map((o) => (
            <Button key={o.k} size="sm" variant={filtroEf === o.k ? "default" : "outline"} aria-pressed={filtroEf === o.k} onClick={() => setFiltro(o.k)} className="max-w-full truncate">{o.l}</Button>
          ))}
        </div>
      )}


      <div className="space-y-4">{visiveis.map(renderGrupo)}</div>

      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>{dlg?.modo === "nova" ? "Nova viagem" : dlg?.modo === "renomear" ? "Renomear viagem" : `Mover ${dlg?.modo === "mover" ? dlg.rotulo : ""}`}</DialogTitle></DialogHeader>
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); void salvarDialogo(); }}>
            {dlg?.modo === "mover" && (
              <div className="space-y-1">
                <Label htmlFor="c-mover">Para a viagem</Label>
                <select id="c-mover" className="h-10 w-full rounded-md border bg-background px-2" value={destino} onChange={(e) => setDestino(e.target.value)}>
                  <option value={SEM_VIAGEM}>Sem viagem</option>
                  {viagens.map((v) => <option key={v} value={v}>{v}</option>)}
                  <option value="__nova__">+ Nova viagem</option>
                </select>
              </div>
            )}
            {(dlg?.modo !== "mover" || destino === "__nova__") && (
              <div className="space-y-1">
                <Label htmlFor="c-nome-viagem">Nome da viagem</Label>
                <Input id="c-nome-viagem" maxLength={60} placeholder="Ex.: Férias de janeiro" value={nomeTxt} onChange={(e) => setNomeTxt(e.target.value)} autoFocus />
              </div>
            )}
            {dlg?.modo === "nova" && (
              <fieldset className="space-y-2">
                <legend className="mb-1 font-medium">Alertas que entram nela</legend>
                {itens.map((m) => (
                  <label key={m.id} className="flex cursor-pointer items-start gap-2 rounded-md border p-2">
                    <input type="checkbox" className="mt-0.5 h-4 w-4" checked={novaSel.has(m.id)} onChange={(e) => { const n = new Set(novaSel); if (e.target.checked) n.add(m.id); else n.delete(m.id); setNovaSel(n); }} />
                    <span className="min-w-0"><span className="block font-medium">{m.label}</span><span className="block text-xs text-muted-foreground">{m.trip_name ? `Viagem: ${m.trip_name}` : "Sem viagem"}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDlg(null)}>Cancelar</Button>
              <Button type="submit">{dlg?.modo === "nova" ? "Criar viagem" : "Salvar"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {editando && <EditarAlertaCruzeiro m={editando} viagens={viagens} onFechar={() => setEditando(null)} onSalvar={async (campos) => { if (await atualizar([editando.id], campos, "Alerta atualizado")) setEditando(null); }} />}

      <AlertDialog open={!!caixa} onOpenChange={(o) => !o && setCaixa(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{caixa?.titulo}</AlertDialogTitle>
            <AlertDialogDescription>{caixa?.texto}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={caixa?.perigo ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""} onClick={() => { const c = caixa; setCaixa(null); void c?.rodar(); }}>{caixa?.acao}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Editar um alerta de cruzeiro: nome, alvo (valor, base, moeda), monitorar até, viagem e passageiros. */
function EditarAlertaCruzeiro({ m, viagens, onFechar, onSalvar }: {
  m: Monitorado; viagens: string[]; onFechar: () => void; onSalvar: (campos: Record<string, unknown>) => Promise<void>;
}) {
  // Edita TUDO o que foi salvo no alerta (Daniel): nome, alvo, canal, viagem, monitorar até, passageiros, cabine
  // e, nos alertas flexíveis (sem saída fixa), os filtros da busca (regiões, período, noites, companhia, navio, portos, roteiro).
  const [nome, setNome] = useState(m.label);
  // Alvo mostrado e salvo na moeda em que a pessoa está vendo os preços (convertido pela PTAX se estava em outra).
  const cambio = useCambio();
  const alvoConvertido = m.target_price ? converter(Number(m.target_price), m.currency, cambio.exibir) : null;
  const moeda = alvoConvertido != null || !m.target_price ? cambio.exibir : m.currency;
  const alvoInicial = m.target_price ? (alvoConvertido != null ? Math.round(alvoConvertido) : Number(m.target_price)) : null;
  const [alvo, setAlvo] = useState(alvoInicial != null ? String(alvoInicial).replace(".", ",") : "");
  const [base, setBase] = useState<string>(m.target_basis);
  const [ate, setAte] = useState(m.monitor_until ?? "");
  const [viagemSel, setViagemSel] = useState(m.trip_name ?? SEM_VIAGEM_SA);
  const [novaViagem, setNovaViagem] = useState("");
  const [canal, setCanal] = useState(m.notify_channel ?? "");
  const [adultos, setAdultos] = useState(m.adults);
  const [cabines, setCabines] = useState(m.cabins);
  const [tipoCabine, setTipoCabine] = useState<Monitorado["cabin_type"]>(m.cabin_type ?? "qualquer");
  const [idades, setIdades] = useState<number[]>([...m.children_ages]);
  const flexivel = !m.sailing_id;
  const [f, setF] = useState<FiltrosBusca>({ ...FILTROS_PADRAO, ...(m.search ?? {}), regioes: [...(m.search?.regioes ?? (m.search?.regiao ? [m.search.regiao] : []))] });
  const set = <K extends keyof FiltrosBusca>(k: K, v: FiltrosBusca[K]) => setF((x) => ({ ...x, [k]: v }));
  const alternarRegiao = (r: RegiaoId) => setF((x) => {
    const atual = (x.regioes ?? []).filter((y) => y !== "mundo");
    if (r === "mundo") return { ...x, regioes: ["mundo"] };
    const nova = atual.includes(r) ? atual.filter((y) => y !== r) : [...atual, r];
    return { ...x, regioes: nova };
  });
  const lerNoites = (v: string) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : null; };
  const opcoesViagem = m.trip_name && !viagens.includes(m.trip_name) ? [m.trip_name, ...viagens] : viagens;
  const salvar = async () => {
    const valor = alvo.trim() ? lerValor(alvo) : null;
    if (alvo.trim() && valor === null) return void toast.error("Preço-alvo inválido. Ex.: 1.500 ou 1500,00");
    if (!idadesOk(idades)) return void toast.error("Escolha a idade de cada criança.");
    if (ate && ate < hojeSP()) return void toast.error("\"Monitorar até\" já passou. Escolha uma data a partir de hoje.");
    if (flexivel && f.de && f.ate && f.ate < f.de) return void toast.error("No período, a data final é antes da inicial.");
    if (flexivel && f.noitesMin && f.noitesMax && f.noitesMax < f.noitesMin) return void toast.error("Noites: o máximo é menor que o mínimo.");
    if (viagemSel === NOVA_VIAGEM_SA && !novaViagem.trim()) return void toast.error("Digite o nome da nova viagem.");
    const viagem = viagemEscolhida(viagemSel, novaViagem);
    await onSalvar({
      label: nome.trim() || m.label, target_price: valor, target_basis: base, currency: moeda, monitor_until: ate || null, notify_channel: canal || null,
      trip_name: viagem ? (viagens.find((v) => v.toLocaleLowerCase("pt-BR") === viagem.toLocaleLowerCase("pt-BR")) ?? viagem) : null,
      adults: adultos, cabins: cabines, cabin_type: tipoCabine, children_ages: idades,
      ...(flexivel ? { search: { ...f, regioes: f.regioes?.length ? f.regioes : ["mundo"], precoMax: null } } : {}),
      // Mudou o alerta: pode avisar de novo no próximo preço que bater.
      last_notified_at: null, last_notified_price: null,
      ...(m.status === "atingido" ? { status: "ativo" } : {}),
    });
  };
  const sel = "h-10 w-full rounded-md border bg-background px-2 text-sm";
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Pencil className="h-5 w-5 text-primary" aria-hidden />Editar alerta</DialogTitle></DialogHeader>
        <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
          <div><Label htmlFor="e-nome">Nome do alerta</Label><Input id="e-nome" value={nome} onChange={(e) => setNome(e.target.value)} /></div>

          {flexivel ? (
            <div className="space-y-3 rounded-lg border p-3">
              <p className="text-xs font-semibold">Busca monitorada</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Regiões">
                {REGIOES.map((r) => {
                  const on = (f.regioes ?? []).includes(r.id);
                  return (
                    <button key={r.id} type="button" aria-pressed={on} onClick={() => alternarRegiao(r.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${on ? `${COR_REGIAO[r.id]} border-transparent text-white` : "bg-background"}`}>{r.nome}</button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label htmlFor="e-de" className="text-xs">Embarque de</Label><Input id="e-de" type="date" value={f.de} onChange={(e) => set("de", e.target.value)} /></div>
                <div><Label htmlFor="e-ate2" className="text-xs">até</Label><Input id="e-ate2" type="date" value={f.ate} onChange={(e) => set("ate", e.target.value)} /></div>
                <div><Label htmlFor="e-nmin" className="text-xs">Noites (mín.)</Label><Input id="e-nmin" inputMode="numeric" placeholder="qualquer" value={f.noitesMin ?? ""} onChange={(e) => set("noitesMin", lerNoites(e.target.value))} /></div>
                <div><Label htmlFor="e-nmax" className="text-xs">Noites (máx.)</Label><Input id="e-nmax" inputMode="numeric" placeholder="qualquer" value={f.noitesMax ?? ""} onChange={(e) => set("noitesMax", lerNoites(e.target.value))} /></div>
                <div><Label htmlFor="e-cia" className="text-xs">Companhia</Label><Input id="e-cia" placeholder="Todas" value={f.companhia} onChange={(e) => set("companhia", e.target.value)} /></div>
                <div><Label htmlFor="e-navio" className="text-xs">Navio</Label><Input id="e-navio" placeholder="Todos" value={f.navio} onChange={(e) => set("navio", e.target.value)} /></div>
                <div><Label htmlFor="e-porto" className="text-xs">Porto de embarque</Label><Input id="e-porto" placeholder="Qualquer" value={f.porto} onChange={(e) => set("porto", e.target.value)} /></div>
                <div><Label htmlFor="e-dest" className="text-xs">Passar por / terminar em</Label><Input id="e-dest" placeholder="opcional" value={f.destino} onChange={(e) => set("destino", e.target.value)} /></div>
                <div><Label htmlFor="e-excl" className="text-xs">Evitar</Label><Input id="e-excl" placeholder="opcional" value={f.excluir} onChange={(e) => set("excluir", e.target.value)} /></div>
                <div><Label htmlFor="e-rap" className="text-xs">Tipo de roteiro</Label>
                  <select id="e-rap" className={sel} value={f.rapido} onChange={(e) => set("rapido", e.target.value as FiltrosBusca["rapido"])}>
                    {FILTROS_RAPIDOS.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
                  </select></div>
              </div>
            </div>
          ) : (
            <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">Alerta de uma saída fixa (navio e data). Para outra data ou navio, crie um alerta novo na busca.</p>
          )}

          <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="e-ad" className="text-xs">Adultos</Label><CampoNumero id="e-ad" min={1} max={12} value={adultos} onChange={setAdultos} /></div>
              <div><Label htmlFor="e-cab" className="text-xs">Cabines</Label><CampoNumero id="e-cab" min={1} max={6} value={cabines} onChange={setCabines} /></div>
              <div className="col-span-2"><Label htmlFor="e-tipo" className="text-xs">Tipo de cabine</Label>
                <select id="e-tipo" className={sel} value={tipoCabine} onChange={(e) => setTipoCabine(e.target.value as Monitorado["cabin_type"])}>
                  <option value="qualquer">Qualquer</option><option value="interna">Interna</option><option value="externa">Externa (janela)</option><option value="varanda">Com varanda</option><option value="suite">Suíte</option>
                </select></div>
            </div>
            <CriancasIdades id="e-criancas" idades={idades} onChange={setIdades} momento="no dia do embarque" />
          </div>

          <SalvarAlerta
            titulo="Alerta"
            alvo={{ valor: alvo, setValor: setAlvo, tipo: base, setTipo: setBase, simbolo: SIMBOLO[moeda] ?? moeda,
              opcoesTipo: OPCOES_BASE_ALVO }}
            canal={{ valor: canal, setValor: setCanal }}
            viagem={{ opcoes: opcoesViagem, sel: viagemSel, setSel: setViagemSel, nova: novaViagem, setNova: setNovaViagem }}
            monitorAte={{ valor: ate, setValor: setAte, min: hojeSP() }}
            botao={{ texto: "Salvar alterações", submit: true }}
          />
          <Button type="button" variant="outline" className="w-full" onClick={onFechar}>Cancelar</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Melhores ofertas ----------------

interface OfertaCruzeiro { m: Monitorado; saida: Saida; preco: Preco; sit: ReturnType<typeof situacaoAlerta> }

/** Até 5 saídas mais baratas (com preço e ainda por vir) de cada alerta ativo, coloridas pelo alvo daquele alerta. */
function ofertasDosAlertas(itens: Monitorado[], saidas: Saida[], precos: Preco[], hoje: string): OfertaCruzeiro[] {
  const porId = new Map(saidas.map((s) => [s.id, s]));
  const out: OfertaCruzeiro[] = [];
  for (const m of itens) {
    if (m.status === "pausado" || (m.monitor_until && m.monitor_until < hoje) || saidaRemovida(m)) continue;
    const candidatas = m.sailing_id
      ? [porId.get(m.sailing_id)].filter(Boolean) as Saida[]
      : (() => { const f = { ...FILTROS_PADRAO, ...m.search, precoMax: null } as FiltrosBusca; return filtrarSaidas(saidas, f, hoje); })();
    const comPreco = ordenarPorPreco(candidatas.filter((s) => s.kind !== "escala" && s.embark_date >= hoje && ultimoPreco(precos, s.id)), precos, m.target_basis === "dia_pessoa").slice(0, 5);
    for (const s of comPreco) {
      const preco = ultimoPreco(precos, s.id)!;
      out.push({ m, saida: s, preco, sit: situacaoAlerta(preco, m.target_price, m.target_basis, m.currency, m.adults + m.children_ages.length, m.cabins, s.nights) });
    }
  }
  return out.sort((a, b) => ordemReais(a.preco) - ordemReais(b.preco));
}

function MelhoresOfertas({ logado, itens, saidas, precos, onBuscar, onEntrar, onAlertar }: {
  logado: boolean; itens: Monitorado[]; saidas: Saida[]; precos: Preco[]; onBuscar: () => void; onEntrar: () => void; onAlertar: (s: Saida) => void;
}) {
  const hoje = hojeSP();
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("cruzeiros-ofertas-agrupar", "lista"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("cruzeiros-ofertas-agrupar", v); };
  const filtros = useFiltrosOfertas();
  const [aberto, setAberto] = useState<string | null>(null);
  const todas = useMemo(() => ofertasDosAlertas(itens, saidas, precos, hoje), [itens, saidas, precos, hoje]);
  const defFiltro = { viagem: (o: OfertaCruzeiro) => o.m.trip_name, destino: (o: OfertaCruzeiro) => o.saida.embark_port, situacao: (o: OfertaCruzeiro) => o.sit as string };
  const linhasF = linhasFiltro(todas, { ...defFiltro, rotuloSituacao: (k) => COR_SITUACAO[k as keyof typeof COR_SITUACAO]?.rotulo ?? k, rotuloDestino: "Saída" });
  const lista = aplicarFiltros(todas, filtros.sel, defFiltro);
  const temporada = useMemo(() => ordenarPorPreco(saidas.filter((s) => s.kind !== "escala" && s.embark_date >= hoje && ultimoPreco(precos, s.id)), precos).slice(0, 10), [saidas, precos, hoje]);

  const ordemSit = ["atingido", "perto", "acima", "sem_alvo", "nao_comparavel", "sem_preco"] as const;
  const grupos: { chave: string; titulo: string | null; itens: OfertaCruzeiro[] }[] =
    modo === "lista" ? [{ chave: "todos", titulo: null, itens: lista }]
    : modo === "situacao" ? ordemSit.map((k) => ({ chave: k, titulo: COR_SITUACAO[k].rotulo, itens: lista.filter((o) => o.sit === k) })).filter((g) => g.itens.length)
    : modo === "destino" ? [...new Set(lista.map((o) => o.saida.embark_port))].map((p) => ({ chave: p, titulo: `Saindo de ${p}`, itens: lista.filter((o) => o.saida.embark_port === p) }))
    : [...new Set(lista.map((o) => o.m.trip_name ?? ""))].map((t) => ({ chave: t || "__sem", titulo: t || "Sem grupo", itens: lista.filter((o) => (o.m.trip_name ?? "") === t) }));

  return (
    <div className="space-y-5">
      <section className="space-y-3" aria-labelledby="ofertas-alertas-cruzeiro">
        <div className="space-y-2 rounded-xl border bg-card/60 p-3">
          <h2 id="ofertas-alertas-cruzeiro" className="text-xl font-bold">Melhores ofertas dos seus alertas</h2>
          <p className="text-xs text-muted-foreground">Até 5 saídas mais baratas de cada alerta ativo, do menor preço para o maior. Preço "a partir de, por pessoa em cabine dupla", com fonte e data; atualizados toda segunda-feira.</p>
          {logado && !!itens.length && <>
            <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Porto de saída" />
            <FiltrosOfertas linhas={linhasF} {...filtros} />
          </>}
        </div>
        {!logado ? (
          <div className="rounded-xl border p-4 text-center text-sm">Para ver as ofertas dos seus alertas, <button type="button" className="text-blue-700 underline" onClick={onEntrar}>entre na sua conta</button>.</div>
        ) : !itens.length ? (
          <div className="rounded-xl border border-dashed p-5 text-center text-sm">
            <Tag className="mx-auto mb-2 h-8 w-8 text-primary" aria-hidden />
            <p className="font-medium">Crie um alerta de cruzeiro para ver as melhores ofertas aqui.</p>
            <Button className="mt-3" onClick={onBuscar}><Search className="mr-1 h-4 w-4" aria-hidden />Buscar cruzeiros</Button>
          </div>
        ) : !lista.length ? (
          <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">{filtros.ativos ? "Nenhuma oferta com esses filtros." : "Ainda sem preços confirmados para as saídas dos seus alertas."}</p>
        ) : grupos.map((g) => (
          <div key={g.chave} className="space-y-2">
            {g.titulo && (
              <div className="flex items-center justify-between rounded-md bg-sky-50 px-3 py-1.5 text-sm text-sky-950 shadow-sm">
                <span className="font-semibold">{g.titulo} <span className="font-normal">· {g.itens.length}</span></span>
              </div>
            )}
            <ul className="space-y-2">
              {g.itens.map((o) => {
                const k = `${o.m.id}-${o.saida.id}`;
                const cmp = compararAlvo(o.preco, o.m.target_price, o.m.target_basis, o.m.currency, o.m.adults + o.m.children_ages.length, o.m.cabins, o.saida.nights);
                const cor = COR_SITUACAO[o.sit];
                return (
                  <li key={k} className={`space-y-2 rounded-lg border-2 p-3 text-sm ${cor.cartao}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold leading-tight">{o.saida.ship} <span className="text-xs font-normal text-muted-foreground">· {o.saida.line}</span></p>
                        <p className="mt-0.5 text-xs"><b>{o.saida.embark_port}</b> → <b>{o.saida.disembark_port ?? "?"}</b> · {periodoSaida(o.saida)}</p>
                      </div>
                      <PrecoPill preco={o.preco} grande noites={o.saida.nights} base="total" pax={o.m.adults + o.m.children_ages.length} cabines={o.m.cabins} />
                    </div>
                    <p className={`text-xs font-medium ${cor.texto}`}>
                      {cor.rotulo}{cmp && cmp.comparavel ? ` · ${cmp.pct > 0 ? "+" : ""}${cmp.pct.toFixed(0)}% do alvo${cmp.estimado ? " (estimado)" : ""}` : ""}
                      {` · alerta: ${o.m.label}`}{modo !== "viagem" && o.m.trip_name ? ` · ${o.m.trip_name}` : ""}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground"><span>Fonte: {o.preco.source}</span><IdadePreco quando={o.preco.observed_at} limiteH={8 * 24} /></p>
                    <div className="flex flex-wrap gap-2">
                      {/* "Ver oferta" abre a compra desta saída (oficial / MSC na mesma data), não a página de onde veio o preço. */}
                      <a href={linkCompraSaida(o.saida, { adultos: o.m.adults, criancas: o.m.children_ages.length }).url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                        Ver oferta <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      </a>
                      {o.preco.source_url && <a href={o.preco.source_url} target="_blank" rel="noopener noreferrer" className="self-center text-xs text-blue-700 underline">Fonte do preço</a>}
                      <Button size="sm" variant="outline" onClick={() => setAberto(aberto === k ? null : k)}>{aberto === k ? "Fechar" : "Ver nos sites"}</Button>
                    </div>
                    {aberto === k && <LinksLista links={linksDaSaida(o.saida, { adultos: o.m.adults, criancas: o.m.children_ages.length })} />}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <section className="space-y-2" aria-labelledby="ofertas-temporada">
        <h2 id="ofertas-temporada" className="text-lg font-bold">Menores preços cadastrados</h2>
        <p className="text-xs text-muted-foreground">As 10 saídas mais baratas com preço confirmado (todas as regiões), para quem ainda não tem alerta.</p>
        {temporada.length ? (
          <ul className="space-y-2">{temporada.map((s) => <CartaoSaida key={s.id} s={s} precos={precos} pax={{ adultos: 2, criancas: 0 }} onAlertar={onAlertar} />)}</ul>
        ) : <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Ainda sem preços confirmados.</p>}
      </section>
    </div>
  );
}

// ---------------- Temporada ----------------

function Temporada({ navios, saidas, precos }: { navios: Navio[]; saidas: Saida[]; precos: Preco[] }) {
  const hoje = hojeSP();
  const ordenados = [...navios].sort((a, b) => (a.season_start ?? "9").localeCompare(b.season_start ?? "9"));
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Temporada 2026/27 na costa brasileira: quando cada navio chega e vai embora. Datas e preços com fonte; o robô semanal atualiza.</p>
      <ul className="space-y-2">
        {ordenados.map((n) => {
          const sit = SELO_SITUACAO_NAVIO[situacaoNavio(n, hoje)];
          const proximas = saidas.filter((s) => s.ship === n.ship && s.kind !== "escala" && s.embark_date >= hoje);
          const melhor = melhorPreco(proximas, precos);
          return (
            <li key={n.id} className="rounded-lg border bg-card p-3 text-sm shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1 font-semibold"><Ship className="h-4 w-4 text-primary" aria-hidden />{n.ship}</p>
                  <p className="text-xs text-muted-foreground">{n.line}</p>
                  <span className={`mt-1 inline-block rounded px-1.5 text-xs ${sit.c}`}>{sit.t}</span>
                </div>
                {melhor ? <PrecoPill preco={melhor.preco} noites={melhor.saida.nights} pax={2} /> : n.price_from && n.price_currency ? (
                  <PrecoPill preco={{ id: n.id, sailing_id: null, price: n.price_from, currency: n.price_currency, basis: "", source: "", source_url: n.price_source_url, observed_at: n.updated_at }} pax={2} />
                ) : null}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-xs">
                <span className="rounded bg-blue-50 px-2 py-1 text-blue-900">Chega: <b>{fmtData(n.season_start)}</b>{n.first_brazil_port ? ` (${n.first_brazil_port})` : ""}</span>
                <span className="rounded bg-orange-50 px-2 py-1 text-orange-900">Vai embora: <b>{fmtData(n.season_end)}</b></span>
              </div>
              {!!n.home_ports.length && <p className="mt-1 text-xs text-muted-foreground">Embarques: {n.home_ports.join(", ")} · {proximas.length} saída(s) futuras</p>}
              {melhor && <p className="text-[11px] text-muted-foreground">Menor preço: {melhor.saida.embark_port} {periodoSaida(melhor.saida)} · {melhor.preco.source} · {dataHora(melhor.preco.observed_at)}</p>}
              {n.notes && <details className="mt-1 text-xs text-muted-foreground"><summary className="cursor-pointer">Detalhes das fontes</summary><p className="mt-1">{n.notes}</p></details>}
              {n.source_url && <a className="text-xs text-blue-700 underline" href={n.source_url} target="_blank" rel="noopener noreferrer">Fonte das datas</a>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------- Página ----------------

type Aba = "buscar" | "alertas" | "ofertas" | "temporada";

export default function Cruzeiros() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  // Vindo de "Meus alertas", abre direto na aba pedida (uma vez).
  // Nova estrutura (igual nas 3 seções): Ofertas · Novo alerta · Meus alertas. A antiga aba Temporada fica
  // dentro de Ofertas ("Temporada: navios no Brasil", recolhível); pedido antigo de "temporada" abre Ofertas com ela aberta.
  const [abaInicial] = useState<Aba>(() => {
    try { const v = sessionStorage.getItem("cruzeiros-aba") as Aba | null; sessionStorage.removeItem("cruzeiros-aba"); return v ?? "ofertas"; } catch { return "ofertas"; }
  });
  const [aba, setAbaBruta] = useState<Aba>(abaInicial === "temporada" ? "ofertas" : abaInicial);
  const [temporadaAberta, setTemporadaAberta] = useState(abaInicial === "temporada");
  const setAba = (v: Aba) => { if (v === "temporada") { setTemporadaAberta(true); setAbaBruta("ofertas"); } else setAbaBruta(v); };

  useLinksCruzeiros(); // links que o verificador do site marcou como quebrados vão para o fim das listas
  const navios = useQuery({ queryKey: ["cruise-ships"], queryFn: async () => {
    const { data, error } = await db.from("cruise_ships").select("*");
    if (error) throw error;
    return (data ?? []) as Navio[];
  } });
  const saidasQ = useQuery({ queryKey: ["cruise-sailings"], queryFn: async () => {
    const { data, error } = await db.from("cruise_sailings").select("*").order("embark_date").limit(3000);
    if (error) throw error;
    return (data ?? []) as Saida[];
  } });
  const precosQ = useQuery({ queryKey: ["cruise-prices"], queryFn: async () => {
    const { data, error } = await db.from("cruise_prices").select("*").order("observed_at", { ascending: false }).limit(10000);
    if (error) throw error;
    return (data ?? []) as Preco[];
  } });
  const meus = useQuery({ queryKey: ["cruise-alerts", user?.id], enabled: !!user, queryFn: async () => {
    const { data, error } = await db.from("cruise_alerts").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as Monitorado[];
  } });

  const saidas = useMemo(() => saidasQ.data ?? [], [saidasQ.data]);
  // Recalcula ordem/filtros quando chega a cotação do Banco Central (dólar e euro convertidos para reais).
  const cambio = useCambio();
  const precos = useMemo(() => [...(precosQ.data ?? [])], [precosQ.data, cambio.taxas]); // eslint-disable-line react-hooks/exhaustive-deps

  const [f, setF] = useState<FiltrosBusca>({ ...FILTROS_PADRAO, regioes: ["brasil"] });
  const [noites, setNoites] = useState<(typeof NOITES)[number]["id"]>("todas");
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [aplicado, setAplicado] = useState<{ f: FiltrosBusca; em: string } | null>(null);
  const [agrupar, setAgrupar] = useState<Agrupamento>("mes");
  const [ordem, setOrdem] = useState<"data" | "preco">("data");
  const [adultos, setAdultos] = useState(2);
  const [cabines, setCabines] = useState(1);
  const [idades, setIdades] = useState<number[]>([]);
  const [tipoCabine, setTipoCabine] = useState<Monitorado["cabin_type"]>("qualquer");
  const [pedido, setPedido] = useState<PedidoAlerta | null>(null);
  const set = <K extends keyof FiltrosBusca>(k: K, v: FiltrosBusca[K]) => setF((x) => ({ ...x, [k]: v }));

  const hoje = hojeSP();
  const portosConhecidos = useMemo(() => [...new Set([...PORTOS_BRASIL, ...saidas.flatMap((s) => [s.embark_port, s.disembark_port ?? "", ...s.itinerary])].filter(Boolean))].sort(), [saidas]);
  // Companhias e navios com saídas futuras (com a quantidade), para as listas da busca.
  const futuras = useMemo(() => saidas.filter((s) => s.kind !== "escala" && s.embark_date >= hojeSP()), [saidas]);
  const naviosLista = useMemo(() => {
    const m = new Map<string, { nome: string; cia: string; qtd: number }>();
    for (const s of futuras) { const n = m.get(s.ship) ?? { nome: s.ship, cia: s.line, qtd: 0 }; n.qtd++; m.set(s.ship, n); }
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [futuras]);
  const ciasComSaidas = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of futuras) m.set(s.line, (m.get(s.line) ?? 0) + 1);
    return [...m.entries()].map(([nome, qtd]) => ({ nome, qtd })).sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome));
  }, [futuras]);
  const companhias = useMemo(() => [...new Set(["MSC", "Costa", "Royal Caribbean", "Norwegian", "Celebrity", "Princess", "Carnival", "Disney", "Holland America", "Cunard", "Virgin Voyages", ...saidas.map((s) => s.line)])].sort(), [saidas]);
  const ciasSemSaidas = useMemo(() => companhias.filter((c) => !ciasComSaidas.some((x) => norm(x.nome) === norm(c))), [companhias, ciasComSaidas]);
  const meses = useMemo(() => [...new Set(saidas.filter((s) => s.embark_date >= hoje).map((s) => s.embark_date.slice(0, 7)))].sort().slice(0, 8), [saidas, hoje]);

  const resultado = useMemo(() => {
    if (!aplicado) return [];
    const base = filtrarPorPreco(filtrarSaidas(saidas, aplicado.f, hoje), precos, aplicado.f.precoMax, aplicado.f.moedaMax);
    return ordem === "preco" ? ordenarPorPreco(base, precos) : base;
  }, [aplicado, saidas, precos, hoje, ordem]);
  const melhor = useMemo(() => melhorPreco(resultado.filter((s) => s.kind !== "escala"), precos), [resultado, precos]);
  const pax = { adultos, criancas: idades.length };

  const alternarRegiao = (r: RegiaoId) => {
    const atual = f.regioes ?? [];
    if (r === "mundo") return set("regioes", ["mundo"]);
    const sem = atual.filter((x) => x !== "mundo");
    set("regioes", sem.includes(r) ? sem.filter((x) => x !== r) : [...sem, r]);
  };
  const escolherNoites = (id: (typeof NOITES)[number]["id"]) => {
    const n = NOITES.find((x) => x.id === id)!;
    setNoites(id);
    setF((x) => ({ ...x, noitesMin: n.min, noitesMax: n.max }));
  };
  const periodoRapido = (de: string, ate: string) => setF((x) => ({ ...x, de, ate }));

  const montarFiltros = (): FiltrosBusca | null => {
    if (f.de && f.ate && f.ate < f.de) { toast.error("A data final é antes da inicial."); return null; }
    // Sem "Preço até" na busca (Daniel): o valor fica só no "Criar alerta" (Avisar abaixo de).
    return { ...f, regioes: f.regioes?.length ? f.regioes : ["mundo"], precoMax: null, moedaMax: cambio.exibir };
  };
  const buscar = () => {
    const ff = montarFiltros();
    if (!ff) return;
    setAplicado({ f: ff, em: new Date().toISOString() });
    qc.invalidateQueries({ queryKey: ["cruise-prices"] });
    setTimeout(() => document.getElementById("resultados")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const pedirAlerta = (s: Saida | null) => {
    if (!user) return setAuthOpen(true);
    if (!idadesOk(idades)) return void toast.error("Escolha a idade de cada criança em Passageiros e cabines.");
    const ff = s ? null : montarFiltros(); // sempre o que está na tela agora
    if (!s && !ff) return;
    setPedido({ saida: s, filtros: ff });
  };

  const salvarAlerta = async (d: { alvo: number | null; base: Monitorado["target_basis"]; moeda: string; viagem: string | null; ate: string | null; nome: string; canal: string }) => {
    if (!user || !pedido) return;
    const s = pedido.saida;
    const ult = s ? ultimoPreco(precos, s.id)
      : pedido.filtros ? melhorPreco(filtrarPorPreco(filtrarSaidas(saidas, pedido.filtros, hoje).filter((x) => x.kind !== "escala"), precos, pedido.filtros.precoMax, pedido.filtros.moedaMax), precos)?.preco ?? null : null;
    const { error } = await db.from("cruise_alerts").insert({
      user_id: user.id, sailing_id: s?.id ?? null, label: d.nome, search: pedido.filtros ?? {}, adults: adultos, children_ages: idades, cabins: cabines,
      cabin_type: tipoCabine, target_price: d.alvo, target_basis: d.base, currency: d.moeda, monitor_until: d.ate, notify_channel: d.canal || null,
      trip_name: d.viagem ? ((meus.data ?? []).map((x) => x.trip_name).find((v) => v && v.toLocaleLowerCase("pt-BR") === d.viagem!.toLocaleLowerCase("pt-BR")) ?? d.viagem) : null,
      last_price: ult?.price ?? null, last_price_currency: ult?.currency ?? null, last_checked_at: ult ? ult.observed_at : null,
    });
    if (error) return void toast.error(error.message.includes("Limite") ? "Limite de 30 alertas de cruzeiro." : "Não foi possível salvar o alerta.");
    toast.success("Alerta criado! Veja em Meus alertas.");
    setPedido(null);
    qc.invalidateQueries({ queryKey: ["cruise-alerts"] });
  };

  const naBr = (navios.data ?? []).filter((n) => situacaoNavio(n, hoje) === "no_brasil").length;
  const melhorTemporada = useMemo(() => melhorPreco(saidas.filter((s) => s.kind !== "escala" && s.embark_date >= hoje), precos), [saidas, precos, hoje]);
  const qtdAlertas = meus.data?.length ?? 0;
  const ofertasCruzeiro = useMemo(() => ofertasDosAlertas(meus.data ?? [], saidas, precos, hoje), [meus.data, saidas, precos, hoje]);
  const atingidosCruzeiro = useMemo(() => avaliarAlertas(meus.data ?? [], saidas, precos, hoje).filter((a) => !a.encerrado && a.m.status !== "pausado"
    && situacaoAlerta(a.preco, a.m.target_price, a.m.target_basis, a.m.currency, a.m.adults + a.m.children_ages.length, a.m.cabins, a.saida?.nights) === "atingido").length, [meus.data, saidas, precos, hoje]);
  const erro = navios.error || saidasQ.error || precosQ.error;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />
      <main className="mx-auto max-w-3xl space-y-4 px-3 pb-16 sm:px-4">
        <HeroSecao cor="cruzeiros" Icone={Ship} titulo="Cruzeiros" subtitulo="Veja preços, compare e crie alertas. Brasil primeiro, mundo todo nos links." numeros={[
          { valor: naBr, rotulo: "navios no Brasil agora" },
          { valor: saidas.filter((s) => s.kind !== "escala" && s.embark_date >= hoje).length, rotulo: "saídas cadastradas" },
          { valor: melhorTemporada ? fmtPreco(melhorTemporada.preco.price, melhorTemporada.preco.currency) : "—", rotulo: "menor preço/pessoa" },
        ]} />

        <AbasSecao<Aba> rotulo="Seções de cruzeiros" ativa={aba} onChange={setAba} abas={[
          { id: "ofertas", nome: "Ofertas", Icone: Tag, selo: user ? ofertasCruzeiro.length : null, seloDestaque: ofertasCruzeiro.filter((o) => o.sit === "atingido").length, corSelo: "bg-emerald-600" },
          { id: "buscar", nome: "Novo alerta", Icone: Plus },
          { id: "alertas", nome: "Meus alertas", Icone: Bell, selo: user ? qtdAlertas : null, seloDestaque: atingidosCruzeiro, corSelo: "bg-blue-600" },
        ]} />

        {erro && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar o calendário agora. Os links de busca continuam funcionando.</p>}

        {aba === "buscar" && (
          <>
            <section className="space-y-4 rounded-xl border bg-card p-3 shadow-sm">
              <div className="space-y-2">
                <p className="flex items-center gap-1 text-sm font-semibold"><MapPin className="h-4 w-4 text-primary" aria-hidden />Para onde? <span className="font-normal text-muted-foreground">(pode marcar várias)</span></p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Regiões">
                  {REGIOES.map((r) => {
                    const on = (f.regioes ?? []).includes(r.id);
                    return (
                      <button key={r.id} type="button" aria-pressed={on} onClick={() => alternarRegiao(r.id)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? `${COR_REGIAO[r.id]} border-transparent text-white` : "bg-background"}`}>
                        {r.nome}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1 text-sm font-semibold"><CalendarDays className="h-4 w-4 text-primary" aria-hidden />Quando?</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="rounded-full border px-3 py-1 text-xs" onClick={() => periodoRapido(hoje, somaDias(hoje, 30))}>Próximos 30 dias</button>
                  {meses.map((m) => (
                    <button key={m} type="button" aria-pressed={f.de === `${m}-01` && f.ate === fimDoMes(m)} onClick={() => periodoRapido(`${m}-01`, fimDoMes(m))}
                      className={`rounded-full border px-3 py-1 text-xs ${f.de === `${m}-01` && f.ate === fimDoMes(m) ? "border-primary bg-primary text-primary-foreground" : ""}`}>
                      {`${nomeMes(m).slice(0, 3)}/${m.slice(0, 4)}`}
                    </button>
                  ))}
                  <button type="button" className="rounded-full border px-3 py-1 text-xs" onClick={() => periodoRapido("", "")}>Qualquer data</button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label htmlFor="c-de" className="text-xs">Embarque de</Label><Input id="c-de" type="date" value={f.de} onChange={(e) => set("de", e.target.value)} /></div>
                  <div><Label htmlFor="c-ate" className="text-xs">até</Label><Input id="c-ate" type="date" value={f.ate} onChange={(e) => set("ate", e.target.value)} /></div>
                </div>
                <Segmentado rotulo="Duração" valor={noites} onChange={(v) => escolherNoites(v as (typeof NOITES)[number]["id"])} opcoes={NOITES.map((n) => ({ id: n.id, nome: n.nome }))} />
              </div>

              <div className="space-y-2">
                <p className="flex items-center gap-1 text-sm font-semibold"><Ship className="h-4 w-4 text-primary" aria-hidden />Companhia e navio <span className="font-normal text-muted-foreground">(opcional)</span></p>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label htmlFor="c-cia" className="text-xs">Companhia</Label>
                    <select id="c-cia" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.companhia}
                      onChange={(e) => setF((x) => ({ ...x, companhia: e.target.value, navio: x.navio && naviosLista.find((n) => n.nome === x.navio)?.cia !== e.target.value ? "" : x.navio }))}>
                      <option value="">Todas</option>
                      {ciasComSaidas.map((c) => <option key={c.nome} value={c.nome}>{c.nome} ({c.qtd})</option>)}
                      {!!ciasSemSaidas.length && <optgroup label="Sem saídas cadastradas (só nos links)">{ciasSemSaidas.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>}
                    </select></div>
                  <div><Label htmlFor="c-navio" className="text-xs">Navio</Label>
                    <select id="c-navio" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.navio}
                      onChange={(e) => { const n = naviosLista.find((x) => x.nome === e.target.value); setF((x) => ({ ...x, navio: e.target.value, companhia: n ? n.cia : x.companhia })); }}>
                      <option value="">{f.companhia ? `Todos da ${f.companhia}` : "Todos"}</option>
                      {naviosLista.filter((n) => !f.companhia || n.cia === f.companhia).map((n) => <option key={n.nome} value={n.nome}>{n.nome}{f.companhia ? "" : ` · ${n.cia}`} ({n.qtd})</option>)}
                    </select></div>
                </div>
                {(f.companhia || f.navio) && <button type="button" className="text-xs text-blue-700 underline" onClick={() => setF((x) => ({ ...x, companhia: "", navio: "" }))}>Limpar companhia e navio</button>}
              </div>

              <button type="button" className="flex w-full items-center justify-between rounded-md bg-muted px-3 py-2 text-sm" aria-expanded={maisFiltros} onClick={() => setMaisFiltros(!maisFiltros)}>
                <span className="flex items-center gap-1"><SlidersHorizontal className="h-4 w-4" aria-hidden />Mais filtros: porto, roteiro, passageiros</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${maisFiltros ? "rotate-180" : ""}`} aria-hidden />
              </button>
              {maisFiltros && (
                <div className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div><Label htmlFor="c-porto" className="text-xs">Porto de embarque (qualquer do mundo)</Label><Input id="c-porto" list="c-portos" placeholder="Ex.: Santos, Miami, Barcelona" value={f.porto} onChange={(e) => set("porto", e.target.value)} /></div>
                    <div><Label htmlFor="c-destino" className="text-xs">Passar por / terminar em</Label><Input id="c-destino" list="c-portos" placeholder="Ex.: Salvador, Lisboa" value={f.destino} onChange={(e) => set("destino", e.target.value)} /></div>
                    <div><Label htmlFor="c-excluir" className="text-xs">Evitar</Label><Input id="c-excluir" list="c-portos" placeholder="opcional" value={f.excluir} onChange={(e) => set("excluir", e.target.value)} /></div>
                    <datalist id="c-portos">{portosConhecidos.map((p) => <option key={p} value={p} />)}</datalist>
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Tipo de roteiro">
                    {FILTROS_RAPIDOS.map((r) => (
                      <button key={r.id} type="button" aria-pressed={f.rapido === r.id} onClick={() => set("rapido", r.id)}
                        className={`rounded-full border px-2.5 py-1 text-xs ${f.rapido === r.id ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{r.nome}</button>
                    ))}
                  </div>
                  <div className="space-y-2 rounded-md bg-muted/50 p-2">
                    <p className="flex items-center gap-1 text-sm font-medium"><Users className="h-4 w-4" aria-hidden />Passageiros e cabines</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div><Label htmlFor="c-ad" className="text-xs">Adultos</Label><CampoNumero id="c-ad" min={1} max={12} value={adultos} onChange={setAdultos} /></div>
                      <div><Label htmlFor="c-cab" className="text-xs">Cabines</Label><CampoNumero id="c-cab" min={1} max={6} value={cabines} onChange={setCabines} /></div>
                      <div className="col-span-2"><Label htmlFor="c-tipo" className="text-xs">Tipo de cabine</Label>
                        <select id="c-tipo" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={tipoCabine} onChange={(e) => setTipoCabine(e.target.value as Monitorado["cabin_type"])}>
                          <option value="qualquer">Qualquer</option><option value="interna">Interna</option><option value="externa">Externa (janela)</option><option value="varanda">Com varanda</option><option value="suite">Suíte</option>
                        </select></div>
                    </div>
                    <CriancasIdades id="c-criancas" idades={idades} onChange={setIdades} momento="no dia do embarque" />
                    {adultos + idades.length > cabines * 4 && <p className="text-xs text-amber-700">Mais de 4 pessoas por cabine costuma não ser permitido; aumente as cabines.</p>}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button className="text-base font-bold" size="lg" onClick={buscar}><Search className="mr-2 h-5 w-5" aria-hidden />BUSCAR AGORA</Button>
                <Button size="lg" variant="outline" className="border-primary text-primary" onClick={() => pedirAlerta(null)}><Bell className="mr-2 h-5 w-5" aria-hidden />Alertar esta busca</Button>
              </div>
            </section>

            {aplicado && (
              <section id="resultados" className="space-y-3">
                <div className="rounded-xl border bg-card p-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{resultado.length} saída(s) encontradas</p>
                      <p className="text-xs text-muted-foreground">{resumoFiltros(aplicado.f)}</p>
                    </div>
                    {melhor && (
                      <div className="text-right">
                        <p className="text-[11px] text-muted-foreground">Melhor preço</p>
                        <PrecoPill preco={melhor.preco} grande noites={melhor.saida.nights} pax={pax.adultos + pax.criancas} />
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">Agrupar:</span>
                    <Segmentado rotulo="Agrupar resultados" valor={agrupar} onChange={(v) => setAgrupar(v as Agrupamento)} opcoes={AGRUPAMENTOS} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">Ordenar:</span>
                    <Segmentado rotulo="Ordenar" valor={ordem} onChange={(v) => setOrdem(v as "data" | "preco")} opcoes={[{ id: "data", nome: "Data" }, { id: "preco", nome: "Menor preço" }]} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                    {(Object.keys(COR_TIPO) as (keyof typeof COR_TIPO)[]).map((k) => <span key={k} className={`rounded px-1.5 ${COR_TIPO[k].selo}`}>{ROTULO_TIPO[k]}</span>)}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">Consultado em {dataHora(aplicado.em)}. Preço "a partir de", por pessoa em cabine dupla, pode não valer para sua ocupação — confirme no site.</p>
                </div>

                {!resultado.length && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhuma saída cadastrada com esses filtros. Use os links abaixo — eles cobrem o mundo todo — ou crie um alerta para esta busca.</p>}
                {agruparSaidas(resultado, agrupar).map((g) => {
                  const mg = melhorPreco(g.itens.filter((s) => s.kind !== "escala"), precos);
                  return (
                    <div key={g.chave} className="space-y-2">
                      {g.titulo && (
                        <div className="sticky top-16 z-10 flex items-center justify-between gap-2 rounded-md bg-sky-50 px-3 py-1.5 text-sm text-sky-950 shadow-sm">
                          <span className="font-semibold">{g.titulo} <span className="font-normal">· {g.itens.length}</span></span>
                          {mg && <span className="text-xs">desde <b>{fmtPreco(mg.preco.price, mg.preco.currency)}</b></span>}
                        </div>
                      )}
                      <ul className="space-y-2">{g.itens.map((s) => <CartaoSaida key={s.id} s={s} precos={precos} pax={pax} onAlertar={pedirAlerta} />)}</ul>
                    </div>
                  );
                })}

                <details className="rounded-xl border bg-card p-3 shadow-sm" open={!resultado.length}>
                  <summary className="cursor-pointer text-sm font-semibold">Buscar no mundo todo (Vacations To Go, companhias e comparadores)</summary>
                  <div className="mt-2"><LinksLista links={linksDeBusca(aplicado.f, pax)} /></div>
                </details>
              </section>
            )}
          </>
        )}

        {aba === "alertas" && (user ? meus.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando seus alertas…</p>
        ) : meus.isError ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar seus alertas. <button type="button" className="underline" onClick={() => meus.refetch()}>Tentar de novo</button></div>
        ) : (
          <MeusAlertas itens={meus.data ?? []} saidas={saidas} precos={precos} onMudou={() => qc.invalidateQueries({ queryKey: ["cruise-alerts"] })} onBuscar={() => setAba("buscar")}
            onRecarregar={async () => {
              const [sq, pq] = await Promise.all([saidasQ.refetch(), precosQ.refetch()]);
              if (sq.isError || pq.isError) throw new Error("sem conexão");
              return { saidas: sq.data ?? saidas, precos: pq.data ?? precos };
            }} />
        ) : (
          <div className="rounded-lg border p-4 text-center text-sm">
            Para criar e ver alertas, <button type="button" className="text-blue-700 underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.
          </div>
        ))}

        {aba === "ofertas" && <MelhoresOfertas logado={!!user} itens={meus.data ?? []} saidas={saidas} precos={precos} onBuscar={() => setAba("buscar")} onEntrar={() => setAuthOpen(true)} onAlertar={pedirAlerta} />}
        {aba === "ofertas" && (
          <section className="rounded-xl border bg-card/40">
            <button type="button" aria-expanded={temporadaAberta} onClick={() => setTemporadaAberta((v) => !v)}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Anchor className="h-5 w-5 shrink-0 text-teal-700" aria-hidden />
              <span className="flex-1"><span className="block text-base font-bold">Temporada: navios no Brasil</span>
                <span className="block text-xs text-muted-foreground">{naBr ? `${naBr} navio${naBr === 1 ? "" : "s"} na costa agora · ` : ""}quando chegam e quando vão embora</span></span>
              <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${temporadaAberta ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {temporadaAberta && <div className="border-t p-2 sm:p-3"><Temporada navios={navios.data ?? []} saidas={saidas} precos={precos} /></div>}
          </section>
        )}

        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Como funciona e limites</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Calendário e preços vêm de fontes públicas, sempre com link e data. Nada é inventado.</li>
            <li>Toda segunda-feira o site relê os preços "a partir de" nas fontes; todo dia compara com os seus alvos e avisa.</li>
            <li>Destino flexível: marque várias regiões (ex.: América do Sul + Mediterrâneo) e crie um alerta para a busca inteira.</li>
            <li>Preços em dólar vêm de sites internacionais; para comparar com o alvo em reais usamos o câmbio oficial do Banco Central.</li>
            <li>Ofertas com desconto: Vacations To Go (90-Day Ticker) nos links dos resultados.</li>
          </ul>
        </details>
      </main>
      {pedido && (
        <DialogoAlerta key={pedido.saida?.id ?? "busca"} pedido={pedido} viagens={[...new Set((meus.data ?? []).map((m) => m.trip_name).filter(Boolean) as string[])]}
          pax={{ adultos, idades, cabines, tipo: tipoCabine }} precoAtual={pedido.saida ? ultimoPreco(precos, pedido.saida.id)
            : pedido.filtros ? melhorPreco(filtrarPorPreco(filtrarSaidas(saidas, pedido.filtros, hoje).filter((x) => x.kind !== "escala"), precos, pedido.filtros.precoMax, pedido.filtros.moedaMax), precos)?.preco ?? null : null}
          alvoSugerido={(() => { const f = pedido.filtros ?? aplicado?.f; return f?.precoMax ? { valor: f.precoMax, moeda: f.moedaMax ?? "BRL" } : null; })()}
          onFechar={() => setPedido(null)} onSalvar={salvarAlerta} />
      )}
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}
