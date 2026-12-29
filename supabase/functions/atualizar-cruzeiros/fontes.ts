// Preços de cruzeiros por fontes gratuitas, sem IA (Daniel, 28/12/2026). Módulo puro, testado em tests/fontesCruzeiros.test.ts.
// Ordem: tabelas do Melhores Destinos (reais) → Cruise Price Check (sem chave, tarifa em dólar) → site da Costa, lido pela Apify (sercul/costa-cruises).
export type SaidaBase = { id: string; ship: string; embark_date: string; nights: number | null };
export type PrecoNovo = { sailing_id: string; price: number; currency: string; basis: string; source: string; source_url: string; observed_at: string };
export type Achado = { ship: string; embark_date: string; nights: number | null; price: number; currency: string; basis: string; source: string; source_url: string; observed_at: string };
export type Ultimo = { price: number; currency: string; source: string; observed_at: string };

export const FONTE_MD = "Melhores Destinos (tabela)";
export const FONTE_CPC = "Cruise Price Check (tarifa dos EUA)";
export const FONTE_COSTA = "Costa (tarifa da Europa)";
/** Preços destas fontes já vêm prontos: a IA não precisa reler. */
export const SEM_IA = [FONTE_MD, FONTE_CPC, FONTE_COSTA];
export const PAGINAS_MD: { url: string; navio?: string }[] = [
  { url: "https://www.melhoresdestinos.com.br/cruzeiros-baratos-brasil.html" },
  { url: "https://www.melhoresdestinos.com.br/cruzeiros-brasil-temporada-2026-27.html" },
  { url: "https://www.melhoresdestinos.com.br/cruzeiro-reveillon-ano-novo.html" },
  { url: "https://www.melhoresdestinos.com.br/costa-cruzeiros-venda-temporada-2026-27-desconto.html" },
  { url: "https://www.melhoresdestinos.com.br/corazul-cruzeiros-brasil-valores.html", navio: "Buenavista" },
  { url: "https://www.melhoresdestinos.com.br/promocao/msc-cruzeiros-brasil-tarifa-super-bingo" },
];
const DIA = 864e5;
export const VALE_REAIS_DIAS = 21;

export const navioIgual = (a: string, b: string) => {
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(corazul|ms|mv) /, "");
  return !!n(a) && n(a) === n(b);
};

/** Linhas "Navio | dd/mm/aaaa (N noites) | roteiro | A partir de R$ X" das tabelas. A data do preço é a da última edição da página. */
export function lerTabelasMD(html: string, url: string, navioPadrao: string | undefined, agora: number): Achado[] {
  const mod = html.match(/"dateModified":\s*"([^"]+)"/)?.[1], quando = mod ? Date.parse(mod) : NaN;
  // Página sem data ou parada há semanas: o preço já não vale.
  if (!Number.isFinite(quando) || agora - quando > VALE_REAIS_DIAS * DIA || quando > agora + DIA) return [];
  const out: Achado[] = [];
  for (const tr of html.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const c = [...tr[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((x) => x[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, "-").replace(/\s+/g, " ").trim());
    const i = c.findIndex((x) => /\d{2}\/\d{2}\/\d{4}/.test(x)); if (i < 0) continue;
    const [, d, m, a] = c[i].match(/(\d{2})\/(\d{2})\/(\d{4})/)!, data = `${a}-${m}-${d}`;
    const dt = new Date(`${data}T12:00:00Z`);
    if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== data) continue; // 31/11 existe na página
    const ship = i > 0 ? c[i - 1] : navioPadrao, valor = c.slice(i + 1).map((x) => x.match(/R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?([\s\S]*)/)).find(Boolean);
    if (!ship || !valor) continue;
    const cabine = valor[2].match(/\(([^)]+)\)/)?.[1];
    out.push({ ship, embark_date: data, nights: Number(c[i].match(/(\d+)\s*noites?/)?.[1]) || null, price: Number(valor[1].replace(/\./g, "")), currency: "BRL",
      basis: `a partir de, por pessoa em cabine dupla${cabine ? ` (${cabine.trim()})` : ""}`, source: FONTE_MD, source_url: url, observed_at: new Date(quando).toISOString() });
  }
  return out;
}

