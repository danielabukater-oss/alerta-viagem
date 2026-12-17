// Atualização semanal dos PREÇOS de cruzeiros pelo próprio site, com IA de uso pequeno e limitado
// (pedido do Daniel, 06/12/2026): 1º Gemini grátis (chave própria GEMINI_API_KEY), 2º IA do Lovable
// (LOVABLE_API_KEY) se o Gemini falhar ou passar do limite, 3º nenhuma IA: o site segue só com os dados que já tem.
//
// Como funciona: junta as saídas futuras por página de preço (a fonte do último preço ou a fonte da saída),
// escolhe poucas páginas (primeiro as que têm alerta), baixa a página (respeitando robots.txt), pede à IA os
// preços "a partir de" das saídas listadas e SÓ grava o preço se o número e o navio aparecem no texto da página.
// Uma chamada de IA por página. Contador e limites em public.app_settings (key 'ia_cruzeiros').
//
// Chamadas: POST {} pelo pg_cron semanal (pula se já rodou há menos de 6 dias); POST {"forcar": true} com o
// token de um admin (página /gerencia) roda na hora. Depois, o cron diário check-cruise-alerts compara com os alvos.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  configDoMes, escolherPaginas, escolherProvedor, lerResposta, montarPergunta, robotsPermite, textoDeHtml,
  type ConfigIa, type PaginaCandidata, type Provedor, type SaidaRef,
} from "./logica.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UA = "AlertaViagemBot/1.0 (+https://alerta-viagem.lovable.app)";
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

async function perguntar(p: Provedor, c: ConfigIa, pergunta: string): Promise<string> {
  if (p === "gemini") {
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
  const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("LOVABLE_API_KEY")}` },
    body: JSON.stringify({ model: c.modelo_lovable, messages: [{ role: "user", content: pergunta }], temperature: 0 }),
    signal: AbortSignal.timeout(45000),
  });
  const t = await r.text();
  if (r.status === 402 || r.status === 429 || r.status === 401 || r.status === 403) throw new Bloqueio(`Lovable ${r.status}: ${t.slice(0, 160)}`);
  if (!r.ok) throw new Error(`Lovable ${r.status}`);
  return JSON.parse(t)?.choices?.[0]?.message?.content ?? "";
}

function rotuloFonte(url: string): string {
  const h = new URL(url).hostname.replace(/^www\./, "");
  if (/cruisemapper|cruisetimetables/.test(h)) return "CruiseMapper/cruisetimetables";
  if (/melhoresdestinos/.test(h)) return "Melhores Destinos";
  if (/vacationstogo/.test(h)) return "Vacations To Go";
  return h;
}

async function rodar(db: SupabaseClient, forcar: boolean) {
  const inicio = Date.now();
  let c = await lerConfig(db);
  if (!forcar && c.ultima && Date.now() - Date.parse(c.ultima) < 6 * 864e5) return { pulado: "já rodou nesta semana", ultima: c.ultima };
  const chaves = { gemini: !!Deno.env.get("GEMINI_API_KEY"), lovable: !!Deno.env.get("LOVABLE_API_KEY") };

  const hoje = hojeSP();
  const ate = new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10);
  const { data: saidas, error } = await db.from("cruise_sailings").select("id, ship, embark_port, embark_date, nights, source_url, kind")
    .gte("embark_date", hoje).lte("embark_date", ate).neq("kind", "escala").limit(2000);
  if (error) throw new Error(error.message);
  const ids = (saidas ?? []).map((s) => s.id);
  const { data: precos } = ids.length
    ? await db.from("cruise_prices").select("sailing_id, price, currency, source_url, observed_at").in("sailing_id", ids).order("observed_at", { ascending: false }).limit(10000)
    : { data: [] as { sailing_id: string; price: number; currency: string; source_url: string | null; observed_at: string }[] };
  const ultimo = new Map<string, { price: number; currency: string; source_url: string | null; observed_at: string }>();
  for (const p of precos ?? []) if (p.sailing_id && !ultimo.has(p.sailing_id)) ultimo.set(p.sailing_id, p);
  const { data: alertas } = await db.from("cruise_alerts").select("sailing_id, best_sailing_id").eq("status", "ativo");
  const comAlerta = new Set((alertas ?? []).flatMap((a) => [a.sailing_id, a.best_sailing_id]).filter(Boolean) as string[]);

  const porPagina = new Map<string, PaginaCandidata>();
  for (const s of saidas ?? []) {
    const u = ultimo.get(s.id);
    const url = (u?.source_url || s.source_url || "").trim();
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
  const r = { paginas: 0, chamadas: { gemini: 0, lovable: 0 }, precos_novos: 0, iguais: 0, descartados: 0, erros: [] as string[], sem_ia: false };
  const novos: Record<string, unknown>[] = [];

  for (const pg of escolhidas) {
    if (Date.now() - inicio > 110_000) { r.erros.push("tempo esgotado: resto fica para a próxima semana"); break; }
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
      try { resposta = await perguntar(p, c, pergunta); }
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
  if (!chaves.gemini && !chaves.lovable) r.sem_ia = true;
  const resumo = r.sem_ia && r.paginas === 0
    ? "sem IA disponível (sem chave ou limite do mês atingido): o site segue com os preços que já tem"
    : `${r.paginas} página(s) lida(s), ${r.precos_novos} preço(s) novo(s), ${r.iguais} igual(is), ${r.descartados} descartado(s) por não conferir com a página`;
  c = { ...c, ultima: new Date().toISOString(), resumo: `${resumo}${r.erros.length ? ` · ${r.erros.length} aviso(s)` : ""}` };
  await gravarConfig(db, c);
  console.log("IA cruzeiros:", JSON.stringify(r));
  return { ...r, resumo, uso: { gemini: `${c.gemini}/${c.limite_gemini}`, lovable: `${c.lovable}/${c.limite_lovable}` } };
}

// Rotina automática (pg_cron) protegida (17/12/2026): o modo "rodar todos" só aceita chamadas que tragam o
// cabeçalho x-cron-secret igual ao guardado em public.segredos_internos (chave 'cron', só o banco lê).
// Antes qualquer pessoa com a chave pública do site podia disparar a rodada inteira (gasta créditos do Cloud
// e cotas das APIs). Enquanto o segredo não existir no banco, segue aceitando (para não parar o cron na troca).
// deno-lint-ignore no-explicit-any
async function cronAutorizado(req: Request, admin: any): Promise<boolean> {
  try {
    const { data, error } = await admin.from("segredos_internos").select("valor").eq("chave", "cron").maybeSingle();
    if (error || !data?.valor) return true;
    return (req.headers.get("x-cron-secret") ?? "") === data.valor;
  } catch { return true; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));
    let forcar = false;
    if (body?.forcar) {
      const auth = req.headers.get("Authorization") ?? "";
      const comoPessoa = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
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
