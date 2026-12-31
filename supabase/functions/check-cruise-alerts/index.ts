// Avisos dos alertas de cruzeiro (igual a Passagens e Hotéis): quando o preço "a partir de, por pessoa"
// fica no alvo ou abaixo, avisa por e-mail (Brevo) e/ou WhatsApp (CallMeBot), conforme o perfil, e muda o
// alerta para "atingido" (fica pausado até a pessoa reativar).
//
// Chamadas:
//  - POST { alert_id, sailing_id? } com o token da pessoa: botão "Buscar agora" / abertura da página.
//    sailing_id é a saída mais barata que o site achou para alertas de busca flexível.
//  - POST {} (cron diário): todos os alertas ativos com saída conhecida (sailing_id ou best_sailing_id);
//    também pausa alertas de saídas que já partiram.
// Regras: nunca inventa preço (usa o último cruise_prices da saída, com fonte e data); alvo por pessoa, por cabine
// ou total (preço por pessoa × passageiros); outra moeda é convertida pela PTAX do Banco Central.
import { linkDaSaidaNaCompanhia } from "../_shared/linkCruzeiro.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_SERVIDOR, SITE } from "../_shared/ambiente.ts";
import { enviarWhatsApp } from "../_shared/whatsapp.ts";
import { montarAviso } from "../_shared/avisoPuro.ts";
import { avisarNoCelular } from "../_shared/push.ts";
import { FILTRO_PADRAO, filtrarSaidas } from "../_shared/buscaCruzeiro.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const fmt = (v: number, moeda: string) => { try { return v.toLocaleString("pt-BR", { style: "currency", currency: moeda, maximumFractionDigits: 0 }); } catch { return `${moeda} ${Math.round(v)}`; } };
const fmtD = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
// Período resumido "12/12 a 19/12/2026 · 7 noites" (igual a periodoSaida em src/lib/cruzeiros.ts).
function periodo(s: any): string {
  const ini: string | null = s.embark_date ?? null;
  if (!ini) return "—";
  const fim: string | null = s.disembark_date ?? (s.nights ? new Date(Date.parse(`${ini}T12:00:00Z`) + s.nights * 864e5).toISOString().slice(0, 10) : null);
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const datas = !fim || fim === ini ? fmtD(ini) : ini.slice(0, 4) === fim.slice(0, 4) ? `${dm(ini)} a ${fmtD(fim)}` : `${fmtD(ini)} a ${fmtD(fim)}`;
  return s.nights ? `${datas} · ${s.nights} noites` : datas;
}
// Link que já abre a compra da saída (igual ao 1º de linksOrdenadosSaida em src/lib/cruzeiros.ts):
// 1º companhia (página oficial da saída → MSC filtrada na data e passageiros → página da companhia),
// 2º site de promoção (Corazul não tem site próprio de venda), Google só se não houver nada.
const LINHAS: [string, string][] = [
  ["costa", "https://www.costacruzeiros.com/"], ["royal", "https://www.royalcaribbean.com/cruises"], ["norwegian", "https://www.ncl.com/vacations"],
  ["ncl", "https://www.ncl.com/vacations"], ["celebrity", "https://www.celebritycruises.com/cruises"], ["princess", "https://www.princess.com/cruise-search/"],
  ["holland", "https://www.hollandamerica.com/en/us/find-a-cruise"], ["carnival", "https://www.carnival.com/cruise-search"],
  ["disney", "https://disneycruise.disney.go.com/cruises-destinations/list/"], ["cunard", "https://www.cunard.com/en-us/find-a-cruise"],
  ["virgin", "https://www.virginvoyages.com/book/voyage-planner/find-a-voyage"], ["oceania", "https://www.oceaniacruises.com/cruise-finder"],
  ["viking", "https://www.vikingcruises.com/oceans/search-cruises/index.html"], ["aida", "https://aida.de/kreuzfahrt"],
];
function linkCompra(s: any, a: any): string {
  if (s.official_url) return s.official_url;
  const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const linha = String(s.line ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const direto = linkDaSaidaNaCompanhia(s);
  if (direto) return direto;
  const l = LINHAS.find(([k]) => linha.startsWith(k));
  if (l) return l[1];
  if (linha.startsWith("corazul")) return "https://www.melhoresdestinos.com.br/corazul-cruzeiros-brasil-valores.html";
  return `https://www.google.com/search?q=${encodeURIComponent(`cruzeiro ${s.ship} ${s.embark_port} ${dmy(s.embark_date)}${s.nights ? ` ${s.nights} noites` : ""}`)}`;
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// PTAX (venda) do Banco Central, último fechamento dos últimos 10 dias.
const ptaxCache = new Map<string, number | null>();
async function ptax(moeda: string): Promise<number | null> {
  if (moeda === "BRL") return 1;
  if (ptaxCache.has(moeda)) return ptaxCache.get(moeda)!;
  const d = (x: Date) => `${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}-${x.getFullYear()}`;
  const fim = new Date(), ini = new Date(Date.now() - 10 * 864e5);
  const url = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)" +
    `?@moeda='${moeda}'&@dataInicial='${d(ini)}'&@dataFinalCotacao='${d(fim)}'&$format=json&$select=cotacaoVenda,dataHoraCotacao,tipoBoletim`;
  let v: number | null = null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const j = await r.json();
    const linhas = ((j?.value ?? []) as { cotacaoVenda: number; dataHoraCotacao: string; tipoBoletim: string }[]).sort((a, b) => a.dataHoraCotacao.localeCompare(b.dataHoraCotacao));
    const fech = linhas.filter((l) => l.tipoBoletim === "Fechamento");
    v = (fech.length ? fech : linhas).at(-1)?.cotacaoVenda ?? null;
  } catch (e) { console.error("PTAX:", e instanceof Error ? e.message : e); }
  ptaxCache.set(moeda, v);
  return v;
}
async function converter(v: number, de: string, para: string): Promise<number | null> {
  if (de === para) return v;
  const a = await ptax(de), b = await ptax(para);
  return a && b ? (v * a) / b : null;
}

