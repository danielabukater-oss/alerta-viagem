// Aba "Melhores ofertas" de Passagens: junta as melhores ofertas encontradas para todos os alertas,
// do menor preço para o maior, com cor pela situação em relação ao alvo de cada alerta.
import { useMemo, useState } from "react";
import { ExternalLink, Plane } from "lucide-react";
import FiltrosOfertas, { aplicarFiltros, linhasFiltro, useFiltrosOfertas } from "@/components/FiltrosOfertas";
import { Button } from "@/components/ui/button";
import { useFlightAlerts, cheapestOffer, destLabel, type FlightAlert } from "@/components/AlertsPanel";
import IdadePreco from "@/components/IdadePreco";
import { airlineText, offerLinkInput, type FlightOffer } from "@/components/OfferCard";
import { brl, getPreferredLink } from "@/lib/flightLinks";
import { atingiuAlvoVoo, rotuloAlvoVoo, valorParaAlvoVoo, passageirosDe } from "@/lib/alvo";
import { usePreferredEngine } from "@/hooks/usePreferredEngine";
import { COR_SITUACAO, ChaveAgrupar, PrecoDestaque, encerrado, gravarPreferencia, lerPreferencia, pctAlvo, situacaoPreco, type ModoAgrupar } from "@/components/PriceVisuals";
import { hojeSP } from "@/lib/datas";

const fmt = (d: string | null | undefined) => (d ? new Date(d.slice(0, 10) + "T00:00:00").toLocaleDateString("pt-BR") : "—");

export interface ItemOferta { alerta: FlightAlert; oferta: FlightOffer }

