// Pulun kuoren service worker: välimuistissa vain kuoren omat tiedostot (myös nopean tilan sivu app.html).
// Pulun tiedot (script.google.com) haetaan aina verkosta, niitä ei tallenneta tähän.
const CACHE = 'pulu-kuori-v172';
const SIVU = 'pulu-sivu';       // app.html: kuori tarkistaa version (versio.json) ja vaihtaa tänne uuden, kun se on ladattu kokonaan
const SHARED = 'pulu-jaetut';  // jaetut tiedostot odottamassa Pulua (poistetaan, kun Pulu on saanut ne)
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE && key !== SIVU && key !== SHARED).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// Androidin jakaminen (manifest share_target, POST): tiedostot välimuistiin ja Pulu auki ?jaettu=…; pelkkä teksti
// ohjataan osoitteeseen ?title=&text=&url= kuten ennen.
async function shareTarget(request) {
  const base = new URL('./', self.registration.scope);
  let data;
  try { data = await request.formData(); } catch (_) { return Response.redirect(base.href, 303); }
  const files = data.getAll('tiedostot').filter(f => f && typeof f !== 'string' && f.size > 0).slice(0, 20);
  if (files.length) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const cache = await caches.open(SHARED);
    await Promise.all(files.map((f, i) => cache.put(new URL('jaettu/' + id + '/' + i, base).href,
      new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nimi': encodeURIComponent(f.name || 'jaettu') } }))));
    return Response.redirect(new URL('./?jaettu=' + id, base).href, 303);
  }
  const q = new URLSearchParams();
  for (const k of ['title', 'text', 'url']) { const v = String(data.get(k) || '').trim(); if (v) q.set(k, v.slice(0, 4000)); }
  return Response.redirect(new URL('./' + (String(q) ? '?' + q : ''), base).href, 303);
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/jaa')) {
    event.respondWith(shareTarget(event.request));
    return;
  }
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/versio.json') || url.searchParams.has('lataa')) return;   // päivityksen tarkistus ja lataus aina suoraan verkosta
  // app.html (Pulun sivu): heti välimuistista. Uuden version hakee kuori.
  if (url.pathname.endsWith('/app.html')) {
    event.respondWith(caches.open(SIVU).then(async cache => {
      const hit = await cache.match('app.html');
      if (hit) return hit;
      const response = await fetch(event.request, { cache: 'no-cache' });
      if (response.ok) event.waitUntil(cache.put('app.html', response.clone()));
      return response;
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
