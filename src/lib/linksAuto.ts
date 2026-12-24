// Preenchimento automático dos links da Booking e do TripAdvisor de um hotel salvo.
// Quem busca é o robô diário (conectores oficiais da Booking e do TripAdvisor); aqui ficam as REGRAS de
// conferência, puras e testadas, que o robô segue e que o site usa para mostrar o resultado.
// Regra de ouro: na dúvida, NÃO grava — vira "sugestão" para a pessoa confirmar no site.

export type StatusLinksAuto = "auto" | "sugestao" | "nao_encontrado" | "rejeitado" | "usuario";

export interface CandidatoLink {
  fonte: "booking" | "tripadvisor";
  nome: string;
  lat: number | null;
  lon: number | null;
  url: string; // página do hotel (Booking: /hotel/<país>/<slug>.html; TripAdvisor: /Hotel_Review-gNNN-dNNN-...)
}

export interface LinksAuto {
  status: StatusLinksAuto;
  conferido_em?: string;
  motivo?: string;
  booking?: { url: string; nome: string; auto?: boolean; antes?: string | null; dist_m?: number | null } | null;
  tripadvisor?: { key: string; nome: string; auto?: boolean; dist_m?: number | null; xotelo_ok?: boolean } | null;
  /** Links que a pessoa disse "não é este hotel": o robô nunca grava de novo. */
  rejeitados?: string[];
}

/** Página da Booking sem idioma, rastreio ou datas: https://www.booking.com/hotel/br/slug.html */
export function normalizarBooking(url: string): string | null {
  const m = url.trim().match(/^https?:\/\/(?:www\.|m\.)?booking\.com\/hotel\/([a-z]{2})\/([^/?#.]+)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html/i);
  return m ? `https://www.booking.com/hotel/${m[1].toLowerCase()}/${m[2]}.html` : null;
}

/** Código gNNN-dNNN do TripAdvisor (o g é a cidade, o d é o hotel). Só aceita a URL de avaliação do hotel. */
export function chaveTripadvisor(url: string): string | null {
  const m = url.match(/Hotel_Review-g(\d+)-d(\d+)/i);
  return m ? `g${m[1]}-d${m[2]}` : null;
}

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function distanciaM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// Palavras que não identificam o hotel (tipo, artigos, cidade/UF genéricas).
const GENERICAS = new Set([
  "hotel", "hoteis", "hotels", "pousada", "resort", "flat", "fazenda", "hostel", "inn", "suites", "suite", "apart", "spa",
  "all", "inclusive", "by", "the", "and", "e", "de", "da", "do", "das", "dos", "di", "del", "la", "le", "el", "park", "thermas", "termas",
  "chale", "chales", "residence", "boutique",
]);

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Palavras que identificam o hotel ("Hotel Fazenda Campo dos Sonhos" → campo, sonhos). */
export function palavrasChave(nome: string, cidade?: string | null): string[] {
  const daCidade = new Set(semAcento(cidade ?? "").split(/[^a-z0-9]+/).filter(Boolean));
  const p = semAcento(nome).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !GENERICAS.has(w) && !daCidade.has(w));
  return [...new Set(p)].map((w) => (w === "casino" ? "cassino" : w));
}

/** 0 a 1: quanto das palavras-chave do nome salvo aparece no nome do candidato (e vice-versa). */
export function semelhancaNome(salvo: string, candidato: string, cidade?: string | null): number {
  const a = palavrasChave(salvo, cidade), b = palavrasChave(candidato, cidade);
  if (!a.length || !b.length) return 0;
  const comuns = a.filter((w) => b.includes(w)).length;
  // Cobre o nome salvo inteiro (a pessoa costuma digitar o nome curto) e pesa um pouco as palavras extras do candidato.
  return comuns / a.length * 0.8 + comuns / b.length * 0.2;
}

export interface Avaliacao { nivel: "auto" | "sugestao" | "descartar"; motivo: string; dist_m: number | null; nome: number }

/**
 * Decide o que fazer com um candidato achado para o hotel salvo.
 * - auto: nome bate (todas as palavras-chave do salvo) e fica a ≤ 400 m do ponto salvo, OU
 *         nome bate e a OUTRA fonte (Booking × TripAdvisor) achou o mesmo nome a ≤ 400 m dele (confirmação cruzada).
 * - sugestao: nome inteiro a ≤ 5 km (ou sem coordenadas), ou metade do nome a ≤ 400 m — a pessoa confirma no site.
 * - descartar: resto (ex.: "Colina dos Sonhos" para "Campo dos Sonhos", hotel de outra cidade).
 */
export function avaliarCandidato(
  hotel: { name: string; city: string | null; lat: number | null; lon: number | null },
  c: CandidatoLink,
  outraFonte?: CandidatoLink | null,
): Avaliacao {
  const nome = semelhancaNome(hotel.name, c.nome, hotel.city);
  const temPonto = hotel.lat != null && hotel.lon != null && c.lat != null && c.lon != null;
  const dist = temPonto ? distanciaM({ lat: hotel.lat!, lon: hotel.lon! }, { lat: c.lat!, lon: c.lon! }) : null;
  const cruzada = outraFonte && outraFonte.lat != null && outraFonte.lon != null && c.lat != null && c.lon != null
    && semelhancaNome(c.nome, outraFonte.nome, hotel.city) >= 0.8
    ? distanciaM({ lat: c.lat, lon: c.lon }, { lat: outraFonte.lat, lon: outraFonte.lon }) : null;
  const todas = nome >= 0.8; // todas as palavras-chave do nome salvo aparecem
  if (todas && dist != null && dist <= 400) return { nivel: "auto", motivo: `mesmo nome a ${dist} m do ponto salvo`, dist_m: dist, nome };
  if (todas && cruzada != null && cruzada <= 400 && (dist == null || dist <= 10000)) {
    return { nivel: "auto", motivo: `mesmo nome na Booking e no TripAdvisor, a ${cruzada} m um do outro`, dist_m: dist, nome };
  }
  // Nome inteiro um pouco mais longe (ponto salvo impreciso), ou nome pela metade bem do lado: a pessoa confirma.
  if ((todas && (dist == null || dist <= 5000)) || (nome >= 0.5 && dist != null && dist <= 400)) {
    return { nivel: "sugestao", motivo: `nome parecido${dist != null ? ` a ${(dist / 1000).toFixed(1).replace(".", ",")} km do ponto salvo` : ""}`, dist_m: dist, nome };
  }
  return { nivel: "descartar", motivo: nome < 0.5 ? "nome diferente" : `longe demais (${dist} m)`, dist_m: dist, nome };
}
