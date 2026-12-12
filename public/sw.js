/* Service worker écrit à la main (remplace next-pwa).
   - Page d'accueil + fichiers de l'appli gardés en cache dès la première ouverture avec du réseau
   - Sans réseau : l'appli s'ouvre toujours depuis le cache (jamais la page d'erreur de Safari)
   - Les données (chansons) ne passent pas ici : elles sont gardées par l'appli dans IndexedDB */
const PAGES = 'vc-pages-v1'
const STATIC = 'vc-static-v1'
const KEEP = [PAGES, STATIC]

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i])
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const res = await fetch('/', { cache: 'reload' })
      if (res.ok) {
        const html = await res.clone().text()
        const pages = await caches.open(PAGES)
        await pages.put('/', res)
        // Tous les fichiers (JS/CSS/polices) cités par la page : copiés tout de suite pour le mode hors ligne
        const urls = new Set(['/manifest.json', '/icon-192.png', '/icon-512.png', '/icon.svg', '/apple-touch-icon.png', '/favicon.ico'])
        const re = /static\/(?:chunks|css|media)\/[^"'\s\\)>]+?\.(?:js|css|woff2?)(?=["'\s\\)>?]|$)/g
        for (const m of html.matchAll(re)) urls.add('/_next/' + m[0])
        const st = await caches.open(STATIC)
        await Promise.all([...urls].map(u => st.add(u).catch(() => {})))
      }
    } catch (e) { /* installation hors ligne : on continue, le cache se remplira à l'usage */ }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Supprime les anciens caches (ceux de next-pwa / workbox)
    const names = await caches.keys()
    await Promise.all(names.filter(n => !KEEP.includes(n)).map(n => caches.delete(n)))
    await self.clients.claim()
  })())
})

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])
}

async function navigate(req) {
  const pages = await caches.open(PAGES)
  const key = new URL(req.url).pathname
  try {
    const res = await withTimeout(fetch(req), 4000)
    if (res.ok) { pages.put(key, res.clone()).then(() => trim(PAGES, 40)) }
    return res
  } catch (e) {
    return (await pages.match(key)) || (await pages.match('/')) || Response.error()
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(STATIC)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) { cache.put(req, res.clone()).then(() => trim(STATIC, 300)) }
  return res
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(STATIC)
  const hit = await cache.match(req)
  const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res }).catch(() => null)
  return hit || (await net) || Response.error()
}

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return        // Supabase, polices Google… : non touchés
  if (url.pathname.startsWith('/api/')) return           // l'API reste toujours en direct
  if (req.mode === 'navigate') { event.respondWith(navigate(req)); return }
  if (url.pathname.startsWith('/_next/static/')) { event.respondWith(cacheFirst(req)); return }
  if (/\.(?:png|svg|ico|jpg|jpeg|webp|woff2?|json)$/i.test(url.pathname)) { event.respondWith(staleWhileRevalidate(req)) }
})
