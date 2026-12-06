// Atualização remota do app: cada publicação no Lovable gera um carimbo novo (__APP_BUILD__ + /version.json).
// O app aberto no celular confere de tempos em tempos; se houver versão nova, mostra o aviso "Atualizar".
// A /gerencia pode tornar a atualização OBRIGATÓRIA (app_settings 'app_controle'.build_minimo): quem estiver
// com versão mais antiga que o mínimo vê uma tela que só sai atualizando.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { decidirAtualizacao, type ControleApp, type SituacaoVersao } from "@/lib/appPuro";

export const BUILD_ATUAL: string = typeof __APP_BUILD__ !== "undefined" ? __APP_BUILD__ : "dev";

export { decidirAtualizacao };
export type { ControleApp, SituacaoVersao };

/** Lê a versão publicada agora (sem cache). Fora do site publicado (ou sem internet) devolve null. */
export async function versaoPublicada(): Promise<string | null> {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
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

/** Recarrega já com a versão nova: pede ao service worker para se atualizar e abre a página de novo. */
export async function atualizarAgora() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
  } catch { /* segue */ }
  location.reload();
}

/** Confere ao abrir, ao voltar para o app e a cada 30 minutos. */
export function useVersaoApp() {
  const [situacao, setSituacao] = useState<SituacaoVersao>({ tipo: "atual" });
  const conferir = useCallback(async () => {
    const [publicada, controle] = await Promise.all([versaoPublicada(), lerControle()]);
    setSituacao(decidirAtualizacao(BUILD_ATUAL, publicada, controle));
  }, []);
  useEffect(() => {
    void conferir();
    const vis = () => { if (document.visibilityState === "visible") void conferir(); };
    document.addEventListener("visibilitychange", vis);
    const t = window.setInterval(() => void conferir(), 30 * 60 * 1000);
    return () => { document.removeEventListener("visibilitychange", vis); window.clearInterval(t); };
  }, [conferir]);
  return situacao;
}
