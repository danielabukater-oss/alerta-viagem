// Busca de preços/links de hotel feita no NAVEGADOR, usada quando a função check-hotel-prices
// do servidor não responde (ex.: ainda não publicada). Mesmo formato de resposta da função.
// - Preço numérico só do Xotelo (exige o link do TripAdvisor do hotel); nunca inventa preço.
// - Site oficial: só o link (ler promoções exige o servidor).
// - Links de comparação (Google Hotels, Booking, Trivago, Decolar) com as datas.

export interface PedidoLocal {
  check_in: string;
  check_out: string;
  adults: number;
  children_ages: number[];
  rooms: number;
}

export interface OfertaLocal {
  source: string;
  tipo: "oficial" | "ota_api" | "busca_externa";
  price_total: number | null;
  price_night: number | null;
  currency: string;
  url: string | null;
  promo_text: string | null;
  checked_at: string;
  check_in: string;
  check_out: string;
}

export interface RespostaLocal {
  combinacoes: { check_in: string; check_out: string }[];
  ofertas: OfertaLocal[];
  fontes: string[];
  erros: { fonte: string; erro: string }[];
  checked_at: string;
}

export interface HotelLocal {
  name: string;
  city: string | null;
  tripadvisor_key: string | null;
  official_url: string | null;
}

export function addDias(d: string, n: number): string {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

export function noites(ci: string, co: string): number {
  return Math.max(1, Math.round((Date.parse(`${co}T12:00:00Z`) - Date.parse(`${ci}T12:00:00Z`)) / 86400000));
}

/** Até 6 combinações check-in/noites dentro do intervalo (igual à função do servidor). */
export function combinacoes(de: string, ate: string, nMin: number, nMax: number, fimDeSemana = false, max = 6, hoje?: string) {
  const h = hoje ?? new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const inicio = de < h ? h : de;
  if (ate < inicio) return [];
  const dias: string[] = [];
  for (let d = inicio; d <= ate && dias.length < 400; d = addDias(d, 1)) dias.push(d);
  const noitesLista = [...new Set([nMin, Math.round((nMin + nMax) / 2), nMax])].filter((n) => n >= 1 && n <= 60);
  let candidatos = dias;
  if (fimDeSemana) {
    const fds = dias.filter((d) => [5, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()));
    if (fds.length) candidatos = fds;
  }
  const porNoite = Math.max(1, Math.ceil(max / noitesLista.length));
  const passo = Math.max(1, Math.floor(candidatos.length / porNoite));
  const escolhidos = candidatos.filter((_, i) => i % passo === 0).slice(0, porNoite);
  const out: { check_in: string; check_out: string }[] = [];
  for (const ci of escolhidos) for (const n of noitesLista) if (out.length < max) out.push({ check_in: ci, check_out: addDias(ci, n) });
  return out;
}

export function linksComparacao(nome: string, cidade: string | null, p: PedidoLocal): { source: string; url: string }[] {
  const q = encodeURIComponent([nome, cidade].filter(Boolean).join(" "));
  const nCh = p.children_ages.length;
  const idades = p.children_ages.map((i) => `&age=${i}`).join("");
  return [
    { source: "Google Hotels", url: `https://www.google.com/travel/search?q=${q}&checkin=${p.check_in}&checkout=${p.check_out}&adults=${p.adults}&hl=pt-BR&gl=br&curr=BRL` },
    {
      source: "Booking.com",
      url: `https://www.booking.com/searchresults.pt-br.html?ss=${q}&checkin=${p.check_in}&checkout=${p.check_out}` +
        `&group_adults=${p.adults}&group_children=${nCh}${idades}&no_rooms=${p.rooms}&selected_currency=BRL`,
    },
    { source: "Trivago", url: `https://www.trivago.com.br/pt-BR/srl?search=${q}` },
    { source: "Decolar", url: `https://www.google.com/search?q=${q}+site%3Adecolar.com` },
  ];
}

async function xoteloNoNavegador(key: string, p: PedidoLocal): Promise<{ name: string; rate: number }[]> {
  const url = `https://data.xotelo.com/api/rates?hotel_key=${encodeURIComponent(key)}&chk_in=${p.check_in}&chk_out=${p.check_out}` +
    `&currency=BRL&adults=${p.adults}&rooms=${p.rooms}` + (p.children_ages.length ? `&age_of_children=${p.children_ages.join(",")}` : "");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`Xotelo respondeu ${r.status}`);
    const j = await r.json();
    if (j?.error) throw new Error(typeof j.error === "string" ? j.error : j.error?.message || "erro no Xotelo");
    const rates = (j?.result?.rates ?? j?.rates ?? []) as { name?: string; code?: string; rate?: number }[];
    return rates
      .filter((x) => typeof x?.rate === "number" && x.rate > 0)
      .map((x) => ({ name: String(x.name || x.code), rate: x.rate as number }));
  } finally {
    clearTimeout(t);
  }
}

