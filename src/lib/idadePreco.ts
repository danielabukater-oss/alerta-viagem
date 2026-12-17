// "Atualizado há X": mostra há quanto tempo o preço foi conferido, igual nas 3 seções.
// Preço com mais de 2 dias aparece como "desatualizado" (pode ter mudado no site da loja).

export const LIMITE_DESATUALIZADO_H = 48;

export function idadePreco(iso: string | null | undefined, agora = Date.now(), limiteH = LIMITE_DESATUALIZADO_H): { texto: string; velho: boolean } | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const min = Math.max(0, Math.round((agora - t) / 60000));
  const h = Math.floor(min / 60);
  const d = Math.floor(h / 24);
  const texto = min < 2 ? "agora há pouco" : min < 60 ? `há ${min} min` : h < 24 ? `há ${h} h` : d === 1 ? "há 1 dia" : `há ${d} dias`;
  return { texto: `atualizado ${texto}`, velho: h >= limiteH };
}
