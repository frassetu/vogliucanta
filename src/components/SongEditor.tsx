'use client'

import { handlePasteClean } from '@/lib/pasteClean'
import LyricsToolbar from './LyricsToolbar'
import { useEffect, useMemo, useState, useRef } from 'react'
import { Loader } from 'lucide-react'
import SongFlags from './SongFlags'
import { normalize } from '@/lib/format'
import CreditsEditor from './CreditsEditor'
import { Credit, knownCreditNames } from '@/lib/credits'

export interface EditorForm {
  artiste: string
  titre: string
  album: string
  annee: string
  numero: string
  paroles: string
  traduction: string
  instrumentale: boolean
  verifiee: boolean
  credits: Credit[]
}

interface Props {
  form: EditorForm
  onChange: (patch: Partial<EditorForm>) => void
  onCancel: () => void
  onSave: () => void
  saving: boolean
  error?: string
  // Catalogue (toujours à jour) servant aux suggestions d'artistes et de dischettu
  catalog?: { artiste: string; album: string | null; annee: number | null; credits?: Credit[] | null }[]
}

// Éditeur de chanson en plein écran, partagé par la page des paroles (crayon) et l'onglet Canzoni :
// barre d'actions toujours visible, champs compacts, la zone des paroles occupe tout l'espace restant.
export default function SongEditor({ form, onChange, onCancel, onSave, saving, error, catalog = [] }: Props) {
  const [focus, setFocus] = useState<'artiste' | 'album' | null>(null)
  // true pendant la saisie des paroles : on replie les champs pour laisser toute la place au texte
  const [writing, setWriting] = useState(false)
  // Onglet affiché sous les champs : paroles ou traduction (même structure de lignes que les paroles)
  const [tab, setTab] = useState<'paroles' | 'traduction' | 'fonti'>('paroles')
  const countLines = (t: string) => (t.trim() ? t.trim().split('\n').length : 0)
  const nbParoles = countLines(form.paroles)
  const nbTrad = countLines(form.traduction)
  // Zone réellement visible (au-dessus du clavier). Sur iPhone, le clavier ne réduit pas la page :
  // on cale donc l'éditeur sur le « visual viewport » pour que le texte ne passe jamais derrière.
  const [vp, setVp] = useState<{ h: number; top: number } | null>(null)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden' // la page derrière ne défile pas
    const vv = window.visualViewport
    const update = () => { if (vv) setVp({ h: vv.height, top: vv.offsetTop }) }
    update()
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    return () => {
      document.body.style.overflow = prev
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
    }
  }, [])

  const taRef = useRef<HTMLTextAreaElement>(null)
  const pasteBusy = useRef(false) // vrai pendant que iPhone demande l'autorisation de coller
  const knownNames = useMemo(() => knownCreditNames(catalog), [catalog])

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
    <div
      className="fixed inset-x-0 top-0 bottom-0 bg-bg z-[70] flex flex-col"
      // Les glissements ne doivent pas remonter à la page des paroles (qui change de chanson)
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      style={vp ? { top: vp.top, height: vp.h, bottom: 'auto' } : undefined}>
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
          {writing && !form.instrumentale && (
            <button
              onClick={() => { setWriting(false); (document.activeElement as HTMLElement | null)?.blur() }}
              className="w-full text-left px-3 py-2 rounded-lg bg-card border border-border text-sm flex items-center justify-between gap-3">
              <span className="truncate text-text">{form.titre || 'Senza titulu'}<span className="text-muted"> · {form.artiste || 'Senza artistu'}</span></span>
              <span className="text-accent text-xs flex-shrink-0">Scambià i campi</span>
            </button>
          )}
          <div className={writing && !form.instrumentale ? 'hidden' : 'grid grid-cols-2 gap-2'}>
            <div className="min-w-0 relative">
              <label className="text-text-muted text-[11px] mb-0.5 block">Artistu *</label>
              <input value={form.artiste} onChange={e => { onChange({ artiste: e.target.value }); setFocus('artiste') }}
                onFocus={() => setFocus('artiste')} onBlur={closeSoon}
                // Pas de barre de prédictions iOS : elle masquait/gênait les suggestions d'artistes
                autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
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
          <div className={writing && !form.instrumentale ? 'hidden' : 'grid grid-cols-[1fr_5rem_3.5rem] gap-2'}>
            <div className="min-w-0 relative">
              <label className="text-text-muted text-[11px] mb-0.5 block">Dischettu</label>
              <input value={form.album} onChange={e => { onChange({ album: e.target.value }); setFocus('album') }}
                onFocus={() => setFocus('album')} onBlur={closeSoon}
                autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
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
          {(() => {
            // Une instrumentale n'a ni paroles ni traduction, mais peut avoir des fonti (compositeur…)
            const cur = form.instrumentale ? 'fonti' : tab
            const tabs = form.instrumentale ? (['fonti'] as const) : (['paroles', 'traduction', 'fonti'] as const)
            return (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg bg-card border border-border p-0.5 min-w-0">
                    {tabs.map(t => (
                      <button key={t} type="button"
                        // Le clic ne retire pas le focus du champ de texte : rien ne se déplie ni ne bouge, un seul appui suffit
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => setTab(t)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${cur === t ? 'bg-accent text-white' : 'text-text-muted'}`}>
                        {t === 'paroles' ? 'Paroddi' : t === 'traduction' ? 'Traduzzioni' : `Fonti${form.credits.length ? ` · ${form.credits.length}` : ''}`}
                      </button>
                    ))}
                  </div>
                  <SongFlags compact instrumentale={form.instrumentale} verifiee={form.verifiee} onChange={(v) => onChange(v)} />
                </div>
                {cur !== 'fonti' && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <LyricsToolbar key={cur} textareaRef={taRef} formatting={cur === 'paroles'} busyRef={pasteBusy}
                      value={cur === 'paroles' ? form.paroles : form.traduction}
                      onChange={v => onChange(cur === 'paroles' ? { paroles: v } : { traduction: v })} />
                    {(nbTrad > 0 || cur === 'traduction') && (
                      // Uniquement les deux nombres de lignes, toujours au même endroit : paroles en orange, traduction en bleu
                      <span className="ml-auto flex-shrink-0 whitespace-nowrap tabular-nums text-xs font-semibold"
                        aria-label={`${nbParoles} linii di paroddi, ${nbTrad} linii di traduzzioni`}>
                        <span className="text-accent">{nbParoles}</span>
                        <span className="text-text-muted font-normal"> · </span>
                        <span style={{ color: '#1d9bf0' }}>{nbTrad}</span>
                      </span>
                    )}
                  </div>
                )}
                {cur === 'fonti' ? (
                  <CreditsEditor value={form.credits} onChange={credits => onChange({ credits })} known={knownNames} className="flex-1 min-h-0 overflow-y-auto pb-6" />
                ) : (
                  <textarea
                    ref={taRef}
                    // Paroles en corse : pas de correction automatique ni de soulignement orthographique
                    autoCorrect={cur === 'paroles' ? 'off' : undefined}
                    spellCheck={cur === 'paroles' ? false : undefined}
                    value={cur === 'paroles' ? form.paroles : form.traduction}
                    onChange={e => onChange(cur === 'paroles' ? { paroles: e.target.value } : { traduction: e.target.value })}
                    onFocus={() => setWriting(true)}
                    onBlur={() => { if (!pasteBusy.current) setWriting(false) }}
                    onPaste={handlePasteClean}
                    placeholder={cur === 'paroles' ? 'Paroddi' : (form.paroles.trim() ? 'Mittiti a traduzzioni quì…' : 'Mittiti i paroddi prima')}
                    className="flex-1 min-h-[6rem] w-full px-3 pt-2 pb-10 rounded-lg bg-card border border-border text-text text-base leading-relaxed outline-none placeholder:text-muted focus:border-accent resize-none overflow-y-auto overscroll-contain"
                  />
                )}
              </>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
