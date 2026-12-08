'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { SafeImage } from '@/components/safe-image';
import { Button } from '@/components/ui/button';
import { Layers, Gem, Package, Disc3, Info, Sparkles, ChevronRight, Star, Trophy, Clock, Settings, Dices, Search, X, Heart, BellRing, ArrowUpDown, Eye, Gift } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCollection, useFirestore, useMemoFirebase, useDoc, useUser } from "@/firebase";
import { collection, query, orderBy, doc } from "firebase/firestore";
import { usePoolCardsMap } from "@/lib/pool-cards-cache";
import { useFavoritePools } from "@/hooks/use-favorite-pools";
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PoolCard } from '@/components/pool-card';
import { SportCategoryIcon, resolveSportCategoryKey, type SportCategoryKey } from '@/components/icons';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { HallOfFameMarquee } from '@/components/hall-of-fame-marquee';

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
    currency?: 'diamond' | 'p-point';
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

// 與 PoolCard 左上角圓章完全一致的運動小圖示對應
function getCategorySportIcon(name?: string): string {
  const s = (name || '').toLowerCase();
  if (/籃球|nba|basketball|wnba|hoops/.test(s)) return '🏀';
  if (/棒球|mlb|baseball|bowman|topps|cpbl|npb/.test(s)) return '⚾';
  if (/足球|soccer|football|fifa|uefa|premier league|laliga|world cup/.test(s)) return '⚽';
  if (/寶可夢|pokemon|pokémon|ptcg|tcg|皮卡丘|遊戲王|航海王|one piece|yugioh/.test(s)) return '⚡';
  return '✨';
}

// 模組級記憶體快取：切換分頁回到抽卡頁時 0ms 秒開主題卡池與全部卡池，不再閃爍或等待
let cachedDrawCategories: CategoryWithCount[] = [];
let cachedCardPools: CardPool[] = [];

