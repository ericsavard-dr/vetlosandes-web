// Guarda la app en el equipo para que abra rápido y sin señal. Los datos clínicos no se guardan aquí.
const VERSION = 'clinica-v27';
const ARCHIVOS = ['./', 'index.html', 'estilos.css', 'app.js', 'datos.js', 'documentos.js', 'local.js', 'gestion.js', 'hospital.js', 'clientes.js', 'admin.js', 'diagramas.js', 'bianca.js', 'voz.js', 'planes.js', 'instrucciones.js', 'orientacion.js', 'vendedor.js', 'config.js', 'vendor/supabase.js', 'vendor/pdf.js', 'verificar.html', 'verificar.js',
  'manifest.webmanifest', 'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/savetia-logo.svg', 'iconos/savetia-animado.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Primero la red (para recibir mejoras al tiro); si no hay señal, la copia guardada.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
