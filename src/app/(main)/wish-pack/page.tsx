'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  Sparkles,
  Zap,
  Check,
  X,
  Search,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  AlertCircle,
  Loader2,
  Gem,
  Info,
  Lock,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Heart,
  Bookmark,
  Share2,
  Trash2,
  ZoomIn,
  RotateCw,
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
  computeDisplayCardValue,
  computeSharedPoolAverages,
  computeStandardBuybackDiamonds,
  getLegalPriceRange,
  getMaxTotalValueForDifficulty,
  rebalanceCustomProbs,
  snapToPriceStep,
  type WishPackRtpConfig,
} from '@/lib/wish-pack-math';
import { WishDifficultySelector } from '@/components/wish-pack/WishDifficultySelector';
import { WishIntroGate } from '@/components/wish-pack/WishIntroGate';
import { WishComboSelector, type WishComboOption } from '@/components/wish-pack/WishComboSelector';
import type { WishDrawResponseData } from '@/components/wish-pack/WishPackOpeningModal';

function isReservationActive(reservedUntil?: string | null): boolean {
  if (!reservedUntil) return false;
  const ms = Date.parse(reservedUntil);
  return Number.isFinite(ms) && ms > Date.now();
}

const PurchasePointsDialog = dynamic(
  () => import('@/components/purchase-points-dialog').then((m) => m.PurchasePointsDialog),
  { ssr: false }
);
const WishPackOpeningModal = dynamic(
  () => import('@/components/wish-pack/WishPackOpeningModal').then((m) => m.WishPackOpeningModal),
  { ssr: false }
);
import type {
  WishCatalogCard,
  WishDifficulty,
  WishPriceTier,
  WishSharedPoolItem,
  WishSportCategory,
  WishUserEnergyState,
} from '@/types/wish-pack';

const SPORT_FILTERS: { id: WishSportCategory; label: string }[] = [
  { id: 'basketball', label: '籃球' },
  { id: 'baseball', label: '棒球' },
  { id: 'soccer', label: '足球' },
  { id: 'pokemon', label: '寶可夢' },
  { id: 'other', label: '其他' },
];

const DESKTOP_PAGE_SIZE = 10;
const MOBILE_PAGE_SIZE = 8;
const FAVORITES_STORAGE_KEY = 'pcarder_wish_favorites_v1';
const PRESETS_STORAGE_KEY = 'pcarder_wish_presets_v1';
const INTRO_DISMISSED_STORAGE_KEY = 'pcarder_wish_pack_intro_dismissed_v1';

interface SavedWishPreset {
  id: string;
  name: string;
  difficulty?: WishDifficulty;
  cardIds: string[];
  singlePrice: number;
  mode: 'price' | 'prob';
  targetProbPct: number;
  customProbs?: Record<string, number>;
  createdAt: number;
}

