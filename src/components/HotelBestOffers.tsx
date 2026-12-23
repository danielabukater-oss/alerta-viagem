// Aba "Melhores ofertas" de Hotéis: ofertas com preço das últimas verificações (site oficial, OTAs/Xotelo e
// Booking.com do robô diário), do menor para o maior, coloridas pelo alvo de cada alerta.
import IdadePreco from "@/components/IdadePreco";
import { useMemo, useState } from "react";
import { BedDouble } from "lucide-react";
import { Button } from "@/components/ui/button";
import { obsDoAlerta, useHotelAlerts, type HotelAlert, type HotelHist } from "@/components/HotelAlertsPanel";
import { periodoCurto } from "@/lib/datas";
import { CartaoOferta, COR_SITUACAO, ChaveAgrupar, PrecoDestaque, TituloGrupo, diferencaAlvo, encerrado, gravarPreferencia, lerPreferencia, situacaoPreco, type ModoAgrupar } from "@/components/PriceVisuals";
import { fmtExibir } from "@/lib/cambio";
import FiltrosOfertas, { aplicarFiltros, linhasFiltro, useFiltrosOfertas } from "@/components/FiltrosOfertas";

const brl = (v: number | null | undefined) => (v == null ? "—" : fmtExibir(Number(v), "BRL")); // moeda escolhida no topo
const noites = (ci: string, co: string) => Math.max(1, Math.round((Date.parse(co) - Date.parse(ci)) / 864e5));

export interface OfertaHotel { alerta: HotelAlert; fonte: string; total: number; diaria: number; check_in: string; check_out: string; url: string | null; quando: string | null }

/** Junta ofertas com preço (último resultado + Booking dos últimos 3 dias), a mais nova por alerta/fonte/datas. */
export function ofertasDeHotel(alertas: HotelAlert[], hist: HotelHist[], agora = Date.now()): OfertaHotel[] {
  const mapa = new Map<string, OfertaHotel>();
  const por = (o: OfertaHotel) => `${o.alerta.id}|${o.fonte}|${o.check_in}|${o.check_out}`;
  // Alertas ativos ou que atingiram o alvo, e ofertas para as datas atuais do alerta (nada de datas passadas ou de antes de uma edição).
  const ativos = alertas.filter((a) => (a.status === "active" || a.status === "triggered") && !encerrado(a.monitor_until));
  for (const a of ativos) {
    for (const o of a.last_result?.ofertas ?? []) {
      if (o.price_total == null || !obsDoAlerta(a, o.check_in, o.check_out)) continue;
      const item: OfertaHotel = { alerta: a, fonte: o.source, total: Number(o.price_total), diaria: o.price_night != null ? Number(o.price_night) : Number(o.price_total) / noites(o.check_in, o.check_out), check_in: o.check_in, check_out: o.check_out, url: o.url, quando: a.last_checked_at };
      mapa.set(por(item), item);
    }
  }
  const porId = new Map(ativos.map((a) => [a.id, a]));
  for (const h of hist) {
    const a = porId.get(h.alert_id);
    if (!a || h.price_total == null || !h.check_in || !h.check_out || agora - Date.parse(h.checked_at) > 3 * 864e5 || !obsDoAlerta(a, h.check_in, h.check_out)) continue;
    const item: OfertaHotel = { alerta: a, fonte: h.source || "Histórico", total: Number(h.price_total), diaria: h.price_night != null ? Number(h.price_night) : Number(h.price_total) / noites(h.check_in, h.check_out), check_in: h.check_in, check_out: h.check_out, url: h.url ?? null, quando: h.checked_at };
    const atual = mapa.get(por(item));
    if (!atual || (atual.quando ?? "") < (item.quando ?? "")) mapa.set(por(item), item);
  }
  return [...mapa.values()].sort((x, y) => x.diaria - y.diaria);
}

const comparavel = (o: OfertaHotel) => (o.alerta.target_type === "total" ? o.total : o.diaria);
export function contarOfertasHotel(alertas: HotelAlert[], hist: HotelHist[]) {
  const itens = ofertasDeHotel(alertas, hist);
  return { total: itens.length, abaixoDoAlvo: itens.filter((o) => o.alerta.target_price && comparavel(o) <= Number(o.alerta.target_price)).length };
}

