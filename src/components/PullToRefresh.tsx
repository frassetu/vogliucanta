'use client'

import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'

const THRESHOLD = 56 // distance (amortie) à atteindre pour déclencher
const MAX = 90

// Le geste ne démarre que si la zone touchée est déjà tout en haut (page ET conteneurs qui défilent)
// et pas sur un champ de saisie.
function canPullFrom(target: EventTarget | null): boolean {
  let el = target as HTMLElement | null
  while (el && el !== document.body && el !== document.documentElement) {
    const tag = el.tagName
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || el.isContentEditable) return false
    const oy = getComputedStyle(el).overflowY
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight && el.scrollTop > 0) return false
    el = el.parentElement
  }
  return window.scrollY <= 0
}

// Rafraîchissement en tirant vers le bas, dans toutes les pages (la PWA installée n'a pas ce geste d'origine).
export default function PullToRefresh({ onRefresh, disabled = false }: { onRefresh: () => Promise<void> | void; disabled?: boolean }) {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startY = useRef<number | null>(null)
  const startX = useRef(0)
  const pullRef = useRef(0)
  const busy = useRef(false)
  const cb = useRef(onRefresh)
  cb.current = onRefresh

  useEffect(() => {
    if (disabled) { setPull(0); return }
    const onStart = (e: TouchEvent) => {
      if (busy.current || e.touches.length !== 1 || !canPullFrom(e.target)) { startY.current = null; return }
      startY.current = e.touches[0].clientY
      startX.current = e.touches[0].clientX
      pullRef.current = 0
    }
    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return
      const dy = e.touches[0].clientY - startY.current
      const dx = Math.abs(e.touches[0].clientX - startX.current)
      if (dy <= 0 || dx > dy) {
        if (pullRef.current !== 0) { pullRef.current = 0; setPull(0) }
        if (dy < -10) startY.current = null // l'utilisateur fait défiler vers le bas : ce n'est pas un « tirer »
        return
      }
      const p = Math.min(MAX, dy * 0.5)
      pullRef.current = p
      setPull(p)
    }
    const onEnd = async () => {
      if (startY.current === null) return
      startY.current = null
      const p = pullRef.current
      pullRef.current = 0
      if (p < THRESHOLD) { setPull(0); return }
      busy.current = true
      setRefreshing(true)
      setPull(THRESHOLD)
      try {
        await Promise.all([Promise.resolve(cb.current()), new Promise(r => setTimeout(r, 800))])
      } catch { /* pas grave : on referme l'indicateur */ } finally {
        busy.current = false
        setRefreshing(false)
        setPull(0)
      }
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [disabled])

  if (pull <= 0 && !refreshing) return null
  return (
    <div aria-hidden="true" className="fixed left-0 right-0 z-[70] flex justify-center pointer-events-none"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 64px)', transform: `translateY(${pull * 0.6 - 24}px)`, opacity: Math.min(1, pull / THRESHOLD) }}>
      <div className="w-9 h-9 rounded-full bg-card border border-border shadow-lg flex items-center justify-center">
        <RefreshCw className={`w-4 h-4 text-accent ${refreshing ? 'animate-spin' : ''}`}
          style={refreshing ? undefined : { transform: `rotate(${(pull / MAX) * 270}deg)` }} />
      </div>
    </div>
  )
}
