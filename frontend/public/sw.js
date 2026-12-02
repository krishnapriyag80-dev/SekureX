// Sekurex Post-Quantum Messenger Service Worker (PWA)
const CACHE_NAME = 'sekurex-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Pass non-GET (e.g. POST encrypted envelopes) straight through
  if (event.request.method !== 'GET') return;

  // Pass API and WebSocket calls directly to network
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/ws') || url.pathname.startsWith('/health')) {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      return caches.match('./index.html');
    })
  );
});