export default function DrawPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { data: userProfile } = useDoc<any>(useMemoFirebase(() => (user?.uid ? doc(firestore, 'users', user.uid) : null), [user?.uid, firestore]));

  const { systemConfig } = useSystemConfig();

  const categoriesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'drawCategories'), orderBy('order', 'asc'));
  }, [firestore]);

  const { data: categories, isLoading: isLoadingCategories } = useCollection<DrawCategory>(categoriesQuery);
  const { data: liveCardPools, isLoading: isLoadingPools } = useCollection<CardPool>(useMemoFirebase(() => firestore ? collection(firestore, 'cardPools') : null, [firestore]));

  const cardPools = useMemo(() => {
    if (liveCardPools && liveCardPools.length > 0) {
      cachedCardPools = liveCardPools;
      return liveCardPools;
    }
    return liveCardPools ?? (cachedCardPools.length > 0 ? cachedCardPools : null);
  }, [liveCardPools]);

  const [sortOption, setSortOption] = useState<'default' | 'latest' | 'oldest' | 'remaining-asc' | 'price-high' | 'price-low'>('default');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  const allPools = useMemo(() => {
    if (!cardPools || cardPools.length === 0) return [];
    const now = Math.floor(Date.now() / 1000);
    const getSafeRemaining = (p: any): number => {
        if (typeof p.remainingPacks === 'number' && Number.isFinite(p.remainingPacks)) return p.remainingPacks;
        const cSum = (p.cards || []).reduce((s: number, c: any) => s + Math.max(0, Number(c?.quantity || 0)), 0);
        const ptSum = (p.pointPrizes || []).reduce((s: number, pt: any) => s + Math.max(0, Number(pt?.quantity || 0)), 0);
        return cSum + ptSum;
    };
    const toEpochSec = (val: any): number => {
        if (!val) return 0;
        if (typeof val === 'number' && Number.isFinite(val)) return val > 1e12 ? Math.floor(val / 1000) : val;
        if (typeof val?.seconds === 'number') return val.seconds;
        if (typeof val?._seconds === 'number') return val._seconds;
        if (typeof val?.toDate === 'function') return Math.floor(val.toDate().getTime() / 1000);
        if (typeof val === 'string') {
            const ms = Date.parse(val);
            return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
        }
        return 0;
    };
    const pools = cardPools.filter(p => {
        const expSec = toEpochSec(p.expiresAt);
        return (
            getSafeRemaining(p) > 0 &&
            (!expSec || expSec > now) &&
            p.isActive !== false &&
            (p as any).status !== 'draft'
        );
    });
    
    const isUpcoming = (p: CardPool): boolean => {
        const startSec = toEpochSec((p as any).startsAt);
        return Boolean(startSec && startSec > now);
    };

    const getSafeTotal = (p: CardPool): number => {
        if (typeof p.totalPacks === 'number' && Number.isFinite(p.totalPacks) && p.totalPacks > 0) {
            return p.totalPacks;
        }
        return Math.max(1, getSafeRemaining(p));
    };

    return pools.sort((a, b) => {
        if (sortOption === 'default') {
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
          poolCount: cardPools ? allPools.filter(pool => pool.categoryId === category.id).length : undefined,
      }));
      if (counts.length > 0) {
          cachedDrawCategories = counts;
      }
      return counts;
  }, [categories, cardPools, allPools]);

  // 只按需載入目前開放卡池中實際用到的卡片（跨頁共享快取），取代原本整座 allCards 下載
  const allCardsMap = usePoolCardsMap(firestore, allPools);
  const { favoriteIds } = useFavoritePools(userProfile?.favoritePoolIds);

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

  const displayPools = useMemo(() => {
    let list = allPools;
    if (selectedCategoryTab === 'favorites') {
      list = list.filter(p => favoriteIds.includes(p.id));
    } else if (selectedCategoryTab !== 'all') {
      list = list.filter(p => p.categoryId === selectedCategoryTab);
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
            if ((p as any).cardTiers?.[c.cardId] === 'SP' && !(p as any).spRevealed) continue;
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
    <div className="container pt-6 sm:pt-8 md:pt-10 pb-36 sm:pb-40 md:pb-24 relative overflow-hidden px-3 sm:px-4 md:px-8 max-w-7xl mx-auto">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[500px] bg-gradient-to-b from-amber-500/10 via-cyan-500/5 to-transparent blur-[120px] pointer-events-none" />
        
        {/* 全部卡池專區（一體化暗黑曜石 × 香檳金展櫃） */}
        {finalIsLoading ? (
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
            <div className="space-y-6 sm:space-y-7 animate-fade-in-up">
                {/* 獨立出來的品牌級主題標題區（與卡展行事曆、收藏庫統一風格與字體尺寸） */}
                <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 px-1">
                    <div className="relative shrink-0">
                        <div className="absolute -inset-1 rounded-2xl bg-amber-300/20 blur-md pointer-events-none" />
                        <div className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.35),0_8px_20px_rgba(0,0,0,0.55)] flex items-center justify-center">
                            <Trophy className="w-5 h-5 sm:w-7 sm:h-7 text-[#FDE68A] drop-shadow-[0_0_10px_rgba(253,230,138,0.4)]" />
                        </div>
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                        <h1 className="text-xl sm:text-3xl font-black font-headline tracking-wide flex items-center gap-1.5">
                            <span className="text-white">GodPack</span>
                            <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                一番賞
                            </span>
                        </h1>
                        <div className="inline-flex items-center flex-wrap gap-1.5 sm:gap-2" aria-label="GodPack 一番賞優勢：公開機率、盲盒、紅利回饋">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[11px] sm:text-xs font-bold text-[#FDE68A]">
                                <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                                公開機率
                            </span>
                            <span className="text-amber-300/50 text-xs font-black" aria-hidden="true">×</span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[11px] sm:text-xs font-bold text-[#FDE68A]">
                                <Package className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                                盲盒
                            </span>
                            <span className="text-amber-300/50 text-xs font-black" aria-hidden="true">×</span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[11px] sm:text-xs font-bold text-[#FDE68A]">
                                <Gift className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                                紅利回饋
                            </span>
                        </div>
                    </div>
                </div>

                {/* 傳奇中獎跑馬燈（置於標題區與下方展櫃之間） */}
                <HallOfFameMarquee />

                {/* 下方一體化精品展櫃（搜尋、排序、分類與卡池） */}
                <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden">
                    {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                    <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                    <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                    <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                    {/* 內嵌精品控制艙 */}
                    <div className="relative z-10 p-4 sm:p-6 bg-gradient-to-b from-black/45 via-black/30 to-black/20 border-b border-amber-300/15 flex flex-col gap-4 overflow-hidden">
                        {/* 頂部克制香檳金環境聚光 */}
                        <div className="absolute -top-16 left-0 w-[26rem] h-40 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.11)_0%,transparent_70%)] pointer-events-none" />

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

                    {/* 單列整合控制列：分類導覽 × 搜尋卡池 × 排序下拉選單 */}
                    <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-2 p-1.5 rounded-2xl bg-black/45 border border-white/[0.08] shadow-[inset_0_2px_10px_rgba(0,0,0,0.45)]">
                        <div className="flex items-center flex-wrap gap-1 min-w-0 flex-1">
                            {/* 全部 & 追蹤 */}
                            {[
                                { id: 'all', label: '全部卡池', shortLabel: '全部' },
                                { id: 'favorites', label: `我的追蹤${trackedActivePools.length > 0 ? ` ${trackedActivePools.length}` : ''}`, shortLabel: `追蹤${trackedActivePools.length > 0 ? ` ${trackedActivePools.length}` : ''}`, isFav: true },
                            ].map((tab) => {
                                const isActive = selectedCategoryTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setSelectedCategoryTab(tab.id)}
                                        className={cn(
                                            "px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap transition-all cursor-pointer shrink-0 inline-flex items-center gap-1 tabular-nums",
                                            isActive
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_14px_rgba(245,158,11,0.28)]"
                                                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                                        )}
                                    >
                                        {'isFav' in tab && tab.isFav && (
                                            <Heart className={cn("w-3 h-3", isActive ? "fill-[#120d02] text-[#120d02]" : "text-rose-400 fill-rose-400/80")} />
                                        )}
                                        <span className="sm:hidden">{tab.shortLabel}</span>
                                        <span className="hidden sm:inline">{tab.label}</span>
                                    </button>
                                );
                            })}

                            {/* 精緻分隔細線 */}
                            {!isCarouselLoading && categoriesWithCounts.length > 0 && (
                                <span className="w-px h-4 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />
                            )}

                            {/* 運動 / 主題分類 */}
                            {!isCarouselLoading && categoriesWithCounts.length > 0 && (
                                <div className="inline-flex items-center flex-wrap gap-0.5 sm:gap-1">
                                    {categoriesWithCounts.map((cat) => {
                                        const isActive = selectedCategoryTab === cat.id;
                                        const count = cat.poolCount ?? 0;
                                        const sportKey = resolveSportCategoryKey(cat.name);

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
                                                        ? "bg-amber-400/[0.15] text-[#FDE68A] border-amber-300/55 shadow-[inset_0_1px_0_rgba(253,230,138,0.22)]"
                                                        : "bg-transparent text-slate-300 border-transparent hover:bg-white/[0.05] hover:border-white/[0.08] hover:text-white"
                                                )}
                                            >
                                                <SportCategoryIcon category={sportKey} className="w-3.5 h-3.5 shrink-0" />
                                                <span className="hidden sm:inline">{cat.name}</span>
                                                {count > 0 && (
                                                    <span className={cn(
                                                        "hidden sm:inline text-[9.5px] font-mono font-black px-1.5 py-0.2 rounded-full leading-tight",
                                                        isActive
                                                            ? "bg-amber-300/25 text-[#FDE68A]"
                                                            : "bg-white/[0.07] text-slate-400"
                                                    )}>
                                                        {count}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* 右側：精巧搜尋框 × 排序下拉選單 */}
                        <div className="flex items-center gap-1.5 shrink-0 w-full lg:w-auto">
                            <div className="relative flex-1 lg:w-48 xl:w-56">
                                <Search className="w-3.5 h-3.5 text-amber-200/60 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="text"
                                    value={searchKeyword}
                                    onChange={(e) => setSearchKeyword(e.target.value)}
                                    placeholder="搜尋卡池、球星、PSA 10..."
                                    className="w-full h-8 bg-white/[0.04] text-[11px] text-white pl-8 pr-6 rounded-xl border border-white/[0.09] hover:border-white/[0.18] focus:border-amber-300/55 focus:outline-none transition-colors placeholder:text-slate-500"
                                />
                                {searchKeyword && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchKeyword('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                            </div>

                            <Select value={sortOption} onValueChange={(v) => setSortOption(v as any)}>
                                <SelectTrigger className="h-8 w-[108px] sm:w-[116px] rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border-white/[0.09] hover:border-amber-300/40 text-[11px] font-bold text-[#FDE68A] px-2.5 gap-1 shrink-0 focus:ring-0 focus:ring-offset-0">
                                    <ArrowUpDown className="w-3 h-3 text-amber-300/80 shrink-0" />
                                    <SelectValue placeholder="排序" />
                                </SelectTrigger>
                                <SelectContent className="bg-[#0a0f1c] border-amber-300/30 text-slate-100 rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.85)]">
                                    <SelectItem value="default" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">預設排序</SelectItem>
                                    <SelectItem value="latest" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">最新上架</SelectItem>
                                    <SelectItem value="oldest" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">最舊上架</SelectItem>
                                    <SelectItem value="remaining-asc" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">搶尾盤優先</SelectItem>
                                    <SelectItem value="price-high" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">高價優先</SelectItem>
                                    <SelectItem value="price-low" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">低價優先</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </div>

                {/* 內嵌卡池展示艙 */}
                <div className="relative z-10 p-4 sm:p-6 space-y-4 sm:space-y-5 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.04),transparent_70%)]">
                {displayPools.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-7 max-w-md sm:max-w-none mx-auto">
                        {displayPools.map((pool) => (
                            <div key={pool.id} className="relative w-full pt-3.5 sm:pt-4">
                                {pool.isFeatured && (
                                    <div className="absolute top-0.5 sm:top-1 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[10.5px] tracking-wider ring-2 ring-[#0a0f1c] shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_6px_16px_rgba(245,158,11,0.35)] whitespace-nowrap">
                                            <Sparkles className="w-3 h-3 fill-[#120d02] stroke-[#120d02]" />
                                            <span>精選卡池</span>
                                        </div>
                                    </div>
                                )}
                                <PoolCard
                                    pool={pool}
                                    allCardsMap={allCardsMap}
                                    userProfile={userProfile}
                                    categoryName={categoriesWithCounts.find(c => c.id === pool.categoryId)?.name}
                                />
                            </div>
                        ))}
                    </div>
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
