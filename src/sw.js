// Filled in and copied to /sw.js by vite.config.ts.
const CACHE = 'app-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))))
})
// A new version waits until every open page of the old one is closed, or the person asks for it.
self.addEventListener('message', (e) => { if (e.data === 'use now') self.skipWaiting() })
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const wanted = e.request.mode === 'navigate' && url.pathname === '/' ? '/' : e.request
  e.respondWith(caches.open(CACHE).then((c) => c.match(wanted, { ignoreVary: true })).then((hit) => hit ?? fetch(e.request)))
})
