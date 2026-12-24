'use client';

import { useState, useMemo, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCollection, useFirestore, useMemoFirebase, useDoc, useUser } from "@/firebase";
import { collection, query, where, doc } from "firebase/firestore";
import { getSafeRemaining, getSafeTotal, isPoolPubliclyVisible, toEpochSec } from "@/lib/draw-utils";
import { syncLocalPromoClaimsToFirestore } from "@/lib/promo-draw-service";
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Package, Sparkles, Disc3, Info, Search, XCircle, ChevronRight, Filter } from 'lucide-react';
import { PoolCard } from '@/components/pool-card';
import { usePoolCardsMap } from '@/lib/pool-cards-cache';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from '@/lib/utils';

interface CardPool {
  id: string;
  name: string;
  description: string;
  price?: number;
  price3Draws?: number;
  totalPacks?: number;
  remainingPacks?: number;
  categoryId?: string;
  order?: number;
  isActive?: boolean;
  startsAt?: { seconds: number; nanoseconds: number };
  expiresAt?: { seconds: number; nanoseconds: number };
}

interface DrawCategory {
    id: string;
    name: string;
    imageUrl: string;
    order?: number;
}

// 模組級記憶體快取：切換回相同分類時 0ms 秒開卡池列表
const cachedPoolsByCategory = new Map<string, CardPool[]>();

