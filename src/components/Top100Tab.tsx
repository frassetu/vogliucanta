'use client'

import { useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import { supabase, Song, hasContent } from '@/lib/supabase'
import SongCard from './SongCard'

interface Props {
  favorites: number[]
  onSelectSong: (s: Song, playlist?: Song[]) => void
  onToggleFavorite: (id: number) => void
}

export default function Top100Tab({ favorites, onSelectSong, onToggleFavorite }: Props) {
  const [songs, setSongs] = useState<{ song: Song; count: number }[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const { data } = await supabase
        .from('chansons')
        .select('*')
        .gt('view_count', 0)
        .not('paroles', 'is', null)
        .or('instrumentale.is.null,instrumentale.eq.false')
        .order('view_count', { ascending: false })
        .limit(150)
      if (data) {
        setSongs(data.filter(song => hasContent(song) && !song.instrumentale).slice(0, 100).map(song => ({ song, count: song.view_count || 0 })))
      }
      setLoading(false)
    }
    load()
  }, [])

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
