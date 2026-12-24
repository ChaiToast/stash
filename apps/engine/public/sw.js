/* Phones on an encrypted address only: opens without a connection, and receives Android shares. */

const SHELL = 'stash-shell-3';
const COPY = 'stash-copy';
const FILES = ['/', '/style.css', '/app.js', '/labels.js', '/manifest.webmanifest', '/icon-192.png', '/fonts/anek-latin-latin.woff2'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => ![SHELL, COPY].includes(k)).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));

async function freshOrCopy(request, name, mark) {
  const cache = await caches.open(name);
  try {
    const res = await fetch(request, { signal: AbortSignal.timeout(8000) });
    if (res.ok) await cache.put(request, res.clone());
    if (res.status === 401) await caches.delete(COPY); // disconnected: leave nothing behind
    return res;
  } catch (err) {
    const old = await cache.match(request);
    if (!old) throw err;
    if (!mark) return old;
    const headers = new Headers(old.headers);
    headers.set('x-stash-copy', '1');
    return new Response(old.body, { status: 200, headers });
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname === '/share') {
    e.respondWith(e.request.formData().then((f) => {
      const item = Object.fromEntries(['title', 'text', 'url'].map((k) => [k, String(f.get(k) || '').slice(0, 4000)]));
      return Response.redirect(`/#share=${encodeURIComponent(JSON.stringify(item))}`, 303);
    }));
    return;
  }
  if (e.request.method !== 'GET') return;
  if (/^\/api\/(session|stats|plan|posts)/.test(url.pathname)) e.respondWith(freshOrCopy(e.request, COPY, true));
  else if (!url.pathname.startsWith('/api/')) e.respondWith(freshOrCopy(e.request, SHELL, false));
});
