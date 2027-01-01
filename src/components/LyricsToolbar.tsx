'use client'

import { MutableRefObject, RefObject, useEffect, useRef, useState } from 'react'
import { Bold, ClipboardPaste, Italic, Redo2, Undo2 } from 'lucide-react'
import { cleanPastedText } from '@/lib/pasteClean'
import { toggleItalic, toggleRefrain } from '@/lib/lyrics'

type Props = {
  textareaRef: RefObject<HTMLTextAreaElement>
  value: string
  onChange: (v: string) => void
  // true pour les paroles (gras « Ripiddu » + italique) ; false pour la traduction (annuler + coller seulement)
  formatting?: boolean
  // Passe à true pendant qu'iPhone demande l'autorisation de coller (pour que l'éditeur ne bouge pas)
  busyRef?: MutableRefObject<boolean>
}

const BTN = 'flex items-center justify-center w-9 h-8 rounded-lg border border-border text-accent'

// Barre d'outils de la zone de texte : annuler, répéter, coller, gras (Ripiddu), italique.
export default function LyricsToolbar({ textareaRef, value, onChange, formatting = false, busyRef }: Props) {
  const [msg, setMsg] = useState('')
  const [, bump] = useState(0)
  const valueRef = useRef(value)
  valueRef.current = value
  // Historique pour « annuler » : un état est gardé à chaque pause de frappe, collage ou mise en forme
  const hist = useRef({ stack: [] as string[], redo: [] as string[], last: value, t: 0 })

  useEffect(() => {
    const h = hist.current
    if (value === h.last) return
    if (h.redo.length) { h.redo = []; bump(n => n + 1) }
    const now = Date.now()
    if ((now - h.t > 800 || Math.abs(value.length - h.last.length) > 15) && h.stack[h.stack.length - 1] !== h.last) {
      h.stack.push(h.last)
      if (h.stack.length > 100) h.stack.shift()
      bump(n => n + 1)
    }
    h.t = now
    h.last = value
  }, [value])

  const restoreSelection = (a: number, b: number) => {
    const ta = textareaRef.current
    if (!ta) return
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(a, b)
    })
  }

  const undo = () => {
    const h = hist.current
    const cur = valueRef.current
    let prev = h.stack.pop()
    while (prev !== undefined && prev === cur) prev = h.stack.pop()
    if (prev === undefined) { bump(n => n + 1); return }
    // Le curseur est replacé à la fin de ce qui vient d'être restauré
    let p = 0
    while (p < prev.length && p < cur.length && prev[p] === cur[p]) p++
    let s = 0
    while (s < prev.length - p && s < cur.length - p && prev[prev.length - 1 - s] === cur[cur.length - 1 - s]) s++
    h.redo.push(cur)
    h.last = prev
    h.t = 0
    onChange(prev)
    restoreSelection(prev.length - s, prev.length - s)
    bump(n => n + 1)
  }

  // Répéter (ctrl+y) : rétablit ce que « annuler » vient d'enlever
  const redo = () => {
    const h = hist.current
    const cur = valueRef.current
    let next = h.redo.pop()
    while (next !== undefined && next === cur) next = h.redo.pop()
    if (next === undefined) { bump(n => n + 1); return }
    let p = 0
    while (p < next.length && p < cur.length && next[p] === cur[p]) p++
    let s = 0
    while (s < next.length - p && s < cur.length - p && next[next.length - 1 - s] === cur[cur.length - 1 - s]) s++
    h.stack.push(cur)
    h.last = next
    h.t = 0
    onChange(next)
    restoreSelection(next.length - s, next.length - s)
    bump(n => n + 1)
  }

  const format = (fn: typeof toggleRefrain) => () => {
    const ta = textareaRef.current
    if (!ta) return
    // On travaille sur le texte TEL QUE LE CHAMP L'AFFICHE : c'est à lui que se rapportent les positions de la
    // sélection (le champ compte un retour à la ligne « Windows » \r\n pour un seul caractère, pas l'appli).
    const text = ta.value
    let start = ta.selectionStart
    let end = ta.selectionEnd
    // Les accolades se posent contre le texte : espaces et retours à la ligne en bord de sélection sont laissés dehors
    while (start < end && /\s/.test(text[start])) start++
    while (end > start && /\s/.test(text[end - 1])) end--
    const res = fn(text, start, end)
    if (!res) return
    hist.current.t = 0
    onChange(res.text)
    restoreSelection(res.selStart, res.selEnd)
  }

  const paste = async () => {
    const ta = textareaRef.current
    if (busyRef) busyRef.current = true
    hist.current.t = 0
    try {
      const raw = await navigator.clipboard.readText()
      if (!raw) { setMsg('Le presse-papiers est vide.'); return }
      const text = cleanPastedText(raw)
      const cur = valueRef.current
      const start = ta?.selectionStart ?? cur.length
      const end = ta?.selectionEnd ?? start
      onChange(cur.slice(0, start) + text + cur.slice(end))
      setMsg('')
      restoreSelection(start + text.length, start + text.length)
    } catch (e) {
      const name = e instanceof Error ? e.name : ''
      setMsg(`iPhone n'a pas autorisé le collage${name ? ` (${name})` : ''}. Réessaie, ou appuie dans la zone puis « Coller ».`)
      ta?.focus()
    } finally {
      setTimeout(() => { if (busyRef) busyRef.current = false }, 1000)
      setTimeout(() => setMsg(''), 8000)
    }
  }

  const canUndo = hist.current.stack.length > 0
  const canRedo = hist.current.redo.length > 0
  const keep = (e: React.MouseEvent) => e.preventDefault() // garde le clavier ouvert et la sélection

  return (
    <>
      <button type="button" onMouseDown={keep} onClick={undo} disabled={!canUndo}
        aria-label="Annulà" title="Annulà (ctrl+z)"
        className={`${BTN} ${canUndo ? '' : 'opacity-40'}`}>
        <Undo2 className="w-4 h-4" />
      </button>
      <button type="button" onMouseDown={keep} onClick={redo} disabled={!canRedo}
        aria-label="Rifà" title="Rifà (ctrl+y)"
        className={`${BTN} ${canRedo ? '' : 'opacity-40'}`}>
        <Redo2 className="w-4 h-4" />
      </button>
      <button type="button" onMouseDown={keep} onClick={paste}
        aria-label="Incollà" title="Incollà"
        className={BTN}>
        <ClipboardPaste className="w-4 h-4" />
      </button>
      {formatting && (
        <>
          <button type="button" onMouseDown={keep} onClick={format(toggleRefrain)}
            aria-label="Ripiddu (selezziunà un passaghju prima)" title="Ripiddu : selezziunà un passaghju, po tocca"
            className={BTN}>
            <Bold className="w-4 h-4" strokeWidth={3} />
          </button>
          <button type="button" onMouseDown={keep} onClick={format(toggleItalic)}
            aria-label="Corsivu (selezziunà un passaghju prima)" title="Corsivu : selezziunà un passaghju, po tocca"
            className={BTN}>
            <Italic className="w-4 h-4" />
          </button>
        </>
      )}
      {msg && <span className="basis-full text-[11px] text-orange-400">{msg}</span>}
    </>
  )
}