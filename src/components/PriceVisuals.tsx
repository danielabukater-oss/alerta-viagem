// Peças visuais compartilhadas por Passagens, Hotéis (e o mesmo padrão de Cruzeiros):
// situação do preço em relação ao alvo (com cores), preço em destaque, seletor segmentado e legenda.

export type Situacao = "atingido" | "perto" | "acima" | "sem_preco" | "sem_alvo" | "pausado";

/** atingido (≤ alvo), perto (até 10% acima), acima, sem preço, sem alvo; pausado/encerrado tem prioridade. */
export function situacaoPreco(preco: number | null | undefined, alvo: number | null | undefined, pausado = false): Situacao {
  if (pausado) return "pausado";
  if (preco == null) return "sem_preco";
  if (!alvo) return "sem_alvo";
  if (preco <= alvo) return "atingido";
  return (preco - alvo) / alvo <= 0.1 ? "perto" : "acima";
}

export const COR_SITUACAO: Record<Situacao, { cartao: string; texto: string; pill: string; rotulo: string }> = {
  atingido: { cartao: "border-2 border-green-500 bg-green-50/60", texto: "text-green-800", pill: "bg-green-600", rotulo: "Alvo atingido" },
  perto: { cartao: "border-2 border-amber-400 bg-amber-50/60", texto: "text-amber-800", pill: "bg-amber-500", rotulo: "Perto do alvo" },
  acima: { cartao: "border-2 border-red-300 bg-red-50/40", texto: "text-red-800", pill: "bg-red-500", rotulo: "Acima do alvo" },
  sem_preco: { cartao: "border-2 border-slate-200", texto: "text-slate-600", pill: "bg-slate-400", rotulo: "Aguardando preço" },
  sem_alvo: { cartao: "border-2 border-blue-200 bg-blue-50/30", texto: "text-blue-800", pill: "bg-blue-600", rotulo: "Sem alvo" },
  pausado: { cartao: "border-2 border-dashed border-slate-300 opacity-70", texto: "text-slate-600", pill: "bg-slate-400", rotulo: "Pausado / encerrado" },
};

export const ORDEM_SITUACAO: Situacao[] = ["atingido", "perto", "acima", "sem_alvo", "sem_preco", "pausado"];

/** % acima (+) ou abaixo (−) do alvo, ou null. */
export const pctAlvo = (preco: number | null | undefined, alvo: number | null | undefined) =>
  preco != null && alvo ? Math.round(((preco - alvo) / alvo) * 100) : null;

export function PrecoDestaque({ valor, rotulo, situacao }: { valor: string | null; rotulo: string; situacao: Situacao }) {
  if (!valor) return <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">Sem preço ainda</span>;
  return (
    <span className={`inline-flex shrink-0 flex-col rounded-md px-2.5 py-1 text-right text-white ${COR_SITUACAO[situacao].pill}`}>
      <span className="text-[10px] leading-tight opacity-90">{rotulo}</span>
      <span className="text-lg font-bold leading-tight">{valor}</span>
    </span>
  );
}

export function Segmentado<T extends string>({ opcoes, valor, onChange, rotulo }: { opcoes: { id: T; nome: string }[]; valor: T; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => onChange(o.id)}
          className={`rounded-md px-2.5 py-1 text-xs ${valor === o.id ? "bg-background font-semibold text-foreground shadow" : "text-muted-foreground"}`}>
          {o.nome}
        </button>
      ))}
    </div>
  );
}

export function LegendaSituacao() {
  return (
    <div className="flex flex-wrap gap-1.5 text-[11px]" aria-label="Legenda de cores">
      {(["atingido", "perto", "acima", "sem_alvo", "sem_preco"] as Situacao[]).map((k) => (
        <span key={k} className={`rounded px-1.5 ${COR_SITUACAO[k].cartao} ${COR_SITUACAO[k].texto}`}>{COR_SITUACAO[k].rotulo}</span>
      ))}
    </div>
  );
}

export type ModoAgrupar = "viagem" | "situacao" | "destino" | "lista";
export const MODOS_AGRUPAR: { id: ModoAgrupar; nome: string }[] = [
  { id: "viagem", nome: "Viagem" }, { id: "situacao", nome: "Situação do preço" }, { id: "destino", nome: "Destino" }, { id: "lista", nome: "Lista" },
];

/** Preferência por navegador (não essencial): lê/grava com try/catch. */
export function lerPreferencia<T extends string>(chave: string, padrao: T): T {
  try { return (localStorage.getItem(chave) as T) || padrao; } catch { return padrao; }
}
export function gravarPreferencia(chave: string, valor: string) {
  try { localStorage.setItem(chave, valor); } catch { /* ignora */ }
}

/** "Monitorar até" passou? */
export const encerrado = (ate: string | null | undefined, hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })) => !!ate && ate < hoje;
