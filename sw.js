// Hive service worker: keeps the app shell available and installable,
// while always preferring the network so game updates and live rooms
// (which sync through Firestore) are never served stale.
//
// GitHub Pages sends a 10-minute HTTP cache header, so navigations and
// the manifest/service-worker files are fetched with cache:'no-store'
// to make sure a newly deployed version is picked up straight away
// instead of the phone clinging to the previous release.
const CACHE = 'hive-v5';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(
        APP_SHELL.map((u) => new Request(u, { cache: 'reload' }))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept Firebase/Firestore or other cross-origin traffic:
  // live room sync must always go straight to the network.
  if (url.origin !== self.location.origin) return;

  const isShellFile = /\/(index\.html|manifest\.webmanifest|sw\.js)?$/.test(url.pathname)
    && !/\.(png|jpg|jpeg|gif|svg|ico)$/.test(url.pathname);

  // Page navigations and shell files: network first, bypassing the
  // HTTP cache, with the cached shell as an offline fallback.
  if (request.mode === 'navigate' || isShellFile) {
    event.respondWith(
      fetch(url.href, { cache: 'no-store', credentials: 'same-origin' })
        .then((response) => {
          if (request.mode === 'navigate' && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Same-origin static assets (icons): cache first, then network.
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
      return response;
    }))
  );
});
