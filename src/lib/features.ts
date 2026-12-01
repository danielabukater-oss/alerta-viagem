// Trava de liberação da seção de Hotéis.
// Enquanto HOTEIS_LIBERADO = false, a aba "Hotéis" só aparece na prévia do Lovable
// (id-preview--*, *.lovableproject.com, lovable.dev), em localhost ou com ?preview=hoteis.
// Só mude para true quando o Daniel liberar a publicação.
export const HOTEIS_LIBERADO = true; // liberado pelo Daniel em 01/12/2026

export function hoteisVisiveis(): boolean {
  if (HOTEIS_LIBERADO) return true;
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  if (
    host.startsWith("id-preview--") ||
    host.includes("lovableproject.com") ||
    host.includes("lovable.dev") ||
    host === "localhost" ||
    host === "127.0.0.1"
  ) {
    return true;
  }
  return new URLSearchParams(window.location.search).get("preview") === "hoteis";
}
