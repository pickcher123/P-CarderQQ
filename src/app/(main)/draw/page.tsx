'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { SafeImage } from '@/components/safe-image';
import { Button } from '@/components/ui/button';
import { Gem, Package, Disc3, Sparkles, ChevronRight, Settings, Search, X, Heart, BellRing, ArrowUpDown, Eye, Gift, LayoutGrid, ArrowLeft, Crown, Flame, HelpCircle } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection, useFirestore, useMemoFirebase, useDoc, useUser } from "@/firebase";
import { collection, query, orderBy, doc, where } from "firebase/firestore";
import { getSafeRemaining, getSafeTotal, isPoolPubliclyVisible, isPoolUpcoming, toEpochSec } from "@/lib/draw-utils";
import { syncLocalPromoClaimsToFirestore } from "@/lib/promo-draw-service";
import { usePoolCardsMap } from "@/lib/pool-cards-cache";
import { useFavoritePools } from "@/hooks/use-favorite-pools";
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { DrawRevolvingStage } from '@/components/draw/draw-revolving-stage';
import { GodPackIntroGate } from '@/components/draw/GodPackIntroGate';
import { DrawModeSwitcher } from '@/components/draw/DrawModeSwitcher';
import { SportCategoryIcon, resolveSportCategoryKey, type SportCategoryKey } from '@/components/icons';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { HallOfFameMarquee } from '@/components/hall-of-fame-marquee';

const PoolCard = dynamic(() => import('@/components/pool-card').then((m) => m.PoolCard), {
  ssr: false,
});

interface DrawCategory {
    id: string;
    name: string;
    imageUrl: string;
    order?: number;
    linkUrl?: string;
    isActive?: boolean;
}

interface CardPool {
    id: string;
    name: string;
    description: string;
    price?: number;
    price3Draws?: number;
    totalPacks?: number;
    remainingPacks?: number;
    hasProtection?: boolean;
    isFeatured?: boolean;
    isActive?: boolean;
    currency?: 'diamond' | 'p-point' | 'both';
    cardRarities?: { [cardId: string]: any };
    cards?: { cardId: string; quantity: number }[];
    pointPrizes?: any[];
    lastPrizeCardId?: string;
    imageUrl?: string;
    startsAt?: { seconds: number; nanoseconds: number; };
    expiresAt?: { seconds: number; nanoseconds: number; };
    lockedBy?: string;
    lockedAt?: { seconds: number; nanoseconds: number; };
    categoryId?: string;
}

interface CategoryWithCount extends DrawCategory {
    poolCount?: number;
}

// 模組級記憶體快取：切換分頁回到抽卡頁時 0ms 秒開主題卡池與全部卡池，不再閃爍或等待
let cachedDrawCategories: CategoryWithCount[] = [];
let cachedCardPools: CardPool[] = [];
const GODPACK_INTRO_DISMISSED_KEY = 'pcarder_godpack_intro_dismissed_v1';

