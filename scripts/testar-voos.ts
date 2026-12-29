import { criarFontesHotel } from "../supabase/functions/_shared/precoHotel";
const e = process.env;
for (const l of (e.HOTEIS || "").split(";").filter(Boolean)) {
  const [nome, cidade, ci, co, id] = l.split("|");
  const p = { check_in: ci, check_out: co, adults: 2, children_ages: id ? id.split(",").map(Number) : [], rooms: 1 };
  let cru: any;
  const f = criarFontesHotel({ brightdata: e.BRIGHTDATA_API_KEY, zona: e.BRIGHTDATA_ZONE }, (async (u: any, i: any) => { const r = await fetch(u, i); cru = await r.clone().json().catch(() => null); return r; }) as any);
  const r = await f.consultar("brightdata", nome, cidade, p);
  console.log(`\n» ${l} | ${r.erro ?? "ok"} | ${cru?.overview?.title}`);
  console.log("PEDIDO", JSON.stringify(cru?.overview?.requested));
  for (const x of (cru?.prices ?? []).slice(0, 6)) console.log("CRU", JSON.stringify(x).slice(0, 900));
  const link = cru?.prices?.[0]?.link;
  if (link) { const g = await fetch(link, { redirect: "manual" }).catch(() => null); console.log("LINK", g?.status, (g?.headers.get("location") ?? "").slice(0, 400)); }
}
