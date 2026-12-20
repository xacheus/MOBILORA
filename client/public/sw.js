/* MOVENTRA service worker — network-first app shell, cache-first hashed assets,
   network-first API with offline fallback.

   WHY THE SHELL IS NETWORK-FIRST: index.html references hashed /assets/*.js
   filenames that change on every deploy (vite empties dist). Serving `/`
   cache-first meant returning visitors kept getting a stale index.html whose
   script URLs no longer existed → the module 404'd → #root stayed empty →
   blank page on every route, and it never healed because sw.js itself hadn't
   changed (so no SW update ran). Navigations now always try the network first
   and only use the cache when offline. */
const CACHE = 'moventra-v3';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (e) => {
  // Pre-cache is best-effort: never block activation on it.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Network-first with cache fallback (used for navigations). Only successful
   responses are cached — a 5xx from a mid-redeploy server must never become
   the offline shell. */
const networkFirst = (request, fallbackUrl) =>
  fetch(request)
    .then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
      }
      return res;
    })
    .catch(() =>
      caches.match(request).then((hit) => hit || (fallbackUrl ? caches.match(fallbackUrl) : null))
        .then((hit) => hit || Response.error())
    );

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) return;

  // API + uploads: network first, fall back to cache when offline.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) {
    e.respondWith(networkFirst(e.request));
    return;
  }

  // Navigations / HTML documents: ALWAYS network first (see note at top).
  // Offline fallback: the cached copy of this URL, else the cached app shell.
  if (e.request.mode === 'navigate' || (e.request.headers.get('accept') || '').includes('text/html')) {
    e.respondWith(networkFirst(e.request, '/'));
    return;
  }

  // Static assets (hashed, immutable): cache first, then network.
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }))
  );
});
