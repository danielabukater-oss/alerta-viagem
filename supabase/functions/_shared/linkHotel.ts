// Link da Booking no hotel e nas datas certas (Daniel, 29/12/2026). Fonte única para a tela, o WhatsApp e o e-mail. Módulo puro.
export type PedidoLink = { check_in: string; check_out: string; adults: number; children_ages: number[]; rooms: number };

const filtros = (p: PedidoLink) =>
  new URLSearchParams({ checkin: p.check_in, checkout: p.check_out, group_adults: String(p.adults), group_children: String(p.children_ages.length), no_rooms: String(p.rooms), selected_currency: "BRL" }).toString()
  + p.children_ages.map((i) => `&age=${i}`).join("");

/** Link direto do hotel na Booking com datas e ocupação (formato dos links da própria Booking). */
export function linkBookingHotel(bookingUrl: string, p: PedidoLink): string | null {
  const m = bookingUrl.trim().match(/^https?:\/\/(?:www\.)?booking\.com\/hotel\/[a-z]{2}\/[^/?#]+\.html/i);
  if (!m) return null;
  return `${m[0].replace(/\.[a-z]{2}(?:-[a-z]{2})?\.html$/i, ".html")}?${filtros(p)}`;
}

/** Número do hotel na Booking, quando o link traz (busca com o hotel destacado). */
export function idBooking(url: string | null | undefined): string | null {
  let u = String(url ?? "");
  if (!/booking\.com/i.test(u)) return null;
  try { u = decodeURIComponent(u); } catch { /* fica como veio */ }
  return u.match(/[?&]highlighted_hotels=(\d+)/)?.[1] ?? null;
}

/** Página do hotel com as datas; sem ela, a busca da Booking com o hotel em primeiro; por último, a busca pelo nome. */
export function linkBooking(h: { name: string; city?: string | null; booking_url?: string | null }, p: PedidoLink, id?: string | null): string {
  const direto = h.booking_url ? linkBookingHotel(h.booking_url, p) : null;
  if (direto) return direto;
  const n = id ?? idBooking(h.booking_url);
  const alvo = n ? `dest_id=${n}&dest_type=hotel&highlighted_hotels=${n}` : `ss=${encodeURIComponent([h.name, h.city].filter(Boolean).join(" "))}`;
  return `https://www.booking.com/searchresults.pt-br.html?${alvo}&${filtros(p)}`;
}

export const ehBooking = (fonte: string) => /^booking(\.com)?\b/i.test(fonte.trim());
