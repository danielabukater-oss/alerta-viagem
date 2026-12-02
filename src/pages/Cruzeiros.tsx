// Página /cruzeiros — fácil de ver preços e criar alertas.
// Abas: Buscar (destino flexível por regiões, período, noites, preço até) · Meus alertas (agrupados) · Ofertas · Temporada.
// Preços sempre com fonte, moeda, base ("a partir de, por pessoa em cabine dupla") e data. Nada é inventado.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Anchor, Bell, Tag, CalendarDays, ChevronDown, ExternalLink, Layers, List, MapPin, Pause, Play, Search, Ship, SlidersHorizontal, Trash2, Ungroup, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import CampoNumero from "@/components/CampoNumero";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import { supabase } from "@/integrations/supabase/client";
import { AbasSecao, ChaveAgrupar, gravarPreferencia, lerPreferencia, type ModoAgrupar } from "@/components/PriceVisuals";
import { useAuth } from "@/hooks/useAuth";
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
  filtrarPorPreco,
  filtrarSaidas,
  fmtData,
  fmtPreco,
  lerValor,
  linksDaSaida,
  linksDeBusca,
  melhorPreco,
  nomeMes,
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

function PrecoPill({ preco, grande = false }: { preco: Preco | null; grande?: boolean }) {
  if (!preco) return <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">Preço não confirmado</span>;
  return (
    <span className={`inline-flex flex-col rounded-md ${preco.currency === "BRL" ? "bg-emerald-600" : "bg-sky-700"} px-2.5 py-1 text-white`}>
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
              <><b>{s.embark_port}</b> {fmtData(s.embark_date)} → <b>{s.disembark_port ?? "?"}</b> {fmtData(s.disembark_date)}{s.nights ? ` · ${s.nights} noites` : ""}</>
            )}
          </p>
        </div>
        {s.kind !== "escala" && <PrecoPill preco={h?.atual ?? null} />}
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

