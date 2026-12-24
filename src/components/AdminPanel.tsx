'use client'

import { handlePasteClean } from '@/lib/pasteClean'
import PasteButton from './PasteButton'
import { useState, useEffect, useRef, useMemo, Fragment, useLayoutEffect } from 'react'
import { Plus, Pencil, Trash2, Upload, Search, ChevronLeft, Eye, EyeOff, LogOut, CheckCircle, AlertCircle, Loader, X, Download, Music2, Menu, BarChart3, Info, ClipboardPaste } from 'lucide-react'
import { supabase, Song } from '@/lib/supabase'
import { sanitizeSearch, normalize, matchesAllTokens, suggestStrings } from '@/lib/format'
import { invalidateSongs } from '@/lib/songs'
import TopBar from './TopBar'
import VerifiedBadge from './VerifiedBadge'
import InstrumentalMark from './InstrumentalMark'
import TranslationMark from './TranslationMark'
import SongFlags from './SongFlags'
import SongEditor from './SongEditor'
import AnalyticsOptOut from './AnalyticsOptOut'
import TracklistPaste from './TracklistPaste'
import RefrainButton from './RefrainButton'
import CreditsMark from './CreditsMark'
import MissingMark from './MissingMark'
import CreditsEditor from './CreditsEditor'
import CreditsManager from './CreditsManager'
import { Credit, hasCredits, formatCredits, knownCreditNames, mergeCredits } from '@/lib/credits'

interface Props {
  isAdmin: boolean
  onLogin: () => void
  onLogout: () => void
  onClose: () => void
  refreshTick?: number
  onOpenSong?: (song: Song, playlist: Song[]) => void
}

type AdminTab = 'stats' | 'browse' | 'add' | 'import' | 'history' | 'credits'
type ArtView = 'artists' | 'albums' | 'songs'
type SongFilter = 'all' | 'miss' | 'ins' | 'todo' | 'trad' | 'cred'

// Alphabet corse : on exclut J, K, W, X, Y (même index que l'onglet Artisti)
const CORSU_ALPHABET = 'ABCDEFGHILMNOPQRSTUVZ'.split('')


type ImportStatus =
  | { state: 'idle' }
  | { state: 'uploading' }
  | { state: 'done'; total_in_file: number; inserted: number; errors: string[] }
  | { state: 'error'; message: string }

const hasLyr = (s: Song) => !!(s.paroles && s.paroles.trim())
// Filtres de la page Canzoni : sans paroles (hors instrumentales), instrumentales, paroles à vérifier
const matchFilter = (s: Song, f: SongFilter) =>
  f === 'all' ||
  (f === 'miss' && !s.instrumentale && !hasLyr(s)) ||
  (f === 'ins' && !!s.instrumentale) ||
  (f === 'todo' && !s.instrumentale && hasLyr(s) && !s.verifiee) ||
  (f === 'trad' && !s.instrumentale && hasLyr(s) && !(s.traduction && s.traduction.trim())) ||
  (f === 'cred' && !hasCredits(s))

const emptyForm = { artiste: '', album: '', numero: '', titre: '', annee: '', paroles: '', traduction: '', instrumentale: false, verifiee: false, credits: [] as Credit[] }

