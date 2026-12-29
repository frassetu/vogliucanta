'use client'

import VerifiedBadge from './VerifiedBadge'
import InstrumentalMark from './InstrumentalMark'

// Deux cases à cocher réservées à l'administrateur (formulaires d'ajout et de modification) :
// « Instrumentali » (pas de paroles, la chanson affiche 🎼) et « Verificata » (badge bleu, visible seulement de l'admin).
interface Props {
  instrumentale: boolean
  verifiee: boolean
  onChange: (next: { instrumentale: boolean; verifiee: boolean }) => void
  // true : deux petits boutons à icône seule, à glisser dans une ligne existante (éditeur plein écran)
  compact?: boolean
}

export default function SongFlags({ instrumentale, verifiee, onChange, compact = false }: Props) {
  if (compact) {
    const base = 'flex items-center justify-center w-9 h-8 rounded-lg border flex-shrink-0 transition-colors'
    const on = 'border-accent bg-accent/15'
    const off = 'border-border bg-card opacity-60'
    return (
      <>
        <button type="button" role="switch" onMouseDown={(e) => e.preventDefault()} aria-checked={instrumentale} aria-label="Instrumentali" title="Instrumentali"
          onClick={() => onChange({ instrumentale: !instrumentale, verifiee: !instrumentale ? false : verifiee })}
          className={`${base} ${instrumentale ? on : off}`}>
          <InstrumentalMark className="w-4 h-4" />
        </button>
        {!instrumentale && (
          <button type="button" role="switch" onMouseDown={(e) => e.preventDefault()} aria-checked={verifiee} aria-label="Verificata" title="Verificata"
            onClick={() => onChange({ instrumentale, verifiee: !verifiee })}
            className={`${base} ${verifiee ? on : off}`}>
            <VerifiedBadge className="w-4 h-4" />
          </button>
        )}
      </>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-card border border-border cursor-pointer">
        <input
          type="checkbox"
          checked={instrumentale}
          onChange={(e) => onChange({ instrumentale: e.target.checked, verifiee: e.target.checked ? false : verifiee })}
          className="w-4 h-4 accent-accent"
        />
        <span className="text-text text-sm flex items-center gap-2">Instrumentali <InstrumentalMark className="w-4 h-4" /></span>
      </label>
      {!instrumentale && (
        <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-card border border-border cursor-pointer">
          <input
            type="checkbox"
            checked={verifiee}
            onChange={(e) => onChange({ instrumentale, verifiee: e.target.checked })}
            className="w-4 h-4 accent-accent"
          />
          <span className="text-text text-sm flex items-center gap-2">Verificata <VerifiedBadge className="w-4 h-4" /></span>
        </label>
      )}
    </div>
  )
}
