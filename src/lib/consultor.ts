// Tipos e pedidos do "Consultar IA" (supabase/functions/consultor-viagem).
import type { FlightOffer } from "@/components/OfferCard";

export interface PedidoConsultor {
  secao: "passagens" | "hoteis" | "cruzeiros"; flexivel?: boolean; ida?: string; volta?: string | null; de?: string; ate?: string; dias?: number | null;
  origem?: string; destino?: string; regiao?: string; cidade?: string; pais?: string | null; /** Endereço cadastrado: diz o estado e o país. */ endereco?: string | null; lat?: number | null; lon?: number | null;
  descricao?: string; pessoas: number; criancas?: number[]; alvo?: number | null; valor?: string | null;
}
/** País do link da Booking (…/hotel/br/…). */
export const paisDaBooking = (url: string | null | undefined) => url?.match(/booking\.com\/hotel\/([a-z]{2})\//i)?.[1].toUpperCase() ?? null;
type Fonte = { titulo: string; url: string };
export interface EventoIA { nome: string; inicio: string; fim: string; local: string | null; preco: string | null; url: string; site: string; tipo: string; infantil: boolean; confirmado: boolean }
/** Há cidades de mesmo nome: a pessoa escolhe o estado. */
export interface EscolherCidade { escolher: { cidade: string; opcoes: { estado: string; pais: string }[] } }
export interface Consulta {
  gerado_em: string; lugar: { nome: string; estado?: string | null; pais: string | null; codigo: string | null }; escolhido_pela_ia: boolean; periodo: { ida: string; volta: string; volta_estimada: boolean; flexivel: boolean };
  ia: { veredito: "sim" | "depende" | "nao"; resumo: string; porques: string[]; compra: string | null; clima: string | null; riscos: string | null; dicas: string[] } | null;
  preco: { janela?: { inicio: string; fim: string; dias: [number, number]; sobe: number | null; situacao: "antes" | "agora" | "passou"; faltam: number; alta: boolean; rota: boolean; fonte: Fonte } | null; agora: number | null; melhor: FlightOffer | null; companhias: { nome: string; preco: number }[]; meses: { mes: string; media: number; min: number }[]; outras: FlightOffer[];
    comparacao: { agora: number | null; faixa: [number, number] | null; nivel: "baixo" | "normal" | "alto" | null; historico: { data: string; preco: number }[]; media60: number | null; min60: number | null; anoPassado: { media: number; min: number; dias: number; mes: string } | null; alvo: "abaixo" | "dentro" | "acima" | null } } | null;
  valor: string | null; eventos: EventoIA[]; feriados: { data: string; nome: string }[]; costumes: { nome: string; quando: string; url: string; site: string }[]; paginas: { titulo: string; url: string; site: string }[];
  clima: { anos: string; max: number; min: number; recordeMax: number; recordeMin: number; chuvaDiasPct: number; chuvaMmDia: number; umidade: number | null; neveDiasPct: number; estacao: string; previsao: { dias: { data: string; max: number; min: number; chuvaPct: number | null }[] } | null } | null;
  riscos: { ativos: { tipo: string; texto: string; nivel: "verde" | "laranja" | "vermelho"; fonte: Fonte }[]; sazonais: { nome: string; texto: string; pico: boolean; fonte: Fonte }[]; consultadas: string[]; falhas: string[] };
  oportunidades: { destino: string; nome: string; pais: string | null; preco: number; ida: string; volta: string }[]; falhas: string[];
}
