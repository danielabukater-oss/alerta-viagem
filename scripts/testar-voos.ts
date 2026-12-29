import { criarFontesHotel } from "../supabase/functions/_shared/precoHotel";
import { ehBooking, idBooking, linkBooking } from "../supabase/functions/_shared/linkHotel";
const f = criarFontesHotel({ brightdata: process.env.BRIGHTDATA_API_KEY, zona: process.env.BRIGHTDATA_ZONE });
for (const [n, c, a, b, k] of [["Hotel Portal de Barequeçaba", "São Sebastião", "2027-01-13", "2027-01-16", [5, 8]], ["Hotel Portal de Barequeçaba", "São Sebastião", "2027-01-13", "2027-01-17", []], ["Ibis Santos Valongo", "Santos", "2027-03-12", "2027-03-15", []]] as [string, string, string, string, number[]][]) {
  const p = { check_in: a, check_out: b, adults: 2, children_ages: k, rooms: 1 };
  const r = await f.consultar("brightdata", n, c, p);
  console.log(`» ${n} ${a} ${b} +${k.length} ${r.erro ?? "ok"}`);
  for (const t of r.tarifas) console.log("P", t.site, t.diaria, t.total, ehBooking(t.site) ? linkBooking({ name: n, city: c }, p, idBooking(t.url)) : (t.url ?? "").slice(0, 160));
}
