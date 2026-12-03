// Câmbio oficial do Banco Central (PTAX, API Olinda do BCB) para mostrar preços em reais ou em dólar.
// Regras: o preço original (moeda e valor da fonte) nunca é apagado; a conversão é só para exibir e somar,
// sempre com a data da cotação usada. Sem cotação disponível, nada é convertido (mostra a moeda original).
import { useEffect, useSyncExternalStore } from "react";

export type MoedaExibicao = "BRL" | "USD";
export interface Cotacao {
  moeda: string; // USD, EUR…
  venda: number; // R$ por 1 unidade (PTAX venda)
  compra: number;
  dataHora: string; // "2026-12-02 13:04:22.123" (horário de Brasília, como vem do BCB)
  boletim: string; // "Fechamento" = PTAX do dia
}
export type Taxas = Partial<Record<string, Cotacao>>;

const MOEDAS_BCB = ["USD", "EUR"] as const;
const CHAVE_TAXAS = "cambio-ptax-v1";
const CHAVE_EXIBIR = "moeda-exibicao";
const VALIDADE_MS = 6 * 3600e3;

// ---------------- Conversão (funções puras, usadas também nos testes) ----------------

/** Valor em reais; null quando não há cotação para a moeda. */
export function paraBRL(v: number, moeda: string, taxas: Taxas = estado.taxas): number | null {
  if (moeda === "BRL") return v;
  const c = taxas[moeda];
  return c ? v * c.venda : null;
}

/** Converte entre duas moedas passando pelo real (PTAX venda). */
export function converter(v: number, de: string, para: string, taxas: Taxas = estado.taxas): number | null {
  if (de === para) return v;
  const brl = paraBRL(v, de, taxas);
  if (brl == null) return null;
  if (para === "BRL") return brl;
  const c = taxas[para];
  return c ? brl / c.venda : null;
}

export function fmtMoeda(v: number, moeda: string, casas = 0): string {
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda, minimumFractionDigits: casas, maximumFractionDigits: casas }).format(v);
  } catch {
    return `${moeda} ${Math.round(v)}`;
  }
}

/** Formata na moeda escolhida pela pessoa (R$ ou US$). Sem cotação, mostra na moeda original. */
export function fmtExibir(v: number, moedaOrig: string, exibir: MoedaExibicao = estado.exibir, taxas: Taxas = estado.taxas): string {
  const c = converter(v, moedaOrig, exibir, taxas);
  return c == null ? fmtMoeda(v, moedaOrig) : fmtMoeda(c, exibir);
}

/** "R$ 5.320 · US$ 1.000" — as duas moedas (para o PDF). Sem cotação, só a moeda original. */
export function fmtDuplo(v: number, moedaOrig: string, taxas: Taxas = estado.taxas): string {
  const brl = converter(v, moedaOrig, "BRL", taxas);
  const usd = converter(v, moedaOrig, "USD", taxas);
  if (brl == null || usd == null) return fmtMoeda(v, moedaOrig);
  const txt = `${fmtMoeda(brl, "BRL")} · ${fmtMoeda(usd, "USD")}`;
  return moedaOrig === "BRL" || moedaOrig === "USD" ? txt : `${txt} (original ${fmtMoeda(v, moedaOrig)})`;
}

const dataBR = (dh: string) => `${dh.slice(8, 10)}/${dh.slice(5, 7)}/${dh.slice(0, 4)}`;

