import { supabase, Song } from './supabase'

// Cache mémoire partagé : le catalogue complet n'est chargé qu'UNE fois, puis réutilisé quand on change d'onglet.
// Une copie est aussi gardée sur le téléphone (IndexedDB) : l'appli s'ouvre tout de suite et marche sans réseau.
// Quand il y a du réseau, on vérifie en arrière-plan s'il y a du nouveau (voir fetchSignature).
let cache: Promise<Song[]> | null = null

// ---- Copie locale (IndexedDB) ----
type Local = { songs: Song[]; sig: string | null; savedAt: number }
const DB_NAME = 'vogliucanta'
const STORE = 'kv'
const LOCAL_KEY = 'catalogue'
// Même sans changement détecté, on retélécharge au bout de 3 jours (modifs qui ne touchent pas l'empreinte : traductions, punaises…)
const MAX_AGE_MS = 3 * 24 * 3600 * 1000

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function readLocal(): Promise<Local | null> {
  try {
    const db = await openDb()
    return await new Promise<Local | null>((resolve, reject) => {
      const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(LOCAL_KEY)
      r.onsuccess = () => resolve((r.result as Local) || null)
      r.onerror = () => reject(r.error)
    })
  } catch {
    return null // IndexedDB indisponible (navigation privée…) : l'appli marche comme avant
  }
}

async function saveLocal(data: Local): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(data, LOCAL_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch { /* pas grave : la copie locale est un bonus */ }
}

// « Empreinte » légère du catalogue (nombre de chansons + dernière date de paroles/ajout) :
// trois toutes petites requêtes, pour savoir s'il y a du nouveau sans retélécharger toutes les paroles.
async function fetchSignature(): Promise<string | null> {
  try {
    const [count, lyrics, created] = await Promise.all([
      supabase.from('chansons').select('id', { count: 'exact', head: true }),
      supabase.from('chansons').select('paroles_updated_at').not('paroles_updated_at', 'is', null)
        .order('paroles_updated_at', { ascending: false }).limit(1),
      supabase.from('chansons').select('created_at').order('created_at', { ascending: false }).limit(1),
    ])
    if (count.error || lyrics.error || created.error) return null
    return `${count.count}|${lyrics.data?.[0]?.paroles_updated_at ?? ''}|${created.data?.[0]?.created_at ?? ''}`
  } catch {
    return null
  }
}

let knownSignature: string | null = null

// Télécharge tout le catalogue ; ok = false si un paquet a échoué (on ne garde jamais un catalogue incomplet)
async function downloadAll(): Promise<{ songs: Song[]; ok: boolean }> {
  let all: Song[] = []
  let from = 0
  const pageSize = 1000
  try {
    while (true) {
      const { data, error } = await supabase
        .from('chansons')
        .select('*')
        .range(from, from + pageSize - 1)
        .order('artiste')
        .order('id') // départage : sans lui, des chansons peuvent sauter entre deux paquets
      if (error) return { songs: all, ok: false }
      if (!data || data.length === 0) break
      all = all.concat(data)
      if (data.length < pageSize) break
      from += pageSize
    }
  } catch {
    return { songs: all, ok: false }
  }
  return { songs: all, ok: true }
}

// Après une modification faite dans l'admin : on va chercher le catalogue frais sur le réseau (pas la copie locale)
let forceNetwork = false
let syncing = false

// Compare avec le serveur et, s'il y a du nouveau, retélécharge puis prévient les onglets.
async function refreshFromServer(local: Local | null, force = false): Promise<void> {
  if (syncing) return
  syncing = true
  try {
    const sig = await fetchSignature()
    if (!sig) return // hors ligne : on garde la copie locale
    const stale = !local || Date.now() - local.savedAt > MAX_AGE_MS
    if (!force && local && sig === local.sig && !stale) return
    const { songs, ok } = await downloadAll()
    if (!ok || songs.length === 0) return
    await saveLocal({ songs, sig, savedAt: Date.now() })
    knownSignature = sig
    resetAndNotify()
  } finally {
    syncing = false
  }
}

async function loadCatalogue(): Promise<Song[]> {
  const local = await readLocal()
  const hasLocal = !!local && local.songs.length > 0

  if (hasLocal && !forceNetwork) {
    // Affichage immédiat depuis le téléphone ; la mise à jour éventuelle se fait en arrière-plan
    knownSignature = local!.sig
    void refreshFromServer(local)
    return local!.songs
  }

  forceNetwork = false
  const sigPromise = fetchSignature() // prise AVANT le téléchargement : si quelque chose change pendant, on le verra au contrôle suivant
  const { songs, ok } = await downloadAll()
  if (ok && songs.length > 0) {
    const sig = await sigPromise
    knownSignature = sig
    void saveLocal({ songs, sig, savedAt: Date.now() })
    return songs
  }
  if (hasLocal) { knownSignature = local!.sig; return local!.songs } // réseau en panne : copie locale
  cache = null // rien de valable : on réessaiera au prochain appel
  return songs
}

export function getAllSongs(): Promise<Song[]> {
  if (!cache) cache = loadCatalogue()
  return cache
}

// Compteur de « version » du catalogue : les onglets s'y abonnent pour se recharger
// tout seuls après une modification (ajout/édition/suppression/import de paroles).
let version = 0
const listeners = new Set<() => void>()
let notifyTimer: ReturnType<typeof setTimeout> | null = null

export function subscribeSongs(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}
export function getSongsVersion(): number {
  return version
}

// À appeler après une modification admin : vide le cache ET prévient les onglets.
// La notification est regroupée (une seule après une rafale de modifications, ex. un import).
function resetAndNotify(): void {
  cache = null
  if (notifyTimer) clearTimeout(notifyTimer)
  notifyTimer = setTimeout(() => {
    version++
    listeners.forEach(l => l())
  }, 400)
}

export function invalidateSongs(): void {
  forceNetwork = true
  resetAndNotify()
}


// Rafraîchissement automatique quand l'appli est déjà ouverte : au retour au premier plan,
// puis toutes les 5 minutes tant qu'elle est visible, on compare l'empreinte du catalogue.
// Seulement si elle a changé (nouvelles paroles, ajout, suppression), les onglets se rechargent.
let lastCheck = 0
async function checkForChanges(minGapMs: number): Promise<void> {
  if (!cache || !knownSignature) return
  const now = Date.now()
  if (now - lastCheck < minGapMs) return
  lastCheck = now
  const sig = await fetchSignature()
  if (sig && knownSignature && sig !== knownSignature) void refreshFromServer(await readLocal(), true)
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForChanges(60_000)
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') checkForChanges(4 * 60_000)
  }, 5 * 60_000)
}
