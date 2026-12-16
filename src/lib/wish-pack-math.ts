import type {
  WishCardProbability,
  WishPackCalculation,
  WishPriceTier,
} from '@/types/wish-pack';

/**
 * P+Carder 許願自組卡包（Wish Pack）v2 核心數學引擎
 *
 * 定案參數：
 * - A 賞池：1～10 張、總值上限 NT$150,000、越貴越難中（價值反比權重）
 * - 單抽價：NT$99 ～ NT$10,000
 * - 返獎預算（目標 RTP 70% / 平台毛利 >= 30%）：
 *   - 隨機 A 賞 λ = 15%
 *   - 許願能量 a = 25%（4.0x 保底，可兌換池內任一張）
 *   - B 賞 = 12%（平均 4P，固定機率 3.0%）
 *   - C 賞 = 10%（平均 1.25P，固定機率 8.0%）
 *   - D 賞 = 8%（剩餘機率，保底小卡）
 * - 許願能量：全站跨池通用、90 天滾動展延
 */
export const WISH_PACK_CONFIG = {
  MIN_CARDS: 1,
  MAX_CARDS: 10,
  MAX_TOTAL_VALUE: 150_000,
  MIN_PRICE: 99,
  MAX_PRICE: 30_000,
  MAX_EQUIVALENT_DRAWS: 300,
  LAMBDA_A: 0.15,
  LAMBDA_B: 0.12,
  LAMBDA_C: 0.10,
  ENERGY_RATE: 0.20,
  PROB_B: 0.03,
  PROB_C: 0.08,
  MAX_PROB_A: 0.25, // 單抽 A 賞總機率安全上限
  MAX_PROB_B: 0.25, // 單抽 B 賞機率安全上限
  MAX_PROB_C: 0.35, // 單抽 C 賞機率安全上限
  MIN_PROB_D: 0.15, // 單抽 D 賞最低保留機率
  DEFAULT_AVG_B: 5000,
  DEFAULT_AVG_C: 1500,
  ENERGY_EXPIRE_DAYS: 90,
  PRICE_TIERS: {
    light: { label: '輕量檔', min: 99, max: 499 },
    mid: { label: '進階檔', min: 500, max: 2999 },
    high: { label: '頂級檔', min: 3000, max: 10000 },
  },
} as const;

export interface WishMathCardInput {
  id: string;
  title: string;
  value: number;
}

export function getPriceTier(singlePrice: number): WishPriceTier {
  if (singlePrice < 500) return 'light';
  if (singlePrice < 3000) return 'mid';
  return 'high';
}

export function validateSelectedCards(cards: WishMathCardInput[]): {
  ok: boolean;
  error?: string;
  totalValue: number;
} {
  if (!Array.isArray(cards) || cards.length < WISH_PACK_CONFIG.MIN_CARDS) {
    return { ok: false, error: '請至少挑選 1 張 A 賞卡片。', totalValue: 0 };
  }
  if (cards.length > WISH_PACK_CONFIG.MAX_CARDS) {
    return {
      ok: false,
      error: `A 賞池最多只能挑選 ${WISH_PACK_CONFIG.MAX_CARDS} 張卡片。`,
      totalValue: 0,
    };
  }

  const seen = new Set<string>();
  let totalValue = 0;

  for (const c of cards) {
    if (!c || !c.id || seen.has(c.id)) {
      return { ok: false, error: '挑選的卡片包含無效或重複項目。', totalValue: 0 };
    }
    seen.add(c.id);
    const v = Number(c.value);
    if (!Number.isFinite(v) || v <= 0) {
      return { ok: false, error: `卡片「${c.title || c.id}」估值異常。`, totalValue: 0 };
    }
    totalValue += v;
  }

  if (totalValue > WISH_PACK_CONFIG.MAX_TOTAL_VALUE) {
    return {
      ok: false,
      error: `A 賞池總價值不可超過 NT$${WISH_PACK_CONFIG.MAX_TOTAL_VALUE.toLocaleString()}（目前 NT$${totalValue.toLocaleString()}）。`,
      totalValue,
    };
  }

  return { ok: true, totalValue };
}

