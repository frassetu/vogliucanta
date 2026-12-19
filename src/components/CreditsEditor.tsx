'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Credit, CreditRole, CREDIT_ROLES } from '@/lib/credits'
import { normalize } from '@/lib/format'

interface Props {
  value: Credit[]
  onChange: (v: Credit[]) => void
  // Noms déjà connus (autocomplétion : évite « J.-P. Poletti » et « Jean-Paul Poletti » en double)
  known: { nom: string; count: number; roles?: CreditRole[] }[]
  className?: string
}

// Édition des fonti : une ligne par personne, trois boutons de rôle (aucun actif = rôle non précisé).
export default function CreditsEditor({ value, onChange, known, className = '' }: Props) {
  const [text, setText] = useState('')
  const q = normalize(text.trim())
  const taken = new Set(value.map(c => normalize(c.nom)))
  const suggestions = q ? known.filter(k => !taken.has(normalize(k.nom)) && normalize(k.nom).includes(q)).slice(0, 6) : []
  const exact = !!q && (taken.has(q) || known.some(k => normalize(k.nom) === q))

  const add = (nom: string) => {
    const n = nom.trim().replace(/\s+/g, ' ')
    if (!n || taken.has(normalize(n))) { setText(''); return }
    // Une personne déjà connue reprend son rôle habituel (ex. toujours producteur) ; une nouvelle démarre sans rôle
    const usual = known.find(k => normalize(k.nom) === normalize(n))
    onChange([...value, { nom: usual?.nom ?? n, roles: usual?.roles ?? [] }])
    setText('')
  }
  const toggle = (i: number, role: CreditRole) =>
    onChange(value.map((c, j) => (j === i ? { ...c, roles: c.roles.includes(role) ? c.roles.filter(r => r !== role) : [...c.roles, role] } : c)))
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i))

  return (
    <div className={`space-y-3 ${className}`}>
      <div>
        <input value={text} onChange={e => setText(e.target.value)} autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
          onKeyDown={e => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            add(known.find(k => normalize(k.nom) === q)?.nom ?? text)
          }}
          placeholder="Aghjunghja una persona…"
          className="w-full px-3 py-2 rounded-lg bg-card border border-border text-text text-base outline-none placeholder:text-muted focus:border-accent" />
        {(suggestions.length > 0 || (q && !exact)) && (
          <div className="mt-1 bg-card border border-border rounded-xl overflow-hidden">
            {suggestions.map(k => (
              <button key={k.nom} type="button" onMouseDown={e => e.preventDefault()} onClick={() => add(k.nom)}
                className="w-full text-left px-3 py-2.5 text-sm text-text hover:bg-border transition-colors">
                {k.nom} <span className="text-muted text-xs">· {k.count} {k.count > 1 ? 'canzoni' : 'canzona'}</span>
              </button>
            ))}
            {q && !exact && (
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => add(text)}
                className="w-full text-left px-3 py-2.5 text-sm text-accent border-t border-border first:border-t-0">
                + Crià « {text.trim()} »
              </button>
            )}
          </div>
        )}
      </div>
      {value.map((c, i) => (
        <div key={c.nom} className="rounded-xl bg-card border border-border p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-text text-sm font-medium truncate">{c.nom}</span>
            <button type="button" onClick={() => remove(i)} aria-label="Caccià" className="w-8 h-8 flex items-center justify-center text-muted flex-shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {CREDIT_ROLES.map(r => {
              const on = c.roles.includes(r.id)
              return (
                <button key={r.id} type="button" aria-pressed={on} onClick={() => toggle(i, r.id)}
                  className={`px-3 py-1.5 rounded-full border text-xs ${on ? '' : 'border-border text-text-muted'}`}
                  style={on ? { color: r.color, borderColor: `${r.color}66`, background: `${r.color}1F` } : undefined}>
                  {r.label}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
