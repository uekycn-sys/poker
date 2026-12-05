const CACHE_PREFIX = 'happy-poker-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}__BUILD_HASH__`;
const MODEL_CACHE_PREFIX = 'happy-poker-models-';
const MODEL_CACHE_NAME = `${MODEL_CACHE_PREFIX}__MODEL_HASH__`;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon.svg',
];

const MODEL_ASSETS = [
  './models/douzero/landlord.df16',
  './models/douzero/landlord_down.df16',
  './models/douzero/landlord_up.df16',
];

async function precacheMissingModels() {
  try {
    const cache = await caches.open(MODEL_CACHE_NAME);
    for (const asset of MODEL_ASSETS) {
      const existing = await cache.match(asset);
      if (!existing) {
        const response = await fetch(asset);
        if (response.ok && response.type === 'basic') {
          await cache.put(asset, response);
        }
      }
    }
  } catch {
    // Ignore background precache failures on constrained networks
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME) ||
                (key.startsWith(MODEL_CACHE_PREFIX) && key !== MODEL_CACHE_NAME),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim())
      .then(() => {
        void precacheMissingModels();
      }),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first with offline fallback to cached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // DouZero .df16 model files: dedicated cache bucket so app updates don't evict models
  if (url.pathname.endsWith('.df16')) {
    event.respondWith(
      caches.open(MODEL_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response.ok && response.type === 'basic') {
              cache.put(request, response.clone());
            }
            return response;
          });
        }),
      ),
    );
    return;
  }

  // Static assets: cache-first, then network & populate cache
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
