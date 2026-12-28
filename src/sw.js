// Offline cache for the app's own files. Fleet data is in IndexedDB and is never touched here.
const CACHE = 'vor-app-__VERSION__';
const FILES = __FILES__;
const BUILT = __BUILT__;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('vor-app-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

// A new version waits until the user taps "Restart", so an update never interrupts typing.
self.addEventListener('message', (e) => {
  if (e.data === 'activate-update') self.skipWaiting();
  if (e.data === 'version') e.ports[0].postMessage(BUILT);
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = e.request.mode === 'navigate'
        ? await cache.match('./', { ignoreVary: true })
        : await cache.match(e.request, { ignoreSearch: true, ignoreVary: true });
      return hit || fetch(e.request);
    })(),
  );
});
