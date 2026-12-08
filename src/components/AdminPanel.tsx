'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { Plus, Pencil, Trash2, Upload, Search, ChevronLeft, Eye, EyeOff, LogOut, CheckCircle, AlertCircle, Loader, X, Download, Music2, Menu, BarChart3 } from 'lucide-react'
import { supabase, Song } from '@/lib/supabase'
import { sanitizeSearch, normalize } from '@/lib/format'
import { invalidateSongs, getAllSongs } from '@/lib/songs'
import TopBar from './TopBar'
import VerifiedBadge from './VerifiedBadge'
import InstrumentalMark from './InstrumentalMark'
import SongFlags from './SongFlags'

interface Props {
  isAdmin: boolean
  onLogin: () => void
  onLogout: () => void
  onClose: () => void
}

type AdminTab = 'stats' | 'missing' | 'browse' | 'add' | 'import'
type MissingView = 'artists' | 'albums' | 'songs'

interface MissingSong {
  album_annee?: number | null
  id: number
  artiste: string
  album: string | null
  titre: string
  numero: number | null
  annee: number | null
  paroles: string | null
}
// Alphabet corse : on exclut J, K, W, X, Y (même index que l'onglet Artisti)
const CORSU_ALPHABET = 'ABCDEFGHILMNOPQRSTUVZ'.split('')

interface MissingArtist { name: string; count: number; albums: string[] }
interface MissingAlbum { name: string; count: number }

type ImportStatus =
  | { state: 'idle' }
  | { state: 'uploading' }
  | { state: 'done'; total_in_file: number; inserted: number; errors: string[] }
  | { state: 'error'; message: string }

const emptyForm = { artiste: '', album: '', numero: '', titre: '', annee: '', paroles: '', instrumentale: false, verifiee: false }

