// Offline service worker. VERSION and PRECACHE are injected by tools/build.mjs.
const VERSION = '__VERSION__';
const PRECACHE = "__PRECACHE__"; // { "path/to/file": "contentHash", ... }
const CACHE = 'fa-' + VERSION;
const MANIFEST_KEY = '__manifest__';

const abs = (p) => new URL(p, self.registration.scope).href;

async function broadcast(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Reuse unchanged files from older caches so big audio is not re-downloaded.
    const reuse = {};
    for (const name of await caches.keys()) {
      if (!name.startsWith('fa-') || name === CACHE) continue;
      const old = await caches.open(name);
      const m = await old.match(abs(MANIFEST_KEY));
      if (!m) continue;
      const oldMap = await m.json();
      for (const [p, h] of Object.entries(oldMap)) if (PRECACHE[p] === h && !reuse[p]) reuse[p] = old;
    }
    const paths = Object.keys(PRECACHE);
    let done = 0;
    const queue = paths.slice();
    async function worker() {
      while (queue.length) {
        const p = queue.shift();
        const url = abs(p);
        let res = reuse[p] && await reuse[p].match(url);
        if (!res) {
          res = await fetch(new Request(url, { cache: 'reload' }));
          if (!res.ok) throw new Error(`precache ${p}: HTTP ${res.status}`);
        }
        await cache.put(url, res);
        done++;
        if (done % 5 === 0 || done === paths.length) broadcast({ type: 'sw-progress', done, total: paths.length });
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker));
    await cache.put(abs(MANIFEST_KEY), new Response(JSON.stringify(PRECACHE), { headers: { 'Content-Type': 'application/json' } }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('fa-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
    broadcast({ type: 'sw-ready', version: VERSION });
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let url = req.url.split('#')[0].split('?')[0];
    if (url.endsWith('/')) url += 'index.html';
    const hit = await cache.match(url);
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (e) {
      if (req.mode === 'navigate') {
        const home = await cache.match(abs('index.html'));
        if (home) return home;
      }
      throw e;
    }
  })());
});
