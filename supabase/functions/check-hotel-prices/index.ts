// Busca de preços de hotel.
// Fontes: 1) site oficial (link de reserva com datas + promoção publicada), 2) Xotelo (preço por noite das agências,
// requer o código do TripAdvisor), 3) links de busca externa (Google Hotels, Booking) sem preço confirmado.
// Modos: { preview } (tela), { alert_id } (botão "Atualizar") e sem corpo (agendador de hora em hora).
import { clientes, corsHeaders, emailDoUsuario, json, lerPaginaHotel, quemChamou, type Db } from "../_shared/hotelFetch.ts";
import { detectarMotor, linkReservaComDatas, textoPromocao } from "../_shared/hotelWeb.ts";
import {
  FREQ_MS, combinacoes, linksExternos, melhorPreco, motivoAviso, ofertasXotelo, ultimoCheckin, validarPedido, ymd,
  type Combinacao, type Oferta, type PedidoBusca,
} from "../_shared/hotelPrices.ts";

const SITE = "https://alerta-viagem.lovable.app";
const MAX_FALHAS = 5;
const POR_EXECUCAO = 15;

type Erro = { fonte: string; erro: string };
interface Resultado { combinacoes: Combinacao[]; ofertas: Oferta[]; fontes: string[]; erros: Erro[]; checked_at: string; promo_text: string | null }

