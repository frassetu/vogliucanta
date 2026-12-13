export type TrackRow = { numero: string; titre: string }

// Transforme une tracklist collée (Spotify, Deezer, Wikipédia, pochette…) en lignes numéro / titre.
// Reconnaît « 1. Titre », « 01 - Titre », « 1) Titre », « 1 Titre » ou simplement un titre par ligne.
// Les durées (3:45, (3:45), - 3:45) et les puces sont retirées. Sans numéros, on numérote dans l'ordre.
// « UNA MENTA » -> « Una menta » : si le titre est entièrement en majuscules, seule la première lettre reste en majuscule.
function fixCase(titre: string): string {
  if (titre !== titre.toUpperCase() || titre === titre.toLowerCase()) return titre
  const lower = titre.toLowerCase()
  let i = 0
  while (i < lower.length && lower[i] === lower[i].toUpperCase()) i++ // première lettre (les chiffres, apostrophes… n'ont pas de majuscule)
  return i >= lower.length ? lower : lower.slice(0, i) + lower[i].toUpperCase() + lower.slice(i + 1)
}

export function parseTracklist(text: string): TrackRow[] {
  const HEADER = /^(?:track\s?list|tracks?|titres?|titulu|disc|disk|disque|cd)\s*\d*\s*:?$/i
  const BULLET = /^[•*\-–—]\s+/
  const DURATION = /\s*(?:[-–—|·]\s*)?[(\[]?\d{1,3}:\d{2}(?::\d{2})?[)\]]?\s*$/
  const NUMBERED = /^(\d{1,3})\s*(?:[.)\]:\-–—]\s*|\s+)(\S.*)$/

  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim().replace(BULLET, '').trim())
    .filter(l => l && !HEADER.test(l))
    .map(l => l.replace(DURATION, '').trim())
    .filter(Boolean)

  const parsed = lines.map(full => {
    const m = full.match(NUMBERED)
    return m ? { full, num: parseInt(m[1], 10), titre: m[2].trim() } : { full, num: null as number | null, titre: full }
  })
  // On ne prend les numéros au sérieux que si au moins la moitié des lignes en ont un
  // (sinon « 1789 » ou « 7 ore » pourraient être des titres).
  const useNumbers = parsed.filter(p => p.num !== null).length >= Math.ceil(parsed.length / 2)

  let next = 1
  return parsed.map(p => {
    if (useNumbers && p.num !== null) {
      next = p.num + 1
      return { numero: String(p.num), titre: fixCase(p.titre) }
    }
    return { numero: String(next++), titre: fixCase(useNumbers ? p.titre : p.full) }
  })
}