/** Até 3 ofertas válidas por alerta (sem "só ida" de reserva e sem médias mensais), sem repetir companhia+data. */
export function melhoresOfertas(alertas: FlightAlert[]): ItemOferta[] {
  const out: ItemOferta[] = [];
  const hoje = hojeSP();
  // Alertas ativos ou que atingiram o alvo (é a melhor oferta: não pode sumir na hora do aviso) e voos que ainda não partiram.
  for (const a of alertas.filter((x) => (x.status === "active" || x.status === "triggered") && !encerrado(x.monitor_until))) {
    const precisaVolta = !!(a.search_mode === "flexible" ? a.trip_days : a.return_date);
    const vistos = new Set<string>();
    const validas = [...(a.last_offers ?? [])]
      .filter((o) => !o.one_way_fallback && o.source !== "month_stats" && (!precisaVolta || !!o.return_at) && (!o.depart_at || o.depart_at.slice(0, 10) >= hoje))
      .sort((x, y) => x.price - y.price)
      .filter((o) => { const k = `${o.airline}|${o.depart_at}|${o.return_at}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
      .slice(0, 3);
    for (const o of validas) out.push({ alerta: a, oferta: o });
  }
  return out.sort((x, y) => x.oferta.price - y.oferta.price);
}

export function contarOfertas(alertas: FlightAlert[]) {
  const itens = melhoresOfertas(alertas);
  return { total: itens.length, abaixoDoAlvo: itens.filter((i) => atingiuAlvoVoo(i.alerta, i.oferta.price)).length };
}

export default function FlightBestOffers({ onCriarAlerta }: { onCriarAlerta: () => void }) {
  const { data, isLoading, isError, refetch } = useFlightAlerts();
  const { engine } = usePreferredEngine();
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("passagens-ofertas-agrupar", "lista"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("passagens-ofertas-agrupar", v); };
  const filtros = useFiltrosOfertas();
  const todas = useMemo(() => melhoresOfertas(data?.alerts ?? []), [data]);
  const sitF = (i: ItemOferta) => situacaoPreco(valorParaAlvoVoo(i.alerta, i.oferta.price), Number(i.alerta.target_price)) as string;
  const defFiltro = { viagem: (i: ItemOferta) => i.alerta.trip_name ?? null, destino: (i: ItemOferta) => destLabel(i.alerta), situacao: sitF };
  const linhas = linhasFiltro(todas, { ...defFiltro, rotuloSituacao: (k) => COR_SITUACAO[k as keyof typeof COR_SITUACAO]?.rotulo ?? k, rotuloDestino: "Destino" });
  const itens = aplicarFiltros(todas, filtros.sel, defFiltro);

  if (isLoading) return <p className="text-muted-foreground">Carregando…</p>;
  if (isError) return <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">Não foi possível carregar suas ofertas. <button type="button" className="underline" onClick={() => refetch()}>Tentar de novo</button></p>;
  if (!(data?.alerts ?? []).length) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center text-sm">
        <Plane className="mx-auto mb-2 h-8 w-8 text-primary" aria-hidden />
        <p className="font-medium">Crie um alerta para ver as melhores ofertas aqui.</p>
        <Button className="mt-3" onClick={onCriarAlerta}>Criar alerta</Button>
      </div>
    );
  }

  const sit = (i: ItemOferta) => situacaoPreco(valorParaAlvoVoo(i.alerta, i.oferta.price), Number(i.alerta.target_price));
  const grupos: { chave: string; titulo: string | null; itens: ItemOferta[] }[] =
    modo === "lista" ? [{ chave: "todos", titulo: null, itens }]
    : modo === "situacao" ? (["atingido", "perto", "acima"] as const).map((k) => ({ chave: k, titulo: COR_SITUACAO[k].rotulo, itens: itens.filter((i) => sit(i) === k) })).filter((g) => g.itens.length)
    : modo === "destino" ? [...new Set(itens.map((i) => destLabel(i.alerta)))].map((d) => ({ chave: d, titulo: d, itens: itens.filter((i) => destLabel(i.alerta) === d) }))
    : [...new Set(itens.map((i) => i.alerta.trip_name ?? ""))].map((t) => ({ chave: t || "__sem", titulo: t || "Sem viagem", itens: itens.filter((i) => (i.alerta.trip_name ?? "") === t) }));

  const melhorPorAlerta = new Set((data?.alerts ?? []).map((a) => { const b = cheapestOffer(a); return b ? `${a.id}|${b.price}|${b.depart_at}` : ""; }));

  return (
    <section className="space-y-3" aria-labelledby="melhores-ofertas">
      <div className="space-y-2 rounded-xl border bg-card/60 p-3">
        <h2 id="melhores-ofertas" className="text-xl font-bold">Melhores ofertas dos seus alertas</h2>
        <p className="text-xs text-muted-foreground">Do menor preço para o maior. Cores comparam com o alvo de cada alerta. Preços de referência das últimas verificações — confirme no buscador.</p>
        <ChaveAgrupar modo={modo} onChange={setModo} />
        <FiltrosOfertas linhas={linhas} {...filtros} />
      </div>
      {!itens.length && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">{filtros.ativos ? "Nenhuma oferta com esses filtros." : "Ainda sem ofertas — os alertas são verificados de hora em hora."}</p>}
      {grupos.map((g) => (
        <div key={g.chave} className="space-y-2">
          {g.titulo && (
            <div className="flex items-center justify-between rounded-md bg-sky-50 px-3 py-1.5 text-sm text-sky-950 shadow-sm dark:bg-sky-950 dark:text-sky-50">
              <span className="font-semibold">{g.titulo} <span className="font-normal">· {g.itens.length}</span></span>
              <span className="text-xs">total desde <b>{brl(Math.min(...g.itens.map((i) => i.oferta.price * passageirosDe(i.alerta))))}</b></span>
            </div>
          )}
          <ul className="space-y-2">
            {g.itens.map((i, n) => {
              const s = sit(i);
              const pct = pctAlvo(valorParaAlvoVoo(i.alerta, i.oferta.price), Number(i.alerta.target_price));
              const link = getPreferredLink(offerLinkInput(i.oferta, i.alerta.origin), engine);
              const eMelhor = melhorPorAlerta.has(`${i.alerta.id}|${i.oferta.price}|${i.oferta.depart_at}`);
              return (
                <li key={`${i.alerta.id}-${n}-${i.oferta.depart_at}`} className={`space-y-2 rounded-lg p-3 text-sm ${COR_SITUACAO[s].cartao}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold"><span className="font-mono text-primary">{i.alerta.origin}</span> → {i.oferta.city || i.oferta.destination}{i.alerta.destination_type === "region" ? <span className="text-xs font-normal text-muted-foreground"> ({destLabel(i.alerta)})</span> : null}</p>
                      <p className="text-xs">Ida {fmt(i.oferta.depart_at)}{i.oferta.return_at ? ` · Volta ${fmt(i.oferta.return_at)}` : " · Só ida"}</p>
                      <p className="text-xs text-muted-foreground">{airlineText(i.oferta.airline_name, i.oferta.airline, i.oferta.flight_number_label).replace(/^Companhia: /, "")}</p>
                      <IdadePreco quando={i.alerta.last_checked_at} />
                    </div>
                    <PrecoDestaque valor={brl(i.oferta.price * passageirosDe(i.alerta))} situacao={s}
                      rotulo={`${eMelhor ? "melhor · " : ""}total · ${passageirosDe(i.alerta)} pessoa${passageirosDe(i.alerta) > 1 ? "s" : ""}`}
                      detalhe={`${brl(i.oferta.price)}/pessoa`} />
                  </div>
                  <p className={`text-xs font-medium ${COR_SITUACAO[s].texto}`}>{COR_SITUACAO[s].rotulo}{pct != null ? ` · ${pct > 0 ? "+" : ""}${pct}% do alvo de ${rotuloAlvoVoo(i.alerta, brl)}` : ""}{i.alerta.trip_name ? ` · ${i.alerta.trip_name}` : ""}</p>
                  <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                    Ver no {link.label} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
