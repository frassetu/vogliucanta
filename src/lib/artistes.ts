import { supabase } from './supabase'
import { slugify } from './slug'

// Pages « Tutti i canzoni di … » : une adresse par artiste, /artistu/nom-de-l-artiste
export const artistSlug = (name: string | null | undefined): string => slugify(name)

// Liste des artistes qui ont au moins une chanson avec paroles, rangés par adresse.
// (deux écritures presque identiques d'un même nom donnent la même adresse : leurs chansons sont réunies)
// Gardée 10 minutes en mémoire pour ne pas relire toute la base à chaque page.
let cache: { at: number; map: Map<string, string[]> } | null = null

export async function getArtistIndex(): Promise<Map<string, string[]>> {
  if (cache && Date.now() - cache.at < 10 * 60 * 1000) return cache.map
  const names = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('chansons')
      .select('artiste')
      .not('paroles', 'is', null)
      .neq('paroles', '')
      .order('id')
      .range(from, from + 999)
    if (error || !data) break
    for (const r of data as { artiste: string }[]) if (r.artiste) names.add(r.artiste)
    if (data.length < 1000) break
  }
  const map = new Map<string, string[]>()
  names.forEach(n => {
    const slug = artistSlug(n)
    if (!slug) return
    const list = map.get(slug)
    if (list) list.push(n)
    else map.set(slug, [n])
  })
  cache = { at: Date.now(), map }
  return map
}