export default function DrawCategoryPage() {
    const firestore = useFirestore();
    const router = useRouter();
    const params = useParams();
    const categoryId = params.categoryId as string;
    const { user } = useUser();
    const { data: userProfile } = useDoc<any>(useMemoFirebase(() => (firestore && user?.uid ? doc(firestore, 'users', user.uid) : null), [user?.uid, firestore]));
    const { data: systemConfig } = useDoc<any>(useMemoFirebase(() => (firestore ? doc(firestore, 'systemConfig', 'main') : null), [firestore]));
    const isDrawMaintenance = systemConfig?.featureFlags?.isDrawEnabled === false;
    
    const [searchTerm, setSearchTerm] = useState('');
    const [sortOption, setSortOption] = useState<'default' | 'latest' | 'remaining-asc' | 'price-high' | 'price-low'>('default');

    const decodedCategoryId = useMemo(() => {
        if (!categoryId) return '';
        try {
            return decodeURIComponent(categoryId);
        } catch {
            return categoryId;
        }
    }, [categoryId]);

    // 頁面層級統一同步一次免費券
    useEffect(() => {
        if (firestore && user?.uid) {
            syncLocalPromoClaimsToFirestore(firestore, user.uid).catch(() => {});
        }
    }, [firestore, user?.uid]);

    // 獲取所有分類（用於下拉切換與取得當前分類名稱，省去重複 useDoc 監聽）
    const allCategoriesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drawCategories') : null, [firestore]);
    const { data: allCategories, isLoading: isLoadingCategory } = useCollection<DrawCategory>(allCategoriesQuery);
    const activeDropdownCategories = useMemo(() => {
        if (!allCategories) return [];
        return allCategories
            .filter((c: any) => c?.isActive !== false && !c?.linkUrl)
            .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    }, [allCategories]);
    const categoryData = useMemo(
        () => allCategories?.find((c) => c.id === decodedCategoryId) ?? null,
        [allCategories, decodedCategoryId]
    );

    // 獲取該分類下的上架中卡池
    const poolsQuery = useMemoFirebase(() => {
        if (!firestore || !decodedCategoryId) return null;
        return query(
            collection(firestore, 'cardPools'),
            where('categoryId', '==', decodedCategoryId),
            where('isActive', '==', true)
        );
    }, [firestore, decodedCategoryId]);

    const { data: livePools, isLoading: isLoadingPools } = useCollection<CardPool>(poolsQuery);

    const rawPools = useMemo(() => {
        if (livePools) {
            if (decodedCategoryId) cachedPoolsByCategory.set(decodedCategoryId, livePools);
            return livePools;
        }
        return decodedCategoryId ? cachedPoolsByCategory.get(decodedCategoryId) ?? null : null;
    }, [livePools, decodedCategoryId]);
    
    // 按需批次載入此分類卡池實際使用的卡片（與 /draw 共用記憶體快取），取代原本整座 allCards 下載
    const allCardsMap = usePoolCardsMap(firestore, rawPools);

    // 過濾與排序邏輯（與 /draw 主大廳一致：排除下架、草稿、過期、售罄，支援搜卡池名與內含球星/卡片名）
    const filteredPools = useMemo(() => {
        if (!rawPools) return [];
        const now = Math.floor(Date.now() / 1000);
        let pools = rawPools.filter((p: any) => isPoolPubliclyVisible(p, now) && !p.isVipOnly);

        if (searchTerm.trim()) {
            const term = searchTerm.trim().toLowerCase();
            pools = pools.filter((p: any) => {
                if (p.name.toLowerCase().includes(term)) return true;
                return ((p.cards || []) as any[]).some((entry: any) => {
                    const tier = p.cardTiers?.[entry.cardId] || entry.tierCode;
                    const isHiddenSp = tier === 'SP' && (!p.spRevealed || Number(entry.quantity ?? 0) > 0);
                    if (isHiddenSp) return false;
                    const cardDoc = allCardsMap.get(entry.cardId);
                    const cardName = String(cardDoc?.name || entry.name || '').toLowerCase();
                    return cardName.includes(term);
                });
            });
        }

        // Apply sorting
        if (sortOption === 'remaining-asc') {
            pools.sort((a, b) => (getSafeRemaining(a) / getSafeTotal(a)) - (getSafeRemaining(b) / getSafeTotal(b)));
        } else if (sortOption === 'price-high') pools.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
        else if (sortOption === 'price-low') pools.sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
        else if (sortOption === 'latest') {
            pools.sort((a, b) => toEpochSec((b as any).createdAt) - toEpochSec((a as any).createdAt));
        } else {
            const getFeaturedEpoch = (p: any): number =>
                toEpochSec(p?.featuredAt) || toEpochSec(p?.createdAt);
            pools.sort((a, b) => {
                const aFeatured = Boolean((a as any).isFeatured) ? 1 : 0;
                const bFeatured = Boolean((b as any).isFeatured) ? 1 : 0;
                if (aFeatured !== bFeatured) return bFeatured - aFeatured;
                if (aFeatured && bFeatured) {
                    const featDiff = getFeaturedEpoch(b) - getFeaturedEpoch(a);
                    if (featDiff !== 0) return featDiff;
                }
                const aOrder = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
                const bOrder = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
                if (aOrder !== bOrder) return aOrder - bOrder;
                return toEpochSec((b as any).createdAt) - toEpochSec((a as any).createdAt);
            });
        }

        return pools;
    }, [rawPools, allCardsMap, searchTerm, sortOption]);

    const isLoading = isLoadingPools && (!rawPools || rawPools.length === 0);

    if (isDrawMaintenance) {
        return (
            <div className="container py-20 text-center space-y-4">
                <h1 className="text-2xl font-black text-[#FDE68A]">抽卡專區維護調整中</h1>
                <p className="text-sm text-slate-400">目前轉蛋抽卡池暫時關閉維護，請稍後再回來或先逛逛 Wish Pack 許願卡池。</p>
                <div className="flex items-center justify-center gap-3 pt-2">
                    <Button asChild className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black">
                        <Link href="/wish-pack">前往許願卡池</Link>
                    </Button>
                    <Button asChild variant="outline" className="rounded-xl border-white/15 bg-white/[0.04] text-slate-200">
                        <Link href="/">返回首頁</Link>
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="container pt-6 sm:pt-10 md:pt-14 pb-36 sm:pb-40 md:pb-24 relative px-3 sm:px-4 md:px-8">
            {/* 背景裝飾光源 */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[500px] bg-primary/5 blur-[120px] pointer-events-none" />

            {/* 右上角規則按鈕 */}
            {/* 一體化抽卡分類展櫃 */}
            <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden animate-fade-in-up">
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                {/* 頂部標題與規則艙 */}
                <div className="relative p-5 sm:p-7 border-b border-amber-300/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden">
                    <div className="absolute -top-20 -left-10 w-72 h-40 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
                    <div className="relative z-10 flex items-center gap-3.5">
                        <Button variant="ghost" size="sm" asChild className="h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.09] hover:border-amber-300/40 font-bold text-slate-200 hover:text-[#FDE68A] shrink-0">
                            <Link href="/draw"><ArrowLeft className="mr-1.5 h-4 w-4" /> 返回大廳</Link>
                        </Button>
                        <div className="space-y-0.5 min-w-0">
                            <span className="text-[10px] font-mono font-bold tracking-[0.22em] text-amber-200/70 uppercase block">
                                GOD PACK CATEGORY
                            </span>
                            <h1 className="font-headline text-xl sm:text-3xl font-black tracking-wide bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent truncate">
                                {isLoadingCategory ? <Skeleton className="h-8 w-40" /> : (categoryData?.name || decodeURIComponent(categoryId))}
                            </h1>
                        </div>
                    </div>

                    <Dialog>
                        <DialogTrigger asChild>
                            <Button variant="outline" size="sm" className="relative z-10 h-9 px-3.5 rounded-xl border-white/[0.1] bg-white/[0.04] hover:bg-amber-400/10 hover:border-amber-300/40 text-slate-200 hover:text-[#FDE68A] font-bold transition-all gap-1.5 self-start sm:self-auto cursor-pointer">
                                <Info className="h-4 w-4 text-[#FDE68A]" />
                                <span className="text-xs">抽卡規則</span>
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="rounded-2xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/25 border-t-2 border-t-amber-300/70 text-white shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
                            <DialogHeader>
                                <DialogTitle className="text-xl font-black font-headline text-[#FDE68A] tracking-wide">抽卡規則說明</DialogTitle>
                            </DialogHeader>
                            <div className="space-y-3 text-sm text-slate-300 leading-relaxed py-2">
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                                    <p className="flex items-start gap-3">
                                        <span className="text-[#FDE68A] font-black font-code text-base shrink-0">01.</span>
                                        <span>玩家消耗鑽石從卡池中抽取實體球星卡或點數獎項。</span>
                                    </p>
                                    <p className="flex items-start gap-3">
                                        <span className="text-[#FDE68A] font-black font-code text-base shrink-0">02.</span>
                                        <span>五色卡包下方即時公開各包剩餘數量與抽取機率。</span>
                                    </p>
                                    <p className="flex items-start gap-3">
                                        <span className="text-[#FDE68A] font-black font-code text-base shrink-0">03.</span>
                                        <span>具備 120 秒防衝撞鎖定保護，確保開獎過程不被干擾。</span>
                                    </p>
                                    <p className="flex items-start gap-3">
                                        <span className="text-[#FDE68A] font-black font-code text-base shrink-0">04.</span>
                                        <span className="text-amber-200/90 font-bold">實際獎品以「圖片」為主，敘述可能錯誤。</span>
                                    </p>
                                </div>
                            </div>
                        </DialogContent>
                    </Dialog>
                </div>

                {/* 內嵌搜尋、分類切換與排序控制列 */}
                <div className="relative z-10 p-3.5 sm:px-7 sm:py-3.5 bg-black/35 border-b border-white/[0.07] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-200/60" />
                        <Input
                            type="text"
                            placeholder="搜尋卡池名稱..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="h-9 pl-9 pr-9 bg-white/[0.03] border-white/[0.09] rounded-xl text-xs text-white placeholder:text-slate-500 focus:border-amber-300/50 focus-visible:ring-0"
                        />
                        {searchTerm && (
                            <button 
                                onClick={() => setSearchTerm('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                            >
                                <XCircle className="w-4 h-4" />
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {activeDropdownCategories.length > 0 && (
                            <div className="relative flex-1 sm:flex-initial">
                                <select
                                    className="w-full sm:w-auto appearance-none bg-black/45 text-xs font-bold text-slate-200 pl-3 pr-8 h-9 rounded-xl border border-white/[0.1] hover:border-amber-300/45 focus:border-amber-300/65 focus:outline-none transition-colors cursor-pointer"
                                    value={decodeURIComponent(categoryId)}
                                    onChange={(e) => router.push(`/draw/${encodeURIComponent(e.target.value)}`)}
                                >
                                    {activeDropdownCategories.map(cat => (
                                        <option key={cat.id} value={cat.id} className="bg-[#0a0f1c] text-slate-200">
                                            {cat.name}
                                        </option>
                                    ))}
                                </select>
                                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-[10px]">
                                    ▼
                                </div>
                            </div>
                        )}

                        <div className="relative flex-1 sm:flex-initial">
                            <select
                                className="w-full sm:w-auto appearance-none bg-black/45 text-xs font-bold text-slate-200 pl-3 pr-8 h-9 rounded-xl border border-white/[0.1] hover:border-amber-300/45 focus:border-amber-300/65 focus:outline-none transition-colors cursor-pointer"
                                value={sortOption}
                                onChange={(e) => setSortOption(e.target.value as any)}
                            >
                                <option value="default">預設排序</option>
                                <option value="remaining-asc">🔥 搶尾盤（剩餘比例低→高）</option>
                                <option value="latest">最新上架</option>
                                <option value="price-high">點數：由高至低</option>
                                <option value="price-low">點數：由低至高</option>
                            </select>
                            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-[10px]">
                                ▼
                            </div>
                        </div>
                    </div>
                </div>

                {/* 內嵌卡池展示艙 */}
                <div className="relative z-10 p-4 sm:p-7 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-7 max-w-md sm:max-w-none mx-auto">
                        {isLoading ? (
                            Array.from({ length: 4 }).map((_, i) => (
                                <div key={i} className="aspect-[4/5] rounded-2xl overflow-hidden">
                                    <Skeleton className="h-full w-full bg-white/[0.04]" />
                                </div>
                            ))
                        ) : (
                            filteredPools.map(pool => (
                                <div key={pool.id} className="animate-fade-in-up relative w-full pt-3.5 sm:pt-4">
                                    {(pool as any).isFeatured && (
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
                                        categoryName={categoryData?.name}
                                    />
                                </div>
                            ))
                        )}
                    </div>

                    {!isLoading && filteredPools.length === 0 && (
                        <div className="py-16 text-center rounded-xl bg-black/25 border border-white/[0.06] flex flex-col items-center gap-3 max-w-lg mx-auto">
                            <div className="w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-300/30 flex items-center justify-center">
                                <Package className="w-7 h-7 text-[#FDE68A]" />
                            </div>
                            <p className="text-sm font-bold text-slate-200">沒有符合搜尋條件的卡池</p>
                            <Button variant="outline" size="sm" onClick={() => setSearchTerm('')} className="rounded-xl border-amber-300/35 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20 text-xs font-bold">
                                清除搜尋條件
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
