// Cidades sem voo comercial que a lista da Travelpayouts não conhece: levam ao aeroporto que atende a região.
const VCP = ["Sorocaba", "Votorantim", "Itu", "Salto", "Indaiatuba", "Limeira", "Piracicaba", "Americana", "Santa Bárbara d'Oeste", "Jundiaí", "Hortolândia", "Sumaré", "Valinhos", "Vinhedo",
  "Rio Claro", "São Carlos", "Araras", "Mogi Guaçu", "Mogi Mirim", "Bragança Paulista", "Atibaia", "Poços de Caldas", "Tatuí", "Itapetininga", "Boituva"];
const SAO = ["Barueri", "Alphaville", "Osasco", "Guarulhos", "Santo André", "São Bernardo do Campo", "São Caetano do Sul", "Diadema", "Mauá", "Mogi das Cruzes", "Suzano", "Cotia", "Santos", "Guarujá",
  "Praia Grande", "São Vicente", "Bertioga", "São Sebastião", "Ilhabela", "Caraguatatuba", "Ubatuba", "Taubaté", "São Roque"];

export const normLugar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export interface CidadeAtendida { cidade: string; code: "VCP" | "SAO"; aeroporto: string }
const TODAS: CidadeAtendida[] = [
  ...VCP.map((cidade) => ({ cidade, code: "VCP" as const, aeroporto: "Viracopos, Campinas" })),
  ...SAO.map((cidade) => ({ cidade, code: "SAO" as const, aeroporto: "São Paulo, todos" })),
];
export function cidadesAtendidas(texto: string): CidadeAtendida[] {
  const q = normLugar(texto);
  return q.length < 3 ? [] : TODAS.filter((c) => normLugar(c.cidade).startsWith(q)).slice(0, 3);
}
