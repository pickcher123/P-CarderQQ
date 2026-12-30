export type WishPriceTier = 'light' | 'mid' | 'high';
export type WishRewardTier = 'A' | 'B' | 'C' | 'D';
export type WishSportCategory =
  | 'basketball'
  | 'baseball'
  | 'soccer'
  | 'girls'
  | 'actress'
  | 'tcg'
  | 'other';
export type WishDifficulty = 'beginner' | 'intermediate' | 'advanced';

/** 與卡片總管（allCards）完全一致的 7 大標準分類 */
export const WISH_CATEGORY_LIST: ReadonlyArray<{ id: WishSportCategory; label: string }> = [
  { id: 'basketball', label: '籃球' },
  { id: 'baseball', label: '棒球' },
  { id: 'soccer', label: '足球' },
  { id: 'girls', label: '女孩卡' },
  { id: 'actress', label: '女優' },
  { id: 'tcg', label: 'TCG' },
  { id: 'other', label: '其他' },
];

export const WISH_CATEGORY_LABELS: Record<WishSportCategory, string> = {
  basketball: '籃球',
  baseball: '棒球',
  soccer: '足球',
  girls: '女孩卡',
  actress: '女優',
  tcg: 'TCG',
  other: '其他',
};

/** 統一將卡片總管分類字串（或舊版 pokemon 等值）對應至標準 7 大分類 */
export function normalizeWishSportCategory(
  rawCategory: unknown,
  fallback: WishSportCategory = 'other'
): WishSportCategory {
  const s = String(rawCategory || '').trim().toLowerCase();
  if (!s) return fallback;
  if (s === 'basketball' || s.includes('籃') || s.includes('basket') || s.includes('nba')) return 'basketball';
  if (s === 'baseball' || s.includes('棒') || s.includes('base') || s.includes('mlb') || s.includes('cpbl')) return 'baseball';
  if (s === 'soccer' || s.includes('足') || s.includes('soc') || s.includes('foot') || s.includes('fifa')) return 'soccer';
  if (s === 'girls' || s === 'girl' || s.includes('女孩') || s.includes('啦啦') || s.includes('cheer')) return 'girls';
  if (s === 'actress' || s.includes('女優') || s.includes('寫真') || s.includes('idol')) return 'actress';
  if (
    s === 'tcg' ||
    s === 'pokemon' ||
    s.includes('tcg') ||
    s.includes('寶') ||
    s.includes('poke') ||
    s.includes('ptcg') ||
    s.includes('遊戲王') ||
    s.includes('海賊') ||
    s.includes('航海王') ||
    s.includes('one piece') ||
    s.includes('magic') ||
    s.includes('mtg')
  ) {
    return 'tcg';
  }
  if (s === 'other' || s.includes('其')) return 'other';
  return fallback;
}

export interface WishCatalogCard {
  id: string;
  sourceCardId?: string;
  title: string;
  sport: WishSportCategory;
  imageUrl: string;
  backImageUrl?: string;
  value: number; // 台幣 / 鑽石估值（決定反比權重與能量兌換門檻）
  stock: number; // 實體庫存（>= 1 才顯示於前台）
  buybackDiamonds?: number; // 入收藏庫後可站內買回鑽石數
  isActive: boolean;
  rewardTier?: 'A' | 'B' | 'C';
  sourceCollection?: 'wish_catalog' | 'wish_shared_pools';
  reservedUntil?: string | null;
  reservedByMe?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface WishSharedPoolItem {
  id: string;
  sourceCardId?: string;
  priceTier: WishPriceTier;
  rewardTier: 'B' | 'C' | 'D';
  sport?: WishSportCategory;
  title: string;
  imageUrl: string;
  backImageUrl?: string;
  value: number;
  buybackDiamonds?: number;
  stock: number; // -1 代表無限供應（如隨機球員普／特卡）
  isActive: boolean;
  isPoints?: boolean;
  points?: number;
  reservedUntil?: string | null;
  reservedByMe?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface WishCardProbability {
  cardId: string;
  title: string;
  value: number;
  weight: number;      // A 賞內反比權重 w_i
  probability: number; // 單抽直中該卡機率 p_i (0 ~ 1)
  redeemDraws: number; // 純靠許願能量兌換該卡所需抽數 ceil(v_i / (0.25 * P))
}

export interface WishPackCalculation {
  singlePrice: number;
  minPrice: number;
  maxPrice: number;
  totalSelectedValue: number;
  harmonicMeanValue: number;
  priceTier: WishPriceTier;
  probA: number; // 0 ~ 1
  probB: number; // 0.03
  probC: number; // 0.08
  probD: number; // 1 - probA - probB - probC
  energyPerMiss: number; // 每抽未中 A 賞獲得的許願能量 (0.25 * P)
  cards: WishCardProbability[];
}

export interface WishDrawOutcomeItem {
  drawIndex: number;
  tier: WishRewardTier;
  cardId: string;
  userCardId: string;
  title: string;
  imageUrl: string;
  backImageUrl?: string;
  value: number;
  energyGained: number;
  isPoints?: boolean;
  points?: number;
  serialNumber: string;
}

export interface WishUserEnergyState {
  wishEnergy: number;
  wishEnergyExpiresAt: string | null;
  isExpired: boolean;
  daysRemaining: number | null;
  wishSavedCardIds: string[];
}

export interface WishEnergyLog {
  id: string;
  uid: string;
  type: 'earn' | 'redeem' | 'expire' | 'admin_adjust';
  delta: number;
  balanceAfter: number;
  refDrawId?: string;
  redeemedCardId?: string;
  redeemedCardTitle?: string;
  note?: string;
  createdAt?: string | null;
}
