'use client'

import { useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import { supabase, Song, hasContent } from '@/lib/supabase'
import SongCard from './SongCard'
import { getAllSongs } from '@/lib/songs'
import { useSongsVersion } from '@/hooks/useSongsVersion'

interface Props {
  favorites: number[]
  isAdmin?: boolean
  onSelectSong: (s: Song, playlist?: Song[]) => void
  onToggleFavorite: (id: number) => void
}

export default function Top100Tab({ favorites, isAdmin, onSelectSong, onToggleFavorite }: Props) {
  const [songs, setSongs] = useState<{ song: Song; count: number }[]>([])
  const [loading, setLoading] = useState(true)
  const songsVersion = useSongsVersion()

  useEffect(() => {
    const load = async () => {
      const toRows = (list: Song[]) => list
        .filter(song => hasContent(song) && !song.instrumentale)
        .slice(0, 100)
        .map(song => ({ song, count: song.view_count || 0 }))
      let rows: { song: Song; count: number }[] | null = null
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          const { data, error } = await supabase
            .from('chansons')
            .select('*')
            .gt('view_count', 0)
            .not('paroles', 'is', null)
            .or('instrumentale.is.null,instrumentale.eq.false')
            .order('view_count', { ascending: false })
            .limit(150)
          if (!error && data) rows = toRows(data)
        } catch { /* réseau KO : copie locale */ }
      }
      if (!rows) {
        // Sans réseau : classement d'après la copie du catalogue gardée sur le téléphone (nombre de vues de la dernière synchro)
        const catalogue = await getAllSongs()
        rows = toRows(catalogue.filter(s => (s.view_count || 0) > 0).sort((x, y) => (y.view_count || 0) - (x.view_count || 0)))
      }
      setSongs(rows)
      setLoading(false)
    }
    load()
  }, [songsVersion])

  const playlist = songs.map(s => s.song)

  return (
    <div className="flex-1 px-4 pt-2 pb-24 overflow-auto max-w-lg mx-auto">
      {loading ? (
          <div className="space-y-2">
            {[...Array(10)].map((_, i) => <div key={i} className="h-14 rounded-xl bg-card pulse" />)}
          </div>
        ) : songs.length === 0 ? (
          <div className="text-center py-20 text-muted">
            <Trophy className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="font-medium text-text">Nisuna cunsultazioni pà avà</p>
            <p className="text-sm mt-1">A classificazioni si vidarà dopu à cunsultazioni di i paroddi</p>
          </div>
        ) : (
          <div className="space-y-2">
            {songs.map(({ song, count }, i) => (
              <SongCard
                isAdmin={isAdmin}
                key={song.id}
                song={song}
                rank={i + 1}
                rightLabel={`${count} ${count > 1 ? 'visti' : 'vista'}`}
                isFavorite={favorites.includes(song.id)}
                onSelect={() => onSelectSong(song, playlist)}
                onToggleFavorite={() => onToggleFavorite(song.id)}
              />
            ))}
          </div>
        )}
    </div>
  )
}
