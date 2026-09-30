import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

const FREQ_MS: Record<string, number> = { "6h": 6 * 3600e3, "12h": 12 * 3600e3, "24h": 24 * 3600e3 };
const DAY = 24 * 3600e3;

const brl = (n: number) => `R$ ${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const tpToken = Deno.env.get("TRAVELPAYOUTS_TOKEN");
  const brevoKey = Deno.env.get("BREVO_API_KEY");
  const sender = Deno.env.get("ALERT_SENDER_EMAIL");

  const summary = { checked: 0, notified: 0, skipped: 0, errors: 0 };

  if (!tpToken) {
    console.warn("TRAVELPAYOUTS_TOKEN não configurado — nenhuma consulta de preço realizada.");
    return json({ ...summary, message: "TRAVELPAYOUTS_TOKEN ausente" });
  }
  if (!brevoKey || !sender) console.warn("BREVO_API_KEY ou ALERT_SENDER_EMAIL ausente — e-mails não serão enviados.");

  const { data: alerts, error } = await supabase.from("flight_alerts").select("*").eq("status", "active");
  if (error) {
    console.error("Erro ao ler alertas:", error.message);
    return json({ error: error.message }, 500);
  }

  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  for (const a of alerts ?? []) {
    const freq = FREQ_MS[a.frequency] ?? FREQ_MS["6h"];
    if (a.last_checked_at && now - new Date(a.last_checked_at).getTime() < freq) { summary.skipped++; continue; }
    if (a.departure_date && a.departure_date < today) {
      await supabase.from("flight_alerts").update({ status: "paused" }).eq("id", a.id);
      summary.skipped++; continue;
    }

    try {
      const params = new URLSearchParams({
        origin: a.origin, destination: a.destination, currency: "brl", sorting: "price",
        unique: "false", limit: "30", one_way: a.return_date ? "false" : "true", token: tpToken,
      });
      if (a.departure_date) params.set("departure_at", a.departure_date);
      if (a.return_date) params.set("return_at", a.return_date);
      if (a.max_stops === "0") params.set("direct", "true");

      const res = await fetch(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${params}`);
      const now2 = new Date().toISOString();
      if (!res.ok) {
        console.error(`Travelpayouts ${res.status} para ${a.origin}-${a.destination}: ${await res.text()}`);
        summary.errors++;
        continue;
      }
      const body = await res.json();
      let offers: any[] = Array.isArray(body?.data) ? body.data : [];
      const maxStops = a.max_stops && a.max_stops !== "any" ? Number(a.max_stops) : null;
      if (maxStops != null) offers = offers.filter((o) => (o.transfers ?? 0) <= maxStops);
      offers.sort((x, y) => x.price - y.price);
      const best = offers[0];

      if (!best) {
        await supabase.from("flight_alerts").update({ last_checked_at: now2 }).eq("id", a.id);
        summary.checked++;
        continue;
      }

      await supabase.from("flight_price_history").insert({
        alert_id: a.id, price: best.price, airline: best.airline ?? null,
        stops: best.transfers ?? null, duration_minutes: best.duration ?? best.duration_to ?? null, source: "travelpayouts",
      });

      const update: Record<string, unknown> = { last_price: best.price, last_checked_at: now2 };
      const recentlyNotified = a.last_notified_at && now - new Date(a.last_notified_at).getTime() < DAY;

      if (best.price <= Number(a.target_price) && !recentlyNotified) {
        const link = best.link ? `https://www.aviasales.com${best.link}` : "https://www.aviasales.com";
        const ch = a.notify_channel ?? "email";
        let sent = false;
        if (ch === "email" || ch === "both") {
          if (brevoKey && sender) sent = (await sendEmail(brevoKey, sender, a, best.price, link, best.airline)) || sent;
          else console.error(`Alerta ${a.id}: e-mail não configurado (BREVO_API_KEY/ALERT_SENDER_EMAIL).`);
        }
        if (ch === "whatsapp" || ch === "both") sent = (await sendWhatsApp(a, best.price, link)) || sent;
        if (sent) {
          update.last_notified_at = now2;
          update.status = "triggered";
          summary.notified++;
        }
      }

      await supabase.from("flight_alerts").update(update).eq("id", a.id);
      summary.checked++;
    } catch (e) {
      console.error(`Falha no alerta ${a.id}:`, e instanceof Error ? e.message : e);
      summary.errors++;
    }
  }

  console.log("Resumo:", JSON.stringify(summary));
  return json(summary);
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function sendEmail(key: string, sender: string, a: any, price: number, link: string, airline?: string) {
  const route = `${a.origin} → ${a.destination}`;
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px;color:#1a1d24">
<div style="max-width:520px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 8px">✈️ O preço caiu!</h1>
<p style="font-size:16px;margin:0 0 20px">Encontramos uma tarifa dentro do seu alvo para <strong>${esc(route)}</strong>.</p>
<table style="width:100%;font-size:15px;border-collapse:collapse">
<tr><td style="padding:6px 0;color:#666">Ida</td><td style="text-align:right">${fmt(a.departure_date)}</td></tr>
<tr><td style="padding:6px 0;color:#666">Volta</td><td style="text-align:right">${a.return_date ? fmt(a.return_date) : "Só ida"}</td></tr>
${airline ? `<tr><td style="padding:6px 0;color:#666">Companhia</td><td style="text-align:right">${esc(String(airline))}</td></tr>` : ""}
<tr><td style="padding:6px 0;color:#666">Preço encontrado</td><td style="text-align:right;font-weight:bold;color:#15803d;font-size:18px">${brl(price)}</td></tr>
<tr><td style="padding:6px 0;color:#666">Seu preço-alvo</td><td style="text-align:right">${brl(a.target_price)}</td></tr>
</table>
<p style="text-align:center;margin:28px 0 12px"><a href="${esc(link)}" style="background:#3b82f6;color:#fff;text-decoration:none;padding:14px 28px;border-radius:8px;font-weight:bold;display:inline-block">Ver oferta</a></p>
<p style="font-size:12px;color:#888;margin-top:24px">Preços de referência obtidos de fontes públicas; o valor final pode variar no site da companhia.</p>
</div></body></html>`;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: sender, name: "Alerta de Passagens" },
      to: [{ email: a.user_email }],
      subject: `✈️ ${route} por ${brl(price)} — abaixo do seu alvo`,
      htmlContent: html,
    }),
  });
  if (!res.ok) {
    console.error(`Brevo ${res.status}: ${await res.text()}`);
    return false;
  }
  return true;
}

async function sendWhatsApp(a: any, price: number, link: string) {
  try {
    if (!a.whatsapp_phone || !a.callmebot_apikey) {
      console.error(`Alerta ${a.id}: WhatsApp sem telefone ou chave CallMeBot.`);
      return false;
    }
    const text = `✈️ Alerta de Passagens: ${a.origin}→${a.destination}, ida ${fmt(a.departure_date)}${a.return_date ? `, volta ${fmt(a.return_date)}` : ""}, encontrado ${brl(price)} (seu alvo ${brl(a.target_price)}). ${link}`;
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(String(a.whatsapp_phone).replace(/^\+/, ""))}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(a.callmebot_apikey)}`;
    const res = await fetch(url);
    const body = await res.text();
    if (!res.ok || /error|invalid/i.test(body)) {
      console.error(`CallMeBot falhou no alerta ${a.id}: ${res.status} ${body.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (e) {
    console.error(`CallMeBot erro no alerta ${a.id}:`, e instanceof Error ? e.message : e);
    return false;
  }
}
