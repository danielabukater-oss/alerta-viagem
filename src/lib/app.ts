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

/** A barra de baixo aparece no celular (site ou app) e sempre no app instalado; no computador ficam os botões do topo. */
export function temBarra(): boolean {
  if (typeof window === "undefined") return false;
  return estaInstalado() || !!window.matchMedia?.("(max-width: 767px)").matches;
}

/** Marca <html> para o CSS: "modo-app" (instalado, tela cheia) e "tem-barra" (barra de baixo visível). */
function marcarModoApp() {
  document.documentElement.classList.toggle("modo-app", estaInstalado());
  document.documentElement.classList.toggle("tem-barra", temBarra());
}

/** Depois de "Atualizar versão" a página abre com ?atualizado=...: tira da barra de endereço. */
function limparMarcaAtualizacao() {
  const u = new URL(location.href);
  if (!u.searchParams.has("atualizado")) return;
  u.searchParams.delete("atualizado");
  history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash);
}

/** Toque na notificação abre "/hoteis?aba=alertas": a seção já entra em Meus alertas e o endereço fica limpo. */
function abrirAbaDaNotificacao() {
  const u = new URL(location.href);
  if (u.searchParams.get("aba") !== "alertas") return;
  const secao = u.pathname.replace(/\/$/, "").endsWith("/hoteis") ? "hoteis" : u.pathname.replace(/\/$/, "").endsWith("/cruzeiros") ? "cruzeiros" : "passagens";
  u.searchParams.delete("aba");
  history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash);
  sessionStorage.setItem(`${secao}-aba`, "alertas");
}

/** Abriu o app: tira o número do ícone e os avisos que já estão na tela. */
async function limparAvisos() {
  if (document.visibilityState !== "visible") return;
  try {
    await (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.();
    const reg = await navigator.serviceWorker?.getRegistration();
    (await reg?.getNotifications())?.forEach((n) => { if (n.tag !== "teste") n.close(); });
  } catch { /* aparelho sem suporte */ }
}

export function iniciarApp() {
  if (typeof window === "undefined") return;
  marcarModoApp();
  for (const q of ["(display-mode: standalone)", "(max-width: 767px)"]) {
    try { window.matchMedia?.(q).addEventListener?.("change", marcarModoApp); } catch { /* navegador antigo */ }
  }
  try { limparMarcaAtualizacao(); } catch { /* segue */ }
  try { abrirAbaDaNotificacao(); } catch { /* segue */ }
  void limparAvisos();
  document.addEventListener("visibilitychange", () => void limparAvisos());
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

/** A barra de baixo está visível? Reage a girar o aparelho, mudar o tamanho da janela ou abrir como app. */
export function useTemBarra(): boolean {
  const [tem, setTem] = useState(temBarra);
  useEffect(() => {
    const mqs = ["(display-mode: standalone)", "(max-width: 767px)"].map((q) => window.matchMedia?.(q));
    const f = () => setTem(temBarra());
    mqs.forEach((mq) => mq?.addEventListener?.("change", f));
    return () => mqs.forEach((mq) => mq?.removeEventListener?.("change", f));
  }, []);
  return tem;
}

// ---------------- Convite "Baixe o app" (primeira visita) ----------------

const CHAVE_CONVITE = "convite-app-dispensado";
/** Aparece na primeira visita e continua até a pessoa instalar ou tocar em "Agora não". */
export function conviteDispensado(): boolean {
  try { return localStorage.getItem(CHAVE_CONVITE) === "1"; } catch { return false; }
}
export function dispensarConvite() {
  try { localStorage.setItem(CHAVE_CONVITE, "1"); } catch { /* sem armazenamento: volta na próxima visita */ }
}