// Grava no alerta; se as colunas novas (last_notified_*, best_sailing_id) ainda não existirem, grava sem elas.
const NOVAS = ["last_notified_at", "last_notified_price", "best_sailing_id"];
async function gravar(admin: SupabaseClient, id: string, campos: Record<string, unknown>) {
  const { error } = await admin.from("cruise_alerts").update(campos).eq("id", id);
  if (error && /column|schema cache/i.test(error.message)) {
    const sem = Object.fromEntries(Object.entries(campos).filter(([k]) => !NOVAS.includes(k)));
    const r = await admin.from("cruise_alerts").update(sem).eq("id", id);
    if (r.error) console.error(`Cruzeiro ${id}:`, r.error.message);
  } else if (error) console.error(`Cruzeiro ${id}:`, error.message);
}

type Resultado = { status: "atingido" | "acima" | "sem_preco" | "sem_alvo" | "encerrado" | "nao_comparavel"; avisado?: boolean; preco?: number; moeda?: string };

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

// deno-lint-ignore no-explicit-any
type Calendario = { saidas: any[]; precos: Map<string, any> };
/** Saídas futuras e o último preço de cada uma; lido uma vez por rodada. */
async function lerCalendario(admin: SupabaseClient, hoje: string): Promise<Calendario> {
  const saidas = await lerTudo((de, ate) => admin.from("cruise_sailings").select("*").gte("embark_date", hoje).neq("kind", "escala").order("id").range(de, ate));
  // deno-lint-ignore no-explicit-any
  const precos = new Map<string, any>();
  const linhas = await lerTudo((de, ate) => admin.from("cruise_prices").select("*").not("sailing_id", "is", null).order("observed_at", { ascending: false }).order("id").range(de, ate));
  for (const p of linhas) if (!precos.has(p.sailing_id)) precos.set(p.sailing_id, p);
  return { saidas, precos };
}

