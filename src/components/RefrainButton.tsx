'use client'

import { RefObject } from 'react'
import { Bold } from 'lucide-react'
import { toggleRefrain } from '@/lib/lyrics'

// Met la partie SÉLECTIONNÉE des paroles en refrain (gras + couleur), ou l'enlève si elle l'est déjà.
export default function RefrainButton({ textareaRef, value, onChange }: { textareaRef: RefObject<HTMLTextAreaElement>; value: string; onChange: (v: string) => void }) {
  const apply = () => {
    const ta = textareaRef.current
    if (!ta) return
    const res = toggleRefrain(value, ta.selectionStart, ta.selectionEnd)
    if (!res) return
    onChange(res.text)
    // La sélection est rétablie une fois le texte mis à jour
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(res.selStart, res.selEnd)
    })
  }
  return (
    <button type="button" onMouseDown={e => e.preventDefault()} onClick={apply}
      aria-label="Rifrain (selezziunà un passaghju prima)" title="Rifrain : selezziunà un passaghju, po tocca"
      className="flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border text-xs font-medium"
      style={{ color: '#FFA94D' }}>
      <Bold className="w-3.5 h-3.5" strokeWidth={3} />
      Rifrain
    </button>
  )
}
