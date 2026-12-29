// "Consultar IA" (Daniel, 29/12/2026): um botão que abre uma tela própria por cima (entra e sai), sem mexer no layout nem no
// formulário. Usado no Novo alerta e nos alertas já criados das 3 seções. O botão voltar do celular também fecha.
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, ChevronRight, CloudSun, ExternalLink, Loader2, MapPin, Plane, ShieldAlert, Sparkles, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { GraficoPreco } from "@/components/AlertaVisual";
import { offerLinkInput } from "@/components/OfferCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePreferredEngine } from "@/hooks/usePreferredEngine";
import { supabase } from "@/integrations/supabase/client";
import type { Consulta, EscolherCidade, EventoIA, PedidoConsultor } from "@/lib/consultor";
import { periodoCurto } from "@/lib/datas";
import { brl, getPreferredLink } from "@/lib/flightLinks";

export type UsarViagem = (v: { destino: string; nome: string; ida: string; volta: string }) => void;
type Props = { /** Pedido pronto, ou o texto do que falta preencher. */ pedido: () => PedidoConsultor | string; precos?: () => unknown; onUsar?: UsarViagem; variante?: "linha" | "acao" };

const LINK = "inline-flex items-center gap-1 font-semibold text-primary underline";
const Externo = ({ url, children }: { url: string; children: React.ReactNode }) => <a href={url} target="_blank" rel="noopener noreferrer" className={LINK}>{children}<ExternalLink className="h-3 w-3 shrink-0" aria-hidden /></a>;
const Marca = ({ cor, children }: { cor: string; children: React.ReactNode }) => <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${cor}`}>{children}</span>;
const CINZA = "bg-slate-200 text-slate-800", VERDE = "bg-green-100 text-green-900", AMARELO = "bg-amber-100 text-amber-950", VERMELHO = "bg-red-100 text-red-900", AZUL = "bg-blue-100 text-blue-900";
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dma = (d: string) => `${dm(d)}/${d.slice(2, 4)}`;
const somaData = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mes = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

function Secao({ Icone, titulo, resumo, children }: { Icone: LucideIcon; titulo: string; resumo: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-[14px] border bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
        <Icone className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold leading-tight">{titulo}</span><span className="block text-xs text-muted-foreground">{resumo}</span></span>
        <ChevronRight className="h-5 w-5 shrink-0 text-slate-600 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <div className="space-y-3 border-t px-3.5 py-3 text-sm">{children}</div>
    </details>
  );
}

function Precos({ c, onUsar }: { c: Consulta; onUsar?: UsarViagem }) {
  const { engine } = usePreferredEngine();
  const p = c.preco!, k = p.comparacao, j = p.janela, nivel = k.nivel ? { baixo: ["abaixo do normal", VERDE], normal: ["dentro do normal", AZUL], alto: ["acima do normal", VERMELHO] }[k.nivel] : null;
  const linha = (nome: string, v: React.ReactNode) => <div className="flex justify-between gap-3 border-b py-1.5 last:border-0"><span className="text-muted-foreground">{nome}</span><b className="text-right">{v}</b></div>;
  return (
    <Secao Icone={Plane} titulo="Preço da passagem" resumo={k.agora ? `${brl(k.agora)} por pessoa${nivel ? ` · ${nivel[0]}` : ""}` : "sem preço para essas datas"}>
      {k.agora == null && <p>Nenhuma fonte trouxe preço para essas datas agora. O alerta avisa quando aparecer.</p>}
      <div>
        {j && linha("Melhor período para comprar", <>{dma(j.inicio)} a {dma(j.fim)} <Marca cor={{ antes: CINZA, agora: VERDE, passou: AMARELO }[j.situacao]}>{j.situacao === "agora" ? "é agora" : j.situacao === "antes" ? `começa em ${j.faltam} ${j.faltam === 1 ? "dia" : "dias"}` : "já passou"}</Marca></>)}
        {k.agora != null && linha("Agora", <>{brl(k.agora)} {nivel && <Marca cor={nivel[1]}>{nivel[0]}</Marca>}</>)}
        {k.faixa && linha("Normal da rota nessas datas", `${brl(k.faixa[0])} a ${brl(k.faixa[1])}`)}
        {k.media60 != null && linha("Últimos 60 dias", `média ${brl(k.media60)} · menor ${brl(k.min60!)}`)}
        {k.anoPassado && linha(`Ano passado (${mes(k.anoPassado.mes)})`, `média ${brl(k.anoPassado.media)} · menor ${brl(k.anoPassado.min)}`)}
        {k.alvo && linha("Seu preço-alvo", { abaixo: "abaixo do normal: pode demorar", dentro: "dentro do normal: possível", acima: "acima do normal: dá para baixar" }[k.alvo])}
      </div>
      {j && <p className="text-xs text-muted-foreground">{j.dias[0]} a {j.dias[1]} dias antes da ida é quando {j.rota ? "este destino" : "este tipo de voo"} costuma ter os menores preços{j.sobe && j.situacao !== "passou" ? `; costuma subir a partir de ${dma(somaData(c.periodo.ida, -j.sobe))}` : ""}.{j.situacao === "passou" ? " Compre assim que achar um preço dentro do normal." : ""}{j.alta ? " Sua ida é em férias ou perto de feriado: acompanhe desde já, porque pode subir antes." : ""} É uma referência, não garantia. <Externo url={j.fonte.url}>{j.fonte.titulo}</Externo></p>}
      {k.historico.length > 1 && <GraficoPreco serie={k.historico.map((h) => ({ price: h.preco, t: `${h.data}T12:00:00Z` }))} formatar={brl} rotulo="Preço da rota nos últimos 60 dias" />}
      {c.ia?.compra && <p><b>Quando comprar:</b> {c.ia.compra}</p>}
      {p.melhor && c.preco && <Externo url={getPreferredLink(offerLinkInput(p.melhor, p.melhor.origin ?? ""), engine).url}>Ver no {getPreferredLink(offerLinkInput(p.melhor, p.melhor.origin ?? ""), engine).label}</Externo>}
      {p.companhias.length > 1 && <p className="text-xs"><b>Por companhia:</b> {p.companhias.map((x) => `${x.nome} ${brl(x.preco)}`).join(" · ")}</p>}
      {!!p.outras.length && <div className="space-y-1.5"><p className="text-xs font-semibold text-muted-foreground">Outras datas com preço</p>
        {p.outras.map((o, i) => <Opcao key={i} nome={periodoCurto(o.depart_at, o.return_at)} preco={o.price} usar={onUsar && o.depart_at && o.return_at && c.lugar.codigo ? () => onUsar({ destino: o.destination, nome: o.city || c.lugar.nome, ida: o.depart_at!.slice(0, 10), volta: o.return_at!.slice(0, 10) }) : undefined} />)}</div>}
      <p className="text-[11px] text-muted-foreground">{k.faixa ? "Faixa normal e 60 dias: Google Voos. " : "A faixa normal da rota não estava disponível agora. "}{k.anoPassado ? "Ano passado: preços guardados pelo app." : "A comparação com o ano passado aparece quando o app tiver 1 ano de preços guardados (começou em dez/2026)."}</p>
    </Secao>
  );
}
const Opcao = ({ nome, sub, preco, usar }: { nome: string; sub?: string; preco: number; usar?: () => void }) => (
  <div className="flex items-center gap-2 rounded-[10px] border px-3 py-2"><span className="min-w-0 flex-1"><b className="block truncate">{nome}</b>{sub && <span className="block text-xs text-muted-foreground">{sub}</span>}</span>
    <b className="shrink-0 text-green-700">{brl(preco)}</b>{usar && <Button type="button" size="sm" variant="outline" onClick={usar}>Usar</Button>}</div>
);

function Eventos({ c }: { c: Consulta }) {
  const linha = (e: EventoIA, i: number) => (
    <li key={i} className="space-y-0.5 border-b pb-2 last:border-0 last:pb-0">
      <p className="font-semibold">{e.nome}</p>
      <p className="text-xs text-muted-foreground">{e.fim !== e.inicio ? `${dm(e.inicio)} a ${dm(e.fim)}` : dm(e.inicio)}{e.local ? ` · ${e.local}` : ""}{e.preco ? ` · ${e.preco}` : ""}</p>
      <p className="flex flex-wrap items-center gap-1.5 text-xs"><Marca cor={e.confirmado ? VERDE : AMARELO}>{e.confirmado ? "data publicada" : "confirme a data"}</Marca>{e.infantil && <Marca cor={AZUL}>crianças</Marca>}<Externo url={e.url}>{e.site}</Externo></p>
    </li>
  );
  const n = c.eventos.length + c.feriados.length;
  return (
    <Secao Icone={CalendarDays} titulo="Eventos no período" resumo={c.eventos.length ? `${c.eventos.length} com data encontrada${c.feriados.length ? ` · ${c.feriados.length} feriado(s)` : ""}` : n ? `${c.feriados.length} feriado(s)` : "nenhum com data confirmada ainda"}>
      {c.eventos.length ? <ul className="space-y-2">{c.eventos.map(linha)}</ul> : <p>Não achei evento com data publicada nesse período. Muitas agendas só saem alguns meses antes.</p>}
      {!!c.costumes.length && <div className="space-y-1.5"><p className="flex items-center gap-1.5"><Marca cor={CINZA}>costumam acontecer</Marca><span className="text-xs text-muted-foreground">data deste ano não encontrada</span></p>
        <ul className="space-y-1.5">{c.costumes.map((x) => <li key={x.nome}><b>{x.nome}</b>{x.quando ? ` · ${x.quando}` : ""} <Externo url={x.url}>{x.site}</Externo></li>)}</ul></div>}
      {!!c.feriados.length && <p><b>Feriados:</b> {c.feriados.map((f) => `${dm(f.data)} ${f.nome}`).join(" · ")}</p>}
      {!!c.paginas.length && <div><p className="text-xs font-semibold text-muted-foreground">Agendas para acompanhar</p><ul className="space-y-1 pt-1 text-xs">{c.paginas.map((p) => <li key={p.url}><Externo url={p.url}>{p.site}</Externo> <span className="text-muted-foreground">{p.titulo}</span></li>)}</ul></div>}
    </Secao>
  );
}
function Clima({ c }: { c: Consulta }) {
  const k = c.clima;
  if (!k) return <Secao Icone={CloudSun} titulo="Clima" resumo="não consegui consultar agora"><p>A fonte do clima não respondeu. Tente de novo mais tarde.</p></Secao>;
  const bloco = (nome: string, v: string) => <div className="rounded-[10px] border p-2 text-center"><b className="block text-base">{v}</b><span className="text-[11px] text-muted-foreground">{nome}</span></div>;
  return (
    <Secao Icone={CloudSun} titulo="Clima" resumo={`${k.min}° a ${k.max}° · chuva em ${k.chuvaDiasPct}% dos dias · ${k.estacao}`}>
      <p className="flex items-center gap-1.5"><Marca cor={CINZA}>histórico {k.anos}</Marca><span className="text-xs text-muted-foreground">média dos mesmos dias, não é previsão</span></p>
      <div className="grid grid-cols-3 gap-1.5">{bloco("mínima média", `${k.min}°`)}{bloco("máxima média", `${k.max}°`)}{bloco("dias com chuva", `${k.chuvaDiasPct}%`)}{bloco("chuva por dia", `${String(k.chuvaMmDia).replace(".", ",")} mm`)}{bloco("umidade", k.umidade != null ? `${k.umidade}%` : "—")}{bloco("extremos", `${k.recordeMin}° / ${k.recordeMax}°`)}</div>
      {k.neveDiasPct > 0 && <p>Nevou em {k.neveDiasPct}% desses dias.</p>}
      {k.previsao && <div className="space-y-1"><p><Marca cor={AZUL}>previsão</Marca></p><ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">{k.previsao.dias.map((d) => <li key={d.data} className="flex justify-between"><span>{dm(d.data)}</span><b>{d.min}° / {d.max}°{d.chuvaPct != null ? ` · ${d.chuvaPct}%` : ""}</b></li>)}</ul></div>}
      {c.ia?.clima && <p>{c.ia.clima}</p>}
      <p className="text-[11px] text-muted-foreground">Fonte: <Externo url="https://open-meteo.com/">Open-Meteo</Externo></p>
    </Secao>
  );
}
function Riscos({ c }: { c: Consulta }) {
  const r = c.riscos, serio = r.ativos.filter((a) => a.nivel !== "verde");
  return (
    <Secao Icone={ShieldAlert} titulo="Riscos naturais" resumo={[r.consultadas.length ? (r.ativos.length ? `${r.ativos.length} alerta(s) hoje` : "nenhum alerta hoje") : "alertas de hoje não consultados", r.sazonais.length ? `${r.sazonais.length} risco(s) da época` : "sem risco típico da época"].join(" · ")}>
      <div className="space-y-2"><p className="flex items-center gap-1.5"><Marca cor={serio.length ? VERMELHO : CINZA}>alertas de hoje</Marca><span className="text-xs text-muted-foreground">podem mudar até a viagem</span></p>
        {r.ativos.length ? <ul className="space-y-1.5">{r.ativos.map((a, i) => <li key={i} className="flex flex-wrap items-center gap-1.5"><Marca cor={a.nivel === "vermelho" ? VERMELHO : a.nivel === "laranja" ? AMARELO : CINZA}>{a.nivel === "vermelho" ? "grave" : a.nivel === "laranja" ? "atenção" : "leve"}</Marca>{a.texto} <Externo url={a.fonte.url}>{a.fonte.titulo}</Externo></li>)}</ul>
          : <p>{r.consultadas.length ? `Nenhum alerta perto do destino agora (${r.consultadas.join(", ")}).` : "As fontes de alerta não responderam agora."}</p>}</div>
      <div className="space-y-2"><p><Marca cor={CINZA}>padrão da época</Marca></p>
        {r.sazonais.length ? <ul className="space-y-1.5">{r.sazonais.map((s) => <li key={s.nome}><b>{s.nome}</b> {s.pico && <Marca cor={AMARELO}>mês de pico</Marca>}<br />{s.texto} <Externo url={s.fonte.url}>{s.fonte.titulo}</Externo></li>)}</ul> : <p>Fora das temporadas conhecidas de furacão, ciclone, monção, tornado e incêndio para essa região.</p>}</div>
      {c.ia?.riscos && <p>{c.ia.riscos}</p>}
    </Secao>
  );
}

const VEREDITO = { sim: ["Vale a pena", "bg-green-700"], depende: ["Depende", "bg-amber-600"], nao: ["Não recomendo agora", "bg-red-700"] } as const;
function Resultado({ c, onUsar }: { c: Consulta; onUsar?: UsarViagem }) {
  return (
    <div className="space-y-2.5">
      <div><p className="flex items-center gap-1.5 text-lg font-extrabold leading-tight"><MapPin className="h-5 w-5 shrink-0 text-primary" aria-hidden />{c.lugar.nome}{c.lugar.estado && c.lugar.estado !== c.lugar.nome ? `, ${c.lugar.estado}` : ""}{c.lugar.pais ? `, ${c.lugar.pais}` : ""}</p>
        <p className="text-xs text-muted-foreground">{periodoCurto(c.periodo.ida, c.periodo.volta)}{c.periodo.volta_estimada ? " (volta estimada)" : ""}{c.escolhido_pela_ia ? " · analisei o destino mais barato que encontrei" : ""}</p></div>
      {c.ia ? (
        <section className="overflow-hidden rounded-[14px] border bg-card">
          <p className={`px-3.5 py-2 text-[15px] font-bold text-white ${VEREDITO[c.ia.veredito][1]}`}>{VEREDITO[c.ia.veredito][0]}</p>
          <div className="space-y-2 px-3.5 py-3 text-sm"><p>{c.ia.resumo}</p>
            {!!c.ia.porques.length && <ul className="list-disc space-y-1 pl-4">{c.ia.porques.map((x) => <li key={x}>{x}</li>)}</ul>}
            {!!c.ia.dicas.length && <p className="border-t pt-2"><b>Dicas:</b> {c.ia.dicas.join(" ")}</p>}</div>
        </section>
      ) : <p className="rounded-[14px] border bg-amber-50 p-3 text-sm text-amber-950">A IA está ocupada e não escreveu a recomendação. Os dados abaixo são reais e estão completos.</p>}
      {c.preco && <Precos c={c} onUsar={onUsar} />}
      {!c.preco && c.valor && <p className="rounded-[14px] border bg-card p-3 text-sm"><b>Preço encontrado:</b> {c.valor}</p>}
      <Eventos c={c} /><Clima c={c} /><Riscos c={c} />
      {!!c.oportunidades.length && (
        <Secao Icone={Sparkles} titulo="Outros destinos no mesmo mês" resumo={`a partir de ${brl(Math.min(...c.oportunidades.map((o) => o.preco)))} por pessoa`}>
          {c.oportunidades.map((o) => <Opcao key={o.destino} nome={o.nome} sub={periodoCurto(o.ida, o.volta)} preco={o.preco} usar={onUsar ? () => onUsar({ destino: o.destino, nome: o.nome, ida: o.ida, volta: o.volta }) : undefined} />)}
          <p className="text-[11px] text-muted-foreground">Preços vistos há pouco por outras pessoas; confirme antes de comprar.</p>
        </Secao>
      )}
      <p className="px-1 text-[11px] text-muted-foreground">Consulta de {new Date(c.gerado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}. A IA só usa os dados das fontes acima e pode errar: confirme nos links antes de comprar.{c.falhas.filter((f) => f !== "análise da IA").length ? ` Não responderam agora: ${c.falhas.filter((f) => f !== "análise da IA").join(", ")}.` : ""}</p>
    </div>
  );
}

function Tela({ pedido: inicial, precos, onFechar, onUsar }: { pedido: PedidoConsultor; precos: unknown; onFechar: () => void; onUsar?: UsarViagem }) {
  const topo = useRef<HTMLButtonElement>(null);
  const [pedido, setPedido] = useState(inicial);
  const q = useQuery({
    queryKey: ["consultor", JSON.stringify(pedido)], retry: false, staleTime: 36e5, gcTime: 36e5, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("consultor-viagem", { body: { pedido, precos } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const msg = ctx instanceof Response ? await ctx.json().then((x) => x?.error as string, () => null) : null;
        throw new Error(msg || "Não consegui concluir a consulta agora. Tente de novo.");
      }
      return data as Consulta | EscolherCidade;
    },
  });
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null, rolagem = document.body.style.overflow;
    document.body.style.overflow = "hidden"; topo.current?.focus();
    return () => { document.body.style.overflow = rolagem; antes?.focus?.(); };
  }, []);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Consulta da IA" className="fixed inset-0 z-[60] overflow-y-auto bg-background text-foreground" onKeyDown={(e) => { if (e.key === "Escape") onFechar(); }}>
      <header className="sticky top-0 z-10 border-b bg-card" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-2 py-1.5">
          <button ref={topo} type="button" onClick={onFechar} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft className="h-5 w-5" aria-hidden />Voltar</button>
          <p className="flex flex-1 items-center justify-end gap-1.5 pr-2 text-[15px] font-bold"><Sparkles className="h-4 w-4 text-primary" aria-hidden />Consulta da IA</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pt-3" style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }} aria-live="polite">
        {q.isFetching && !q.data ? (
          <div className="space-y-3 py-16 text-center"><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" aria-hidden /><p className="font-bold">Consultando preços, eventos, clima e riscos</p><p className="text-sm text-muted-foreground">Pode levar até 2 minutos. Você pode voltar: ao abrir de novo, o resultado estará aqui.</p></div>
        ) : q.error ? (
          <div className="space-y-3 py-16 text-center"><p>{(q.error as Error).message}</p><Button type="button" variant="outline" onClick={() => void q.refetch()}>Tentar de novo</Button></div>
        ) : q.data && "escolher" in q.data ? (
          <div className="space-y-2 py-8"><p className="text-lg font-bold">Qual {q.data.escolher.cidade}?</p><p className="text-sm text-muted-foreground">Há mais de uma cidade com esse nome.</p>
            {q.data.escolher.opcoes.map((o) => <Button key={o.estado + o.pais} type="button" variant="outline" className="h-12 w-full justify-start rounded-xl" onClick={() => setPedido({ ...pedido, pais: o.pais, endereco: `${pedido.cidade}, ${o.estado}, ${o.pais}` })}><MapPin className="mr-2 h-4 w-4 text-primary" aria-hidden />{o.estado}, {o.pais}</Button>)}</div>
        ) : q.data ? <Resultado c={q.data as Consulta} onUsar={onUsar} /> : null}
      </main>
    </div>, document.body);
}

export default function ConsultorIA({ pedido, precos, onUsar, variante = "linha" }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate(), { hash } = useLocation();
  const minha = `#ia-${useId().replace(/\W/g, "")}`;
  const [aberto, setAberto] = useState<{ pedido: PedidoConsultor; precos: unknown } | null>(null);
  const abrir = () => {
    if (!user) return void toast.error("Entre na sua conta para consultar a IA.");
    const p = pedido();
    if (typeof p === "string") return void toast.error(p);
    toast.dismiss();
    setAberto({ pedido: p, precos: precos?.() ?? null });
    navigate(minha);
  };
  const fechar = () => navigate(-1);
  return (
    <>
      {variante === "acao" ? (
        <button type="button" onClick={abrir} aria-label="Consultar IA sobre esta viagem" className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-[10px] border border-primary bg-card px-2 text-[13px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Sparkles className="h-4 w-4" aria-hidden />IA</button>
      ) : (
        <button type="button" onClick={abrir} className="flex min-h-12 w-full items-center gap-2.5 rounded-[14px] border bg-card px-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Sparkles className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 py-1.5"><span className="block text-sm font-bold leading-tight">Consultar IA</span><span className="block text-xs text-muted-foreground">Vale a pena? Preço, eventos, clima e riscos</span></span>
          <ChevronRight className="h-5 w-5 shrink-0 text-slate-600" aria-hidden />
        </button>
      )}
      {aberto && hash === minha && <Tela pedido={aberto.pedido} precos={aberto.precos} onFechar={fechar} onUsar={onUsar && ((v) => { onUsar(v); fechar(); })} />}
    </>
  );
}