// deno-lint-ignore no-explicit-any
async function buscar(db: Db, hotel: any, p: PedidoBusca): Promise<Resultado> {
  const agora = new Date().toISOString();
  const combos = combinacoes(p);
  const ofertas: Oferta[] = [];
  const fontes: string[] = [];
  const erros: Erro[] = [];
  let promo: string | null = null;

  // 1) Site oficial: uma leitura da página inicial por busca.
  if (hotel.official_url) {
    fontes.push("site oficial");
    let link: string = hotel.official_url;
    const leitura = await lerPaginaHotel(db, hotel.id, hotel.official_url);
    if (leitura.ok) {
      const motor = detectarMotor(leitura.html, leitura.final);
      if (motor.link) link = motor.link;
      promo = textoPromocao(leitura.html);
      if (motor.motor && motor.motor !== hotel.booking_engine) await db.from("hotels").update({ booking_engine: motor.motor }).eq("id", hotel.id);
    } else {
      erros.push({ fonte: "Site oficial", erro: leitura.motivo });
    }
    for (const c of combos) {
      ofertas.push({
        source: "Site oficial", tipo: "oficial", price_total: null, price_night: null, currency: "BRL", promo_text: promo, checked_at: agora,
        url: linkReservaComDatas(link, c.check_in, c.check_out, p.adults, p.children_ages), check_in: c.check_in, check_out: c.check_out,
      });
    }
  }

  // 2) Xotelo (agências) — só com o código do hotel no TripAdvisor.
  if (hotel.tripadvisor_key) {
    fontes.push("Xotelo");
    const resultados = await Promise.all(combos.map(async (c) => {
      const u = new URL("https://data.xotelo.com/api/rates");
      u.searchParams.set("hotel_key", hotel.tripadvisor_key);
      u.searchParams.set("chk_in", c.check_in);
      u.searchParams.set("chk_out", c.check_out);
      u.searchParams.set("currency", "BRL");
      u.searchParams.set("adults", String(p.adults));
      u.searchParams.set("rooms", String(p.rooms));
      if (p.children_ages.length) u.searchParams.set("age_of_children", p.children_ages.join(","));
      try {
        const r = await fetch(u, { signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" } });
        if (!r.ok) return { ofertas: [], erro: `HTTP ${r.status}` };
        return ofertasXotelo(await r.json(), c, hotel.tripadvisor_key, agora);
      } catch (e) {
        return { ofertas: [], erro: e instanceof Error && e.name === "TimeoutError" ? "demorou demais" : "não respondeu" };
      }
    }));
    resultados.forEach((r, i) => {
      ofertas.push(...r.ofertas);
      if (r.erro) erros.push({ fonte: `Xotelo ${combos[i].check_in}`, erro: r.erro });
    });
  }

  // 3) Links de busca externa (sem preço confirmado).
  fontes.push("busca externa");
  for (const c of combos) ofertas.push(...linksExternos(hotel, c, p, agora));

  return { combinacoes: combos, ofertas, fontes, erros, checked_at: agora, promo_text: promo };
}

// deno-lint-ignore no-explicit-any
function pedidoDoAlerta(a: any): PedidoBusca {
  return {
    search_mode: a.search_mode, check_in: a.check_in, check_out: a.check_out, depart_from: a.depart_from, depart_to: a.depart_to,
    nights_min: a.nights_min, nights_max: a.nights_max, weekends: false, adults: a.adults ?? 2, children_ages: a.children_ages ?? [], rooms: a.rooms ?? 1,
  };
}

const brl = (n: number) => `R$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const fmt = (d: string) => d.split("-").reverse().join("/");
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const TITULO: Record<string, string> = { alvo: "atingiu o seu alvo", queda: "caiu 10% ou mais", promocao: "tem promoção nova no site oficial" };

// deno-lint-ignore no-explicit-any
async function avisar(db: Db, a: any, hotel: any, r: Resultado, melhor: Oferta | null, motivo: string): Promise<boolean> {
  const { data: prof } = await db.from("profiles").select("*").eq("user_id", a.user_id).maybeSingle();
  const canal = a.notify_channel ?? prof?.notify_channel ?? "email";
  const nome = `${a.trip_name ? `[${a.trip_name}] ` : ""}${hotel.name}`;
  const valor = melhor ? (a.target_type === "total" ? melhor.price_total! : melhor.price_night!) : null;
  const rotulo = a.target_type === "total" ? "total" : "por noite";
  const resumo = melhor && valor != null
    ? `${brl(valor)} ${rotulo} em ${melhor.source} (${fmt(melhor.check_in)} → ${fmt(melhor.check_out)})`
    : "veja o site oficial";
  const oficial = r.ofertas.find((o) => o.tipo === "oficial");
  const link = melhor?.url ?? oficial?.url ?? SITE;
  let enviado = false;

  if (canal === "email" || canal === "both") {
    const chave = Deno.env.get("BREVO_API_KEY"), remetente = Deno.env.get("ALERT_SENDER_EMAIL");
    const para = await emailDoUsuario(db, a.user_id);
    if (chave && remetente && para) {
      const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 8px">🏨 ${esc(nome)} ${esc(TITULO[motivo])}</h1>
<p style="font-size:16px;margin:0 0 16px">${esc(resumo)}${a.target_price ? ` · seu alvo: ${brl(a.target_price)} ${rotulo}` : ""}</p>
${r.promo_text ? `<p style="background:#fef3c7;padding:10px;border-radius:8px;font-size:14px">Promoção no site oficial: ${esc(r.promo_text)}</p>` : ""}
<p><a href="${esc(link)}" style="display:inline-block;background:#15803d;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir oferta</a></p>
${oficial?.url && oficial.url !== link ? `<p style="font-size:14px"><a href="${esc(oficial.url)}" style="color:#3b82f6">Reservar no site oficial</a></p>` : ""}
<p style="font-size:13px;margin-top:24px"><a href="${SITE}/hoteis" style="color:#3b82f6">Gerenciar meus alertas de hotel</a></p>
<p style="font-size:12px;color:#888">Preços de referência; confirme o valor final, taxas, pensão e cancelamento no site antes de reservar.</p>
</div></body></html>`;
      try {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": chave, "Content-Type": "application/json", accept: "application/json" },
          body: JSON.stringify({ sender: { email: remetente, name: "Alerta de Viagem" }, to: [{ email: para }], subject: `🏨 ${nome}: ${resumo}`, htmlContent: html }),
        });
        if (res.ok) enviado = true; else console.error(`Brevo hotel ${res.status}: ${(await res.text()).slice(0, 200)}`);
      } catch (e) { console.error("Brevo hotel:", e instanceof Error ? e.message : e); }
    } else console.error(`Alerta de hotel ${a.id}: e-mail não configurado.`);
  }

  if ((canal === "whatsapp" || canal === "both") && prof?.whatsapp_phone && prof?.callmebot_apikey) {
    const texto = `🏨 Alerta de Viagem: ${nome} ${TITULO[motivo]}\n${resumo}${a.target_price ? ` (alvo ${brl(a.target_price)} ${rotulo})` : ""}${r.promo_text ? `\nPromoção: ${r.promo_text}` : ""}\n${link}\nConfirme o valor final no site.\n${SITE}/hoteis`;
    try {
      const res = await fetch(`https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(String(prof.whatsapp_phone).replace(/^\+/, ""))}&text=${encodeURIComponent(texto)}&apikey=${encodeURIComponent(prof.callmebot_apikey)}`);
      const t = await res.text();
      if (res.ok && !/error|invalid/i.test(t)) enviado = true; else console.error(`CallMeBot hotel ${a.id}: ${res.status} ${t.slice(0, 200)}`);
    } catch (e) { console.error("CallMeBot hotel:", e instanceof Error ? e.message : e); }
  }
  return enviado;
}

