import { ExternalLink, Plane, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { brl, flightLinks, shortDate } from "@/lib/flightLinks";

export type FlightOffer = {
  origin?: string; destination: string; city?: string; depart_at: string | null; return_at: string | null;
  days?: number | null; price: number; airline?: string | null; airline_name?: string | null; airline_site?: string | null;
  transfers?: number; link?: string | null; google_flights_url?: string | null; kayak_url?: string | null;
  out_depart?: string | null; out_arrive?: string | null; out_duration_min?: number | null; out_transfers?: number | null;
  stops_out?: Array<{ code: string; name?: string }>;
  back_depart?: string | null; back_arrive?: string | null; back_duration_min?: number | null; back_transfers?: number | null;
  stops_back?: Array<{ code: string; name?: string }>;
  year_avg?: number | null; year_min?: number | null; year_samples?: number; year_basis?: string;
};

export type AirlinePrice = { code?: string | null; name?: string | null; site?: string | null; price: number; depart?: string | null; return?: string | null; transfers?: number | null; stops?: Array<{ code: string; name?: string }>; destination?: string; city?: string; link?: string | null; google_flights_url?: string | null; kayak_url?: string | null };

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

export default function OfferCard({ offer: o, origin }: { offer: FlightOffer; origin: string }) {
  const links = flightLinks({ origin: o.origin || origin, destination: o.destination, depart_at: o.depart_at, return_at: o.return_at, google_flights_url: o.google_flights_url, kayak_url: o.kayak_url });
  const days = o.days ?? (o.depart_at && o.return_at ? Math.round((new Date(o.return_at).getTime() - new Date(o.depart_at).getTime()) / 864e5) : null);
  const delta = o.year_avg && o.year_avg > 0 ? Math.round((o.price / o.year_avg - 1) * 100) : null;
  return <article className="rounded-md border border-border bg-card p-4 space-y-3 min-w-0">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><p className="text-2xl font-bold text-accent">{brl(o.price)}</p><p className="font-semibold">{o.airline_name || o.airline || "Companhia não informada"}{o.airline && o.airline_name && ` (${o.airline})`}</p>
        {o.airline_site && <a className="text-xs text-primary underline" href={o.airline_site.startsWith("http") ? o.airline_site : `https://${o.airline_site}`} target="_blank" rel="noopener noreferrer">Site da companhia <ExternalLink className="inline h-3 w-3" /></a>}</div>
      <p className="text-sm text-muted-foreground">{o.city || o.destination}{o.city && ` (${o.destination})`}</p>
    </div>
    <Leg label="Ida" depart={o.out_depart || o.depart_at} arrive={o.out_arrive} minutes={o.out_duration_min} count={o.out_transfers ?? o.transfers ?? 0} stops={o.stops_out} from={o.origin || origin} to={o.destination} />
    {(o.back_depart || o.return_at) && <Leg label="Volta" depart={o.back_depart || o.return_at} arrive={o.back_arrive} minutes={o.back_duration_min} count={o.back_transfers ?? 0} stops={o.stops_back} from={o.destination} to={o.origin || origin} />}
    {days != null && days > 0 && <p className="text-sm text-muted-foreground">{days} dias</p>}
    {o.year_avg != null && <div className="text-sm">Média do último ano para este período: <strong>{brl(o.year_avg)}</strong> {delta != null && <Badge variant="outline" className={delta <= 0 ? "text-accent" : "text-destructive"}>{delta <= 0 ? <TrendingDown className="h-3 w-3 mr-1" /> : <TrendingUp className="h-3 w-3 mr-1" />}{Math.abs(delta)}% {delta <= 0 ? "abaixo" : "acima"} da média</Badge>}
      {o.year_basis === "referencia_atual" && <p className="text-xs text-muted-foreground">Histórico em formação; média baseada nos preços atuais do mês.</p>}</div>}
    <div className="flex flex-wrap gap-2">
      {o.link && <Button size="sm" asChild><a href={o.link} target="_blank" rel="noopener noreferrer"><Plane className="h-4 w-4 mr-1" />Ver oferta</a></Button>}
      <Button size="sm" variant="outline" asChild><a href={links.google} target="_blank" rel="noopener noreferrer">Google Voos</a></Button>
      <Button size="sm" variant="outline" asChild><a href={links.kayak} target="_blank" rel="noopener noreferrer">Kayak</a></Button>
    </div>
    <p className="text-xs text-muted-foreground">Horários previstos pela busca; confirme no site da companhia.</p>
  </article>;
}

export function AirlineTable({ rows }: { rows: AirlinePrice[] }) {
  if (!rows.length) return null;
  return <div className="space-y-2 min-w-0"><h4 className="font-semibold">Menor preço por companhia</h4><div className="overflow-x-auto"><table className="w-full text-sm text-left min-w-[430px]"><thead><tr className="border-b text-muted-foreground"><th className="py-2">Companhia</th><th>Preço</th><th>Voo</th><th>Datas</th><th>Oferta</th></tr></thead><tbody>{rows.map((r, i) => <tr key={`${r.code}-${i}`} className="border-b border-border/50"><td className="py-2">{r.name || r.code || "Não informada"}{r.name && r.code && ` (${r.code})`}</td><td className="font-semibold">{brl(r.price)}</td><td>{r.transfers ? stopText(r.transfers, r.stops) : "Direto"}</td><td>{shortDate(r.depart)}{r.return ? ` – ${shortDate(r.return)}` : ""}</td><td>{r.link && <Button size="sm" variant="link" asChild><a href={r.link} target="_blank" rel="noopener noreferrer">Ver</a></Button>}</td></tr>)}</tbody></table></div></div>;
}