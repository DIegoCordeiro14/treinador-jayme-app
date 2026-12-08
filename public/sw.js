const CACHE_NAME = 'coach-edn-v5'; // v5: não guarda HTML autenticado (/app/*) — UX Onda 7, O-D6

const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  '/icons/coach-edn-192.png',
  '/icons/coach-edn-512.png',
  '/apple-touch-icon.png',
];

// Install: pre-cache static shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// Activate: remove old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch strategy:
// - API routes → network-only (never cache)
// - Navigation → network-first, fallback to cache
// - Static assets → cache-first
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and cross-origin
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // API: network-only
  if (url.pathname.startsWith('/api/')) return;

  // Navigation: network-first. Páginas autenticadas (/app/*) NÃO vão para o cache:
  // offline, cai na raiz (shell público). Dados do atleta não ficam no aparelho depois do logout.
  if (request.mode === 'navigate') {
    const isPrivate = url.pathname.startsWith('/app');
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (!isPrivate) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(() => caches.match(request).then((r) => r || caches.match('/')))
    );
    return;
  }

  // Immutable build assets (hash no nome): cache-first é seguro
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.json') {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  // Todo o resto (RSC payloads, dados de página): network-first com fallback.
  // Payloads de /app/* também não são guardados (mesmo motivo acima).
  if (url.pathname.startsWith('/app')) return;
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, clone));
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});
