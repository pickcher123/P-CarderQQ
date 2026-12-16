'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { useAdminCardsDataset } from '@/lib/admin-cards-cache';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Package, Swords, Ticket, Users2, ChevronRight, Layers, CreditCard, Plus, UploadCloud, Wallet, Lock, Unlock, KeyRound, RefreshCw, Sparkles } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface CardData {
    id: string;
    source?: string;
    isSold?: boolean;
    status?: string;
    isRecycled?: boolean;
    sellPrice?: number;
}

const AREAS = [
    { 
        id: 'all', 
        name: '全部卡片資產庫', 
        icon: Layers, 
        desc: '查看與管理全站所有卡片，支援全庫存搜尋與批次上傳', 
        color: 'text-slate-900', 
        bg: 'bg-slate-100',
        badge: '全庫總覽',
        badgeColor: 'bg-slate-900 text-white'
    },
    { 
        id: 'draw', 
        name: '抽卡區域資產', 
        icon: Package, 
        desc: '出現在轉蛋與抽卡卡池中的專屬卡片配置', 
        color: 'text-cyan-700', 
        bg: 'bg-cyan-50',
        badge: '轉蛋玩法',
        badgeColor: 'bg-cyan-100 text-cyan-800'
    },
    { 
        id: 'betting', 
        name: '拼卡區域資產', 
        icon: Swords, 
        desc: '出現在拼卡競猜專區中的卡片獎品資產', 
        color: 'text-pink-700', 
        bg: 'bg-pink-50',
        badge: '拼卡玩法',
        badgeColor: 'bg-pink-100 text-pink-800'
    },
    { 
        id: 'lucky-bag', 
        name: '福袋區域資產', 
        icon: Ticket, 
        desc: '配置為福袋專案的頭獎、貳獎或普獎卡片', 
        color: 'text-amber-700', 
        bg: 'bg-amber-50',
        badge: '福袋專案',
        badgeColor: 'bg-amber-100 text-amber-800'
    },
    { 
        id: 'group-break', 
        name: '直播團拆資產', 
        icon: Users2, 
        desc: '專供直播開盒與團拆分配的獨立卡片庫存', 
        color: 'text-emerald-700', 
        bg: 'bg-emerald-50',
        badge: '團拆項目',
        badgeColor: 'bg-emerald-100 text-emerald-800'
    },
];

const PRIVATE_VAULT_PIN = '2242';
const SESSION_UNLOCK_KEY = 'pcarder_private_vault_unlocked_v1';

