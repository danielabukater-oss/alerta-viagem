// Página /cruzeiros — temporada no Brasil (quando os navios chegam e vão), busca no mundo todo,
// preços observados com fonte e monitoramento agrupado (ou não) por viagem.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, ChevronDown, ExternalLink, Layers, List, Pause, Play, Search, Ship, Trash2, Ungroup, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  FILTROS_PADRAO,
  FILTROS_RAPIDOS,
  PORTOS_BRASIL,
  REGIOES,
  ROTULO_PAPEL,
  ROTULO_TIPO,
  agruparPorMes,
  agruparPorViagem,
  compararAlvo,
  filtrarSaidas,
  fmtData,
  fmtPreco,
  linksDaSaida,
  lerValor,
  linksDeBusca,
  nomeMes,
  nomeMesTitulo,
  resumoHistorico,
  situacaoNavio,
  ultimoPreco,
  type FiltrosBusca,
  type LinkBusca,
  type Monitorado,
  type Navio,
  type Preco,
  type Saida,
} from "@/lib/cruzeiros";

// As tabelas de cruzeiros ainda não estão em src/integrations/supabase/types.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const dataHora = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

function Secao({ titulo, aberta = true, children, extra }: { titulo: string; aberta?: boolean; children: React.ReactNode; extra?: React.ReactNode }) {
  const [open, setOpen] = useState(aberta);
  return (
    <section className="rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button type="button" className="flex flex-1 items-center justify-between text-left font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
          {titulo}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {extra}
      </div>
      {open && <div className="space-y-3 px-3 pb-3">{children}</div>}
    </section>
  );
}

const SELO_SITUACAO = {
  a_caminho: { t: "A caminho", c: "bg-blue-100 text-blue-800" },
  no_brasil: { t: "No Brasil agora", c: "bg-green-100 text-green-800" },
  foi_embora: { t: "Já foi embora", c: "bg-slate-200 text-slate-700" },
  sem_data: { t: "Datas não confirmadas", c: "bg-amber-100 text-amber-800" },
} as const;

const SELO_LINK: Record<LinkBusca["tipo"], string> = { filtrado: "busca com filtros", pagina: "página de busca", google: "busca na web" };

