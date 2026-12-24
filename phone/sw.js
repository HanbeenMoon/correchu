import files, { version } from './files.mjs';

const prefix = new URL('./', self.location.href).pathname + ':';
const cacheName = prefix + version;
const home = new URL('./', self.location.href).href;
const assets = new Set(files.map(path => new URL('../' + path, home).href));
// The page opens without these. They come after it, and only for a phone that works with a Mac.
const large = new Set([...assets].filter(url => /\/vendor\/(mediapipe|models)\//.test(url)));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].filter(url => !large.has(url)).map(url => new Request(url, { cache: 'reload' })));
    // No skipWaiting: a page that is open keeps the version it began with.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'now') event.waitUntil(self.skipWaiting());
  if (event.data === 'all') event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    for (const url of large) if (!await cache.match(url)) await cache.add(new Request(url, { cache: 'no-cache' })).catch(() => {});
  })());
});

/** A film is asked for piece by piece, and Safari plays none that comes as a whole. What is kept here is always the whole. */
async function piece(request, whole) {
  const asked = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (!asked || whole.status !== 200) return whole;
  const bytes = await whole.blob(), from = Number(asked[1]), to = Math.min(asked[2] ? Number(asked[2]) : Infinity, bytes.size - 1);
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.size}` } });
  return new Response(bytes.slice(from, to + 1), { status: 206, headers: { 'Content-Type': whole.headers.get('content-type') ?? '', 'Content-Length': String(to + 1 - from), 'Content-Range': `bytes ${from}-${to}/${bytes.size}` } });
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const key = url.origin + url.pathname;
  if (!assets.has(key) && key !== home) return;
  const asset = key === home ? new URL('index.html', home).href : key;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName), kept = await cache.match(asset);
    if (kept) return piece(event.request, kept);
    const answer = await fetch(asset); // without the question in the address: what somebody shared to the app is nobody else's business
    if (answer.ok && large.has(asset)) await cache.put(asset, answer.clone());
    return piece(event.request, answer);
  })());
});
