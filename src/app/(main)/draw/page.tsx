'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { SafeImage } from '@/components/safe-image';
import { Button } from '@/components/ui/button';
import { Layers, Gem, Package, Disc3, Info, Sparkles, ChevronRight, Star, Trophy, Clock, Settings, Dices, Search, X, Heart, BellRing } from 'lucide-react';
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

  const categoriesWithCounts = useMemo<CategoryWithCount[]>(() => {
      if (!categories) return cachedDrawCategories;
      const sortedCategories = [...categories].filter(c => c.isActive !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const counts = sortedCategories.map(category => ({
          ...category,
          poolCount: cardPools ? cardPools.filter(pool => pool.categoryId === category.id).length : undefined,
      }));
      if (counts.length > 0) {
          cachedDrawCategories = counts;
      }
      return counts;
  }, [categories, cardPools]);

  const [sortOption, setSortOption] = useState<'latest' | 'remaining-asc' | 'price-high' | 'price-low'>('latest');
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
    const pools = cardPools.filter(p => 
        getSafeRemaining(p) > 0 && 
        (!p.expiresAt || p.expiresAt.seconds > now) &&
        (!p.startsAt || p.startsAt.seconds < now) &&
        (p.isActive !== false)
    );
    
    return pools.sort((a, b) => {
        if (sortOption === 'remaining-asc') return getSafeRemaining(a) - getSafeRemaining(b);
        if (sortOption === 'price-high') return (b.price ?? 0) - (a.price ?? 0);
        if (sortOption === 'price-low') return (a.price ?? 0) - (b.price ?? 0);
        return 0;
    });
  }, [cardPools, sortOption]);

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
        const rem = p.remainingPacks ?? 0;
        const tot = Math.max(1, p.totalPacks ?? 1);
        return rem > 0 && (rem / tot <= 0.2 || rem <= 15);
      }),
    [trackedActivePools]
  );

  const displayPools = useMemo(() => {
    let list = allPools;
    if (selectedCategoryTab === 'favorites') {
      list = list.filter(p => favoriteIds.includes(p.id));
    } else if (selectedCategoryTab === 'featured') {
      list = list.filter(p => p.isFeatured);
    } else if (selectedCategoryTab !== 'all') {
      list = list.filter(p => p.categoryId === selectedCategoryTab);
    }
    if (searchKeyword.trim()) {
      const q = searchKeyword.toLowerCase();
      list = list.filter(p => p.name?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q));
    }
    return list;
  }, [allPools, selectedCategoryTab, searchKeyword, favoriteIds]);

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
    <div className="container pt-3 sm:pt-6 md:pt-8 pb-36 sm:pb-40 md:pb-24 relative overflow-hidden px-3 sm:px-4 md:px-8 max-w-7xl mx-auto">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[500px] bg-gradient-to-b from-amber-500/10 via-cyan-500/5 to-transparent blur-[120px] pointer-events-none" />
        
        {/* 傳奇大獎牆區塊 */}
        <div className="mb-3 sm:mb-4">
            <HallOfFameMarquee />
        </div>

        {/* 全部卡池專區（一體化暗黑曜石 × 香檳金展櫃） */}
        {!finalIsLoading && (
            <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden animate-fade-in-up">
                {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                {/* 頂部 Header & 內嵌控制列 */}
                <div className="relative z-10 p-4 sm:p-6 bg-black/30 border-b border-amber-300/15 flex flex-col gap-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center justify-between gap-3 w-full sm:w-auto">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                <div className="p-2 rounded-xl bg-white/[0.04] border border-amber-300/25 text-[#FDE68A] shrink-0">
                                    <Trophy className="w-4 h-4 text-[#FDE68A]" />
                                </div>
                                <div className="space-y-0.5 min-w-0">
                                    <div className="flex items-baseline gap-2.5">
                                        <h2 className="text-lg sm:text-xl font-black font-headline text-white tracking-tight">
                                            全部卡池
                                        </h2>
                                        <span className="text-xs font-mono text-[#FDE68A]/90 font-bold tabular-nums">
                                            共 {displayPools.length} 款
                                        </span>
                                    </div>
                                    <p className="text-xs text-slate-400 hidden sm:block">實體現貨即時抽取 · 盲盒刺激感 × 一番賞即時機率</p>
                                </div>
                            </div>

                            {/* 右側當前運動類型名稱徽章 */}
                            <div
                                className={cn(
                                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black whitespace-nowrap shrink-0 border transition-colors",
                                    selectedCategoryTab !== 'all'
                                        ? "bg-amber-400/[0.14] border-amber-300/50 text-[#FDE68A]"
                                        : "bg-white/[0.04] border-white/[0.1] text-slate-300"
                                )}
                            >
                                {activeFilterBadge.isFav ? (
                                    <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400/90 shrink-0" />
                                ) : (
                                    <SportCategoryIcon category={activeFilterBadge.sportKey || 'other'} className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>{activeFilterBadge.label}</span>
                            </div>
                        </div>

                        {/* 搜尋欄與排序器 */}
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                            {/* 搜尋卡池 */}
                            <div className="relative flex-1 sm:w-56">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={searchKeyword}
                                    onChange={(e) => setSearchKeyword(e.target.value)}
                                    placeholder="搜尋卡池名稱..."
                                    className="w-full bg-black/40 text-xs text-white pl-8 pr-7 py-2 rounded-xl border border-white/[0.08] focus:border-amber-300/55 focus:outline-none transition-colors placeholder:text-slate-500"
                                />
                                {searchKeyword && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchKeyword('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            {/* 排序選擇器 */}
                            <div className="relative shrink-0">
                                <select 
                                    className="appearance-none bg-black/40 text-xs font-semibold text-slate-200 pl-3 pr-7 py-2 rounded-xl border border-white/[0.08] hover:border-amber-300/45 focus:border-amber-300/65 focus:outline-none transition-colors cursor-pointer"
                                    value={sortOption}
                                    onChange={(e) => setSortOption(e.target.value as any)}
                                >
                                    <option value="latest">最新上架</option>
                                    <option value="remaining-asc">剩餘最少（搶尾盤）</option>
                                    <option value="price-high">點數高至低</option>
                                    <option value="price-low">點數低至高</option>
                                </select>
                                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-[10px]">
                                    ▼
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 追蹤卡池尾盤即時提醒條 */}
                    {snipeAlertPools.length > 0 && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400/[0.12] via-rose-500/[0.1] to-amber-400/[0.08] border border-amber-300/45">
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
                                onClick={() => setSelectedCategoryTab('favorites')}
                                className="self-start sm:self-auto px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[11px] font-black shrink-0 cursor-pointer hover:brightness-105 transition-[filter]"
                            >
                                立即狙擊
                            </button>
                        </div>
                    )}

                    {/* 統一分類篩選列（快速篩選 ＋ 運動主題小圖示） */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5 border-t border-white/[0.06]">
                        {/* 快捷分頁槽 */}
                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/[0.06] shrink-0">
                            {[
                                { id: 'all', label: '全部' },
                                { id: 'favorites', label: `追蹤${trackedActivePools.length > 0 ? ` ${trackedActivePools.length}` : ''}`, isFav: true },
                            ].map((tab) => {
                                const isActive = selectedCategoryTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setSelectedCategoryTab(tab.id)}
                                        className={cn(
                                            "px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 inline-flex items-center gap-1 tabular-nums",
                                            isActive
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm"
                                                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                                        )}
                                    >
                                        {'isFav' in tab && tab.isFav && (
                                            <Heart className={cn("w-3 h-3", isActive ? "fill-[#120d02] text-[#120d02]" : "text-rose-400 fill-rose-400/80")} />
                                        )}
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* 分隔線 */}
                        {!isCarouselLoading && categoriesWithCounts.length > 0 && (
                            <span className="w-px h-5 bg-white/[0.1] mx-0.5 sm:mx-1 shrink-0" aria-hidden="true" />
                        )}

                        {/* 運動 / 主題分類（手機僅顯示運動小圖示，桌機顯示圖示＋名稱） */}
                        {!isCarouselLoading && categoriesWithCounts.length > 0 && (
                            <div className="inline-flex items-center gap-1.5 shrink-0">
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
                                                className="inline-flex items-center justify-center sm:gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] hover:border-amber-300/40 text-xs font-bold text-slate-200 hover:text-white whitespace-nowrap shrink-0 transition-colors"
                                            >
                                                <SportCategoryIcon category={sportKey} className="w-4 h-4 shrink-0" />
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
                                                "inline-flex items-center justify-center sm:gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border cursor-pointer tabular-nums",
                                                isActive
                                                    ? "bg-amber-400/[0.14] text-[#FDE68A] border-amber-300/60 shadow-[inset_0_1px_0_rgba(253,230,138,0.2)]"
                                                    : "bg-white/[0.03] text-slate-300 border-white/[0.08] hover:bg-white/[0.06] hover:border-amber-300/35 hover:text-white"
                                            )}
                                        >
                                            <SportCategoryIcon category={sportKey} className="w-4 h-4 shrink-0" />
                                            <span className="hidden sm:inline">{cat.name}</span>
                                            {count > 0 && (
                                                <span className={cn(
                                                    "hidden sm:inline text-[10px] font-mono font-black px-1.5 py-0.2 rounded-full leading-tight",
                                                    isActive
                                                        ? "bg-amber-300/25 text-[#FDE68A]"
                                                        : "bg-white/[0.06] text-slate-400"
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
                </div>

                {/* 內嵌卡池展示艙 */}
                <div className="relative z-10 p-4 sm:p-6 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.04),transparent_70%)]">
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
        )}

    </div>
  );
}