/**
 * 計算調和平均數 E = n / Σ(1 / v_i)
 */
export function computeHarmonicMean(cards: WishMathCardInput[]): number {
  const sumInv = cards.reduce((acc, c) => acc + 1 / Number(c.value), 0);
  if (sumInv <= 0) return 0;
  return cards.length / sumInv;
}

/**
 * 取得此 A 賞組合的合法單抽金額區間 [minPrice, maxPrice]
 * - 下限：不低於 99 元，且不低於 ceil(E / (300 * λ))（對應 300 抽等效門檻）
 * - 上限：不高於 10,000 元，且不高於 floor(MAX_PROB_A * E / λ)（避免 pA 超過 25%）
 */
export function getLegalPriceRange(cards: WishMathCardInput[]): {
  minPrice: number;
  maxPrice: number;
  harmonicMean: number;
} {
  const harmonicMean = computeHarmonicMean(cards);
  const minByDraws = Math.ceil(
    harmonicMean / (WISH_PACK_CONFIG.MAX_EQUIVALENT_DRAWS * WISH_PACK_CONFIG.LAMBDA_A)
  );
  const maxByProb = Math.floor(
    (WISH_PACK_CONFIG.MAX_PROB_A * harmonicMean) / WISH_PACK_CONFIG.LAMBDA_A
  );

  const minPrice = Math.min(
    WISH_PACK_CONFIG.MAX_PRICE,
    Math.max(WISH_PACK_CONFIG.MIN_PRICE, minByDraws)
  );
  const maxPrice = Math.max(
    minPrice,
    Math.min(WISH_PACK_CONFIG.MAX_PRICE, maxByProb)
  );

  return { minPrice, maxPrice, harmonicMean };
}

export interface WishPackRtpConfig {
  lambdaA: number;    // 預設 0.15 (15%)
  lambdaB: number;    // 預設 0.12 (12%)
  lambdaC: number;    // 預設 0.10 (10%)
  lambdaD: number;    // 預設 0.08 (8%)
  energyRate: number; // 預設 0.20 (20%)
}

export const DEFAULT_WISH_PACK_RTP: WishPackRtpConfig = {
  lambdaA: 0.15,
  lambdaB: 0.12,
  lambdaC: 0.10,
  lambdaD: 0.08,
  energyRate: 0.20,
};

export function normalizeWishPackRtp(raw?: Partial<WishPackRtpConfig> | null): WishPackRtpConfig {
  const clamp = (v: unknown, fallback: number, max = 0.5) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > max) return fallback;
    return Math.round(n * 10000) / 10000;
  };
  return {
    lambdaA: clamp(raw?.lambdaA, DEFAULT_WISH_PACK_RTP.lambdaA, 0.5),
    lambdaB: clamp(raw?.lambdaB, DEFAULT_WISH_PACK_RTP.lambdaB, 0.4),
    lambdaC: clamp(raw?.lambdaC, DEFAULT_WISH_PACK_RTP.lambdaC, 0.4),
    lambdaD: clamp(raw?.lambdaD, DEFAULT_WISH_PACK_RTP.lambdaD, 0.3),
    energyRate: clamp(raw?.energyRate, DEFAULT_WISH_PACK_RTP.energyRate, 0.5),
  };
}

export interface SharedPoolAverages {
  avgBValue?: number;
  avgCValue?: number;
  avgDValue?: number;
}

/**
 * 計算統一 B / C / D 賞共用池的「調和平均數」（搭配價值反比抽卡權重，期望值精準無誤差）
 */
