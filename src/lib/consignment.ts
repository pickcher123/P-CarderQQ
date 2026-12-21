/**
 * P+Carder 合作寄售雙軌方案（Consignment Partner Set）核心設定與結算計算器
 *
 * 方案一｜標準循環寄售（Standard Cycle）：
 * - 適用：所有 B 賞以下卡片 ＋ NT$8,000 以上一般 A 賞
 * - 出貨實領：核定原價 90%（玩家申請實體出貨時結算撥款）
 * - 循環分紅（A 賞 ≥ NT$8,000）：卡片每次被抽中並 85 折賣回回池，額外加發 +2% 分紅，累積上限封頂 10%
 *
 * 方案二｜招牌神卡邀請制（Flagship Spotlight）：
 * - 適用：後台審核通過之 NT$20,000 以上熱門看板神卡
 * - 出貨實領：核定原價 90%（玩家申請實體出貨時結算撥款）
 * - 招牌展示月租：每月 1.5% 現金 或 2% 站內鑽石（二選一），封頂 3 個月（滿 3 個月停止計租，由雙方協商續約調價或退卡）
 */

export type ConsignmentPlanType = 'standard_cycle' | 'flagship_rent';
export type FlagshipRentCurrency = 'cash' | 'diamonds';
export type ConsignmentStatus = 'active' | 'shipped_pending_payout' | 'settled' | 'returned';

export const CONSIGNMENT_AUTO_SETTLE_DAYS = 7;

export interface ConsignmentRecord {
  id: string;
  sourceCardId: string;
  cardTitle: string;
  cardImageUrl?: string;
  sport?: string;
  rewardTier: 'A' | 'B' | 'C' | 'D';
  agentId?: string;
  ownerName: string;
  ownerContact?: string;
  planType: ConsignmentPlanType;
  /** 雙方核定並鎖定之原始基準卡價（不隨日後總管調價而意外變動） */
  agreedValue: number;
  /** 出貨實領折數（預設 0.90 = 90%） */
  payoutRate: number;
  /** 標準循環方案：每次回池分紅比例（預設 0.02 = 2%，僅 A 賞 >= 8,000 適用） */
  recycleBonusRate: number;
  /** 標準循環方案：累計回池分紅上限比例（預設 0.10 = 10%） */
  recycleBonusCapRate: number;
  /** 累計被抽中並買回回池次數 */
  recycleCount: number;
  /** 招牌神卡方案：月租發放形式（現金 1.5% / 站內鑽石 2%） */
  rentCurrency: FlagshipRentCurrency;
  /** 招牌神卡方案：每月租金比例（現金 0.015 / 鑽石 0.02） */
  monthlyRentRate: number;
  /** 招牌神卡方案：月租封頂月數（預設 3 個月） */
  maxRentMonths: number;
  /** 已計提月租月數（0 ~ maxRentMonths） */
  rentMonthsAccrued: number;
  status: ConsignmentStatus;
  note?: string;
  /** 卡片總管即時狀態（由 API 同步，不覆寫鎖定之約定基準價） */
  liveAllCardValue?: number;
  liveAllCardSold?: boolean;
  soldAt?: string | null;
  daysSinceSold?: number | null;
  isSevenDayEligible?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
  settledAt?: string | null;
  lastRecycledAt?: string | null;
}

export const CONSIGNMENT_PLANS = {
  standard_cycle: {
    id: 'standard_cycle' as const,
    name: '方案 A｜標準循環寄售',
    enName: 'STANDARD CYCLE',
    badge: '主力推薦・零月租風險',
    target: 'B 賞以下全品項 ＋ NT$8,000 以上一般 A 賞',
    payoutRate: 0.9,
    minRecycleValue: 8000,
    recycleBonusRate: 0.02,
    recycleBonusCapRate: 0.1,
    highlights: [
      '玩家申請實體出貨，或抽中停留收藏庫滿 7 天未賣回，即實領 90% 核定卡價',
      'A 賞（NT$8,000+）每次由玩家抽中並買回回池，額外加發 +2% 循環分紅',
      '循環分紅最高累積至 10%（加計成交實領最高達 100% 原價）',
      '0 上架費、0 退卡費，賣不掉不收任何費用',
    ],
  },
  flagship_rent: {
    id: 'flagship_rent' as const,
    name: '方案 B｜招牌神卡邀請制',
    enName: 'FLAGSHIP SPOTLIGHT',
    badge: '邀請審核・NT$20,000+ 門面卡',
    target: '經平台審核通過之 NT$20,000 以上熱門看板神卡',
    payoutRate: 0.9,
    minFlagshipValue: 20000,
    cashMonthlyRate: 0.015,
    diamondMonthlyRate: 0.02,
    maxRentMonths: 3,
    highlights: [
      '玩家申請實體出貨，或抽中停留收藏庫滿 7 天未賣回，即實領 90% 核定卡價',
      '每月展示租金二選一：現金 1.5% ／ 站內鑽石 2%',
      '月租安全封頂 3 個月（最高 4.5% 現金或 6% 鑽石）',
      '滿 3 個月未成交停止計租，由雙方協商調價續約或免費退卡',
    ],
  },
} as const;

export const CONSIGNMENT_PROTECTION_RULES = [
  '結算時機以「玩家申請實體出貨」或「卡片被抽中後停留於玩家收藏庫滿 7 天未賣回」為準；7 天內若玩家買回則自動回池續售，不觸發成交結算（方案 A 照領 +2% 循環分紅）。',
  '基準卡價由雙方參考市場行情共同核定並鎖定，日後平台微調展示售價不影響原約定結算金額（調整基準價須經雙方同意）。',
  '卡主欲提前撤回卡片須提前 24 小時通知，並以平台完成後台下架且無玩家鎖定保護為準。',
] as const;

