import { normalizeInventoryCode } from '@/lib/inventory-code-guard';

export type AiPricingStatus = 'ok' | 'underpriced' | 'overpriced' | 'needs_review';
export type AiRecommendedChannel = 'wish_pack_a' | 'wish_pack_shared' | 'draw_pool' | 'inventory_only';
export type AiDrawPoolRarity = 'legendary' | 'rare' | 'common';
export type AiListingIssueSeverity = 'error' | 'warning' | 'info';

export interface AiListingIssue {
  severity: AiListingIssueSeverity;
  message: string;
}

export interface AiListingCardInput {
  id: string;
  index: number;
  name: string;
  formattedTitle?: string;
  category: string;
  sellPrice: number;
  costPrice?: number;
  grade?: string;
  gradingCompany?: string;
  player?: string;
  year?: number;
  brand?: string;
  series?: string;
  cardNumber?: string;
  serialNumber?: string;
  certNumber?: string;
  subgrades?: string;
  slabLabelText?: string;
  features?: string[];
  tags?: string[];
  description?: string;
  inventoryCode?: string;
  priceRange?: string;
  priceRationale?: string;
  hasBackImage?: boolean;
  hasRemovedSticker?: boolean;
}

export interface AiListingCardSuggestion {
  id: string;
  standardizedTitle: string;
  player: string;
  year: number | null;
  brand: string;
  series: string;
  gradingCompany: string;
  grade: string;
  cardNumber: string;
  serialNumber: string;
  category: string;
  features: string[];
  tags: string[];
  marketingCopy: string;
  suggestedPrice: number;
  pricingStatus: AiPricingStatus;
  pricingNote: string;
  suggestedInventoryCode: string;
  recommendedChannel: AiRecommendedChannel;
  recommendedTier: string; // 'A' | 'B' | 'C' | 'D' | 'legendary' | 'rare' | 'common'
  recommendedPoolId?: string;
  recommendedPoolName?: string;
  recommendationReason: string;
  completenessScore: number;
  issues: AiListingIssue[];
}

export interface AiListingBatchSummary {
  totalEstimatedValue: number;
  averageCompleteness: number;
  warningCount: number;
  errorCount: number;
  channelBreakdown: {
    wishPackA: number;
    wishPackShared: number;
    drawPool: number;
    inventoryOnly: number;
  };
  overallAdvice: string;
}

export interface AiListingAnalyzeResponse {
  success: boolean;
  model: string;
  suggestions: AiListingCardSuggestion[];
  summary: AiListingBatchSummary;
  availablePools: Array<{
    id: string;
    name: string;
    price: number;
    remainingPacks: number;
    totalPacks: number;
    isActive: boolean;
    enablePickNumber?: boolean;
    isHybridBlindSpMode?: boolean;
  }>;
  error?: string;
}

export interface AiListingCommandCardPatch {
  id: string;
  fields: Partial<{
    name: string;
    category: string;
    sellPrice: number;
    costPrice: number;
    grade: string;
    gradingCompany: string;
    player: string;
    year: number;
    brand: string;
    series: string;
    cardNumber: string;
    serialNumber: string;
    inventoryCode: string;
    features: string[];
    tags: string[];
    description: string;
    targetArea: string;
    recommendedChannel: AiRecommendedChannel;
    recommendedTier: string;
  }>;
  reason: string;
}

export interface AiListingCommandResponse {
  success: boolean;
  model: string;
  summary: string;
  patches: AiListingCommandCardPatch[];
  error?: string;
}

export interface PostSaveShelfConfig {
  mode: 'inventory_only' | 'wish_pack_auto' | 'wish_pack_catalog' | 'wish_pack_shared' | 'draw_pool';
  wishSharedTier?: 'B' | 'C' | 'D';
  targetPoolId?: string;
  targetPoolName?: string;
  drawPoolRarityMode?: 'ai_recommended' | 'legendary' | 'rare' | 'common';
}

export const CATEGORY_TO_INVENTORY_SUFFIX: Record<string, string> = {
  '籃球': 'BK',
  '棒球': 'BB',
  '足球': 'SC',
  '女孩卡': 'GL',
  '女優': 'AV',
  'TCG': 'TCG',
  '其他': 'OT',
};

export const VALID_LISTING_CATEGORIES = ['籃球', '棒球', '足球', '女孩卡', '女優', 'TCG', '其他'] as const;

