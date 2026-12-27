import { Fragment, ReactNode } from 'react'

// Mise en forme des paroles, posée dans le texte lui-même par l'éditeur :
//   {{ … }}  refrain : gras + couleur d'accent de l'appli (bouton « Ripiddu »)
//   [[ … ]]  italique (bouton « italique »)
// Les deux peuvent se chevaucher. Partout ailleurs (recherche, référencement…), on lit le texte SANS ces marques.
export type Range = [number, number]
type Kind = 'b' | 'i'
const MARKS: Record<Kind, [string, string]> = { b: ['{{', '}}'], i: ['[[', ']]'] }

interface Parsed { plain: string; bold: Range[]; italic: Range[]; toPlain: number[] }

// Lit le texte : renvoie le texte sans marques, les passages en gras / en italique, et pour chaque position
// du texte d'origine la position correspondante dans le texte sans marques.
function scan(text: string): Parsed {
  let plain = ''
  const bold: Range[] = []
  const italic: Range[] = []
  const open: Record<Kind, number | null> = { b: null, i: null }
  const toPlain: number[] = new Array(text.length + 1)
  let i = 0
  while (i < text.length) {
    let handled = false
    for (const k of ['b', 'i'] as Kind[]) {
      const [o, c] = MARKS[k]
      const start = open[k]
      if (start === null && text.startsWith(o, i) && text.indexOf(c, i + 2) !== -1) {
        open[k] = plain.length
        handled = true
      } else if (start !== null && text.startsWith(c, i)) {
        if (plain.length > start) (k === 'b' ? bold : italic).push([start, plain.length])
        open[k] = null
        handled = true
      }
      if (handled) {
        toPlain[i] = plain.length
        toPlain[i + 1] = plain.length
        i += 2
        break
      }
    }
    if (handled) continue
    toPlain[i] = plain.length
    plain += text[i]
    i++
  }
  toPlain[text.length] = plain.length
  return { plain, bold, italic, toPlain }
}

// Texte SANS les marques + positions des refrains (ranges) et des passages en italique (italics) dans ce texte « propre »
export function parseRefrain(text: string): { plain: string; ranges: Range[]; italics: Range[] } {
  const p = scan(text)
  return { plain: p.plain, ranges: p.bold, italics: p.italic }
}

// Pour la recherche, le référencement, etc. : les paroles sans les marques
export const stripRefrain = (text: string | null | undefined): string => (text ? parseRefrain(text).plain : '')

// Affiche plain[a, b) en appliquant refrains (gras + couleur) et surlignage de recherche
export function sliceNodes(plain: string, a: number, b: number, refrains: Range[], highlights: Range[], keyBase: string, italics: Range[] = []): ReactNode[] {
  if (b <= a) return []
  const cuts = new Set<number>([a, b])
  for (const [s, e] of [...refrains, ...italics, ...highlights]) {
    if (s > a && s < b) cuts.add(s)
    if (e > a && e < b) cuts.add(e)
  }
  const points = Array.from(cuts).sort((x, y) => x - y)
  const out: ReactNode[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const s = points[i]
    const e = points[i + 1]
    const inRefrain = refrains.some(([rs, re]) => s >= rs && e <= re)
    const inItalic = italics.some(([is, ie]) => s >= is && e <= ie)
    const inHighlight = highlights.some(([hs, he]) => s >= hs && e <= he)
    let node: ReactNode = plain.slice(s, e)
    if (inRefrain) node = <strong className="text-accent font-bold">{node}</strong>
    if (inItalic) node = <em>{node}</em>
    if (inHighlight) node = <mark className="bg-accent/40 text-text rounded px-0.5">{node}</mark>
    out.push(<Fragment key={`${keyBase}-${i}`}>{node}</Fragment>)
  }
  return out
}

// ---- Édition : poser / retirer un refrain ou de l'italique sur la sélection du texte ----

function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges.map(r => [r[0], r[1]] as Range).sort((x, y) => x[0] - y[0])
  const out: Range[] = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push(r)
  }
  return out
}

function subtractRange(ranges: Range[], [cs, ce]: Range): Range[] {
  const out: Range[] = []
  for (const [s, e] of ranges) {
    if (e <= cs || s >= ce) { out.push([s, e]); continue }
    if (s < cs) out.push([s, cs])
    if (e > ce) out.push([ce, e])
  }
  return out
}

// Réécrit le texte avec les marques : à chaque position, d'abord on ferme, puis on ouvre
function serialize(plain: string, bold: Range[], italic: Range[]): string {
  const kinds: [Kind, Range[]][] = [['b', bold], ['i', italic]]
  let out = ''
  for (let p = 0; p <= plain.length; p++) {
    for (const [k, ranges] of kinds) if (ranges.some(([, e]) => e === p)) out += MARKS[k][1]
    for (const [k, ranges] of kinds) if (ranges.some(([s]) => s === p)) out += MARKS[k][0]
    if (p < plain.length) out += plain[p]
  }
  return out
}

function toggleMark(text: string, start: number, end: number, kind: Kind): { text: string; selStart: number; selEnd: number } | null {
  if (end <= start) return null
  const parsed = scan(text)
  const ps = parsed.toPlain[start]
  const pe = parsed.toPlain[end]
  if (ps === undefined || pe === undefined || pe <= ps) return null
  const current = kind === 'b' ? parsed.bold : parsed.italic
  const covered = current.some(([s, e]) => s <= ps && e >= pe)
  const next = mergeRanges(covered ? subtractRange(current, [ps, pe]) : [...current, [ps, pe] as Range])
  const bold = kind === 'b' ? next : parsed.bold
  const italic = kind === 'i' ? next : parsed.italic
  const all = [...bold, ...italic]
  // La sélection est replacée à l'intérieur du passage, marques exclues
  const selStart = ps + 2 * all.filter(([s]) => s <= ps).length + 2 * all.filter(([, e]) => e <= ps).length
  const selEnd = pe + 2 * all.filter(([s]) => s < pe).length + 2 * all.filter(([, e]) => e < pe).length
  return { text: serialize(parsed.plain, bold, italic), selStart, selEnd }
}

// Sélection [start, end) du textarea : si tout est déjà en refrain on l'enlève, sinon on le met.
// Renvoie le nouveau texte et la sélection à restaurer (null si rien à faire).
export const toggleRefrain = (text: string, start: number, end: number) => toggleMark(text, start, end, 'b')
export const toggleItalic = (text: string, start: number, end: number) => toggleMark(text, start, end, 'i')