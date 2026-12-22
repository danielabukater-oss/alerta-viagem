// App instalável (PWA): registro do service worker e "Instalar app" no Android/iPhone.
import { useEffect, useState } from "react";
import { caminho } from "./endereco";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let eventoGuardado: EventoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/** Rodando como app instalado (tela cheia, sem barra do navegador)? */
export function estaInstalado(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Qual aparelho, para mostrar o passo a passo certo. */
export function tipoAparelho(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): "iphone" | "android" | "outro" {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))) return "iphone";
  if (/Android/i.test(ua)) return "android";
  return "outro";
}

/** No iPhone só o Safari instala app na tela inicial (Chrome/Instagram/WhatsApp abrem navegador interno). */
export function iphoneForaDoSafari(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): boolean {
  return tipoAparelho(ua) === "iphone" && /CriOS|FxiOS|EdgiOS|Instagram|FBAN|FBAV|WhatsApp|GSA\//i.test(ua);
}

/** Não registra dentro de outra página (iframe) nem em desenvolvimento, para não atrapalhar a edição. */
export function deveRegistrar(host: string, emIframe: boolean, producao: boolean): boolean {
  if (!producao || emIframe) return false;
  if (/^localhost$|^127\./.test(host)) return false;
  return true;
}

/**
 * Modo app (só no app instalado, tela cheia): marca <html class="modo-app"> para o CSS e a barra de baixo.
 * No navegador (site) nada muda.
 */
function marcarModoApp() {
  document.documentElement.classList.toggle("modo-app", estaInstalado());
}

/** Depois de "Atualizar versão" a página abre com ?atualizado=...: tira da barra de endereço. */
function limparMarcaAtualizacao() {
  const u = new URL(location.href);
  if (!u.searchParams.has("atualizado")) return;
  u.searchParams.delete("atualizado");
  history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash);
}

export function iniciarApp() {
  if (typeof window === "undefined") return;
  marcarModoApp();
  try { window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", marcarModoApp); } catch { /* navegador antigo */ }
  try { limparMarcaAtualizacao(); } catch { /* segue */ }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // guarda para o botão "Instalar app"
    eventoGuardado = e as EventoInstalar;
    avisar();
  });
  window.addEventListener("appinstalled", () => { eventoGuardado = null; avisar(); });
  let emIframe = true;
  try { emIframe = window.self !== window.top; } catch { emIframe = true; }
  if ("serviceWorker" in navigator && deveRegistrar(location.hostname, emIframe, import.meta.env.PROD)) {
    window.addEventListener("load", () => { navigator.serviceWorker.register(caminho("sw.js")).catch(() => {}); });
  }
}

/** Estado do botão "Instalar app". */
export function useInstalarApp() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  return {
    instalado: estaInstalado(),
    podeInstalarDireto: !!eventoGuardado,
    aparelho: tipoAparelho(),
    foraDoSafari: iphoneForaDoSafari(),
    instalar: async (): Promise<boolean> => {
      if (!eventoGuardado) return false;
      const ev = eventoGuardado;
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      eventoGuardado = null;
      avisar();
      return outcome === "accepted";
    },
  };
}

/** O app está aberto em tela cheia (instalado)? Reage se mudar. */
export function useModoApp(): boolean {
  const [modo, setModo] = useState(estaInstalado);
  useEffect(() => {
    const mq = window.matchMedia?.("(display-mode: standalone)");
    const f = () => setModo(estaInstalado());
    mq?.addEventListener?.("change", f);
    return () => mq?.removeEventListener?.("change", f);
  }, []);
  return modo;
}
