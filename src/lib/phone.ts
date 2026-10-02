/** Normaliza para +55DDDnúmero (10 ou 11 dígitos após o 55). Retorna null se inválido. */
export const normalizePhone = (raw: string): string | null => {
  let d = raw.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  if (!/^[1-9]{2}\d{8,9}$/.test(d)) return null;
  return `+55${d}`;
};
