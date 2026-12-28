// Menyimpan file aplikasi supaya Sisaku tetap terbuka tanpa internet.
// Versi terbaru dari jaringan didahulukan; simpanan dipakai kalau jaringan mati atau lambat.
const CACHE = 'sisaku-1';
const FILES = ['./', 'style.css', 'logic.js', 'icons.js', 'guide.js', 'lock.js', 'cloud.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-apple.png'];
const URLS = FILES.map((f) => new URL(f, self.registration.scope).href);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('sisaku-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url); url.search = ''; url.hash = '';
  // Data pasar dan alamat lain tidak disentuh.
  if (e.request.method !== 'GET' || !URLS.includes(url.href)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(async (r) => { if (r.ok) await cache.put(url.href, r.clone()); return r; });
    fresh.catch(() => {});
    e.waitUntil(fresh.catch(() => {}));
    const saved = await cache.match(url.href);
    if (!saved) return fresh;
    const slow = new Promise((done) => { setTimeout(() => done(saved), 3000); });
    return Promise.race([fresh.then((r) => (r.ok ? r : saved)).catch(() => saved), slow]);
  })());
});
