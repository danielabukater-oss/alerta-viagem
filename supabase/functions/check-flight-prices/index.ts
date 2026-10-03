import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

const FREQ_MS: Record<string, number> = { "6h": 6 * 3600e3, "12h": 12 * 3600e3, "24h": 24 * 3600e3 };
const DAY = 24 * 3600e3;

const REGIONS: Record<string, string[]> = {
  EUROPA: ["LIS", "OPO", "MAD", "BCN", "PAR", "ROM", "MIL", "VCE", "LON", "DUB", "AMS", "BRU", "FRA", "MUC", "BER", "ZRH", "VIE", "PRG", "BUD", "ATH"],
  EUA: ["MIA", "FLL", "ORL", "NYC", "BOS", "WAS", "ATL", "CHI", "DFW", "HOU", "LAS", "LAX", "SFO"],
  MEXICO: ["MEX", "CUN", "GDL", "SJD"],
  CANADA: ["YTO", "YMQ", "YVR"],
  CARIBE: ["PUJ", "SDQ", "HAV", "AUA", "CUR", "MBJ", "NAS", "SJU"],
  AMERICA_DO_SUL: ["BUE", "SCL", "LIM", "BOG", "MDE", "CTG", "MVD", "ASU", "UIO"],
  ASIA: ["TYO", "SEL", "BKK", "SIN", "HKG", "KUL", "BJS", "SHA"],
  ORIENTE_MEDIO: ["DXB", "DOH", "IST", "TLV", "CAI"],
  BRASIL: ["SAO", "RIO", "BSB", "SSA", "REC", "FOR", "NAT", "MCZ", "FLN", "POA", "BEL", "MAO"],
};
const REGION_LABEL: Record<string, string> = {
  EUROPA: "Europa", EUA: "Estados Unidos", MEXICO: "México", CANADA: "Canadá", CARIBE: "Caribe",
  AMERICA_DO_SUL: "América do Sul", ASIA: "Ásia", ORIENTE_MEDIO: "Oriente Médio", BRASIL: "Brasil",
};

type Offer = { destination: string; city: string; depart_at: string | null; return_at: string | null; days: number | null; price: number; airline: string | null; transfers: number; link: string };
type MonthStat = { month: string; avg: number; min: number; samples: number };

const brl = (n: number) => `R$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const dayDiff = (a: string, b: string) => Math.round((new Date(b.slice(0, 10)).getTime() - new Date(a.slice(0, 10)).getTime()) / DAY);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()!); }));
}

function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  const end = to.slice(0, 7);
  while (true) {
    const k = `${y}-${String(m).padStart(2, "0")}`;
    out.push(k);
    if (k >= end || out.length > 12) break;
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

const cityNames = new Map<string, string>();
async function cityName(code: string) {
  if (cityNames.has(code)) return cityNames.get(code)!;
  try {
    const r = await fetch(`https://autocomplete.travelpayouts.com/places2?term=${code}&locale=pt&types[]=city&types[]=airport`);
    const d = await r.json();
    const hit = (Array.isArray(d) ? d : []).find((p: any) => p.code === code) ?? d?.[0];
    const name = hit ? (hit.type === "airport" ? hit.city_name || hit.name : hit.name) : code;
    cityNames.set(code, name);
    return name;
  } catch { return code; }
}

