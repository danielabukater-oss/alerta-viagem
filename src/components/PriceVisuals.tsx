import { useState } from "react";
import { ChevronRight, ExternalLink, MoreHorizontal, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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

/** Parado sem ser por ter atingido o alvo: "triggered" (aviso enviado) continua mostrando a situação do preço. */
export const paradoPorOutroMotivo = (a: { status: string; monitor_until?: string | null }) =>
  (a.status !== "active" && a.status !== "triggered") || encerrado(a.monitor_until);
/** Complemento do rótulo quando o aviso já foi enviado e o alerta espera a pessoa reativar. */
export const TXT_AVISADO = " · aviso enviado (parado até reativar)";

// Nova estrutura: cartão sempre branco; quem mostra a situação é o selo (verde no alvo, laranja perto, cinza o resto).
const OK = { selo: "bg-green-100 text-green-800", texto: "text-green-700" };
const PERTO = { selo: "bg-orange-100 text-orange-800", texto: "text-orange-800" };
const NEUTRO = { selo: "bg-slate-100 text-slate-600", texto: "text-slate-600" };
export const COR_SITUACAO: Record<Situacao, { selo: string; texto: string; rotulo: string }> = {
  atingido: { ...OK, rotulo: "No alvo" },
  perto: { ...PERTO, rotulo: "Perto do alvo" },
  acima: { ...NEUTRO, rotulo: "Acima do alvo" },
  sem_preco: { ...NEUTRO, rotulo: "Aguardando preço" },
  sem_alvo: { ...NEUTRO, rotulo: "Sem alvo" },
  pausado: { ...NEUTRO, rotulo: "Pausado" },
};
export const Selo = ({ cor, children }: { cor: { selo: string }; children: React.ReactNode }) => (
  <span className={`inline-flex min-h-[22px] items-center rounded-full px-2 text-[11px] font-bold ${cor.selo}`}>{children}</span>
);

/** "R$ 62 acima do alvo" / "R$ 11 abaixo do alvo" / "igual ao alvo"; null sem preço ou sem alvo. */
export function diferencaAlvo(valor: number | null | undefined, alvo: number | null | undefined, fmt: (v: number) => string): string | null {
  if (valor == null || !alvo) return null;
  const d = valor - alvo;
  return Math.abs(d) < 0.5 ? "igual ao alvo" : `${fmt(Math.abs(d))} ${d > 0 ? "acima" : "abaixo"} do alvo`;
}

export const ORDEM_SITUACAO: Situacao[] = ["atingido", "perto", "acima", "sem_alvo", "sem_preco", "pausado"];

/** % acima (+) ou abaixo (−) do alvo, ou null. */
export const pctAlvo = (preco: number | null | undefined, alvo: number | null | undefined) =>
  preco != null && alvo ? Math.round(((preco - alvo) / alvo) * 100) : null;

/** `rotulo` = unidade do valor (ex.: por pessoa); `detalhe` = linha pequena embaixo (ex.: o total). */
export function PrecoDestaque({ valor, rotulo, situacao, detalhe, semPreco, verde = false }: { valor: string | null; rotulo: string; situacao?: Situacao; detalhe?: string | null; semPreco?: string | null; verde?: boolean }) {
  if (!valor) return <span className="max-w-[9rem] shrink-0 text-right text-xs text-muted-foreground">{semPreco || "Sem preço ainda"}</span>;
  return (
    <span className="flex shrink-0 flex-col items-end text-right">
      <span className={`whitespace-nowrap text-xl font-extrabold leading-tight ${verde && situacao === "atingido" ? "text-green-700" : ""}`}>{valor}</span>
      <span className="text-[11px] leading-tight text-muted-foreground">{rotulo}</span>
      {detalhe && <span className="text-[11px] leading-tight text-muted-foreground">{detalhe}</span>}
    </span>
  );
}

/** Cartão da aba Ofertas (igual nas 3 seções): selo + fonte, título e preço, diferença do alvo e "Ver oferta". */
export function CartaoOferta({ cor, rotulo, fonte, idade, titulo, sub, preco, diferenca, url, textoLink = "Ver oferta", children }: {
  cor: { selo: string; texto: string }; rotulo: string; fonte?: React.ReactNode; idade?: React.ReactNode; titulo: React.ReactNode; sub?: React.ReactNode;
  preco: React.ReactNode; diferenca?: string | null; url?: string | null; textoLink?: string; children?: React.ReactNode;
}) {
  return (
    <li className="space-y-2 rounded-[14px] border bg-card px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Selo cor={cor}>{rotulo}</Selo>{fonte && <span className="text-[11px] font-semibold text-muted-foreground">{fonte}</span>}</div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0"><h3 className="break-words text-[15px] font-bold leading-snug">{titulo}</h3>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>
        {preco}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">{diferenca && <p className={`text-xs font-semibold ${cor.texto}`}>{diferenca}</p>}{idade}</div>
        {url && <BotaoOferta url={url}>{textoLink}</BotaoOferta>}
      </div>
      {children}
    </li>
  );
}

export const BotaoOferta = ({ url, children, className = "" }: { url: string; children: React.ReactNode; className?: string }) => (
  <a href={url} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-green-700 px-3.5 py-1.5 text-[13px] font-bold text-white ${className}`}>
    {children}<ExternalLink className="h-3.5 w-3.5" aria-hidden />
  </a>
);

/** Cartão da aba Meus alertas (igual nas 3 seções): resumo de uma linha; tocar abre os detalhes no mesmo cartão. */
export function CartaoAlerta({ aberto, onAlternar, titulo, sub, cor, rotulo, preco, apagado = false, children, como: Como = "div" }: {
  aberto: boolean; onAlternar: () => void; titulo: React.ReactNode; sub: React.ReactNode; cor: { selo: string }; rotulo: string; preco: React.ReactNode;
  apagado?: boolean; children?: React.ReactNode; como?: "div" | "li";
}) {
  return (
    <Como className={`min-w-0 list-none rounded-[14px] bg-card ${aberto ? "border-2 border-primary" : "border"}`}>
      <button type="button" aria-expanded={aberto} onClick={onAlternar} className={`flex w-full items-center gap-2 rounded-[14px] px-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${apagado && !aberto ? "opacity-70" : ""}`}>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-bold leading-snug">{titulo}</span>
          <span className="block text-xs text-muted-foreground">{sub}</span>
          <span className="mt-1 block"><Selo cor={cor}>{rotulo}</Selo></span>
        </span>
        {preco}
        <ChevronRight className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${aberto ? "rotate-90" : ""}`} aria-hidden />
      </button>
      {aberto && <div className="space-y-4 px-3 pb-3 text-sm">{children}</div>}
    </Como>
  );
}

