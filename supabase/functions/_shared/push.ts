// Aviso na tela do celular para as 3 seções. Vai ALÉM do e-mail/WhatsApp, para todo aparelho ligado em Conta › Notificações.
import { SITE } from "./ambiente.ts";
import type { Aviso, Secao } from "./avisoPuro.ts";
import { enviarPush, novoParVapid, type Aparelho, type ParVapid } from "./pushPuro.ts";

export interface Mensagem extends Aviso { /** agrupa: um aviso novo do mesmo alerta troca o antigo */ tag: string; /** página do site, sem barra no início */ pagina: string; /** link de compra (botão no Android) */ compra?: string | null }
// deno-lint-ignore no-explicit-any
type Banco = any;

/** Chaves do servidor: criadas uma única vez e guardadas só no banco (trocar a chave desligaria todos os celulares). */
export async function parVapid(admin: Banco): Promise<ParVapid> {
  const ler = async () => { const { data, error } = await admin.from("segredos_internos").select("valor").eq("chave", "vapid").maybeSingle(); if (error) throw new Error(error.message); return data?.valor ? JSON.parse(data.valor) as ParVapid : null; };
  const ja = await ler();
  if (ja) return ja;
  await admin.from("segredos_internos").upsert({ chave: "vapid", valor: JSON.stringify(await novoParVapid()) }, { onConflict: "chave", ignoreDuplicates: true });
  const par = await ler();
  if (!par) throw new Error("chave de notificação indisponível");
  return par;
}

/** Envia a todos os aparelhos da pessoa. Aparelho que não existe mais (404/410) sai da lista. */
export async function enviarAosAparelhos(admin: Banco, userId: string, m: Mensagem): Promise<{ total: number; enviados: number; codigos: number[] }> {
  const { data } = await admin.from("push_aparelhos").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  const lista = (data ?? []) as (Aparelho & { id: string })[];
  if (!lista.length) return { total: 0, enviados: 0, codigos: [] };
  const par = await parVapid(admin);
  const texto = JSON.stringify({ titulo: m.titulo.slice(0, 120), corpo: m.corpo.slice(0, 400), secao: m.secao, cartao: m.cartao, tag: m.tag, pagina: m.pagina, compra: m.compra && m.compra.startsWith("https://") && m.compra.length < 1500 ? m.compra : null });
  const codigos = await Promise.all(lista.map((a) => enviarPush(a, texto, par, SITE).catch(() => 0)));
  const mortos = lista.filter((_, i) => codigos[i] === 404 || codigos[i] === 410).map((a) => a.id);
  if (mortos.length) await admin.from("push_aparelhos").delete().in("id", mortos);
  return { total: lista.length, enviados: codigos.filter((c) => c >= 200 && c < 300).length, codigos };
}

/** Aviso de um alerta. Nunca derruba a verificação de preços: qualquer falha vira "não enviado". */
export async function avisarNoCelular(admin: Banco, userId: string | null, alertaId: string, m: Omit<Mensagem, "tag">): Promise<boolean> {
  if (!userId) return false;
  const secao: Secao = m.secao;
  try {
    const { data: p } = await admin.from("profiles").select("push_secoes").eq("user_id", userId).maybeSingle();
    if (p?.push_secoes && !p.push_secoes.includes(secao)) return false;
    const r = await enviarAosAparelhos(admin, userId, { ...m, tag: alertaId });
    if (!r.total) return false;
    await admin.from("notification_log").insert({ user_id: userId, site: secao === "passagens" ? "voo" : secao === "hoteis" ? "hotel" : "cruzeiro", alert_id: alertaId, channel: "celular", ok: r.enviados > 0, reply: `${r.enviados} de ${r.total} aparelho(s): ${r.codigos.join(", ")}` }).then(() => {}, () => {});
    return r.enviados > 0;
  } catch (e) { console.error(`Celular ${alertaId}:`, e instanceof Error ? e.message : e); return false; }
}
