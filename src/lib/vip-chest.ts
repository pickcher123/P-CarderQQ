/**
 * VIP 每日寶箱（Daily VIP Chest）共用設定與計算邏輯
 *
 * 三階寶箱設計：
 * - 曜石白銀箱（silver）：新手收藏家以上 ＋ 5 天內累計儲值滿 NT$2,000（每日帳面 EV ≈ 100）
 * - 香檳黃金箱（gold）  ：資深收藏家以上 ＋ 5 天內累計儲值滿 NT$5,000（每日帳面 EV ≈ 200）
 * - 卡神傳奇箱（legend）：殿堂級玩家以上 ＋ 5 天內累計儲值滿 NT$15,000（每日帳面 EV ≈ 500）
 *
 * 若高階 VIP 近 5 天儲值額未達最高階門檻，系統會自動降階解鎖符合門檻的寶箱（不浪費每日開箱資格）。
 */

export type VipChestTierId = 'silver' | 'gold' | 'legend';

export type VipChestRewardType = 'p_points' | 'diamonds' | 'topup_coupon' | 'physical_card';

export interface VipChestRewardOption {
  id: string;
  label: string;
  type: VipChestRewardType;
  weight: number; // 權重（總和 100）
  amount?: number; // 點數 / 鑽石數量，或無庫存時的保底鑽石
  couponRate?: number; // 儲值 +% 券百分比（例如 5 = +5%）
  couponMaxBonus?: number; // 單筆儲值加贈上限（鑽石）
  couponExpireHours?: number; // 有效小時數（預設 24）
  cardTier?: 'C' | 'B' | 'A'; // 實體卡對應賞別
  fallbackDiamonds?: number; // 實卡暫無庫存時的等值保底鑽石
  rarityTag: '保底' | '小獎' | '功能券' | '中獎' | '大獎';
}

export interface VipChestTierConfig {
  id: VipChestTierId;
  name: string;
  subtitle: string;
  minVipRankIndex: number; // 對應 VIP_LEVEL_ORDER 索引
  minVipLevelName: string;
  minDeposit5Days: number; // 近 5 天累計儲值門檻（NT$）
  expectedValue: number; // 帳面期望價值
  rewards: VipChestRewardOption[];
}

export const VIP_LEVEL_ORDER = [
  '新手收藏家',
  '進階收藏家',
  '資深收藏家',
  '卡牌大師',
  '殿堂級玩家',
  '傳奇收藏家',
  'P+卡神',
] as const;

export const VIP_CHEST_WINDOW_DAYS = 5;

export const VIP_CHEST_TIERS: Record<VipChestTierId, VipChestTierConfig> = {
  silver: {
    id: 'silver',
    name: '曜石白銀箱',
    subtitle: '新手收藏家以上 · 5日儲值滿 NT$2,000',
    minVipRankIndex: 0,
    minVipLevelName: '新手收藏家',
    minDeposit5Days: 2000,
    expectedValue: 100,
    rewards: [
      { id: 'silver_p50', label: '50 P+ 紅利', type: 'p_points', weight: 50, amount: 50, rarityTag: '保底' },
      { id: 'silver_d80', label: '80 鑽石', type: 'diamonds', weight: 20, amount: 80, rarityTag: '小獎' },
      {
        id: 'silver_coupon5',
        label: '儲值 +5% 加碼券',
        type: 'topup_coupon',
        weight: 18,
        couponRate: 5,
        couponMaxBonus: 500,
        couponExpireHours: 24,
        rarityTag: '功能券',
      },
      { id: 'silver_d200', label: '200 鑽石', type: 'diamonds', weight: 9, amount: 200, rarityTag: '中獎' },
      {
        id: 'silver_card_c',
        label: '隨機 C 賞實體球員卡',
        type: 'physical_card',
        weight: 3,
        cardTier: 'C',
        fallbackDiamonds: 750,
        rarityTag: '大獎',
      },
    ],
  },
  gold: {
    id: 'gold',
    name: '香檳黃金箱',
    subtitle: '資深收藏家以上 · 5日儲值滿 NT$5,000',
    minVipRankIndex: 2,
    minVipLevelName: '資深收藏家',
    minDeposit5Days: 5000,
    expectedValue: 200,
    rewards: [
      { id: 'gold_p100', label: '100 P+ 紅利', type: 'p_points', weight: 48, amount: 100, rarityTag: '保底' },
      { id: 'gold_d150', label: '150 鑽石', type: 'diamonds', weight: 22, amount: 150, rarityTag: '小獎' },
      {
        id: 'gold_coupon8',
        label: '儲值 +8% 加碼券',
        type: 'topup_coupon',
        weight: 17,
        couponRate: 8,
        couponMaxBonus: 1500,
        couponExpireHours: 24,
        rarityTag: '功能券',
      },
      { id: 'gold_d400', label: '400 鑽石', type: 'diamonds', weight: 10, amount: 400, rarityTag: '中獎' },
      {
        id: 'gold_card_b',
        label: '隨機 B 賞實體球員卡',
        type: 'physical_card',
        weight: 3,
        cardTier: 'B',
        fallbackDiamonds: 1500,
        rarityTag: '大獎',
      },
    ],
  },
  legend: {
    id: 'legend',
    name: '卡神傳奇箱',
    subtitle: '殿堂級玩家以上 · 5日儲值滿 NT$15,000',
    minVipRankIndex: 4,
    minVipLevelName: '殿堂級玩家',
    minDeposit5Days: 15000,
    expectedValue: 500,
    rewards: [
      { id: 'legend_p250', label: '250 P+ 紅利', type: 'p_points', weight: 45, amount: 250, rarityTag: '保底' },
      { id: 'legend_d350', label: '350 鑽石', type: 'diamonds', weight: 22, amount: 350, rarityTag: '小獎' },
      {
        id: 'legend_coupon10',
        label: '儲值 +10% 加碼券',
        type: 'topup_coupon',
        weight: 18,
        couponRate: 10,
        couponMaxBonus: 3000,
        couponExpireHours: 24,
        rarityTag: '功能券',
      },
      { id: 'legend_d1000', label: '1,000 鑽石', type: 'diamonds', weight: 11, amount: 1000, rarityTag: '中獎' },
      {
        id: 'legend_card_ba',
        label: '隨機高價 B / A 賞實體球員卡',
        type: 'physical_card',
        weight: 4,
        cardTier: 'B',
        fallbackDiamonds: 2800,
        rarityTag: '大獎',
      },
    ],
  },
};

