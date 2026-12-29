// Link que abre a SAÍDA certa no site da companhia (Daniel, 24/12/2026: "não vai no site certo, não acha").
// Usado pelo site e pelos avisos. Formatos conferidos abrindo os sites em 24/12/2026; sem formato conferido devolve null.

/** Códigos da própria MSC (página Search-Result). Navio + data + noites deixa só a viagem certa: no mesmo dia o navio vende várias. */
const NAVIOS_MSC: Record<string, string> = { seaview: "SV", armonia: "AX", musica: "MU", divina: "DI", splendida: "SP", virtuosa: "VI", fantasia: "FA" };
/** Códigos da Costa (filtro "Navio" de cruises.html). */
const NAVIOS_COSTA: Record<string, string> = { serena: "SE", diadema: "DI", deliziosa: "DE", fascinosa: "FS", favolosa: "FA", pacifica: "PA" };

/** Portos conferidos no filtro "Portos de embarque" da MSC (embkPort), 29/12/2026. */
const PORTOS_MSC: Record<string, string> = { santos: "SSZ", "rio de janeiro": "RIO", itajai: "ITJ", salvador: "SSA", maceio: "MCZ", paranagua: "PNG", "balneario camboriu": "CBU", "buenos aires": "BUE", montevideu: "MVD" };

/** A busca da MSC não tem campo de criança: com "2|2|0|0" ela responde "Nenhum resultado" para QUALQUER saída
 *  (visto em 29/12/2026). Vai sempre 2 adultos; as crianças entram na reserva. */
const PAX_MSC = "2|0|0|0";
const nomeNavio = (s: string) => limpo(s).replace(/^(msc|costa)\s+/, "");
const fimDoMes = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).toISOString().slice(0, 10);

const limpo = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const mais = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export interface SaidaParaLink { line: string; ship: string; embark_date: string; nights: number | null; kind?: string | null; embark_port?: string | null }

/** Busca da MSC Brasil com o que a pessoa filtrou: período, navio, porto e noites. */
export function linkBuscaMsc(f: { de?: string; ate?: string; navio?: string; porto?: string; noitesMin?: number | null; noitesMax?: number | null }): string {
  const p = new URLSearchParams({ area: "SOA" });
  if (f.de && f.ate) { p.set("departureDateFrom", br(f.de)); p.set("departureDateTo", br(f.ate)); }
  p.set("passengers", PAX_MSC); p.set("page", "1");
  const navio = NAVIOS_MSC[nomeNavio(f.navio ?? "")], porto = PORTOS_MSC[limpo(f.porto ?? "")];
  if (navio) p.set("ships", navio);
  if (porto) p.set("embkPort", porto);
  if (f.noitesMin || f.noitesMax) {
    const de = f.noitesMin ?? 1, ate = Math.min(f.noitesMax ?? 30, 30);
    if (ate >= de) p.set("nights", Array.from({ length: ate - de + 1 }, (_, i) => de + i).join(","));
  }
  return `https://www.msccruzeiros.com.br/Search-Result?${p.toString()}`;
}

/** Costa: só mês + navio. Com porto ou duração junto, o site mostra "Não existem resultados" mesmo havendo saídas
 *  (visto em 29/12/2026: o navio é vendido por embarques em vários portos, com datas diferentes).
 *  sameEmbarkDisembarkPort=false: sem isso as viagens só de ida somem. */
export function linkBuscaCosta(data: string, navio?: string): string {
  const mes = `${data.slice(0, 7)}-01`, cod = NAVIOS_COSTA[nomeNavio(navio ?? "")];
  return `https://www.costacruzeiros.com/cruises.html?page=1#occupancy_BRL_anonymous=AA&%7B!tag=dateTag%7DexactDates=${mes},${mes},MONTH,0&sameEmbarkDisembarkPort=false&group.sort=pricelow${cod ? `&%7B!tag=shipsTag%7DshipId=${cod}` : ""}`;
}

/** Outras datas do mesmo navio e porto no mês da saída (quando a data certa esgotou). Só MSC com navio conhecido. */
export function linkOutrasDatas(s: SaidaParaLink): string | null {
  if (limpo(s.line) !== "msc" || !NAVIOS_MSC[nomeNavio(s.ship)]) return null;
  return linkBuscaMsc({ de: `${s.embark_date.slice(0, 7)}-01`, ate: fimDoMes(s.embark_date), navio: s.ship, porto: s.embark_port ?? "" });
}

export function linkDaSaidaNaCompanhia(s: SaidaParaLink): string | null {
  const linha = limpo(s.line), navio = nomeNavio(s.ship);
  // Escala: a data é a da passagem pelo porto; a viagem começou alguns dias antes.
  const escala = s.kind === "escala";
  if (linha === "msc") {
    const cod = NAVIOS_MSC[navio];
    const p = new URLSearchParams({ departureDateFrom: br(escala ? mais(s.embark_date, -10) : s.embark_date), departureDateTo: br(s.embark_date), passengers: PAX_MSC, page: "1" });
    if (cod) p.set("ships", cod);
    else p.set("area", "SOA");
    // Uma noite de folga para cada lado: a fonte das datas às vezes conta diferente da MSC.
    if (s.nights && !escala) p.set("nights", [s.nights - 1, s.nights, s.nights + 1].filter((n) => n > 0).join(","));
    return `https://www.msccruzeiros.com.br/Search-Result?${p.toString()}`;
  }
  if (linha.startsWith("costa")) {
    return linkBuscaCosta(s.embark_date, s.ship);
  }
  if (linha.startsWith("celebrity") && !escala) return `https://www.celebritycruises.com/cruises?search=startDate:${s.embark_date}~${s.embark_date}`;
  return null;
}
