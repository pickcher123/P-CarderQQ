import type {
  WishCardProbability,
  WishDifficulty,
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
  MAX_TOTAL_VALUE: 150_000, // 許願池總值上限 NT$150,000
  ADVANCED_MAX_TOTAL_VALUE: 150_000, // 必中對決總值上限 NT$150,000
  BEGINNER_MAX_CARDS: 10, // 最多挑選 10 張
  BEGINNER_MAX_TOTAL_VALUE: 150_000, // 統一總值上限 NT$150,000
  BEGINNER_TARGET_LAMBDA: 0.35, // 初級目標 B＋C 預算 35%（無副獎 C 賞，純搭實體 D 賞保底）
  BEGINNER_MAX_PRICE: 3_000, // 狙擊模式（初級）單抽最高上限 3,000 鑽
  MIN_PRICE: 100,
  PRICE_STEP: 50,
  MAX_PRICE: 3_000, // 狙擊模式（選卡抽大獎）單抽最高上限 3,000 鑽
  MAX_EQUIVALENT_DRAWS: 300,
  LAMBDA_A: 0.25,
  LAMBDA_B: 0.12,
  LAMBDA_C: 0.10,
  ENERGY_RATE: 0.10,
  PROB_B: 0.03,
  PROB_C: 0.08,
  MAX_PROB_A: 0.35, // 自由混搭含 A 賞單抽目標總機率安全上限（35%，仍嚴格鎖死 lambdaA = 25% 預算）
  MAX_PROB_BEGINNER_B: 0.50, // 初級單抽自選 B＋C 賞機率安全上限（50%，確保純選 C 賞亦有寬裕滑桿空間）
  FRONTEND_PRICE_MARKUP: 1.10, // 前台對外顯示卡價（檯面價）= 後台原始成本價 +10%
  BUYBACK_RATE: 0.90, // 站內買回折數 = 前台檯面價 × 90%
  MAX_PROB_ADVANCED_A: 0.90, // 高級單抽單張卡片最高機率上限 90%（合計 100%）
  ADVANCED_CUSTOM_RTP: 0.95, // 高級場 A+B 賞實卡牌面返獎率 95%（搭配 +10% 牌面價，真實毛利 ~13.6%，不另發 P+ 紅利）
  ADVANCED_MIN_CARDS: 2, // 高級場最少需選 2 張卡（合計 100%，單張最高 90%）
  ADVANCED_MIN_SINGLE_PROB_PCT: 1, // 高級場單張最低 1%
  ADVANCED_MAX_SINGLE_PROB_PCT: 90, // 高級場單張最高 90%
  ADVANCED_LAMBDA_A: 0.75, // 舊版相容常數
  ADVANCED_LAMBDA_D: 0.03,
  MAX_PROB_B: 0.25, // 單抽 B 賞機率安全上限
  DISCOUNT_3_DRAWS: 0.97, // 3 抽 97 折
  DISCOUNT_10_DRAWS: 0.95, // 10 抽 95 折
  MAX_PROB_C: 0.35, // 單抽 C 賞機率安全上限
  MIN_PROB_D: 0.15, // 單抽 D 賞最低保留機率
  DEFAULT_AVG_B: 5000,
  DEFAULT_AVG_C: 1500,
  ENERGY_EXPIRE_DAYS: 90,
  PRICE_TIERS: {
    light: { label: '輕量檔', min: 100, max: 499 },
    mid: { label: '進階檔', min: 500, max: 1999 },
    high: { label: '頂級檔', min: 2000, max: 3000 },
  },
} as const;

export const WISH_PRICE_STEP = WISH_PACK_CONFIG.PRICE_STEP;

export function ceilToPriceStep(value: number, step: number = WISH_PRICE_STEP): number {
  if (!Number.isFinite(value) || value <= 0) return step;
  return Math.ceil(value / step) * step;
}

export function floorToPriceStep(value: number, step: number = WISH_PRICE_STEP): number {
  if (!Number.isFinite(value) || value <= 0) return step;
  return Math.max(step, Math.floor(value / step) * step);
}

