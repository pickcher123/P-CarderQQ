export interface NewsHeroBullet {
  title: string;
  desc: string;
}

export interface NewsHeroBannerConfig {
  enabled: boolean;
  showPopup?: boolean;
  badgeText: string;
  poolId: string;
  title: string;
  description: string;
  bulletTitle?: string;
  bullets?: NewsHeroBullet[];
  ctaLabel: string;
  ctaHref: string;
  cardImageUrl: string;
  cardName: string;
  cardBadgeText: string;
  updatedAt?: string;
}

export const DEFAULT_NEWS_HERO_BANNER: NewsHeroBannerConfig = {
  enabled: true,
  showPopup: true,
  badgeText: 'GRAND OPENING 開幕慶',
  poolId: '',
  title: '1 抽 99 元・限量 2,000 抽 拼 Kobe 親筆簽名',
  description: '開幕限定傳奇卡池火熱開抽！完成指定任務即可領取免費抽卡券，立即挑戰頂級大獎！',
  bulletTitle: '免費領券管道（每張皆可免費抽 Kobe 簽名）',
  bullets: [
    {
      title: '新手註冊直接送',
      desc: '註冊後至個人中心填寫一次基本資料即可領取（每個電話號碼限領乙次）',
    },
    {
      title: '加入官方社群也送',
      desc: '點擊首頁社群入口加入卡友群，免費券立即入帳',
    },
  ],
  ctaLabel: '立即前往開抽',
  ctaHref: '/draw',
  cardImageUrl: '',
  cardName: '2009 Panini Prestige Kobe Bryant 親筆簽名球衣卡',
  cardBadgeText: 'A 賞・金包大獎',
};
