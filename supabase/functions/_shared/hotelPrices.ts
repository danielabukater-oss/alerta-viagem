// Regras puras da busca de preços de hotel (sem APIs do Deno).

export type TipoOferta = "oficial" | "ota_api" | "busca_externa";

export interface Oferta {
  source: string;
  tipo: TipoOferta;
  price_total: number | null;
  price_night: number | null;
  currency: string;
  url: string | null;
  promo_text: string | null;
  checked_at: string;
  check_in: string;
  check_out: string;
}

export interface Combinacao { check_in: string; check_out: string }

export interface PedidoBusca {
  search_mode: "exact" | "flexible";
  check_in?: string | null;
  check_out?: string | null;
  depart_from?: string | null;
  depart_to?: string | null;
  nights_min?: number | null;
  nights_max?: number | null;
  weekends?: boolean;
  adults: number;
  children_ages: number[];
  rooms: number;
}

export const MAX_COMBINACOES = 6;
const DIA = 86400000;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export const ymd = (d: Date) => d.toISOString().slice(0, 10);
const soma = (d: string, dias: number) => ymd(new Date(Date.parse(`${d}T00:00:00Z`) + dias * DIA));
export const noites = (ci: string, co: string) => Math.round((Date.parse(`${co}T00:00:00Z`) - Date.parse(`${ci}T00:00:00Z`)) / DIA);

/** Valida o pedido vindo da tela (prévia). Devolve a mensagem de erro ou null. */
export function validarPedido(p: unknown, hoje = ymd(new Date())): string | null {
  if (!p || typeof p !== "object") return "Parâmetros inválidos";
  const q = p as Record<string, unknown>;
  const adultos = Number(q.adults), quartos = Number(q.rooms);
  if (!Number.isInteger(adultos) || adultos < 1 || adultos > 16) return "Adultos inválidos";
  if (!Number.isInteger(quartos) || quartos < 1 || quartos > 8) return "Quartos inválidos";
  const idades = q.children_ages ?? [];
  if (!Array.isArray(idades) || idades.length > 8 || idades.some((i) => !Number.isInteger(i) || i < 0 || i > 17)) return "Idades das crianças inválidas";
  if (q.search_mode === "flexible") {
    const de = String(q.depart_from ?? ""), ate = String(q.depart_to ?? "");
    if (!DATA.test(de) || !DATA.test(ate)) return "Período inválido";
    if (de < hoje) return "O período deve ser futuro";
    if (ate < de || noites(de, ate) > 90) return "Período máximo de 90 dias";
    const mi = Number(q.nights_min), ma = Number(q.nights_max);
    if (!Number.isInteger(mi) || !Number.isInteger(ma) || mi < 1 || ma > 60 || ma < mi) return "Noites inválidas";
    return null;
  }
  const ci = String(q.check_in ?? ""), co = String(q.check_out ?? "");
  if (!DATA.test(ci) || !DATA.test(co)) return "Datas inválidas";
  if (ci < hoje) return "O check-in deve ser hoje ou depois";
  if (co <= ci) return "O check-out deve ser depois do check-in";
  if (noites(ci, co) > 60) return "Máximo de 60 noites";
  return null;
}

/** Até 6 combinações de datas. Com "fim de semana", prioriza check-in na sexta/sábado. */
export function combinacoes(p: PedidoBusca): Combinacao[] {
  if (p.search_mode !== "flexible") return [{ check_in: String(p.check_in), check_out: String(p.check_out) }];
  const de = String(p.depart_from), ate = String(p.depart_to);
  const mi = Number(p.nights_min), ma = Number(p.nights_max);
  const dias = noites(de, ate);
  let checkins = Array.from({ length: dias + 1 }, (_, i) => soma(de, i));
  if (p.weekends) {
    const fds = checkins.filter((d) => [5, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()));
    if (fds.length) checkins = fds;
  }
  const duracoes = mi === ma ? [mi] : [mi, Math.round((mi + ma) / 2), ma].filter((v, i, a) => a.indexOf(v) === i);
  const porDuracao = Math.max(1, Math.floor(MAX_COMBINACOES / duracoes.length));
  const escolhidos = espalhar(checkins, porDuracao);
  const out: Combinacao[] = [];
  for (const n of duracoes) for (const ci of escolhidos) out.push({ check_in: ci, check_out: soma(ci, n) });
  return out.slice(0, MAX_COMBINACOES);
}

function espalhar<T>(lista: T[], n: number): T[] {
  if (lista.length <= n) return lista;
  if (n === 1) return [lista[0]];
  return Array.from({ length: n }, (_, i) => lista[Math.round((i * (lista.length - 1)) / (n - 1))]);
}