export const CONSIGNMENT_PITCH_TEMPLATE = `【P+Carder 許願池合作寄售方案】

🔥 零上架費、免包貨應付買家，卡片放上線自動曝光幫你賣！

📌 方案 A｜標準循環寄售（最推薦）
・適用卡片：B 賞以下全品項 ＋ NT$8,000 以上 A 賞
・成交實領：核定卡價 90%（玩家申請出貨，或抽中滿 7 天未賣回即視同成交撥款）
・A 賞加碼分紅（NT$8,000+）：卡片每次被抽中並賣回回池，額外再送 +2% 循環獎金（上限累積至 10%，最高總實領達 100%！）

👑 方案 B｜招牌神卡邀請制（審核制）
・適用卡片：NT$20,000 以上熱門球星門面神卡
・成交實領：核定卡價 90%
・每月招牌租金（二選一）：現金 1.5% ／ 站內鑽石 2%（封頂 3 個月，滿期可協商調價續約或免費退卡）

🛡️ 雙方保障約定
1. 結算以「玩家申請實體出貨」或「抽中後滿 7 天未賣回」為準（7 天內買回回池續售不算成交，A 賞照領 +2% 循環分紅，不怕玩家囤卡領不到錢）。
2. 基準卡價依行情雙方核定並鎖定，保障雙方權益。
3. 隨時可預約撤卡（提前 24 小時通知、完成下架即可無條件領回）。

有興趣合作直接把卡照跟預期行情傳給我，馬上幫你審核上架！`;

export interface ConsignmentFinancialSummary {
  basePayoutCash: number;
  recycleBonusCash: number;
  recycleBonusPct: number;
  recycleBonusCapCash: number;
  isRecycleCapped: boolean;
  rentCashAccrued: number;
  rentDiamondsAccrued: number;
  isRentCapped: boolean;
  totalCashDueOnShipment: number;
  totalDiamondsDue: number;
}

export function computeConsignmentFinancials(item: {
  agreedValue: number;
  payoutRate?: number;
  planType: ConsignmentPlanType;
  rewardTier?: string;
  recycleBonusRate?: number;
  recycleBonusCapRate?: number;
  recycleCount?: number;
  rentCurrency?: FlagshipRentCurrency;
  monthlyRentRate?: number;
  maxRentMonths?: number;
  rentMonthsAccrued?: number;
}): ConsignmentFinancialSummary {
  const val = Math.max(0, Math.round(Number(item.agreedValue) || 0));
  const payoutRate = Number.isFinite(Number(item.payoutRate)) ? Number(item.payoutRate) : 0.9;
  const basePayoutCash = Math.round(val * payoutRate);

  if (item.planType === 'flagship_rent') {
    const maxMonths = Math.max(1, Math.round(Number(item.maxRentMonths) || 3));
    const accruedMonths = Math.min(maxMonths, Math.max(0, Math.round(Number(item.rentMonthsAccrued) || 0)));
    const rentCurrency: FlagshipRentCurrency = item.rentCurrency === 'diamonds' ? 'diamonds' : 'cash';
    const rate =
      Number.isFinite(Number(item.monthlyRentRate)) && Number(item.monthlyRentRate) > 0
        ? Number(item.monthlyRentRate)
        : rentCurrency === 'diamonds'
        ? CONSIGNMENT_PLANS.flagship_rent.diamondMonthlyRate
        : CONSIGNMENT_PLANS.flagship_rent.cashMonthlyRate;
    const totalRentAmt = Math.round(val * rate * accruedMonths);
    const rentCashAccrued = rentCurrency === 'cash' ? totalRentAmt : 0;
    const rentDiamondsAccrued = rentCurrency === 'diamonds' ? totalRentAmt : 0;

    return {
      basePayoutCash,
      recycleBonusCash: 0,
      recycleBonusPct: 0,
      recycleBonusCapCash: 0,
      isRecycleCapped: false,
      rentCashAccrued,
      rentDiamondsAccrued,
      isRentCapped: accruedMonths >= maxMonths,
      totalCashDueOnShipment: basePayoutCash + rentCashAccrued,
      totalDiamondsDue: rentDiamondsAccrued,
    };
  }

  // 標準循環寄售：僅 A 賞且核定原價 >= 8,000 享有回池循環分紅
  const eligibleForRecycle =
    (item.rewardTier === 'A' || !item.rewardTier) && val >= CONSIGNMENT_PLANS.standard_cycle.minRecycleValue;
  const bonusRate = Number.isFinite(Number(item.recycleBonusRate))
    ? Number(item.recycleBonusRate)
    : CONSIGNMENT_PLANS.standard_cycle.recycleBonusRate;
  const capRate = Number.isFinite(Number(item.recycleBonusCapRate))
    ? Number(item.recycleBonusCapRate)
    : CONSIGNMENT_PLANS.standard_cycle.recycleBonusCapRate;
  const recycleCount = Math.max(0, Math.round(Number(item.recycleCount) || 0));

  const effectivePct = eligibleForRecycle ? Math.min(capRate, recycleCount * bonusRate) : 0;
  const recycleBonusCash = Math.round(val * effectivePct);
  const recycleBonusCapCash = eligibleForRecycle ? Math.round(val * capRate) : 0;

  return {
    basePayoutCash,
    recycleBonusCash,
    recycleBonusPct: Math.round(effectivePct * 1000) / 10,
    recycleBonusCapCash,
    isRecycleCapped: eligibleForRecycle && effectivePct >= capRate,
    rentCashAccrued: 0,
    rentDiamondsAccrued: 0,
    isRentCapped: false,
    totalCashDueOnShipment: basePayoutCash + recycleBonusCash,
    totalDiamondsDue: 0,
  };
}
