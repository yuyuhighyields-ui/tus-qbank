/* Offline support: app shell + question data are cached on first visit.
   Bump VERSION whenever files change so devices pick up the new copy. */
const VERSION = 'tusqb-v1.4.1';
const CORE = [
  './', 'index.html', 'app.css', 'app.js', 'sync.js', 'labs.js', 'config.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png',
  'data/manifest.json', 'data/questions-1.json', 'data/questions-2.json', 'data/review.json', 'data/expl/physiology.json', 'data/expl/pharmacology.json'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Firebase/Google API traffic must always go to the network (sync & sign-in).
  if (/googleapis\.com|firebaseio|identitytoolkit|securetoken|firebaseapp\.com/.test(url.hostname)) return;
  // Stale-while-revalidate: answer from cache instantly, refresh the cache in the background.
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: url.origin === location.origin });
    const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
