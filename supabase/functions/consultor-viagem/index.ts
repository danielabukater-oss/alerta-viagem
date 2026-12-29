// "Consultar IA" (Daniel, 29/12/2026): análise da viagem de um alerta novo ou já criado, nas 3 seções.
// Fontes gratuitas trazem os dados (_shared/consultor.ts); a IA só analisa o que veio e tudo que ela diz é conferido.
// Precisa de login; 8 consultas por pessoa por dia; a mesma consulta em 12 h volta do banco, sem gastar nada.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_PUBLICA, CHAVE_SERVIDOR } from "../_shared/ambiente.ts";
import { accountLow, airportsFor, providerBlock } from "../check-flight-prices/serpReserve.ts";
import {
  buscarAlertas, buscarClima, buscarF1, buscarFeriados, chamarIA, compararPreco, conferirCostumes, conferirEventos, consultasEventos, dataOk, janelaDeCompra, juntarEventos, lerAnalise, lerPaginas,
  lugarDaCidade, lugarDoCodigo, nomeCompleto, semDescartados, numerosDe, pergunta, pesquisarGoogle, riscosSazonais, somaDias, type Lugar, type Pagina,
} from "../_shared/consultor.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const URL_SB = Deno.env.get("SUPABASE_URL")!;
const POR_DIA = 8;
const VERSAO = "v5";
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const IATA = /^[A-Z]{3}$/;
const texto = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
const numero = (v: unknown, a: number, b: number) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && n >= a && n <= b ? n : null; };
const ok = async <T>(p: Promise<T>, vazio: T, nome: string, falhas: string[]): Promise<T> => { try { return await p; } catch (e) { console.log(`${nome}:`, e instanceof Error ? e.message : e); falhas.push(nome); return vazio; } };

function ler(b: any, hoje: string) {
  const secao = ["passagens", "hoteis", "cruzeiros"].includes(b?.secao) ? b.secao as string : null;
  if (!secao) return "Pedido inválido.";
  const flex = b.flexivel === true, ini = flex ? b.de : b.ida, fim = flex ? b.ate : b.volta || null;
  if (!dataOk(ini) || (fim && !dataOk(fim)) || (fim && fim < ini)) return "Confira as datas.";
  if ((fim ?? ini) < hoje) return "Essas datas já passaram.";
  const p = {
    secao, flexivel: flex, ida: ini as string, volta: fim as string | null, dias: numero(b.dias, 1, 60),
    origem: IATA.test(b.origem ?? "") ? b.origem as string : null, destino: IATA.test(b.destino ?? "") ? b.destino as string : null, regiao: /^[A-Z_]{3,20}$/.test(b.regiao ?? "") ? b.regiao as string : null,
    cidade: texto(b.cidade, 80), pais: texto(b.pais, 60), endereco: texto(b.endereco, 200), lat: numero(b.lat, -90, 90), lon: numero(b.lon, -180, 180), descricao: texto(b.descricao, 200),
    pessoas: numero(b.pessoas, 1, 30) ?? 1, criancas: (Array.isArray(b.criancas) ? b.criancas : []).map(Number).filter((n: number) => n >= 0 && n <= 17).slice(0, 10) as number[],
    alvo: numero(b.alvo, 1, 1e7), valor: texto(b.valor, 160),
  };
  if (p.secao === "passagens" && !p.origem) return "Escolha a origem.";
  if (p.secao !== "passagens" && !p.cidade) return "Não sei a cidade desta viagem.";
  return p;
}
type Pedido = Exclude<ReturnType<typeof ler>, string>;
type Oferta = { destino: string; cidade: string | null; ida: string | null; volta: string | null; preco: number; cia: string | null; paradas: number | null; bruto: any };

