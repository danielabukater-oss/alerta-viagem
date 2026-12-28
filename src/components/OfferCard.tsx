import { ChevronDown, ExternalLink, TrendingDown, TrendingUp, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { brl, ENGINES, flightNumberText, fonteAoVivo, getPreferredLink, shortDate, type Engine, type FlightLinksInput } from "@/lib/flightLinks";
import { usePreferredEngine } from "@/hooks/usePreferredEngine";

export type FlightOffer = {
  origin?: string; destination: string; city?: string; depart_at: string | null; return_at: string | null;
  days?: number | null; price: number; airline?: string | null; airline_name?: string | null; airline_site?: string | null; one_way_fallback?: boolean;
  transfers?: number; link?: string | null; flight_number_label?: string | null; near_date?: boolean; source?: string;
  primary_link?: string | null; google_flights_url?: string | null; skyscanner_url?: string | null; momondo_url?: string | null; kayak_url?: string | null; decolar_url?: string | null; kiwi_url?: string | null;
  out_depart?: string | null; out_arrive?: string | null; out_duration_min?: number | null; out_transfers?: number | null;
  stops_out?: Array<{ code: string; name?: string }>;
  back_depart?: string | null; back_arrive?: string | null; back_duration_min?: number | null; back_transfers?: number | null;
  stops_back?: Array<{ code: string; name?: string }>;
  year_avg?: number | null; year_min?: number | null; year_samples?: number; year_basis?: string;
};

export type AirlinePrice = {
  code?: string | null; name?: string | null; site?: string | null; price: number; depart?: string | null; return?: string | null;
  transfers?: number | null; stops?: Array<{ code: string; name?: string }>; destination?: string; city?: string; link?: string | null;
  flight_number_label?: string | null; near_date?: boolean; one_way_fallback?: boolean; primary_link?: string | null; google_flights_url?: string | null;
  skyscanner_url?: string | null; momondo_url?: string | null; kayak_url?: string | null; decolar_url?: string | null; kiwi_url?: string | null;
};

export const offerLinkInput = (o: FlightOffer, origin: string): FlightLinksInput => ({
  origin: o.origin || origin, destination: o.destination, depart_at: o.depart_at, return_at: o.return_at,
  google_flights_url: o.google_flights_url, skyscanner_url: o.skyscanner_url, momondo_url: o.momondo_url,
  kayak_url: o.kayak_url, decolar_url: o.decolar_url, airline_site: o.airline_site, kiwi_url: o.kiwi_url,
});
/** Entrada de links para o melhor preço de uma resposta da busca (oferta mais barata ou links best_*). */
export type SearchResult = { offers?: FlightOffer[] | null; other_dates?: FlightOffer[] | null; best_price?: number | null; best_link?: string | null; best_google_flights_url?: string | null;
  best_skyscanner_url?: string | null; best_momondo_url?: string | null; best_kayak_url?: string | null; best_decolar_url?: string | null };
export const resultLinkInput = (r: SearchResult, origin: string, destination: string): FlightLinksInput => {
  const cheapest = [...(r.offers ?? [])].filter((o) => !o.one_way_fallback && (r.best_price == null || o.price === r.best_price)).sort((x, y) => x.price - y.price)[0];
  if (cheapest) return offerLinkInput(cheapest, origin);
  return { origin, destination, primary_link: r.best_link, google_flights_url: r.best_google_flights_url, skyscanner_url: r.best_skyscanner_url,
    momondo_url: r.best_momondo_url, kayak_url: r.best_kayak_url, decolar_url: r.best_decolar_url };
};
export const airlineText = (name?: string | null, code?: string | null, label?: string | null) =>
  `Companhia: ${name || code || "Não informada"}${name && code ? ` (${code})` : ""} · ${flightNumberText(label)}`;

export const NOTES = <p className="text-xs text-muted-foreground">Número do voo do 1º trecho; confirme no site da companhia. Preços de referência de buscas recentes convertidos para R$; confirme o valor final no buscador escolhido.</p>;

export function EngineSelect({ id = "engine" }: { id?: string }) {
  const { engine, setEngine } = usePreferredEngine();
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <label htmlFor={id} className="text-muted-foreground">Abrir links em:</label>
    <Select value={engine} onValueChange={(v) => void setEngine(v as Engine)}>
      <SelectTrigger id={id} className="h-8 w-[180px]"><SelectValue /></SelectTrigger>
      <SelectContent>{ENGINES.map((e) => <SelectItem key={e.key} value={e.key}>{e.label}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

/** Botão principal no buscador preferido + links menores para os demais. */
export function EngineLinks({ input, price, mainLabel, size = "sm" }: { input: FlightLinksInput; price?: number | null; mainLabel?: string; size?: "sm" | "default" }) {
  const { engine } = usePreferredEngine();
  const p = getPreferredLink(input, engine);
  const others = ENGINES.filter((e) => e.key !== p.key && p.links[e.key]);
  return <div className="space-y-1.5">
    <Button size={size} asChild className="h-auto min-h-10 max-w-full whitespace-normal bg-green-700 py-1.5 text-left font-bold hover:bg-green-800"><a href={p.url} target="_blank" rel="noopener noreferrer">{mainLabel ? `${mainLabel} · ` : ""}Ver no {p.label} (R$){price != null ? ` ${brl(price)}` : ""}<ExternalLink className="w-3 h-3 ml-1 shrink-0" aria-hidden /></a></Button>
    <p className="text-xs text-muted-foreground flex flex-wrap gap-x-2 gap-y-1">Abrir em:{others.map((e, i) => <span key={e.key}><a className="text-primary underline" href={p.links[e.key]!} target="_blank" rel="noopener noreferrer">{e.label}</a>{i < others.length - 1 ? " ·" : ""}</span>)}</p>
  </div>;
}

const dateTime = (s?: string | null) => s ? `${shortDate(s)}${s.length > 10 ? ` ${s.slice(11, 16)}` : ""}` : "—";
const duration = (minutes?: number | null) => minutes != null ? ` · ${Math.floor(minutes / 60)}h ${minutes % 60}min` : "";
const stopText = (count: number, stops?: FlightOffer["stops_out"]) => `${count} parada${count === 1 ? "" : "s"}${stops?.length ? `: ${stops.map((s) => `${s.name || s.code} (${s.code})`).join(", ")}` : ""}`;

function Leg({ label, depart, arrive, minutes, count, stops, from, to }: { label: string; depart?: string | null; arrive?: string | null; minutes?: number | null; count: number; stops?: FlightOffer["stops_out"]; from: string; to: string }) {
  if (!depart) return null;
  return <div className="space-y-1 text-sm">
    <div className="font-medium">{label} <span className="font-normal text-muted-foreground">Sai {dateTime(depart)} ({from}) → {arrive ? `Chega ${dateTime(arrive)}` : "Chegada a confirmar"} ({to}){duration(minutes)}</span></div>
    <Badge variant="outline" className={count ? "border-destructive/40 text-destructive" : "border-accent/40 text-accent"}>{count ? stopText(count, stops) : "Voo direto"}</Badge>
  </div>;
}

export const NearBadge = () => <Badge variant="outline" className="border-secondary/50 text-secondary"><CalendarClock className="h-3 w-3 mr-1" aria-hidden />Data próxima</Badge>;
export const OneWayBadge = () => <Badge variant="outline">Só ida</Badge>;
export const ComboBadge = () => <Badge variant="outline" title="Preço da ida + preço da volta, compradas como duas passagens só ida">Ida e volta separadas</Badge>;
export const LiveBadge = ({ source }: { source?: string | null }) => fonteAoVivo(source) ? <Badge variant="outline" className="text-accent">{fonteAoVivo(source)}</Badge> : null;

export default function OfferCard({ offer: o, origin }: { offer: FlightOffer; origin: string }) {
  const days = o.days ?? (o.depart_at && o.return_at ? Math.round((new Date(o.return_at).getTime() - new Date(o.depart_at).getTime()) / 864e5) : null);
  const delta = o.year_avg && o.year_avg > 0 ? Math.round((o.price / o.year_avg - 1) * 100) : null;
  return <article className="rounded-md border border-border bg-card p-3 sm:p-4 space-y-3 min-w-0">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0"><p className="text-xl sm:text-2xl font-bold text-accent">{brl(o.price)}</p>
        <p className="font-semibold break-words">{airlineText(o.airline_name, o.airline, o.flight_number_label)}</p></div>
      <div className="text-right space-y-1"><p className="text-sm text-muted-foreground">{o.city || o.destination}{o.city && ` (${o.destination})`}</p><div className="flex flex-wrap justify-end gap-1"><LiveBadge source={o.source} />{o.source === "combo_one_way" && <ComboBadge />}{o.one_way_fallback && <OneWayBadge />}{o.near_date && <NearBadge />}</div></div>
    </div>
    <Leg label="Ida" depart={o.out_depart || o.depart_at} arrive={o.out_arrive} minutes={o.out_duration_min} count={o.out_transfers ?? o.transfers ?? 0} stops={o.stops_out} from={o.origin || origin} to={o.destination} />
    {(o.back_depart || o.return_at) && <Leg label="Volta" depart={o.back_depart || o.return_at} arrive={o.back_arrive} minutes={o.back_duration_min} count={o.back_transfers ?? 0} stops={o.stops_back} from={o.destination} to={o.origin || origin} />}
    {days != null && days > 0 && <p className="text-sm text-muted-foreground">{days} dias</p>}
    {o.year_avg != null && <div className="text-sm">Média do último ano para este período: <strong>{brl(o.year_avg)}</strong> {delta != null && <Badge variant="outline" className={delta <= 0 ? "text-accent" : "text-destructive"}>{delta <= 0 ? <TrendingDown className="h-3 w-3 mr-1" /> : <TrendingUp className="h-3 w-3 mr-1" />}{Math.abs(delta)}% {delta <= 0 ? "abaixo" : "acima"} da média</Badge>}
      {o.year_basis === "referencia_atual" && <p className="text-xs text-muted-foreground">Histórico em formação; média baseada nos preços atuais do mês.</p>}</div>}
    <EngineLinks input={offerLinkInput(o, origin)} />
    <p className="text-xs text-muted-foreground">Horários previstos pela busca; confirme no site da companhia.</p>
  </article>;
}

export function AirlineTable({ rows, origin }: { rows: AirlinePrice[]; origin: string }) {
  const { engine } = usePreferredEngine();
  if (!rows.length) return null;
  const items = rows.map((r) => ({ r, p: getPreferredLink({ origin, destination: r.destination || "", depart_at: r.depart, return_at: r.return, google_flights_url: r.google_flights_url, skyscanner_url: r.skyscanner_url, momondo_url: r.momondo_url, kayak_url: r.kayak_url, decolar_url: r.decolar_url, airline_site: r.site, kiwi_url: r.kiwi_url }, engine) }));
  const name = (r: AirlinePrice) => `${r.name || r.code || "Não informada"}${r.name && r.code ? ` (${r.code})` : ""}`;
  const dates = (r: AirlinePrice) => `${shortDate(r.depart)}${r.return ? ` – ${shortDate(r.return)}` : ""}`;
  return <div className="space-y-2 min-w-0"><h4 className="font-semibold">Menor preço por companhia</h4>
    <ul className="space-y-2 sm:hidden">{items.map(({ r, p }, i) => <li key={`${r.code}-${i}`} className="rounded-md border border-border/60 p-3 text-sm space-y-1">
      <div className="flex items-start justify-between gap-2"><span className="font-medium break-words min-w-0">{name(r)}</span><span className="font-semibold shrink-0">{brl(r.price)}</span></div>
      <p className="text-xs text-muted-foreground">{flightNumberText(r.flight_number_label)} · {r.transfers ? stopText(r.transfers, r.stops) : "Direto"}</p>{r.one_way_fallback && <OneWayBadge />}
      <div className="flex items-center justify-between gap-2 text-xs"><span>{dates(r)}{r.near_date && <span className="ml-1 text-secondary">· Data próxima</span>}</span>{r.destination && <a className="text-primary underline shrink-0" href={p.url} target="_blank" rel="noopener noreferrer">Abrir no {p.label}</a>}</div>
    </li>)}</ul>
    <div className="hidden overflow-x-auto sm:block"><table className="w-full text-sm text-left"><thead><tr className="border-b text-muted-foreground"><th className="py-2">Companhia</th><th>Preço</th><th>Voo</th><th>Paradas</th><th>Datas</th><th>Abrir</th></tr></thead><tbody>{items.map(({ r, p }, i) =>
    <tr key={`${r.code}-${i}`} className="border-b border-border/50"><td className="py-2 pr-2">{name(r)}</td><td className="font-semibold pr-2">{brl(r.price)}</td><td className="pr-2">{flightNumberText(r.flight_number_label).replace(/^Voo /, "")}</td><td className="pr-2">{r.transfers ? stopText(r.transfers, r.stops) : "Direto"}</td><td className="pr-2">{dates(r)}{r.near_date && <span className="block text-xs text-secondary">Data próxima</span>}</td><td>{r.destination && <Button size="sm" variant="link" className="px-0" asChild><a href={p.url} target="_blank" rel="noopener noreferrer">{p.label}</a></Button>}</td></tr>
  )}</tbody></table></div></div>;
}

/** Linha compacta de uma opção: preço, companhia/voo, datas, paradas e "Abrir"; expande para o OfferCard. */
export function OfferRow({ offer: o, origin }: { offer: FlightOffer; origin: string }) {
  const { engine } = usePreferredEngine();
  const p = getPreferredLink(offerLinkInput(o, origin), engine);
  const stops = o.out_transfers ?? o.transfers ?? 0;
  return <li className="rounded-md border border-border bg-card min-w-0">
    <details className="group">
      <summary className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
        <span className="text-lg font-bold text-accent shrink-0">{brl(o.price)}</span>
        <span className="min-w-0 flex-1 text-sm"><span className="font-medium break-words">{o.airline_name || o.airline || "Companhia não informada"}{o.airline_name && o.airline ? ` (${o.airline})` : ""}</span>
          <span className="block text-xs text-muted-foreground">{flightNumberText(o.flight_number_label)} · {shortDate(o.depart_at)}{o.return_at ? ` – ${shortDate(o.return_at)}` : ""} · {stops ? `${stops} parada${stops === 1 ? "" : "s"}` : "Direto"}{o.origin && o.origin !== origin ? ` · saindo de ${o.origin}` : ""}</span></span>
        <LiveBadge source={o.source} />{o.source === "combo_one_way" && <ComboBadge />}{o.one_way_fallback && <OneWayBadge />}{o.near_date && <NearBadge />}
        {/* No celular os botões vão para a linha de baixo: ao lado, o nome da companhia quebrava no meio. */}
        <span className="flex w-full items-center justify-between gap-2 sm:ml-auto sm:w-auto">
          <span className="text-xs text-primary flex items-center">Detalhes<ChevronDown className="h-3 w-3 ml-0.5 transition-transform group-open:rotate-180" aria-hidden /></span>
          <Button size="sm" asChild className="h-8"><a href={p.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Abrir no ${p.label}`}>Abrir<ExternalLink className="w-3 h-3 ml-1" aria-hidden /></a></Button>
        </span>
      </summary>
      <div className="p-2 pt-0"><OfferCard offer={o} origin={origin} /></div>
    </details>
  </li>;
}
