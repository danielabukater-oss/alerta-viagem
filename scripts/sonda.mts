export {};
const E=process.env;const P=async(u:string)=>{try{const r=await fetch(u,{headers:{"User-Agent":"Mozilla/5.0"},signal:AbortSignal.timeout(60000)});return `${r.status} `+(await r.text())}catch(e){return "FALHA "+e}};
console.log("### sas",(await P("https://sas.anac.gov.br/sas/downloads/view/frmDownload.aspx")).replace(/base64,[^"]*/g,"").replace(/\s+/g," ").slice(0,1500));
const B="https://sistemas.anac.gov.br/dadosabertos/Voos%20e%20opera%C3%A7%C3%B5es%20a%C3%A9reas/";
const L=async(u:string,d:number)=>{const h=await P(u);for(const m of h.matchAll(/<a href="([^"]+)">[^<]*<\/a>([^\n<]*)/g)){if(m[1]==="../")continue;console.log(" ".repeat(d),decodeURIComponent(m[1]),m[2].trim().replace(/\s+/g," "));if(d<2&&/\/$/.test(m[1])&&/tarif/i.test(decodeURIComponent(u+m[1])))await L(u+m[1],d+1)}};
await L(B,0);
for(const [a,b,d,r] of [["GRU","LIS","2027-03-10","2027-03-20"],["GRU","REC","2027-02-10","2027-02-15"]]){const g:any=await (await fetch(`https://serpapi.com/search.json?${new URLSearchParams({engine:"google_flights",departure_id:a,arrival_id:b,outbound_date:d,return_date:r,currency:"BRL",hl:"pt-br",gl:"br",api_key:E.SERPAPI_KEY!})}`)).json();
const p=g.price_insights;console.log("### insights",a,b,Object.keys(g).join(),JSON.stringify(p&&{...p,price_history:[p.price_history?.length,...(p.price_history??[]).slice(0,2)]}))}
