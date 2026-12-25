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

// Copie dans le cache tous les fichiers (JS/CSS/polices) cités par une page HTML de l'appli
async function precacheAssets(html) {
  const urls = new Set(['/manifest.json', '/icon-192.png', '/icon-512.png', '/icon.svg', '/apple-touch-icon.png', '/favicon.ico'])
  const re = /static\/(?:chunks|css|media)\/[^"'\s\\)>]+?\.(?:js|css|woff2?)(?=["'\s\\)>?]|$)/g
  for (const m of html.matchAll(re)) urls.add('/_next/' + m[0])
  const st = await caches.open(STATIC)
  await Promise.all([...urls].map(async u => {
    if (await st.match(u)) return
    try { await st.add(u) } catch (e) { /* tant pis : le fichier sera mis en cache à l'usage */ }
  }))
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const res = await fetch('/', { cache: 'reload' })
      if (res.ok) {
        const html = await res.clone().text()
        const pages = await caches.open(PAGES)
        await pages.put('/', res)
        await precacheAssets(html)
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

// Ouverture de l'appli : si la page est déjà en cache, on l'affiche TOUT DE SUITE (même avec un réseau
// très faible ou instable), puis on la met à jour en arrière-plan pour la prochaine ouverture.
// Avant, on attendait le réseau jusqu'à 4 s avant de se rabattre sur le cache : d'où l'écran blanc en 3G faible.
// « Empreinte » d'une page : la liste des fichiers de l'appli (JS, CSS…) qu'elle utilise.
// Elle ne change que quand une nouvelle version du site est mise en ligne.
function signature(html) {
  const found = html.match(/_next\/static\/[^"'\s\\)<>?]+/g) || []
  return [...new Set(found)].sort().join('|')
}

// Prévient les pages ouvertes qu'une nouvelle version est prête (elles se rechargent si c'est sans risque)
async function notifyUpdate() {
  const list = await self.clients.matchAll({ type: 'window' })
  list.forEach(c => c.postMessage({ type: 'vc-update' }))
}

// Ouverture de l'appli : si la page est déjà en cache, on l'affiche TOUT DE SUITE (même avec un réseau
// très faible ou instable), puis on la met à jour en arrière-plan. Si une nouvelle version du site est
// détectée, la page ouverte est prévenue et se recharge toute seule (voir ServiceWorkerRegister).
async function navigate(req, event) {
  const pages = await caches.open(PAGES)
  const key = new URL(req.url).pathname
  const cached = await pages.match(key)
  const before = cached ? cached.clone() : null

  const refresh = fetch(req).then(async res => {
    if (res.ok) {
      const html = await res.clone().text()
      await pages.put(key, res.clone())
      trim(PAGES, 40)
      // Les fichiers de la nouvelle version sont mis de côté AVANT de prévenir la page
      try { await precacheAssets(html) } catch (e) {}
      if (before) {
        try {
          if (signature(await before.text()) !== signature(html)) await notifyUpdate()
        } catch (e) {}
      }
    }
    return res
  })

  if (cached) {
    refresh.catch(() => {})
    event.waitUntil(refresh.catch(() => {}))
    return cached
  }
  // Rien en cache (toute première ouverture) : on attend le réseau, avec une limite large
  try {
    return await withTimeout(refresh, 15000)
  } catch (e) {
    // Hors ligne ou réseau trop lent : on retombe sur l'appli (écran d'accueil) plutôt que sur une page d'erreur
    return (await pages.match('/')) || Response.error()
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
  if (req.mode === 'navigate') { event.respondWith(navigate(req, event)); return }
  if (url.pathname.startsWith('/_next/static/')) { event.respondWith(cacheFirst(req)); return }
  if (/\.(?:png|svg|ico|jpg|jpeg|webp|woff2?|json)$/i.test(url.pathname)) { event.respondWith(staleWhileRevalidate(req)) }
})