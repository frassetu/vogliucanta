'use client'

import { useEffect, useState } from 'react'
import { supabase, Song } from '@/lib/supabase'
import SongCard from './SongCard'
import { useSongsVersion } from '@/hooks/useSongsVersion'
import { getAllSongs } from '@/lib/songs'

interface Props {
  isAdmin?: boolean
  favorites: number[]
  onSelectSong: (s: Song, playlist?: Song[]) => void
  onToggleFavorite: (id: number) => void
  onGoToSearch: () => void
}

export default function HomeTab({ isAdmin, favorites, onSelectSong, onToggleFavorite, onGoToSearch }: Props) {
  const [recent, setRecent] = useState<Song[]>([])
  const [pinned, setPinned] = useState<Song[]>([])
  const [loading, setLoading] = useState(true)
  const songsVersion = useSongsVersion()

  useEffect(() => {
    const load = async () => {
      const when = (x: Song) => new Date(x.paroles_updated_at || x.created_at).getTime()
      let done = false
      // Avec du réseau : deux petites requêtes (affichage rapide).
      // Récents = paroles AJOUTÉES (date d'ajout des paroles, ou à défaut date de création de la chanson).
      // On croise deux classements pour ne rater ni les chansons importées (sans date de paroles)
      // ni celles dont on a ajouté les paroles plus tard.
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          const base = () => supabase.from('chansons').select('*').not('paroles', 'is', null).neq('paroles', '')
          const [byLyrics, byCreated] = await Promise.all([
            base().not('paroles_updated_at', 'is', null).order('paroles_updated_at', { ascending: false }).limit(40),
            base().order('created_at', { ascending: false }).limit(40),
          ])
          if (!byLyrics.error && !byCreated.error) {
            const all = new Map<number, Song>()
            for (const song of [...(byLyrics.data || []), ...(byCreated.data || [])] as Song[]) all.set(song.id, song)
            setRecent(Array.from(all.values()).sort((x, y) => when(y) - when(x)).slice(0, 20))
            // Chansons épinglées (sans effet tant que la colonne n'existe pas encore dans Supabase)
            const pin = await supabase.from('chansons').select('*').eq('epinglee', true)
            setPinned(!pin.error && pin.data ? (pin.data as Song[]).sort((x, y) => when(y) - when(x)) : [])
            done = true
          }
        } catch { /* réseau KO : on retombe sur la copie locale */ }
      }
      // Sans réseau : on prend tout dans la copie du catalogue gardée sur le téléphone
      if (!done) {
        const catalogue = await getAllSongs()
        const withLyrics = catalogue.filter(s => s.paroles && s.paroles.trim() !== '')
        setRecent([...withLyrics].sort((x, y) => when(y) - when(x)).slice(0, 20))
        setPinned(catalogue.filter(s => s.epinglee).sort((x, y) => when(y) - when(x)))
      }
      setLoading(false)
    }
    load()
  }, [songsVersion])

  const formatDate = (iso: string | null | undefined) => {
    if (!iso) return ''
    return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  // Les chansons épinglées passent en tête, dans la même liste (sans doublon)
  const list = [...pinned, ...recent.filter(s => !pinned.some(p => p.id === s.id))]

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
          <p className="text-sm font-semibold text-accent mb-3">
            Paroddi novi{recent[0] ? ` · aghjurnatu u ${formatDate(recent[0].paroles_updated_at || recent[0].created_at)}` : ''}
          </p>
          <div className="space-y-2">
            {list.length === 0 ? (
              <p className="text-text-muted text-sm py-4 text-center">Nisuna canzona</p>
            ) : (
              list.map(song => (
                <SongCard
 isAdmin={isAdmin}
                  key={song.id}
                  song={song}
                  subtitle={`${song.artiste}${song.album ? ` · ${song.album}${song.annee ? ` (${song.annee})` : ''}` : ''}`}
                  isFavorite={favorites.includes(song.id)}
                  onSelect={() => onSelectSong(song, list)}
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
