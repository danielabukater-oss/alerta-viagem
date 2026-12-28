// Teste ao vivo das fontes de voos (GitHub › Actions › Testar fontes de voos). Gasta 1 busca por fonte e por rota; mostra só preços públicos.
import { criarFontes, NOME_FONTE, ORDEM, type Pedido } from "../supabase/functions/check-flight-prices/fontes";
import { airportsFor } from "../supabase/functions/check-flight-prices/serpReserve";
const e = process.env;
const fontes = criarFontes({ brightdata: e.BRIGHTDATA_API_KEY, zona: e.BRIGHTDATA_ZONE, apify: e.APIFY_TOKEN, scrapedo: e.SCRAPEDO_TOKEN, hasdata: e.HASDATA_API_KEY }, airportsFor);
const D = "\\d{4}-\\d{2}-\\d{2}";
for (const r of (e.ROTAS || "SAO-MDZ-2027-05-10-2027-05-17;SOD-MIA-2027-02-26-2027-03-05;SAO-REC-2027-03-10").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 4)) {
  const m = r.match(new RegExp(`^([A-Z]{3})-([A-Z]{3})-(${D})(?:-(${D}))?$`));
  if (!m) { console.log(`» ${r}: formato inválido`); continue; }
  const p: Pedido = { origem: m[1], destino: m[2], ida: m[3], volta: m[4] ?? null, aproximado: false };
  console.log(`\n» ${r}`);
  const mostrar = async (nome: string, f: Exclude<(typeof ORDEM)[number], "serpapi">, q: Pedido) => {
    const ini = Date.now(), x = await fontes.consultar(f, q);
    console.log(`  ${nome}: ${x.ok ? `${x.linhas.length} voos` : `falhou (${x.erro ?? "?"})`} · ${Date.now() - ini} ms`);
    for (const l of [...x.linhas].sort((a, b) => a.price - b.price).slice(0, 3)) console.log(`    R$ ${l.price} · ${l.airline} ${l.flight_number} · ${l._from} ${l.departure_at} → ${l._arrive} · volta ${l.return_at ?? "—"} · ${l.transfers} parada(s) ${l._layovers.map((s) => s.code).join(",")}${l._kiwi_url ? " · link ok" : ""}`);
  };
  for (const f of ORDEM) {
    if (f === "serpapi") continue;
    if (!fontes.ligada(f)) { console.log(`  ${NOME_FONTE[f]}: sem chave, pulada`); continue; }
    await mostrar(NOME_FONTE[f], f, p);
    if (f === "kiwi" && p.volta) await mostrar("Kiwi.com (período de 14 dias, 6 a 8 noites)", f, { ...p, periodo: { de: p.ida, ate: new Date(Date.parse(p.ida) + 14 * 864e5).toISOString().slice(0, 10), noitesDe: 6, noitesAte: 8 } });
  }
}
// Hotéis: "nome|cidade|AAAA-MM-DD|AAAA-MM-DD" separados por ; (1 busca por fonte). Com 1 e 2 noites dá para ver se o valor é mesmo por diária.
import { criarFontesHotel, ORDEM_HOTEL } from "../supabase/functions/_shared/precoHotel";
const fh = criarFontesHotel({ brightdata: e.BRIGHTDATA_API_KEY, zona: e.BRIGHTDATA_ZONE, hasdata: e.HASDATA_API_KEY });
for (const l of (e.HOTEIS || "Copacabana Palace|Rio de Janeiro|2027-03-10|2027-03-11;Copacabana Palace|Rio de Janeiro|2027-03-10|2027-03-12").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 4)) {
  const [nome, cidade, ci, co] = l.split("|").map((x) => x.trim());
  console.log(`\n» ${l}`);
  for (const f of ORDEM_HOTEL) {
    if (!fh.ligada(f)) { console.log(`  ${f}: sem chave, pulada`); continue; }
    const r = await fh.consultar(f, nome, cidade || null, { check_in: ci, check_out: co, adults: 2, children_ages: [], rooms: 1 });
    console.log(`  ${f}: ${r.tarifas.length} tarifas${r.erro ? ` (${r.erro})` : ""} ${r.tarifas.slice(0, 5).map((t) => `${t.site} R$ ${t.diaria}/noite, total ${t.total}`).join(" · ")}`);
  }
}
// Busca do app publicado (a mesma da tela "Ver preços agora"), para conferir de qual fonte veio o preço.
if (e.APP === "sim") {
  const s = await fetch("https://danielabukater-oss.github.io/alerta-viagem/servidor.json").then((r) => r.json()) as { url: string; chave?: string };
  for (const r of (e.ROTAS || "SOD-MIA-2027-02-26-2027-03-05;SAO-MDZ-2027-06-10-2027-06-17;SAO-USH-2027-05-10-2027-05-20").split(";").map((x) => x.trim()).slice(0, 4)) {
    const m = r.match(new RegExp(`^([A-Z]{3})-([A-Z]{3})-(${D})(?:-(${D}))?$`)); if (!m) continue;
    const ini = Date.now();
    const x = await fetch(`${s.url}/functions/v1/check-flight-prices`, { method: "POST", headers: { "Content-Type": "application/json", ...(s.chave ? { apikey: s.chave } : {}) }, body: JSON.stringify({ preview: { origin: m[1], destination: m[2], departure_date: m[3], return_date: m[4] ?? null, search_mode: "exact" } }) });
    const j = await x.json() as { error?: string; best_price?: number; serpapi_status?: string; offers?: { price: number; source: string; provider?: string; depart_at: string; return_at: string; kiwi_url?: string }[] };
    console.log(`\n» App ${r}: HTTP ${x.status} · ${Date.now() - ini} ms · melhor R$ ${j.best_price ?? "—"} · SerpApi: ${j.serpapi_status} ${j.error ?? ""}`);
    for (const o of (j.offers ?? []).slice(0, 3)) console.log(`    R$ ${o.price} · fonte ${o.source}${o.provider ? `/${o.provider}` : ""} · ${o.depart_at} → ${o.return_at}${o.kiwi_url ? " · link Kiwi" : ""}`);
  }
}

