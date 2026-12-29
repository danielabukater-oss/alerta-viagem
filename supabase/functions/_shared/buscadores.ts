// Buscadores de preço (Daniel, 29/12/2026): lista única para ligar/desligar e checar na /gerencia. Módulo puro.
export type Secao = "voos" | "hoteis" | "cruzeiros";
export interface Buscador { id: string; nome: string; secao: Secao; papel: string; uso?: string; semEle: string }
export const BUSCADORES: Buscador[] = [
  { id: "travelpayouts", nome: "Travelpayouts", secao: "voos", papel: "Principal", semEle: "O app passa a depender das reservas, que têm cota pequena." },
  { id: "serpapi", nome: "Google Voos (SerpApi)", secao: "voos", papel: "1ª reserva", uso: "serpapi", semEle: "Rotas raras ficam com as outras reservas. O cadastro de hotel continua usando a SerpApi." },
  { id: "kiwi", nome: "Kiwi.com", secao: "voos", papel: "2ª reserva", uso: "kiwi", semEle: "Some a única fonte que procura no período flexível inteiro." },
  { id: "hasdata", nome: "Google Voos (HasData)", secao: "voos", papel: "3ª reserva", uso: "hasdata", semEle: "Uma reserva a menos." },
  { id: "apify", nome: "Apify", secao: "voos", papel: "4ª reserva (lenta)", uso: "apify", semEle: "Uma reserva a menos, só na verificação automática." },
  { id: "scrapedo", nome: "Scrape.do", secao: "voos", papel: "5ª reserva (lenta)", uso: "scrapedo", semEle: "Uma reserva a menos, só na verificação automática." },
  { id: "xotelo", nome: "Xotelo", secao: "hoteis", papel: "Principal", semEle: "Tudo passa para o Google Hotéis e a cota do dia acaba mais cedo." },
  { id: "brightdata_hotel", nome: "Google Hotéis (Bright Data)", secao: "hoteis", papel: "1ª reserva", uso: "brightdata_hotel", semEle: "Hotéis com crianças quase sempre ficam sem preço." },
  { id: "hasdata_hotel", nome: "Google Hotéis (HasData)", secao: "hoteis", papel: "2ª reserva", uso: "hasdata_hotel", semEle: "Uma reserva a menos (são só 10 buscas por mês)." },
  { id: "melhoresdestinos", nome: "Melhores Destinos", secao: "cruzeiros", papel: "Preços em reais", semEle: "Somem os preços novos em reais." },
  { id: "cruisepricecheck", nome: "Cruise Price Check", secao: "cruzeiros", papel: "Maior cobertura (US$)", semEle: "A maioria das saídas para de receber preço novo." },
  { id: "apify_cruzeiro", nome: "Site da Costa (Apify)", secao: "cruzeiros", papel: "Costa (€)", uso: "apify_cruzeiro", semEle: "Costa fica só com as outras fontes." },
  { id: "gemini", nome: "Leitura por IA (Gemini)", secao: "cruzeiros", papel: "Só o que sobrar, 1x por semana", semEle: "O que as outras fontes não cobrem fica com o preço antigo. A Consultar IA continua." },
];

/** Ids desligados na Gerência. Sem resposta do banco, todos ligados: a chave é uma escolha, não uma proteção de cota. */
// deno-lint-ignore no-explicit-any
export async function lerDesligados(db: any): Promise<Set<string>> {
  try {
    const { data } = await db.from("app_settings").select("value").eq("key", "buscadores").maybeSingle();
    return new Set(Array.isArray(data?.value?.desligados) ? data.value.desligados.map(String) : []);
  } catch { return new Set(); }
}

export type Situacao = "ok" | "robo" | "sem_resposta" | "quebrado";
/** 404/410 e erro do servidor = quebrado; 401/403/429 e parecidos = o site recusa robô, mas abre para pessoas. */
export function situacaoLink(status: number | null): Situacao {
  if (status == null) return "sem_resposta";
  if (status < 400) return "ok";
  return status === 404 || status === 410 || status >= 500 ? "quebrado" : "robo";
}
