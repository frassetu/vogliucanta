'use client'

import { Analytics } from '@vercel/analytics/react'

export const NO_ANALYTICS_KEY = 'vc-no-analytics'

// Vercel Analytics, sauf sur les appareils où l'interrupteur « Ne pas compter mes visites » (Admin > Statistichi) est activé.
export default function AnalyticsClient() {
  return (
    <Analytics
      beforeSend={event => {
        try {
          if (localStorage.getItem(NO_ANALYTICS_KEY) === '1') return null
        } catch { /* stockage indisponible : on compte normalement */ }
        return event
      }}
    />
  )
}
