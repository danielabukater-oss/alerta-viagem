// Preço de hotel pelo Google Hotéis, em fontes gratuitas (Daniel, 28/12/2026): reserva para quando a Xotelo não tem tarifa.
// Módulo puro (sem Deno), testado em tests/precoHotel.test.ts. Ordem: Bright Data, depois HasData.
export type PedidoPreco = { check_in: string; check_out: string; adults: number; children_ages: number[]; rooms: number };
export type Tarifa = { site: string; diaria: number; total: number; url: string | null };
export type FonteHotel = "brightdata" | "hasdata";
export const ORDEM_HOTEL: FonteHotel[] = ["brightdata", "hasdata"];
export type RespostaHotel = { ok: boolean; tarifas: Tarifa[]; bloqueio?: "unauthorized" | "monthly_limit" | "rate_limit"; erro?: string };

const obj = (x: unknown): Record<string, any> => (x && typeof x === "object" ? x as Record<string, any> : {});
const COMUNS = new Set(["hotel", "hoteis", "pousada", "resort", "apart", "flat", "inn", "the", "de", "da", "do", "dos", "das", "e", "by", "spa", "praia"]);
const palavras = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !COMUNS.has(w));
/** Preço de outro hotel é pior que nenhum preço: as palavras próprias do nome cadastrado têm que aparecer no achado. */
export function mesmoHotel(cadastrado: string, achado: string, cidade?: string | null): boolean {
  const daCidade = new Set(palavras(cidade ?? "")), nome = palavras(cadastrado), alvo = new Set(palavras(achado));
  const proprias = nome.filter((w) => !daCidade.has(w)), usa = proprias.length ? proprias : nome;
  if (!usa.length || !alvo.size) return false;
  return usa.filter((w) => alvo.has(w)).length / usa.length >= 0.75;
}
const noites = (p: PedidoPreco) => Math.max(1, Math.round((Date.parse(p.check_out) - Date.parse(p.check_in)) / 864e5));
const link = (u: unknown) => /^https:\/\//.test(String(u ?? "")) ? String(u) : null;
/** Links do Google são de anúncio e vencem: usa só o endereço do próprio site (pcurl), que já leva as datas. */
export function linkDoSite(u: unknown): string | null {
  const l = link(u);
  if (!l) return null;
  if (!/^https:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+|googleadservices\.com)\//i.test(l)) return l;
  const m = l.match(/[?&]pcurl=([^&]+)/);
  try { return m ? link(decodeURIComponent(m[1])) : null; } catch { return null; }
}
const arred = (n: number) => Math.round(n * 100) / 100;
/** Google mostra 1 quarto com até 6 pessoas: fora disso o preço não seria o do pedido. */
export const cabeNoGoogle = (p: PedidoPreco) => p.rooms === 1 && p.adults >= 1 && p.adults + p.children_ages.length <= 6;

export function lerBrightHotel(corpo: unknown, nome: string, cidade: string | null, p: PedidoPreco): RespostaHotel {
  const b = obj(corpo), o = obj(b.overview), r = obj(o.requested);
  if (!o.title) return { ok: true, tarifas: [], erro: "hotel não identificado" };
  if (!mesmoHotel(nome, String(o.title), cidade)) return { ok: true, tarifas: [], erro: `achou outro hotel (${String(o.title).slice(0, 60)})` };
  if (r.start_date !== p.check_in || r.end_date !== p.check_out) return { ok: true, tarifas: [], erro: "datas diferentes das pedidas" };
  // Preço para menos gente que o pedido é preço errado.
  const pessoas = p.adults + p.children_ages.length;
  if (r.occupancy != null && Number(r.occupancy) !== pessoas) return { ok: true, tarifas: [], erro: "número de hóspedes diferente do pedido" };
  const n = noites(p), porSite = new Map<string, Tarifa>();
  for (const x of Array.isArray(b.prices) ? b.prices : []) {
    const noite = obj(x.price), tudo = obj(x.price_with_tax), base = Number(noite.value);
    if (!(base > 0) || (noite.currency ?? o.currency) !== "BRL" || (tudo.currency ?? "BRL") !== "BRL") continue;
    // price = por noite. price_with_tax é o TOTAL na lista de anúncios e a DIÁRIA na lista comum (conferido em 29/12/2026):
    // só vale como total quando cobre todas as noites; senão é diária.
    const t = Number(tudo.value) || 0, total = t >= base * n * 0.98 ? t : Math.max(base, t) * n;
    const site = String(x.title ?? "Google Hotéis"), url = linkDoSite(x.link), antes = porSite.get(site);
    const melhor = !antes || total < antes.total ? { site, diaria: arred(total / n), total: arred(total), url } : antes;
    porSite.set(site, { ...melhor, url: melhor.url ?? url ?? antes?.url ?? null });
  }
  return { ok: true, tarifas: [...porSite.values()] };
}

