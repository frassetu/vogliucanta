'use client'

import { useState } from 'react'
import { parseTracklist, TrackRow } from '@/lib/tracklist'

// Zone « coller une tracklist » : remplit d'un coup les lignes Nº / Titulu du formulaire d'ajout.
export default function TracklistPaste({ open, onClose, onApply }: { open: boolean; onClose: () => void; onApply: (rows: TrackRow[]) => void }) {
  const [text, setText] = useState('')
  const rows = parseTracklist(text).slice(0, 100)

  const apply = () => {
    if (rows.length === 0) return
    onApply(rows)
    setText('')
    onClose()
  }

  if (!open) return null

  return (
    <div className="rounded-xl border border-border bg-card p-3 space-y-3">
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} autoFocus
        placeholder="Incollà una lista da linia"
        className="w-full px-3 py-3 rounded-xl bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors resize-y" />
      {rows.length > 0 && (
        <p className="text-muted text-xs">
          {rows.length} {rows.length > 1 ? 'canzoni ricunnisciute' : 'canzona ricunnisciuta'} — tù pudè currege dopu.
        </p>
      )}
      <div className="flex gap-2">
        <button onClick={() => { onClose(); setText('') }}
          className="flex-1 py-2.5 rounded-xl border border-border text-muted text-sm">
          Annullà
        </button>
        <button onClick={apply} disabled={rows.length === 0}
          className="flex-1 py-2.5 rounded-xl bg-accent text-white text-sm font-medium disabled:opacity-40">
          Validà
        </button>
      </div>
    </div>
  )
}
