// Service worker do app Alerta de Viagem (PWA).
// Regra: o app SEMPRE busca dados atuais na internet (preços, alertas, login nunca vêm do cache).
// O cache só guarda a "casca" do app (arquivos de /assets com nome versionado, ícones) para abrir rápido
// e mostrar uma tela de "sem internet" em vez de erro quando o celular está offline.
const VERSAO = "av-2026-12-23b";
const CASCA = `casca-${VERSAO}`;
const BASE = new URL("./", self.location.href).pathname; // pasta do site ("/alerta-viagem/" no GitHub Pages)

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CASCA).then((c) => c.addAll([BASE, `${BASE}icon-192.png`, `${BASE}manifest.webmanifest`])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n.startsWith("casca-") && n !== CASCA).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return; // Supabase, Banco Central, Xotelo etc.: sempre direto na rede

  // Páginas: rede primeiro, SEM o cache do navegador (cache: "no-store"), para o app nunca abrir a versão
  // antiga do site depois de uma publicação; sem internet, a última casca guardada.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req.url, { cache: "no-store", credentials: "same-origin" })
        .then((r) => {
          // Página que redireciona: deixa o navegador seguir (resposta redirecionada não serve para navegação).
          if (r.redirected) return Response.redirect(r.url, 302);
          const copia = r.clone();
          caches.open(CASCA).then((c) => c.put(BASE, copia)).catch(() => {});
          return r;
        })
        .catch(() => caches.match(BASE).then((r) => r || new Response("<h1>Sem internet</h1><p>Conecte-se para ver seus alertas.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } }))),
    );
    return;
  }

  // Arquivos versionados (/assets/nome-hash.js|css) e ícones: cache primeiro (nunca mudam com o mesmo nome).
  if (url.pathname.startsWith(`${BASE}assets/`) || /\.(png|svg|ico|webmanifest)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((emCache) => emCache || fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CASCA).then((c) => c.put(req, copia)).catch(() => {}); }
        return r;
      })),
    );
  }
});
