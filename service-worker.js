// Cache do "esqueleto" do app para abrir sem internet.
// Estratégia: rede primeiro (sempre pega a versão mais nova), cache como reserva.
const CACHE_NAME = 'financas-casal-v4';
const ARQUIVOS = ['./', './index.html', './manifest.json', './importar.js?v=1', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ARQUIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME && k !== 'fin-compartilhado').map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  // Fatura enviada pelo "Compartilhar" do Android: guarda o arquivo e abre a tela de importação.
  if (req.method === 'POST' && url.origin === self.location.origin && url.searchParams.has('compartilhar')) {
    event.respondWith((async () => {
      try {
        const dados = await req.formData();
        const arq = dados.getAll('fatura').find(f => f && typeof f !== 'string');
        if (arq) {
          const cache = await caches.open('fin-compartilhado');
          await cache.put(new URL('fatura-compartilhada', self.registration.scope).href,
            new Response(arq, { headers: { 'Content-Type': arq.type || 'application/octet-stream', 'X-Nome': encodeURIComponent(arq.name || 'fatura.xlsx') } }));
        }
      } catch (e) {}
      return Response.redirect(new URL('./?importar=1', self.registration.scope).href, 303);
    })());
    return;
  }
  // Só cuida dos arquivos do próprio app; as chamadas à planilha passam direto.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) {
          const copia = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copia));
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
