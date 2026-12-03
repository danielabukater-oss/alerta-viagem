// Página /meus-alertas — a "gerência" de cada usuário: todos os alertas (passagens, hotéis e cruzeiros) numa lista só,
// agrupados pela viagem. A pessoa marca os alertas e vê quanto a viagem custaria com os preços atuais (sem inventar
// preço: item sem preço aparece como "sem preço ainda"; cruzeiro é estimado = preço por pessoa × passageiros).
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BedDouble, Bell, CheckSquare, ExternalLink, Plane, Ship, Square, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import SiteHeader from "@/components/SiteHeader";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import HeroSecao from "@/components/HeroSecao";
import CampoNumero from "@/components/CampoNumero";
import { useFlightAlerts, destLabel, departOf } from "@/components/AlertsPanel";
import { obsDoAlerta, useHotelAlerts } from "@/components/HotelAlertsPanel";
import { encerrado, lerPreferencia, gravarPreferencia } from "@/components/PriceVisuals";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Monitorado } from "@/lib/cruzeiros";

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
  data: string | null; // para ordenar
  pagina: { rota: string; chave: string };
}

const fmtData = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const dinheiro = (v: number, moeda = "BRL") => v.toLocaleString("pt-BR", { style: "currency", currency: moeda, maximumFractionDigits: 0 });

const COR_TIPO: Record<Tipo, { nome: string; cls: string; Icone: typeof Plane }> = {
  passagem: { nome: "Passagem", cls: "bg-blue-100 text-blue-900", Icone: Plane },
  hotel: { nome: "Hotel", cls: "bg-amber-100 text-amber-900", Icone: BedDouble },
  cruzeiro: { nome: "Cruzeiro", cls: "bg-teal-100 text-teal-900", Icone: Ship },
};

