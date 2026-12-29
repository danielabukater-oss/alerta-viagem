import { allLinks } from "../src/lib/flightLinks";
import { linksComparacao } from "../src/lib/hotelBuscaLocal";
import { LINHAS, PROMOCOES, linksOrdenadosSaida, linksDeBusca } from "../src/lib/cruzeiros";
import { chromium } from "playwright";
const alvo = new Map<string, string>(), add = (n: string, u?: string | null) => { if (u && !/booking\.com|google\.com\/search|callmebot/.test(u) && ![...alvo.values()].includes(u)) alvo.set(n, u); };
for (const [k, u] of Object.entries(allLinks({ origin: "SAO", destination: "LIS", depart_at: "2027-03-10", return_at: "2027-03-20" } as any))) add(`voo ${k}`, u);
for (const l of linksComparacao("Novotel Itu Terras de São José", "Itu", { check_in: "2027-03-21", check_out: "2027-03-24", adults: 2, children_ages: [], rooms: 1 })) add(`hotel ${l.source}`, l.url);
add("hotel tripadvisor", "https://www.tripadvisor.com.br/Hotel_Review-g303615-d13635919");
add("hotel omnibees", "https://book.omnibees.com/hotelresults?q=11001&NRooms=1&CheckIn=01062027&CheckOut=03062027&ad=4&ch=0&ag=&lang=pt&currencyId=BRL");
for (const l of LINHAS) add(`cia ${l.nome}`, l.url);
for (const [k, u] of Object.entries(PROMOCOES)) add(`promo ${k}`, u);
const s = await fetch("https://danielabukater-oss.github.io/alerta-viagem/servidor.json").then((r) => r.json()) as any;
const saidas = await fetch(`${s.url}/rest/v1/cruise_sailings?select=*&embark_date=gte.2027-01-15&kind=neq.escala&order=embark_date&limit=400`, { headers: { apikey: s.chave } }).then((r) => r.json()) as any[];
const linhas = [...new Set(saidas.map((x) => x.line))]; console.log("linhas", linhas.join(", "));
for (const l of linhas) { const x = saidas.find((y) => y.line === l); for (const k of linksOrdenadosSaida(x, { adultos: 2, criancas: 0 })) if (k.tipo !== "google") add(`saída ${l} ${x.ship} ${x.embark_date}: ${k.fonte}`, k.url); }
for (const k of linksDeBusca({ regioes: ["mundo"], de: "2027-03-01", ate: "2027-03-31", noitesMin: 3, noitesMax: 7 } as any)) if (k.tipo !== "google") add(`busca: ${k.fonte}`, k.url);
for (const h of ["https://www.taoticket.com", "https://www.panrotas.com.br", "https://catracalivre.com.br"]) { const x = saidas.find((y) => String(y.source_url).startsWith(h)); add(`fonte ${h}`, x?.source_url); }
const b = await chromium.launch(), c = await b.newContext({ locale: "pt-BR", viewport: { width: 1280, height: 900 }, userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
const fila = [...alvo]; const um = async () => { while (fila.length) { const [n, u] = fila.shift()!; const p = await c.newPage(); let st: any = "?", e = "";
  try { const r = await p.goto(u, { waitUntil: "domcontentloaded", timeout: 35000 }); st = r?.status(); await p.waitForTimeout(6000); } catch (x) { e = (x as Error).message.split("\n")[0].slice(0, 90); }
  const t = await p.title().catch(() => ""), tx = (await p.evaluate(() => document.body?.innerText ?? "").catch(() => "")).replace(/\s+/g, " ");
  console.log(`L| ${st} | ${n} | ${t.slice(0, 70)} | ${p.url() === u ? "=" : p.url().slice(0, 130)} | ${tx.length} | ${tx.slice(0, 130)} ${e}`); await p.close(); } };
await Promise.all([um(), um(), um(), um()]); await b.close();
// APIs que dão preço ou apoio, sem chave
const api: [string, string][] = [["Xotelo", "https://data.xotelo.com/api/rates?hotel_key=g303615-d13635919&chk_in=2027-03-21&chk_out=2027-03-24&currency=BRL&adults=2&rooms=1"], ["Travelpayouts lugares", "https://autocomplete.travelpayouts.com/places2?term=lisboa&locale=pt&types[]=city"], ["Dólar BCB", "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@moeda='USD'&@dataInicial='12-20-2026'&@dataFinalCotacao='12-29-2026'&$top=1&$format=json"], ["Mapa Nominatim", "https://nominatim.openstreetmap.org/search?q=Itu&format=json&limit=1"], ["Mapa Photon", "https://photon.komoot.io/api/?q=Itu&limit=1"], ["Overpass", "https://overpass-api.de/api/interpreter?data=[out:json];node(1);out;"], ["Cruise Price Check", "https://cruisepricecheck.com/api/v1/cruises?limit=1"], ["Open-Meteo", "https://api.open-meteo.com/v1/forecast?latitude=-23&longitude=-47&daily=temperature_2m_max"], ["CallMeBot página", "https://www.callmebot.com/blog/free-api-whatsapp-messages/"]];
for (const [n, u] of api) { try { const r = await fetch(u, { headers: { "User-Agent": "AlertaViagem/1.0" }, signal: AbortSignal.timeout(25000) }); console.log(`A| ${r.status} | ${n} | ${(await r.text()).replace(/\s+/g, " ").slice(0, 150)}`); } catch (x) { console.log(`A| ERRO | ${n} | ${(x as Error).message}`); } }
