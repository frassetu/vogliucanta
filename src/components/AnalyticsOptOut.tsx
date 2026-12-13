'use client'

import { useEffect, useState } from 'react'
import { NO_ANALYTICS_KEY } from './AnalyticsClient'

// Interrupteur : ne pas compter les visites faites depuis CET appareil dans Vercel Analytics.
export default function AnalyticsOptOut() {
  const [off, setOff] = useState(false)
  useEffect(() => {
    try { setOff(localStorage.getItem(NO_ANALYTICS_KEY) === '1') } catch { /* ignoré */ }
  }, [])
  const toggle = () => {
    const next = !off
    try {
      if (next) localStorage.setItem(NO_ANALYTICS_KEY, '1')
      else localStorage.removeItem(NO_ANALYTICS_KEY)
    } catch { /* ignoré */ }
    setOff(next)
  }
  return (
    <div className="bg-card rounded-2xl p-4 flex items-center justify-between gap-3">
      <div>
        <p className="text-text text-sm font-medium">Ùn cuntà micca e mo visite</p>
        <p className="text-muted text-xs mt-1">Ne pas compter les visites de cet appareil dans Vercel Analytics (à régler sur chaque appareil).</p>
      </div>
      <button
        onClick={toggle}
        role="switch"
        aria-checked={off}
        aria-label="Ne pas compter mes visites"
        className={`relative w-12 h-7 rounded-full flex-shrink-0 transition-colors ${off ? 'bg-accent' : 'bg-border'}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white transition-transform ${off ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  )
}
