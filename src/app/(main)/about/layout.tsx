import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '關於我們與品牌願景｜P+Carder 玩卡人',
  description:
    '認識 P+Carder 玩卡人（云希國際股份有限公司）：以公開透明的 SHA-256 公平驗證、Base 公鏈存證與創新自選卡池，重新定義台灣球星卡收藏體驗。',
  openGraph: {
    title: '關於我們與品牌願景｜P+Carder 玩卡人',
    description:
      '創新玩法 × 紅利保底 × Base 公鏈存證，打造最透明安心的球員卡數位收藏平台。',
  },
};

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
