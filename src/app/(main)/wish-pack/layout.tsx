import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '自選卡池｜大獎自己挑・機率自己調｜P+Carder 玩卡人',
  description:
    '全台首創自選卡池！自由挑選心儀球星評級卡裝進專屬卡池，支援以小搏大（自由調機率＋累積 P+ 紅利）與直球對決（100% 池內出卡）雙玩法自由切換。',
  openGraph: {
    title: '自選卡池｜大獎自己挑・機率自己調｜P+Carder',
    description:
      '自己挑目標大獎、自己調單抽機率！支援以小搏大與直球對決雙玩法，每抽皆經 SHA-256 驗證與 Base 公鏈存證。',
  },
};

export default function WishPackLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
