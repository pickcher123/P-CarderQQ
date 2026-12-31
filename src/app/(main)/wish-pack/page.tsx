'use client';

import { useCallback,useEffect,useMemo,useRef,useState,Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useAuth,useUser } from '@/firebase';
import {
  Sparkles,
  Zap,
  Check,
  X,
  Search,ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
  Gem,
  Lock,
  ArrowUpDown,
  Share2,
  ZoomIn,
  HelpCircle,
  Crosshair,
  Swords,
  Eye,
  Heart,
  Trash2,
  Dices,
  Flame,
  ShieldCheck,
  Plus,
  Minus,
  ChevronDown,
  Play,
  SlidersHorizontal,
  Layers,
} from 'lucide-react';
import {
  DEFAULT_WISH_PACK_RTP,
  WISH_PACK_CONFIG,
  WISH_PRICE_STEP,
  buildEvenCustomProbs,
  calculateAdvancedCustomPack,
  calculateWishPackByPrice,
  calculateWishPackByProb,
  computeDPhysicalCardProb,
  computeSharedPoolAverages,
  computeStandardBuybackDiamonds,
  getLegalPriceRange,getWishDrawDiscountLabel,
  getWishDrawTotalCost,
  rebalanceCustomProbs,
  snapToPriceStep,
  type SharedPoolAverages,
  type WishPackRtpConfig
} from '@/lib/wish-pack-math';
import type { UnifiedWishCard } from '@/components/wish-pack/WishCardDetailModal';
import type { WishDrawResponseData } from '@/components/wish-pack/WishPackOpeningModal';
import { useUserProfile } from '@/components/providers/user-profile-provider';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import {
  WISH_CATEGORY_LIST,
  WISH_OTHER_SUB_CATEGORY_LIST,
  normalizeWishOtherSubCategory,
  normalizeWishSportCategory,
  type WishCatalogCard,
  type WishDifficulty,
  type WishOtherSubCategory,
  type WishSharedPoolItem,
  type WishSportCategory,
  type WishUserEnergyState,
} from '@/types/wish-pack';

const WISHPACK_GUIDE_DISMISSED_KEY = 'pcarder_wishpack_guide_dismissed_v3';

function handleCardImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  const el = e.currentTarget;
  if (!el.dataset.fb) {
    el.dataset.fb = '1';
    el.src = PLACEHOLDER_CARD_IMAGE;
  }
}

const PurchasePointsDialog = dynamic(
  () => import('@/components/purchase-points-dialog').then((m) => m.PurchasePointsDialog),
  { ssr: false }
);
const WishPackOpeningModal = dynamic(
  () => import('@/components/wish-pack/WishPackOpeningModal').then((m) => m.WishPackOpeningModal),
  { ssr: false }
);
const WishCardDetailModal = dynamic(
  () => import('@/components/wish-pack/WishCardDetailModal').then((m) => m.WishCardDetailModal),
  { ssr: false }
);
const WishPackGuideModal = dynamic(
  () => import('@/components/wish-pack/WishPackGuideModal').then((m) => m.WishPackGuideModal),
  { ssr: false }
);
const WishPackDemoModal = dynamic(
  () => import('@/components/wish-pack/WishPackDemoModal').then((m) => m.WishPackDemoModal),
  { ssr: false }
);

type PlayMode = 'sniper' | 'duel';
type TierFilter = 'all' | 'A' | 'B' | 'C';

interface SavedWishPreset {
  id: string;
  playMode: PlayMode;
  sport: WishSportCategory;
  cardIds: string[];
  singlePrice: number;
  customProbs?: Record<string, number>;
  previewCards: Array<{ id: string; title: string; imageUrl: string; value: number }>;
  savedAt: number;
}

const MAX_SAVED_WISH_PRESETS = 12;

const SPORT_FILTERS: ReadonlyArray<{ id: WishSportCategory; label: string }> = WISH_CATEGORY_LIST;

const MAX_SNIPER_MULTI_CARDS = 10;
const MAX_DUEL_CARDS = 10;
const MAX_PACK_TOTAL_VALUE = 150_000;

function isReservationActive(reservedUntil?: string | null): boolean {
  if (!reservedUntil) return false;
  const ms = Date.parse(reservedUntil);
  return Number.isFinite(ms) && ms > Date.now();
}

function formatCompactPrice(val: number): string {
  const n = Math.round(Number(val || 0));
  if (n >= 10000) {
    const wan = Math.round((n / 10000) * 10) / 10;
    return `${wan % 1 === 0 ? wan.toFixed(0) : wan.toFixed(1)}萬`;
  }
  return n.toLocaleString();
}

function getEffectiveSinglePriceRange(
  cards: UnifiedWishCard[],
  difficulty: WishDifficulty,
  sharedAvg: SharedPoolAverages,
  rtpConfig: WishPackRtpConfig
) {
  const baseRange = getLegalPriceRange(cards, difficulty, rtpConfig);
  let minPrice = snapToPriceStep(baseRange.minPrice, baseRange.minPrice, baseRange.maxPrice);
  const maxPrice = snapToPriceStep(baseRange.maxPrice, minPrice, baseRange.maxPrice);

  // 確保最低價亦符合 noFillerFloor（避免按了最低檔出現價格跳動）
  const checkMin = calculateWishPackByPrice(cards, minPrice, sharedAvg, rtpConfig, difficulty);
  if (checkMin.singlePrice > minPrice) {
    minPrice = Math.min(maxPrice, snapToPriceStep(checkMin.singlePrice, baseRange.minPrice, baseRange.maxPrice));
  }
  return { minPrice, maxPrice: Math.max(minPrice, maxPrice) };
}

