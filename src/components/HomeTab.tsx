'use client'

import { useEffect, useState } from 'react'
import { Pin } from 'lucide-react'
import { supabase, Song } from '@/lib/supabase'
import SongCard from './SongCard'
import { useSongsVersion } from '@/hooks/useSongsVersion'

interface Props {
  isAdmin?: boolean
  favorites: number[]
  onSelectSong: (s: Song, playlist?: Song[]) => void
  onToggleFavorite: (id: number) => void
  onGoToSearch: () => void
}

export default function HomeTab({ isAdmin, favorites, onSelectSong, onToggleFavorite, onGoToSearch }: Props) {
  const [recent, setRecent] = useState<Song[]>([])
  const [pinned, setPinned] = useState<Song | null>(null)
  const [loading, setLoading] = useState(true)
  const songsVersion = useSongsVersion()

  useEffect(() => {
    const load = async () => {
      // Premier chargement seulement : les rechargements suivants se font en silence.
      // Récents = paroles AJOUTÉES (date d'ajout des paroles, ou à défaut date de création de la chanson).
      // On croise deux classements pour ne rater ni les chansons importées (sans date de paroles)
      // ni celles dont on a ajouté les paroles plus tard.
      const base = () => supabase.from('chansons').select('*').not('paroles', 'is', null).neq('paroles', '')
      const [byLyrics, byCreated] = await Promise.all([
        base().not('paroles_updated_at', 'is', null).order('paroles_updated_at', { ascending: false }).limit(40),
        base().order('created_at', { ascending: false }).limit(40),
      ])
      const all = new Map<number, Song>()
      for (const song of [...(byLyrics.data || []), ...(byCreated.data || [])] as Song[]) all.set(song.id, song)
      const when = (x: Song) => new Date(x.paroles_updated_at || x.created_at).getTime()
      const merged = Array.from(all.values()).sort((x, y) => when(y) - when(x)).slice(0, 20)
      if (byLyrics.data || byCreated.data) setRecent(merged)
      // Chanson épinglée (sans effet tant que la colonne n'existe pas encore dans Supabase)
      const pin = await supabase.from('chansons').select('*').eq('epinglee', true).limit(1)
      setPinned(!pin.error && pin.data && pin.data.length ? (pin.data[0] as Song) : null)
      setLoading(false)
    }
    load()
  }, [songsVersion])

  const formatDate = (iso: string | null | undefined) => {
    if (!iso) return ''
    return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  return (
    <div className="px-4 pb-32 max-w-lg mx-auto">
      {/* Barre de recherche figée sous le bandeau : elle reste en place quand on fait défiler les récents.
          Un appui ouvre directement la recherche avec le clavier. */}
      <div className="sticky top-[60px] z-30 bg-bg -mx-4 px-4 pt-2 pb-4">
        <button
          className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-card border border-border text-text-muted text-sm text-left"
          onClick={onGoToSearch}
        >
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          Ricircà un artistu, un titulu o una parodda
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-card pulse" />)}
        </div>
      ) : (
        <section>
          {pinned && (
            <div className="mb-5">
              <p className="text-sm font-semibold text-accent mb-2 flex items-center gap-1.5">
                <Pin className="w-4 h-4 fill-accent" aria-hidden="true" />
                Appuntata
              </p>
              <SongCard
                isAdmin={isAdmin}
                song={pinned}
                isFavorite={favorites.includes(pinned.id)}
                onSelect={() => onSelectSong(pinned, [pinned])}
                onToggleFavorite={() => onToggleFavorite(pinned.id)}
              />
            </div>
          )}
          <p className="text-sm font-semibold text-accent mb-3">
            Paroddi novi{recent[0] ? ` · aghjurnatu u ${formatDate(recent[0].paroles_updated_at || recent[0].created_at)}` : ''}
          </p>
          <div className="space-y-2">
            {recent.length === 0 ? (
              <p className="text-text-muted text-sm py-4 text-center">Nisuna canzona</p>
            ) : (
              recent.map(song => (
                <SongCard
 isAdmin={isAdmin}
                  key={song.id}
                  song={song}
                  isFavorite={favorites.includes(song.id)}
                  onSelect={() => onSelectSong(song, recent)}
                  onToggleFavorite={() => onToggleFavorite(song.id)}
                />
              ))
            )}
          </div>
        </section>
      )}
    </div>
  )
}
