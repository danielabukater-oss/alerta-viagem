// Teste ao vivo do "Consultar IA" (GitHub › Actions › Testar fontes de preços, campo "consultor"): "CODIGO|IDA|VOLTA" separados por ;
import * as C from "../supabase/functions/_shared/consultor";
const E = process.env, hoje = new Date().toISOString().slice(0, 10);
for (const linha of (E.CONSULTOR ?? "").split(";").map((x) => x.trim()).filter(Boolean).slice(0, 4)) {
  const [cod, ida, volta] = linha.split("|"), t = Date.now();
  const l = cod.includes("@") ? (await C.lugarDaCidade(cod.split("@")[0], { endereco: cod.split("@")[1] || null })).lugar : await C.lugarDoCodigo(cod); // "São Sebastião@São Sebastião, São Paulo, Brasil" testa cidade de hotel
  if (!l) { console.log(`» ${cod}: lugar não achado`); continue; }
  const [clima, alertas, f1, feriados, achados] = await Promise.all([C.buscarClima(l, ida, volta, hoje), C.buscarAlertas(l), C.buscarF1(l, ida, volta).catch((e) => (console.log("f1", e), [])), C.buscarFeriados(l, ida, volta),
    Promise.all(C.consultasEventos(l, ida).map((q) => C.pesquisarGoogle(q, { brightdata: E.BRIGHTDATA_API_KEY!, zona: E.BRIGHTDATA_ZONE }).catch((e) => (console.log("google", String(e)), []))))]);
  const junto = Array.from({ length: 9 }, (_, i) => achados.map((x) => x[i]).filter(Boolean)).flat();
  const { paginas, eventos } = await C.lerPaginas(junto, ida, volta);
  console.log(`\n» ${cod} ${ida} a ${volta} · dados em ${Date.now() - t} ms\n  lugar ${JSON.stringify(l)}\n  clima ${JSON.stringify(clima)}\n  alertas ${JSON.stringify(alertas).slice(0, 700)}\n  época ${JSON.stringify(C.riscosSazonais(l, ida, volta).map((r) => r.nome))}\n  f1 ${JSON.stringify(f1)}\n  feriados ${JSON.stringify(feriados)}`);
  for (const p of paginas) console.log(`  [${p.n}] ${p.site} | ${p.url.slice(0, 90)} | texto ${p.texto.length}`);
  console.log(`  estruturados: ${eventos.length} ${eventos.slice(0, 5).map((e) => `${e.inicio} ${e.nome} (${e.local})`).join(" ; ")}`);
  const dados = { destino: l, clima, riscos: { ativos_hoje: alertas.ativos, sazonais: C.riscosSazonais(l, ida, volta) }, feriados, eventos: [...f1, ...eventos].slice(0, 15) }, t2 = Date.now();
  const r = await C.chamarIA(C.pergunta({ pedido: { destino: l.nome, ida, volta, pessoas: 4, idades_criancas: [3, 8] }, dados, paginas }), E.GEMINI_API_KEY!, fetch, (x) => console.log("  ia:", x));
  console.log(`  IA em ${Date.now() - t2} ms: ${JSON.stringify(C.lerAnalise(r, C.numerosDe(dados)))}\n  eventos da IA: ${r?.eventos?.length} → aceitos:`);
  for (const e of C.conferirEventos(r?.eventos, paginas, ida, volta)) console.log(`   ✔ ${e.inicio} a ${e.fim} ${e.nome} | ${e.local} | ${e.preco} | ${e.url.slice(0, 70)} | confirmado=${e.confirmado}`);
  for (const e of C.conferirCostumes(r?.costumes, paginas, ida, volta, eventos)) console.log(`   ~ ${e.nome} | ${e.quando} | ${e.url.slice(0, 70)}`);
  console.log(`  costumes da IA: ${JSON.stringify(r?.costumes ?? []).slice(0, 500)}\n  eventos crus: ${JSON.stringify(r?.eventos ?? []).slice(0, 900)}`);
}
for (const u of E.LINKS !== "sim" ? [] : [...new Set(C.TEMPORADAS.map((x) => x.fonte.url)), "https://www.formula1.com/en/racing/2027", "https://www.gdacs.org/", "https://www.weather.gov/", "https://open-meteo.com/"]) console.log("link", await fetch(u, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) }).then((r) => r.status, (e) => String(e)), u);
