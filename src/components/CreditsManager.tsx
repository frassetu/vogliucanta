'use client'

import { useMemo, useState } from 'react'
import { Search, Loader } from 'lucide-react'
import { Song } from '@/lib/supabase'
import { knownCreditNames } from '@/lib/credits'
import { normalize } from '@/lib/format'

// Gestion des fonti : corriger un nom (ou le retirer) sur TOUTES les chansons en une fois.
export default function CreditsManager({ songs, onChanged }: { songs: Song[]; onChanged: () => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const names = useMemo(() => knownCreditNames(songs), [songs])
  const nq = normalize(q.trim())
  const shown = names.filter(n => !nq || normalize(n.nom).includes(nq))
  const target = normalize(newName.trim())
  const mergeWith = open && target && target !== normalize(open) ? names.find(n => normalize(n.nom) === target) : undefined

  const call = async (body: Record<string, unknown>) => {
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setMsg(d.error || 'Sbagliu'); return }
      setMsg(`${d.changed} ${d.changed > 1 ? 'canzoni cambiate' : 'canzona cambiata'}`)
      setOpen(null)
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-card border border-border mb-3">
        <Search className="w-4 h-4 text-muted flex-shrink-0" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ricircà una persona…"
          className="flex-1 bg-transparent text-text text-base outline-none placeholder:text-muted" />
      </div>
      {msg && <p className="text-accent text-sm mb-3 px-1">{msg}</p>}
      {names.length === 0 && <p className="text-center text-muted py-10 text-sm">Nisuna fonte ancu.</p>}
      <div className="space-y-2">
        {shown.map(n => (
          <div key={n.nom} className="rounded-xl bg-card border border-border">
            <button onClick={() => { setOpen(open === n.nom ? null : n.nom); setNewName(n.nom); setMsg('') }}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left">
              <span className="text-text text-sm font-medium truncate">{n.nom}</span>
              <span className="text-muted text-xs flex-shrink-0">{n.count} {n.count > 1 ? 'canzoni' : 'canzona'}</span>
            </button>
            {open === n.nom && (
              <div className="px-4 pb-4 space-y-2">
                <input value={newName} onChange={e => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-bg border border-border text-text text-base outline-none focus:border-accent" />
                {mergeWith && <p className="text-orange-400 text-xs">Fusione cù « {mergeWith.nom} »</p>}
                <div className="flex gap-2">
                  <button onClick={() => call({ action: 'renameCredit', from: n.nom, to: newName })}
                    disabled={busy || !newName.trim() || newName.trim() === n.nom}
                    className="flex-1 py-2.5 rounded-lg accent-gradient text-white text-sm font-medium disabled:opacity-40 flex items-center justify-center gap-2">
                    {busy && <Loader className="w-4 h-4 animate-spin" />}
                    Rinumà
                  </button>
                  <button onClick={() => { if (confirm(`Caccià « ${n.nom} » da tutte e canzoni ?`)) call({ action: 'removeCredit', from: n.nom }) }}
                    disabled={busy}
                    className="px-4 py-2.5 rounded-lg bg-red-500/10 text-red-400 text-sm font-medium disabled:opacity-40">
                    Caccià da partuttu
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
