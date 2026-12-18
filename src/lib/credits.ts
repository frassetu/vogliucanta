import { normalize } from './format'

export type CreditRole = 'auteur' | 'compositeur' | 'producteur' | 'traducteur' | 'adaptateur'
export type Credit = { nom: string; roles: CreditRole[] }

// Rôles (libellés corses) et leur couleur d'affichage
export const CREDIT_ROLES: { id: CreditRole; label: string; color: string }[] = [
  { id: 'auteur', label: 'Autori', color: '#7DB2FF' },
  { id: 'compositeur', label: 'Cumpusitori', color: '#C9A8FF' },
  { id: 'producteur', label: 'Pruduttori', color: '#62D9A5' },
  // Jaune = même couleur que le symbole des traductions
  { id: 'traducteur', label: 'Traduzzioni', color: '#facc15' },
  // Orange = couleur d'accent de l'appli
  { id: 'adaptateur', label: 'Adattazioni', color: '#FF6B00' },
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
export function knownCreditNames(catalog: { credits?: Credit[] | null }[]): { nom: string; count: number; roles: CreditRole[] }[] {
  const byKey = new Map<string, { spellings: Map<string, number>; count: number; combos: Map<string, { n: number; roles: CreditRole[] }> }>()
  for (const s of catalog) {
    for (const c of s.credits || []) {
      const key = normalize(c.nom)
      const e = byKey.get(key) || { spellings: new Map<string, number>(), count: 0, combos: new Map<string, { n: number; roles: CreditRole[] }>() }
      e.count++
      const ck = c.roles.join(',')
      e.combos.set(ck, { n: (e.combos.get(ck)?.n || 0) + 1, roles: c.roles })
      e.spellings.set(c.nom, (e.spellings.get(c.nom) || 0) + 1)
      byKey.set(key, e)
    }
  }
  return Array.from(byKey.values())
    // roles = rôles les plus fréquents de cette personne : pré-cochés quand on la rajoute (« toujours producteur »)
    .map(e => ({ nom: Array.from(e.spellings.entries()).sort((a, b) => b[1] - a[1])[0][0], count: e.count, roles: Array.from(e.combos.values()).sort((a, b) => b.n - a.n)[0].roles }))
    .sort((a, b) => a.nom.localeCompare(b.nom))
}

// Ajoute des personnes à une liste de crédits : une personne déjà présente garde ses rôles et reçoit les nouveaux
export function mergeCredits(existing: unknown, add: Credit[]): Credit[] {
  const out = cleanCredits(existing).map(c => ({ ...c, roles: [...c.roles] }))
  for (const a of cleanCredits(add)) {
    const i = out.findIndex(c => normalize(c.nom) === normalize(a.nom))
    if (i < 0) out.push(a)
    else out[i].roles = CREDIT_ROLES.map(r => r.id).filter(id => out[i].roles.includes(id) || a.roles.includes(id))
  }
  return out
}

// Renomme (to = nouveau nom) ou retire (to = null) une personne dans une liste de crédits.
// Si le nouveau nom existe déjà dans la liste, les deux sont fusionnés (rôles réunis).
export function renameCredit(list: unknown, from: string, to: string | null): { credits: Credit[]; changed: boolean } {
  const cur = cleanCredits(list)
  const fk = normalize(from)
  const moved = cur.find(c => normalize(c.nom) === fk)
  if (!moved) return { credits: cur, changed: false }
  const rest = cur.filter(c => normalize(c.nom) !== fk)
  if (to === null) return { credits: rest, changed: true }
  if (!rest.some(c => normalize(c.nom) === normalize(to))) {
    return { credits: cur.map(c => (normalize(c.nom) === fk ? { ...c, nom: to } : c)), changed: true }
  }
  return { credits: mergeCredits(rest, [{ nom: to, roles: moved.roles }]), changed: true }
}
