// Envio pelo CallMeBot, um só para as 3 seções. Falha passageira do servidor deles (403/5xx, vista em 29/12/2026) ganha
// mais uma tentativa; chave recusada ou limite não. Só conta como enviado com a confirmação da fila.
export async function enviarWhatsApp(phone: string, key: string, text: string, buscar: typeof fetch = fetch, espera = 6000): Promise<{ ok: boolean; status: number; corpo: string }> {
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(String(phone).replace(/^\+/, ""))}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(key)}`;
  for (let vez = 1; ; vez++) {
    const r = await buscar(url), corpo = await r.text();
    if (vez === 1 && (r.status === 403 || r.status >= 500)) { await new Promise((x) => setTimeout(x, espera)); continue; }
    return { ok: r.ok && /queued|message sent/i.test(corpo) && !/error|invalid|too many|wait/i.test(corpo), status: r.status, corpo };
  }
}
