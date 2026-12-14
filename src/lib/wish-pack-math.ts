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
  MAX_PRICE: 10_000,
  MAX_EQUIVALENT_DRAWS: 300,
  LAMBDA_A: 0.15,
  ENERGY_RATE: 0.25,
  PROB_B: 0.03,
  PROB_C: 0.08,
  MAX_PROB_A: 0.25, // 單抽 A 賞總機率安全上限，避免 D 賞機率被過度擠壓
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

/**
 * 定價模式：由單抽金額 P 計算各卡機率與許願能量
 */
export function calculateWishPackByPrice(
  cards: WishMathCardInput[],
  rawSinglePrice: number
): WishPackCalculation {
  const validation = validateSelectedCards(cards);
  if (!validation.ok) {
    throw new Error(validation.error || 'A 賞池設定無效');
  }

  const { minPrice, maxPrice, harmonicMean } = getLegalPriceRange(cards);
  const singlePrice = Math.max(
    minPrice,
    Math.min(maxPrice, Math.round(Number(rawSinglePrice) || minPrice))
  );

  const probA = Math.min(
    WISH_PACK_CONFIG.MAX_PROB_A,
    (WISH_PACK_CONFIG.LAMBDA_A * singlePrice) / harmonicMean
  );
  const probB = WISH_PACK_CONFIG.PROB_B;
  const probC = WISH_PACK_CONFIG.PROB_C;
  const probD = Math.max(0, 1 - probA - probB - probC);

  // 每抽未中 A 賞獲得的能量（四捨五入至小數點後 2 位，避免浮點誤差）
  const energyPerMiss = Math.round(WISH_PACK_CONFIG.ENERGY_RATE * singlePrice * 100) / 100;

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
  targetProbA: number
): WishPackCalculation {
  const validation = validateSelectedCards(cards);
  if (!validation.ok) {
    throw new Error(validation.error || 'A 賞池設定無效');
  }
  const { minPrice, maxPrice, harmonicMean } = getLegalPriceRange(cards);
  const clampedProb = Math.max(0.001, Math.min(WISH_PACK_CONFIG.MAX_PROB_A, Number(targetProbA) || 0.01));
  const rawPrice = Math.round((clampedProb * harmonicMean) / WISH_PACK_CONFIG.LAMBDA_A);
  const finalPrice = Math.max(minPrice, Math.min(maxPrice, rawPrice));
  return calculateWishPackByPrice(cards, finalPrice);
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
