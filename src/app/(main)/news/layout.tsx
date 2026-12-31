import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '最新消息與活動公告｜P+Carder 玩卡人',
  description:
    '掌握 P+Carder 最新卡池上線、限定加碼活動、系統功能升級與官方重要公告。',
  openGraph: {
    title: '最新消息與活動公告｜P+Carder 玩卡人',
    description:
      '最新 GodPack 一番賞上架、限時加碼活動與官方公告第一手掌握。',
  },
};

export default function NewsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
