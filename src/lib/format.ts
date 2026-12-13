// Helpers d'affichage partagés (avant : dupliqués dans 4-5 composants).

const AVATAR_COLORS = ['#7C5CFC', '#FC5C7C', '#5CF0FC', '#FCA85C', '#5CFC8E', '#FC5CEC']

// Couleur stable dérivée d'un nom (même nom => même couleur).
export function getColor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

export function getInitials(name: string): string {
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
}

// Retire les accents pour que "valli" matche "Vallì", "un la so" matche "ùn la sò"…
export function normalize(str: string | null | undefined): string {
  if (!str) return ''
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Retire toutes les apostrophes (droite, typographiques, accent grave/aigu
    // utilisé comme apostrophe) : évite qu'une différence de frappe entre
    // l'utilisateur et les données stockées (ex: "L'Indianu") fasse échouer
    // une recherche qui devrait pourtant trouver la chanson.
    .replace(/[\u2018\u2019\u02BC\u0060\u00B4']/g, '')
    .toLowerCase()
}

// Neutralise les caractères qui ont un sens dans la syntaxe de filtre PostgREST
// (`,` `(` `)` séparateurs/groupes, `%` `_` `*` jokers, `\` échappement).
// Empêche qu'une saisie utilisateur ne casse ou détourne une requête .or()/.ilike().
export function sanitizeSearch(input: string): string {
  return input.replace(/[,()%*\\_]/g, ' ').trim()
}
// Trouve toutes les occurrences de `query` dans `text`, en ignorant accents et
// casse (comme la recherche elle-même), mais retourne les positions dans le
// texte ORIGINAL (avec ses accents), pour pouvoir surligner sans altérer le
// texte affiché. Nécessaire car la normalisation (suppression des accents)
// peut changer la longueur de certains caractères.
export function findHighlightRanges(text: string | null | undefined, query: string): Array<[number, number]> {
  if (!text || !query) return []
  const nq = normalize(query)
  if (!nq) return []

  let normalized = ''
  const map: number[] = []
  for (let i = 0; i < text.length; i++) {
    const nc = normalize(text[i])
    for (const ch of nc) {
      normalized += ch
      map.push(i)
    }
  }

  const ranges: Array<[number, number]> = []
  let from = 0
  while (true) {
    const idx = normalized.indexOf(nq, from)
    if (idx === -1) break
    const start = map[idx]
    const end = map[idx + nq.length - 1] + 1
    ranges.push([start, end])
    from = idx + nq.length
  }
  return ranges
}

// Tous les mots tapés doivent se retrouver dans le texte, dans n'importe quel ordre, sans tenir compte
// des accents, des majuscules ni des apostrophes (même règle que la recherche d'Accolta).
export function matchesAllTokens(haystack: string | null | undefined, query: string): boolean {
  const tokens = normalize(query).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return false
  const h = normalize(haystack)
  return tokens.every(t => h.includes(t))
}

// Propositions pendant la frappe : d'abord ce qui COMMENCE par le premier mot tapé, puis le reste.
export function suggestStrings(list: string[], typed: string, max = 6): string[] {
  const q = normalize(typed).trim()
  if (!q) return []
  const first = q.split(/\s+/)[0]
  const starts: string[] = []
  const contains: string[] = []
  for (const item of list) {
    if (normalize(item).trim() === q) continue // déjà tapé en entier
    if (!matchesAllTokens(item, typed)) continue
    if (normalize(item).startsWith(first)) starts.push(item)
    else contains.push(item)
  }
  return [...starts.sort((a, b) => a.localeCompare(b)), ...contains.sort((a, b) => a.localeCompare(b))].slice(0, max)
}
