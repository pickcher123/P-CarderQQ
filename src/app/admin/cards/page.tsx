'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { useAdminCardsDataset } from '@/lib/admin-cards-cache';
import { getActiveDrawPoolCardIds, getCardDisplayValue, isCardUnsold } from '@/lib/admin-inventory-utils';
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
        desc: '查看與管理全站所有實體卡片，支援庫存編號搜尋與批次編輯', 
        color: 'text-slate-800', 
        bg: 'bg-slate-100',
        badge: '全庫總覽',
        badgeColor: 'bg-slate-900 text-white'
    },
    { 
        id: 'draw', 
        name: '一番賞卡池資產', 
        icon: Package, 
        desc: '配置於 GodPack 一番賞卡池中的專屬實體卡片庫存', 
        color: 'text-amber-700', 
        bg: 'bg-amber-50',
        badge: '一番賞',
        badgeColor: 'bg-amber-100 text-amber-800'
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
    const [wishPackSourceIds, setWishPackSourceIds] = useState<Set<string> | null>(null);
    const [wishPackLoading, setWishPackLoading] = useState(true);
    const [wishRefreshTick, setWishRefreshTick] = useState(0);

    useEffect(() => {
        const u = user || auth?.currentUser;
        if (!u) return;
        let cancelled = false;
        setWishPackLoading(true);
        (async () => {
            try {
                const token = await u.getIdToken();
                const res = await fetch('/api/admin/wish-pack', {
                    headers: { Authorization: `Bearer ${token}` },
                });
                const json = await res.json();
                if (cancelled || !json?.success) return;
                const ids = new Set<string>();
                (Array.isArray(json.catalog) ? json.catalog : []).forEach((c: any) => {
                    if (c?.sourceCardId && c.isActive && Number(c.stock || 0) > 0 && !c.occupiedByDrawPool) {
                        ids.add(String(c.sourceCardId));
                    }
                });
                (Array.isArray(json.sharedPools) ? json.sharedPools : []).forEach((s: any) => {
                    if (
                        s?.sourceCardId &&
                        s.isActive &&
                        !s.isPoints &&
                        !s.occupiedByDrawPool &&
                        (Number(s.stock ?? 0) === -1 || Number(s.stock || 0) > 0)
                    ) {
                        ids.add(String(s.sourceCardId));
                    }
                });
                setWishPackSourceIds(ids);
            } catch {
                if (!cancelled) setWishPackSourceIds(new Set());
            } finally {
                if (!cancelled) setWishPackLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [user?.uid, auth, wishRefreshTick]);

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

    const { unsoldStats, wishPackSummary, unassignedStats } = useMemo(() => {
        const emptyBucket = { count: 0, value: 0 };
        const emptyStats = {
            draw: { ...emptyBucket },
            all: { ...emptyBucket },
        };
        if (!allCards) {
            return {
                unsoldStats: emptyStats,
                wishPackSummary: { count: 0, value: 0, loading: true },
                unassignedStats: { ...emptyBucket },
            };
        }

        const cardById = new Map<string, CardData>();
        allCards.forEach((c) => cardById.set(c.id, c));

        // 1. 僅統計「進行中、未結束、未售罄」之一番賞卡池佔用卡
        const rawActiveDrawIds = getActiveDrawPoolCardIds(cardPools);
        const drawIds = new Set<string>();
        rawActiveDrawIds.forEach((id) => {
            if (cardById.has(id)) drawIds.add(id);
        });

        // 2. 自選卡池在架卡嚴格排除「進行中一番賞佔用卡」，並以同一份 allCards 價格與售出狀態計算，確保零重疊
        const wishIds = new Set<string>();
        if (wishPackSourceIds) {
            wishPackSourceIds.forEach((id) => {
                if (cardById.has(id) && !drawIds.has(id)) {
                    wishIds.add(id);
                }
            });
        }

        const calcUnsoldFromIds = (ids: Set<string>) => {
            let count = 0;
            let value = 0;
            ids.forEach((id) => {
                const c = cardById.get(id);
                if (c && isCardUnsold(c)) {
                    count++;
                    value += getCardDisplayValue(c);
                }
            });
            return { count, value };
        };

        let allUnsoldCount = 0;
        let allUnsoldValue = 0;
        let unassignedCount = 0;
        let unassignedValue = 0;

        allCards.forEach((c) => {
            if (!isCardUnsold(c)) return;
            const val = getCardDisplayValue(c);
            allUnsoldCount++;
            allUnsoldValue += val;
            if (wishPackSourceIds && !drawIds.has(c.id) && !wishIds.has(c.id)) {
                unassignedCount++;
                unassignedValue += val;
            }
        });

        const wishStats = calcUnsoldFromIds(wishIds);

        return {
            unsoldStats: {
                draw: calcUnsoldFromIds(drawIds),
                all: { count: allUnsoldCount, value: allUnsoldValue },
            },
            wishPackSummary: {
                count: wishStats.count,
                value: wishStats.value,
                loading: wishPackLoading || isLoadingCards,
            },
            unassignedStats: {
                count: unassignedCount,
                value: unassignedValue,
            },
        };
    }, [allCards, cardPools, wishPackSourceIds, wishPackLoading, isLoadingCards]);

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
                        <CreditCard className="h-6 w-6 text-slate-700" /> 卡片總管
                    </h1>
                    <p className="mt-1 text-xs text-slate-500">
                        集中管理全站實體卡牌、一番賞卡池與自選卡池庫存。
                    </p>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                            forceRefetch();
                            setWishRefreshTick((v) => v + 1);
                        }}
                        disabled={isRefreshing || wishPackLoading}
                        variant="outline"
                        className="h-9 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold rounded-xl text-xs cursor-pointer"
                    >
                        <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", (isRefreshing || wishPackLoading) && "animate-spin")} />
                        {isRefreshing || wishPackLoading ? '同步中...' : '重新整理'}
                    </Button>
                    <Button 
                        asChild
                        size="sm"
                        className="h-9 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl text-xs"
                    >
                        <Link href="/admin/cards/scanner">
                            <UploadCloud className="mr-1.5 h-3.5 w-3.5 text-amber-400" /> AI 上架建檔
                        </Link>
                    </Button>
                </div>
            </div>

            {/* Unsold Total Value Summary */}
            <div className="rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
                        <Wallet className="h-5 w-5 text-amber-600" />
                    </div>
                    <div>
                        <p className="text-xs font-semibold text-slate-500">未售出（在庫）卡片總價值</p>
                        <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                            {isLoadingCards ? (
                                <Skeleton className="h-7 w-40" />
                            ) : (
                                <>
                                    <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                                        NT$ {unsoldStats.all.value.toLocaleString()}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                                        共 {unsoldStats.all.count.toLocaleString()} 張在庫未售
                                    </span>
                                </>
                            )}
                        </div>
                        {!isLoadingCards && !wishPackSummary.loading && (
                            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                                結構對帳：一番賞 <strong className="text-slate-800">{unsoldStats.draw.count}</strong> 張 ＋ 自選卡池 <strong className="text-slate-800">{wishPackSummary.count}</strong> 張
                                {unassignedStats.count > 0 ? (
                                    <> ＋ 未分配 <strong className="text-amber-700">{unassignedStats.count}</strong> 張（NT$ {unassignedStats.value.toLocaleString()}）</>
                                ) : null}
                            </p>
                        )}
                    </div>
                </div>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => router.push('/admin/cards/area/all')}
                    className="h-9 border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold rounded-xl text-xs px-4 shrink-0 cursor-pointer"
                >
                    查看全部在庫明細 →
                </Button>
            </div>

            {/* Area Grid Cards */}
            <div className="space-y-3">
                <h2 className="text-xs font-bold text-slate-500 tracking-wider">依區域管理庫存</h2>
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

                    {/* 自選卡池區域資產（與卡片總管共用編輯介面並即時同步） */}
                    <Card
                        onClick={() => router.push('/admin/cards/area/wish-pack')}
                        className="border-slate-200/90 hover:border-amber-400 bg-white hover:shadow-sm transition-all cursor-pointer group rounded-2xl overflow-hidden"
                    >
                        <CardContent className="p-6 flex items-center justify-between gap-4">
                            <div className="flex items-start gap-4">
                                <div className="p-3.5 rounded-2xl shrink-0 transition-transform group-hover:scale-105 bg-amber-50 text-amber-600 border border-amber-200/70">
                                    <Sparkles className="h-6 w-6" />
                                </div>
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h3 className="text-base font-black text-slate-900 group-hover:text-amber-600 transition-colors">
                                            自選卡池資產
                                        </h3>
                                        <Badge className="text-[10px] font-bold border-none bg-amber-100 text-amber-800">
                                            自選卡池
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-slate-500 font-medium line-clamp-2">
                                        新卡上傳自動依類別與金額分流至 A / B / C / D 賞，與自選卡池卡庫即時同步。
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
