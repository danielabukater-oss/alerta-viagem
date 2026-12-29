// Checagem da /gerencia (Daniel, 29/12/2026): testa os buscadores de preço e os links de compra. Só o administrador
// (botão "Checar agora") ou a rotina diária (x-cron-secret). Não gasta busca: nas fontes com cota confere só chave e saldo.
import { createClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_PUBLICA, CHAVE_SERVIDOR, SITE } from "../_shared/ambiente.ts";
import { lerDesligados, situacaoLink } from "../_shared/buscadores.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";
const dia = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
type Teste = { id: string; ok: boolean; texto: string; dica?: string };
// deno-lint-ignore no-explicit-any
type J = any;

async function pedir(url: string, init: RequestInit = {}, ms = 15000): Promise<{ status: number | null; j: J; t: string }> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) }), t = (await r.text()).slice(0, 400_000);
    let j: J = null; try { j = JSON.parse(t); } catch { /* não é JSON */ }
    return { status: r.status, j, t };
  } catch { return { status: null, j: null, t: "" }; }
}
/** Mensagem comum: chave ausente, recusada, fora do ar ou certo. */
async function comChave(id: string, chave: string, segredo: string, url: string, init: RequestInit, ler: (j: J) => { ok?: boolean; texto: string; dica?: string }): Promise<Teste> {
  if (!chave) return { id, ok: false, texto: "sem chave cadastrada", dica: `Cadastre ${segredo} nos Secrets do GitHub e publique de novo.` };
  const r = await pedir(url, init);
  if (r.status === 401 || r.status === 403) return { id, ok: false, texto: "chave recusada", dica: `Os botões não resolvem: gere outra chave no site da fonte e troque ${segredo} nos Secrets do GitHub.` };
  if (r.status !== 200) return { id, ok: false, texto: r.status ? `respondeu ${r.status}` : "não respondeu", dica: "Site da fonte com problema. Espere ou desligue até voltar." };
  const x = ler(r.j); return { id, ok: x.ok ?? true, texto: x.texto, dica: x.dica };
}
const semCota = "Cota grátis no fim. Volta sozinha na virada do mês da conta; não cadastre cartão.";

