'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, MessageSquarePlus, Loader, CheckCircle, Camera, Image as ImageIcon, Paperclip, FileText, X } from 'lucide-react'
import { Song } from '@/lib/supabase'
import { getAllSongs } from '@/lib/songs'
import { normalize } from '@/lib/format'

const emptyForm = { artiste: '', album: '', annee: '', numero: '', titre: '', paroles: '' }

type Status = 'idle' | 'sending' | 'sent' | 'error'

// ---- Pièces jointes (photos de paroles, PDF…) ----
// Limites : l'envoi passe par une requête de 4,5 Mo maximum, donc les photos sont réduites ici
// (1600 px, JPEG) avant l'envoi, et le total reste sous 3 Mo.
const MAX_FILES = 6
const MAX_TOTAL = 3 * 1024 * 1024
const MAX_OTHER = 2 * 1024 * 1024

interface Attachment { id: string; name: string; type: string; blob: Blob; size: number; preview?: string }

const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`)

// Réduit une photo : côté le plus long ≤ 1600 px, JPEG qualité 0,75 (une photo de téléphone passe de ~4 Mo à ~300 Ko).
async function compressImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as unknown as ImageBitmapOptions)
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.75))
  if (!blob) throw new Error('blob')
  return blob
}

const toBase64 = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(',')[1] || '')
    r.onerror = () => rej(r.error)
    r.readAsDataURL(b)
  })

const inputClass =
  'w-full px-4 py-3 rounded-xl bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors'

// Propositions qui s'affichent pendant la frappe : d'abord les noms qui
// COMMENCENT par ce qui est tapé, puis ceux qui le CONTIENNENT. Insensible
// aux accents, à la casse et aux apostrophes (comme la recherche de l'appli).
function suggest(list: string[], typed: string): string[] {
  const q = normalize(typed)
  if (!q) return []
  const starts: string[] = []
  const contains: string[] = []
  for (const item of list) {
    const n = normalize(item)
    if (n === q) continue // déjà tapé en entier : inutile de le reproposer
    if (n.startsWith(q)) starts.push(item)
    else if (n.includes(q)) contains.push(item)
  }
  return [...starts.sort(), ...contains.sort()].slice(0, 6)
}

export default function SuggestionForm() {
  const [open, setOpen] = useState(false)
  const [songs, setSongs] = useState<Song[]>([])
  const [form, setForm] = useState(emptyForm)
  const [honey, setHoney] = useState('') // piège à robots : un humain ne le voit pas
  const [showArtistSug, setShowArtistSug] = useState(false)
  const [showAlbumSug, setShowAlbumSug] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [fileMsg, setFileMsg] = useState('')
  const [processing, setProcessing] = useState(false)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<HTMLInputElement>(null)
  const totalSize = files.reduce((n, f) => n + f.size, 0)

  // Les chansons ne sont chargées qu'à la première ouverture du bloc
  // (elles sont de toute façon déjà en cache si un autre onglet les a lues).
  useEffect(() => {
    if (open && songs.length === 0) getAllSongs().then(setSongs)
  }, [open, songs.length])

  const artists = useMemo(
    () => Array.from(new Set(songs.map(s => s.artiste).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [songs]
  )

  const typedArtist = normalize(form.artiste)
  const artistExists = !!typedArtist && artists.some(a => normalize(a) === typedArtist)

  // Dischetti proposés : ceux de l'artistu s'il existe déjà, sinon tous.
  const albums = useMemo(() => {
    const relevant = artistExists ? songs.filter(s => normalize(s.artiste) === typedArtist) : songs
    return Array.from(new Set(relevant.map(s => s.album).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b))
  }, [songs, artistExists, typedArtist])

  const artistSug = showArtistSug ? suggest(artists, form.artiste) : []
  const albumSug = showAlbumSug ? suggest(albums, form.album) : []

  const update = (patch: Partial<typeof emptyForm>) => {
    setForm(f => ({ ...f, ...patch }))
    if (status === 'sent' || status === 'error') setStatus('idle')
  }

  const pickAlbum = (album: string) => {
    const matches = songs.filter(s => s.album === album)
    const distinctArtists = Array.from(new Set(matches.map(s => s.artiste)))
    const withYear = matches.find(s => s.annee)
    setForm(f => ({
      ...f,
      album,
      artiste: !f.artiste.trim() && distinctArtists.length === 1 ? distinctArtists[0] : f.artiste,
      annee: !f.annee && withYear?.annee ? String(withYear.annee) : f.annee,
    }))
    setShowAlbumSug(false)
  }

  // Ajoute les fichiers choisis (photos réduites, autres fichiers limités à 2 Mo)
  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return
    setProcessing(true)
    setFileMsg('')
    const problems: string[] = []
    const next: Attachment[] = []
    let total = totalSize
    let count = files.length
    for (const file of Array.from(list)) {
      if (count >= MAX_FILES) { problems.push(`Massimu ${MAX_FILES} ducumenti.`); break }
      let blob: Blob = file
      let name = file.name || 'ducumentu'
      let type = file.type
      if (file.type.startsWith('image/')) {
        try {
          blob = await compressImage(file)
          type = 'image/jpeg'
          name = `ritrattu-${count + 1}.jpg`
        } catch {
          // Format que le navigateur ne sait pas lire : on garde l'original s'il est assez léger
          if (file.size > MAX_OTHER) { problems.push(`${name} : ritrattu troppu pesu.`); continue }
        }
      } else if (file.size > MAX_OTHER) {
        problems.push(`${name} : ducumentu troppu pesu (2 Mo massimu).`)
        continue
      }
      if (total + blob.size > MAX_TOTAL) { problems.push(`${name} : troppu pesu in tuttu (3 Mo massimu).`); continue }
      total += blob.size
      count++
      next.push({
        id: `${Date.now()}-${count}-${Math.random().toString(36).slice(2, 7)}`,
        name, type, blob, size: blob.size,
        preview: type.startsWith('image/') ? URL.createObjectURL(blob) : undefined,
      })
    }
    if (next.length) setFiles(f => [...f, ...next])
    if (problems.length) setFileMsg(problems.join(' '))
    if (status === 'sent' || status === 'error') setStatus('idle')
    setProcessing(false)
  }

  const removeFile = (id: string) => {
    setFiles(f => {
      const gone = f.find(x => x.id === id)
      if (gone?.preview) URL.revokeObjectURL(gone.preview)
      return f.filter(x => x.id !== id)
    })
    setFileMsg('')
  }

  const canSend = !!form.artiste.trim() && !!form.titre.trim() && (!!form.paroles.trim() || files.length > 0) && status !== 'sending' && !processing

  const send = async () => {
    if (!canSend) return
    setStatus('sending')
    setErrorMsg('')
    try {
      const attachments = await Promise.all(files.map(async f => ({ name: f.name, type: f.type, data: await toBase64(f.blob) })))
      const res = await fetch('/api/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, attachments, website: honey }),
      })
      if (res.ok) {
        setStatus('sent')
        setForm(emptyForm)
        files.forEach(f => f.preview && URL.revokeObjectURL(f.preview))
        setFiles([])
        setFileMsg('')
      } else {
        const d = await res.json().catch(() => ({}))
        setErrorMsg(d.error || "Arrori : u missaghju ùn hè micca partutu. Ripruveti più tardi.")
        setStatus('error')
      }
    } catch {
      setErrorMsg('Arrori di cunnissioni. Ripruveti più tardi.')
      setStatus('error')
    }
  }

  return (
    <div className="rounded-2xl bg-card border border-border">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 p-4 text-left"
      >
        <MessageSquarePlus className="w-5 h-5 text-text-muted flex-shrink-0" />
        <p className="flex-1 font-display font-semibold text-text">Mandà qualchi paroddi</p>
        <ChevronDown className={`w-5 h-5 text-text-muted flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3">
          <p className="text-text-muted text-sm leading-relaxed">
            Ci mancanu i paroddi d'una canzona ? Mandetili quì, è i vidareti in l'appiicazioni dopu à a verificazioni.
          </p>

          {/* Artistu avec propositions au fil de la frappe */}
          <div className="relative">
            <label className="text-text-muted text-xs mb-1.5 block">Artistu *</label>
            <input
              type="text"
              value={form.artiste}
              maxLength={120}
              onChange={e => { update({ artiste: e.target.value }); setShowArtistSug(true) }}
              onFocus={() => setShowArtistSug(true)}
              onBlur={() => setTimeout(() => setShowArtistSug(false), 150)}
              placeholder="Nomi di l'artistu"
              className={inputClass}
            />
            {artistSug.length > 0 && (
              <div className="absolute z-20 w-full mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                {artistSug.map(a => (
                  <button
                    key={a}
                    type="button"
                    className="w-full text-left px-4 py-2.5 text-sm text-text hover:bg-border transition-colors"
                    onMouseDown={() => { update({ artiste: a }); setShowArtistSug(false) }}
                  >
                    {a}
                  </button>
                ))}
              </div>
            )}
            {artistExists && (
              <p className="text-xs mt-1.5 text-green-400">Artistu dighjà prisenti in l'appiicazioni</p>
            )}
          </div>

          <div className="flex gap-3">
            <div className="w-24 flex-shrink-0">
              <label className="text-text-muted text-xs mb-1.5 block">Annata</label>
              <input
                type="number"
                inputMode="numeric"
                value={form.annee}
                onChange={e => update({ annee: e.target.value })}
                placeholder="2024"
                className="w-full px-3 py-3 rounded-xl bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors"
              />
            </div>
            <div className="flex-1 relative">
              <label className="text-text-muted text-xs mb-1.5 block">Dischettu</label>
              <input
                type="text"
                value={form.album}
                maxLength={120}
                onChange={e => { update({ album: e.target.value }); setShowAlbumSug(true) }}
                onFocus={() => setShowAlbumSug(true)}
                onBlur={() => setTimeout(() => setShowAlbumSug(false), 150)}
                placeholder="Nomi di u dischettu"
                className={inputClass}
              />
              {albumSug.length > 0 && (
                <div className="absolute z-20 w-full mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                  {albumSug.map(a => (
                    <button
                      key={a}
                      type="button"
                      className="w-full text-left px-4 py-2.5 text-sm text-text hover:bg-border transition-colors"
                      onMouseDown={() => pickAlbum(a)}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-3">
            <div className="w-20 flex-shrink-0">
              <label className="text-text-muted text-xs mb-1.5 block">Nº</label>
              <input
                type="number"
                inputMode="numeric"
                value={form.numero}
                onChange={e => update({ numero: e.target.value })}
                placeholder="1"
                className="w-full px-3 py-3 rounded-xl bg-bg border border-border text-text text-sm outline-none placeholder:text-muted focus:border-accent transition-colors"
              />
            </div>
            <div className="flex-1">
              <label className="text-text-muted text-xs mb-1.5 block">Titulu *</label>
              <input
                type="text"
                value={form.titre}
                maxLength={150}
                onChange={e => update({ titre: e.target.value })}
                placeholder="Titulu di a canzona"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="text-text-muted text-xs mb-1.5 block">Paroddi {files.length === 0 ? '*' : ''}</label>
            <textarea
              value={form.paroles}
              maxLength={20000}
              onChange={e => update({ paroles: e.target.value })}
              placeholder="Mittiti i paroddi quì…"
              rows={8}
              className={`${inputClass} resize-none`}
            />
          </div>

          {/* Pièces jointes : photos des paroles, fichiers */}
          <div>
            <label className="text-text-muted text-xs mb-1.5 block">Ritratti o ducumenti (facultativu)</label>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => cameraRef.current?.click()} disabled={processing || files.length >= MAX_FILES}
                className="flex flex-col items-center gap-1.5 py-3 rounded-xl bg-bg border border-border text-text text-xs disabled:opacity-50">
                <Camera className="w-5 h-5 text-accent" />
                Piddà un ritrattu
              </button>
              <button type="button" onClick={() => galleryRef.current?.click()} disabled={processing || files.length >= MAX_FILES}
                className="flex flex-col items-center gap-1.5 py-3 rounded-xl bg-bg border border-border text-text text-xs disabled:opacity-50">
                <ImageIcon className="w-5 h-5 text-accent" />
                Scedda un ritrattu
              </button>
              <button type="button" onClick={() => filesRef.current?.click()} disabled={processing || files.length >= MAX_FILES}
                className="flex flex-col items-center gap-1.5 py-3 rounded-xl bg-bg border border-border text-text text-xs disabled:opacity-50">
                <Paperclip className="w-5 h-5 text-accent" />
                Scedda un ducumentu
              </button>
            </div>
            {/* Une photo à la fois avec l'appareil ; plusieurs d'un coup depuis la photothèque ou les fichiers */}
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden"
              onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            <input ref={filesRef} type="file" multiple className="hidden"
              accept="image/*,.pdf,.txt,.doc,.docx,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={e => { addFiles(e.target.files); e.target.value = '' }} />

            {processing && (
              <p className="text-text-muted text-xs mt-2 flex items-center gap-2"><Loader className="w-3.5 h-3.5 animate-spin" />Preparazione…</p>
            )}
            {files.length > 0 && (
              <>
                <div className="mt-2 space-y-2">
                  {files.map(f => (
                    <div key={f.id} className="flex items-center gap-3 p-2 rounded-xl bg-bg border border-border">
                      {f.preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={f.preview} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-card flex items-center justify-center flex-shrink-0"><FileText className="w-5 h-5 text-text-muted" /></div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-text text-sm truncate">{f.name}</p>
                        <p className="text-muted text-xs">{fmtSize(f.size)}</p>
                      </div>
                      <button type="button" onClick={() => removeFile(f.id)} aria-label="Caccià" className="p-2 flex-shrink-0">
                        <X className="w-4 h-4 text-text-muted" />
                      </button>
                    </div>
                  ))}
                </div>
                <p className="text-muted text-xs mt-1.5">{files.length}/{MAX_FILES} · {fmtSize(totalSize)} nantu à 3 Mo</p>
              </>
            )}
            {fileMsg && <p className="text-red-400 text-xs mt-2">{fileMsg}</p>}
          </div>

          {/* Piège à robots : champ invisible pour un humain */}
          <input
            type="text"
            name="website"
            value={honey}
            onChange={e => setHoney(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute -left-[9999px] w-px h-px opacity-0"
          />

          {status === 'error' && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30">
              <p className="text-red-400 text-sm">{errorMsg}</p>
            </div>
          )}
          {status === 'sent' && (
            <div className="p-3 rounded-xl bg-green-500/10 border border-green-500/30 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-green-400 flex-shrink-0" />
              <p className="text-green-400 text-sm">Grazia ! I paroddi sò stati mandati.</p>
            </div>
          )}

          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            className="w-full py-3.5 rounded-xl accent-gradient text-white font-display font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {status === 'sending' && <Loader className="w-4 h-4 animate-spin" />}
            Mandà
          </button>
        </div>
      )}
    </div>
  )
}