const CACHE_NAME = 'coach-edn-v5'; // v5: não guarda HTML autenticado (/app/*) — UX Onda 7, O-D6

// Fase 24 · Exercise Motion (docs/exercise-motion/10 §1): cache próprio de mídia de exercício.
// Sobrevive ao `activate` (ciclo de vida diferente do shell) e só é ESCRITO pelo gerenciador
// (src/lib/exercise-motion/motion-cache.ts: só Wi-Fi, só offline_allowed). Aqui só se LÊ.
// Manter em sincronia com MOTION_CACHE_NAME / MOTION_PUBLIC_PREFIX em src/lib/exercise-motion/constants.ts.
const MOTION_CACHE = 'coach-edn-motion-v1';
const MOTION_PREFIX = '/storage/v1/object/public/exercise-media/';

function isMotionMedia(url) {
  return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co') && url.pathname.startsWith(MOTION_PREFIX);
}

// Mesma lógica de src/lib/exercise-motion/range.ts (o SW não importa módulos).
function parseRangeHeader(header, total) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') { const suffix = Number(m[2]); if (suffix <= 0) return null; start = Math.max(0, total - suffix); end = total - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1); }
  if (start > end || start >= total) return null;
  return { start, end };
}

async function motionResponse(request, cached) {
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) return cached;
  const buf = await cached.arrayBuffer();
  const total = buf.byteLength;
  const range = parseRangeHeader(rangeHeader, total);
  const headers = new Headers(cached.headers);
  headers.set('Accept-Ranges', 'bytes');
  if (!range) {
    headers.set('Content-Range', 'bytes */' + total);
    return new Response(null, { status: 416, statusText: 'Range Not Satisfiable', headers });
  }
  const slice = buf.slice(range.start, range.end + 1);
  headers.set('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + total);
  headers.set('Content-Length', String(slice.byteLength));
  return new Response(slice, { status: 206, statusText: 'Partial Content', headers });
}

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
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== MOTION_CACHE).map((k) => caches.delete(k)))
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

  if (request.method !== 'GET') return;

  // Mídia de exercício (bucket público, objetos imutáveis): cache-first a partir do cache de mídia,
  // com suporte a Range → 206. Sem acerto, vai direto à rede; nada é gravado aqui.
  if (isMotionMedia(url)) {
    event.respondWith(
      caches.open(MOTION_CACHE)
        .then((c) => c.match(request.url, { ignoreVary: true, ignoreSearch: false }))
        .then((hit) => (hit ? motionResponse(request, hit) : fetch(request)))
        .catch(() => fetch(request))
    );
    return;
  }

  // Skip cross-origin (tudo o resto)
  if (url.origin !== self.location.origin) return;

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
