export type WishPriceTier = 'light' | 'mid' | 'high';
export type WishRewardTier = 'A' | 'B' | 'C' | 'D';
export type WishSportCategory = 'basketball' | 'baseball' | 'soccer' | 'pokemon' | 'other';
export type WishDifficulty = 'beginner' | 'intermediate' | 'advanced';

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
