// Partes puras (sem banco nem navegador) da atualização remota e do registro de erros do app.
// Testadas em tests/appRemoto.test.ts.

export interface ControleApp { build_minimo: string | null; mensagem: string | null; alterado_em?: string }
export type SituacaoVersao = { tipo: "atual" } | { tipo: "nova"; publicada: string; mensagem: string | null } | { tipo: "obrigatoria"; publicada: string | null; mensagem: string | null };

/** Carimbos "AAAAMMDD-HHMM" comparam em ordem alfabética = ordem de data. "dev" nunca é obrigado a atualizar. */
export function decidirAtualizacao(atual: string, publicada: string | null, controle: ControleApp | null): SituacaoVersao {
  if (atual === "dev") return { tipo: "atual" };
  const minimo = controle?.build_minimo ?? null;
  if (minimo && atual < minimo) return { tipo: "obrigatoria", publicada, mensagem: controle?.mensagem ?? null };
  if (publicada && publicada > atual) return { tipo: "nova", publicada, mensagem: controle?.mensagem ?? null };
  return { tipo: "atual" };
}

const RUIDO = [
  /^Script error\.?$/i,                // erro de script de outro domínio (sem detalhes, não é do app)
  /ResizeObserver loop/i,
  /chrome-extension:|moz-extension:|safari-extension:/i,
  /Non-Error promise rejection captured/i,
  /AbortError|The user aborted a request|signal is aborted/i,
  /Load failed$|Failed to fetch$|NetworkError when attempting/i, // queda de internet do celular
];

export function ehRuido(mensagem: string, detalhe = ""): boolean {
  return RUIDO.some((r) => r.test(mensagem) || r.test(detalhe));
}

/** Remove e-mails e números longos (telefone, chave) da mensagem antes de enviar. */
export function limparDados(t: string): string {
  return t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]").replace(/\+?\d[\d\s-]{8,}\d/g, "[número]");
}

/** Resumo do aparelho, sem identificar a pessoa. */
export function resumoAparelho(ua: string): string {
  const so = /iPhone|iPad/.test(ua) ? `iOS ${(ua.match(/OS (\d+)[_.](\d+)/) ?? []).slice(1, 3).join(".")}`
    : /Android/.test(ua) ? `Android ${(ua.match(/Android (\d+(?:\.\d+)?)/) ?? [])[1] ?? ""}`
    : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "outro";
  const nav = /CriOS|Chrome\//.test(ua) && !/Edg/.test(ua) ? "Chrome" : /Edg/.test(ua) ? "Edge" : /FxiOS|Firefox/.test(ua) ? "Firefox"
    : /Safari/.test(ua) ? "Safari" : "outro";
  return `${so.trim()} · ${nav}`;
}