export function lerHasHotel(corpo: unknown, nome: string, cidade: string | null, p: PedidoPreco): RespostaHotel {
  const b = obj(corpo), n = noites(p);
  const moeda = obj(b.searchParameters ?? b.search_parameters).currency;
  if (moeda && String(moeda).toUpperCase() !== "BRL") return { ok: true, tarifas: [], erro: "moeda diferente" };
  const props = Array.isArray(b.properties) ? b.properties : [];
  const h = [b, ...props].find((x) => x?.name && mesmoHotel(nome, String(x.name), cidade));
  if (!h) return { ok: true, tarifas: [], erro: "hotel não identificado" };
  const num = (x: unknown) => { const o = obj(x); return Number(o.extractedLowest ?? o.extracted_lowest ?? o.extractedBeforeTaxesFees ?? 0); };
  const semTaxas = (x: any) => { const o = obj(x.totalRate ?? x.ratePerNight); return !(o.extractedLowest ?? o.extracted_lowest) && !!o.extractedBeforeTaxesFees; };
  const ler = (x: any, site: string): Tarifa | null => {
    const diaria = num(x.ratePerNight ?? x.rate_per_night), total = num(x.totalRate ?? x.total_rate);
    if (!(diaria > 0) && !(total > 0)) return null;
    const tudo = total >= diaria * n * 0.98 ? total : diaria * n; // total menor que as noites é diária repetida
    return { site: semTaxas(x) ? `${site}, sem taxas` : site, diaria: arred(diaria || tudo / n), total: arred(tudo), url: linkDoSite(x.link) };
  };
  const porSite = (Array.isArray(h.prices) ? h.prices : []).map((x: any) => ler(x, String(x.source ?? "Google Hotéis"))).filter(Boolean) as Tarifa[];
  const geral = porSite.length ? null : ler(h, "Google Hotéis");
  return { ok: true, tarifas: porSite.length ? porSite : geral ? [geral] : [] };
}

export function criarFontesHotel(ch: { brightdata?: string; zona?: string; hasdata?: string }, buscar: typeof fetch = fetch) {
  const pedir = async (url: string, init: RequestInit, ler: (j: unknown) => RespostaHotel): Promise<RespostaHotel> => {
    try {
      const r = await buscar(url, { ...init, signal: AbortSignal.timeout(25000) });
      if (!r.ok) return { ok: false, tarifas: [], erro: `HTTP ${r.status}`, bloqueio: r.status === 401 || r.status === 403 ? "unauthorized" : r.status === 402 ? "monthly_limit" : r.status === 429 ? "rate_limit" : undefined };
      return ler(await r.json());
    } catch (e) { return { ok: false, tarifas: [], erro: e instanceof Error ? e.name : "falha" }; }
  };
  return {
    ligada: (f: FonteHotel) => !!ch[f],
    consultar: (f: FonteHotel, nome: string, cidade: string | null, p: PedidoPreco) => {
      const q = [nome, cidade].filter(Boolean).join(" ");
      if (f === "brightdata") {
        // A fonte ignora idades de criança (devolvia preço só dos adultos): conta todos como adultos, nunca fica abaixo do real.
        const u = `https://www.google.com/travel/hotels?${new URLSearchParams({ q, brd_dates: `${p.check_in},${p.check_out}`, brd_occupancy: String(p.adults + p.children_ages.length), brd_currency: "BRL", gl: "br", hl: "pt", brd_json: "1" })}`;
        return pedir("https://api.brightdata.com/request", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ch.brightdata}` }, body: JSON.stringify({ zone: ch.zona || "serp_api1", url: u, format: "raw" }) }, (j) => lerBrightHotel(j, nome, cidade, p));
      }
      return pedir(`https://api.hasdata.com/scrape/google/hotels?${new URLSearchParams({ q, checkInDate: p.check_in, checkOutDate: p.check_out, adults: String(p.adults), ...(p.children_ages.length ? { children: String(p.children_ages.length), childrenAges: p.children_ages.join(",") } : {}), currency: "BRL", gl: "br", hl: "pt" })}`,
        { headers: { "x-api-key": ch.hasdata ?? "" } }, (j) => lerHasHotel(j, nome, cidade, p));
    },
  };
}
