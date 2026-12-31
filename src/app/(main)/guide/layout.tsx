import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '新手教學與玩法指南｜自選卡池・一番賞・出貨轉點｜P+Carder 玩卡人',
  description:
    '三分鐘快速上手 P+Carder 玩卡人！完整圖解自選卡池（以小搏大／直球對決）、GodPack 一番賞、P+ 紅利保底、快速轉點與實體出貨流程。',
  openGraph: {
    title: '新手教學與玩法指南｜P+Carder 玩卡人',
    description:
      '自選卡池、GodPack 一番賞、P+ 紅利免費兌換與實體評級卡出貨完整操作指南。',
  },
};

export default function GuideLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
