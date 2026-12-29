// Keeps a copy of the app, so the office can open when the internet is down.
// The newest file wins when there is internet. The copy is only used when there is not.
const CACHE = 'zx-papers-6';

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
  event.respondWith(newest(event));
});

// A line can be open and dead: the server takes the call and never answers. Then the copy opens
// after 3 seconds. After one such file I do not wait again for each of the next ones.
const PATIENCE = 3000;
const REMEMBER = 30000;
let deadUntil = 0;

async function newest(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const copy = await cache.match(request, { ignoreSearch: true });
  if (!copy) {
    const answer = await fetch(request);
    if (answer.ok) event.waitUntil(cache.put(request, answer.clone()).catch(() => {}));
    return answer;
  }
  const fresh = load(cache, request).catch(() => copy);
  // A late answer is still good for the next visit.
  event.waitUntil(fresh);
  const patience = Date.now() < deadUntil ? 0 : PATIENCE;
  const answer = await Promise.race([fresh, wait(patience)]);
  if (!answer && patience) deadUntil = Date.now() + REMEMBER;
  return answer?.ok ? answer : copy;
}
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

// The answer counts when all of it is here, not only its first bytes.
async function load(cache, request) {
  const answer = await fetch(request);
  if (answer.ok) await cache.put(request, answer.clone());
  return answer;
}