export default function HotelBestOffers({ onBuscar }: { onBuscar: () => void }) {
  const { data, isLoading } = useHotelAlerts();
  const [modo, setModoState] = useState<ModoAgrupar>(() => lerPreferencia("hoteis-ofertas-agrupar", "lista"));
  const setModo = (v: ModoAgrupar) => { setModoState(v); gravarPreferencia("hoteis-ofertas-agrupar", v); };
  const filtros = useFiltrosOfertas();
  const todas = useMemo(() => ofertasDeHotel(data?.alerts ?? [], data?.hist ?? []), [data]);
  const sit = (o: OfertaHotel) => situacaoPreco(comparavel(o), o.alerta.target_price == null ? null : Number(o.alerta.target_price));
  const nomeHotel = (o: OfertaHotel) => o.alerta.hotels?.name ?? "Hotel";
  const defFiltro = { viagem: (o: OfertaHotel) => o.alerta.trip_name, destino: (o: OfertaHotel) => o.alerta.hotels?.city || nomeHotel(o), situacao: (o: OfertaHotel) => sit(o) as string };
  const linhas = linhasFiltro(todas, { ...defFiltro, rotuloSituacao: (k) => COR_SITUACAO[k as keyof typeof COR_SITUACAO]?.rotulo ?? k, rotuloDestino: "Cidade" });
  const itens = aplicarFiltros(todas, filtros.sel, defFiltro);

  if (isLoading) return <p className="text-muted-foreground">Carregando…</p>;
  if (!(data?.alerts ?? []).length) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center text-sm">
        <BedDouble className="mx-auto mb-2 h-8 w-8 text-primary" aria-hidden />
        <p className="font-medium">Crie um alerta de hotel para ver as melhores ofertas aqui.</p>
        <Button className="mt-3" onClick={onBuscar}>Buscar hotel</Button>
      </div>
    );
  }
  const grupos: { chave: string; titulo: string | null; itens: OfertaHotel[] }[] =
    modo === "lista" ? [{ chave: "todos", titulo: null, itens }]
    : modo === "situacao" ? (["atingido", "perto", "acima", "sem_alvo"] as const).map((k) => ({ chave: k, titulo: COR_SITUACAO[k].rotulo, itens: itens.filter((o) => sit(o) === k) })).filter((g) => g.itens.length)
    : modo === "destino" ? [...new Set(itens.map((o) => o.alerta.hotels?.city || nomeHotel(o)))].map((c) => ({ chave: c, titulo: c, itens: itens.filter((o) => (o.alerta.hotels?.city || nomeHotel(o)) === c) }))
    : [...new Set(itens.map((o) => o.alerta.trip_name ?? ""))].map((t) => ({ chave: t || "__sem", titulo: t || "Sem viagem", itens: itens.filter((o) => (o.alerta.trip_name ?? "") === t) }));

  return (
    <section className="space-y-3" aria-label="Melhores ofertas dos seus alertas de hotel">
      <FiltrosOfertas linhas={linhas} {...filtros}><ChaveAgrupar modo={modo} onChange={setModo} rotuloDestino="Cidade" /></FiltrosOfertas>
      {!itens.length && <p className="rounded-[14px] border border-dashed p-4 text-center text-sm text-muted-foreground">{filtros.ativos ? "Nenhuma oferta com esses filtros." : "Ainda sem ofertas com preço. Para ter preço automático, cole no hotel o link dele no TripAdvisor."}</p>}
      {grupos.map((g) => (
        <div key={g.chave} className="space-y-3">
          {g.titulo && <TituloGrupo titulo={g.titulo} qtd={g.itens.length} desde={brl(Math.min(...g.itens.map((o) => o.total)))} />}
          <ul className="space-y-3">
            {g.itens.map((o, n) => {
              const s = sit(o);
              const nts = noites(o.check_in, o.check_out);
              const total = o.alerta.target_type === "total";
              const dif = diferencaAlvo(comparavel(o), o.alerta.target_price == null ? null : Number(o.alerta.target_price), brl);
              return (
                <CartaoOferta key={`${o.alerta.id}-${o.fonte}-${o.check_in}-${n}`} cor={COR_SITUACAO[s]} rotulo={COR_SITUACAO[s].rotulo} fonte={o.fonte} titulo={nomeHotel(o)}
                  sub={<>{periodoCurto(o.check_in, o.check_out)} · {nts} noite{nts > 1 ? "s" : ""}{o.alerta.trip_name ? ` · ${o.alerta.trip_name}` : ""}</>}
                  preco={<PrecoDestaque valor={brl(total ? o.total : o.diaria)} rotulo={total ? "total da estadia" : "por noite"} detalhe={total ? `${brl(o.diaria)}/noite` : `total ${brl(o.total)}`} />}
                  diferenca={dif} idade={<IdadePreco quando={o.quando} />} url={o.url} />
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