// Cruzeiros: só conta o que as fontes sem chave trazem agora e o que já está no banco do app (leitura pública).
if (e.APP === "sim") {
  const s = await fetch("https://danielabukater-oss.github.io/alerta-viagem/servidor.json").then((r) => r.json()) as { url: string; chave: string };
  const ler = async (q: string) => await fetch(`${s.url}/rest/v1/${q}`, { headers: { apikey: s.chave } }).then((r) => r.json()) as any[];
  const hoje = new Date().toISOString().slice(0, 10);
  const saidas = await ler(`cruise_sailings?select=id,ship,embark_port,embark_date,nights&kind=neq.escala&embark_date=gte.${hoje}&limit=1000`);
  const precos = await ler("cruise_prices?select=sailing_id,price,currency,basis,source,observed_at&order=observed_at.desc&limit=1000");
  const conta: Record<string, number> = {}; for (const p of precos) conta[p.source] = (conta[p.source] ?? 0) + 1;
  const com = new Set(precos.map((p) => p.sailing_id));
  console.log(`\n» Cruzeiros no app: ${saidas.length} saídas futuras, ${saidas.filter((x) => com.has(x.id)).length} com preço · por fonte: ${JSON.stringify(conta)}`);
  const nav: Record<string, string> = {}; for (const x of saidas) { const [a, b] = (nav[x.ship] ?? "0/0").split("/").map(Number); nav[x.ship] = `${a + (com.has(x.id) ? 1 : 0)}/${b + 1}`; } console.log(JSON.stringify(nav));
  for (const p of precos.slice(0, 8)) { const x = saidas.find((y) => y.id === p.sailing_id); console.log(`    ${x?.ship} · ${x?.embark_port} · ${x?.embark_date} · ${x?.nights} noites · ${p.currency} ${p.price} · ${p.basis} · ${p.source} · ${p.observed_at}`); }
  console.log("Última rodada:", JSON.stringify(await ler("app_settings?key=eq.fontes_cruzeiros&select=value")));
}
