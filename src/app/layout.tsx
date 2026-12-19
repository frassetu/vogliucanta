import type { Metadata, Viewport } from 'next'
import './globals.css'
import { DM_Sans } from 'next/font/google'
import { SITE_URL } from '@/lib/site'
import AnalyticsClient from '@/components/AnalyticsClient'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'

// Police embarquée dans l'appli au moment du build : plus aucune requête vers Google Fonts au lancement
// (l'ancien @import bloquait l'affichage tant que le réseau ne répondait pas -> écran blanc en 3G faible).
const dmSans = DM_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['300', '400', '500'],
  display: 'swap',
  variable: '--font-dm-sans',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Vogliu Cantà ! – Paroddi di Canzoni Corsi',
  description: 'Paroddi di canzoni corsi : Canta u populu corsu, Surghjenti, I chjami aghjalesi, L’arcusgi… Circheti pà titulu, artistu o dischettu',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Vogliu Cantà ! – Paroddi di Canzoni Corsi',
    description: 'Paroddi di canzoni corsi : Circheti pà titulu, artistu o dischettu',
    url: '/',
    siteName: 'Vogliu Cantà !',
    locale: 'fr_FR',
    type: 'website',
    images: ['/icon-512.png'],
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black',
    title: 'Vogliu Cantà !',
  },
  icons: {
    // Google exige un favicon carré dont la taille est un multiple de 48 px (48, 96, 144…).
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icon-96.png', sizes: '96x96', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#0E0E14',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="fr" className={dmSans.variable}>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />

        {/* Écrans de lancement iOS : évite le flash blanc/noir natif avant
            l'affichage du composant Splash, en montrant directement le même
            visuel (logo sur fond noir). Un lien par taille d'iPhone. */}
        <link rel="apple-touch-startup-image" href="/splash/iphone_se.png"
          media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_xr_11.png"
          media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_std_older.png"
          media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_plus_older.png"
          media="(device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_std.png"
          media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_plus.png"
          media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_pro.png"
          media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)" />
        <link rel="apple-touch-startup-image" href="/splash/iphone_promax.png"
          media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)" />
      </head>
      <body>
        {children}
        <ServiceWorkerRegister />
        <AnalyticsClient />
      </body>
    </html>
  )
}