export default function MeusAlertas() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pessoasPassagem, setPessoasPassagem] = useState<Record<string, number>>({});
  const [soAtivos, setSoAtivosState] = useState(() => lerPreferencia("meus-alertas-so-ativos", "sim") === "sim");
  const setSoAtivos = (v: boolean) => { setSoAtivosState(v); gravarPreferencia("meus-alertas-so-ativos", v ? "sim" : "nao"); };

  const voos = useFlightAlerts();
  const hoteis = useHotelAlerts();
  const cruzeiros = useQuery({
    queryKey: ["cruise-alerts", user?.id], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await db.from("cruise_alerts").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Monitorado[];
    },
  });

  const itens = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const a of voos.data?.alerts ?? []) {
      const ida = departOf(a);
      out.push({
        id: `passagem:${a.id}`, tipo: "passagem", titulo: `${a.origin} → ${destLabel(a)}`,
        detalhe: a.search_mode === "flexible" ? `Ida entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)}${a.trip_days ? ` · ${a.trip_days} dias` : ""}` : `${fmtData(a.departure_date)}${a.return_date ? ` → ${fmtData(a.return_date)}` : " · só ida"}`,
        viagem: a.trip_name ?? null, ativo: a.status === "active" && !encerrado(a.monitor_until),
        preco: a.last_price == null ? null : Number(a.last_price), moeda: "BRL", base: "por pessoa", porPessoa: true, pessoas: 1,
        alvo: a.target_price == null ? null : Number(a.target_price), data: ida ?? null, pagina: { rota: "/", chave: "passagens-aba" },
      });
    }
    const hist = hoteis.data?.hist ?? [];
    for (const a of hoteis.data?.alerts ?? []) {
      // Menor total válido: o salvo no alerta ou a observação recente da Booking para as datas atuais.
      const desde = Date.now() - 3 * 864e5;
      const obs = hist.filter((h) => h.alert_id === a.id && h.price_total != null && Date.parse(h.checked_at) >= desde && obsDoAlerta(a, h.check_in, h.check_out)).map((h) => Number(h.price_total));
      const totais = [...obs, ...(a.last_price != null ? [Number(a.last_price)] : [])];
      const pax = a.adults + (a.children_ages?.length ?? 0);
      out.push({
        id: `hotel:${a.id}`, tipo: "hotel", titulo: a.hotels?.name ?? "Hotel",
        detalhe: `${a.search_mode === "flexible" ? `Check-in entre ${fmtData(a.depart_from)} e ${fmtData(a.depart_to)} · ${a.nights_min}–${a.nights_max} noites` : `${fmtData(a.check_in)} → ${fmtData(a.check_out)}`} · ${pax} pessoa(s) · ${a.rooms} quarto(s)`,
        viagem: a.trip_name ?? null, ativo: a.status === "active" && !encerrado(a.monitor_until),
        preco: totais.length ? Math.min(...totais) : null, moeda: "BRL", base: "total da estadia", porPessoa: false, pessoas: pax,
        alvo: a.target_price == null ? null : Number(a.target_price), data: a.check_in ?? a.depart_from ?? null, pagina: { rota: "/hoteis", chave: "hoteis-aba" },
      });
    }
    for (const m of cruzeiros.data ?? []) {
      const pax = m.adults + (m.children_ages?.length ?? 0);
      out.push({
        id: `cruzeiro:${m.id}`, tipo: "cruzeiro", titulo: m.label,
        detalhe: `${m.adults} adulto(s)${m.children_ages?.length ? ` + ${m.children_ages.length} criança(s)` : ""} · ${m.cabins} cabine(s)`,
        viagem: m.trip_name ?? null, ativo: m.status !== "pausado" && !encerrado(m.monitor_until),
        preco: m.last_price == null ? null : Number(m.last_price) * pax, moeda: m.last_price_currency ?? m.currency ?? "BRL",
        base: `estimado: preço por pessoa × ${pax}`, porPessoa: false, pessoas: pax,
        alvo: null, data: null, pagina: { rota: "/cruzeiros", chave: "cruzeiros-aba" },
      });
    }
    return out;
  }, [voos.data, hoteis.data, cruzeiros.data]);

  const visiveis = itens.filter((i) => !soAtivos || i.ativo);
  const viagens = useMemo(() => {
    const nomes = [...new Set(visiveis.map((i) => i.viagem).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const ordem = (l: Item[]) => [...l].sort((a, b) => (a.data ?? "9").localeCompare(b.data ?? "9"));
    return [
      ...nomes.map((n) => ({ chave: n, nome: n, itens: ordem(visiveis.filter((i) => i.viagem === n)) })),
      { chave: "__sem", nome: "Sem viagem", itens: ordem(visiveis.filter((i) => !i.viagem)) },
    ].filter((g) => g.itens.length);
  }, [visiveis]);

  // Resumo do que está marcado: soma por moeda; itens sem preço ficam listados à parte.
  const marcados = visiveis.filter((i) => sel.has(i.id));
  const custo = (i: Item) => (i.preco == null ? null : i.porPessoa ? i.preco * (pessoasPassagem[i.id] ?? 1) : i.preco);
  const totais = new Map<string, number>();
  const porTipo = new Map<Tipo, number>();
  for (const i of marcados) {
    const c = custo(i);
    if (c == null) continue;
    totais.set(i.moeda, (totais.get(i.moeda) ?? 0) + c);
    if (i.moeda === "BRL") porTipo.set(i.tipo, (porTipo.get(i.tipo) ?? 0) + c);
  }
  const semPreco = marcados.filter((i) => i.preco == null);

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

  const totalBRL = totais.get("BRL") ?? 0;
  return (
    <div className="min-h-screen overflow-x-clip bg-background pb-40">
      {header}
      <main className="mx-auto max-w-3xl space-y-4 px-3 sm:px-4">
        <div className="pt-1">
          <HeroSecao cor="meus" Icone={Bell} titulo="Meus alertas" subtitulo="Passagens, hotéis e cruzeiros juntos. Marque os alertas da viagem e veja quanto ela custaria hoje." numeros={[
            { valor: itens.length, rotulo: "alertas (3 sites)" },
            { valor: itens.filter((i) => i.ativo).length, rotulo: "ativos" },
            { valor: marcados.length ? dinheiro(totalBRL) : "—", rotulo: "total marcado" },
          ]} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/60 p-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={soAtivos} onChange={(e) => setSoAtivos(e.target.checked)} />Só alertas ativos</label>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => alternar(visiveis.map((i) => i.id), true)}>Marcar todos</Button>
            <Button size="sm" variant="outline" disabled={!sel.size} onClick={() => setSel(new Set())}>Limpar</Button>
          </div>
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
          return (
            <section key={g.chave} className="space-y-2 rounded-xl border bg-card/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{g.nome} <span className="text-xs font-normal text-muted-foreground">· {g.itens.length} alerta(s)</span></h2>
                <Button size="sm" variant="outline" onClick={() => alternar(ids, !todos)}>
                  {todos ? <><CheckSquare className="mr-1 h-4 w-4" aria-hidden />Desmarcar viagem</> : <><Square className="mr-1 h-4 w-4" aria-hidden />Marcar viagem</>}
                </Button>
              </div>
              <ul className="space-y-2">
                {g.itens.map((i) => {
                  const t = COR_TIPO[i.tipo];
                  const marcado = sel.has(i.id);
                  const c = custo(i);
                  return (
                    <li key={i.id} className={`rounded-lg border-2 p-3 text-sm ${marcado ? "border-primary bg-primary/5" : "border-border bg-background"} ${i.ativo ? "" : "opacity-70"}`}>
                      <div className="flex items-start gap-3">
                        <input type="checkbox" aria-label={`Incluir ${i.titulo} no resumo`} className="mt-1 h-5 w-5 shrink-0" checked={marcado} onChange={(e) => alternar([i.id], e.target.checked)} />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${t.cls}`}><t.Icone className="h-3.5 w-3.5" aria-hidden />{t.nome}</span>
                            {!i.ativo && <span className="rounded bg-muted px-1.5 text-[11px]">pausado / encerrado</span>}
                          </div>
                          <p className="font-semibold leading-tight">{i.titulo}</p>
                          <p className="text-xs text-muted-foreground">{i.detalhe}</p>
                          {i.porPessoa && marcado && (
                            <div className="flex items-center gap-2 pt-1 text-xs">
                              <span>Pessoas viajando:</span>
                              <div className="w-28"><CampoNumero aria-label="Pessoas viajando" min={1} max={9} value={pessoasPassagem[i.id] ?? 1} onChange={(n) => setPessoasPassagem((p) => ({ ...p, [i.id]: n }))} /></div>
                            </div>
                          )}
                        </div>
                        <div className="shrink-0 text-right">
                          {i.preco != null ? (
                            <>
                              <p className="text-base font-bold">{dinheiro(c ?? i.preco, i.moeda)}</p>
                              <p className="text-[10px] text-muted-foreground">{i.porPessoa ? `${dinheiro(i.preco, i.moeda)} por pessoa` : i.base}</p>
                            </>
                          ) : <p className="text-xs text-muted-foreground">sem preço ainda</p>}
                          <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs text-blue-700 underline" onClick={() => abrir(i)}>Abrir <ExternalLink className="h-3 w-3" aria-hidden /></button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </main>

      {marcados.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] backdrop-blur">
          <div className="mx-auto max-w-3xl space-y-1 px-3 py-3 sm:px-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold"><Wallet className="h-5 w-5 shrink-0 text-primary" aria-hidden />Resumo · {marcados.length} {marcados.length === 1 ? "item" : "itens"}</p>
              <p className="text-xl font-bold">{dinheiro(totalBRL)}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              {(["passagem", "hotel", "cruzeiro"] as Tipo[]).filter((t) => porTipo.get(t)).map((t) => `${COR_TIPO[t].nome}: ${dinheiro(porTipo.get(t)!)}`).join(" · ")}
              {[...totais.entries()].filter(([m]) => m !== "BRL").map(([m, v]) => ` · + ${dinheiro(v, m)} (outra moeda, fora do total)`).join("")}
            </p>
            {!!semPreco.length && <p className="text-xs text-amber-700">Sem preço ainda (fora da soma): {semPreco.map((i) => i.titulo).join(", ")}.</p>}
            <p className="text-[10px] text-muted-foreground">Preços das últimas verificações; confirme o valor final na loja.</p>
          </div>
        </div>
      )}
      {dialogs}
    </div>
  );
}