export const VIP_CHEST_TIER_LIST: VipChestTierConfig[] = [
  VIP_CHEST_TIERS.silver,
  VIP_CHEST_TIERS.gold,
  VIP_CHEST_TIERS.legend,
];

export function getVipRankIndex(userLevel?: string): number {
  if (!userLevel) return 0;
  const idx = VIP_LEVEL_ORDER.indexOf(userLevel as (typeof VIP_LEVEL_ORDER)[number]);
  return idx >= 0 ? idx : 0;
}

/**
 * 取得台灣時間（UTC+8）當日日期字串 YYYY-MM-DD（每日 00:00 重置）
 */
export function getTaipeiDateKey(date: Date = new Date()): string {
  const taipeiMs = date.getTime() + 8 * 60 * 60 * 1000;
  const d = new Date(taipeiMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * 依玩家 VIP 等級與近 5 天累計儲值額，計算目前可開啟的最高寶箱階級
 */
export function resolveUnlockedChestTier(
  userLevel: string | undefined,
  deposit5Days: number
): VipChestTierId | null {
  const rankIdx = getVipRankIndex(userLevel);
  if (
    rankIdx >= VIP_CHEST_TIERS.legend.minVipRankIndex &&
    deposit5Days >= VIP_CHEST_TIERS.legend.minDeposit5Days
  ) {
    return 'legend';
  }
  if (
    rankIdx >= VIP_CHEST_TIERS.gold.minVipRankIndex &&
    deposit5Days >= VIP_CHEST_TIERS.gold.minDeposit5Days
  ) {
    return 'gold';
  }
  if (
    rankIdx >= VIP_CHEST_TIERS.silver.minVipRankIndex &&
    deposit5Days >= VIP_CHEST_TIERS.silver.minDeposit5Days
  ) {
    return 'silver';
  }
  return null;
}

/**
 * 計算該 VIP 等級最高可對應的寶箱（不管近 5 天儲值夠不夠，用於 UI 顯示進度目標）
 */
export function resolveTargetChestTierByVip(userLevel: string | undefined): VipChestTierId {
  const rankIdx = getVipRankIndex(userLevel);
  if (rankIdx >= VIP_CHEST_TIERS.legend.minVipRankIndex) return 'legend';
  if (rankIdx >= VIP_CHEST_TIERS.gold.minVipRankIndex) return 'gold';
  return 'silver';
}

export interface TopupCouponItem {
  id: string;
  label: string;
  bonusRate: number; // 例如 5, 8, 10
  maxBonus: number; // 單筆加贈上限
  expiresAt: string; // ISO string
  used: boolean;
  sourceTier: VipChestTierId;
}