export default function DrawPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { data: userProfile } = useDoc<any>(useMemoFirebase(() => (user?.uid ? doc(firestore, 'users', user.uid) : null), [user?.uid, firestore]));

  const { systemConfig } = useSystemConfig();
  const { isFeatureEnabled } = useFeatureFlags(systemConfig);
  const isWishPackEnabled = isFeatureEnabled('isWishPackEnabled');

  const [sortOption, setSortOption] = useState<'default' | 'latest' | 'oldest' | 'remaining-asc' | 'price-high' | 'price-low'>('default');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [viewMode, setViewMode] = useState<'stage' | 'grid'>('stage');
  const [focusedPoolId, setFocusedPoolId] = useState<string | null>(null);
  const [showGodPackArea, setShowGodPackArea] = useState<boolean>(true);
  // 新手教學導覽閘門（checking = 讀取本地略過設定，show = 顯示圖像導覽，dismissed = 進入一番賞卡池）
  const [introGate, setIntroGate] = useState<'checking' | 'show' | 'dismissed'>('checking');

  const handleContinueFromIntro = useCallback((dontShowAgain: boolean) => {
    if (dontShowAgain && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(GODPACK_INTRO_DISMISSED_KEY, '1');
      } catch {
        // ignore storage quota errors
      }
    }
    setIntroGate('dismissed');
  }, []);

  // 位於雙模式入口 Hub（尚未點進 God Pack）時，暫停訂閱 God Pack 的 Firestore 查詢，減少首屏流量與讀取費用
  const shouldLoadGodPack = !isWishPackEnabled || showGodPackArea;

  const categoriesQuery = useMemoFirebase(() => {
    if (!firestore || !shouldLoadGodPack) return null;
    return query(collection(firestore, 'drawCategories'), orderBy('order', 'asc'));
  }, [firestore, shouldLoadGodPack]);

  const { data: categories, isLoading: isLoadingCategories } = useCollection<DrawCategory>(categoriesQuery);
  const { data: liveCardPools, isLoading: isLoadingPools } = useCollection<CardPool>(
    useMemoFirebase(
      () => (firestore && shouldLoadGodPack ? query(collection(firestore, 'cardPools'), where('isActive', '==', true)) : null),
      [firestore, shouldLoadGodPack]
    )
  );

  // 頁面層級統一同步一次免費券，避免每張 PoolCard 各自重複呼叫
  useEffect(() => {
    if (firestore && user?.uid && shouldLoadGodPack) {
      syncLocalPromoClaimsToFirestore(firestore, user.uid).catch(() => {});
    }
  }, [firestore, user?.uid, shouldLoadGodPack]);

  const cardPools = useMemo(() => {
    if (liveCardPools && liveCardPools.length > 0) {
      cachedCardPools = liveCardPools;
      return liveCardPools;
    }
    return liveCardPools ?? (cachedCardPools.length > 0 ? cachedCardPools : null);
  }, [liveCardPools]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const pid = params.get('poolId');
      const mode = params.get('mode');
      if (pid) {
        setFocusedPoolId(pid);
        setShowGodPackArea(true);
        setIntroGate('dismissed');
      } else {
        setShowGodPackArea(true);
        setFocusedPoolId(null);
        try {
          const dismissed = window.localStorage.getItem(GODPACK_INTRO_DISMISSED_KEY) === '1';
          setIntroGate(dismissed ? 'dismissed' : 'show');
        } catch {
          setIntroGate('show');
        }
      }
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const enterGodPack = () => {
    setShowGodPackArea(true);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'god-pack');
      window.history.pushState(null, '', url.toString());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const backToHub = () => {
    setShowGodPackArea(false);
    setFocusedPoolId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      url.searchParams.delete('poolId');
      window.history.pushState(null, '', url.toString());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const focusedCardRef = useRef<HTMLDivElement | null>(null);

  // 從旋轉門點進單一卡池時，電腦版對齊展櫃頂端、手機版直接對齊卡池卡片頂端最剛好的滿版視角
  useEffect(() => {
    if (!focusedPoolId || typeof window === 'undefined') return;
    const isDesktop = window.innerWidth >= 1024;
    const timer = window.setTimeout(() => {
      const el = isDesktop ? showcaseRef.current : (focusedCardRef.current || showcaseRef.current);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const offset = isDesktop ? 72 : 56;
      const targetTop = Math.max(0, window.scrollY + rect.top - offset);
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [focusedPoolId]);

  const allPools = useMemo(() => {
    if (!cardPools || cardPools.length === 0) return [];
    const now = Math.floor(Date.now() / 1000);
    const pools = cardPools.filter(p => isPoolPubliclyVisible(p, now));
    const isUpcoming = (p: CardPool): boolean => isPoolUpcoming(p, now);

    const getFeaturedEpoch = (p: any): number =>
      toEpochSec(p?.featuredAt) || toEpochSec(p?.createdAt);

    return pools.sort((a, b) => {
        if (sortOption === 'default') {
            // 精選永遠置頂最前面，再依精選時間由新到舊排序（最新標記精選排第 1）
            const aFeatured = Boolean(a.isFeatured) ? 1 : 0;
            const bFeatured = Boolean(b.isFeatured) ? 1 : 0;
            if (aFeatured !== bFeatured) return bFeatured - aFeatured;
            if (aFeatured && bFeatured) {
                const featDiff = getFeaturedEpoch(b) - getFeaturedEpoch(a);
                if (featDiff !== 0) return featDiff;
            }
            const aOrder = typeof (a as any).order === 'number' && Number.isFinite((a as any).order) ? (a as any).order : Number.MAX_SAFE_INTEGER;
            const bOrder = typeof (b as any).order === 'number' && Number.isFinite((b as any).order) ? (b as any).order : Number.MAX_SAFE_INTEGER;
            if (aOrder !== bOrder) return aOrder - bOrder;
            return toEpochSec((b as any).createdAt) - toEpochSec((a as any).createdAt);
        }
        if (sortOption === 'oldest') return toEpochSec((a as any).createdAt) - toEpochSec((b as any).createdAt);
        if (sortOption === 'remaining-asc') {
            // 搶尾盤優先：進行中的卡池永遠排在尚未開賣的預定池前面，再依剩餘比例由低到高排序
            const aUp = isUpcoming(a) ? 1 : 0;
            const bUp = isUpcoming(b) ? 1 : 0;
            if (aUp !== bUp) return aUp - bUp;
            const aRatio = getSafeRemaining(a) / getSafeTotal(a);
            const bRatio = getSafeRemaining(b) / getSafeTotal(b);
            if (Math.abs(aRatio - bRatio) > 0.0001) return aRatio - bRatio;
            return getSafeRemaining(a) - getSafeRemaining(b);
        }
        if (sortOption === 'price-high') return (b.price ?? 0) - (a.price ?? 0);
        if (sortOption === 'price-low') return (a.price ?? 0) - (b.price ?? 0);
        return toEpochSec((b as any).createdAt) - toEpochSec((a as any).createdAt);
    });
  }, [cardPools, sortOption]);

  const categoriesWithCounts = useMemo<CategoryWithCount[]>(() => {
      if (!categories) return cachedDrawCategories;
      const sortedCategories = [...categories].filter(c => c.isActive !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const counts = sortedCategories.map(category => ({
          ...category,
          poolCount: cardPools ? allPools.filter(pool => !(pool as any).isVipOnly && pool.categoryId === category.id).length : undefined,
      }));
      if (counts.length > 0) {
          cachedDrawCategories = counts;
      }
      return counts;
  }, [categories, cardPools, allPools]);

  // 只按需載入目前開放卡池中實際用到的卡片（跨頁共享快取），且僅在進入 God Pack 後才觸發
  const allCardsMap = usePoolCardsMap(firestore, shouldLoadGodPack ? allPools : []);
  const { favoriteIds, toggleFavorite } = useFavoritePools(userProfile?.favoritePoolIds);

  // 已追蹤卡池與「尾盤提醒」（剩餘 <= 20% 或 <= 15 抽）
  const trackedActivePools = useMemo(
    () => allPools.filter((p) => favoriteIds.includes(p.id)),
    [allPools, favoriteIds]
  );

  const snipeAlertPools = useMemo(
    () =>
      trackedActivePools.filter((p) => {
        const rem =
          typeof p.remainingPacks === 'number' && Number.isFinite(p.remainingPacks)
            ? Math.max(0, p.remainingPacks)
            : (p.cards || []).reduce((s, c) => s + Math.max(0, Number(c?.quantity || 0)), 0) +
              (p.pointPrizes || []).reduce((s, pp) => s + Math.max(0, Number(pp?.quantity || 0)), 0);
        const tot = Math.max(1, typeof p.totalPacks === 'number' && p.totalPacks > 0 ? p.totalPacks : rem);
        const threshold = typeof (p as any).snipeAlertThreshold === 'number' ? (p as any).snipeAlertThreshold : 15;
        return rem > 0 && (rem / tot <= 0.2 || rem <= threshold);
      }),
    [trackedActivePools]
  );

  // 全站「一番賞撿漏警報」：大獎（A 賞／SP 賞／傳說稀賞／未領最後賞）仍在，且剩餘包數 <= 25%
  const isHotSnipePool = (p: CardPool): boolean => {
    const now = Math.floor(Date.now() / 1000);
    if (isPoolUpcoming(p, now)) return false;
    const rem = getSafeRemaining(p);
    const tot = getSafeTotal(p);
    if (rem <= 0 || tot <= 0 || rem / tot > 0.25) return false;
    const hasTopCard = Array.isArray(p.cards) && p.cards.some((c: any) => {
      if (!c?.cardId || Number(c.quantity ?? 0) <= 0) return false;
      const tier = String((p as any).cardTiers?.[c.cardId] || '').toUpperCase();
      const rarity = String((p as any).cardRarities?.[c.cardId] || '').toLowerCase();
      return tier === 'A' || tier === 'SP' || rarity === 'legendary' || rarity === 'rare';
    });
    const hasUnclaimedLast = Boolean((p as any).lastPrizeCardId && !(p as any).lastPrizeClaimed);
    return hasTopCard || hasUnclaimedLast;
  };

  const hotSnipePools = useMemo(
    () =>
      allPools
        .filter((p) => !(p as any).isVipOnly && isHotSnipePool(p))
        .sort((a, b) => getSafeRemaining(a) / getSafeTotal(a) - getSafeRemaining(b) / getSafeTotal(b)),
    [allPools]
  );

  const hotSnipePoolMap = useMemo(() => {
    const map = new Map<string, { rem: number; pct: number }>();
    for (const p of hotSnipePools) {
      const rem = getSafeRemaining(p);
      const tot = getSafeTotal(p);
      map.set(p.id, { rem, pct: Math.max(1, Math.round((rem / tot) * 100)) });
    }
    return map;
  }, [hotSnipePools]);

  const vipPoolCount = useMemo(
    () => allPools.filter((p) => Boolean((p as any).isVipOnly)).length,
    [allPools]
  );

  const displayPools = useMemo(() => {
    let list = allPools;
    if (selectedCategoryTab === 'snipe') {
      list = hotSnipePools;
    } else if (selectedCategoryTab === 'vip') {
      list = list.filter((p) => Boolean((p as any).isVipOnly));
    } else if (selectedCategoryTab === 'favorites') {
      list = list.filter((p) => favoriteIds.includes(p.id));
    } else if (selectedCategoryTab === 'all') {
      list = list.filter((p) => !(p as any).isVipOnly);
    } else {
      list = list.filter((p) => !(p as any).isVipOnly && p.categoryId === selectedCategoryTab);
    }
    if (searchKeyword.trim()) {
      const q = searchKeyword.trim().toLowerCase();
      list = list.filter((p) => {
        if (p.name?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)) {
          return true;
        }
        // 支援直接搜尋卡池內公開實體大獎的球星／系列／評級名稱（嚴格排除未解封之神秘 SP 卡）
        if (Array.isArray(p.cards)) {
          for (const c of p.cards) {
            if (!c?.cardId) continue;
            if ((p as any).cardTiers?.[c.cardId] === 'SP' && (!(p as any).spRevealed || Number(c.quantity ?? 0) > 0)) continue;
            const cardData = allCardsMap.get(c.cardId);
            if (cardData?.name?.toLowerCase().includes(q)) return true;
          }
        }
        return false;
      });
    }
    return list;
  }, [allPools, selectedCategoryTab, searchKeyword, favoriteIds, allCardsMap]);

  const activeCategoryObj = useMemo(
    () => categoriesWithCounts.find((c) => c.id === selectedCategoryTab) || null,
    [categoriesWithCounts, selectedCategoryTab]
  );

  const activeFilterBadge = useMemo((): { sportKey?: SportCategoryKey; isFav?: boolean; label: string } => {
    if (activeCategoryObj) {
      return {
        sportKey: resolveSportCategoryKey(activeCategoryObj.name),
        label: activeCategoryObj.name,
      };
    }
    if (selectedCategoryTab === 'snipe') {
      return { sportKey: 'other', label: '🔥 撿漏尾盤' };
    }
    if (selectedCategoryTab === 'vip') {
      return { sportKey: 'other', label: 'VIP 專屬' };
    }
    if (selectedCategoryTab === 'favorites') {
      return { isFav: true, label: '我的追蹤' };
    }
    return { sportKey: 'other', label: '全部主題' };
  }, [activeCategoryObj, selectedCategoryTab]);

  const finalIsLoading = isLoadingPools && allPools.length === 0;
  const isCarouselLoading = isLoadingCategories && categoriesWithCounts.length === 0;

  if (!finalIsLoading && systemConfig?.featureFlags?.isDrawEnabled === false) {
    return (
        <div className="container py-32 flex flex-col items-center justify-center min-h-[60vh] text-center space-y-8 animate-fade-in-up">
            <div className="p-10 rounded-full bg-primary/10 border border-primary/20 animate-pulse shadow-[0_0_50px_rgba(6,182,212,0.2)]">
                <Settings className="w-20 h-20 text-primary" />
            </div>
            <div className="space-y-3">
                <h2 className="text-4xl font-black font-headline tracking-widest text-white italic">維護中</h2>
                <p className="text-muted-foreground font-medium max-w-md mx-auto leading-relaxed">
                    為了提供更流暢的開獎體驗，抽卡正在進行伺服器優化與系統升級，請稍後再試。
                </p>
            </div>
            <Button asChild variant="outline" className="h-12 px-10 rounded-xl border-primary/30 hover:bg-primary/5 font-bold transition-all">
                <Link href="/">返回榮耀大廳</Link>
            </Button>
        </div>
    );
  }

  return (
    <div className="container pt-6 sm:pt-3 md:pt-4 pb-28 sm:pb-12 relative overflow-hidden px-3 sm:px-4 md:px-8 max-w-6xl mx-auto">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[500px] bg-gradient-to-b from-amber-500/10 via-cyan-500/5 to-transparent blur-[120px] pointer-events-none" />
        
        {/* 首次進入一番賞（無指定 poolId 且未勾選略過）先呈現三步驟圖像化新手導覽 */}
        {!focusedPoolId && introGate === 'checking' ? (
          <div className="min-h-[calc(100dvh-160px)]" />
        ) : !focusedPoolId && introGate === 'show' ? (
          <GodPackIntroGate onContinue={handleContinueFromIntro} />
        ) : finalIsLoading ? (
            <div className="relative rounded-2xl border border-amber-300/20 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden">
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent pointer-events-none" />
                <div className="p-4 sm:p-6 bg-black/30 border-b border-amber-300/15 space-y-3.5">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                            <Skeleton className="h-9 w-9 rounded-xl bg-white/[0.06]" />
                            <div className="space-y-1.5">
                                <Skeleton className="h-5 w-32 bg-white/[0.08]" />
                                <Skeleton className="h-3 w-48 hidden sm:block bg-white/[0.05]" />
                            </div>
                        </div>
                        <Skeleton className="h-8 w-24 rounded-full bg-white/[0.06]" />
                    </div>
                    <div className="flex gap-2 overflow-hidden">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <Skeleton key={i} className="h-8 w-20 rounded-xl bg-white/[0.05] shrink-0" />
                        ))}
                    </div>
                </div>
                <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-7">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="rounded-2xl border border-white/[0.08] bg-white/[0.03] overflow-hidden">
                            <Skeleton className="aspect-[16/10] w-full bg-white/[0.06]" />
                            <div className="p-4 space-y-3">
                                <Skeleton className="h-5 w-3/4 bg-white/[0.08]" />
                                <Skeleton className="h-3.5 w-1/2 bg-white/[0.05]" />
                                <Skeleton className="h-10 w-full rounded-xl bg-amber-400/10" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        ) : (
            <div className="space-y-2 sm:space-y-2.5 animate-fade-in-up">
                {/* 品牌級主題標題區（手機版與電腦版皆置中對齊，頂部高度對齊卡展行事曆） */}
                <div className="relative flex flex-col items-center justify-center text-center px-1 pt-1.5 sm:pt-1">
                    <h1 className="text-[28px] sm:text-4xl font-black font-headline tracking-wide flex items-center justify-center gap-2 leading-tight">
                        <span className="text-white">GodPack</span>
                        <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                            一番賞
                        </span>
                    </h1>
                </div>

                {/* 無外框沉浸式星空展演區（與背景星空、流星完全融合） */}
                <div ref={showcaseRef} className="relative bg-transparent">
                    {/* 懸浮控制列 */}
                    <div className="relative z-10 py-1 sm:py-1.5 flex flex-col gap-2">

                    {/* 追蹤卡池尾盤即時提醒條 */}
                    {snipeAlertPools.length > 0 && (
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400/[0.12] via-rose-500/[0.08] to-amber-400/[0.06] border border-amber-300/45">
                            <div className="flex items-center gap-2 min-w-0">
                                <BellRing className="w-4 h-4 text-[#FDE68A] shrink-0 animate-pulse" />
                                <p className="text-xs font-bold text-amber-100 truncate">
                                    尾盤提醒：您追蹤的「{snipeAlertPools[0].name}」僅剩{' '}
                                    <span className="font-mono font-black text-[#FDE68A] tabular-nums">
                                        {typeof snipeAlertPools[0].remainingPacks === 'number' ? snipeAlertPools[0].remainingPacks : 0}
                                    </span>{' '}
                                    抽
                                    {snipeAlertPools.length > 1 ? `（共 ${snipeAlertPools.length} 台進入尾盤）` : ''}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchKeyword('');
                                    setSelectedCategoryTab('favorites');
                                    setSortOption('remaining-asc');
                                }}
                                className="self-start sm:self-auto px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[11px] font-black shrink-0 cursor-pointer hover:brightness-105 transition-[filter]"
                            >
                                立即狙擊
                            </button>
                        </div>
                    )}

                    {/* 全站「一番賞撿漏警報」橫幅（大獎仍在且剩餘 <= 25% 時自動亮起） */}
                    {hotSnipePools.length > 0 && selectedCategoryTab !== 'snipe' && (
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400/[0.12] via-[#0a0f1c]/95 to-rose-500/[0.1] border border-amber-300/45 shadow-[0_8px_24px_rgba(245,158,11,0.12)]">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[10px] font-black shrink-0">
                                    <Flame className="w-3 h-3 fill-[#120d02]" />
                                    <span>撿漏警報</span>
                                </span>
                                <p className="text-xs font-bold text-slate-100 truncate">
                                    「{hotSnipePools[0].name}」大獎仍在，僅剩{' '}
                                    <span className="font-mono font-black text-[#FDE68A] tabular-nums">
                                        {hotSnipePoolMap.get(hotSnipePools[0].id)?.rem ?? 0} 包（{hotSnipePoolMap.get(hotSnipePools[0].id)?.pct ?? 0}%）
                                    </span>
                                    {hotSnipePools.length > 1 ? ` · 全站共 ${hotSnipePools.length} 台進入尾盤` : ''}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchKeyword('');
                                    setSelectedCategoryTab('snipe');
                                    setSortOption('remaining-asc');
                                }}
                                className="self-start sm:self-auto px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[11px] font-black shrink-0 cursor-pointer hover:brightness-105 transition-[filter]"
                            >
                                一鍵篩選尾盤 →
                            </button>
                        </div>
                    )}

                    {/* 單列整合控制列：分類導覽（左） × 列表/旋轉門切換（右） */}
                    <div className="relative z-10 flex items-center justify-between gap-2 p-1.5 rounded-2xl bg-black/45 border border-white/[0.08] shadow-[inset_0_2px_10px_rgba(0,0,0,0.45)]">
                        <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto scrollbar-none">
                            {/* 全部、撿漏尾盤 & 追蹤 */}
                            {[
                                { id: 'all', label: '全部卡池', shortLabel: '全部' },
                                ...(hotSnipePools.length > 0
                                    ? [{ id: 'snipe', label: `撿漏尾盤 ${hotSnipePools.length}`, shortLabel: `撿漏 ${hotSnipePools.length}`, isSnipe: true }]
                                    : []),
                                {
                                    id: 'favorites',
                                    label: trackedActivePools.length > 0 ? `我的追蹤 ${trackedActivePools.length}` : '',
                                    shortLabel: trackedActivePools.length > 0 ? `${trackedActivePools.length}` : '',
                                    isFav: true,
                                },
                            ].map((tab) => {
                                const isActive = selectedCategoryTab === tab.id;
                                const isCompactFav = 'isFav' in tab && tab.isFav && trackedActivePools.length === 0 && !isActive;
                                const isSnipeTab = 'isSnipe' in tab && tab.isSnipe;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        title={tab.id === 'favorites' ? '我的追蹤' : tab.label}
                                        aria-label={tab.id === 'favorites' ? '我的追蹤' : tab.label}
                                        onClick={() => {
                                            setSelectedCategoryTab(tab.id);
                                            if (tab.id === 'snipe') setSortOption('remaining-asc');
                                        }}
                                        className={cn(
                                            "py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap transition-all cursor-pointer shrink-0 inline-flex items-center justify-center gap-1 tabular-nums",
                                            isCompactFav ? "w-8 px-0" : "px-2.5 sm:px-3",
                                            isActive
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_14px_rgba(245,158,11,0.28)]"
                                                : isSnipeTab
                                                ? "bg-amber-400/[0.12] border border-amber-300/40 text-[#FDE68A] hover:bg-amber-400/[0.2]"
                                                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                                        )}
                                    >
                                        {isSnipeTab && (
                                            <Flame className={cn("w-3 h-3 shrink-0", isActive ? "fill-[#120d02] text-[#120d02]" : "fill-amber-300 text-amber-300")} />
                                        )}
                                        {'isFav' in tab && tab.isFav && (
                                            <Heart className={cn("w-3 h-3 shrink-0", isActive ? "fill-[#120d02] text-[#120d02]" : trackedActivePools.length > 0 ? "text-rose-400 fill-rose-400/80" : "text-slate-400")} />
                                        )}
                                        {tab.shortLabel && <span className="sm:hidden">{tab.shortLabel}</span>}
                                        {(tab.label || isActive) && (
                                            <span className="hidden sm:inline">{tab.label || '我的追蹤'}</span>
                                        )}
                                    </button>
                                );
                            })}

                            {/* 精緻分隔細線 */}
                            {!isCarouselLoading && categoriesWithCounts.length > 0 && (
                                <span className="w-px h-4 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />
                            )}

                            {/* 運動 / 主題分類 */}
                            {!isCarouselLoading && categoriesWithCounts.length > 0 && (
                                <div className="inline-flex items-center flex-nowrap sm:flex-wrap gap-0.5 sm:gap-1">
                                    {categoriesWithCounts
                                        .filter((cat) => Boolean(cat.linkUrl) || cat.poolCount === undefined || cat.poolCount > 0 || selectedCategoryTab === cat.id)
                                        .map((cat) => {
                                        const isActive = selectedCategoryTab === cat.id;
                                        const count = cat.poolCount ?? 0;
                                        const sportKey = resolveSportCategoryKey(cat.name);
                                        const activeSportCls =
                                            sportKey === 'soccer'
                                                ? "bg-emerald-400/[0.16] text-emerald-300 border-emerald-400/60 shadow-[inset_0_1px_0_rgba(110,231,183,0.25)]"
                                                : sportKey === 'baseball'
                                                  ? "bg-sky-400/[0.16] text-sky-300 border-sky-400/60 shadow-[inset_0_1px_0_rgba(125,211,252,0.25)]"
                                                  : sportKey === 'pokemon'
                                                    ? "bg-violet-400/[0.16] text-violet-300 border-violet-400/60 shadow-[inset_0_1px_0_rgba(216,180,254,0.25)]"
                                                    : "bg-amber-400/[0.18] text-[#FDE68A] border-amber-400/65 shadow-[inset_0_1px_0_rgba(253,230,138,0.25)]";
                                        const activeCountCls =
                                            sportKey === 'soccer'
                                                ? "bg-emerald-400/25 text-emerald-200"
                                                : sportKey === 'baseball'
                                                  ? "bg-sky-400/25 text-sky-200"
                                                  : sportKey === 'pokemon'
                                                    ? "bg-violet-400/25 text-violet-200"
                                                    : "bg-amber-300/25 text-[#FDE68A]";

                                        if (cat.linkUrl) {
                                            return (
                                                <Link
                                                    key={cat.id}
                                                    href={cat.linkUrl}
                                                    title={cat.name}
                                                    aria-label={cat.name}
                                                    className="inline-flex items-center justify-center sm:gap-1 w-7 h-7 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg bg-transparent hover:bg-white/[0.06] border border-transparent hover:border-white/[0.1] text-[11px] font-bold text-slate-300 hover:text-white whitespace-nowrap shrink-0 transition-all"
                                                >
                                                    <SportCategoryIcon category={sportKey} className="w-3.5 h-3.5 shrink-0" />
                                                    <span className="hidden sm:inline">{cat.name}</span>
                                                </Link>
                                            );
                                        }

                                        return (
                                            <button
                                                key={cat.id}
                                                type="button"
                                                title={count > 0 ? `${cat.name}（${count}）` : cat.name}
                                                aria-label={cat.name}
                                                onClick={() => setSelectedCategoryTab(isActive ? 'all' : cat.id)}
                                                className={cn(
                                                    "inline-flex items-center justify-center sm:gap-1 w-7 h-7 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-all border cursor-pointer tabular-nums",
                                                    isActive
                                                        ? activeSportCls
                                                        : "bg-transparent text-slate-300 border-transparent hover:bg-white/[0.05] hover:border-white/[0.08] hover:text-white"
                                                )}
                                            >
                                                <SportCategoryIcon category={sportKey} className="w-3.5 h-3.5 shrink-0" />
                                                <span className="hidden sm:inline">{cat.name}</span>
                                                {count > 0 && (
                                                    <span className={cn(
                                                        "hidden sm:inline text-[9.5px] font-mono font-black px-1.5 py-0.2 rounded-full leading-tight",
                                                        isActive
                                                            ? activeCountCls
                                                            : "bg-white/[0.07] text-slate-400"
                                                    )}>
                                                        {count}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                    {/* VIP 專屬分類（不混入「全部」卡池） */}
                                    <button
                                        type="button"
                                        title={vipPoolCount > 0 ? `VIP 專屬（${vipPoolCount}）` : 'VIP 專屬'}
                                        aria-label="VIP 專屬"
                                        onClick={() => setSelectedCategoryTab(selectedCategoryTab === 'vip' ? 'all' : 'vip')}
                                        className={cn(
                                            "inline-flex items-center justify-center sm:gap-1 w-7 h-7 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] font-black whitespace-nowrap shrink-0 transition-all border cursor-pointer tabular-nums",
                                            selectedCategoryTab === 'vip'
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200/80 shadow-[0_0_12px_rgba(253,230,138,0.35)]"
                                                : "bg-amber-400/[0.08] text-[#FDE68A] border-amber-300/35 hover:bg-amber-400/[0.16] hover:border-amber-300/65"
                                        )}
                                    >
                                        <Crown className="w-3.5 h-3.5 shrink-0" />
                                        <span className="hidden sm:inline">VIP</span>
                                        {vipPoolCount > 0 && (
                                            <span className={cn(
                                                "hidden sm:inline text-[9.5px] font-mono font-black px-1.5 py-0.2 rounded-full leading-tight",
                                                selectedCategoryTab === 'vip'
                                                    ? "bg-[#120d02]/20 text-[#120d02]"
                                                    : "bg-amber-300/20 text-[#FDE68A]"
                                            )}>
                                                {vipPoolCount}
                                            </span>
                                        )}
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* 右側：新手教學回看 ＋ 電腦版 旋轉門／列表 視圖切換 */}
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    setFocusedPoolId(null);
                                    setIntroGate('show');
                                }}
                                className="h-8 px-2 sm:px-2.5 rounded-xl border border-white/[0.1] bg-white/[0.04] [@media(hover:hover)]:hover:bg-white/[0.08] [@media(hover:hover)]:hover:border-amber-300/40 text-[11px] font-bold text-slate-200 [@media(hover:hover)]:hover:text-[#FDE68A] inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                                title="查看一番賞新手教學"
                            >
                                <HelpCircle className="w-3.5 h-3.5 text-[#FDE68A]" />
                                <span className="hidden sm:inline">教學</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setFocusedPoolId(null);
                                    setViewMode((prev) => (prev === 'stage' ? 'grid' : 'stage'));
                                }}
                                className={cn(
                                    "hidden lg:inline-flex h-8 px-2.5 rounded-xl border text-[11px] font-bold items-center gap-1.5 shrink-0 transition-all cursor-pointer",
                                    viewMode === 'grid'
                                        ? "bg-amber-400/15 border-amber-300/50 text-[#FDE68A]"
                                        : "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.1] hover:border-amber-300/40 text-slate-200"
                                )}
                                title={viewMode === 'stage' ? '切換為列表檢視' : '切換回旋轉門檢視'}
                            >
                                {viewMode === 'stage' ? (
                                    <>
                                        <LayoutGrid className="w-3.5 h-3.5 text-amber-300" />
                                        <span className="hidden sm:inline">列表</span>
                                    </>
                                ) : (
                                    <>
                                        <Disc3 className="w-3.5 h-3.5 text-amber-300" />
                                        <span className="hidden sm:inline">旋轉門</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>

                {/* 內嵌卡池展示艙 */}
                <div className="relative z-10 px-2 pt-0 pb-2 sm:px-2.5 sm:pt-0 sm:pb-2.5 space-y-2 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.04),transparent_70%)]">
                {displayPools.length > 0 || focusedPoolId ? (
                    (() => {
                        const focusedPool = focusedPoolId ? (displayPools.find((p) => p.id === focusedPoolId) || allPools.find((p) => p.id === focusedPoolId)) : null;
                        if (focusedPool) {
                            return (
                                <div className="max-w-lg lg:max-w-5xl mx-auto space-y-3 animate-fade-in-up">
                                    <div className="flex items-center justify-between gap-2.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() => setFocusedPoolId(null)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] [@media(hover:hover)]:hover:bg-white/[0.09] border border-white/[0.12] [@media(hover:hover)]:hover:border-amber-300/45 text-xs font-bold text-slate-200 [@media(hover:hover)]:hover:text-[#FDE68A] transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                                        >
                                            <ArrowLeft className="w-3.5 h-3.5 text-[#FDE68A]" />
                                            <span>返回卡池選擇</span>
                                        </button>
                                        <div className="flex items-center gap-2 min-w-0">
                                            {focusedPool.isFeatured && (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] font-black text-[10.5px] tracking-wide shadow-sm whitespace-nowrap shrink-0">
                                                    <Sparkles className="w-3 h-3 fill-[#120d02] stroke-[#120d02]" />
                                                    <span>精選卡池</span>
                                                </span>
                                            )}
                                            {focusedPool.description?.trim() && (
                                                <span
                                                    title={focusedPool.description.trim()}
                                                    className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[11px] font-medium text-slate-300 truncate max-w-[240px] sm:max-w-[320px]"
                                                >
                                                    {focusedPool.description.trim()}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div ref={focusedCardRef} className="relative w-full">
                                        <PoolCard
                                            pool={focusedPool}
                                            allCardsMap={allCardsMap}
                                            userProfile={userProfile}
                                            categoryName={categoriesWithCounts.find(c => c.id === focusedPool.categoryId)?.name}
                                            desktopHorizontal
                                        />
                                    </div>
                                </div>
                            );
                        }

                        if (viewMode === 'stage') {
                            return (
                                <DrawRevolvingStage
                                    pools={displayPools}
                                    allCardsMap={allCardsMap}
                                    getCategoryName={(catId) => categoriesWithCounts.find(c => c.id === catId)?.name}
                                    onOpenPool={(pool) => setFocusedPoolId(pool.id)}
                                    favoriteIds={favoriteIds}
                                    onToggleFavorite={toggleFavorite}
                                />
                            );
                        }

                        return (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-7 max-w-md sm:max-w-none mx-auto">
                                {displayPools.map((pool) => {
                                    const snipeMeta = hotSnipePoolMap.get(pool.id);
                                    return (
                                    <div key={pool.id} className="relative w-full pt-3.5 sm:pt-4">
                                        {(pool.isFeatured || snipeMeta) && (
                                            <div className="absolute top-0.5 sm:top-1 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-1.5">
                                                {pool.isFeatured && (
                                                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[10.5px] tracking-wider ring-2 ring-[#0a0f1c] shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_6px_16px_rgba(245,158,11,0.35)] whitespace-nowrap">
                                                        <Sparkles className="w-3 h-3 fill-[#120d02] stroke-[#120d02]" />
                                                        <span>精選卡池</span>
                                                    </div>
                                                )}
                                                {snipeMeta && (
                                                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 text-white font-black text-[10.5px] tracking-wide ring-2 ring-[#0a0f1c] shadow-[0_6px_16px_rgba(244,63,94,0.35)] whitespace-nowrap tabular-nums">
                                                        <Flame className="w-3 h-3 fill-white" />
                                                        <span>大獎仍在・剩 {snipeMeta.pct}%</span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        <PoolCard
                                            pool={pool}
                                            allCardsMap={allCardsMap}
                                            userProfile={userProfile}
                                            categoryName={categoriesWithCounts.find(c => c.id === pool.categoryId)?.name}
                                        />
                                    </div>
                                    );
                                })}
                            </div>
                        );
                    })()
                ) : (
                    <div className="py-16 text-center rounded-xl bg-black/25 border border-white/[0.06] p-8 space-y-3 max-w-lg mx-auto">
                        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/10 border border-amber-300/30 flex items-center justify-center">
                            <Package className="w-7 h-7 text-[#FDE68A]" />
                        </div>
                        <h3 className="text-base font-bold text-slate-200">
                            {searchKeyword || selectedCategoryTab !== 'all' ? '未找到符合條件的卡池' : '目前暫無開放中的卡池'}
                        </h3>
                        <p className="text-xs text-slate-400">
                            {searchKeyword || selectedCategoryTab !== 'all' ? '您可以嘗試清除搜尋關鍵字或切換其他分類' : '新卡池正在籌備中，敬請期待最新公告！'}
                        </p>
                        {(searchKeyword || selectedCategoryTab !== 'all') && (
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                    setSearchKeyword('');
                                    setSelectedCategoryTab('all');
                                }}
                                className="mt-2 text-xs rounded-xl border-amber-300/40 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20"
                            >
                                重設篩選條件
                            </Button>
                        )}
                    </div>
                )}
                </div>
                </div>
            </div>
        )}

    </div>
  );
}
