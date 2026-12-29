// Todo dia: preços por fontes gratuitas sem IA (fontes.ts). Uma vez por semana, para o que sobrar, a parte com IA abaixo.
// Atualização semanal dos PREÇOS de cruzeiros pelo próprio site, com IA de uso pequeno e limitado
// (pedido do Daniel, 06/12/2026): Gemini grátis (chave própria GEMINI_API_KEY); se falhar ou passar do limite,
// nenhuma IA: o site segue só com os dados que já tem.
//
// Como funciona: junta as saídas futuras por página de preço (a fonte do último preço ou a fonte da saída),
// escolhe poucas páginas (primeiro as que têm alerta), baixa a página (respeitando robots.txt), pede à IA os
// preços "a partir de" das saídas listadas e SÓ grava o preço se o número e o navio aparecem no texto da página.
// Uma chamada de IA por página. Contador e limites em public.app_settings (key 'ia_cruzeiros').
//
// Chamadas: POST {} pelo pg_cron semanal (pula se já rodou há menos de 6 dias); POST {"forcar": true} com o
// token de um admin (página /gerencia) roda na hora. Depois, o cron diário check-cruise-alerts compara com os alvos.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_PUBLICA, CHAVE_SERVIDOR, SITE } from "../_shared/ambiente.ts";
import { lerDesligados } from "../_shared/buscadores.ts";
import {
  configDoMes, escolherPaginas, escolherProvedor, lerResposta, montarPergunta, robotsPermite, textoDeHtml,
  type ConfigIa, type PaginaCandidata, type Provedor, type SaidaRef,
} from "./logica.ts";
import { escolherNovos, lerCosta, lerCPC, lerTabelasMD, PAGINAS_MD, SEM_IA, type Achado, type SaidaBase, type Ultimo } from "./fontes.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UA = `AlertaViagemBot/1.0 (+${SITE})`;
const CHAVE = "ia_cruzeiros";
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

async function lerConfig(db: SupabaseClient): Promise<ConfigIa> {
  const { data } = await db.from("app_settings").select("value").eq("key", CHAVE).maybeSingle();
  return configDoMes(data?.value as Partial<ConfigIa> | null, hojeSP().slice(0, 7));
}
async function gravarConfig(db: SupabaseClient, c: ConfigIa) {
  await db.from("app_settings").upsert({ key: CHAVE, value: c, updated_at: new Date().toISOString() }, { onConflict: "key" });
}

const robotsCache = new Map<string, string>();
async function baixarPagina(url: string): Promise<string> {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let txt = "";
    try {
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
      if (r.ok) txt = (await r.text()).slice(0, 200_000);
    } catch { /* sem robots = permitido */ }
    robotsCache.set(u.origin, txt);
  }
  if (!robotsPermite(robotsCache.get(u.origin)!, u.pathname + u.search)) throw new Error("robots.txt não permite");
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR,en;q=0.8" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`a página respondeu ${r.status}`);
  return (await r.text()).slice(0, 2_000_000);
}

class Bloqueio extends Error {}

async function perguntar(c: ConfigIa, pergunta: string): Promise<string> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.modelo_gemini)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": Deno.env.get("GEMINI_API_KEY")! },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: pergunta }] }], generationConfig: { temperature: 0, responseMimeType: "application/json" } }),
    signal: AbortSignal.timeout(45000),
  });
  const t = await r.text();
  if (r.status === 429 || r.status === 403 || r.status === 401 || r.status === 404) throw new Bloqueio(`Gemini ${r.status}: ${t.slice(0, 160)}`);
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const j = JSON.parse(t);
  return (j?.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? "").join("");
}

function rotuloFonte(url: string): string {
  const h = new URL(url).hostname.replace(/^www\./, "");
  if (/cruisemapper|cruisetimetables/.test(h)) return "CruiseMapper/cruisetimetables";
  if (/melhoresdestinos/.test(h)) return "Melhores Destinos";
  if (/vacationstogo/.test(h)) return "Vacations To Go";
  return h;
}

