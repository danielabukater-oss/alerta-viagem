const s = await fetch("https://danielabukater-oss.github.io/alerta-viagem/servidor.json").then((r) => r.json()) as any;
const ler = (q: string) => fetch(`${s.url}/rest/v1/${q}`, { headers: { apikey: s.chave } }).then((r) => r.json()) as Promise<any[]>;
console.log("DBG rodada", JSON.stringify((await ler("app_settings?key=eq.fontes_cruzeiros&select=value"))[0]?.value));
const c = await ler("cruise_prices?source=like.Costa*&select=price,currency,cruise_sailings(ship,embark_date,nights)&limit=20");
console.log("DBG costa", c.length, JSON.stringify(c.slice(0, 3)));
const i = Date.now();
try { const r = await fetch(`https://api.scrape.do/plugin/google/flights?${new URLSearchParams({ token: process.env.SCRAPEDO_TOKEN!, departure_id: "GRU", arrival_id: "REC", outbound_date: "2027-03-10", type: "2", currency: "BRL", hl: "pt-br", gl: "br" })}`, { signal: AbortSignal.timeout(90000) }); const j = await r.json() as any; console.log("DBG scrapedo", r.status, Date.now() - i, "voos", (j.best_flights?.length ?? 0) + (j.other_flights?.length ?? 0), "preco", j.best_flights?.[0]?.price ?? j.other_flights?.[0]?.price, j.error ?? ""); } catch (x) { console.log("DBG scrapedo", (x as Error).name, Date.now() - i); }
process.exit(1);
export {};
