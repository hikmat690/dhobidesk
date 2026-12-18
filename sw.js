const CACHE_NAME = 'dhobi-desk-v29-account-custom-area-hidden';
const SHELL = ['./', './index.html', './admin.html', './admin', './track.html', './track', './qr.js', './manifest.json', './shops.json'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && /\/admin(?:\.html)?\/?$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return await cache.match(request) || await cache.match('./admin.html') || caches.match('./admin.html');
      }
    })());
    return;
  }
  if (/\/(?:sponsors\/[^/]+|status\/[A-Za-z0-9_-]+|shops)\.json$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        else if (response.status === 404) await cache.delete(request);
        return response;
      } catch {
        return cached || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
    })());
    return;
  }
  if (request.mode === 'navigate' || SHELL.some(path => new URL(path, self.location.href).pathname === url.pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)); return response;
    }).catch(() => caches.match('./index.html'))));
  }
});
