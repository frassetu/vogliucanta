'use client'

import { useEffect, useState } from 'react'
import { supabase, Song } from '@/lib/supabase'
import { getAllSongs } from '@/lib/songs'
import { useSongsVersion } from '@/hooks/useSongsVersion'
import SongCard from './SongCard'

interface Props {
  favorites: number[]
  isAdmin?: boolean
  onSelectSong: (s: Song, playlist?: Song[]) => void
  onToggleFavorite: (id: number) => void
}

export default function FavoritesTab({ favorites, isAdmin, onSelectSong, onToggleFavorite }: Props) {
  const [songs, setSongs] = useState<Song[]>([])
  const [loading, setLoading] = useState(true)
  const songsVersion = useSongsVersion()

  useEffect(() => {
    if (favorites.length === 0) {
      setSongs([])
      setLoading(false)
      return
    }
    const load = async () => {
      const { data } = await supabase
        .from('chansons')
        .select('*')
        .in('id', favorites)
        .order('artiste')
      if (data) setSongs(data)
      setLoading(false)
    }
    load()
  }, [favorites, songsVersion])

  // Précédent/Suivant doit naviguer entre les chansons du même album (pas
  // seulement les favoris), on utilise donc le catalogue complet en cache.
  const handleSelect = async (song: Song) => {
    const all = await getAllSongs()
    const playlist = all
      .filter(s => s.artiste === song.artiste && s.album === song.album)
      .sort((a, b) => (a.numero || 999) - (b.numero || 999))
    onSelectSong(song, playlist)
  }

  return (
    <div className="px-4 pt-2 pb-4 max-w-lg mx-auto">
      {loading ? (
        <div className="space-y-2">
          {[...Array(4)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-card pulse" />)}
        </div>
      ) : favorites.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-4xl mb-3">🤍</p>
          <p className="font-display font-semibold text-text">Ancu nisunu favuritu</p>
          <p className="text-sm text-text-muted mt-1">Picchjeti nant'à u cori d'una canzona</p>
        </div>
      ) : (
        <div className="space-y-2 fade-in">
          {songs.map(song => (
            <SongCard
              isAdmin={isAdmin}
              key={song.id}
              song={song}
              isFavorite={true}
              onSelect={() => handleSelect(song)}
              onToggleFavorite={() => onToggleFavorite(song.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}