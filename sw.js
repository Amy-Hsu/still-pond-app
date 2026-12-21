// Still Pond: keeps a copy of the app on the device, so the web page opens fast and works without internet.
// publish.sh replaces 78188ce5b142 on every publish, so phones and tablets pick up the new files after an update.
const CACHE = 'still-pond-78188ce5b142';
// Fonts and the MP3 packer come from other sites; they are saved the first time they are used.
const EXTRA = 'still-pond-extra-v1';
const EXTRA_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Only this app's own old copies are removed: other apps on the same site keep theirs.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('still-pond-') && k !== CACHE && k !== EXTRA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (EXTRA_HOSTS.includes(url.hostname)) {
    // Saved copy first; otherwise fetch it and keep it for next time.
    e.respondWith(caches.open(EXTRA).then(async (c) => {
      const cached = await c.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // Answer from the saved copy straight away and refresh it in the background.
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const cached = await c.match(req, { ignoreSearch: true });
    const fresh = fetch(req)
      .then((res) => { if (res.ok) c.put(req, res.clone()); return res; })
      .catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    // Not saved yet: use the network; without internet, open the saved app page instead of an error page.
    return (await fresh) || (req.mode === 'navigate' && await c.match('./index.html')) || Response.error();
  }));
});