function DialogoAlerta({ pedido, viagens, pax, precoAtual, onFechar, onSalvar }: {
  pedido: PedidoAlerta;
  viagens: string[];
  pax: { adultos: number; idades: number[]; cabines: number; tipo: Monitorado["cabin_type"] };
  precoAtual: Preco | null;
  onFechar: () => void;
  onSalvar: (d: { alvo: number | null; base: Monitorado["target_basis"]; moeda: string; viagem: string | null; ate: string | null; nome: string }) => Promise<void>;
}) {
  const s = pedido.saida;
  const nomePadrao = s ? `${s.ship} · ${s.embark_port} ${fmtData(s.embark_date)}` : resumoFiltros(pedido.filtros);
  const [nome, setNome] = useState(nomePadrao);
  const [alvo, setAlvo] = useState("");
  const [base, setBase] = useState<Monitorado["target_basis"]>("pessoa");
  const [moeda, setMoeda] = useState(precoAtual?.currency ?? "BRL");
  const [viagem, setViagem] = useState("");
  const [ate, setAte] = useState(() => {
    const sugerida = s ? somaDias(s.embark_date, -1) : pedido.filtros?.ate || "";
    return sugerida && sugerida < hojeSP() ? hojeSP() : sugerida;
  });
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    const valor = alvo.trim() ? lerValor(alvo) : null;
    if (alvo.trim() && valor === null) return void toast.error("Preço-alvo inválido. Ex.: 1.500 ou 1500,00");
    setSalvando(true);
    await onSalvar({ alvo: valor, base, moeda, viagem: viagem.trim() || null, ate: ate || null, nome: nome.trim() || nomePadrao });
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
          <div className="grid grid-cols-3 gap-2">
            <div><Label htmlFor="a-alvo">Avisar abaixo de</Label><Input id="a-alvo" inputMode="decimal" placeholder="opcional" value={alvo} onChange={(e) => setAlvo(e.target.value)} /></div>
            <div><Label htmlFor="a-base">Por</Label>
              <select id="a-base" className="h-10 w-full rounded-md border bg-background px-2" value={base} onChange={(e) => setBase(e.target.value as Monitorado["target_basis"])}>
                <option value="pessoa">pessoa</option><option value="cabine">cabine</option><option value="total">total</option>
              </select></div>
            <div><Label htmlFor="a-moeda">Moeda</Label>
              <select id="a-moeda" className="h-10 w-full rounded-md border bg-background px-2" value={moeda} onChange={(e) => setMoeda(e.target.value)}>
                <option>BRL</option><option>USD</option><option>EUR</option>
              </select></div>
          </div>
          <div><Label htmlFor="a-ate">Monitorar até</Label><Input id="a-ate" type="date" min={hojeSP()} value={ate} onChange={(e) => setAte(e.target.value)} />
            <p className="mt-0.5 text-[11px] text-muted-foreground">Depois dessa data o alerta fica como encerrado (não some).</p></div>
          <div>
            <Label htmlFor="a-viagem">Grupo (opcional)</Label>
            <Input id="a-viagem" list="viagens-cruzeiro" placeholder="Ex.: Férias janeiro, Europa 2027" value={viagem} onChange={(e) => setViagem(e.target.value)} />
            <datalist id="viagens-cruzeiro">{viagens.map((v) => <option key={v} value={v} />)}</datalist>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {pax.adultos} adulto(s){pax.idades.length ? ` + crianças de ${pax.idades.join(", ")} anos` : ""} · {pax.cabines} cabine(s) · cabine {pax.tipo}.
            As fontes publicam "a partir de, por pessoa em cabine dupla"; por cabine/total a comparação é estimada.
          </p>
          <Button className="w-full" size="lg" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar alerta"}</Button>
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
function avaliarAlertas(itens: Monitorado[], saidas: Saida[], precos: Preco[], hoje: string) {
  const porId = new Map(saidas.map((s) => [s.id, s]));
  return itens.map((m) => {
    const encerrado = !!m.monitor_until && m.monitor_until < hoje;
    if (m.sailing_id) {
      const s = porId.get(m.sailing_id);
      return { m, saida: s ?? null, preco: s ? ultimoPreco(precos, s.id) : null, qtd: s ? 1 : 0, encerrado };
    }
    const f = { ...FILTROS_PADRAO, ...m.search } as FiltrosBusca;
    const casa = filtrarPorPreco(filtrarSaidas(saidas, f, hoje).filter((s) => s.kind !== "escala"), precos, f.precoMax, f.moedaMax);
    // Melhor preço na moeda do alerta (para comparar com o alvo); se não houver, o melhor geral.
    const naMoeda = casa.filter((s) => ultimoPreco(precos, s.id)?.currency === m.currency);
    const melhor = melhorPreco(naMoeda.length ? naMoeda : casa, precos);
    return { m, saida: melhor?.saida ?? null, preco: melhor?.preco ?? null, qtd: casa.length, encerrado };
  });
}

type AgrupaAlertas = "viagem" | "situacao" | "lista";

function MeusAlertas({ itens, saidas, precos, onMudou, onBuscar }: { itens: Monitorado[]; saidas: Saida[]; precos: Preco[]; onMudou: () => void; onBuscar: () => void }) {
  const [modo, setModo] = useState<AgrupaAlertas>(() => {
    try { return (localStorage.getItem("cruzeiros-agrupar-alertas") as AgrupaAlertas) || "viagem"; } catch { return "viagem"; }
  });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const mudarModo = (v: AgrupaAlertas) => { setModo(v); try { localStorage.setItem("cruzeiros-agrupar-alertas", v); } catch { /* ignora */ } };
  const hoje = hojeSP();
  const viagens = [...new Set(itens.map((i) => i.trip_name).filter(Boolean) as string[])];

  const avaliado = useMemo(() => avaliarAlertas(itens, saidas, precos, hoje), [itens, precos, saidas, hoje]);

  const atualizar = async (ids: string[], campos: Record<string, unknown>, ok: string) => {
    const { error } = await db.from("cruise_alerts").update(campos).in("id", ids);
    if (error) return toast.error("Não foi possível salvar.");
    toast.success(ok);
    setSel(new Set());
    onMudou();
  };
  const excluir = async (m: Monitorado) => {
    if (!confirm(`Excluir o alerta "${m.label}"?`)) return;
    const { error } = await db.from("cruise_alerts").delete().eq("id", m.id);
    if (error) return toast.error("Não foi possível excluir.");
    setSel((x) => { const n = new Set(x); n.delete(m.id); return n; });
    toast.success("Alerta excluído");
    onMudou();
  };
  const editarAlvo = (m: Monitorado) => {
    const v = prompt(`Avisar abaixo de quanto (por ${m.target_basis}, em ${m.currency})? Vazio = sem alvo.`, m.target_price ? String(m.target_price) : "");
    if (v === null) return;
    const n = v.trim() ? lerValor(v) : null;
    if (v.trim() && n === null) return toast.error("Valor inválido. Ex.: 1.500 ou 1500,00");
    atualizar([m.id], { target_price: n, status: m.status === "atingido" ? "ativo" : m.status }, "Alvo atualizado");
  };
  const editarPeriodo = (m: Monitorado) => {
    const v = prompt("Monitorar até (AAAA-MM-DD). Vazio = sem data final.", m.monitor_until ?? "");
    if (v === null) return;
    if (v.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return toast.error("Use o formato AAAA-MM-DD, ex.: 2027-02-28");
    atualizar([m.id], { monitor_until: v.trim() || null }, "Período atualizado");
  };
  const mover = (m: Monitorado) => {
    const nome = prompt(`Mover "${m.label}" para qual grupo? (vazio = sem grupo)\nGrupos: ${viagens.join(", ") || "nenhum"}`, m.trip_name ?? "");
    if (nome === null) return;
    atualizar([m.id], { trip_name: nome.trim() || null }, "Movido");
  };
  const agruparSelecionados = () => {
    const nome = prompt(`Nome do grupo para ${sel.size} alerta(s):`, viagens[0] ?? "");
    if (nome?.trim()) atualizar([...sel], { trip_name: nome.trim() }, "Agrupado");
  };

  const cartao = (a: (typeof avaliado)[number]) => {
    const { m, saida, preco, qtd, encerrado } = a;
    const pax = m.adults + m.children_ages.length;
    const sit = encerrado ? "sem_preco" : situacaoAlerta(preco, m.target_price, m.target_basis, m.currency, pax, m.cabins);
    const cor = COR_SITUACAO[sit];
    const cmp = compararAlvo(preco, m.target_price, m.target_basis, m.currency, pax, m.cabins);
    return (
      <li key={m.id} className={`space-y-2 rounded-lg border-2 p-3 text-sm ${cor.cartao} ${m.status === "pausado" || encerrado ? "opacity-60" : ""}`}>
        <div className="flex items-start gap-2">
          <input type="checkbox" aria-label={`Selecionar ${m.label}`} className="mt-1 h-4 w-4" checked={sel.has(m.id)} onChange={(e) => {
            const n = new Set(sel); if (e.target.checked) n.add(m.id); else n.delete(m.id); setSel(n);
          }} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">{m.label}</p>
            <p className={`text-xs font-medium ${cor.texto}`}>
              {encerrado ? "Encerrado" : m.status === "pausado" ? "Pausado" : cor.rotulo}
              {cmp && cmp.comparavel && !encerrado && m.status !== "pausado" ? ` · ${cmp.pct > 0 ? "+" : ""}${cmp.pct.toFixed(0)}% do alvo${cmp.estimado ? " (estimado)" : ""}` : ""}
            </p>
          </div>
          <PrecoPill preco={preco} grande />
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span>Alvo: <b className="text-foreground">{m.target_price ? `${fmtPreco(m.target_price, m.currency)} / ${m.target_basis}` : "—"}</b></span>
          <span>Até: <b className="text-foreground">{m.monitor_until ? fmtData(m.monitor_until) : "sem data"}</b></span>
          {!m.sailing_id && <span className="col-span-2">{qtd} saída(s) combinam · melhor: {saida ? `${saida.ship}, ${saida.embark_port} ${fmtData(saida.embark_date)}` : "—"}</span>}
          {m.sailing_id && saida && <span className="col-span-2">{saida.embark_port} {fmtData(saida.embark_date)} → {saida.disembark_port ?? "?"}{saida.nights ? ` · ${saida.nights} noites` : ""}</span>}
          <span className="col-span-2">{m.adults} adulto(s){m.children_ages.length ? ` + ${m.children_ages.length} criança(s)` : ""} · {m.cabins} cabine(s){modo !== "viagem" && m.trip_name ? ` · Grupo: ${m.trip_name}` : ""}</span>
          {preco && <span className="col-span-2">Fonte: {preco.source} · {dataHora(preco.observed_at)} · próxima checagem: domingo</span>}
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => editarAlvo(m)}>Alvo</Button>
          <Button size="sm" variant="outline" onClick={() => editarPeriodo(m)}><CalendarDays className="mr-1 h-3.5 w-3.5" aria-hidden />Período</Button>
          <Button size="sm" variant="outline" onClick={() => mover(m)}>Mover</Button>
          <Button size="sm" variant="outline" onClick={() => atualizar([m.id], { status: m.status === "pausado" ? "ativo" : "pausado" }, m.status === "pausado" ? "Reativado" : "Pausado")}>
            {m.status === "pausado" ? <><Play className="mr-1 h-3.5 w-3.5" aria-hidden />Reativar</> : <><Pause className="mr-1 h-3.5 w-3.5" aria-hidden />Pausar</>}
          </Button>
          <Button size="sm" variant="ghost" aria-label="Excluir" onClick={() => excluir(m)}><Trash2 className="h-4 w-4" aria-hidden /></Button>
        </div>
      </li>
    );
  };

  const ordemSit = { atingido: 0, perto: 1, acima: 2, sem_alvo: 3, nao_comparavel: 4, sem_preco: 5 } as const;
  const grupos: { chave: string; titulo: string | null; itens: typeof avaliado }[] =
    modo === "lista" ? [{ chave: "todos", titulo: null, itens: avaliado }]
    : modo === "viagem" ? agruparPorViagem(itens).map((g) => ({ chave: g.chave, titulo: g.nome ?? "Sem grupo", itens: avaliado.filter((a) => (a.m.trip_name ?? null) === g.nome) }))
    : (Object.keys(ordemSit) as (keyof typeof ordemSit)[]).map((k) => ({
        chave: k, titulo: COR_SITUACAO[k].rotulo,
        itens: avaliado.filter((a) => (a.encerrado ? "sem_preco" : situacaoAlerta(a.preco, a.m.target_price, a.m.target_basis, a.m.currency, a.m.adults + a.m.children_ages.length, a.m.cabins)) === k),
      })).filter((g) => g.itens.length);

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
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">Agrupar por</span>
        <Segmentado rotulo="Agrupar alertas" valor={modo} onChange={(v) => mudarModo(v as AgrupaAlertas)}
          opcoes={[{ id: "viagem", nome: "Grupo/viagem" }, { id: "situacao", nome: "Situação do preço" }, { id: "lista", nome: "Lista" }]} />
      </div>
      <div className="flex flex-wrap gap-2 text-[11px]">
        {(["atingido", "perto", "acima", "sem_alvo", "sem_preco"] as const).map((k) => (
          <span key={k} className={`rounded border-2 px-1.5 ${COR_SITUACAO[k].cartao} ${COR_SITUACAO[k].texto}`}>{COR_SITUACAO[k].rotulo}</span>
        ))}
      </div>
      {sel.size > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-md bg-primary/10 p-2 text-sm">
          <span>{sel.size} selecionado(s)</span>
          <Button size="sm" onClick={agruparSelecionados}><Layers className="mr-1 h-4 w-4" aria-hidden />Agrupar</Button>
          <Button size="sm" variant="outline" onClick={() => atualizar([...sel], { trip_name: null }, "Desagrupado")}><Ungroup className="mr-1 h-4 w-4" aria-hidden />Tirar do grupo</Button>
          <Button size="sm" variant="ghost" aria-label="Limpar seleção" onClick={() => setSel(new Set())}><X className="h-4 w-4" aria-hidden /></Button>
        </div>
      )}
      {grupos.map((g) => (
        <div key={g.chave} className={g.titulo ? "space-y-2 rounded-lg border bg-muted/30 p-2" : "space-y-2"}>
          {g.titulo && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{g.titulo} <span className="text-xs font-normal text-muted-foreground">· {g.itens.length}</span></p>
              {modo === "viagem" && g.chave !== "__sem_grupo__" && (
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => {
                    const nome = prompt("Novo nome do grupo:", g.titulo ?? "");
                    if (nome?.trim()) atualizar(g.itens.map((a) => a.m.id), { trip_name: nome.trim() }, "Grupo renomeado");
                  }}>Renomear</Button>
                  <Button size="sm" variant="outline" onClick={() => confirm(`Desfazer o grupo "${g.titulo}"? Os alertas continuam salvos.`) && atualizar(g.itens.map((a) => a.m.id), { trip_name: null }, "Grupo desfeito")}>
                    <Ungroup className="mr-1 h-4 w-4" aria-hidden />Desfazer grupo
                  </Button>
                </div>
              )}
            </div>
          )}
          <ul className="space-y-2">{g.itens.map(cartao)}</ul>
        </div>
      ))}
    </div>
  );
}

