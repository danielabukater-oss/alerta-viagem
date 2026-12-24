// Link que abre a SAÍDA certa no site da companhia (Daniel, 24/12/2026: "não vai no site certo, não acha").
// Usado pelo site e pelos avisos. Formatos conferidos abrindo os sites em 24/12/2026; sem formato conferido devolve null.

/** Códigos da própria MSC (página Search-Result). Navio + data + noites deixa só a viagem certa: no mesmo dia o navio vende várias. */
const NAVIOS_MSC: Record<string, string> = { seaview: "SV", armonia: "AX", musica: "MU", divina: "DI", splendida: "SP", virtuosa: "VI", fantasia: "FA" };
/** Códigos da Costa (filtro "Navio" de cruises.html). */
const NAVIOS_COSTA: Record<string, string> = { serena: "SE", diadema: "DI", deliziosa: "DE", fascinosa: "FS", favolosa: "FA", pacifica: "PA" };

const limpo = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const mais = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export interface SaidaParaLink { line: string; ship: string; embark_date: string; nights: number | null; kind?: string | null }

export function linkDaSaidaNaCompanhia(s: SaidaParaLink, adultos = 2, criancas = 0): string | null {
  const linha = limpo(s.line), navio = limpo(s.ship).replace(/^(msc|costa)\s+/, "");
  // Escala: a data é a da passagem pelo porto; a viagem começou alguns dias antes.
  const escala = s.kind === "escala";
  if (linha === "msc") {
    const cod = NAVIOS_MSC[navio];
    const p = new URLSearchParams({ departureDateFrom: br(escala ? mais(s.embark_date, -10) : s.embark_date), departureDateTo: br(s.embark_date), passengers: `${Math.max(1, adultos)}|${criancas}|0|0`, page: "1" });
    if (cod) p.set("ships", cod);
    else p.set("area", "SOA");
    // Uma noite de folga para cada lado: a fonte das datas às vezes conta diferente da MSC.
    if (s.nights && !escala) p.set("nights", [s.nights - 1, s.nights, s.nights + 1].filter((n) => n > 0).join(","));
    return `https://www.msccruzeiros.com.br/Search-Result?${p.toString()}`;
  }
  if (linha.startsWith("costa")) {
    const cod = NAVIOS_COSTA[navio];
    // "DATE,3" = ± 3 dias (o "data exata" do site deles não acha nem a própria saída); ida só também entra.
    const data = escala ? `${s.embark_date.slice(0, 7)}-01,${s.embark_date.slice(0, 7)}-01,MONTH,0` : `${s.embark_date},${s.embark_date},DATE,3`;
    return `https://www.costacruzeiros.com/cruises.html?page=1#occupancy_BRL_anonymous=AA&%7B!tag=dateTag%7DexactDates=${data}&sameEmbarkDisembarkPort=false&group.sort=pricelow${cod ? `&%7B!tag=shipsTag%7DshipId=${cod}` : ""}`;
  }
  if (linha.startsWith("celebrity") && !escala) return `https://www.celebritycruises.com/cruises?search=startDate:${s.embark_date}~${s.embark_date}`;
  return null;
}