export default function AdminPanel({ isAdmin, onLogin, onLogout, onClose }: Props) {
  const [tab, setTab] = useState<AdminTab>('add')
  const [menuOpen, setMenuOpen] = useState(false)
  const [bulkRows, setBulkRows] = useState('5')
  const [missingView, setMissingView] = useState<MissingView>('artists')
  const missingLetterRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const [missingSongs, setMissingSongs] = useState<MissingSong[]>([])
  const [missingArtists, setMissingArtists] = useState<MissingArtist[]>([])
  const [missingSelectedArtist, setMissingSelectedArtist] = useState<string | null>(null)
  const [missingSelectedAlbum, setMissingSelectedAlbum] = useState<string | null>(null)
  const [loadingMissing, setLoadingMissing] = useState(false)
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
  const [stats, setStats] = useState({ total: 0, withLyrics: 0, artists: 0, verified: 0, instrumental: 0 })
  const [artistSuggestions, setArtistSuggestions] = useState<string[]>([])
  const [albumSuggestions, setAlbumSuggestions] = useState<string[]>([])
  const [showArtistSug, setShowArtistSug] = useState(false)
  const [showAlbumSug, setShowAlbumSug] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [allSongsCache, setAllSongsCache] = useState<Song[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [bulkEditOpen, setBulkEditOpen] = useState(false)
  const [bulkArtiste, setBulkArtiste] = useState('')
  const [bulkAlbum, setBulkAlbum] = useState('')
  const [bulkAnnee, setBulkAnnee] = useState('')
  const [bulkEditing, setBulkEditing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [loggingIn, setLoggingIn] = useState(false)
  const [tracks, setTracks] = useState<{ numero: string; titre: string }[]>([{ numero: '', titre: '' }])
  const [forceSyncing, setForceSyncing] = useState(false)
  const [forceSyncProgress, setForceSyncProgress] = useState<{ done: number; total: number } | null>(null)
  const [forceSyncError, setForceSyncError] = useState('')

  useEffect(() => {
    if (isAdmin) { loadSongs(); loadStats(); loadMissing(); getAllSongs().then(setAllSongsCache) }
  }, [isAdmin])

  const loadMissing = async () => {
    setLoadingMissing(true)
    const res = await fetch('/api/admin?action=missing-lyrics')
    if (res.ok) {
      const data: MissingSong[] = await res.json()
      setMissingSongs(data)
      const map = new Map<string, { count: number; albums: Set<string> }>()
      for (const s of data) {
        if (!map.has(s.artiste)) map.set(s.artiste, { count: 0, albums: new Set() })
        const entry = map.get(s.artiste)!
        entry.count++
        if (s.album) entry.albums.add(s.album)
      }
      const list: MissingArtist[] = Array.from(map.entries()).map(([name, v]) => ({
        name,
        count: v.count,
        albums: Array.from(v.albums).sort(),
      })).sort((a, b) => a.name.localeCompare(b.name))
      setMissingArtists(list)
    }
    setLoadingMissing(false)
  }

  const loadSongs = async (q?: string) => {
    setLoading(true)
    let query = supabase.from('chansons').select('*').order('artiste')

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

  const loadStats = async () => {
    const res = await fetch('/api/admin?action=stats')
    if (res.ok) {
      const d = await res.json()
      setStats({ total: d.total || 0, withLyrics: d.withLyrics || 0, artists: d.artists || 0, verified: d.verified || 0, instrumental: d.instrumental || 0 })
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
  const visibleSongs = useMemo(() => {
    const tokens = normalize(search).split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return []
    return songIndex.filter(({ hay }) => tokens.every(t => hay.includes(t))).map(({ s }) => s)
  }, [songIndex, search])

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    setSelectedIds(prev => (prev.size === visibleSongs.length ? new Set() : new Set(visibleSongs.map(s => s.id))))
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return
    if (!confirm(`Sguassà ${selectedIds.size} ${selectedIds.size > 1 ? 'canzoni' : 'canzona'} ? St'azzioni ùn si pò micca canciddà.`)) return
    setBulkDeleting(true)
    const results = await Promise.all(Array.from(selectedIds).map(id => fetch(`/api/admin?id=${id}`, { method: 'DELETE' })))
    setBulkDeleting(false)
    const failed = results.filter(r => !r.ok).length
    setSelectedIds(new Set())
    invalidateSongs()
    loadSongs(search)
    loadStats()
    loadMissing()
    if (failed > 0) alert(`${failed} suppressioni ani fiascatu. Pruveti torna.`)
  }

  const handleBulkEdit = async () => {
    if (selectedIds.size === 0 || (!bulkArtiste.trim() && !bulkAlbum.trim() && !bulkAnnee.trim())) return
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
      }),
    })))
    setBulkEditing(false)
    setBulkEditOpen(false)
    setBulkArtiste('')
    setBulkAlbum('')
    setBulkAnnee('')
    setSelectedIds(new Set())
    invalidateSongs()
    loadSongs(search)
    loadStats()
    loadMissing()
  }

  const handleExportCSV = async () => {
    setExporting(true)
    const res = await fetch('/api/admin?action=export')
    if (res.ok) {
      const data: Song[] = await res.json()
      const fields = ['id', 'artiste', 'album', 'numero', 'titre', 'annee', 'paroles']
      const headerLabels: Record<string, string> = {
        id: 'id', artiste: 'Artiste', album: 'Album', numero: 'Numero', titre: 'Titre', annee: 'Annee', paroles: 'Paroles',
      }
      const rows = data.map(s => {
        const row: Record<string, any> = {}
        fields.forEach(f => { row[headerLabels[f]] = (s as any)[f] ?? '' })
        return row
      })
      const XLSX = await import('xlsx')
      const ws = XLSX.utils.json_to_sheet(rows, { header: fields.map(f => headerLabels[f]) })
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Canzoni')
      XLSX.writeFile(wb, `vogliucanta_export_${new Date().toISOString().slice(0, 10)}.xlsx`)
    }
    setExporting(false)
  }

  const normalizeApostrophe = (s: string) => s.replace(/[\u2018\u2019\u02BC]/g, "'")

  const searchArtists = (val: string) => {
    const safe = normalizeApostrophe(sanitizeSearch(val)).toLowerCase()
    if (!safe) { setArtistSuggestions([]); return }
    const uniqueArtists = Array.from(new Set(allSongsCache.map((s) => s.artiste)))
    setArtistSuggestions(
      uniqueArtists.filter((a) => normalizeApostrophe(a).toLowerCase().startsWith(safe)).sort().slice(0, 8)
    )
  }

  const searchAlbums = (val: string, artiste: string) => {
    const safe = normalizeApostrophe(sanitizeSearch(val)).toLowerCase()
    if (!safe) { setAlbumSuggestions([]); return }
    const safeArtiste = normalizeApostrophe(sanitizeSearch(artiste)).toLowerCase()
    const relevant = safeArtiste
      ? allSongsCache.filter((s) => normalizeApostrophe(s.artiste).toLowerCase().includes(safeArtiste))
      : allSongsCache
    const uniqueAlbums = Array.from(new Set(relevant.map((s) => s.album).filter(Boolean))) as string[]
    setAlbumSuggestions(
      uniqueAlbums.filter((a) => normalizeApostrophe(a).toLowerCase().startsWith(safe)).sort().slice(0, 8)
    )
  }

  const selectAlbumSuggestion = (album: string) => {
    const matches = allSongsCache.filter((s) => s.album === album)
    const distinctArtists = Array.from(new Set(matches.map((s) => s.artiste)))
    setForm((f) => {
      const next = { ...f, album }
      if (distinctArtists.length === 1) {
        next.artiste = distinctArtists[0]
        const withYear = matches.find((s) => s.annee)
        if (withYear?.annee) next.annee = String(withYear.annee)
      }
      return next
    })
    setShowAlbumSug(false)
    setAlbumSuggestions([])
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
    if (t === 'missing') { setMissingView('artists'); setMissingSelectedArtist(null); setMissingSelectedAlbum(null) }
    if (t === 'browse') { setSearch(''); setSelectedIds(new Set()); loadSongs('') }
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
        instrumentale: form.instrumentale,
        verifiee: form.instrumentale ? false : form.verifiee,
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
        setTab('missing')
        loadSongs(search)
        loadStats()
        loadMissing()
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
      }),
    })))
    setSaving(false)
    if (results.every(r => r.ok)) {
      invalidateSongs()
      resetForm()
      setTab('add')
      loadSongs(search)
      loadStats()
      loadMissing()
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
    loadMissing()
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
      instrumentale: !!song.instrumentale,
      verifiee: !!song.verifiee,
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
    } catch (err: any) {
      setImportStatus({ state: 'error', message: err.message || 'Arrori scunnisciutu' })
    }
  }

  const handleForceSync = async () => {
    if (!confirm("Forcer une synchro complète vers Google Sheets ? Ça peut prendre une minute ou deux, ne quittez pas cette page pendant l'opération.")) return
    setForceSyncing(true)
    setForceSyncError('')
    setForceSyncProgress({ done: 0, total: 0 })
    let offset = 0
    let hasMore = true
    let failed = false
    try {
      while (hasMore) {
        const res = await fetch(`/api/admin?action=force-sync-sheet&offset=${offset}`)
        const result = await res.json()
        if (!res.ok || result.error) {
          setForceSyncError(result.error || 'Arrori scunnisciutu')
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
    { id: 'add', label: editSong ? 'Scambià' : 'Aghjunghja', icon: <Plus className="w-4 h-4" /> },
    { id: 'stats', label: 'Statistichi', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'missing', label: 'Paroddi mancanti', icon: <AlertCircle className="w-4 h-4" /> },
    { id: 'browse', label: 'Amministrà', icon: <Pencil className="w-4 h-4" /> },
    { id: 'import', label: 'Impurtà', icon: <Upload className="w-4 h-4" /> },
  ]
  const tabTitle = tab === 'stats' ? 'Statistichi' : tab === 'missing' ? 'Paroddi mancanti' : tab === 'browse' ? 'Amministrà' : tab === 'import' ? 'Impurtà' : (editSong ? 'Scambià' : 'Aghjunghja')

  return (
    <div className="min-h-screen bg-bg flex flex-col max-w-lg mx-auto">
      <TopBar
        right={
          <button onClick={() => setMenuOpen(o => !o)} aria-label="Menu"
            className="w-10 h-10 rounded-xl bg-card flex items-center justify-center flex-shrink-0">
            {menuOpen ? <X className="w-5 h-5 text-text" /> : <Menu className="w-5 h-5 text-text" />}
          </button>
        }
      />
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
            <div className="my-1 border-t border-border" />
            <button onClick={() => { setMenuOpen(false); handleLogout() }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-left text-red-400 hover:bg-border transition-colors">
              <LogOut className="w-4 h-4" />
              Scunnettà si
            </button>
          </div>
        </>
      )}
      <div className="flex items-center gap-3 px-4 pt-[68px] pb-3 border-b border-border">
        <button onClick={onClose} className="w-8 h-8 rounded-xl bg-card flex items-center justify-center">
          <X className="w-4 h-4 text-text" />
        </button>
        <h1 className="font-display font-bold text-lg text-text">{tabTitle}</h1>
      </div>

      <div className="flex-1 overflow-auto px-4 py-4">

        {tab === 'stats' && (() => {
          const missingCount = Math.max(0, stats.total - stats.withLyrics - stats.instrumental)
          const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0)
          const cards: { label: string; value: number; pct?: number; note?: string; color: string }[] = [
            { label: 'Canzoni in tuttu', value: stats.total, color: 'bg-accent' },
            { label: 'Cù paroddi', value: stats.withLyrics, pct: pct(stats.withLyrics, stats.total), color: 'bg-green-500' },
            { label: 'Paroddi mancanti', value: missingCount, pct: pct(missingCount, stats.total), color: 'bg-red-400' },
            { label: 'Paroddi verificati', value: stats.verified, pct: pct(stats.verified, stats.withLyrics), note: 'di i canzoni cù paroddi', color: 'bg-sky-500' },
          ]
          return (
            <div className="space-y-3 pb-32">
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

        {tab === 'missing' && (
          <div>
            {missingView !== 'artists' && (
              <div className="flex items-center gap-3 mb-4">
                <button
                  onClick={() => {
                    if (missingView === 'songs') { setMissingView('albums') }
                    else { setMissingView('artists'); setMissingSelectedArtist(null) }
                  }}
                  className="w-8 h-8 rounded-xl bg-card flex items-center justify-center flex-shrink-0">
                  <ChevronLeft className="w-4 h-4 text-text" />
                </button>
                <div className="min-w-0">
                  {missingView === 'albums' && <h2 className="font-display font-bold text-text truncate">{missingSelectedArtist}</h2>}
                  {missingView === 'songs' && (
                    <>
                      <p className="text-muted text-xs">{missingSelectedArtist}</p>
                      <h2 className="font-display font-bold text-text truncate">{missingSelectedAlbum || 'Senza dischettu'}</h2>
                    </>
                  )}
                </div>
              </div>
            )}

            {loadingMissing ? (
              <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="h-14 rounded-xl bg-card pulse" />)}</div>
            ) : (
              <>
                {missingView === 'artists' && (() => {
                  const grouped = missingArtists.reduce<Record<string, MissingArtist[]>>((acc, a) => {
                    const letter = (a.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')[0] || '#').toUpperCase()
                    if (!acc[letter]) acc[letter] = []
                    acc[letter].push(a)
                    return acc
                  }, {})
                  return (
                    <div className="relative pr-6 pb-32">
                      <p className="text-xs text-muted mb-3">{missingArtists.length} {missingArtists.length > 1 ? 'artisti' : 'artistu'} cù paroddi mancanti</p>
                      {missingArtists.length === 0 && (
                        <p className="text-center text-muted py-8">Tutti i paroddi sò cumpleti 🎉</p>
                      )}
                      {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([letter, group]) => (
                        <div key={letter} ref={el => { missingLetterRefs.current[letter] = el }} style={{ scrollMarginTop: '70px' }}>
                          <div className="text-accent font-display font-bold text-xs px-1 py-2">{letter}</div>
                          <div className="space-y-2 mb-2">
                            {group.map(artist => (
                              <button key={artist.name}
                                onClick={() => { setMissingSelectedArtist(artist.name); setMissingView('albums') }}
                                className="w-full flex items-center gap-3 p-3 rounded-xl bg-card hover:bg-border transition-colors text-left">
                                <div className="flex-1 min-w-0">
                                  <p className="text-text text-sm font-medium truncate">{artist.name}</p>
                                  <p className="text-muted text-xs">{artist.count} {artist.count > 1 ? 'canzoni' : 'canzona'} senza paroddi</p>
                                </div>
                                <ChevronLeft className="w-4 h-4 text-muted rotate-180 flex-shrink-0" />
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}

                      {/* Index alphabétique corse — barre fixe à droite, comme dans Artisti */}
                      {missingArtists.length > 0 && (
                        <div className="fixed right-1 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-0.5">
                          {CORSU_ALPHABET.map(letter => {
                            const hasLetter = !!grouped[letter]
                            return (
                              <button
                                key={letter}
                                onClick={() => missingLetterRefs.current[letter]?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                                className={`text-[10px] font-bold w-5 h-4 flex items-center justify-center rounded transition-colors ${
                                  hasLetter ? 'text-accent' : 'text-muted/30'
                                }`}
                                disabled={!hasLetter}
                              >
                                {letter}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {missingView === 'albums' && missingSelectedArtist && (() => {
                  const artistSongs = missingSongs.filter(s => s.artiste === missingSelectedArtist)
                  const albumMap = new Map<string, { count: number; annee: number | null }>()
                  for (const s of artistSongs) {
                    const key = s.album || ''
                    const cur = albumMap.get(key) || { count: 0, annee: null }
                    cur.count += 1
                    const y = s.album_annee ?? s.annee ?? null
                    if (y && (cur.annee === null || y < cur.annee)) cur.annee = y
                    albumMap.set(key, cur)
                  }
                  // Même tri que dans Artisti : par année, puis par nom
                  const albums = Array.from(albumMap.entries())
                    .sort(([a, A], [b, B]) => (A.annee || 9999) - (B.annee || 9999) || a.localeCompare(b))
                  return (
                    <div className="space-y-2 pb-32">
                      {albums.map(([album, { count, annee }]) => (
                        <button key={album}
                          onClick={() => { setMissingSelectedAlbum(album || null); setMissingView('songs') }}
                          className="w-full flex items-center gap-3 p-3 rounded-xl bg-card hover:bg-border transition-colors text-left">
                          <div className="w-10 h-10 rounded-xl bg-border flex items-center justify-center flex-shrink-0">
                            <Music2 className="w-5 h-5 text-muted" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-text font-medium text-sm truncate">{annee ? `${annee} - ${album || 'Senza dischettu'}` : (album || 'Senza dischettu')}</p>
                            <p className="text-muted text-xs">{count} {count > 1 ? 'canzoni' : 'canzona'} senza paroddi</p>
                          </div>
                          <ChevronLeft className="w-4 h-4 text-muted rotate-180 flex-shrink-0" />
                        </button>
                      ))}
                    </div>
                  )
                })()}

                {missingView === 'songs' && missingSelectedArtist && (() => {
                  const albumSongs = missingSongs
                    .filter(s => s.artiste === missingSelectedArtist && (s.album || '') === (missingSelectedAlbum || ''))
                    .sort((a, b) => (a.numero || 999) - (b.numero || 999))
                  return (
                    <div className="space-y-2 pb-32">
                      {albumSongs.map(song => (
                        <div key={song.id} className="flex items-center gap-3 p-3 rounded-xl bg-card">
                          <div className="flex-1 min-w-0">
                            {song.numero && <p className="text-muted text-xs">Canzona {song.numero}</p>}
                            <p className="text-text text-sm font-medium truncate">{song.titre}</p>
                            <p className="text-muted text-xs">{song.annee || ''}</p>
                          </div>
                          <span className="text-xs text-orange-400 bg-orange-400/10 px-2 py-0.5 rounded-full flex-shrink-0">Senza paroddi</span>
                          <button onClick={() => { startEdit(song as any); setTab('add') }} className="p-1.5 flex-shrink-0">
                            <Pencil className="w-4 h-4 text-accent" />
                          </button>
                          <button onClick={() => handleDelete(song.id)} className="p-1.5 flex-shrink-0">
                            <Trash2 className="w-4 h-4 text-red-400" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                })()}
              </>
            )}
          </div>
        )}


        {tab === 'add' && (
          <div className="pb-32">
            <div className="flex items-center gap-3 mb-5">
              {editSong && (
                <button onClick={() => { setTab('missing'); resetForm() }}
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
                  placeholder="Nomi di l'artistu"
                  className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                {showArtistSug && artistSuggestions.length > 0 && (
                  <div className="absolute z-20 w-full mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                    {artistSuggestions.map((a) => (
                      <button key={a} className="w-full text-left px-4 py-2.5 text-sm text-text hover:bg-border transition-colors"
                        onMouseDown={() => { setForm((f) => ({ ...f, artiste: a })); setShowArtistSug(false); setArtistSuggestions([]) }}>{a}</button>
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
                    onBlur={() => setTimeout(() => setShowAlbumSug(false), 150)}
                    placeholder="Nomi di u dischettu"
                    className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors" />
                  {showAlbumSug && albumSuggestions.length > 0 && (
                    <div className="absolute z-20 w-full mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                      {albumSuggestions.map((a) => (
                        <button key={a} className="w-full text-left px-4 py-2.5 text-sm text-text hover:bg-border transition-colors"
                          onMouseDown={() => selectAlbumSuggestion(a)}>{a}</button>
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
                    <button onClick={addTrackRow}
                      className="flex-1 py-2.5 rounded-xl border border-dashed border-border text-accent text-sm font-medium flex items-center justify-center gap-1.5">
                      <Plus className="w-4 h-4" />
                      Una canzona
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
                      <label className="text-text-muted text-xs mb-1.5 block">Paroles</label>
                      <textarea value={form.paroles} onChange={(e) => setForm((f) => ({ ...f, paroles: e.target.value }))}
                        placeholder="Mittiti i paroddi quì…" rows={10}
                        className="w-full px-4 py-3 rounded-xl bg-card border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors resize-none" />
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
            <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-card border border-border mb-4">
              <Search className="w-4 h-4 text-muted flex-shrink-0" />
              <input
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Artistu, dischettu o titulu…"
                className="flex-1 bg-transparent text-text text-sm outline-none placeholder:text-muted"
              />
            </div>

            {!search.trim() && (
              <p className="text-center text-muted py-10 text-sm px-4">Scriviti pà ricircà una canzona, un dischettu o un artistu. Ricircheti un nomi d'artistu o di dischettu pà fà appariscia tutti i so canzoni subitu, silizziuneti li, po sguasseti li o cambieti li tutti insemi.</p>
            )}

            {search.trim() && loading && (
              <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="h-14 rounded-xl bg-card pulse" />)}</div>
            )}

            {search.trim() && !loading && (
              visibleSongs.length === 0 ? (
                <p className="text-center text-muted py-10">Nisunu risultatu</p>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-3 px-1">
                    <button onClick={toggleSelectAll} className="flex items-center gap-2 text-sm text-accent">
                      <div className={`w-4 h-4 rounded border flex items-center justify-center ${selectedIds.size === visibleSongs.length && visibleSongs.length > 0 ? 'bg-accent border-accent' : 'border-border'}`}>
                        {selectedIds.size === visibleSongs.length && visibleSongs.length > 0 && <span className="text-white text-[10px]">✓</span>}
                      </div>
                      Silizziunà tuttu ({visibleSongs.length})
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
                        className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent" />
                      <input value={bulkAlbum} onChange={e => setBulkAlbum(e.target.value)} placeholder="Novu nomi di dischettu"
                        className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent" />
                      <input value={bulkAnnee} onChange={e => setBulkAnnee(e.target.value)} placeholder="Nova annata" type="number" inputMode="numeric"
                        className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent" />
                      <button onClick={handleBulkEdit} disabled={bulkEditing || (!bulkArtiste.trim() && !bulkAlbum.trim() && !bulkAnnee.trim())}
                        className="w-full py-2.5 rounded-lg accent-gradient text-white text-sm font-medium disabled:opacity-40 flex items-center justify-center gap-2">
                        {bulkEditing && <Loader className="w-4 h-4 animate-spin" />}
                        Applicà
                      </button>
                    </div>
                  )}
                  <div className="space-y-2">
                    {visibleSongs.map(song => (
                      <div key={song.id} className="flex items-center gap-3 p-3 rounded-xl bg-card">
                        <button onClick={() => toggleSelect(song.id)} className="flex-shrink-0">
                          <div className={`w-4 h-4 rounded border flex items-center justify-center ${selectedIds.has(song.id) ? 'bg-accent border-accent' : 'border-border'}`}>
                            {selectedIds.has(song.id) && <span className="text-white text-[10px]">✓</span>}
                          </div>
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="text-text text-sm font-medium flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{song.titre}</span>
                            {song.instrumentale && <InstrumentalMark />}
                            {song.verifiee && !song.instrumentale && <VerifiedBadge className="w-4 h-4" />}
                          </p>
                          <p className="text-muted text-xs truncate">{song.artiste}{song.album ? ` · ${song.album}` : ''}</p>
                        </div>
                        <button onClick={() => startEdit(song)} className="p-1.5 flex-shrink-0">
                          <Pencil className="w-4 h-4 text-accent" />
                        </button>
                        <button onClick={() => handleDelete(song.id)} className="p-1.5 flex-shrink-0">
                          <Trash2 className="w-4 h-4 text-red-400" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )
            )}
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
              <button onClick={handleForceSync} disabled={forceSyncing}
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
