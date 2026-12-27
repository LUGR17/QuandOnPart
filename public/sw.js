/* QuandOnPart — service worker prudent.
 * Cache uniquement l'app shell et les assets versionnés. Les réponses API,
 * santé, confidentialité, pages publiques et fichiers ads.txt ne sont
 * jamais mis en cache.
 */
const CACHE_NAME = 'quandonpart-web-v4';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/theme-boot.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];
const NEVER_CACHE_PREFIXES = ['/api/', '/admin', '/health', '/privacy', '/politique-confidentialite', '/app-ads.txt', '/ads.txt', '/robots.txt', '/sitemap.xml', '/comment-ca-marche', '/faq'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE_PREFIXES.some((prefix) => url.pathname === prefix || url.pathname.startsWith(prefix))) {
    return;
  }

  // Navigation : réseau d'abord pour recevoir les nouvelles versions,
  // repli sur l'app shell en cache hors ligne.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Ne jamais écraser l'app shell avec une page publique ou admin.
          if (url.pathname === '/' || url.pathname === '/index.html') {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match('/')) || (await cache.match('/index.html')) || Response.error();
        }),
    );
    return;
  }

  // Assets hashés par Vite et icônes : cache d'abord, réseau en repli.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/theme-boot.js') {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }),
    );
    return;
  }

  // Manifest et service worker : toujours revalidés par le réseau.
  if (url.pathname === '/manifest.webmanifest' || url.pathname === '/sw.js') {
    event.respondWith(fetch(request));
  }
});
