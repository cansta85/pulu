// Pulun kuoren service worker: välimuistissa vain kuoren omat tiedostot (myös nopean tilan sivu app.html).
// Pulun tiedot (script.google.com) haetaan aina verkosta, niitä ei tallenneta tähän.
const CACHE = 'pulu-kuori-v34';
const FILES = ['./', 'index.html', 'app.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // app.html (Pulun sivu, ~450 kt): heti välimuistista, päivitys haetaan taustalla seuraavaa avausta varten.
  if (url.pathname.endsWith('/app.html')) {
    const update = fetch(event.request, { cache: 'no-cache' }).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put('app.html', copy)); }
      return response;
    });
    event.respondWith(caches.match('app.html').then(hit => {
      if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
      return update;
    }));
    return;
  }
  // Verkko ensin, jotta kuoren päivitykset tulevat heti; välimuisti vain verkon puuttuessa.
  // no-cache: ohitetaan GitHub Pagesin 10 min selainvälimuisti, jotta kuoren päivitys tulee heti.
  event.respondWith(fetch(event.request, { cache: 'no-cache' })
    .then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
      }
      return response;
    })
    .catch(() => caches.match(event.request, { ignoreSearch: true })
      .then(hit => hit || caches.match('index.html'))));
});
