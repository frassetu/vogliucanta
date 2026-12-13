'use client'

import { useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import { parseTracklist, TrackRow } from '@/lib/tracklist'

// Zone « coller une tracklist » : remplit d'un coup les lignes Nº / Titulu du formulaire d'ajout.
export default function TracklistPaste({ onApply }: { onApply: (rows: TrackRow[]) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const rows = parseTracklist(text).slice(0, 100)

  const apply = () => {
    if (rows.length === 0) return
    onApply(rows)
    setText('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="w-full py-2.5 rounded-xl border border-dashed border-border text-accent text-sm font-medium flex items-center justify-center gap-1.5">
        <ClipboardPaste className="w-4 h-4" />
        Incollà una lista di tituli
      </button>
    )
  }

  return (
    <div className="rounded-xl border border-border bg-card p-3 space-y-3">
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} autoFocus
        placeholder={'Incolla a lista, un titulu per linia :\n1. Titulu unu\n2. Titulu dui\n…'}
        className="w-full px-3 py-3 rounded-xl bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors resize-y" />
      {rows.length > 0 && (
        <p className="text-muted text-xs">
          {rows.length} {rows.length > 1 ? 'canzoni ricunnisciute' : 'canzona ricunnisciuta'} — tù pudè currege dopu.
        </p>
      )}
      <div className="flex gap-2">
        <button onClick={() => { setOpen(false); setText('') }}
          className="flex-1 py-2.5 rounded-xl border border-border text-muted text-sm">
          Annullà
        </button>
        <button onClick={apply} disabled={rows.length === 0}
          className="flex-1 py-2.5 rounded-xl bg-accent text-white text-sm font-medium disabled:opacity-40">
          Riempie e linii
        </button>
      </div>
    </div>
  )
}
