import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '線上直播團拆｜P+Carder 玩卡人',
  description: 'NBA、MLB、足球熱門卡盒線上團拆，支援自選球隊與隨機抽隊，搭配 YouTube 實況拆盒與即時派獎。',
  openGraph: {
    title: '線上直播團拆｜P+Carder 玩卡人',
    description: '熱門 NBA / MLB 原箱卡盒線上直播團拆，公開抽隊、即時派獎入庫。',
    url: 'https://p-carder.com/group-break',
    images: [{ url: '/og-cover.png?v=3', width: 1200, height: 630, alt: 'P+Carder 線上直播團拆' }],
  },
};

export default function GroupBreakLayout({ children }: { children: React.ReactNode }) {
  return children;
}
