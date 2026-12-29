export {};
const E=process.env;
const UA="Mozilla/5.0 (compatible; AlertaDeViagem/1.0; +https://danielabukater-oss.github.io/alerta-viagem/)";
const bd=async(q:string)=>{const r=await fetch("https://api.brightdata.com/request",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${E.BRIGHTDATA_API_KEY}`},body:JSON.stringify({zone:E.BRIGHTDATA_ZONE||"serp_api1",url:`https://www.google.com/search?${new URLSearchParams({q,hl:"pt",gl:"br",brd_json:"1"})}`,format:"raw"})});return r.json()};
for(const q of ["Lisboa junho 2027 festival concerto","Miami May 2027 festival concerts tickets","Formula 1 calendário 2027 datas GP"]){
 const x:any=await bd(q);console.log("\n### "+q);
 for(const o of (x.organic??[]).slice(0,8)){
  const {link,display_link,source,title,description}=o;let fim=link,st="",info="";
  try{
   if(/google\.[a-z.]+\/goto/.test(link)){const h=await fetch(link,{redirect:"manual",headers:{"User-Agent":UA}});st=String(h.status);fim=h.headers.get("location")??"SEM "+(await h.text()).slice(0,100)}
   if(/^https?:/.test(fim)&&!/google\./.test(new URL(fim).host)){const p=await fetch(fim,{headers:{"User-Agent":UA,"Accept-Language":"pt-BR,pt,en"},signal:AbortSignal.timeout(9000)});const h=await p.text();
    const ld=[...h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join("");info=`${p.status} html=${h.length} eventosLD=${(ld.match(/"startDate"/g)??[]).length} ex=${(ld.match(/"startDate"\s*:\s*"[^"]*"/g)??[]).slice(0,3)}`}
  }catch(e){info="erro "+e}
  console.log(JSON.stringify({display_link,source,title,d:(description??"").slice(0,150),st,fim:String(fim).slice(0,140),info}));
 }}
for(const u of ["https://api.jolpi.ca/ergast/f1/2027/races.json","https://api.openf1.org/v1/meetings?year=2027","https://api.jolpi.ca/ergast/f1/2026/races.json?limit=2"]){const r=await fetch(u);console.log(u,r.status,(await r.text()).slice(0,500))}
