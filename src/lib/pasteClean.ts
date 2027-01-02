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

// Transforme du texte mis en forme (HTML) en texte simple EN GARDANT les retours à la ligne.
// Certaines sources (PDF, pages web…) ne mettent les lignes que dans la version « riche » du presse-papiers :
// la version « texte simple » les a perdues.
export function htmlToText(html: string): string {
  if (typeof DOMParser === 'undefined') return ''
  const keepNewlines = /white-space:\s*pre|<pre[\s>]/i.test(html)
  let h = html.replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, '')
  if (!keepNewlines) h = h.replace(/\s*[\r\n]+\s*/g, ' ') // les retours « de mise en page » du code HTML ne sont pas des lignes
  h = h
    .replace(/<br\s*\/?>\s*(<\/(?:p|div|li|h[1-6]|tr|blockquote|pre)>)/gi, '$1') // un <br> qui finit un bloc ne compte pas deux fois
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote|pre|ul|ol|table)>/gi, '\n')
  const doc = new DOMParser().parseFromString(h, 'text/html')
  return (doc.body?.textContent ?? '').replace(/\n+$/, '')
}

// Choisit le meilleur texte entre la version « simple » et la version « riche » du presse-papiers :
// on prend la version riche seulement si c'est EXACTEMENT le même texte avec plus de retours à la ligne.
export function pickPastedText(plain: string, html: string): string {
  const p = cleanPastedText(plain || '')
  if (!html) return p
  const h = cleanPastedText(htmlToText(html))
  if (!h) return p
  if (!p) return h
  const squash = (t: string) => t.replace(/\s+/g, '')
  const breaks = (t: string) => (t.match(/\n/g) || []).length
  return squash(h) === squash(p) && breaks(h) > breaks(p) ? h : p
}

// Lit le presse-papiers (bouton « Incollà »). Essaie d'abord la version riche pour ne pas perdre les lignes.
export async function readClipboardText(): Promise<string> {
  const c = navigator.clipboard
  if (typeof c.read === 'function') {
    try {
      const items = await c.read()
      let plain = ''
      let html = ''
      for (const item of items) {
        if (item.types.includes('text/plain')) plain = await (await item.getType('text/plain')).text()
        if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text()
      }
      if (plain || html) return pickPastedText(plain, html)
    } catch (e) {
      // Refus de l'utilisateur : on ne redemande pas une deuxième fois
      if (e instanceof Error && e.name === 'NotAllowedError') throw e
    }
  }
  return pickPastedText(await c.readText(), '')
}

// À brancher sur onPaste d'un <textarea> ou <input> : si le texte collé a besoin d'être nettoyé,
// on insère la version propre à la place ; sinon on laisse le navigateur coller normalement.
export function handlePasteClean(e: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
  const raw = e.clipboardData?.getData('text/plain') ?? ''
  const html = e.clipboardData?.getData('text/html') ?? ''
  if (!raw && !html) return
  const cleaned = pickPastedText(raw, html)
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