async function testarBuscadores(): Promise<Teste[]> {
  const semTeste = (id: string, r: { status: number | null }, ok: boolean, texto: string): Teste =>
    ({ id, ok, texto: ok ? texto : r.status && r.status !== 200 ? `respondeu ${r.status}` : r.status ? "respondeu sem preços" : "não respondeu", ...(ok ? {} : { dica: "Costuma ser passageiro. Se continuar, desligue até voltar." }) });
  const apify = (id: string) => comChave(id, env("APIFY_TOKEN"), "APIFY_TOKEN", "https://api.apify.com/v2/users/me/limits", { headers: { Authorization: `Bearer ${env("APIFY_TOKEN")}` } }, (j) => {
    const usado = Number(j?.data?.current?.monthlyUsageUsd ?? 0), lim = Number(j?.data?.limits?.maxMonthlyUsageUsd ?? 5);
    return { ok: usado < lim * 0.95, texto: `chave ok, US$ ${usado.toFixed(2)} de ${lim} do crédito grátis`, dica: usado < lim * 0.95 ? undefined : semCota };
  });
  const hasdata = (id: string) => comChave(id, env("HASDATA_API_KEY"), "HASDATA_API_KEY", "https://api.hasdata.com/user/me/usage", { headers: { "x-api-key": env("HASDATA_API_KEY") } }, (j) => {
    const n = Number(j?.data?.availableCredits ?? 0); return { ok: n >= 15, texto: `chave ok, ${n} créditos`, dica: n >= 15 ? undefined : semCota };
  });
  return await Promise.all([
    comChave("travelpayouts", env("TRAVELPAYOUTS_TOKEN"), "TRAVELPAYOUTS_TOKEN", "https://api.travelpayouts.com/aviasales/v3/prices_for_dates?origin=SAO&destination=RIO&currency=brl&limit=5", { headers: { "X-Access-Token": env("TRAVELPAYOUTS_TOKEN") } },
      (j) => { const n = j?.data?.length ?? 0; return { ok: n > 0, texto: n ? `${n} preços no teste SAO–RIO` : "respondeu sem preços" }; }),
    comChave("serpapi", env("SERPAPI_KEY"), "SERPAPI_KEY", `https://serpapi.com/account.json?api_key=${encodeURIComponent(env("SERPAPI_KEY"))}`, {}, (j) => { const n = Number(j?.plan_searches_left ?? 0); return { ok: n > 10, texto: `chave ok, ${n} buscas no mês`, dica: n > 10 ? undefined : semCota }; }),
    pedir("https://mcp.kiwi.com", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }).then((r) => semTeste("kiwi", r, r.status === 200, "servidor no ar")),
    hasdata("hasdata"), apify("apify"),
    comChave("scrapedo", env("SCRAPEDO_TOKEN"), "SCRAPEDO_TOKEN", `https://api.scrape.do/info/?token=${encodeURIComponent(env("SCRAPEDO_TOKEN"))}`, {}, (j) => { const n = Number(j?.RemainingMonthlyRequest ?? 0); return { ok: j?.IsActive !== false && n > 5, texto: `chave ok, ${n} buscas no mês`, dica: n > 5 ? undefined : semCota }; }),
    pedir(`https://data.xotelo.com/api/rates?hotel_key=g303615-d13635919&chk_in=${dia(60)}&chk_out=${dia(62)}&currency=BRL&adults=2&rooms=1`, {}, 25000).then((r) => { const n = r.j?.result?.rates?.length ?? 0; return n ? semTeste("xotelo", r, true, `${n} preços no hotel de teste`) : semTeste("xotelo", r, r.status === 200 && !r.j?.error, "no ar, sem tarifa no hotel de teste"); }),
    comChave("brightdata_hotel", env("BRIGHTDATA_API_KEY"), "BRIGHTDATA_API_KEY", "https://api.brightdata.com/zone/get_active_zones", { headers: { Authorization: `Bearer ${env("BRIGHTDATA_API_KEY")}` } },
      (j) => { const z = env("BRIGHTDATA_ZONE") || "serp_api1", ok = Array.isArray(j) && j.some((x: J) => x.name === z); return { ok, texto: ok ? "chave ok, zona ativa" : `zona ${z} desligada`, dica: ok ? undefined : "Reative a zona no painel da Bright Data, sem depositar saldo." }; }),
    hasdata("hasdata_hotel"),
    pedir("https://www.melhoresdestinos.com.br/cruzeiros-brasil-temporada-2026-27.html").then((r) => semTeste("melhoresdestinos", r, r.status === 200 && /R\$/.test(r.t), "página no ar, com preços")),
    pedir("https://cruisepricecheck.com/api/v1/cruises?region=south-america&currency=USD&limit=1").then((r) => semTeste("cruisepricecheck", r, r.status === 200 && !!r.j?.data?.length, "no ar, com preços")),
    apify("apify_cruzeiro"),
    comChave("gemini", env("GEMINI_API_KEY"), "GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": env("GEMINI_API_KEY") } }, () => ({ texto: "chave ok" })),
    // Apoio: sem chave de ligar/desligar.
    pedir("https://www.callmebot.com/blog/free-api-whatsapp-messages/").then((r) => semTeste("whatsapp", r, r.status === 200, "CallMeBot no ar")),
    comChave("email", env("BREVO_API_KEY"), "BREVO_API_KEY", "https://api.brevo.com/v3/account", { headers: { "api-key": env("BREVO_API_KEY") } }, () => ({ texto: "chave ok" })),
    pedir(`https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@m,dataInicial=@i,dataFinalCotacao=@f)?@m='USD'&@i='${dia(-10).slice(5)}-${dia(-10).slice(0, 4)}'&@f='${dia(0).slice(5)}-${dia(0).slice(0, 4)}'&$top=1&$format=json`).then((r) => semTeste("dolar", r, r.status === 200 && !!r.j?.value?.length, "cotação do Banco Central no ar")),
  ]);
}

