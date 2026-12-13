import { normalize } from './format'

export type CreditRole = 'auteur' | 'compositeur' | 'producteur'
export type Credit = { nom: string; roles: CreditRole[] }

// Rôles (libellés corses) et leur couleur d'affichage
export const CREDIT_ROLES: { id: CreditRole; label: string; color: string }[] = [
  { id: 'auteur', label: 'Autori', color: '#7DB2FF' },
  { id: 'compositeur', label: 'Cumpusitori', color: '#C9A8FF' },
  { id: 'producteur', label: 'Pruduttori', color: '#62D9A5' },
]
// Mauve du filtre / de la statistique « Fonti »
export const CREDITS_COLOR = '#c084fc'

export const hasCredits = (s: { credits?: unknown }): boolean => Array.isArray(s.credits) && s.credits.length > 0

// Nettoie une liste de crédits (noms vides, doublons, rôles inconnus) — utilisé côté appli ET côté serveur
export function cleanCredits(v: unknown): Credit[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  const out: Credit[] = []
  for (const c of v as any[]) {
    const nom = typeof c?.nom === 'string' ? c.nom.trim().replace(/\s+/g, ' ') : ''
    const key = normalize(nom)
    if (!nom || nom.length > 120 || seen.has(key)) continue
    seen.add(key)
    const roles = CREDIT_ROLES.map(r => r.id).filter(id => Array.isArray(c.roles) && c.roles.includes(id))
    out.push({ nom, roles })
  }
  return out.slice(0, 30)
}

export const roleLabels = (roles: CreditRole[]): string[] =>
  CREDIT_ROLES.filter(r => roles.includes(r.id)).map(r => r.label)

// « Anna Santini (autori, cumpusitori); Petru Casanova » — pour l'export Excel
export const formatCredits = (credits: unknown): string =>
  cleanCredits(credits).map(c => (c.roles.length ? `${c.nom} (${roleLabels(c.roles).join(', ').toLowerCase()})` : c.nom)).join('; ')

// Noms déjà utilisés dans le catalogue (avec leur nombre de chansons), pour l'autocomplétion
export function knownCreditNames(catalog: { credits?: Credit[] | null }[]): { nom: string; count: number }[] {
  const byKey = new Map<string, { spellings: Map<string, number>; count: number }>()
  for (const s of catalog) {
    for (const c of s.credits || []) {
      const key = normalize(c.nom)
      const e = byKey.get(key) || { spellings: new Map<string, number>(), count: 0 }
      e.count++
      e.spellings.set(c.nom, (e.spellings.get(c.nom) || 0) + 1)
      byKey.set(key, e)
    }
  }
  return Array.from(byKey.values())
    .map(e => ({ nom: Array.from(e.spellings.entries()).sort((a, b) => b[1] - a[1])[0][0], count: e.count }))
    .sort((a, b) => a.nom.localeCompare(b.nom))
}
