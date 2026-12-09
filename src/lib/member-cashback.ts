/**
 * 全站鑽石消費「會員等級 P+ 紅利回饋」共用計算工具（後端 API 專用）
 * - 優先讀取 Firestore `systemConfig/main.levelBenefits[].cashbackRate`
 * - 若未設定則回退至預設等級回饋率（與 member-level-crown.tsx 一致）
 * - 僅針對「鑽石消費」計算，P+ 紅利消費不重複回饋
 */

export const DEFAULT_LEVEL_CASHBACK_RATES: Record<string, number> = {
  '新手收藏家': 0,
  '進階收藏家': 1,
  '資深收藏家': 1.5,
  '卡牌大師': 2,
  '殿堂級玩家': 4,
  '傳奇收藏家': 5,
  'P+卡神': 10,
};

export function resolveMemberCashbackRate(
  userLevel: string | undefined | null,
  systemConfigData?: Record<string, any> | null
): number {
  const levelName = String(userLevel || '新手收藏家').trim() || '新手收藏家';

  const configuredBenefits = systemConfigData?.levelBenefits;
  if (Array.isArray(configuredBenefits)) {
    const matched = configuredBenefits.find(
      (b: any) => String(b?.level || '').trim() === levelName
    );
    if (matched && typeof matched.cashbackRate === 'number' && Number.isFinite(matched.cashbackRate)) {
      return Math.max(0, Math.min(50, matched.cashbackRate));
    }
  }

  return DEFAULT_LEVEL_CASHBACK_RATES[levelName] ?? 0;
}

export function calculateMemberCashbackPPoints(
  diamondSpent: number,
  userLevel: string | undefined | null,
  systemConfigData?: Record<string, any> | null
): { cashbackPoints: number; cashbackRate: number } {
  const spent = Number(diamondSpent);
  if (!Number.isFinite(spent) || spent <= 0) {
    return { cashbackPoints: 0, cashbackRate: 0 };
  }
  const cashbackRate = resolveMemberCashbackRate(userLevel, systemConfigData);
  if (cashbackRate <= 0) {
    return { cashbackPoints: 0, cashbackRate: 0 };
  }
  // 不需滿 100 鑽，任何鑽石消費只要回饋率 > 0% 皆至少回饋 1 P+
  const cashbackPoints = Math.max(1, Math.round(spent * (cashbackRate / 100)));
  return { cashbackPoints, cashbackRate };
}
