// Service worker : met l'application en cache pour un fonctionnement hors ligne.
const VERSION = 'cicero-v1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'vendor/jspdf.umd.min.js',
  'js/app.js', 'js/state.js', 'js/model.js', 'js/layout.js', 'js/render.js', 'js/canvas.js',
  'js/panels.js', 'js/editor.js', 'js/dialogs.js', 'js/pdf.js', 'js/storage.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Réseau d'abord (mises à jour immédiates), cache en secours hors ligne.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
