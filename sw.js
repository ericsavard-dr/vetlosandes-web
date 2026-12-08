// App instalable de Veterinaria Los Andes.
// Páginas: primero internet (siempre lo último), y si no hay señal, la copia guardada.
// Imágenes y archivos: la copia guardada, actualizada en segundo plano.
// Las reservas (Google) nunca se guardan: siempre van directo.
const CACHE = 'vla-v1';
const BASE = ['/', '/index.html', '/miko-chat.js', '/img/logo.png', '/img/app/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.origin !== location.origin) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => {
      const copia = res.clone(); caches.open(CACHE).then(c => c.put('/index.html', copia)); return res;
    }).catch(() => caches.match('/index.html')));
    return;
  }
  e.respondWith(caches.match(r).then(guardado => {
    const red = fetch(r).then(res => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(r, copia)); }
      return res;
    }).catch(() => guardado);
    return guardado || red;
  }));
});
