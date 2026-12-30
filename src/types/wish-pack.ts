export type WishPriceTier = 'light' | 'mid' | 'high';
export type WishRewardTier = 'A' | 'B' | 'C' | 'D';
/** 自選卡池 4 大遊玩主分類（其他類卡片可於「其他」池內跨子類自由混搭） */
export type WishSportCategory = 'basketball' | 'soccer' | 'baseball' | 'other';
/** 「其他」主分類下的細分篩選類別（僅供篩選瀏覽，彼此皆屬於 other 池可自由混搭） */
export type WishOtherSubCategory =
  | 'football'
  | 'marvel'
  | 'disney'
  | 'tcg'
  | 'girls'
  | 'actress'
  | 'misc';
export type WishDifficulty = 'beginner' | 'intermediate' | 'advanced';

/** 自選卡池 4 大主分類（順序：籃球、足球、棒球、其他） */
export const WISH_CATEGORY_LIST: ReadonlyArray<{ id: WishSportCategory; label: string }> = [
  { id: 'basketball', label: '籃球' },
  { id: 'soccer', label: '足球' },
  { id: 'baseball', label: '棒球' },
  { id: 'other', label: '其他' },
];

export const WISH_CATEGORY_LABELS: Record<WishSportCategory, string> = {
  basketball: '籃球',
  soccer: '足球',
  baseball: '棒球',
  other: '其他',
};

/** 「其他」主分類內部的細分篩選標籤 */
export const WISH_OTHER_SUB_CATEGORY_LIST: ReadonlyArray<{ id: WishOtherSubCategory; label: string }> = [
  { id: 'football', label: '美足' },
  { id: 'marvel', label: 'Marvel' },
  { id: 'disney', label: 'Disney' },
  { id: 'tcg', label: 'TCG' },
  { id: 'girls', label: '女孩卡' },
  { id: 'actress', label: '女優' },
  { id: 'misc', label: '其他' },
];

export const WISH_OTHER_SUB_CATEGORY_LABELS: Record<WishOtherSubCategory, string> = {
  football: '美足',
  marvel: 'Marvel',
  disney: 'Disney',
  tcg: 'TCG',
  girls: '女孩卡',
  actress: '女優',
  misc: '其他',
};

/** 統一將卡片總管分類字串對應至自選卡池 4 大主分類（籃球 / 足球 / 棒球 / 其他） */
export function normalizeWishSportCategory(
  rawCategory: unknown,
  fallback: WishSportCategory = 'other'
): WishSportCategory {
  const s = String(rawCategory || '').trim().toLowerCase();
  if (!s) return fallback;
  if (s === 'basketball' || s.includes('籃') || s.includes('basket') || s.includes('nba')) return 'basketball';
  if (s === 'baseball' || s.includes('棒') || s.includes('base') || s.includes('mlb') || s.includes('cpbl') || s.includes('npb')) return 'baseball';
  // 先排除美式足球（歸入「其他」可混搭池），避免被「足 / football」誤判為足球
  if (
    s === 'football' ||
    s === 'american football' ||
    s.includes('美足') ||
    s.includes('美式足球') ||
    /\bnfl\b/.test(s)
  ) {
    return 'other';
  }
  if (s === 'soccer' || s.includes('足') || s.includes('soc') || s.includes('fifa') || s.includes('ucl')) return 'soccer';
  return 'other';
}

/** 辨識「其他」主分類下的細分類別，供點進「其他」後再篩選（仍可跨細類混搭） */
export function normalizeWishOtherSubCategory(
  rawCategory: unknown,
  fallback: WishOtherSubCategory = 'misc'
): WishOtherSubCategory {
  const s = String(rawCategory || '').trim().toLowerCase();
  if (!s) return fallback;
  if (
    s === 'football' ||
    s === 'american football' ||
    s.includes('美足') ||
    s.includes('美式足球') ||
    /\bnfl\b/.test(s) ||
    /\bfootball\b/.test(s) ||
    /\b(josh allen|brock purdy|patrick mahomes|c\.?j\.?\s*stroud|jayden daniels|caleb williams|j\.?j\.?\s*mccarthy|bo nix|drake maye|tom brady|joe burrow|lamar jackson|justin herbert|michael penix)\b/.test(s) ||
    /\bft\d+\b/.test(s)
  ) {
    return 'football';
  }
  if (
    s === 'marvel' ||
    s.includes('marvel') ||
    s.includes('漫威') ||
    s.includes('spider-man') ||
    s.includes('spiderman') ||
    s.includes('iron man') ||
    s.includes('iron-man') ||
    s.includes('avengers') ||
    s.includes('x-men') ||
    s.includes('wolverine') ||
    s.includes('deadpool') ||
    s.includes('jean grey') ||
    s.includes('venom') ||
    s.includes('thanos') ||
    s.includes('captain america') ||
    /\bmr\d+\b/.test(s)
  ) {
    return 'marvel';
  }
  if (
    s === 'disney' ||
    s.includes('disney') ||
    s.includes('迪士尼') ||
    s.includes('pixar') ||
    s.includes('皮克斯') ||
    s.includes('ratatouille') ||
    s.includes('mickey') ||
    s.includes('minnie') ||
    s.includes('lorcana') ||
    s.includes('toy story') ||
    s.includes('stitch') ||
    s.includes('frozen') ||
    /\bds\d+\b/.test(s)
  ) {
    return 'disney';
  }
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
    s.includes('mtg') ||
    /\btcg\d+\b/.test(s)
  ) {
    return 'tcg';
  }
  if (s === 'girls' || s === 'girl' || s.includes('女孩') || s.includes('啦啦') || s.includes('cheer') || /\bgl\d+\b/.test(s)) {
    return 'girls';
  }
  if (s === 'actress' || s.includes('女優') || s.includes('寫真') || s.includes('idol') || /\bav\d+\b/.test(s)) {
    return 'actress';
  }
  return fallback;
}

export interface WishCatalogCard {
  id: string;
  sourceCardId?: string;
  title: string;
  sport: WishSportCategory;
  subCategory?: WishOtherSubCategory;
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
  subCategory?: WishOtherSubCategory;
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
