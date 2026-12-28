// Lógica pura da atualização semanal de preços de cruzeiros com IA (sem Deno, testada em tests/cruzeirosIa.test.ts).
// Regra de ouro: a IA só LÊ a página da fonte; um preço só é gravado se o número aparece de verdade no texto
// da página e o nome do navio também. Nada de preço inventado.

export type Provedor = "gemini";

export interface ConfigIa {
  mes: string;               // "AAAA-MM" do contador
  gemini: number;            // chamadas usadas no mês
  limite_gemini: number;     // limite pequeno por mês (padrão 20)
  max_paginas: number;       // páginas (= chamadas de IA) por rodada
  modelo_gemini: string;
  ultima: string | null;
  resumo: string | null;
}

export const PADRAO_IA: ConfigIa = {
  mes: "", gemini: 0, limite_gemini: 20, max_paginas: 3,
  modelo_gemini: "gemini-flash-lite-latest", ultima: null, resumo: null,
};

/** Junta o que está gravado com o padrão e zera o contador quando o mês vira. */
export function configDoMes(salvo: Partial<ConfigIa> | null | undefined, mesAtual: string): ConfigIa {
  const c = { ...PADRAO_IA, ...(salvo ?? {}) } as ConfigIa;
  if (c.mes !== mesAtual) return { ...c, mes: mesAtual, gemini: 0 };
  return c;
}

/** Ordem: Gemini grátis (chave própria) → nenhuma (o site segue só com o que já tem). */
export function escolherProvedor(c: ConfigIa, chaves: { gemini: boolean }, bloqueados: Set<Provedor>): Provedor | null {
  if (chaves.gemini && !bloqueados.has("gemini") && c.gemini < c.limite_gemini) return "gemini";
  return null;
}

/** Texto legível de uma página HTML (sem scripts/estilos), limitado para caber na pergunta. */
export function textoDeHtml(html: string, max = 40000): string {
  const t = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#36;|&dollar;/g, "$").replace(/&euro;/g, "€").replace(/&pound;/g, "£")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return t.slice(0, max);
}