// ---------------- Melhores ofertas ----------------

interface OfertaCruzeiro { m: Monitorado; saida: Saida; preco: Preco; sit: ReturnType<typeof situacaoAlerta> }

/** Até 5 saídas mais baratas (com preço e ainda por vir) de cada alerta ativo, coloridas pelo alvo daquele alerta. */
function ofertasDosAlertas(itens: Monitorado[], saidas: Saida[], precos: Preco[], hoje: string): OfertaCruzeiro[] {
  const porId = new Map(saidas.map((s) => [s.id, s]));
  const out: OfertaCruzeiro[] = [];
  for (const m of itens) {
    if (m.status === "pausado" || (m.monitor_until && m.monitor_until < hoje)) continue;
    const candidatas = m.sailing_id
      ? [porId.get(m.sailing_id)].filter(Boolean) as Saida[]
      : (() => { const f = { ...FILTROS_PADRAO, ...m.search } as FiltrosBusca; return filtrarPorPreco(filtrarSaidas(saidas, f, hoje), precos, f.precoMax, f.moedaMax); })();
    const comPreco = ordenarPorPreco(candidatas.filter((s) => s.kind !== "escala" && s.embark_date >= hoje && ultimoPreco(precos, s.id)), precos).slice(0, 5);
    for (const s of comPreco) {
      const preco = ultimoPreco(precos, s.id)!;
      out.push({ m, saida: s, preco, sit: situacaoAlerta(preco, m.target_price, m.target_basis, m.currency, m.adults + m.children_ages.length, m.cabins) });
    }
  }
  const ordemMoeda = (c: string) => (c === "BRL" ? 0 : 1);
  return out.sort((a, b) => ordemMoeda(a.preco.currency) - ordemMoeda(b.preco.currency) || a.preco.price - b.preco.price);
}

