// Teste ao vivo do cadastro de hotel (GitHub › Actions › Testar busca de hotéis). Usa as chaves dos segredos e gasta 1 a 2 buscas da SerpApi por linha.
import { acharHotel } from "../supabase/functions/_shared/buscaHotel";
const linhas = (process.env.HOTEIS ?? "").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 10);
for (const l of linhas) {
  let n = 0; const ini = Date.now();
  const r = await acharHotel(l, { serp: process.env.SERPAPI_KEY, gemini: process.env.GEMINI_API_KEY, vaga: async () => { n++; return null; }, anotar: (t) => console.log("  aviso:", t) });
  console.log(`\n» ${l}\n  entendeu: ${JSON.stringify(r.entendido)} · ${n} busca(s) · ${Date.now() - ini} ms${r.motivo ? ` · ${r.motivo}` : ""}`);
  for (const h of r.hoteis) console.log(`  ${h.certo ? "✔" : "·"} ${h.nome} | ${h.endereco} | ${h.ta}`);
}
// Links: "nome|cidade" separados por ; (1 busca cada).
import { acharLinks } from "../supabase/functions/_shared/linksHotel";
for (const l of (process.env.LINKS ?? "").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 8)) {
  const [n, c] = l.split("|").map((x) => x.trim());
  const r = await acharLinks(n, c || null, { serp: process.env.SERPAPI_KEY, vaga: async () => null, ver: (x) => x.forEach((o) => console.log(`    - ${o.title} | ${o.link}`)) });
  console.log(`» ${l}\n  Booking: ${r.booking?.url ?? "não achou"}\n  Site: ${r.sites.join(" , ") || "não achou"}${r.motivo ? ` · ${r.motivo}` : ""}\n`);
}
// Preço de verdade (grátis): códigos do TripAdvisor separados por ; no mesmo período do acompanhamento automático.
import { periodoAutomatico } from "../src/lib/hotelAutomatico";
for (const k of (process.env.PRECOS ?? "").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 5)) {
  const { depart_from } = periodoAutomatico(new Date().toISOString().slice(0, 10));
  for (const i of [0, 1, 2]) {
    const d = (n: number) => new Date(Date.parse(`${depart_from}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10), ci = d(i * 28), co = d(i * 28 + 2);
    const j = await fetch(`https://data.xotelo.com/api/rates?hotel_key=${k}&chk_in=${ci}&chk_out=${co}&currency=BRL&adults=2&rooms=1`).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    console.log(`» ${k} ${ci}→${co}: ${(j?.result?.rates ?? []).map((r: { name: string; rate: number }) => `${r.name} R$ ${r.rate}`).join(" · ") || JSON.stringify(j?.error ?? "sem tarifa")}`);
  }
}