export default function AdminPanel({ isAdmin, onLogin, onLogout, onClose, refreshTick, onOpenSong }: Props) {
  const [tab, setTab] = useState<AdminTab>('browse')
  const [menuOpen, setMenuOpen] = useState(false)
  const [bulkRows, setBulkRows] = useState('5')
  const [filter, setFilter] = useState<SongFilter>('all')
  const [byArtist, setByArtist] = useState(true) // vue « Artisti » active par défaut
  // Date de dernière vérification de la discographie, par artiste (« AAAA-MM-JJ »)
  const [artistChecks, setArtistChecks] = useState<Record<string, string>>({})
  const [dateEditor, setDateEditor] = useState<{ artiste: string; value: string } | null>(null)
  const [dateError, setDateError] = useState('')
  const [dateSaving, setDateSaving] = useState(false)
  // Historique des chansons supprimées / modifiées (menu « Sguassati »)
  const [history, setHistory] = useState<{ hid: number; operation: string; change_le: string; ancien: any }[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [historyMsg, setHistoryMsg] = useState('')
  const [historyQuery, setHistoryQuery] = useState('')
  const [restoringHid, setRestoringHid] = useState<number | null>(null)
  const [rowLimit, setRowLimit] = useState(100)
  const [artView, setArtView] = useState<ArtView>('artists')
  const letterRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const artistRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const returnToArtist = useRef<string | null>(null)
  const [artSelArtist, setArtSelArtist] = useState<string | null>(null)
  const [artSelAlbum, setArtSelAlbum] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [songs, setSongs] = useState<Song[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [editSong, setEditSong] = useState<Song | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [importStatus, setImportStatus] = useState<ImportStatus>({ state: 'idle' })
  const [stats, setStats] = useState({ total: 0, withLyrics: 0, artists: 0, verified: 0, instrumental: 0, translated: 0, credited: 0 })
  const [artistSuggestions, setArtistSuggestions] = useState<string[]>([])
  const [albumSuggestions, setAlbumSuggestions] = useState<{ album: string; artiste: string; annee: number | null }[]>([])
  const [showArtistSug, setShowArtistSug] = useState(false)
  const [showAlbumSug, setShowAlbumSug] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [bulkEditOpen, setBulkEditOpen] = useState(false)
  const [bulkArtiste, setBulkArtiste] = useState('')
  const [bulkCredits, setBulkCredits] = useState<Credit[]>([])
  const [bulkAlbum, setBulkAlbum] = useState('')
  const [bulkAnnee, setBulkAnnee] = useState('')
  const [bulkEditing, setBulkEditing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [loggingIn, setLoggingIn] = useState(false)
  const [tracks, setTracks] = useState<{ numero: string; titre: string }[]>([{ numero: '', titre: '' }])
  const [pasteOpen, setPasteOpen] = useState(false)
  const paroleRef = useRef<HTMLTextAreaElement>(null)
  const [forceSyncing, setForceSyncing] = useState(false)
  const [forceSyncProgress, setForceSyncProgress] = useState<{ done: number; total: number } | null>(null)
  const [forceSyncError, setForceSyncError] = useState('')

  useEffect(() => {
    if (isAdmin) { loadSongs(); loadStats(); loadChecks() }
  }, [isAdmin])

  // Retour à la liste des artistes : on se replace sur l'artiste qu'on vient de quitter (et non en haut, sur le A)
  useLayoutEffect(() => {
    if (artView !== 'artists' || !returnToArtist.current) return
    const el = artistRefs.current[returnToArtist.current]
    returnToArtist.current = null
    if (!el) return
    // Défilement instantané (la page a « scroll-behavior: smooth » : sans ça on verrait la liste glisser depuis le haut)
    const root = document.documentElement
    const prev = root.style.scrollBehavior
    root.style.scrollBehavior = 'auto'
    el.scrollIntoView({ block: 'center' })
    root.style.scrollBehavior = prev
  }, [artView])

  // Rafraîchissement en tirant vers le bas : recharge ce que l'onglet affiche
  useEffect(() => {
    if (!refreshTick || !isAdmin) return
    if (tab === 'stats') loadStats()
    else if (tab === 'history') loadHistory()
    else { loadSongs(search); loadChecks() }
  }, [refreshTick])

  const loadSongs = async (q?: string) => {
    setLoading(true)
    let query = supabase.from('chansons').select('*').order('artiste').order('id')

    // Pas de filtre côté serveur : la recherche (sans accents ni apostrophes, comme dans Accolta)
    // se fait dans « visibleSongs », donc instantanément et sans nouvel appel réseau.
    let allData: Song[] = []
    let from = 0
    const pageSize = 1000
    while (true) {
      const { data } = await query.range(from, from + pageSize - 1)
      if (!data || data.length === 0) break
      allData = [...allData, ...data]
      if (data.length < pageSize) break
      from += pageSize
    }
    setSongs(allData)
    setLoading(false)
  }

  const loadHistory = async () => {
    setHistoryLoading(true); setHistoryError(''); setHistoryMsg('')
    try {
      const res = await fetch('/api/admin?action=history')
      const d = await res.json()
      if (!res.ok) { setHistoryError(d.error || 'Sbagliu'); setHistory([]) } else setHistory(d)
    } catch (e: any) {
      setHistoryError(e.message || 'Sbagliu di rete')
    } finally {
      setHistoryLoading(false)
    }
  }

  const restoreSong = async (hid: number) => {
    setRestoringHid(hid); setHistoryMsg(''); setHistoryError('')
    try {
      const res = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', hid }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setHistoryError(d.error || 'Sbagliu'); return }
      setHistoryMsg('Canzona ripristinata ✓')
      invalidateSongs(); loadSongs(); loadStats()
    } finally {
      setRestoringHid(null)
    }
  }

  const loadChecks = async () => {
    try {
      const res = await fetch('/api/admin?action=artist-checks')
      if (!res.ok) return
      const rows: { artiste: string; verifie_le: string }[] = await res.json()
      setArtistChecks(Object.fromEntries(rows.map(r => [r.artiste, r.verifie_le])))
    } catch {}
  }

  const saveCheck = async (artiste: string, date: string | null) => {
    setDateSaving(true); setDateError('')
    try {
      const res = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'artist-check', artiste, date }),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        setDateError(e.error || 'Sbagliu')
        return
      }
      setArtistChecks(prev => {
        const next = { ...prev }
        if (date) next[artiste] = date; else delete next[artiste]
        return next
      })
      setDateEditor(null)
    } finally {
      setDateSaving(false)
    }
  }

  const loadStats = async () => {
    const res = await fetch('/api/admin?action=stats')
    if (res.ok) {
      const d = await res.json()
      setStats({ total: d.total || 0, withLyrics: d.withLyrics || 0, artists: d.artists || 0, verified: d.verified || 0, instrumental: d.instrumental || 0, translated: d.translated || 0, credited: d.credited || 0 })
    }
  }

  const handleSearchChange = (val: string) => {
    setSearch(val)
    setSelectedIds(new Set())
  }

  // Index de recherche normalisé (accents, apostrophes et majuscules ignorés), recalculé seulement si la liste change.
  const songIndex = useMemo(
    () => songs.map(s => ({ s, hay: normalize(`${s.artiste} ${s.titre} ${s.album || ''}`) })),
    [songs]
  )
  const counts = useMemo(() => ({
    all: songs.length,
    miss: songs.filter(s => matchFilter(s, 'miss')).length,
    ins: songs.filter(s => matchFilter(s, 'ins')).length,
    todo: songs.filter(s => matchFilter(s, 'todo')).length,
    trad: songs.filter(s => matchFilter(s, 'trad')).length,
    cred: songs.filter(s => matchFilter(s, 'cred')).length,
  }), [songs])
  const knownNames = useMemo(() => knownCreditNames(songs), [songs])

  // Artistes / albums « complets » : toutes les chansons avec paroles ont leur traduction, toutes ont leurs fonti
  const completion = useMemo(() => {
    const calc = (list: Song[]) => {
      const eligible = list.filter(s => !s.instrumentale && hasLyr(s))
      return {
        trad: eligible.length > 0 && eligible.every(s => !!(s.traduction && s.traduction.trim())),
        ver: eligible.length > 0 && eligible.every(s => !!s.verifiee),
        cred: list.length > 0 && list.every(s => hasCredits(s)),
      }
    }
    const byArt = new Map<string, Song[]>()
    const byAlb = new Map<string, Song[]>()
    for (const s of songs) {
      const ka = s.artiste
      const kb = `${s.artiste}||${s.album || ''}`
      byArt.set(ka, [...(byArt.get(ka) || []), s])
      byAlb.set(kb, [...(byAlb.get(kb) || []), s])
    }
    const art = new Map<string, { trad: boolean; cred: boolean; ver: boolean }>()
    const alb = new Map<string, { trad: boolean; cred: boolean; ver: boolean }>()
    byArt.forEach((l, k) => art.set(k, calc(l)))
    byAlb.forEach((l, k) => alb.set(k, calc(l)))
    return { art, alb }
  }, [songs])
  // Année d'un album = la plus petite année trouvée sur ses chansons (même ordre que dans Artisti).
  const albumYears = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of songs) {
      if (s.annee && s.album) {
        const k = `${s.artiste}||${s.album}`
        const p = m.get(k)
        if (p === undefined || s.annee < p) m.set(k, s.annee)
      }
    }
    return m
  }, [songs])
  // Par artiste : chansons sans paroles (hors instrumentales) et dernier album connu (par année)
  const artistInfo = useMemo(() => {
    const m = new Map<string, { total: number; missing: number; last: { album: string; annee: number } | null }>()
    for (const s of songs) {
      const i = m.get(s.artiste) || { total: 0, missing: 0, last: null }
      i.total++
      if (!s.instrumentale && !hasLyr(s)) i.missing++
      if (s.album && s.annee && (!i.last || s.annee > i.last.annee || (s.annee === i.last.annee && s.album.localeCompare(i.last.album) < 0))) {
        i.last = { album: s.album, annee: s.annee }
      }
      m.set(s.artiste, i)
    }
    return m
  }, [songs])
  const fmtDate = (d: string) => { const [y, m, j] = d.split('-'); return `${j}/${m}/${y}` }

  // Chansons qui passent le filtre actif ET la recherche
  const pool = useMemo(() => {
    const tokens = normalize(search).split(/\s+/).filter(Boolean)
    return songIndex.filter(({ s, hay }) => matchFilter(s, filter) && tokens.every(t => hay.includes(t))).map(({ s }) => s)
  }, [songIndex, search, filter])
  // Vue « liste » : rien tant qu'on n'a ni recherche ni filtre (évite d'afficher des milliers de lignes)
  const visibleSongs = (search.trim() || filter !== 'all') ? pool : []
  const albumSongs = (byArtist && artView === 'songs' && artSelArtist)
    ? pool.filter(s => s.artiste === artSelArtist && (s.album || '') === (artSelAlbum || '')).sort((a, b) => (a.numero || 999) - (b.numero || 999))
    : []
  const selectableSongs = !byArtist ? visibleSongs : albumSongs

  const renderSongRow = (song: Song) => (
    <div key={song.id} className="flex items-center gap-3 p-3 rounded-xl bg-card">
      <button onClick={() => toggleSelect(song.id)} className="flex-shrink-0">
        <div className={`w-4 h-4 rounded border flex items-center justify-center ${selectedIds.has(song.id) ? 'bg-accent border-accent' : 'border-border'}`}>
          {selectedIds.has(song.id) && <span className="text-white text-[10px]">✓</span>}
        </div>
      </button>
      <div role="button" tabIndex={0} onClick={() => onOpenSong?.(song, selectableSongs)} className="flex-1 min-w-0 cursor-pointer">
        <p className="text-text text-sm font-medium flex items-center gap-1.5 min-w-0">
          <span className="truncate">{song.titre}</span>
          {song.instrumentale && <InstrumentalMark />}
          {!song.instrumentale && !!(song.traduction && song.traduction.trim()) && <TranslationMark />}
          {song.verifiee && !song.instrumentale && <VerifiedBadge className="w-4 h-4" />}
          {hasCredits(song) && <CreditsMark />}
          {matchFilter(song, 'miss') && <MissingMark label="Senza paroddi" />}
        </p>
        <p className="text-muted text-xs truncate">
          {song.artiste}{song.album ? ` · ${song.annee ? `${song.annee} - ` : ''}${song.album}` : (song.annee ? ` · ${song.annee}` : '')}
        </p>
      </div>
      <button onClick={() => startEdit(song)} className="p-1.5 flex-shrink-0">
        <Pencil className="w-4 h-4 text-accent" />
      </button>
      <button onClick={() => handleDelete(song.id)} className="p-1.5 flex-shrink-0">
        <Trash2 className="w-4 h-4 text-red-400" />
      </button>
    </div>
  )

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    setSelectedIds(prev => (prev.size === selectableSongs.length ? new Set() : new Set(selectableSongs.map(s => s.id))))
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return
    if (!confirm(`Sguassà ${selectedIds.size} ${selectedIds.size > 1 ? 'canzoni' : 'canzona'} ?`)) return
    // À partir de 5 chansons, il faut taper un mot : impossible de supprimer en groupe par erreur
    if (selectedIds.size >= 5) {
      const word = window.prompt(`Pà sguassà ${selectedIds.size} canzoni, scrivite SGUASSÀ :`)
      if (!word || normalize(word) !== 'sguassa') return
    }
    setBulkDeleting(true)
    const results = await Promise.all(Array.from(selectedIds).map(id => fetch(`/api/admin?id=${id}`, { method: 'DELETE' })))
    setBulkDeleting(false)
    const failed = results.filter(r => !r.ok).length
    setSelectedIds(new Set())
    invalidateSongs()
    loadSongs(search)
    loadStats()
    if (failed > 0) alert(`${failed} suppressioni ani fiascatu. Pruveti torna.`)
  }

  const handleBulkEdit = async () => {
    if (selectedIds.size === 0 || (!bulkArtiste.trim() && !bulkAlbum.trim() && !bulkAnnee.trim() && bulkCredits.length === 0)) return
    setBulkEditing(true)
    const targets = songs.filter(s => selectedIds.has(s.id))
    await Promise.all(targets.map(s => fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update',
        id: s.id,
        artiste: bulkArtiste.trim() ? bulkArtiste.trim() : s.artiste,
        album: bulkAlbum.trim() ? bulkAlbum.trim() : (s.album || ''),
        titre: s.titre,
        annee: bulkAnnee.trim() ? parseInt(bulkAnnee) : (s.annee ?? null),
        numero: (s as any).numero ?? null,
        paroles: s.paroles ?? null,
        // Fonti : les personnes choisies sont AJOUTÉES à celles que chaque chanson a déjà
        ...(bulkCredits.length ? { credits: mergeCredits(s.credits, bulkCredits) } : {}),
      }),
    })))
    setBulkEditing(false)
    setBulkEditOpen(false)
    setBulkArtiste('')
    setBulkAlbum('')
    setBulkAnnee('')
    setBulkCredits([])
    setSelectedIds(new Set())
    invalidateSongs()
    loadSongs(search)
    loadStats()
  }

  const handleExportCSV = async () => {
    setExporting(true)
    const res = await fetch('/api/admin?action=export')
    if (res.ok) {
      const data: Song[] = await res.json()
      const fields = ['id', 'artiste', 'album', 'numero', 'titre', 'annee', 'paroles', 'traduction', 'credits']
      const headerLabels: Record<string, string> = {
        id: 'id', artiste: 'Artiste', album: 'Album', numero: 'Numero', titre: 'Titre', annee: 'Annee', paroles: 'Paroles', traduction: 'Traduzzioni', credits: 'Fonti',
      }
      const rows = data.map(s => {
        const row: Record<string, any> = {}
        fields.forEach(f => { row[headerLabels[f]] = f === 'credits' ? formatCredits((s as any).credits) : ((s as any)[f] ?? '') })
        return row
      })
      const XLSX = await import('xlsx')
      const ws = XLSX.utils.json_to_sheet(rows, { header: fields.map(f => headerLabels[f]) })
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Canzoni')
      // compression : sans cette option, SheetJS écrit le fichier non compressé (3 à 4 fois plus gros)
      XLSX.writeFile(wb, `vogliucanta_export_${new Date().toISOString().slice(0, 10)}.xlsx`, { compression: true })
    }
    setExporting(false)
  }

  const normalizeApostrophe = (s: string) => s.replace(/[\u2018\u2019\u02BC]/g, "'")

  const searchArtists = (val: string) => {
    // Tous les mots tapés doivent se retrouver (sans accents ni apostrophes, dans n'importe quel ordre)
    setArtistSuggestions(suggestStrings(Array.from(new Set(songs.map((s) => s.artiste))), val, 8))
  }

  // Dischetti connus : un par couple artistu + dischettu, avec son année (la plus fréquente)
  const albumPairs = (artiste: string) => {
    const m = new Map<string, { album: string; artiste: string; years: Map<number, number> }>()
    for (const s of songs) {
      if (!s.album) continue
      if (artiste.trim() && !matchesAllTokens(s.artiste, artiste)) continue
      const k = `${s.artiste}||${s.album}`
      const e = m.get(k) || { album: s.album, artiste: s.artiste, years: new Map<number, number>() }
      if (s.annee) e.years.set(s.annee, (e.years.get(s.annee) || 0) + 1)
      m.set(k, e)
    }
    return Array.from(m.values()).map(e => ({
      album: e.album,
      artiste: e.artiste,
      annee: Array.from(e.years.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    }))
  }

  const searchAlbums = (val: string, artiste: string) => {
    const q = normalize(val).trim()
    if (!q) { setAlbumSuggestions([]); return }
    const first = q.split(/\s+/)[0]
    // On cherche dans « dischettu + artistu » : un bout du titre ET un bout de l'artiste suffisent
    const hits = albumPairs(artiste).filter(p => normalize(p.album).trim() !== q && matchesAllTokens(`${p.album} ${p.artiste}`, val))
    const starts = hits.filter(p => normalize(p.album).startsWith(first)).sort((a, b) => a.album.localeCompare(b.album))
    const rest = hits.filter(p => !normalize(p.album).startsWith(first)).sort((a, b) => a.album.localeCompare(b.album))
    setAlbumSuggestions([...starts, ...rest].slice(0, 8))
  }

  // Un dischettu choisi dans la liste reprend son artistu ET son année
  const selectAlbumSuggestion = (sug: { album: string; artiste: string; annee: number | null }) => {
    setForm((f) => ({ ...f, album: sug.album, artiste: sug.artiste, annee: sug.annee ? String(sug.annee) : f.annee }))
    setShowAlbumSug(false)
    setAlbumSuggestions([])
  }

  // Dischettu tapé en entier sans passer par la liste : on complète quand même l'artistu et/ou l'année s'ils sont vides
  const autoFillFromAlbum = () => {
    const q = normalize(form.album).trim()
    if (!q) return
    let known = albumPairs('').filter(p => normalize(p.album).trim() === q)
    if (form.artiste.trim()) known = known.filter(p => normalize(p.artiste).trim() === normalize(form.artiste).trim())
    if (known.length !== 1) return // plusieurs artistes pour ce nom : on ne devine pas
    const [k] = known
    setForm((f) => ({ ...f, artiste: f.artiste.trim() ? f.artiste : k.artiste, annee: f.annee || (k.annee ? String(k.annee) : '') }))
  }

  const handleLogin = async () => {
    setLoggingIn(true)
    setLoginError('')
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      if (res.ok) {
        onLogin()
      } else {
        const err = await res.json().catch(() => ({ error: 'Mail o parodda sicreta falza' }))
        setLoginError(err.error || 'Mail o parodda sicreta falza')
      }
    } catch {
      setLoginError('Arrori di cunnissioni à u sirvitori')
    } finally {
      setLoggingIn(false)
    }
  }

  const goToTab = (t: AdminTab) => {
    setMenuOpen(false)
    setTab(t)
    if (t !== 'add') resetForm()
    if (t === 'import') setImportStatus({ state: 'idle' })
    if (t === 'stats') loadStats()
    if (t === 'history') { setHistoryQuery(''); loadHistory() }
    if (t === 'credits') loadSongs('')
    if (t === 'browse') { setSearch(''); setSelectedIds(new Set()); setByArtist(true); loadChecks(); setArtView('artists'); setArtSelArtist(null); setArtSelAlbum(null); setRowLimit(100); loadSongs('') }
  }

  const handleLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {})
    onLogout()
    onClose()
  }

  const resetForm = () => {
    setForm(emptyForm)
    setTracks([{ numero: '', titre: '' }])
    setEditSong(null)
    setSaveError('')
    setArtistSuggestions([])
    setAlbumSuggestions([])
  }

  const addTrackRow = () => {
    setTracks(prev => {
      const last = prev[prev.length - 1]
      const n = last.numero.trim() && !isNaN(parseInt(last.numero)) ? String(parseInt(last.numero) + 1) : ''
      return [...prev, { numero: n, titre: '' }]
    })
  }

  // Ajoute N lignes d'un coup (numérotation à la suite de la dernière ligne si elle est numérotée).
  const addTrackRows = (count: number) => {
    const n = Math.max(1, Math.min(50, Math.floor(count) || 1))
    setTracks(prev => {
      const onlyEmpty = prev.length === 1 && !prev[0].titre.trim() && !prev[0].numero.trim()
      const base = onlyEmpty ? [] : prev
      const last = base[base.length - 1]
      let next = last && last.numero.trim() && !isNaN(parseInt(last.numero)) ? parseInt(last.numero) + 1 : null
      const added = Array.from({ length: n }, () => {
        const row = { numero: next !== null ? String(next) : '', titre: '' }
        if (next !== null) next++
        return row
      })
      return [...base, ...added].slice(0, 100)
    })
  }

  const removeTrackRow = (i: number) => {
    setTracks(prev => prev.filter((_, ti) => ti !== i))
  }

  const handleSave = async () => {
    if (!form.artiste.trim()) return

    if (editSong) {
      if (!form.titre.trim()) return
      setSaving(true)
      setSaveError('')
      const payload = {
        artiste: form.artiste.trim(),
        album: form.album.trim(),
        numero: form.numero ? parseInt(form.numero) : null,
        titre: form.titre.trim(),
        annee: form.annee ? parseInt(form.annee) : null,
        paroles: form.instrumentale ? null : (form.paroles.trim() || null),
        traduction: form.instrumentale ? null : (form.traduction.trim() || null),
        instrumentale: form.instrumentale,
        verifiee: form.instrumentale ? false : form.verifiee,
        credits: form.credits,
      }
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update', id: editSong.id, ...payload }),
      })
      setSaving(false)
      if (res.ok) {
        invalidateSongs()
        resetForm()
        setTab('browse')
        loadSongs(search)
        loadStats()
      } else {
        const err = await res.json().catch(() => ({ error: 'Arrori scunnisciutu' }))
        setSaveError(err.error || 'Sbagliu mentri l\'arrigistramentu')
      }
      return
    }

    // Ajout (éventuellement en lot) : chaque ligne numéro/titre devient une
    // chanson à part, partageant le même artiste/album/année.
    if (tracks.some(t => !t.titre.trim())) return
    setSaving(true)
    setSaveError('')
    const results = await Promise.all(tracks.map(t => fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert',
        artiste: form.artiste.trim(),
        album: form.album.trim(),
        numero: t.numero ? parseInt(t.numero) : null,
        titre: t.titre.trim(),
        annee: form.annee ? parseInt(form.annee) : null,
        // Les paroles ne s'appliquent qu'en ajout d'une seule chanson —
        // aucun sens de dupliquer le même texte sur plusieurs titres.
        paroles: tracks.length === 1 && !form.instrumentale ? (form.paroles.trim() || null) : null,
        instrumentale: tracks.length === 1 ? form.instrumentale : false,
        verifiee: tracks.length === 1 && !form.instrumentale ? form.verifiee : false,
        // Les fonti ne s'appliquent qu'en ajout d'une seule chanson (comme les paroles)
        credits: tracks.length === 1 ? form.credits : [],
      }),
    })))
    setSaving(false)
    if (results.every(r => r.ok)) {
      invalidateSongs()
      resetForm()
      setTab('add')
      loadSongs(search)
      loadStats()
    } else {
      setSaveError("Certi canzoni ùn ani pussutu essa aghjunta.")
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('Sguassà sta canzona ?')) return
    const res = await fetch(`/api/admin?id=${id}`, {
      method: 'DELETE',
    })
    invalidateSongs()
    loadSongs(search)
    loadStats()
    if (!res.ok) alert('A suppressioni hà fiascatu. Pruveti torna.')
  }

  const startEdit = (song: Song) => {
    setEditSong(song)
    setForm({
      artiste: song.artiste,
      album: song.album || '',
      numero: (song as any).numero?.toString() || '',
      titre: song.titre,
      annee: song.annee?.toString() || '',
      paroles: song.paroles || '',
      traduction: song.traduction || '',
      instrumentale: !!song.instrumentale,
      verifiee: !!song.verifiee,
      credits: (song.credits || []) as Credit[],
    })
    setTab('add')
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setImportStatus({ state: 'uploading' })
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/admin', {
        method: 'POST',
        body: formData,
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Arrori di sirvitori' }))
        setImportStatus({ state: 'error', message: err.error || 'Arrori di sirvitori' })
        return
      }
      const result = await res.json()
      setImportStatus({
        state: 'done',
        total_in_file: result.total_in_file,
        inserted: result.inserted,
        errors: result.errors || [],
      })
      invalidateSongs()
      loadStats()
      loadSongs()
      // L'import n'envoie pas les chansons au Google Sheet : on lance la synchro complète tout de suite,
      // sinon le Sheet (et la sauvegarde par mail) resterait incomplet.
      if ((result.inserted || 0) > 0) handleForceSync(true)
    } catch (err: any) {
      setImportStatus({ state: 'error', message: err.message || 'Arrori scunnisciutu' })
    }
  }

  const handleForceSync = async (skipConfirm = false) => {
    if (!skipConfirm && !confirm("Forcer une synchro complète vers Google Sheets ? Ça peut prendre une minute ou deux, ne quittez pas cette page pendant l'opération.")) return
    setForceSyncing(true)
    setForceSyncError('')
    setForceSyncProgress({ done: 0, total: 0 })
    let offset = 0
    let hasMore = true
    let failed = false
    try {
      while (hasMore) {
        // Chaque paquet est retenté jusqu'à 3 fois (le script Google peut être lent ou occupé)
        let result: any = null
        let lastError = ''
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch(`/api/admin?action=force-sync-sheet&offset=${offset}`)
            const r = await res.json()
            if (res.ok && !r.error) { result = r; break }
            lastError = r.error || 'Arrori scunnisciutu'
          } catch (e: any) {
            lastError = e.message || 'Sbagliu di rete'
          }
          await new Promise(resolve => setTimeout(resolve, 2000))
        }
        if (!result) {
          setForceSyncError(`${lastError} (dopu ${offset} canzoni inviate)`)
          failed = true
          break
        }
        offset = result.nextOffset
        hasMore = result.hasMore
        setForceSyncProgress({ done: offset, total: result.total })
      }
      // Une fois toutes les chansons envoyées, on nettoie les lignes du
      // Sheet qui correspondent à des chansons supprimées dans l'appli.
      if (!failed) {
        const pruneRes = await fetch('/api/admin?action=prune-orphans-sheet')
        const pruneResult = await pruneRes.json()
        if (!pruneRes.ok || pruneResult.error) {
          setForceSyncError(pruneResult.error || 'Sbagliu mentri u nettamentu di i linii sguassati')
        }
      }
    } catch (e: any) {
      setForceSyncError(e.message || 'Sbagliu di rete')
    }
    setForceSyncing(false)
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-bg flex flex-col max-w-lg mx-auto">
        <TopBar />
        <button onClick={onClose} className="absolute top-[68px] left-4 w-9 h-9 rounded-xl bg-card flex items-center justify-center z-10">
          <ChevronLeft className="w-5 h-5 text-text" />
        </button>
        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/30 flex items-center justify-center mb-6">
            <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h1 className="font-display font-bold text-2xl text-text mb-1">Spaziu amministratori</h1>
          <p className="text-text-muted text-sm mb-8">Accessu risirvatu</p>
          <div className="w-full space-y-3">
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-card border border-border">
              <svg className="w-5 h-5 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <input type="email" placeholder="Mail" value={email} onChange={(e) => setEmail(e.target.value)}
                className="flex-1 bg-transparent text-text text-sm outline-none placeholder:text-muted" />
            </div>
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-card border border-border">
              <svg className="w-5 h-5 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <input type={showPwd ? 'text' : 'password'} placeholder="Parodda sicreta" value={password}
                onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                className="flex-1 bg-transparent text-text text-sm outline-none placeholder:text-muted" />
              <button onClick={() => setShowPwd(!showPwd)}>
                {showPwd ? <EyeOff className="w-4 h-4 text-muted" /> : <Eye className="w-4 h-4 text-muted" />}
              </button>
            </div>
            {loginError && <p className="text-red-400 text-sm text-center">{loginError}</p>}
            <button onClick={handleLogin} disabled={loggingIn || !email.trim() || !password}
              className="w-full py-3.5 rounded-2xl accent-gradient text-white font-display font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2">
              {loggingIn && <Loader className="w-4 h-4 animate-spin" />}
              Cunnettà si
            </button>
          </div>
        </div>
      </div>
    )
  }

  const menuItems: { id: AdminTab | 'logout'; label: string; icon: JSX.Element }[] = [
    { id: 'stats', label: 'Statistichi', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'browse', label: 'Canzoni', icon: <Pencil className="w-4 h-4" /> },
    { id: 'credits', label: 'Fonti', icon: <CreditsMark className="w-4 h-4" /> },
    { id: 'import', label: 'Impurtà', icon: <Upload className="w-4 h-4" /> },
    { id: 'history', label: 'Sguassati', icon: <Trash2 className="w-4 h-4" /> },
  ]

  return (
    <div className={`${tab === 'stats' ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'} bg-bg flex flex-col max-w-lg mx-auto`}>
      <TopBar
        right={
          <button onClick={() => setMenuOpen(o => !o)} aria-label="Menu"
            className="w-10 h-10 rounded-xl bg-card flex items-center justify-center flex-shrink-0">
            {menuOpen ? <X className="w-5 h-5 text-text" /> : <Menu className="w-5 h-5 text-text" />}
          </button>
        }
      />
      {dateEditor && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-end justify-center p-4" onClick={() => setDateEditor(null)}>
          <div className="w-full max-w-lg bg-surface rounded-2xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <VerifiedBadge color="#22c55e" className="w-5 h-5" />
              <h3 className="font-display font-bold text-text truncate">{dateEditor.artiste}</h3>
            </div>
            <p className="text-text-muted text-xs">{artistInfo.get(dateEditor.artiste) && artistInfo.get(dateEditor.artiste)!.missing === 0 ? "Tutte e paroddi sò cumplete. " : ''}Data di l'ultima verificazione di a discugrafia :</p>
            <input type="date" value={dateEditor.value}
              max={new Date().toLocaleDateString('en-CA')}
              onChange={(e) => setDateEditor(d => d ? { ...d, value: e.target.value } : d)}
              className="w-full px-3 py-2.5 rounded-xl bg-card border border-border text-text text-base outline-none focus:border-accent" />
            {dateError && <p className="text-red-400 text-sm">{dateError}</p>}
            <div className="flex gap-2">
              <button onClick={() => setDateEditor(d => d ? { ...d, value: new Date().toLocaleDateString('en-CA') } : d)}
                className="px-3 py-2.5 rounded-xl bg-card border border-border text-text text-sm">Oghji</button>
              <button disabled={!dateEditor.value || dateSaving} onClick={() => saveCheck(dateEditor.artiste, dateEditor.value)}
                className="flex-1 py-2.5 rounded-xl accent-gradient text-white font-display font-semibold text-sm disabled:opacity-40 flex items-center justify-center gap-2">
                {dateSaving && <Loader className="w-4 h-4 animate-spin" />}
                Arrigistrà
              </button>
            </div>
            <div className="flex justify-between">
              <button onClick={() => setDateEditor(null)} className="text-muted text-sm py-1">Annullà</button>
              {artistChecks[dateEditor.artiste] && (
                <button disabled={dateSaving} onClick={() => saveCheck(dateEditor.artiste, null)} className="px-3 py-2 rounded-xl border border-red-400/40 text-red-400 text-sm">Caccià a data</button>
              )}
            </div>
          </div>
        </div>
      )}

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
          <div className="fixed top-[56px] right-4 z-50 w-56 rounded-2xl bg-card border border-border shadow-xl p-1.5">
            {menuItems.map((m) => (
              <button key={m.id} onClick={() => goToTab(m.id as AdminTab)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-left transition-colors ${tab === m.id ? 'bg-accent/15 text-accent font-medium' : 'text-text hover:bg-border'}`}>
                {m.icon}
                {m.label}
              </button>
            ))}
            <button onClick={() => { setMenuOpen(false); onClose() }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-left text-text hover:bg-border transition-colors">
              <Info className="w-4 h-4" />
              À prupositu
            </button>
            <div className="my-1 border-t border-border" />
            <button onClick={() => { setMenuOpen(false); handleLogout() }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-left text-red-400 hover:bg-border transition-colors">
              <LogOut className="w-4 h-4" />
              Scunnettà si
            </button>
          </div>
        </>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 pb-4 pt-[76px]">

        {tab === 'stats' && (() => {
          // Une instrumentale est « complète » : complétées + manquantes = total
          const doneCount = stats.withLyrics + stats.instrumental
          const missingCount = Math.max(0, stats.total - doneCount)
          const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0)
          const cards: { label: string; value: number; pct?: number; note?: string; color: string }[] = [
            { label: 'Canzoni in tuttu', value: stats.total, color: 'bg-accent' },
            { label: 'Cù paroddi', value: doneCount, pct: pct(doneCount, stats.total), note: stats.instrumental > 0 ? `cumpresi ${stats.instrumental} instrumentali` : undefined, color: 'bg-green-500' },
            { label: 'Paroddi mancanti', value: missingCount, pct: Math.round((100 - pct(doneCount, stats.total)) * 10) / 10, color: 'bg-red-400' },
            { label: 'Paroddi verificati', value: stats.verified, pct: pct(stats.verified, stats.withLyrics), note: 'di i canzoni cù paroddi (senza l\'instrumentali)', color: 'bg-sky-500' },
            { label: 'Traduzzioni', value: stats.translated, pct: pct(stats.translated, stats.withLyrics), note: 'di i canzoni cù paroddi', color: 'bg-yellow-400' },
            { label: 'Fonti', value: stats.credited, pct: pct(stats.credited, stats.total), note: 'di e canzoni', color: 'bg-purple-400' },
          ]
          return (
            <div className="space-y-3 pb-20">
              {cards.map((c) => (
                <div key={c.label} className="bg-card rounded-2xl p-4">
                  <div className="flex items-end justify-between gap-3">
                    <p className="text-text-muted text-sm">{c.label}</p>
                    <p className="font-display font-bold text-text text-2xl leading-none">
                      {c.value}
                      {c.pct !== undefined && <span className="text-muted text-sm font-normal ml-2">{c.pct}%</span>}
                    </p>
                  </div>
                  {c.pct !== undefined && (
                    <div className="mt-3 h-1.5 rounded-full bg-border overflow-hidden">
                      <div className={`h-full rounded-full ${c.color}`} style={{ width: `${Math.min(100, c.pct)}%` }} />
                    </div>
                  )}
                  {c.note && <p className="text-muted text-xs mt-2">{c.note}</p>}
                </div>
              ))}
              <AnalyticsOptOut />
              <div className="flex gap-3">
                <div className="flex-1 bg-card rounded-2xl p-3 text-center">
                  <p className="font-display font-bold text-text text-lg">{stats.instrumental}</p>
                  <p className="text-muted text-xs">Instrumentali</p>
                </div>
                <div className="flex-1 bg-card rounded-2xl p-3 text-center">
                  <p className="font-display font-bold text-text text-lg">{stats.artists}</p>
                  <p className="text-muted text-xs">Artisti</p>
                </div>
              </div>
            </div>
          )
        })()}

        {tab === 'add' && editSong && (
          <SongEditor
            form={form}
            onChange={(p) => setForm((f) => ({ ...f, ...p }))}
            onCancel={() => { setTab('browse'); resetForm() }}
            onSave={handleSave}
            saving={saving}
            error={saveError}
            catalog={songs}
          />
        )}

        {tab === 'add' && !editSong && (
          <div className="pb-32">
            <div className="flex items-center gap-3 mb-5">
              {editSong && (
                <button onClick={() => { setTab('browse'); resetForm() }}
                  className="w-8 h-8 rounded-xl bg-card flex items-center justify-center flex-shrink-0">
                  <ChevronLeft className="w-4 h-4 text-text" />
                </button>
              )}
              <h2 className="font-display font-semibold text-text">{editSong ? 'Scambià a canzona' : 'Nova canzona'}</h2>
            </div>
            <div className="space-y-3">
              <div className="relative">
                <label className="text-text-muted text-xs mb-1.5 block">Artistu *</label>
                <input type="text" value={form.artiste}
                  onChange={(e) => { setForm((f) => ({ ...f, artiste: e.target.value })); searchArtists(e.target.value); setShowArtistSug(true) }}
                  onBlur={() => setTimeout(() => setShowArtistSug(false), 150)}
                  autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
                  placeholder="Nomi di l'artistu"
                  className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                {showArtistSug && artistSuggestions.length > 0 && (
                  <div className="absolute z-20 w-full mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                    {artistSuggestions.map((a) => (
                      <button key={a} className="w-full text-left px-4 py-2.5 text-sm text-text hover:bg-border transition-colors"
                        onPointerDown={(e) => { e.preventDefault(); setForm((f) => ({ ...f, artiste: a })); setShowArtistSug(false); setArtistSuggestions([]) }}>{a}</button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <div className="w-24 flex-shrink-0">
                  <label className="text-text-muted text-xs mb-1.5 block">Annata</label>
                  <input type="number" inputMode="numeric" value={form.annee}
                    onChange={(e) => setForm((f) => ({ ...f, annee: e.target.value }))} placeholder="2024"
                    className="w-full px-3 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                </div>
                <div className="flex-1 relative">
                  <label className="text-text-muted text-xs mb-1.5 block">Dischettu</label>
                  <input type="text" value={form.album}
                    onChange={(e) => { setForm((f) => ({ ...f, album: e.target.value })); searchAlbums(e.target.value, form.artiste); setShowAlbumSug(true) }}
                    onBlur={() => { setTimeout(() => setShowAlbumSug(false), 150); autoFillFromAlbum() }}
                    autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
                    placeholder="Nomi di u dischettu"
                    className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                  {showAlbumSug && albumSuggestions.length > 0 && (
                    <div className="absolute z-20 w-full mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                      {albumSuggestions.map((a) => (
                        <button key={`${a.artiste}||${a.album}`} className="w-full text-left px-4 py-2.5 hover:bg-border transition-colors"
                          onPointerDown={(e) => { e.preventDefault(); selectAlbumSuggestion(a) }}>
                          <span className="block text-sm text-text">{a.album}</span>
                          <span className="block text-xs text-muted">{a.artiste}{a.annee ? ` · ${a.annee}` : ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {editSong ? (
                <div className="flex gap-3">
                  <div className="w-20 flex-shrink-0">
                    <label className="text-text-muted text-xs mb-1.5 block">Nº</label>
                    <input type="number" inputMode="numeric" value={form.numero}
                      onChange={(e) => setForm((f) => ({ ...f, numero: e.target.value }))} placeholder="1"
                      className="w-full px-3 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                  </div>
                  <div className="flex-1">
                    <label className="text-text-muted text-xs mb-1.5 block">Titulu *</label>
                    <input type="text" value={form.titre}
                      onChange={(e) => setForm((f) => ({ ...f, titre: e.target.value }))} placeholder="Titulu di a canzona"
                      className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex gap-2">
                    <button onClick={addTrackRow} aria-label="Una canzona" title="Una canzona"
                      className="flex-1 py-2.5 rounded-xl border border-dashed border-border text-accent flex items-center justify-center">
                      <Plus className="w-4 h-4" />
                    </button>
                    <button onClick={() => setPasteOpen(o => !o)} aria-label="Incollà una lista di tituli" title="Incollà una lista di tituli"
                      className="flex-1 py-2.5 rounded-xl border border-dashed border-border text-accent flex items-center justify-center">
                      <ClipboardPaste className="w-4 h-4" />
                    </button>
                    <div className="flex items-stretch rounded-xl border border-dashed border-border overflow-hidden">
                      <input type="number" inputMode="numeric" min={1} max={50} value={bulkRows}
                        onChange={(e) => setBulkRows(e.target.value)}
                        aria-label="Numaru di linii"
                        className="w-12 bg-transparent text-center text-text text-sm outline-none" />
                      <button onClick={() => addTrackRows(parseInt(bulkRows))}
                        className="px-3 text-accent text-sm font-medium flex items-center gap-1 border-l border-dashed border-border">
                        <Plus className="w-4 h-4" />
                        linii
                      </button>
                    </div>
                  </div>
                  <TracklistPaste open={pasteOpen} onClose={() => setPasteOpen(false)}
                    onApply={rows => setTracks(prev => [...prev.filter(t => t.titre.trim()), ...rows])} />
                  {tracks.map((t, i) => (
                    <div key={i} className="flex gap-3 items-end">
                      <div className="w-20 flex-shrink-0">
                        {i === 0 && <label className="text-text-muted text-xs mb-1.5 block">Nº</label>}
                        <input type="number" inputMode="numeric" value={t.numero}
                          onChange={(e) => setTracks(ts => ts.map((tt, ti) => ti === i ? { ...tt, numero: e.target.value } : tt))}
                          placeholder="1"
                          className="w-full px-3 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                      </div>
                      <div className="flex-1">
                        {i === 0 && <label className="text-text-muted text-xs mb-1.5 block">Titulu *</label>}
                        <input type="text" value={t.titre}
                          onChange={(e) => setTracks(ts => ts.map((tt, ti) => ti === i ? { ...tt, titre: e.target.value } : tt))}
                          placeholder="Titulu di a canzona"
                          className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                      </div>
                      {tracks.length > 1 && (
                        <button onClick={() => removeTrackRow(i)} className="p-2.5 flex-shrink-0">
                          <X className="w-4 h-4 text-muted" />
                        </button>
                      )}
                    </div>
                  ))}
                </>
              )}

              {(editSong || tracks.length === 1) && (
                <>
                  <SongFlags
                    instrumentale={form.instrumentale}
                    verifiee={form.verifiee}
                    onChange={(v) => setForm((f) => ({ ...f, ...v }))}
                  />
                  {!form.instrumentale && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-text-muted text-xs">Paroles</label>
                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          <PasteButton textareaRef={paroleRef} value={form.paroles} onChange={(paroles) => setForm((f) => ({ ...f, paroles }))} />
                          <RefrainButton textareaRef={paroleRef} value={form.paroles} onChange={(paroles) => setForm((f) => ({ ...f, paroles }))} />
                        </div>
                      </div>
                      <textarea ref={paroleRef} autoCorrect="off" spellCheck={false} onPaste={handlePasteClean} value={form.paroles} onChange={(e) => setForm((f) => ({ ...f, paroles: e.target.value }))}
                        placeholder="Mittiti i paroddi quì…" rows={10}
                        className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors resize-none" />
                    </div>
                  )}
                  {tracks.length === 1 && (
                    <div>
                      <label className="text-text-muted text-xs mb-1.5 block">Fonti</label>
                      <CreditsEditor value={form.credits} onChange={(credits) => setForm((f) => ({ ...f, credits }))} known={knownNames} />
                    </div>
                  )}
                </>
              )}
            </div>
            {saveError && (
              <div className="mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30">
                <p className="text-red-400 text-sm">{saveError}</p>
              </div>
            )}
            <button onClick={handleSave} disabled={!form.artiste.trim() || (editSong ? !form.titre.trim() : tracks.some(t => !t.titre.trim())) || saving}
              className="mt-4 w-full py-3.5 rounded-xl accent-gradient text-white font-display font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <Loader className="w-4 h-4 animate-spin" />}
              {editSong ? 'Arrigistrà i scambiamenti' : tracks.length > 1 ? `Aghjunghja ${tracks.length} canzoni` : 'Aghjunghja a canzona'}
            </button>
            {!editSong && <p className="text-center text-text-muted text-xs mt-3">U furmulariu si biutarà dopu à l'aghjunta</p>}
          </div>
        )}

        {tab === 'browse' && (
          <div className="pb-32">
            {/* Filtres compacts : tout / sans paroles (croix) / instrumentales (clé de sol) / à vérifier (badge) */}
            {/* Ordre : Tutti, + (ajouter), sans paroles, vérification, traductions, instrumentales.
                La rangée défile toute seule sur le côté (sans faire glisser la page). */}
            <div className="flex gap-1.5 mb-3 overflow-x-auto overscroll-x-contain -mx-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {([
                { id: 'all', label: <>Tutti</>, n: counts.all },
                { id: 'miss', label: <MissingMark label="Senza paroddi" className={filter === 'miss' ? '!text-white' : ''} />, n: counts.miss },
                { id: 'todo', label: <VerifiedBadge className="w-4 h-4" />, n: counts.todo },
                { id: 'trad', label: <TranslationMark className="w-4 h-4" />, n: counts.trad },
                { id: 'cred', label: <CreditsMark className="w-4 h-4" />, n: counts.cred },
                { id: 'ins', label: <InstrumentalMark className="w-4 h-4" />, n: counts.ins },
              ] as { id: SongFilter; label: JSX.Element; n: number }[]).map((f, idx) => (
                <Fragment key={f.id}>
                  <button
                    onClick={() => { setFilter(filter === f.id ? 'all' : f.id); setRowLimit(100); setSelectedIds(new Set()) }}
                    aria-label={f.id === 'trad' ? 'Senza traduzzioni' : f.id === 'cred' ? 'Senza fonti' : f.id === 'todo' ? 'Da verificà' : f.id === 'ins' ? 'Instrumentali' : f.id === 'miss' ? 'Senza paroddi' : 'Tutti'}
                    className={`h-8 px-3 rounded-full border text-xs flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 transition-colors ${filter === f.id ? 'bg-accent border-accent text-white' : 'bg-card border-border text-text-muted'}`}>
                    {f.label}
                    <span className="opacity-75">{f.n}</span>
                  </button>
                  {idx === 0 && (
                    /* « + » : pas un filtre, ouvre la page pour ajouter des chansons */
                    <button onClick={() => goToTab('add')} aria-label="Aghjunghja"
                      className="h-8 w-8 rounded-full border border-dashed border-accent text-accent flex items-center justify-center flex-shrink-0">
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </Fragment>
              ))}
            </div>

            <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-card border border-border mb-3">
              <Search className="w-4 h-4 text-muted flex-shrink-0" />
              <input
                value={search}
                onChange={(e) => { handleSearchChange(e.target.value); setRowLimit(100) }}
                placeholder="Artistu, dischettu o titulu…"
                className="flex-1 bg-transparent text-text text-base outline-none placeholder:text-muted"
              />
            </div>

            <div className="flex items-center justify-between mb-3 px-1">
              <button
                onClick={() => { setByArtist(b => !b); setArtView('artists'); setArtSelArtist(null); setArtSelAlbum(null); setSelectedIds(new Set()) }}
                className="flex items-center gap-2 text-xs text-text-muted" aria-pressed={byArtist}>
                <span className={`w-9 h-5 rounded-full relative transition-colors ${byArtist ? 'bg-accent' : 'bg-border'}`}>
                  <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${byArtist ? 'left-[18px]' : 'left-0.5'}`} />
                </span>
                Artisti
              </button>
              <span className="text-xs text-muted">{pool.length} {pool.length > 1 ? 'canzoni' : 'canzona'}</span>
            </div>

            {loading && (
              <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="h-14 rounded-xl bg-card pulse" />)}</div>
            )}

            {/* ---- Vue liste ---- */}
            {!loading && !byArtist && !search.trim() && filter === 'all' && (
              <p className="text-center text-muted py-10 text-sm px-4">Scriviti pà ricircà una canzona, un dischettu o un artistu, o sceglieti un filtru. Silizziuneti li, po sguasseti li o cambieti li tutti insemi.</p>
            )}

            {/* ---- Vue Artisti : artistes -> albums -> chansons ---- */}
            {!loading && byArtist && artView !== 'artists' && (
              <div className="flex items-center gap-3 mb-4">
                <button
                  onClick={() => {
                    if (artView === 'songs') { setArtView('albums'); setSelectedIds(new Set()) }
                    else { returnToArtist.current = artSelArtist; setArtView('artists'); setArtSelArtist(null) }
                  }}
                  className="w-8 h-8 rounded-xl bg-card flex items-center justify-center flex-shrink-0">
                  <ChevronLeft className="w-4 h-4 text-text" />
                </button>
                <div className="min-w-0">
                  {artView === 'albums' && <h2 className="font-display font-bold text-text truncate">{artSelArtist}</h2>}
                  {artView === 'songs' && (
                    <>
                      <p className="text-muted text-xs">{artSelArtist}</p>
                      <h2 className="font-display font-bold text-text truncate">{artSelAlbum || 'Senza dischettu'}</h2>
                    </>
                  )}
                </div>
              </div>
            )}

            {!loading && byArtist && artView === 'artists' && (() => {
              const map = new Map<string, number>()
              for (const s of pool) map.set(s.artiste, (map.get(s.artiste) || 0) + 1)
              const list = Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
              const grouped = list.reduce<Record<string, [string, number][]>>((acc, item) => {
                const letter = (item[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '')[0] || '#').toUpperCase()
                if (!acc[letter]) acc[letter] = []
                acc[letter].push(item)
                return acc
              }, {})
              return (
                <div className="relative pr-6">
                  {list.length === 0 && <p className="text-center text-muted py-8">Nisunu risultatu</p>}
                  {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([letter, group]) => (
                    <div key={letter} ref={el => { letterRefs.current[letter] = el }} style={{ scrollMarginTop: '70px' }}>
                      <div className="text-accent font-display font-bold text-xs px-1 py-2">{letter}</div>
                      <div className="space-y-2 mb-2">
                        {group.map(([name, count]) => {
                          const info = artistInfo.get(name)
                          const complete = !!info && info.total > 0 && info.missing === 0
                          const checked = artistChecks[name]
                          return (
                            <div key={name} role="button" tabIndex={0} ref={el => { artistRefs.current[name] = el }}
                              onClick={() => { setArtSelArtist(name); setArtView('albums') }}
                              className="w-full flex items-center gap-3 p-3 rounded-xl bg-card hover:bg-border transition-colors text-left cursor-pointer">
                              <div className="flex-1 min-w-0">
                                <p className="text-text text-sm font-medium flex items-center gap-1.5 min-w-0">
                                  <span className="truncate">{name}</span>
                                  {(complete || checked) && (
                                    <button aria-label="Data di verificazione"
                                      onClick={(e) => { e.stopPropagation(); setDateError(''); setDateEditor({ artiste: name, value: checked || '' }) }}
                                      className="flex-shrink-0 p-1 -m-1">
                                      {/* Vert = discographie complète ; orange = une date existe mais il manque des paroles */}
                                      <VerifiedBadge color={complete ? '#22c55e' : '#fb923c'} className="w-[18px] h-[18px]" />
                                    </button>
                                  )}
                                  {info && info.missing > 0 && <MissingMark count={info.missing} label="Paroddi mancanti" />}
                                  {completion.art.get(name)?.trad && <TranslationMark />}
                                  {completion.art.get(name)?.cred && <CreditsMark />}
                                  {completion.art.get(name)?.ver && <VerifiedBadge className="w-4 h-4 flex-shrink-0" />}
                                </p>
                                <p className="text-muted text-xs truncate">
                                  {count} {count > 1 ? 'canzoni' : 'canzona'}{info?.last ? ` · ${info.last.annee} - ${info.last.album}` : ''}
                                </p>
                                {checked && <p className={`text-xs ${complete ? 'text-green-400' : 'text-orange-400'}`}>Verificatu u {fmtDate(checked)}{complete ? '' : ' · paroddi mancanti'}</p>}
                              </div>
                              <ChevronLeft className="w-4 h-4 text-muted rotate-180 flex-shrink-0" />
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                  {list.length > 0 && (
                    <div className="fixed right-1 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-0.5">
                      {CORSU_ALPHABET.map(letter => {
                        const hasLetter = !!grouped[letter]
                        return (
                          <button key={letter}
                            onClick={() => letterRefs.current[letter]?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                            className={`text-[10px] font-bold w-5 h-4 flex items-center justify-center rounded transition-colors ${hasLetter ? 'text-accent' : 'text-muted/30'}`}
                            disabled={!hasLetter}>
                            {letter}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })()}

            {!loading && byArtist && artView === 'albums' && artSelArtist && (() => {
              const albumMap = new Map<string, number>()
              for (const s of pool.filter(s => s.artiste === artSelArtist)) {
                const key = s.album || ''
                albumMap.set(key, (albumMap.get(key) || 0) + 1)
              }
              // Même tri que dans Artisti : par année, puis par nom
              const albums = Array.from(albumMap.entries())
                .map(([album, count]) => ({ album, count, annee: albumYears.get(`${artSelArtist}||${album}`) ?? null }))
                .sort((a, b) => (a.annee || 9999) - (b.annee || 9999) || a.album.localeCompare(b.album))
              return (
                <div className="space-y-2">
                  {albums.map(({ album, count, annee }) => {
                    // Compté sur toutes les chansons de l'album, quel que soit le filtre actif
                    const missing = songs.filter(s => s.artiste === artSelArtist && (s.album || '') === album && !s.instrumentale && !hasLyr(s)).length
                    return (
                    <button key={album}
                      onClick={() => { setArtSelAlbum(album || null); setArtView('songs') }}
                      className="w-full flex items-center gap-3 p-3 rounded-xl bg-card hover:bg-border transition-colors text-left">
                      <div className="w-10 h-10 rounded-xl bg-border flex items-center justify-center flex-shrink-0">
                        <Music2 className="w-5 h-5 text-muted" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-text font-medium text-sm truncate">{annee ? `${annee} - ${album || 'Senza dischettu'}` : (album || 'Senza dischettu')}</p>
                        <p className="text-muted text-xs">{count} {count > 1 ? 'canzoni' : 'canzona'}{missing > 0 && <MissingMark className="ml-2" count={missing} label="Paroddi mancanti" />}{completion.alb.get(`${artSelArtist}||${album}`)?.trad && <TranslationMark className="w-3.5 h-3.5 inline-block ml-2 align-middle" />}{completion.alb.get(`${artSelArtist}||${album}`)?.cred && <CreditsMark className="w-3.5 h-3.5 inline-block ml-2 align-middle" />}{completion.alb.get(`${artSelArtist}||${album}`)?.ver && <VerifiedBadge className="w-3.5 h-3.5 inline-block ml-2 align-middle" />}</p>
                      </div>
                      <ChevronLeft className="w-4 h-4 text-muted rotate-180 flex-shrink-0" />
                    </button>
                    )
                  })}
                </div>
              )
            })()}

            {/* ---- Sélection groupée + liste de chansons (vue liste ou album ouvert) ---- */}
            {!loading && selectableSongs.length > 0 && (
              <>
                <div className="flex items-center justify-between mb-3 px-1">
                  <button onClick={toggleSelectAll} className="flex items-center gap-2 text-sm text-accent">
                    <div className={`w-4 h-4 rounded border flex items-center justify-center ${selectedIds.size === selectableSongs.length ? 'bg-accent border-accent' : 'border-border'}`}>
                      {selectedIds.size === selectableSongs.length && <span className="text-white text-[10px]">✓</span>}
                    </div>
                    Silizziunà tuttu ({selectableSongs.length})
                  </button>
                  {selectedIds.size > 0 && (
                    <div className="flex items-center gap-2">
                      <button onClick={() => setBulkEditOpen(o => !o)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent/10 text-accent text-xs font-medium">
                        <Pencil className="w-3.5 h-3.5" />
                        Scambià ({selectedIds.size})
                      </button>
                      <button onClick={handleBulkDelete} disabled={bulkDeleting}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 text-xs font-medium">
                        {bulkDeleting ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        Sguassà ({selectedIds.size})
                      </button>
                    </div>
                  )}
                </div>
                {bulkEditOpen && selectedIds.size > 0 && (
                  <div className="p-3 rounded-xl bg-card border border-border mb-3 space-y-2">
                    <p className="text-text-muted text-xs">Lascieti una casedda biota pà ùn tuccalla micca. S'appiica à i {selectedIds.size} {selectedIds.size > 1 ? 'canzoni' : 'canzona'} silizziunati.</p>
                    <input value={bulkArtiste} onChange={e => setBulkArtiste(e.target.value)} placeholder="Novu nomi d'artistu"
                      className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-base outline-none placeholder:text-muted focus:border-accent" />
                    <input value={bulkAlbum} onChange={e => setBulkAlbum(e.target.value)} placeholder="Novu nomi di dischettu"
                      className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-base outline-none placeholder:text-muted focus:border-accent" />
                    <input value={bulkAnnee} onChange={e => setBulkAnnee(e.target.value)} placeholder="Nova annata" type="number" inputMode="numeric"
                      className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-base outline-none placeholder:text-muted focus:border-accent" />
                    <div className="pt-1">
                      <p className="text-text-muted text-xs mb-1.5">Fonti da aghjunghje</p>
                      <CreditsEditor value={bulkCredits} onChange={setBulkCredits} known={knownNames} />
                    </div>
                    <button onClick={handleBulkEdit} disabled={bulkEditing || (!bulkArtiste.trim() && !bulkAlbum.trim() && !bulkAnnee.trim() && bulkCredits.length === 0)}
                      className="w-full py-2.5 rounded-lg accent-gradient text-white text-sm font-medium disabled:opacity-40 flex items-center justify-center gap-2">
                      {bulkEditing && <Loader className="w-4 h-4 animate-spin" />}
                      Applicà
                    </button>
                  </div>
                )}
                <div className="space-y-2">
                  {(byArtist ? selectableSongs : selectableSongs.slice(0, rowLimit)).map(renderSongRow)}
                </div>
                {!byArtist && selectableSongs.length > rowLimit && (
                  <button onClick={() => setRowLimit(n => n + 100)}
                    className="w-full mt-3 py-2.5 rounded-xl border border-dashed border-border text-accent text-sm font-medium">
                    Vede dinù ({selectableSongs.length - rowLimit})
                  </button>
                )}
              </>
            )}

            {!loading && !byArtist && (search.trim() || filter !== 'all') && visibleSongs.length === 0 && (
              <p className="text-center text-muted py-10">Nisunu risultatu</p>
            )}
          </div>
        )}

        {tab === 'credits' && (
          <div className="pb-32">
            <CreditsManager songs={songs} onChanged={() => { invalidateSongs(); loadSongs('') }} />
          </div>
        )}

        {tab === 'history' && (
          <div className="pb-32">
            <p className="text-text-muted text-xs mb-3 leading-relaxed">
              Quì trovate e canzoni sguassate o cù i paroddi cambiati. « Ripristinà » rimette a versione d'avanti.
            </p>
            <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-card border border-border mb-3">
              <Search className="w-4 h-4 text-muted flex-shrink-0" />
              <input value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Artistu o titulu…"
                className="flex-1 bg-transparent text-text text-base outline-none placeholder:text-muted" />
            </div>
            {historyMsg && <p className="text-green-400 text-sm mb-3">{historyMsg}</p>}
            {historyError && (
              <p className="text-red-400 text-sm mb-3">
                {historyError}{/chansons_historique|relation/i.test(historyError) ? ' — Lanciate u SQL « 05_historique » in Supabase.' : ''}
              </p>
            )}
            {historyLoading && <div className="space-y-2">{[...Array(4)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-card pulse" />)}</div>}
            {!historyLoading && !historyError && (() => {
              const tokens = normalize(historyQuery).split(/\s+/).filter(Boolean)
              const list = history.filter(h => {
                const hay = normalize(`${h.ancien?.artiste || ''} ${h.ancien?.titre || ''} ${h.ancien?.album || ''}`)
                return tokens.every(t => hay.includes(t))
              })
              if (list.length === 0) return <p className="text-center text-muted py-10 text-sm">Nunda quì per avà.</p>
              return (
                <div className="space-y-2">
                  {list.map(h => {
                    const a = h.ancien || {}
                    const del = h.operation === 'DELETE'
                    const d = new Date(h.change_le)
                    return (
                      <div key={h.hid} className="flex items-center gap-3 p-3 rounded-xl bg-card">
                        <div className="flex-1 min-w-0">
                          <p className="text-text text-sm font-medium truncate">{a.titre}</p>
                          <p className="text-muted text-xs truncate">{a.artiste}{a.album ? ` · ${a.album}` : ''}</p>
                          <p className="text-xs mt-0.5">
                            <span className={del ? 'text-red-400' : 'text-orange-400'}>{del ? 'Sguassata' : 'Cambiata'}</span>
                            <span className="text-muted"> · {d.toLocaleDateString('fr-FR')} {d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                            <span className="text-muted"> · {a.paroles && String(a.paroles).trim() ? 'cù paroddi' : 'senza paroddi'}</span>
                          </p>
                        </div>
                        <button onClick={() => restoreSong(h.hid)} disabled={restoringHid !== null}
                          className="px-3 py-1.5 rounded-lg bg-accent/10 text-accent text-xs font-medium flex items-center gap-1.5 flex-shrink-0 disabled:opacity-50">
                          {restoringHid === h.hid && <Loader className="w-3.5 h-3.5 animate-spin" />}
                          Ripristinà
                        </button>
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </div>
        )}

        {tab === 'import' && (
          <div className="space-y-4 pb-32">
            <button onClick={handleExportCSV} disabled={exporting}
              className="w-full py-2.5 rounded-xl bg-accent/10 text-accent text-sm font-medium flex items-center justify-center gap-2">
              {exporting ? <Loader className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Spurtà Excel
            </button>
            <div className="p-3 rounded-xl bg-card border border-border space-y-2">
              <p className="text-text-muted text-xs">Sè u Google Sheet ùn hè più aghjurnatu (pà asempiu, dopu à un arrori di cunfigurazioni passatu), forzeti una risincrunizazioni cumpleta di tutti i canzoni versu u Sheet.</p>
              <button onClick={() => handleForceSync()} disabled={forceSyncing}
                className="w-full py-2.5 rounded-xl bg-accent/10 text-accent text-sm font-medium flex items-center justify-center gap-2">
                {forceSyncing && <Loader className="w-4 h-4 animate-spin" />}
                Furzà a sincrunizazioni cumpleta
              </button>
              {forceSyncProgress && forceSyncing && (
                <p className="text-text-muted text-xs text-center">{forceSyncProgress.done} / {forceSyncProgress.total} canzoni mandati…</p>
              )}
              {forceSyncError && <p className="text-red-400 text-xs">{forceSyncError}</p>}
              {!forceSyncing && forceSyncProgress && !forceSyncError && (
                <p className="text-green-400 text-xs text-center">✅ Sincrunizazioni compia ({forceSyncProgress.done} chansons)</p>
              )}
            </div>
            <div>
              <h2 className="font-display font-semibold text-text mb-1">Impurtà un schidariu Excel</h2>
              <p className="text-text-muted text-sm">Tutti i linii di u schidariu sò impurtati, senza sguassà i dopii. Utili in succorsu — l'aghjunti/scambiamenti fatti in l'appii si ricuccani automaticamenti nant'à u vostru Google Sheet.</p>
            </div>
            <div className="p-3 rounded-xl bg-card border border-border text-xs space-y-1">
              <p className="text-text-muted font-medium mb-2">Culonni ricunnisciuti :</p>
              {[['Artistu','Artistu / Artiste'],['Titulu','Titulu / Titre'],['Dischettu','Dischettu / Album'],['Annata','Annata / Annee'],['Paroddi','Paroddi / Parolle / Paroles']].map(([l,v])=>(
                <p key={l}><span className="text-muted">{l} : </span><span className="text-accent font-mono">{v}</span></p>
              ))}
            </div>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImport} className="hidden" />
            {(importStatus.state === 'idle' || importStatus.state === 'error') && (
              <button onClick={() => fileRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-3 py-10 rounded-2xl border-2 border-dashed border-border hover:border-accent transition-colors group">
                <Upload className="w-8 h-8 text-muted group-hover:text-accent transition-colors" />
                <div className="text-center">
                  <p className="font-medium text-text">Scedda un schidariu</p>
                  <p className="text-text-muted text-sm">.xlsx, .xls ou .csv</p>
                </div>
              </button>
            )}
            {importStatus.state === 'uploading' && (
              <div className="flex items-center gap-3 p-4 rounded-xl bg-card">
                <Loader className="w-5 h-5 text-accent animate-spin flex-shrink-0" />
                <p className="text-text text-sm">Impurtazioni in corsu…</p>
              </div>
            )}
            {importStatus.state === 'done' && (
              <div className="p-4 rounded-xl bg-green-500/10 border border-green-500/30 space-y-3">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0" />
                  <p className="text-green-400 font-semibold">Impurtazioni compia !</p>
                </div>
                <div className="space-y-1 text-sm">
                  <p className="text-text-muted">Linii : <span className="text-text font-medium">{importStatus.total_in_file}</span></p>
                  <p className="text-text-muted">Impurtati : <span className="text-green-400 font-medium">{importStatus.inserted}</span></p>
                </div>
                {importStatus.errors.map((e, i) => <p key={i} className="text-yellow-400 text-xs">{e}</p>)}
                <button onClick={() => setImportStatus({ state: 'idle' })}
                  className="w-full py-2.5 rounded-xl bg-green-500/20 text-green-400 text-sm font-medium">
                  OK
                </button>
              </div>
            )}
            {importStatus.state === 'error' && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-red-400 font-semibold text-sm">Arrori</p>
                    <p className="text-red-400/80 text-xs mt-1">{importStatus.message}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