export default function CardsAdminAreaListPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const auth = useAuth();
    const { user } = useUser();
    const [isPrivatePinDialogOpen, setIsPrivatePinDialogOpen] = useState(false);
    const [privatePinInput, setPrivatePinInput] = useState('');
    const [privatePinError, setPrivatePinError] = useState('');
    const [wishPackSummary, setWishPackSummary] = useState<{ count: number; value: number; loading: boolean }>({
        count: 0,
        value: 0,
        loading: true,
    });

    useEffect(() => {
        const u = user || auth?.currentUser;
        if (!u) return;
        let cancelled = false;
        (async () => {
            try {
                const token = await u.getIdToken();
                const res = await fetch('/api/admin/wish-pack', {
                    headers: { Authorization: `Bearer ${token}` },
                });
                const json = await res.json();
                if (cancelled || !json?.success) return;
                const activeCatalog = (Array.isArray(json.catalog) ? json.catalog : []).filter(
                    (c: any) => c.isActive && Number(c.stock || 0) > 0
                );
                const activeShared = (Array.isArray(json.sharedPools) ? json.sharedPools : []).filter(
                    (s: any) => s.isActive && (Number(s.stock ?? 0) === -1 || Number(s.stock || 0) > 0) && !s.isPoints
                );
                const totalCount = activeCatalog.length + activeShared.length;
                const totalValue =
                    activeCatalog.reduce((sum: number, c: any) => sum + (Number(c.value) || 0), 0) +
                    activeShared.reduce((sum: number, s: any) => sum + (Number(s.value) || 0), 0);
                setWishPackSummary({ count: totalCount, value: totalValue, loading: false });
            } catch {
                if (!cancelled) setWishPackSummary((prev) => ({ ...prev, loading: false }));
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [user?.uid, auth]);

    const handleOpenPrivateVault = () => {
        try {
            if (typeof window !== 'undefined' && sessionStorage.getItem(SESSION_UNLOCK_KEY) === 'true') {
                router.push('/admin/cards/private');
                return;
            }
        } catch {}
        setPrivatePinInput('');
        setPrivatePinError('');
        setIsPrivatePinDialogOpen(true);
    };

    const handleVerifyPrivatePin = (e: React.FormEvent) => {
        e.preventDefault();
        if (privatePinInput.trim() === PRIVATE_VAULT_PIN) {
            try {
                sessionStorage.setItem(SESSION_UNLOCK_KEY, 'true');
            } catch {}
            setIsPrivatePinDialogOpen(false);
            router.push('/admin/cards/private');
        } else {
            setPrivatePinError('密碼錯誤，請重新輸入。');
            setPrivatePinInput('');
        }
    };

    const { allCards, cardPools, bettingItems, luckBags, isLoading: isLoadingCards, isRefreshing, forceRefetch } = useAdminCardsDataset(firestore);

    const { counts, unsoldStats } = useMemo(() => {
        const emptyStats = {
            draw: { count: 0, value: 0 },
            betting: { count: 0, value: 0 },
            'lucky-bag': { count: 0, value: 0 },
            'group-break': { count: 0, value: 0 },
            all: { count: 0, value: 0 },
        };
        if (!allCards) {
            return {
                counts: { draw: 0, betting: 0, 'lucky-bag': 0, 'group-break': 0, all: 0 },
                unsoldStats: emptyStats,
            };
        }
        const cardById = new Map<string, CardData>();
        allCards.forEach(c => cardById.set(c.id, c));
        const isUnsold = (c: CardData) => !c.isSold && c.status !== 'sold';
        const safePrice = (c: CardData) => {
            const p = Number(c.sellPrice || 0);
            return Number.isFinite(p) && p > 0 ? p : 0;
        };

        const drawIds = new Set<string>();
        cardPools?.forEach(p => {
            p.cards?.forEach(c => {
                if (cardById.has(c.cardId)) drawIds.add(c.cardId);
            });
            (p as any).kujiTickets?.forEach((t: any) => {
                if (t?.cardId && cardById.has(t.cardId)) drawIds.add(t.cardId);
            });
            if (p.lastPrizeCardId && cardById.has(p.lastPrizeCardId)) {
                drawIds.add(p.lastPrizeCardId);
            }
        });

        const bettingIds = new Set<string>();
        bettingItems?.forEach(i => i.allCardIds?.forEach(id => {
            if (cardById.has(id)) bettingIds.add(id);
        }));

        const luckyBagIds = new Set<string>();
        luckBags?.forEach(b => {
            if(b.prizes?.first && cardById.has(b.prizes.first)) luckyBagIds.add(b.prizes.first);
            if(b.prizes?.second && cardById.has(b.prizes.second)) luckyBagIds.add(b.prizes.second);
            if(b.prizes?.third && cardById.has(b.prizes.third)) luckyBagIds.add(b.prizes.third);
            b.otherPrizes?.forEach(p => {
                if (cardById.has(p.cardId)) luckyBagIds.add(p.cardId);
            });
        });

        const calcUnsoldFromIds = (ids: Set<string>) => {
            let count = 0;
            let value = 0;
            ids.forEach(id => {
                const c = cardById.get(id);
                if (c && isUnsold(c)) {
                    count++;
                    value += safePrice(c);
                }
            });
            return { count, value };
        };

        const groupBreakCards = allCards.filter(c => c.source === 'group-break');
        let groupBreakUnsoldCount = 0;
        let groupBreakUnsoldValue = 0;
        groupBreakCards.forEach(c => {
            if (isUnsold(c)) {
                groupBreakUnsoldCount++;
                groupBreakUnsoldValue += safePrice(c);
            }
        });

        let allUnsoldCount = 0;
        let allUnsoldValue = 0;
        allCards.forEach(c => {
            if (isUnsold(c)) {
                allUnsoldCount++;
                allUnsoldValue += safePrice(c);
            }
        });

        return {
            counts: {
                draw: drawIds.size,
                betting: bettingIds.size,
                'lucky-bag': luckyBagIds.size,
                'group-break': groupBreakCards.length,
                all: allCards.length
            },
            unsoldStats: {
                draw: calcUnsoldFromIds(drawIds),
                betting: calcUnsoldFromIds(bettingIds),
                'lucky-bag': calcUnsoldFromIds(luckyBagIds),
                'group-break': { count: groupBreakUnsoldCount, value: groupBreakUnsoldValue },
                all: { count: allUnsoldCount, value: allUnsoldValue },
            },
        };
    }, [allCards, cardPools, bettingItems, luckBags]);

    return (
        <div className="space-y-8">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
                        <CreditCard className="h-7 w-7 text-primary" /> 卡片資產管理
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 font-medium">
                        統一管理各遊戲模組的卡牌庫存、分配狀況與批次圖片上傳。
                    </p>
                </div>
                
                <div className="flex flex-wrap items-center gap-3">
                    <Button
                        type="button"
                        onClick={() => forceRefetch()}
                        disabled={isRefreshing}
                        variant="outline"
                        className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold rounded-xl shadow-xs"
                    >
                        <RefreshCw className={cn("mr-2 h-4 w-4", isRefreshing && "animate-spin")} />
                        {isRefreshing ? '同步中...' : '重新整理'}
                    </Button>
                    <Button 
                        asChild
                        className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-white font-black rounded-xl shadow-xs"
                    >
                        <Link href="/admin/cards/scanner">
                            <UploadCloud className="mr-2 h-4 w-4" /> 上傳卡片
                        </Link>
                    </Button>
                    <Button 
                        onClick={() => router.push('/admin/cards/area/all')}
                        variant="outline"
                        className="border-slate-200 bg-white text-slate-800 hover:bg-slate-50 font-bold rounded-xl shadow-xs"
                    >
                        <Plus className="mr-2 h-4 w-4" /> 進入全部資產庫
                    </Button>
                </div>
            </div>

            {/* Unsold Total Value Summary */}
            <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-slate-800 border border-amber-300/35 p-5 sm:p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center shrink-0">
                        <Wallet className="h-6 w-6 text-amber-300" />
                    </div>
                    <div>
                        <p className="text-xs font-bold text-amber-200/90 tracking-wider">未售出（在庫）卡片總價值</p>
                        <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                            {isLoadingCards ? (
                                <Skeleton className="h-8 w-40 bg-white/10" />
                            ) : (
                                <>
                                    <span className="text-2xl sm:text-3xl font-black font-code text-amber-300 tabular-nums">
                                        NT$ {unsoldStats.all.value.toLocaleString()}
                                    </span>
                                    <span className="text-xs font-bold text-slate-300 tabular-nums">
                                        （共 {unsoldStats.all.count.toLocaleString()} 張未售出在庫）
                                    </span>
                                </>
                            )}
                        </div>
                    </div>
                </div>
                <Button
                    onClick={() => router.push('/admin/cards/area/all')}
                    className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl text-xs h-10 px-4 shrink-0"
                >
                    查看全部在庫明細
                </Button>
            </div>

            {/* Quick KPI stats */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {AREAS.map((a) => {
                    const count = counts[a.id as keyof typeof counts];
                    const areaUnsold = unsoldStats[a.id as keyof typeof unsoldStats];
                    return (
                        <div 
                            key={a.id} 
                            onClick={() => router.push(`/admin/cards/area/${a.id}`)}
                            className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-slate-300 hover:shadow-md transition-all cursor-pointer group"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider">{a.badge}</span>
                                <a.icon className={cn("h-4 w-4", a.color)} />
                            </div>
                            <div className="text-2xl font-black text-slate-900 font-code tabular-nums">
                                {isLoadingCards ? <Skeleton className="h-7 w-12" /> : count.toLocaleString()}
                            </div>
                            <p className="text-[10px] font-bold text-slate-500 mt-0.5 tabular-nums">
                                未售出 {areaUnsold.count.toLocaleString()} 張 · NT$ {areaUnsold.value.toLocaleString()}
                            </p>
                        </div>
                    );
                })}
            </div>

            {/* Area Grid Cards */}
            <div className="space-y-4">
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider">選擇管理區域</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {AREAS.map((area) => (
                        <Card 
                            key={area.id} 
                            onClick={() => router.push(`/admin/cards/area/${area.id}`)}
                            className="border-slate-200/80 hover:border-slate-300 bg-white hover:shadow-md transition-all cursor-pointer group rounded-2xl overflow-hidden"
                        >
                            <CardContent className="p-6 flex items-center justify-between gap-4">
                                <div className="flex items-start gap-4">
                                    <div className={cn("p-3.5 rounded-2xl shrink-0 transition-transform group-hover:scale-105", area.bg, area.color)}>
                                        <area.icon className="h-6 w-6" />
                                    </div>
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-base font-black text-slate-900 group-hover:text-primary transition-colors">
                                                {area.name}
                                            </h3>
                                            <Badge className={cn("text-[10px] font-bold border-none", area.badgeColor)}>
                                                {area.badge}
                                            </Badge>
                                        </div>
                                        <p className="text-xs text-slate-500 font-medium line-clamp-2">
                                            {area.desc}
                                        </p>
                                        <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-slate-700">
                                            <span>
                                                在庫未售出：
                                                {isLoadingCards ? (
                                                    <Skeleton className="h-4 w-10 inline-block ml-1" />
                                                ) : (
                                                    <span className="font-code font-black text-emerald-700 tabular-nums">
                                                        {unsoldStats[area.id as keyof typeof unsoldStats].count.toLocaleString()} 張
                                                    </span>
                                                )}
                                            </span>
                                            <span>
                                                未售總值：
                                                {isLoadingCards ? (
                                                    <Skeleton className="h-4 w-14 inline-block ml-1" />
                                                ) : (
                                                    <span className="font-code font-black text-amber-700 tabular-nums">
                                                        NT$ {unsoldStats[area.id as keyof typeof unsoldStats].value.toLocaleString()}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="h-9 w-9 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400 group-hover:text-slate-900 group-hover:bg-slate-100 shrink-0 transition-colors">
                                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                </div>
                            </CardContent>
                        </Card>
                    ))}

                    {/* 許願卡包區域資產（Wish Pack：與卡片總管共用編輯介面並即時同步） */}
                    <Card
                        onClick={() => router.push('/admin/cards/area/wish-pack')}
                        className="border-amber-300/60 hover:border-amber-400 bg-white hover:shadow-md transition-all cursor-pointer group rounded-2xl overflow-hidden"
                    >
                        <CardContent className="p-6 flex items-center justify-between gap-4">
                            <div className="flex items-start gap-4">
                                <div className="p-3.5 rounded-2xl shrink-0 transition-transform group-hover:scale-105 bg-amber-50 text-amber-600 border border-amber-200">
                                    <Sparkles className="h-6 w-6" />
                                </div>
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h3 className="text-base font-black text-slate-900 group-hover:text-amber-600 transition-colors">
                                            許願卡包資產（Wish Pack）
                                        </h3>
                                        <Badge className="text-[10px] font-black border-none bg-amber-100 text-amber-800">
                                            主打玩法
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-slate-500 font-medium line-clamp-2">
                                        新卡上傳自動依運動與價格分類至 A / B / C / D 賞，管理許願池卡庫與 RTP 設定。
                                    </p>
                                    <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-slate-700">
                                        <span>
                                            在庫未售出：
                                            {wishPackSummary.loading ? (
                                                <Skeleton className="h-4 w-10 inline-block ml-1" />
                                            ) : (
                                                <span className="font-code font-black text-emerald-700 tabular-nums">
                                                    {wishPackSummary.count.toLocaleString()} 張
                                                </span>
                                            )}
                                        </span>
                                        <span>
                                            未售總值：
                                            {wishPackSummary.loading ? (
                                                <Skeleton className="h-4 w-14 inline-block ml-1" />
                                            ) : (
                                                <span className="font-code font-black text-amber-700 tabular-nums">
                                                    NT$ {wishPackSummary.value.toLocaleString()}
                                                </span>
                                            )}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <div className="h-9 w-9 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 group-hover:bg-amber-100 shrink-0 transition-colors">
                                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                            </div>
                        </CardContent>
                    </Card>

                    {/* 私密卡庫（個人收藏・密碼 2242 保護・完全隔離不可調動） */}
                    <Card
                        onClick={handleOpenPrivateVault}
                        className="border-amber-300/60 hover:border-amber-400 bg-gradient-to-br from-[#0a0f1c] via-[#0e1528] to-[#0a0f1c] text-white hover:shadow-lg transition-all cursor-pointer group rounded-2xl overflow-hidden"
                    >
                        <CardContent className="p-6 flex items-center justify-between gap-4">
                            <div className="flex items-start gap-4">
                                <div className="p-3.5 rounded-2xl shrink-0 transition-transform group-hover:scale-105 bg-amber-400/15 border border-amber-300/35 text-[#FDE68A]">
                                    <Lock className="h-6 w-6" />
                                </div>
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h3 className="text-base font-black text-white group-hover:text-[#FDE68A] transition-colors">
                                            私密卡庫（個人收藏）
                                        </h3>
                                        <Badge className="text-[10px] font-black border border-amber-300/40 bg-amber-400/15 text-[#FDE68A]">
                                            密碼保護
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-slate-300 font-medium line-clamp-2">
                                        專屬個人私密典藏空間，獨立隔離存放，前台與後台任何玩法區域皆不可調動。
                                    </p>
                                    <div className="pt-2 flex items-center gap-2 text-xs font-bold text-amber-200/90">
                                        <KeyRound className="h-3.5 w-3.5 text-[#FDE68A]" />
                                        <span>點擊輸入密碼解鎖檢視</span>
                                    </div>
                                </div>
                            </div>
                            <div className="h-9 w-9 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-amber-200 group-hover:bg-amber-400/20 shrink-0 transition-colors">
                                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>

            {/* 私密卡庫密碼解鎖 Dialog */}
            <Dialog open={isPrivatePinDialogOpen} onOpenChange={setIsPrivatePinDialogOpen}>
                <DialogContent className="max-w-sm bg-[#0a0f1c] text-white border border-white/10 border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
                    <DialogHeader className="text-center space-y-2">
                        <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center">
                            <Lock className="w-5 h-5 text-[#FDE68A]" />
                        </div>
                        <DialogTitle className="text-lg font-black text-white text-center">
                            解鎖私密卡庫
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-400 text-center">
                            請輸入專屬密碼以進入個人私密卡牌空間。
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleVerifyPrivatePin} className="space-y-4 pt-2">
                        <div className="space-y-1.5">
                            <Input
                                type="password"
                                inputMode="numeric"
                                autoFocus
                                value={privatePinInput}
                                onChange={(e) => {
                                    setPrivatePinInput(e.target.value);
                                    if (privatePinError) setPrivatePinError('');
                                }}
                                placeholder="請輸入密碼..."
                                className="h-11 rounded-xl bg-black/40 border-white/15 focus-visible:ring-amber-300/60 text-center text-lg font-mono tracking-[0.4em] text-white"
                            />
                            {privatePinError && (
                                <p className="text-xs font-bold text-rose-400 text-center">{privatePinError}</p>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setIsPrivatePinDialogOpen(false)}
                                className="flex-1 h-10 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] text-xs font-bold"
                            >
                                取消
                            </Button>
                            <Button
                                type="submit"
                                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs"
                            >
                                <Unlock className="w-3.5 h-3.5 mr-1" />
                                確認解鎖
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
