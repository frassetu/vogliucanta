'use client'

import { useEffect } from 'react'
import { trackView } from '@/lib/supabase'

// Compte une vue pour le Top 100 quand la page de paroles /canzona/… est ouverte (visiteurs venus de Google, liens partagés).
export default function TrackView({ id }: { id: number }) {
  useEffect(() => { trackView(id) }, [id])
  return null
}
