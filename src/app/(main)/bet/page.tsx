'use client';

import { BettingGameDialog } from '@/components/betting-game-dialog';
import { PrizeWheelDialog, type RedemptionItem } from '@/components/prize-wheel-dialog';
import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SafeImage } from '@/components/safe-image';
import { useCollection, useFirestore, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { CrossedCardsIcon, DiamondIcon, PPlusIcon, WheelPrizeIcon } from '@/components/icons';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { useCardTemplatesByIdsWithState } from '@/lib/pool-cards-cache';
import { 
    Sparkles, ShoppingBag,
    Settings, Target, ShieldCheck, 
    XCircle, Search, Flame, Eye,
    Percent, Coins, Award, X, Disc3, HelpCircle, Gift
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { SystemConfig } from '@/types/system';
import type { UserProfile } from '@/types/user-profile';
import { CardItem } from '@/components/card-item';
import { VisuallyHidden } from '@/components/ui/visually-hidden';

interface BettingCategory {
    id: string;
    name: string;
    imageUrl: string;
    order?: number;
}

interface BettingItems {
    allCardIds: string[];
    soldCardIds: string[];
}

interface CardData {
    id: string;
    name: string;
    imageUrl: string;
    backImageUrl?: string;
    isFeatured?: boolean;
    isSold?: boolean;
    sellPrice?: number;
    rarity?: string;
    category?: string;
    status?: string;
}

interface CategoryWithCount extends BettingCategory {
    itemCount?: number;
    totalCount: number;
}

// 模組級記憶體快取：切換分頁回到拼卡頁時 0ms 秒開主題卡池，不再閃爍骨架屏
let cachedBetCategories: CategoryWithCount[] = [];

export default function BetLandingPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const { user } = useUser();
    const { isAdmin, isSuperAdmin } = useIsAdmin();

    const [activeSection, setActiveSection] = useState<'cards' | 'prizes'>('cards');
    const [selectedCategory, setSelectedCategory] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [prizeSearchTerm, setPrizeSearchTerm] = useState('');
    const [filterTab, setFilterTab] = useState<'all' | 'available' | 'featured'>('all');
    const [sortOption, setSortOption] = useState<'latest' | 'newest' | 'oldest' | 'price-high' | 'price-low' | 'unsold'>('latest');
    const [previewCard, setPreviewCard] = useState<CardData | null>(null);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            if (params.get('tab') === 'prizes') {
                setActiveSection('prizes');
            }
        }
    }, []);

    const userProfileRef = useMemoFirebase(
        () => (firestore && user) ? doc(firestore, 'users', user.uid) : null,
        [firestore, user?.uid]
    );
    const { data: userProfile } = useDoc<UserProfile>(userProfileRef);
    const isUserAdmin = Boolean(isAdmin || isSuperAdmin || userProfile?.role?.toLowerCase() === 'admin' || userProfile?.isAdmin === true);

    const { systemConfig } = useSystemConfig();

    const categoriesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'bettingCategories'), orderBy('order', 'asc'));
    }, [firestore]);
    const { data: categories, isLoading: isLoadingCategories } = useCollection<BettingCategory>(categoriesQuery);

    const bettingItemsCollectionRef = useMemoFirebase(() => firestore ? collection(firestore, 'betting-items') : null, [firestore]);
    const { data: allBettingItems, isLoading: isLoadingBettingItems } = useCollection<BettingItems>(bettingItemsCollectionRef);

    // 僅按需批次載入拚卡專區實際使用的卡片（取代全表監聽 allCards，並與全站共用記憶體快取）
    const bettingReferencedCardIds = useMemo(() => {
        if (!allBettingItems) return [];
        const ids = new Set<string>();
        allBettingItems.forEach(item => {
            item.allCardIds?.forEach(id => {
                if (id) ids.add(id);
            });
        });
        return Array.from(ids);
    }, [allBettingItems]);

    const { cardsMap: rawBetCardsMap, isLoading: isLoadingCards } = useCardTemplatesByIdsWithState(firestore, bettingReferencedCardIds);
    const allCards = useMemo<CardData[] | null>(() => {
        if (!allBettingItems) return null;
        return bettingReferencedCardIds
            .map(id => rawBetCardsMap.get(id) as CardData | undefined)
            .filter((c): c is CardData => Boolean(c));
    }, [allBettingItems, bettingReferencedCardIds, rawBetCardsMap]);

    // 讀取兌換獎品（按需載入：僅切換至獎品兌換專區時才查詢，節省首屏讀取）
    const redemptionsQuery = useMemoFirebase(
      () => (firestore && activeSection === 'prizes' ? collection(firestore, 'redemptionItems') : null),
      [firestore, activeSection]
    );
    const { data: rawRedemptionItems, isLoading: isLoadingPrizes } = useCollection<RedemptionItem>(redemptionsQuery);

    const redemptionItems = useMemo(() => {
        if (!rawRedemptionItems) return [];
        let list = rawRedemptionItems
            .filter(item => item.isActive !== false)
            .sort((a, b) => (a.order || 0) - (b.order || 0));
        if (prizeSearchTerm.trim()) {
            const kw = prizeSearchTerm.toLowerCase();
            list = list.filter(item =>
                item.name?.toLowerCase().includes(kw) ||
                item.description?.toLowerCase().includes(kw)
            );
        }
        return list;
    }, [rawRedemptionItems, prizeSearchTerm]);

    const totalActivePrizeCount = useMemo(() => {
        if (!rawRedemptionItems) return 0;
        return rawRedemptionItems.filter(item => item.isActive !== false).length;
    }, [rawRedemptionItems]);

    // 建立 Card Map 快速查詢
    const cardMap = useMemo(() => {
        const map = new Map<string, CardData>();
        if (allCards) {
            allCards.forEach(c => map.set(c.id, c));
        }
        return map;
    }, [allCards]);

    // Sold Card Set: 包含 betting-items 記錄以及 allCards 中真實已售出的卡片
    const soldCardIds = useMemo(() => {
        const set = new Set<string>();
        if (allBettingItems) {
            allBettingItems.forEach(item => {
                item.soldCardIds?.forEach(id => set.add(id));
            });
        }
        if (allCards) {
            allCards.forEach(c => {
                if (c.isSold || c.status === 'sold') {
                    set.add(c.id);
                }
            });
        }
        return set;
    }, [allBettingItems, allCards]);

    // 即時計算各分類的未售出卡片數量（若已有分類或快取則立刻渲染主題卡池，不等待全部卡片下載完畢）
    const categoriesWithCounts: CategoryWithCount[] = useMemo(() => {
        if (!categories) return cachedBetCategories;
        const sortedCategories = [...categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        const hasCountsReady = Boolean(allCards && allBettingItems && !isLoadingCards);
        
        const result = sortedCategories.map(category => {
            if (!hasCountsReady) {
                const cached = cachedBetCategories.find(c => c.id === category.id);
                return {
                    ...category,
                    itemCount: cached?.itemCount,
                    totalCount: cached?.totalCount ?? 0,
                } as CategoryWithCount;
            }

            const safeDecode = (s: string) => {
                try { return decodeURIComponent(s); } catch { return s; }
            };
            // 與 activeCategoryCardIds 一致：使用 filter 合併所有符合該分類 id/name（含 URL 編碼）的 betting-items 文件，避免 .find() 命中空文件顯示 0
            const matchedItems = allBettingItems?.filter(bi => {
                const decoded = safeDecode(bi.id);
                return (
                    bi.id === category.id ||
                    decoded === category.id ||
                    bi.id === category.name ||
                    decoded === category.name
                );
            }) || [];

            const uniqueAllIds = Array.from(
                new Set(matchedItems.flatMap(bi => bi.allCardIds || []))
            );
            const availableCards = uniqueAllIds.filter(id => {
                const card = cardMap.get(id);
                if (!card) return false;
                if (card.isSold || card.status === 'sold') return false;
                if (soldCardIds.has(id)) return false;
                return true;
            });

            return {
                ...category,
                itemCount: availableCards.length,
                totalCount: uniqueAllIds.length,
            };
        });

        if (result.length > 0) {
            cachedBetCategories = result;
        }
        return result;
    }, [categories, allBettingItems, allCards, isLoadingCards, cardMap, soldCardIds]);

    // 將「獎品兌換」加入 3D 主題卡池輪播，作為獨立可選主題
    const carouselThemes: CategoryWithCount[] = useMemo(() => {
        const prizeTheme: CategoryWithCount = {
            id: 'prizes-theme',
            name: '獎品兌換',
            imageUrl: '/images/prize_stage_bg.jpg',
            itemCount: totalActivePrizeCount,
            totalCount: totalActivePrizeCount,
            order: 999,
        };
        return [...categoriesWithCounts, prizeTheme];
    }, [categoriesWithCounts, totalActivePrizeCount]);

    // 依目前選擇的主題計算對應的卡片 ID 集合
    const activeCategoryCardIds = useMemo(() => {
        if (!allBettingItems) return new Set<string>();
        const ids = new Set<string>();
        if (selectedCategory === 'all') {
            allBettingItems.forEach(item => {
                item.allCardIds?.forEach(id => ids.add(id));
            });
            return ids;
        }
        const matchedCat = categoriesWithCounts.find(
            c => c.name === selectedCategory || c.id === selectedCategory
        );
        const matchedItems = allBettingItems.filter(bi => {
            let decodedId = bi.id;
            try { decodedId = decodeURIComponent(bi.id); } catch { /* ignore malformed URI */ }
            if (bi.id === selectedCategory || decodedId === selectedCategory) return true;
            if (matchedCat && (bi.id === matchedCat.id || decodedId === matchedCat.id || bi.id === matchedCat.name || decodedId === matchedCat.name)) {
                return true;
            }
            return false;
        });
        matchedItems.forEach(item => {
            item.allCardIds?.forEach(id => ids.add(id));
        });
        return ids;
    }, [allBettingItems, selectedCategory, categoriesWithCounts]);

    // Cards in betting pool
    const cardsInBetting = useMemo(() => {
        if (!allCards || !allBettingItems) return [];
        let baseCards = allCards.filter(card => activeCategoryCardIds.has(card.id));
        
        if (filterTab === 'available') {
            baseCards = baseCards.filter(c => !soldCardIds.has(c.id) && !c.isSold && c.status !== 'sold');
        } else if (filterTab === 'featured') {
            baseCards = baseCards.filter(c => c.isFeatured);
        }

        if (searchTerm.trim()) {
            const term = searchTerm.toLowerCase();
            baseCards = baseCards.filter(c => c.name?.toLowerCase().includes(term));
        }

        const toEpochMs = (val: any): number => {
            if (!val) return 0;
            if (typeof val === 'number' && Number.isFinite(val)) return val > 1e12 ? val : val * 1000;
            if (typeof val?.seconds === 'number') return val.seconds * 1000;
            if (typeof val?.toMillis === 'function') {
                try { return val.toMillis(); } catch { return 0; }
            }
            if (typeof val === 'string') {
                const parsed = Date.parse(val);
                return Number.isNaN(parsed) ? 0 : parsed;
            }
            return 0;
        };

        const getListedTimeMs = (card: any): number =>
            toEpochMs(card?.listedAt) ||
            toEpochMs(card?.bettingAddedAt) ||
            toEpochMs(card?.createdAt) ||
            toEpochMs(card?.updatedAt) ||
            0;

        return baseCards.sort((a, b) => {
            if (sortOption === 'newest') return getListedTimeMs(b) - getListedTimeMs(a);
            if (sortOption === 'oldest') return getListedTimeMs(a) - getListedTimeMs(b);
            if (sortOption === 'price-high') return (b.sellPrice || 0) - (a.sellPrice || 0);
            if (sortOption === 'price-low') return (a.sellPrice || 0) - (b.sellPrice || 0);
            if (sortOption === 'unsold') {
                const aSold = soldCardIds.has(a.id) || a.isSold || a.status === 'sold';
                const bSold = soldCardIds.has(b.id) || b.isSold || b.status === 'sold';
                if (aSold === bSold) return getListedTimeMs(b) - getListedTimeMs(a);
                return aSold ? 1 : -1;
            }
            const featuredDiff = (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
            if (featuredDiff !== 0) return featuredDiff;
            return getListedTimeMs(b) - getListedTimeMs(a);
        });
    }, [allCards, allBettingItems, activeCategoryCardIds, searchTerm, sortOption, filterTab, soldCardIds]);

    const stats = useMemo(() => {
        let totalItems = 0;
        let availableItems = 0;

        if (allCards && allBettingItems) {
            activeCategoryCardIds.forEach(id => {
                const card = cardMap.get(id);
                if (card) {
                    totalItems++;
                    if (!card.isSold && card.status !== 'sold' && !soldCardIds.has(id)) {
                        availableItems++;
                    }
                }
            });
        }

        return {
            totalCategories: categoriesWithCounts.length,
            totalItems,
            availableItems,
        };
    }, [allCards, allBettingItems, activeCategoryCardIds, cardMap, soldCardIds, categoriesWithCounts]);

    // 初始進入時將下方分類與上方旋轉門第一項對齊（避免上方亮籃球、下方卻顯示全部分類）
    useEffect(() => {
        if (activeSection === 'cards' && selectedCategory === 'all' && categoriesWithCounts.length > 0) {
            setSelectedCategory(categoriesWithCounts[0].name);
        }
    }, [activeSection, selectedCategory, categoriesWithCounts]);

    const activeCarouselThemeId = useMemo(() => {
        if (activeSection === 'prizes') return 'prizes-theme';
        const matched = categoriesWithCounts.find(
            (c) => c.name === selectedCategory || c.id === selectedCategory
        );
        return matched?.id || categoriesWithCounts[0]?.id;
    }, [activeSection, selectedCategory, categoriesWithCounts]);

    const finalIsLoading = isLoadingCategories || isLoadingCards || isLoadingBettingItems;

    if (!finalIsLoading && systemConfig?.featureFlags?.isBettingEnabled === false) {
        return (
            <div className="container py-32 flex flex-col items-center justify-center min-h-[60vh] text-center space-y-8 animate-fade-in-up">
                <div className="p-10 rounded-3xl bg-destructive/10 border border-destructive/20 animate-pulse shadow-[0_0_50px_rgba(219,39,119,0.2)]">
                    <Settings className="w-20 h-20 text-destructive" />
                </div>
                <div className="space-y-3">
                    <h2 className="text-4xl font-black font-headline tracking-widest text-white italic">維護中</h2>
                    <p className="text-muted-foreground font-medium max-w-md mx-auto leading-relaxed">
                        拼卡系統目前正在進行演算法升級與獎池維護，為了保障公平性，暫時停止服務。
                    </p>
                </div>
                <Button asChild variant="outline" className="h-12 px-10 rounded-xl border-destructive/30 hover:bg-destructive/5 font-bold transition-all">
                    <Link href="/">返回榮耀大廳</Link>
                </Button>
            </div>
        );
    }

    return (
        <div className="min-h-screen relative overflow-hidden pb-24 text-white">
            {/* Ambient Background Lighting */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[450px] bg-gradient-to-b from-rose-500/15 via-amber-500/10 to-transparent blur-[140px] pointer-events-none -z-10" />
            <div className="absolute top-[600px] right-0 w-[600px] h-[600px] bg-rose-500/10 blur-[160px] pointer-events-none -z-10" />

            <div className="container px-3 sm:px-6 pt-3 sm:pt-7 pb-20 max-w-7xl mx-auto space-y-4 sm:space-y-6">

                {/* 品牌級主題標題區（對齊抽卡頁風格：置中標題 × 特色標籤，? 置於右上角） */}
                <div className="relative flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 px-1 pt-5 sm:pt-3">
                    <h1 className="text-2xl sm:text-4xl font-black font-headline tracking-wide flex items-center justify-center gap-2 leading-tight">
                        <span className="text-white">幸運</span>
                        <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                            拼卡
                        </span>
                    </h1>
                    <div className="absolute right-0 top-5 sm:top-3">
                        <Dialog>
                            <DialogTrigger asChild>
                                <button 
                                    type="button"
                                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0a0f1c]/90 hover:bg-amber-400/15 text-[#FDE68A] border border-amber-300/40 flex items-center justify-center transition-all shadow-[0_0_12px_rgba(253,230,138,0.18)] active:scale-95 cursor-pointer"
                                    title="拼卡機制說明"
                                >
                                    <HelpCircle className="w-4 h-4 text-[#FDE68A]" />
                                </button>
                            </DialogTrigger>
                            <DialogContent className="w-[calc(100vw-24px)] sm:w-full max-w-[560px] max-h-[86dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 text-white backdrop-blur-2xl shadow-[0_28px_80px_rgba(0,0,0,0.9)]">
                                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                                <div className="absolute inset-x-8 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                                <span className="absolute top-2 left-2 w-3 h-3 border-t border-l border-amber-300/50 rounded-tl-[3px] pointer-events-none z-20" aria-hidden="true" />
                                <span className="absolute top-2 right-2 w-3 h-3 border-t border-r border-amber-300/50 rounded-tr-[3px] pointer-events-none z-20" aria-hidden="true" />
                                <span className="absolute bottom-2 left-2 w-3 h-3 border-b border-l border-amber-300/35 rounded-bl-[3px] pointer-events-none z-20" aria-hidden="true" />
                                <span className="absolute bottom-2 right-2 w-3 h-3 border-b border-r border-amber-300/35 rounded-br-[3px] pointer-events-none z-20" aria-hidden="true" />

                                <DialogHeader className="relative px-5 sm:px-6 pt-5 pb-4 border-b border-amber-300/15 pr-12 text-left overflow-hidden">
                                    <div className="absolute -top-12 -left-8 w-64 h-28 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
                                    <div className="relative z-10 flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/40 flex items-center justify-center shrink-0">
                                            <Target className="w-5 h-5 text-[#FDE68A]" />
                                        </div>
                                        <div>
                                            <span className="text-[9.5px] font-mono font-bold tracking-[0.22em] text-amber-200/70 uppercase block">
                                                FORTUNE WHEEL RULES
                                            </span>
                                            <DialogTitle className="text-lg sm:text-xl font-black font-headline tracking-wide flex items-center gap-1.5">
                                                <span className="text-white">拼卡 ·</span>
                                                <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                                    玩法機制說明
                                                </span>
                                            </DialogTitle>
                                        </div>
                                    </div>
                                </DialogHeader>

                                <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 text-sm text-slate-300">
                                    <p className="text-xs text-amber-100/90 bg-amber-400/[0.08] border border-amber-300/30 p-3 rounded-xl leading-relaxed">
                                        💡 每格 <strong className="text-[#FDE68A]">1/10 成本</strong>挑戰 10% 命中主卡（最多選 9 格達 90%），未命中必得【隨機球員 普/特 卡】乙張，也可直接購買帶走。
                                    </p>
                                    <div className="rounded-xl bg-black/35 border border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px sm:bg-white/[0.07] overflow-hidden">
                                        <div className="p-3 bg-[#0a0f1c] space-y-1">
                                            <div className="flex items-center gap-1.5 text-[#FDE68A] font-bold text-xs">
                                                <Percent className="w-3.5 h-3.5 shrink-0" /> 1/10 幸運命中
                                            </div>
                                            <p className="text-[11px] text-slate-400">1~10 號隨機搖號，命中即得主卡或獎品。</p>
                                        </div>
                                        <div className="p-3 bg-[#0a0f1c] space-y-1">
                                            <div className="flex items-center gap-1.5 text-[#FDE68A] font-bold text-xs">
                                                <Coins className="w-3.5 h-3.5 shrink-0" /> 雙幣自由參與
                                            </div>
                                            <p className="text-[11px] text-slate-400">支援鑽石 💎 或紅利 P+ 自由挑戰與直購。</p>
                                        </div>
                                        <div className="p-3 bg-[#0a0f1c] space-y-1">
                                            <div className="flex items-center gap-1.5 text-[#FDE68A] font-bold text-xs">
                                                <Award className="w-3.5 h-3.5 shrink-0" /> 全席保底・無空門
                                            </div>
                                            <p className="text-[11px] text-slate-400">未中主卡必得隨機球員卡，可出貨或回收。</p>
                                        </div>
                                        <div className="p-3 bg-[#0a0f1c] space-y-1">
                                            <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs">
                                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> 即時入庫・快速寄出
                                            </div>
                                            <p className="text-[11px] text-slate-400">中獎即時存入收藏庫，隨時申請出貨。</p>
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-amber-200/90 bg-white/[0.03] border border-amber-300/25 px-3 py-2 rounded-xl font-bold">
                                        ※ 實際品項與卡況以實拍圖為準。
                                    </p>
                                </div>
                            </DialogContent>
                        </Dialog>
                    </div>
                    <div className="inline-flex items-center justify-center flex-wrap gap-1.5 sm:gap-2" aria-label="幸運拼卡優勢：1/10 挑戰、雙幣參與、全席保底">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[10.5px] sm:text-xs font-bold text-[#FDE68A]">
                            <Percent className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                            1/10 挑戰
                        </span>
                        <span className="text-amber-300/50 text-xs font-black" aria-hidden="true">×</span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[10.5px] sm:text-xs font-bold text-[#FDE68A]">
                            <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                            雙幣參與
                        </span>
                        <span className="text-amber-300/50 text-xs font-black" aria-hidden="true">×</span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[10.5px] sm:text-xs font-bold text-[#FDE68A]">
                            <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                            全席保底
                        </span>
                    </div>
                </div>

                {/* 簡潔主題分類切換列（取代旋轉門） */}
                <div className="flex items-center justify-center flex-wrap gap-2 px-1">
                    {carouselThemes.map((cat) => {
                        const isPrizeTheme = cat.id === 'prizes-theme';
                        const isActive = isPrizeTheme
                            ? activeSection === 'prizes'
                            : activeSection === 'cards' && selectedCategory === cat.name;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => {
                                    if (isPrizeTheme) {
                                        setActiveSection('prizes');
                                    } else {
                                        setActiveSection('cards');
                                        setSelectedCategory(cat.name);
                                    }
                                }}
                                className={cn(
                                    "px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-all border cursor-pointer tabular-nums flex items-center gap-1.5",
                                    isActive
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200 shadow-[0_0_16px_rgba(253,230,138,0.28)]"
                                        : "bg-white/[0.04] text-slate-300 border-white/[0.1] hover:border-amber-300/40 hover:text-white"
                                )}
                            >
                                <span>{cat.name}</span>
                                {typeof (cat as any).itemCount === 'number' && (cat as any).itemCount > 0 && (
                                    <span className={cn(
                                        "text-[10.5px] font-mono font-black px-1.5 py-0.2 rounded-full",
                                        isActive ? "bg-[#120d02]/15 text-[#120d02]" : "bg-white/[0.07] text-slate-400"
                                    )}>
                                        {(cat as any).itemCount}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                <div id="bet-all-list" className="scroll-mt-16">
                {activeSection === 'cards' ? (
                    /* === 一體化全部拼卡展櫃（篩選列 × 卡片展示艙） === */
                    <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden">
                        {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                        <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                        <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                        <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                        <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                        <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                        <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                        {/* 內嵌控制列 */}
                        <div className="relative z-10 p-3.5 sm:p-5 bg-black/35 border-b border-amber-300/15">
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 w-full">
                                    <div className="grid grid-cols-3 p-1 rounded-xl bg-black/45 border border-white/[0.08] shadow-inner">
                                        <button
                                            type="button"
                                            onClick={() => setFilterTab('all')}
                                            className={cn(
                                                "py-1.5 px-2 rounded-lg text-xs font-black transition-all cursor-pointer text-center flex items-center justify-center gap-1 tabular-nums",
                                                filterTab === 'all' 
                                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm" 
                                                    : "text-slate-400 hover:text-white"
                                            )}
                                        >
                                            <span>全部</span>
                                            <span className="text-[10px] opacity-80 font-mono">({stats.totalItems})</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFilterTab('available')}
                                            className={cn(
                                                "py-1.5 px-2 rounded-lg text-xs font-black transition-all cursor-pointer text-center flex items-center justify-center gap-1 tabular-nums",
                                                filterTab === 'available' 
                                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm" 
                                                    : "text-slate-400 hover:text-white"
                                            )}
                                        >
                                            <span>未抽出</span>
                                            <span className="text-[10px] opacity-80 font-mono">({stats.availableItems})</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFilterTab('featured')}
                                            className={cn(
                                                "py-1.5 px-2 rounded-lg text-xs font-black transition-all cursor-pointer text-center flex items-center justify-center gap-1",
                                                filterTab === 'featured' 
                                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm" 
                                                    : "text-slate-400 hover:text-white"
                                            )}
                                        >
                                            <Flame className={cn("w-3.5 h-3.5", filterTab === 'featured' ? "text-[#120d02] fill-[#120d02]" : "text-amber-300 fill-amber-300")} />
                                            <span>HOT</span>
                                        </button>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Select 
                                            value={sortOption} 
                                            onValueChange={(val) => setSortOption(val as any)}
                                        >
                                            <SelectTrigger className="h-9 bg-black/45 border-white/[0.1] hover:border-amber-300/45 rounded-xl font-bold text-slate-200 text-xs w-[132px] sm:w-[146px] shadow-sm shrink-0 cursor-pointer">
                                                <SelectValue placeholder="排序方式" />
                                            </SelectTrigger>
                                            <SelectContent className="bg-[#0a0f1c] border border-white/[0.12] text-white rounded-xl shadow-2xl">
                                                <SelectItem value="latest" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">推薦排序</SelectItem>
                                                <SelectItem value="newest" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">上架時間：新至舊</SelectItem>
                                                <SelectItem value="oldest" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">上架時間：舊至新</SelectItem>
                                                <SelectItem value="price-high" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">價值：高至低</SelectItem>
                                                <SelectItem value="price-low" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">價值：低至高</SelectItem>
                                                <SelectItem value="unsold" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">未抽出優先</SelectItem>
                                            </SelectContent>
                                        </Select>

                                        <div className="relative flex-1 sm:w-48">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                                            <Input 
                                                placeholder="搜尋球員/卡名..." 
                                                className="pl-9 pr-7 h-9 bg-black/45 rounded-xl border-white/[0.1] hover:border-amber-300/45 text-xs text-white placeholder:text-slate-500 focus-visible:ring-amber-300/50 shadow-inner w-full" 
                                                value={searchTerm} 
                                                onChange={(e) => setSearchTerm(e.target.value)}
                                            />
                                            {searchTerm && (
                                                <button 
                                                    type="button"
                                                    onClick={() => setSearchTerm('')}
                                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                                                >
                                                    <X className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* 內嵌卡片展示艙 */}
                        <div className="relative z-10 p-2 sm:p-6 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
                            {/* Cards Grid（手機版一排 4 張極簡圖鑑模式，平板／電腦版完整資訊） */}
                            <div className="grid grid-cols-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-1.5 sm:gap-4">
                                {finalIsLoading && Array.from({length: 12}).map((_, i) => (
                                    <div key={i} className="aspect-[2.5/4] rounded-lg sm:rounded-xl overflow-hidden">
                                        <Skeleton className="w-full h-full" />
                                    </div>
                                ))}

                                {!finalIsLoading && cardsInBetting.map((card) => {
                                    const isSold = soldCardIds.has(card.id) || card.isSold;
                                    const singleBetPrice = card.sellPrice ? Math.max(1, Math.round(card.sellPrice / 10)) : 0;

                                    return (
                                        <div 
                                            key={card.id} 
                                            className={cn(
                                                "group relative flex flex-col rounded-lg sm:rounded-xl overflow-hidden border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05] p-1 sm:p-2.5 transition-[border-color,background-color,transform] duration-200",
                                                "hover:border-amber-300/50 sm:hover:-translate-y-1 shadow-[0_6px_18px_rgba(0,0,0,0.4)]",
                                                isSold && "opacity-60 grayscale-[40%]"
                                            )}
                                        >
                                            <div className="absolute top-1.5 left-1.5 right-1.5 sm:top-3.5 sm:left-3.5 sm:right-3.5 flex items-center justify-between z-20 pointer-events-none">
                                                {card.isFeatured ? (
                                                    <Badge className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[8px] sm:text-[9px] px-1 sm:px-1.5 py-0 sm:py-0.5 rounded sm:rounded-md shadow-md border-none">
                                                        HOT
                                                    </Badge>
                                                ) : <div />}

                                                <button 
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setPreviewCard(card);
                                                    }}
                                                    className="hidden sm:flex pointer-events-auto p-1.5 rounded-lg bg-black/65 backdrop-blur-md text-white/80 hover:text-[#FDE68A] hover:bg-black/85 transition-all cursor-pointer"
                                                    title="預覽卡片正面/背面"
                                                >
                                                    <Eye className="w-3.5 h-3.5" />
                                                </button>
                                            </div>

                                            <BettingGameDialog card={card} categoryName="all" disabled={isSold}>
                                                <div className="relative aspect-[2.5/3.5] w-full rounded-md sm:rounded-lg overflow-hidden bg-black/50 border border-white/[0.06] cursor-pointer">
                                                    <SafeImage 
                                                        src={card.imageUrl} 
                                                        alt={card.name} 
                                                        fill 
                                                        className="object-contain transition-transform duration-500 group-hover:scale-105" 
                                                        sizes="(max-width: 640px) 25vw, 20vw" 
                                                    />
                                                    
                                                    {isSold && (
                                                        <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-1 sm:p-2 z-10">
                                                            <XCircle className="w-4 h-4 sm:w-7 sm:h-7 text-rose-400 mb-0.5 sm:mb-1" />
                                                            <span className="text-[8px] sm:text-[10px] font-black text-white bg-rose-500/90 px-1 sm:px-2 py-0.5 rounded shadow-lg uppercase tracking-wider">
                                                                已抽出
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </BettingGameDialog>

                                            {/* 手機版 4 欄極簡價錢條（零擠壓、點擊直接開啟拼卡） */}
                                            <div className="mt-1 sm:hidden">
                                                <BettingGameDialog card={card} categoryName="all" disabled={isSold}>
                                                    <button
                                                        type="button"
                                                        disabled={isSold}
                                                        className={cn(
                                                            "w-full h-6 rounded-md text-[10px] font-black flex items-center justify-center gap-0.5 tabular-nums cursor-pointer",
                                                            isSold
                                                                ? "bg-white/[0.04] text-slate-500 border border-white/[0.06]"
                                                                : "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                                        )}
                                                    >
                                                        {isSold ? '已售' : (
                                                            <>
                                                                <span>{singleBetPrice.toLocaleString()}</span>
                                                                <DiamondIcon className="w-2.5 h-2.5 shrink-0" />
                                                            </>
                                                        )}
                                                    </button>
                                                </BettingGameDialog>
                                            </div>

                                            {/* 平板／電腦版完整資訊區 */}
                                            <div className="hidden sm:flex mt-2.5 flex-col flex-1 justify-between space-y-2">
                                                <div>
                                                    <h4 className="text-xs font-bold text-white truncate group-hover:text-[#FDE68A] transition-colors" title={card.name}>
                                                        {card.name}
                                                    </h4>
                                                    
                                                    <div className="flex items-center justify-between text-[11px] mt-1">
                                                        <span className="text-slate-400">市值:</span>
                                                        <span className="font-bold text-cyan-300 flex items-center gap-1 font-mono tabular-nums">
                                                            <DiamondIcon className="w-3.5 h-3.5" />
                                                            {card.sellPrice ? card.sellPrice.toLocaleString() : '---'}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="pt-1">
                                                    <BettingGameDialog card={card} categoryName="all" disabled={isSold}>
                                                        <Button 
                                                            disabled={isSold}
                                                            size="sm" 
                                                            className={cn(
                                                                "w-full h-8 text-xs font-black rounded-lg transition-all cursor-pointer tabular-nums",
                                                                isSold 
                                                                     ? "bg-white/[0.04] text-slate-500 border border-white/[0.06]" 
                                                                     : "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_6px_16px_rgba(245,158,11,0.25)]"
                                                            )}
                                                        >
                                                            {isSold ? '已售出' : (
                                                                <span className="flex items-center justify-center gap-1">
                                                                    拼卡 {singleBetPrice} <DiamondIcon className="w-3.5 h-3.5" />
                                                                </span>
                                                            )}
                                                        </Button>
                                                    </BettingGameDialog>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {!finalIsLoading && cardsInBetting.length === 0 && (
                                <div className="py-16 text-center flex flex-col items-center justify-center space-y-3 rounded-xl bg-black/25 border border-white/[0.06]">
                                    <Search className="w-10 h-10 text-amber-200/50" />
                                    <p className="text-sm text-slate-300 font-bold">目前沒有符合條件的拼卡項目</p>
                                    <Button variant="outline" size="sm" onClick={() => { setSearchTerm(''); setFilterTab('all'); setSelectedCategory('all'); }} className="rounded-xl border-amber-300/35 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20">
                                        重設搜尋條件
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    /* === 🎁 一體化獎品兌換專區展櫃 === */
                    <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden animate-in fade-in duration-300">
                        {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                        <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                        <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                        <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                        <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                        <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                        <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                        {/* 內嵌獎品區控制列 */}
                        <div className="relative z-10 p-3.5 sm:p-5 bg-black/35 border-b border-amber-300/15">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center justify-between sm:justify-start gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                        <WheelPrizeIcon className="w-4 h-4 text-[#FDE68A] shrink-0" />
                                        <h2 className="text-base sm:text-lg font-black text-white tracking-tight">獎品兌換專區</h2>
                                        <span className="text-xs font-mono font-black tabular-nums px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[#FDE68A]">
                                            {isLoadingPrizes ? '--' : totalActivePrizeCount} 件
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setActiveSection('cards');
                                            if (categoriesWithCounts.length > 0) {
                                                setSelectedCategory(categoriesWithCounts[0].name);
                                            }
                                        }}
                                        className="px-3 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.1] text-xs font-bold text-slate-300 hover:text-[#FDE68A] transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                        ← 返回拼卡專區
                                    </button>
                                </div>

                                <div className="flex items-center gap-2.5">
                                    <div className="relative flex-1 sm:w-56">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-amber-300/80 pointer-events-none" />
                                        <Input
                                            placeholder="搜尋獎品名稱..."
                                            className="pl-9 pr-7 h-9 bg-black/45 rounded-xl border-white/[0.1] hover:border-amber-300/45 text-xs text-white placeholder:text-slate-500"
                                            value={prizeSearchTerm}
                                            onChange={(e) => setPrizeSearchTerm(e.target.value)}
                                        />
                                        {prizeSearchTerm && (
                                            <button
                                                type="button"
                                                onClick={() => setPrizeSearchTerm('')}
                                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>

                                    {isUserAdmin && (
                                        <Button asChild size="sm" variant="outline" className="h-9 rounded-xl border-amber-300/40 text-[#FDE68A] hover:bg-amber-400/15 text-xs font-bold shrink-0">
                                            <Link href="/admin/rewards">管理獎品</Link>
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* 內嵌獎品卡片展示艙 */}
                        <div className="relative z-10 p-3.5 sm:p-6 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                            {isLoadingPrizes && Array.from({ length: 8 }).map((_, i) => (
                                <div key={i} className="aspect-[3/4.2] rounded-xl overflow-hidden">
                                    <Skeleton className="w-full h-full" />
                                </div>
                            ))}

                            {!isLoadingPrizes && redemptionItems.map((item) => {
                                const wheelSlicePoints = Math.max(1, Math.round(item.points * 0.1));

                                return (
                                    <div
                                        key={item.id}
                                        className="group relative flex flex-col rounded-xl overflow-hidden border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05] p-2.5 sm:p-3.5 transition-[border-color,background-color,transform] duration-200 hover:border-amber-300/55 hover:-translate-y-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
                                    >
                                        {/* 獎品視覺圖 (點擊預設開啟命運轉盤) */}
                                        <PrizeWheelDialog item={item} defaultMode="wheel">
                                            <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-black/50 border border-white/[0.08] cursor-pointer">
                                                <SafeImage
                                                    src={item.imageUrl}
                                                    alt={item.name}
                                                    fill
                                                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                                                    sizes="(max-width: 768px) 50vw, 25vw"
                                                />
                                                <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md border border-amber-300/40 text-[10px] font-black text-[#FDE68A] flex items-center gap-1">
                                                    <Gift className="w-3 h-3 text-[#FDE68A]" />
                                                    免運好禮
                                                </div>
                                                <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[10px] font-black text-[#120d02] shadow-md flex items-center gap-1">
                                                    <Disc3 className="w-3 h-3" />
                                                    1/10 可轉盤
                                                </div>
                                            </div>
                                        </PrizeWheelDialog>

                                        {/* 獎品名稱與價格資訊 */}
                                        <div className="mt-3 flex flex-col flex-1 justify-between space-y-3">
                                            <div className="space-y-1">
                                                <h3 className="text-xs sm:text-sm font-black text-white truncate group-hover:text-[#FDE68A] transition-colors" title={item.name}>
                                                    {item.name}
                                                </h3>
                                                {item.description && (
                                                    <p className="text-[11px] text-slate-400 line-clamp-1">
                                                        {item.description}
                                                    </p>
                                                )}

                                                <div className="pt-1.5 space-y-1">
                                                    <div className="flex items-center justify-between text-xs px-2.5 py-1 rounded-lg bg-amber-400/[0.08] border border-amber-300/25">
                                                        <span className="text-amber-200 font-semibold">轉盤單格</span>
                                                        <span className="font-code font-bold text-[#FDE68A] flex items-center gap-1 tabular-nums">
                                                            <PPlusIcon className="w-3 h-3 text-amber-300" />
                                                            {wheelSlicePoints.toLocaleString()}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between text-xs px-2.5 py-1 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                                                        <span className="text-slate-400">直接兌換</span>
                                                        <span className="font-code font-bold text-slate-200 flex items-center gap-1 tabular-nums">
                                                            <PPlusIcon className="w-3 h-3 text-amber-300" />
                                                            {item.points.toLocaleString()}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 雙玩法按鈕：命運轉盤 + 直接兌換 */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                                                <PrizeWheelDialog item={item} defaultMode="wheel">
                                                    <Button
                                                        size="sm"
                                                        className="w-full h-8 sm:h-9 text-[11px] sm:text-xs font-black rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_6px_16px_rgba(245,158,11,0.25)] cursor-pointer px-2"
                                                    >
                                                        <Disc3 className="w-3.5 h-3.5 mr-1 shrink-0" />
                                                        命運轉盤
                                                    </Button>
                                                </PrizeWheelDialog>

                                                <PrizeWheelDialog item={item} defaultMode="redeem">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="w-full h-8 sm:h-9 text-[11px] sm:text-xs font-black rounded-xl border-amber-300/35 bg-white/[0.04] hover:bg-amber-400/15 text-amber-200 hover:text-white cursor-pointer px-2"
                                                    >
                                                        <ShoppingBag className="w-3.5 h-3.5 mr-1 shrink-0 text-[#FDE68A]" />
                                                        直接兌換
                                                    </Button>
                                                </PrizeWheelDialog>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {!isLoadingPrizes && redemptionItems.length === 0 && (
                            <div className="py-16 px-4 text-center flex flex-col items-center justify-center space-y-3 rounded-xl bg-black/25 border border-white/[0.06]">
                                <Gift className="w-11 h-11 text-amber-300/60" />
                                <p className="text-sm font-bold text-slate-200">
                                    {prizeSearchTerm ? '找不到符合關鍵字的獎品' : '目前尚無上架的實體兌換獎品'}
                                </p>
                                <p className="text-xs text-slate-400 max-w-md">
                                    {prizeSearchTerm
                                        ? '請嘗試其他關鍵字或清除搜尋條件。'
                                        : '精選週邊、卡盒與實體好禮補貨準備中，敬請期待！'}
                                </p>
                                {prizeSearchTerm ? (
                                    <Button variant="outline" size="sm" onClick={() => setPrizeSearchTerm('')} className="rounded-xl border-amber-300/35 bg-amber-400/10 text-[#FDE68A]">
                                        清除搜尋
                                    </Button>
                                ) : isUserAdmin ? (
                                    <Button asChild size="sm" className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black">
                                        <Link href="/admin/rewards">前往後台新增兌換獎品</Link>
                                    </Button>
                                ) : null}
                            </div>
                        )}
                        </div>
                    </div>
                )}
                </div>
            </div>

            {/* 3D Card Preview Dialog */}
            <Dialog open={!!previewCard} onOpenChange={(open) => !open && setPreviewCard(null)}>
                <DialogContent className="max-w-[min(95vw,420px)] bg-transparent border-none p-0 flex flex-col items-center gap-6 [&>button:last-child]:hidden">
                    <DialogTitle asChild>
                        <VisuallyHidden>卡片預覽</VisuallyHidden>
                    </DialogTitle>
                    {previewCard && (
                        <div className="w-full flex flex-col items-center gap-4 bg-[#0a0f1c]/95 border border-white/[0.1] border-t-2 border-t-amber-300/65 p-6 rounded-2xl backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
                            <div className="flex items-center justify-between w-full">
                                <h3 className="text-sm font-black text-white truncate max-w-[240px]">{previewCard.name}</h3>
                                <Button variant="ghost" size="icon" className="rounded-full h-8 w-8 text-white/60 hover:text-white" onClick={() => setPreviewCard(null)}>
                                    <X className="h-4 w-4" />
                                </Button>
                            </div>
                            <div className="w-full max-w-[280px]">
                                <CardItem 
                                    name={previewCard.name} 
                                    imageUrl={previewCard.imageUrl} 
                                    backImageUrl={previewCard.backImageUrl} 
                                    imageHint={previewCard.name} 
                                    rarity="legendary" 
                                    isFlippable={true}
                                />
                            </div>
                            <p className="text-[11px] text-[#FDE68A] font-bold uppercase tracking-wider">
                                點擊卡片可 3D 翻轉查看背面
                            </p>
                            <BettingGameDialog card={previewCard} categoryName="all" disabled={soldCardIds.has(previewCard.id) || previewCard.isSold}>
                                <Button
                                    disabled={soldCardIds.has(previewCard.id) || previewCard.isSold}
                                    className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black shadow-lg disabled:opacity-50"
                                >
                                    {soldCardIds.has(previewCard.id) || previewCard.isSold ? '此卡片已被玩家抽出' : '立即進入此卡拼卡'}
                                </Button>
                            </BettingGameDialog>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