export const CHANNEL_META: Record<
  AiRecommendedChannel,
  { label: string; shortLabel: string; tone: 'gold' | 'cyan' | 'emerald' | 'slate' }
> = {
  wish_pack_a: {
    label: '許願卡包 · A 賞目錄',
    shortLabel: '許願 A 賞',
    tone: 'gold',
  },
  wish_pack_shared: {
    label: '許願卡包 · 共用池',
    shortLabel: '許願共用池',
    tone: 'cyan',
  },
  draw_pool: {
    label: '抽卡池專區上架',
    shortLabel: '抽卡池',
    tone: 'emerald',
  },
  inventory_only: {
    label: '卡片總管待分配',
    shortLabel: '一般庫存',
    tone: 'slate',
  },
};

export const PRICING_STATUS_META: Record<
  AiPricingStatus,
  { label: string; tone: 'emerald' | 'amber' | 'rose' | 'cyan' }
> = {
  ok: { label: '定價合理', tone: 'emerald' },
  underpriced: { label: '疑似低估', tone: 'amber' },
  overpriced: { label: '疑似偏高', tone: 'rose' },
  needs_review: { label: '待人工複核', tone: 'cyan' },
};

/**
 * 依據資料庫既有庫存編號，為本批卡片自動推算「絕不撞碼」的續編庫存編號
 * 格式：{組號}-{序號}{分類尾碼}（例如 48-1BK、48-2BK...）
 */
export function computeNextInventoryCodes(
  cards: Array<{ id: string; category?: string; inventoryCode?: string }>,
  existingCodes: Iterable<string>
): Map<string, string> {
  const used = new Set<string>();
  const maxGroupBySuffix = new Map<string, number>();

  const registerCode = (raw: string) => {
    const code = normalizeInventoryCode(raw);
    if (!code) return;
    used.add(code);
    const m = code.match(/^(\d+)-(\d+)([A-Z]{2,4})$/);
    if (m) {
      const grp = parseInt(m[1], 10);
      const suffix = m[3];
      if (Number.isFinite(grp)) {
        maxGroupBySuffix.set(suffix, Math.max(maxGroupBySuffix.get(suffix) || 0, grp));
      }
    }
  };

  for (const code of existingCodes) {
    registerCode(code);
  }

  // 先登記同批已填寫且不與資料庫衝突的代碼
  const batchReserved = new Set<string>();
  for (const c of cards) {
    const norm = normalizeInventoryCode(c.inventoryCode);
    if (norm && !used.has(norm) && !batchReserved.has(norm)) {
      batchReserved.add(norm);
    }
  }

  // 針對每個分類尾碼，從「最大組號 + 1」開始依序編碼 1..N
  const nextGroupBySuffix = new Map<string, number>();
  const seqBySuffix = new Map<string, number>();
  const result = new Map<string, string>();

  for (const card of cards) {
    const existingNorm = normalizeInventoryCode(card.inventoryCode);
    if (existingNorm && !used.has(existingNorm)) {
      // 檢查是否與同批前面已分配重複
      if (!Array.from(result.values()).includes(existingNorm)) {
        result.set(card.id, existingNorm);
        used.add(existingNorm);
        continue;
      }
    }

    const suffix = CATEGORY_TO_INVENTORY_SUFFIX[card.category || '籃球'] || 'OT';
    if (!nextGroupBySuffix.has(suffix)) {
      nextGroupBySuffix.set(suffix, (maxGroupBySuffix.get(suffix) || 0) + 1);
      seqBySuffix.set(suffix, 1);
    }

    let groupNum = nextGroupBySuffix.get(suffix)!;
    let seq = seqBySuffix.get(suffix)!;
    let candidate = `${groupNum}-${seq}${suffix}`;

    while (used.has(candidate) || batchReserved.has(candidate)) {
      seq += 1;
      if (seq > 12) {
        groupNum += 1;
        seq = 1;
      }
      candidate = `${groupNum}-${seq}${suffix}`;
    }

    used.add(candidate);
    nextGroupBySuffix.set(suffix, groupNum);
    seqBySuffix.set(suffix, seq + 1);
    result.set(card.id, candidate);
  }

  return result;
}

/**
 * 確定性建檔健檢（即使 AI 未回傳或作為雙重防呆基準，都能精準抓出漏填、重複與異常）
 */