export function computeSharedPoolAverages(
  items: { rewardTier: string; value: number; stock?: number }[]
): { avgBValue: number; avgCValue: number; avgDValue: number } {
  const harmonicOf = (vals: number[], fallback: number): number => {
    const valid = vals.filter((v) => Number.isFinite(v) && v > 0);
    if (valid.length === 0) return fallback;
    const sumInv = valid.reduce((acc, v) => acc + 1 / v, 0);
    return sumInv > 0 ? Math.round(valid.length / sumInv) : fallback;
  };

  const bVals = items
    .filter((i) => i.rewardTier === 'B' && i.value > 0 && (i.stock === undefined || i.stock === -1 || i.stock > 0))
    .map((i) => Number(i.value));
  const cVals = items
    .filter((i) => i.rewardTier === 'C' && i.value > 0 && (i.stock === undefined || i.stock === -1 || i.stock > 0))
    .map((i) => Number(i.value));
  const dVals = items
    .filter((i) => i.rewardTier === 'D' && i.value > 40 && (i.stock === undefined || i.stock === -1 || i.stock > 0))
    .map((i) => Number(i.value));

  return {
    avgBValue: harmonicOf(bVals, WISH_PACK_CONFIG.DEFAULT_AVG_B),
    avgCValue: harmonicOf(cVals, WISH_PACK_CONFIG.DEFAULT_AVG_C),
    avgDValue: harmonicOf(dVals, 250),
  };
}

/**
 * 計算落入 D 賞時，抽中「D 賞實體小卡（NT$100~599）」的條件機率（其餘為隨機球員普/特卡保底）
 * 單抽價越低，保底普/特卡機率越高（確保 99 鑽絕不虧本）；單抽價越高，出實體小卡機率越高
 */
export function computeDPhysicalCardProb(
  singlePrice: number,
  probD: number,
  avgDValue: number,
  lambdaD: number = DEFAULT_WISH_PACK_RTP.lambdaD
): number {
  const safeDVal = Math.max(50, Number(avgDValue) || 250);
  const safeProbD = Math.max(WISH_PACK_CONFIG.MIN_PROB_D, Number(probD) || 0.5);
  const raw = (lambdaD * singlePrice) / (safeProbD * safeDVal);
  return Math.max(0.01, Math.min(0.75, raw));
}

/**
 * 通用價值反比權重抽取（適用於 A / B / C / D 全賞別：越貴的卡權重越低、越便宜的卡權重越高）
 */
export function pickWeightedByInverseValue<T extends { value: number }>(items: T[], u: number): T {
  if (items.length <= 1) return items[0];
  const safeVal = (v: number) => Math.max(1, Number(v) || 1);
  const sumInv = items.reduce((acc, item) => acc + 1 / safeVal(item.value), 0);
  let cumulative = 0;
  for (let i = 0; i < items.length; i++) {
    cumulative += (1 / safeVal(items[i].value)) / sumInv;
    if (u < cumulative) return items[i];
  }
  return items[items.length - 1];
}

/**
 * 定價模式：由單抽金額 P 計算各卡機率與許願能量（B / C 賞機率隨 P 線性提升，毛利鎖定 >= 30%）
 */
