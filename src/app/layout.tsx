import type { Metadata, Viewport } from 'next';
import { Orbitron, Outfit, Plus_Jakarta_Sans, Noto_Sans_TC } from 'next/font/google';
import '@/lib/safe-json';
import './globals.css';
import { Toaster } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";
import { FirebaseClientProvider } from '@/firebase/client-provider';
import { SystemConfigProvider } from '@/components/providers/system-config-provider';
import { UserProfileProvider } from '@/components/providers/user-profile-provider';

const orbitron = Orbitron({
  subsets: ['latin'],
  weight: ['700', '900'],
  variable: '--font-orbitron',
  display: 'swap',
});

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '700', '800', '900'],
  variable: '--font-outfit',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const notoSansTC = Noto_Sans_TC({
  weight: ['400', '700', '900'],
  variable: '--font-noto-tc',
  display: 'swap',
  preload: false,
});

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#070b14',
};

export const metadata: Metadata = {
  title: 'P+Carder 玩卡人｜線上自選卡池、GodPack 一番賞、Base 公鏈存證球員卡平台',
  description: 'P+Carder 玩卡人是全台首創結合「自選卡池」（大獎自己挑、機率自己調）、GodPack 一番賞、每日抽獎與 Base 區塊鏈公開存證的球員卡數位收藏平台。SHA-256 密碼學驗證公開透明，讓您安心收藏珍稀球星卡。',
  keywords: '球員卡, P+Carder, 抽卡, 自選卡池, Wish Pack, GodPack, 一番賞, 籃球卡, 棒球卡, 足球卡, Base 區塊鏈存證, 公平驗證, 數位收藏, 玩卡人',
  metadataBase: new URL('https://p-carder.com'),
  openGraph: {
    type: 'website',
    url: 'https://p-carder.com/',
    title: 'P+Carder 玩卡人｜線上抽卡 × 自選卡池 × Base 公鏈存證',
    description: '全台首創自選卡池（大獎自己挑、機率自己調）、GodPack 一番賞，全站採 SHA-256 公平驗證與 Base 區塊鏈主網公開存證。',
    images: [
      {
        url: '/og-cover.png?v=3',
        width: 1200,
        height: 630,
        alt: 'P+CARDER｜抽卡，從來不只是抽卡而已',
      },
    ],
    siteName: 'P+Carder 玩卡人',
    locale: 'zh_TW',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'P+Carder 玩卡人｜線上抽卡 × 自選卡池 × Base 公鏈存證',
    description: '全台首創自選卡池、GodPack 一番賞與 Base 區塊鏈主網公開存證的球員卡數位收藏平台',
    images: ['/og-cover.png?v=3'],
  },
  icons: {
    icon: [
      { url: '/favicon-32x32.png?v=3', type: 'image/png', sizes: '32x32' },
      { url: '/favicon-16x16.png?v=3', type: 'image/png', sizes: '16x16' },
      { url: '/icon-192.png?v=3', type: 'image/png', sizes: '192x192' },
    ],
    apple: [
      { url: '/apple-touch-icon.png?v=3', sizes: '180x180', type: 'image/png' },
    ],
    shortcut: '/favicon-32x32.png?v=3',
  },
  manifest: '/manifest.json?v=3',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'P+CARDER',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://p-carder.com/#organization',
        'name': 'P+Carder 玩卡人',
        'alternateName': '云希國際股份有限公司',
        'url': 'https://p-carder.com/',
        'logo': {
          '@type': 'ImageObject',
          'url': 'https://p-carder.com/192x192.png'
        },
        'contactPoint': {
          '@type': 'ContactPoint',
          'email': 'pickcher1234@gmail.com',
          'contactType': 'customer service'
        }
      },
      {
        '@type': 'WebSite',
        '@id': 'https://p-carder.com/#website',
        'url': 'https://p-carder.com/',
        'name': 'P+Carder 玩卡人',
        'publisher': {
          '@id': 'https://p-carder.com/#organization'
        }
      }
    ]
  };

  return (
    <html
      lang="zh-Hant"
      suppressHydrationWarning
      className={cn(
        orbitron.variable,
        outfit.variable,
        plusJakartaSans.variable,
        notoSansTC.variable,
        "bg-[#070b14] text-foreground min-h-[100dvh] w-full m-0 p-0"
      )}
    >
      <head>
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://firebasestorage.googleapis.com" />
      </head>
      <body className={cn("min-h-screen min-h-[100dvh] bg-[#070b14] text-foreground font-body antialiased overflow-x-clip max-w-full w-full m-0 p-0")} suppressHydrationWarning>
        <FirebaseClientProvider>
          <SystemConfigProvider>
            <UserProfileProvider>
              {children}
            </UserProfileProvider>
          </SystemConfigProvider>
        </FirebaseClientProvider>
        <Toaster />
        <script
          id="structured-data"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </body>
    </html>
  );
}