async function processAlert(supabase: any, a: any, tpToken: string, opts: { notify: boolean; brevoKey?: string; sender?: string }) {
  const dests: string[] = a.destination_type === "region" ? (REGIONS[a.destination] ?? []) : [a.destination];
  const maxStops = a.max_stops && a.max_stops !== "any" ? Number(a.max_stops) : null;
  const raw: { price: number; month: string }[] = [];
  let offers: Offer[] = [];
  const toOffer = (o: any, dest: string): Offer => ({
    destination: o.destination ?? dest, city: "", depart_at: o.departure_at?.slice(0, 10) ?? null,
    return_at: o.return_at?.slice(0, 10) ?? null,
    days: o.return_at && o.departure_at ? dayDiff(o.departure_at, o.return_at) : null,
    price: Number(o.price), airline: o.airline ?? null, transfers: o.transfers ?? 0,
    link: o.link ? `https://www.aviasales.com${o.link}` : "https://www.aviasales.com",
  });

  let windowMonths: string[];
  if (a.search_mode === "flexible" && a.depart_from && a.depart_to) {
    windowMonths = monthsBetween(a.depart_from, a.depart_to);
    const tasks = dests.flatMap((d) => windowMonths.map((m) => ({ d, m })));
    await pool(tasks, 4, async ({ d, m }) => {
      try {
        const p = new URLSearchParams({ origin: a.origin, destination: d, departure_at: m, currency: "brl", sorting: "price", limit: "1000", one_way: a.trip_days ? "false" : "true", token: tpToken });
        const res = await fetch(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${p}`);
        if (!res.ok) { console.error(`TP ${res.status} ${a.origin}-${d} ${m}`); return; }
        const body = await res.json();
        for (const o of Array.isArray(body?.data) ? body.data : []) {
          const dep = String(o.departure_at ?? "").slice(0, 10);
          if (!dep) continue;
          raw.push({ price: Number(o.price), month: dep.slice(0, 7) });
          if (dep < a.depart_from || dep > a.depart_to) continue;
          if (maxStops != null && (o.transfers ?? 0) > maxStops) continue;
          const off = toOffer(o, d);
          if (a.trip_days) {
            if (off.days == null) continue;
            const flex = Number(a.trip_days_flex ?? 1);
            if (off.days < a.trip_days - flex || off.days > a.trip_days + flex) continue;
          }
          offers.push(off);
        }
      } catch (e) { console.error(`Erro destino ${d}:`, e instanceof Error ? e.message : e); }
    });
  } else {
    windowMonths = a.departure_date ? [a.departure_date.slice(0, 7)] : [];
    await pool(dests, 4, async (d) => {
      try {
        const p = new URLSearchParams({ origin: a.origin, destination: d, currency: "brl", sorting: "price", unique: "false", limit: "30", one_way: a.return_date ? "false" : "true", token: tpToken });
        if (a.departure_date) p.set("departure_at", a.departure_date);
        if (a.return_date) p.set("return_at", a.return_date);
        if (a.max_stops === "0") p.set("direct", "true");
        const res = await fetch(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${p}`);
        if (!res.ok) { console.error(`TP ${res.status} ${a.origin}-${d}`); return; }
        const body = await res.json();
        for (const o of Array.isArray(body?.data) ? body.data : []) {
          const dep = String(o.departure_at ?? "").slice(0, 10);
          raw.push({ price: Number(o.price), month: dep.slice(0, 7) });
          if (maxStops != null && (o.transfers ?? 0) > maxStops) continue;
          offers.push(toOffer(o, d));
        }
      } catch (e) { console.error(`Erro destino ${d}:`, e instanceof Error ? e.message : e); }
    });
  }

  // Preço médio do mês
  let monthStats: MonthStat[] = [];
  const statsFrom = (rows: { price: number; month: string }[]) => windowMonths.map((m) => {
    const ps = rows.filter((r) => r.month === m && r.price > 0).map((r) => r.price);
    return ps.length ? { month: m, avg: Math.round(ps.reduce((s, x) => s + x, 0) / ps.length), min: Math.min(...ps), samples: ps.length } : null;
  }).filter(Boolean) as MonthStat[];
  monthStats = statsFrom(raw);
  if (!raw.length && windowMonths.length) {
    const fb: { price: number; month: string }[] = [];
    const tasks = dests.slice(0, 5).flatMap((d) => windowMonths.map((m) => ({ d, m })));
    await pool(tasks, 4, async ({ d, m }) => {
      try {
        const p = new URLSearchParams({ currency: "brl", origin: a.origin, destination: d, month: `${m}-01`, show_to_affiliates: "true", token: tpToken });
        const res = await fetch(`https://api.travelpayouts.com/v2/prices/month-matrix?${p}`);
        if (!res.ok) return;
        const body = await res.json();
        for (const o of Array.isArray(body?.data) ? body.data : []) {
          const v = Number(o.value ?? o.price);
          if (v > 0) fb.push({ price: v, month: String(o.depart_date ?? m).slice(0, 7) });
        }
      } catch (e) { console.error(`month-matrix ${d}:`, e instanceof Error ? e.message : e); }
    });
    monthStats = statsFrom(fb);
  }

  // Top 5 (um por destino+data)
  offers.sort((x, y) => x.price - y.price);
  const seen = new Set<string>();
  offers = offers.filter((o) => { const k = `${o.destination}|${o.depart_at}|${o.return_at}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
  for (const o of offers) o.city = await cityName(o.destination);

  const nowIso = new Date().toISOString();
  const update: Record<string, unknown> = { last_checked_at: nowIso, last_offers: offers, month_stats: monthStats };
  const best = offers[0];
  if (best) {
    update.last_price = best.price;
    await supabase.from("flight_price_history").insert({
      alert_id: a.id, price: best.price, airline: best.airline, stops: best.transfers, source: "travelpayouts",
      destination: best.destination, depart_at: best.depart_at, return_at: best.return_at, link: best.link,
    });
    const recently = a.last_notified_at && Date.now() - new Date(a.last_notified_at).getTime() < DAY;
    if (opts.notify && best.price <= Number(a.target_price) && !recently) {
      let prof: any = null;
      if (a.user_id) prof = (await supabase.from("profiles").select("*").eq("user_id", a.user_id).maybeSingle()).data;
      const ch = a.notify_channel ?? prof?.notify_channel ?? "email";
      const phone = prof?.whatsapp_phone ?? a.whatsapp_phone;
      const key = prof?.callmebot_apikey ?? a.callmebot_apikey;
      const top = offers.filter((o) => o.price <= Number(a.target_price)).slice(0, 3);
      let sent = false;
      if (ch === "email" || ch === "both") {
        if (opts.brevoKey && opts.sender) sent = (await sendEmail(opts.brevoKey, opts.sender, a, top)) || sent;
        else console.error(`Alerta ${a.id}: e-mail não configurado.`);
      }
      if (ch === "whatsapp" || ch === "both") sent = (await sendWhatsApp(a, phone, key, top)) || sent;
      if (sent) { update.last_notified_at = nowIso; update.status = "triggered"; }
    }
  }
  await supabase.from("flight_alerts").update(update).eq("id", a.id);
  return { offers, best_price: best?.price ?? null, month_stats: monthStats };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabase = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const tpToken = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  const brevoKey = Deno.env.get("BREVO_API_KEY") ?? undefined;
  const sender = Deno.env.get("ALERT_SENDER_EMAIL") ?? undefined;

  let body: any = {};
  try { if (req.method === "POST") body = await req.json(); } catch { body = {}; }
  const alertId = typeof body?.alert_id === "string" ? body.alert_id : null;
  if (alertId && !/^[0-9a-f-]{36}$/i.test(alertId)) return json({ error: "alert_id inválido" }, 400);

  if (!tpToken) {
    console.warn("TRAVELPAYOUTS_TOKEN ausente.");
    return json({ error: "TRAVELPAYOUTS_TOKEN ausente", offers: [], best_price: null, month_stats: [] }, alertId ? 503 : 200);
  }

  if (alertId) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Não autorizado" }, 401);
    const isAnon = token === anonKey;
    const { data: a, error } = await supabase.from("flight_alerts").select("*").eq("id", alertId).maybeSingle();
    if (error || !a) return json({ error: "Alerta não encontrado" }, 404);
    if (!isAnon) {
      const { data: u, error: ue } = await createClient(url, anonKey).auth.getUser(token);
      if (ue || !u?.user) return json({ error: "Não autorizado" }, 401);
      if (a.user_id !== u.user.id) return json({ error: "Proibido" }, 403);
    }
    try {
      const r = await processAlert(supabase, a, tpToken, { notify: !(isAnon && Number(a.target_price) < 10), brevoKey, sender });
      return json(r);
    } catch (e) {
      console.error(`Falha no alerta ${a.id}:`, e instanceof Error ? e.message : e);
      return json({ error: "Falha ao buscar" }, 500);
    }
  }

  // Cron: todos os ativos
  const summary = { checked: 0, skipped: 0, errors: 0 };
  const { data: alerts, error } = await supabase.from("flight_alerts").select("*").eq("status", "active");
  if (error) return json({ error: error.message }, 500);
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  for (const a of alerts ?? []) {
    const freq = FREQ_MS[a.frequency] ?? FREQ_MS["6h"];
    if (a.last_checked_at && now - new Date(a.last_checked_at).getTime() < freq) { summary.skipped++; continue; }
    const lastDay = a.search_mode === "flexible" ? a.depart_to : a.departure_date;
    if (lastDay && lastDay < today) {
      await supabase.from("flight_alerts").update({ status: "paused" }).eq("id", a.id);
      summary.skipped++; continue;
    }
    try { await processAlert(supabase, a, tpToken, { notify: true, brevoKey, sender }); summary.checked++; }
    catch (e) { console.error(`Falha no alerta ${a.id}:`, e instanceof Error ? e.message : e); summary.errors++; }
  }
  console.log("Resumo:", JSON.stringify(summary));
  return json(summary);
});

function routeLabel(a: any) {
  return `${a.origin} → ${a.destination_type === "region" ? REGION_LABEL[a.destination] ?? a.destination : a.destination}`;
}

async function sendEmail(key: string, sender: string, a: any, top: Offer[]) {
  const route = routeLabel(a);
  const rows = top.map((o) => `<tr><td style="padding:10px 0;border-top:1px solid #eee">
<strong>${esc(o.city || o.destination)} (${esc(o.destination)})</strong><br>
<span style="color:#666;font-size:13px">Ida ${fmt(o.depart_at)}${o.return_at ? ` · Volta ${fmt(o.return_at)}` : " · Só ida"}${o.days ? ` · ${o.days} dias` : ""}${o.airline ? ` · ${esc(o.airline)}` : ""} · ${o.transfers ? `${o.transfers} parada(s)` : "Direto"}</span></td>
<td style="padding:10px 0;border-top:1px solid #eee;text-align:right;white-space:nowrap"><strong style="color:#15803d">${brl(o.price)}</strong><br>
<a href="${esc(o.link)}" style="font-size:13px;color:#3b82f6">Ver oferta</a></td></tr>`).join("");
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 8px">O preço caiu!</h1>
<p style="font-size:16px;margin:0 0 16px">Encontramos tarifas dentro do seu alvo (${brl(a.target_price)}) para <strong>${esc(route)}</strong>:</p>
<table style="width:100%;font-size:15px;border-collapse:collapse">${rows}</table>
<p style="font-size:12px;color:#888;margin-top:24px">Preços de referência obtidos de fontes públicas; o valor final pode variar no site da companhia.</p>
</div></body></html>`;
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { email: sender, name: "Alerta de Passagens" }, to: [{ email: a.user_email }], subject: `${route} a partir de ${brl(top[0].price)} — abaixo do seu alvo`, htmlContent: html }),
    });
    if (!res.ok) { console.error(`Brevo ${res.status}: ${await res.text()}`); return false; }
    return true;
  } catch (e) { console.error("Brevo erro:", e instanceof Error ? e.message : e); return false; }
}

async function sendWhatsApp(a: any, phone: string | null, key: string | null, top: Offer[]) {
  try {
    if (!phone || !key) { console.error(`Alerta ${a.id}: WhatsApp sem telefone ou chave CallMeBot.`); return false; }
    const lines = top.map((o, i) => `${i + 1}) ${o.city || o.destination} ${fmt(o.depart_at)}${o.return_at ? `–${fmt(o.return_at)}` : ""} ${brl(o.price)} ${o.link}`).join("\n");
    const text = `Alerta de Passagens: ${routeLabel(a)} abaixo do seu alvo (${brl(a.target_price)})\n${lines}`;
    const res = await fetch(`https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(String(phone).replace(/^\+/, ""))}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(key)}`);
    const body = await res.text();
    if (!res.ok || /error|invalid/i.test(body)) { console.error(`CallMeBot falhou ${a.id}: ${res.status} ${body.slice(0, 200)}`); return false; }
    return true;
  } catch (e) { console.error(`CallMeBot erro ${a.id}:`, e instanceof Error ? e.message : e); return false; }
}
