import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '限量幸運福袋｜P+Carder 玩卡人',
  description: '精選高價值球員卡限量福袋，公開獎項清冊與開獎進度，每份編號透明可查。',
  openGraph: {
    title: '限量幸運福袋｜P+Carder 玩卡人',
    description: '精選高價值球星卡限量福袋，透明獎池與即時進度公開。',
    url: 'https://p-carder.com/lucky-bags',
    images: [{ url: '/og-cover.png?v=3', width: 1200, height: 630, alt: 'P+Carder 限量幸運福袋' }],
  },
};

export default function LuckyBagsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
