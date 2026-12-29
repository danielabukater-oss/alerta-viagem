import { criarFontesHotel } from "../supabase/functions/_shared/precoHotel";
const e = process.env; void criarFontesHotel;
const pedir = async (q: string, ci: string, co: string, occ: string, crua = false) => {
  const base = `https://www.google.com/travel/hotels?${new URLSearchParams({ q, gl: "br", hl: "pt", brd_json: "1", brd_currency: "BRL" })}`;
  const u = crua ? `${base}&brd_dates=${ci},${co}&brd_occupancy=${occ}` : `${base}&${new URLSearchParams({ brd_dates: `${ci},${co}`, brd_occupancy: occ })}`;
  const r = await fetch("https://api.brightdata.com/request", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${e.BRIGHTDATA_API_KEY}` }, body: JSON.stringify({ zone: e.BRIGHTDATA_ZONE || "serp_api1", url: u, format: "raw" }) });
  const j: any = await r.json().catch(() => ({}));
  console.log(`\n» ${q} ${ci} ${co} occ=${occ} crua=${crua} HTTP ${r.status} ${JSON.stringify(j?.overview?.requested)}`);
  for (const x of j?.prices ?? []) { let l = decodeURIComponent(String(x.link)); l = (l.match(/group_children=\d+|childs=\d+|NumberOfChildren=\d+/) ?? [""])[0]; console.log("P", x.title, x.price?.value, x.price_with_tax?.value, l, (x.rooms ?? []).slice(0, 3).map((r: any) => `${r.title}:${r.price?.value}/${r.price_with_tax?.value}/${r.occupancy ?? r.max_occupancy ?? ""}`).join(";")); }
};
const H = "Hotel Portal de Barequeçaba São Sebastião";
await pedir(H, "2027-01-13", "2027-01-16", "2,5,8", true);
await pedir(H, "2027-01-13", "2027-01-16", "4");
await pedir(H, "2027-01-13", "2027-01-17", "2,5,8");
await pedir(H, "2027-01-01", "2027-01-04", "2,5,8");
await pedir(H, "2027-01-20", "2027-01-23", "2");
await pedir("Ibis Santos Valongo", "2027-03-12", "2027-03-15", "2,5,8", true);
for (const g of ["g303630", "g303631", "g1"]) for (const [a, b, c] of [["2027-01-13", "2027-01-16", "&age_of_children=5,8"], ["2027-01-13", "2027-01-16", ""], ["2027-01-13", "2027-01-17", ""], ["2027-01-13", "2027-01-14", ""]]) {
  const j = await fetch(`https://data.xotelo.com/api/rates?hotel_key=${g}-d4090167&chk_in=${a}&chk_out=${b}&currency=BRL&adults=2&rooms=1${c}`).then((r) => r.json()).catch((x) => ({ error: String(x) }));
  console.log("X", g, a, b, c, JSON.stringify(j).slice(0, 500));
}