export function snapToPriceStep(
  value: number,
  minPrice: number,
  maxPrice: number,
  step: number = WISH_PRICE_STEP
): number {
  const safeMin = ceilToPriceStep(minPrice, step);
  const safeMax = Math.max(safeMin, floorToPriceStep(maxPrice, step));
  const base = Number.isFinite(value) && value > 0 ? value : safeMin;
  const snapped = Math.round(base / step) * step;
  return Math.max(safeMin, Math.min(safeMax, snapped));
}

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

export function getBeginnerTargetLambda(rtp: WishPackRtpConfig): number {
  return Math.min(WISH_PACK_CONFIG.BEGINNER_TARGET_LAMBDA, Math.max(0.05, rtp.lambdaA + rtp.lambdaB));
}

export function getMaxTotalValueForDifficulty(difficulty: WishDifficulty = 'intermediate'): number {
  if (difficulty === 'beginner') return WISH_PACK_CONFIG.BEGINNER_MAX_TOTAL_VALUE;
  if (difficulty === 'advanced') return WISH_PACK_CONFIG.ADVANCED_MAX_TOTAL_VALUE;
  return WISH_PACK_CONFIG.MAX_TOTAL_VALUE;
}

export function validateSelectedCards(
  cards: WishMathCardInput[],
  difficulty: WishDifficulty = 'intermediate'
): {
  ok: boolean;
  error?: string;
  totalValue: number;
} {
  const maxAllowed = difficulty === 'beginner' ? WISH_PACK_CONFIG.BEGINNER_MAX_CARDS : WISH_PACK_CONFIG.MAX_CARDS;
  const maxTotalValue = getMaxTotalValueForDifficulty(difficulty);
  const label = difficulty === 'beginner' ? 'B / C 賞' : 'A 賞';
  if (!Array.isArray(cards) || cards.length < WISH_PACK_CONFIG.MIN_CARDS) {
    return { ok: false, error: `請至少挑選 1 張 ${label}卡片。`, totalValue: 0 };
  }
  if (cards.length > maxAllowed) {
    return {
      ok: false,
      error: `${label}池最多只能挑選 ${maxAllowed} 張卡片。`,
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

  if (totalValue > maxTotalValue) {
    return {
      ok: false,
      error: `${label}池總價值不可超過 NT$${maxTotalValue.toLocaleString()}（目前 NT$${totalValue.toLocaleString()}）。`,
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
 * 取得此目標組合在指定難度下的合法單抽金額區間 [minPrice, maxPrice]
 * - beginner（初級）：單選 1 張 B 賞，預算 = lambdaA + lambdaB (27%)，最高機率 30%，上限 10,000 鑽
 * - intermediate（中級）：1~10 張 A 賞，預算 = lambdaA (15%)，最高機率 25%，上限 30,000 鑽
 * - advanced（高級・方案 A）：1~10 張 A 賞，預算 = 75%，最高機率 70%，單抽金額無硬性上限（隨卡片價值自動對應 70%）
 */
export function getLegalPriceRange(
  cards: WishMathCardInput[],
  difficulty: WishDifficulty = 'intermediate',
  rawRtp?: Partial<WishPackRtpConfig> | null
): {
  minPrice: number;
  maxPrice: number;
  harmonicMean: number;
} {
  const rtp = normalizeWishPackRtp(rawRtp);
  const harmonicMean = computeHarmonicMean(cards);

  if (difficulty === 'advanced') {
    const lambdaA = WISH_PACK_CONFIG.ADVANCED_LAMBDA_A;
    const minByDraws = Math.ceil(harmonicMean / (WISH_PACK_CONFIG.MAX_EQUIVALENT_DRAWS * lambdaA));
    const maxByProb = Math.floor((WISH_PACK_CONFIG.MAX_PROB_ADVANCED_A * harmonicMean) / lambdaA);
    const minPrice = ceilToPriceStep(Math.max(WISH_PACK_CONFIG.MIN_PRICE, minByDraws));
    const maxPrice = Math.max(minPrice, floorToPriceStep(maxByProb));
    return { minPrice, maxPrice, harmonicMean };
  }

  if (difficulty === 'beginner') {
    const lambdaB = getBeginnerTargetLambda(rtp);
    const minByDraws = Math.ceil(harmonicMean / (WISH_PACK_CONFIG.MAX_EQUIVALENT_DRAWS * lambdaB));
    const maxByProb = Math.floor((WISH_PACK_CONFIG.MAX_PROB_BEGINNER_B * harmonicMean) / lambdaB);
    const cap = WISH_PACK_CONFIG.BEGINNER_MAX_PRICE;
    const minPrice = Math.min(cap, ceilToPriceStep(Math.max(WISH_PACK_CONFIG.MIN_PRICE, minByDraws)));
    const maxPrice = Math.max(minPrice, floorToPriceStep(Math.min(cap, maxByProb)));
    return { minPrice, maxPrice, harmonicMean };
  }

  const minByDraws = Math.ceil(
    harmonicMean / (WISH_PACK_CONFIG.MAX_EQUIVALENT_DRAWS * Math.max(0.01, rtp.lambdaA))
  );
  const maxByProb = Math.floor(
    (WISH_PACK_CONFIG.MAX_PROB_A * harmonicMean) / Math.max(0.01, rtp.lambdaA)
  );

  const minPrice = Math.min(
    WISH_PACK_CONFIG.MAX_PRICE,
    ceilToPriceStep(Math.max(WISH_PACK_CONFIG.MIN_PRICE, minByDraws))
  );
  const maxPrice = Math.max(
    minPrice,
    floorToPriceStep(Math.min(WISH_PACK_CONFIG.MAX_PRICE, maxByProb))
  );

  return { minPrice, maxPrice, harmonicMean };
}

export interface WishPackRtpConfig {
  lambdaA: number;    // 預設 0.15 (15%)
  lambdaB: number;    // 預設 0.12 (12%)
  lambdaC: number;    // 預設 0.10 (10%)
  lambdaD: number;    // 預設 0.08 (8%)
  energyRate: number; // 預設 0.20 (20%)
  enableRandomFillerCards?: boolean; // 是否啟用 10/40 鑽隨機球員普／特卡（false = 100% 實體 D 賞卡並動態拉高最低單抽價）
}

export const DEFAULT_WISH_PACK_RTP: WishPackRtpConfig = {
  lambdaA: 0.25,
  lambdaB: 0.12,
  lambdaC: 0.10,
  lambdaD: 0.08,
  energyRate: 0.10,
  enableRandomFillerCards: true,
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
    enableRandomFillerCards: raw?.enableRandomFillerCards !== false,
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
  lambdaD: number = DEFAULT_WISH_PACK_RTP.lambdaD,
  enableRandomFillerCards: boolean = true
): number {
  if (!enableRandomFillerCards) return 1;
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
 * 定價模式：由單抽金額 P 與難度計算各卡機率與許願能量
 */
export function calculateWishPackByPrice(
  cards: WishMathCardInput[],
  rawSinglePrice: number,
  sharedAvg?: SharedPoolAverages,
  rawRtp?: Partial<WishPackRtpConfig> | null,
  difficulty: WishDifficulty = 'intermediate'
): WishPackCalculation {
  const validation = validateSelectedCards(cards, difficulty);
  if (!validation.ok) {
    throw new Error(validation.error || '目標池設定無效');
  }

  const rtp = normalizeWishPackRtp(rawRtp);
  const { minPrice: baseMinPrice, maxPrice: baseMaxPrice, harmonicMean } = getLegalPriceRange(cards, difficulty, rtp);
  const avgD = Math.max(50, Number(sharedAvg?.avgDValue) || 250);
  const noFillerFloor =
    rtp.enableRandomFillerCards === false
      ? ceilToPriceStep(Math.ceil(avgD / 0.5))
      : WISH_PACK_CONFIG.MIN_PRICE;
  const minPrice = Math.max(baseMinPrice, noFillerFloor);
  const maxPrice = Math.max(minPrice, baseMaxPrice);
  const singlePrice = snapToPriceStep(Number(rawSinglePrice) || minPrice, minPrice, maxPrice);

  const avgB = Math.max(100, Number(sharedAvg?.avgBValue) || WISH_PACK_CONFIG.DEFAULT_AVG_B);
  const avgC = Math.max(50, Number(sharedAvg?.avgCValue) || WISH_PACK_CONFIG.DEFAULT_AVG_C);

  let probA = 0;
  let probB = 0;
  let probC = 0;
  let probD = 0;
  let energyPerMiss = 0;
  let targetProbTotal = 0;

  if (difficulty === 'beginner') {
    // 初級場：自由混搭 B＋C 賞（1～10 張、上限 NT$50,000），副獎純留實體 D 賞保底（無重複副獎 C 賞）
    const lambdaTarget = getBeginnerTargetLambda(rtp);
    probA = 0;
    probB = Math.min(WISH_PACK_CONFIG.MAX_PROB_BEGINNER_B, (lambdaTarget * singlePrice) / harmonicMean);
    probC = 0;
    probD = Math.max(0, 1 - probB);
    energyPerMiss = Math.round(rtp.energyRate * singlePrice * 100) / 100;
    targetProbTotal = probB;
  } else if (difficulty === 'advanced') {
    probA = Math.min(
      WISH_PACK_CONFIG.MAX_PROB_ADVANCED_A,
      (WISH_PACK_CONFIG.ADVANCED_LAMBDA_A * singlePrice) / harmonicMean
    );
    probB = 0;
    probC = 0;
    probD = Math.max(0, 1 - probA);
    energyPerMiss = 0; // 改由全站會員等級消費回饋統一發放 P+ 紅利
    targetProbTotal = probA;
  } else {
    probA = Math.min(
      WISH_PACK_CONFIG.MAX_PROB_A,
      (rtp.lambdaA * singlePrice) / harmonicMean
    );
    probB = Math.min(
      WISH_PACK_CONFIG.MAX_PROB_B,
      (rtp.lambdaB * singlePrice) / avgB
    );
    probC = Math.min(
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
    probD = Math.max(0, 1 - probA - probB - probC);
    energyPerMiss = Math.round(rtp.energyRate * singlePrice * 100) / 100;
    targetProbTotal = probA;
  }

  const sumInv = cards.reduce((acc, c) => acc + 1 / Number(c.value), 0);
  const cardProbs: WishCardProbability[] = cards.map((c) => {
    const v = Number(c.value);
    const weight = (1 / v) / sumInv;
    const probability = targetProbTotal * weight;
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
 * 定率模式：由玩家目標機率（初級最高 30% / 中級最高 25% / 高級最高 70%）反推單抽金額 P
 */
export function calculateWishPackByProb(
  cards: WishMathCardInput[],
  targetProb: number,
  sharedAvg?: SharedPoolAverages,
  rawRtp?: Partial<WishPackRtpConfig> | null,
  difficulty: WishDifficulty = 'intermediate'
): WishPackCalculation {
  const validation = validateSelectedCards(cards, difficulty);
  if (!validation.ok) {
    throw new Error(validation.error || '目標池設定無效');
  }
  const rtp = normalizeWishPackRtp(rawRtp);
  const { minPrice, maxPrice, harmonicMean } = getLegalPriceRange(cards, difficulty, rtp);
  const maxProb =
    difficulty === 'advanced'
      ? WISH_PACK_CONFIG.MAX_PROB_ADVANCED_A
      : difficulty === 'beginner'
      ? WISH_PACK_CONFIG.MAX_PROB_BEGINNER_B
      : WISH_PACK_CONFIG.MAX_PROB_A;
  const lambdaTarget =
    difficulty === 'advanced'
      ? WISH_PACK_CONFIG.ADVANCED_LAMBDA_A
      : difficulty === 'beginner'
      ? getBeginnerTargetLambda(rtp)
      : Math.max(0.01, rtp.lambdaA);

  const clampedProb = Math.max(0.0001, Math.min(maxProb, Number(targetProb) || 0.01));
  const rawPrice = (clampedProb * harmonicMean) / lambdaTarget;
  const finalPrice = snapToPriceStep(rawPrice, minPrice, maxPrice);
  return calculateWishPackByPrice(cards, finalPrice, sharedAvg, rtp, difficulty);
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
    floorToPriceStep(Math.min(WISH_PACK_CONFIG.MAX_PRICE, Math.max(maxPriceByB, maxPriceByC)))
  );

  const singlePrice = snapToPriceStep(Number(rawSinglePrice) || minPrice, minPrice, maxPrice);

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

/**
 * 計算連抽總消耗鑽石（1 抽原價、3 抽 97 折、10 抽 95 折）
 */
export function getWishDrawTotalCost(singlePrice: number, drawCount: number): number {
  const safePrice = Math.max(0, Math.round(Number(singlePrice) || 0));
  const safeCount = Math.max(1, Math.round(Number(drawCount) || 1));
  if (safeCount === 3) {
    return Math.round(safePrice * 3 * WISH_PACK_CONFIG.DISCOUNT_3_DRAWS);
  }
  if (safeCount === 10) {
    return Math.round(safePrice * 10 * WISH_PACK_CONFIG.DISCOUNT_10_DRAWS);
  }
  return safePrice * safeCount;
}

export function getWishDrawDiscountLabel(drawCount: number): string | null {
  if (drawCount === 3) return '97折';
  if (drawCount === 10) return '95折';
  return null;
}

/**
 * 卡片 5 分鐘鎖定保護費率與各會員階級每日免費次數
 * - 新手收藏家 / 進階收藏家：0 次免費（可花 100 鑽保護 5 分鐘）
 * - 資深收藏家：1 次、卡牌大師：2 次、殿堂級玩家：3 次、傳奇收藏家：4 次、P+卡神：5 次
 */
export const WISH_LOCK_DURATION_MINUTES = 5;
export const WISH_LOCK_COST_DIAMONDS = 100;

export const WISH_DAILY_FREE_LOCK_QUOTA: Record<string, number> = {
  '新手收藏家': 0,
  '進階收藏家': 0,
  '資深收藏家': 1,
  '卡牌大師': 2,
  '殿堂級玩家': 3,
  '傳奇收藏家': 4,
  'P+卡神': 5,
};

export function getDailyFreeLockQuota(userLevel?: string | null): number {
  const key = String(userLevel || '新手收藏家').trim();
  return WISH_DAILY_FREE_LOCK_QUOTA[key] ?? 0;
}

/**
 * 計算前台對外顯示卡價（後台原始成本價 +10%）
 */
export function computeDisplayCardValue(rawCostValue: number): number {
  const safeVal = Number(rawCostValue);
  if (!Number.isFinite(safeVal) || safeVal <= 0) return 0;
  return Math.round(safeVal * WISH_PACK_CONFIG.FRONTEND_PRICE_MARKUP);
}

/**
 * 全站統一標準站內買回鑽石公式（與 /api/collection/recycle 一致）：
 * - 許願卡池 A / B / C / D 全賞別實體卡統一：前台檯面價（原始成本 × 1.10）的 90%（0.90）
 */
export function computeStandardBuybackDiamonds(
  rawCostValue: number,
  _tier?: 'A' | 'B' | 'C' | 'D' | string
): number {
  const displayVal = computeDisplayCardValue(rawCostValue);
  if (displayVal <= 0) return 0;
  return Math.round(displayVal * WISH_PACK_CONFIG.BUYBACK_RATE);
}

/**
 * 高級場（A+B 混搭）：建立平均分配的整數機率表（合計嚴格 = 100，單張介於 1~90）
 */
export function buildEvenCustomProbs(cardIds: string[]): Record<string, number> {
  const n = cardIds.length;
  const result: Record<string, number> = {};
  if (n === 0) return result;
  if (n === 1) {
    result[cardIds[0]] = 100;
    return result;
  }
  const base = Math.floor(100 / n);
  let rem = 100 - base * n;
  cardIds.forEach((id) => {
    const extra = rem > 0 ? 1 : 0;
    if (rem > 0) rem -= 1;
    result[id] = base + extra;
  });
  return result;
}

/**
 * 高級場（A+B 混搭）：拖動任一張卡片機率滑桿時，自動按比例重新平衡其餘卡片，
 * 永遠鎖定：每張卡介於 [minPct, maxPct]（預設 1~80），且總和嚴格等於 100。
 */
export function rebalanceCustomProbs(
  cardIds: string[],
  currentMap: Record<string, number>,
  changedId: string,
  requestedPct: number,
  minPct: number = WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT,
  maxPct: number = WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
): Record<string, number> {
  const n = cardIds.length;
  if (n < 2) return buildEvenCustomProbs(cardIds);

  const others = cardIds.filter((id) => id !== changedId);
  const minAllowedForChanged = Math.max(minPct, 100 - others.length * maxPct);
  const maxAllowedForChanged = Math.min(maxPct, 100 - others.length * minPct);
  const clampedChanged = Math.max(
    minAllowedForChanged,
    Math.min(maxAllowedForChanged, Math.round(Number(requestedPct) || minAllowedForChanged))
  );

  const targetOthersSum = 100 - clampedChanged;
  const prevOthersSum = others.reduce((acc, id) => acc + Math.max(minPct, Number(currentMap[id]) || 0), 0);

  const next: Record<string, number> = { [changedId]: clampedChanged };
  let allocated = 0;

  others.forEach((id) => {
    const prev = Math.max(minPct, Number(currentMap[id]) || 0);
    const share = prevOthersSum > 0 ? (prev / prevOthersSum) * targetOthersSum : targetOthersSum / others.length;
    const val = Math.max(minPct, Math.min(maxPct, Math.round(share)));
    next[id] = val;
    allocated += val;
  });

  // 校正整數四捨五入造成的 ±diff，確保總和精準等於 100 且不超出 [minPct, maxPct]
  let diff = targetOthersSum - allocated;
  let guard = 0;
  while (diff !== 0 && guard < 200) {
    guard++;
    const step = diff > 0 ? 1 : -1;
    let moved = false;
    for (const id of others) {
      if (diff === 0) break;
      const cur = next[id];
      const candidate = cur + step;
      if (candidate >= minPct && candidate <= maxPct) {
        next[id] = candidate;
        diff -= step;
        moved = true;
      }
    }
    if (!moved) break;
  }

  return next;
}

/**
 * 高級場（A+B 混搭）：計算期望值與單抽鑽石定價
 */
export function calculateAdvancedCustomPack(
  cards: Array<WishMathCardInput & { rewardTier?: 'A' | 'B' | 'C' }>,
  probPctMap: Record<string, number>,
  rtp: number = WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP
): WishPackCalculation {
  if (cards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) {
    throw new Error(`高級場最少需挑選 ${WISH_PACK_CONFIG.ADVANCED_MIN_CARDS} 張卡片`);
  }
  const safeRtp = Math.max(0.5, Math.min(0.95, Number(rtp) || WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP));
  const totalSelectedValue = cards.reduce((sum, c) => sum + Number(c.value), 0);

  // 驗證並彙整各卡機率
  let sumPct = 0;
  const pctList = cards.map((c) => {
    const pct = Math.round(Number(probPctMap[c.id]) || 0);
    sumPct += pct;
    return pct;
  });
  if (sumPct !== 100) {
    throw new Error(`高級場卡片總機率必須等於 100%（目前 ${sumPct}%）`);
  }
  for (let i = 0; i < cards.length; i++) {
    if (
      pctList[i] < WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT ||
      pctList[i] > WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
    ) {
      throw new Error(
        `單張卡片機率必須介於 ${WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT}% ～ ${WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT}% 之間`
      );
    }
  }

  let expectedValue = 0;
  let probA = 0;
  let probB = 0;
  let probC = 0;

  const cardProbs: WishCardProbability[] = cards.map((c, idx) => {
    const p = pctList[idx] / 100;
    expectedValue += p * Number(c.value);
    if (c.rewardTier === 'C') {
      probC += p;
    } else if (c.rewardTier === 'B') {
      probB += p;
    } else {
      probA += p;
    }
    return {
      cardId: c.id,
      title: c.title,
      value: Number(c.value),
      weight: p,
      probability: p,
      redeemDraws: 0,
    };
  });

  const singlePrice = Math.max(WISH_PACK_CONFIG.MIN_PRICE, Math.round(expectedValue / safeRtp));

  return {
    singlePrice,
    minPrice: singlePrice,
    maxPrice: singlePrice,
    totalSelectedValue,
    harmonicMeanValue: Math.round(expectedValue),
    priceTier: getPriceTier(singlePrice),
    probA: Math.round(probA * 10000) / 10000,
    probB: Math.round(probB * 10000) / 10000,
    probC: Math.round(probC * 10000) / 10000,
    probD: 0,
    energyPerMiss: 0,
    cards: cardProbs,
  };
}

/**
 * 高級場依玩家自訂機率表執行抽選（u 須為 [0, 1) 之均勻亂數）
 */
export function pickCardByCustomProbs<T extends WishMathCardInput>(
  cards: T[],
  probPctMap: Record<string, number>,
  u: number
): T {
  let cumulative = 0;
  for (let i = 0; i < cards.length; i++) {
    const p = (Number(probPctMap[cards[i].id]) || 0) / 100;
    cumulative += p;
    if (u < cumulative) return cards[i];
  }
  return cards[cards.length - 1];
}
