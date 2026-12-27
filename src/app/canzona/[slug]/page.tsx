import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { supabase, Song } from '@/lib/supabase'
import { songSlug, idFromSlug } from '@/lib/slug'
import { SITE_URL } from '@/lib/site'
import { artistSlug } from '@/lib/artistes'
import TrackView from '@/components/TrackView'
import { parseRefrain, sliceNodes } from '@/lib/lyrics'

// Page publique d'une chanson, générée à la demande puis gardée en cache 24 h.
// C'est elle que Google indexe (le reste de l'appli est une seule page).
export const revalidate = 86400
export const dynamicParams = true
export async function generateStaticParams() {
  return []
}

type Params = { params: { slug: string } }

async function getSong(id: number): Promise<Song | null> {
  const { data } = await supabase.from('chansons').select('*').eq('id', id).maybeSingle()
  return (data as Song | null) ?? null
}

const hasLyrics = (s: Song) => !!s.paroles && s.paroles.trim().length > 0
const hasTrad = (s: Song) => hasLyrics(s) && !!s.traduction && s.traduction.trim().length > 0

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const id = idFromSlug(params.slug)
  const song = id ? await getSong(id) : null
  if (!song) return { title: 'Chanson introuvable', robots: { index: false } }
  const trad = hasTrad(song)
  const title = trad
    ? `${song.titre} – ${song.artiste} : paroddi è traduzzioni (paroles et traduction)`
    : `${song.titre} – ${song.artiste} : paroddi (paroles)`
  const description =
    `Paroddi (paroles) ${trad ? 'è traduzzioni ' : ''}di « ${song.titre} » di ${song.artiste}` +
    (song.album ? `, dischettu ${song.album}` : '') +
    (song.annee ? ` (${song.annee})` : '') +
    '. Canzona corsa nantu à Vogliu Cantà.'
  const url = `/canzona/${songSlug(song)}`
  return {
    title,
    description,
    alternates: { canonical: url },
    // Une page sans paroles n'a rien à offrir à Google : on ne l'indexe pas.
    robots: { index: hasLyrics(song), follow: true },
    openGraph: { title, description, url, type: 'article', siteName: 'Vogliu Cantà !', locale: 'fr_FR' },
  }
}

export default async function SongPage({ params }: Params) {
  const id = idFromSlug(params.slug)
  if (!id) notFound()
  const song = await getSong(id)
  if (!song) notFound()

  // Adresse unique : toute variante du texte après le numéro redirige vers la bonne.
  const expected = songSlug(song)
  if (params.slug !== expected) permanentRedirect(`/canzona/${expected}`)

  // Autres chansons du même album (ou du même artiste) : liens internes utiles à Google et aux visiteurs.
  let related: Song[] = []
  {
    let q = supabase.from('chansons').select('id,titre,artiste,album,numero').neq('id', song.id).eq('artiste', song.artiste)
    if (song.album) q = q.eq('album', song.album)
    const { data } = await q.order('numero', { ascending: true, nullsFirst: false }).limit(40)
    related = (data as Song[]) || []
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MusicRecording',
    name: song.titre,
    byArtist: { '@type': 'MusicGroup', name: song.artiste },
    ...(song.album ? { inAlbum: { '@type': 'MusicAlbum', name: song.album } } : {}),
    url: `${SITE_URL}/canzona/${expected}`,
    inLanguage: 'co',
  }

  return (
    <main className="max-w-2xl mx-auto px-4 py-6 text-text">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <TrackView id={song.id} />
      <a href="/" className="text-sm text-accent">← Vogliu Cantà !</a>

      <h1 className="font-display font-bold text-2xl mt-4">{song.titre}</h1>
      <p className="text-text-muted mt-1">
        {song.artiste}
        {song.album ? ` · ${song.album}` : ''}
        {song.annee ? ` · ${song.annee}` : ''}
        {(song.view_count ?? 0) > 0 ? ` · ${song.view_count!.toLocaleString('fr-FR')} ${song.view_count === 1 ? 'visita' : 'visiti'}` : ''}
      </p>

      {hasTrad(song) ? (
        // Avec traduction : chaque ligne de paroles est suivie de sa traduction (même numéro de ligne), en bleu.
        <div className="lyrics-text mt-6">
          {(() => {
            const { plain, ranges, italics } = parseRefrain(song.paroles || '')
            let offset = 0
            return plain.split('\n').map((line, i) => {
              const start = offset
              offset += line.length + 1
              const t = ((song.traduction || '').split('\n')[i] || '').trim()
              return (
                <div key={i}>
                  <div>{line ? sliceNodes(plain, start, start + line.length, ranges, [], `l${i}`, italics) : '\u00A0'}</div>
                  {t && <div className="italic" style={{ color: '#1d9bf0', fontSize: '0.9em' }}>{t}</div>}
                </div>
              )
            })
          })()}
        </div>
      ) : hasLyrics(song) ? (
        <div className="lyrics-text mt-6">
          {(() => {
            const { plain, ranges, italics } = parseRefrain(song.paroles || '')
            return sliceNodes(plain, 0, plain.length, ranges, [], 'p', italics)
          })()}
        </div>
      ) : song.instrumentale ? (
        <p className="mt-8 text-text font-display font-semibold text-lg">Instrumentali</p>
      ) : (
        <p className="mt-8 text-muted">Paroddi micca dispunibili per sta canzona.</p>
      )}

      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display font-bold text-lg mb-3">
            {song.album ? `Altri canzoni di u dischettu « ${song.album} »` : `Altri canzoni di ${song.artiste}`}
          </h2>
          <ul className="space-y-1.5">
            {related.map(r => (
              <li key={r.id}>
                <a href={`/canzona/${songSlug(r)}`} className="text-text-muted hover:text-accent">
                  {r.numero ? `${r.numero}. ` : ''}{r.titre}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasLyrics(song) && artistSlug(song.artiste) && (
        <p className="mt-8">
          <a href={`/artistu/${artistSlug(song.artiste)}`} className="text-accent">
            Tutti i canzoni di {song.artiste}
          </a>
        </p>
      )}
    </main>
  )
}