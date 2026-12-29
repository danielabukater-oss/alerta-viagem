export {};
const E=process.env;
const ver=async(n:string,u:string,o:RequestInit={},k=900)=>{try{const t=Date.now();const r=await fetch(u,{...o,signal:AbortSignal.timeout(60000),headers:{"User-Agent":"Mozilla/5.0","Accept-Language":"pt-BR",...(o.headers??{})}});const b=Buffer.from(await r.arrayBuffer());console.log(`\n### ${n} ${r.status} ${r.headers.get("content-type")} ${b.length} ${Date.now()-t}ms ${r.url}`);const s=b.toString("latin1");console.log(s.slice(0,k));return s}catch(e){console.log(`\n### ${n} FALHA ${e} ${(e as any).cause??""}`);return ""}};
const h=await ver("sas download","https://sas.anac.gov.br/sas/downloads/view/frmDownload.aspx",{},200);
for(const m of h.matchAll(/<option[^>]*>[^<]*/g))console.log(m[0]);
for(const m of h.matchAll(/(href|name)="[^"]*(tarif|TEMA|__EVENT)[^"]*"/gi))console.log(m[0].slice(0,200));
await ver("sistemas","https://sistemas.anac.gov.br/sas/downloads/view/frmDownload.aspx",{},300);
for(const t of ["https://www.gov.br/anac/pt-br/assuntos/dados-e-estatisticas/microdados-de-tarifas-aereas-comercializadas","https://sistemas.anac.gov.br/dadosabertos/","https://sistemas.anac.gov.br/dadosabertos/Voos%20e%20opera%C3%A7%C3%B5es%20a%C3%A9reas/","https://sas.anac.gov.br/sas/tarifadomestica/"]){const s=await ver(t,t,{},150);console.log([...s.matchAll(/href="([^"]*)"/g)].map(m=>m[1]).filter(x=>/tarif|csv|zip|Voos|download/i.test(x)).slice(0,60).join("\n"))}
const g:any=await (await fetch(`https://serpapi.com/search.json?${new URLSearchParams({engine:"google_flights",departure_id:"GRU",arrival_id:"LIS",outbound_date:"2027-05-10",return_date:"2027-05-20",currency:"BRL",hl:"pt-br",gl:"br",api_key:E.SERPAPI_KEY!})}`)).json();
console.log("\n### insights",JSON.stringify({p:g.price_insights&&{...g.price_insights,price_history:[g.price_insights.price_history?.length,...(g.price_insights.price_history??[]).slice(0,2)]},n:g.best_flights?.length,e:g.error}));
