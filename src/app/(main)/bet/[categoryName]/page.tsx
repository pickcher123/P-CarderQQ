'use client';

import { useState, useMemo } from 'react';
import Image from 'next/image';
import { useCollection, useFirestore, useMemoFirebase, useDoc, useUser } from '@/firebase';
import { collection, doc, serverTimestamp, increment, runTransaction, arrayUnion } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useCardTemplatesByIdsWithState } from '@/lib/pool-cards-cache';
import { 
    ArrowLeft, Search, Loader2, Info, Sparkles, XCircle, 
    X, ShieldCheck, Eye, ShoppingCart, Target, Flame, Dices, 
    Percent, Coins, Award, Layers, Package
} from 'lucide-react';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from '@/components/ui/input';
import { useParams, useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { BettingGameDialog } from '@/components/betting-game-dialog';
import { CardItem } from '@/components/card-item';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import type { UserProfile } from '@/types/user-profile';
import type { LevelBenefit } from '@/types/system';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import Link from 'next/link';
import { userLevels } from '@/components/member-level-crown';
import { SafeImage } from '@/components/safe-image';

interface CardData {
    id: string;
    name: string;
    category?: string;
    rarity?: string;
    imageUrl: string;
    backImageUrl?: string;
    imageHint?: string;
    sellPrice?: number;
    isSold?: boolean;
    dailyLimit?: number;
    minLevel?: string;
    isFeatured?: boolean;
    lockedBy?: string;
    lockedAt?: any;
    status?: string;
}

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

const DEFAULT_LEVELS = [
    { level: '新手收藏家', threshold: 0 },
    { level: '進階收藏家', threshold: 15000 },
    { level: '資深收藏家', threshold: 50000 },
    { level: '卡牌大師', threshold: 100000 },
    { level: '殿堂級玩家', threshold: 500000 },
    { level: '傳奇收藏家', threshold: 1000000 },
    { level: 'P+卡神', threshold: 2000000 },
];

function calculateLevel(totalSpent: number, benefits?: LevelBenefit[]): string {
    const levels = benefits && benefits.length > 0 ? benefits : DEFAULT_LEVELS;
    const validLevelNames = DEFAULT_LEVELS.map(l => l.level);
    const sorted = [...levels]
        .filter(l => validLevelNames.includes(l.level))
        .sort((a, b) => b.threshold - a.threshold);
    const matched = sorted.find(l => totalSpent >= l.threshold);
    return matched ? matched.level : DEFAULT_LEVELS[0].level;
}

function DirectPurchaseDialog({ card, children, categoryName }: { card: CardData; children: React.ReactNode; categoryName: string }) {
    const { user } = useUser();
    const { toast } = useToast();
    const [isProcessing, setIsProcessing] = useState(false);
    const [paymentCurrency, setPaymentCurrency] = useState<'diamond' | 'p-point'>('diamond');
    const firestore = useFirestore();
    const userProfileRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'users', user.uid) : null, [firestore, user]);
    const { data: userProfile } = useDoc<UserProfile>(userProfileRef);

    const diamondPrice = card.sellPrice || 0;
    const pPointPrice = diamondPrice * 10;

    const handlePurchase = async () => {
        if (!user || !userProfile) return;
        if (!card.sellPrice || card.sellPrice <= 0) {
            toast({ variant: 'destructive', title: '無法購買', description: '此卡片尚未設定售價。' });
            return;
        }
        const levelNames = userLevels.map(l => l.level);
        const userLevelIdx = Math.max(0, levelNames.indexOf(userProfile.userLevel || '新手收藏家'));
        const minLevelIdx = card.minLevel && card.minLevel !== '不限' && card.minLevel !== '新手收藏家'
            ? levelNames.indexOf(card.minLevel)
            : 0;
        if (minLevelIdx > 0 && userLevelIdx < minLevelIdx) {
            toast({ variant: 'destructive', title: '權限不足', description: `僅限「${card.minLevel}」以上購買。` });
            return;
        }
        setIsProcessing(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/bet/execute', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    mode: 'direct_buy',
                    cardId: card.id,
                    categoryName,
                    paymentCurrency,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '購買失敗，請稍後再試。');
            }
            toast({ title: '🎉 購買成功！', description: `《${card.name}》已成功存入您的數位收藏庫。` });
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: '購買失敗', description: e.message });
        } finally { 
            setIsProcessing(false); 
        }
    };

    return (
        <AlertDialog>
            <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
            <AlertDialogContent className="max-w-[min(95vw,460px)] rounded-[2rem] bg-slate-950 border border-white/10 text-white shadow-2xl p-6 backdrop-blur-2xl">
                <AlertDialogHeader>
                    <AlertDialogTitle className="text-center font-black text-xl font-headline text-cyan-400 flex items-center justify-center gap-2">
                        <ShoppingCart className="w-5 h-5" />
                        直接購買確認
                    </AlertDialogTitle>
                </AlertDialogHeader>
                <div className="flex flex-col items-center py-3 space-y-5">
                    <div className="w-32 aspect-[2.5/3.5] relative rounded-xl overflow-hidden bg-black/60 border border-white/10 p-1 shadow-md">
                        <SafeImage src={card.imageUrl} alt={card.name} fill className="object-contain" sizes="128px" referrerPolicy="no-referrer" />
                    </div>
                    <p className="text-sm font-bold text-center text-slate-200 px-4 truncate w-full">{card.name}</p>

                    <div className="w-full space-y-3">
                        <p className="text-[11px] font-black uppercase text-slate-400 text-center tracking-widest">選擇支付幣別</p>
                        <RadioGroup value={paymentCurrency} onValueChange={(v: any) => setPaymentCurrency(v)} className="w-full grid grid-cols-2 gap-3">
                            <div 
                                onClick={() => setPaymentCurrency('diamond')} 
                                className={cn(
                                    "p-3.5 border rounded-2xl text-center cursor-pointer transition-all flex flex-col items-center", 
                                    paymentCurrency === 'diamond' 
                                        ? 'border-amber-300/65 bg-amber-400/[0.12] shadow-[inset_0_1px_0_rgba(253,230,138,0.2)]' 
                                        : 'border-white/[0.08] bg-white/[0.03] opacity-70 hover:opacity-100 hover:border-amber-300/35'
                                )}
                            >
                                <DiamondIcon className="w-6 h-6 mb-1"/>
                                <span className="text-xs font-bold text-slate-200">鑽石支付</span>
                                <p className="text-sm font-black font-mono tabular-nums mt-1 text-cyan-300 flex items-center justify-center gap-1">
                                    {diamondPrice.toLocaleString()} <DiamondIcon className="w-3.5 h-3.5" />
                                </p>
                            </div>
                            <div 
                                onClick={() => setPaymentCurrency('p-point')} 
                                className={cn(
                                    "p-3.5 border rounded-xl text-center cursor-pointer transition-all flex flex-col items-center", 
                                    paymentCurrency === 'p-point' 
                                        ? 'border-amber-300/65 bg-amber-400/[0.12] shadow-[inset_0_1px_0_rgba(253,230,138,0.2)]' 
                                        : 'border-white/[0.08] bg-white/[0.03] opacity-70 hover:opacity-100 hover:border-amber-300/35'
                                )}
                            >
                                <PPlusIcon className="w-6 h-6 mb-1 text-[#FDE68A]"/>
                                <span className="text-xs font-bold text-slate-200">紅利 P+ 點</span>
                                <p className="text-sm font-black font-mono tabular-nums mt-1 text-[#FDE68A]">{pPointPrice.toLocaleString()} P+</p>
                            </div>
                        </RadioGroup>
                    </div>
                </div>
                <AlertDialogFooter className="gap-3">
                    <AlertDialogCancel className="h-10 rounded-xl font-bold bg-white/[0.04] border-white/[0.1] text-white hover:bg-white/[0.08]">取消</AlertDialogCancel>
                    <AlertDialogAction 
                        onClick={handlePurchase} 
                        disabled={isProcessing} 
                        className="h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black"
                    >
                        {isProcessing ? '購買中...' : '確認直購'}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

export default function BettingCategoryPage() {
    const firestore = useFirestore();
    const router = useRouter();
    const params = useParams();
    const categoryName = params.categoryName as string;
    const decodedCategory = useMemo(() => {
        try {
            return decodeURIComponent(categoryName || '');
        } catch {
            return categoryName || '';
        }
    }, [categoryName]);
    
    const [searchTerm, setSearchTerm] = useState('');
    const [filterTab, setFilterTab] = useState<'all' | 'available' | 'featured'>('all');
    const [sortOption, setSortOption] = useState<'latest' | 'price-high' | 'price-low' | 'unsold'>('latest');
    const [previewCard, setPreviewCard] = useState<CardData | null>(null);
    
    const categoriesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'bettingCategories') : null, [firestore]);
    const { data: categories } = useCollection<BettingCategory>(categoriesQuery);
    
    const currentCategoryInfo = useMemo(() => {
        if (!categories) return null;
        return categories.find(c => c.id === decodedCategory || c.name === decodedCategory);
    }, [categories, decodedCategory]);

    const targetBettingDocId = currentCategoryInfo?.id || decodedCategory;
    const bettingItemsRef = useMemoFirebase(
        () => (firestore && targetBettingDocId) ? doc(firestore, 'betting-items', targetBettingDocId) : null,
        [firestore, targetBettingDocId]
    );
    const { data: bettingItems } = useDoc<BettingItems>(bettingItemsRef);
    
    // 僅按需批次載入此分類實際包含的卡片（取代全表監聽 allCards，與 /bet 大廳共用記憶體快取）
    const { cardsMap, isLoading: isLoadingCards } = useCardTemplatesByIdsWithState(firestore, bettingItems?.allCardIds);

    // 真正屬於該卡池的卡片
    const poolCards = useMemo(() => {
        if (!bettingItems?.allCardIds) return [];
        return bettingItems.allCardIds
            .map(id => cardsMap.get(id) as CardData | undefined)
            .filter((c): c is CardData => Boolean(c));
    }, [cardsMap, bettingItems]);

    // Sold Card Set：結合 betting-items 的 soldCardIds，以及 allCards 裡真實的 isSold 與 status
    const soldCardIds = useMemo(() => {
        const set = new Set(bettingItems?.soldCardIds || []);
        poolCards.forEach(c => {
            if (c.isSold || c.status === 'sold') {
                set.add(c.id);
            }
        });
        return set;
    }, [bettingItems, poolCards]);

    const filteredCards = useMemo(() => {
        if (!poolCards.length) return [];
        let baseCards = [...poolCards];
        
        // Tab Filtering
        if (filterTab === 'available') {
            baseCards = baseCards.filter(c => !soldCardIds.has(c.id) && !c.isSold && c.status !== 'sold');
        } else if (filterTab === 'featured') {
            baseCards = baseCards.filter(c => c.isFeatured);
        }

        // Search
        if (searchTerm.trim()) {
            baseCards = baseCards.filter(c => c.name?.toLowerCase().includes(searchTerm.toLowerCase()));
        }

        // Sorting
        return baseCards.sort((a, b) => {
            if (sortOption === 'price-high') return (b.sellPrice || 0) - (a.sellPrice || 0);
            if (sortOption === 'price-low') return (a.sellPrice || 0) - (b.sellPrice || 0);
            if (sortOption === 'unsold') {
                const aSold = soldCardIds.has(a.id) || a.isSold || a.status === 'sold';
                const bSold = soldCardIds.has(b.id) || b.isSold || b.status === 'sold';
                if (aSold === bSold) return 0;
                return aSold ? 1 : -1;
            }
            return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
        });
    }, [poolCards, searchTerm, sortOption, filterTab, soldCardIds]);

    const totalPoolCount = poolCards.length;
    const soldCount = poolCards.filter(c => soldCardIds.has(c.id) || c.isSold || c.status === 'sold').length;
    const availableCount = Math.max(0, totalPoolCount - soldCount);
    const progressPercent = totalPoolCount > 0 ? Math.round((soldCount / totalPoolCount) * 100) : 0;

    return (
        <div className="min-h-screen relative overflow-hidden pb-24 text-white">
            {/* Ambient Background Lighting */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[400px] bg-gradient-to-b from-amber-500/10 via-amber-400/5 to-transparent blur-[140px] pointer-events-none -z-10" />

            <div className="container px-3.5 sm:px-6 py-4 sm:py-8 max-w-7xl mx-auto space-y-4 sm:space-y-5">
                
                {/* Top Nav & Breadcrumbs */}
                <div className="flex items-center justify-between gap-2">
                    <Link 
                        href="/bet" 
                        className="inline-flex items-center gap-2 text-xs md:text-sm font-bold text-slate-300 hover:text-[#FDE68A] transition-colors px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/[0.09] hover:border-amber-300/45 shadow-sm"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        返回拼卡大廳
                    </Link>

                    {/* Rules Dialog */}
                    <Dialog>
                        <DialogTrigger asChild>
                            <Button variant="outline" size="sm" className="h-9 px-4 rounded-xl border-white/[0.1] bg-white/[0.04] backdrop-blur-md hover:bg-amber-400/10 hover:border-amber-300/45 text-white font-bold transition-all gap-2 cursor-pointer shadow-sm">
                                <Info className="h-4 w-4 text-[#FDE68A]" />
                                <span className="text-xs tracking-wider">卡池規則說明</span>
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="rounded-2xl bg-[#0a0f1c]/95 border border-amber-300/25 border-t-2 border-t-amber-300/70 text-white max-w-2xl backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
                            <DialogHeader>
                                <DialogTitle className="text-xl md:text-2xl font-black text-[#FDE68A] flex items-center gap-2 font-headline">
                                    <Target className="w-6 h-6 text-[#FDE68A]" />
                                    拼卡規則與機制
                                </DialogTitle>
                            </DialogHeader>
                            <div className="space-y-4 py-3 text-sm text-slate-300">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                        <div className="flex items-center gap-2 text-[#FDE68A] font-bold">
                                            <Percent className="w-4 h-4" /> 1/10 命中率
                                        </div>
                                        <p className="text-xs text-slate-400">每次拼卡將自 1~10 號碼中隨機搖出 1 個幸運數字，若匹配中獎號即直接獲得該張卡片。</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                        <div className="flex items-center gap-2 text-[#FDE68A] font-bold">
                                            <Coins className="w-4 h-4" /> 雙幣自由支付
                                        </div>
                                        <p className="text-xs text-slate-400">支援鑽石 💎 與紅利點數 P+ 參與挑戰。</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                        <div className="flex items-center gap-2 text-[#FDE68A] font-bold">
                                            <Award className="w-4 h-4" /> 10% 成本博大獎
                                        </div>
                                        <p className="text-xs text-slate-400">單次拼卡費用僅需卡片標價的 10%，享受極致高期望值搏擊樂趣。</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                        <div className="flex items-center gap-2 text-emerald-400 font-bold">
                                            <ShieldCheck className="w-4 h-4" /> 實時防搶機制
                                        </div>
                                        <p className="text-xs text-slate-400">正在拼卡的卡片享有防搶保護，中獎立即撥入帳號收藏庫。</p>
                                    </div>
                                </div>
                            </div>
                        </DialogContent>
                    </Dialog>
                </div>

                {/* 一體化拼卡主題展櫃（Hero × 進度條 × 篩選列 × 卡片網格） */}
                <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                    <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                    <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                    <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                    {/* 1. 主題標題與進度艙 */}
                    <div className="relative p-5 sm:p-7 border-b border-amber-300/15 overflow-hidden">
                        <div className="absolute -top-20 -left-12 w-80 h-44 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
                        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-4 sm:gap-6">
                            <div className="space-y-1.5 sm:space-y-2 text-center md:text-left w-full md:w-auto">
                                <div className="flex items-center justify-center md:justify-start gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[11px] font-black">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        自選目標專屬卡池
                                    </span>
                                </div>
                                <h1 className="font-headline text-2xl sm:text-4xl font-black tracking-tight bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                    {currentCategoryInfo?.name || decodedCategory}
                                </h1>
                                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                                    自選喜愛神卡 · 1/10 成本極速挑戰帶走，亦支援點數直接兌換收藏
                                </p>
                            </div>

                            {/* 3 欄統計銘牌 */}
                            <div className="grid grid-cols-3 divide-x divide-amber-200/[0.09] rounded-xl bg-black/45 border border-amber-300/20 py-3 px-2 w-full md:w-auto md:min-w-[300px] shrink-0">
                                <div className="px-3 text-center">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">總卡量</span>
                                    <p className="text-lg sm:text-2xl font-black font-code tabular-nums text-white mt-0.5 leading-none">{totalPoolCount}</p>
                                </div>
                                <div className="px-3 text-center">
                                    <span className="text-[10px] font-bold text-[#FDE68A] uppercase tracking-wider block">剩餘可拼</span>
                                    <p className="text-lg sm:text-2xl font-black font-code tabular-nums text-[#FDE68A] mt-0.5 leading-none">{availableCount}</p>
                                </div>
                                <div className="px-3 text-center">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">已抽出</span>
                                    <p className="text-lg sm:text-2xl font-black font-code tabular-nums text-slate-300 mt-0.5 leading-none">{soldCount}</p>
                                </div>
                            </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="relative z-10 mt-5 pt-3.5 border-t border-white/[0.07]">
                            <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                                <span className="text-[11px] sm:text-xs">卡池抽出進度</span>
                                <span className="font-mono text-[#FDE68A] font-bold tabular-nums text-[11px] sm:text-xs">{progressPercent}%</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-black/50 border border-white/[0.06] overflow-hidden">
                                <div 
                                    className="h-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 rounded-full transition-all duration-500" 
                                    style={{ width: `${progressPercent}%` }} 
                                />
                            </div>
                        </div>
                    </div>

                    {/* 2. 內嵌篩選控制列 */}
                    <div className="relative z-10 bg-black/35 border-b border-white/[0.07] px-4 sm:px-7 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                            <Layers className="w-4 h-4 text-[#FDE68A]" />
                            <h2 className="text-sm sm:text-base font-black font-headline text-white tracking-wide tabular-nums">
                                卡池清單 ({filteredCards.length})
                            </h2>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="flex items-center p-1 rounded-xl bg-black/50 border border-white/[0.08]">
                                {[
                                    { id: 'all', label: '全部' },
                                    { id: 'available', label: '未抽出' },
                                    { id: 'featured', label: 'HOT' },
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setFilterTab(tab.id as any)}
                                        className={cn(
                                            "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                                            filterTab === tab.id
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm"
                                                : "text-slate-400 hover:text-white"
                                        )}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <Select 
                                value={sortOption} 
                                onValueChange={(val) => setSortOption(val as any)}
                            >
                                <SelectTrigger className="h-9 bg-black/45 border-white/[0.1] hover:border-amber-300/45 rounded-xl font-bold text-white text-xs w-[130px] cursor-pointer">
                                    <SelectValue placeholder="排序方式" />
                                </SelectTrigger>
                                <SelectContent className="bg-[#0a0f1c] border-white/[0.12] text-white rounded-xl">
                                    <SelectItem value="latest" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">推薦排序</SelectItem>
                                    <SelectItem value="price-high" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">價值：高至低</SelectItem>
                                    <SelectItem value="price-low" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">價值：低至高</SelectItem>
                                    <SelectItem value="unsold" className="font-bold cursor-pointer focus:bg-amber-400/15 focus:text-[#FDE68A]">未抽出優先</SelectItem>
                                </SelectContent>
                            </Select>

                            <div className="relative flex-1 sm:w-48">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                <Input 
                                    placeholder="搜尋卡片..." 
                                    className="pl-8 h-9 bg-black/45 rounded-xl border-white/[0.1] hover:border-amber-300/45 text-xs text-white placeholder:text-slate-500 focus-visible:ring-amber-300/40" 
                                    value={searchTerm} 
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>

                    {/* 3. 內嵌卡片展示艙 */}
                    <div className="relative z-10 p-4 sm:p-7 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                            {isLoadingCards ? Array.from({ length: 12 }).map((_, i) => (
                                <div key={i} className="aspect-[2.5/4] rounded-xl overflow-hidden">
                                    <Skeleton className="w-full h-full" />
                                </div>
                            )) : 
                            filteredCards.map((card) => {
                                const isSold = soldCardIds.has(card.id) || card.isSold;
                                const singleBetPrice = card.sellPrice ? Math.max(1, Math.round(card.sellPrice / 10)) : 0;
                                
                                return (
                                    <div 
                                        key={card.id} 
                                        className={cn(
                                            "group relative flex flex-col rounded-xl overflow-hidden border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05] p-2.5 transition-[border-color,background-color,transform] duration-200",
                                            "hover:border-amber-300/50 hover:-translate-y-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)]",
                                            isSold && "opacity-60 grayscale-[40%]"
                                        )}
                                    >
                                        <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between z-20 pointer-events-none">
                                            {card.isFeatured ? (
                                                <Badge className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[9px] px-1.5 py-0.5 rounded-md shadow-md border-none">
                                                    HOT
                                                </Badge>
                                            ) : <div />}

                                            <button 
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setPreviewCard(card);
                                                }}
                                                className="pointer-events-auto p-1.5 rounded-lg bg-black/65 backdrop-blur-md text-white/80 hover:text-[#FDE68A] hover:bg-black/85 transition-all cursor-pointer"
                                                title="預覽卡片正面/背面"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                            </button>
                                        </div>

                                        <BettingGameDialog card={card} categoryName={categoryName} disabled={isSold}>
                                            <div className="relative aspect-[2.5/3.5] w-full rounded-lg overflow-hidden bg-black/50 border border-white/[0.06] cursor-pointer">
                                                <SafeImage 
                                                    src={card.imageUrl} 
                                                    alt={card.name} 
                                                    fill 
                                                    className="object-contain transition-transform duration-500 group-hover:scale-105" 
                                                    sizes="(max-width: 768px) 50vw, 20vw" 
                                                />
                                                
                                                {isSold && (
                                                    <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-2 z-10">
                                                        <XCircle className="w-7 h-7 text-rose-400 mb-1" />
                                                        <span className="text-[10px] font-black text-white bg-rose-500/90 px-2 py-0.5 rounded shadow-lg uppercase tracking-wider">
                                                            已被抽出
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </BettingGameDialog>

                                        <div className="mt-2.5 flex flex-col flex-1 justify-between space-y-2">
                                            <div>
                                                <h4 className="text-xs font-bold text-white truncate group-hover:text-[#FDE68A] transition-colors" title={card.name}>
                                                    {card.name}
                                                </h4>
                                                
                                                <div className="flex items-center justify-between text-[11px] mt-1">
                                                    <span className="text-slate-400">市值:</span>
                                                    <span className="font-bold text-cyan-300 flex items-center gap-1 font-mono tabular-nums">
                                                        <DiamondIcon className="w-3 h-3" />
                                                        {card.sellPrice ? card.sellPrice.toLocaleString() : '---'}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="space-y-1.5 pt-1">
                                                <BettingGameDialog card={card} categoryName={categoryName} disabled={isSold}>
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
                                                        {isSold ? '已抽出' : (
                                                            <span className="flex items-center justify-center gap-1">
                                                                拼卡 {singleBetPrice} <DiamondIcon className="w-3.5 h-3.5" />
                                                            </span>
                                                        )}
                                                    </Button>
                                                </BettingGameDialog>

                                                {!isSold && (
                                                    <DirectPurchaseDialog card={card} categoryName={categoryName}>
                                                        <Button 
                                                            variant="outline" 
                                                            size="sm" 
                                                            className="w-full h-7 text-[10px] font-bold rounded-lg border-white/[0.1] bg-white/[0.04] hover:bg-amber-400/10 hover:border-amber-300/35 text-slate-300 hover:text-[#FDE68A] cursor-pointer flex items-center justify-center tabular-nums"
                                                        >
                                                            <ShoppingCart className="w-3 h-3 mr-1 text-slate-400" />
                                                            <span>直購 {card.sellPrice ? card.sellPrice.toLocaleString() : ''}</span>
                                                            {card.sellPrice ? <DiamondIcon className="w-3 h-3 ml-1" /> : null}
                                                        </Button>
                                                    </DirectPurchaseDialog>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {!isLoadingCards && filteredCards.length === 0 && (
                            <div className="py-16 text-center flex flex-col items-center justify-center space-y-3 rounded-xl bg-black/25 border border-white/[0.06]">
                                <Search className="w-10 h-10 text-amber-200/50" />
                                <p className="text-sm text-slate-300 font-bold">此分類目前沒有符合條件的卡片</p>
                                <Button variant="outline" size="sm" onClick={() => { setSearchTerm(''); setFilterTab('all'); }} className="rounded-xl border-amber-300/35 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20">
                                    重設搜尋條件
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* 3D Card Preview Dialog */}
            <Dialog open={!!previewCard} onOpenChange={(open) => !open && setPreviewCard(null)}>
                <DialogContent className="max-w-[min(95vw,420px)] bg-transparent border-none p-0 flex flex-col items-center gap-6 [&>button:last-child]:hidden">
                    <DialogTitle asChild>
                        <VisuallyHidden>卡片預覽</VisuallyHidden>
                    </DialogTitle>
                    {previewCard && (
                        <div className="w-full flex flex-col items-center gap-4 bg-[#0a0f1c]/95 border border-amber-300/25 border-t-2 border-t-amber-300/70 p-6 rounded-2xl backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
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
                            <BettingGameDialog card={previewCard} categoryName={categoryName} disabled={soldCardIds.has(previewCard.id) || previewCard.isSold}>
                                <Button
                                    disabled={soldCardIds.has(previewCard.id) || previewCard.isSold}
                                    className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black cursor-pointer disabled:opacity-50"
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
