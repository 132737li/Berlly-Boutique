/* =====================================================
   Berlly Boutique - Service worker (application installable + mode hors connexion)
   - Pages : réseau d'abord ; si pas de réseau, version gardée en mémoire, sinon page « hors connexion »
   - CSS/JS : réseau d'abord (4 s max) pour toujours avoir la dernière version ; sinon mémoire
   - Images : mémoire d'abord, mise à jour en arrière-plan
   - JAMAIS mis en mémoire : l'API (autre domaine), la mesure d'audience, l'espace admin, tout ce qui n'est pas un GET
   Pour forcer la mise à jour chez tous les visiteurs : changer VERSION.
   ===================================================== */
const VERSION = 'berlly-__V__'; // remplacé par l'identifiant de la publication au déploiement (workflow GitHub)
const SHELL = [
  'offline.html',
  'css/style.css', 'css/site.css', 'css/icons.css', 'css/marketplace.css','css/auth-bar.css', 'css/auth.css',
  'js/api.js', 'js/header.js', 'js/cart.js', 'js/products.js', 'js/site.js', 'js/consent.js',
  'images/logo/logo1.webp', 'icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url)))) // un fichier absent ne bloque pas l'installation
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function remember(request, response) {
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(VERSION);
    cache.put(request, response.clone());
  }
  return response;
}

function networkFirst(request, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const fallback = () => caches.match(request).then((cached) => cached || null);

    const timer = timeoutMs
      ? setTimeout(() => fallback().then((cached) => { if (cached && !settled) { settled = true; resolve(cached); } }), timeoutMs)
      : null;

    fetch(request)
      .then((response) => remember(request, response))
      .then((response) => { if (!settled) { settled = true; resolve(response); } })
      .catch(() => fallback().then((cached) => { if (!settled) { settled = true; resolve(cached || Response.error()); } }))
      .finally(() => clearTimeout(timer));
  });
}

function staleWhileRevalidate(request) {
  return caches.match(request).then((cached) => {
    const refresh = fetch(request).then((response) => remember(request, response)).catch(() => cached);
    return cached || refresh;
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;       // API, GoatCounter... : jamais interceptés
  if (url.pathname.includes('/gestion-')) return;         // espace admin : jamais en mémoire

  if (request.mode === 'navigate') {
    event.respondWith(
      networkFirst(request).then((response) =>
        response && response.type !== 'error' ? response : caches.match('offline.html')
      )
    );
    return;
  }

  if (/\.(css|js)$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, 4000));
    return;
  }

  if (/\.(webp|png|jpe?g|ico|svg|woff2?)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
