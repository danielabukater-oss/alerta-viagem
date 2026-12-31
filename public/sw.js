// Service worker do app Alerta de Viagem (PWA).
// Regra: o app SEMPRE busca dados atuais na internet (preços, alertas, login nunca vêm do cache).
// O cache só guarda a "casca" do app (arquivos de /assets com nome versionado, ícones) para abrir rápido
// e mostrar uma tela de "sem internet" em vez de erro quando o celular está offline.
const VERSAO = "av-2026-12-31";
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

// Notificação de preço (Conta › Notificações). O iPhone exige mostrar algo em todo aviso recebido, mesmo sem conteúdo.
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { /* aviso sem conteúdo legível */ }
  e.waitUntil((async () => {
    await self.registration.showNotification(m.titulo || "Alerta de Viagem", {
      body: m.corpo || "Abra o app para ver seus alertas.", icon: `${BASE}icon-192.png`, badge: `${BASE}badge-96.png`, lang: "pt-BR",
      tag: m.tag || "aviso", renotify: true, data: { pagina: m.pagina || "meus-alertas", compra: m.compra || null },
      actions: m.compra ? [{ action: "compra", title: "Ver oferta" }, { action: "app", title: "Abrir alerta" }] : [],
    });
    // Número no ícone do app: quantos avisos ainda não foram abertos (zera ao abrir o app).
    if (self.navigator.setAppBadge) await self.navigator.setAppBadge((await self.registration.getNotifications()).length || 1).catch(() => {});
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { pagina, compra } = e.notification.data || {};
  e.waitUntil((async () => {
    if (e.action === "compra" && compra) return self.clients.openWindow(compra);
    const url = new URL(BASE + (pagina || ""), self.location.origin).href;
    const aberto = (await self.clients.matchAll({ type: "window" })).find((c) => new URL(c.url).pathname.startsWith(BASE));
    if (aberto) { try { await aberto.focus(); if (await aberto.navigate(url)) return; } catch { /* abre outra janela */ } }
    return self.clients.openWindow(url);
  })());
});
