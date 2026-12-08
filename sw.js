// Service worker minimal : réseau d'abord, cache en secours pour les fichiers de l'app.
const CACHE = 'buzzer-v2';
const FICHIERS = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/api.js',
  'js/view.js',
  'js/config.js',
  'js/vendor/supabase.js',
  'mentions-legales.html',
  'fonts/unbounded-latin-700-normal.woff2',
  'fonts/unbounded-latin-900-normal.woff2',
  'fonts/dm-sans-latin-400-normal.woff2',
  'fonts/dm-sans-latin-600-normal.woff2',
  'fonts/dm-sans-latin-700-normal.woff2',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
];

self.addEventListener('install', (evenement) => {
  evenement.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FICHIERS)));
  self.skipWaiting();
});

self.addEventListener('activate', (evenement) => {
  evenement.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((cle) => cle !== CACHE).map((cle) => caches.delete(cle))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (evenement) => {
  const requete = evenement.request;
  // On ne touche qu'aux fichiers de l'app : les appels à Supabase passent directement.
  if (requete.method !== 'GET' || new URL(requete.url).origin !== self.location.origin) {
    return;
  }
  evenement.respondWith(
    fetch(requete)
      .then((reponse) => {
        const copie = reponse.clone();
        caches.open(CACHE).then((cache) => cache.put(requete, copie));
        return reponse;
      })
      .catch(() => caches.match(requete, { ignoreSearch: true }))
  );
});
