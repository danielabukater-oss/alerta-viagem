// Registro remoto de erros do app (PWA e site): o que quebrar no celular/navegador de qualquer pessoa vai para
// public.app_erros pela função app_registrar_erro, e o Daniel vê na /gerencia (aba "App").
// Cuidados: no máximo 15 envios por sessão, o mesmo erro só uma vez, ignora ruído de navegador/extensões e
// nunca manda dados pessoais (só mensagem, pilha de código, página, versão e tipo de aparelho).
import { supabase } from "@/integrations/supabase/client";
import { BUILD_ATUAL } from "@/lib/versao";
import { estaInstalado } from "@/lib/app";
import { ehRuido, limparDados, resumoAparelho } from "@/lib/appPuro";

export { ehRuido, limparDados, resumoAparelho };

export type TipoErro = "erro" | "promessa" | "tela" | "relato" | "rede";

const enviados = new Set<string>();
let total = 0;

export async function registrarErro(tipo: TipoErro, mensagem: string, detalhe?: string | null): Promise<boolean> {
  const msg = limparDados(String(mensagem || "").slice(0, 500));
  const det = detalhe ? limparDados(String(detalhe).slice(0, 4000)) : null;
  if (!msg) return false;
  if (tipo !== "relato") {
    if (ehRuido(msg, det ?? "")) return false;
    const chave = `${tipo}|${msg}`;
    if (enviados.has(chave) || total >= 15) return false;
    enviados.add(chave);
    total++;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).rpc("app_registrar_erro", {
      p_tipo: tipo, p_mensagem: msg, p_detalhe: det, p_pagina: location.pathname,
      p_versao: BUILD_ATUAL, p_aparelho: resumoAparelho(navigator.userAgent), p_instalado: estaInstalado(),
    });
    return !error;
  } catch { return false; }
}

/** Liga a captura automática (chamado uma vez em main.tsx). */
export function iniciarRelatorioErros() {
  if (typeof window === "undefined") return;
  window.addEventListener("error", (e) => {
    const arquivo = e.filename ?? "";
    if (arquivo && !arquivo.startsWith(location.origin)) return; // erro de script de terceiros
    void registrarErro("erro", e.message || "erro sem mensagem", [e.error?.stack, arquivo && `${arquivo}:${e.lineno}:${e.colno}`].filter(Boolean).join("\n"));
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    const msg = r instanceof Error ? r.message : typeof r === "string" ? r : JSON.stringify(r ?? null);
    void registrarErro("promessa", msg || "promessa rejeitada", r instanceof Error ? r.stack : null);
  });
}