export function calculateWishPackByPrice(
  cards: WishMathCardInput[],
  rawSinglePrice: number,
  sharedAvg?: SharedPoolAverages,
  rawRtp?: Partial<WishPackRtpConfig> | null
): WishPackCalculation {
  const validation = validateSelectedCards(cards);
  if (!validation.ok) {
    throw new Error(validation.error || 'A 賞池設定無效');
  }

  const rtp = normalizeWishPackRtp(rawRtp);
  const { minPrice, maxPrice, harmonicMean } = getLegalPriceRange(cards);
  const singlePrice = Math.max(
    minPrice,
    Math.min(maxPrice, Math.round(Number(rawSinglePrice) || minPrice))
  );

  const avgB = Math.max(100, Number(sharedAvg?.avgBValue) || WISH_PACK_CONFIG.DEFAULT_AVG_B);
  const avgC = Math.max(50, Number(sharedAvg?.avgCValue) || WISH_PACK_CONFIG.DEFAULT_AVG_C);

  const probA = Math.min(
    WISH_PACK_CONFIG.MAX_PROB_A,
    (rtp.lambdaA * singlePrice) / harmonicMean
  );
  let probB = Math.min(
    WISH_PACK_CONFIG.MAX_PROB_B,
    (rtp.lambdaB * singlePrice) / avgB
  );
  let probC = Math.min(
    WISH_PACK_CONFIG.MAX_PROB_C,
    (rtp.lambdaC * singlePrice) / avgC
  );

  // 確保 A + B + C 不超過 (1 - MIN_PROB_D)，避免 D 賞被歸零
  const maxBC = Math.max(0, 1 - WISH_PACK_CONFIG.MIN_PROB_D - probA);
  if (probB + probC > maxBC && probB + probC > 0) {
    const scale = maxBC / (probB + probC);
    probB *= scale;
    probC *= scale;
  }
  const probD = Math.max(0, 1 - probA - probB - probC);

  // 每抽未中 A 賞獲得的能量（四捨五入至小數點後 2 位，避免浮點誤差）
  const energyPerMiss = Math.round(rtp.energyRate * singlePrice * 100) / 100;

  const sumInv = cards.reduce((acc, c) => acc + 1 / Number(c.value), 0);
  const cardProbs: WishCardProbability[] = cards.map((c) => {
    const v = Number(c.value);
    const weight = (1 / v) / sumInv;
    const probability = probA * weight;
    const redeemDraws = energyPerMiss > 0 ? Math.ceil(v / energyPerMiss) : 0;
    return {
      cardId: c.id,
      title: c.title,
      value: v,
      weight,
      probability,
      redeemDraws,
    };
  });

  return {
    singlePrice,
    minPrice,
    maxPrice,
    totalSelectedValue: validation.totalValue,
    harmonicMeanValue: harmonicMean,
    priceTier: getPriceTier(singlePrice),
    probA,
    probB,
    probC,
    probD,
    energyPerMiss,
    cards: cardProbs,
  };
}

/**
 * 定率模式：由玩家目標 A 賞總機率 targetProbA（0 ~ 0.25）反推單抽金額 P
 */
export function calculateWishPackByProb(
  cards: WishMathCardInput[],
  targetProbA: number,
  sharedAvg?: SharedPoolAverages,
  rawRtp?: Partial<WishPackRtpConfig> | null
): WishPackCalculation {
  const validation = validateSelectedCards(cards);
  if (!validation.ok) {
    throw new Error(validation.error || 'A 賞池設定無效');
  }
  const rtp = normalizeWishPackRtp(rawRtp);
  const { minPrice, maxPrice, harmonicMean } = getLegalPriceRange(cards);
  const clampedProb = Math.max(0.001, Math.min(WISH_PACK_CONFIG.MAX_PROB_A, Number(targetProbA) || 0.01));
  const rawPrice = Math.round((clampedProb * harmonicMean) / Math.max(0.01, rtp.lambdaA));
  const finalPrice = Math.max(minPrice, Math.min(maxPrice, rawPrice));
  return calculateWishPackByPrice(cards, finalPrice, sharedAvg, rtp);
}

/**
 * 小資直抽 B / C / D 賞模式（不放 A 賞，單抽 99～10,000 鑽）
 * 將原本隨機 A 賞預算（lambdaA）依 55% / 45% 灌入 B 賞與 C 賞，大幅提高中獎率且平台毛利仍鎖定 >= 30%
 */
