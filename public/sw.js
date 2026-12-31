// Service worker do app Alerta de Viagem (PWA).
// Regra: o app SEMPRE busca dados atuais na internet (preços, alertas, login nunca vêm do cache).
// O cache só guarda a "casca" do app (arquivos de /assets com nome versionado, ícones) para abrir rápido
// e mostrar uma tela de "sem internet" em vez de erro quando o celular está offline.
const VERSAO = "av-2026-12-31";
const CASCA = `casca-${VERSAO}`;
const BASE = new URL("./", self.location.href).pathname; // pasta do site ("/alerta-viagem/" no GitHub Pages)

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CASCA).then((c) => c.addAll([BASE, `${BASE}icon-192.png`, `${BASE}manifest.webmanifest`, `${BASE}aviso-passagens.png`, `${BASE}aviso-hoteis.png`, `${BASE}aviso-cruzeiros.png`])).catch(() => {}));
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
// Android: além do texto, um cartão com a cor da seção (as mesmas de src/index.css), desenhado aqui no celular.
const CORES_AVISO = { passagens: ["#1d4ed8", "#0b2a86"], hoteis: ["#c2410c", "#7c2405"], cruzeiros: ["#0f766e", "#07403c"] };

async function desenharCartao(secao, c) {
  const L = 1024, A = 512, tela = new OffscreenCanvas(L, A), x = tela.getContext("2d");
  const letra = (peso, t) => `${peso} ${t}px Roboto, system-ui, sans-serif`;
  /** Diminui a letra até caber; se nem assim, corta com reticências. */
  const escrever = (t, px, py, peso, tam, min, largura) => {
    let n = tam, s = String(t || "");
    x.font = letra(peso, n);
    while (n > min && x.measureText(s).width > largura) x.font = letra(peso, (n -= 2));
    while (s.length > 2 && x.measureText(s).width > largura) s = `${s.replace(/…$/, "").slice(0, -1)}…`;
    x.fillText(s, px, py);
    return x.measureText(s).width;
  };
  const [c1, c2] = CORES_AVISO[secao] || CORES_AVISO.passagens;
  const g = x.createLinearGradient(0, 0, L, A); g.addColorStop(0, c1); g.addColorStop(1, c2);
  x.fillStyle = g; x.fillRect(0, 0, L, A);
  const icone = await createImageBitmap(await (await caches.match(`${BASE}aviso-${secao}.png`) || await fetch(`${BASE}aviso-${secao}.png`)).blob());
  x.globalAlpha = 0.16; x.drawImage(icone, 620, 40, 432, 432); x.globalAlpha = 1;
  x.fillStyle = "#fff"; x.textBaseline = "alphabetic";
  escrever(c.lugar, 56, 104, 600, 46, 34, L - 112);
  escrever(c.preco, 52, 262, 800, 148, 90, 700);
  if (c.unidade) { x.globalAlpha = 0.9; escrever(c.unidade, 56, 320, 500, 38, 28, L - 112); x.globalAlpha = 1; }
  // Selo verde: quanto abaixo do alvo.
  x.font = letra(700, 38);
  const ls = Math.min(x.measureText(c.selo || "").width + 56, L - 112);
  x.fillStyle = "#bbf7d0"; x.beginPath(); x.roundRect(56, 360, ls, 68, 34); x.fill();
  x.fillStyle = "#14532d"; escrever(c.selo, 84, 407, 700, 38, 26, ls - 56);
  x.fillStyle = "#fff"; escrever(c.detalhe, 56, 480, 500, 34, 24, L - 112);
  const bytes = new Uint8Array(await (await tela.convertToBlob({ type: "image/jpeg", quality: 0.85 })).arrayBuffer());
  let t = ""; for (let i = 0; i < bytes.length; i += 8192) t += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:image/jpeg;base64,${btoa(t)}`;
}

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { /* aviso sem conteúdo legível */ }
  e.waitUntil((async () => {
    const secao = CORES_AVISO[m.secao] ? m.secao : null;
    let image;
    // Só onde o sistema mostra imagem. O desenho nunca atrasa nem impede o aviso.
    if (secao && m.cartao && "image" in Notification.prototype && self.OffscreenCanvas) {
      image = await Promise.race([desenharCartao(secao, m.cartao).catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
    }
    await self.registration.showNotification(m.titulo || "Alerta de Viagem", {
      body: m.corpo || "Abra o app para ver seus alertas.", icon: `${BASE}${secao ? `aviso-${secao}` : "icon-192"}.png`, badge: `${BASE}badge-96.png`, lang: "pt-BR",
      ...(image ? { image } : {}), vibrate: [120, 60, 120], timestamp: Date.now(),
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
