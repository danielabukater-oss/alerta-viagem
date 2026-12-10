// Cruzeiros: tipos, filtros, rótulos e links de busca (100% gratuitos).
// Regras: nunca inventar preço/itinerário; preço sempre com fonte, moeda, data e base de cálculo.
// Links: só usamos parâmetros de URL vistos nos sites (docs/cruzeiros/cruzeiros_links.json);
// quando não verificados, vai a página base da companhia + busca no Google, marcados como "busca".
import { converter, fmtExibir, fmtMoeda, paraBRL } from "./cambio";

export interface Navio {
  id: string;
  line: string;
  ship: string;
  season_start: string | null;
  season_end: string | null;
  first_brazil_port: string | null;
  home_ports: string[];
  price_from: number | null;
  price_currency: string | null;
  price_note: string | null;
  price_source_url: string | null;
  notes: string | null;
  source_url: string | null;
  updated_at: string;
}

export type Tipo = "temporada" | "reposicionamento" | "internacional" | "escala";
export type PapelBrasil = "embarque_desembarque" | "embarque" | "desembarque" | "escala" | null;

export interface Preco {
  id: string;
  sailing_id: string | null;
  price: number;
  currency: string;
  basis: string;
  source: string;
  source_url: string | null;
  observed_at: string;
}

export interface Saida {
  id: string;
  sailing_key: string;
  line: string;
  ship: string;
  embark_port: string;
  embark_country: string | null;
  embark_date: string;
  disembark_port: string | null;
  disembark_country: string | null;
  disembark_date: string | null;
  nights: number | null;
  itinerary: string[];
  kind: Tipo;
  brazil_role: PapelBrasil;
  region: string;
  official_url: string | null;
  source_url: string;
  notes: string | null;
  updated_at: string;
}

export const REGIOES = [
  { id: "brasil", nome: "Brasil" },
  { id: "america_do_sul", nome: "América do Sul" },
  { id: "caribe", nome: "Caribe e Bahamas" },
  { id: "eua_canada", nome: "EUA, Canadá e Alasca" },
  { id: "mediterraneo", nome: "Europa e Mediterrâneo" },
  { id: "norte_europa", nome: "Norte da Europa, Báltico e fiordes" },
  { id: "asia", nome: "Ásia" },
  { id: "oriente_medio", nome: "Oriente Médio" },
  { id: "oceania", nome: "Oceania" },
  { id: "africa", nome: "África" },
  { id: "mundo", nome: "Mundo todo" },
] as const;
export type RegiaoId = (typeof REGIOES)[number]["id"];

export const PORTOS_BRASIL = ["Santos", "Rio de Janeiro", "Itajaí", "Balneário Camboriú", "Salvador", "Maceió", "Recife", "Fortaleza", "Ilhabela", "Búzios", "Ilha Grande", "Porto Belo", "Ilhéus", "Cabo Frio", "Angra dos Reis", "Paranaguá"];

export const ROTULO_PAPEL: Record<Exclude<PapelBrasil, null>, string> = {
  embarque_desembarque: "Embarque e desembarque no Brasil",
  embarque: "Embarca no Brasil, termina no exterior",
  desembarque: "Chegando ao Brasil (embarca no exterior)",
  escala: "Escala no Brasil",
};

export const ROTULO_TIPO: Record<Tipo, string> = {
  temporada: "Temporada",
  reposicionamento: "Reposicionamento",
  internacional: "Internacional",
  escala: "Escala",
};

export type FiltroRapido = "todos" | "saidas_brasil" | "chegadas_brasil" | "internacionais" | "reposicionamento" | "ida_volta" | "portos_diferentes";
export const FILTROS_RAPIDOS: { id: FiltroRapido; nome: string }[] = [
  { id: "todos", nome: "Todos" },
  { id: "saidas_brasil", nome: "Saídas do Brasil" },
  { id: "chegadas_brasil", nome: "Chegando ao Brasil" },
  { id: "internacionais", nome: "Internacionais" },
  { id: "reposicionamento", nome: "Reposicionamento" },
  { id: "ida_volta", nome: "Ida e volta" },
  { id: "portos_diferentes", nome: "Portos diferentes" },
];

export interface FiltrosBusca {
  regiao: RegiaoId;
  porto: string;          // embarque (texto livre, qualquer porto do mundo)
  destino: string;        // escala/destino desejado (texto livre)
  excluir: string;        // escala a evitar
  de: string;             // AAAA-MM-DD
  ate: string;
  noitesMin: number | null;
  noitesMax: number | null;
  companhia: string;
  navio: string;
  rapido: FiltroRapido;
  /** Destino flexível: várias regiões ao mesmo tempo (ex.: América do Sul + Mediterrâneo). Vazio = usa `regiao`. */
  regioes?: RegiaoId[];
  /** Preço máximo "a partir de" por pessoa (na moeda indicada). */
  precoMax?: number | null;
  moedaMax?: string;
}

export const FILTROS_PADRAO: FiltrosBusca = {
  regiao: "brasil", porto: "", destino: "", excluir: "", de: "", ate: "", noitesMin: null, noitesMax: null, companhia: "", navio: "", rapido: "todos",
};

