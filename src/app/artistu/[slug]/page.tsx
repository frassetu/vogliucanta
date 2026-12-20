import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { supabase, Song } from '@/lib/supabase'
import { songSlug } from '@/lib/slug'
import { artistSlug, getArtistIndex } from '@/lib/artistes'
import { SITE_URL } from '@/lib/site'

// Page publique d'un artiste : toutes ses chansons avec paroles, par dischettu.
// Générée à la demande puis gardée en cache 24 h (comme les pages de chansons).
export const revalidate = 86400
export const dynamicParams = true
export async function generateStaticParams() {
  return []
}

type Params = { params: { slug: string } }
type Item = Pick<Song, 'id' | 'titre' | 'artiste' | 'album' | 'annee' | 'numero'>

async function getArtist(slug: string): Promise<{ name: string; songs: Item[] } | null> {
  const names = (await getArtistIndex()).get(slug)
  if (!names || names.length === 0) return null
  const songs: Item[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('chansons')
      .select('id,titre,artiste,album,annee,numero')
      .in('artiste', names)
      .not('paroles', 'is', null)
      .neq('paroles', '')
      .order('id')
      .range(from, from + 999)
    if (error || !data) break
    songs.push(...(data as Item[]))
    if (data.length < 1000) break
  }
  if (songs.length === 0) return null
  return { name: names[0], songs }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const artist = await getArtist(params.slug)
  if (!artist) return { title: 'Artistu introuvable', robots: { index: false } }
  const n = artist.songs.length
  const title = `Tutti i canzoni di ${artist.name} : paroddi (paroles)`
  const description = `Tutti i canzoni di ${artist.name} : ${n} canzoni cù paroddi (paroles) nantu à Vogliu Cantà !`
  const url = `/artistu/${params.slug}`
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { title, description, url, type: 'website', siteName: 'Vogliu Cantà !', locale: 'fr_FR' },
  }
}

export default async function ArtistPage({ params }: Params) {
  const artist = await getArtist(params.slug)
  if (!artist) notFound()

  // Regroupement par dischettu (les chansons sans album à la fin)
  const byAlbum = new Map<string, Item[]>()
  for (const s of artist.songs) {
    const k = s.album || ''
    const list = byAlbum.get(k)
    if (list) list.push(s)
    else byAlbum.set(k, [s])
  }
  const albums = Array.from(byAlbum.entries())
    .map(([album, songs]) => ({
      album,
      songs: songs.sort((a, b) => (a.numero || 999) - (b.numero || 999) || a.titre.localeCompare(b.titre, 'fr')),
      annee: Math.min(...songs.map(s => s.annee || 9999)),
    }))
    .sort((a, b) => (a.album === '' ? 1 : b.album === '' ? -1 : a.annee - b.annee || a.album.localeCompare(b.album, 'fr')))

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MusicGroup',
    name: artist.name,
    url: `${SITE_URL}/artistu/${params.slug}`,
  }

  return (
    <main className="max-w-2xl mx-auto px-4 py-6 text-text">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <a href="/" className="text-sm text-accent">← Vogliu Cantà !</a>

      <h1 className="font-display font-bold text-2xl mt-4">Tutti i canzoni di {artist.name}</h1>
      <p className="text-text-muted mt-1">{artist.songs.length} {artist.songs.length > 1 ? 'canzoni' : 'canzona'}</p>

      {albums.map(g => (
        <section key={g.album || '_'} className="mt-8">
          {g.album && (
            <h2 className="font-display font-bold text-lg mb-3">
              {g.album}{g.annee !== 9999 ? ` (${g.annee})` : ''}
            </h2>
          )}
          <ul className="space-y-1.5">
            {g.songs.map(s => (
              <li key={s.id}>
                <a href={`/canzona/${songSlug(s)}`} className="text-text-muted hover:text-accent">
                  {s.numero ? `${s.numero}. ` : ''}{s.titre}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}