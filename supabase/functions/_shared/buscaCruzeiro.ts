// Regra da busca de cruzeiros: quais saídas combinam com os filtros. Uma só para o site (src/lib/cruzeiros.ts)
// e para a rotina diária (check-cruise-alerts), para o alerta avisar sobre as mesmas saídas que a tela mostra.
// Sem imports, para funcionar no navegador, no Deno e nos testes.
export interface SaidaFiltro {
  line: string; ship: string; embark_port: string; embark_country: string | null; embark_date: string;
  disembark_port: string | null; disembark_country: string | null; nights: number | null; itinerary: string[];
  kind: string; brazil_role: string | null; region: string;
}
export interface Filtro {
  regiao: string; porto: string; destino: string; excluir: string; de: string; ate: string;
  noitesMin: number | null; noitesMax: number | null; companhia: string; navio: string; rapido: string; regioes?: string[];
}
export const FILTRO_PADRAO: Filtro = {
  regiao: "brasil", porto: "", destino: "", excluir: "", de: "", ate: "", noitesMin: null, noitesMax: null, companhia: "", navio: "", rapido: "todos",
};

/** Minúsculas sem acento, para comparar nomes de portos/navios. */
export function norm(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
const contem = (a: string | null | undefined, b: string) => !b || norm(a).includes(norm(b));

export const ehBrasil = (pais: string | null | undefined) => norm(pais) === "brasil";

// País -> região (para filtrar saídas fora do Brasil pelo país de embarque ou desembarque).
const PAIS_REGIAO: Record<string, string> = {
  brasil: "brasil", argentina: "america_do_sul", uruguai: "america_do_sul", chile: "america_do_sul",
  italia: "mediterraneo", espanha: "mediterraneo", franca: "mediterraneo", portugal: "mediterraneo", grecia: "mediterraneo", croacia: "mediterraneo", malta: "mediterraneo", turquia: "mediterraneo", marrocos: "mediterraneo",
  alemanha: "norte_europa", "reino unido": "norte_europa", dinamarca: "norte_europa", noruega: "norte_europa", suecia: "norte_europa", holanda: "norte_europa", finlandia: "norte_europa", islandia: "norte_europa",
  eua: "eua_canada", "estados unidos": "eua_canada", canada: "eua_canada", bahamas: "caribe", mexico: "caribe", "porto rico": "caribe",
  "emirados arabes unidos": "oriente_medio", catar: "oriente_medio", japao: "asia", china: "asia", singapura: "asia", australia: "oceania", "nova zelandia": "oceania", "africa do sul": "africa",
};
export const regiaoDoPais = (pais: string | null | undefined): string | null => PAIS_REGIAO[norm(pais)] ?? null;

/** A saída pertence à região? (Brasil = toca o Brasil; América do Sul inclui Brasil; demais pelo país de embarque/desembarque.) */
export function casaRegiao(s: SaidaFiltro, r: string): boolean {
  if (r === "mundo") return true;
  if (r === "brasil") return !!s.brazil_role;
  if (r === "america_do_sul") return s.region === "brasil" || s.region === "america_do_sul";
  return regiaoDoPais(s.embark_country) === r || regiaoDoPais(s.disembark_country) === r;
}

/** Aplica os filtros às saídas cadastradas (calendário), inclusive escalas de navios estrangeiros. */
export function filtrarSaidas<S extends SaidaFiltro>(saidas: S[], f: Filtro, hoje: string): S[] {
  return saidas
    .filter((s) => s.embark_date >= hoje) // só embarques/escalas futuros (dá para reservar ou ver o navio)
    .filter((s) => {
      const regs = f.regioes?.length ? f.regioes : [f.regiao];
      if (!regs.some((r) => casaRegiao(s, r))) return false;
      if (f.porto && !contem(s.embark_port, f.porto)) return false;
      if (f.destino && !(contem(s.disembark_port, f.destino) || s.itinerary.some((p) => contem(p, f.destino)))) return false;
      if (f.excluir && [...s.itinerary, s.disembark_port ?? ""].some((p) => norm(p).includes(norm(f.excluir)))) return false;
      if (f.de && s.embark_date < f.de) return false;
      if (f.ate && s.embark_date > f.ate) return false;
      if (f.noitesMin && (s.nights ?? 0) < f.noitesMin) return false;
      if (f.noitesMax && (s.nights ?? 999) > f.noitesMax) return false;
      if (f.companhia && !contem(s.line, f.companhia)) return false;
      if (f.navio && !contem(s.ship, f.navio)) return false;
      switch (f.rapido) {
        case "saidas_brasil": return ehBrasil(s.embark_country) && s.kind !== "escala";
        case "chegadas_brasil": return s.brazil_role === "desembarque" || (s.kind === "reposicionamento" && ehBrasil(s.disembark_country));
        case "internacionais": return s.kind === "internacional" || s.kind === "reposicionamento" || (!!s.disembark_country && !ehBrasil(s.disembark_country)) || (!!s.embark_country && !ehBrasil(s.embark_country));
        case "reposicionamento": return s.kind === "reposicionamento";
        case "ida_volta": return s.kind !== "escala" && !!s.disembark_port && norm(s.disembark_port) === norm(s.embark_port);
        case "portos_diferentes": return s.kind !== "escala" && !!s.disembark_port && norm(s.disembark_port) !== norm(s.embark_port);
        default: return true;
      }
    })
    .sort((a, b) => a.embark_date.localeCompare(b.embark_date) || a.ship.localeCompare(b.ship));
}