/** Minúsculas sem acento, para comparar nomes de portos/navios. */
export function norm(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
const contem = (a: string | null | undefined, b: string) => !b || norm(a).includes(norm(b));

export const ehBrasil = (pais: string | null | undefined) => norm(pais) === "brasil";

// País -> região (para filtrar saídas fora do Brasil pelo país de embarque ou desembarque).
const PAIS_REGIAO: Record<string, RegiaoId> = {
  brasil: "brasil", argentina: "america_do_sul", uruguai: "america_do_sul", chile: "america_do_sul",
  italia: "mediterraneo", espanha: "mediterraneo", franca: "mediterraneo", portugal: "mediterraneo", grecia: "mediterraneo", croacia: "mediterraneo", malta: "mediterraneo", turquia: "mediterraneo", marrocos: "mediterraneo",
  alemanha: "norte_europa", "reino unido": "norte_europa", dinamarca: "norte_europa", noruega: "norte_europa", suecia: "norte_europa", holanda: "norte_europa", finlandia: "norte_europa", islandia: "norte_europa",
  eua: "eua_canada", "estados unidos": "eua_canada", canada: "eua_canada", bahamas: "caribe", mexico: "caribe", "porto rico": "caribe",
  "emirados arabes unidos": "oriente_medio", catar: "oriente_medio", japao: "asia", china: "asia", singapura: "asia", australia: "oceania", "nova zelandia": "oceania", "africa do sul": "africa",
};
export const regiaoDoPais = (pais: string | null | undefined): RegiaoId | null => PAIS_REGIAO[norm(pais)] ?? null;

/** A saída pertence à região? (Brasil = toca o Brasil; América do Sul inclui Brasil; demais pelo país de embarque/desembarque.) */
export function casaRegiao(s: Saida, r: RegiaoId): boolean {
  if (r === "mundo") return true;
  if (r === "brasil") return !!s.brazil_role;
  if (r === "america_do_sul") return s.region === "brasil" || s.region === "america_do_sul";
  return regiaoDoPais(s.embark_country) === r || regiaoDoPais(s.disembark_country) === r;
}

/** Aplica os filtros às saídas cadastradas (calendário), inclusive escalas de navios estrangeiros. */
export function filtrarSaidas(saidas: Saida[], f: FiltrosBusca, hoje: string): Saida[] {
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

/** Agrupa por mês de embarque ("2027-01") mantendo a ordem. */
export function agruparPorMes<T extends { embark_date: string }>(itens: T[]): { mes: string; itens: T[] }[] {
  const mapa = new Map<string, T[]>();
  for (const i of itens) {
    const k = i.embark_date.slice(0, 7);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)!.push(i);
  }
  return [...mapa.entries()].map(([mes, lista]) => ({ mes, itens: lista }));
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeMes = (aaaamm: string) => `${MESES[Number(aaaamm.slice(5, 7)) - 1]} de ${aaaamm.slice(0, 4)}`;
export const nomeMesTitulo = (aaaamm: string) => { const t = nomeMes(aaaamm); return t.charAt(0).toUpperCase() + t.slice(1); };
export const fmtData = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

/** Preço na moeda escolhida pela pessoa (R$ padrão, ou US$), convertido pela PTAX do Banco Central. */
export function fmtPreco(v: number, moeda: string): string {
  return fmtExibir(v, moeda);
}

/** Preço exatamente como a fonte publicou (moeda original). */
export const fmtPrecoOriginal = (v: number, moeda: string) => fmtMoeda(v, moeda);

/** Último preço observado por saída (mais recente). */
export function ultimoPreco(precos: Preco[], sailingId: string): Preco | null {
  return precos.filter((p) => p.sailing_id === sailingId).sort((a, b) => b.observed_at.localeCompare(a.observed_at))[0] ?? null;
}

/** Resumo do histórico (mesma moeda do último preço). */
export function resumoHistorico(precos: Preco[], sailingId: string) {
  const ult = ultimoPreco(precos, sailingId);
  if (!ult) return null;
  const lista = precos.filter((p) => p.sailing_id === sailingId && p.currency === ult.currency).sort((a, b) => a.observed_at.localeCompare(b.observed_at));
  const vals = lista.map((p) => p.price);
  return {
    atual: ult,
    n: vals.length,
    min: Math.min(...vals),
    max: Math.max(...vals),
    media: vals.reduce((s, v) => s + v, 0) / vals.length,
    variacao: vals.length > 1 ? ((vals[vals.length - 1] - vals[0]) / vals[0]) * 100 : null,
    serie: lista,
  };
}

/** Unidade do preço-alvo: por dia e por pessoa (padrão), por pessoa (cruzeiro inteiro), por cabine ou total (todos). */
export type BaseAlvo = "dia_pessoa" | "pessoa" | "cabine" | "total";
export const OPCOES_BASE_ALVO: { id: BaseAlvo; nome: string }[] = [
  { id: "dia_pessoa", nome: "Por dia / pessoa" },
  { id: "pessoa", nome: "Por pessoa (cruzeiro todo)" },
  { id: "cabine", nome: "Por cabine" },
  { id: "total", nome: "Total (todos)" },
];
export function rotuloBaseAlvo(base: string): string {
  return base === "dia_pessoa" ? "por dia / pessoa" : base === "pessoa" ? "por pessoa" : base === "cabine" ? "por cabine" : "total (todos)";
}

/** Preço por pessoa (cruzeiro todo) convertido para a unidade do alvo. Por dia sem noites = null. */
export function valorNaBase(precoPessoa: number, base: BaseAlvo, pax: number, cabines: number, noites?: number | null): number | null {
  if (base === "dia_pessoa") return noites && noites > 0 ? precoPessoa / noites : null;
  if (base === "cabine") return precoPessoa * Math.max(1, Math.ceil(Math.max(1, pax) / Math.max(1, cabines)));
  if (base === "total") return precoPessoa * Math.max(1, pax);
  return precoPessoa;
}
/** Rótulo curto da unidade, com a quantidade de pessoas quando multiplica. */
export function rotuloUnidade(base: BaseAlvo, pax: number, cabines: number): string {
  if (base === "dia_pessoa") return "por dia / pessoa";
  if (base === "cabine") { const n = Math.max(1, Math.ceil(Math.max(1, pax) / Math.max(1, cabines))); return `por cabine · ${n} pessoa${n > 1 ? "s" : ""}`; }
  if (base === "total") return `total · ${Math.max(1, pax)} pessoa${pax > 1 ? "s" : ""}`;
  return "por pessoa";
}

/**
 * Compara o preço observado com o alvo. O preço das fontes é "a partir de, por pessoa em cabine dupla":
 * por dia/pessoa = preço por pessoa ÷ noites (sem noites, não compara); por cabine/total = estimado multiplicando.
 */
export function compararAlvo(preco: Preco | null, alvo: number | null, base: BaseAlvo, moedaAlvo: string, pax: number, cabines: number, noites?: number | null) {
  if (!preco || !alvo) return null;
  // Moedas diferentes: converte o preço para a moeda do alvo pela PTAX do Banco Central (sem cotação, não compara).
  const precoNaMoeda = converter(preco.price, preco.currency, moedaAlvo);
  if (precoNaMoeda == null) return { comparavel: false as const, motivo: `preço em ${preco.currency}, alvo em ${moedaAlvo}` };
  if (base === "dia_pessoa" && !(noites && noites > 0)) return { comparavel: false as const, motivo: "saída sem número de noites" };
  const extra = preco.currency !== moedaAlvo ? { convertido: true as const } : {};
  // Por cabine: pessoas por cabine (arredondado para cima); total: todos os passageiros. Qualquer base pode atingir o alvo.
  const valor = base === "dia_pessoa" ? precoNaMoeda / noites! : base === "pessoa" ? precoNaMoeda : base === "cabine" ? precoNaMoeda * Math.max(1, Math.ceil(pax / cabines)) : precoNaMoeda * pax;
  const dif = valor - alvo;
  return { comparavel: true as const, valor, estimado: base === "cabine" || base === "total", atingido: dif <= 0, diferenca: dif, pct: (dif / alvo) * 100, ...extra };
}

// ---------------- Links de busca ----------------

export interface LinkBusca {
  fonte: string;
  url: string;
  /** "filtrado" = parâmetros de URL vistos no site; "pagina" = só a página de busca; "google" = busca na web. */
  tipo: "filtrado" | "pagina" | "google";
}

const ddmmyyyy = (d: string, sep: string) => `${d.slice(8, 10)}${sep}${d.slice(5, 7)}${sep}${d.slice(0, 4)}`;
const q = encodeURIComponent;

const NCL_REGIAO: Partial<Record<RegiaoId, string>> = { america_do_sul: "SOUTH_AMERICA", brasil: "SOUTH_AMERICA", caribe: "CARIBBEAN", eua_canada: "ALASKA", mediterraneo: "MEDITERRANEAN", norte_europa: "NORTHERN_EUROPE" };
const CELEBRITY_REGIAO: Partial<Record<RegiaoId, string>> = { caribe: "BAHAM,CARIB", mediterraneo: "EUROP", norte_europa: "EUROP", eua_canada: "ALCAN" };
const HAL_REGIAO: Partial<Record<RegiaoId, string>> = { eua_canada: "A", mediterraneo: "E", norte_europa: "E" };
const PAGINAS: { fonte: string; url: string; site: string }[] = [
  { fonte: "Costa Cruzeiros", url: "https://www.costacruzeiros.com/", site: "costacruzeiros.com" },
  { fonte: "CVC Cruzeiros", url: "https://www.cvc.com.br/cruzeiros", site: "cvc.com.br" },
  { fonte: "Princess", url: "https://www.princess.com/cruise-search/", site: "princess.com" },
  { fonte: "CruiseMapper (agenda de portos)", url: "https://www.cruisemapper.com/cruise-search", site: "cruisemapper.com" },
];

/** Vacations To Go: páginas vistas em 02/12/2026 (ofertas aparecem no "Find a Bargain"/90-Day Ticker do site). */
export const LINKS_VTG = {
  ticker: "https://www.vacationstogo.com/index.cfm",
  americaDoSul: "https://www.vacationstogo.com/south_america_cruises.cfm",
  brasil: "https://www.vacationstogo.com/cruise_port/Brazil_(Any_Port).cfm",
  rio: "https://www.vacationstogo.com/cruise_port/Rio_de_Janeiro__Brazil.cfm",
};

/** Converte valor digitado em pt-BR ("1.500", "1.234,56", "2500") em número; null se inválido. */
export function lerValor(v: string): number | null {
  const t = v.trim().replace(/[R$\sUS€]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Monta os links de busca para os filtros (qualquer porto/região do mundo). */
export function linksDeBusca(f: FiltrosBusca, pax: { adultos: number; criancas: number }): LinkBusca[] {
  const out: LinkBusca[] = [];
  const de = f.de || "";
  // Sem data final: último dia do mês da data inicial (nunca antes dela).
  const ate = f.ate || (de ? new Date(Date.UTC(Number(de.slice(0, 4)), Number(de.slice(5, 7)), 0)).toISOString().slice(0, 10) : "");
  const temDatas = !!de && !!ate;
  // A busca usa várias regiões (f.regioes); f.regiao fica só para alertas antigos.
  const regs: RegiaoId[] = f.regioes?.length ? f.regioes : [f.regiao ?? "brasil"];
  const temReg = (...ids: RegiaoId[]) => regs.some((r) => ids.includes(r));
  // Filtros de site que aceitam UMA região: só quando todas as marcadas dão o mesmo código.
  const unico = (mapa: Partial<Record<RegiaoId, string>>) => { const c = [...new Set(regs.map((r) => mapa[r]))]; return c.length === 1 ? c[0] : undefined; };
  const nomeRegiao = regs.map((r) => REGIOES.find((x) => x.id === r)?.nome ?? "").filter(Boolean).join(" ");
  const mesTexto = de ? nomeMes(de.slice(0, 7)) : "";
  const termos = ["cruzeiro", f.companhia, f.navio, f.porto ? `saindo de ${f.porto}` : "", f.destino, f.porto ? "" : nomeRegiao, mesTexto, f.noitesMin ? `${f.noitesMin} noites` : ""]
    .filter(Boolean).join(" ");

  // MSC Brasil (verificado): área América do Sul + datas + passageiros.
  if (temReg("brasil", "america_do_sul", "mundo")) {
    const p = new URLSearchParams();
    p.set("area", "SOA");
    if (temDatas) {
      p.set("departureDateFrom", ddmmyyyy(de, "/"));
      p.set("departureDateTo", ddmmyyyy(ate, "/"));
    }
    p.set("passengers", `${pax.adultos}|${pax.criancas}|0|0`);
    p.set("page", "1");
    out.push({ fonte: "MSC Cruzeiros (Brasil)", url: `https://www.msccruzeiros.com.br/Search-Result?${p.toString()}`, tipo: "filtrado" });
  }
  // MSC internacional (verificado): datas e noites.
  if (regs.some((r) => r !== "brasil" && r !== "america_do_sul")) {
    const p = new URLSearchParams();
    if (f.noitesMin && f.noitesMax) p.set("nights", Array.from({ length: Math.min(f.noitesMax - f.noitesMin + 1, 21) }, (_, i) => f.noitesMin! + i).join(","));
    if (temDatas) {
      p.set("departureDateFrom", ddmmyyyy(de, "-"));
      p.set("departureDateTo", ddmmyyyy(ate, "-"));
    }
    out.push({ fonte: "MSC Cruises (mundo)", url: `https://www.msccruisesusa.com/search${p.toString() ? `?${p.toString()}` : ""}`, tipo: "filtrado" });
  }
  // Celebrity (verificado): destino, noites, datas.
  {
    const partes: string[] = [];
    const cel = unico(CELEBRITY_REGIAO);
    if (cel) partes.push(`destination:${cel}`);
    if (f.noitesMin || f.noitesMax) partes.push(`nights:${f.noitesMin ?? 1}~${f.noitesMax ?? 30}`);
    if (temDatas) partes.push(`startDate:${de}~${ate}`);
    out.push({ fonte: "Celebrity Cruises", url: `https://www.celebritycruises.com/cruises${partes.length ? `?search=${partes.join("|")}` : ""}`, tipo: partes.length ? "filtrado" : "pagina" });
  }
  // Norwegian (verificado: só destino).
  const ncl = unico(NCL_REGIAO);
  out.push({ fonte: "Norwegian Cruise Line", url: ncl ? `https://www.ncl.com/vacations?destinations=${ncl}` : "https://www.ncl.com/vacations", tipo: ncl ? "filtrado" : "pagina" });
  // Holland America (verificado): destino, duração, datas — codificação exata do site.
  {
    const partes: string[] = [];
    const hal = unico(HAL_REGIAO);
    if (hal) partes.push(`destinationIds:(${hal})`);
    if (f.noitesMin || f.noitesMax) partes.push(`duration:%5B${f.noitesMin ?? 1}%20-%20${f.noitesMax ?? "*"}%5D`);
    if (temDatas) partes.push(`departDate:%5B${de}T00%3A00%3A00.000Z%20TO%20${ate}T00%3A00%3A00.000Z%5D`);
    out.push({ fonte: "Holland America", url: `https://www.hollandamerica.com/en/us/find-a-cruise${partes.length ? `?${partes.join("&")}` : ""}`, tipo: partes.length ? "filtrado" : "pagina" });
  }
  // Royal Caribbean (verificado: duração curta) — demais filtros não confirmados.
  out.push({ fonte: "Royal Caribbean", url: f.noitesMax && f.noitesMax <= 5 ? "https://www.royalcaribbean.com/cruises/?durationCode_2to5=true" : "https://www.royalcaribbean.com/cruises", tipo: f.noitesMax && f.noitesMax <= 5 ? "filtrado" : "pagina" });
  // Cruise Critic (verificado: um filtro por URL) — mês.
  if (de) {
    const [ano, mes] = [de.slice(0, 4), Number(de.slice(5, 7))];
    const en = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"][mes - 1];
    out.push({ fonte: "Cruise Critic (por mês)", url: `https://www.cruisecritic.com/find-a-cruise/month-${en}-${ano}`, tipo: "filtrado" });
  }
  for (const p of PAGINAS) out.push({ fonte: p.fonte, url: p.url, tipo: "pagina" });
  // Vacations To Go (ofertas/descontos; pedido do Daniel): ticker de ofertas + região.
  out.push({ fonte: "Vacations To Go — ofertas (90-Day Ticker)", url: LINKS_VTG.ticker, tipo: "pagina" });
  if (temReg("brasil", "america_do_sul", "mundo")) {
    out.push({ fonte: "Vacations To Go — América do Sul", url: LINKS_VTG.americaDoSul, tipo: "pagina" });
    out.push({ fonte: "Vacations To Go — saídas do Brasil", url: LINKS_VTG.brasil, tipo: "pagina" });
  }
  out.push({ fonte: "Google em vacationstogo.com", url: `https://www.google.com/search?q=${q(`${termos} site:vacationstogo.com`)}`, tipo: "google" });
  // Busca na web com todos os termos (cobre qualquer companhia e porto do mundo).
  out.push({ fonte: "Google — todos os sites", url: `https://www.google.com/search?q=${q(termos)}`, tipo: "google" });
  if (f.porto) out.push({ fonte: `Agenda de navios em ${f.porto}`, url: `https://www.google.com/search?q=${q(`${f.porto} port cruise schedule site:cruisemapper.com`)}`, tipo: "google" });
  for (const site of ["carnival.com", "disneycruise.disney.go.com", "cunard.com", "virginvoyages.com", "oceaniacruises.com", "vikingcruises.com", "decolar.com"]) {
    if (f.companhia && !norm(site).includes(norm(f.companhia).split(" ")[0])) continue;
    out.push({ fonte: `Google em ${site}`, url: `https://www.google.com/search?q=${q(`${termos} site:${site}`)}`, tipo: "google" });
  }
  // Vacations To Go primeiro (pedido do Daniel), depois as demais na ordem acima.
  const vtg = out.filter((l) => l.fonte.includes("Vacations To Go") || l.url.includes("vacationstogo"));
  return [...vtg, ...out.filter((l) => !vtg.includes(l))];
}

/** Data de volta da saída: a do calendário ou, sem ela, embarque + noites. */
export function fimDaSaida(s: Pick<Saida, "embark_date" | "disembark_date" | "nights">): string | null {
  if (s.disembark_date) return s.disembark_date;
  if (s.embark_date && s.nights) return new Date(Date.parse(`${s.embark_date}T12:00:00Z`) + s.nights * 864e5).toISOString().slice(0, 10);
  return null;
}

/** Período resumido "12/12 a 19/12/2026 · 7 noites" (ano só no fim quando é o mesmo; escala = só o dia). */
export function periodoSaida(s: Pick<Saida, "embark_date" | "disembark_date" | "nights"> & { kind?: string | null }): string {
  const ini = s.embark_date, fim = s.kind === "escala" ? null : fimDaSaida(s);
  if (!ini) return "—";
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const datas = !fim || fim === ini ? fmtData(ini) : ini.slice(0, 4) === fim.slice(0, 4) ? `${dm(ini)} a ${fmtData(fim)}` : `${fmtData(ini)} a ${fmtData(fim)}`;
  return s.nights && s.kind !== "escala" ? `${datas} · ${s.nights} noites` : datas;
}

/**
 * Página de cada companhia (docs/cruzeiros/cruzeiros_links.json). verificado = endereço conferido no site;
 * os outros são a página inicial/busca da companhia, marcados "página da companhia" (sem filtros).
 * Corazul não tem site de venda próprio no Brasil (vende pela agência R11 Travel): cai nos sites de promoção.
 */
export const LINHAS: { chave: string; nome: string; url: string; verificado: boolean }[] = [
  { chave: "costa", nome: "Costa Cruzeiros", url: "https://www.costacruzeiros.com/", verificado: true },
  { chave: "royal", nome: "Royal Caribbean", url: "https://www.royalcaribbean.com/cruises", verificado: true },
  { chave: "norwegian", nome: "Norwegian Cruise Line", url: "https://www.ncl.com/vacations", verificado: true },
  { chave: "ncl", nome: "Norwegian Cruise Line", url: "https://www.ncl.com/vacations", verificado: true },
  { chave: "celebrity", nome: "Celebrity Cruises", url: "https://www.celebritycruises.com/cruises", verificado: true },
  { chave: "princess", nome: "Princess Cruises", url: "https://www.princess.com/cruise-search/", verificado: true },
  { chave: "holland", nome: "Holland America", url: "https://www.hollandamerica.com/en/us/find-a-cruise", verificado: true },
  { chave: "carnival", nome: "Carnival", url: "https://www.carnival.com/cruise-search", verificado: false },
  { chave: "disney", nome: "Disney Cruise Line", url: "https://disneycruise.disney.go.com/cruises-destinations/list/", verificado: false },
  { chave: "cunard", nome: "Cunard", url: "https://www.cunard.com/en-us/find-a-cruise", verificado: false },
  { chave: "virgin", nome: "Virgin Voyages", url: "https://www.virginvoyages.com/book/voyage-planner/find-a-voyage", verificado: false },
  { chave: "oceania", nome: "Oceania Cruises", url: "https://www.oceaniacruises.com/find-a-cruise", verificado: false },
  { chave: "viking", nome: "Viking", url: "https://www.vikingcruises.com/oceans/search-cruises/index.html", verificado: false },
  { chave: "aida", nome: "AIDA", url: "https://aida.de/kreuzfahrt", verificado: false },
];

/** Sites de promoção de cruzeiros (pedido do Daniel: depois da companhia, antes das buscas). */
export const PROMOCOES = {
  melhoresDestinos: "https://www.melhoresdestinos.com.br/cruzeiros-brasil-temporada-2026-27.html",
  corazul: "https://www.melhoresdestinos.com.br/corazul-cruzeiros-brasil-valores.html",
  costa: "https://www.melhoresdestinos.com.br/costa-cruzeiros-venda-temporada-2026-27-desconto.html",
  cvc: "https://www.cvc.com.br/cruzeiros",
};

/** Links que o verificador automático do site marcou como quebrados (preenchido por useLinksCruzeiros). */
let QUEBRADOS: ReadonlySet<string> = new Set();
export function definirLinksQuebrados(urls: Iterable<string>) { QUEBRADOS = new Set(urls); }

type SaidaLink = Pick<Saida, "line" | "ship" | "embark_port" | "embark_date" | "nights" | "official_url"> & Partial<Pick<Saida, "embark_country" | "source_url">>;

/**
 * Links de uma saída, SEMPRE nesta ordem (Daniel, 10/12/2026), sem IA — só regras fixas:
 *  1) companhia: página oficial da saída (quando a pesquisa achou) → MSC filtrada na data de embarque e
 *     passageiros (parâmetros conferidos) → página da companhia;
 *  2) promoção: Melhores Destinos (temporada Brasil / página da companhia), Vacations To Go, CVC;
 *  3) busca: Google desta saída e a fonte das datas (CruiseMapper).
 * O botão principal ("Ver esta saída" / "Ver oferta" / "Reservar") usa o 1º da lista. Links que o
 * verificador automático do site marcou como quebrados (app_settings 'links_cruzeiros') vão para o fim.
 */
export function linksOrdenadosSaida(s: SaidaLink, pax: { adultos: number; criancas: number }, quebrados: ReadonlySet<string> = QUEBRADOS): (LinkBusca & { grupo: "companhia" | "promocao" | "busca" })[] {
  const out: (LinkBusca & { grupo: "companhia" | "promocao" | "busca" })[] = [];
  const linha = norm(s.line);
  const brasil = s.embark_country == null || ehBrasil(s.embark_country);
  // 1) Companhia
  if (s.official_url) out.push({ fonte: `${s.line} — página oficial desta saída`, url: s.official_url, tipo: "pagina", grupo: "companhia" });
  if (linha === "msc") {
    const p = new URLSearchParams({ area: "SOA", departureDateFrom: ddmmyyyy(s.embark_date, "/"), departureDateTo: ddmmyyyy(s.embark_date, "/"), passengers: `${Math.max(1, pax.adultos)}|${pax.criancas}|0|0`, page: "1" });
    out.push({ fonte: "MSC Cruzeiros (mesma data)", url: `https://www.msccruzeiros.com.br/Search-Result?${p.toString()}`, tipo: "filtrado", grupo: "companhia" });
  } else {
    const l = LINHAS.find((x) => linha.startsWith(x.chave));
    if (l) out.push({ fonte: l.verificado ? l.nome : `${l.nome} (página da companhia)`, url: l.url, tipo: "pagina", grupo: "companhia" });
  }
  // 2) Promoção
  if (linha.startsWith("corazul")) out.push({ fonte: "Melhores Destinos — preços da Corazul", url: PROMOCOES.corazul, tipo: "pagina", grupo: "promocao" });
  if (linha.startsWith("costa")) out.push({ fonte: "Melhores Destinos — promoções da Costa", url: PROMOCOES.costa, tipo: "pagina", grupo: "promocao" });
  if (brasil) out.push({ fonte: "Melhores Destinos — temporada no Brasil", url: PROMOCOES.melhoresDestinos, tipo: "pagina", grupo: "promocao" });
  out.push({ fonte: "Vacations To Go — ofertas", url: brasil ? LINKS_VTG.brasil : LINKS_VTG.ticker, tipo: "pagina", grupo: "promocao" });
  if (brasil) out.push({ fonte: "CVC Cruzeiros", url: PROMOCOES.cvc, tipo: "pagina", grupo: "promocao" });
  // 3) Busca (por último)
  const termos = `cruzeiro ${s.ship} ${s.embark_port} ${fmtData(s.embark_date)}${s.nights ? ` ${s.nights} noites` : ""}`;
  out.push({ fonte: "Google — preço desta saída", url: `https://www.google.com/search?q=${q(termos)}`, tipo: "google", grupo: "busca" });
  if (s.source_url) out.push({ fonte: "Fonte da data (CruiseMapper e outros)", url: s.source_url, tipo: "pagina", grupo: "busca" });
  const unicos = out.filter((l, i) => out.findIndex((x) => x.url === l.url) === i);
  const base = (u: string) => u.split("?")[0];
  return [...unicos.filter((l) => !quebrados.has(base(l.url))), ...unicos.filter((l) => quebrados.has(base(l.url)))];
}

/** Link principal da saída = o 1º de linksOrdenadosSaida (companhia antes de promoção; Google só se nada mais). */
export function linkCompraSaida(s: SaidaLink, pax: { adultos: number; criancas: number }, quebrados?: ReadonlySet<string>): LinkBusca {
  return linksOrdenadosSaida(s, pax, quebrados)[0];
}

/** Links para uma saída específica do calendário (mesma ordem do link principal). */
export function linksDaSaida(s: Saida, pax: { adultos: number; criancas: number }, quebrados?: ReadonlySet<string>): LinkBusca[] {
  return linksOrdenadosSaida(s, pax, quebrados);
}

/** Todos os endereços-base que o verificador automático do site confere (sem parâmetros). */
export function enderecosParaVerificar(): string[] {
  return [...new Set([
    "https://www.msccruzeiros.com.br/Search-Result",
    ...LINHAS.map((l) => l.url),
    ...Object.values(PROMOCOES),
    LINKS_VTG.brasil, LINKS_VTG.ticker, LINKS_VTG.americaDoSul,
  ])];
}

// ---------------- Monitoramento (grupos) ----------------

export interface Monitorado {
  id: string;
  sailing_id: string | null;
  label: string;
  search: Partial<FiltrosBusca>;
  adults: number;
  children_ages: number[];
  cabins: number;
  cabin_type: "qualquer" | "interna" | "externa" | "varanda" | "suite";
  target_price: number | null;
  target_basis: BaseAlvo;
  currency: string;
  trip_name: string | null;
  /** Canal do aviso deste alerta (nulo = padrão do perfil). */
  notify_channel?: string | null;
  status: "ativo" | "pausado" | "atingido";
  last_price: number | null;
  last_price_currency: string | null;
  last_checked_at: string | null;
  /** Até quando monitorar (depois disso o alerta aparece como encerrado). */
  monitor_until?: string | null;
  created_at: string;
}

export const SEM_GRUPO = "__sem_grupo__";

/** Agrupa monitorados por viagem (trip_name); "Sem grupo" por último. */
export function agruparPorViagem(itens: Monitorado[]): { chave: string; nome: string | null; itens: Monitorado[] }[] {
  const mapa = new Map<string, Monitorado[]>();
  for (const i of itens) {
    const k = i.trip_name ?? SEM_GRUPO;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)!.push(i);
  }
  return [...mapa.entries()]
    .map(([chave, lista]) => ({ chave, nome: chave === SEM_GRUPO ? null : chave, itens: lista }))
    .sort((a, b) => (a.nome === null ? 1 : b.nome === null ? -1 : a.nome.localeCompare(b.nome)));
}

/** Situação da temporada de um navio em relação a hoje. */
export function situacaoNavio(n: Navio, hoje: string): "a_caminho" | "no_brasil" | "foi_embora" | "sem_data" {
  if (!n.season_start && !n.season_end) return "sem_data";
  if (n.season_start && hoje < n.season_start) return "a_caminho";
  if (n.season_end && hoje > n.season_end) return "foi_embora";
  return "no_brasil";
}

// ---------------- Visualização: preço, ordenação, agrupamento e cores ----------------

/** Mantém só saídas com preço "a partir de" ≤ máximo na moeda pedida (sem preço ou outra moeda saem). */
export function filtrarPorPreco(saidas: Saida[], precos: Preco[], max: number | null | undefined, moeda = "BRL"): Saida[] {
  if (!max) return saidas;
  return saidas.filter((s) => {
    const p = ultimoPreco(precos, s.id);
    const v = p ? converter(p.price, p.currency, moeda) : null; // outra moeda: convertida pela PTAX
    return v != null && v <= max;
  });
}

/**
 * Ordena por menor preço em reais (dólar e euro convertidos pela PTAX); sem cotação, os de outra moeda vêm
 * depois dos em reais; sem preço por último; empate pela data.
 */
/** Ordena do mais barato para o mais caro. `porDia`: compara preço por pessoa ÷ noites (usado nos alertas, que mostram por dia/pessoa). */
export function ordenarPorPreco(saidas: Saida[], precos: Preco[], porDia = false): Saida[] {
  const chave = (s: Saida): [number, number] => {
    const p = ultimoPreco(precos, s.id);
    if (!p) return [2, 0];
    const div = porDia && s.nights && s.nights > 0 ? s.nights : 1;
    const brl = paraBRL(p.price, p.currency);
    return brl != null ? [0, brl / div] : [1, p.price / div];
  };
  return [...saidas].sort((a, b) => {
    const [ga, va] = chave(a), [gb, vb] = chave(b);
    return ga - gb || va - vb || a.embark_date.localeCompare(b.embark_date);
  });
}

/** Menor preço entre as saídas (prefere reais). */
export function melhorPreco(saidas: Saida[], precos: Preco[], porDia = false): { saida: Saida; preco: Preco } | null {
  const s = ordenarPorPreco(saidas.filter((x) => ultimoPreco(precos, x.id)), precos, porDia)[0];
  return s ? { saida: s, preco: ultimoPreco(precos, s.id)! } : null;
}

export type Agrupamento = "mes" | "navio" | "porto" | "regiao" | "nenhum";
export const AGRUPAMENTOS: { id: Agrupamento; nome: string }[] = [
  { id: "mes", nome: "Mês" }, { id: "navio", nome: "Navio" }, { id: "porto", nome: "Porto" }, { id: "regiao", nome: "Destino" }, { id: "nenhum", nome: "Lista" },
];

const regiaoDaSaida = (s: Saida): string => {
  const destino = regiaoDoPais(s.disembark_country);
  if (destino && destino !== "brasil") return REGIOES.find((r) => r.id === destino)?.nome ?? "Outros";
  if (s.kind === "escala") return "Escalas no Brasil";
  return s.region === "america_do_sul" || (!!s.disembark_country && !ehBrasil(s.disembark_country)) ? "América do Sul" : "Brasil";
};

/** Agrupa mantendo a ordem de entrada. */
export function agruparSaidas(saidas: Saida[], por: Agrupamento): { chave: string; titulo: string; itens: Saida[] }[] {
  if (por === "nenhum") return [{ chave: "todos", titulo: "", itens: saidas }];
  const mapa = new Map<string, Saida[]>();
  for (const s of saidas) {
    const k = por === "mes" ? s.embark_date.slice(0, 7) : por === "navio" ? `${s.ship} · ${s.line}` : por === "porto" ? s.embark_port : regiaoDaSaida(s);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)!.push(s);
  }
  const grupos = [...mapa.entries()].map(([chave, itens]) => ({ chave, titulo: por === "mes" ? nomeMesTitulo(chave) : chave, itens }));
  return por === "mes" ? grupos.sort((a, b) => a.chave.localeCompare(b.chave)) : grupos.sort((a, b) => b.itens.length - a.itens.length || a.chave.localeCompare(b.chave));
}

/** Cores por tipo de cruzeiro (borda do cartão e selo). */
export const COR_TIPO: Record<Tipo, { borda: string; selo: string }> = {
  temporada: { borda: "border-l-emerald-500", selo: "bg-emerald-100 text-emerald-900" },
  reposicionamento: { borda: "border-l-violet-500", selo: "bg-violet-100 text-violet-900" },
  internacional: { borda: "border-l-sky-500", selo: "bg-sky-100 text-sky-900" },
  escala: { borda: "border-l-slate-400", selo: "bg-slate-100 text-slate-700" },
};

/** Cores das regiões (chips do destino flexível). */
export const COR_REGIAO: Record<RegiaoId, string> = {
  brasil: "bg-green-600", america_do_sul: "bg-teal-600", caribe: "bg-cyan-600", eua_canada: "bg-blue-600", mediterraneo: "bg-indigo-600",
  norte_europa: "bg-slate-600", asia: "bg-rose-600", oriente_medio: "bg-amber-600", oceania: "bg-sky-700", africa: "bg-orange-600", mundo: "bg-gray-700",
};

export type SituacaoAlerta = "atingido" | "perto" | "acima" | "sem_preco" | "sem_alvo" | "nao_comparavel";
/** Situação do alerta: atingido (≤ alvo), perto (até 10% acima), acima, sem preço, sem alvo, ou moeda diferente. */
export function situacaoAlerta(preco: Preco | null, alvo: number | null, base: BaseAlvo, moeda: string, pax: number, cabines: number, noites?: number | null): SituacaoAlerta {
  if (!preco) return "sem_preco";
  if (!alvo) return "sem_alvo";
  const c = compararAlvo(preco, alvo, base, moeda, pax, cabines, noites);
  if (!c || !c.comparavel) return "nao_comparavel";
  // Por pessoa (unitário), por cabine ou total (todos): qualquer um que bater o alvo conta como atingido.
  if (c.diferenca <= 0) return "atingido";
  return c.pct <= 10 ? "perto" : "acima";
}
export const COR_SITUACAO: Record<SituacaoAlerta, { cartao: string; texto: string; rotulo: string }> = {
  atingido: { cartao: "border-green-500 bg-green-50", texto: "text-green-800", rotulo: "Alvo atingido" },
  perto: { cartao: "border-amber-400 bg-amber-50", texto: "text-amber-800", rotulo: "Perto do alvo" },
  acima: { cartao: "border-red-300 bg-red-50/50", texto: "text-red-800", rotulo: "Acima do alvo" },
  sem_preco: { cartao: "border-slate-200", texto: "text-slate-600", rotulo: "Aguardando preço" },
  sem_alvo: { cartao: "border-blue-200 bg-blue-50/40", texto: "text-blue-800", rotulo: "Sem alvo definido" },
  nao_comparavel: { cartao: "border-slate-200", texto: "text-slate-600", rotulo: "Moeda diferente do alvo" },
};

// ---------------- Melhores opções do alerta (agrupadas de forma inteligente) ----------------

/**
 * Uma "opção" = várias datas do MESMO cruzeiro (companhia, navio, embarque, desembarque, noites) com o
 * MESMO preço atual. Assim "MSC Musica Santos→Santos 3 noites US$ 434" aparece uma vez com as datas
 * 10/12, 19/03, 29/03… em vez de 3 linhas iguais.
 * A variação compara SEMPRE a mesma saída com ela mesma (mesmo navio e mesma data), nunca datas diferentes:
 * anterior = último preço diferente daquela saída; desde = desde quando está no preço atual.
 */
export interface OpcaoCruzeiro {
  chave: string;
  saidas: Saida[];
  preco: Preco;
  /** Preço anterior (mesma saída), quando mudou; null = nunca mudou desde a 1ª coleta. */
  anterior: number | null;
  /** Variação em % contra o preço anterior da mesma saída. */
  pct: number | null;
  /** Quantas destas datas mudaram de preço (as outras seguem iguais). */
  mudaram: number;
  /** Desde quando (data da coleta) está neste preço. */
  desde: string;
  /** Menor e maior já vistos nestas datas (mesma moeda). */
  menorJa: number;
  maiorJa: number;
  /** Quantas coletas de preço existem para estas datas. */
  coletas: number;
}

export function opcoesAgrupadas(saidas: Saida[], precos: Preco[], hoje: string, porDia = false): OpcaoCruzeiro[] {
  const porSaida = new Map<string, Preco[]>();
  for (const p of precos) if (p.sailing_id) { const l = porSaida.get(p.sailing_id) ?? []; l.push(p); porSaida.set(p.sailing_id, l); }
  const grupos = new Map<string, { saidas: Saida[]; preco: Preco }>();
  for (const s of saidas) {
    if (s.kind === "escala" || s.embark_date < hoje) continue;
    const hist = (porSaida.get(s.id) ?? []).slice().sort((a, b) => a.observed_at.localeCompare(b.observed_at));
    const atual = hist[hist.length - 1];
    if (!atual) continue;
    const k = [norm(s.line), norm(s.ship), norm(s.embark_port), norm(s.disembark_port), s.nights ?? "", atual.currency, Number(atual.price)].join("|");
    const g = grupos.get(k);
    if (g) { g.saidas.push(s); if (atual.observed_at > g.preco.observed_at) g.preco = atual; } else grupos.set(k, { saidas: [s], preco: atual });
  }
  const out: OpcaoCruzeiro[] = [];
  for (const [chave, g] of grupos) {
    g.saidas.sort((a, b) => a.embark_date.localeCompare(b.embark_date));
    const anteriores: number[] = [];
    let desde = g.preco.observed_at, menorJa = Infinity, maiorJa = -Infinity, coletas = 0;
    for (const s of g.saidas) {
      const hist = (porSaida.get(s.id) ?? []).filter((p) => p.currency === g.preco.currency).sort((a, b) => a.observed_at.localeCompare(b.observed_at));
      coletas += hist.length;
      for (const p of hist) { menorJa = Math.min(menorJa, Number(p.price)); maiorJa = Math.max(maiorJa, Number(p.price)); }
      // fim da série: preço atual; volta até achar um preço diferente (= o anterior da MESMA saída)
      let i = hist.length - 1;
      while (i > 0 && Number(hist[i - 1].price) === Number(g.preco.price)) i--;
      if (hist[i] && hist[i].observed_at < desde) desde = hist[i].observed_at;
      if (i > 0) anteriores.push(Number(hist[i - 1].price));
    }
    // anterior mais comum entre as datas que mudaram (normalmente é o mesmo para todas)
    const cont = new Map<number, number>();
    for (const v of anteriores) cont.set(v, (cont.get(v) ?? 0) + 1);
    const anterior = anteriores.length ? [...cont.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] : null;
    const atual = Number(g.preco.price);
    out.push({
      chave, saidas: g.saidas, preco: g.preco, anterior, mudaram: anteriores.length,
      pct: anterior ? Math.round(((atual - anterior) / anterior) * 1000) / 10 : null,
      desde, menorJa: Number.isFinite(menorJa) ? menorJa : atual, maiorJa: Number.isFinite(maiorJa) ? maiorJa : atual, coletas,
    });
  }
  const valor = (o: OpcaoCruzeiro) => {
    const n = porDia && o.saidas[0].nights ? o.saidas[0].nights : 1;
    const brl = paraBRL(Number(o.preco.price), o.preco.currency);
    return [brl == null ? 1 : 0, (brl ?? Number(o.preco.price)) / n] as const;
  };
  return out.sort((a, b) => { const [ga, va] = valor(a), [gb, vb] = valor(b); return ga - gb || va - vb || a.saidas[0].embark_date.localeCompare(b.saidas[0].embark_date); });
}
