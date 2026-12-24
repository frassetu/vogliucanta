'use client'

import { RefObject, useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import { cleanPastedText } from '@/lib/pasteClean'

// Bouton « Incollà » : lit directement le presse-papiers et insère le texte là où est le curseur.
// Sert quand le menu « Coller » d'iPhone n'apparaît pas ou ne fait rien (par exemple après une copie
// faite avec la détection de texte de l'appareil photo ou de Photos).
export default function PasteButton({ textareaRef, value, onChange }: { textareaRef: RefObject<HTMLTextAreaElement>; value: string; onChange: (v: string) => void }) {
  const [msg, setMsg] = useState('')

  const paste = async () => {
    const ta = textareaRef.current
    try {
      const raw = await navigator.clipboard.readText()
      if (!raw) { setMsg('Le presse-papiers est vide.'); return }
      const text = cleanPastedText(raw)
      const start = ta?.selectionStart ?? value.length
      const end = ta?.selectionEnd ?? start
      onChange(value.slice(0, start) + text + value.slice(end))
      setMsg('')
      requestAnimationFrame(() => {
        if (!ta) return
        ta.focus()
        ta.setSelectionRange(start + text.length, start + text.length)
      })
    } catch {
      setMsg('Collage refusé : touche « Autoriser » quand iPhone le propose, ou appuie longuement dans la zone.')
    }
    setTimeout(() => setMsg(''), 6000)
  }

  return (
    <>
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={paste}
        aria-label="Incollà u testu cupiatu"
        className="flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border text-xs font-medium text-accent">
        <ClipboardPaste className="w-3.5 h-3.5" />
        Incollà
      </button>
      {msg && <span className="basis-full text-[11px] text-orange-400">{msg}</span>}
    </>
  )
}