/** Alerta de busca: a saída mais barata (na moeda do alerta) entre TODAS as que combinam com os filtros salvos. */
// deno-lint-ignore no-explicit-any
async function melhorSaida(a: any, c: Calendario, hoje: string): Promise<string | null> {
  const busca = a.search ?? {};
  if (!Object.keys(busca).length) return null; // alerta de saída fixa cuja saída sumiu do calendário
  let melhor: { id: string; v: number } | null = null;
  for (const s of filtrarSaidas(c.saidas, { ...FILTRO_PADRAO, ...busca }, hoje)) {
    const p = c.precos.get(s.id);
    const v = p ? await converter(Number(p.price), p.currency, a.currency) : null;
    if (v == null) continue;
    const valor = a.target_basis === "dia_pessoa" && Number(s.nights) > 0 ? v / Number(s.nights) : v;
    if (!melhor || valor < melhor.v) melhor = { id: s.id, v: valor };
  }
  return melhor?.id ?? null;
}

// Nada para comparar: registra que conferiu (senão o vigia acusa "alerta sem verificação").
const semPreco = async (admin: SupabaseClient, id: string, flexivel: boolean): Promise<Resultado> => {
  await gravar(admin, id, { last_checked_at: new Date().toISOString(), last_price: null, last_price_currency: null, ...(flexivel ? { best_sailing_id: null } : {}) });
  return { status: "sem_preco" };
};

async function avaliar(admin: SupabaseClient, a: any, calendario: () => Promise<Calendario>): Promise<Resultado> {
  const hoje = hojeSP();
  const flexivel = !a.sailing_id;
  const sid = a.sailing_id ?? await melhorSaida(a, await calendario(), hoje);
  if (!sid) return semPreco(admin, a.id, flexivel);
  const { data: s } = await admin.from("cruise_sailings").select("*").eq("id", sid).maybeSingle();
  if (!s) return semPreco(admin, a.id, flexivel);
  // Saída de alerta fixo que já partiu: pausa (igual Passagens com data passada).
  if (a.sailing_id && s.embark_date < hoje) {
    await gravar(admin, a.id, { status: "pausado" });
    return { status: "encerrado" };
  }
  const { data: p } = await admin.from("cruise_prices").select("*").eq("sailing_id", sid).order("observed_at", { ascending: false }).limit(1).maybeSingle();
  if (!p) return semPreco(admin, a.id, flexivel);
  const upd: Record<string, unknown> = { last_price: p.price, last_price_currency: p.currency, last_checked_at: new Date().toISOString(), best_sailing_id: a.sailing_id ? null : sid };
  if (!a.target_price) { await gravar(admin, a.id, upd); return { status: "sem_alvo" }; }
  const porPessoa = await converter(Number(p.price), p.currency, a.currency);
  if (porPessoa == null) { await gravar(admin, a.id, upd); return { status: "nao_comparavel" }; }
  // Alvo por pessoa (unitário), por cabine (pessoas por cabine) ou total (todos os passageiros), como em Hotéis.
  const pax = Math.max(1, Number(a.adults || 0) + (a.children_ages?.length ?? 0));
  // Por dia/pessoa: preço por pessoa ÷ noites da saída (sem noites, não dá para comparar).
  if (a.target_basis === "dia_pessoa" && !(Number(s.nights) > 0)) { await gravar(admin, a.id, upd); return { status: "nao_comparavel" }; }
  const precoNaMoeda = a.target_basis === "dia_pessoa" ? porPessoa / Number(s.nights) : a.target_basis === "total" ? porPessoa * pax : a.target_basis === "cabine" ? porPessoa * Math.max(1, Math.ceil(pax / Math.max(1, Number(a.cabins) || 1))) : porPessoa;
  if (precoNaMoeda > Number(a.target_price)) { await gravar(admin, a.id, upd); return { status: "acima", preco: precoNaMoeda, moeda: a.currency }; }
  // Atingido: avisa (no máx. 1 vez por preço) e marca "atingido".
  // Já avisado por este preço (ou menor) e a pessoa reativou: não repete o aviso nem pausa de novo.
  const jaAvisado = a.last_notified_price != null && Number(a.last_notified_price) <= precoNaMoeda;
  if (jaAvisado) { await gravar(admin, a.id, upd); return { status: "atingido", avisado: false, preco: precoNaMoeda, moeda: a.currency }; }
  const avisado = await avisar(admin, a, s, p, precoNaMoeda);
  await gravar(admin, a.id, { ...upd, status: "atingido", ...(avisado ? { last_notified_at: new Date().toISOString(), last_notified_price: precoNaMoeda } : {}) });
  return { status: "atingido", avisado, preco: precoNaMoeda, moeda: a.currency };
}

