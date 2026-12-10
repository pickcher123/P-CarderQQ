export type DailyWheelRewardType = 'p_points' | 'diamonds';

export interface DailyWheelSegment {
  id: string;
  label: string;
  rewardType: DailyWheelRewardType;
  amount: number;
  /** 權重（可填百分比或任意正數，系統依總權重自動換算機率） */
  weight: number;
}

export interface DailyWheelConfig {
  enabled: boolean;
  segments: DailyWheelSegment[];
  updatedAt?: string;
}

export const DEFAULT_DAILY_WHEEL_CONFIG: DailyWheelConfig = {
  enabled: true,
  segments: [
    { id: 'seg-1', label: '10 紅利', rewardType: 'p_points', amount: 10, weight: 35 },
    { id: 'seg-2', label: '25 紅利', rewardType: 'p_points', amount: 25, weight: 25 },
    { id: 'seg-3', label: '5 鑽石', rewardType: 'diamonds', amount: 5, weight: 15 },
    { id: 'seg-4', label: '50 紅利', rewardType: 'p_points', amount: 50, weight: 12 },
    { id: 'seg-5', label: '10 鑽石', rewardType: 'diamonds', amount: 10, weight: 7 },
    { id: 'seg-6', label: '100 紅利', rewardType: 'p_points', amount: 100, weight: 4 },
    { id: 'seg-7', label: '30 鑽石', rewardType: 'diamonds', amount: 30, weight: 1.5 },
    { id: 'seg-8', label: '100 鑽石', rewardType: 'diamonds', amount: 100, weight: 0.5 },
  ],
};

export const MEMBER_LEVEL_ORDER = [
  '新手收藏家',
  '進階收藏家',
  '資深收藏家',
  '卡牌大師',
  '殿堂級玩家',
  '傳奇收藏家',
  'P+卡神',
] as const;

export type MemberLevelName = (typeof MEMBER_LEVEL_ORDER)[number];

export function getMemberLevelRank(level?: string | null): number {
  const normalized = String(level || '新手收藏家').trim();
  const idx = MEMBER_LEVEL_ORDER.indexOf(normalized as MemberLevelName);
  return idx >= 0 ? idx : 0;
}

export function meetsVipLevel(
  userLevel?: string | null,
  minVipLevel?: string | null
): boolean {
  if (!minVipLevel) return true;
  return getMemberLevelRank(userLevel) >= getMemberLevelRank(minVipLevel);
}

/** 取得台灣時區 (UTC+8) 當日日期字串 YYYY-MM-DD */
export function getTaiwanDateString(now: Date = new Date()): string {
  const utc8 = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const y = utc8.getUTCFullYear();
  const m = String(utc8.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc8.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeDailyWheelConfig(raw?: Partial<DailyWheelConfig> | null): DailyWheelConfig {
  if (!raw || !Array.isArray(raw.segments) || raw.segments.length < 2) {
    return {
      ...DEFAULT_DAILY_WHEEL_CONFIG,
      enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
    };
  }
  const segments: DailyWheelSegment[] = raw.segments
    .map((s, idx) => ({
      id: String(s?.id || `seg-${idx + 1}`),
      label: String(s?.label || '').trim() || (s?.rewardType === 'diamonds' ? `${Number(s?.amount) || 0} 鑽石` : `${Number(s?.amount) || 0} 紅利`),
      rewardType: (s?.rewardType === 'diamonds' ? 'diamonds' : 'p_points') as DailyWheelRewardType,
      amount: Math.max(0, Math.round(Number(s?.amount) || 0)),
      weight: Math.max(0, Number(s?.weight) || 0),
    }))
    .filter((s) => s.weight > 0);

  if (segments.length < 2) {
    return DEFAULT_DAILY_WHEEL_CONFIG;
  }

  return {
    enabled: raw.enabled !== false,
    segments,
    updatedAt: raw.updatedAt,
  };
}
