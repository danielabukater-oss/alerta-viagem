// Atualização remota do app: cada publicação (GitHub Pages) gera um carimbo novo (__APP_BUILD__ + /version.json).
// O app aberto no celular confere de tempos em tempos; se houver versão nova, mostra o aviso "Atualizar".
// A /gerencia pode tornar a atualização OBRIGATÓRIA (app_settings 'app_controle'.build_minimo): quem estiver
// com versão mais antiga que o mínimo vê uma tela que só sai atualizando.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { caminho } from "@/lib/endereco";
import { decidirAtualizacao, type ControleApp, type SituacaoVersao } from "@/lib/appPuro";

export const BUILD_ATUAL: string = typeof __APP_BUILD__ !== "undefined" ? __APP_BUILD__ : "dev";

export { decidirAtualizacao };
export type { ControleApp, SituacaoVersao };

/** Lê a versão publicada agora (sem cache). Fora do site publicado (ou sem internet) devolve null. */
export async function versaoPublicada(): Promise<string | null> {
  try {
    const r = await fetch(`${caminho("version.json")}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j?.build === "string" ? j.build : null;
  } catch { return null; }
}

export async function lerControle(): Promise<ControleApp | null> {
  try {
    const { data } = await supabase.from("app_settings").select("value").eq("key", "app_controle").maybeSingle();
    return (data?.value as unknown as ControleApp | null) ?? null;
  } catch { return null; }
}

/**
 * Atualiza de verdade (site e app): pede ao service worker a versão nova, apaga os arquivos guardados
 * no celular (só a "casca" do app; login e alertas ficam no servidor) e abre a página de novo com um
 * endereço novo (?atualizado=...), para o navegador não reaproveitar a página antiga.
 */
/**
 * Espera o login terminar de carregar/renovar antes de recarregar a página. Sem isso, recarregar no meio da
 * renovação da sessão faz o servidor trocar a chave de acesso sem o celular guardar a nova — e na próxima
 * abertura o login some ("perdi o login de novo"). Limite de 5 s para nunca travar a atualização.
 */
export async function esperarLoginEstavel(limiteMs = 5000): Promise<void> {
  try {
    await Promise.race([
      supabase.auth.getSession(),
      new Promise((r) => setTimeout(r, limiteMs)),
    ]);
  } catch { /* segue */ }
}

export async function atualizarAgora(publicada?: string | null) {
  await esperarLoginEstavel();
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
  } catch { /* segue */ }
  try {
    if ("caches" in window) { const nomes = await caches.keys(); await Promise.all(nomes.map((n) => caches.delete(n))); }
  } catch { /* segue */ }
  const u = new URL(location.href);
  u.searchParams.set("atualizado", publicada || String(Date.now()));
  location.replace(u.toString());
}

export type ResultadoProcura = { tipo: "nova"; publicada: string } | { tipo: "atual" } | { tipo: "sem_resposta" };

/** Botão "Procurar atualização": confere a versão publicada agora. */
export async function procurarAtualizacao(): Promise<ResultadoProcura> {
  const [publicada, controle] = await Promise.all([versaoPublicada(), lerControle()]);
  if (!publicada) return { tipo: "sem_resposta" };
  const s = decidirAtualizacao(BUILD_ATUAL, publicada, controle);
  if (s.tipo === "atual") return { tipo: "atual" };
  return { tipo: "nova", publicada };
}

/** Confere ao abrir, ao voltar para o app e a cada 30 minutos. */
export function useVersaoApp() {
  const [situacao, setSituacao] = useState<SituacaoVersao>({ tipo: "atual" });
  const conferir = useCallback(async (aoAbrir = false) => {
    const [publicada, controle] = await Promise.all([versaoPublicada(), lerControle()]);
    const sit = decidirAtualizacao(BUILD_ATUAL, publicada, controle);
    // Ao abrir o site/app com versão publicada mais nova: atualiza sozinho UMA vez por versão (a pessoa ainda
    // não começou a mexer). Se mesmo assim não pegar, fica a faixa "Atualizar" e o botão "Atualizar versão".
    if (aoAbrir && sit.tipo !== "atual" && sit.publicada) {
      const chave = `av-auto-${sit.publicada}`;
      let ja = false;
      try { ja = sessionStorage.getItem(chave) === "1"; sessionStorage.setItem(chave, "1"); } catch { ja = true; }
      if (!ja) { void atualizarAgora(sit.publicada); return; }
    }
    setSituacao(sit);
  }, []);
  useEffect(() => {
    void conferir(true);
    const vis = () => { if (document.visibilityState === "visible") void conferir(); };
    document.addEventListener("visibilitychange", vis);
    const t = window.setInterval(() => void conferir(), 30 * 60 * 1000);
    return () => { document.removeEventListener("visibilitychange", vis); window.clearInterval(t); };
  }, [conferir]);
  return situacao;
}
