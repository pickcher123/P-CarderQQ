import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SHA-256 公平驗證 × Base 區塊鏈公開存證｜P+Carder 玩卡人',
  description:
    'P+Carder 線上公開公平驗證工具：每筆開獎採 SHA-256 / HMAC-SHA256 先承諾後公開，並定時打包 Merkle Root 寫入 Base 主網公鏈，隨時可至 Basescan 查驗。',
  openGraph: {
    title: 'SHA-256 公平驗證 × Base 公鏈存證｜P+Carder',
    description:
      '不黑箱、可重算！每筆開獎支援瀏覽器獨立 SHA-256 重算與 Base 區塊鏈主網 Basescan 公開查驗。',
  },
};

export default function FairnessLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