/** Texto da cotação usada, ex.: "PTAX do Banco Central de 02/12/2026 (fechamento): US$ 1 = R$ 5,3214". */
export function textoCotacao(taxas: Taxas = estado.taxas, moeda = "USD"): string | null {
  const c = taxas[moeda];
  if (!c) return null;
  const simbolo = moeda === "USD" ? "US$" : moeda === "EUR" ? "€" : moeda;
  return `PTAX do Banco Central de ${dataBR(c.dataHora)} (${c.boletim.toLowerCase()}): ${simbolo} 1 = R$ ${c.venda.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
}

/** Escolhe a cotação oficial do período: o último boletim de fechamento; se não houver, o último publicado. */
export function escolherCotacao(moeda: string, linhas: { cotacaoCompra: number; cotacaoVenda: number; dataHoraCotacao: string; tipoBoletim: string }[]): Cotacao | null {
  if (!linhas?.length) return null;
  const ord = [...linhas].sort((a, b) => a.dataHoraCotacao.localeCompare(b.dataHoraCotacao));
  const fech = ord.filter((l) => l.tipoBoletim === "Fechamento");
  const l = (fech.length ? fech : ord)[(fech.length ? fech : ord).length - 1];
  if (!(l.cotacaoVenda > 0)) return null;
  return { moeda, venda: l.cotacaoVenda, compra: l.cotacaoCompra, dataHora: l.dataHoraCotacao, boletim: l.tipoBoletim };
}

// ---------------- Busca no Banco Central ----------------

const mmddyyyy = (d: Date) => `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${d.getFullYear()}`;

export function urlPtax(moeda: string, hoje = new Date()): string {
  const ini = new Date(hoje.getTime() - 10 * 864e5); // 10 dias: cobre fins de semana e feriados
  return "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/" +
    "CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)" +
    `?@moeda='${moeda}'&@dataInicial='${mmddyyyy(ini)}'&@dataFinalCotacao='${mmddyyyy(hoje)}'` +
    "&$format=json&$select=cotacaoCompra,cotacaoVenda,dataHoraCotacao,tipoBoletim";
}

async function buscarMoeda(moeda: string): Promise<Cotacao | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(urlPtax(moeda), { signal: ctrl.signal });
    if (!r.ok) throw new Error(`BCB ${r.status}`);
    const j = await r.json();
    return escolherCotacao(moeda, j?.value ?? []);
  } finally {
    clearTimeout(t);
  }
}

// ---------------- Estado compartilhado (escolha R$/US$ e cotações) ----------------

type Status = "carregando" | "ok" | "cache" | "erro";
const ler = <T,>(k: string): T | null => { try { const s = localStorage.getItem(k); return s ? (JSON.parse(s) as T) : null; } catch { return null; } };
const gravar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

const salvo = typeof window !== "undefined" ? ler<{ taxas: Taxas; buscadoEm: number }>(CHAVE_TAXAS) : null;
const exibirSalvo = typeof window !== "undefined" ? ler<MoedaExibicao>(CHAVE_EXIBIR) : null;
let estado: { exibir: MoedaExibicao; taxas: Taxas; status: Status; buscadoEm: number } = {
  exibir: exibirSalvo === "USD" ? "USD" : "BRL", // padrão: reais
  taxas: salvo?.taxas ?? {},
  status: salvo ? "cache" : "carregando",
  buscadoEm: salvo?.buscadoEm ?? 0,
};
const ouvintes = new Set<() => void>();
const mudar = (novo: Partial<typeof estado>) => { estado = { ...estado, ...novo }; ouvintes.forEach((f) => f()); };

export function setMoedaExibicao(m: MoedaExibicao) { gravar(CHAVE_EXIBIR, m); mudar({ exibir: m }); }
export const moedaExibida = (): MoedaExibicao => estado.exibir;

let emAndamento: Promise<void> | null = null;
export function garantirCotacao(): Promise<void> {
  if (estado.status === "ok" || (estado.buscadoEm && Date.now() - estado.buscadoEm < VALIDADE_MS)) return Promise.resolve();
  if (emAndamento) return emAndamento;
  emAndamento = (async () => {
    try {
      const res = await Promise.all(MOEDAS_BCB.map((m) => buscarMoeda(m).catch(() => null)));
      const taxas: Taxas = { ...estado.taxas };
      for (const c of res) if (c) taxas[c.moeda] = c;
      if (!res[0]) throw new Error("sem cotação do dólar");
      const buscadoEm = Date.now();
      gravar(CHAVE_TAXAS, { taxas, buscadoEm });
      mudar({ taxas, status: "ok", buscadoEm });
    } catch {
      // Mantém a última cotação salva (com a data dela); sem nenhuma, os preços ficam na moeda original.
      mudar({ status: Object.keys(estado.taxas).length ? "cache" : "erro" });
    } finally {
      emAndamento = null;
    }
  })();
  return emAndamento;
}

/** Escolha R$/US$ + cotações do BCB, compartilhadas por todas as páginas (re-renderiza ao trocar). */
export function useCambio() {
  const s = useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => estado, () => estado);
  useEffect(() => { void garantirCotacao(); }, []);
  return {
    ...s,
    setExibir: setMoedaExibicao,
    fmt: (v: number, moedaOrig = "BRL") => fmtExibir(v, moedaOrig, s.exibir, s.taxas),
    paraBRL: (v: number, moeda: string) => paraBRL(v, moeda, s.taxas),
    converter: (v: number, de: string, para: string) => converter(v, de, para, s.taxas),
    texto: textoCotacao(s.taxas),
  };
}
