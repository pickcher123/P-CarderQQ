import type { MemberLevelName } from './daily-wheel';

export type VipPoolRewardType = 'empty' | 'p_points' | 'diamonds' | 'card';

export interface VipPoolPrize {
  id: string;
  label: string;
  rewardType: VipPoolRewardType;
  /** 紅利點數 / 鑽石數量，或好卡的預估鑽石價值 */
  amount: number;
  /** 機率權重（系統依總權重自動換算公開機率 %，不設數量上限） */
  weight: number;
  /** 當 rewardType === 'card' 時的卡片圖片網址（選填） */
  cardImageUrl?: string;
}

export interface VipDailyPoolConfig {
  enabled: boolean;
  title: string;
  description: string;
  minVipLevel: MemberLevelName;
  prizes: VipPoolPrize[];
  updatedAt?: string;
}

export const DEFAULT_VIP_DAILY_POOL_CONFIG: VipDailyPoolConfig = {
  enabled: true,
  title: 'VIP 尊榮每日免費抽',
  description: '達標 VIP 會員每日免費抽 1 次（台灣時間 00:00 重置），機率公開、不限張數！',
  minVipLevel: '進階收藏家',
  prizes: [
    { id: 'vip-1', label: '銘謝惠顧（明日再戰）', rewardType: 'empty', amount: 0, weight: 55 },
    { id: 'vip-2', label: '50 紅利 P+', rewardType: 'p_points', amount: 50, weight: 25 },
    { id: 'vip-3', label: '150 紅利 P+', rewardType: 'p_points', amount: 150, weight: 10 },
    { id: 'vip-4', label: '20 鑽石', rewardType: 'diamonds', amount: 20, weight: 6 },
    { id: 'vip-5', label: '100 鑽石', rewardType: 'diamonds', amount: 100, weight: 3 },
    {
      id: 'vip-6',
      label: 'VIP 精選球星鑑定卡',
      rewardType: 'card',
      amount: 1500,
      weight: 1,
      cardImageUrl: '',
    },
  ],
};

export function normalizeVipDailyPoolConfig(
  raw?: Partial<VipDailyPoolConfig> | null
): VipDailyPoolConfig {
  if (!raw || !Array.isArray(raw.prizes) || raw.prizes.length < 1) {
    return {
      ...DEFAULT_VIP_DAILY_POOL_CONFIG,
      enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
      minVipLevel: (raw?.minVipLevel as MemberLevelName) || DEFAULT_VIP_DAILY_POOL_CONFIG.minVipLevel,
    };
  }

  const prizes: VipPoolPrize[] = raw.prizes
    .map((p, idx) => {
      const rewardType: VipPoolRewardType =
        p?.rewardType === 'empty' ||
        p?.rewardType === 'p_points' ||
        p?.rewardType === 'diamonds' ||
        p?.rewardType === 'card'
          ? p.rewardType
          : 'empty';
      const amount = rewardType === 'empty' ? 0 : Math.max(0, Math.round(Number(p?.amount) || 0));
      const fallbackLabel =
        rewardType === 'empty'
          ? '銘謝惠顧'
          : rewardType === 'diamonds'
            ? `${amount} 鑽石`
            : rewardType === 'p_points'
              ? `${amount} 紅利 P+`
              : 'VIP 精選好卡';
      return {
        id: String(p?.id || `vip-${idx + 1}`),
        label: String(p?.label || '').trim() || fallbackLabel,
        rewardType,
        amount,
        weight: Math.max(0, Number(p?.weight) || 0),
        cardImageUrl: p?.cardImageUrl ? String(p.cardImageUrl).trim() : '',
      };
    })
    .filter((p) => p.weight > 0);

  if (prizes.length < 1) {
    return DEFAULT_VIP_DAILY_POOL_CONFIG;
  }

  return {
    enabled: raw.enabled !== false,
    title: String(raw.title || '').trim() || DEFAULT_VIP_DAILY_POOL_CONFIG.title,
    description:
      String(raw.description || '').trim() || DEFAULT_VIP_DAILY_POOL_CONFIG.description,
    minVipLevel: (raw.minVipLevel as MemberLevelName) || DEFAULT_VIP_DAILY_POOL_CONFIG.minVipLevel,
    prizes,
    updatedAt: raw.updatedAt,
  };
}