// deno-lint-ignore no-explicit-any
async function processarAlerta(db: Db, a: any, notificar: boolean): Promise<Resultado | { error: string }> {
  const hoje = ymd(new Date());
  const limite = ultimoCheckin(a);
  if (limite && limite < hoje) {
    await db.from("hotel_alerts").update({ status: "expired", last_error: "As datas do alerta já passaram." }).eq("id", a.id);
    return { error: "As datas do alerta já passaram." };
  }
  const { data: hotel } = await db.from("hotels").select("*").eq("id", a.hotel_id).maybeSingle();
  if (!hotel) return { error: "Hotel não encontrado" };
  const agoraMs = Date.now();
  const proxima = new Date(agoraMs + (FREQ_MS[a.frequency] ?? FREQ_MS["12h"])).toISOString();
  try {
    const r = await buscar(db, hotel, pedidoDoAlerta(a));
    const melhor = melhorPreco(r.ofertas, a.target_type);
    const valor = melhor ? (a.target_type === "total" ? melhor.price_total : melhor.price_night) : null;
    const update: Record<string, unknown> = {
      last_checked_at: r.checked_at, next_check_at: proxima, fail_count: 0, last_error: null,
      last_result: { ofertas: r.ofertas, erros: r.erros, fontes: r.fontes, combinacoes: r.combinacoes },
      last_promo_text: r.promo_text,
    };
    if (valor != null) update.last_price = valor;
    const comPreco = r.ofertas.filter((o) => o.price_total != null).sort((x, y) => x.price_total! - y.price_total!).slice(0, 10);
    if (comPreco.length) {
      await db.from("hotel_price_history").insert(comPreco.map((o) => ({
        alert_id: a.id, checked_at: r.checked_at, source: o.source, source_type: o.tipo, check_in: o.check_in, check_out: o.check_out,
        price_total: o.price_total, price_night: o.price_night, currency: o.currency, url: o.url, promo_text: o.promo_text,
      })));
    }
    const motivo = notificar ? motivoAviso(a, valor, r.promo_text, agoraMs) : null;
    if (motivo && await avisar(db, a, hotel, r, melhor, motivo)) {
      update.last_notified_at = new Date().toISOString();
      update.last_notified_price = valor;
    }
    await db.from("hotel_alerts").update(update).eq("id", a.id);
    return r;
  } catch (e) {
    const falhas = (a.fail_count ?? 0) + 1;
    const msg = e instanceof Error ? e.message.slice(0, 200) : "falha desconhecida";
    console.error(`Alerta de hotel ${a.id}:`, msg);
    await db.from("hotel_alerts").update({
      fail_count: falhas, last_error: msg, last_checked_at: new Date().toISOString(), next_check_at: proxima,
      ...(falhas >= MAX_FALHAS ? { status: "error" } : {}),
    }).eq("id", a.id);
    return { error: "Falha ao buscar" };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const { url, anon, db } = clientes();
  const quem = await quemChamou(req, url, anon);
  if (!quem) return json({ error: "Não autorizado" }, 401);

  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { if (req.method === "POST") body = await req.json(); } catch { body = {}; }

  if (body?.preview) {
    if (quem === "anon") return json({ error: "Entre na sua conta." }, 401);
    const p = body.preview;
    const erro = validarPedido(p);
    if (erro) return json({ error: erro }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(String(p.hotel_id ?? ""))) return json({ error: "hotel_id inválido" }, 400);
    const { data: hotel } = await db.from("hotels").select("*").eq("id", p.hotel_id).maybeSingle();
    if (!hotel || hotel.user_id !== quem) return json({ error: "Hotel não encontrado" }, 404);
    const pedido: PedidoBusca = {
      search_mode: p.search_mode === "flexible" ? "flexible" : "exact", check_in: p.check_in, check_out: p.check_out,
      depart_from: p.depart_from, depart_to: p.depart_to, nights_min: p.nights_min, nights_max: p.nights_max, weekends: !!p.weekends,
      adults: p.adults, children_ages: p.children_ages ?? [], rooms: p.rooms,
    };
    try { return json(await buscar(db, hotel, pedido)); }
    catch (e) { console.error("preview hotel:", e instanceof Error ? e.message : e); return json({ error: "Falha ao buscar" }, 500); }
  }

  if (body?.alert_id) {
    if (quem === "anon") return json({ error: "Entre na sua conta." }, 401);
    if (!/^[0-9a-f-]{36}$/i.test(String(body.alert_id))) return json({ error: "alert_id inválido" }, 400);
    const { data: a } = await db.from("hotel_alerts").select("*").eq("id", body.alert_id).maybeSingle();
    if (!a || a.user_id !== quem) return json({ error: "Alerta não encontrado" }, 404);
    const r = await processarAlerta(db, a, true);
    return json(r, "error" in r ? 502 : 200);
  }

  // Agendador (cron a cada hora): alertas ativos vencidos, os mais atrasados primeiro.
  const resumo = { verificados: 0, erros: 0 };
  const { data: alertas, error } = await db.from("hotel_alerts").select("*").eq("status", "active")
    .or(`next_check_at.is.null,next_check_at.lte.${new Date().toISOString()}`)
    .order("next_check_at", { ascending: true, nullsFirst: true }).limit(POR_EXECUCAO);
  if (error) return json({ error: error.message }, 500);
  for (const a of alertas ?? []) {
    const r = await processarAlerta(db, a, true);
    if ("error" in r) resumo.erros++; else resumo.verificados++;
  }
  console.log("Hotéis:", JSON.stringify(resumo));
  return json(resumo);
});
