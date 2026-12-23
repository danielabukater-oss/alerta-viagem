// Teste ao vivo do cadastro de hotel (GitHub › Actions › Testar busca de hotéis). Usa as chaves dos segredos e gasta 1 a 2 buscas da SerpApi por linha.
import { acharHotel } from "../supabase/functions/_shared/buscaHotel";
const linhas = (process.env.HOTEIS ?? "").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 10);
for (const l of linhas) {
  let n = 0; const ini = Date.now();
  const r = await acharHotel(l, { serp: process.env.SERPAPI_KEY, gemini: process.env.GEMINI_API_KEY, vaga: async () => { n++; return null; }, anotar: (t) => console.log("  aviso:", t) });
  console.log(`\n» ${l}\n  entendeu: ${JSON.stringify(r.entendido)} · ${n} busca(s) · ${Date.now() - ini} ms${r.motivo ? ` · ${r.motivo}` : ""}`);
  for (const h of r.hoteis) console.log(`  ${h.certo ? "✔" : "·"} ${h.nome} | ${h.endereco} | ${h.ta}`);
}