export function evaluateDeterministicCardQa(
  card: AiListingCardInput,
  context: {
    existingInventoryCodes?: Set<string>;
    batchDuplicateCodes?: Set<string>;
    existingCertNumbers?: Set<string>;
  }
): { score: number; issues: AiListingIssue[] } {
  const issues: AiListingIssue[] = [];
  let score = 100;

  const trimmedName = String(card.name || '').trim();
  if (!trimmedName || /^卡片\s*#\d+$/i.test(trimmedName)) {
    score -= 35;
    issues.push({ severity: 'error', message: '尚為預設品名，需執行 AI 辨識或補齊完整卡名' });
  } else if (trimmedName.length < 8) {
    score -= 12;
    issues.push({ severity: 'warning', message: '品名資訊偏簡略，建議補充年份／系列／評級' });
  }

  const price = Number(card.sellPrice || 0);
  if (!Number.isFinite(price) || price <= 0) {
    score -= 30;
    issues.push({ severity: 'error', message: '售價尚未設定或為 0，無法直接上架' });
  } else if (price === 100 && !card.priceRange) {
    score -= 12;
    issues.push({ severity: 'warning', message: '售價仍為預設 100 點，建議執行市場行情查價' });
  }

  if (card.costPrice && card.costPrice > 0 && price > 0 && price < card.costPrice) {
    score -= 15;
    issues.push({
      severity: 'warning',
      message: `售價 (${price.toLocaleString()}) 低於進貨成本 (${card.costPrice.toLocaleString()})，毛利為負`,
    });
  }

  const normCode = normalizeInventoryCode(card.inventoryCode);
  if (!normCode) {
    score -= 8;
    issues.push({ severity: 'info', message: '尚未編配庫存編號，可套用 AI 自動續編碼' });
  } else {
    if (context.existingInventoryCodes?.has(normCode)) {
      score -= 30;
      issues.push({ severity: 'error', message: `庫存編號 ${normCode} 與現有資料庫重複，入庫會被阻擋` });
    }
    if (context.batchDuplicateCodes?.has(normCode)) {
      score -= 25;
      issues.push({ severity: 'error', message: `庫存編號 ${normCode} 在同批卡片中重複` });
    }
  }

  const normCert = String(card.certNumber || '').trim().toUpperCase();
  if (normCert && context.existingCertNumbers?.has(normCert)) {
    score -= 20;
    issues.push({ severity: 'warning', message: `鑑定證號 ${normCert} 已存在於庫存，請確認是否重複建檔` });
  }

  if (!card.grade || !card.grade.trim()) {
    score -= 8;
    issues.push({ severity: 'warning', message: '未填寫評級狀態（如 PSA 10 / RAW）' });
  }

  if (!card.description || card.description.trim().length < 6) {
    score -= 6;
    issues.push({ severity: 'info', message: '缺少展示頁賣點文案，建議套用 AI 生成文案' });
  }

  if (card.hasBackImage === false) {
    score -= 4;
    issues.push({ severity: 'info', message: '未附背面圖（單面模式），若為高價限量卡建議補拍背面' });
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    issues,
  };
}

/**
 * 依據品名與評級推算鑑定機構名稱
 */
export function inferGradingCompany(grade?: string, slabLabelText?: string): string {
  const combined = `${grade || ''} ${slabLabelText || ''}`.toUpperCase();
  if (/\bPSA\b/.test(combined)) return 'PSA';
  if (/\bBGS\b|\bBECKETT\b/.test(combined)) return 'BGS';
  if (/\bCGC\b/.test(combined)) return 'CGC';
  if (/\bSGC\b/.test(combined)) return 'SGC';
  if (/\bARS\b/.test(combined)) return 'ARS';
  return 'RAW';
}

/**
 * 預設價值分流規則（與許願卡包 / 抽卡池一致，作為 AI 備援參考）
 */
export function inferDefaultChannel(price: number): {
  channel: AiRecommendedChannel;
  tier: string;
} {
  if (price >= 8000) return { channel: 'wish_pack_a', tier: 'A' };
  if (price >= 3000) return { channel: 'wish_pack_shared', tier: 'B' };
  if (price >= 600) return { channel: 'wish_pack_shared', tier: 'C' };
  if (price > 0) return { channel: 'wish_pack_shared', tier: 'D' };
  return { channel: 'inventory_only', tier: 'common' };
}
