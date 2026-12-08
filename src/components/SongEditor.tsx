'use client'

import { useMemo, useState } from 'react'
import { Loader } from 'lucide-react'
import SongFlags from './SongFlags'
import { normalize } from '@/lib/format'

export interface EditorForm {
  artiste: string
  titre: string
  album: string
  annee: string
  numero: string
  paroles: string
  instrumentale: boolean
  verifiee: boolean
}

interface Props {
  form: EditorForm
  onChange: (patch: Partial<EditorForm>) => void
  onCancel: () => void
  onSave: () => void
  saving: boolean
  error?: string
  // Catalogue (toujours à jour) servant aux suggestions d'artistes et de dischettu
  catalog?: { artiste: string; album: string | null; annee: number | null }[]
}

// Éditeur de chanson en plein écran, partagé par la page des paroles (crayon) et l'onglet Canzoni :
// barre d'actions toujours visible, champs compacts, la zone des paroles occupe tout l'espace restant.
export default function SongEditor({ form, onChange, onCancel, onSave, saving, error, catalog = [] }: Props) {
  const [focus, setFocus] = useState<'artiste' | 'album' | null>(null)
  const closeSoon = () => setTimeout(() => setFocus(null), 150)

  const artistNames = useMemo(() => Array.from(new Set(catalog.map(c => c.artiste))).sort((a, b) => a.localeCompare(b)), [catalog])

  const artistSug = useMemo(() => {
    const q = normalize(form.artiste.trim())
    if (!q) return []
    return artistNames.filter(a => normalize(a).startsWith(q) && a !== form.artiste).slice(0, 8)
  }, [artistNames, form.artiste])

  const albumSug = useMemo(() => {
    const qa = normalize(form.artiste.trim())
    const q = normalize(form.album.trim())
    const rows = qa ? catalog.filter(c => normalize(c.artiste) === qa || normalize(c.artiste).includes(qa)) : catalog
    // Si l'artiste est connu, on propose ses albums dès le focus (même champ vide) ; sinon il faut taper au moins une lettre.
    if (!q && !qa) return []
    const names = Array.from(new Set(rows.map(c => c.album).filter(Boolean))) as string[]
    return names.filter(a => normalize(a).startsWith(q) && a !== form.album).sort((a, b) => a.localeCompare(b)).slice(0, 8)
  }, [catalog, form.artiste, form.album])

  const pickAlbum = (album: string) => {
    const matches = catalog.filter(c => c.album === album)
    const artists = Array.from(new Set(matches.map(c => c.artiste)))
    const patch: Partial<EditorForm> = { album }
    if (artists.length === 1) {
      patch.artiste = artists[0]
      const withYear = matches.find(c => c.annee)
      if (withYear?.annee) patch.annee = String(withYear.annee)
    }
    onChange(patch)
    setFocus(null)
  }

  const input = 'w-full px-3 py-2 rounded-lg bg-card border border-border text-text text-base outline-none placeholder:text-muted focus:border-accent'
  return (
    <div className="fixed inset-0 bg-bg z-[70] flex flex-col">
      <div className="w-full max-w-lg mx-auto flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-border flex-shrink-0">
          <button onClick={onCancel} className="text-muted text-sm py-1">Annullà</button>
          <h3 className="font-display font-bold text-text text-sm">Scambià</h3>
          <button
            disabled={!form.artiste.trim() || !form.titre.trim() || saving}
            onClick={onSave}
            className="px-4 py-1.5 rounded-lg accent-gradient text-white font-display font-semibold text-sm disabled:opacity-40 flex items-center gap-2">
            {saving && <Loader className="w-4 h-4 animate-spin" />}
            Arrigistrà
          </button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col gap-2 px-4 py-3">
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 relative">
              <label className="text-text-muted text-[11px] mb-0.5 block">Artistu *</label>
              <input value={form.artiste} onChange={e => { onChange({ artiste: e.target.value }); setFocus('artiste') }}
                onFocus={() => setFocus('artiste')} onBlur={closeSoon}
                placeholder="Artistu" className={input} />
              {focus === 'artiste' && artistSug.length > 0 && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                  {artistSug.map(a => (
                    <button key={a} className="w-full text-left px-3 py-2.5 text-sm text-text hover:bg-border transition-colors truncate"
                      onPointerDown={(e) => { e.preventDefault(); onChange({ artiste: a }); setFocus(null) }}>{a}</button>
                  ))}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <label className="text-text-muted text-[11px] mb-0.5 block">Titulu *</label>
              <input value={form.titre} onChange={e => onChange({ titre: e.target.value })} placeholder="Titulu" className={input} />
            </div>
          </div>
          <div className="grid grid-cols-[1fr_5rem_3.5rem] gap-2">
            <div className="min-w-0 relative">
              <label className="text-text-muted text-[11px] mb-0.5 block">Dischettu</label>
              <input value={form.album} onChange={e => { onChange({ album: e.target.value }); setFocus('album') }}
                onFocus={() => setFocus('album')} onBlur={closeSoon}
                placeholder="Dischettu" className={input} />
              {focus === 'album' && albumSug.length > 0 && (
                <div className="absolute z-30 left-0 w-[calc(100vw-2rem)] max-w-[calc(32rem-2rem)] mt-1 bg-card border border-border rounded-xl overflow-hidden shadow-lg">
                  {albumSug.map(a => (
                    <button key={a} className="w-full text-left px-3 py-2.5 text-sm text-text hover:bg-border transition-colors truncate"
                      onPointerDown={(e) => { e.preventDefault(); pickAlbum(a) }}>{a}</button>
                  ))}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <label className="text-text-muted text-[11px] mb-0.5 block">Annata</label>
              <input value={form.annee} inputMode="numeric" onChange={e => onChange({ annee: e.target.value })} placeholder="2024" className={`${input} !px-2`} />
            </div>
            <div className="min-w-0">
              <label className="text-text-muted text-[11px] mb-0.5 block">Nº</label>
              <input value={form.numero} inputMode="numeric" onChange={e => onChange({ numero: e.target.value })} placeholder="1" className={`${input} !px-2`} />
            </div>
          </div>
          <SongFlags
            instrumentale={form.instrumentale}
            verifiee={form.verifiee}
            onChange={(v) => onChange(v)}
          />
          {!form.instrumentale && (
            <textarea
              value={form.paroles}
              onChange={e => onChange({ paroles: e.target.value })}
              placeholder="Paroddi"
              className="flex-1 min-h-[40vh] w-full px-3 py-2 rounded-lg bg-card border border-border text-text text-base leading-relaxed outline-none placeholder:text-muted focus:border-accent resize-none"
            />
          )}
        </div>
      </div>
    </div>
  )
}
