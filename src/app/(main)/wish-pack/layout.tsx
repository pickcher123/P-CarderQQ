import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Wish Pack 許願福袋｜大獎自己挑・機率自己調｜P+Carder 玩卡人',
  description:
    '全台首創 Wish Pack 許願池！自由挑選心儀球星評級卡裝進專屬卡包，初級小資場、中級經典場（回饋 10% P+ 紅利）、高級決戰場（全池自選 A＋B 賞實卡，上限 NT$300,000）自由切換。',
  openGraph: {
    title: 'Wish Pack 許願池｜大獎自己挑・機率自己調｜P+Carder',
    description:
      '自己挑目標大獎、自己調單抽機率！支援初級小資、中級經典與高級決戰場，每抽皆經 SHA-256 驗證與 Base 公鏈存證。',
  },
};

export default function WishPackLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
