// Mode hors ligne : les fichiers de l'appli sont mis en cache.
// Changer VERSION à chaque mise à jour pour que les téléphones récupèrent la nouvelle version.
var VERSION = 'calcul-v19';
var FILES = ['./', 'index.html', 'style.css', 'ops.js', 'app.js', 'probas-data.js', 'probas.js', 'code-data.js', 'code.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Réseau d'abord (mises à jour visibles tout de suite) ; copie locale si le réseau
// ne répond pas en 1,5 s (métro) ou est coupé.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(new Promise(function (resolve) {
    var done = false;
    function fromCache(fallbackError) {
      return caches.match(e.request, { ignoreSearch: true }).then(function (c) {
        if (done) return;
        if (c) { done = true; resolve(c); } else if (fallbackError) { done = true; resolve(Response.error()); }
      });
    }
    var timer = setTimeout(function () { fromCache(false); }, 1500);
    fetch(e.request).then(function (r) {
      clearTimeout(timer);
      if (r.ok) { var copy = r.clone(); caches.open(VERSION).then(function (c) { c.put(e.request, copy); }); }
      if (!done) { done = true; resolve(r); }
    }).catch(function () { clearTimeout(timer); fromCache(true); });
  }));
});
