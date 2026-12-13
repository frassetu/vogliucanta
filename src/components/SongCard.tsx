'use client'

import { Heart, Pin } from 'lucide-react'
import { Song, hasContent, hasTranslation } from '@/lib/supabase'
import VerifiedBadge from './VerifiedBadge'
import InstrumentalMark from './InstrumentalMark'
import TranslationMark from './TranslationMark'
import CreditsMark from './CreditsMark'
import { hasCredits } from '@/lib/credits'
import { getColor, getInitials } from '@/lib/format'

interface Props {
  song: Song
  isFavorite: boolean
  onSelect: () => void
  onToggleFavorite: () => void
  rank?: number
  trackNumber?: number | null
  subtitle?: string
  rightLabel?: string
  isAdmin?: boolean
}

export default function SongCard({ song, isFavorite, onSelect, onToggleFavorite, rank, trackNumber, subtitle, rightLabel, isAdmin }: Props) {
  const color = getColor(song.artiste)

  return (
    <div
      className="flex items-center gap-3 p-3 rounded-xl bg-card hover:bg-border transition-colors cursor-pointer"
      onClick={onSelect}
    >
      {rank !== undefined ? (
        <div className="w-9 text-center flex-shrink-0">
          <span className={`font-display font-bold text-sm ${rank <= 3 ? 'text-accent' : 'text-muted'}`}>
            {rank}
          </span>
        </div>
      ) : trackNumber ? (
        <div className="w-9 text-center flex-shrink-0">
          <span className="font-display font-semibold text-sm text-muted">
            {trackNumber}
          </span>
        </div>
      ) : (
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[10px] font-bold flex-shrink-0"
          style={{ background: `${color}22`, border: `1.5px solid ${color}44`, color }}
        >
          {getInitials(song.artiste)}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium leading-snug flex items-center gap-1.5 min-w-0 ${hasContent(song) ? 'text-text' : 'text-muted italic'}`}>
          <span className="truncate">{song.titre}</span>
          {song.verifiee && !song.instrumentale && <VerifiedBadge className="w-4 h-4" />}
        </p>
        <p className="text-muted text-xs truncate">
          {subtitle || `${song.artiste}${song.album ? ` · ${song.album}` : ''}`}
        </p>
      </div>
      {rightLabel && (
        <span className="text-xs text-muted flex-shrink-0 whitespace-nowrap">{rightLabel}</span>
      )}
      {song.instrumentale && <InstrumentalMark className="w-4 h-4" />}
      {!song.instrumentale && hasTranslation(song) && <TranslationMark />}
      {isAdmin && hasCredits(song) && <CreditsMark />}
      {song.epinglee && <Pin className="w-4 h-4 flex-shrink-0 text-accent fill-accent" aria-label="Appuntata" />}
      <button
        onClick={e => { e.stopPropagation(); onToggleFavorite() }}
        className="p-1 flex-shrink-0"
      >
        <Heart
          className={`w-4 h-4 transition-colors ${isFavorite ? 'text-red-500 fill-red-500' : 'text-muted'}`}
        />
      </button>
    </div>
  )
}
