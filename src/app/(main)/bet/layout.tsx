import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '命運轉盤拚卡 & 球員卡直購｜P+Carder 玩卡人',
  description: '自由挑選 10%～90% 中獎格數以小博大，或直接一鍵原價直購心儀的 PSA 鑑定球星卡，全程 Provably Fair 公開驗證。',
  openGraph: {
    title: '命運轉盤拚卡 & 球員卡直購｜P+Carder 玩卡人',
    description: '自選勝率以小博大，亦支援鑽石／紅利 P+ 一鍵直購心儀球星卡。',
    url: 'https://p-carder.com/bet',
    images: [{ url: '/og-cover.png?v=3', width: 1200, height: 630, alt: 'P+Carder 命運轉盤拚卡' }],
  },
};

export default function BetLayout({ children }: { children: React.ReactNode }) {
  return children;
}
