// Notificações na tela do celular (Conta › Notificações): liga/desliga ESTE aparelho.
import { supabase } from "@/integrations/supabase/client";
import { estaInstalado, tipoAparelho } from "@/lib/app";
import { resumoAparelho } from "@/lib/appPuro";
import { situacaoPush, type SituacaoPush } from "@/lib/notificacoesPuro";

export interface AparelhoLigado { id: string; endpoint: string; aparelho: string; created_at: string }
const CHAVE = "av-notificacoes"; // guarda a conta que ligou neste aparelho
const marcar = (v: string | null) => { try { if (v) localStorage.setItem(CHAVE, v); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ } };
const marcado = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };

export const lerSituacao = (): SituacaoPush => situacaoPush({
  aparelho: tipoAparelho(), instalado: estaInstalado(),
  suporta: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  permissao: "Notification" in window ? Notification.permission : "default",
});

const registro = () => navigator.serviceWorker.getRegistration();
export async function inscricaoAtual(): Promise<PushSubscription | null> {
  try { return (await (await registro())?.pushManager?.getSubscription()) ?? null; } catch { return null; }
}

const tabela = () => supabase.from("push_aparelhos" as never);
export async function lerAparelhos(): Promise<AparelhoLigado[]> {
  const { data, error } = await tabela().select("id, endpoint, aparelho, created_at").order("created_at");
  if (error) throw error;
  return (data ?? []) as unknown as AparelhoLigado[];
}
export async function tirarAparelho(id: string) {
  const { error } = await tabela().delete().eq("id", id);
  if (error) throw error;
}

async function cadastrar(userId: string) {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, nao) => setTimeout(() => nao(new Error("O app ainda está carregando. Feche, abra e tente de novo.")), 10_000))]);
  const { data, error } = await supabase.functions.invoke("notificacoes", { body: { acao: "chave" } });
  if (error || !data?.chave) throw new Error("Sem resposta do servidor. Tente de novo.");
  const b64 = String(data.chave).replace(/-/g, "+").replace(/_/g, "/");
  const chave = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  let s = await reg.pushManager.getSubscription();
  // Inscrição feita com outra chave não recebe nada: refaz.
  const antiga = s?.options.applicationServerKey ? new Uint8Array(s.options.applicationServerKey) : null;
  if (s && antiga && (antiga.length !== chave.length || antiga.some((x, i) => x !== chave[i]))) { await s.unsubscribe(); s = null; }
  s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  const j = s.toJSON();
  const { error: e } = await supabase.rpc("push_registrar" as never, { p_endpoint: s.endpoint, p_p256dh: j.keys?.p256dh ?? "", p_auth: j.keys?.auth ?? "", p_aparelho: resumoAparelho(navigator.userAgent) } as never);
  if (e) throw new Error("Não consegui cadastrar este aparelho. Tente de novo.");
  marcar(userId);
}

/** Precisa vir direto do toque da pessoa: o iPhone só mostra o pedido de permissão assim. */
export async function ligarNotificacoes(userId: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== "granted") return false;
  await cadastrar(userId);
  return true;
}
export async function desligarNotificacoes() {
  marcar(null);
  const s = await inscricaoAtual();
  if (!s) return;
  const { error } = await tabela().delete().eq("endpoint", s.endpoint);
  await s.unsubscribe().catch(() => false);
  if (error) throw error;
}
/** O celular às vezes troca o endereço sozinho: ao abrir o app, confere e recadastra quem já tinha ligado. */
export async function sincronizar(userId: string) {
  if (marcado() !== userId || lerSituacao() !== "pronto" || Notification.permission !== "granted") return;
  await cadastrar(userId).catch(() => {});
}
/** Ao sair da conta, este celular para de receber os avisos dela. Espera no máximo 3 s. */
export async function esquecerAoSair() {
  if (!marcado()) return;
  await Promise.race([desligarNotificacoes().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
}
