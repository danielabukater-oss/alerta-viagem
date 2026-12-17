// Erros de login: separa "servidor fora do ar / sem internet" de "senha errada".
// Quando o banco do site (Lovable Cloud) fica pausado ou a internet cai, o Supabase devolve
// "Failed to fetch", status 0/5xx ou mensagem vazia — antes a tela dizia só "Não foi possível concluir",
// e a pessoa achava que a senha estava errada.

export function ehFalhaServidor(msg: string | null | undefined, status?: number): boolean {
  const m = (msg || "").toLowerCase().trim();
  if (status !== undefined && (status === 0 || status >= 500)) return true;
  if (!m || m === "{}") return true;
  return [
    "failed to fetch", "networkerror", "network request failed", "load failed", "fetch failed",
    "paused", "service unavailable", "timeout", "timed out", "upstream", "gateway", "authretryablefetcherror",
  ].some((t) => m.includes(t));
}