/** Lê a tabela inteira em páginas (o Supabase devolve no máximo 1000 linhas por consulta). */
// deno-lint-ignore no-explicit-any
async function lerTudo(pagina: (de: number, ate: number) => any): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const out: any[] = [];
  for (let de = 0; de < 20000; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

async function fontesGratuitas(db: SupabaseClient) {
  const agora = Date.now(), hoje = hojeSP(), erros: string[] = [], desligados = await lerDesligados(db);
  const base = await lerTudo((de, ate) => db.from("cruise_sailings").select("id, ship, embark_date, nights, kind").gte("embark_date", hoje).neq("kind", "escala").order("id").range(de, ate)) as (SaidaBase & { kind: string })[];
  const ultimo = new Map<string, Ultimo>();
  for (const p of await lerTudo((de, ate) => db.from("cruise_prices").select("sailing_id, price, currency, source, observed_at").not("sailing_id", "is", null).order("observed_at", { ascending: false }).order("id").range(de, ate)))
    if (!ultimo.has(p.sailing_id)) ultimo.set(p.sailing_id, { ...p, price: Number(p.price) });
  const { data: al } = await db.from("cruise_alerts").select("sailing_id, best_sailing_id").eq("status", "ativo");
  const comAlerta = new Set((al ?? []).flatMap((a) => [a.sailing_id, a.best_sailing_id]).filter(Boolean) as string[]);
  const achados: Achado[] = [];

  // 1) Melhores Destinos: tabelas em reais.
  for (const pg of desligados.has("melhoresdestinos") ? [] : PAGINAS_MD) {
    try { achados.push(...lerTabelasMD(await baixarPagina(pg.url), pg.url, pg.navio, agora)); } catch (e) { erros.push(`${pg.url}: ${(e as Error).message}`); }
  }

  // 2) Cruise Price Check: América do Sul e, para o resto, os navios que têm alerta. Sem chave; mostrar com link para a página da saída.
  const cpc = async (q: Record<string, string>, maxPg: number) => {
    for (let page = 1, total = 1; page <= Math.min(total, maxPg); page++) {
      const r = await fetch(`https://cruisepricecheck.com/api/v1/cruises?${new URLSearchParams({ currency: "USD", limit: "25", ...q, page: String(page) })}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
      if (!r.ok) throw new Error(`Cruise Price Check respondeu ${r.status}`);
      const l = lerCPC(await r.json()); total = l.paginas; achados.push(...l.achados);
    }
  };
  if (!desligados.has("cruisepricecheck")) try {
    await cpc({ region: "south-america" }, 15);
    const cobertas = escolherNovos(achados, base, ultimo, agora).cobertas;
    const navios = [...new Set(base.filter((s) => comAlerta.has(s.id) && !cobertas.has(s.id)).map((s) => s.ship))].slice(0, 6);
    for (const ship of navios) try { await cpc({ ship }, 3); } catch { /* companhia que esta fonte não cobre */ }
  } catch (e) { erros.push((e as Error).message); }

  // 3) Site da Costa pela Apify (crédito grátis): uma leitura por semana traz a América do Sul inteira.
  // Os itens são lidos da última execução (de graça), que só é refeita depois de 6 dias.
  const token = Deno.env.get("APIFY_TOKEN");
  let lidosCosta = 0;
  if (token && !desligados.has("apify_cruzeiro") && base.some((s) => /^costa /i.test(s.ship))) try {
    const ator = "https://api.apify.com/v2/acts/sercul~costa-cruises/runs", cab = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
    const ultima = async () => { const r = await fetch(`${ator}/last?status=SUCCEEDED`, { headers: cab, signal: AbortSignal.timeout(15000) }); return r.ok ? (await r.json()).data : null; };
    let ex = await ultima();
    if (!ex || agora - Date.parse(ex.startedAt) > 6 * 864e5) {
      const { data: vaga, error } = await db.rpc("fonte_voo_reserve", { p_fonte: "apify_cruzeiro" });
      if (!error && vaga?.allowed) {
        const r = await fetch(`${ator}?waitForFinish=50&timeout=60&maxItems=120&maxTotalChargeUsd=0.25`, { method: "POST", signal: AbortSignal.timeout(60000), headers: cab, body: JSON.stringify({ region: "it_IT", destinations: ["SA"], maxRows: 120 }) });
        if (!r.ok) throw new Error(`Costa (Apify) respondeu ${r.status}`);
        ex = (await r.json()).data;
        if (ex?.status !== "SUCCEEDED") throw new Error(`Costa (Apify): ${ex?.status}`);
      }
    }
    if (ex) {
      // A Apify às vezes devolve 502 aqui: pede só os campos usados e tenta até 3 vezes.
      const pega = () => fetch(`https://api.apify.com/v2/datasets/${ex.defaultDatasetId}/items?fields=shipName,departureDate,arrivalDate,price`, { headers: cab, signal: AbortSignal.timeout(12000) });
      let r = await pega();
      for (let i = 0; i < 2 && r.status >= 500; i++) { await new Promise((ok) => setTimeout(ok, 2000)); r = await pega(); }
      if (!r.ok) throw new Error(`Costa (Apify, itens) respondeu ${r.status}`);
      const l = lerCosta(await r.json(), Date.parse(ex.startedAt)); // a data do preço é a da leitura
      lidosCosta = l.length; achados.push(...l);
    }
  } catch (e) { erros.push((e as Error).message); }

  const { novos, cobertas } = escolherNovos(achados, base, ultimo, agora);
  if (novos.length) { const { error } = await db.from("cruise_prices").insert(novos); if (error) throw new Error(error.message); }
  const porFonte: Record<string, number> = {};
  for (const n of novos) porFonte[n.source] = (porFonte[n.source] ?? 0) + 1;
  const r = { quando: new Date().toISOString(), saidas: base.length, com_fonte: cobertas.size, precos_novos: novos.length, lidos_costa: lidosCosta, por_fonte: porFonte, erros: erros.slice(0, 5) };
  console.log("Fontes de cruzeiros:", JSON.stringify(r));
  return r;
}

async function rodar(db: SupabaseClient, forcar: boolean) {
  let fontes: Record<string, unknown>;
  try { fontes = await fontesGratuitas(db); } catch (e) { fontes = { erro: (e as Error).message }; console.error("Fontes de cruzeiros:", (e as Error).message); }
  await db.from("app_settings").upsert({ key: "fontes_cruzeiros", value: fontes, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return { fontes, ...await rodarIa(db, forcar) };
}

async function rodarIa(db: SupabaseClient, forcar: boolean) {
  const inicio = Date.now();
  let c = await lerConfig(db);
  if (!forcar && c.ultima && Date.now() - Date.parse(c.ultima) < 6 * 864e5) return { pulado: "já rodou nesta semana", ultima: c.ultima };
  const chaves = { gemini: !!Deno.env.get("GEMINI_API_KEY") && !(await lerDesligados(db)).has("gemini") };

  const hoje = hojeSP();
  const ate = new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10);
  const { data: saidas, error } = await db.from("cruise_sailings").select("id, ship, embark_port, embark_date, nights, source_url, kind")
    .gte("embark_date", hoje).lte("embark_date", ate).neq("kind", "escala").limit(2000);
  if (error) throw new Error(error.message);
  const ids = (saidas ?? []).map((s) => s.id);
  const { data: precos } = ids.length
    ? await db.from("cruise_prices").select("sailing_id, price, currency, source, source_url, observed_at").in("sailing_id", ids).order("observed_at", { ascending: false }).limit(10000)
    : { data: [] as { sailing_id: string; price: number; currency: string; source: string; source_url: string | null; observed_at: string }[] };
  const ultimo = new Map<string, { price: number; currency: string; source: string; source_url: string | null; observed_at: string }>();
  for (const p of precos ?? []) if (p.sailing_id && !ultimo.has(p.sailing_id)) ultimo.set(p.sailing_id, p);
  const { data: alertas } = await db.from("cruise_alerts").select("sailing_id, best_sailing_id").eq("status", "ativo");
  const comAlerta = new Set((alertas ?? []).flatMap((a) => [a.sailing_id, a.best_sailing_id]).filter(Boolean) as string[]);

  const porPagina = new Map<string, PaginaCandidata>();
  for (const s of saidas ?? []) {
    const u = ultimo.get(s.id);
    const pronta = !!u && SEM_IA.includes(u.source);
    if (pronta && Date.now() - Date.parse(u.observed_at) < 8 * 864e5) continue; // já tem preço recente sem IA
    const url = ((pronta ? null : u?.source_url) || s.source_url || "").trim();
    if (!url) continue;
    const pg = porPagina.get(url) ?? { url, saidas: [] as SaidaRef[], temAlerta: false, ultimoPreco: null as string | null };
    if (pg.saidas.length < 60) pg.saidas.push({ id: s.id, ship: s.ship, embark_port: s.embark_port, embark_date: s.embark_date, nights: s.nights });
    pg.temAlerta ||= comAlerta.has(s.id);
    const obs = u?.observed_at ?? "";
    if (!pg.ultimoPreco || obs < pg.ultimoPreco) pg.ultimoPreco = obs;
    porPagina.set(url, pg);
  }

  const escolhidas = escolherPaginas([...porPagina.values()], c.max_paginas);
  const bloqueados = new Set<Provedor>();
  const r = { paginas: 0, chamadas: { gemini: 0 }, precos_novos: 0, iguais: 0, descartados: 0, erros: [] as string[], sem_ia: false };
  const novos: Record<string, unknown>[] = [];

  for (const pg of escolhidas) {
    if (Date.now() - inicio > 40_000) { r.erros.push("tempo esgotado: resto fica para a próxima semana"); break; }
    let texto: string;
    try { texto = textoDeHtml(await baixarPagina(pg.url)); } catch (e) { r.erros.push(`${pg.url}: ${(e as Error).message}`); continue; }
    if (texto.length < 200) { r.erros.push(`${pg.url}: página sem texto`); continue; }
    const pergunta = montarPergunta(pg.url, pg.saidas, texto);
    let resposta: string | null = null;
    for (let tentativa = 0; tentativa < 2 && resposta === null; tentativa++) {
      const p = escolherProvedor(c, chaves, bloqueados);
      if (!p) break;
      c = { ...c, [p]: c[p] + 1 };          // conta a chamada antes de fazer (limite nunca estoura)
      r.chamadas[p]++;
      await gravarConfig(db, c);
      try { resposta = await perguntar(c, pergunta); }
      catch (e) {
        r.erros.push((e as Error).message);
        if (e instanceof Bloqueio) bloqueados.add(p); else break;
      }
    }
    if (resposta === null) {
      if (!escolherProvedor(c, chaves, bloqueados)) { r.sem_ia = true; break; }
      continue;
    }
    r.paginas++;
    const { aceitos, descartados } = lerResposta(resposta, pg.saidas, texto);
    r.descartados += descartados;
    for (const a of aceitos) {
      const u = ultimo.get(a.sailing_id);
      if (u && Number(u.price) === a.price && u.currency === a.currency) { r.iguais++; continue; }
      novos.push({ sailing_id: a.sailing_id, price: a.price, currency: a.currency, source: rotuloFonte(pg.url), source_url: pg.url, observed_at: new Date().toISOString() });
    }
  }
  if (novos.length) {
    const { error: e2 } = await db.from("cruise_prices").insert(novos);
    if (e2) r.erros.push(`gravar preços: ${e2.message}`); else r.precos_novos = novos.length;
  }
  if (!escolhidas.length) r.erros.push("nenhuma página de preço para conferir");
  if (!chaves.gemini) r.sem_ia = true;
  const resumo = r.sem_ia && r.paginas === 0
    ? "sem IA disponível (sem chave ou limite do mês atingido): o site segue com os preços que já tem"
    : `${r.paginas} página(s) lida(s), ${r.precos_novos} preço(s) novo(s), ${r.iguais} igual(is), ${r.descartados} descartado(s) por não conferir com a página`;
  c = { ...c, ultima: new Date().toISOString(), resumo: `${resumo}${r.erros.length ? ` · ${r.erros.length} aviso(s)` : ""}` };
  await gravarConfig(db, c);
  console.log("IA cruzeiros:", JSON.stringify(r));
  return { ...r, resumo, uso: { gemini: `${c.gemini}/${c.limite_gemini}` } };
}

// Rotina automática (pg_cron) protegida (17/12/2026): o modo "rodar todos" só aceita chamadas que tragam o
// cabeçalho x-cron-secret igual ao guardado em public.segredos_internos (chave 'cron', só o banco lê).
// Antes qualquer pessoa com a chave pública do site podia disparar a rodada inteira (gasta cotas das
// APIs). Sem o segredo no banco, recusa.
// deno-lint-ignore no-explicit-any
async function cronAutorizado(req: Request, admin: any): Promise<boolean> {
  try {
    const { data, error } = await admin.from("segredos_internos").select("valor").eq("chave", "cron").maybeSingle();
    if (error || !data?.valor) return false;
    return (req.headers.get("x-cron-secret") ?? "") === data.valor;
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const db = createClient(url, CHAVE_SERVIDOR);
    const body = await req.json().catch(() => ({}));
    let forcar = false;
    if (body?.forcar) {
      const auth = req.headers.get("Authorization") ?? "";
      const comoPessoa = createClient(url, CHAVE_PUBLICA, { global: { headers: { Authorization: auth } } });
      const { data: admin } = await comoPessoa.rpc("admin_is_admin");
      if (admin !== true) return json({ error: "Só o administrador pode forçar a atualização." }, 403);
      forcar = true;
    } else if (!(await cronAutorizado(req, db))) {
      return json({ error: "Rotina automática: acesso negado." }, 403);
    }
    return json(await rodar(db, forcar));
  } catch (e) {
    console.error("atualizar-cruzeiros:", e instanceof Error ? e.message : e);
    return json({ error: "Falha na atualização de cruzeiros" }, 500);
  }
});