export function calculateBudgetBcdPack(
  rawSinglePrice: number,
  sharedAvg?: SharedPoolAverages,
  rawRtp?: Partial<WishPackRtpConfig> | null
): WishPackCalculation {
  const rtp = normalizeWishPackRtp(rawRtp);
  const avgB = Math.max(100, Number(sharedAvg?.avgBValue) || WISH_PACK_CONFIG.DEFAULT_AVG_B);
  const avgC = Math.max(50, Number(sharedAvg?.avgCValue) || WISH_PACK_CONFIG.DEFAULT_AVG_C);

  const boostedLambdaB = rtp.lambdaB + rtp.lambdaA * 0.55;
  const boostedLambdaC = rtp.lambdaC + rtp.lambdaA * 0.45;

  // 動態封頂：剛好在 B 賞達 25% 上限（或 C 賞達上限）時的鑽石價格，避免玩家多付卻沒增加機率
  const maxPriceByB = Math.floor((WISH_PACK_CONFIG.MAX_PROB_B * avgB) / boostedLambdaB);
  const maxPriceByC = Math.floor((WISH_PACK_CONFIG.MAX_PROB_C * avgC) / boostedLambdaC);
  const minPrice = WISH_PACK_CONFIG.MIN_PRICE;
  const maxPrice = Math.max(
    minPrice,
    Math.min(WISH_PACK_CONFIG.MAX_PRICE, Math.max(maxPriceByB, maxPriceByC))
  );

  const singlePrice = Math.max(
    minPrice,
    Math.min(maxPrice, Math.round(Number(rawSinglePrice) || minPrice))
  );

  let probB = Math.min(WISH_PACK_CONFIG.MAX_PROB_B, (boostedLambdaB * singlePrice) / avgB);
  let probC = Math.min(WISH_PACK_CONFIG.MAX_PROB_C, (boostedLambdaC * singlePrice) / avgC);

  const maxBC = Math.max(0, 1 - WISH_PACK_CONFIG.MIN_PROB_D);
  if (probB + probC > maxBC && probB + probC > 0) {
    const scale = maxBC / (probB + probC);
    probB *= scale;
    probC *= scale;
  }
  const probD = Math.max(0, 1 - probB - probC);
  const energyPerMiss = Math.round(rtp.energyRate * singlePrice * 100) / 100;

  return {
    singlePrice,
    minPrice,
    maxPrice,
    totalSelectedValue: 0,
    harmonicMeanValue: 0,
    priceTier: getPriceTier(singlePrice),
    probA: 0,
    probB,
    probC,
    probD,
    energyPerMiss,
    cards: [],
  };
}

/**
 * 小資定率模式：由玩家目標 B 賞機率（最高 25%）反推精準鑽石報價
 */
export function calculateBudgetBcdByProb(
  targetProbB: number,
  sharedAvg?: SharedPoolAverages,
  rawRtp?: Partial<WishPackRtpConfig> | null
): WishPackCalculation {
  const rtp = normalizeWishPackRtp(rawRtp);
  const avgB = Math.max(100, Number(sharedAvg?.avgBValue) || WISH_PACK_CONFIG.DEFAULT_AVG_B);
  const boostedLambdaB = rtp.lambdaB + rtp.lambdaA * 0.55;
  const clampedProbB = Math.max(0.005, Math.min(WISH_PACK_CONFIG.MAX_PROB_B, Number(targetProbB) || 0.05));
  const rawPrice = Math.round((clampedProbB * avgB) / boostedLambdaB);
  return calculateBudgetBcdPack(rawPrice, sharedAvg, rawRtp);
}

/**
 * 依反比權重從 A 賞池抽出 1 張卡（u 須為 [0, 1) 之均勻亂數）
 */
export function pickWeightedACard<T extends WishMathCardInput>(cards: T[], u: number): T {
  if (cards.length === 1) return cards[0];
  const sumInv = cards.reduce((acc, c) => acc + 1 / Number(c.value), 0);
  let cumulative = 0;
  for (let i = 0; i < cards.length; i++) {
    cumulative += (1 / Number(cards[i].value)) / sumInv;
    if (u < cumulative) return cards[i];
  }
  return cards[cards.length - 1];
}

/**
 * 計算 90 天滾動展延後的到期時間
 */
export function getNextEnergyExpiryDate(now: Date = new Date()): Date {
  return new Date(now.getTime() + WISH_PACK_CONFIG.ENERGY_EXPIRE_DAYS * 24 * 60 * 60 * 1000);
}
