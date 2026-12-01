// Gerência do site: só daniel.abukater@gmail.com.
// O e-mail aqui serve apenas para mostrar o botão/página; a permissão real é checada
// no banco (função public.admin_is_admin, docs/sql/gerencia_admin.sql).
export const ADMIN_EMAIL = "daniel.abukater@gmail.com";

export const isAdminEmail = (email?: string | null) => (email ?? "").trim().toLowerCase() === ADMIN_EMAIL;

export const ACOES_ACESSO: Record<string, string> = {
  login: "Entrou",
  logout: "Saiu",
  user_signedup: "Criou conta",
  user_recovery_requested: "Pediu nova senha",
  user_updated_password: "Trocou a senha",
  user_deleted: "Conta excluída",
};
