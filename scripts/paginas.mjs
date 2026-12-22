// Depois do "vite build": prepara a pasta dist para o GitHub Pages.
// - uma cópia do index.html por página, para /hoteis, /meus-alertas etc. abrirem direto pelo link;
// - 404.html com o próprio site, para qualquer outro endereço mostrar a tela "não encontrado" do app;
// - servidor.json com o endereço e a chave PÚBLICA do banco, lidos pelo vigia (.github/workflows/vigia.yml).
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const rotas = [...readFileSync("src/App.tsx", "utf8").matchAll(/<Route path="\/([a-z-]+)"/g)].map((m) => m[1]);
if (!rotas.length) throw new Error("nenhuma rota encontrada em src/App.tsx");
for (const r of [...rotas, "404"]) copyFileSync("dist/index.html", `dist/${r}.html`);

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: chave } = process.env;
if (!url || !chave) throw new Error("faltam VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY");
writeFileSync("dist/servidor.json", JSON.stringify({ url, chave }));
console.log("Páginas:", rotas.join(", "));