/** Pílula de filtro (Todas · Jan 27 · No alvo 2…). */
export const Chip = ({ ligado, onClick, children }: { ligado: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={ligado} onClick={onClick}
    className={`inline-flex min-h-8 max-w-full items-center gap-1 rounded-full border px-3 text-[13px] ${ligado ? "border-primary bg-suave font-semibold text-primary" : "border-input bg-card text-slate-700"}`}>{children}</button>
);

export type FiltroSituacao = "todos" | "atingido" | "perto" | "pausado";
/** Todos · No alvo · Perto · Pausados, com a contagem de cada um. `itens` = situação de cada alerta. */
export function ChipsSituacao({ itens, valor, onChange, children }: { itens: string[]; valor: FiltroSituacao; onChange: (v: FiltroSituacao) => void; children?: React.ReactNode }) {
  const n = (k: string) => itens.filter((s) => s === k).length;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar alertas">
      {([["todos", "Todos", itens.length], ["atingido", "No alvo", n("atingido")], ["perto", "Perto", n("perto")], ["pausado", "Pausados", n("pausado")]] as const).map(([k, nome, qtd]) => (
        <Chip key={k} ligado={valor === k} onClick={() => onChange(k)}>{nome} {qtd}</Chip>
      ))}
      {children}
    </div>
  );
}

const CORES_GRUPO = ["bg-violet-600", "bg-cyan-600", "bg-pink-600", "bg-amber-500", "bg-emerald-600", "bg-indigo-500"];
/** Cabeçalho de grupo (viagem): quadradinho colorido, nome, quantidade e seta. `acoes` = botão "⋯" do grupo. */
export function CabecalhoGrupo({ id, titulo, qtd, resumo, indice, fechado, onAlternar, acoes }: { id?: string; titulo: string; qtd: number; resumo?: React.ReactNode; indice: number; fechado: boolean; onAlternar: () => void; acoes?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-expanded={!fechado} onClick={onAlternar} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${CORES_GRUPO[indice % CORES_GRUPO.length]}`} aria-hidden />
        <span className="min-w-0 flex-1"><h3 id={id} className="break-words text-[15px] font-bold leading-tight">{titulo}</h3>{resumo && <span className="block text-xs text-muted-foreground">{resumo}</span>}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{qtd} alerta{qtd === 1 ? "" : "s"}</span>
        <ChevronRight className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${fechado ? "" : "rotate-90"}`} aria-hidden />
      </button>
      {acoes}
    </div>
  );
}

/** Título de grupo na aba Ofertas. */
export const TituloGrupo = ({ titulo, qtd, desde }: { titulo: string; qtd: number; desde?: string | null }) => (
  <div className="flex items-baseline justify-between gap-2 pt-1"><h3 className="text-[15px] font-bold">{titulo} <span className="text-xs font-normal text-muted-foreground">· {qtd}</span></h3>{desde && <span className="text-xs text-muted-foreground">desde {desde}</span>}</div>
);