function WishPackPageContent() {
  const auth = useAuth();
  const firestore = useFirestore();
  const { user } = useUser();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<WishCatalogCard[]>([]);
  const [sharedPools, setSharedPools] = useState<WishSharedPoolItem[]>([]);
  const [rawPopularCombos, setRawPopularCombos] = useState<
    Array<{ difficulty: WishDifficulty; cardIds: string[]; singlePrice: number; totalDraws: number }>
  >([]);
  const [dailyRandomNonce, setDailyRandomNonce] = useState(0);
  const [activeComboId, setActiveComboId] = useState<string | null>(null);
  const comboHubRef = useRef<HTMLDivElement | null>(null);
  const workbenchRef = useRef<HTMLDivElement | null>(null);
  const [rtpConfig, setRtpConfig] = useState<WishPackRtpConfig>(DEFAULT_WISH_PACK_RTP);
  const [tierModalOpen, setTierModalOpen] = useState<'B' | 'C' | 'D' | null>(null);
  const [tierModalSort, setTierModalSort] = useState<'desc' | 'asc'>('desc');
  const [userState, setUserState] = useState<WishUserEnergyState | null>(null);
  const [userPoints, setUserPoints] = useState<number | null>(null);
  const [userBonusPoints, setUserBonusPoints] = useState<number | null>(null);
  const [userLockQuota, setUserLockQuota] = useState<{
    userLevel: string;
    dailyFreeQuota: number;
    freeRemainingToday: number;
  } | null>(null);

  // 難度選擇（null = 顯示初級/中級/高級三難度選擇大廳）
  const [difficulty, setDifficulty] = useState<WishDifficulty | null>(null);
  // 新手教學導覽閘門（checking = 讀取本地略過設定中，show = 顯示教學，dismissed = 進入難度選擇）
  const [introGate, setIntroGate] = useState<'checking' | 'show' | 'dismissed'>('checking');

  const urlDifficulty = searchParams.get('difficulty');
  useEffect(() => {
    if (urlDifficulty === 'beginner' || urlDifficulty === 'intermediate' || urlDifficulty === 'advanced') {
      setDifficulty(urlDifficulty);
    } else {
      setDifficulty(null);
    }
  }, [urlDifficulty]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const dismissed = window.localStorage.getItem(INTRO_DISMISSED_STORAGE_KEY) === '1';
      setIntroGate(dismissed ? 'dismissed' : 'show');
    } catch {
      setIntroGate('show');
    }
  }, []);

  const handleContinueFromIntro = useCallback((dontShowAgain: boolean) => {
    if (dontShowAgain && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(INTRO_DISMISSED_STORAGE_KEY, '1');
      } catch {
        // ignore storage quota errors
      }
    }
    setIntroGate('dismissed');
  }, []);

  const selectDifficulty = (next: WishDifficulty) => {
    const defaultPrice = next === 'beginner' ? 200 : next === 'advanced' ? 5000 : 1000;
    const defaultProb = next === 'advanced' ? 15 : next === 'beginner' ? 5 : 2;
    setDifficulty(next);
    setSelectedIds([]);
    setActiveComboId(null);
    setDailyRandomNonce(0);
    setMobileStep(1);
    setCatalogPage(1);
    setMode('price');
    setSinglePrice(defaultPrice);
    setSinglePriceInput(String(defaultPrice));
    setTargetProbPct(defaultProb);
    setTargetProbInput(String(defaultProb));
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('difficulty', next);
      window.history.pushState(null, '', url.toString());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const scrollToWorkbench = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        workbenchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    });
  }, []);

  const scrollToComboHub = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      comboHubRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const backToDifficultyHub = () => {
    setDifficulty(null);
    setSelectedIds([]);
    setMobileStep(1);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('difficulty');
      window.history.pushState(null, '', url.toString());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeDifficulty: WishDifficulty = difficulty || 'intermediate';
  const isBeginner = activeDifficulty === 'beginner';
  const isAdvanced = activeDifficulty === 'advanced';
  const maxTargetProbPct = isAdvanced
    ? WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
    : isBeginner
    ? Math.round(WISH_PACK_CONFIG.MAX_PROB_BEGINNER_B * 100)
    : Math.round(WISH_PACK_CONFIG.MAX_PROB_A * 100);
  const maxCardsForDiff = isBeginner ? WISH_PACK_CONFIG.BEGINNER_MAX_CARDS : WISH_PACK_CONFIG.MAX_CARDS;
  const maxTotalValueForDiff = getMaxTotalValueForDifficulty(activeDifficulty);

  // 篩選、排序與分頁
  const [sportFilter, setSportFilter] = useState<WishSportCategory>('basketball');
  const [advancedTierFilter, setAdvancedTierFilter] = useState<'all' | 'A' | 'B'>('all');
  const [beginnerTierFilter, setBeginnerTierFilter] = useState<'all' | 'B' | 'C'>('all');
  const [customProbs, setCustomProbs] = useState<Record<string, number>>({});
  const [customProbDrafts, setCustomProbDrafts] = useState<Record<string, string>>({});
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [savedPresets, setSavedPresets] = useState<SavedWishPreset[]>([]);
  const [showSavePresetInput, setShowSavePresetInput] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [showPresetsDrawer, setShowPresetsDrawer] = useState(false);
  const [mobileSelectedExpanded, setMobileSelectedExpanded] = useState(false);
  const [sharedUrlApplied, setSharedUrlApplied] = useState(false);
  const [zoomCard, setZoomCard] = useState<WishCatalogCard | null>(null);
  const [zoomSide, setZoomSide] = useState<'front' | 'back'>('front');
  const [zoomBackError, setZoomBackError] = useState(false);
  const [redeemConfirmCard, setRedeemConfirmCard] = useState<WishCatalogCard | null>(null);
  const hasRestoredSavedRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [priceSort, setPriceSort] = useState<'desc' | 'asc'>('desc');
  const [catalogPage, setCatalogPage] = useState(1);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    const check = () => setIsMobileViewport(window.innerWidth < 1024);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const catalogPageSize = isMobileViewport ? MOBILE_PAGE_SIZE : DESKTOP_PAGE_SIZE;

  // 自選 A 賞池狀態
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'price' | 'prob'>('price');
  const [singlePrice, setSinglePrice] = useState<number>(1000);
  const [singlePriceInput, setSinglePriceInput] = useState<string>('1000');
  const [targetProbPct, setTargetProbPct] = useState<number>(2);
  const [targetProbInput, setTargetProbInput] = useState<string>('2');

  // 手機版步驟切換
  const [mobileStep, setMobileStep] = useState<1 | 2>(1);

  // 互動彈窗狀態
  const [drawing, setDrawing] = useState(false);
  const [reservingId, setReservingId] = useState<string | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpShortfall, setTopUpShortfall] = useState<number>(0);
  const [openingInitialCount, setOpeningInitialCount] = useState<1 | 3 | 10>(1);
  const packTargetRef = useRef<HTMLDivElement | null>(null);
  const pendingRemoveIdsRef = useRef<string[]>([]);
  const [flyingCard, setFlyingCard] = useState<{
    id: string;
    imageUrl: string;
    title: string;
    fromX: number;
    fromY: number;
    fromW: number;
    fromH: number;
    toX: number;
    toY: number;
    active: boolean;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (type: 'error' | 'success', text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMsg({ type, text });
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 4500);
  };

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (auth?.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/wish-pack/catalog', { headers });
      const json = await res.json();

      // 若本機開發環境無 Admin SDK 金鑰導致 503，自動降級改由前端 Firestore SDK 直接讀取真實資料
      if (!json.success && res.status === 503 && firestore) {
        const [catSnap, shSnap, rtpSnap, uSnap] = await Promise.all([
          getDocs(query(collection(firestore, 'wish_catalog'), where('isActive', '==', true))),
          getDocs(query(collection(firestore, 'wish_shared_pools'), where('isActive', '==', true))),
          getDoc(doc(firestore, 'systemConfig', 'wishPackRtp')).catch(() => null),
          auth?.currentUser ? getDoc(doc(firestore, 'users', auth.currentUser.uid)).catch(() => null) : Promise.resolve(null),
        ]);
        const list: WishCatalogCard[] = catSnap.docs
          .map((d) => {
            const data = d.data() as any;
            const rawCost = Number(data.value || 0);
            return {
              id: d.id,
              sourceCardId: data.sourceCardId ? String(data.sourceCardId) : undefined,
              title: String(data.title || '未命名卡片'),
              sport: (data.sport || 'basketball') as WishCatalogCard['sport'],
              imageUrl: String(data.imageUrl || ''),
              backImageUrl: data.backImageUrl ? String(data.backImageUrl) : undefined,
              value: computeDisplayCardValue(rawCost),
              stock: Number(data.stock || 0),
              buybackDiamonds: computeStandardBuybackDiamonds(rawCost, 'A'),
              isActive: Boolean(data.isActive),
            };
          })
          .filter((c) => c.stock >= 1 && c.value > 0)
          .sort((a, b) => b.value - a.value);

        const shList: WishSharedPoolItem[] = shSnap.docs
          .map((d) => {
            const data = d.data() as any;
            const rawCost = Number(data.value || 0);
            const isPointsItem = Boolean(data.isPoints);
            return {
              id: d.id,
              sourceCardId: data.sourceCardId ? String(data.sourceCardId) : undefined,
              priceTier: (data.priceTier || 'mid') as WishPriceTier,
              rewardTier: (['B', 'C', 'D'].includes(data.rewardTier) ? data.rewardTier : 'D') as 'B' | 'C' | 'D',
              sport: (data.sport || 'basketball') as WishSportCategory,
              title: String(data.title || '未命名獎項'),
              imageUrl: String(data.imageUrl || ''),
              backImageUrl: data.backImageUrl ? String(data.backImageUrl) : undefined,
              value: isPointsItem ? rawCost : computeDisplayCardValue(rawCost),
              buybackDiamonds: isPointsItem ? rawCost : computeStandardBuybackDiamonds(rawCost, data.rewardTier),
              stock: Number(data.stock ?? -1),
              isActive: Boolean(data.isActive),
              isPoints: isPointsItem,
              points: Number(data.points || 0),
            };
          })
          .filter((s) => s.stock === -1 || s.stock >= 1);

        setCatalog(list);
        setSharedPools(shList);
        if (rtpSnap?.exists()) setRtpConfig(rtpSnap.data() as any);
        if (uSnap?.exists()) {
          const ud = uSnap.data() as any;
          setUserPoints(typeof ud.points === 'number' ? ud.points : null);
          setUserBonusPoints(typeof ud.bonusPoints === 'number' ? ud.bonusPoints : null);
          setUserState({
            wishEnergy: Number(ud.wishEnergy || 0),
            wishEnergyExpiresAt: null,
            isExpired: false,
            daysRemaining: 90,
            wishSavedCardIds: Array.isArray(ud.wishSavedCardIds) ? ud.wishSavedCardIds : [],
          });
        }
        return;
      }

      if (!json.success) throw new Error(json.error || '讀取卡庫失敗');

      const list: WishCatalogCard[] = json.catalog || [];
      const shList: WishSharedPoolItem[] = Array.isArray(json.sharedPools) ? json.sharedPools : [];

      setCatalog(list);
      setSharedPools(shList);
      if (Array.isArray(json.popularCombos)) setRawPopularCombos(json.popularCombos);
      if (json.rtpConfig) setRtpConfig(json.rtpConfig);
      setUserState(json.userState || null);
      setUserPoints(typeof json.userPoints === 'number' ? json.userPoints : null);
      setUserBonusPoints(typeof json.userBonusPoints === 'number' ? json.userBonusPoints : null);
      setUserLockQuota(json.userLockQuota || null);

      // 進入許願池預設為空包（0/10），不自動選中上次卡片，僅在點擊分享連結或已存組合時套用
    } catch (e: any) {
      showToast('error', e?.message || '讀取許願卡庫失敗');
    } finally {
      setLoading(false);
    }
  }, [auth, firestore]);

  useEffect(() => {
    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // 依難度決定左側候選目標池：初級場 B＋C 賞自由混搭；中級場選 A 賞；高級場 A＋B 賞自由混搭
  const targetPoolCatalog = useMemo<WishCatalogCard[]>(() => {
    const bPoolCards: WishCatalogCard[] = sharedPools
      .filter((s) => s.rewardTier === 'B' && s.isActive && (s.stock === -1 || s.stock > 0))
      .map((s) => ({
        id: s.id,
        sourceCardId: s.sourceCardId,
        sourceCollection: 'wish_shared_pools' as const,
        rewardTier: 'B' as const,
        title: s.title,
        sport: (s.sport || 'basketball') as WishSportCategory,
        imageUrl: s.imageUrl,
        backImageUrl: s.backImageUrl,
        value: s.value,
        stock: s.stock === -1 ? 99 : s.stock,
        buybackDiamonds: s.buybackDiamonds,
        isActive: s.isActive,
        reservedUntil: s.reservedUntil ?? null,
        reservedByMe: Boolean(s.reservedByMe),
      }));

    if (isBeginner) {
      const cPoolCards: WishCatalogCard[] = sharedPools
        .filter((s) => s.rewardTier === 'C' && s.isActive && (s.stock === -1 || s.stock > 0))
        .map((s) => ({
          id: s.id,
          sourceCardId: s.sourceCardId,
          sourceCollection: 'wish_shared_pools' as const,
          rewardTier: 'C' as const,
          title: s.title,
          sport: (s.sport || 'basketball') as WishSportCategory,
          imageUrl: s.imageUrl,
          backImageUrl: s.backImageUrl,
          value: s.value,
          stock: s.stock === -1 ? 99 : s.stock,
          buybackDiamonds: s.buybackDiamonds,
          isActive: s.isActive,
          reservedUntil: s.reservedUntil ?? null,
          reservedByMe: Boolean(s.reservedByMe),
        }));
      return [...bPoolCards, ...cPoolCards].sort((a, b) => b.value - a.value);
    }

    const aPoolCards: WishCatalogCard[] = catalog.map((c) => ({
      ...c,
      sourceCollection: 'wish_catalog' as const,
      rewardTier: 'A' as const,
    }));

    if (isAdvanced) {
      return [...aPoolCards, ...bPoolCards].sort((a, b) => b.value - a.value);
    }
    return aPoolCards;
  }, [isBeginner, isAdvanced, sharedPools, catalog]);

  const selectedCards = useMemo(
    () =>
      selectedIds
        .map((id) => targetPoolCatalog.find((c) => c.id === id))
        .filter(Boolean) as WishCatalogCard[],
    [selectedIds, targetPoolCatalog]
  );

  const liveSelectedIds = useMemo(() => selectedCards.map((c) => c.id), [selectedCards]);

  // 當卡池刷新後，自動清除已售罄或下架的幽靈 ID，並同步放大檢視中的卡片最新狀態（如鎖定狀態）
  useEffect(() => {
    if (loading || targetPoolCatalog.length === 0) return;
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const validSet = new Set(targetPoolCatalog.map((c) => c.id));
      const filtered = prev.filter((id) => validSet.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
    setZoomCard((prev) => {
      if (!prev) return null;
      return targetPoolCatalog.find((c) => c.id === prev.id) || prev;
    });
  }, [loading, targetPoolCatalog]);

  const totalSelectedValue = useMemo(
    () => selectedCards.reduce((sum, c) => sum + c.value, 0),
    [selectedCards]
  );

  const legalRange = useMemo(() => {
    if (selectedCards.length === 0) {
      return {
        minPrice: WISH_PACK_CONFIG.MIN_PRICE,
        maxPrice: isBeginner ? WISH_PACK_CONFIG.BEGINNER_MAX_PRICE : WISH_PACK_CONFIG.MAX_PRICE,
        harmonicMean: 0,
      };
    }
    return getLegalPriceRange(selectedCards, activeDifficulty, rtpConfig);
  }, [selectedCards, activeDifficulty, rtpConfig, isBeginner]);

  // 切換選卡時自動修正單抽價至合法區間（對齊 50 倍數）
  useEffect(() => {
    if (selectedCards.length === 0) return;
    const snapped = snapToPriceStep(singlePrice, legalRange.minPrice, legalRange.maxPrice);
    if (snapped !== singlePrice) {
      setSinglePrice(snapped);
      setSinglePriceInput(String(snapped));
    }
  }, [legalRange.minPrice, legalRange.maxPrice, selectedCards.length, singlePrice]);

  const topSelectedCard = useMemo(() => {
    if (selectedCards.length === 0) return null;
    return [...selectedCards].sort((a, b) => b.value - a.value)[0];
  }, [selectedCards]);

  const lockedSport: WishSportCategory | null =
    selectedCards.length > 0 ? selectedCards[0].sport : null;

  // 台灣今日日期字串（用於今日隨機組合種子與顯示）
  const todayInfo = useMemo(() => {
    const now = new Date();
    const taipeiDate = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }); // YYYY-MM-DD
    const parts = taipeiDate.split('-');
    return {
      dateKey: taipeiDate,
      label: parts.length === 3 ? `${parts[1]}/${parts[2]}` : taipeiDate,
    };
  }, []);

  // 目前可選現貨卡清單（未鎖定且有庫存；若目前運動分類卡片不足則自動退回全難度現貨）
  const comboCandidates = useMemo(() => {
    const now = Date.now();
    const minCards = isAdvanced ? WISH_PACK_CONFIG.ADVANCED_MIN_CARDS : 1;
    const isAvailable = (c: WishCatalogCard) => {
      const reservedMs = c.reservedUntil ? Date.parse(String(c.reservedUntil)) : 0;
      const lockedByOther = Boolean(Number.isFinite(reservedMs) && reservedMs > now && !c.reservedByMe);
      return !lockedByOther && (c.stock === -1 || c.stock > 0);
    };
    const sportMatched = targetPoolCatalog.filter((c) => c.sport === sportFilter && isAvailable(c));
    if (sportMatched.length >= minCards) return sportMatched;
    return targetPoolCatalog.filter(isAvailable);
  }, [targetPoolCatalog, sportFilter, isAdvanced]);

  // 1. 官方推薦組合（2 組：低價入門＋高價拚大獎，拿掉中間值讓選擇更直覺）
  const officialLazyPresets = useMemo<WishComboOption[]>(() => {
    const candidates = comboCandidates;
    if (candidates.length === 0) return [];

    const maxCap = isBeginner
      ? WISH_PACK_CONFIG.BEGINNER_MAX_TOTAL_VALUE
      : isAdvanced
      ? WISH_PACK_CONFIG.ADVANCED_MAX_TOTAL_VALUE
      : WISH_PACK_CONFIG.MAX_TOTAL_VALUE;
    const minCards = isAdvanced ? 2 : 1;

    const pickWithinCap = (ordered: WishCatalogCard[], desiredCount: number): WishCatalogCard[] => {
      const picked: WishCatalogCard[] = [];
      let sum = 0;
      for (const c of ordered) {
        if (picked.length >= desiredCount) break;
        if (sum + c.value <= maxCap || picked.length === 0) {
          picked.push(c);
          sum += c.value;
        }
      }
      return picked.length >= minCards ? picked : [];
    };

    const byAsc = [...candidates].sort((a, b) => a.value - b.value);
    const byDesc = [...candidates].sort((a, b) => b.value - a.value);

    // 高級・決戰場：A+B 混搭 100% 必中實體卡，精選低門檻（10/90）與高勝率（90/10）兩檔
    if (isAdvanced) {
      if (candidates.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) return [];
      const aDesc = byDesc.filter((c) => c.rewardTier === 'A');
      const aAsc = byAsc.filter((c) => c.rewardTier === 'A');
      const bAsc = byAsc.filter((c) => c.rewardTier === 'B');
      const hasBothTiers = aDesc.length > 0 && bAsc.length > 0;

      const pickPair = (
        primary: WishCatalogCard | undefined,
        secondaryPool: WishCatalogCard[]
      ): [WishCatalogCard, WishCatalogCard] | null => {
        const p = primary || byDesc[0];
        if (!p) return null;
        const s =
          secondaryPool.find((c) => c.id !== p.id && p.value + c.value <= maxCap) ||
          byAsc.find((c) => c.id !== p.id && p.value + c.value <= maxCap);
        if (!s) return null;
        return [p, s];
      };

      const buildAdvancedPreset = (
        id: string,
        name: string,
        tagline: string,
        badgeText: string,
        pair: [WishCatalogCard, WishCatalogCard] | null,
        primaryPct: number
      ): WishComboOption | null => {
        if (!pair) return null;
        const [primary, secondary] = pair;
        const nextProbs: Record<string, number> = {
          [primary.id]: primaryPct,
          [secondary.id]: 100 - primaryPct,
        };
        try {
          const calc = calculateAdvancedCustomPack(
            [primary, secondary],
            nextProbs,
            WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP
          );
          return {
            id,
            name,
            tagline,
            badgeText,
            cards: [primary, secondary],
            price: calc.singlePrice,
            customProbs: nextProbs,
          };
        } catch {
          return null;
        }
      };

      const aTop = aDesc[0] || byDesc[0];
      const aEntry = aAsc[0] || aTop;

      return [
        buildAdvancedPreset(
          'adv-underdog-10',
          '以小博大・10% 狙擊',
          hasBothTiers ? 'A 10% / B 90%・低門檻拚神卡' : '神卡 10% / 90%',
          '低門檻',
          pickPair(aTop, bAsc.length > 0 ? bAsc : byAsc),
          10
        ),
        buildAdvancedPreset(
          'adv-harvest-90',
          '90% 高勝率收割',
          hasBothTiers ? 'A 90% / B 10%・低於卡價穩收' : '穩收 90% / 10%',
          '高勝率',
          pickPair(aEntry, bAsc.length > 0 ? bAsc : byAsc),
          90
        ),
      ].filter((p): p is WishComboOption => Boolean(p));
    }

    const buildPreset = (
      id: string,
      name: string,
      tagline: string,
      badgeText: string,
      cards: WishCatalogCard[],
      targetPrice: number
    ): WishComboOption | null => {
      if (cards.length < minCards) return null;
      const range = getLegalPriceRange(cards, activeDifficulty, rtpConfig);
      const snappedPrice = snapToPriceStep(
        Math.max(range.minPrice, Math.min(range.maxPrice, targetPrice)),
        range.minPrice,
        range.maxPrice
      );
      return {
        id,
        name,
        tagline,
        badgeText,
        cards,
        price: snappedPrice,
      };
    };

    return [
      buildPreset(
        'starter-high-win',
        '小資高勝率試水包',
        '低門檻輕鬆上手',
        '低價入門',
        pickWithinCap(byAsc, Math.min(3, Math.max(minCards, 2))),
        isBeginner ? 200 : 500
      ),
      buildPreset(
        'flagship-jackpot',
        '頂級神卡搏大獎包',
        '鎖定全場焦點大獎',
        '高倍拚獎',
        pickWithinCap(byDesc, 1),
        isBeginner ? 800 : 2500
      ),
    ].filter((p): p is WishComboOption => Boolean(p));
  }, [comboCandidates, isBeginner, isAdvanced, activeDifficulty, rtpConfig]);

  // 2. 玩家熱門組合（2 組：優先採用近期真實 wish_draws 熱門配方，不足 2 組時以現貨熱卡補足）
  const playerPopularCombos = useMemo<WishComboOption[]>(() => {
    const candidates = comboCandidates;
    if (candidates.length === 0) return [];

    const maxCap = getMaxTotalValueForDifficulty(activeDifficulty);
    const minCards = isAdvanced ? WISH_PACK_CONFIG.ADVANCED_MIN_CARDS : 1;
    const candidateMap = new Map(candidates.map((c) => [c.id, c]));

    const usedSignatures = new Set<string>();
    const makeSignature = (cards: WishCatalogCard[], probs?: Record<string, number>) => {
      const ids = [...cards.map((c) => c.id)].sort().join(',');
      if (!probs) return ids;
      const pKey = Object.keys(probs)
        .sort()
        .map((k) => `${k}:${probs[k]}`)
        .join(',');
      return `${ids}|${pKey}`;
    };
    officialLazyPresets.forEach((p) => usedSignatures.add(makeSignature(p.cards, p.customProbs)));

    const list: WishComboOption[] = [];

    // 先從真實玩家抽卡紀錄挑選現貨依然齊全的熱門組合（最多 2 組）
    const liveRecords = rawPopularCombos.filter((r) => r.difficulty === activeDifficulty);
    for (let i = 0; i < liveRecords.length && list.length < 2; i++) {
      const rec = liveRecords[i];
      const matched: WishCatalogCard[] = [];
      let sumVal = 0;
      for (const id of rec.cardIds) {
        const card = candidateMap.get(id);
        if (!card) continue;
        if (matched.length >= maxCardsForDiff) break;
        if (sumVal + card.value > maxCap && matched.length > 0) continue;
        matched.push(card);
        sumVal += card.value;
      }
      if (matched.length < minCards) continue;

      if (isAdvanced) {
        const sorted = [...matched].sort((a, b) => b.value - a.value);
        let nextProbs = buildEvenCustomProbs(sorted.map((c) => c.id));
        if (sorted.length === 2 && sorted[0].value > sorted[1].value && rec.singlePrice > 0) {
          const estPct = Math.round(
            ((rec.singlePrice * WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP - sorted[1].value) /
              (sorted[0].value - sorted[1].value)) *
              100
          );
          const clamped = Math.max(10, Math.min(90, Math.round(estPct / 5) * 5));
          nextProbs = { [sorted[0].id]: clamped, [sorted[1].id]: 100 - clamped };
        }
        const sig = makeSignature(sorted, nextProbs);
        if (usedSignatures.has(sig)) continue;
        try {
          const calc = calculateAdvancedCustomPack(sorted, nextProbs, WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP);
          usedSignatures.add(sig);
          const leadPct = nextProbs[sorted[0].id] || 50;
          list.push({
            id: `popular-live-${list.length + 1}`,
            name:
              list.length === 0
                ? '本週人氣王牌組'
                : list.length === 1
                ? '卡友熱抽爆擊組'
                : '實戰回購愛選組',
            tagline: `主卡 ${leadPct}%・共 ${sorted.length} 張實戰配置`,
            badgeText: `🔥 ${rec.totalDraws} 抽`,
            cards: sorted,
            price: calc.singlePrice,
            customProbs: nextProbs,
          });
        } catch {
          // skip invalid
        }
      } else {
        const sig = makeSignature(matched);
        if (usedSignatures.has(sig)) continue;
        const range = getLegalPriceRange(matched, activeDifficulty, rtpConfig);
        const snappedPrice = snapToPriceStep(
          Math.max(range.minPrice, Math.min(range.maxPrice, rec.singlePrice || range.minPrice)),
          range.minPrice,
          range.maxPrice
        );
        usedSignatures.add(sig);
        list.push({
          id: `popular-live-${list.length + 1}`,
          name:
            list.length === 0
              ? '本週人氣王牌組'
              : list.length === 1
              ? '卡友熱抽爆擊組'
              : '實戰回購愛選組',
          tagline: `卡友實戰偏好・共 ${matched.length} 張`,
          badgeText: `🔥 ${rec.totalDraws} 抽`,
          cards: matched,
          price: snappedPrice,
        });
      }
    }

    // 若實戰紀錄不足 3 組，以現貨不同卡片與配置補足滿 3 組，確保介面完整飽滿
    const byDesc = [...candidates].sort((a, b) => b.value - a.value);
    const byAsc = [...candidates].sort((a, b) => a.value - b.value);
    const aDesc = byDesc.filter((c) => c.rewardTier === 'A');
    const bDesc = byDesc.filter((c) => c.rewardTier === 'B');
    const bAsc = byAsc.filter((c) => c.rewardTier === 'B');

    const fallbackSpecs: Array<{
      id: string;
      name: string;
      tagline: string;
      badgeText: string;
      cards: WishCatalogCard[];
      advPct?: number;
      targetPrice?: number;
    }> = isAdvanced
      ? [
          {
            id: 'popular-fb-1',
            name: '人氣雙星 30/70 拚法',
            tagline: '主卡 30% / 副卡 70%・卡友最愛小博大',
            badgeText: '熱搜組合',
            cards: [
              aDesc[Math.min(1, Math.max(0, aDesc.length - 1))] || byDesc[0],
              bDesc[0] || byAsc[0],
            ].filter(Boolean) as WishCatalogCard[],
            advPct: 30,
          },
          {
            id: 'popular-fb-2',
            name: '70% 穩中攻防組合',
            tagline: '主卡 70% / 副卡 30%・高勝率實戰流',
            badgeText: '卡友推薦',
            cards: [
              aDesc[Math.min(2, Math.max(0, aDesc.length - 1))] || byDesc[0],
              bAsc[Math.min(1, Math.max(0, bAsc.length - 1))] || byAsc[0],
            ].filter(Boolean) as WishCatalogCard[],
            advPct: 70,
          },
          {
            id: 'popular-fb-3',
            name: '三卡均分大亂鬥',
            tagline: '3 張現貨卡均分機率・張張實體必中',
            badgeText: '人氣玩法',
            cards: byDesc.slice(0, 3),
          },
        ]
      : [
          {
            id: 'popular-fb-1',
            name: '熱搜人氣雙星包',
            tagline: '兩張人氣卡鎖定・命中體感佳',
            badgeText: '熱搜組合',
            cards: byDesc.slice(0, Math.min(2, byDesc.length)),
            targetPrice: isBeginner ? 350 : 1200,
          },
          {
            id: 'popular-fb-2',
            name: '五張大滿足全餐包',
            tagline: '多卡分散風險・獎項超豐富',
            badgeText: '卡友推薦',
            cards: byAsc.slice(0, Math.min(5, byAsc.length)),
            targetPrice: isBeginner ? 300 : 800,
          },
          {
            id: 'popular-fb-3',
            name: '中價黑馬狙擊包',
            tagline: 'CP 值最高的人氣黑馬區間',
            badgeText: '人氣玩法',
            cards: byDesc.slice(
              Math.min(2, Math.max(0, byDesc.length - 2)),
              Math.min(5, byDesc.length)
            ),
            targetPrice: isBeginner ? 600 : 2000,
          },
        ];

    for (const spec of fallbackSpecs) {
      if (list.length >= 2) break;
      const picked: WishCatalogCard[] = [];
      let sum = 0;
      const seen = new Set<string>();
      for (const c of spec.cards) {
        if (!c || seen.has(c.id)) continue;
        if (sum + c.value > maxCap && picked.length > 0) continue;
        seen.add(c.id);
        picked.push(c);
        sum += c.value;
      }
      if (picked.length < minCards) {
        for (const c of byAsc) {
          if (picked.length >= minCards) break;
          if (seen.has(c.id)) continue;
          if (sum + c.value > maxCap && picked.length > 0) continue;
          seen.add(c.id);
          picked.push(c);
          sum += c.value;
        }
      }
      if (picked.length < minCards) continue;

      if (isAdvanced) {
        const nextProbs =
          picked.length === 2 && spec.advPct
            ? { [picked[0].id]: spec.advPct, [picked[1].id]: 100 - spec.advPct }
            : buildEvenCustomProbs(picked.map((c) => c.id));
        const sig = makeSignature(picked, nextProbs);
        if (usedSignatures.has(sig)) continue;
        try {
          const calc = calculateAdvancedCustomPack(picked, nextProbs, WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP);
          usedSignatures.add(sig);
          list.push({
            id: spec.id,
            name: spec.name,
            tagline: spec.tagline,
            badgeText: spec.badgeText,
            cards: picked,
            price: calc.singlePrice,
            customProbs: nextProbs,
          });
        } catch {
          // skip
        }
      } else {
        const sig = makeSignature(picked);
        if (usedSignatures.has(sig)) continue;
        const range = getLegalPriceRange(picked, activeDifficulty, rtpConfig);
        const snappedPrice = snapToPriceStep(
          Math.max(range.minPrice, Math.min(range.maxPrice, spec.targetPrice || range.minPrice)),
          range.minPrice,
          range.maxPrice
        );
        usedSignatures.add(sig);
        list.push({
          id: spec.id,
          name: spec.name,
          tagline: spec.tagline,
          badgeText: spec.badgeText,
          cards: picked,
          price: snappedPrice,
        });
      }
    }

    return list;
  }, [
    comboCandidates,
    rawPopularCombos,
    officialLazyPresets,
    activeDifficulty,
    isBeginner,
    isAdvanced,
    maxCardsForDiff,
    rtpConfig,
  ]);

  // 3. 今日隨機組合（依台灣日期＋難度＋運動穩定隨機，支援「換一組」重抽）
  const dailyRandomCombo = useMemo<WishComboOption | null>(() => {
    const candidates = comboCandidates;
    const minCards = isAdvanced ? WISH_PACK_CONFIG.ADVANCED_MIN_CARDS : 1;
    if (candidates.length < minCards) return null;

    const maxCap = getMaxTotalValueForDifficulty(activeDifficulty);
    const seedStr = `${todayInfo.dateKey}|${activeDifficulty}|${sportFilter}|${dailyRandomNonce}`;
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    let state = h >>> 0;
    const nextRand = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    if (isAdvanced) {
      const aPool = shuffled.filter((c) => c.rewardTier === 'A');
      const bPool = shuffled.filter((c) => c.rewardTier === 'B');
      let pair: [WishCatalogCard, WishCatalogCard] | null = null;
      if (aPool.length > 0 && bPool.length > 0) {
        for (const a of aPool) {
          const b = bPool.find((x) => x.id !== a.id && a.value + x.value <= maxCap);
          if (b) {
            pair = [a, b];
            break;
          }
        }
      }
      if (!pair) {
        const p = shuffled[0];
        const s = shuffled.find((x) => x.id !== p.id && p.value + x.value <= maxCap);
        if (p && s) pair = p.value >= s.value ? [p, s] : [s, p];
      }
      if (!pair) return null;

      const splitChoices = [15, 25, 40, 50, 65, 80];
      const primaryPct = splitChoices[Math.floor(nextRand() * splitChoices.length)];
      const nextProbs: Record<string, number> = {
        [pair[0].id]: primaryPct,
        [pair[1].id]: 100 - primaryPct,
      };
      try {
        const calc = calculateAdvancedCustomPack(pair, nextProbs, WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP);
        return {
          id: `daily-random-${todayInfo.dateKey}-${dailyRandomNonce}`,
          name: '今日隨機組合',
          tagline: `主卡 ${primaryPct}% / 副卡 ${100 - primaryPct}%`,
          cards: pair,
          price: calc.singlePrice,
          customProbs: nextProbs,
        };
      } catch {
        return null;
      }
    }

    const desiredCount = Math.min(candidates.length, 2 + Math.floor(nextRand() * 2)); // 2~3 張
    const picked: WishCatalogCard[] = [];
    let sumVal = 0;
    for (const c of shuffled) {
      if (picked.length >= desiredCount) break;
      if (sumVal + c.value <= maxCap || picked.length === 0) {
        picked.push(c);
        sumVal += c.value;
      }
    }
    if (picked.length < minCards) return null;

    const range = getLegalPriceRange(picked, activeDifficulty, rtpConfig);
    const priceChoices = isBeginner ? [200, 300, 500, 800] : [500, 1000, 1500, 2000];
    const target = priceChoices[Math.floor(nextRand() * priceChoices.length)];
    const snappedPrice = snapToPriceStep(
      Math.max(range.minPrice, Math.min(range.maxPrice, target)),
      range.minPrice,
      range.maxPrice
    );

    return {
      id: `daily-random-${todayInfo.dateKey}-${dailyRandomNonce}`,
      name: '今日隨機組合',
      tagline: '每日幸運推薦配置',
      cards: picked,
      price: snappedPrice,
    };
  }, [comboCandidates, activeDifficulty, isBeginner, isAdvanced, sportFilter, todayInfo.dateKey, dailyRandomNonce, rtpConfig]);

  const handleApplyOfficialPreset = (preset: WishComboOption) => {
    const ids = preset.cards.map((c) => c.id);
    setActiveComboId(preset.id);
    if (preset.cards[0]?.sport && preset.cards[0].sport !== sportFilter) {
      setSportFilter(preset.cards[0].sport);
      setShowFavoritesOnly(false);
    }
    setSelectedIds(ids);
    // 手機版選完現成組合直接跳進 Step 2 檢視卡包並開抽（減少多按一步）；點左上「返回選卡」仍可自由微調
    setMobileStep(isMobileViewport ? 2 : 1);
    if (isAdvanced && preset.customProbs) {
      setCustomProbs(preset.customProbs);
      showToast(
        'success',
        `已套用「${preset.name}」：帶入 ${ids.length} 張卡片與機率，單抽 ${preset.price.toLocaleString()} 鑽！`
      );
    } else {
      setMode('price');
      setSinglePrice(preset.price);
      setSinglePriceInput(String(preset.price));
      showToast(
        'success',
        `已套用「${preset.name}」：帶入 ${ids.length} 張現貨卡，單抽 ${preset.price.toLocaleString()} 鑽！`
      );
    }
    scrollToWorkbench();
  };

  const handleSelectCustomCombo = () => {
    setActiveComboId(null);
    setSelectedIds([]);
    setMobileStep(1);
    scrollToWorkbench();
  };

  const activeSharedSport: WishSportCategory = lockedSport || sportFilter;

  const sportFilteredSharedPools = useMemo(() => {
    if (!activeSharedSport) return sharedPools;
    return sharedPools.filter((s) => (s.sport || 'basketball') === activeSharedSport);
  }, [sharedPools, activeSharedSport]);

  const sharedAvg = useMemo(
    () => computeSharedPoolAverages(sportFilteredSharedPools),
    [sportFilteredSharedPools]
  );

  // 依目前所選卡片與合法單抽金額上下限，精準計算定率模式真實可達的最低／最高機率（避免拉桿上限高於實際上限造成誤會）
  const probRangeInfo = useMemo(() => {
    const fallbackMax = maxTargetProbPct;
    if (selectedCards.length === 0 || isAdvanced) {
      const ticks: number[] = [];
      for (let p = 1; p <= fallbackMax; p += 1) ticks.push(p);
      return { minPct: 1, maxPct: fallbackMax, ticks };
    }
    try {
      const minCalc = calculateWishPackByPrice(
        selectedCards,
        legalRange.minPrice,
        sharedAvg,
        rtpConfig,
        activeDifficulty
      );
      const maxCalc = calculateWishPackByPrice(
        selectedCards,
        legalRange.maxPrice,
        sharedAvg,
        rtpConfig,
        activeDifficulty
      );
      const rawMinPct = (isBeginner ? minCalc.probB : minCalc.probA) * 100;
      const rawMaxPct = (isBeginner ? maxCalc.probB : maxCalc.probA) * 100;
      const maxPct = Math.min(
        fallbackMax,
        Math.max(0.1, Math.floor(rawMaxPct * 10 + 1e-9) / 10)
      );
      const minPct =
        maxPct <= 1
          ? maxPct
          : rawMinPct > 1
          ? Math.min(maxPct, Number(rawMinPct.toFixed(1)))
          : 1;

      const ticks: number[] = [minPct];
      const firstInt = Math.floor(minPct) + 1;
      const lastInt = Math.floor(maxPct);
      for (let p = firstInt; p <= lastInt; p += 1) {
        if (p > minPct && p < maxPct) {
          ticks.push(p);
        }
      }
      if (maxPct > ticks[ticks.length - 1]) {
        ticks.push(maxPct);
      }
      return { minPct, maxPct, ticks };
    } catch {
      const ticks: number[] = [];
      for (let p = 1; p <= fallbackMax; p += 1) ticks.push(p);
      return { minPct: 1, maxPct: fallbackMax, ticks };
    }
  }, [
    selectedCards,
    isAdvanced,
    legalRange.minPrice,
    legalRange.maxPrice,
    sharedAvg,
    rtpConfig,
    activeDifficulty,
    isBeginner,
    maxTargetProbPct,
  ]);

  const activeProbTickIndex = useMemo(() => {
    const ticks = probRangeInfo.ticks;
    if (ticks.length <= 1) return 0;
    let bestIdx = 0;
    let bestDiff = Math.abs(ticks[0] - targetProbPct);
    for (let i = 1; i < ticks.length; i += 1) {
      const diff = Math.abs(ticks[i] - targetProbPct);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [probRangeInfo.ticks, targetProbPct]);

  // 切換或增減卡片時，自動將定率目標機率收斂至該組合真實可達區間
  useEffect(() => {
    if (selectedCards.length === 0 || isAdvanced) return;
    if (targetProbPct < probRangeInfo.minPct || targetProbPct > probRangeInfo.maxPct) {
      const clamped = Math.max(probRangeInfo.minPct, Math.min(probRangeInfo.maxPct, targetProbPct));
      setTargetProbPct(clamped);
      setTargetProbInput(String(clamped));
    }
  }, [probRangeInfo.minPct, probRangeInfo.maxPct, selectedCards.length, isAdvanced, targetProbPct]);

  // 高級場：當所選卡片集合變動時，自動初始化／重新均分 100% 自訂機率表
  const liveSelectedIdsKey = liveSelectedIds.join(',');
  useEffect(() => {
    if (!isAdvanced) return;
    if (liveSelectedIds.length === 0) {
      setCustomProbs({});
      return;
    }
    setCustomProbs((prev) => {
      const sameKeys =
        liveSelectedIds.length === Object.keys(prev).length &&
        liveSelectedIds.every(
          (id) =>
            typeof prev[id] === 'number' &&
            prev[id] >= WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT &&
            prev[id] <= WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
        );
      const sum = liveSelectedIds.reduce((acc, id) => acc + (prev[id] || 0), 0);
      if (sameKeys && sum === 100) return prev;
      return buildEvenCustomProbs(liveSelectedIds);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdvanced, liveSelectedIdsKey]);

  const calculation = useMemo(() => {
    try {
      if (selectedCards.length === 0) return null;
      if (isAdvanced) {
        if (selectedCards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) return null;
        return calculateAdvancedCustomPack(selectedCards, customProbs, WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP);
      }
      return mode === 'price'
        ? calculateWishPackByPrice(selectedCards, singlePrice, sharedAvg, rtpConfig, activeDifficulty)
        : calculateWishPackByProb(selectedCards, targetProbPct / 100, sharedAvg, rtpConfig, activeDifficulty);
    } catch {
      return null;
    }
  }, [selectedCards, isAdvanced, customProbs, mode, singlePrice, targetProbPct, sharedAvg, rtpConfig, activeDifficulty]);

  const handleReserveCard = async (card: WishCatalogCard, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員再鎖定卡片。');
      return;
    }
    const freeLeft = userLockQuota?.freeRemainingToday ?? 0;
    if (freeLeft <= 0) {
      const ok = window.confirm(
        `您目前無今日免費鎖卡額度，確定要花費 100 鑽石將「${card.title}」鎖定保護 5 分鐘嗎？（期間他人無法抽走）`
      );
      if (!ok) return;
    }
    setReservingId(card.id);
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
          ...(card.sourceCollection === 'wish_shared_pools' || isBeginner ? { source: 'shared' } : {}),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '鎖定失敗');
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
          ? `已使用會員免費額度鎖定「${card.title}」5 分鐘！（今日免費剩 ${json.freeRemainingToday} 次）`
          : `已消耗 100 鑽鎖定「${card.title}」5 分鐘保護！期間他人無法抽走。`
      );
      await loadCatalog();
    } catch (err: any) {
      showToast('error', err?.message || '鎖定卡片失敗');
    } finally {
      setReservingId(null);
    }
  };

  const toggleCard = (card: WishCatalogCard, sourceEl?: HTMLElement | null) => {
    setActiveComboId(null);
    if (selectedIds.includes(card.id)) {
      setSelectedIds((prev) => prev.filter((id) => id !== card.id));
      return;
    }
    if (isReservationActive(card.reservedUntil) && !card.reservedByMe) {
      showToast('error', '此卡片正由其他藏家衝刺鎖定中，請稍候再試。');
      return;
    }
    if (lockedSport && card.sport !== lockedSport) {
      const sportName = SPORT_FILTERS.find((f) => f.id === lockedSport)?.label || lockedSport;
      showToast('error', `目前專屬池已鎖定「${sportName}」，不可混搭其他運動分類。`);
      return;
    }
    if (selectedIds.length >= maxCardsForDiff) {
      showToast(
        'error',
        `${isBeginner ? '初級場 B＋C 賞' : '專屬目標池'}最多只能挑選 ${maxCardsForDiff} 張卡片。`
      );
      return;
    }
    if (totalSelectedValue + card.value > maxTotalValueForDiff) {
      showToast(
        'error',
        `加入此卡會超過總值上限 NT$${maxTotalValueForDiff.toLocaleString()}。`
      );
      return;
    }

    // 觸發「卡片縮小飛進專屬卡包」拋物線動畫
    if (sourceEl && packTargetRef.current) {
      const fromRect = sourceEl.getBoundingClientRect();
      const toRect = packTargetRef.current.getBoundingClientRect();
      if (toRect.width > 0 && toRect.height > 0) {
        const flyId = `${card.id}-${Date.now()}`;
        setFlyingCard({
          id: flyId,
          imageUrl: card.imageUrl || '',
          title: card.title,
          fromX: fromRect.left,
          fromY: fromRect.top,
          fromW: fromRect.width,
          fromH: fromRect.height,
          toX: toRect.left + toRect.width / 2 - fromRect.width / 2,
          toY: toRect.top + toRect.height / 2 - fromRect.height / 2,
          active: false,
        });
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setFlyingCard((prev) => (prev && prev.id === flyId ? { ...prev, active: true } : prev));
          });
        });
        window.setTimeout(() => {
          setFlyingCard((prev) => (prev && prev.id === flyId ? null : prev));
        }, 520);
      }
    }

    setSelectedIds((prev) => [...prev, card.id]);
  };

  // 開啟五階段開包儀式（確認 → 撕包 → 咪牌 → 總結 → 再來一抽）
  const openPackCeremony = (count: 1 | 3 | 10) => {
    if (!calculation) {
      showToast(
        'error',
        isBeginner
          ? '請先從左側挑選至少 1 張 B 賞或 C 賞卡片！'
          : isAdvanced
          ? '高級場請至少挑選 2 張卡片（A＋B 賞自由混搭）並配置 100% 機率！'
          : '請先挑選至少 1 張 A 賞卡片！'
      );
      return;
    }
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員再開始開卡！');
      return;
    }
    setOpeningInitialCount(isAdvanced ? 1 : count);
    setOpeningModalOpen(true);
  };

  // 實際執行開抽 API（供 WishPackOpeningModal 呼叫）
  const executeWishDraw = async (count: 1 | 3 | 10): Promise<WishDrawResponseData | null> => {
    if (!calculation || !auth?.currentUser) return null;
    const effectiveCount: 1 | 3 | 10 = isAdvanced ? 1 : count;
    setDrawing(true);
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
          cardIds: liveSelectedIds,
          ...(isAdvanced
            ? {
                cardSpecs: selectedCards.map((c) => ({
                  id: c.id,
                  source: c.sourceCollection === 'wish_shared_pools' ? 'shared' : 'catalog',
                  probPct: Math.round(Number(customProbs[c.id]) || 0),
                })),
              }
            : {}),
          budgetSport: activeSharedSport,
          singlePrice: calculation.singlePrice,
          drawCount: effectiveCount,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '開抽失敗');
      if (typeof json.nextPoints === 'number') setUserPoints(json.nextPoints);
      if (typeof json.bonusPoints === 'number') setUserBonusPoints(json.bonusPoints);
      if (json.stoppedEarlyReason === 'ALL_TARGET_WON') {
        showToast('success', `恭喜！目標大獎已全數抱走，已提前結算（僅扣除實際 ${json.actualDrawCount || json.outcomes?.length || 1} 抽金額）！`);
      }
      // 為了避免在「確認開抽」讀取瞬間提前把中獎卡片移出清單造成破梗，
      // 延後至關閉開卡視窗（onClose）時才移除全難度已抽完庫存的目標卡片並刷新最新庫存
      let anyTargetDepleted = false;
      if (Array.isArray(json.outcomes) && json.outcomes.length > 0) {
        const hitCounts = new Map<string, number>();
        json.outcomes.forEach((o: any) => {
          const cid = String(o?.cardId || '');
          if (cid) hitCounts.set(cid, (hitCounts.get(cid) || 0) + 1);
        });
        selectedCards.forEach((cardObj) => {
          const hits = hitCounts.get(cardObj.id) || 0;
          if (hits > 0 && cardObj.stock - hits <= 0) {
            pendingRemoveIdsRef.current.push(cardObj.id);
            anyTargetDepleted = true;
          }
        });
      }
      const effectiveStoppedReason =
        json.stoppedEarlyReason || (anyTargetDepleted ? 'ALL_TARGET_WON' : null);
      return {
        outcomes: json.outcomes || [],
        totalCost: json.totalCost || calculation.singlePrice * effectiveCount,
        totalEnergyGained: json.totalEnergyGained || 0,
        wishEnergy: json.wishEnergy ?? 0,
        stoppedEarlyReason: effectiveStoppedReason,
      };
    } catch (e: any) {
      showToast('error', e?.message || '開抽失敗，請稍後再試');
      return null;
    } finally {
      setDrawing(false);
    }
  };

  const handleRedeem = (card: WishCatalogCard) => {
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員。');
      return;
    }
    setRedeemConfirmCard(card);
  };

  const executeRedeem = async (card: WishCatalogCard) => {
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
          ...(card.sourceCollection === 'wish_shared_pools' || isBeginner ? { source: 'shared' } : {}),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '兌換失敗');

      setRedeemConfirmCard(null);
      showToast('success', `兌換成功！「${card.title}」已直接存入您的收藏庫。`);
      if (typeof json.bonusPoints === 'number') {
        setUserBonusPoints(json.bonusPoints);
      }
      setUserState((prev) =>
        prev ? { ...prev, wishEnergy: json.wishEnergy } : prev
      );
      await loadCatalog();
    } catch (e: any) {
      showToast('error', e?.message || '兌換失敗');
    } finally {
      setRedeemingId(null);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = targetPoolCatalog.filter((c) => {
      if (showFavoritesOnly) {
        if (!favoriteIds.includes(c.id)) return false;
      } else {
        if (c.sport !== sportFilter) return false;
      }
      if (isAdvanced && advancedTierFilter !== 'all') {
        if ((c.rewardTier || 'A') !== advancedTierFilter) return false;
      }
      if (isBeginner && beginnerTierFilter !== 'all') {
        if ((c.rewardTier || 'B') !== beginnerTierFilter) return false;
      }
      if (q && !c.title.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) => (priceSort === 'desc' ? b.value - a.value : a.value - b.value));
  }, [targetPoolCatalog, sportFilter, showFavoritesOnly, favoriteIds, isAdvanced, advancedTierFilter, isBeginner, beginnerTierFilter, searchQuery, priceSort]);

  // 讀取本機「我的最愛」與「已存組合」
  useEffect(() => {
    try {
      const rawFav = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (rawFav) {
        const parsed = JSON.parse(rawFav);
        if (Array.isArray(parsed)) setFavoriteIds(parsed.filter((x) => typeof x === 'string'));
      }
      const rawPresets = window.localStorage.getItem(PRESETS_STORAGE_KEY);
      if (rawPresets) {
        const parsed = JSON.parse(rawPresets);
        if (Array.isArray(parsed)) setSavedPresets(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // 自動套用分享網址上的組合（?difficulty=...&cards=id1,id2&price=1000&name=...）
  useEffect(() => {
    if (sharedUrlApplied || (catalog.length === 0 && sharedPools.length === 0)) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const cardsParam = params.get('cards');
      if (!cardsParam) return;
      const reqIds = cardsParam.split(',').map((s) => s.trim()).filter(Boolean);
      const diffParam = params.get('difficulty');
      const beginnerPool: WishCatalogCard[] = sharedPools
        .filter((s) => (s.rewardTier === 'B' || s.rewardTier === 'C') && s.isActive && (s.stock === -1 || s.stock > 0))
        .map((s) => ({
          id: s.id,
          sourceCardId: s.sourceCardId,
          sourceCollection: 'wish_shared_pools' as const,
          rewardTier: s.rewardTier as 'B' | 'C',
          title: s.title,
          sport: (s.sport || 'basketball') as WishSportCategory,
          imageUrl: s.imageUrl,
          backImageUrl: s.backImageUrl,
          value: s.value,
          stock: s.stock === -1 ? 99 : s.stock,
          buybackDiamonds: s.buybackDiamonds,
          isActive: s.isActive,
          reservedUntil: s.reservedUntil ?? null,
          reservedByMe: Boolean(s.reservedByMe),
        }));
      const advancedBPool = beginnerPool.filter((c) => c.rewardTier === 'B');

      let resolvedDiff: WishDifficulty =
        diffParam === 'beginner' || diffParam === 'intermediate' || diffParam === 'advanced'
          ? diffParam
          : 'intermediate';
      let lookupPool =
        resolvedDiff === 'beginner'
          ? beginnerPool
          : resolvedDiff === 'advanced'
          ? [...catalog, ...advancedBPool]
          : catalog;
      let validCards = reqIds
        .map((id) => lookupPool.find((c) => c.id === id))
        .filter((c): c is WishCatalogCard => Boolean(c));

      // 若未指定難度且在 A 賞池找不到，自動嘗試從初級 B＋C 賞池尋找
      if (validCards.length === 0 && !diffParam) {
        const bcMatches = reqIds
          .map((id) => beginnerPool.find((c) => c.id === id))
          .filter((c): c is WishCatalogCard => Boolean(c));
        if (bcMatches.length > 0) {
          resolvedDiff = 'beginner';
          validCards = bcMatches;
        }
      }

      if (validCards.length > 0) {
        const firstSport = validCards[0].sport;
        const maxCount =
          resolvedDiff === 'beginner' ? WISH_PACK_CONFIG.BEGINNER_MAX_CARDS : WISH_PACK_CONFIG.MAX_CARDS;
        const maxVal = getMaxTotalValueForDifficulty(resolvedDiff);
        const sameSportIds: string[] = [];
        let accVal = 0;
        for (const c of validCards) {
          if (c.sport !== firstSport) continue;
          if (sameSportIds.length >= maxCount) break;
          if (accVal + c.value > maxVal) continue;
          sameSportIds.push(c.id);
          accVal += c.value;
        }
        setDifficulty(resolvedDiff);
        setSelectedIds(sameSportIds);
        setSportFilter(firstSport);
        setShowFavoritesOnly(false);
        const priceParam = Number(params.get('price'));
        if (Number.isFinite(priceParam) && priceParam >= WISH_PACK_CONFIG.MIN_PRICE) {
          const snapped = Math.max(
            WISH_PACK_CONFIG.MIN_PRICE,
            Math.round(priceParam / WISH_PRICE_STEP) * WISH_PRICE_STEP
          );
          setMode('price');
          setSinglePrice(snapped);
          setSinglePriceInput(String(snapped));
        }
        const sharedName = params.get('name');
        showToast(
          'success',
          sharedName
            ? `已套用分享組合「${sharedName}」（共 ${sameSportIds.length} 張）`
            : `已套用分享組合（共 ${sameSportIds.length} 張）`
        );
        scrollToWorkbench();
      }
      setSharedUrlApplied(true);
    } catch {
      setSharedUrlApplied(true);
    }
  }, [catalog, sharedPools, sharedUrlApplied]);

  const toggleFavorite = (cardId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavoriteIds((prev) => {
      const next = prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId];
      try {
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSavePreset = () => {
    if (selectedIds.length === 0) {
      showToast('error', `請先挑選至少 1 張 ${isBeginner ? 'B / C 賞' : 'A 賞'}卡片再儲存組合。`);
      return;
    }
    const name = presetNameInput.trim() || `我的許願組合 #${savedPresets.length + 1}`;
    const newPreset: SavedWishPreset = {
      id: `${Date.now()}`,
      name,
      difficulty: activeDifficulty,
      cardIds: [...selectedIds],
      singlePrice: calculation?.singlePrice ?? singlePrice,
      mode,
      targetProbPct,
      ...(isAdvanced ? { customProbs: { ...customProbs } } : {}),
      createdAt: Date.now(),
    };
    const next = [newPreset, ...savedPresets].slice(0, 20);
    setSavedPresets(next);
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setPresetNameInput('');
    setShowSavePresetInput(false);
    setShowPresetsDrawer(true);
    showToast('success', `已儲存組合「${name}」！`);
  };

  const handleApplyPreset = (preset: SavedWishPreset) => {
    const presetDiff: WishDifficulty = preset.difficulty || 'intermediate';
    const bcPoolLookup: WishCatalogCard[] = sharedPools
      .filter((s) => (s.rewardTier === 'B' || s.rewardTier === 'C') && s.isActive && (s.stock === -1 || s.stock > 0))
      .map((s) => ({
        id: s.id,
        sourceCardId: s.sourceCardId,
        sourceCollection: 'wish_shared_pools' as const,
        rewardTier: s.rewardTier as 'B' | 'C',
        title: s.title,
        sport: (s.sport || 'basketball') as WishSportCategory,
        imageUrl: s.imageUrl,
        backImageUrl: s.backImageUrl,
        value: s.value,
        stock: s.stock === -1 ? 99 : s.stock,
        buybackDiamonds: s.buybackDiamonds,
        isActive: s.isActive,
        reservedUntil: s.reservedUntil ?? null,
        reservedByMe: Boolean(s.reservedByMe),
      }));
    const bOnlyLookup = bcPoolLookup.filter((c) => c.rewardTier === 'B');
    const lookupPool: WishCatalogCard[] =
      presetDiff === 'beginner'
        ? bcPoolLookup
        : presetDiff === 'advanced'
        ? [...catalog, ...bOnlyLookup]
        : catalog;
    const rawValidCards = preset.cardIds
      .map((id) => lookupPool.find((c) => c.id === id))
      .filter((c): c is WishCatalogCard => {
        if (!c) return false;
        const lockedByOther = Boolean(
          c.reservedUntil && new Date(c.reservedUntil).getTime() > Date.now() && !c.reservedByMe
        );
        return !lockedByOther;
      });
    const firstSport = rawValidCards[0]?.sport;
    const maxCardsForPreset =
      presetDiff === 'beginner' ? WISH_PACK_CONFIG.BEGINNER_MAX_CARDS : WISH_PACK_CONFIG.MAX_CARDS;
    const maxValForPreset = getMaxTotalValueForDifficulty(presetDiff);
    const validCards: WishCatalogCard[] = [];
    let runningVal = 0;
    for (const c of rawValidCards) {
      if (firstSport && c.sport !== firstSport) continue;
      if (validCards.length >= maxCardsForPreset) break;
      if (runningVal + c.value > maxValForPreset) continue;
      validCards.push(c);
      runningVal += c.value;
    }
    if (validCards.length === 0) {
      showToast('error', '此組合中的卡片已全數售出、下架或被他人鎖定。');
      return;
    }
    if (presetDiff !== activeDifficulty) {
      setDifficulty(presetDiff);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('difficulty', presetDiff);
        window.history.replaceState(null, '', url.toString());
      }
    }
    setSelectedIds(validCards.map((c) => c.id));
    setSportFilter(validCards[0].sport);
    setShowFavoritesOnly(false);
    if (presetDiff === 'advanced' && preset.customProbs) {
      const validIdSet = new Set(validCards.map((c) => c.id));
      const restoredProbs: Record<string, number> = {};
      let sum = 0;
      for (const id of validIdSet) {
        const p = Number(preset.customProbs[id]);
        if (Number.isFinite(p) && p > 0) {
          restoredProbs[id] = p;
          sum += p;
        }
      }
      if (Object.keys(restoredProbs).length === validIdSet.size && Math.round(sum) === 100) {
        setCustomProbs(restoredProbs);
      }
    }
    setMode(preset.mode || 'price');
    const nextPrice = Math.max(
      WISH_PACK_CONFIG.MIN_PRICE,
      Math.round((preset.singlePrice || 1000) / WISH_PRICE_STEP) * WISH_PRICE_STEP
    );
    setSinglePrice(nextPrice);
    setSinglePriceInput(String(nextPrice));
    if (preset.targetProbPct) {
      const nextProb = Math.max(1, Math.round(preset.targetProbPct));
      setTargetProbPct(nextProb);
      setTargetProbInput(String(nextProb));
    }
    showToast('success', `已套用組合「${preset.name}」（${validCards.length} 張）`);
  };

  const handleDeletePreset = (id: string) => {
    const next = savedPresets.filter((p) => p.id !== id);
    setSavedPresets(next);
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleShareCombo = async (
    cardIdsToShare: string[],
    priceToShare: number,
    comboName?: string,
    comboDifficulty?: WishDifficulty
  ) => {
    if (cardIdsToShare.length === 0) {
      showToast('error', `請先挑選至少 1 張 ${isBeginner ? 'B / C 賞' : 'A 賞'}卡片再分享。`);
      return;
    }
    const url = new URL(`${window.location.origin}/wish-pack`);
    url.searchParams.set('difficulty', comboDifficulty || activeDifficulty);
    url.searchParams.set('cards', cardIdsToShare.join(','));
    url.searchParams.set('price', String(Math.round(priceToShare)));
    if (comboName) url.searchParams.set('name', comboName);
    const shareText = url.toString();
    try {
      await navigator.clipboard.writeText(shareText);
      showToast('success', '已複製組合分享連結！朋友打開即可直接套用。');
    } catch {
      window.prompt('複製以下連結分享給朋友：', shareText);
    }
  };

  const catalogTotalPages = Math.max(1, Math.ceil(filteredCatalog.length / catalogPageSize));
  const safeCatalogPage = Math.min(catalogPage, catalogTotalPages);
  const pagedCatalog = useMemo(
    () =>
      filteredCatalog.slice(
        (safeCatalogPage - 1) * catalogPageSize,
        safeCatalogPage * catalogPageSize
      ),
    [filteredCatalog, safeCatalogPage, catalogPageSize]
  );

  const activeFavoriteCount = useMemo(
    () => targetPoolCatalog.filter((c) => favoriteIds.includes(c.id)).length,
    [targetPoolCatalog, favoriteIds]
  );

  // 方案 A：許願能量直接併入 P+ 紅利點數（bonusPoints）
  const currentEnergy = userBonusPoints ?? 0;

  // 未選擇難度時：首次進入先顯示新手教學與快速介紹，點「我知道了」後才進入三難度選擇大廳
  if (!difficulty) {
    if (introGate === 'checking') {
      return <div className="min-h-[calc(100dvh-160px)]" />;
    }
    if (introGate === 'show') {
      return <WishIntroGate onContinue={handleContinueFromIntro} />;
    }
    return (
      <WishDifficultySelector
        onSelect={selectDifficulty}
        onOpenIntro={() => setIntroGate('show')}
      />
    );
  }

  const difficultyBadge =
    difficulty === 'beginner'
      ? { label: '初級・小資場', cls: 'border-cyan-300/45 bg-cyan-400/15 text-cyan-200' }
      : difficulty === 'advanced'
      ? { label: '高級・決戰場', cls: 'border-rose-400/50 bg-gradient-to-r from-amber-400/20 to-rose-500/25 text-rose-200' }
      : { label: '中級・經典場', cls: 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]' };

  return (
    <div className={`text-slate-100 ${mobileStep === 2 ? 'pb-4 lg:pb-2' : 'pb-24 lg:pb-2'}`}>
      {/* 許願池標題區：手機版合併為單排極簡列省高度，桌機維持置中大標題 */}
      <div className="mx-auto max-w-7xl px-3 sm:px-4 pt-2 sm:pt-2.5 pb-1">
        <div className="relative flex items-center justify-between sm:flex-col sm:justify-center sm:text-center gap-1.5">
          <div className="sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isMobileViewport && mobileStep === 2) {
                  setMobileStep(1);
                } else {
                  backToDifficultyHub();
                }
              }}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0a0f1c]/90 px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold text-slate-200 hover:border-amber-300/45 hover:text-[#FDE68A] transition cursor-pointer"
            >
              <ArrowLeft className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {isMobileViewport && mobileStep === 2 ? '返回選卡' : '難度'}
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 sm:gap-2 min-w-0">
            <h1 className="hidden sm:flex text-3xl font-black font-headline tracking-wider items-center justify-center gap-2 leading-tight">
              <span className="text-white">Wish</span>
              <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                Pack
              </span>
            </h1>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] sm:text-xs font-bold truncate ${difficultyBadge.cls}`}>
              {difficultyBadge.label}
              <span className="sm:hidden ml-1 opacity-85 tabular-nums">
                ({selectedCards.length}/{maxCardsForDiff})
              </span>
            </span>
          </div>

          <div className="sm:absolute sm:right-0 sm:top-1/2 sm:-translate-y-1/2 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setShowRulesModal(true)}
              className="rounded-full border border-amber-300/35 bg-[#0a0f1c]/90 p-1.5 sm:p-2 text-[#FDE68A] hover:bg-amber-400/15 cursor-pointer"
              title="玩法說明"
            >
              <Info className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Toast 提示（高於開卡儀式 z-[100] 與讀取遮罩 z-[130]，確保錯誤訊息永遠可見） */}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 z-[150] -translate-x-1/2 w-[90%] max-w-md pointer-events-none">
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl flex items-center gap-2 backdrop-blur-xl ${
              toastMsg.type === 'error'
                ? 'border-rose-400/40 bg-rose-950/90 text-rose-200'
                : 'border-emerald-400/40 bg-emerald-950/90 text-emerald-200'
            }`}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{toastMsg.text}</span>
          </div>
        </div>
      )}

      {/* 第一區：選擇組合（官方推薦 1~3 / 玩家熱門 1~3 / 今日隨機組合 / 自己來好了） */}
      <div ref={comboHubRef} className="scroll-mt-16">
        <WishComboSelector
          difficulty={difficulty}
          sportFilter={sportFilter}
          sportFilters={SPORT_FILTERS}
          onChangeSport={(sp) => {
            setSportFilter(sp);
            setShowFavoritesOnly(false);
            setCatalogPage(1);
          }}
          officialCombos={officialLazyPresets}
          popularCombos={playerPopularCombos}
          dailyRandomCombo={dailyRandomCombo}
          todayLabel={todayInfo.label}
          activeComboId={activeComboId}
          availableCount={comboCandidates.length}
          loading={loading}
          onSelectCombo={handleApplyOfficialPreset}
          onRerollDailyRandom={() => setDailyRandomNonce((n) => n + 1)}
          onSelectCustom={handleSelectCustomCombo}
        />
      </div>

      {/* 區塊平滑過渡分隔線 */}
      <div className="mx-auto max-w-7xl px-3 sm:px-4">
        <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-amber-300/35 to-transparent" />
      </div>

      {/* 主內容：桌面雙欄一屏緊湊工作台 / 手機兩步（點選上方組合後自動滑動至此） */}
      <div ref={workbenchRef} className="mx-auto max-w-7xl px-3 sm:px-4 pt-4 sm:pt-6 scroll-mt-14 sm:scroll-mt-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start lg:items-stretch">
          {/* 左欄：A 賞卡庫挑選區 */}
          <div className={`lg:col-span-7 flex flex-col justify-between gap-2 ${mobileStep === 2 ? 'hidden lg:flex' : 'flex'}`}>
            {/* STEP 1 步驟提示 + 快速返回選組合 */}
            <div className="flex items-center justify-between gap-2 mt-1 mb-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600 shrink-0" aria-hidden="true" />
                <div className="flex items-baseline gap-2 leading-snug min-w-0">
                  <span className="font-black text-white text-sm sm:text-base shrink-0">
                    {isBeginner
                      ? '挑選 B＋C 賞卡片'
                      : isAdvanced
                      ? '挑選 A＋B 賞卡片'
                      : '挑選 A 賞卡片'}
                  </span>
                  <span className="hidden lg:inline text-xs font-medium text-slate-400 tabular-nums truncate">
                    {isBeginner
                      ? '1～10 張 · 上限 NT$50,000'
                      : isAdvanced
                      ? '2～10 張混搭 · 上限 NT$300,000 · 單張最高 90%'
                      : '1～10 張 · 上限 NT$150,000'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={scrollToComboHub}
                className="shrink-0 inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.04] [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] px-2.5 py-1 text-[11px] font-bold text-slate-200 transition-colors cursor-pointer"
              >
                <ArrowUp className="h-3 w-3 text-[#FDE68A]" />
                <span>重選組合</span>
              </button>
            </div>

            {/* 手機版精簡組合工具列（僅在有選卡或已存組合時出現，未選卡時 0 佔位） */}
            {(selectedIds.length > 0 || savedPresets.length > 0) && (
            <div className="lg:hidden rounded-xl border border-white/[0.08] bg-[#0a0f1c]/90 px-2.5 py-1.5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowSavePresetInput((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300/30 bg-amber-400/10 px-2 py-0.5 text-[10.5px] font-semibold text-amber-200 cursor-pointer"
                    >
                      <Bookmark className="h-3 w-3" />
                      <span>儲存</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareCombo(selectedIds, calculation?.singlePrice ?? singlePrice)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium text-slate-200 cursor-pointer"
                    >
                      <Share2 className="h-3 w-3 text-cyan-300" />
                      <span>分享</span>
                    </button>
                  </>
                )}
                {savedPresets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPresetsDrawer((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                      showPresetsDrawer
                        ? 'border-amber-300/50 bg-amber-400/15 text-amber-200'
                        : 'border-white/10 bg-white/[0.04] text-slate-300'
                    }`}
                  >
                    <span>已存 ({savedPresets.length})</span>
                  </button>
                )}
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10.5px] font-medium text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>清除</span>
                  </button>
                )}
              </div>
              {showSavePresetInput && (
                <div className="flex items-center gap-1.5">
                  <input
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSavePreset();
                    }}
                    placeholder="輸入組合名稱..."
                    maxLength={24}
                    className="flex-1 min-w-0 rounded-lg border border-amber-300/40 bg-black/50 px-2.5 py-1 text-base sm:text-[11px] text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    className="shrink-0 rounded-lg bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2.5 py-1 text-[11px] font-bold text-[#120d02] cursor-pointer"
                  >
                    儲存
                  </button>
                </div>
              )}
              {showPresetsDrawer && savedPresets.length > 0 && (
                <div className="max-h-24 overflow-y-auto space-y-1 rounded-lg border border-white/[0.08] bg-black/40 p-1.5">
                  {savedPresets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-1.5 rounded bg-white/[0.03] px-2 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(p)}
                        className="flex-1 min-w-0 text-left truncate text-slate-100 cursor-pointer"
                      >
                        <span className="font-semibold">{p.name}</span>
                        <span className="ml-1 text-[10px] text-slate-400 tabular-nums">
                          ({p.cardIds.length}張)
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareCombo(p.cardIds, p.singlePrice, p.name, p.difficulty)}
                        className="p-0.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
                      >
                        <Share2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(p.id)}
                        className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {/* 簡易顯示已選卡片（預設收合僅顯示 1 張，點擊右側下拉按鈕展開全部名單） */}
              {selectedCards.length > 0 && (
                <div className="space-y-1">
                  {(mobileSelectedExpanded ? selectedCards : selectedCards.slice(0, 1)).map((c, idx) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1 text-[10.5px]"
                    >
                      <span className="truncate font-medium text-slate-100 flex-1 min-w-0">
                        {c.title}
                      </span>
                      <span className="shrink-0 font-bold text-amber-200 tabular-nums">
                        NT${c.value.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== c.id))}
                        className="shrink-0 p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="移除此卡"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      {idx === 0 && selectedCards.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setMobileSelectedExpanded((v) => !v)}
                          title={mobileSelectedExpanded ? '收合名單' : '展開全部已選卡片'}
                          className="shrink-0 inline-flex items-center gap-0.5 rounded bg-amber-400/15 border border-amber-300/35 px-1.5 py-0.5 text-[10px] font-bold text-[#FDE68A] cursor-pointer"
                        >
                          {!mobileSelectedExpanded && (
                            <span className="tabular-nums">+{selectedCards.length - 1}</span>
                          )}
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-200 ${
                              mobileSelectedExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-nowrap overflow-x-auto sm:flex-wrap gap-1.5 pb-0.5 w-full sm:w-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setShowFavoritesOnly(true);
                    setCatalogPage(1);
                  }}
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium transition cursor-pointer ${
                    showFavoritesOnly
                      ? 'bg-rose-500/25 border border-rose-400/60 text-rose-200 font-bold'
                      : 'border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <Heart className={`h-3 w-3 ${showFavoritesOnly ? 'fill-rose-400 text-rose-400' : 'text-rose-400'}`} />
                  <span>我的最愛</span>
                  {activeFavoriteCount > 0 && (
                    <span className="tabular-nums text-[10px] opacity-85">({activeFavoriteCount})</span>
                  )}
                </button>
                {SPORT_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      setShowFavoritesOnly(false);
                      setSportFilter(f.id);
                      setCatalogPage(1);
                    }}
                    className={`shrink-0 rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium transition cursor-pointer ${
                      !showFavoritesOnly && sportFilter === f.id
                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-bold'
                        : 'border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto flex-wrap">
                {isBeginner && (
                  <div className="inline-flex items-center rounded-lg border border-white/[0.1] bg-black/40 p-0.5 text-[11px] shrink-0">
                    {([
                      { id: 'all', label: '全部' },
                      { id: 'B', label: 'B 賞' },
                      { id: 'C', label: 'C 賞' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setBeginnerTierFilter(tab.id);
                          setCatalogPage(1);
                        }}
                        className={`rounded-md px-2 py-0.5 font-bold transition cursor-pointer ${
                          beginnerTierFilter === tab.id
                            ? tab.id === 'C'
                              ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/45'
                              : tab.id === 'B'
                              ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-300/45'
                              : 'bg-amber-400/25 text-[#FDE68A] border border-amber-300/45'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
                {isAdvanced && (
                  <div className="inline-flex items-center rounded-lg border border-white/[0.1] bg-black/40 p-0.5 text-[11px] shrink-0">
                    {([
                      { id: 'all', label: '全部' },
                      { id: 'A', label: 'A 賞' },
                      { id: 'B', label: 'B 賞' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setAdvancedTierFilter(tab.id);
                          setCatalogPage(1);
                        }}
                        className={`rounded-md px-2 py-0.5 font-bold transition cursor-pointer ${
                          advancedTierFilter === tab.id
                            ? tab.id === 'B'
                              ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-300/45'
                              : 'bg-amber-400/25 text-[#FDE68A] border border-amber-300/45'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPriceSort((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                    setCatalogPage(1);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-amber-200 hover:border-amber-300/45 hover:bg-white/[0.07] transition whitespace-nowrap shrink-0 cursor-pointer"
                  title="切換價格高低排序"
                >
                  <ArrowUpDown className="h-3 w-3 text-amber-300" />
                  <span>{priceSort === 'desc' ? '價格高 → 低' : '價格低 → 高'}</span>
                </button>

                <div className="relative flex-1 sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCatalogPage(1);
                    }}
                    placeholder="搜尋球員或卡片..."
                    className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-7 pr-2.5 py-1 text-base sm:text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/50"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02] py-20 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-amber-300 mb-2" />
                <span className="text-xs">讀取許願 {isBeginner ? 'B＋C 賞' : 'A 賞'}卡庫中...</span>
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] py-16 text-center text-sm text-slate-400">
                目前沒有符合條件的可選 {isBeginner ? 'B＋C 賞' : 'A 賞'}卡片，請稍後再來或調整篩選條件。
              </div>
            ) : (
              <>
              <div className="grid grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-1.5 sm:gap-2">
                {pagedCatalog.map((card) => {
                  const isSelected = selectedIds.includes(card.id);
                  const hasActiveReservation = isReservationActive(card.reservedUntil);
                  const isReservedByMe = Boolean(hasActiveReservation && card.reservedByMe);
                  const isReservedByOther = Boolean(hasActiveReservation && !card.reservedByMe);
                  const isLockedOut = isReservedByOther || Boolean(lockedSport && card.sport !== lockedSport);
                  const canRedeemNow = currentEnergy >= card.value;
                  const remainMin = hasActiveReservation && card.reservedUntil
                    ? Math.max(1, Math.ceil((new Date(card.reservedUntil).getTime() - Date.now()) / 60000))
                    : 0;
                  return (
                    <div
                      key={card.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => toggleCard(card, e.currentTarget)}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all duration-200 ${
                        isSelected
                          ? 'border-amber-300/75 bg-gradient-to-b from-amber-400/[0.14] via-[#101728] to-[#0a0f1c] shadow-[0_0_20px_rgba(251,191,36,0.16),inset_0_1px_0_rgba(253,230,138,0.35)] cursor-pointer'
                          : isLockedOut
                          ? 'border-white/[0.05] bg-white/[0.01] opacity-45 cursor-not-allowed'
                          : 'border-white/[0.08] bg-gradient-to-b from-white/[0.04] to-[#0a0f1c]/90 hover:border-amber-300/35 hover:bg-white/[0.05] hover:-translate-y-0.5 cursor-pointer'
                      }`}
                    >
                      {isSelected && (
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent z-10" />
                      )}
                      {isSelected && (
                        <div className="absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-b from-[#FEF3C7] to-amber-400 text-[#120d02] shadow-[0_2px_8px_rgba(245,158,11,0.45)]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => toggleFavorite(card.id, e)}
                        title={favoriteIds.includes(card.id) ? '移除我的最愛' : '加入我的最愛'}
                        className={`absolute ${
                          isSelected ? 'right-7' : 'right-1.5'
                        } top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border backdrop-blur-md transition-[opacity,color,border-color,background-color] duration-150 cursor-pointer ${
                          favoriteIds.includes(card.id)
                            ? 'border-rose-400/60 bg-rose-500/25 text-rose-400 opacity-100'
                            : 'border-white/15 bg-[#0a0f1c]/75 text-slate-300 lg:opacity-0 lg:group-hover:opacity-100 [@media(hover:hover)]:hover:text-rose-300 [@media(hover:hover)]:hover:border-rose-400/40'
                        }`}
                      >
                        <Heart
                          className={`h-2.5 w-2.5 ${favoriteIds.includes(card.id) ? 'fill-rose-400' : ''}`}
                        />
                      </button>
                      {isReservedByMe ? (
                        <div className="absolute left-1.5 top-1.5 z-10 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-1.5 py-0.5 text-[9.5px] font-black text-[#120d02] flex items-center gap-0.5 shadow">
                          <Lock className="h-2.5 w-2.5" />
                          <span>鎖定 {remainMin}分</span>
                        </div>
                      ) : isReservedByOther ? (
                        <div className="absolute left-1.5 top-1.5 z-10 rounded-full border border-rose-400/50 bg-[#0a0f1c]/85 backdrop-blur-md px-1.5 py-0.5 text-[9.5px] font-bold text-rose-300 flex items-center gap-0.5">
                          <Lock className="h-2.5 w-2.5" />
                          <span>鎖定中</span>
                        </div>
                      ) : canRedeemNow ? (
                        <button
                          type="button"
                          disabled={redeemingId === card.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRedeem(card);
                          }}
                          title="直接消耗 P+ 紅利點數免費兌換此卡"
                          className="absolute left-1.5 top-1.5 z-10 rounded-full border border-emerald-400/50 bg-[#0a0f1c]/85 hover:border-emerald-300 hover:bg-emerald-500/20 px-2 py-0.5 text-[9.5px] font-bold text-emerald-300 backdrop-blur-md shadow cursor-pointer transition disabled:opacity-60"
                        >
                          {redeemingId === card.id ? '兌換中...' : '可兌換'}
                        </button>
                      ) : null}

                      <div className="relative aspect-[3/4] w-full bg-gradient-to-b from-[#11192c] via-[#090e1a] to-[#060a14] p-1.5 flex items-center justify-center overflow-hidden shadow-[inset_0_0_16px_rgba(0,0,0,0.65)]">
                        {card.imageUrl ? (
                          <img
                            src={card.imageUrl}
                            alt={card.title}
                            className="h-full w-full object-contain transition duration-300 group-hover:scale-105 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]"
                            loading="lazy"
                          />
                        ) : (
                          <Sparkles className="h-7 w-7 text-amber-300/30" />
                        )}
                        {(isAdvanced || isBeginner) && (
                          <span
                            className={`pointer-events-none absolute bottom-1.5 left-1.5 z-10 rounded-md border px-1.5 py-[1px] text-[9px] font-black shadow backdrop-blur-md ${
                              card.rewardTier === 'C'
                                ? 'bg-[#0a0f1c]/85 border-emerald-400/50 text-emerald-300'
                                : card.rewardTier === 'B'
                                ? 'bg-[#0a0f1c]/85 border-cyan-300/50 text-cyan-200'
                                : 'bg-[#0a0f1c]/85 border-amber-300/55 text-[#FDE68A]'
                            }`}
                          >
                            {card.rewardTier === 'C' ? 'C賞' : card.rewardTier === 'B' ? 'B賞' : 'A賞'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomSide('front');
                            setZoomBackError(false);
                            setZoomCard(card);
                          }}
                          title="放大檢視卡片資訊"
                          className="absolute bottom-1.5 right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#0a0f1c]/80 text-slate-300 lg:opacity-0 lg:group-hover:opacity-100 [@media(hover:hover)]:hover:border-amber-300/60 [@media(hover:hover)]:hover:text-[#FDE68A] backdrop-blur-sm transition-[opacity,border-color,color] duration-150 cursor-pointer"
                        >
                          <ZoomIn className="h-2.5 w-2.5" />
                        </button>
                      </div>

                      <div className="flex flex-1 flex-col justify-between px-2 py-1.5 border-t border-white/[0.06] bg-black/25">
                        <div className="hidden sm:line-clamp-2 text-[10.5px] font-medium text-slate-200 leading-[1.3] min-h-[27px]" title={card.title}>
                          {card.title}
                        </div>
                        <div className="mt-1 flex items-center justify-center sm:justify-between gap-1">
                          <span className="text-[11px] font-black text-[#FDE68A] tabular-nums tracking-tight">
                            NT${card.value.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* A 賞分頁控制（每頁最多 6 張） */}
              {catalogTotalPages > 1 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0a0f1c]/75 px-3 py-1.5 text-xs text-slate-300 tabular-nums">
                  <span>
                    共 {filteredCatalog.length} 張・第 {safeCatalogPage} / {catalogTotalPages} 頁
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeCatalogPage <= 1}
                      onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-slate-200 hover:border-amber-300/45 hover:text-amber-200 disabled:opacity-35 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      上一頁
                    </button>
                    <button
                      type="button"
                      disabled={safeCatalogPage >= catalogTotalPages}
                      onClick={() => setCatalogPage((p) => Math.min(catalogTotalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-slate-200 hover:border-amber-300/45 hover:text-amber-200 disabled:opacity-35 cursor-pointer"
                    >
                      下一頁
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
              </>
            )}
          </div>

          {/* 右欄：專屬許願池試算與開抽面板（縮小卡包＋左右並排清單，一屏完封） */}
          <div className={`lg:col-span-5 flex flex-col mt-3 lg:mt-0 ${mobileStep === 1 ? 'hidden lg:flex' : 'flex'}`}>
            {/* 手機版 STEP 2 步驟提示（與 STEP 1 香檳金光條風格一致） */}
            <div className="lg:hidden flex items-center gap-2 mb-2.5">
              <span className="w-[3px] h-4 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600 shrink-0" aria-hidden="true" />
              <span className="font-black text-white text-sm">
                {isAdvanced ? '調整各卡機率配比（合計 100%）' : '調整單抽金額或目標機率'}
              </span>
            </div>
            <div className="relative h-full flex flex-col justify-between rounded-2xl border border-white/[0.1] bg-[#0a0f1c]/82 backdrop-blur-2xl p-4 sm:p-5 shadow-[0_24px_64px_rgba(0,0,0,0.8)] gap-3.5 overflow-hidden">
              {/* 頂部香檳金極細光線 */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/75 to-transparent" />
              <div className="pointer-events-none absolute -top-16 right-4 w-56 h-32 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.08)_0%,transparent_70%)]" />

              {/* 上半部：已選 A 賞清單／高級場機率配置 */}
              <div className={`${isAdvanced ? 'flex' : 'hidden lg:flex'} flex-col gap-3`}>
                {/* 進度條 + 儲存/分享組合 + 已選目標清單 */}
                <div ref={packTargetRef} className="flex-1 min-w-0 w-full flex flex-col gap-2">
                  <div>
                    <div className="flex items-center justify-between text-[11px] gap-1">
                      <span className="font-semibold text-white whitespace-nowrap">
                        {isBeginner
                          ? `專屬 B＋C 賞（${selectedCards.length}/${maxCardsForDiff}）`
                          : isAdvanced
                          ? `專屬決戰池（${selectedCards.length}/${WISH_PACK_CONFIG.MAX_CARDS}）`
                          : `專屬 A 賞（${selectedCards.length}/${WISH_PACK_CONFIG.MAX_CARDS}）`}
                      </span>
                      <span className="text-amber-200 font-semibold tabular-nums truncate">
                        NT${totalSelectedValue.toLocaleString()} / {maxTotalValueForDiff.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 transition-all"
                        style={{
                          width: `${Math.min(100, (totalSelectedValue / maxTotalValueForDiff) * 100)}%`,
                        }}
                      />
                    </div>

                    {/* 儲存組合 / 我的組合 / 分享按鈕列（統一低調曜石工具條，不搶主視線） */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowSavePresetInput((v) => !v)}
                        disabled={selectedIds.length === 0}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Bookmark className="h-3 w-3 text-[#FDE68A]" />
                        <span>儲存</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleShareCombo(
                            selectedIds,
                            calculation?.singlePrice ?? singlePrice
                          )
                        }
                        disabled={selectedIds.length === 0}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Share2 className="h-3 w-3 text-cyan-300" />
                        <span>分享</span>
                      </button>
                      {savedPresets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowPresetsDrawer((v) => !v)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            showPresetsDrawer
                              ? 'border-amber-300/50 bg-amber-400/15 text-[#FDE68A]'
                              : 'border-white/[0.08] bg-white/[0.03] text-slate-300 [@media(hover:hover)]:hover:text-white'
                          }`}
                        >
                          <span>已存 ({savedPresets.length})</span>
                        </button>
                      )}
                      {selectedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedIds([])}
                          title="一鍵清除已加入的卡片"
                          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-400 [@media(hover:hover)]:hover:bg-rose-500/10 [@media(hover:hover)]:hover:text-rose-300 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>清除</span>
                        </button>
                      )}
                    </div>

                    {/* 儲存組合名稱輸入框 */}
                    {showSavePresetInput && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <input
                          value={presetNameInput}
                          onChange={(e) => setPresetNameInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSavePreset();
                          }}
                          placeholder="輸入組合名稱（如：Kobe 衝刺包）"
                          maxLength={24}
                          className="flex-1 min-w-0 rounded-lg border border-amber-300/40 bg-black/50 px-2.5 py-1 text-base sm:text-[11px] text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSavePreset}
                          className="shrink-0 rounded-lg bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2.5 py-1 text-[11px] font-bold text-[#120d02] cursor-pointer"
                        >
                          儲存
                        </button>
                      </div>
                    )}

                    {/* 已存組合快選清單 */}
                    {showPresetsDrawer && savedPresets.length > 0 && (
                      <div className="mt-1.5 max-h-28 overflow-y-auto space-y-1 rounded-xl border border-white/[0.08] bg-black/40 p-1.5">
                        {savedPresets.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] px-2 py-1 text-[11px]"
                          >
                            <button
                              type="button"
                              onClick={() => handleApplyPreset(p)}
                              className="flex-1 min-w-0 text-left truncate text-slate-100 hover:text-amber-200 cursor-pointer"
                            >
                              <span className="font-semibold">{p.name}</span>
                              <span className="ml-1.5 text-[10px] text-slate-400 tabular-nums">
                                ({p.cardIds.length}張 · {p.singlePrice}鑽)
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShareCombo(p.cardIds, p.singlePrice, p.name, p.difficulty)}
                              title="分享此組合"
                              className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                            >
                              <Share2 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePreset(p.id)}
                              title="刪除組合"
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {selectedCards.length === 0 ? null : isAdvanced ? (
                    selectedCards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS ? (
                      <div className="rounded-xl border border-amber-300/30 bg-amber-400/[0.06] px-3 py-2.5 text-[11px] text-amber-200 leading-relaxed">
                        已選 1 張卡片，請再從左側挑選至少 <span className="font-black text-white">1 張卡片</span>（A＋B 賞皆可自由混搭），滿 2 張即可自訂每張卡機率（合計 100%）！
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
                          <span className="text-slate-300 font-semibold">
                            拖動滑桿或一鍵套用主卡勝率
                          </span>
                          <div className="flex items-center gap-1">
                            {[10, 50, 90].map((quickPct) => {
                              const primaryId = liveSelectedIds[0];
                              const othersCount = Math.max(1, selectedCards.length - 1);
                              const minPrimary = Math.max(
                                WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT,
                                100 - othersCount * WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
                              );
                              const maxPrimary = Math.min(
                                WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT,
                                100 - othersCount * WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT
                              );
                              const validQuick = quickPct >= minPrimary && quickPct <= maxPrimary;
                              if (!primaryId || !validQuick) return null;
                              const isCurrentQuick = (customProbs[primaryId] ?? 0) === quickPct;
                              return (
                                <button
                                  key={quickPct}
                                  type="button"
                                  onClick={() =>
                                    setCustomProbs((prev) =>
                                      rebalanceCustomProbs(liveSelectedIds, prev, primaryId, quickPct)
                                    )
                                  }
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-black font-mono tabular-nums transition-colors cursor-pointer ${
                                    isCurrentQuick
                                      ? 'border-amber-300 bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                                      : 'border-white/15 bg-white/[0.04] text-slate-200 hover:border-amber-300/50 hover:text-[#FDE68A]'
                                  }`}
                                  title={`將首張主卡設為 ${quickPct}%`}
                                >
                                  {quickPct}%
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => setCustomProbs(buildEvenCustomProbs(liveSelectedIds))}
                              className="rounded-md border border-amber-300/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-[#FDE68A] hover:bg-amber-400/20 cursor-pointer"
                            >
                              均分
                            </button>
                          </div>
                        </div>
                        <div className="max-h-[260px] space-y-1.5 overflow-y-auto pr-0.5">
                          {selectedCards.map((card) => {
                            const pct = customProbs[card.id] ?? 0;
                            const othersCount = Math.max(1, selectedCards.length - 1);
                            const minCardPct = Math.max(
                              WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT,
                              100 - othersCount * WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT
                            );
                            const maxCardPct = Math.min(
                              WISH_PACK_CONFIG.ADVANCED_MAX_SINGLE_PROB_PCT,
                              100 - othersCount * WISH_PACK_CONFIG.ADVANCED_MIN_SINGLE_PROB_PCT
                            );
                            return (
                              <div
                                key={card.id}
                                className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 space-y-2 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  {/* 卡片迷你實圖縮圖（直覺辨識是哪一張卡） */}
                                  <div className="relative h-10 w-8 shrink-0 rounded-md overflow-hidden border border-white/15 bg-[#060a14] flex items-center justify-center">
                                    {card.imageUrl ? (
                                      <img
                                        src={card.imageUrl}
                                        alt={card.title}
                                        className="h-full w-full object-contain"
                                      />
                                    ) : (
                                      <Sparkles className="h-3 w-3 text-amber-300/40" />
                                    )}
                                    <span
                                      className={`absolute bottom-0 inset-x-0 text-center text-[8px] font-black leading-tight ${
                                        card.rewardTier === 'B'
                                          ? 'bg-cyan-500/90 text-[#06131a]'
                                          : 'bg-amber-300/95 text-[#120d02]'
                                      }`}
                                    >
                                      {card.rewardTier === 'B' ? 'B' : 'A'}
                                    </span>
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate font-semibold text-slate-100 leading-tight" title={card.title}>
                                      {card.title}
                                    </div>
                                    <div className="text-[10.5px] font-mono text-slate-400 tabular-nums mt-0.5">
                                      NT${card.value.toLocaleString()}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={minCardPct}
                                      max={maxCardPct}
                                      value={customProbDrafts[card.id] !== undefined ? customProbDrafts[card.id] : String(pct)}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setCustomProbDrafts((prev) => ({ ...prev, [card.id]: raw }));
                                        const v = Number(raw);
                                        if (raw !== '' && Number.isFinite(v) && v >= minCardPct && v <= maxCardPct) {
                                          setCustomProbs((prev) =>
                                            rebalanceCustomProbs(liveSelectedIds, prev, card.id, v)
                                          );
                                        }
                                      }}
                                      onBlur={() => {
                                        const raw = customProbDrafts[card.id];
                                        if (raw !== undefined) {
                                          const v = Number(raw);
                                          if (raw !== '' && Number.isFinite(v)) {
                                            setCustomProbs((prev) =>
                                              rebalanceCustomProbs(liveSelectedIds, prev, card.id, v)
                                            );
                                          }
                                          setCustomProbDrafts((prev) => {
                                            const next = { ...prev };
                                            delete next[card.id];
                                            return next;
                                          });
                                        }
                                      }}
                                      className="w-12 rounded border border-amber-300/40 bg-black/50 px-1 py-0.5 text-right text-base sm:text-[11px] font-black text-[#FDE68A] tabular-nums outline-none focus:border-amber-300"
                                    />
                                    <span className="text-[10px] font-bold text-amber-200">%</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== card.id))}
                                    className="rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-rose-400 cursor-pointer"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                                <input
                                  type="range"
                                  min={minCardPct}
                                  max={maxCardPct}
                                  step={1}
                                  value={pct}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    setCustomProbs((prev) =>
                                      rebalanceCustomProbs(liveSelectedIds, prev, card.id, v)
                                    );
                                  }}
                                  className="w-full h-1.5 accent-amber-300 cursor-pointer"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="max-h-[296px] space-y-1.5 overflow-y-auto pr-0.5">
                      {calculation?.cards.map((item) => {
                        const matchedCard = selectedCards.find((c) => c.id === item.cardId);
                        return (
                          <div
                            key={item.cardId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05] px-2 py-1.5 text-[11px] transition-colors"
                          >
                            <div className="relative h-9 w-7 shrink-0 rounded-md overflow-hidden border border-white/15 bg-[#060a14] flex items-center justify-center">
                              {matchedCard?.imageUrl ? (
                                <img
                                  src={matchedCard.imageUrl}
                                  alt={item.title}
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <Sparkles className="h-3 w-3 text-amber-300/40" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                {isBeginner && matchedCard?.rewardTier && (
                                  <span
                                    className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-black ${
                                      matchedCard.rewardTier === 'C'
                                        ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/35'
                                        : 'bg-cyan-400/20 text-cyan-200 border border-cyan-300/35'
                                    }`}
                                  >
                                    {matchedCard.rewardTier}
                                  </span>
                                )}
                                <span className="truncate font-semibold text-slate-100">{item.title}</span>
                              </div>
                              <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                                NT${item.value.toLocaleString()}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-black text-[#FDE68A] tabular-nums">
                                {(item.probability * 100).toFixed(2)}%
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== item.cardId))}
                              className="rounded-md p-1 text-slate-500 hover:bg-white/10 hover:text-rose-400 transition cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* STEP 2：定價 / 定率模式切換（高級場改顯示單抽即時定價摘要） */}
              {calculation && (
                <>
                  {isAdvanced ? (
                    <div className="pt-0.5">
                      <div className="rounded-2xl border border-amber-300/35 bg-gradient-to-br from-amber-400/[0.11] via-[#101628]/80 to-[#080d18]/90 p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-200">高級場單抽定價（僅限單抽）</span>
                          <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300 tabular-nums">
                            合計 100%
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between gap-2 tabular-nums">
                          <div className="flex items-center gap-2">
                            <Gem className="h-5 w-5 text-cyan-300 shrink-0" />
                            <span className="font-numbers text-3xl font-black tracking-tight text-white">
                              {calculation.singlePrice.toLocaleString()}
                            </span>
                            <span className="text-xs sm:text-sm font-bold text-slate-300">鑽 / 抽</span>
                          </div>
                        </div>

                        {/* 單一視覺化 A / B 勝率佔比條（取代兩張重複的大方塊） */}
                        <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                          <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                            <span className="text-[#FDE68A]">
                              A 賞 {(calculation.probA * 100).toFixed(0)}%
                            </span>
                            <span className="text-cyan-200">
                              B 賞 {(calculation.probB * 100).toFixed(0)}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full overflow-hidden bg-white/[0.06] flex">
                            <div
                              className="h-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 transition-[width] duration-200 ease-out-expo"
                              style={{ width: `${Math.max(0, Math.min(100, calculation.probA * 100))}%` }}
                            />
                            <div
                              className="h-full bg-gradient-to-r from-cyan-400/80 to-sky-400/80 transition-[width] duration-200 ease-out-expo"
                              style={{ width: `${Math.max(0, Math.min(100, calculation.probB * 100))}%` }}
                            />
                          </div>
                        </div>

                        <div className="text-[10.5px] text-slate-400">
                          全池皆自選實卡（無 D 賞）· 累計消費升級會員（不另計 P+ 紅利）
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-0.5">
                      {/* 整合型定價 × 定率操控台（雙核心儀表＋滑桿＋快捷檔位合一，消除多層堆疊） */}
                      <div className="rounded-2xl border border-white/[0.09] bg-black/35 p-3 sm:p-3.5 space-y-3">
                        {/* 雙核心點擊切換儀表 */}
                        <div className="grid grid-cols-2 gap-2">
                          {/* 左卡：單抽價格 */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (mode !== 'price') {
                                if (calculation?.singlePrice) {
                                  const synced = snapToPriceStep(
                                    calculation.singlePrice,
                                    calculation.minPrice,
                                    calculation.maxPrice
                                  );
                                  setSinglePrice(synced);
                                  setSinglePriceInput(String(synced));
                                }
                                setMode('price');
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (mode !== 'price') {
                                  if (calculation?.singlePrice) {
                                    const synced = snapToPriceStep(
                                      calculation.singlePrice,
                                      calculation.minPrice,
                                      calculation.maxPrice
                                    );
                                    setSinglePrice(synced);
                                    setSinglePriceInput(String(synced));
                                  }
                                  setMode('price');
                                }
                              }
                            }}
                            className={`rounded-xl border p-2.5 sm:p-3 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer select-none ${
                              mode === 'price'
                                ? 'border-amber-300/65 bg-gradient-to-b from-amber-400/[0.14] to-amber-400/[0.03] shadow-[inset_0_1px_0_rgba(255,251,235,0.22)]'
                                : 'border-white/[0.07] bg-white/[0.025] [@media(hover:hover)]:hover:border-white/20 [@media(hover:hover)]:hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-slate-300">單抽價格</span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-black leading-none ${
                                  mode === 'price'
                                    ? 'bg-[#FDE68A] text-[#120d02]'
                                    : 'text-slate-400'
                                }`}
                              >
                                {mode === 'price' ? '調整中' : '切換'}
                              </span>
                            </div>

                            <div className="mt-2 flex items-center gap-1.5 tabular-nums">
                              {mode === 'price' ? (
                                <div className="flex items-center gap-1.5 w-full rounded-lg border border-amber-300/35 bg-black/50 px-2 py-1 focus-within:border-amber-300/80 transition-colors">
                                  <Gem className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={calculation.minPrice}
                                    max={calculation.maxPrice}
                                    step={WISH_PRICE_STEP}
                                    value={singlePriceInput}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      setSinglePriceInput(raw);
                                      const num = Number(raw);
                                      if (
                                        raw !== '' &&
                                        Number.isFinite(num) &&
                                        num >= calculation.minPrice &&
                                        num % WISH_PRICE_STEP === 0
                                      ) {
                                        setSinglePrice(Math.min(calculation.maxPrice, num));
                                      }
                                    }}
                                    onBlur={() => {
                                      const parsed = Number(singlePriceInput);
                                      const snapped = snapToPriceStep(
                                        Number.isFinite(parsed) && parsed > 0 ? parsed : calculation.minPrice,
                                        calculation.minPrice,
                                        calculation.maxPrice
                                      );
                                      setSinglePrice(snapped);
                                      setSinglePriceInput(String(snapped));
                                    }}
                                    aria-label="單抽金額"
                                    className="w-full min-w-0 bg-transparent font-numbers text-xl sm:text-2xl leading-none font-black tracking-tight text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                  <span className="shrink-0 text-[11px] font-bold text-slate-400">鑽</span>
                                </div>
                              ) : (
                                <div className="flex items-baseline gap-1.5 py-1">
                                  <Gem className="h-3.5 w-3.5 text-cyan-300 shrink-0 self-center" />
                                  <span className="font-numbers truncate text-xl sm:text-2xl leading-none font-black tracking-tight text-white">
                                    {calculation.singlePrice.toLocaleString()}
                                  </span>
                                  <span className="shrink-0 text-[11px] font-bold text-slate-400">鑽</span>
                                </div>
                              )}
                            </div>

                            <div className="mt-1 text-[10px] text-slate-400 tabular-nums">
                              每 {WISH_PRICE_STEP} 鑽一階
                            </div>
                          </div>

                          {/* 右卡：目標大獎機率 */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (mode !== 'prob') {
                                const rawCurrentPct = (isBeginner ? calculation?.probB || 0 : calculation?.probA || 0) * 100;
                                let syncedProb: number;
                                if (rawCurrentPct >= probRangeInfo.maxPct - 0.05) {
                                  syncedProb = probRangeInfo.maxPct;
                                } else if (rawCurrentPct <= probRangeInfo.minPct + 0.05) {
                                  syncedProb = probRangeInfo.minPct;
                                } else {
                                  syncedProb = Math.max(
                                    probRangeInfo.minPct,
                                    Math.min(probRangeInfo.maxPct, Math.round(rawCurrentPct))
                                  );
                                }
                                setTargetProbPct(syncedProb);
                                setTargetProbInput(String(syncedProb));
                                setMode('prob');
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (mode !== 'prob') {
                                  const rawCurrentPct = (isBeginner ? calculation?.probB || 0 : calculation?.probA || 0) * 100;
                                  let syncedProb: number;
                                  if (rawCurrentPct >= probRangeInfo.maxPct - 0.05) {
                                    syncedProb = probRangeInfo.maxPct;
                                  } else if (rawCurrentPct <= probRangeInfo.minPct + 0.05) {
                                    syncedProb = probRangeInfo.minPct;
                                  } else {
                                    syncedProb = Math.max(
                                      probRangeInfo.minPct,
                                      Math.min(probRangeInfo.maxPct, Math.round(rawCurrentPct))
                                    );
                                  }
                                  setTargetProbPct(syncedProb);
                                  setTargetProbInput(String(syncedProb));
                                  setMode('prob');
                                }
                              }
                            }}
                            className={`rounded-xl border p-2.5 sm:p-3 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer select-none ${
                              mode === 'prob'
                                ? 'border-amber-300/65 bg-gradient-to-b from-amber-400/[0.14] to-amber-400/[0.03] shadow-[inset_0_1px_0_rgba(255,251,235,0.22)]'
                                : 'border-white/[0.07] bg-white/[0.025] [@media(hover:hover)]:hover:border-white/20 [@media(hover:hover)]:hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-amber-200/90">
                                {isBeginner ? 'B＋C 賞機率' : 'A 賞機率'}
                              </span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-black leading-none ${
                                  mode === 'prob'
                                    ? 'bg-[#FDE68A] text-[#120d02]'
                                    : 'text-slate-400'
                                }`}
                              >
                                {mode === 'prob' ? '調整中' : '切換'}
                              </span>
                            </div>

                            <div className="mt-2 flex items-center gap-1 tabular-nums">
                              {mode === 'prob' ? (
                                <div className="flex items-center gap-1 w-full rounded-lg border border-amber-300/35 bg-black/50 px-2 py-1 focus-within:border-amber-300/80 transition-colors">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={probRangeInfo.minPct}
                                    max={probRangeInfo.maxPct}
                                    step={1}
                                    value={targetProbInput}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      setTargetProbInput(raw);
                                      const num = Number(raw);
                                      if (raw !== '' && Number.isFinite(num) && num > 0) {
                                        if (num >= probRangeInfo.maxPct) {
                                          setTargetProbPct(probRangeInfo.maxPct);
                                        } else if (num <= probRangeInfo.minPct) {
                                          setTargetProbPct(probRangeInfo.minPct);
                                        } else {
                                          setTargetProbPct(Math.round(num));
                                        }
                                      }
                                    }}
                                    onBlur={() => {
                                      const parsed = Number(targetProbInput);
                                      let snapped: number;
                                      if (!Number.isFinite(parsed) || parsed <= probRangeInfo.minPct) {
                                        snapped = probRangeInfo.minPct;
                                      } else if (parsed >= probRangeInfo.maxPct) {
                                        snapped = probRangeInfo.maxPct;
                                      } else {
                                        snapped = Math.max(
                                          probRangeInfo.minPct,
                                          Math.min(probRangeInfo.maxPct, Math.round(parsed))
                                        );
                                      }
                                      setTargetProbPct(snapped);
                                      setTargetProbInput(String(snapped));
                                    }}
                                    aria-label={isBeginner ? '目標 B＋C 賞機率' : '目標 A 賞機率'}
                                    className="w-full min-w-0 bg-transparent font-numbers text-xl sm:text-2xl leading-none font-black tracking-tight text-[#FDE68A] tabular-nums outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                  <span className="shrink-0 text-sm font-black text-[#FDE68A]">%</span>
                                </div>
                              ) : (
                                <div className="py-1">
                                  <span className="font-numbers truncate text-xl sm:text-2xl leading-none font-black tracking-tight text-[#FDE68A]">
                                    {((isBeginner ? calculation.probB : calculation.probA) * 100).toFixed(2)}%
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="mt-1 text-[10px] text-slate-400 tabular-nums truncate">
                              {mode === 'prob'
                                ? `實際 ${((isBeginner ? calculation.probB : calculation.probA) * 100).toFixed(2)}% · 上限 ${probRangeInfo.maxPct}%`
                                : `上限 ${probRangeInfo.maxPct}%`}
                            </div>
                          </div>
                        </div>

                        {/* 內嵌香檳金滑桿＋一鍵快選檔位 */}
                        {mode === 'price' ? (() => {
                          const snappedVal = snapToPriceStep(singlePrice, calculation.minPrice, calculation.maxPrice);
                          const span = Math.max(1, calculation.maxPrice - calculation.minPrice);
                          const fillPct = Math.max(0, Math.min(100, ((snappedVal - calculation.minPrice) / span) * 100));
                          const quickPriceStops = Array.from(
                            new Map(
                              [
                                { label: '最低', val: calculation.minPrice },
                                {
                                  label: '25%',
                                  val: snapToPriceStep(
                                    calculation.minPrice + span * 0.25,
                                    calculation.minPrice,
                                    calculation.maxPrice
                                  ),
                                },
                                {
                                  label: '50%',
                                  val: snapToPriceStep(
                                    calculation.minPrice + span * 0.5,
                                    calculation.minPrice,
                                    calculation.maxPrice
                                  ),
                                },
                                { label: '最高', val: calculation.maxPrice },
                              ].map((s) => [s.val, s])
                            ).values()
                          );
                          return (
                            <div className="space-y-2 pt-0.5">
                              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                <span className="text-slate-400 font-medium">滑動或輸入單抽鑽石</span>
                                <div className="flex items-center gap-1">
                                  {quickPriceStops.map((stop) => {
                                    const active = snappedVal === stop.val;
                                    return (
                                      <button
                                        key={stop.label}
                                        type="button"
                                        onClick={() => {
                                          setSinglePrice(stop.val);
                                          setSinglePriceInput(String(stop.val));
                                        }}
                                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold tabular-nums transition-colors cursor-pointer ${
                                          active
                                            ? 'border-amber-300 bg-[#FDE68A] text-[#120d02]'
                                            : 'border-white/[0.1] bg-white/[0.04] text-slate-300 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A]'
                                        }`}
                                      >
                                        {stop.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <input
                                type="range"
                                min={calculation.minPrice}
                                max={calculation.maxPrice}
                                step={WISH_PRICE_STEP}
                                value={snappedVal}
                                onChange={(e) => {
                                  const v = snapToPriceStep(
                                    Number(e.target.value),
                                    calculation.minPrice,
                                    calculation.maxPrice
                                  );
                                  setSinglePrice(v);
                                  setSinglePriceInput(String(v));
                                }}
                                style={{
                                  background: `linear-gradient(to right, #FDE68A 0%, #F59E0B ${fillPct}%, rgba(255,255,255,0.12) ${fillPct}%, rgba(255,255,255,0.12) 100%)`,
                                }}
                                className="h-2 w-full appearance-none rounded-full cursor-pointer accent-amber-300 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-gradient-to-b [&::-webkit-slider-thumb]:from-[#FFFBEB] [&::-webkit-slider-thumb]:to-amber-400 [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#120d02] [&::-webkit-slider-thumb]:shadow-[0_0_12px_rgba(253,230,138,0.65)]"
                              />
                              <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
                                <span>{calculation.minPrice.toLocaleString()} 鑽</span>
                                <span>{calculation.maxPrice.toLocaleString()} 鑽</span>
                              </div>
                            </div>
                          );
                        })() : (() => {
                          const maxTick = Math.max(1, probRangeInfo.ticks.length - 1);
                          const fillPct = Math.max(0, Math.min(100, (activeProbTickIndex / maxTick) * 100));
                          const midIdx = Math.floor(maxTick / 2);
                          const quickProbStops = Array.from(
                            new Map(
                              [
                                { label: '最低', idx: 0, val: probRangeInfo.ticks[0] ?? probRangeInfo.minPct },
                                { label: '中檔', idx: midIdx, val: probRangeInfo.ticks[midIdx] ?? probRangeInfo.minPct },
                                { label: '上限', idx: maxTick, val: probRangeInfo.ticks[maxTick] ?? probRangeInfo.maxPct },
                              ].map((s) => [s.val, s])
                            ).values()
                          );
                          return (
                            <div className="space-y-2 pt-0.5">
                              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                <span className="text-slate-400 font-medium">
                                  {isBeginner ? '滑動調整 B＋C 賞機率' : '滑動調整 A 賞機率'}
                                </span>
                                <div className="flex items-center gap-1">
                                  {quickProbStops.map((stop) => {
                                    const active = activeProbTickIndex === stop.idx;
                                    return (
                                      <button
                                        key={stop.label}
                                        type="button"
                                        onClick={() => {
                                          setTargetProbPct(stop.val);
                                          setTargetProbInput(String(stop.val));
                                        }}
                                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold tabular-nums transition-colors cursor-pointer ${
                                          active
                                            ? 'border-amber-300 bg-[#FDE68A] text-[#120d02]'
                                            : 'border-white/[0.1] bg-white/[0.04] text-slate-300 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A]'
                                        }`}
                                      >
                                        {stop.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={Math.max(0, probRangeInfo.ticks.length - 1)}
                                step={1}
                                disabled={probRangeInfo.ticks.length <= 1}
                                value={activeProbTickIndex}
                                onChange={(e) => {
                                  const idx = Number(e.target.value);
                                  const v = probRangeInfo.ticks[idx] ?? probRangeInfo.minPct;
                                  setTargetProbPct(v);
                                  setTargetProbInput(String(v));
                                }}
                                style={{
                                  background: `linear-gradient(to right, #FDE68A 0%, #F59E0B ${fillPct}%, rgba(255,255,255,0.12) ${fillPct}%, rgba(255,255,255,0.12) 100%)`,
                                }}
                                className="h-2 w-full appearance-none rounded-full cursor-pointer accent-amber-300 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-gradient-to-b [&::-webkit-slider-thumb]:from-[#FFFBEB] [&::-webkit-slider-thumb]:to-amber-400 [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#120d02] [&::-webkit-slider-thumb]:shadow-[0_0_12px_rgba(253,230,138,0.65)]"
                              />
                              <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
                                <span>{probRangeInfo.minPct}%</span>
                                <span>上限 {probRangeInfo.maxPct}%</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* 整合型全池賞別機率分佈條 ＋ 可點擊卡表列（取代三張分離暗框） */}
                      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 space-y-2.5">
                        {/* 視覺化全池佔比條 */}
                        <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/[0.06] flex">
                          {isBeginner ? (
                            <>
                              <div
                                className="h-full bg-gradient-to-r from-[#FDE68A] to-amber-400 transition-[width] duration-200 ease-out-expo"
                                style={{ width: `${Math.max(0, Math.min(100, calculation.probB * 100))}%` }}
                              />
                              <div
                                className="h-full bg-slate-500/70 transition-[width] duration-200 ease-out-expo"
                                style={{ width: `${Math.max(0, Math.min(100, calculation.probD * 100))}%` }}
                              />
                            </>
                          ) : (
                            <>
                              <div
                                className="h-full bg-gradient-to-r from-[#FDE68A] to-amber-400 transition-[width] duration-200 ease-out-expo"
                                style={{ width: `${Math.max(0, Math.min(100, calculation.probA * 100))}%` }}
                              />
                              <div
                                className="h-full bg-amber-500/75 transition-[width] duration-200 ease-out-expo"
                                style={{ width: `${Math.max(0, Math.min(100, calculation.probB * 100))}%` }}
                              />
                              <div
                                className="h-full bg-cyan-400/75 transition-[width] duration-200 ease-out-expo"
                                style={{ width: `${Math.max(0, Math.min(100, calculation.probC * 100))}%` }}
                              />
                              <div
                                className="h-full bg-slate-500/65 transition-[width] duration-200 ease-out-expo"
                                style={{ width: `${Math.max(0, Math.min(100, calculation.probD * 100))}%` }}
                              />
                            </>
                          )}
                        </div>

                        {/* 可點擊賞別卡表入口 */}
                        <div className={`grid ${isBeginner ? 'grid-cols-1' : 'grid-cols-3 divide-x divide-white/[0.07]'}`}>
                          {(isBeginner ? (['D'] as const) : (['B', 'C', 'D'] as const)).map((tierKey) => {
                            const tierCount = sportFilteredSharedPools.filter((s) => s.rewardTier === tierKey).length;
                            const probText =
                              tierKey === 'B'
                                ? `${(calculation.probB * 100).toFixed(2)}%`
                                : tierKey === 'C'
                                ? `${(calculation.probC * 100).toFixed(2)}%`
                                : `${(calculation.probD * 100).toFixed(2)}%`;
                            const dotCls =
                              tierKey === 'B'
                                ? 'bg-amber-400'
                                : tierKey === 'C'
                                ? 'bg-cyan-400'
                                : 'bg-slate-400';

                            if (isBeginner) {
                              return (
                                <button
                                  key={tierKey}
                                  type="button"
                                  onClick={() => setTierModalOpen(tierKey)}
                                  className="group flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                                >
                                  <span className="flex items-center gap-2 text-xs">
                                    <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                                    <span className="font-bold text-slate-200">D 賞實體保底</span>
                                    <span className="text-[11px] text-slate-400 tabular-nums">{tierCount} 張</span>
                                  </span>
                                  <span className="flex items-center gap-1.5 text-xs font-bold tabular-nums text-slate-200 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors">
                                    <span>{probText}</span>
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 [@media(hover:hover)]:group-hover:text-[#FDE68A]" />
                                  </span>
                                </button>
                              );
                            }

                            return (
                              <button
                                key={tierKey}
                                type="button"
                                onClick={() => setTierModalOpen(tierKey)}
                                className="group first:pl-0 last:pr-0 px-2.5 text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-1 text-[10.5px]">
                                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-300 [@media(hover:hover)]:group-hover:text-white">
                                    <span className={`w-1.5 h-1.5 rounded-full ${dotCls} shrink-0`} />
                                    <span>{tierKey} 賞</span>
                                  </span>
                                  <span className="text-[10px] text-slate-500 tabular-nums">{tierCount}張</span>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between gap-1">
                                  <span className="font-numbers text-xs sm:text-[13px] font-black text-white tabular-nums">
                                    {probText}
                                  </span>
                                  <span className="text-[10px] text-slate-400 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors">
                                    卡表›
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 3 主 CTA 按鈕（手機版與電腦版統一顯示） */}
                  <button
                    type="button"
                    disabled={drawing}
                    onClick={() => openPackCeremony(1)}
                    className="w-full rounded-xl bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 py-3.5 text-sm sm:text-base font-black text-[#120d02] shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_10px_28px_rgba(245,158,11,0.34)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.98] disabled:opacity-50 cursor-pointer transition-[transform,filter,box-shadow] duration-150 ease-out-expo tabular-nums"
                  >
                    {isAdvanced
                      ? `高級決戰・立即單抽（${calculation.singlePrice.toLocaleString()} 鑽）→`
                      : `確認卡包並開抽（${calculation.singlePrice.toLocaleString()} 鑽 / 抽）→`}
                  </button>

                  <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400 pt-0.5">
                    <ShieldCheck className="h-3 w-3 text-emerald-400" />
                    <span>每抽皆為獨立機率・接入 Provably Fair 公開雜湊驗證</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 手機版 Step 1 底部懸浮摘要列（高級場需選滿 2 張才可進入 STEP 2） */}
      {mobileStep === 1 && selectedCards.length > 0 && (
        <div className="fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] left-3 right-16 z-40 lg:hidden">
          <button
            onClick={() => {
              if (isAdvanced && selectedCards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) {
                showToast('error', '高級決戰場請至少挑選 2 張卡片（A＋B 賞皆可混搭）！');
                return;
              }
              setMobileStep(2);
            }}
            className="flex w-full items-center justify-between rounded-2xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2.5 text-[#120d02] shadow-[0_10px_30px_rgba(0,0,0,0.65)] transition cursor-pointer"
          >
            <div className="text-left">
              <div className="text-xs font-extrabold">
                {isBeginner
                  ? `已選 ${selectedCards.length} / ${maxCardsForDiff} 張 B＋C 賞`
                  : isAdvanced
                  ? `已選 ${selectedCards.length} / ${WISH_PACK_CONFIG.MAX_CARDS} 張 A＋B 賞`
                  : `已選 ${selectedCards.length} / ${WISH_PACK_CONFIG.MAX_CARDS} 張 A 賞`}
              </div>
              <div className="text-[11px] font-semibold tabular-nums opacity-85">
                總值 NT${totalSelectedValue.toLocaleString()}
              </div>
            </div>
            <div className="inline-flex items-center gap-1 text-xs font-black">
              {isAdvanced && selectedCards.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS
                ? '再選 1 張繼續'
                : 'STEP 2 設定抽卡'}
              <ChevronRight className="h-4 w-4" />
            </div>
          </button>
        </div>
      )}

      {/* A 賞卡片縮小飛入專屬卡包動畫層 */}
      {flyingCard && (
        <div
          className="fixed z-50 pointer-events-none rounded-2xl border-2 border-amber-300 bg-[#0a0f1c]/95 shadow-[0_0_32px_rgba(251,191,36,0.55)] overflow-hidden flex items-center justify-center p-2"
          style={{
            left: flyingCard.fromX,
            top: flyingCard.fromY,
            width: flyingCard.fromW,
            height: flyingCard.fromH,
            transform: flyingCard.active
              ? `translate3d(${flyingCard.toX - flyingCard.fromX}px, ${flyingCard.toY - flyingCard.fromY}px, 0) scale(0.22) rotate(10deg)`
              : 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
            opacity: flyingCard.active ? 0.15 : 1,
            transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 520ms ease-in',
            willChange: 'transform, opacity',
          }}
        >
          {flyingCard.imageUrl ? (
            <img src={flyingCard.imageUrl} alt={flyingCard.title} className="h-full w-full object-contain" />
          ) : (
            <Sparkles className="h-10 w-10 text-amber-300" />
          )}
        </div>
      )}

      {/* 五階段專屬開卡儀式彈窗（開啟時才動態載入） */}
      {openingModalOpen && (
        <WishPackOpeningModal
          open={openingModalOpen}
          onClose={() => {
            setOpeningModalOpen(false);
            if (pendingRemoveIdsRef.current.length > 0) {
              const toRemove = new Set(pendingRemoveIdsRef.current);
              pendingRemoveIdsRef.current = [];
              setSelectedIds((prev) => prev.filter((id) => !toRemove.has(id)));
            }
            loadCatalog();
          }}
          sport={lockedSport || sportFilter}
          topCard={topSelectedCard}
          selectedCount={selectedCards.length}
          singlePrice={calculation?.singlePrice ?? singlePrice}
          probAPct={
            calculation
              ? isAdvanced
                ? 100
                : (isBeginner ? calculation.probB : calculation.probA) * 100
              : 0
          }
          tierLabel={isAdvanced ? '決戰' : isBeginner ? 'B＋C 賞' : 'A 賞'}
          singleDrawOnly={isAdvanced}
          energyPerMiss={calculation?.energyPerMiss}
          energyRatePct={Math.round((rtpConfig.energyRate ?? DEFAULT_WISH_PACK_RTP.energyRate) * 100)}
          selectedCardProbs={calculation?.cards || []}
          selectedCards={selectedCards}
          initialDrawCount={isAdvanced ? 1 : openingInitialCount}
          userPoints={userPoints}
          userBonusPoints={userBonusPoints}
          onExecuteDraw={executeWishDraw}
          onGoTopUp={(shortfall) => {
            setOpeningModalOpen(false);
            if (pendingRemoveIdsRef.current.length > 0) {
              const toRemove = new Set(pendingRemoveIdsRef.current);
              pendingRemoveIdsRef.current = [];
              setSelectedIds((prev) => prev.filter((id) => !toRemove.has(id)));
            }
            setTopUpShortfall(Math.max(0, Math.ceil(Number(shortfall || 0))));
            setTopUpOpen(true);
          }}
        />
      )}

      {/* 餘額不足直達儲值視窗（開啟時才動態載入） */}
      {topUpOpen && (
        <PurchasePointsDialog
          open={topUpOpen}
          requiredShortfall={topUpShortfall}
          onOpenChange={(open) => {
            setTopUpOpen(open);
            if (!open) {
              setTopUpShortfall(0);
              loadCatalog();
            }
          }}
        />
      )}

      {/* B / C / D 賞卡片一覽彈窗（點擊機率框才顯示） */}
      {tierModalOpen && (() => {
        const tierCards = sportFilteredSharedPools
          .filter((s) => s.rewardTier === tierModalOpen)
          .sort((a, b) => (tierModalSort === 'desc' ? b.value - a.value : a.value - b.value));
        const sumInv = tierCards.reduce((acc, s) => acc + (s.value > 0 ? 1 / Math.max(1, s.value) : 0), 0);
        const dPhysProb = calculation
          ? computeDPhysicalCardProb(
              calculation.singlePrice,
              calculation.probD,
              sharedAvg.avgDValue,
              isAdvanced ? WISH_PACK_CONFIG.ADVANCED_LAMBDA_D : rtpConfig.lambdaD,
              rtpConfig.enableRandomFillerCards !== false
            )
          : 0;
        const tierProbTotal = calculation
          ? tierModalOpen === 'B'
            ? calculation.probB
            : tierModalOpen === 'C'
            ? calculation.probC
            : calculation.probD * dPhysProb
          : 0;

        return (
          <div
            onClick={() => setTierModalOpen(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-amber-300/35 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
                <div>
                  <h3 className="text-base font-black text-[#FDE68A] flex items-center gap-2">
                    <span>
                      {activeSharedSport
                        ? `${SPORT_FILTERS.find((f) => f.id === activeSharedSport)?.label || ''} `
                        : ''}
                      {tierModalOpen} 賞卡片一覽（共 {tierCards.length} 張）
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    採單卡價值反比權重計算，越稀有高價機率越低、越親民機率越高
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTierModalSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] hover:bg-amber-400/20 cursor-pointer"
                    >
                      <ArrowUpDown className="h-3 w-3" />
                      <span>{tierModalSort === 'desc' ? '價格高 → 低' : '價格低 → 高'}</span>
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTierModalOpen(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5">
                {tierCards.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    此賞別目前尚無實體卡片（抽中時將自動以等值鑽石／保底小卡發放）
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {tierCards.map((item) => {
                      const inv = item.value > 0 ? 1 / Math.max(1, item.value) : 0;
                      const cardProbPct =
                        calculation && sumInv > 0 && inv > 0
                          ? `${(tierProbTotal * (inv / sumInv) * 100).toFixed(2)}%`
                          : '待選A賞';
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]"
                        >
                          <div className="aspect-[3/4] w-full bg-black/45 p-2 flex items-center justify-center overflow-hidden">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                className="h-full w-full object-contain"
                                loading="lazy"
                              />
                            ) : (
                              <Sparkles className="h-6 w-6 text-amber-300/30" />
                            )}
                          </div>
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                            <div className="line-clamp-2 text-[11px] font-medium text-slate-100 leading-snug">
                              {item.title}
                            </div>
                            <div className="flex items-center justify-between text-[11px] tabular-nums">
                              <span className="font-bold text-amber-200">NT${item.value.toLocaleString()}</span>
                              <span className="font-bold text-cyan-300">{cardProbPct}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 許願自組卡包 5 步驟遊玩 SOP 教學彈窗 */}
      {showRulesModal && (
        <div
          onClick={() => setShowRulesModal(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border border-amber-300/35 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-300" />
                <h3 className="text-sm sm:text-base font-black text-[#FDE68A]">
                  許願自組卡包・遊玩教學 SOP
                </h3>
              </div>
              <button
                onClick={() => setShowRulesModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs text-slate-300 leading-relaxed">
              <div className="rounded-xl border border-amber-300/30 bg-amber-400/[0.06] p-3.5 space-y-1.5">
                <div className="font-black text-[#FDE68A]">STEP 1｜選擇您的許願難度（三大戰場）</div>
                <ul className="space-y-1 text-[11.5px] text-slate-200 list-disc pl-4">
                  <li>
                    <span className="font-bold text-cyan-200">初級・小資場</span>：無 A 賞，自由搭配 <span className="font-bold text-white">1～10 張同運動 B＋C 賞</span>（總值上限 NT$50,000）＋ 實體 D 賞保底，最高機率達 <span className="font-bold text-amber-200">50%</span>。
                  </li>
                  <li>
                    <span className="font-bold text-[#FDE68A]">中級・經典場</span>：自選 <span className="font-bold text-white">1～10 張同運動 A 賞</span>（總值上限 NT$150,000）＋ B / C / D 全賞，最高機率 <span className="font-bold text-amber-200">25%</span>。
                  </li>
                  <li>
                    <span className="font-bold text-rose-300">高級・決戰場</span>：同運動 <span className="font-bold text-white">A＋B 賞自由混搭（2～10 張，總值上限 NT$300,000）</span>，無 D 賞、<span className="font-bold text-rose-200">全池僅開自選實卡</span>！每張卡自由調整機率（1%～90%、合計 100%），僅限單抽（本場採超高返獎率，不另發 P+ 紅利，仍累計消費升級會員）！
                  </li>
                </ul>
                <p className="text-[11px] text-slate-400 pt-0.5">
                  ※ 同一卡包限選單一運動分類，副獎池也會自動對應同一運動，絕不混搭。
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-1">
                <div className="font-black text-amber-200">STEP 2｜自由調整「單抽金額」或「目標機率」</div>
                <p>支援滑桿拖動或直接輸入數字，單抽金額越高、大獎命中率同步提升。所有賞別與單卡機率皆 100% 公開透明，點擊 B / C / D 賞即可檢視完整卡表。</p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-1">
                <div className="font-black text-amber-200">STEP 3｜點擊開卡・連抽專屬折扣＋全方位咪牌</div>
                <p>
                  支援 <span className="font-bold text-white">1 抽</span>、<span className="font-bold text-[#FDE68A]">3 連抽（97 折）</span>、<span className="font-bold text-[#FDE68A]">10 連抽（95 折）</span>，全程採用 SHA-256 公開公平驗證。撕開專屬金屬卡包後可全方向滑動咪牌，連抽自動累計戰利品總結。
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-1">
                <div className="font-black text-amber-200">STEP 4｜會員等級 P+ 紅利回饋與卡片兌換</div>
                <p>每次鑽石消費皆會累積升級會員等級，並依等級獲得對應比例的「P+ 紅利點數回饋」（可於頂部資產概覽查看目前等級回饋 % 數）。P+ 紅利全站通用，達標即可直接點擊卡片左上角綠色「可兌換」按鈕免費帶走！</p>
              </div>

              <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.07] p-3.5 space-y-1">
                <div className="font-black text-emerald-300">STEP 5｜會員專屬「🔒 卡片鎖定保護 5 分鐘」＆即時回收</div>
                <p>
                  鎖定期間他人無法抽走該張卡片（每人同時限鎖 1 張，冷卻 30 分鐘）。每日免費保護次數依會員等級贈送：<span className="font-bold text-white">資深 1 次・卡牌大師 2 次・殿堂 3 次・傳奇 4 次・P+卡神 5 次</span>；新手／進階或免費額度用完時，可花費 <span className="font-bold text-amber-200">100 鑽石</span> 啟動 5 分鐘保護！抽中卡片皆入收藏庫，可隨時申請出貨或依檯面價 90% 站內快速轉點回收。
                </p>
              </div>
            </div>

            <div className="border-t border-white/[0.08] p-3.5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-6 py-2 text-xs font-black text-[#120d02] cursor-pointer"
              >
                我知道了，開始組包！
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 能量兌換確認彈窗（取代瀏覽器原生 confirm，強化扣除能量明細） */}
      {redeemConfirmCard && (() => {
        const afterEnergy = Math.max(
          0,
          Math.round((currentEnergy - redeemConfirmCard.value) * 100) / 100
        );
        const isSubmitting = redeemingId === redeemConfirmCard.id;
        return (
          <div
            onClick={() => !isSubmitting && setRedeemConfirmCard(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md overflow-hidden rounded-2xl border border-amber-300/45 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#060912] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.92)] space-y-4"
            >
              <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent pointer-events-none" />

              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Zap className="h-4 w-4 text-amber-300" />
                  <span>確認消耗 P+ 紅利兌換</span>
                </div>
                {!isSubmitting && (
                  <button
                    type="button"
                    onClick={() => setRedeemConfirmCard(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* 目標卡片預覽 */}
              <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                <div className="h-16 w-12 shrink-0 rounded-lg bg-black/40 p-1 flex items-center justify-center overflow-hidden">
                  {redeemConfirmCard.imageUrl ? (
                    <img
                      src={redeemConfirmCard.imageUrl}
                      alt={redeemConfirmCard.title}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Sparkles className="h-5 w-5 text-amber-300/40" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white line-clamp-2 leading-snug">
                    {redeemConfirmCard.title}
                  </div>
                  <div className="mt-1 text-[11px] text-amber-200 font-semibold tabular-nums">
                    卡片價值 NT${redeemConfirmCard.value.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* P+ 紅利扣除算式明細 */}
              <div className="rounded-xl border border-rose-400/25 bg-black/45 p-4 space-y-2 text-xs tabular-nums">
                <div className="flex items-center justify-between text-slate-300">
                  <span>目前持有 P+ 紅利</span>
                  <span className="font-bold text-amber-200">
                    {currentEnergy.toLocaleString()} P+
                  </span>
                </div>
                <div className="flex items-center justify-between text-rose-400">
                  <span>本次兌換扣除 P+</span>
                  <span className="text-sm font-black">
                    - {redeemConfirmCard.value.toLocaleString()} P+
                  </span>
                </div>
                <div className="border-t border-white/[0.1] pt-2 flex items-center justify-between">
                  <span className="font-semibold text-slate-200">兌換後剩餘 P+</span>
                  <span className="text-base font-black text-white">
                    {afterEnergy.toLocaleString()} P+
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                確認兌換後將立即扣除 P+ 紅利點數，卡片直接入庫且無法退還點數。
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setRedeemConfirmCard(null)}
                  className="rounded-xl border border-white/15 bg-white/[0.04] py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer"
                >
                  再想想
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => executeRedeem(redeemConfirmCard)}
                  className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] shadow-[0_6px_20px_rgba(251,191,36,0.3)] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? '兌換處理中...' : '確認扣除並兌換'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 卡片放大檢視彈窗 */}
      {zoomCard && (
        <div
          onClick={() => setZoomCard(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-amber-300/40 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.9)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white leading-snug">{zoomCard.title}</h3>
                <div className="mt-1 flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-bold text-[#FDE68A]">
                    NT${zoomCard.value.toLocaleString()}
                  </span>
                  <span className="text-slate-400">· 庫存 {zoomCard.stock}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setZoomCard(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              onClick={() => {
                if (!zoomCard.backImageUrl) return;
                setZoomSide((s) => (s === 'front' ? 'back' : 'front'));
              }}
              className={`relative aspect-[3/4] max-h-[52vh] mx-auto w-full rounded-xl border border-white/[0.08] bg-black/40 p-3 flex items-center justify-center overflow-hidden ${
                zoomCard.backImageUrl ? 'cursor-pointer group' : ''
              }`}
              title={zoomCard.backImageUrl ? '點擊翻面檢視' : undefined}
            >
              {zoomSide === 'back' && zoomBackError ? (
                <div className="flex flex-col items-center justify-center gap-2 text-center px-4">
                  <Sparkles className="h-8 w-8 text-amber-300/40" />
                  <div className="text-xs font-semibold text-slate-300">此卡尚未上傳背面圖片</div>
                  <div className="text-[11px] text-slate-500">點擊畫面或按鈕翻回正面</div>
                </div>
              ) : (zoomSide === 'back' && zoomCard.backImageUrl ? zoomCard.backImageUrl : zoomCard.imageUrl) ? (
                <img
                  key={`${zoomCard.id}-${zoomSide}`}
                  src={zoomSide === 'back' && zoomCard.backImageUrl ? zoomCard.backImageUrl : zoomCard.imageUrl}
                  alt={zoomCard.title}
                  onError={() => {
                    if (zoomSide === 'back') setZoomBackError(true);
                  }}
                  className="h-full w-full object-contain transition-transform duration-300"
                />
              ) : (
                <Sparkles className="h-10 w-10 text-amber-300/30" />
              )}
              {zoomCard.backImageUrl && (
                <>
                  <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full border border-white/15 bg-black/70 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 backdrop-blur-sm">
                    {zoomSide === 'front' ? '正面' : '背面'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setZoomSide((s) => (s === 'front' ? 'back' : 'front'));
                    }}
                    className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-black/80 px-3 py-1.5 text-[11px] font-bold text-[#FDE68A] hover:bg-amber-400/20 shadow-lg backdrop-blur-sm cursor-pointer transition"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>{zoomSide === 'front' ? '翻至背面' : '翻回正面'}</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={(e) => toggleFavorite(zoomCard.id, e)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                  favoriteIds.includes(zoomCard.id)
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                    : 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${favoriteIds.includes(zoomCard.id) ? 'fill-rose-400 text-rose-400' : ''}`}
                />
                <span>{favoriteIds.includes(zoomCard.id) ? '已收藏' : '最愛'}</span>
              </button>
              {!isReservationActive(zoomCard.reservedUntil) && (
                <button
                  type="button"
                  disabled={reservingId === zoomCard.id}
                  onClick={(e) => handleReserveCard(zoomCard, e)}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300/45 bg-amber-400/15 px-3 py-2.5 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/25 transition cursor-pointer disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {reservingId === zoomCard.id
                      ? '鎖定中...'
                      : (userLockQuota?.freeRemainingToday ?? 0) > 0
                      ? `免費鎖定 (${userLockQuota?.freeRemainingToday})`
                      : '100鑽鎖定'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  toggleCard(zoomCard);
                  setZoomCard(null);
                }}
                className="flex-1 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-extrabold text-[#120d02] hover:brightness-105 cursor-pointer"
              >
                {selectedIds.includes(zoomCard.id)
                  ? `移出專屬 ${isBeginner ? 'B＋C 賞' : isAdvanced ? '決戰池' : 'A 賞'}`
                  : `加入專屬 ${isBeginner ? 'B＋C 賞' : isAdvanced ? '決戰池' : 'A 賞'}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WishPackPage() {
  return (
    <Suspense fallback={<div className="min-h-[calc(100dvh-160px)]" />}>
      <WishPackPageContent />
    </Suspense>
  );
}
