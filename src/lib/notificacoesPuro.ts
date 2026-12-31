// Sem navegador nem banco: testado em tests/push.test.ts.
export type SituacaoPush = "instalar" | "sem-suporte" | "bloqueada" | "pronto";
export function situacaoPush(p: { aparelho: "iphone" | "android" | "outro"; instalado: boolean; suporta: boolean; permissao: NotificationPermission }): SituacaoPush {
  if (p.aparelho === "iphone" && !p.instalado) return "instalar"; // a Apple só libera no app da Tela de Início
  if (!p.suporta) return "sem-suporte";
  return p.permissao === "denied" ? "bloqueada" : "pronto";
}