function WishPackSniperPageContent() {
  const auth = useAuth();
  const { user } = useUser();
  const { userProfile } = useUserProfile();
  const searchParams = useSearchParams();

  // === 核心資料 ===
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<WishCatalogCard[]>([]);
  const [sharedPools, setSharedPools] = useState<WishSharedPoolItem[]>([]);
  const [rtpConfig, setRtpConfig] = useState<WishPackRtpConfig>(DEFAULT_WISH_PACK_RTP);
  const [userState, setUserState] = useState<WishUserEnergyState | null>(null);
  const [apiUserPoints, setUserPoints] = useState<number | null>(null);
  const [apiUserBonusPoints, setUserBonusPoints] = useState<number | null>(null);
  // 即時同步全站 UserProfileProvider 餘額（在頂部 Header 儲值後無需重整即可開抽）
  const userPoints = typeof userProfile?.points === 'number' ? userProfile.points : apiUserPoints;
  const userBonusPoints =
    typeof userProfile?.bonusPoints === 'number' ? userProfile.bonusPoints : apiUserBonusPoints;
  const [userLockQuota, setUserLockQuota] = useState<{
    userLevel: string;
    dailyFreeQuota: number;
    freeRemainingToday: number;
  } | null>(null);

  // === 雙模式狀態（預設直接進入「🎯 狙擊模式」，一開始即可自由複選 1～10 張、上限 15 萬）===
  const [playMode, setPlayMode] = useState<PlayMode>('sniper');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [singlePrice, setSinglePrice] = useState<number>(300);
  const [priceDraft, setPriceDraft] = useState<string>('');
  const [editingPrice, setEditingPrice] = useState(false);
  const [probDraft, setProbDraft] = useState<string>('');
  const [editingProb, setEditingProb] = useState(false);
  const [customProbs, setCustomProbs] = useState<Record<string, number>>({});
  const [drawCount, setDrawCount] = useState<1 | 3 | 10>(1);

  // === 篩選狀態 ===
  const [sportFilter, setSportFilter] = useState<WishSportCategory>('basketball');
  const [otherSubFilter, setOtherSubFilter] = useState<'all' | WishOtherSubCategory>('all');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [redeemableOnly, setRedeemableOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  // 依螢幕欄數固定每頁精準顯示「兩行卡片」（手機 2×2=4 張、筆電 3×2=6 張、桌機 4×2=8 張）
  const [pageSize, setPageSize] = useState<number>(8);
  const [wallDragX, setWallDragX] = useState(0);
  const cardWallRef = useRef<HTMLDivElement | null>(null);
  const wallTouchRef = useRef<{ startX: number; startY: number; swiped: boolean } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncCols = () => {
      const w = window.innerWidth;
      if (w >= 1280) setPageSize(8); // xl: 4 cols × 2 rows
      else if (w >= 640) setPageSize(6); // sm~lg: 3 cols × 2 rows
      else setPageSize(4); // mobile: 2 cols × 2 rows
    };
    syncCols();
    window.addEventListener('resize', syncCols);
    return () => window.removeEventListener('resize', syncCols);
  }, []);

  // === 彈窗與互動狀態 ===
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [savedPresets, setSavedPresets] = useState<SavedWishPreset[]>([]);
  const [detailCard, setDetailCard] = useState<UnifiedWishCard | null>(null);
  const [poolPreviewTier, setPoolPreviewTier] = useState<'B' | 'C' | 'D' | null>(null);
  const [redeemConfirmCard, setRedeemConfirmCard] = useState<UnifiedWishCard | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [lockingId, setLockingId] = useState<string | null>(null);
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingInitialCount, setOpeningInitialCount] = useState<1 | 3 | 10>(1);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [multiPickMode, setMultiPickMode] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpShortfall, setTopUpShortfall] = useState<number | undefined>(undefined);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const autoSeededRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const pendingRemoveIdsRef = useRef<string[]>([]);
  const sessionHitCountsRef = useRef<Map<string, number>>(new Map());
  const sharedUrlAppliedRef = useRef(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // === 首次進站自動彈出 3 步驟圖像玩法說明跳窗（勾選「以後不再顯示」即略過）===
  const [guideDismissedPref, setGuideDismissedPref] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const dismissed = window.localStorage.getItem(WISHPACK_GUIDE_DISMISSED_KEY) === '1';
      setGuideDismissedPref(dismissed);
      if (!dismissed) {
        setShowGuideModal(true);
      }
    } catch {
      setShowGuideModal(true);
    }
  }, []);

  const handleCloseGuideModal = useCallback((dontShowAgain: boolean) => {
    setGuideDismissedPref(dontShowAgain);
    if (typeof window !== 'undefined') {
      try {
        if (dontShowAgain) {
          window.localStorage.setItem(WISHPACK_GUIDE_DISMISSED_KEY, '1');
        } else {
          window.localStorage.removeItem(WISHPACK_GUIDE_DISMISSED_KEY);
        }
      } catch {
        // ignore storage quota errors
      }
    }
    setShowGuideModal(false);
  }, []);

  // === 載入與持久化「我的許願配置」（依帳號隔離，最多 12 組）===
  const presetsStorageKey = useMemo(
    () => `pcarder_wish_saved_presets_v1_${user?.uid || 'guest'}`,
    [user?.uid]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(presetsStorageKey);
      if (!raw) {
        setSavedPresets([]);
        return;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setSavedPresets(parsed.slice(0, MAX_SAVED_WISH_PRESETS));
      } else {
        setSavedPresets([]);
      }
    } catch {
      setSavedPresets([]);
    }
  }, [presetsStorageKey]);

  const persistPresets = useCallback(
    (next: SavedWishPreset[]) => {
      const trimmed = next.slice(0, MAX_SAVED_WISH_PRESETS);
      setSavedPresets(trimmed);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(presetsStorageKey, JSON.stringify(trimmed));
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [presetsStorageKey]
  );

  // === 讀取許願卡庫 API ===
  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (auth?.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/wish-pack/catalog', { headers, cache: 'no-store' });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.error || '讀取自選卡庫失敗');

      setCatalog(Array.isArray(json.catalog) ? json.catalog : []);
      setSharedPools(Array.isArray(json.sharedPools) ? json.sharedPools : []);
      if (json.rtpConfig) setRtpConfig(json.rtpConfig);
      setUserState(json.userState || null);
      setUserPoints(typeof json.userPoints === 'number' ? json.userPoints : null);
      setUserBonusPoints(typeof json.userBonusPoints === 'number' ? json.userBonusPoints : null);
      setUserLockQuota(json.userLockQuota || null);
    } catch (e: any) {
      showToast('error', e?.message || '讀取自選卡庫失敗');
    } finally {
      setLoading(false);
    }
  }, [auth, showToast]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog, user?.uid]);

  // === 整合所有可選現貨實體卡（A 賞來自 wish_catalog；B/C 賞來自 wish_shared_pools，並依 sourceCardId 去重）===
  const allUnifiedCards = useMemo<UnifiedWishCard[]>(() => {
    const map = new Map<string, UnifiedWishCard>();
    const seenSourceIds = new Set<string>();
    for (const c of catalog) {
      if (!c?.id || c.stock < 1 || c.value <= 0) continue;
      if (c.sourceCardId) {
        if (seenSourceIds.has(c.sourceCardId)) continue;
        seenSourceIds.add(c.sourceCardId);
      }
      const resolvedSport = normalizeWishSportCategory(c.sport, 'other');
      map.set(c.id, {
        ...c,
        sport: resolvedSport,
        subCategory:
          resolvedSport === 'other'
            ? c.subCategory || normalizeWishOtherSubCategory(c.sport || c.title)
            : undefined,
        rewardTier: 'A',
        sourceCol: 'catalog',
      });
    }
    for (const s of sharedPools) {
      if (!s?.id || s.isPoints || s.value <= 0) continue;
      if (s.rewardTier !== 'B' && s.rewardTier !== 'C') continue;
      if (s.stock !== -1 && s.stock < 1) continue;
      if (map.has(s.id)) continue;
      if (s.sourceCardId) {
        if (seenSourceIds.has(s.sourceCardId)) continue;
        seenSourceIds.add(s.sourceCardId);
      }
      const resolvedSport = normalizeWishSportCategory(s.sport, 'other');
      map.set(s.id, {
        id: s.id,
        sourceCardId: s.sourceCardId,
        sourceCollection: 'wish_shared_pools',
        rewardTier: s.rewardTier,
        sourceCol: 'shared',
        title: s.title,
        sport: resolvedSport,
        subCategory:
          resolvedSport === 'other'
            ? s.subCategory || normalizeWishOtherSubCategory(s.sport || s.title)
            : undefined,
        imageUrl: s.imageUrl,
        backImageUrl: s.backImageUrl,
        value: s.value,
        stock: s.stock === -1 ? 99 : s.stock,
        buybackDiamonds: s.buybackDiamonds,
        isActive: s.isActive,
        reservedByMe: s.reservedByMe,
        reservedUntil: s.reservedUntil,
      });
    }
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [catalog, sharedPools]);

  // 單卡狙擊與必中對決全面開放 A / B / C 賞任意搭配
  const modeCards = allUnifiedCards;

  const cardMap = useMemo(() => {
    const m = new Map<string, UnifiedWishCard>();
    modeCards.forEach((c) => m.set(c.id, c));
    return m;
  }, [modeCards]);

  // 支援 URL 參數還原（相容舊連結 ?difficulty=advanced 與分享連結 ?cards=...&price=...&probs=...）
  useEffect(() => {
    if (sharedUrlAppliedRef.current || allUnifiedCards.length === 0) return;
    const urlDiff = searchParams.get('difficulty');
    const urlMode = searchParams.get('mode');
    const urlCards = searchParams.get('cards');
    const urlPrice = Number(searchParams.get('price') || 0);
    const urlProbs = searchParams.get('probs');

    const wantDuel = urlMode === 'duel' || urlDiff === 'advanced';
    if (wantDuel) {
      setPlayMode('duel');
    }
    if (urlCards) {
      const ids = urlCards
        .split(',')
        .map((x) => x.trim())
        .filter((id) => allUnifiedCards.some((c) => c.id === id))
        .slice(0, MAX_DUEL_CARDS);
      if (ids.length > 0) {
        setSelectedIds(ids);
        if (urlPrice > 0) {
          setSinglePrice(urlPrice);
        }
        if (wantDuel && urlProbs) {
          const parsedProbs: Record<string, number> = {};
          const parts = urlProbs.split(',').map((n) => Math.round(Number(n)));
          if (parts.length === ids.length && parts.every((n) => Number.isFinite(n) && n >= 1)) {
            const sum = parts.reduce((a, b) => a + b, 0);
            if (sum === 100) {
              ids.forEach((id, i) => {
                parsedProbs[id] = parts[i];
              });
              setCustomProbs(parsedProbs);
            }
          }
        }
      }
    }
    sharedUrlAppliedRef.current = true;
  }, [searchParams, allUnifiedCards]);

  // 卡片下架或抽空時自動清理幽靈 ID，並同步詳細視窗卡片
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = prev.filter((id) => cardMap.has(id));
      return next.length === prev.length ? prev : next;
    });
    setDetailCard((prev) => (prev ? cardMap.get(prev.id) ?? null : null));
  }, [cardMap]);

  // 初次載入自動預選 1 張招牌現貨神卡（消除空白操作台，讓新手進頁 3 秒秒懂即可開抽）
  useEffect(() => {
    if (autoSeededRef.current || loading || modeCards.length === 0) return;
    if (searchParams.get('pack')) {
      autoSeededRef.current = true;
      return;
    }
    if (selectedIds.length > 0) {
      autoSeededRef.current = true;
      return;
    }
    const availableInSport = modeCards.filter(
      (c) =>
        c.sport === sportFilter &&
        (!isReservationActive(c.reservedUntil) || c.reservedByMe) &&
        c.stock > 0 &&
        c.value <= MAX_PACK_TOTAL_VALUE
    );
    const fallbackAll = modeCards.filter(
      (c) =>
        (!isReservationActive(c.reservedUntil) || c.reservedByMe) &&
        c.stock > 0 &&
        c.value <= MAX_PACK_TOTAL_VALUE
    );
    const pool = availableInSport.length > 0 ? availableInSport : fallbackAll;
    const flagship = pool.find((c) => c.rewardTier === 'A') || pool[0];
    if (flagship) {
      autoSeededRef.current = true;
      setSelectedIds([flagship.id]);
    }
  }, [loading, modeCards, sportFilter, searchParams, selectedIds.length]);

  // === 已選卡片與自動對應的後端難度（零心智負擔！）===
  const selectedCards = useMemo(
    () => selectedIds.map((id) => cardMap.get(id)).filter(Boolean) as UnifiedWishCard[],
    [selectedIds, cardMap]
  );

  const primaryCard = selectedCards[0] ?? null;

  const activeDifficulty: WishDifficulty = useMemo(() => {
    if (playMode === 'duel') return 'advanced';
    if (selectedCards.length > 0 && selectedCards.every((c) => c.sourceCol === 'shared')) {
      return 'beginner';
    }
    return 'intermediate';
  }, [playMode, selectedCards]);

  const activeSport: WishSportCategory = useMemo(() => {
    if (selectedCards.length > 0) return selectedCards[0].sport;
    return sportFilter;
  }, [selectedCards, sportFilter]);

  const sharedAvg = useMemo(() => {
    const sportMatched = sharedPools.filter((s) => !s.sport || s.sport === activeSport);
    return computeSharedPoolAverages(sportMatched.length > 0 ? sportMatched : sharedPools);
  }, [sharedPools, activeSport]);

  // === 必中對決：自動平衡各張卡百分比 ===
  useEffect(() => {
    if (playMode !== 'duel' || selectedCards.length === 0) return;
    setCustomProbs((prev) => {
      const ids = selectedCards.map((c) => c.id);
      const allPresent = ids.every(
        (id) =>
          typeof prev[id] === 'number' &&
          prev[id] >= WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT &&
          prev[id] <= WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
      );
      const total = ids.reduce((s, id) => s + (prev[id] || 0), 0);
      if (allPresent && Object.keys(prev).length === ids.length && total === 100) {
        return prev;
      }
      return buildEvenCustomProbs(ids);
    });
  }, [playMode, selectedCards]);

  // === 單卡狙擊：合法單抽價格區間與 3 顆直覺機率快捷檔位 ===
  const legalRange = useMemo(() => {
    if (playMode === 'duel' || selectedCards.length === 0) {
      return { minPrice: 100, maxPrice: 3000 };
    }
    return getEffectiveSinglePriceRange(selectedCards, activeDifficulty, sharedAvg, rtpConfig);
  }, [playMode, selectedCards, activeDifficulty, sharedAvg, rtpConfig]);

  // 切換卡片時，自動落在最親民的「小試手氣」門檻，降低新手第一抽心理負擔
  const selectedKey = selectedIds.join(',');
  useEffect(() => {
    if (playMode === 'duel' || selectedCards.length === 0) return;
    setSinglePrice(legalRange.minPrice);
  }, [playMode, selectedKey, legalRange.minPrice, selectedCards.length]);

  // === 即時計算引擎結果 ===
  const calculation = useMemo(() => {
    if (selectedCards.length === 0) return null;
    if (playMode === 'duel') {
      if (selectedCards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) return null;
      const ids = selectedCards.map((c) => c.id);
      const validProbs =
        ids.every(
          (id) =>
            typeof customProbs[id] === 'number' &&
            customProbs[id] >= WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT &&
            customProbs[id] <= WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
        ) &&
        ids.reduce((s, id) => s + (customProbs[id] || 0), 0) === 100
          ? customProbs
          : buildEvenCustomProbs(ids);
      return calculateAdvancedCustomPack(selectedCards, validProbs);
    }
    return calculateWishPackByPrice(selectedCards, singlePrice, sharedAvg, rtpConfig, activeDifficulty);
  }, [selectedCards, playMode, customProbs, singlePrice, sharedAvg, rtpConfig, activeDifficulty]);

  // 整合 ABCD 賞即時機率（自動彙整自選目標與副獎公池，直接顯示在 ABCD 賞按鈕上）
  const tierLiveOdds = useMemo(() => {
    if (!calculation || selectedCards.length === 0) return null;
    let a = 0;
    let b = 0;
    let c = 0;
    let d = 0;
    for (const item of calculation.cards) {
      const card = cardMap.get(item.cardId);
      const t = card?.rewardTier || 'A';
      if (t === 'A') a += item.probability;
      else if (t === 'B') b += item.probability;
      else if (t === 'C') c += item.probability;
    }
    if (playMode !== 'duel') {
      if (activeDifficulty === 'intermediate') {
        b += calculation.probB || 0;
      }
      c += calculation.probC || 0;
      d += calculation.probD || 0;
    }
    return {
      A: Math.round(a * 1000) / 10,
      B: Math.round(b * 1000) / 10,
      C: Math.round(c * 1000) / 10,
      D: Math.round(d * 1000) / 10,
    };
  }, [calculation, selectedCards.length, playMode, cardMap, activeDifficulty]);

  const liveDPhysicalProbPct = useMemo(() => {
    if (!calculation || playMode === 'duel') return 100;
    return Math.round(
      computeDPhysicalCardProb(
        calculation.singlePrice,
        calculation.probD,
        sharedAvg.avgDValue,
        rtpConfig.lambdaD,
        rtpConfig.enableRandomFillerCards !== false
      ) * 100
    );
  }, [calculation, playMode, sharedAvg.avgDValue, rtpConfig.lambdaD, rtpConfig.enableRandomFillerCards]);

  // 自選卡池固定顯示 4 大主分類（籃球 / 足球 / 棒球 / 其他；其他類卡片點入後可再篩選細類且可自由混搭）
  const availableSports = SPORT_FILTERS;

  // === 3 顆白話預算快捷檔位（小試手氣 / 熱門推薦 / 重擊衝刺），零滑桿壓力 ===
  const budgetTiers = useMemo(() => {
    if (playMode === 'duel' || selectedCards.length === 0) return [];
    const { minPrice, maxPrice } = legalRange;
    const makeTier = (id: 'light' | 'hot' | 'heavy', label: string, ratio: number, badge?: string) => {
      const rawPrice = ratio === 0 ? minPrice : minPrice + (maxPrice - minPrice) * ratio;
      const snapped = snapToPriceStep(rawPrice, minPrice, maxPrice);
      const sim = calculateWishPackByPrice(selectedCards, snapped, sharedAvg, rtpConfig, activeDifficulty);
      const prob = activeDifficulty === 'beginner' ? sim.probB : sim.probA;
      return {
        id,
        label,
        badge,
        price: sim.singlePrice,
        hitPct: Math.round(prob * 1000) / 10,
      };
    };

    const rawTiers = [
      makeTier('light', '小試手氣', 0),
      makeTier('hot', '熱門推薦', 0.5, '推薦'),
      makeTier('heavy', '重擊衝刺', 1),
    ];
    // 價差極小時去除重複金額檔位
    const deduped: typeof rawTiers = [];
    for (const t of rawTiers) {
      if (!deduped.some((x) => x.price === t.price)) {
        deduped.push(t);
      }
    }
    return deduped;
  }, [playMode, selectedCards, legalRange, sharedAvg, rtpConfig, activeDifficulty]);

  // 離開「其他」主分類時自動重設細類篩選
  useEffect(() => {
    if (sportFilter !== 'other') {
      setOtherSubFilter('all');
    }
  }, [sportFilter]);

  // 新手單卡模式下切換球種分類時，自動將右側目標卡換成該分類的招牌現貨卡
  useEffect(() => {
    if (loading || playMode !== 'sniper' || multiPickMode || selectedCards.length !== 1) return;
    if (selectedCards[0].sport === sportFilter) return;
    const pool = modeCards.filter(
      (c) =>
        c.sport === sportFilter &&
        (!isReservationActive(c.reservedUntil) || c.reservedByMe) &&
        c.stock > 0 &&
        c.value <= MAX_PACK_TOTAL_VALUE
    );
    const nextCard = pool.find((c) => c.rewardTier === 'A') || pool[0];
    if (nextCard) {
      setSelectedIds([nextCard.id]);
    }
  }, [sportFilter, loading, playMode, multiPickMode, selectedCards, modeCards]);

  // 統計「其他」主分類下各細類的現貨數量
  const otherSubCounts = useMemo(() => {
    const counts: Record<'all' | WishOtherSubCategory, number> = {
      all: 0,
      football: 0,
      marvel: 0,
      disney: 0,
      tcg: 0,
      girls: 0,
      actress: 0,
      misc: 0,
    };
    modeCards.forEach((c) => {
      if (c.sport !== 'other') return;
      counts.all += 1;
      const sub = c.subCategory || 'misc';
      counts[sub] = (counts[sub] || 0) + 1;
    });
    return counts;
  }, [modeCards]);

  // 即時計算目前運動分類下 A / B / C 賞真實價格區間（無現貨時退回全站區間）
  const tierPriceRanges = useMemo(() => {
    const result: Record<'A' | 'B' | 'C', string> = { A: '', B: '', C: '' };
    const sportCards = modeCards.filter((c) => c.sport === sportFilter);
    (['A', 'B', 'C'] as const).forEach((tier) => {
      const inSport = sportCards.filter((c) => c.rewardTier === tier);
      const list = inSport.length > 0 ? inSport : modeCards.filter((c) => c.rewardTier === tier);
      if (list.length === 0) return;
      let min = Infinity;
      let max = 0;
      for (const c of list) {
        if (c.value < min) min = c.value;
        if (c.value > max) max = c.value;
      }
      result[tier] =
        min === max
          ? `$${formatCompactPrice(min)}`
          : `$${formatCompactPrice(min)}~${formatCompactPrice(max)}`;
    });
    return result;
  }, [modeCards, sportFilter]);

  // 可直接 P+ 兌換的卡片數
  const redeemableCount = useMemo(() => {
    if (userBonusPoints === null || userBonusPoints <= 0) return 0;
    return modeCards.filter(
      (c) => (!isReservationActive(c.reservedUntil) || c.reservedByMe) && c.stock > 0 && userBonusPoints >= c.value
    ).length;
  }, [modeCards, userBonusPoints]);

  // 過濾與排序後的卡牆列表
  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modeCards
      .filter((c) => {
        if (c.sport !== sportFilter) return false;
        if (sportFilter === 'other' && otherSubFilter !== 'all' && (c.subCategory || 'misc') !== otherSubFilter) {
          return false;
        }
        if (tierFilter !== 'all' && c.rewardTier !== tierFilter) return false;
        if (redeemableOnly) {
          if (userBonusPoints === null || userBonusPoints < c.value) return false;
          if (isReservationActive(c.reservedUntil) && !c.reservedByMe) return false;
        }
        if (q && !c.title.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (sortOrder === 'desc' ? b.value - a.value : a.value - b.value));
  }, [modeCards, sportFilter, otherSubFilter, tierFilter, redeemableOnly, userBonusPoints, searchQuery, sortOrder]);

  // 單抽金額與命中機率雙向文字輸入提交函式
  const commitPriceInput = useCallback(() => {
    setEditingPrice(false);
    const cleaned = Number(priceDraft.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(cleaned) || cleaned <= 0) return;
    const snapped = snapToPriceStep(cleaned, legalRange.minPrice, legalRange.maxPrice);
    setSinglePrice(snapped);
  }, [priceDraft, legalRange.minPrice, legalRange.maxPrice]);

  const commitProbInput = useCallback(() => {
    setEditingProb(false);
    if (selectedCards.length === 0) return;
    const cleaned = Number(probDraft.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(cleaned) || cleaned <= 0) return;
    try {
      const calc = calculateWishPackByProb(
        selectedCards,
        cleaned / 100,
        sharedAvg,
        rtpConfig,
        activeDifficulty
      );
      setSinglePrice(calc.singlePrice);
    } catch {
      // ignore invalid range
    }
  }, [probDraft, selectedCards, sharedAvg, rtpConfig, activeDifficulty]);

  // 切換篩選條件或模式時自動回到第 1 頁
  useEffect(() => {
    setCurrentPage(1);
  }, [sportFilter, otherSubFilter, playMode, tierFilter, redeemableOnly, searchQuery, sortOrder, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredCards.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedCards = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCards.slice(start, start + pageSize);
  }, [filteredCards, safePage, pageSize]);

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage));
      setCurrentPage(clamped);
    },
    [totalPages]
  );

  // 桌機鍵盤左右方向鍵快速翻頁（輸入框與彈窗開啟時自動停用，避免干擾）
  useEffect(() => {
    if (typeof window === 'undefined' || totalPages <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (openingModalOpen || detailCard || showGuideModal || showPresetsModal || poolPreviewTier || redeemConfirmCard) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' && safePage < totalPages) {
        goToPage(safePage + 1);
      } else if (e.key === 'ArrowLeft' && safePage > 1) {
        goToPage(safePage - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalPages, safePage, goToPage, openingModalOpen, detailCard, showGuideModal, showPresetsModal, poolPreviewTier, redeemConfirmCard]);

  // 產生精簡分頁頁碼（最多顯示 5 個頁碼＋省略號）
  const pageNumbers = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | 'ellipsis'> = [1];
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    if (start > 2) pages.push('ellipsis');
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  // === 核心選卡動作（新手預設單卡直接切換零負擔；開啟多卡混搭或雙卡 PK 可自由選 1～10 張）===
  const handleSelectCard = useCallback(
    (card: UnifiedWishCard, openMobilePanel = false) => {
      if (isReservationActive(card.reservedUntil) && !card.reservedByMe) {
        showToast('error', '此卡片正由其他玩家鎖定保護中，請稍候再試。');
        return;
      }

      const isSinglePickFlow = playMode === 'sniper' && !multiPickMode && selectedIds.length <= 1;

      // 單卡直覺模式：點別張直接換這張抽，點已選中卡片開啟大圖詳情
      if (isSinglePickFlow) {
        if (selectedIds.includes(card.id)) {
          setDetailCard(card);
          return;
        }
        if (card.value > MAX_PACK_TOTAL_VALUE) {
          showToast('error', `卡片價值超過單包上限 NT$${MAX_PACK_TOTAL_VALUE.toLocaleString()}。`);
          return;
        }
        setSelectedIds([card.id]);
        if (openMobilePanel) {
          setMobileSheetOpen(true);
        }
        return;
      }

      // 多卡混搭 / 雙卡 PK 模式：點已選中 → 移除
      if (selectedIds.includes(card.id)) {
        setSelectedIds((prev) => prev.filter((id) => id !== card.id));
        return;
      }

      // 同運動分類檢查
      if (selectedCards.length > 0 && card.sport !== selectedCards[0].sport) {
        showToast('error', '同一包限同運動分類，請先清空目前選擇或挑選同分類卡片。');
        return;
      }

      const maxCards = playMode === 'duel' ? MAX_DUEL_CARDS : MAX_SNIPER_MULTI_CARDS;
      if (selectedIds.length >= maxCards) {
        showToast('error', `最多只能挑選 ${maxCards} 張卡片。`);
        return;
      }

      const nextTotal = selectedCards.reduce((s, c) => s + c.value, 0) + card.value;
      if (nextTotal > MAX_PACK_TOTAL_VALUE) {
        showToast('error', `已超過總值上限 NT$${MAX_PACK_TOTAL_VALUE.toLocaleString()}（加入後將達 NT$${nextTotal.toLocaleString()}）。`);
        return;
      }

      setSelectedIds((prev) => [...prev, card.id]);
      if (openMobilePanel) {
        setMobileSheetOpen(true);
      }
    },
    [playMode, multiPickMode, selectedIds, selectedCards, showToast]
  );

  const handleSwitchMode = (nextMode: PlayMode) => {
    if (nextMode === playMode) return;
    setPlayMode(nextMode);
    setCustomProbs({});
    setMobileSheetOpen(false);
    setDrawCount(1);
    setTierFilter('all');
    setShowAdvancedControls(false);

    const pool = modeCards.filter(
      (c) =>
        c.sport === sportFilter &&
        (!isReservationActive(c.reservedUntil) || c.reservedByMe) &&
        c.stock > 0
    );

    if (nextMode === 'duel') {
      // 切到「雙卡 PK」自動配好 1 組 50/50 雙星對決，讓新手立刻秒懂 PK 玩法
      const sorted = [...pool].sort((a, b) => b.value - a.value);
      let pair: UnifiedWishCard[] | null = null;
      for (let i = 0; i < Math.min(8, sorted.length); i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          if (sorted[i].value + sorted[j].value <= MAX_PACK_TOTAL_VALUE) {
            pair = [sorted[i], sorted[j]];
            break;
          }
        }
        if (pair) break;
      }
      if (pair) {
        setSelectedIds([pair[0].id, pair[1].id]);
        setCustomProbs({ [pair[0].id]: 50, [pair[1].id]: 50 });
      } else {
        setSelectedIds([]);
      }
    } else {
      setMultiPickMode(false);
      const flagship =
        pool.find((c) => c.rewardTier === 'A' && c.value <= MAX_PACK_TOTAL_VALUE) ||
        pool.find((c) => c.value <= MAX_PACK_TOTAL_VALUE);
      setSelectedIds(flagship ? [flagship.id] : []);
    }
  };

  // === 1 秒開玩：三大遊戲劇本快捷組包（依目前運動分類真實現貨自動挑選）===
  const handleQuickScenario = useCallback(
    (scenario: 'starter' | 'random' | 'duel5050', openMobile = false) => {
      const pool = modeCards.filter(
        (c) =>
          c.sport === sportFilter &&
          (!isReservationActive(c.reservedUntil) || c.reservedByMe) &&
          c.stock > 0
      );
      if (pool.length === 0) {
        showToast('error', '此分類目前沒有可選的現貨卡片，請切換其他分類試試！');
        return;
      }

      if (scenario === 'starter') {
        const aCards = pool.filter((c) => c.rewardTier === 'A' && c.value <= MAX_PACK_TOTAL_VALUE);
        const candidates = aCards.length > 0 ? aCards : pool.filter((c) => c.value <= MAX_PACK_TOTAL_VALUE);
        if (candidates.length === 0) {
          showToast('error', '找不到符合金額上限的現貨卡片。');
          return;
        }
        // 從前幾名人氣高價卡中隨機挑 1 張，讓每次點都有驚喜感
        const topSlice = candidates.slice(0, Math.min(6, candidates.length));
        const pick = topSlice[Math.floor(Math.random() * topSlice.length)];
        const diff: WishDifficulty = pick.sourceCol === 'shared' ? 'beginner' : 'intermediate';
        const range = getEffectiveSinglePriceRange([pick], diff, sharedAvg, rtpConfig);
        setPlayMode('sniper');
        setTierFilter('all');
        setCustomProbs({});
        setSelectedIds([pick.id]);
        setSinglePrice(range.minPrice);
        setDrawCount(1);
        if (openMobile) setMobileSheetOpen(true);
        showToast('success', `已鎖定「${pick.title}」，低門檻 💎 ${range.minPrice.toLocaleString()} 開衝！`);
        return;
      }

      if (scenario === 'random') {
        const shuffled = [...pool].sort(() => Math.random() - 0.5);
        const picked: UnifiedWishCard[] = [];
        let sumVal = 0;
        // 盡量混搭不同賞級（最多 3 張，總值不超過上限）
        for (const wantTier of ['A', 'B', 'C'] as const) {
          const match = shuffled.find(
            (c) =>
              c.rewardTier === wantTier &&
              !picked.some((p) => p.id === c.id) &&
              sumVal + c.value <= MAX_PACK_TOTAL_VALUE
          );
          if (match) {
            picked.push(match);
            sumVal += match.value;
          }
        }
        for (const c of shuffled) {
          if (picked.length >= 3) break;
          if (!picked.some((p) => p.id === c.id) && sumVal + c.value <= MAX_PACK_TOTAL_VALUE) {
            picked.push(c);
            sumVal += c.value;
          }
        }
        if (picked.length === 0) {
          showToast('error', '找不到可隨機組合的現貨卡片。');
          return;
        }
        const diff: WishDifficulty = picked.every((c) => c.sourceCol === 'shared') ? 'beginner' : 'intermediate';
        const range = getEffectiveSinglePriceRange(picked, diff, sharedAvg, rtpConfig);
        const sweetSpot = snapToPriceStep(
          range.minPrice + (range.maxPrice - range.minPrice) * 0.3,
          range.minPrice,
          range.maxPrice
        );
        setPlayMode('sniper');
        setMultiPickMode(true);
        setTierFilter('all');
        setCustomProbs({});
        setSelectedIds(picked.map((c) => c.id));
        setSinglePrice(sweetSpot);
        setDrawCount(1);
        if (openMobile) setMobileSheetOpen(true);
        showToast('success', `已為你隨機盲配 ${picked.length} 張卡包，隨時可再重洗或開撕！`);
        return;
      }

      if (scenario === 'duel5050') {
        const sorted = [...pool].sort((a, b) => b.value - a.value);
        let pair: UnifiedWishCard[] | null = null;
        // 優先找 1 張熱門高價卡 + 1 張親民好卡（或兩張總和不超過 15 萬的精選卡）
        for (let i = 0; i < Math.min(8, sorted.length); i++) {
          for (let j = i + 1; j < sorted.length; j++) {
            if (sorted[i].value + sorted[j].value <= MAX_PACK_TOTAL_VALUE) {
              pair = [sorted[i], sorted[j]];
              break;
            }
          }
          if (pair) break;
        }
        if (!pair) {
          showToast('error', '此分類目前無法湊出 2 張總值 15 萬內的對決組合。');
          return;
        }
        const ids = pair.map((c) => c.id);
        setPlayMode('duel');
        setTierFilter('all');
        setSelectedIds(ids);
        setCustomProbs({ [ids[0]]: 50, [ids[1]]: 50 });
        setDrawCount(1);
        if (openMobile) setMobileSheetOpen(true);
        showToast('success', '已建立 50/50 雙星直球對決！一抽直接抽出其中 1 張。');
      }
    },
    [modeCards, sportFilter, sharedAvg, rtpConfig, showToast]
  );

  // === 直球對決快捷勝率配置 ===
  const applyDuelSplitPreset = useCallback(
    (preset: 'even' | 'underdog' | 'heavy') => {
      if (selectedCards.length < 2) return;
      const ids = selectedCards.map((c) => c.id);
      if (preset === 'even') {
        setCustomProbs(buildEvenCustomProbs(ids));
        return;
      }
      // 找出最高價卡作為主角卡
      const topCardObj = selectedCards.reduce((best, c) => (c.value > best.value ? c : best), selectedCards[0]);
      const targetPct = preset === 'underdog' ? 20 : 70;
      setCustomProbs((prev) => rebalanceCustomProbs(ids, prev, topCardObj.id, targetPct));
    },
    [selectedCards]
  );

  // 比對目前配置是否已收藏（同模式＋同卡片組合）
  const currentConfigSignature = useMemo(() => {
    if (selectedIds.length === 0) return '';
    return `${playMode}:${[...selectedIds].sort().join(',')}`;
  }, [playMode, selectedIds]);

  const matchedSavedPreset = useMemo(() => {
    if (!currentConfigSignature) return null;
    return (
      savedPresets.find(
        (p) => `${p.playMode}:${[...p.cardIds].sort().join(',')}` === currentConfigSignature
      ) || null
    );
  }, [savedPresets, currentConfigSignature]);

  const handleToggleSaveCurrentPreset = useCallback(() => {
    if (selectedCards.length === 0 || !calculation) return;

    if (matchedSavedPreset) {
      persistPresets(savedPresets.filter((p) => p.id !== matchedSavedPreset.id));
      showToast('success', '已從愛心收藏移除此配置。');
      return;
    }

    const nextPreset: SavedWishPreset = {
      id: `wp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playMode,
      sport: activeSport,
      cardIds: selectedCards.map((c) => c.id),
      singlePrice: calculation.singlePrice,
      customProbs: playMode === 'duel' ? { ...customProbs } : undefined,
      previewCards: selectedCards.slice(0, 3).map((c) => ({
        id: c.id,
        title: c.title,
        imageUrl: c.imageUrl,
        value: c.value,
      })),
      savedAt: Date.now(),
    };

    persistPresets([nextPreset, ...savedPresets]);
    showToast('success', '已儲存配置！點上方愛心 ♡ 隨時一鍵調用。');
  }, [
    selectedCards,
    calculation,
    matchedSavedPreset,
    savedPresets,
    persistPresets,
    showToast,
    playMode,
    activeSport,
    customProbs,
  ]);

  const handleApplySavedPreset = useCallback(
    (preset: SavedWishPreset) => {
      const availableCards = preset.cardIds
        .map((id) => cardMap.get(id))
        .filter((c): c is UnifiedWishCard => {
          if (!c) return false;
          if (isReservationActive(c.reservedUntil) && !c.reservedByMe) return false;
          return true;
        });

      if (availableCards.length === 0) {
        showToast('error', '此配置內的卡片目前都已售出或被鎖定中。');
        return;
      }

      if (preset.playMode === 'duel' && availableCards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) {
        showToast('error', '直球對決至少需 2 張現貨卡片，此配置可用卡片不足。');
        return;
      }

      const validIds = availableCards.map((c) => c.id);
      setPlayMode(preset.playMode);
      setSportFilter(availableCards[0].sport || preset.sport);
      setTierFilter('all');
      setSelectedIds(validIds);
      if (preset.playMode === 'duel') {
        const storedProbs = preset.customProbs || {};
        const allValid =
          validIds.every((id) => typeof storedProbs[id] === 'number' && storedProbs[id] >= 1) &&
          validIds.reduce((s, id) => s + (storedProbs[id] || 0), 0) === 100;
        setCustomProbs(allValid ? storedProbs : buildEvenCustomProbs(validIds));
      } else {
        setCustomProbs({});
        if (preset.singlePrice >= WISH_PACK_CONFIG.MIN_PRICE) {
          setSinglePrice(preset.singlePrice);
        }
      }
      setShowPresetsModal(false);
      const skipped = preset.cardIds.length - validIds.length;
      showToast(
        'success',
        skipped > 0
          ? `已載入 ${validIds.length} 張現貨卡片（略過 ${skipped} 張已售出）。`
          : `已套用您的收藏配置（${validIds.length} 張）！`
      );
    },
    [cardMap, showToast]
  );

  const handleDeleteSavedPreset = useCallback(
    (presetId: string) => {
      persistPresets(savedPresets.filter((p) => p.id !== presetId));
    },
    [savedPresets, persistPresets]
  );

  // === 鎖定保護 5 分鐘 ===
  const handleLockCard = async (card: UnifiedWishCard) => {
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員再鎖定卡片。');
      return;
    }
    const freeLeft = userLockQuota?.freeRemainingToday ?? 0;
    if (freeLeft <= 0) {
      const ok = window.confirm(
        `您目前無今日免費鎖卡額度，確定要花費 100 鑽將「${card.title}」鎖定保護 5 分鐘嗎？`
      );
      if (!ok) return;
    }
    setLockingId(card.id);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/reserve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cardId: card.id,
          ...(card.sourceCol === 'shared' ? { source: 'shared' } : {}),
        }),
      });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.error || '鎖定失敗');
      if (typeof json.nextPoints === 'number') setUserPoints(json.nextPoints);
      if (typeof json.freeRemainingToday === 'number' && typeof json.dailyFreeQuota === 'number') {
        setUserLockQuota((prev) => ({
          userLevel: prev?.userLevel || '會員',
          dailyFreeQuota: json.dailyFreeQuota,
          freeRemainingToday: json.freeRemainingToday,
        }));
      }
      showToast(
        'success',
        json.usedFreeQuota
          ? `已免費鎖定「${card.title}」5 分鐘！（今日剩 ${json.freeRemainingToday} 次）`
          : `已鎖定「${card.title}」5 分鐘保護！`
      );
      await loadCatalog();
    } catch (e: any) {
      showToast('error', e?.message || '鎖定卡片失敗');
    } finally {
      setLockingId(null);
    }
  };

  // === P+ 紅利直接兌換 ===
  const executeRedeem = async (card: UnifiedWishCard) => {
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員。');
      return;
    }
    setRedeemingId(card.id);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cardId: card.id,
          ...(card.sourceCol === 'shared' ? { source: 'shared' } : {}),
        }),
      });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.error || '兌換失敗');
      setRedeemConfirmCard(null);
      setDetailCard(null);
      showToast('success', `兌換成功！「${card.title}」已直接存入您的卡庫。`);
      if (typeof json.bonusPoints === 'number') setUserBonusPoints(json.bonusPoints);
      if (typeof json.wishEnergy === 'number') {
        setUserState((prev) => (prev ? { ...prev, wishEnergy: json.wishEnergy } : prev));
      }
      await loadCatalog();
    } catch (e: any) {
      showToast('error', e?.message || '兌換失敗');
    } finally {
      setRedeemingId(null);
    }
  };

  // === 分享目前配置連結（完整保留 customProbs）===
  const handleShareConfig = async () => {
    if (selectedCards.length === 0 || !calculation || typeof window === 'undefined') return;
    const params = new URLSearchParams();
    params.set('mode', playMode);
    params.set('cards', selectedCards.map((c) => c.id).join(','));
    if (playMode === 'duel') {
      params.set(
        'probs',
        selectedCards.map((c) => Math.round(Number(customProbs[c.id]) || 0)).join(',')
      );
    } else {
      params.set('price', String(calculation.singlePrice));
    }
    const shareUrl = `${window.location.origin}/wish-pack?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('success', '已複製分享連結，貼給卡友即可一鍵開啟同款配置！');
    } catch {
      showToast('error', '複製失敗，請手動複製網址。');
    }
  };

  // === 開啟開卡儀式 ===
  const handleOpenDrawModal = () => {
    if (!calculation) {
      showToast(
        'error',
        playMode === 'duel' ? '請先挑選至少 2 張卡片建立直球對決！' : '請先點擊一張想要挑戰的球卡！'
      );
      return;
    }
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員再開始開卡！');
      return;
    }
    const effectiveCount: 1 | 3 | 10 = playMode === 'duel' ? 1 : drawCount;
    const cost = getWishDrawTotalCost(calculation.singlePrice, effectiveCount);
    if (userPoints !== null && userPoints < cost) {
      setTopUpShortfall(Math.max(0, cost - userPoints));
      setTopUpOpen(true);
      return;
    }
    sessionHitCountsRef.current = new Map();
    pendingRemoveIdsRef.current = [];
    setOpeningInitialCount(effectiveCount);
    setOpeningModalOpen(true);
  };

  // === 執行真實開抽 API（不提前彈出劇透 Toast！）===
  const executeWishDraw = async (count: 1 | 3 | 10): Promise<WishDrawResponseData | null> => {
    if (!calculation || !auth?.currentUser) return null;
    const effectiveCount: 1 | 3 | 10 = playMode === 'duel' ? 1 : count;
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          difficulty: activeDifficulty,
          cardIds: selectedCards.map((c) => c.id),
          cardSpecs: selectedCards.map((c) => ({
            id: c.id,
            source: c.sourceCol,
            ...(playMode === 'duel' ? { probPct: Math.round(Number(customProbs[c.id]) || 0) } : {}),
          })),
          budgetSport: activeSport,
          singlePrice: calculation.singlePrice,
          drawCount: effectiveCount,
        }),
      });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.error || '開抽失敗');

      if (typeof json.nextPoints === 'number') setUserPoints(json.nextPoints);
      if (typeof json.bonusPoints === 'number') setUserBonusPoints(json.bonusPoints);

      // 累計本次開窗連抽各卡命中次數，精準判斷多庫存卡是否抽乾（防再抽一次報 400）
      let anyTargetDepleted = false;
      if (Array.isArray(json.outcomes)) {
        for (const o of json.outcomes) {
          const cid = String(o?.cardId || '');
          if (cid && !o?.isPoints) {
            sessionHitCountsRef.current.set(cid, (sessionHitCountsRef.current.get(cid) || 0) + 1);
          }
        }
        for (const cardObj of selectedCards) {
          const totalHits = sessionHitCountsRef.current.get(cardObj.id) || 0;
          if (cardObj.stock >= 0 && totalHits >= cardObj.stock) {
            pendingRemoveIdsRef.current.push(cardObj.id);
            anyTargetDepleted = true;
          }
        }
      }

      return {
        outcomes: json.outcomes || [],
        totalCost: json.totalCost || calculation.singlePrice * effectiveCount,
        totalEnergyGained: json.totalEnergyGained || 0,
        wishEnergy: json.wishEnergy ?? 0,
        stoppedEarlyReason: json.stoppedEarlyReason || (anyTargetDepleted ? 'ALL_TARGET_WON' : null),
      };
    } catch (e: any) {
      showToast('error', e?.message || '開抽失敗，請稍後再試');
      return null;
    }
  };

  // === 保底公池預覽清單 ===
  const poolPreviewItems = useMemo(() => {
    if (!poolPreviewTier) return [];
    return sharedPools
      .filter((s) => {
        if (s.rewardTier !== poolPreviewTier) return false;
        if (s.stock !== -1 && s.stock < 1) return false;
        if (poolPreviewTier !== 'D' && s.sport && s.sport !== activeSport) return false;
        return true;
      })
      .sort((a, b) => b.value - a.value);
  }, [sharedPools, poolPreviewTier, activeSport]);

  // === 共用遊戲控制台內容（電腦版右側常駐 / 手機版底部彈出）===
  const renderConsoleContent = (isMobileSheet: boolean) => {
    const isDuel = playMode === 'duel';

    if (selectedCards.length === 0) {
      return (
        <div className="space-y-5 py-1">
          {/* 頂部舞台標頭 */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/35 bg-gradient-to-b from-amber-300/[0.14] to-amber-500/[0.03] text-[#FDE68A] shadow-[inset_0_1px_0_rgba(253,230,138,0.35)]">
              {isDuel ? <Swords className="h-5 w-5" /> : <Crosshair className="h-5 w-5" />}
            </div>
            <div className="space-y-1">
              <h3 className="text-[17px] font-black tracking-[-0.02em] text-white">
                {isDuel ? '建立你的直球對決' : '開始組你的自選卡池'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed text-pretty">
                {isDuel
                  ? '任選 2～10 張拉勝率條，一抽直接從你選的卡抽出 1 張'
                  : '點左側挑神卡，或用下方「1 秒開玩」馬上體驗'}
              </p>
            </div>
          </div>

          {/* 1 秒開玩：整合式曜石動作列表（消除巢狀框線雜訊） */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1 text-[11px] font-bold">
              <span className="text-slate-400">不想慢慢挑？直接幫你配</span>
              <span className="text-[#FDE68A] tracking-wide">1 秒開玩</span>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#070b14]/85 divide-y divide-white/[0.06] overflow-hidden">
              <button
                type="button"
                onClick={() => handleQuickScenario('starter', isMobileSheet)}
                className="group w-full px-3.5 py-3 text-left bg-gradient-to-r from-amber-400/[0.1] via-amber-400/[0.03] to-transparent [@media(hover:hover)]:hover:from-amber-400/[0.16] active:scale-[0.99] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FDE68A]/70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-amber-400/15 text-[#FDE68A]">
                    <Flame className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-black text-white [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors duration-150">
                      手氣試水溫・小額衝神卡
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      自動挑 1 張人氣 A 賞，用最低門檻小額搏高倍
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#FDE68A]/80 [@media(hover:hover)]:group-hover:translate-x-0.5 transition-transform duration-150 ease-[var(--ease-out)]" />
              </button>

              <button
                type="button"
                onClick={() => handleQuickScenario('random', isMobileSheet)}
                className="group w-full px-3.5 py-3 text-left [@media(hover:hover)]:hover:bg-white/[0.04] active:scale-[0.99] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FDE68A]/70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-slate-300 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors duration-150">
                    <Dices className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-slate-100 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors duration-150">
                      隨機盲配 3 卡・驚喜混搭包
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      A / B / C 賞隨機組 1 包，每次點都換新組合
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 [@media(hover:hover)]:group-hover:text-[#FDE68A] [@media(hover:hover)]:group-hover:translate-x-0.5 transition-[color,transform] duration-150 ease-[var(--ease-out)]" />
              </button>

              <button
                type="button"
                onClick={() => handleQuickScenario('duel5050', isMobileSheet)}
                className="group w-full px-3.5 py-3 text-left [@media(hover:hover)]:hover:bg-white/[0.04] active:scale-[0.99] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FDE68A]/70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-amber-200/90">
                    <Swords className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-slate-100 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors duration-150">
                      雙星 50/50 直球對決
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      挑 2 張頂級卡一抽決勝負，100% 池內出卡
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 [@media(hover:hover)]:group-hover:text-[#FDE68A] [@media(hover:hover)]:group-hover:translate-x-0.5 transition-[color,transform] duration-150 ease-[var(--ease-out)]" />
              </button>
            </div>
          </div>

          {/* 底部低調提示（移除線框感虛線框） */}
          <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] font-medium text-slate-400">
            <ChevronLeft className="h-3.5 w-3.5 text-[#FDE68A]/75 shrink-0" />
            <span>或直接點擊左側任一張球卡自由裝填（最多 10 張）</span>
          </div>
        </div>
      );
    }

    // ⚔️ 直球對決模式：尚未湊滿 2 張
    if (isDuel && selectedCards.length < 2) {
      const handleAutoPickSecond = () => {
        if (!primaryCard) return;
        const remainBudget = MAX_PACK_TOTAL_VALUE - primaryCard.value;
        const partnerPool = modeCards.filter(
          (c) =>
            c.id !== primaryCard.id &&
            c.sport === primaryCard.sport &&
            c.value <= remainBudget &&
            (!isReservationActive(c.reservedUntil) || c.reservedByMe) &&
            c.stock > 0
        );
        if (partnerPool.length === 0) {
          showToast('error', '目前找不到可配對的第 2 張同分類現貨卡。');
          return;
        }
        const partner = partnerPool[Math.floor(Math.random() * Math.min(8, partnerPool.length))];
        setSelectedIds([primaryCard.id, partner.id]);
        setCustomProbs({ [primaryCard.id]: 50, [partner.id]: 50 });
      };

      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#FDE68A]">已裝填 1 張・再選 1 張就能對決</span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              清空
            </button>
          </div>
          {primaryCard && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-300/35 bg-white/[0.03] p-2.5">
              <div className="h-16 w-12 rounded-lg bg-black/50 border border-white/10 overflow-hidden shrink-0">
                <img src={primaryCard.imageUrl} alt={primaryCard.title} onError={handleCardImgError} className="h-full w-full object-contain" referrerPolicy="no-referrer" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white line-clamp-2">{primaryCard.title}</div>
                <div className="mt-1 text-xs font-black text-[#FDE68A] tabular-nums">
                  NT${primaryCard.value.toLocaleString()}
                </div>
              </div>
            </div>
          )}
          <div className="rounded-xl border border-dashed border-amber-300/30 bg-black/30 p-4 text-center space-y-3">
            <p className="text-xs text-slate-300">
              請從左側再點選至少 1 張同分類球卡（最多 10 張、總值上限 NT$150,000）
            </p>
            <button
              type="button"
              onClick={handleAutoPickSecond}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-400/15 px-3.5 py-2 text-xs font-black text-[#FDE68A] hover:bg-amber-400/25 transition cursor-pointer"
            >
              <Dices className="h-3.5 w-3.5" />
              <span>幫我隨機配第 2 張對決卡</span>
            </button>
          </div>
        </div>
      );
    }

    if (!calculation) return null;

    const effectiveCount: 1 | 3 | 10 = isDuel ? 1 : drawCount;
    const totalCost = getWishDrawTotalCost(calculation.singlePrice, effectiveCount);
    const totalSelectedValue = selectedCards.reduce((s, c) => s + c.value, 0);
    const capacityPct = Math.min(100, Math.round((totalSelectedValue / MAX_PACK_TOTAL_VALUE) * 100));
    const targetProbVal = activeDifficulty === 'beginner' ? calculation.probB : calculation.probA;
    const totalHitPct = Math.round(targetProbVal * 1000) / 10;
    const isInsufficient = userPoints !== null && userPoints < totalCost;

    // 狙擊模式 4 段機率分布條（目標卡 / 副獎B / 副獎C / 保底D）
    const sniperTargetPct = Math.round(targetProbVal * 1000) / 10;
    const sniperBonusBPct = activeDifficulty === 'intermediate' ? Math.round((calculation.probB || 0) * 1000) / 10 : 0;
    const sniperBonusCPct = Math.round((calculation.probC || 0) * 1000) / 10;
    const sniperBonusDPct = Math.max(0, Math.round((100 - sniperTargetPct - sniperBonusBPct - sniperBonusCPct) * 10) / 10);

    // 直球對決各卡色票（克制黑金系高辨識度）
    const duelBarColors = [
      'bg-gradient-to-r from-[#FDE68A] to-amber-400',
      'bg-slate-200',
      'bg-emerald-400',
      'bg-cyan-300',
      'bg-amber-600',
      'bg-slate-400',
      'bg-emerald-600',
      'bg-sky-500',
      'bg-rose-400',
      'bg-amber-200',
    ];

    return (
      <div className="space-y-2.5">
        {/* 多卡 / PK 模式才顯示容量列，單卡新手模式直接從目標卡大圖開始（零冗餘標題！） */}
        {(isDuel || multiPickMode || selectedCards.length > 1) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-white font-black">
                  {isDuel ? 'PK 卡組' : '自選多卡'}{' '}
                  <span className="text-[#FDE68A]">{selectedCards.length}</span>/10
                </span>
                <span className="text-slate-400 truncate">
                  NT${totalSelectedValue.toLocaleString()} / 15萬
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleQuickScenario(isDuel ? 'duel5050' : 'random', isMobileSheet)}
                  title="隨機換一組卡片"
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-slate-300 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.96] transition-[transform,border-color,color] duration-150 ease-[var(--ease-out)] cursor-pointer"
                >
                  <Dices className="h-3 w-3" />
                  <span>換一組</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setMultiPickMode(false);
                    if (isMobileSheet) setMobileSheetOpen(false);
                  }}
                  className="rounded-md px-1.5 py-0.5 text-slate-400 [@media(hover:hover)]:hover:bg-rose-500/15 [@media(hover:hover)]:hover:text-rose-300 active:scale-[0.96] transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] cursor-pointer"
                >
                  清空
                </button>
              </div>
            </div>
            <div className="h-1 w-full rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-[#FDE68A] to-amber-300 transition-all duration-300"
                style={{ width: `${Math.max(4, capacityPct)}%` }}
              />
            </div>
          </div>
        )}

        {/* 1. 目標卡大焦點（去內框設計：卡圖直接懸浮於微金光暈展台，零層層套框） */}
        {!isDuel && selectedCards.length === 1 && primaryCard ? (
          <div className="flex items-center gap-3 pb-2.5 border-b border-white/[0.07]">
            <button
              type="button"
              onClick={() => setDetailCard(primaryCard)}
              className="group relative h-[88px] w-[66px] shrink-0 overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_50%_45%,rgba(253,230,138,0.12)_0%,transparent_72%)] p-1 cursor-pointer"
              title="點擊放大檢視或鎖卡"
            >
              {primaryCard.imageUrl ? (
                <img
                  src={primaryCard.imageUrl}
                  alt={primaryCard.title}
                  onError={handleCardImgError}
                  className="h-full w-full object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)] transition-transform duration-200 group-hover:scale-105"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Sparkles className="h-6 w-6 text-amber-300/50 m-auto" />
              )}
              <span className="absolute bottom-0.5 right-0.5 rounded-full bg-black/85 p-1 text-slate-300 opacity-75 group-hover:opacity-100 group-hover:text-[#FDE68A] transition">
                <ZoomIn className="h-2.5 w-2.5" />
              </span>
            </button>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wide text-slate-400">
                  目標神卡{primaryCard.reservedByMe ? ' · 已鎖定' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickScenario('starter', isMobileSheet)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-slate-400 hover:bg-white/[0.06] hover:text-[#FDE68A] transition cursor-pointer"
                >
                  <Dices className="h-3 w-3" />
                  <span>換一張</span>
                </button>
              </div>
              <div className="text-[13.5px] font-bold text-white leading-snug line-clamp-2">
                {primaryCard.title}
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums pt-0.5">
                <span className="text-lg font-black text-[#FDE68A] tracking-tight">
                  NT${primaryCard.value.toLocaleString()}
                </span>
                <span className="text-xs font-bold text-amber-200/85">
                  命中 {totalHitPct.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {/* 非對決多卡時，顯示微型實體卡裝填橫槽（像把卡排進卡冊一樣直覺！） */}
            {!isDuel && selectedCards.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {selectedCards.map((card, idx) => {
                  const probItem = calculation.cards.find((x) => x.cardId === card.id);
                  const probPct = Math.round((probItem?.probability || 0) * 1000) / 10;
                  return (
                    <div
                      key={card.id}
                      className="group relative shrink-0 w-[64px] rounded-xl border border-amber-300/30 bg-white/[0.03] p-1 text-center"
                      title={card.title}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== card.id))}
                        aria-label={`移除 ${card.title}`}
                        className="absolute -top-1.5 -right-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-[#0a0f1c] border border-white/25 text-slate-300 hover:border-rose-400 hover:text-rose-300 transition cursor-pointer"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailCard(card)}
                        className="block w-full aspect-[3/4] rounded-lg bg-black/50 overflow-hidden cursor-pointer"
                      >
                        <img
                          src={card.imageUrl}
                          alt={card.title}
                          onError={handleCardImgError}
                          className="h-full w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      </button>
                      <div className="mt-1 text-[9.5px] font-mono font-black text-[#FDE68A] tabular-nums leading-none">
                        #{idx + 1} · {probPct.toFixed(1)}%
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {isDuel && selectedCards.length === 2 && (() => {
              const c1 = selectedCards[0];
              const c2 = selectedCards[1];
              // 雙卡對決：確保兩張卡皆合法介於 [MIN, MAX]（例如 10% ~ 90%，使 100 - p1 也不超過 90%）
              const minP1 = Math.max(
                WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT,
                100 - WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
              );
              const maxP1 = Math.min(
                WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT,
                100 - WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT
              );
              const p1 = Math.max(
                minP1,
                Math.min(maxP1, Math.round(Number(customProbs[c1.id]) || 50))
              );
              const p2 = 100 - p1;
              const setPairSplit = (nextP1: number) => {
                const clamped = Math.max(minP1, Math.min(maxP1, Math.round(nextP1)));
                setCustomProbs({ [c1.id]: clamped, [c2.id]: 100 - clamped });
              };
              return (
                <div className="space-y-3 pb-3 border-b border-white/[0.07]">
                  {/* ⚔️ 1v1 極簡對決舞台：每張卡只出現一次（左金 vs 右銀） */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    {/* 左卡 */}
                    <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
                      <div className="relative group">
                        <button
                          type="button"
                          onClick={() => setDetailCard(c1)}
                          title={c1.title}
                          className="h-[88px] w-[66px] rounded-xl bg-[radial-gradient(ellipse_at_50%_45%,rgba(253,230,138,0.14)_0%,transparent_72%)] p-1 flex items-center justify-center cursor-pointer"
                        >
                          <img
                            src={c1.imageUrl}
                            alt={c1.title}
                            onError={handleCardImgError}
                            className="h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.85)] transition-transform duration-200 group-hover:scale-105"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== c1.id))}
                          aria-label="移除左卡"
                          className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#0a0f1c] text-slate-400 hover:border-rose-400 hover:text-rose-300 transition cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="text-[11px] font-bold text-slate-300 tabular-nums">
                        NT${c1.value.toLocaleString()}
                      </div>
                      <div className="font-mono text-lg font-black text-[#FDE68A] tabular-nums leading-none">
                        {p1}%
                      </div>
                    </div>

                    {/* 中央 VS */}
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/10 text-[11px] font-black text-[#FDE68A] tracking-wider shrink-0">
                      VS
                    </span>

                    {/* 右卡 */}
                    <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
                      <div className="relative group">
                        <button
                          type="button"
                          onClick={() => setDetailCard(c2)}
                          title={c2.title}
                          className="h-[88px] w-[66px] rounded-xl bg-[radial-gradient(ellipse_at_50%_45%,rgba(226,232,240,0.1)_0%,transparent_72%)] p-1 flex items-center justify-center cursor-pointer"
                        >
                          <img
                            src={c2.imageUrl}
                            alt={c2.title}
                            onError={handleCardImgError}
                            className="h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.85)] transition-transform duration-200 group-hover:scale-105"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== c2.id))}
                          aria-label="移除右卡"
                          className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#0a0f1c] text-slate-400 hover:border-rose-400 hover:text-rose-300 transition cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="text-[11px] font-bold text-slate-300 tabular-nums">
                        NT${c2.value.toLocaleString()}
                      </div>
                      <div className="font-mono text-lg font-black text-white tabular-nums leading-none">
                        {p2}%
                      </div>
                    </div>
                  </div>

                  {/* 單一雙向拔河拉桿（拖一條即可同時調整兩張卡機率！） */}
                  <div className="space-y-2 pt-0.5">
                    <input
                      type="range"
                      min={minP1}
                      max={maxP1}
                      step={1}
                      value={p1}
                      onChange={(e) => setPairSplit(Number(e.target.value))}
                      aria-label="調整雙卡 PK 勝率比例"
                      style={{
                        ['--slider-pct' as string]: `${Math.max(
                          0,
                          Math.min(100, ((p1 - minP1) / Math.max(1, maxP1 - minP1)) * 100)
                        )}%`,
                      }}
                      className="wish-gold-slider w-full cursor-pointer"
                    />

                    {/* 3 顆極簡快捷勝率鈕 */}
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPairSplit(50)}
                        className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          p1 === 50
                            ? 'border-amber-300/65 bg-amber-400/15 text-[#FDE68A]'
                            : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A]'
                        }`}
                      >
                        50 / 50 均分
                      </button>
                      <button
                        type="button"
                        onClick={() => setPairSplit(20)}
                        className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          p1 === 20
                            ? 'border-amber-300/65 bg-amber-400/15 text-[#FDE68A]'
                            : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A]'
                        }`}
                      >
                        20% 搏高倍
                      </button>
                      <button
                        type="button"
                        onClick={() => setPairSplit(70)}
                        className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          p1 === 70
                            ? 'border-amber-300/65 bg-amber-400/15 text-[#FDE68A]'
                            : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A]'
                        }`}
                      >
                        70% 穩衝
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 多卡 PK（3~10 張時）：無重複頭像列，僅顯示平衡能量條＋單行精簡卡表 */}
            {isDuel && selectedCards.length > 2 && (
              <div className="space-y-2 pb-2.5 border-b border-white/[0.07]">
                <div className="h-2 w-full rounded-full bg-black/60 border border-white/10 overflow-hidden flex">
                  {selectedCards.map((card, idx) => {
                    const pct = Math.max(1, Math.round(Number(customProbs[card.id]) || 0));
                    return (
                      <div
                        key={card.id}
                        style={{ width: `${pct}%` }}
                        title={`${card.title}: ${pct}%`}
                        className={`h-full transition-all duration-200 ${duelBarColors[idx % duelBarColors.length]} ${
                          idx > 0 ? 'border-l border-[#0a0f1c]' : ''
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyDuelSplitPreset('even')}
                    className="rounded-lg border border-white/[0.08] bg-white/[0.03] py-1 text-[11px] font-bold text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A] transition cursor-pointer"
                  >
                    平均分配
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDuelSplitPreset('underdog')}
                    className="rounded-lg border border-white/[0.08] bg-white/[0.03] py-1 text-[11px] font-bold text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A] transition cursor-pointer"
                  >
                    頭獎 20%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDuelSplitPreset('heavy')}
                    className="rounded-lg border border-white/[0.08] bg-white/[0.03] py-1 text-[11px] font-bold text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A] transition cursor-pointer"
                  >
                    主卡 70%
                  </button>
                </div>

                <div
                  className={`overflow-y-auto space-y-1.5 pr-1 ${
                    isMobileSheet ? 'max-h-[30dvh]' : 'max-h-[210px]'
                  }`}
                >
                  {selectedCards.map((card, idx) => {
                    const probPct = Math.round(Number(customProbs[card.id]) || 0);
                    const nudgeProb = (delta: number) => {
                      setCustomProbs((prev) =>
                        rebalanceCustomProbs(
                          selectedCards.map((c) => c.id),
                          prev,
                          card.id,
                          probPct + delta
                        )
                      );
                    };
                    return (
                      <div
                        key={card.id}
                        className="flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-2 py-1.5"
                      >
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${duelBarColors[idx % duelBarColors.length]}`}
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          onClick={() => setDetailCard(card)}
                          className="h-8 w-6 shrink-0 overflow-hidden rounded bg-black/50 cursor-pointer"
                        >
                          <img src={card.imageUrl} alt={card.title} onError={handleCardImgError} className="h-full w-full object-contain" referrerPolicy="no-referrer" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-bold text-white truncate leading-tight">{card.title}</div>
                          <div className="text-[10px] text-slate-400 tabular-nums leading-tight">
                            NT${card.value.toLocaleString()}
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 rounded-lg border border-amber-300/35 bg-black/50 p-0.5">
                          <button
                            type="button"
                            onClick={() => nudgeProb(-5)}
                            aria-label="減少 5%"
                            className="flex h-5 w-5 items-center justify-center rounded text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                          >
                            <Minus className="h-2.5 w-2.5" />
                          </button>
                          <span className="w-8 text-center text-[11px] font-black text-[#FDE68A] tabular-nums">
                            {probPct}%
                          </span>
                          <button
                            type="button"
                            onClick={() => nudgeProb(5)}
                            aria-label="增加 5%"
                            className="flex h-5 w-5 items-center justify-center rounded text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                          >
                            <Plus className="h-2.5 w-2.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== card.id))}
                          aria-label="移除卡片"
                          className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. 極簡預算三選一（零干擾；進階滑桿／多卡混搭／機率明細收進底部折疊） */}
        {!isDuel ? (
          <div className="space-y-2">
            {budgetTiers.length > 0 && (
              <div
                className={`grid gap-2 ${
                  budgetTiers.length === 1
                    ? 'grid-cols-1'
                    : budgetTiers.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-3'
                }`}
              >
                {budgetTiers.map((tier) => {
                  const isActive = calculation.singlePrice === tier.price;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setSinglePrice(tier.price)}
                      className={`relative rounded-xl border px-2 py-2 text-center active:scale-[0.97] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-[var(--ease-out)] cursor-pointer ${
                        isActive
                          ? 'border-amber-300/70 bg-gradient-to-b from-amber-300/[0.14] to-amber-500/[0.03] shadow-[inset_0_1px_0_rgba(255,251,235,0.22)]'
                          : 'border-white/[0.07] bg-white/[0.025] [@media(hover:hover)]:hover:border-white/[0.18] [@media(hover:hover)]:hover:bg-white/[0.045]'
                      }`}
                    >
                      {tier.badge && (
                        <span className="absolute -top-2 right-2 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-1.5 py-0.5 text-[9px] font-black text-[#120d02] leading-none">
                          {tier.badge}
                        </span>
                      )}
                      <div
                        className={`text-[11px] font-bold leading-tight ${
                          isActive ? 'text-[#FDE68A]' : 'text-slate-400'
                        }`}
                      >
                        {tier.label}
                      </div>
                      <div className="mt-1.5 inline-flex items-center justify-center gap-1 text-[15px] font-black text-white tabular-nums leading-none">
                        <Gem className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                        <span>{tier.price.toLocaleString()}</span>
                      </div>
                      <div className="mt-1 text-[10.5px] font-semibold text-amber-200/80 tabular-nums leading-none">
                        {tier.hitPct.toFixed(1)}%
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 即時 ABCD 賞機率分布條（直顯於主操作台，點擊 B/C/D 賞可直接檢視保底卡池） */}
            <div className="pt-1 space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden flex">
                {sniperTargetPct > 0 && (
                  <div
                    style={{ width: `${Math.max(3, sniperTargetPct)}%` }}
                    className="h-full bg-gradient-to-r from-[#FDE68A] to-amber-400 transition-all duration-300"
                  />
                )}
                {sniperBonusBPct > 0 && (
                  <div
                    style={{ width: `${Math.max(2, sniperBonusBPct)}%` }}
                    className="h-full bg-slate-200 transition-all duration-300"
                  />
                )}
                {sniperBonusCPct > 0 && (
                  <div
                    style={{ width: `${Math.max(2, sniperBonusCPct)}%` }}
                    className="h-full bg-emerald-400 transition-all duration-300"
                  />
                )}
                {sniperBonusDPct > 0 && (
                  <div
                    style={{ width: `${sniperBonusDPct}%` }}
                    className="h-full bg-cyan-400/75 transition-all duration-300"
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold tabular-nums flex-wrap">
                <span className="inline-flex items-center gap-1 text-[#FDE68A]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FDE68A] shrink-0" />
                  <span>{activeDifficulty === 'beginner' ? '目標' : 'A賞'} {sniperTargetPct.toFixed(1)}%</span>
                </span>
                {(sniperBonusBPct > 0 || activeDifficulty === 'intermediate') && (
                  <button
                    type="button"
                    onClick={() => setPoolPreviewTier('B')}
                    title="點擊查看 B 賞獎池"
                    className="inline-flex items-center gap-1 text-slate-200 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:underline cursor-pointer"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-200 shrink-0" />
                    <span>B賞 {sniperBonusBPct.toFixed(1)}%</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPoolPreviewTier('C')}
                  title="點擊查看 C 賞獎池"
                  className="inline-flex items-center gap-1 text-emerald-300 [@media(hover:hover)]:hover:text-emerald-200 [@media(hover:hover)]:hover:underline cursor-pointer"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span>C賞 {sniperBonusCPct.toFixed(1)}%</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPoolPreviewTier('D')}
                  title="點擊查看 D 賞保底獎池"
                  className="inline-flex items-center gap-1 text-cyan-300 [@media(hover:hover)]:hover:text-cyan-200 [@media(hover:hover)]:hover:underline cursor-pointer"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
                  <span>D賞 {sniperBonusDPct.toFixed(1)}%</span>
                </button>
              </div>
            </div>

            {/* 🔥 頭獎倍率焦點列（極簡單列，僅保留頭獎暴擊倍率） */}
            {(() => {
              const maxTargetVal = selectedCards.reduce((m, c) => Math.max(m, c.value), 0);
              const topMult =
                calculation.singlePrice > 0 && maxTargetVal > 0
                  ? Math.round((maxTargetVal / calculation.singlePrice) * 10) / 10
                  : 0;
              if (topMult <= 0) return null;
              const multLabel =
                topMult >= 100
                  ? `${Math.round(topMult).toLocaleString()}x`
                  : `${topMult.toFixed(1)}x`;
              return (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300/35 bg-gradient-to-r from-amber-400/[0.13] via-amber-300/[0.05] to-transparent px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-amber-400/15 text-[#FDE68A]">
                      <Flame className="h-3.5 w-3.5 fill-[#FDE68A]/35" />
                    </span>
                    <span className="text-[12.5px] font-black text-white truncate">
                      {selectedCards.length > 1 ? '中最高頭獎倍率' : '中頭獎暴擊倍率'}
                    </span>
                  </div>
                  <div className="shrink-0 flex items-baseline rounded-lg border border-amber-300/45 bg-[#0a0f1c]/85 px-2.5 py-1 shadow-[0_0_16px_rgba(251,191,36,0.16)] tabular-nums">
                    <span className="font-mono text-base font-black text-[#FDE68A] leading-none tracking-tight">
                      {multLabel}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* 展開後的自訂金額／機率微調面板（雙向輸入 / 滑桿 / 收藏與分享） */}
            {showAdvancedControls && (
              <div className="rounded-2xl border border-white/[0.08] bg-black/45 p-3 space-y-2.5 animate-in fade-in-0 duration-150">
                {/* 一體化雙向儀表欄 */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="block rounded-xl border border-white/[0.1] bg-[#0a0f1c]/90 px-2.5 py-1.5 focus-within:border-amber-300/65 transition">
                    <div className="text-[10px] font-bold text-slate-400">自訂單抽鑽石</div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <Gem className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editingPrice ? priceDraft : String(calculation.singlePrice)}
                        onFocus={() => {
                          setPriceDraft(String(calculation.singlePrice));
                          setEditingPrice(true);
                        }}
                        onChange={(e) => setPriceDraft(e.target.value.replace(/[^\d]/g, ''))}
                        onBlur={commitPriceInput}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        aria-label="輸入單抽鑽石金額"
                        className="w-full min-w-0 bg-transparent text-base font-black text-white tabular-nums focus:outline-none"
                      />
                    </div>
                  </label>

                  <label className="block rounded-xl border border-amber-300/35 bg-[#0a0f1c]/90 px-2.5 py-1.5 focus-within:border-amber-300/80 transition">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-400">目標命中率</span>
                      {(() => {
                        const avgHitValue = Math.round(calculation.harmonicMeanValue || primaryCard?.value || 0);
                        const hitMultiplier =
                          calculation.singlePrice > 0 && avgHitValue > 0
                            ? Math.round((avgHitValue / calculation.singlePrice) * 10) / 10
                            : 0;
                        return hitMultiplier >= 1 ? (
                          <span className="rounded-full bg-amber-400/15 border border-amber-300/40 px-1.5 py-0.2 font-mono text-[9.5px] font-black text-[#FDE68A] tabular-nums leading-tight">
                            {hitMultiplier.toFixed(1)}x
                          </span>
                        ) : null;
                      })()}
                    </div>
                    <div className="mt-0.5 flex items-center justify-end gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editingProb ? probDraft : totalHitPct.toFixed(1)}
                        onFocus={() => {
                          setProbDraft(totalHitPct.toFixed(1));
                          setEditingProb(true);
                        }}
                        onChange={(e) => setProbDraft(e.target.value.replace(/[^\d.]/g, ''))}
                        onBlur={commitProbInput}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        aria-label="輸入目標命中機率百分比"
                        className="w-full min-w-0 bg-transparent text-right text-base font-black text-[#FDE68A] tabular-nums focus:outline-none"
                      />
                      <span className="text-sm font-black text-[#FDE68A] shrink-0">%</span>
                    </div>
                  </label>
                </div>

                {/* 微調拉桿 */}
                {legalRange.maxPrice > legalRange.minPrice && (() => {
                  const clampedVal = Math.min(legalRange.maxPrice, Math.max(legalRange.minPrice, calculation.singlePrice));
                  const sliderPct = Math.max(
                    0,
                    Math.min(
                      100,
                      ((clampedVal - legalRange.minPrice) / Math.max(1, legalRange.maxPrice - legalRange.minPrice)) * 100
                    )
                  );
                  return (
                    <div className="space-y-1.5 pt-0.5">
                      <input
                        type="range"
                        min={legalRange.minPrice}
                        max={legalRange.maxPrice}
                        step={WISH_PRICE_STEP}
                        value={clampedVal}
                        onChange={(e) => setSinglePrice(Number(e.target.value))}
                        aria-label="調整單抽金額與命中機率"
                        style={{ ['--slider-pct' as string]: `${sliderPct}%` }}
                        className="wish-gold-slider w-full cursor-pointer"
                      />
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-numbers">
                        <span>💎 {legalRange.minPrice.toLocaleString()}</span>
                        <span>💎 {legalRange.maxPrice.toLocaleString()}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* 收藏與分享收納於進階內 */}
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={handleToggleSaveCurrentPreset}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      matchedSavedPreset
                        ? 'border-rose-400/55 bg-rose-500/15 text-rose-300'
                        : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-rose-300'
                    }`}
                  >
                    <Heart className={`h-3 w-3 ${matchedSavedPreset ? 'fill-rose-400 text-rose-400' : ''}`} />
                    <span>{matchedSavedPreset ? '已收藏配置' : '收藏此配置'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareConfig}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] py-1.5 text-[11px] font-bold text-slate-300 hover:text-[#FDE68A] transition cursor-pointer"
                  >
                    <Share2 className="h-3 w-3" />
                    <span>複製分享連結</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* 雙卡 PK 去框精簡價格列（合二為一，零重複套框） */
          (() => {
            const avgDuelValue = Math.round(
              calculation.cards.reduce((sum, item) => sum + item.probability * item.value, 0)
            );
            const maxDuelValue = selectedCards.reduce((m, c) => Math.max(m, c.value), 0);
            const topMult =
              calculation.singlePrice > 0 && maxDuelValue > 0
                ? Math.round((maxDuelValue / calculation.singlePrice) * 10) / 10
                : 0;
            return (
              <div className="flex items-center justify-between gap-2 px-0.5 tabular-nums">
                <div>
                  <div className="text-[11px] font-bold text-slate-400">單抽 PK 價</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xl font-black text-[#FDE68A] leading-none">
                    <Gem className="h-[18px] w-[18px] text-cyan-300 shrink-0" />
                    <span>{calculation.singlePrice.toLocaleString()}</span>
                  </div>
                </div>
                <div className="text-right space-y-1">
                  {avgDuelValue > 0 && (
                    <div className="text-[11px] font-semibold text-slate-400">
                      均價 <span className="font-bold text-slate-200">NT${avgDuelValue.toLocaleString()}</span>
                    </div>
                  )}
                  {topMult >= 1.1 && (
                    <span className="inline-block rounded-full border border-amber-300/40 bg-amber-400/12 px-2 py-0.5 font-mono text-[10.5px] font-black text-[#FDE68A] leading-none">
                      最高 {topMult.toFixed(1)}x
                    </span>
                  )}
                </div>
              </div>
            );
          })()
        )}

        {/* 3. 唯一香檳金主按鈕（點入確認視窗後再選 1/3/10 抽）+ 去框免費試抽連結 */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleOpenDrawModal}
            className="w-full rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-3 text-[15px] font-black text-[#120d02] shadow-[0_12px_30px_rgba(251,191,36,0.22)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.97] transition-[transform,filter,box-shadow] duration-150 ease-[var(--ease-out)] cursor-pointer flex items-center justify-center gap-2 font-numbers focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0f1c]"
          >
            {isDuel ? <Swords className="h-4 w-4 shrink-0" /> : <Sparkles className="h-4 w-4 shrink-0" />}
            <span className="truncate inline-flex items-center gap-1.5">
              {isInsufficient ? (
                <>差 {(totalCost - (userPoints ?? 0)).toLocaleString()} 鑽 · 前往儲值</>
              ) : isDuel ? (
                <>
                  <span>開始雙卡 PK</span>
                  <span className="opacity-45">·</span>
                  <Gem className="h-4 w-4 shrink-0" />
                  <span>{totalCost.toLocaleString()}</span>
                </>
              ) : (
                <>
                  <span>抽獎確認</span>
                  <span className="opacity-45">·</span>
                  <Gem className="h-4 w-4 shrink-0" />
                  <span>{totalCost.toLocaleString()}</span>
                </>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDemoModalOpen(true)}
            className="w-full py-1.5 text-xs font-bold text-slate-300 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.98] transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="h-3 w-3 fill-current text-[#FDE68A]" />
            <span>免費試抽</span>
          </button>
        </div>

        {/* 4. 去框雙欄極簡功能列（左：多卡選項開關 ｜ 右：自訂金額／機率展開） */}
        <div className="pt-2.5 border-t border-white/[0.08]">
          {!isDuel ? (
            <div className="grid grid-cols-2 divide-x divide-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setMultiPickMode((prev) => {
                    const next = !prev;
                    if (!next && selectedIds.length > 1) {
                      setSelectedIds([selectedIds[0]]);
                    }
                    return next;
                  });
                }}
                aria-pressed={multiPickMode}
                className="group pr-3 py-1.5 text-left active:scale-[0.98] transition cursor-pointer flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Layers
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      multiPickMode || selectedCards.length > 1
                        ? 'text-[#FDE68A]'
                        : 'text-amber-300/80'
                    }`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[12.5px] font-black leading-tight transition-colors whitespace-nowrap ${
                        multiPickMode || selectedCards.length > 1
                          ? 'text-[#FDE68A]'
                          : 'text-white [@media(hover:hover)]:group-hover:text-[#FDE68A]'
                      }`}
                    >
                      多卡選項
                    </div>
                    <div
                      className={`mt-0.5 text-[10.5px] font-semibold leading-tight truncate tabular-nums ${
                        multiPickMode || selectedCards.length > 1
                          ? 'text-amber-200/85'
                          : 'text-slate-400'
                      }`}
                    >
                      {multiPickMode || selectedCards.length > 1
                        ? `已選 ${selectedCards.length}/10 張`
                        : '最多混搭 10 張'}
                    </div>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors duration-150 ${
                    multiPickMode
                      ? 'border-amber-300/70 bg-amber-400/25'
                      : 'border-white/[0.14] bg-white/[0.06]'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full transition-transform duration-150 ${
                      multiPickMode
                        ? 'translate-x-3.5 bg-[#FDE68A]'
                        : 'translate-x-0.5 bg-slate-400'
                    }`}
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowAdvancedControls((v) => !v)}
                aria-expanded={showAdvancedControls}
                className="group pl-3 py-1.5 text-left active:scale-[0.98] transition cursor-pointer flex items-center justify-between gap-1.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      showAdvancedControls ? 'text-[#FDE68A]' : 'text-amber-300/80'
                    }`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[12.5px] font-black leading-tight transition-colors whitespace-nowrap ${
                        showAdvancedControls
                          ? 'text-[#FDE68A]'
                          : 'text-white [@media(hover:hover)]:group-hover:text-[#FDE68A]'
                      }`}
                    >
                      自訂金額/機率
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-semibold text-slate-400 leading-tight truncate">
                      {showAdvancedControls ? '點擊收起微調' : '微調單抽與命中率'}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
                    showAdvancedControls ? 'rotate-180 text-[#FDE68A]' : '[@media(hover:hover)]:group-hover:text-[#FDE68A]'
                  }`}
                />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>100% 只出你挑選的卡片</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleSaveCurrentPreset}
                  aria-label="收藏配置"
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    matchedSavedPreset
                      ? 'border-rose-400/55 bg-rose-500/15 text-rose-300'
                      : 'border-white/[0.1] bg-white/[0.035] text-slate-300 hover:text-rose-300'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${matchedSavedPreset ? 'fill-rose-400 text-rose-400' : ''}`} />
                  <span>{matchedSavedPreset ? '已收藏' : '收藏'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareConfig}
                  aria-label="分享配置"
                  className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.035] px-3 py-2 text-xs font-bold text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A] transition cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>分享</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip text-slate-100 pb-24 lg:pb-12">
      {/* 全域 Toast 提示（置於底部置中，桌機與手機皆不遮擋頂部標題與模式切換器） */}
      {toast && (
        <div
          className={`fixed bottom-[calc(9.75rem+env(safe-area-inset-bottom))] lg:bottom-6 left-1/2 -translate-x-1/2 z-[150] max-w-[92vw] rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-bold shadow-2xl backdrop-blur-xl flex items-center gap-2 animate-in fade-in-0 slide-in-from-bottom-2 ${
            toast.type === 'success'
              ? 'border-emerald-400/45 bg-[#0a0f1c]/95 text-emerald-300'
              : 'border-rose-400/45 bg-[#0a0f1c]/95 text-rose-300'
          }`}
        >
          {toast.type === 'success' ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      <div className="mx-auto max-w-[1220px] px-3 sm:px-6 pt-5 sm:pt-8 lg:pt-10">
        {/* === 主工作台：左（標題＋篩選＋4×2 卡牆）｜右（模式選擇＋操作台一體整合）=== */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_410px] gap-4 xl:gap-6 items-start">
          {/* 左側：標題＋篩選＋乾淨卡牆 */}
          <div ref={cardWallRef} className="min-w-0 space-y-3">
            {/* 左側標題列（手機版一併呈現模式切換與說明；桌機版模式切換整合至右側操作台頂部） */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="hidden sm:block w-[3.5px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3.5">
                    <h1 className="text-[26px] sm:text-[32px] font-black tracking-[-0.025em] text-white leading-none shrink-0">
                      自選<span className="text-[#FDE68A]">卡池</span>
                    </h1>
                    <div className="inline-flex items-center gap-2 sm:gap-2.5 rounded-full border border-amber-300/35 bg-amber-400/[0.09] px-3.5 sm:px-4.5 py-1.5 text-[13px] sm:text-[18px] font-black text-white tracking-wide shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-[#FDE68A] text-[11px] sm:text-[13px] font-black text-[#120d02]">
                          1
                        </span>
                        <span>挑卡</span>
                      </span>
                      <ChevronRight className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-amber-300/75 shrink-0" />
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-[#FDE68A] text-[11px] sm:text-[13px] font-black text-[#120d02]">
                          2
                        </span>
                        <span>選預算</span>
                      </span>
                      <ChevronRight className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-amber-300/75 shrink-0" />
                      <span className="inline-flex items-center gap-1.5 text-[#FDE68A]">
                        <span className="inline-flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-[#FDE68A] text-[11px] sm:text-[13px] font-black text-[#120d02]">
                          3
                        </span>
                        <span>開抽</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* 右側保底紅利換卡膠囊（已登入顯示紅利餘額與一鍵篩選可兌卡；訪客強調保底紅利換卡） */}
                <button
                  type="button"
                  onClick={() => {
                    if (userBonusPoints !== null && redeemableCount > 0) {
                      setRedeemableOnly((v) => !v);
                    } else if (userBonusPoints !== null) {
                      showToast(
                        'success',
                        `目前累積 ${userBonusPoints.toLocaleString()} P+ 紅利，未中大獎皆會回饋 P+，滿額即可免費兌換神卡！`
                      );
                    } else {
                      setShowGuideModal(true);
                    }
                  }}
                  title="未中大獎送 P+ 保底紅利，累積可直接免費兌換本池球卡"
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold active:scale-[0.97] transition-[transform,border-color,background-color,color] duration-150 cursor-pointer shrink-0 tabular-nums ${
                    redeemableOnly
                      ? 'border-amber-300/75 bg-amber-400/20 text-[#FDE68A] shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                      : 'border-amber-300/30 bg-amber-400/[0.08] text-amber-100 [@media(hover:hover)]:hover:border-amber-300/60 [@media(hover:hover)]:hover:bg-amber-400/[0.14]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5 text-[#FDE68A] fill-[#FDE68A]/35 shrink-0" />
                  {userBonusPoints !== null ? (
                    <>
                      <span>紅利 {userBonusPoints.toLocaleString()} P+</span>
                      {redeemableCount > 0 && (
                        <span className="rounded-full bg-emerald-400/20 border border-emerald-400/45 px-1.5 py-0.5 text-[10px] font-black text-emerald-300 leading-none">
                          {redeemableOnly ? '已篩選' : `可兌 ${redeemableCount} 張`}
                        </span>
                      )}
                    </>
                  ) : (
                    <span>保底送 P+ 紅利 · 免費兌換卡</span>
                  )}
                </button>
              </div>

              {/* 手機／平板版模式切換列（桌機版整合於右側控制台頂部） */}
              <div className="flex lg:hidden items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="text-[11px] font-bold text-slate-400 shrink-0 whitespace-nowrap">
                    模式選擇
                  </span>
                  <div className="relative flex-1 max-w-[260px] grid grid-cols-2 rounded-xl border border-white/[0.1] bg-[#0a0f1c] p-0.5">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-[10px] bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 transition-transform duration-200 ease-[var(--ease-out)]"
                      style={{ transform: playMode === 'duel' ? 'translateX(100%)' : 'translateX(0%)' }}
                    />
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('sniper')}
                      className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-[10px] py-1.5 text-xs font-black cursor-pointer whitespace-nowrap ${
                        playMode === 'sniper' ? 'text-[#120d02]' : 'text-slate-300'
                      }`}
                    >
                      <Crosshair className="h-3.5 w-3.5 shrink-0" />
                      <span>選卡抽大獎</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('duel')}
                      className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-[10px] py-1.5 text-xs font-black cursor-pointer whitespace-nowrap ${
                        playMode === 'duel' ? 'text-[#120d02]' : 'text-slate-300'
                      }`}
                    >
                      <Swords className="h-3.5 w-3.5 shrink-0" />
                      <span>雙卡 PK</span>
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(true)}
                  aria-label="玩法說明"
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/[0.1] bg-[#0a0f1c] h-8 px-2.5 text-[11px] font-bold text-slate-300 hover:text-[#FDE68A] cursor-pointer shrink-0"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>說明</span>
                </button>
              </div>
            </div>

            {/* 左側一體化曜石展櫃：篩選列 ＋ 4×2 球卡 ＋ 分頁整合為同一區塊，底邊與右側操作台切齊 */}
            <div className="relative rounded-2xl border border-white/[0.09] bg-[#0a0f1c] p-3 sm:p-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.88)] space-y-2.5">
              <div className="pointer-events-none absolute inset-x-10 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/55 to-transparent" />

              {/* 極簡整合篩選列：球種 ＋ 價位粒 ＋ 搜尋 */}
              <div className="space-y-2 pb-2.5 border-b border-white/[0.07]">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex h-9 items-center gap-0.5 rounded-xl border border-white/[0.08] bg-black/45 p-0.5 overflow-x-auto no-scrollbar shrink-0">
                    {availableSports.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => setSportFilter(sp.id)}
                        className={`shrink-0 h-8 rounded-[10px] px-3 text-xs font-bold active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] cursor-pointer ${
                          sportFilter === sp.id
                            ? 'bg-amber-400/[0.16] text-[#FDE68A] shadow-[inset_0_0_0_1px_rgba(253,230,138,0.45)]'
                            : 'text-slate-400 [@media(hover:hover)]:hover:bg-white/[0.04] [@media(hover:hover)]:hover:text-white'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>

                  {/* 精簡價位過濾 */}
                  <div className="inline-flex h-9 items-center gap-1 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: '全部' },
                        { id: 'A', label: '萬元' },
                        { id: 'B', label: '中階' },
                        { id: 'C', label: '平價' },
                      ] as const
                    ).map((tierObj) => {
                      const active = tierFilter === tierObj.id;
                      return (
                        <button
                          key={tierObj.id}
                          type="button"
                          onClick={() =>
                            setTierFilter((prev) =>
                              tierObj.id === 'all' ? 'all' : prev === tierObj.id ? 'all' : tierObj.id
                            )
                          }
                          className={`shrink-0 h-8 rounded-full border px-2.5 text-[11.5px] font-bold active:scale-[0.97] transition-[transform,border-color,background-color,color] duration-150 cursor-pointer ${
                            active
                              ? 'border-amber-300/60 bg-amber-400/15 text-[#FDE68A]'
                              : 'border-white/[0.08] bg-white/[0.03] text-slate-400 [@media(hover:hover)]:hover:text-white'
                          }`}
                        >
                          {tierObj.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* 搜尋框＋僅有收藏時顯示愛心入口 */}
                  <div className="relative flex-1 min-w-[140px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="搜尋球星..."
                      className="h-9 w-full rounded-xl border border-white/[0.08] bg-black/45 pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:border-amber-300/55 focus:outline-none transition-colors duration-150"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="清除搜尋"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {savedPresets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPresetsModal(true)}
                      aria-label="我的收藏配置"
                      title="我的收藏配置"
                      className="shrink-0 inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-rose-400/45 bg-rose-500/12 px-2.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20 transition cursor-pointer font-numbers"
                    >
                      <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                      <span>{savedPresets.length}</span>
                    </button>
                  )}
                </div>

                {/* 點入「其他」主分類時，展開細分類別篩選列 */}
                {sportFilter === 'other' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/20 bg-black/40 px-2.5 py-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setOtherSubFilter('all')}
                        className={`shrink-0 h-7 rounded-full border px-2.5 text-[11px] font-bold active:scale-[0.96] transition-[transform,border-color,background-color,color] duration-150 cursor-pointer font-numbers ${
                          otherSubFilter === 'all'
                            ? 'border-amber-300/65 bg-amber-400/18 text-[#FDE68A]'
                            : 'border-white/[0.08] bg-white/[0.03] text-slate-300 [@media(hover:hover)]:hover:text-white'
                        }`}
                      >
                        全部類別 ({otherSubCounts.all})
                      </button>
                      {WISH_OTHER_SUB_CATEGORY_LIST.map((sub) => {
                        const cnt = otherSubCounts[sub.id] || 0;
                        const active = otherSubFilter === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setOtherSubFilter((prev) => (prev === sub.id ? 'all' : sub.id))}
                            className={`shrink-0 h-7 rounded-full border px-2.5 text-[11px] font-bold active:scale-[0.96] transition-[transform,border-color,background-color,color,opacity] duration-150 cursor-pointer font-numbers ${
                              active
                                ? 'border-amber-300/65 bg-amber-400/18 text-[#FDE68A]'
                                : cnt > 0
                                ? 'border-white/[0.09] bg-white/[0.03] text-slate-200 [@media(hover:hover)]:hover:border-amber-300/40 [@media(hover:hover)]:hover:text-[#FDE68A]'
                                : 'border-white/[0.06] bg-white/[0.02] text-slate-500 opacity-65 [@media(hover:hover)]:hover:opacity-100 [@media(hover:hover)]:hover:text-slate-300'
                            }`}
                          >
                            {sub.label}
                            {cnt > 0 ? ` (${cnt})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 卡片網格（每頁嚴格 2 行：手機 2×2=4 張 / 桌機 4×2=8 張，內嵌於曜石展櫃，整體底邊切齊右側操作台） */}
              {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {Array.from({ length: pageSize }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-[4/5] lg:aspect-auto lg:h-[173px] rounded-xl border border-white/[0.06] bg-white/[0.03] animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredCards.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Sparkles className="mx-auto h-8 w-8 text-slate-600" />
                  <div className="text-sm font-bold text-slate-300">目前篩選條件下沒有符合的現貨卡片</div>
                  <button
                    type="button"
                    onClick={() => {
                      setTierFilter('all');
                      setSearchQuery('');
                      setRedeemableOnly(false);
                    }}
                    className="mt-1 inline-flex items-center rounded-xl border border-amber-300/40 bg-amber-400/10 px-4 py-1.5 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20 cursor-pointer"
                  >
                    清除篩選
                  </button>
                </div>
              ) : (
                <>
                <div
                  onTouchStart={(e) => {
                    if (totalPages <= 1 || e.touches.length !== 1) return;
                    const t = e.touches[0];
                    wallTouchRef.current = { startX: t.clientX, startY: t.clientY, swiped: false };
                  }}
                  onTouchMove={(e) => {
                    const st = wallTouchRef.current;
                    if (!st || totalPages <= 1 || e.touches.length !== 1) return;
                    const dx = e.touches[0].clientX - st.startX;
                    const dy = e.touches[0].clientY - st.startY;
                    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
                      st.swiped = true;
                      setWallDragX(Math.max(-40, Math.min(40, dx * 0.35)));
                    }
                  }}
                  onTouchEnd={(e) => {
                    const st = wallTouchRef.current;
                    setWallDragX(0);
                    if (!st || totalPages <= 1) return;
                    const touch = e.changedTouches[0];
                    if (touch) {
                      const dx = touch.clientX - st.startX;
                      const dy = touch.clientY - st.startY;
                      if (Math.abs(dx) >= 38 && Math.abs(dx) > Math.abs(dy)) {
                        st.swiped = true;
                        if (dx < 0 && safePage < totalPages) {
                          goToPage(safePage + 1);
                        } else if (dx > 0 && safePage > 1) {
                          goToPage(safePage - 1);
                        }
                      }
                    }
                  }}
                  onTouchCancel={() => {
                    setWallDragX(0);
                    wallTouchRef.current = null;
                  }}
                  style={wallDragX !== 0 ? { transform: `translateX(${wallDragX}px)` } : undefined}
                  className={`grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 touch-pan-y ${
                    wallDragX === 0 ? 'transition-transform duration-200 ease-out' : 'transition-none'
                  }`}
                >
                  {paginatedCards.map((card) => {
                    const selectedIdx = selectedIds.indexOf(card.id);
                    const isSelected = selectedIdx >= 0;
                    const isReservedByOther = isReservationActive(card.reservedUntil) && !card.reservedByMe;
                    const duelPct = playMode === 'duel' && isSelected ? customProbs[card.id] : null;

                    return (
                      <div
                        key={card.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (wallTouchRef.current?.swiped) {
                            wallTouchRef.current = null;
                            return;
                          }
                          handleSelectCard(card, false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectCard(card, false);
                          }
                        }}
                        className={`group relative flex h-full flex-col overflow-hidden rounded-xl border p-1.5 transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[var(--ease-out)] cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A]/75 ${
                          isReservedByOther
                            ? 'border-white/[0.04] bg-white/[0.015] opacity-55 cursor-not-allowed'
                            : isSelected
                            ? 'border-amber-300/75 bg-gradient-to-b from-amber-400/[0.13] via-white/[0.04] to-black/30 shadow-[0_10px_24px_rgba(0,0,0,0.5)] active:scale-[0.98]'
                            : 'border-white/[0.06] bg-white/[0.025] [@media(hover:hover)]:hover:border-amber-300/40 [@media(hover:hover)]:hover:bg-white/[0.05] [@media(hover:hover)]:hover:-translate-y-0.5 active:scale-[0.98]'
                        }`}
                      >
                        {/* 去框化精巧展台：桌機固定 135px 展台高（object-contain 零變形），讓整塊展櫃（含篩選與分頁）底邊與右側操作台 1px 內精準切齊 */}
                        <div className="relative mb-1 aspect-[4/4.6] lg:aspect-auto lg:h-[135px] w-full shrink-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,rgba(253,230,138,0.055)_0%,transparent_72%)]">
                          <div className="absolute inset-1 flex items-center justify-center">
                            {card.imageUrl ? (
                              <img
                                src={card.imageUrl}
                                alt={card.title}
                                loading="eager"
                                decoding="async"
                                onError={handleCardImgError}
                                className="max-h-full max-w-full h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.82)] transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-[1.035]"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <Sparkles className="h-7 w-7 text-slate-600" />
                            )}
                          </div>

                          {/* 左上角：極簡賞級／鎖定微標籤 */}
                          <div className="absolute left-0.5 top-0.5 z-10 flex items-center gap-1">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-black leading-none backdrop-blur-md ${
                                card.rewardTier === 'A'
                                  ? 'bg-[#0a0f1c]/85 text-[#FDE68A] border border-amber-300/45'
                                  : card.rewardTier === 'B'
                                  ? 'bg-[#0a0f1c]/85 text-slate-100 border border-slate-300/40'
                                  : 'bg-[#0a0f1c]/85 text-emerald-300 border border-emerald-400/40'
                              }`}
                            >
                              {card.rewardTier}賞
                            </span>
                            {isReservedByOther && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-black/90 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 border border-rose-400/40">
                                <Lock className="h-2.5 w-2.5" />
                                鎖定
                              </span>
                            )}
                            {card.reservedByMe && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 border border-emerald-400/45">
                                <Lock className="h-2.5 w-2.5" />
                                已鎖
                              </span>
                            )}
                          </div>

                          {/* 右上角：僅多卡／PK 模式顯示序號或勝率 */}
                          {isSelected && (playMode === 'duel' || multiPickMode || selectedIds.length > 1) && (
                            <span className="absolute right-0.5 top-0.5 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-1.5 text-[10px] font-black text-[#120d02] shadow-md font-numbers">
                              {duelPct ? `${duelPct}%` : `#${selectedIdx + 1}`}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailCard(card);
                            }}
                            aria-label="放大查看卡片詳情與鎖卡"
                            title="看大圖 / 鎖卡"
                            className="absolute right-0.5 bottom-0.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-[#0a0f1c]/90 text-slate-300 opacity-75 sm:opacity-0 sm:[@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:hover:border-amber-300/65 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.92] transition-[opacity,transform,border-color,color] duration-150 ease-[var(--ease-out)] cursor-pointer"
                          >
                            <ZoomIn className="h-3 w-3" />
                          </button>
                        </div>

                        {/* 底部極簡金額列 */}
                        <div className="mt-auto pt-1 border-t border-white/[0.06] px-0.5 flex items-center justify-between gap-1" title={card.title}>
                          <span className="text-[12px] sm:text-[13px] font-black text-[#FDE68A] font-numbers tracking-[-0.01em] whitespace-nowrap">
                            NT${card.value.toLocaleString()}
                          </span>
                          {isSelected ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/18 border border-amber-300/55 px-1.5 py-0.5 text-[9.5px] font-black text-[#FDE68A] shrink-0 whitespace-nowrap">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                              已選
                            </span>
                          ) : playMode === 'duel' || multiPickMode || selectedIds.length > 1 ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-white/[0.03] px-1.5 py-0.5 text-[9.5px] font-bold text-slate-400 [@media(hover:hover)]:group-hover:border-amber-300/45 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-[border-color,color] duration-150 shrink-0 whitespace-nowrap">
                              <Plus className="h-2.5 w-2.5" />
                              入包
                            </span>
                          ) : userBonusPoints !== null && userBonusPoints >= card.value && !isReservedByOther ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRedeemConfirmCard(card);
                              }}
                              title="使用 P+ 紅利直接免費兌換此卡"
                              className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-black text-emerald-300 [@media(hover:hover)]:hover:bg-emerald-500/25 active:scale-[0.95] transition shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              <Zap className="h-2.5 w-2.5 fill-emerald-300/40" />
                              可兌換
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 內嵌置中分頁列 */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-1.5 pt-2.5 border-t border-white/[0.07]">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => goToPage(safePage - 1)}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-white/[0.09] bg-white/[0.03] px-3 text-xs font-bold text-slate-200 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.96] disabled:opacity-30 disabled:cursor-not-allowed transition-[transform,border-color,color] duration-150 ease-[var(--ease-out)] cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">上一頁</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {pageNumbers.map((item, idx) =>
                        item === 'ellipsis' ? (
                          <span key={`el-${idx}`} className="px-1 text-xs text-slate-500">
                            …
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => goToPage(item)}
                            className={`h-8 min-w-8 rounded-full px-2 text-xs font-black font-numbers active:scale-[0.94] transition-[transform,border-color,background-color,color] duration-150 ease-[var(--ease-out)] cursor-pointer ${
                              item === safePage
                                ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm'
                                : 'border border-white/[0.08] bg-white/[0.03] text-slate-300 [@media(hover:hover)]:hover:border-amber-300/40 [@media(hover:hover)]:hover:text-[#FDE68A]'
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => goToPage(safePage + 1)}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/10 px-3 text-xs font-black text-[#FDE68A] [@media(hover:hover)]:hover:bg-amber-400/20 active:scale-[0.96] disabled:opacity-30 disabled:cursor-not-allowed transition-[transform,background-color] duration-150 ease-[var(--ease-out)] cursor-pointer"
                    >
                      <span className="hidden sm:inline">下一頁</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                </>
              )}
            </div>
          </div>

          {/* 右側（電腦版常駐）：模式選擇＋玩法說明＋抽卡操作台一體整合（上齊標題、下齊第2排卡片） */}
          <div className="hidden lg:flex min-w-0">
            <div className="relative w-full overflow-y-auto lg:max-h-[calc(100dvh-5.5rem)] lg:sticky lg:top-20 rounded-2xl border border-white/[0.09] bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.88)] flex flex-col">
              <div className="pointer-events-none absolute inset-x-10 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent" />

              {/* 頂部整合式模式切換與說明列 */}
              <div className="flex items-center gap-2 pb-3.5 mb-3.5 border-b border-white/[0.08]">
                <div className="relative flex-1 grid grid-cols-2 rounded-xl border border-white/[0.09] bg-black/50 p-1">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 shadow-[0_2px_10px_rgba(251,191,36,0.28)] transition-transform duration-200 ease-[var(--ease-out)]"
                    style={{ transform: playMode === 'duel' ? 'translateX(100%)' : 'translateX(0%)' }}
                  />
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('sniper')}
                    className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[13px] font-black active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer whitespace-nowrap ${
                      playMode === 'sniper' ? 'text-[#120d02]' : 'text-slate-300 [@media(hover:hover)]:hover:text-white'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5 shrink-0" />
                    <span>選卡抽大獎</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('duel')}
                    className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[13px] font-black active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer whitespace-nowrap ${
                      playMode === 'duel' ? 'text-[#120d02]' : 'text-slate-300 [@media(hover:hover)]:hover:text-white'
                    }`}
                  >
                    <Swords className="h-3.5 w-3.5 shrink-0" />
                    <span>雙卡 PK</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowGuideModal(true)}
                  aria-label="玩法說明"
                  title="玩法說明"
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.03] h-[38px] px-2.5 text-xs font-bold text-slate-300 [@media(hover:hover)]:hover:border-amber-300/50 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.97] transition cursor-pointer shrink-0"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>說明</span>
                </button>
              </div>

              {renderConsoleContent(false)}
            </div>
          </div>
        </div>
      </div>

      {/* === 手機版底部浮動卡包快捷列（100% 不透明曜石底座，疊放最多 3 張實卡縮圖）=== */}
      {selectedCards.length > 0 && !mobileSheetOpen && (
        <div className="fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-40 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="w-full flex items-center justify-between gap-3 rounded-2xl border border-amber-300/55 bg-[#0a0f1c] p-2.5 pl-3 shadow-[0_16px_44px_rgba(0,0,0,0.94)] active:scale-[0.98] transition-transform duration-150 ease-[var(--ease-out)] cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {/* 疊放迷你實卡縮圖 */}
              <div className="flex items-center -space-x-2 shrink-0">
                {selectedCards.slice(0, 3).map((c) => (
                  <img
                    key={c.id}
                    src={c.imageUrl}
                    alt=""
                    onError={handleCardImgError}
                    className="h-10 w-7.5 rounded-md border border-amber-300/45 bg-[#050811] object-contain shadow-md"
                    referrerPolicy="no-referrer"
                  />
                ))}
              </div>
              <div className="text-left min-w-0">
                <div className="text-xs font-black text-white truncate">
                  {selectedCards.length === 1 ? primaryCard?.title : `已裝填 ${selectedCards.length} 張目標卡`}
                </div>
                <div className="text-[11px] font-bold text-[#FDE68A] font-numbers inline-flex items-center gap-1">
                  {calculation ? (
                    playMode === 'duel' ? (
                      <>
                        <span>對決價</span>
                        <Gem className="h-3 w-3 text-cyan-300 shrink-0" />
                        <span>{calculation.singlePrice.toLocaleString()}</span>
                      </>
                    ) : (
                      <>
                        <span>命中 {((activeDifficulty === 'beginner' ? calculation.probB : calculation.probA) * 100).toFixed(1)}%</span>
                        <span className="opacity-50">·</span>
                        <Gem className="h-3 w-3 text-cyan-300 shrink-0" />
                        <span>{calculation.singlePrice.toLocaleString()}/抽</span>
                      </>
                    )
                  ) : (
                    <span>再選 1 張即可開始對決</span>
                  )}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3.5 py-2 text-xs font-black text-[#120d02] shadow-sm">
              選預算 / 開抽
            </span>
          </button>
        </div>
      )}

      {/* === 手機版底部滑出「以小搏大／直球對決控制台」Bottom Sheet === */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end bg-black/75 backdrop-blur-sm lg:hidden animate-in fade-in-0 duration-150"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="animate-sheet-up relative w-full max-h-[86dvh] overflow-y-auto rounded-t-3xl border-t-2 border-t-amber-300/65 border-x border-white/10 bg-[#0a0f1c] px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[0_-20px_60px_rgba(0,0,0,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#FDE68A] tracking-wider">
                {playMode === 'duel' ? (
                  <>
                    <Swords className="h-3.5 w-3.5" />
                    <span>雙卡 PK 控制台</span>
                  </>
                ) : (
                  <>
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>選卡抽大獎</span>
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-bold text-slate-300 active:scale-[0.96] transition-transform duration-150 cursor-pointer"
              >
                <span>換卡片</span>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {renderConsoleContent(true)}
          </div>
        </div>
      )}

      {/* === 卡片詳情 Modal（按需掛載，未點開 0 JS）=== */}
      {detailCard && (
        <WishCardDetailModal
          card={detailCard}
          onClose={() => setDetailCard(null)}
          isSelected={selectedIds.includes(detailCard.id)}
          isDuelMode={playMode === 'duel'}
          onSelectCard={(c) => handleSelectCard(c, true)}
          isReservedByOther={Boolean(isReservationActive(detailCard.reservedUntil) && !detailCard.reservedByMe)}
          isReservedByMe={Boolean(detailCard.reservedByMe)}
          lockingId={lockingId}
          onLockCard={handleLockCard}
          userLockQuota={userLockQuota}
          userBonusPoints={userBonusPoints}
          redeemingId={redeemingId}
          onRedeemCard={(c) => setRedeemConfirmCard(c)}
        />
      )}

      {/* === P+ 紅利免費兌換確認視窗 === */}
      {redeemConfirmCard && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          onClick={() => !redeemingId && setRedeemConfirmCard(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-emerald-400/40 bg-[#0a0f1c] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-emerald-300 font-black text-base">
              <Zap className="h-5 w-5" />
              <span>確認使用 P+ 紅利免費兌換？</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              將扣除 <strong className="text-[#FDE68A] tabular-nums">{redeemConfirmCard.value.toLocaleString()} P+</strong>，直接把「
              <strong className="text-white">{redeemConfirmCard.title}</strong>」收入您的收藏卡庫！
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(redeemingId)}
                onClick={() => setRedeemConfirmCard(null)}
                className="rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(redeemingId)}
                onClick={() => executeRedeem(redeemConfirmCard)}
                className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {redeemingId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                <span>確認兌換</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === 保底公池預覽視窗（B / C / D 賞）=== */}
      {poolPreviewTier && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          onClick={() => setPoolPreviewTier(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[82dvh] flex flex-col overflow-hidden rounded-2xl border border-white/10 border-t-amber-300/65 bg-[#0a0f1c] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#FDE68A]">
                  {poolPreviewTier} 賞保底獎池清單
                </h3>
                <p className="text-[11px] text-slate-400">未中目標卡時，將依機率抽出以下保底好禮</p>
              </div>
              <button
                type="button"
                onClick={() => setPoolPreviewTier(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.05] text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {poolPreviewItems.length === 0 ? (
                <div className="col-span-full py-10 text-center text-xs text-slate-400">
                  此賞別由系統隨機實體卡／回血點數保底派發
                </div>
              ) : (
                poolPreviewItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 text-center space-y-1.5"
                  >
                    <div className="aspect-[3/4] w-full rounded-lg bg-black/50 overflow-hidden flex items-center justify-center p-1">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.title} onError={handleCardImgError} className="h-full w-full object-contain" referrerPolicy="no-referrer" />
                      ) : (
                        <Sparkles className="h-6 w-6 text-amber-300/40" />
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-white line-clamp-2">{item.title}</div>
                    <div className="text-[11px] font-black text-[#FDE68A] tabular-nums">
                      NT${item.value.toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 我的收藏配置彈窗（點擊愛心隨時一鍵調用）=== */}
      {showPresetsModal && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-black/80 p-3.5 sm:p-5 backdrop-blur-md animate-in fade-in-0 duration-150"
          onClick={() => setShowPresetsModal(false)}
        >
          <div
            className="relative w-full max-w-lg max-h-[82dvh] flex flex-col rounded-2xl border border-white/10 border-t-2 border-t-amber-300/70 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="w-[3px] h-6 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                <div className="flex items-center gap-1.5">
                  <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
                  <h3 className="text-base font-black text-white">我的自選配置</h3>
                  <span className="text-xs font-mono font-bold text-slate-400 tabular-nums">
                    ({savedPresets.length})
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPresetsModal(false)}
                aria-label="關閉收藏配置"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {savedPresets.length === 0 ? (
                <div className="py-12 text-center space-y-2.5">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-500">
                    <Heart className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-200">還沒有儲存的配置</p>
                  <p className="text-xs text-slate-400">
                    選好球卡與機率後，點擊右下角「♡ 收藏」即可保存，下次隨時一鍵叫出！
                  </p>
                </div>
              ) : (
                savedPresets.map((preset) => {
                  const liveAvailableCount = preset.cardIds.filter((id) => {
                    const c = cardMap.get(id);
                    return Boolean(c && (!isReservationActive(c.reservedUntil) || c.reservedByMe));
                  }).length;
                  const canApply =
                    preset.playMode === 'duel'
                      ? liveAvailableCount >= WISH_PACK_CONFIG.ADVANCED_MIN_CARDS
                      : liveAvailableCount >= 1;

                  return (
                    <div
                      key={preset.id}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.03] hover:border-amber-300/35 p-3 flex items-center justify-between gap-3 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {/* 迷你重疊卡片縮圖 */}
                        <div className="flex items-center -space-x-2 shrink-0">
                          {preset.previewCards.slice(0, 3).map((pc) => (
                            <div
                              key={pc.id}
                              className="h-12 w-9 rounded-md border border-white/15 bg-[#050811] overflow-hidden shadow-md"
                            >
                              {pc.imageUrl ? (
                                <img
                                  src={pc.imageUrl}
                                  alt={pc.title}
                                  onError={handleCardImgError}
                                  className="h-full w-full object-contain"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5 text-slate-600 m-auto mt-4" />
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="rounded-full border border-amber-300/35 bg-amber-400/12 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                              {preset.playMode === 'duel' ? '直球對決' : '以小搏大'}
                            </span>
                            <span className="text-xs font-black text-white tabular-nums">
                              {preset.cardIds.length} 張
                            </span>
                            {preset.playMode === 'sniper' && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 font-numbers">
                                <Gem className="h-3 w-3 shrink-0" />
                                {preset.singlePrice.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] tabular-nums">
                            <span
                              className={
                                liveAvailableCount === preset.cardIds.length
                                  ? 'text-emerald-400 font-bold'
                                  : liveAvailableCount > 0
                                  ? 'text-amber-300 font-bold'
                                  : 'text-rose-400 font-bold'
                              }
                            >
                              {liveAvailableCount === preset.cardIds.length
                                ? '全部現貨可抽'
                                : liveAvailableCount > 0
                                ? `尚有 ${liveAvailableCount}/${preset.cardIds.length} 張有貨`
                                : '已全數售出'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!canApply}
                          onClick={() => handleApplySavedPreset(preset)}
                          className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3.5 py-2 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                        >
                          套用
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedPreset(preset.id)}
                          aria-label="刪除此配置"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-rose-400/40 hover:text-rose-400 transition cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 三步驟橫向圖像玩法說明跳窗（按需掛載，未顯示 0 JS）=== */}
      {showGuideModal && (
        <WishPackGuideModal
          open={showGuideModal}
          initialDontShowAgain={guideDismissedPref}
          onClose={handleCloseGuideModal}
        />
      )}

      {/* === 免費試抽體驗彈窗（不扣鑽石・不需登入，3 秒體驗開包驚喜與保底機制）=== */}
      {demoModalOpen && calculation && selectedCards.length > 0 && (
        <WishPackDemoModal
          open={demoModalOpen}
          onClose={() => setDemoModalOpen(false)}
          playMode={playMode}
          selectedCards={selectedCards}
          cardProbs={calculation.cards}
          probB={activeDifficulty === 'intermediate' ? calculation.probB || 0 : 0}
          probC={calculation.probC || 0}
          singlePrice={calculation.singlePrice}
          energyPerMiss={calculation.energyPerMiss || 0}
          sharedPools={sharedPools}
          onStartRealDraw={() => handleOpenDrawModal()}
        />
      )}

      {/* === 五階段開卡儀式彈窗（按需掛載，進入自選卡池不預載 2500+ 行開卡動畫 JS）=== */}
      {openingModalOpen && (
        <WishPackOpeningModal
          open={openingModalOpen}
          onClose={() => {
            setOpeningModalOpen(false);
            if (pendingRemoveIdsRef.current.length > 0) {
              const removeSet = new Set(pendingRemoveIdsRef.current);
              pendingRemoveIdsRef.current = [];
              setSelectedIds((prev) => {
                const next = prev.filter((id) => !removeSet.has(id));
                if (next.length === 0) setMobileSheetOpen(false);
                return next;
              });
            }
            loadCatalog();
          }}
          sport={activeSport}
          topCard={primaryCard}
          selectedCount={selectedCards.length}
          singlePrice={calculation?.singlePrice || 0}
          probAPct={
            calculation
              ? Math.round((activeDifficulty === 'beginner' ? calculation.probB : calculation.probA) * 1000) / 10
              : 0
          }
          tierLabel={
            playMode === 'duel'
              ? '直球對決（100% 池內出卡）'
              : activeDifficulty === 'beginner'
              ? '小資精選目標'
              : '頂級 A 賞目標'
          }
          singleDrawOnly={playMode === 'duel'}
          energyPerMiss={calculation?.energyPerMiss ?? 0}
          energyRatePct={Math.round((rtpConfig.energyRate ?? 0.1) * 100)}
          selectedCardProbs={calculation?.cards || []}
          selectedCards={selectedCards}
          initialDrawCount={openingInitialCount}
          userPoints={userPoints}
          userBonusPoints={userBonusPoints}
          onExecuteDraw={executeWishDraw}
          onGoTopUp={(shortfall) => {
            setOpeningModalOpen(false);
            setTopUpShortfall(shortfall);
            setTopUpOpen(true);
          }}
        />
      )}

      {/* === 儲值鑽石彈窗 === */}
      {topUpOpen && (
        <PurchasePointsDialog
          open={topUpOpen}
          onOpenChange={(open) => {
            setTopUpOpen(open);
            if (!open) loadCatalog();
          }}
          requiredShortfall={topUpShortfall}
        />
      )}
    </div>
  );
}

export default function WishPackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin text-[#FDE68A]" />
        </div>
      }
    >
      <WishPackSniperPageContent />
    </Suspense>
  );
}
