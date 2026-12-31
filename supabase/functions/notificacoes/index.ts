// Conta › Notificações: { acao: "chave" } devolve a chave pública para o celular se cadastrar; { acao: "teste" } manda
// uma notificação de teste para os aparelhos da própria pessoa. Sempre com login.
import { createClient } from "npm:@supabase/supabase-js@2";
import { CHAVE_SERVIDOR } from "../_shared/ambiente.ts";
import { EXEMPLOS, montarAviso, type Secao } from "../_shared/avisoPuro.ts";
import { enviarAosAparelhos, parVapid } from "../_shared/push.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const testes = new Map<string, number[]>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, CHAVE_SERVIDOR);
    const { data: u } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!u?.user) return json({ error: "Faça login." }, 401);
    const { acao, secao } = await req.json().catch(() => ({}));
    if (acao === "chave") return json({ chave: (await parVapid(admin)).publica });
    if (acao === "teste") {
      const agora = Date.now(), feitos = (testes.get(u.user.id) ?? []).filter((t) => agora - t < 10 * 60e3);
      if (feitos.length >= 5) return json({ erro: "Muitos testes seguidos. Espere 10 minutos." });
      testes.set(u.user.id, [...feitos, agora]);
      const r = await enviarAosAparelhos(admin, u.user.id, { ...montarAviso(EXEMPLOS[secao as Secao] ?? EXEMPLOS.passagens), tag: "teste", pagina: "conta#notificacoes" });
      return json(r.enviados ? { ok: true, enviados: r.enviados } : { erro: r.total ? "O celular não recebeu. Desligue e ligue de novo a chave acima." : "Nenhum celular ligado nesta conta." });
    }
    return json({ error: "Pedido inválido." }, 400);
  } catch (e) { console.error("notificacoes:", e instanceof Error ? e.message : e); return json({ error: "Não deu certo agora. Tente de novo." }, 500); }
});
