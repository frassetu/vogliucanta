import { supabaseAdmin as supabase } from './supabaseAdmin'

// Import d'un fichier Excel/CSV.
// RÈGLE : un import ne doit JAMAIS effacer ce qui existe déjà. Une cellule vide dans le fichier
// (paroles, année, numéro, traduction) laisse la valeur actuelle intacte ; seules les cases
// remplies créent ou mettent à jour une chanson.
export async function importRows(rows: any[]) {
  const toInt = (v: any): number | null => {
    if (v === '' || v === null || v === undefined) return null
    const n = parseInt(String(v), 10)
    return Number.isFinite(n) ? n : null
  }
  const toText = (v: any): string | null => {
    if (v === '' || v === null || v === undefined) return null
    const t = String(v)
    return t.trim() ? t : null
  }

  const mapped = rows.map((r: any) => ({
    artiste: String(r['Artistu'] || r['Artiste'] || ''),
    album: String(r['Dischettu'] || r['Album'] || ''),
    titre: String(r['Titulu'] || r['Titre'] || ''),
    annee: toInt(r['Annata'] || r['Annee']),
    numero: toInt(r['Numeru'] || r['Numero'] || r['N°'] || r['No'] || r['N']),
    paroles: toText(r['Paroddi'] || r['Parolle'] || r['Paroles']),
    traduction: toText(r['Traduzzioni'] || r['Traduction']),
  })).filter((r: any) => r.artiste && r.titre)

  // Doublons exacts dans le fichier : on garde la dernière ligne
  const exactDupKey = (r: any) => `${r.artiste}|||${r.titre}|||${r.album}`
  const seen = new Map<string, any>()
  for (const r of mapped) seen.set(exactDupKey(r), r)
  const deduped = Array.from(seen.values())

  // On regroupe les lignes selon les champs réellement renseignés, et on n'envoie que ceux-là :
  // une colonne absente de l'envoi n'est pas touchée dans la base.
  const groups = new Map<string, any[]>()
  for (const r of deduped) {
    const payload: any = { artiste: r.artiste, titre: r.titre, album: r.album }
    if (r.annee !== null) payload.annee = r.annee
    if (r.numero !== null) payload.numero = r.numero
    if (r.paroles !== null) payload.paroles = r.paroles
    if (r.traduction !== null) payload.traduction = r.traduction
    const key = Object.keys(payload).sort().join(',')
    const list = groups.get(key)
    if (list) list.push(payload)
    else groups.set(key, [payload])
  }

  for (const list of Array.from(groups.values())) {
    const { error } = await supabase.from('chansons').upsert(list, { onConflict: 'artiste,titre,album' })
    if (error) throw new Error(error.message)
  }

  return { total_in_file: rows.length, inserted: deduped.length, errors: [] as string[] }
}
