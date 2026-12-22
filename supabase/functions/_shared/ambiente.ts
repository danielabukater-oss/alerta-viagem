// Endereço do site e chaves do Supabase, num lugar só para todas as funções.
// Chaves: usa as novas (publishable/secret) quando o projeto só tiver elas; as antigas (anon/service_role)
// serão desativadas pelo Supabase em 2027.
function chaveNova(variavel: string): string | undefined {
  try { return JSON.parse(Deno.env.get(variavel) ?? "{}").default; } catch { return undefined; }
}
export const SITE = (Deno.env.get("SITE_URL") ?? "https://danielabukater-oss.github.io/alerta-viagem").replace(/\/+$/, "");
export const CHAVE_PUBLICA = Deno.env.get("SUPABASE_ANON_KEY") || chaveNova("SUPABASE_PUBLISHABLE_KEYS") || "";
export const CHAVE_SERVIDOR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || chaveNova("SUPABASE_SECRET_KEYS") || "";