/** Busca completa no navegador. */
export async function buscarPrecosLocal(hotel: HotelLocal, datas: { check_in: string; check_out: string }[], base: Omit<PedidoLocal, "check_in" | "check_out">): Promise<RespostaLocal> {
  const agora = new Date().toISOString();
  const pedidos = datas.map((d) => ({ ...d, ...base }));
  const ofertas: OfertaLocal[] = [];
  const fontes: string[] = [];
  const erros: { fonte: string; erro: string }[] = [];
  const meta = (p: PedidoLocal) => ({ currency: "BRL", checked_at: agora, check_in: p.check_in, check_out: p.check_out });
  if (!pedidos.length) return { combinacoes: [], ofertas, fontes, erros: [{ fonte: "Datas", erro: "nenhuma data válida no período" }], checked_at: agora };

  if (hotel.tripadvisor_key) {
    fontes.push("Xotelo (OTAs)");
    const [g, d] = hotel.tripadvisor_key.split("-");
    for (const p of pedidos) {
      try {
        const rates = await xoteloNoNavegador(hotel.tripadvisor_key, p);
        if (!rates.length) erros.push({ fonte: "Xotelo", erro: `sem tarifas para ${p.check_in} → ${p.check_out}` });
        const n = noites(p.check_in, p.check_out);
        for (const r of rates) {
          ofertas.push({ ...meta(p), source: r.name, tipo: "ota_api", price_night: r.rate, price_total: Math.round(r.rate * n * 100) / 100, url: `https://www.tripadvisor.com.br/Hotel_Review-${g}-${d}`, promo_text: null });
        }
      } catch (e) {
        erros.push({ fonte: "Xotelo", erro: (e as Error).message || "não respondeu" });
      }
    }
  } else {
    erros.push({ fonte: "Preço numérico", erro: "cole o link do TripAdvisor do hotel para ver preços em reais" });
  }

  const maisBarata = ofertas.filter((o) => o.price_total !== null).sort((a, b) => a.price_total! - b.price_total!)[0];
  const ref = (maisBarata && pedidos.find((p) => p.check_in === maisBarata.check_in && p.check_out === maisBarata.check_out)) || pedidos[0];

  if (hotel.official_url) {
    fontes.push("Site oficial (link)");
    ofertas.push({ ...meta(ref), source: "Site oficial — confira promoções e tarifa direta", tipo: "oficial", price_total: null, price_night: null, url: hotel.official_url, promo_text: null });
  }

  for (const l of linksComparacao(hotel.name, hotel.city, ref)) {
    ofertas.push({ ...meta(ref), source: `${l.source} — busca externa, preço não confirmado`, tipo: "busca_externa", price_total: null, price_night: null, url: l.url, promo_text: null });
  }
  fontes.push("Links de busca externa");
  return { combinacoes: datas, ofertas, fontes, erros, checked_at: agora };
}

// ---------------- Booking.com (referência de preço) ----------------
// Preço da Booking vem do robô diário (conector oficial Booking.com), gravado em hotel_price_history
// com source "Booking.com". Aqui só montamos o link direto e juntamos as observações recentes.

/** Link direto do hotel na Booking com datas e ocupação (formato dos links da própria Booking). */
export function linkBookingHotel(bookingUrl: string, p: PedidoLocal): string | null {
  const m = bookingUrl.trim().match(/^https?:\/\/(?:www\.)?booking\.com\/hotel\/[a-z]{2}\/[^/?#]+\.html/i);
  if (!m) return null;
  const base = m[0].replace(/\.[a-z]{2}(?:-[a-z]{2})?\.html$/i, ".html");
  const q = new URLSearchParams({ checkin: p.check_in, checkout: p.check_out, group_adults: String(p.adults), group_children: String(p.children_ages.length), no_rooms: String(p.rooms), selected_currency: "BRL" });
  return `${base}?${q.toString()}${p.children_ages.map((i) => `&age=${i}`).join("")}`;
}

export interface ObsBooking { check_in: string; check_out: string; price_total: number | null; price_night: number | null; currency: string; url: string | null; checked_at: string }

/** Observações da Booking (últimos 3 dias) que batem com as datas pedidas viram ofertas com preço. */
export function ofertasBooking(obs: ObsBooking[], datas: { check_in: string; check_out: string }[], agora = Date.now()): OfertaLocal[] {
  const chaves = new Set(datas.map((d) => `${d.check_in}|${d.check_out}`));
  const recentes = obs.filter((o) => o.price_total && agora - Date.parse(o.checked_at) <= 3 * 86400000 && chaves.has(`${o.check_in}|${o.check_out}`));
  const maisNova = new Map<string, ObsBooking>();
  for (const o of recentes) {
    const k = `${o.check_in}|${o.check_out}`;
    if (!maisNova.has(k) || maisNova.get(k)!.checked_at < o.checked_at) maisNova.set(k, o);
  }
  return [...maisNova.values()].map((o) => ({
    source: "Booking.com (verificado pelo robô)", tipo: "ota_api" as const, price_total: o.price_total, price_night: o.price_night,
    currency: o.currency, url: o.url, promo_text: null, checked_at: o.checked_at, check_in: o.check_in, check_out: o.check_out,
  }));
}