/** Converte a resposta do Xotelo (preço por noite por agência) em ofertas. */
export function ofertasXotelo(json: unknown, c: Combinacao, tripadvisorKey: string, agora: string): { ofertas: Oferta[]; erro: string | null } {
  const j = json as { error?: unknown; result?: { currency?: string; rates?: { name?: string; code?: string; rate?: number; tax?: number }[] } } | null;
  if (!j || j.error) return { ofertas: [], erro: typeof j?.error === "string" ? j.error : j?.error ? JSON.stringify(j.error).slice(0, 120) : "resposta vazia" };
  const moeda = j.result?.currency ?? "BRL";
  if (moeda !== "BRL") return { ofertas: [], erro: `preços em ${moeda}, não em reais` };
  const n = Math.max(1, noites(c.check_in, c.check_out));
  const url = `https://www.tripadvisor.com.br/Hotel_Review-${tripadvisorKey}-Reviews.html`;
  const ofertas = (j.result?.rates ?? [])
    .filter((r) => Number(r.rate) > 0)
    .map((r) => {
      const noite = Math.round(Number(r.rate) + (Number(r.tax) > 0 ? Number(r.tax) : 0));
      return {
        source: r.name || r.code || "Agência", tipo: "ota_api" as const, price_night: noite, price_total: noite * n, currency: "BRL",
        url, promo_text: null, checked_at: agora, check_in: c.check_in, check_out: c.check_out,
      };
    });
  return { ofertas, erro: ofertas.length ? null : "sem preços para essas datas" };
}

/** Links de busca externa com as datas (preço não confirmado). */
export function linksExternos(
  h: { name: string; city: string | null },
  c: Combinacao,
  p: Pick<PedidoBusca, "adults" | "children_ages" | "rooms">,
  agora: string,
): Oferta[] {
  const q = [h.name, h.city].filter(Boolean).join(" ");
  const base = { tipo: "busca_externa" as const, price_total: null, price_night: null, currency: "BRL", promo_text: null, checked_at: agora, check_in: c.check_in, check_out: c.check_out };
  const google = new URL("https://www.google.com/travel/search");
  google.searchParams.set("q", q);
  google.searchParams.set("checkin", c.check_in);
  google.searchParams.set("checkout", c.check_out);
  google.searchParams.set("adults", String(p.adults));
  google.searchParams.set("hl", "pt-BR");
  google.searchParams.set("gl", "br");
  google.searchParams.set("curr", "BRL");
  const booking = new URL("https://www.booking.com/searchresults.pt-br.html");
  booking.searchParams.set("ss", q);
  booking.searchParams.set("checkin", c.check_in);
  booking.searchParams.set("checkout", c.check_out);
  booking.searchParams.set("group_adults", String(p.adults));
  booking.searchParams.set("no_rooms", String(p.rooms));
  booking.searchParams.set("group_children", String(p.children_ages.length));
  for (const idade of p.children_ages) booking.searchParams.append("age", String(idade));
  booking.searchParams.set("selected_currency", "BRL");
  return [
    { ...base, source: "Google Hotels", url: google.toString() },
    { ...base, source: "Booking.com", url: booking.toString() },
  ];
}

/** Menor preço comparável ao alvo (diária ou total), ignorando links sem preço. */
export function melhorPreco(ofertas: Oferta[], tipoAlvo: "diaria" | "total"): Oferta | null {
  const chave = (o: Oferta) => (tipoAlvo === "total" ? o.price_total : o.price_night);
  return ofertas.filter((o) => o.tipo !== "busca_externa" && chave(o) != null).sort((a, b) => chave(a)! - chave(b)!)[0] ?? null;
}

export interface EstadoAlerta {
  target_type: "diaria" | "total";
  target_price: number | null;
  last_price: number | null;
  last_promo_text: string | null;
  last_notified_at: string | null;
}

/** Decide se avisa: alvo atingido, queda ≥ 10% ou promoção nova — no máximo 1 aviso por dia. */
export function motivoAviso(a: EstadoAlerta, preco: number | null, promo: string | null, agora = Date.now()): string | null {
  if (a.last_notified_at && agora - Date.parse(a.last_notified_at) < DIA) return null;
  if (preco != null && a.target_price != null && preco <= Number(a.target_price)) return "alvo";
  if (preco != null && a.last_price != null && preco <= Number(a.last_price) * 0.9) return "queda";
  if (promo && promo !== a.last_promo_text) return "promocao";
  return null;
}

export const FREQ_MS: Record<string, number> = { "6h": 6 * 3600e3, "12h": 12 * 3600e3, "24h": 24 * 3600e3 };

/** Data limite do alerta: depois dela, o alerta expira. */
export function ultimoCheckin(a: { search_mode: string; check_in: string | null; depart_to: string | null }): string | null {
  return a.search_mode === "flexible" ? a.depart_to : a.check_in;
}
