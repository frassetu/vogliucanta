import type { Credit } from './credits'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export type Song = {
  id: number
  artiste: string
  album: string
  titre: string
  annee: number | null
  numero: number | null
  paroles: string | null
  created_at: string
  paroles_updated_at?: string | null
  view_count?: number
  instrumentale?: boolean
  verifiee?: boolean
  traduction?: string | null
  epinglee?: boolean
  credits?: Credit[] | null
}

// Une chanson est « affichable » si elle a des paroles OU si c'est une instrumentale.
export const hasContent = (s: Pick<Song, 'paroles' | 'instrumentale'>): boolean =>
  !!s.instrumentale || !!(s.paroles && s.paroles.trim())

// La chanson a-t-elle une traduction (ligne par ligne, alignée sur les paroles) ?
export const hasTranslation = (s: Pick<Song, 'traduction'>): boolean => !!(s.traduction && s.traduction.trim())

// Track song views globally (shared across all users) via Supabase.
// Requires the `view_count` column + `increment_view_count` function (see README / SQL setup).
const recentViews = new Map<number, number>()

// Mêmes réglages que l'interrupteur « Ùn cuntà micca i me visiti » (Admin > Statistichi)
const NO_TRACKING_KEY = 'vc-no-analytics'

export function trackView(songId: number) {
  if (typeof window === 'undefined') return
  // Pas de comptage : robots / navigateurs automatisés, et appareils où l'interrupteur « Ùn cuntà micca i me visiti » est activé
  if (/bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent)) return
  try { if (localStorage.getItem(NO_TRACKING_KEY) === '1') return } catch { /* stockage indisponible : on compte */ }
  // Anti-rebond : ne recompte pas la même chanson si elle a été vue il y a
  // moins de 2 s (évite que la navigation ◀ ▶ ne gonfle artificiellement le Top 100).
  const now = Date.now()
  const last = recentViews.get(songId) || 0
  if (now - last < 2000) return
  recentViews.set(songId, now)
  supabase.rpc('increment_view_count', { song_id: songId }).then(({ error }) => {
    if (error) console.error('trackView error:', error.message)
  })
}
