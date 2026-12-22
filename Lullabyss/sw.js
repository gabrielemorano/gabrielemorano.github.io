// LULLABYSS: keeps the game's files on the phone, so it plays without the internet after the first visit.
// Online, the newest page is always taken (network first); offline, the kept copy. A new page has a new VERSION.
// The store is shared by every page of the site: only this game's own old copies are cleared. One copy of a page is
// kept, whatever its address carries after the ? (the marks a messenger puts there).
const VERSION = 'lullabyss-633e7927ce92';
const KEEP = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'favicon-32.png'];
// (an answer that was sent on from another address is kept as a plain copy: a browser takes no other for a page)
const plain = async (res) => (res.redirected ? new Response(await res.blob(), { status: 200, headers: res.headers }) : res);
// (the page is loaded once and kept under its two names; a picture that is missing on the host does not matter)
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then(async (c) => {
    const res = await fetch(new Request('./', { cache: 'reload' }));
    if (!res.ok) throw new Error('the page answers ' + res.status);
    const page = await plain(res);
    await c.put('index.html', page.clone());
    await c.put('./', page);
    await Promise.allSettled(KEEP.slice(2).map((f) => c.add(new Request(f, { cache: 'reload' }))));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('lullabyss-') && n !== VERSION).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
// The kept copy is used when there is no network, when it gives no answer for 4 s, and when the host is in trouble (5xx).
const PATIENCE_MS = 4000;
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  const page = event.request.mode === 'navigate';
  const kept = () => caches.match(event.request, { ignoreSearch: true }).then((hit) => hit || (page ? caches.match('index.html') : undefined));
  // (a page is asked for anew, whatever the host said of keeping it: the newest one after an upload)
  const net = page ? fetch(event.request, { cache: 'no-cache' }) : fetch(event.request);
  event.waitUntil(net.then(async (res) => {
    if (res.status !== 200) return;
    const copy = res.clone();
    const c = await caches.open(VERSION);
    await c.put(event.request.url.split('?')[0], await plain(copy));
  }).catch(() => {}));
  const late = new Promise((go) => setTimeout(go, PATIENCE_MS)).then(kept).then((hit) => hit || net);
  event.respondWith(Promise.race([net, late]).then(
    (res) => (res.status >= 500 ? kept().then((hit) => hit || res) : res),
    () => kept().then((hit) => hit || Response.error()),
  ));
});
