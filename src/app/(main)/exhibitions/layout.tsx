import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '卡展日曆｜全台球星卡與 TCG 展覽市集情報｜P+Carder 玩卡人',
  description:
    '即時彙整全台 NBA、MLB、足球、TCG 球星卡展與實體交流市集時間地點，支援定位距離查詢與一鍵生成分享圖卡。',
  openGraph: {
    title: '卡展日曆｜全台球星卡展覽與交流市集｜P+Carder',
    description:
      '快速掌握全台最新球員卡展與 TCG 市集資訊，一鍵導航與分享活動情報圖卡。',
  },
};

export default function ExhibitionsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