function LinksLista({ links }: { links: LinkBusca[] }) {
  return (
    <ul className="space-y-1">
      {links.map((l) => (
        <li key={l.url + l.fonte}>
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded border px-2 py-1.5 text-sm hover:bg-muted">
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 break-words">{l.fonte}</span>
            <span className="shrink-0 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{SELO_LINK[l.tipo]}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Temporada: quando os navios vêm e vão ----------------

function Temporada({ navios }: { navios: Navio[] }) {
  const hoje = hojeSP();
  const ordenados = [...navios].sort((a, b) => (a.season_start ?? "9").localeCompare(b.season_start ?? "9"));
  return (
    <Secao titulo={`Quando os navios chegam e vão embora (${navios.length})`}>
      <p className="text-xs text-muted-foreground">Temporada 2026/27 na costa brasileira. Datas das fontes indicadas em cada navio; o robô semanal atualiza.</p>
      <ul className="space-y-2">
        {ordenados.map((n) => {
          const s = SELO_SITUACAO[situacaoNavio(n, hoje)];
          return (
            <li key={n.id} className="rounded-md border p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Ship className="h-4 w-4 text-primary" aria-hidden />
                <span className="font-medium">{n.ship}</span>
                <span className="text-xs text-muted-foreground">{n.line}</span>
                <span className={`rounded px-1.5 text-xs ${s.c}`}>{s.t}</span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-3 text-xs">
                <span>Chega: <b>{fmtData(n.season_start)}</b>{n.first_brazil_port ? ` (${n.first_brazil_port})` : ""}</span>
                <span>Vai embora: <b>{fmtData(n.season_end)}</b></span>
                {!!n.home_ports.length && <span className="col-span-2 text-muted-foreground">Embarques: {n.home_ports.join(", ")}</span>}
                {n.price_from && n.price_currency && (
                  <span className="col-span-2">
                    A partir de <b>{fmtPreco(n.price_from, n.price_currency)}</b> por pessoa (cabine dupla)
                    {n.price_source_url && <> · <a className="text-blue-700 underline" href={n.price_source_url} target="_blank" rel="noopener noreferrer">fonte</a></>}
                    {" "}· verificado em {dataHora(n.updated_at)}
                  </span>
                )}
              </div>
              {n.notes && <details className="mt-1 text-xs text-muted-foreground"><summary className="cursor-pointer">Detalhes e divergências das fontes</summary><p className="mt-1">{n.notes}</p></details>}
              {n.source_url && <a className="text-xs text-blue-700 underline" href={n.source_url} target="_blank" rel="noopener noreferrer">Fonte das datas</a>}
            </li>
          );
        })}
      </ul>
    </Secao>
  );
}

// ---------------- Cartão de saída ----------------

function CartaoSaida({ s, precos, pax, onMonitorar }: { s: Saida; precos: Preco[]; pax: { adultos: number; criancas: number }; onMonitorar: (s: Saida) => void }) {
  const [links, setLinks] = useState(false);
  const h = resumoHistorico(precos, s.id);
  return (
    <li className="space-y-1 rounded-md border p-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{s.ship}</span>
        <span className="text-xs text-muted-foreground">{s.line}</span>
        <span className="rounded bg-muted px-1.5 text-[11px]">{ROTULO_TIPO[s.kind]}</span>
        {s.brazil_role && <span className="rounded bg-sky-100 px-1.5 text-[11px] text-sky-900">{ROTULO_PAPEL[s.brazil_role]}</span>}
      </div>
      <p className="text-xs">
        {s.kind === "escala" ? (
          <>Escala em <b>{s.embark_port}</b> em <b>{fmtData(s.embark_date)}</b></>
        ) : (
          <>
            <b>{s.embark_port}</b> {fmtData(s.embark_date)} → <b>{s.disembark_port ?? "não informado"}</b> {fmtData(s.disembark_date)}
            {s.nights ? ` · ${s.nights} noites` : ""}
          </>
        )}
      </p>
      {!!s.itinerary.length && <p className="text-[11px] text-muted-foreground">Roteiro: {s.itinerary.join(" → ")}</p>}
      {h ? (
        <p className="text-xs">
          A partir de <b>{fmtPreco(h.atual.price, h.atual.currency)}</b> por pessoa (cabine dupla) · {h.atual.source} · {dataHora(h.atual.observed_at)}
          {h.n > 1 && <> · mín {fmtPreco(h.min, h.atual.currency)} / máx {fmtPreco(h.max, h.atual.currency)}{h.variacao !== null ? ` (${h.variacao > 0 ? "+" : ""}${h.variacao.toFixed(0)}%)` : ""}</>}
          {h.n === 1 && <span className="text-muted-foreground"> · histórico em formação</span>}
        </p>
      ) : (
        s.kind !== "escala" && <p className="text-xs text-muted-foreground">Preço não confirmado por fonte — veja os links.</p>
      )}
      {s.notes && <p className="text-[11px] text-amber-800">{s.notes}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {s.kind !== "escala" && (
          <Button size="sm" onClick={() => onMonitorar(s)}><Bell className="mr-1 h-4 w-4" aria-hidden />MONITORAR ESTE CRUZEIRO</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setLinks(!links)}>{links ? "Fechar links" : "Ver preços nos sites"}</Button>
      </div>
      {links && <LinksLista links={linksDaSaida(s, pax)} />}
    </li>
  );
}

// ---------------- Diálogo de monitorar ----------------

interface PedidoMonitorar { saida: Saida | null; filtros: FiltrosBusca | null }

function DialogoMonitorar({ pedido, viagens, pax, onFechar, onSalvar }: {
  pedido: PedidoMonitorar | null;
  viagens: string[];
  pax: { adultos: number; idades: number[]; cabines: number; tipo: Monitorado["cabin_type"] };
  onFechar: () => void;
  onSalvar: (dados: { alvo: number | null; base: Monitorado["target_basis"]; moeda: string; viagem: string | null }) => Promise<void>;
}) {
  const [alvo, setAlvo] = useState("");
  const [base, setBase] = useState<Monitorado["target_basis"]>("pessoa");
  const [moeda, setMoeda] = useState("BRL");
  const [viagem, setViagem] = useState("");
  const [salvando, setSalvando] = useState(false);
  if (!pedido) return null;
  const titulo = pedido.saida ? `${pedido.saida.ship} · ${pedido.saida.embark_port} ${fmtData(pedido.saida.embark_date)}` : "Esta busca";
  const salvar = async () => {
    const valor = alvo.trim() ? lerValor(alvo) : null;
    if (alvo.trim() && valor === null) return void toast.error("Preço-alvo inválido. Ex.: 1.500 ou 1500,00");
    setSalvando(true);
    await onSalvar({ alvo: valor, base, moeda, viagem: viagem.trim() || null });
    setSalvando(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Monitorar: {titulo}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-muted-foreground">
            {pax.adultos} adulto(s){pax.idades.length ? ` + crianças de ${pax.idades.join(", ")} anos` : ""} · {pax.cabines} cabine(s) · cabine {pax.tipo}. O preço-alvo pode ficar em branco e ser definido depois.
          </p>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-1"><Label htmlFor="m-alvo">Alvo</Label><Input id="m-alvo" inputMode="decimal" placeholder="opcional" value={alvo} onChange={(e) => setAlvo(e.target.value)} /></div>
            <div><Label htmlFor="m-base">Por</Label>
              <select id="m-base" className="h-10 w-full rounded-md border bg-background px-2" value={base} onChange={(e) => setBase(e.target.value as Monitorado["target_basis"])}>
                <option value="pessoa">pessoa</option><option value="cabine">cabine</option><option value="total">total</option>
              </select></div>
            <div><Label htmlFor="m-moeda">Moeda</Label>
              <select id="m-moeda" className="h-10 w-full rounded-md border bg-background px-2" value={moeda} onChange={(e) => setMoeda(e.target.value)}>
                <option>BRL</option><option>USD</option><option>EUR</option>
              </select></div>
          </div>
          <div>
            <Label htmlFor="m-viagem">Grupo / viagem (opcional)</Label>
            <Input id="m-viagem" list="viagens-cruzeiro" placeholder="Ex.: Cruzeiros Brasil 2026/27" value={viagem} onChange={(e) => setViagem(e.target.value)} />
            <datalist id="viagens-cruzeiro">{viagens.map((v) => <option key={v} value={v} />)}</datalist>
          </div>
          <p className="text-[11px] text-muted-foreground">As fontes publicam "a partir de, por pessoa em cabine dupla". Para alvo por cabine ou total, a comparação é estimada e aparece marcada.</p>
          <Button className="w-full" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar em Meus cruzeiros"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Meus cruzeiros (agrupar / não agrupar) ----------------

function MeusCruzeiros({ itens, saidas, precos, onMudou }: { itens: Monitorado[]; saidas: Saida[]; precos: Preco[]; onMudou: () => void }) {
  const [agrupar, setAgrupar] = useState(() => {
    try { return localStorage.getItem("cruzeiros-agrupar") !== "0"; } catch { return true; }
  });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const mudarAgrupar = (v: boolean) => {
    setAgrupar(v);
    try { localStorage.setItem("cruzeiros-agrupar", v ? "1" : "0"); } catch { /* ignora */ }
  };
  const porId = useMemo(() => new Map(saidas.map((s) => [s.id, s])), [saidas]);
  const viagens = [...new Set(itens.map((i) => i.trip_name).filter(Boolean) as string[])];

  const atualizar = async (ids: string[], campos: Record<string, unknown>, ok: string) => {
    const { error } = await db.from("cruise_alerts").update(campos).in("id", ids);
    if (error) return toast.error("Não foi possível salvar.");
    toast.success(ok);
    setSel(new Set());
    onMudou();
  };
  const excluir = async (m: Monitorado) => {
    if (!confirm(`Excluir "${m.label}" de Meus cruzeiros?`)) return;
    const { error } = await db.from("cruise_alerts").delete().eq("id", m.id);
    if (error) return toast.error("Não foi possível excluir.");
    setSel((x) => { const n = new Set(x); n.delete(m.id); return n; });
    toast.success("Excluído");
    onMudou();
  };
  const agruparSelecionados = () => {
    const nome = prompt(`Nome do grupo para ${sel.size} cruzeiro(s):`, viagens[0] ?? "");
    if (nome?.trim()) atualizar([...sel], { trip_name: nome.trim() }, "Agrupado");
  };
  const mover = (m: Monitorado) => {
    const nome = prompt(`Mover "${m.label}" para qual grupo? (vazio = sem grupo)\nGrupos: ${viagens.join(", ") || "nenhum"}`, m.trip_name ?? "");
    if (nome === null) return;
    atualizar([m.id], { trip_name: nome.trim() || null }, "Movido");
  };
  const editarAlvo = (m: Monitorado) => {
    const v = prompt(`Preço-alvo por ${m.target_basis} em ${m.currency} (vazio = sem alvo):`, m.target_price ? String(m.target_price) : "");
    if (v === null) return;
    const n = v.trim() ? lerValor(v) : null;
    if (v.trim() && n === null) return toast.error("Valor inválido. Ex.: 1.500 ou 1500,00");
    atualizar([m.id], { target_price: n, status: m.status === "atingido" ? "ativo" : m.status }, "Alvo atualizado");
  };

  const item = (m: Monitorado) => {
    const s = m.sailing_id ? porId.get(m.sailing_id) : undefined;
    const preco = s ? ultimoPreco(precos, s.id) : null;
    const cmp = compararAlvo(preco, m.target_price, m.target_basis, m.currency, m.adults + m.children_ages.length, m.cabins);
    return (
      <li key={m.id} className={`space-y-1 rounded-md border p-2 text-sm ${m.status === "pausado" ? "opacity-60" : ""}`}>
        <div className="flex items-start gap-2">
          <input type="checkbox" aria-label={`Selecionar ${m.label}`} className="mt-1" checked={sel.has(m.id)} onChange={(e) => {
            const n = new Set(sel); if (e.target.checked) n.add(m.id); else n.delete(m.id); setSel(n);
          }} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{m.label}</p>
            <p className="text-xs text-muted-foreground">
              {m.adults} adulto(s){m.children_ages.length ? ` + ${m.children_ages.length} criança(s) (${m.children_ages.join(", ")} anos)` : ""} · {m.cabins} cabine(s) · {m.cabin_type}
              {!agrupar && m.trip_name ? ` · Grupo: ${m.trip_name}` : ""}
            </p>
            <p className="text-xs">
              {preco ? <>Atual: a partir de <b>{fmtPreco(preco.price, preco.currency)}</b> por pessoa em cabine dupla ({preco.source}, {dataHora(preco.observed_at)})</> : "Sem preço confirmado ainda"}
              {" · "}Alvo: {m.target_price ? `${fmtPreco(m.target_price, m.currency)} por ${m.target_basis}` : "não definido"}
            </p>
            {cmp && (cmp.comparavel ? (
              <p className={`text-xs font-medium ${cmp.atingido ? "text-green-700" : "text-muted-foreground"}`}>
                {cmp.atingido ? "Alvo atingido! " : ""}{cmp.estimado ? (cmp.diferenca <= 0 ? "Estimativa abaixo do alvo (confirme no site): " : "Estimado: ") : ""}{fmtPreco(cmp.valor, m.currency)} ({cmp.pct > 0 ? "+" : ""}{cmp.pct.toFixed(0)}% do alvo)
              </p>
            ) : <p className="text-xs text-amber-700">Não comparável: {cmp.motivo}</p>)}
            <p className="text-[11px] text-muted-foreground">
              Status: {m.status} · Última verificação: {dataHora(m.last_checked_at)} · Próxima: domingo (robô semanal)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => editarAlvo(m)}>Alvo</Button>
          <Button size="sm" variant="outline" onClick={() => mover(m)}>Mover</Button>
          <Button size="sm" variant="outline" onClick={() => atualizar([m.id], { status: m.status === "pausado" ? "ativo" : "pausado" }, m.status === "pausado" ? "Reativado" : "Pausado")}>
            {m.status === "pausado" ? <><Play className="mr-1 h-3.5 w-3.5" aria-hidden />Reativar</> : <><Pause className="mr-1 h-3.5 w-3.5" aria-hidden />Pausar</>}
          </Button>
          <Button size="sm" variant="ghost" aria-label="Excluir" onClick={() => excluir(m)}><Trash2 className="h-4 w-4" aria-hidden /></Button>
        </div>
      </li>
    );
  };

  const grupos = agruparPorViagem(itens);
  return (
    <Secao
      titulo={`Meus cruzeiros (${itens.length})`}
      extra={
        <div className="flex rounded-md bg-muted p-0.5 text-xs" role="group" aria-label="Modo de exibição">
          <button type="button" aria-pressed={agrupar} onClick={() => mudarAgrupar(true)} className={`flex items-center gap-1 rounded px-2 py-1 ${agrupar ? "bg-background shadow font-semibold" : ""}`}><Layers className="h-3.5 w-3.5" aria-hidden />Agrupar</button>
          <button type="button" aria-pressed={!agrupar} onClick={() => mudarAgrupar(false)} className={`flex items-center gap-1 rounded px-2 py-1 ${!agrupar ? "bg-background shadow font-semibold" : ""}`}><List className="h-3.5 w-3.5" aria-hidden />Lista</button>
        </div>
      }
    >
      {!itens.length && <p className="text-sm text-muted-foreground">Nenhum cruzeiro monitorado. Use "MONITORAR ESTE CRUZEIRO" na busca.</p>}
      {sel.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted p-2 text-sm">
          <span>{sel.size} selecionado(s)</span>
          <Button size="sm" onClick={agruparSelecionados}><Layers className="mr-1 h-4 w-4" aria-hidden />Agrupar</Button>
          <Button size="sm" variant="outline" onClick={() => atualizar([...sel], { trip_name: null }, "Desagrupado")}><Ungroup className="mr-1 h-4 w-4" aria-hidden />Tirar do grupo</Button>
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}><X className="h-4 w-4" aria-hidden /></Button>
        </div>
      )}
      {agrupar ? grupos.map((g) => {
        const comPreco = g.itens.map((m) => (m.sailing_id ? ultimoPreco(precos, m.sailing_id) : null)).filter((p): p is Preco => !!p);
        const moedaGrupo = comPreco.some((p) => p.currency === "BRL") ? "BRL" : comPreco[0]?.currency;
        const naMoeda = comPreco.filter((p) => p.currency === moedaGrupo);
        const menor = naMoeda.length ? naMoeda.reduce((a, b) => (b.price < a.price ? b : a)) : null;
        const atingidos = g.itens.filter((m) => m.status === "atingido").length;
        return (
          <div key={g.chave} className="space-y-2 rounded-md border border-dashed p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{g.nome ?? "Sem grupo"} <span className="text-xs font-normal text-muted-foreground">· {g.itens.length} cruzeiro(s){menor ? ` · menor: a partir de ${fmtPreco(menor.price, menor.currency)} p/ pessoa (${menor.source}, ${dataHora(menor.observed_at)})` : ""}{atingidos ? ` · ${atingidos} alvo(s) atingido(s)` : ""}</span></p>
              {g.nome && (
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => {
                    const nome = prompt("Novo nome do grupo:", g.nome ?? "");
                    if (nome?.trim()) atualizar(g.itens.map((m) => m.id), { trip_name: nome.trim() }, "Grupo renomeado");
                  }}>Renomear</Button>
                  <Button size="sm" variant="outline" onClick={() => confirm(`Desagrupar "${g.nome}"? Os cruzeiros continuam salvos.`) && atualizar(g.itens.map((m) => m.id), { trip_name: null }, "Grupo desfeito")}>
                    <Ungroup className="mr-1 h-4 w-4" aria-hidden />Desagrupar
                  </Button>
                </div>
              )}
            </div>
            <ul className="space-y-2">{g.itens.map(item)}</ul>
          </div>
        );
      }) : <ul className="space-y-2">{itens.map(item)}</ul>}
    </Secao>
  );
}

// ---------------- Página ----------------

export default function Cruzeiros() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const navios = useQuery({ queryKey: ["cruise-ships"], queryFn: async () => {
    const { data, error } = await db.from("cruise_ships").select("*");
    if (error) throw error;
    return (data ?? []) as Navio[];
  } });
  const saidas = useQuery({ queryKey: ["cruise-sailings"], queryFn: async () => {
    const { data, error } = await db.from("cruise_sailings").select("*").order("embark_date").limit(2000);
    if (error) throw error;
    return (data ?? []) as Saida[];
  } });
  const precos = useQuery({ queryKey: ["cruise-prices"], queryFn: async () => {
    const { data, error } = await db.from("cruise_prices").select("*").order("observed_at", { ascending: false }).limit(5000);
    if (error) throw error;
    return (data ?? []) as Preco[];
  } });
  const meus = useQuery({ queryKey: ["cruise-alerts", user?.id], enabled: !!user, queryFn: async () => {
    const { data, error } = await db.from("cruise_alerts").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as Monitorado[];
  } });

  const [f, setF] = useState<FiltrosBusca>(FILTROS_PADRAO);
  const [aplicado, setAplicado] = useState<{ f: FiltrosBusca; em: string } | null>(null);
  const [porMes, setPorMes] = useState(true);
  const [adultosTxt, setAdultosTxt] = useState("2");
  const [idades, setIdades] = useState<number[]>([]);
  const [cabinesTxt, setCabinesTxt] = useState("1");
  const adultos = Math.min(12, Math.max(1, Number(adultosTxt) || 1));
  const cabines = Math.min(6, Math.max(1, Number(cabinesTxt) || 1));
  const [tipoCabine, setTipoCabine] = useState<Monitorado["cabin_type"]>("qualquer");
  const [pedido, setPedido] = useState<PedidoMonitorar | null>(null);
  const set = <K extends keyof FiltrosBusca>(k: K, v: FiltrosBusca[K]) => setF((x) => ({ ...x, [k]: v }));

  const todasSaidas = useMemo(() => saidas.data ?? [], [saidas.data]);
  const portosConhecidos = useMemo(() => [...new Set([...PORTOS_BRASIL, ...todasSaidas.flatMap((s) => [s.embark_port, s.disembark_port ?? "", ...s.itinerary])].filter(Boolean))].sort(), [todasSaidas]);
  const naviosConhecidos = useMemo(() => [...new Set(todasSaidas.map((s) => s.ship))].sort(), [todasSaidas]);
  const companhias = useMemo(() => [...new Set(["MSC", "Costa", "Royal Caribbean", "Norwegian", "Celebrity", "Princess", "Carnival", "Disney", "Holland America", "Cunard", "Virgin Voyages", ...todasSaidas.map((s) => s.line)])].sort(), [todasSaidas]);

  const resultado = useMemo(() => (aplicado ? filtrarSaidas(todasSaidas, aplicado.f, hojeSP()) : []), [aplicado, todasSaidas]);
  const pax = { adultos, criancas: idades.length };

  const buscar = () => {
    if (f.de && f.ate && f.ate < f.de) return toast.error("A data final é antes da inicial.");
    if (f.noitesMin && f.noitesMax && f.noitesMax < f.noitesMin) return toast.error("Noites: o máximo é menor que o mínimo.");
    setAplicado({ f: { ...f }, em: new Date().toISOString() });
    qc.invalidateQueries({ queryKey: ["cruise-prices"] });
  };

  const salvarMonitor = async (d: { alvo: number | null; base: Monitorado["target_basis"]; moeda: string; viagem: string | null }) => {
    if (!user || !pedido) return;
    const s = pedido.saida;
    const label = s ? `${s.ship} · ${s.embark_port} ${fmtData(s.embark_date)}${s.nights ? ` · ${s.nights} noites` : ""}` : `Busca: ${[pedido.filtros?.porto || REGIOES.find((r) => r.id === pedido.filtros?.regiao)?.nome, pedido.filtros?.de && nomeMes(pedido.filtros.de.slice(0, 7))].filter(Boolean).join(", ")}`;
    const ult = s ? ultimoPreco(precos.data ?? [], s.id) : null;
    const { error } = await db.from("cruise_alerts").insert({
      user_id: user.id, sailing_id: s?.id ?? null, label, search: pedido.filtros ?? {}, adults: adultos, children_ages: idades, cabins: cabines,
      cabin_type: tipoCabine, target_price: d.alvo, target_basis: d.base, currency: d.moeda, trip_name: d.viagem,
      last_price: ult?.price ?? null, last_price_currency: ult?.currency ?? null, last_checked_at: ult ? ult.observed_at : null,
    });
    if (error) return void toast.error(error.message.includes("Limite") ? "Limite de 30 cruzeiros monitorados." : "Não foi possível salvar.");
    toast.success("Salvo em Meus cruzeiros.");
    setPedido(null);
    qc.invalidateQueries({ queryKey: ["cruise-alerts"] });
  };

  const monitorar = (s: Saida | null) => {
    if (!user) return setAuthOpen(true);
    setPedido({ saida: s, filtros: s ? null : aplicado?.f ?? f });
  };

  const carregando = navios.isLoading || saidas.isLoading;
  const erro = navios.error || saidas.error;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader onLogin={() => setAuthOpen(true)} onProfile={() => setProfileOpen(true)} />
      <main className="mx-auto max-w-3xl space-y-4 px-3 pb-12 sm:px-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold"><Ship className="h-5 w-5 text-primary" aria-hidden />Cruzeiros</h1>
          <p className="text-sm text-muted-foreground">Brasil primeiro: calendário da temporada, quem chega e quem vai embora. Busca no mundo todo com links prontos para os sites das companhias.</p>
        </div>
        {erro && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar o calendário agora. Os links de busca abaixo continuam funcionando.</p>}
        {carregando && <p className="text-sm text-muted-foreground">Carregando calendário…</p>}

        {!!navios.data?.length && <Temporada navios={navios.data} />}

        <Secao titulo="Buscar cruzeiros">
          <div className="grid gap-2 sm:grid-cols-2">
            <div><Label htmlFor="c-regiao">Região</Label>
              <select id="c-regiao" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.regiao} onChange={(e) => set("regiao", e.target.value as FiltrosBusca["regiao"])}>
                {REGIOES.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
              </select></div>
            <div><Label htmlFor="c-porto">Porto de embarque (qualquer do mundo)</Label>
              <Input id="c-porto" list="c-portos" placeholder="Ex.: Santos, Miami, Barcelona" value={f.porto} onChange={(e) => set("porto", e.target.value)} /></div>
            <div><Label htmlFor="c-destino">Destino ou escala desejada</Label>
              <Input id="c-destino" list="c-portos" placeholder="Ex.: Salvador, Buenos Aires" value={f.destino} onChange={(e) => set("destino", e.target.value)} /></div>
            <div><Label htmlFor="c-excluir">Evitar escala em</Label>
              <Input id="c-excluir" list="c-portos" placeholder="opcional" value={f.excluir} onChange={(e) => set("excluir", e.target.value)} /></div>
            <datalist id="c-portos">{portosConhecidos.map((p) => <option key={p} value={p} />)}</datalist>
            <div><Label htmlFor="c-de">Embarque de</Label><Input id="c-de" type="date" value={f.de} onChange={(e) => set("de", e.target.value)} /></div>
            <div><Label htmlFor="c-ate">até</Label><Input id="c-ate" type="date" value={f.ate} onChange={(e) => set("ate", e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="c-nmin">Noites mín.</Label><Input id="c-nmin" type="number" min={1} max={120} value={f.noitesMin ?? ""} onChange={(e) => set("noitesMin", e.target.value ? Number(e.target.value) : null)} /></div>
              <div><Label htmlFor="c-nmax">Noites máx.</Label><Input id="c-nmax" type="number" min={1} max={120} value={f.noitesMax ?? ""} onChange={(e) => set("noitesMax", e.target.value ? Number(e.target.value) : null)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="c-cia">Companhia</Label><Input id="c-cia" list="c-cias" placeholder="Todas" value={f.companhia} onChange={(e) => set("companhia", e.target.value)} />
                <datalist id="c-cias">{companhias.map((c) => <option key={c} value={c} />)}</datalist></div>
              <div><Label htmlFor="c-navio">Navio</Label><Input id="c-navio" list="c-navios" placeholder="Todos" value={f.navio} onChange={(e) => set("navio", e.target.value)} />
                <datalist id="c-navios">{naviosConhecidos.map((c) => <option key={c} value={c} />)}</datalist></div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtros rápidos">
            {FILTROS_RAPIDOS.map((r) => (
              <button key={r.id} type="button" aria-pressed={f.rapido === r.id} onClick={() => set("rapido", r.id)}
                className={`rounded-full border px-2.5 py-1 text-xs ${f.rapido === r.id ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{r.nome}</button>
            ))}
          </div>

          <div className="space-y-2 rounded-md bg-muted/50 p-2">
            <p className="text-sm font-medium">Passageiros e cabines</p>
            <div className="grid grid-cols-3 gap-2">
              <div><Label htmlFor="c-ad">Adultos</Label><Input id="c-ad" type="number" inputMode="numeric" min={1} max={12} value={adultosTxt} onChange={(e) => setAdultosTxt(e.target.value)} onBlur={() => setAdultosTxt(String(adultos))} /></div>
              <div><Label htmlFor="c-cab">Cabines</Label><Input id="c-cab" type="number" inputMode="numeric" min={1} max={6} value={cabinesTxt} onChange={(e) => setCabinesTxt(e.target.value)} onBlur={() => setCabinesTxt(String(cabines))} /></div>
              <div><Label htmlFor="c-tipo">Cabine</Label>
                <select id="c-tipo" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={tipoCabine} onChange={(e) => setTipoCabine(e.target.value as Monitorado["cabin_type"])}>
                  <option value="qualquer">qualquer</option><option value="interna">interna</option><option value="externa">externa</option><option value="varanda">varanda</option><option value="suite">suíte</option>
                </select></div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Crianças (idade no embarque):</span>
              {idades.map((i, k) => (
                <span key={k} className="flex items-center gap-1">
                  <Input aria-label={`Idade da criança ${k + 1}`} className="h-8 w-14" type="number" min={0} max={17} value={i} onChange={(e) => setIdades(idades.map((x, j) => (j === k ? Math.min(17, Math.max(0, Number(e.target.value) || 0)) : x)))} />
                  <button type="button" aria-label="Remover criança" onClick={() => setIdades(idades.filter((_, j) => j !== k))}><X className="h-3.5 w-3.5" aria-hidden /></button>
                </span>
              ))}
              {idades.length < 8 && <Button type="button" size="sm" variant="outline" onClick={() => setIdades([...idades, 8])}>+ criança</Button>}
            </div>
            {adultos + idades.length > cabines * 4 && <p className="text-xs text-amber-700">Atenção: mais de 4 pessoas por cabine costuma não ser permitido; aumente as cabines.</p>}
          </div>

          <Button className="w-full text-base font-bold" size="lg" onClick={buscar}><Search className="mr-2 h-5 w-5" aria-hidden />BUSCAR AGORA</Button>
        </Secao>

        {aplicado && (
          <Secao titulo={`Resultados (${resultado.length} saídas no calendário)`}
            extra={
              <div className="flex rounded-md bg-muted p-0.5 text-xs" role="group" aria-label="Agrupar resultados">
                <button type="button" aria-pressed={porMes} onClick={() => setPorMes(true)} className={`rounded px-2 py-1 ${porMes ? "bg-background shadow font-semibold" : ""}`}>Por mês</button>
                <button type="button" aria-pressed={!porMes} onClick={() => setPorMes(false)} className={`rounded px-2 py-1 ${!porMes ? "bg-background shadow font-semibold" : ""}`}>Lista</button>
              </div>
            }>
            <p className="text-[11px] text-muted-foreground">
              Consultado em {dataHora(aplicado.em)} · Fontes: calendário do site (atualizado pelo robô semanal a partir de MSC, Costa, CruiseMapper, Melhores Destinos e portos) + links das companhias.
              Preço "a partir de" é por pessoa em cabine dupla e pode não valer para a sua ocupação.
            </p>
            {!resultado.length && <p className="text-sm text-muted-foreground">Nenhuma saída cadastrada com esses filtros. Use os links abaixo — eles cobrem o mundo todo.</p>}
            {porMes ? agruparPorMes(resultado).map((g) => (
              <div key={g.mes} className="space-y-2">
                <p className="sticky top-0 z-10 bg-card py-1 text-sm font-semibold">{nomeMesTitulo(g.mes)} · {g.itens.length}</p>
                <ul className="space-y-2">{g.itens.map((s) => <CartaoSaida key={s.id} s={s} precos={precos.data ?? []} pax={pax} onMonitorar={monitorar} />)}</ul>
              </div>
            )) : <ul className="space-y-2">{resultado.map((s) => <CartaoSaida key={s.id} s={s} precos={precos.data ?? []} pax={pax} onMonitorar={monitorar} />)}</ul>}

            <div className="space-y-2 border-t pt-3">
              <p className="text-sm font-semibold">Buscar no mundo todo (preço confirmado no site de cada um)</p>
              <LinksLista links={linksDeBusca(aplicado.f, pax)} />
              <Button size="sm" variant="outline" onClick={() => monitorar(null)}><Bell className="mr-1 h-4 w-4" aria-hidden />Monitorar esta busca</Button>
            </div>
          </Secao>
        )}

        {user ? (
          <MeusCruzeiros itens={meus.data ?? []} saidas={todasSaidas} precos={precos.data ?? []} onMudou={() => qc.invalidateQueries({ queryKey: ["cruise-alerts"] })} />
        ) : (
          <p className="rounded-md border p-3 text-sm">Para monitorar cruzeiros e montar grupos, <button type="button" className="text-blue-700 underline" onClick={() => setAuthOpen(true)}>entre na sua conta</button>.</p>
        )}

        <Secao titulo="Como funciona e limites" aberta={false}>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Calendário e preços vêm de fontes públicas, sempre com link e data. Nada é inventado.</li>
            <li>Um robô gratuito revisa o calendário e os preços "a partir de" uma vez por semana (domingo) e marca os alvos atingidos.</li>
            <li>Não existe API gratuita com preço de cabine para sua ocupação exata: confirme o valor final no site da companhia pelos links.</li>
            <li>Preços em dólar vêm de sites internacionais (CruiseMapper/cruisetimetables) e não são comparados com alvos em reais.</li>
            <li>Fora do Brasil, a busca usa links prontos para os sites das companhias; qualquer porto do mundo pode ser digitado.</li>
            <li>Ofertas com desconto: veja o Vacations To Go (90-Day Ticker e "Find a Bargain"), sempre nos links dos resultados. Preços em dólar, por pessoa.</li>
          </ul>
        </Secao>
      </main>
      {pedido && <DialogoMonitorar key={pedido.saida?.id ?? "busca"} pedido={pedido} viagens={[...new Set((meus.data ?? []).map((m) => m.trip_name).filter(Boolean) as string[])]}
        pax={{ adultos, idades, cabines, tipo: tipoCabine }} onFechar={() => setPedido(null)} onSalvar={salvarMonitor} />}
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}
