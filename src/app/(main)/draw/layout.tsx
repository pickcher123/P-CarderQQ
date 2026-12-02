import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '線上抽卡大廳 & GodPack 一番賞｜P+Carder 玩卡人',
  description: '即時抽取實體現貨籃球卡、棒球卡、足球卡與 TCG 鑑定卡，支援 GodPack 一番賞公開剩餘包數與 Provably Fair 公平驗證。',
  openGraph: {
    title: '線上抽卡大廳 & GodPack 一番賞｜P+Carder 玩卡人',
    description: '實體現貨即時抽取，盲盒驚喜 × 一番賞公開剩餘機率，抽中直入個人收藏庫。',
    url: 'https://p-carder.com/draw',
    images: [{ url: '/og-cover.png?v=3', width: 1200, height: 630, alt: 'P+Carder 線上抽卡大廳' }],
  },
};

export default function DrawLayout({ children }: { children: React.ReactNode }) {
  return children;
}
