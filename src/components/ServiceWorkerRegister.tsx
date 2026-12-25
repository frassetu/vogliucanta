'use client'

import { useEffect } from 'react'

// Enregistre le service worker (mode hors ligne) — en production seulement.
// Quand une nouvelle version du site est détectée juste après l'ouverture de l'appli, la page se recharge
// toute seule pour l'afficher (jamais pendant que tu écris dans un champ, ni en boucle).
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(() => {})

    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'vc-update') return
      const el = document.activeElement as HTMLElement | null
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      const justOpened = performance.now() < 30000
      let last = 0
      try { last = Number(sessionStorage.getItem('vc-reload') || 0) } catch { /* ignoré */ }
      if (typing || !justOpened || Date.now() - last < 60000) return
      try { sessionStorage.setItem('vc-reload', String(Date.now())) } catch { /* ignoré */ }
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])
  return null
}