/** Menu "⋯" com as ações do grupo inteiro (pausar, reativar, renomear, desfazer, excluir). */
export function MenuGrupo({ rotulo, itens }: { rotulo: string; itens: { nome: string; Icone: LucideIcon; onClick: () => void; desligado?: boolean; perigo?: boolean }[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={rotulo} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600"><MoreHorizontal className="h-5 w-5" aria-hidden /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="bg-card">
        {itens.map(({ nome, Icone, onClick, desligado, perigo }) => (
          <DropdownMenuItem key={nome} disabled={desligado} onSelect={onClick} className={`min-h-10 ${perigo ? "text-destructive focus:text-destructive" : ""}`}><Icone className="mr-2 h-4 w-4" aria-hidden />{nome}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opções que ficavam sempre abertas no alto da lista (agrupar, ordenar, buscador…): recolhidas num botão. */
export function Organizar({ titulo = "Organizar", ativos = 0, children }: { titulo?: string; ativos?: number; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={aberto} onClick={() => setAberto(!aberto)} className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-[13px] ${ativos ? "border-primary bg-suave font-semibold text-primary" : "border-input bg-card text-slate-700"}`}>
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />{titulo}{ativos ? ` (${ativos})` : ""}
      </button>
      {aberto && <div className="w-full space-y-3 rounded-[14px] border bg-card p-3">{children}</div>}
    </>
  );
}

export function Segmentado<T extends string>({ opcoes, valor, onChange, rotulo }: { opcoes: { id: T; nome: string }[]; valor: T; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-[10px] bg-muted p-[3px]" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => onChange(o.id)}
          className={`min-h-9 flex-1 whitespace-nowrap rounded-lg px-2.5 text-[13px] ${valor === o.id ? "bg-card font-bold text-primary shadow-sm" : "text-muted-foreground"}`}>
          {o.nome}
        </button>
      ))}
    </div>
  );
}

export type ModoAgrupar = "viagem" | "situacao" | "destino" | "lista";
export const MODOS_AGRUPAR: { id: ModoAgrupar; nome: string }[] = [
  { id: "viagem", nome: "Viagem" }, { id: "situacao", nome: "Situação" }, { id: "destino", nome: "Destino" }, { id: "lista", nome: "Lista" },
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

/** Abas de seção com selos (contadores) coloridos. */
export function AbasSecao<T extends string>({ abas, ativa, onChange, rotulo, className = "" }: {
  abas: { id: T; nome: string; Icone: LucideIcon; selo?: number | null; seloDestaque?: number | null }[];
  ativa: T;
  onChange: (v: T) => void;
  rotulo: string;
  className?: string;
}) {
  // Fica presa no topo ao rolar (sticky): precisa ser filha direta do conteúdo da página, sem overflow escondido acima.
  // Com 4 ou mais abas (Gerência) não cabe lado a lado no celular: ícone em cima, nome embaixo e o contador.
  const muitas = abas.length > 3;
  return (
    <div className={`sticky top-0 z-20 -mx-4 bg-background px-4 py-1 ${className}`}>
      <nav className="grid gap-1 rounded-xl border bg-card p-1" style={{ gridTemplateColumns: `repeat(${abas.length}, minmax(0, 1fr))` }} aria-label={rotulo}>
        {abas.map(({ id, nome, Icone, selo, seloDestaque }) => (
          <button key={id} type="button" aria-current={ativa === id ? "page" : undefined} onClick={() => onChange(id)}
            className={`relative flex min-h-10 min-w-0 items-center justify-center rounded-[9px] px-1 ${muitas ? "flex-col gap-0.5 py-1.5 text-[11px] sm:flex-row sm:gap-1.5 sm:text-sm" : "gap-1.5 text-[13px]"} ${ativa === id ? "bg-primary font-bold text-primary-foreground" : "font-medium text-muted-foreground"}`}>
            <span className="relative shrink-0"><Icone className="h-4 w-4" aria-hidden />
              {!!seloDestaque && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-green-500 ring-2 ring-card" role="img" aria-label={`${seloDestaque} no alvo`} />}</span>
            <span className="truncate">{nome}{muitas && selo ? ` ${selo}` : ""}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

/** Chave Agrupar / Desagrupar + critério de agrupamento (quando agrupado). */
export function ChaveAgrupar({ modo, onChange, rotuloDestino = "Destino" }: { modo: ModoAgrupar; onChange: (m: ModoAgrupar) => void; rotuloDestino?: string }) {
  const agrupado = modo !== "lista";
  return (
    <div className="space-y-2">
      <Segmentado rotulo="Agrupar ou desagrupar" valor={agrupado ? "sim" : "nao"} opcoes={[{ id: "sim", nome: "Agrupar" }, { id: "nao", nome: "Desagrupar" }]}
        onChange={(v) => {
          if (v === "sim") return onChange(agrupado ? modo : lerPreferencia<ModoAgrupar>("ultimo-agrupamento", "viagem"));
          if (agrupado) gravarPreferencia("ultimo-agrupamento", modo);
          onChange("lista");
        }} />
      {agrupado && (
        <div className="space-y-1">
          <span className="text-xs font-semibold text-muted-foreground">Agrupar por</span>
          <Segmentado rotulo="Critério de agrupamento" valor={modo} onChange={(v) => onChange(v as ModoAgrupar)}
            opcoes={MODOS_AGRUPAR.filter((m) => m.id !== "lista").map((m) => (m.id === "destino" ? { ...m, nome: rotuloDestino } : m))} />
        </div>
      )}
    </div>
  );
}
