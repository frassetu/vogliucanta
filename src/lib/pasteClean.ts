import type { ClipboardEvent } from 'react'

// Nettoie un texte collé depuis un autre endroit (surtout la « détection de texte » d'iPhone, Photos, Safari…) :
// espaces insécables, caractères invisibles, retours à la ligne exotiques et espaces en fin de ligne.
// On ne touche ni aux apostrophes, ni aux accents, ni aux lignes vides entre les couplets.
export function cleanPastedText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029\u0085\u000B\u000C]/g, '\n')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF\uFFFC\u00AD]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]+$/g, '')
}

// À brancher sur onPaste d'un <textarea> ou <input> : si le texte collé a besoin d'être nettoyé,
// on insère la version propre à la place ; sinon on laisse le navigateur coller normalement.
export function handlePasteClean(e: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
  const raw = e.clipboardData?.getData('text/plain')
  if (!raw) return
  const cleaned = cleanPastedText(raw)
  if (cleaned === raw) return
  e.preventDefault()
  const el = e.currentTarget
  // insertText déclenche l'événement « input » (donc le onChange de React) et garde l'historique d'annulation.
  // On vérifie que le champ a vraiment changé : sur certains iPhone la commande répond « oui » sans rien insérer.
  const before = el.value
  try { document.execCommand && document.execCommand('insertText', false, cleaned) } catch { /* on passe au plan B */ }
  if (el.value !== before) return
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  el.setRangeText(cleaned, start, end, 'end')
  el.dispatchEvent(new Event('input', { bubbles: true }))
}