async function avisar(admin: SupabaseClient, a: any, s: any, p: any, precoNaMoeda: number): Promise<boolean> {
  const { data: prof } = await admin.from("profiles").select("*").eq("user_id", a.user_id).maybeSingle();
  const ch = a.notify_channel ?? prof?.notify_channel ?? "email"; // canal do alerta, senão o do perfil
  // Mensagem resumida (Daniel): navio, de onde/para onde, de quando a quando, preço × alvo numa linha, link de compra.
  const titulo = `${s.ship} · ${s.embark_port} ${fmtD(s.embark_date)}`;
  const base = a.target_basis === "dia_pessoa" ? "/dia por pessoa" : a.target_basis === "total" ? " total" : a.target_basis === "cabine" ? "/cabine" : "/pessoa";
  const rota = `${s.embark_port} → ${s.disembark_port ?? "?"} · ${periodo(s)}`;
  const preco = `${fmt(precoNaMoeda, a.currency)}${base} (alvo ${fmt(Number(a.target_price), a.currency)})`;
  // Preço como a fonte publicou, só quando a unidade ou a moeda é outra.
  const naFonte = p.currency !== a.currency || a.target_basis !== "pessoa" ? `${fmt(Number(p.price), p.currency)}/pessoa na fonte` : "";
  const fonte = `${p.source}, ${fmtD(String(p.observed_at).slice(0, 10))}`;
  const link = linkCompra(s, a);
  const linkFonte = p.source_url || s.source_url || null;
  let enviado = false;
  if (ch === "email" || ch === "both") {
    const key = Deno.env.get("BREVO_API_KEY"), sender = Deno.env.get("ALERT_SENDER_EMAIL");
    const { data: u } = await admin.auth.admin.getUserById(a.user_id);
    const email = u?.user?.email;
    if (key && sender && email) {
      const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 4px">🚢 ${esc(s.ship)}</h1>
<p style="font-size:16px;margin:0 0 12px"><strong>${esc(rota)}</strong></p>
<p style="font-size:15px;margin:0 0 6px"><strong style="color:#15803d;font-size:18px">${esc(preco)}</strong></p>
<p style="font-size:13px;color:#555;margin:0 0 14px">${naFonte ? `${esc(naFonte)} · ` : ""}a partir de, cabine dupla · ${esc(fonte)} · alerta "${esc(a.label)}"</p>
<p style="margin:0 0 8px"><a href="${esc(link)}" style="display:inline-block;background:#15803d;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Ver esta saída e reservar</a></p>
${linkFonte ? `<p style="font-size:12px;margin:0 0 12px"><a href="${esc(linkFonte)}" style="color:#3b82f6">Página de onde veio o preço</a></p>` : ""}
<p style="font-size:13px;margin-top:24px"><a href="${SITE}/cruzeiros" style="color:#3b82f6">Gerenciar meus alertas de cruzeiro</a> — o alerta ficou como "atingido"; reative no site para continuar monitorando.</p>
<p style="font-size:12px;color:#888">Preço de referência; confirme o valor final, a cabine e as taxas no site.</p>
</div></body></html>`;
      try {
        const r = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST", headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
          body: JSON.stringify({ sender: { email: sender, name: "Alerta de Viagem" }, to: [{ email }], subject: `Cruzeiro no alvo: ${titulo}`.slice(0, 150), htmlContent: html }),
        });
        const txt = await r.text();
        await admin.from("notification_log").insert({ user_id: a.user_id, site: "cruzeiro", alert_id: a.id, channel: "email", ok: r.ok, reply: `${r.status} ${txt.slice(0, 300)}` }).then(() => {}, () => {});
        if (r.ok) enviado = true; else console.error(`Brevo ${r.status}: ${txt}`);
      } catch (e) { console.error("Brevo erro:", e instanceof Error ? e.message : e); }
    } else console.error(`Cruzeiro ${a.id}: e-mail não configurado.`);
  }
  if (ch === "whatsapp" || ch === "both") {
    const phone = prof?.whatsapp_phone, key = prof?.callmebot_apikey;
    if (phone && key) {
      const text = [`🚢 Cruzeiro no alvo: ${s.ship}`, rota, `${preco}${naFonte ? ` · ${naFonte}` : ""}`, `Fonte: ${fonte}`, `Reservar: ${link}`].join("\n");
      try {
        const { ok, status, corpo: b } = await enviarWhatsApp(phone, key, text);
        await admin.from("notification_log").insert({ user_id: a.user_id, site: "cruzeiro", alert_id: a.id, channel: "whatsapp", ok, reply: `${status} ${b.replace(/<[^>]+>/g, " ").slice(0, 300)}` }).then(() => {}, () => {});
        if (ok) enviado = true; else console.error(`CallMeBot ${status}: ${b.slice(0, 200)}`);
      } catch (e) { console.error("CallMeBot erro:", e instanceof Error ? e.message : e); }
    } else console.error(`Cruzeiro ${a.id}: WhatsApp sem telefone ou chave.`);
  }
  enviado = (await avisarNoCelular(admin, a.user_id, a.id, {
    ...montarAviso({ secao: "cruzeiros", lugar: `${s.ship}, de ${s.embark_port}`, preco: precoNaMoeda, moeda: a.currency, alvo: Number(a.target_price),
      unidade: a.target_basis === "dia_pessoa" ? "por dia, por pessoa" : a.target_basis === "total" ? "total" : a.target_basis === "cabine" ? "por cabine" : "por pessoa", detalhe: periodo(s) }),
    pagina: "cruzeiros?aba=alertas", compra: link,
  })) || enviado;
  return enviado;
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
    const admin = createClient(url, CHAVE_SERVIDOR);
    const body = await req.json().catch(() => ({}));
    let cal: Promise<Calendario> | null = null;
    const calendario = () => (cal ??= lerCalendario(admin, hojeSP()));
    if (body?.alert_id) {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: u } = await admin.auth.getUser(token);
      if (!u?.user) return json({ error: "Faça login." }, 401);
      const { data: a } = await admin.from("cruise_alerts").select("*").eq("id", body.alert_id).eq("user_id", u.user.id).maybeSingle();
      if (!a) return json({ error: "Alerta não encontrado." }, 404);
      if (a.status !== "ativo") return json({ status: a.status });
      return json(await avaliar(admin, a, calendario));
    }
    // Cron: todos os ativos
    if (!(await cronAutorizado(req, admin))) return json({ error: "Rotina automática: acesso negado." }, 403);
    const { data: alertas, error } = await admin.from("cruise_alerts").select("*").eq("status", "ativo").limit(500);
    if (error) return json({ error: error.message }, 500);
    const resumo: Record<string, number> = {};
    for (const a of alertas ?? []) {
      try { const r = await avaliar(admin, a, calendario); resumo[r.status] = (resumo[r.status] ?? 0) + 1; if (r.avisado) resumo.avisos = (resumo.avisos ?? 0) + 1; }
      catch (e) { console.error(`Cruzeiro ${a.id}:`, e instanceof Error ? e.message : e); resumo.erros = (resumo.erros ?? 0) + 1; }
    }
    console.log("Resumo cruzeiros:", JSON.stringify(resumo));
    return json(resumo);
  } catch (e) {
    return json({ error: (e as Error).message || "erro" }, 500);
  }
});
