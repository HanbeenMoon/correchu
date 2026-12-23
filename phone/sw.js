import files, { version } from './files.mjs';

const prefix = new URL('./', self.location.href).pathname + ':';
const cacheName = prefix + version;
const home = new URL('./', self.location.href).href;
const assets = new Set(files.map(path => new URL('../' + path, home).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const key = url.origin + url.pathname;
  if (!assets.has(key) && key !== home) return;
  const asset = key === home ? new URL('index.html', home).href : key;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(asset) ?? fetch(event.request);
  })());
});