function MelhoresOfertas({ logado, itens, saidas, precos, onBuscar, onEntrar, onAlertar }: {
  logado: boolean; itens: Monitorado[]; saidas: Saida[]; precos: Preco[]; onBuscar: () => void; onEntrar: () => void; onAlertar: (s: Saida) => void;
}) {
  const hoje = hojeSP();
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("cruzeiros-ofertas-agrupar", "lista"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("cruzeiros-ofertas-agrupar", v); };
  const [soAlvo, setSoAlvo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const todas = useMemo(() => ofertasDosAlertas(itens, saidas, precos, hoje), [itens, saidas, precos, hoje]);
  const lista = todas.filter((o) => !soAlvo || o.sit === "atingido");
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
          <p className="text-xs text-muted-foreground">Até 5 saídas mais baratas de cada alerta ativo, do menor preço para o maior (reais primeiro). Preço "a partir de, por pessoa em cabine dupla", com fonte e data; o robô atualiza todo domingo.</p>
          {logado && !!itens.length && <>
            <ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Porto de saída" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={soAlvo} onChange={(e) => setSoAlvo(e.target.checked)} />Só ofertas no alvo ou abaixo</label>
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
          <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">{soAlvo ? "Nenhuma oferta no alvo ainda." : "Ainda sem preços confirmados para as saídas dos seus alertas."}</p>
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
                const cmp = compararAlvo(o.preco, o.m.target_price, o.m.target_basis, o.m.currency, o.m.adults + o.m.children_ages.length, o.m.cabins);
                const cor = COR_SITUACAO[o.sit];
                return (
                  <li key={k} className={`space-y-2 rounded-lg border-2 p-3 text-sm ${cor.cartao}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold leading-tight">{o.saida.ship} <span className="text-xs font-normal text-muted-foreground">· {o.saida.line}</span></p>
                        <p className="mt-0.5 text-xs"><b>{o.saida.embark_port}</b> {fmtData(o.saida.embark_date)} → <b>{o.saida.disembark_port ?? "?"}</b> {fmtData(o.saida.disembark_date)}{o.saida.nights ? ` · ${o.saida.nights} noites` : ""}</p>
                      </div>
                      <PrecoPill preco={o.preco} grande />
                    </div>
                    <p className={`text-xs font-medium ${cor.texto}`}>
                      {cor.rotulo}{cmp && cmp.comparavel ? ` · ${cmp.pct > 0 ? "+" : ""}${cmp.pct.toFixed(0)}% do alvo${cmp.estimado ? " (estimado)" : ""}` : ""}
                      {` · alerta: ${o.m.label}`}{modo !== "viagem" && o.m.trip_name ? ` · ${o.m.trip_name}` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Fonte: {o.preco.source} · {dataHora(o.preco.observed_at)}</p>
                    <div className="flex flex-wrap gap-2">
                      {o.preco.source_url && (
                        <a href={o.preco.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                          Ver oferta <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      )}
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
                {melhor ? <PrecoPill preco={melhor.preco} /> : n.price_from && n.price_currency ? (
                  <PrecoPill preco={{ id: n.id, sailing_id: null, price: n.price_from, currency: n.price_currency, basis: "", source: "", source_url: n.price_source_url, observed_at: n.updated_at }} />
                ) : null}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-xs">
                <span className="rounded bg-blue-50 px-2 py-1 text-blue-900">Chega: <b>{fmtData(n.season_start)}</b>{n.first_brazil_port ? ` (${n.first_brazil_port})` : ""}</span>
                <span className="rounded bg-orange-50 px-2 py-1 text-orange-900">Vai embora: <b>{fmtData(n.season_end)}</b></span>
              </div>
              {!!n.home_ports.length && <p className="mt-1 text-xs text-muted-foreground">Embarques: {n.home_ports.join(", ")} · {proximas.length} saída(s) futuras</p>}
              {melhor && <p className="text-[11px] text-muted-foreground">Menor preço: {melhor.saida.embark_port} {fmtData(melhor.saida.embark_date)} · {melhor.preco.source} · {dataHora(melhor.preco.observed_at)}</p>}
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
  const [aba, setAba] = useState<Aba>("buscar");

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
  const precos = useMemo(() => precosQ.data ?? [], [precosQ.data]);

  const [f, setF] = useState<FiltrosBusca>({ ...FILTROS_PADRAO, regioes: ["brasil"] });
  const [noites, setNoites] = useState<(typeof NOITES)[number]["id"]>("todas");
  const [precoMaxTxt, setPrecoMaxTxt] = useState("");
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [aplicado, setAplicado] = useState<{ f: FiltrosBusca; em: string } | null>(null);
  const [agrupar, setAgrupar] = useState<Agrupamento>("mes");
  const [ordem, setOrdem] = useState<"data" | "preco">("data");
  const [adultosTxt, setAdultosTxt] = useState("2");
  const [cabinesTxt, setCabinesTxt] = useState("1");
  const adultos = Math.min(12, Math.max(1, Number(adultosTxt) || 1));
  const cabines = Math.min(6, Math.max(1, Number(cabinesTxt) || 1));
  const [idades, setIdades] = useState<number[]>([]);
  const [tipoCabine, setTipoCabine] = useState<Monitorado["cabin_type"]>("qualquer");
  const [pedido, setPedido] = useState<PedidoAlerta | null>(null);
  const set = <K extends keyof FiltrosBusca>(k: K, v: FiltrosBusca[K]) => setF((x) => ({ ...x, [k]: v }));

  const hoje = hojeSP();
  const portosConhecidos = useMemo(() => [...new Set([...PORTOS_BRASIL, ...saidas.flatMap((s) => [s.embark_port, s.disembark_port ?? "", ...s.itinerary])].filter(Boolean))].sort(), [saidas]);
  const naviosConhecidos = useMemo(() => [...new Set(saidas.map((s) => s.ship))].sort(), [saidas]);
  const companhias = useMemo(() => [...new Set(["MSC", "Costa", "Royal Caribbean", "Norwegian", "Celebrity", "Princess", "Carnival", "Disney", "Holland America", "Cunard", "Virgin Voyages", ...saidas.map((s) => s.line)])].sort(), [saidas]);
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
    const max = precoMaxTxt.trim() ? lerValor(precoMaxTxt) : null;
    if (precoMaxTxt.trim() && max === null) { toast.error("Preço máximo inválido."); return null; }
    return { ...f, regioes: f.regioes?.length ? f.regioes : ["mundo"], precoMax: max, moedaMax: f.moedaMax ?? "BRL" };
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
    const ff = s ? null : aplicado?.f ?? montarFiltros();
    if (!s && !ff) return;
    setPedido({ saida: s, filtros: ff });
  };

  const salvarAlerta = async (d: { alvo: number | null; base: Monitorado["target_basis"]; moeda: string; viagem: string | null; ate: string | null; nome: string }) => {
    if (!user || !pedido) return;
    const s = pedido.saida;
    const ult = s ? ultimoPreco(precos, s.id) : melhor?.preco ?? null;
    const { error } = await db.from("cruise_alerts").insert({
      user_id: user.id, sailing_id: s?.id ?? null, label: d.nome, search: pedido.filtros ?? {}, adults: adultos, children_ages: idades, cabins: cabines,
      cabin_type: tipoCabine, target_price: d.alvo, target_basis: d.base, currency: d.moeda, trip_name: d.viagem, monitor_until: d.ate,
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
    && situacaoAlerta(a.preco, a.m.target_price, a.m.target_basis, a.m.currency, a.m.adults + a.m.children_ages.length, a.m.cabins) === "atingido").length, [meus.data, saidas, precos, hoje]);
  const erro = navios.error || saidasQ.error;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />
      <main className="mx-auto max-w-3xl space-y-4 px-3 pb-16 sm:px-4">
        <section className="rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 p-4 text-white shadow">
          <h1 className="flex items-center gap-2 text-xl font-bold"><Ship className="h-6 w-6" aria-hidden />Cruzeiros</h1>
          <p className="text-sm opacity-90">Veja preços, compare e crie alertas. Brasil primeiro, mundo todo nos links.</p>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-white/15 p-2"><p className="text-lg font-bold">{naBr}</p><p className="text-[11px] leading-tight">navios no Brasil agora</p></div>
            <div className="rounded-lg bg-white/15 p-2"><p className="text-lg font-bold">{saidas.filter((s) => s.kind !== "escala" && s.embark_date >= hoje).length}</p><p className="text-[11px] leading-tight">saídas cadastradas</p></div>
            <div className="rounded-lg bg-white/15 p-2"><p className="text-lg font-bold">{melhorTemporada ? fmtPreco(melhorTemporada.preco.price, melhorTemporada.preco.currency) : "—"}</p><p className="text-[11px] leading-tight">menor preço/pessoa</p></div>
          </div>
        </section>

        <AbasSecao<Aba> rotulo="Seções de cruzeiros" ativa={aba} onChange={setAba} abas={[
          { id: "buscar", nome: "Buscar", Icone: Search },
          { id: "alertas", nome: "Meus alertas", Icone: Bell, selo: user ? qtdAlertas : null, seloDestaque: atingidosCruzeiro, corSelo: "bg-blue-600" },
          { id: "ofertas", nome: "Ofertas", Icone: Tag, selo: user ? ofertasCruzeiro.length : null, seloDestaque: ofertasCruzeiro.filter((o) => o.sit === "atingido").length, corSelo: "bg-emerald-600" },
          { id: "temporada", nome: "Temporada", Icone: Anchor, selo: naBr || null, corSelo: "bg-teal-600" },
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
                      {nomeMes(m).replace(" de ", "/").replace(/^(\w{3})\w*/, "$1")}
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

              <div className="grid grid-cols-2 gap-2">
                <div><Label htmlFor="c-max" className="text-xs">Preço até (por pessoa)</Label><Input id="c-max" inputMode="decimal" placeholder="opcional" value={precoMaxTxt} onChange={(e) => setPrecoMaxTxt(e.target.value)} /></div>
                <div><Label htmlFor="c-moeda-max" className="text-xs">Moeda</Label>
                  <select id="c-moeda-max" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.moedaMax ?? "BRL"} onChange={(e) => set("moedaMax", e.target.value)}>
                    <option>BRL</option><option>USD</option>
                  </select></div>
              </div>

              <button type="button" className="flex w-full items-center justify-between rounded-md bg-muted px-3 py-2 text-sm" aria-expanded={maisFiltros} onClick={() => setMaisFiltros(!maisFiltros)}>
                <span className="flex items-center gap-1"><SlidersHorizontal className="h-4 w-4" aria-hidden />Mais filtros: porto, navio, passageiros</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${maisFiltros ? "rotate-180" : ""}`} aria-hidden />
              </button>
              {maisFiltros && (
                <div className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div><Label htmlFor="c-porto" className="text-xs">Porto de embarque (qualquer do mundo)</Label><Input id="c-porto" list="c-portos" placeholder="Ex.: Santos, Miami, Barcelona" value={f.porto} onChange={(e) => set("porto", e.target.value)} /></div>
                    <div><Label htmlFor="c-destino" className="text-xs">Passar por / terminar em</Label><Input id="c-destino" list="c-portos" placeholder="Ex.: Salvador, Lisboa" value={f.destino} onChange={(e) => set("destino", e.target.value)} /></div>
                    <div><Label htmlFor="c-excluir" className="text-xs">Evitar</Label><Input id="c-excluir" list="c-portos" placeholder="opcional" value={f.excluir} onChange={(e) => set("excluir", e.target.value)} /></div>
                    <datalist id="c-portos">{portosConhecidos.map((p) => <option key={p} value={p} />)}</datalist>
                    <div className="grid grid-cols-2 gap-2">
                      <div><Label htmlFor="c-cia" className="text-xs">Companhia</Label><Input id="c-cia" list="c-cias" placeholder="Todas" value={f.companhia} onChange={(e) => set("companhia", e.target.value)} />
                        <datalist id="c-cias">{companhias.map((c) => <option key={c} value={c} />)}</datalist></div>
                      <div><Label htmlFor="c-navio" className="text-xs">Navio</Label><Input id="c-navio" list="c-navios" placeholder="Todos" value={f.navio} onChange={(e) => set("navio", e.target.value)} />
                        <datalist id="c-navios">{naviosConhecidos.map((c) => <option key={c} value={c} />)}</datalist></div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Tipo de roteiro">
                    {FILTROS_RAPIDOS.map((r) => (
                      <button key={r.id} type="button" aria-pressed={f.rapido === r.id} onClick={() => set("rapido", r.id)}
                        className={`rounded-full border px-2.5 py-1 text-xs ${f.rapido === r.id ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{r.nome}</button>
                    ))}
                  </div>
                  <div className="space-y-2 rounded-md bg-muted/50 p-2">
                    <p className="flex items-center gap-1 text-sm font-medium"><Users className="h-4 w-4" aria-hidden />Passageiros e cabines</p>
                    <div className="grid grid-cols-3 gap-2">
                      <div><Label htmlFor="c-ad" className="text-xs">Adultos</Label><Input id="c-ad" type="number" inputMode="numeric" min={1} max={12} value={adultosTxt} onChange={(e) => setAdultosTxt(e.target.value)} onBlur={() => setAdultosTxt(String(adultos))} /></div>
                      <div><Label htmlFor="c-cab" className="text-xs">Cabines</Label><Input id="c-cab" type="number" inputMode="numeric" min={1} max={6} value={cabinesTxt} onChange={(e) => setCabinesTxt(e.target.value)} onBlur={() => setCabinesTxt(String(cabines))} /></div>
                      <div><Label htmlFor="c-tipo" className="text-xs">Cabine</Label>
                        <select id="c-tipo" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={tipoCabine} onChange={(e) => setTipoCabine(e.target.value as Monitorado["cabin_type"])}>
                          <option value="qualquer">qualquer</option><option value="interna">interna</option><option value="externa">externa</option><option value="varanda">varanda</option><option value="suite">suíte</option>
                        </select></div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-xs">Crianças (idade no embarque):</span>
                      {idades.map((i, k) => (
                        <span key={k} className="flex items-center gap-1">
                          <CampoNumero aria-label={`Idade da criança ${k + 1}`} className="h-8 w-14" botoes={false} min={0} max={17} value={i} onChange={(n) => setIdades(idades.map((x, j) => (j === k ? n : x)))} />
                          <button type="button" aria-label="Remover criança" onClick={() => setIdades(idades.filter((_, j) => j !== k))}><X className="h-3.5 w-3.5" aria-hidden /></button>
                        </span>
                      ))}
                      {idades.length < 8 && <Button type="button" size="sm" variant="outline" onClick={() => setIdades([...idades, 8])}>+ criança</Button>}
                    </div>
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
                        <PrecoPill preco={melhor.preco} grande />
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
                    <span className="rounded bg-emerald-600 px-1.5 text-white">R$</span>
                    <span className="rounded bg-sky-700 px-1.5 text-white">US$</span>
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">Consultado em {dataHora(aplicado.em)}. Preço "a partir de", por pessoa em cabine dupla, pode não valer para sua ocupação — confirme no site.</p>
                </div>

                {!resultado.length && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhuma saída cadastrada com esses filtros. Use os links abaixo — eles cobrem o mundo todo — ou crie um alerta para esta busca.</p>}
                {agruparSaidas(resultado, agrupar).map((g) => {
                  const mg = melhorPreco(g.itens.filter((s) => s.kind !== "escala"), precos);
                  return (
                    <div key={g.chave} className="space-y-2">
                      {g.titulo && (
                        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-md bg-sky-50 px-3 py-1.5 text-sm text-sky-950 shadow-sm">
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

        {aba === "alertas" && (user ? (
          <MeusAlertas itens={meus.data ?? []} saidas={saidas} precos={precos} onMudou={() => qc.invalidateQueries({ queryKey: ["cruise-alerts"] })} onBuscar={() => setAba("buscar")} />
        ) : (
          <div className="rounded-lg border p-4 text-center text-sm">
            Para criar e ver alertas, <button type="button" className="text-blue-700 underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.
          </div>
        ))}

        {aba === "ofertas" && <MelhoresOfertas logado={!!user} itens={meus.data ?? []} saidas={saidas} precos={precos} onBuscar={() => setAba("buscar")} onEntrar={() => setAuthOpen(true)} onAlertar={pedirAlerta} />}
        {aba === "temporada" && <Temporada navios={navios.data ?? []} saidas={saidas} precos={precos} />}

        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Como funciona e limites</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Calendário e preços vêm de fontes públicas, sempre com link e data. Nada é inventado.</li>
            <li>Um robô gratuito revisa calendário e preços "a partir de" todo domingo e marca alvos atingidos.</li>
            <li>Destino flexível: marque várias regiões (ex.: América do Sul + Mediterrâneo) e crie um alerta para a busca inteira.</li>
            <li>Preços em dólar vêm de sites internacionais e não são comparados com alvos em reais.</li>
            <li>Ofertas com desconto: Vacations To Go (90-Day Ticker) nos links dos resultados.</li>
          </ul>
        </details>
      </main>
      {pedido && (
        <DialogoAlerta key={pedido.saida?.id ?? "busca"} pedido={pedido} viagens={[...new Set((meus.data ?? []).map((m) => m.trip_name).filter(Boolean) as string[])]}
          pax={{ adultos, idades, cabines, tipo: tipoCabine }} precoAtual={pedido.saida ? ultimoPreco(precos, pedido.saida.id) : melhor?.preco ?? null}
          onFechar={() => setPedido(null)} onSalvar={salvarAlerta} />
      )}
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}
