import { NextRequest, NextResponse } from 'next/server'
import { waitUntil } from '@vercel/functions'
import { supabaseAdmin as supabase } from '@/lib/supabaseAdmin'
import { importRows } from '@/lib/importChansons'
import { checkAuth } from '@/lib/adminAuth'
import { pushUpsertToSheet, pushDeleteToSheet } from '@/lib/pushToSheet'
import { cleanCredits, renameCredit, Credit } from '@/lib/credits'

// La synchro avec le Google Sheet peut durer plus de 10 secondes par paquet : on autorise 60 s.
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!checkAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { searchParams } = new URL(req.url)
  const action = searchParams.get('action')

  if (action === 'stats') {
    const { count: total } = await supabase.from('chansons').select('*', { count: 'exact', head: true })
    const { count: withLyrics } = await supabase.from('chansons').select('*', { count: 'exact', head: true }).not('paroles', 'is', null).neq('paroles', '')
    // Supabase renvoie au maximum 1000 lignes par requête : on lit donc par
    // tranches de 1000, sinon le nombre d'artistes est sous-estimé dès qu'il
    // y a plus de 1000 chansons avec paroles.
    let artistRows: any[] = []
    let from = 0
    while (true) {
      const { data } = await supabase
        .from('chansons')
        .select('artiste')
        .not('paroles', 'is', null)
        .neq('paroles', '')
        .order('id', { ascending: true })
        .range(from, from + 999)
      if (!data || data.length === 0) break
      artistRows = artistRows.concat(data)
      if (data.length < 1000) break
      from += 1000
    }
    const artists = new Set(artistRows.map((r: any) => r.artiste)).size
    const { count: verified } = await supabase.from('chansons').select('*', { count: 'exact', head: true }).eq('verifiee', true)
    const { count: instrumental } = await supabase.from('chansons').select('*', { count: 'exact', head: true }).eq('instrumentale', true)
    const { count: translated } = await supabase.from('chansons').select('*', { count: 'exact', head: true }).not('traduction', 'is', null).neq('traduction', '')
    const { count: credited } = await supabase.from('chansons').select('*', { count: 'exact', head: true }).not('credits', 'is', null)
    return NextResponse.json({ credited: credited || 0, translated: translated || 0, total, withLyrics, artists, verified: verified || 0, instrumental: instrumental || 0 })
  }

  // Date de dernière vérification de la discographie de chaque artiste (table « artistes_suivi »)
  // Historique : chansons supprimées ou dont les paroles ont été modifiées (table « chansons_historique »)
  if (action === 'history') {
    const { data, error } = await supabase.from('chansons_historique')
      .select('hid,operation,change_le,ancien').order('change_le', { ascending: false }).limit(500)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data || [])
  }

  if (action === 'artist-checks') {
    const { data, error } = await supabase.from('artistes_suivi').select('artiste,verifie_le')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data || [])
  }

  if (action === 'missing-lyrics') {
    const { data } = await supabase.from('chansons').select('id,artiste,album,titre,numero,annee,paroles').or('paroles.is.null,paroles.eq.').eq('instrumentale', false)
    if (!data) return NextResponse.json([])
    // Année de chaque album (prise sur n'importe quelle chanson de l'album, avec ou sans paroles), comme dans l'onglet Artisti.
    const albumYear = new Map<string, number>()
    let from = 0
    while (true) {
      const { data: rows } = await supabase.from('chansons').select('artiste,album,annee')
        .not('annee', 'is', null).not('album', 'is', null).range(from, from + 999)
      if (!rows || rows.length === 0) break
      for (const r of rows as any[]) {
        const key = `${r.artiste}||${r.album}`
        const prev = albumYear.get(key)
        if (prev === undefined || r.annee < prev) albumYear.set(key, r.annee)
      }
      if (rows.length < 1000) break
      from += 1000
    }
    return NextResponse.json(data.map((s: any) => ({ ...s, album_annee: s.album ? (albumYear.get(`${s.artiste}||${s.album}`) ?? null) : null })))
  }

  if (action === 'export') {
    let all: any[] = []
    let from = 0
    while (true) {
      const { data } = await supabase.from('chansons').select('*').order('id', { ascending: true }).range(from, from + 999)
      if (!data || data.length === 0) break
      all = [...all, ...data]
      if (data.length < 1000) break
      from += 1000
    }
    return NextResponse.json(all)
  }

  if (action === 'force-sync-sheet') {
    const url = process.env.SHEET_PUSH_URL
    const secret = process.env.SHEET_PUSH_SECRET
    if (!url || !secret) return NextResponse.json({ error: 'SHEET_PUSH_URL/SHEET_PUSH_SECRET non configurées' }, { status: 500 })

    const offset = parseInt(searchParams.get('offset') || '0')
    const limit = 200
    // Tri explicite obligatoire : sans lui, l'ordre des lignes entre deux
    // appels séparés (un par paquet) n'est pas garanti stable côté
    // PostgREST, et une chanson peut se retrouver entre deux paquets et
    // n'être envoyée dans aucun des deux.
    const { data, count } = await supabase.from('chansons').select('*', { count: 'exact' }).order('id', { ascending: true }).range(offset, offset + limit - 1)
    if (!data) return NextResponse.json({ error: 'Lecture Supabase impossible' }, { status: 500 })

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulkUpsert', secret, rows: data }),
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok || result.error) {
      return NextResponse.json({ error: result.error || `Erreur du script (${res.status})` }, { status: 500 })
    }

    const nextOffset = offset + data.length
    const hasMore = count !== null && nextOffset < count
    return NextResponse.json({ ok: true, processed: data.length, total: count, nextOffset, hasMore })
  }

  if (action === 'prune-orphans-sheet') {
    const url = process.env.SHEET_PUSH_URL
    const secret = process.env.SHEET_PUSH_SECRET
    if (!url || !secret) return NextResponse.json({ error: 'SHEET_PUSH_URL/SHEET_PUSH_SECRET non configurées' }, { status: 500 })

    // Pagination obligatoire : Supabase plafonne à 1000 lignes par requête
    // par défaut. Sans ça, seuls les 1000 premiers id étaient considérés
    // "valides" et tout le reste finissait supprimé du Sheet par erreur.
    let validIds: number[] = []
    let from = 0
    while (true) {
      const { data } = await supabase.from('chansons').select('id').order('id', { ascending: true }).range(from, from + 999)
      if (!data || data.length === 0) break
      validIds = [...validIds, ...data.map((r: any) => r.id)]
      if (data.length < 1000) break
      from += 1000
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'pruneOrphans', secret, validIds }),
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok || result.error) {
      return NextResponse.json({ error: result.error || `Erreur du script (${res.status})` }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }

  const id = searchParams.get('id')
  if (id) {
    const { data } = await supabase.from('chansons').select('*').eq('id', id).single()
    return NextResponse.json(data)
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

export async function POST(req: NextRequest) {
  if (!checkAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const contentType = req.headers.get('content-type') || ''

  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData()
    const file = formData.get('file') as File
    if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })
    const XLSX = await import('xlsx')
    const buffer = await file.arrayBuffer()
    const wb = XLSX.read(buffer, { type: 'array' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' })
    try {
      const result = await importRows(rows)
      return NextResponse.json(result)
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 500 })
    }
  }

  const body = await req.json()
  const { action, id, ...fields } = body

  // Ripristinà : remet une chanson supprimée, ou l'ancienne version d'une chanson modifiée
  if (action === 'restore') {
    const hid = Number(fields.hid)
    if (!hid) return NextResponse.json({ error: 'Historique manquant' }, { status: 400 })
    const { data: h, error: e1 } = await supabase.from('chansons_historique').select('operation,ancien').eq('hid', hid).single()
    if (e1 || !h) return NextResponse.json({ error: 'Entrée introuvable' }, { status: 404 })
    const a: any = h.ancien || {}

    if (h.operation === 'DELETE') {
      const row: any = {}
      for (const k of ['artiste', 'album', 'titre', 'annee', 'numero', 'paroles', 'traduction', 'instrumentale', 'verifiee', 'paroles_updated_at', 'view_count']) {
        if (a[k] !== undefined) row[k] = a[k]
      }
      // D'abord avec l'ancien numéro (les anciens liens refonctionnent), sinon avec un nouveau numéro
      let res: any = await supabase.from('chansons').insert({ id: a.id, ...row }).select().single()
      if (res.error) res = await supabase.from('chansons').insert(row).select().single()
      if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 })
      waitUntil(pushUpsertToSheet(res.data as any))
      return NextResponse.json({ ok: true, id: res.data.id })
    }

    // Modification : on remet l'ancienne version sur la chanson qui existe encore
    const patch = { artiste: a.artiste, album: a.album ?? '', titre: a.titre, paroles: a.paroles ?? null, traduction: a.traduction ?? null }
    const res: any = await supabase.from('chansons').update(patch).eq('id', a.id).select()
    if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 })
    if (!res.data || res.data.length === 0) return NextResponse.json({ error: "Cette chanson n'existe plus." }, { status: 404 })
    waitUntil(pushUpsertToSheet(res.data[0] as any))
    return NextResponse.json({ ok: true, id: a.id })
  }

  if (action === 'artist-check') {
    const artiste = String(fields.artiste || '').trim()
    if (!artiste) return NextResponse.json({ error: 'Artiste manquant' }, { status: 400 })
    if (!fields.date) {
      const { error } = await supabase.from('artistes_suivi').delete().eq('artiste', artiste)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true })
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fields.date))) return NextResponse.json({ error: 'Date invalide' }, { status: 400 })
    const { error } = await supabase.from('artistes_suivi')
      .upsert({ artiste, verifie_le: fields.date, updated_at: new Date().toISOString() }, { onConflict: 'artiste' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'upsert') {
    const hasLyrics = !!(fields.paroles && String(fields.paroles).trim())
    // « Récents » = paroles AJOUTÉES. La date n'est posée que si la chanson n'avait pas de paroles
    // avant ; modifier des paroles déjà présentes ne touche pas à la date.
    // Une chanson = artiste + titre + album + NUMÉRO : deux « Ave Maria » dans le même album sont possibles
    // si elles ont un numéro de piste différent.
    const album = fields.album ?? ''
    const wantedNum = fields.numero === null || fields.numero === undefined || fields.numero === '' ? null : Number(fields.numero)
    const { data: sameTitle, error: findError } = await supabase
      .from('chansons').select('id,paroles,numero')
      .eq('artiste', fields.artiste).eq('titre', fields.titre).eq('album', album)
    if (findError) return NextResponse.json({ error: findError.message }, { status: 500 })
    const rows = sameTitle ?? []
    let existing: { id: number; paroles: string | null; numero: number | null } | null = null
    if (wantedNum !== null) {
      // Même numéro = même chanson ; à défaut, l'unique chanson de ce titre qui n'a pas encore de numéro
      const noNum = rows.filter(r => r.numero === null || r.numero === undefined)
      existing = rows.find(r => r.numero === wantedNum) ?? (noNum.length === 1 ? noNum[0] : null)
    } else if (rows.length === 1) {
      existing = rows[0]
    } else if (rows.length > 1) {
      return NextResponse.json({ error: 'Plusieurs chansons portent ce titre dans cet album : précise le numéro.' }, { status: 400 })
    }
    const hadLyrics = !!(existing?.paroles && String(existing.paroles).trim())
    const insertFields: any = { ...fields }
    // Fonti : nettoyées ; une chanson déjà présente garde les siennes si on n'en envoie aucune
    if ('credits' in insertFields) {
      const c = cleanCredits(insertFields.credits)
      if (c.length) insertFields.credits = c
      else delete insertFields.credits
    }
    // Chanson déjà présente : un champ laissé vide dans « Ajouter » ne doit rien effacer.
    if (existing) {
      for (const k of ['paroles', 'traduction', 'annee', 'numero', 'instrumentale', 'verifiee']) {
        const v = insertFields[k]
        if (v === null || v === undefined || v === false || v === '') delete insertFields[k]
      }
    }
    if (!hasLyrics) { if (!existing) insertFields.paroles_updated_at = null }
    else if (!hadLyrics) insertFields.paroles_updated_at = new Date().toISOString()
    const doUpsert = (f: any) => existing
      ? supabase.from('chansons').update(f).eq('id', existing.id).select().single()
      : supabase.from('chansons').insert(f).select().single()
    let { data, error } = await doUpsert(insertFields)
    // Colonne « credits » pas encore créée dans Supabase : on enregistre quand même le reste
    if (error && 'credits' in insertFields && /credits/i.test(error.message)) {
      const { credits: _ignored, ...rest } = insertFields
      ;({ data, error } = await doUpsert(rest))
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (data) waitUntil(pushUpsertToSheet(data as any))
    return NextResponse.json({ ok: true })
  }

  // Corriger ou retirer le nom d'une personne (fonti) sur TOUTES les chansons
  if (action === 'renameCredit' || action === 'removeCredit') {
    const from = String(fields.from || '').trim()
    const to = action === 'renameCredit' ? String(fields.to || '').trim().replace(/\s+/g, ' ') : null
    if (!from || (action === 'renameCredit' && !to)) return NextResponse.json({ error: 'Nom manquant' }, { status: 400 })
    const todo: { id: number; credits: Credit[] }[] = []
    let start = 0
    while (true) {
      const { data, error } = await supabase.from('chansons').select('id, credits').not('credits', 'is', null).order('id').range(start, start + 999)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      if (!data || data.length === 0) break
      for (const s of data as { id: number; credits: unknown }[]) {
        const r = renameCredit(s.credits, from, to)
        if (r.changed) todo.push({ id: s.id, credits: r.credits })
      }
      if (data.length < 1000) break
      start += 1000
    }
    for (let i = 0; i < todo.length; i += 20) {
      const res = await Promise.all(todo.slice(i, i + 20).map(t => supabase.from('chansons').update({ credits: t.credits.length ? t.credits : null }).eq('id', t.id)))
      const bad = res.find(x => x.error)
      if (bad?.error) return NextResponse.json({ error: bad.error.message }, { status: 500 })
    }
    return NextResponse.json({ ok: true, changed: todo.length })
  }

  if (action === 'pin') {
    // Plusieurs chansons peuvent être épinglées en même temps
    const pinned = fields.pinned !== false
    const { error } = await supabase.from('chansons').update({ epinglee: pinned }).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'update') {
    // paroles_updated_at = date d'AJOUT des paroles (c'est elle qui alimente « Récents »).
    // Elle est posée quand une chanson sans paroles en reçoit, effacée si on les supprime,
    // et laissée intacte quand on corrige des paroles déjà présentes.
    const { data: existing } = await supabase.from('chansons').select('paroles').eq('id', id).single()
    const before = (existing?.paroles || '').trim()
    const after = (fields.paroles || '').trim()
    const updateFields: any = { ...fields }
    if ('credits' in updateFields) {
      const c = cleanCredits(updateFields.credits)
      updateFields.credits = c.length ? c : null
    }
    if (!before && after) updateFields.paroles_updated_at = new Date().toISOString()
    else if (before && !after) updateFields.paroles_updated_at = null
    let { error } = await supabase.from('chansons').update(updateFields).eq('id', id)
    // Colonne « credits » pas encore créée dans Supabase : on enregistre quand même le reste
    if (error && 'credits' in updateFields && /credits/i.test(error.message)) {
      delete updateFields.credits
      ;({ error } = await supabase.from('chansons').update(updateFields).eq('id', id))
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    waitUntil(pushUpsertToSheet({ id, ...updateFields } as any))
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

export async function DELETE(req: NextRequest) {
  if (!checkAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'No id' }, { status: 400 })

  // Garde-fou : pas plus de 150 suppressions par heure (protège contre une session piratée ou une erreur de manipulation).
  // Sans effet si la table d'historique n'existe pas encore.
  const since = new Date(Date.now() - 3600 * 1000).toISOString()
  const { count: recent } = await supabase.from('chansons_historique')
    .select('*', { count: 'exact', head: true }).eq('operation', 'DELETE').gte('change_le', since)
  if ((recent || 0) >= 150) {
    return NextResponse.json({ error: 'Troppu suppressioni in una ora (150 massimu). Aspettate un pocu.' }, { status: 429 })
  }

  const { error } = await supabase.from('chansons').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  waitUntil(pushDeleteToSheet(id))
  return NextResponse.json({ ok: true })
}