const CABINE: Record<string, string> = { inside: "interna", outside: "externa", balcony: "varanda", suite: "suíte" };
// deno-lint-ignore no-explicit-any
export function lerCPC(corpo: any): { achados: Achado[]; paginas: number } {
  const achados: Achado[] = [];
  for (const c of Array.isArray(corpo?.data) ? corpo.data : []) {
    // deno-lint-ignore no-explicit-any
    const f = (Array.isArray(c?.fares) ? c.fares : []).filter((x: any) => Number(x?.price) > 0 && x.currency === "USD" && x.fareBasis === "per_person" && x.occupancy === 2 && Number.isFinite(Date.parse(x.checkedAt)))
      // deno-lint-ignore no-explicit-any
      .sort((x: any, y: any) => x.price - y.price)[0];
    if (!f || !/^\d{4}-\d{2}-\d{2}$/.test(c.departureDate ?? "") || !/^https:\/\/cruisepricecheck\.com\//.test(c.url ?? "")) continue;
    achados.push({ ship: String(c.ship), embark_date: c.departureDate, nights: Number(c.nights) || null, price: Number(f.price), currency: "USD",
      basis: `a partir de, por pessoa em cabine dupla (${CABINE[f.cabin] ?? f.cabin}${c.taxesIncluded ? ", com impostos" : ""})`, source: FONTE_CPC, source_url: c.url, observed_at: new Date(f.checkedAt).toISOString() });
  }
  return { achados, paginas: Number(corpo?.pagination?.totalPages) || 1 };
}

/** Site oficial da Costa (loja italiana, em euro). "duration" vem em dias: as noites saem das datas. */
// deno-lint-ignore no-explicit-any
export function lerCosta(itens: any, agora: number): Achado[] {
  const out: Achado[] = [];
  for (const x of Array.isArray(itens) ? itens : []) {
    const ida = String(x?.departureDate ?? "").slice(0, 10), volta = String(x?.arrivalDate ?? "").slice(0, 10), preco = Number(x?.price?.amount);
    if (!(preco > 0) || x.price.currency !== "EUR" || !x.shipName || !/^\d{4}-\d{2}-\d{2}$/.test(ida)) continue;
    const noites = Math.round((Date.parse(volta) - Date.parse(ida)) / DIA);
    out.push({ ship: String(x.shipName), embark_date: ida, nights: noites > 0 ? noites : null, price: preco, currency: "EUR", basis: "a partir de, por pessoa em cabine dupla (interna)",
      source: FONTE_COSTA, source_url: "https://www.costacrociere.it/", observed_at: new Date(agora).toISOString() });
  }
  return out;
}

/** Mesmo navio, mesma data e mesmas noites (o mesmo embarque pode ser vendido em trechos de tamanhos diferentes). */
export function acharSaida(a: Achado, saidas: SaidaBase[]): SaidaBase | null {
  const c = saidas.filter((s) => s.embark_date === a.embark_date && navioIgual(s.ship, a.ship));
  if (a.nights == null || c.some((s) => s.nights == null)) return c.length === 1 ? c[0] : null;
  return c.find((s) => s.nights === a.nights) ?? null;
}

export function deveGravar(u: Ultimo | undefined, n: Achado, agora: number): boolean {
  if (!(n.price >= 50 && n.price <= 200000)) return false;
  if (!u) return true;
  if (Date.parse(n.observed_at) <= Date.parse(u.observed_at)) return false;
  // Tabela em reais recente vale mais que a tarifa americana.
  if (u.source === FONTE_MD && n.source !== FONTE_MD && agora - Date.parse(u.observed_at) <= VALE_REAIS_DIAS * DIA) return false;
  // Preço igual só é regravado a cada 6 dias, para mostrar que continua valendo sem encher o banco.
  return !(u.price === n.price && u.currency === n.currency && Date.parse(n.observed_at) - Date.parse(u.observed_at) < 6 * DIA);
}

/** Junta os achados, na ordem de prioridade, em no máximo um preço novo por saída. */
export function escolherNovos(achados: Achado[], saidas: SaidaBase[], ultimo: Map<string, Ultimo>, agora: number): { novos: PrecoNovo[]; cobertas: Set<string> } {
  const novos: PrecoNovo[] = [], cobertas = new Set<string>();
  for (const a of achados) {
    const s = acharSaida(a, saidas);
    if (!s || cobertas.has(s.id)) continue;
    const u = ultimo.get(s.id);
    // Tabela mais velha que o preço já gravado não cobre a saída: deixa a próxima fonte tentar.
    if (a.source === FONTE_MD && u && u.source !== FONTE_MD && Date.parse(a.observed_at) <= Date.parse(u.observed_at)) continue;
    cobertas.add(s.id);
    if (deveGravar(u, a, agora)) novos.push({ sailing_id: s.id, price: a.price, currency: a.currency, basis: a.basis, source: a.source, source_url: a.source_url, observed_at: a.observed_at });
  }
  return { novos, cobertas };
}
