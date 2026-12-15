import { Fragment, ReactNode } from 'react'

// Refrains : un passage des paroles entouré de {{ et }} s'affiche en gras et en couleur.
// Les marques restent dans le texte des paroles (l'éditeur les pose avec le bouton « Rifrain »).
export const REFRAIN_COLOR = '#FFA94D'
const OPEN = '{{'
const CLOSE = '}}'

export type Range = [number, number]

// Texte SANS les marques + positions des refrains dans ce texte « propre »
export function parseRefrain(text: string): { plain: string; ranges: Range[] } {
  const re = /\{\{([\s\S]*?)\}\}/g
  let plain = ''
  let last = 0
  const ranges: Range[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    plain += text.slice(last, m.index)
    const start = plain.length
    plain += m[1]
    if (m[1].length > 0) ranges.push([start, plain.length])
    last = m.index + m[0].length
  }
  plain += text.slice(last)
  return { plain, ranges }
}

// Pour la recherche, le référencement, etc. : les paroles sans les marques
export const stripRefrain = (text: string | null | undefined): string => (text ? parseRefrain(text).plain : '')

// Affiche plain[a, b) en appliquant refrains (gras + couleur) et surlignage de recherche
export function sliceNodes(plain: string, a: number, b: number, refrains: Range[], highlights: Range[], keyBase: string): ReactNode[] {
  if (b <= a) return []
  const cuts = new Set<number>([a, b])
  for (const [s, e] of [...refrains, ...highlights]) {
    if (s > a && s < b) cuts.add(s)
    if (e > a && e < b) cuts.add(e)
  }
  const points = Array.from(cuts).sort((x, y) => x - y)
  const out: ReactNode[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const s = points[i]
    const e = points[i + 1]
    const inRefrain = refrains.some(([rs, re]) => s >= rs && e <= re)
    const inHighlight = highlights.some(([hs, he]) => s >= hs && e <= he)
    let node: ReactNode = plain.slice(s, e)
    if (inRefrain) node = <strong style={{ color: REFRAIN_COLOR, fontWeight: 700 }}>{node}</strong>
    if (inHighlight) node = <mark className="bg-accent/40 text-text rounded px-0.5">{node}</mark>
    out.push(<Fragment key={`${keyBase}-${i}`}>{node}</Fragment>)
  }
  return out
}

// ---- Édition : poser / retirer un refrain sur la sélection du texte ----

function toPlainIndex(text: string, idx: number): number {
  const re = /\{\{([\s\S]*?)\}\}/g
  let removed = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const ms = m.index
    const me = ms + m[0].length
    if (idx <= ms) break
    removed += Math.min(idx, ms + OPEN.length) - ms
    if (idx > me - CLOSE.length) removed += Math.min(idx, me) - (me - CLOSE.length)
  }
  return idx - removed
}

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

function serialize(plain: string, ranges: Range[]): string {
  let out = ''
  let pos = 0
  for (const [s, e] of ranges) {
    out += plain.slice(pos, s) + OPEN + plain.slice(s, e) + CLOSE
    pos = e
  }
  return out + plain.slice(pos)
}

const toTextIndex = (ranges: Range[], p: number): number =>
  p + OPEN.length * ranges.filter(([s]) => s <= p).length + CLOSE.length * ranges.filter(([, e]) => e < p).length

// Sélection [start, end) du textarea : si tout est déjà en refrain on l'enlève, sinon on le met.
// Renvoie le nouveau texte et la sélection à restaurer (null si rien à faire).
export function toggleRefrain(text: string, start: number, end: number): { text: string; selStart: number; selEnd: number } | null {
  if (end <= start) return null
  const { plain, ranges } = parseRefrain(text)
  const ps = toPlainIndex(text, start)
  const pe = toPlainIndex(text, end)
  if (pe <= ps) return null
  const covered = ranges.some(([s, e]) => s <= ps && e >= pe)
  const next = mergeRanges(covered ? subtractRange(ranges, [ps, pe]) : [...ranges, [ps, pe] as Range])
  return { text: serialize(plain, next), selStart: toTextIndex(next, ps), selEnd: toTextIndex(next, pe) }
}