/** Todos os valores numéricos do texto (1.234 / 1,234 / 1 234 / 1234,56 / 1,234.56), arredondados. */
export function numerosDoTexto(texto: string): Set<number> {
  const out = new Set<number>();
  for (const m of texto.matchAll(/\d{1,3}(?:[.,\u00a0 ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g)) {
    const s = m[0].replace(/[\u00a0 ]/g, "");
    const dec = s.match(/[.,](\d{1,2})$/);
    let inteiro = s, fracao = "";
    if (dec && !/[.,]\d{3}$/.test(s)) { inteiro = s.slice(0, -dec[0].length); fracao = dec[1]; }
    inteiro = inteiro.replace(/[.,]/g, "");
    const v = Number(`${inteiro}${fracao ? `.${fracao}` : ""}`);
    if (Number.isFinite(v)) out.add(Math.round(v));
  }
  return out;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O navio aparece no texto? Aceita sem o nome da companhia ("Virtuosa" para "MSC Virtuosa"). */
export function navioNoTexto(navio: string, texto: string): boolean {
  const t = semAcento(texto);
  const n = semAcento(navio).trim();
  if (t.includes(n)) return true;
  const sem = n.replace(/^(msc|costa|celebrity|royal caribbean|norwegian|ncl|princess|oceania|regent|silversea|seabourn|azamara|holland america)\s+/, "");
  return sem.length >= 4 && t.includes(sem);
}

export interface SaidaRef { id: string; ship: string; embark_port: string; embark_date: string; nights: number | null }
export interface PrecoAchado { sailing_id: string; price: number; currency: string }

export const MOEDAS = new Set(["BRL", "USD", "EUR", "GBP"]);

/** Pergunta única por página: a IA devolve só JSON com os preços que a página mostra para as saídas listadas. */
export function montarPergunta(fonte: string, saidas: SaidaRef[], texto: string): string {
  const lista = saidas.map((s, i) => `${i}: ${s.ship} | embarque ${s.embark_port} | ${s.embark_date}${s.nights ? ` | ${s.nights} noites` : ""}`).join("\n");
  return [
    "Você extrai preços de cruzeiros de uma página. NÃO invente nada.",
    "Para cada saída da lista abaixo, procure no TEXTO DA PÁGINA o preço 'a partir de' por pessoa daquela saída (mesmo navio e mesma data de embarque).",
    "Só inclua uma saída se o preço dela estiver escrito no texto. Copie o número exatamente como aparece (sem converter moeda).",
    'Responda SOMENTE com JSON no formato {"precos":[{"i":0,"preco":1234,"moeda":"USD"}]} (moeda: BRL, USD, EUR ou GBP). Sem preço na página = lista vazia.',
    `FONTE: ${fonte}`,
    "SAÍDAS:",
    lista,
    "TEXTO DA PÁGINA:",
    texto,
  ].join("\n");
}

/** Lê a resposta da IA e mantém só preços que conferem com o texto da página. */
export function lerResposta(resposta: string, saidas: SaidaRef[], texto: string): { aceitos: PrecoAchado[]; descartados: number } {
  let j: unknown;
  const bruto = resposta.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { j = JSON.parse(bruto); } catch {
    const m = bruto.match(/\{[\s\S]*\}/);
    try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; }
  }
  const itens = Array.isArray((j as { precos?: unknown })?.precos) ? (j as { precos: unknown[] }).precos : [];
  const numeros = numerosDoTexto(texto);
  const aceitos: PrecoAchado[] = [];
  const vistos = new Set<string>();
  let descartados = 0;
  for (const it of itens) {
    const o = it as { i?: unknown; preco?: unknown; moeda?: unknown };
    const i = Number(o.i), preco = Number(o.preco), moeda = String(o.moeda ?? "").toUpperCase();
    const s = Number.isInteger(i) ? saidas[i] : undefined;
    const ok = s && Number.isFinite(preco) && preco >= 50 && preco <= 200000 && MOEDAS.has(moeda)
      && numeros.has(Math.round(preco)) && navioNoTexto(s.ship, texto) && !vistos.has(s.id);
    if (!ok) { descartados++; continue; }
    vistos.add(s!.id);
    aceitos.push({ sailing_id: s!.id, price: Math.round(preco * 100) / 100, currency: moeda });
  }
  return { aceitos, descartados };
}

export interface PaginaCandidata { url: string; saidas: SaidaRef[]; temAlerta: boolean; ultimoPreco: string | null }

/** Escolhe as páginas da rodada: primeiro as que têm saída com alerta, depois as de preço mais antigo. */
export function escolherPaginas(paginas: PaginaCandidata[], max: number): PaginaCandidata[] {
  return [...paginas]
    .filter((p) => p.saidas.length > 0 && /^https:\/\//.test(p.url))
    .sort((a, b) => Number(b.temAlerta) - Number(a.temAlerta) || (a.ultimoPreco ?? "").localeCompare(b.ultimoPreco ?? ""))
    .slice(0, Math.max(0, max));
}

/** robots.txt simples (User-agent: * ): devolve false se o caminho estiver bloqueado. */
export function robotsPermite(robots: string, caminho: string): boolean {
  let aplica = false;
  const regras: { allow: boolean; path: string }[] = [];
  for (const linha of robots.split(/\r?\n/)) {
    const [k, ...v] = linha.split(":");
    const chave = k.trim().toLowerCase(), valor = v.join(":").trim();
    if (chave === "user-agent") aplica = valor === "*";
    else if (aplica && (chave === "allow" || chave === "disallow") && valor) regras.push({ allow: chave === "allow", path: valor });
  }
  // * vale qualquer trecho e $ no fim vale fim do endereço ("/*.php$" bloqueia só páginas .php, não o site todo).
  const bate = (regra: string) => {
    const fim = regra.endsWith("$"), corpo = (fim ? regra.slice(0, -1) : regra).split("*").map((t) => t.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${corpo}${fim ? "$" : ""}`).test(caminho);
  };
  const casa = regras.filter((r) => bate(r.path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return casa ? casa.allow : true;
}
