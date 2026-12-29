// Keeps a copy of the app, so the office can open when the internet is down.
// The newest file wins when there is internet. The copy is only used when there is not.
const CACHE = 'zx-papers-4';

// The new copy must be complete before the old one goes away.
self.addEventListener('install', (event) => event.waitUntil(keepAll()));
self.addEventListener('activate', (event) => event.waitUntil(dropOld()));

async function keepAll() {
  const files = await (await fetch('files.json')).json();
  const cache = await caches.open(CACHE);
  await cache.addAll(files);
  await self.skipWaiting();
}

async function dropOld() {
  const old = (await caches.keys()).filter((key) => key.startsWith('zx-papers-') && key !== CACHE);
  await Promise.all(old.map((key) => caches.delete(key)));
  await clients.claim();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(newest(request));
});

async function newest(request) {
  const cache = await caches.open(CACHE);
  const copy = () => cache.match(request, { ignoreSearch: true });
  try {
    const answer = await fetch(request);
    if (!answer.ok) return (await copy()) ?? answer;
    cache.put(request, answer.clone());
    return answer;
  } catch {
    return (await copy()) ?? Response.error();
  }
}