/** Só os campos conhecidos da busca de preços (que vem do app ou da função check-flight-prices). */
function lerPrecos(r: any) {
  const limpa = (o: any): Oferta | null => {
    const preco = numero(o?.price, 1, 1e6), destino = String(o?.destination ?? "");
    if (!preco || !IATA.test(destino)) return null;
    const url = (u: unknown) => (typeof u === "string" && /^https:\/\//.test(u) ? u.slice(0, 1200) : null);
    const ida = dataOk(String(o.depart_at ?? "").slice(0, 10)) ? String(o.depart_at).slice(0, 10) : null, volta = dataOk(String(o.return_at ?? "").slice(0, 10)) ? String(o.return_at).slice(0, 10) : null;
    return { destino, cidade: texto(o.city, 60), ida, volta, preco, cia: texto(o.airline_name, 60), paradas: numero(o.transfers, 0, 9), bruto: {
      origin: texto(o.origin, 3), destination: destino, depart_at: ida, return_at: volta, price: preco, airline_name: texto(o.airline_name, 60), google_flights_url: url(o.google_flights_url), skyscanner_url: url(o.skyscanner_url),
      momondo_url: url(o.momondo_url), kayak_url: url(o.kayak_url), decolar_url: url(o.decolar_url), kiwi_url: url(o.kiwi_url), airline_site: url(o.airline_site) } };
  };
  const lista = (v: any, n: number) => (Array.isArray(v) ? v : []).slice(0, 20).map(limpa).filter((x): x is Oferta => !!x).slice(0, n);
  const validas = (Array.isArray(r?.offers) ? r.offers : []).filter((o: any) => !o?.one_way_fallback && !o?.near_date);
  return { ofertas: lista(validas, 5), outras: lista(r?.other_dates, 5),
    companhias: (Array.isArray(r?.by_airline) ? r.by_airline : []).filter((c: any) => !c?.one_way_fallback && numero(c?.price, 1, 1e6)).slice(0, 5).map((c: any) => ({ nome: texto(c.name, 60) ?? "Companhia", preco: Number(c.price) })),
    meses: (Array.isArray(r?.month_stats) ? r.month_stats : []).filter((m: any) => /^\d{4}-\d{2}$/.test(m?.month) && numero(m.avg, 1, 1e6)).slice(0, 4).map((m: any) => ({ mes: m.month as string, media: Math.round(m.avg), min: Math.round(Number(m.min) || m.avg) })) };
}

const reservar = async (db: any, fonte: string) => { const { data, error } = await db.rpc("fonte_voo_reserve", { p_fonte: fonte }); return !error && data?.allowed === true; };
/** Guardado comum a todos (sem dado pessoal): resultado de busca pública. */
async function guardado<T>(db: any, chave: string, horas: number, fazer: () => Promise<T | null>): Promise<T | null> {
  const { data } = await db.from("consultas_ia").select("dados").is("user_id", null).eq("chave", chave).gte("criado_em", new Date(Date.now() - horas * 36e5).toISOString()).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (data?.dados) return data.dados as T;
  const r = await fazer();
  if (r) await db.from("consultas_ia").insert({ chave, dados: r });
  return r;
}
/** Faixa normal de preço e 60 dias de histórico do Google Voos (SerpApi, dentro da cota comum). */
async function faixaDoGoogle(db: any, origem: string, destino: string, ida: string, volta: string | null): Promise<any> {
  const key = Deno.env.get("SERPAPI_KEY");
  if (!key || (Date.parse(ida) - Date.now()) / 864e5 > 330) return null;
  return await guardado(db, `faixa|${origem}|${destino}|${ida}|${volta ?? ""}`, 24, async () => {
    const vaga = async (acao: string, motivo?: string) => { const { data, error } = await db.rpc("serpapi_reserve", { p_action: acao, p_alert_id: null, p_daily_alert: false, p_reason: motivo ?? null }); return error ? null : data; };
    const conta = await vaga("account");
    if (!conta?.allowed) return null;
    if (conta.check_account) {
      const r = await fetch(`https://serpapi.com/account.json?${new URLSearchParams({ api_key: key })}`, { signal: AbortSignal.timeout(10000) }), c = await r.json();
      if (!r.ok) return null;
      if (accountLow(c)) { await vaga("block", "monthly_limit"); return null; }
      if (!(await vaga("account_ok"))?.allowed) return null;
    }
    if (!(await vaga("search"))?.allowed) return null;
    const r = await fetch(`https://serpapi.com/search.json?${new URLSearchParams({ engine: "google_flights", departure_id: airportsFor(origem), arrival_id: airportsFor(destino), outbound_date: ida, ...(volta ? { return_date: volta, type: "1" } : { type: "2" }), currency: "BRL", hl: "pt-br", gl: "br", api_key: key })}`, { signal: AbortSignal.timeout(25000) });
    const j = await r.json().catch(() => null), b = providerBlock(r.status, j?.error);
    if (b) { await vaga("block", b); return null; }
    const p = j?.price_insights;
    return p ? { lowest_price: p.lowest_price, typical_price_range: p.typical_price_range, price_history: p.price_history } : null;
  });
}
/** Destinos mais baratos saindo da origem no mês (preços reais que outras pessoas acharam há pouco). */
async function destinosBaratos(origem: string, mes: string, dias: number): Promise<{ destino: string; preco: number; ida: string; volta: string }[]> {
  const tp = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  if (!tp) return [];
  const r = await fetch(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${new URLSearchParams({ origin: origem, departure_at: mes, return_at: mes, unique: "true", sorting: "price", currency: "brl", limit: "60", token: tp })}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const l = ((await r.json())?.data ?? []) as any[];
  return l.map((o) => ({ destino: String(o.destination ?? ""), preco: Number(o.price), ida: String(o.departure_at ?? "").slice(0, 10), volta: String(o.return_at ?? "").slice(0, 10) }))
    .filter((o) => IATA.test(o.destino) && o.preco > 0 && dataOk(o.ida) && dataOk(o.volta) && o.ida >= hojeSP() && Math.abs((Date.parse(o.volta) - Date.parse(o.ida)) / 864e5 - dias) <= Math.max(4, dias * 0.6));
}

async function analisar(db: any, p: Pedido, precosDoApp: any, inicio: number) {
  const falhas: string[] = [], hoje = hojeSP(), voo = p.secao === "passagens";
  // 1) Preços de passagem (os que já estão na tela, ou uma busca igual à do botão "Ver preços agora").
  let precos = lerPrecos(precosDoApp);
  if (voo && (p.destino || p.regiao) && !precos.ofertas.length && !precos.outras.length) {
    const corpo = { preview: { origin: p.origem, destination: p.regiao ?? p.destino, destination_type: p.regiao ? "region" : "airport", search_mode: p.flexivel ? "flexible" : "exact", departure_date: p.ida, return_date: p.flexivel ? null : p.volta,
      depart_from: p.flexivel ? p.ida : null, depart_to: p.flexivel ? p.volta ?? p.ida : null, trip_days: p.flexivel ? p.dias : null, trip_days_flex: 2, max_stops: "any" } };
    precos = lerPrecos(await ok(fetch(`${URL_SB}/functions/v1/check-flight-prices`, { method: "POST", headers: { "Content-Type": "application/json", apikey: CHAVE_PUBLICA, Authorization: `Bearer ${CHAVE_PUBLICA}` }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(50000) }).then((r) => r.json()), null, "preços", falhas));
  }
  const dias = p.dias ?? (!p.flexivel && p.volta ? Math.max(1, Math.round((Date.parse(p.volta) - Date.parse(p.ida)) / 864e5)) : 7);
  const baratos = voo ? await ok(destinosBaratos(p.origem!, p.ida.slice(0, 7), dias), [], "outros destinos", falhas) : [];
  // 2) Qual destino e quais datas analisar: os pedidos; com região ou "qualquer destino", o mais barato encontrado.
  const melhor = [...precos.ofertas].sort((a, b) => a.preco - b.preco)[0] ?? null;
  const codigo = p.destino ?? melhor?.destino ?? (p.regiao ? null : baratos[0]?.destino) ?? null;
  const barato = !p.destino && !p.regiao && !melhor ? baratos[0] ?? null : null;
  const ida = p.flexivel ? melhor?.ida ?? barato?.ida ?? p.ida : p.ida;
  const voltaReal = p.flexivel ? melhor?.volta ?? barato?.volta ?? null : p.volta;
  const volta = voltaReal && voltaReal >= ida ? voltaReal : somaDias(ida, dias);
  let lugar: Lugar | null = null;
  if (voo) { if (codigo) lugar = await ok(lugarDoCodigo(codigo), null, "lugar", falhas); }
  else {
    const r = await ok(lugarDaCidade(p.cidade!, { pais: p.pais, endereco: p.endereco, ponto: p.lat != null && p.lon != null ? { lat: p.lat, lon: p.lon } : null }), null, "lugar", falhas);
    if (r?.duvida.length && p.secao === "hoteis") return { escolher: { cidade: p.cidade, opcoes: r.duvida } };
    lugar = r?.lugar ?? null;
  }
  if (!lugar) return { erro: voo && !codigo ? "Não achei nenhum destino com preço nesse período. Escolha uma cidade ou outras datas." : "Não consegui localizar o destino. Tente de novo." };
  const l = lugar;

  // 3) Tudo que não depende um do outro, ao mesmo tempo.
  const chaveBD = Deno.env.get("BRIGHTDATA_API_KEY"), mes = ida.slice(0, 7);
  const mesPassado = `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}`;
  const [clima, alertas, f1, feriados, agenda, faixa, passado, outrosNomes, saida, feriadosBR] = await Promise.all([
    ok(buscarClima(l, ida, volta, hoje), null, "clima", falhas),
    ok(buscarAlertas(l), { ativos: [], consultadas: [], falhas: ["alertas"] }, "alertas", falhas),
    ok(buscarF1(l, ida, volta), [], "Fórmula 1", falhas),
    ok(buscarFeriados(l, ida, volta), [], "feriados", falhas),
    ok((async () => {
      const achados = chaveBD ? await guardado(db, `agenda|${l.iso}|${nomeCompleto(l)}|${mes}`, 72, async () => {
        const r = await Promise.all(consultasEventos(l, ida).map(async (q) => (await reservar(db, "brightdata_ia")) ? await pesquisarGoogle(q, { brightdata: chaveBD, zona: Deno.env.get("BRIGHTDATA_ZONE") }).catch(() => []) : []));
        // Intercala as buscas para ler páginas de todas.
        const junto = Array.from({ length: 9 }, (_, i) => r.map((x) => x[i]).filter(Boolean)).flat();
        return junto.length ? junto : null;
      }) : null;
      if (!achados) { falhas.push("agenda de eventos"); return { paginas: [] as Pagina[], eventos: [] }; }
      return await lerPaginas(achados, ida, volta);
    })(), { paginas: [] as Pagina[], eventos: [] }, "agenda de eventos", falhas),
    voo && codigo ? ok(faixaDoGoogle(db, p.origem!, codigo, ida, voltaReal), null, "faixa de preço", falhas) : null,
    voo && codigo ? ok((async () => (await db.from("route_price_stats").select("avg_price,min_price,samples,sample_date").eq("origin", p.origem).eq("destination", codigo).eq("month", mesPassado)).data ?? [])(), [], "ano passado", falhas) : [],
    Promise.all(baratos.filter((b) => b.destino !== codigo).slice(0, 5).map(async (b) => { const x = await lugarDoCodigo(b.destino).catch(() => null); return x ? { ...b, nome: x.nome, pais: x.pais } : null; })),
    voo ? lugarDoCodigo(p.origem!).catch(() => null) : null,
    voo ? buscarFeriados({ ...l, iso: "BR" }, somaDias(ida, -4), somaDias(ida, 4)).catch(() => []) : [],
  ]);
  const janela = voo && codigo ? janelaDeCompra(codigo, saida?.iso ?? null, l.iso, ida, hoje, feriadosBR) : null;
  const sazonais = riscosSazonais(l, ida, volta);
  const agora = melhor && melhor.destino === codigo ? melhor.preco : barato?.preco ?? null;
  const comparacao = voo ? compararPreco(agora, faixa, passado as any[], p.alvo, mesPassado) : null;
  let eventos = juntarEventos([...f1, ...agenda.eventos]);
  const oportunidades = outrosNomes.filter((x): x is NonNullable<typeof x> => !!x);

  // 4) A IA analisa só o que veio. Se ela não responder, os dados aparecem do mesmo jeito.
  const dados = { destino: l, periodo: { ida, volta, voltaEstimada: !voltaReal }, comparacao: comparacao && { ...comparacao, historico: undefined }, melhor_periodo_para_comprar: janela && { de: janela.inicio, ate: janela.fim, hoje, situacao: { antes: "ainda não começou", agora: "é agora", passou: "já passou" }[janela.situacao], alta_temporada: janela.alta }, passagem: agora, companhias: precos.companhias, medias_por_mes: precos.meses, outras_datas: precos.outras.map((o) => ({ ida: o.ida, volta: o.volta, preco: o.preco })),
    outros_destinos: oportunidades.map((o) => ({ nome: o.nome, preco: o.preco })), valor_informado: p.valor, clima: clima && { historico: { ...clima, previsao: undefined }, previsao: clima.previsao }, riscos: { ativos_hoje: alertas.ativos, sazonais }, feriados, eventos: eventos.slice(0, 15).map((e) => ({ nome: e.nome, inicio: e.inicio, fim: e.fim, local: e.local, preco: e.preco })) };
  const pedidoIA = { secao: p.secao, origem: p.origem, destino: `${nomeCompleto(l)}${l.pais ? `, ${l.pais}` : ""}`, detalhe: p.descricao, ida, volta, pessoas: p.pessoas, idades_criancas: p.criancas, preco_alvo_por_pessoa: voo ? p.alvo : null };
  let ia = null, costumes: ReturnType<typeof conferirCostumes> = [];
  const chaveIA = Deno.env.get("GEMINI_API_KEY"), resta = 138000 - (Date.now() - inicio);
  if (chaveIA && resta > 8000 && await reservar(db, "gemini_ia")) {
    const r = await chamarIA(pergunta({ pedido: pedidoIA, dados, paginas: agenda.paginas }), chaveIA, fetch, (t) => console.log("ia:", t), Math.min(resta, 60000));
    ia = lerAnalise(r, numerosDe([dados, pedidoIA]).concat(agora ? [agora * p.pessoas] : []));
    if (r) {
      eventos = juntarEventos([...eventos, ...conferirEventos(r.eventos, agenda.paginas, ida, volta)]);
      costumes = conferirCostumes(r.costumes, agenda.paginas, ida, volta, eventos);
      if (ia) ia = semDescartados(ia, r.eventos, eventos.filter((e) => e.confirmado));
    }
  }
  if (!ia) falhas.push("análise da IA");
  const nota = (e: { url: string; tipo: string; nome: string }) => (e.nome.startsWith("Fórmula 1") ? 0 : /eventbrite/.test(e.url) ? 3 : e.tipo !== "evento" ? 1 : 2);
  // Aulas e encontros pequenos da Eventbrite: no máximo 4, para não esconder os eventos grandes.
  let pequenos = 0;
  eventos = eventos.sort((a, b) => nota(a) - nota(b) || a.inicio.localeCompare(b.inicio)).filter((e) => nota(e) < 3 || ++pequenos <= 4).slice(0, 14).sort((a, b) => a.inicio.localeCompare(b.inicio));
  return {
    gerado_em: new Date().toISOString(), lugar: { nome: l.nome, estado: l.estado ?? null, pais: l.pais, codigo }, escolhido_pela_ia: voo && !p.destino, periodo: { ida, volta, volta_estimada: !voltaReal, flexivel: p.flexivel },
    ia, preco: voo ? { agora, comparacao, janela, melhor: melhor?.bruto ?? null, companhias: precos.companhias, meses: precos.meses, outras: precos.outras.map((o) => o.bruto) } : null, valor: p.valor,
    eventos, feriados, costumes,
    paginas: agenda.paginas.slice(0, 6).map((x) => ({ titulo: x.titulo, url: x.url, site: x.site })), clima, riscos: { ativos: alertas.ativos, sazonais, consultadas: alertas.consultadas, falhas: alertas.falhas }, oportunidades, falhas: [...new Set(falhas)],
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const inicio = Date.now();
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await createClient(URL_SB, CHAVE_PUBLICA).auth.getUser(token) : { data: null };
    if (!u?.user) return json({ error: "Entre na sua conta para consultar a IA." }, 401);
    const bruto = await req.text();
    if (bruto.length > 200000) return json({ error: "Pedido grande demais." }, 413);
    let corpo: any; try { corpo = JSON.parse(bruto); } catch { return json({ error: "Pedido inválido." }, 400); }
    const p = ler(corpo?.pedido, hojeSP());
    if (typeof p === "string") return json({ error: p }, 400);
    const db = createClient(URL_SB, CHAVE_SERVIDOR), uid = u.user.id;
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(VERSAO + JSON.stringify(p))))].map((x) => x.toString(16).padStart(2, "0")).join("");
    if (corpo.atualizar !== true) {
      const { data: ja } = await db.from("consultas_ia").select("dados").eq("user_id", uid).eq("chave", hash).not("dados", "is", null).gte("criado_em", new Date(Date.now() - 12 * 36e5).toISOString()).order("criado_em", { ascending: false }).limit(1).maybeSingle();
      if (ja?.dados) return json(ja.dados);
    }
    const { count, error: eConta } = await db.from("consultas_ia").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("criado_em", new Date(Date.now() - 864e5).toISOString());
    if (eConta) return json({ error: "Consulta indisponível agora. Tente mais tarde." }, 503);
    if ((count ?? 0) >= POR_DIA) return json({ error: `Limite de ${POR_DIA} consultas por dia atingido. Tente amanhã.` }, 429);
    const { data: linha, error: eIns } = await db.from("consultas_ia").insert({ user_id: uid, chave: hash }).select("id").single();
    if (eIns) return json({ error: "Consulta indisponível agora. Tente mais tarde." }, 503);
    const r = await analisar(db, p, corpo.precos, inicio);
    if ("erro" in r) return json({ error: r.erro }, 422);
    // Só faltou saber o estado: não gasta a consulta do dia.
    if ("escolher" in r) { await db.from("consultas_ia").delete().eq("id", linha.id); return json(r); }
    // Sem a análise da IA não guarda: a próxima tentativa refaz (as buscas públicas continuam guardadas).
    if (r.ia) await db.from("consultas_ia").update({ dados: r }).eq("id", linha.id);
    void db.from("consultas_ia").delete().lt("criado_em", new Date(Date.now() - 14 * 864e5).toISOString()).then(() => {});
    return json(r);
  } catch (e) {
    console.error("consultor:", e instanceof Error ? e.message : e);
    return json({ error: "Não consegui concluir a consulta agora. Tente de novo." }, 500);
  }
});
