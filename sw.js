// Réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
const CACHE = 'accordeur-v1';
const FICHIERS = ['./', 'index.html', 'style.css', 'pitch.js', 'renderer.js',
  'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
