// Still Pond: keeps a copy of the app on the device, so the web page opens fast and works without internet.
// publish.sh replaces 8ee00fbf522c on every publish, so phones and tablets pick up the new files after an update.
const CACHE = 'still-pond-8ee00fbf522c';
// Fonts and the MP3 packer come from other sites. They are saved on the first visit: the packer at install,
// the fonts as the page fetches them, and anything fetched earlier when the page sends a "keep" message.
const EXTRA = 'still-pond-extra-v1';
const MP3_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js';
const EXTRA_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => keep([MP3_LIB]))
    .then(() => self.skipWaiting()));
});

// Saves outside files by address. Returns how many could not be saved; never throws.
async function keep(urls) {
  let missing = 0;
  try {
    const c = await caches.open(EXTRA);
    for (const u of urls) {
      let host = '';
      try { host = new URL(u).hostname; } catch (err) { continue; }
      if (!EXTRA_HOSTS.includes(host)) continue;
      if (await c.match(u, { ignoreVary: true })) continue;
      try {
        const res = await fetch(u, { mode: 'cors', credentials: 'omit' });
        if (res.ok) await c.put(u, res); else missing++;
      } catch (err) { missing++; }
    }
  } catch (err) { missing++; }
  return missing;
}

// The page asks for its fonts and the packer to be kept, and is told whether everything is now on the device.
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type !== 'keep' || !Array.isArray(d.urls)) return;
  const port = e.ports && e.ports[0];
  e.waitUntil((async () => {
    const missing = await keep(d.urls.slice(0, 2000));
    const page = await (await caches.open(CACHE)).match('./index.html');
    if (port) port.postMessage({ ok: missing === 0 && !!page, missing });
  })());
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
      const cached = await c.match(req, { ignoreVary: true });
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