/** Links de compra com datas de exemplo. A Booking nunca é aberta pelo servidor (ela recusa robô). */
function linksDeCompra(cruzeiros: string[]) {
  const i = dia(90), v = dia(97), aa = (d: string) => d.slice(2).replace(/-/g, "");
  return [
    ["voos", "Google Voos", "https://www.google.com/travel/flights?curr=BRL&hl=pt-BR&gl=BR"],
    ["voos", "Skyscanner", `https://www.skyscanner.com.br/transporte/passagens-aereas/sao/rio/${aa(i)}/${aa(v)}/`],
    ["voos", "Kayak", `https://www.kayak.com.br/flights/SAO-RIO/${i}/${v}`],
    ["voos", "Momondo", `https://www.momondo.com.br/flight-search/SAO-RIO/${i}/${v}`],
    ["voos", "Decolar", `https://www.decolar.com/shop/flights/results/roundtrip/SAO/RIO/${i}/${v}/1/0/0`],
    ["hoteis", "Google Hotéis", `https://www.google.com/travel/search?q=hotel%20itu&checkin=${i}&checkout=${v}&hl=pt-BR&gl=br`],
    ["hoteis", "TripAdvisor", "https://www.tripadvisor.com.br/Hotel_Review-g303615-d13635919"],
    ["hoteis", "Trivago", "https://www.trivago.com.br/pt-BR/srl?search=itu"],
    ...cruzeiros.map((u) => ["cruzeiros", u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 60), u]),
  ] as [string, string, string][];
}
async function testarLink([secao, nome, url]: [string, string, string]) {
  const abrir = async () => { try { const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AlertaViagem/1.0", "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(15000) }); await r.body?.cancel(); return r.status; } catch { return null; } };
  let status = await abrir();
  if (situacaoLink(status) === "quebrado") { await new Promise((x) => setTimeout(x, 2500)); status = await abrir(); } // só vale quebrado duas vezes seguidas
  return { secao, nome, url, status, situacao: situacaoLink(status) };
}

// deno-lint-ignore no-explicit-any
async function checar(db: any) {
  const { data: cfg } = await db.from("app_settings").select("value").eq("key", "links_cruzeiros").maybeSingle();
  const v = cfg?.value ?? {}, urls: string[] = Array.isArray(v.urls) ? v.urls.filter((u: unknown) => /^https:\/\//.test(String(u)) && !/booking\.com/i.test(String(u))) : [];
  const [buscadores, links, desligados] = await Promise.all([testarBuscadores(), Promise.all(linksDeCompra(urls).map(testarLink)), lerDesligados(db)]);
  // Link de cruzeiro quebrado vai na hora para o fim da lista do app; o que voltou sai da marca.
  const agora = new Date().toISOString(), st = { ...(v.status ?? {}) };
  for (const l of links) if (l.secao === "cruzeiros") st[l.url] = { codigo: l.status, falhas: l.situacao === "quebrado" ? Math.max(2, Number(st[l.url]?.falhas ?? 0) + 1) : 0, quebrado: l.situacao === "quebrado", visto_em: agora };
  if (urls.length) await db.from("app_settings").update({ value: { ...v, status: st, atualizado_em: agora }, updated_at: agora }).eq("key", "links_cruzeiros");
  const problemas = buscadores.filter((b) => !b.ok && !desligados.has(b.id)).length + links.filter((l) => l.situacao === "quebrado").length;
  const r = { quando: agora, problemas, buscadores, links };
  await db.from("gerencia_registros").insert({ tipo: "checagem", dados: r });
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!, db = createClient(url, CHAVE_SERVIDOR);
    const segredo = req.headers.get("x-cron-secret");
    let pode = false;
    if (segredo) { const { data } = await db.from("segredos_internos").select("valor").eq("chave", "cron").maybeSingle(); pode = !!data?.valor && data.valor === segredo; }
    else {
      const pessoa = createClient(url, CHAVE_PUBLICA, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
      pode = (await pessoa.rpc("admin_is_admin")).data === true;
    }
    if (!pode) return json({ error: "acesso negado" }, 403);
    return json(await checar(db));
  } catch (e) { console.error("gerencia:", e instanceof Error ? e.message : e, SITE); return json({ error: "Falha na checagem" }, 500); }
});
