// Aba "Melhores ofertas" de Passagens: junta as melhores ofertas encontradas para todos os alertas,
// do menor preço para o maior, com cor pela situação em relação ao alvo de cada alerta.
import { useMemo, useState } from "react";
import { Plane } from "lucide-react";
import FiltrosOfertas, { aplicarFiltros, linhasFiltro, useFiltrosOfertas } from "@/components/FiltrosOfertas";
import { Button } from "@/components/ui/button";
import { useFlightAlerts, destLabel, type FlightAlert } from "@/components/AlertsPanel";
import IdadePreco from "@/components/IdadePreco";
import { airlineText, offerLinkInput, type FlightOffer } from "@/components/OfferCard";
import { brl, getPreferredLink } from "@/lib/flightLinks";
import { atingiuAlvoVoo, valorParaAlvoVoo, passageirosDe } from "@/lib/alvo";
import { usePreferredEngine } from "@/hooks/usePreferredEngine";
import { CartaoOferta, COR_SITUACAO, ChaveAgrupar, PrecoDestaque, TituloGrupo, diferencaAlvo, encerrado, gravarPreferencia, lerPreferencia, situacaoPreco, type ModoAgrupar } from "@/components/PriceVisuals";
import { hojeSP, periodoCurto } from "@/lib/datas";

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


  return (
    <section className="space-y-3" aria-label="Melhores ofertas dos seus alertas">
      <FiltrosOfertas linhas={linhas} {...filtros}><ChaveAgrupar modo={modo} onChange={setModo} /></FiltrosOfertas>
      {!itens.length && <p className="rounded-[14px] border border-dashed p-4 text-center text-sm text-muted-foreground">{filtros.ativos ? "Nenhuma oferta com esses filtros." : "Ainda sem ofertas — os alertas são verificados de hora em hora."}</p>}
      {grupos.map((g) => (
        <div key={g.chave} className="space-y-3">
          {g.titulo && <TituloGrupo titulo={g.titulo} qtd={g.itens.length} desde={brl(Math.min(...g.itens.map((i) => i.oferta.price * passageirosDe(i.alerta))))} />}
          <ul className="space-y-3">
            {g.itens.map((i, n) => {
              const s = sit(i);
              const pax = passageirosDe(i.alerta);
              const link = getPreferredLink(offerLinkInput(i.oferta, i.alerta.origin), engine);
              const paradas = i.oferta.out_transfers ?? i.oferta.transfers;
              const dif = diferencaAlvo(valorParaAlvoVoo(i.alerta, i.oferta.price), Number(i.alerta.target_price), brl);
              return (
                <CartaoOferta key={`${i.alerta.id}-${n}-${i.oferta.depart_at}`} cor={COR_SITUACAO[s]} rotulo={COR_SITUACAO[s].rotulo}
                  fonte={<>{airlineText(i.oferta.airline_name, i.oferta.airline, i.oferta.flight_number_label).replace(/^Companhia: /, "")}{paradas != null ? ` · ${paradas ? `${paradas} parada${paradas > 1 ? "s" : ""}` : "direto"}` : ""}{i.oferta.source === "combo_one_way" ? " · ida e volta separadas" : ""}</>}
                  titulo={<>{i.alerta.origin} → {i.oferta.city || i.oferta.destination}{i.alerta.destination_type === "region" ? <span className="font-normal text-muted-foreground"> ({destLabel(i.alerta)})</span> : null}</>}
                  sub={<>{periodoCurto(i.oferta.depart_at, i.oferta.return_at)} · {pax} pessoa{pax > 1 ? "s" : ""}{i.alerta.trip_name ? ` · ${i.alerta.trip_name}` : ""}</>}
                  preco={<PrecoDestaque valor={brl(i.oferta.price * pax)} rotulo={pax > 1 ? `total · ${pax} pessoas` : "por pessoa"} detalhe={pax > 1 ? `${brl(i.oferta.price)}/pessoa` : null} />}
                  diferenca={dif && `${dif}${pax > 1 ? (i.alerta.target_type === "total" ? " (total)" : " (por pessoa)") : ""}`} idade={<IdadePreco quando={i.alerta.last_checked_at} />}
                  url={link.url} />
              );
            })}
          </ul>
        </div>
      ))}
      {!!itens.length && <p className="text-[11px] text-muted-foreground">Preços de referência das últimas verificações. O link abre no buscador escolhido em Conta; confirme o valor final lá.</p>}
    </section>
  );
}
