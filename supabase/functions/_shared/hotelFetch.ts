// Acesso à rede e ao banco compartilhado pelas funções de hotel.
// Regras: no máximo 4 páginas por hotel por dia (tabela hotel_fetch_log) e respeito ao robots.txt.
import { createClient } from "npm:@supabase/supabase-js@2";
import { LIMITE_PAGINAS_DIA, USER_AGENT, robotsPermite } from "./hotelWeb.ts";

// deno-lint-ignore no-explicit-any
export type Db = any;

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

export function clientes() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  return { url, anon, db: createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!) as Db };
}

/** Devolve o id do usuário logado, "anon" para a chave pública (agendador) ou null. */
export async function quemChamou(req: Request, url: string, anon: string): Promise<string | "anon" | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  if (token === anon) return "anon";
  const { data, error } = await createClient(url, anon).auth.getUser(token);
  return error || !data?.user ? null : data.user.id;
}

export async function buscarTexto(url: string, ms = 12000, maxBytes = 1_500_000): Promise<{ status: number; texto: string; final: string }> {
  const r = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(ms),
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.6" },
  });
  const buf = new Uint8Array(await r.arrayBuffer());
  const texto = new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, maxBytes));
  return { status: r.status, texto, final: r.url || url };
}

const robotsCache = new Map<string, string | null>();
async function robotsDe(origem: string): Promise<string | null> {
  if (robotsCache.has(origem)) return robotsCache.get(origem)!;
  let t: string | null = null;
  try {
    const r = await buscarTexto(`${origem}/robots.txt`, 6000, 200_000);
    t = r.status === 200 ? r.texto : null;
  } catch { t = null; }
  robotsCache.set(origem, t);
  return t;
}

export type Leitura = { ok: true; html: string; final: string } | { ok: false; motivo: string };

/** Lê uma página do site do hotel respeitando robots.txt e o limite diário por hotel. */
export async function lerPaginaHotel(db: Db, hotelId: string, url: string): Promise<Leitura> {
  let u: URL;
  try { u = new URL(url); } catch { return { ok: false, motivo: "endereço inválido" }; }
  const hoje = new Date().toISOString().slice(0, 10);
  const { data: log } = await db.from("hotel_fetch_log").select("count, blocked_until, block_reason").eq("hotel_id", hotelId).eq("day", hoje).maybeSingle();
  if (log?.blocked_until && Date.parse(log.blocked_until) > Date.now()) return { ok: false, motivo: `site bloqueou a leitura (${log.block_reason ?? "bloqueio"}); só o link` };
  if ((log?.count ?? 0) >= LIMITE_PAGINAS_DIA) return { ok: false, motivo: `limite de ${LIMITE_PAGINAS_DIA} páginas por dia atingido; só o link` };
  if (!robotsPermite(await robotsDe(u.origin), u.pathname || "/")) return { ok: false, motivo: "robots.txt não permite leitura; só o link" };
  await db.from("hotel_fetch_log").upsert({ hotel_id: hotelId, day: hoje, count: (log?.count ?? 0) + 1 }, { onConflict: "hotel_id,day" });
  try {
    const r = await buscarTexto(u.toString());
    if (r.status === 403 || r.status === 429) {
      const amanha = new Date(Date.now() + 86400000).toISOString();
      await db.from("hotel_fetch_log").update({ blocked_until: amanha, block_reason: `HTTP ${r.status}` }).eq("hotel_id", hotelId).eq("day", hoje);
      return { ok: false, motivo: `site recusou a leitura (HTTP ${r.status}); só o link` };
    }
    if (r.status >= 400) return { ok: false, motivo: `site respondeu HTTP ${r.status}` };
    return { ok: true, html: r.texto, final: r.final };
  } catch (e) {
    return { ok: false, motivo: e instanceof Error && e.name === "TimeoutError" ? "site demorou demais" : "site não respondeu" };
  }
}

/** E-mail do dono do alerta (auth.users), via chave de serviço. */
export async function emailDoUsuario(db: Db, userId: string): Promise<string | null> {
  try {
    const { data } = await db.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch { return null; }
}
