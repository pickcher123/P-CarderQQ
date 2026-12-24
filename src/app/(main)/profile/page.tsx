'use client';

import { useState, useMemo, useEffect, useCallback } from "react";
import { useSystemConfig } from "@/components/providers/system-config-provider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
    Trophy, 
    Sparkles, 
    CalendarCheck, 
    CheckCircle2, 
    Loader2, 
    Star, 
    Gem, 
    Lock, 
    Crown, 
    Package, 
    Library, 
    ChevronRight,
    Dices,
    Zap,
    Gift,
    Truck,
    ListOrdered,
    Medal as MedalIcon,
    Users2,
    Archive,
    RefreshCw,
    Ticket,
    User as UserIcon,
    History,
    Shield,
    AlertCircle,
    Settings,
    Award,
    ShieldCheck,
    Copy,
    Check,
    Plus,
    ExternalLink,
    Flame,
    Share2,
    Search,
    MapPin,
    Mail,
    ChevronDown,
    ChevronUp,
    RotateCcw,
    Eye
} from 'lucide-react';
import { SafeImage } from "@/components/safe-image";
import { useCardTemplatesByIds } from "@/lib/pool-cards-cache";
import { PPlusIcon, DiamondIcon } from "@/components/icons";
import { computeAchievementMetrics, evaluateAchievements, type AchievementIconKey } from "@/lib/achievements-catalog";
import { RefinedPoints } from "@/components/ui/refined-points";
import dynamic from "next/dynamic";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useUser, useDoc, useFirestore, useMemoFirebase, useCollection } from "@/firebase";
import { doc, collection, increment, query, where, limit, updateDoc, serverTimestamp, orderBy, writeBatch, getDocs } from "firebase/firestore";
import { format } from 'date-fns';
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { MemberLevelCrown, userLevels } from "@/components/member-level-crown";
import type { InteractiveAchievement } from "@/components/interactive-achievement-wall";
import type { UserProfile } from "@/types/user-profile";
import type { DailyMission, UserMissionProgress } from '@/types/missions';
import type { SystemConfig } from "@/types/system";
import { getBonusMultiplier } from "@/lib/bonus-event";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, toSafeDate } from "@/lib/utils";
import { extractMemberCode } from "@/lib/member-number";
import Link from "next/link";
import { useRouter } from "next/navigation";

const PromoRedeemModal = dynamic(
    () => import('@/components/events/PromoRedeemModal').then((m) => m.PromoRedeemModal),
    { ssr: false }
);
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ProvablyFairData } from '@/lib/provably-fair';

const PurchasePointsDialog = dynamic(() => import("@/components/purchase-points-dialog").then(m => m.PurchasePointsDialog), { ssr: false });
const InteractiveHonorAtlas = dynamic(() => import("@/components/interactive-honor-atlas").then(m => m.InteractiveHonorAtlas), { ssr: false });
const VipDailyChestCard = dynamic(() => import("@/components/vip-daily-chest-card").then(m => m.VipDailyChestCard), { ssr: false });
const InteractiveAchievementWall = dynamic(() => import("@/components/interactive-achievement-wall").then(m => m.InteractiveAchievementWall), { ssr: false });
const TransactionFairnessModal = dynamic(() => import('@/components/transaction-fairness-modal').then(m => m.TransactionFairnessModal), { ssr: false });

type OrderStatus = 'pending' | 'processing' | 'shipped' | 'cancelled';

interface ShippedCard {
    cardId: string;
    rarity: string;
    isFoil: boolean;
    category: string;
}

interface ShippingOrder {
    id: string;
    userId: string;
    cardIds: ShippedCard[];
    cardCount: number;
    name: string;
    phone: string;
    address: string;
    status: OrderStatus;
    shippingMethod: '7-11' | '郵寄' | '面交自取';
    createdAt: { seconds: number };
    trackingNumber?: string;
    fee: number;
    redemptionItem?: string;
}

interface Transaction {
    id: string;
    userId: string;
    transactionDate: { seconds: number };
    amount: number;
    currency?: 'diamond' | 'p-point';
    transactionType: 'Purchase' | 'Deposit' | 'Withdrawal' | 'QuickSell' | 'Refund' | 'Issuance';
    section?: 'draw' | 'lucky-bag' | 'betting' | 'admin' | 'shipping' | 'group-break' | 'deposit' | 'arena';
    details?: string;
    provablyFair?: ProvablyFairData;
}


const statusVariant: Record<OrderStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    pending: 'destructive',
    processing: 'default',
    shipped: 'secondary',
    cancelled: 'outline',
};

const statusText: Record<string, string> = {
    pending: '待處理',
    processing: '處理中',
    shipped: '已出貨',
    redeemed: '已核銷（無法重複使用）',
    cancelled: '已取消',
};

function translateDetails(details?: string): string {
    if (typeof details !== 'string' || !details) return '-';
    
    let match = details.match(/^Draw (\d+) from pool: (.*)$/);
    if (match) return `從「${match[2]}」卡池抽 ${match[1]} 次`;
    
    match = details.match(/^Won (.*) P-Points from pool: (.*)$/);
    if (match) return `從「${match[2]}」卡池贏得 ${match[1]} P+`;
    
    match = details.match(/^Bet on (.*)\. Currency: (.*)\. Spots: \[(.*)\]\. Result: (.*)\. Win: (.*)$/);
    if (match) {
        const [, cardName, currency, spots, result, didWin] = match;
        const curName = currency === 'diamond' ? '鑽石' : 'P+';
        const winText = didWin === 'true' ? '中獎' : '未中獎';
        return `拼卡「${cardName}」(${curName})。選號: [${spots}]。結果: ${result} (${winText})`;
    }
    
    match = details.match(/^Direct purchase of card: (.*) via (.*)$/);
    if (match) {
        const [, cardName, currency] = match;
        const curName = currency === 'diamond' ? '鑽石' : 'P+';
        return `直購卡片: ${cardName} (${curName})`;
    }
    
    match = details.match(/^Purchased (\d+) spots in Luck Bag: (.*)$/);
    if (match) return `購買「${match[2]}」福袋 ${match[1]} 格`;
    
    if (details.startsWith('Refund for cancelled shipping order')) return '取消運單退款';
    
    match = details.match(/^Quick sold (\d+) cards\.$/);
    if (match) return `快速轉點 ${match[1]} 張卡片`;
    
    if (details.startsWith('快速轉點')) return details;
    if (details.startsWith('紅利兌換:')) return details;
    if (details.startsWith('運單手續費')) return '出貨運費支付';
    if (details.startsWith('線上儲值')) return details;
    if (details.startsWith('管理員手動調整')) return details;
    if (details.startsWith('獲得福袋大獎')) return details;
    if (details.startsWith('獲得福袋獎項')) return details;
    if (details.startsWith('PAYUNi TradeNo:')) return '線上儲值成功';
    
    return details;
}

function StatCard({ label, value, icon: Icon, color }: { label: string, value: number, icon: any, color: string }) {
    return (
        <div className="p-3 sm:p-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] flex items-center gap-3 transition-[background-color,border-color] duration-150">
            <div className={cn("p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] shrink-0", color)}>
                <Icon className="w-4 h-4 sm:w-5 sm:h-5 opacity-90" />
            </div>
            <div className="min-w-0">
                <p className="text-[11px] text-slate-400 truncate">{label}</p>
                <p className="text-base sm:text-lg font-black font-mono tabular-nums text-white leading-tight">{value.toLocaleString()}</p>
            </div>
        </div>
    );
}

interface LeaderboardEntry {
    id: string;
    username: string;
    userLevel: string;
    totalSpent: number;
    achievementPoints: number;
    claimedAchievementsCount: number;
}

function LeaderboardDialog({
    children,
    currentUser,
    currentUserAP,
    isUserAdmin,
}: {
    children: React.ReactNode;
    currentUser?: { id: string; username: string; userLevel: string; totalSpent: number; claimedCount: number } | null;
    currentUserAP?: number;
    isUserAdmin?: boolean;
}) {
    const firestore = useFirestore();
    const [open, setOpen] = useState(false);
    const [activeBoard, setActiveBoard] = useState<'spending' | 'achievements'>('spending');
    const [spendingRanking, setSpendingRanking] = useState<LeaderboardEntry[]>([]);
    const [achievementRanking, setAchievementRanking] = useState<LeaderboardEntry[]>([]);
    const [myRanks, setMyRanks] = useState<{ spending: number | null; achievement: number | null }>({ spending: null, achievement: null });
    const [isLoading, setIsLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const fetchLeaderboard = useCallback(async (forceRefresh = false) => {
        setIsLoading(true);
        setLoadError(null);
        try {
            const params = new URLSearchParams();
            if (currentUser?.id) params.set('uid', currentUser.id);
            if (forceRefresh) params.set('refresh', '1');

            const res = await fetch(`/api/leaderboard?${params.toString()}`);
            const data = await res.json().catch(() => ({}));

            let spendList: LeaderboardEntry[] = Array.isArray(data?.spendingRanking) ? data.spendingRanking : [];
            let achList: LeaderboardEntry[] = Array.isArray(data?.achievementRanking) ? data.achievementRanking : [];

            // 本地開發未配置 Firebase Admin 金鑰時，管理員自動改由 Firestore 客戶端回退讀取，一般會員至少顯示本人紀錄
            if (spendList.length === 0 && firestore && isUserAdmin) {
                try {
                    const snap = await getDocs(query(collection(firestore, 'users'), limit(100)));
                    const entries: LeaderboardEntry[] = snap.docs.map((d) => {
                        const u = d.data() || {};
                        return {
                            id: d.id,
                            username: String(u.username || u.displayName || '匿名收藏家'),
                            userLevel: String(u.userLevel || '新手收藏家'),
                            totalSpent: Math.max(0, Number(u.totalSpent) || 0),
                            achievementPoints: Math.max(0, Number(u.achievementPoints) || 0),
                            claimedAchievementsCount: Array.isArray(u.claimedAchievements) ? u.claimedAchievements.length : 0,
                        };
                    });
                    spendList = [...entries].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 20);
                    achList = [...entries].sort((a, b) => {
                        if (b.achievementPoints !== a.achievementPoints) return b.achievementPoints - a.achievementPoints;
                        return b.totalSpent - a.totalSpent;
                    }).slice(0, 20);
                } catch {
                    // ignore client fallback errors
                }
            }

            // 若本人有最新前端 AP，同步寫入（含未進前 20 時補入重排）以避免首次同步延遲
            if (currentUser?.id && typeof currentUserAP === 'number') {
                const existsInAch = achList.some((u) => u.id === currentUser.id);
                const mergedAch = existsInAch
                    ? achList.map((u) =>
                        u.id === currentUser.id
                            ? {
                                ...u,
                                achievementPoints: Math.max(u.achievementPoints, currentUserAP),
                                claimedAchievementsCount: Math.max(u.claimedAchievementsCount, currentUser.claimedCount),
                            }
                            : u
                    )
                    : [
                        ...achList,
                        {
                            id: currentUser.id,
                            username: currentUser.username,
                            userLevel: currentUser.userLevel,
                            totalSpent: currentUser.totalSpent,
                            achievementPoints: currentUserAP,
                            claimedAchievementsCount: currentUser.claimedCount,
                        },
                    ];

                achList = mergedAch
                    .sort((a, b) => {
                        if (b.achievementPoints !== a.achievementPoints) return b.achievementPoints - a.achievementPoints;
                        if (b.claimedAchievementsCount !== a.claimedAchievementsCount) {
                            return b.claimedAchievementsCount - a.claimedAchievementsCount;
                        }
                        return b.totalSpent - a.totalSpent;
                    })
                    .slice(0, 20);
            }

            setSpendingRanking(spendList);
            setAchievementRanking(achList);

            const spendRank = currentUser?.id ? (spendList.findIndex((u) => u.id === currentUser.id) + 1 || data?.myRanks?.spending || null) : null;
            const achRank = currentUser?.id ? (achList.findIndex((u) => u.id === currentUser.id) + 1 || data?.myRanks?.achievement || null) : null;
            setMyRanks({ spending: spendRank, achievement: achRank });
        } catch {
            setLoadError('排行榜暫時無法載入，請稍後重試。');
        } finally {
            setIsLoading(false);
        }
    }, [currentUser, currentUserAP, firestore, isUserAdmin]);

    useEffect(() => {
        if (!open) return;
        fetchLeaderboard(false);
    }, [open, fetchLeaderboard]);

    const currentList = activeBoard === 'spending' ? spendingRanking : achievementRanking;
    const topThree = currentList.slice(0, 3);
    const restList = currentList.slice(3);
    const podiumOrder = [
        topThree[1] ? { entry: topThree[1], rank: 2 } : null,
        topThree[0] ? { entry: topThree[0], rank: 1 } : null,
        topThree[2] ? { entry: topThree[2], rank: 3 } : null,
    ].filter(Boolean) as Array<{ entry: LeaderboardEntry; rank: 1 | 2 | 3 }>;

    const renderScore = (u: LeaderboardEntry) => {
        if (activeBoard === 'spending') {
            return (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-white">
                    <span>{(u.totalSpent || 0).toLocaleString()}</span>
                    <DiamondIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-[#FDE68A]">
                <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0" />
                <span>{(u.achievementPoints || 0).toLocaleString()}</span>
                <span className="text-[10px] font-bold text-amber-200/75">AP</span>
            </span>
        );
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent className="w-[calc(100vw-24px)] sm:w-full max-w-2xl max-h-[88dvh] overflow-hidden rounded-2xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/25 border-t-2 border-t-amber-300/70 p-0 gap-0 flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-white">
                <DialogHeader className="p-5 sm:p-6 pb-4 bg-black/40 border-b border-white/[0.08] shrink-0">
                    <div className="flex items-center justify-between gap-3 pr-8">
                        <div className="flex items-center gap-3">
                            <div className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                            <div className="text-left">
                                <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-black font-headline tracking-wider text-white">
                                    <Trophy className="h-5 w-5 text-[#FDE68A]" />
                                    榮耀排行榜殿堂
                                </DialogTitle>
                                <DialogDescription className="text-slate-400 text-xs mt-0.5">
                                    全站 Top 20 頂尖藏家即時榜單
                                </DialogDescription>
                            </div>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isLoading}
                            onClick={() => fetchLeaderboard(true)}
                            className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-slate-300 hover:text-[#FDE68A] cursor-pointer shrink-0"
                            title="重新整理榜單"
                        >
                            <RefreshCw className={cn('w-3.5 h-3.5 mr-1', isLoading && 'animate-spin')} />
                            更新
                        </Button>
                    </div>
                </DialogHeader>

                <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                    <div className="flex items-center justify-center gap-1.5 h-11 bg-black/40 border-b border-white/[0.08] px-4 shrink-0 text-xs font-bold text-[#FDE68A]">
                        <Gem className="h-3.5 w-3.5 text-cyan-300" />
                        <span>消費實力榜</span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-0">
                        {isLoading ? (
                            <div className="space-y-3">
                                <div className="grid grid-cols-3 gap-2.5">
                                    <Skeleton className="h-32 rounded-2xl bg-white/[0.04]" />
                                    <Skeleton className="h-36 rounded-2xl bg-amber-400/[0.06]" />
                                    <Skeleton className="h-32 rounded-2xl bg-white/[0.04]" />
                                </div>
                                {Array.from({ length: 4 }).map((_, i) => (
                                    <Skeleton key={i} className="h-14 w-full rounded-xl bg-white/[0.04]" />
                                ))}
                            </div>
                        ) : loadError ? (
                            <div className="py-12 text-center space-y-3">
                                <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
                                <p className="text-sm font-bold text-slate-300">{loadError}</p>
                                <Button size="sm" variant="outline" onClick={() => fetchLeaderboard(true)} className="rounded-xl border-amber-300/40 text-[#FDE68A]">
                                    重新載入
                                </Button>
                            </div>
                        ) : currentList.length === 0 ? (
                            <div className="py-14 text-center space-y-2.5">
                                <Trophy className="w-10 h-10 text-slate-600 mx-auto" />
                                <p className="text-sm font-bold text-slate-300">目前暫無上榜紀錄</p>
                                <p className="text-xs text-slate-500">抽卡消費後即可角逐全站消費實力榜！</p>
                            </div>
                        ) : (
                            <>
                                {/* 前三名頒獎台 Podium */}
                                {podiumOrder.length > 0 && (
                                    <div className="grid grid-cols-3 gap-2 sm:gap-3 items-end pt-2">
                                        {podiumOrder.map(({ entry, rank }) => {
                                            const isFirst = rank === 1;
                                            const isMe = currentUser?.id === entry.id;
                                            return (
                                                <div
                                                    key={entry.id}
                                                    className={cn(
                                                        'relative rounded-2xl p-3 sm:p-3.5 border flex flex-col items-center text-center gap-2 transition-colors',
                                                        isFirst
                                                            ? 'bg-gradient-to-b from-amber-400/[0.15] via-[#0a0f1c] to-[#0a0f1c] border-amber-300/55 shadow-[0_12px_32px_rgba(245,158,11,0.16)] pb-4'
                                                            : rank === 2
                                                              ? 'bg-white/[0.04] border-slate-300/25'
                                                              : 'bg-white/[0.03] border-amber-600/30'
                                                    )}
                                                >
                                                    <span
                                                        className={cn(
                                                            'px-2 py-0.5 rounded-full text-[10px] font-mono font-black border',
                                                            isFirst
                                                                ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent'
                                                                : rank === 2
                                                                  ? 'bg-slate-300/15 text-slate-200 border-slate-300/30'
                                                                  : 'bg-amber-700/25 text-amber-300 border-amber-500/35'
                                                        )}
                                                    >
                                                        NO.{rank}
                                                    </span>
                                                    <MemberLevelCrown level={entry.userLevel} size={isFirst ? 'md' : 'sm'} />
                                                    <div className="min-w-0 w-full space-y-0.5">
                                                        <p className="text-xs sm:text-sm font-black text-white truncate">
                                                            {entry.username}
                                                            {isMe && <span className="ml-1 text-[10px] text-[#FDE68A]">(我)</span>}
                                                        </p>
                                                        <p className="text-[10px] text-slate-400 truncate">{entry.userLevel}</p>
                                                    </div>
                                                    <div className="text-xs sm:text-sm">{renderScore(entry)}</div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* 第 4 ~ 20 名列表 */}
                                {restList.length > 0 && (
                                    <div className="space-y-2">
                                        {restList.map((u, idx) => {
                                            const rank = idx + 4;
                                            const isMe = currentUser?.id === u.id;
                                            return (
                                                <div
                                                    key={u.id}
                                                    className={cn(
                                                        'flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors',
                                                        isMe
                                                            ? 'bg-amber-400/[0.1] border-amber-300/45'
                                                            : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.05]'
                                                    )}
                                                >
                                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                                        <span className="w-7 text-center font-mono tabular-nums font-black text-sm text-slate-400 shrink-0">
                                                            {rank}
                                                        </span>
                                                        <MemberLevelCrown level={u.userLevel} size="sm" />
                                                        <div className="min-w-0">
                                                            <p className="font-bold text-sm text-white truncate">
                                                                {u.username}
                                                                {isMe && <span className="ml-1.5 text-[10px] font-black text-[#FDE68A]">(我)</span>}
                                                            </p>
                                                            <span className="text-[10px] text-slate-400">{u.userLevel}</span>
                                                        </div>
                                                    </div>
                                                    <div className="shrink-0 text-sm">{renderScore(u)}</div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* 底部固定：我的目前排名摘要列 */}
                {currentUser && (
                    <div className="px-5 py-3.5 bg-black/50 border-t border-amber-300/20 flex items-center justify-between gap-3 shrink-0">
                        <div className="flex items-center gap-3 min-w-0">
                            <span className="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-300/40 text-xs font-mono font-black text-[#FDE68A] tabular-nums shrink-0">
                                {(activeBoard === 'spending' ? myRanks.spending : myRanks.achievement)
                                    ? `第 ${activeBoard === 'spending' ? myRanks.spending : myRanks.achievement} 名`
                                    : '未進前 20'}
                            </span>
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">{currentUser.username}（我的成績）</p>
                                <p className="text-[10px] text-slate-400">{currentUser.userLevel}</p>
                            </div>
                        </div>
                        <div className="text-sm shrink-0">
                            {activeBoard === 'spending' ? (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-white">
                                    <span>{currentUser.totalSpent.toLocaleString()}</span>
                                    <DiamondIcon className="w-3.5 h-3.5 text-cyan-300" />
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-[#FDE68A]">
                                    <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                                    <span>{(currentUserAP ?? 0).toLocaleString()}</span>
                                    <span className="text-[10px] text-amber-200/75">AP</span>
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

function ShippingOrdersTab({ userId }: { userId: string }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isCancelling, setIsCancelling] = useState<string | null>(null);
    const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
    const [copiedTrackingId, setCopiedTrackingId] = useState<string | null>(null);
    const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'processing' | 'shipped' | 'completed' | 'cancelled'>('all');
    const [previewShippedCard, setPreviewShippedCard] = useState<{
        name: string;
        imageUrl: string;
        backImageUrl?: string;
        rarity?: string;
        tierCode?: string;
        serialNumber?: string;
        orderId: string;
    } | null>(null);
    const [showPreviewBack, setShowPreviewBack] = useState(false);

    const shippingQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'shippingOrders'), where('userId', '==', userId));
    }, [firestore, userId]);
    const { data: orders, isLoading, forceRefetch } = useCollection<ShippingOrder>(shippingQuery);
    
    const sortedOrders = useMemo(
        () => orders ? [...orders].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)) : [],
        [orders]
    );

    // 展開訂單時自動向 allCards 補查卡片名稱與正反面圖片（舊出貨單也能完整顯示卡面！）
    const expandedCardIds = useMemo(() => {
        if (!expandedOrderId) return [];
        const target = sortedOrders.find((o) => o.id === expandedOrderId);
        const rawList = Array.isArray((target as any)?.cardIds) ? (target as any).cardIds : [];
        return Array.from(
            new Set<string>(
                rawList
                    .map((c: any) => (typeof c === 'string' ? c : c?.cardId))
                    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
            )
        );
    }, [expandedOrderId, sortedOrders]);
    const shippedCardTemplatesMap = useCardTemplatesByIds(firestore, expandedCardIds);

    const statusCounts = useMemo(() => {
        const counts: Record<string, number> = { all: sortedOrders.length, pending: 0, processing: 0, shipped: 0, completed: 0, cancelled: 0 };
        sortedOrders.forEach((o) => {
            if (o.status in counts) counts[o.status]++;
        });
        return counts;
    }, [sortedOrders]);

    const filteredOrders = useMemo(
        () => statusFilter === 'all' ? sortedOrders : sortedOrders.filter((o) => o.status === statusFilter),
        [sortedOrders, statusFilter]
    );

    const handleCopyTracking = (orderId: string, tracking: string) => {
        navigator.clipboard.writeText(tracking);
        setCopiedTrackingId(orderId);
        toast({ title: '已複製物流單號', description: tracking });
        setTimeout(() => setCopiedTrackingId(null), 2000);
    };

    const handleTrack711 = (orderId: string, tracking: string) => {
        navigator.clipboard?.writeText(tracking).catch(() => {});
        setCopiedTrackingId(orderId);
        toast({ title: '已複製單號並開啟 7-11 貨態查詢', description: `請於 7-11 查詢頁面貼上單號：${tracking}` });
        setTimeout(() => setCopiedTrackingId(null), 2000);
        window.open('https://eservice.7-11.com.tw/e-tracking/search.aspx', '_blank', 'noopener,noreferrer');
    };

    const handleCancelOrder = async (order: ShippingOrder) => {
        if (!userId || order.status !== 'pending') return;
        setIsCancelling(order.id);
        setConfirmCancelId(null);
        try {
            const { getAuth } = await import('firebase/auth');
            const idToken = await getAuth().currentUser?.getIdToken();
            if (!idToken) throw new Error('請重新登入後再試。');

            const res = await fetch('/api/shipping/cancel', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${idToken}`,
                },
                body: JSON.stringify({ orderId: order.id }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '取消訂單失敗');
            }
            toast({ title: '訂單已取消', description: '運費與卡片已完整退回您的帳戶與收藏庫。' });
            if (forceRefetch) forceRefetch();
        } catch (e: any) {
            toast({ variant: 'destructive', title: '取消失敗', description: e?.message || '取消訂單失敗' });
        } finally { setIsCancelling(null); }
    };

    const statusBadgeClass = (status: string) => {
        switch (status) {
            case 'pending': return 'bg-amber-400/15 text-[#FDE68A] border-amber-300/40';
            case 'processing': return 'bg-cyan-400/15 text-cyan-300 border-cyan-300/35';
            case 'shipped': return 'bg-emerald-400/15 text-emerald-300 border-emerald-400/35';
            case 'completed': return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45';
            case 'cancelled': return 'bg-rose-500/15 text-rose-300 border-rose-400/35';
            default: return 'bg-white/[0.06] text-slate-300 border-white/[0.12]';
        }
    };

    return (
        <div className="overflow-hidden">
            {/* 頂部標題與狀態篩選列 */}
            <div className="bg-black/25 border-b border-white/[0.07] py-4 px-5 sm:px-6 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3">
                        <div className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                        <div>
                            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2 text-white">
                                <Truck className="h-4 w-4 sm:h-5 sm:w-5 text-[#FDE68A]" /> 出貨進度管理
                            </h2>
                            <p className="text-[11px] text-slate-400">
                                固定每週一、週四統一出貨 · 即時追蹤實體卡片與獎品物流狀態，待處理運單可隨時申請取消退回
                            </p>
                        </div>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-8 px-3 rounded-xl border-amber-300/35 bg-amber-400/[0.08] hover:bg-amber-400/[0.16] text-[#FDE68A] text-xs font-bold self-start sm:self-auto">
                        <Link href="/collection">
                            <Package className="w-3.5 h-3.5 mr-1.5" /> 前往收藏庫申請出貨
                        </Link>
                    </Button>
                </div>

                {/* 狀態篩選膠囊 */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {[
                        { id: 'all', label: '全部' },
                        { id: 'pending', label: '待處理' },
                        { id: 'processing', label: '備貨中' },
                        { id: 'shipped', label: '已出貨' },
                        { id: 'redeemed', label: '已核銷' },
                        { id: 'completed', label: '已完成' },
                        { id: 'cancelled', label: '已取消' },
                    ].map((tab) => {
                        const active = statusFilter === tab.id;
                        const cnt = statusCounts[tab.id] || 0;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setStatusFilter(tab.id as any)}
                                className={cn(
                                    'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer flex items-center gap-1.5 tabular-nums',
                                    active
                                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent'
                                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06]'
                                )}
                            >
                                <span>{tab.label}</span>
                                <span className={cn('text-[10px] font-mono px-1.5 rounded-full', active ? 'bg-[#120d02]/15 text-[#120d02]' : 'bg-white/[0.06] text-slate-400')}>
                                    {cnt}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 訂單列表（統一響應式卡片＋明細展開，桌機與手機皆清晰易讀） */}
            <div className="p-4 sm:p-6 space-y-3">
                {isLoading ? (
                    <div className="space-y-3">
                        <Skeleton className="h-24 w-full rounded-xl bg-white/[0.04]" />
                        <Skeleton className="h-24 w-full rounded-xl bg-white/[0.04]" />
                    </div>
                ) : filteredOrders.length === 0 ? (
                    <div className="py-12 text-center rounded-xl bg-black/25 border border-white/[0.06] space-y-3">
                        <Truck className="w-8 h-8 text-slate-600 mx-auto" />
                        <p className="text-sm font-bold text-slate-300">
                            {statusFilter === 'all' ? '目前尚無任何出貨紀錄' : '此狀態下暫無出貨單'}
                        </p>
                        <p className="text-xs text-slate-500">可前往收藏庫勾選心儀的實體球員卡申請寄送</p>
                    </div>
                ) : (
                    filteredOrders.map((order) => {
                        const rawCardList = Array.isArray((order as any).cardIds) ? (order as any).cardIds : [];
                        const isExpanded = expandedOrderId === order.id;
                        const feeVal = Number((order as any).fee || 0);

                        return (
                            <div
                                key={order.id}
                                className="rounded-xl p-4 bg-white/[0.03] border border-white/[0.08] hover:border-amber-300/25 transition-colors space-y-3"
                            >
                                {/* 頂部摘要列 */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm sm:text-base font-bold text-white">
                                                {order.redemptionItem ? `🎁 ${order.redemptionItem}` : `實體球員卡 × ${order.cardCount} 張`}
                                            </span>
                                            <Badge variant="outline" className={cn('text-[10px] font-bold', statusBadgeClass(order.status))}>
                                                {statusText[order.status] || order.status}
                                            </Badge>
                                            <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-slate-300">
                                                {order.shippingMethod || '標準寄送'} · {feeVal > 0 ? `${feeVal} 💎 運費` : '免運費'}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums flex-wrap">
                                            <span>單號 #{order.id.slice(0, 8).toUpperCase()}</span>
                                            <span>·</span>
                                            <span>{order.createdAt?.seconds ? format(new Date(order.createdAt.seconds * 1000), 'yyyy-MM-dd HH:mm') : '-'}</span>
                                        </div>
                                    </div>

                                    {/* 右側操作按鈕 */}
                                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                        {rawCardList.length > 0 && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                                                className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
                                            >
                                                <span>{isExpanded ? '收起明細' : `查看 ${rawCardList.length} 張明細`}</span>
                                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5 ml-1" /> : <ChevronDown className="w-3.5 h-3.5 ml-1" />}
                                            </Button>
                                        )}

                                        {order.status === 'pending' && !order.redemptionItem && (
                                            confirmCancelId === order.id ? (
                                                <div className="inline-flex items-center gap-1.5 bg-rose-950/60 border border-rose-400/40 rounded-lg px-2 py-1">
                                                    <span className="text-[11px] text-rose-200 font-semibold">確定取消？</span>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        onClick={() => handleCancelOrder(order)}
                                                        disabled={!!isCancelling}
                                                        className="h-6 px-2 text-[11px] bg-rose-500 hover:bg-rose-400 text-white font-bold rounded cursor-pointer"
                                                    >
                                                        {isCancelling === order.id ? '處理中' : '確認'}
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => setConfirmCancelId(null)}
                                                        className="h-6 px-2 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                                                    >
                                                        保留
                                                    </Button>
                                                </div>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setConfirmCancelId(order.id)}
                                                    disabled={!!isCancelling}
                                                    className="h-8 px-2.5 rounded-lg text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-400/20 cursor-pointer"
                                                >
                                                    取消申請
                                                </Button>
                                            )
                                        )}
                                    </div>
                                </div>

                                {/* 收件資訊與物流單號列 */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2.5 border-t border-white/[0.06] text-xs">
                                    <div className="flex items-start gap-2 text-slate-300 bg-black/30 rounded-lg px-3 py-2 border border-white/[0.05]">
                                        <MapPin className="w-3.5 h-3.5 text-[#FDE68A] shrink-0 mt-0.5" />
                                        <div className="min-w-0 space-y-0.5">
                                            <p className="text-[11px] text-slate-400">
                                                收件人：<span className="text-slate-200 font-semibold">{(order as any).name || '-'}</span>
                                                {(order as any).phone ? ` · ${(order as any).phone}` : ''}
                                            </p>
                                            <p className="text-[11px] text-slate-300 break-all">{(order as any).address || '尚未填寫地址'}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 bg-black/30 rounded-lg px-3 py-2 border border-white/[0.05]">
                                        <div className="text-[11px] font-mono tabular-nums truncate">
                                            <span className="text-slate-400 mr-1.5">物流單號</span>
                                            {order.trackingNumber ? (
                                                <span className="text-[#FDE68A] font-bold">{order.trackingNumber}</span>
                                            ) : (
                                                <span className="text-slate-500">尚未產生單號</span>
                                            )}
                                        </div>
                                        {order.trackingNumber && (
                                            <div className="flex items-center gap-2 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopyTracking(order.id, order.trackingNumber!)}
                                                    className="text-[11px] text-amber-200 hover:text-[#FDE68A] flex items-center gap-1 cursor-pointer"
                                                >
                                                    {copiedTrackingId === order.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                                    <span>{copiedTrackingId === order.id ? '已複製' : '複製'}</span>
                                                </button>
                                                {order.shippingMethod === '7-11' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleTrack711(order.id, order.trackingNumber!)}
                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-300/15 hover:bg-amber-300/25 border border-amber-300/40 text-[10px] font-bold text-[#FDE68A] cursor-pointer transition-colors"
                                                    >
                                                        <span>查 7-11 貨態</span>
                                                        <ExternalLink className="w-2.5 h-2.5" />
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* 展開卡片清單（含縮圖，點擊可放大檢視正反面大圖） */}
                                {isExpanded && rawCardList.length > 0 && (
                                    <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11px] font-bold text-slate-400">
                                                本筆出貨包含卡片（點擊卡片可放大檢視圖片）：
                                            </p>
                                            <span className="text-[10px] font-mono text-amber-200/80 tabular-nums">
                                                共 {rawCardList.length} 張
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto overscroll-contain pr-1">
                                            {rawCardList.map((c: any, idx: number) => {
                                                const cid = typeof c === 'string' ? c : c?.cardId;
                                                const tpl = cid ? (shippedCardTemplatesMap.get(cid) as any) : null;
                                                const displayName = c?.name || tpl?.name || `球員卡 (${String(cid || '').slice(0, 8)})`;
                                                const displayImage = c?.imageUrl || tpl?.imageUrl || '';
                                                const displayBackImage = c?.backImageUrl || tpl?.backImageUrl || '';
                                                const displayRarity = c?.rarity || tpl?.rarity || '';
                                                const displayTier = c?.tierCode || '';
                                                const displaySerial = c?.serialNumber || '';

                                                return (
                                                    <button
                                                        key={`${cid || idx}-${idx}`}
                                                        type="button"
                                                        onClick={() => {
                                                            setShowPreviewBack(false);
                                                            setPreviewShippedCard({
                                                                name: displayName,
                                                                imageUrl: displayImage,
                                                                backImageUrl: displayBackImage || undefined,
                                                                rarity: displayRarity || undefined,
                                                                tierCode: displayTier || undefined,
                                                                serialNumber: displaySerial || undefined,
                                                                orderId: order.id,
                                                            });
                                                        }}
                                                        className="group flex items-center gap-3 p-2 rounded-xl bg-black/40 hover:bg-amber-400/[0.08] border border-white/[0.07] hover:border-amber-300/45 text-left transition-all cursor-pointer"
                                                    >
                                                        <div className="relative w-11 h-14 rounded-lg overflow-hidden bg-[#070b14] border border-white/10 shrink-0 flex items-center justify-center">
                                                            {displayImage ? (
                                                                <SafeImage
                                                                    src={displayImage}
                                                                    alt={displayName}
                                                                    fill
                                                                    sizes="48px"
                                                                    className="object-contain p-0.5 group-hover:scale-105 transition-transform"
                                                                />
                                                            ) : (
                                                                <Package className="w-4 h-4 text-slate-600" />
                                                            )}
                                                        </div>
                                                        <div className="min-w-0 flex-1 space-y-1">
                                                            <p className="text-xs font-bold text-slate-100 group-hover:text-[#FDE68A] transition-colors line-clamp-2 leading-snug">
                                                                {displayName}
                                                            </p>
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                {displayTier && (
                                                                    <span className="text-[9.5px] font-black px-1.5 py-0.2 rounded bg-amber-400/15 border border-amber-300/35 text-[#FDE68A]">
                                                                        {displayTier} 賞
                                                                    </span>
                                                                )}
                                                                {displayRarity && (
                                                                    <span className="text-[9.5px] font-mono text-amber-200/80 uppercase">
                                                                        {displayRarity}
                                                                    </span>
                                                                )}
                                                                <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 group-hover:text-amber-200 ml-auto">
                                                                    <Eye className="w-3 h-3" />
                                                                    <span>看圖</span>
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            {/* 出貨卡片高解析預覽彈窗（支援正／背面切換） */}
            <Dialog
                open={Boolean(previewShippedCard)}
                onOpenChange={(open) => {
                    if (!open) {
                        setPreviewShippedCard(null);
                        setShowPreviewBack(false);
                    }
                }}
            >
                <DialogContent className="w-[calc(100vw-24px)] max-w-md rounded-2xl bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/35 shadow-[0_24px_64px_rgba(0,0,0,0.9)] text-white p-5">
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />
                    <DialogHeader className="text-left space-y-1 pr-8">
                        <DialogTitle className="text-sm sm:text-base font-black text-white leading-snug">
                            {previewShippedCard?.name}
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-slate-400 font-mono flex items-center gap-2 flex-wrap">
                            <span>出貨單號 #{previewShippedCard?.orderId.slice(0, 8).toUpperCase()}</span>
                            {previewShippedCard?.serialNumber && (
                                <>
                                    <span>·</span>
                                    <span>#{previewShippedCard.serialNumber}</span>
                                </>
                            )}
                            {previewShippedCard?.rarity && (
                                <span className="text-[#FDE68A] uppercase font-bold">{previewShippedCard.rarity}</span>
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="relative w-full aspect-[3/4] max-h-[58vh] rounded-xl overflow-hidden bg-[#060912] border border-white/[0.08] flex items-center justify-center p-3">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(253,230,138,0.1),transparent_70%)] pointer-events-none" />
                        {(showPreviewBack && previewShippedCard?.backImageUrl) || previewShippedCard?.imageUrl ? (
                            <SafeImage
                                src={(showPreviewBack && previewShippedCard?.backImageUrl) ? previewShippedCard.backImageUrl : (previewShippedCard?.imageUrl || '')}
                                alt={previewShippedCard?.name || '出貨卡片'}
                                fill
                                sizes="(max-width: 640px) 90vw, 420px"
                                className="object-contain p-3 relative z-10"
                            />
                        ) : (
                            <div className="text-center space-y-2 text-slate-500">
                                <Package className="w-10 h-10 mx-auto opacity-40" />
                                <p className="text-xs">暫無此卡片圖片</p>
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                        {previewShippedCard?.backImageUrl ? (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setShowPreviewBack((prev) => !prev)}
                                className="h-9 px-3.5 rounded-xl border-amber-300/40 bg-amber-400/10 hover:bg-amber-400/20 text-[#FDE68A] text-xs font-bold gap-1.5 cursor-pointer"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{showPreviewBack ? '切換回正面' : '翻看卡片背面'}</span>
                            </Button>
                        ) : (
                            <span className="text-[11px] text-slate-500">實體現貨核對無誤</span>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                                setPreviewShippedCard(null);
                                setShowPreviewBack(false);
                            }}
                            className="h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs cursor-pointer"
                        >
                            關閉預覽
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function TransactionsTab({ transactions, isLoading }: { transactions: Transaction[] | null; isLoading: boolean }) {
    const [categoryFilter, setCategoryFilter] = useState<'all' | 'draw' | 'betting' | 'recycle' | 'reward' | 'other'>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [visibleLimit, setVisibleLimit] = useState(30);

    const getTxCategory = (tx: Transaction): 'draw' | 'betting' | 'recycle' | 'reward' | 'other' => {
        const sec = String(tx.section || '');
        const typ = String(tx.transactionType || '');
        if (sec === 'draw' || typ === 'Draw') return 'draw';
        if (sec === 'betting' || sec === 'betting-direct') return 'betting';
        if (typ === 'QuickSell') return 'recycle';
        if (typ === 'Deposit' || typ === 'Reward' || typ === 'Refund' || sec === 'achievement' || sec === 'admin') return 'reward';
        return 'other';
    };

    const getTxBadge = (cat: string) => {
        switch (cat) {
            case 'draw': return { label: '抽卡', cls: 'bg-amber-400/12 text-[#FDE68A] border-amber-300/35' };
            case 'betting': return { label: '拼卡', cls: 'bg-cyan-400/10 text-cyan-200 border-cyan-300/30' };
            case 'recycle': return { label: '轉點', cls: 'bg-emerald-400/12 text-emerald-300 border-emerald-400/30' };
            case 'reward': return { label: '入帳/獎勵', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35' };
            default: return { label: '其他', cls: 'bg-white/[0.06] text-slate-300 border-white/[0.12]' };
        }
    };

    const filteredSorted = useMemo(() => {
        if (!transactions) return [];
        const q = searchQuery.trim().toLowerCase();
        return [...transactions]
            .filter((tx) => {
                if (categoryFilter !== 'all' && getTxCategory(tx) !== categoryFilter) return false;
                if (q) {
                    const text = `${translateDetails(tx.details)} ${tx.section || ''} ${tx.transactionType || ''}`.toLowerCase();
                    if (!text.includes(q)) return false;
                }
                return true;
            })
            .sort((a, b) => (b.transactionDate?.seconds || 0) - (a.transactionDate?.seconds || 0));
    }, [transactions, categoryFilter, searchQuery]);

    const visibleTx = useMemo(() => filteredSorted.slice(0, visibleLimit), [filteredSorted, visibleLimit]);

    const summaryStats = useMemo(() => {
        let diamondNet = 0;
        let pplusNet = 0;
        filteredSorted.forEach((tx) => {
            const amt = Number(tx.amount || 0);
            const cur = String(tx.currency || '');
            if (cur === 'p-point') pplusNet += amt;
            else if (cur !== 'free_ticket' && cur !== 'event_ticket') diamondNet += amt;
        });
        return { count: filteredSorted.length, diamondNet, pplusNet };
    }, [filteredSorted]);

    return (
        <div className="overflow-hidden">
            {/* 頂部標題、篩選與統計列 */}
            <div className="bg-black/25 border-b border-white/[0.07] py-4 px-5 sm:px-6 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3">
                        <div className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                        <div>
                            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2 text-white">
                                <History className="h-4 w-4 sm:h-5 sm:w-5 text-[#FDE68A]" /> 帳務交易明細
                            </h2>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                                共篩選 <span className="text-white font-semibold">{summaryStats.count}</span> 筆 · 鑽石淨變動{' '}
                                <span className={summaryStats.diamondNet >= 0 ? 'text-emerald-400 font-bold' : 'text-cyan-300 font-bold'}>
                                    {summaryStats.diamondNet > 0 ? '+' : ''}{summaryStats.diamondNet.toLocaleString()}
                                </span>{' '}
                                · P+ 淨變動{' '}
                                <span className={summaryStats.pplusNet >= 0 ? 'text-emerald-400 font-bold' : 'text-[#FDE68A] font-bold'}>
                                    {summaryStats.pplusNet > 0 ? '+' : ''}{summaryStats.pplusNet.toLocaleString()}
                                </span>
                            </p>
                        </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-bold bg-emerald-950/40 border border-emerald-500/30 px-2.5 py-1 rounded-full self-start sm:self-auto">
                        <Shield className="w-3.5 h-3.5 shrink-0" />
                        <span>SHA-256 公平驗證 × Base 公鏈存證</span>
                    </div>
                </div>

                {/* 篩選膠囊 + 搜尋框 */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {[
                            { id: 'all', label: '全部' },
                            { id: 'draw', label: '抽卡' },
                            { id: 'recycle', label: '轉點收入' },
                            { id: 'reward', label: '儲值 / 獎勵' },
                            { id: 'other', label: '出貨 / 其他' },
                        ].map((tab) => {
                            const active = categoryFilter === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setCategoryFilter(tab.id as any);
                                        setVisibleLimit(30);
                                    }}
                                    className={cn(
                                        'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer',
                                        active
                                            ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent'
                                            : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06]'
                                    )}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="relative w-full md:w-56 shrink-0">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <Input
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setVisibleLimit(30);
                            }}
                            placeholder="搜尋卡池、卡片或備註..."
                            className="h-9 pl-8 rounded-xl bg-black/40 border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus-visible:ring-amber-300/40"
                        />
                    </div>
                </div>
            </div>

            <div>
                {/* 手機版卡片視圖 (< md) */}
                <div className="md:hidden divide-y divide-white/[0.06]">
                    {isLoading ? (
                        <div className="p-4 space-y-3">
                            <Skeleton className="h-16 w-full rounded-xl bg-white/[0.04]" />
                            <Skeleton className="h-16 w-full rounded-xl bg-white/[0.04]" />
                        </div>
                    ) : visibleTx.length === 0 ? (
                        <div className="h-32 flex items-center justify-center text-slate-400 text-xs">
                            查無符合條件的交易紀錄
                        </div>
                    ) : (
                        visibleTx.map(tx => {
                            const cat = getTxCategory(tx);
                            const badge = getTxBadge(cat);
                            const isGameTx = Boolean((tx as any).provablyFair) || tx.section === 'betting' || tx.section === 'draw' || tx.section === 'lucky-bag' ||
                                (String(tx.section) === 'wish-pack' && String(tx.transactionType) !== 'Reward') ||
                                (tx.details && (tx.details.includes('拼卡') || tx.details.includes('抽卡') || tx.details.includes('連抽') || tx.details.includes('福袋') || tx.details.includes('許願自組卡包')));

                            return (
                                <div key={tx.id} className="p-3.5 space-y-2 hover:bg-white/[0.02] transition-colors">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="space-y-1 flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className={cn('text-[10px] font-bold px-1.5 py-0.2 rounded-full border shrink-0', badge.cls)}>
                                                    {badge.label}
                                                </span>
                                                <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                                                    {tx.transactionDate?.seconds ? format(new Date(tx.transactionDate.seconds * 1000), 'yyyy-MM-dd HH:mm') : '-'}
                                                </span>
                                            </div>
                                            <div className="text-xs font-semibold text-slate-200 line-clamp-2 leading-relaxed">
                                                {translateDetails(tx.details)}
                                            </div>
                                        </div>
                                        <div className={cn("font-mono tabular-nums text-sm font-black shrink-0", Number(tx.amount || 0) > 0 ? "text-emerald-400" : "text-white")}>
                                            <div className="flex items-center gap-1 justify-end">
                                                {Number(tx.amount || 0) > 0 ? '+' : ''}{Number(tx.amount || 0).toLocaleString()}
                                                {tx.currency === 'p-point' ? <PPlusIcon className="h-3 w-3 text-amber-300" /> : <DiamondIcon className="h-3 w-3 text-cyan-300"/>}
                                            </div>
                                        </div>
                                    </div>

                                    {isGameTx && (
                                        <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06] text-[11px]">
                                            <span className="text-[10px] text-slate-400 flex items-center gap-1">
                                                <Shield className="w-3 h-3 text-emerald-400" />
                                                <span>開獎防偽數據</span>
                                            </span>
                                            <TransactionFairnessModal transaction={tx} />
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>

                {/* 桌面版表格視圖 (>= md) */}
                <div className="hidden md:block overflow-x-auto custom-scrollbar">
                    <Table className="min-w-full">
                        <TableHeader className="bg-black/30">
                            <TableRow className="border-white/[0.08]">
                                <TableHead className="pl-6 w-24 text-slate-300">類型</TableHead>
                                <TableHead className="text-slate-300">詳情內容</TableHead>
                                <TableHead className="text-slate-300">變動金額</TableHead>
                                <TableHead className="text-center text-slate-300">開獎防偽</TableHead>
                                <TableHead className="pr-6 text-right text-slate-300">交易時間</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? <TableRow><TableCell colSpan={5} className="p-6"><Skeleton className="h-10 w-full bg-white/[0.04]"/></TableCell></TableRow> :
                            visibleTx.map(tx => {
                                const cat = getTxCategory(tx);
                                const badge = getTxBadge(cat);
                                const isGameTx = Boolean((tx as any).provablyFair) || tx.section === 'betting' || tx.section === 'draw' || tx.section === 'lucky-bag' ||
                                    (String(tx.section) === 'wish-pack' && String(tx.transactionType) !== 'Reward') ||
                                    (tx.details && (tx.details.includes('拼卡') || tx.details.includes('抽卡') || tx.details.includes('連抽') || tx.details.includes('福袋') || tx.details.includes('許願自組卡包')));

                                return (
                                    <TableRow key={tx.id} className="border-white/[0.06] hover:bg-white/[0.03] transition-colors">
                                        <TableCell className="pl-6">
                                            <span className={cn('inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap', badge.cls)}>
                                                {badge.label}
                                            </span>
                                        </TableCell>
                                        <TableCell className="text-xs max-w-[340px] truncate leading-relaxed text-slate-200" title={translateDetails(tx.details)}>
                                            {translateDetails(tx.details)}
                                        </TableCell>
                                        <TableCell className={cn("font-mono tabular-nums text-sm font-black", Number(tx.amount || 0) > 0 ? "text-emerald-400" : "text-white")}>
                                            <div className="flex items-center gap-1">
                                                {Number(tx.amount || 0) > 0 ? '+' : ''}{Number(tx.amount || 0).toLocaleString()}
                                                {tx.currency === 'p-point' ? <PPlusIcon className="h-3.5 w-3.5 text-amber-300" /> : <DiamondIcon className="h-3.5 w-3.5 text-cyan-300"/>}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-center py-2">
                                            {isGameTx ? (
                                                <TransactionFairnessModal transaction={tx} />
                                            ) : (
                                                <span className="text-[10px] text-slate-500 font-mono">-</span>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-xs text-slate-400 font-mono tabular-nums pr-6 text-right">
                                            {tx.transactionDate?.seconds ? format(new Date(tx.transactionDate.seconds * 1000), 'yyyy-MM-dd HH:mm') : '-'}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                            {!isLoading && visibleTx.length === 0 && (
                                <TableRow><TableCell colSpan={5} className="h-32 text-center text-slate-400">查無符合條件的交易紀錄</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>

                {/* 載入更多按鈕 */}
                {!isLoading && filteredSorted.length > visibleLimit && (
                    <div className="p-4 border-t border-white/[0.06] flex justify-center">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setVisibleLimit((prev) => prev + 30)}
                            className="h-9 px-5 rounded-xl border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-slate-200 cursor-pointer tabular-nums"
                        >
                            載入更多紀錄（尚餘 {filteredSorted.length - visibleLimit} 筆）
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}

// 依 UID 隔離的模組級記憶體快取：切換分頁回到會員中心時 0ms 秒開，不顯示整頁轉圈
const cachedProfileByUid = new Map<string, UserProfile>();
const cachedProfileUserCardsByUid = new Map<string, any[]>();
const cachedProfileTransactionsByUid = new Map<string, Transaction[]>();

export default function UnifiedMemberCenterPage() {
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
    const router = useRouter();
    const { toast } = useToast();
    const [isMounted, setIsMounted] = useState(false);
    const [isRedeemModalOpen, setIsRedeemModalOpen] = useState(false);
    
    useEffect(() => {
        setIsMounted(true);
    }, []);

    const userProfileRef = useMemoFirebase(() => (firestore && user && isMounted) ? doc(firestore, "users", user.uid) : null, [firestore, user, isMounted]);
    const { data: liveUserProfile, isLoading: isProfileLoadingRaw, error: profileError } = useDoc<UserProfile>(userProfileRef);
    const userProfile = useMemo(() => {
        if (!user?.uid) return null;
        if (liveUserProfile) {
            cachedProfileByUid.set(user.uid, liveUserProfile);
            return liveUserProfile;
        }
        return cachedProfileByUid.get(user.uid) ?? null;
    }, [liveUserProfile, user?.uid]);
    const isProfileLoading = isProfileLoadingRaw && userProfile === null;

    const { isAdmin: isHookAdmin, isSuperAdmin } = useIsAdmin();
    const isUserAdmin = Boolean(isHookAdmin || isSuperAdmin || userProfile?.role?.toLowerCase() === 'admin' || userProfile?.isAdmin === true);

    const { systemConfig } = useSystemConfig();

    const userCardsQuery = useMemoFirebase(() => (firestore && user?.uid && isMounted) ? collection(firestore, 'users', user.uid, 'userCards') : null, [firestore, user, isMounted]);
    const { data: liveUserCards } = useCollection(userCardsQuery);
    const userCards = useMemo(() => {
        if (!user?.uid) return null;
        if (liveUserCards) {
            cachedProfileUserCardsByUid.set(user.uid, liveUserCards);
            return liveUserCards;
        }
        return cachedProfileUserCardsByUid.get(user.uid) ?? null;
    }, [liveUserCards, user?.uid]);
    
    const txQuery = useMemoFirebase(() => (firestore && user?.uid && isMounted) ? query(collection(firestore, 'transactions'), where('userId', '==', user.uid), limit(200)) : null, [firestore, user, isMounted]);
    const { data: liveTransactions, isLoading: isTxLoadingRaw } = useCollection<Transaction>(txQuery);
    const allTransactions = useMemo(() => {
        if (!user?.uid) return null;
        if (liveTransactions) {
            cachedProfileTransactionsByUid.set(user.uid, liveTransactions);
            return liveTransactions;
        }
        return cachedProfileTransactionsByUid.get(user.uid) ?? null;
    }, [liveTransactions, user?.uid]);
    const isTxLoading = isTxLoadingRaw && allTransactions === null;
    
    const [username, setUsername] = useState('');
    const [realName, setRealName] = useState('');
    const [phone, setPhone] = useState('');
    const [address, setAddress] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [isCopiedUid, setIsCopiedUid] = useState(false);
    const [isCopiedMemberNo, setIsCopiedMemberNo] = useState(false);
    const [activeTab, setActiveTab] = useState<string>('vip');

    useEffect(() => {
        if (userProfile) {
            setUsername(userProfile.username || '');
            setRealName(userProfile.realName || '');
            setPhone(userProfile.phone || '');
            setAddress(userProfile.address || ''); 
        }
    }, [userProfile]);

    useEffect(() => {
        if (isMounted && !isUserLoading && !user) router.push('/login');
    }, [isMounted, isUserLoading, user, router]);

    const stats = useMemo(() => {
        if (!userCards || !allTransactions || !userProfile) return { legends: 0, draws: 0, bets: 0, maxAdminGift: 0, foils: 0, luckyBags: 0, groupBreaks: 0, quickSells: 0, daysJoined: 0 };
        
        const adminGifts = allTransactions.filter(t => t.section === 'admin' && t.transactionType === 'Deposit').map(t => t.amount);
        
        let daysJoined = 0;
        if (userProfile.createdAt) {
            const createdDate = toSafeDate(userProfile.createdAt);
            if (createdDate) {
                const now = new Date();
                const diffTime = Math.abs(now.getTime() - createdDate.getTime());
                daysJoined = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            }
        }

        return { 
            legends: userCards.filter(c => c.rarity === 'legendary').length, 
            draws: allTransactions.filter(t => t.section === 'draw').length, 
            bets: allTransactions.filter(t => t.section === 'betting').length, 
            maxAdminGift: adminGifts.length > 0 ? Math.max(...adminGifts) : 0,
            foils: userCards.filter(c => c.isFoil).length,
            luckyBags: allTransactions.filter(t => t.section === 'lucky-bag').length,
            groupBreaks: allTransactions.filter(t => t.section === 'group-break').length,
            quickSells: allTransactions.filter(t => t.transactionType === 'QuickSell').length,
            daysJoined,
        };
    }, [userCards, allTransactions, userProfile]);

    const achievementIconMap: Record<AchievementIconKey, React.ElementType> = useMemo(() => ({
        package: Package,
        library: Library,
        archive: Archive,
        crown: Crown,
        sparkles: Sparkles,
        trophy: Trophy,
        zap: Zap,
        dices: Dices,
        ticket: Ticket,
        users: Users2,
        refresh: RefreshCw,
        gem: Gem,
        pplus: PPlusIcon,
        flame: Flame,
        award: Award,
        share: Share2,
    }), []);

    // 榮耀成就已下線，停用耗效能的即時成就計算與 Firestore 寫入
    const currentUnlockedAP = 0;

    const leaderboardCurrentUser = useMemo(() => {
        if (!userProfile) return undefined;
        return {
            id: userProfile.id,
            username: userProfile.username || '收藏家',
            userLevel: userProfile.userLevel || '新手收藏家',
            totalSpent: Number(userProfile.totalSpent || 0),
            claimedCount: 0,
        };
    }, [userProfile]);

    const handleClaimAchievement = useCallback(async (achievementId: string): Promise<boolean> => {
        if (!user) return false;
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/achievements/claim', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ achievementId }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '領取成就獎勵失敗');
            }
            toast({
                title: '成就獎勵已入帳！',
                description: `成功領取 +${Number(data.totalRewardPPoints || 0).toLocaleString()} P+ 紅利點數。`,
            });
            return true;
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: '領取失敗',
                description: err?.message || '請稍後再試。',
            });
            return false;
        }
    }, [user, toast]);

    const handleClaimAllAchievements = useCallback(async (): Promise<boolean> => {
        if (!user) return false;
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/achievements/claim', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ claimAll: true }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '一鍵領取失敗');
            }
            toast({
                title: `已領取 ${Array.isArray(data.claimedIds) ? data.claimedIds.length : 1} 項成就獎勵！`,
                description: `共入帳 +${Number(data.totalRewardPPoints || 0).toLocaleString()} P+ 紅利點數！`,
            });
            return true;
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: '領取失敗',
                description: err?.message || '請稍後再試。',
            });
            return false;
        }
    }, [user, toast]);

    const handleUpdateShowcaseAchievements = useCallback(async (ids: string[]) => {
        if (!userProfileRef) return;
        try {
            await updateDoc(userProfileRef, { showcaseAchievements: ids.slice(0, 3) });
        } catch {
            // fallback: localStorage already persisted
        }
    }, [userProfileRef]);

    const handleSaveChanges = async () => {
        if (!userProfileRef || !userProfile || !firestore || !user || isSaving) return;
        
        const trimmedUsername = username.trim();
        if (trimmedUsername.length < 2 || trimmedUsername.length > 12) {
            toast({ variant: "destructive", title: "修改失敗", description: "會員名稱長度限定為 2 ~ 12 個字。" });
            return;
        }

        setIsSaving(true);
        try {
            const updates: any = { realName, phone, address };
            
            if (trimmedUsername !== userProfile.username) {
                if (userProfile.hasChangedUsername) {
                    toast({ variant: "destructive", title: "修改失敗", description: "會員名稱僅限修改一次。" });
                    return;
                }
                
                // 透過後端 API 檢查名稱是否重複（避免一般會員直讀 users 集合觸發 permission-denied）
                const checkRes = await fetch(
                    `/api/auth/check-username?username=${encodeURIComponent(trimmedUsername)}&excludeUid=${encodeURIComponent(user.uid)}`
                );
                const checkData = await checkRes.json().catch(() => ({ available: true }));
                if (checkData && checkData.available === false) {
                    toast({ variant: "destructive", title: "修改失敗", description: "此會員名稱已被使用。" });
                    return;
                }

                updates.username = trimmedUsername;
                updates.hasChangedUsername = true;
            }

            await updateDoc(userProfileRef, updates);
            toast({ title: "成功", description: "個人資料已更新。" });
        } catch (e) {
            toast({ variant: "destructive", title: "錯誤", description: "儲存失敗，請稍後再試。" });
        } finally {
            setIsSaving(false);
        }
    };

    const memberCodeDisplay = useMemo(() => extractMemberCode(userProfile), [userProfile]);

    const handleCopyMemberNo = () => {
        if (!memberCodeDisplay) return;
        navigator.clipboard.writeText(memberCodeDisplay);
        setIsCopiedMemberNo(true);
        toast({ title: "已複製會員編號", description: memberCodeDisplay });
        setTimeout(() => setIsCopiedMemberNo(false), 2000);
    };

    const handleCopyUid = () => {
        if (!userProfile?.id) return;
        navigator.clipboard.writeText(userProfile.id);
        setIsCopiedUid(true);
        toast({ title: "已複製 UID", description: userProfile.id });
        setTimeout(() => setIsCopiedUid(false), 2000);
    };

    if (!isMounted || isUserLoading || isProfileLoading) {
        return (
            <div className="container py-32 text-center flex flex-col items-center gap-4">
                <Loader2 className="animate-spin h-10 w-10 text-[#FDE68A]" />
                <p className="font-headline tracking-widest text-xs text-slate-400 animate-pulse">正在載入會員中心...</p>
            </div>
        );
    }

    if (profileError) return <div className="container py-32 text-center text-white">載入資料失敗，請稍後再試。</div>;
    if (!user || !userProfile) return (
        <div className="container py-32 text-center space-y-6 text-white">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center">
                <Lock className="w-7 h-7 text-[#FDE68A]" />
            </div>
            <h2 className="text-2xl font-black font-headline tracking-wide">會員中心</h2>
            <Button size="lg" asChild className="h-11 px-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black">
                <Link href="/login">前往登入</Link>
            </Button>
        </div>
    );

    const currentLevel = userProfile.userLevel || '新手收藏家';
    const levelInfo = userLevels.find(l => l.level === currentLevel) || userLevels[0];
    const configuredLevelBenefit = systemConfig?.levelBenefits?.find(b => b.level === currentLevel);
    const effectiveRebateRate =
        typeof configuredLevelBenefit?.cashbackRate === 'number' && Number.isFinite(configuredLevelBenefit.cashbackRate)
            ? configuredLevelBenefit.cashbackRate
            : levelInfo.rebateRate;

    return (
        <div className="container px-3 sm:px-6 pt-6 sm:pt-9 pb-24 max-w-7xl relative text-white space-y-4 sm:space-y-6">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[360px] bg-amber-400/[0.05] blur-[120px] pointer-events-none" />

            {/* 獨立主題標題（與卡展行事曆上下間距一致） */}
            <div className="relative z-10 flex items-center justify-center w-full text-center !mt-0 pt-1 pb-3 sm:pt-1 sm:pb-4">
                <h1 className="font-headline text-[28px] sm:text-4xl font-black tracking-wide leading-tight flex items-center justify-center gap-2">
                    <span className="text-white">會員</span>
                    <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(253,230,138,0.2)]">
                        中心
                    </span>
                </h1>
            </div>

            {/* === 區塊一（一體化）：尊榮會員名片 × 資產銘牌 × 四欄數據列 === */}
            <div className="relative z-10 rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
                {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                {/* 1A. 上半部：會員身分與資產操作（手機版壓縮緊湊） */}
                <div className="relative p-3.5 sm:p-6 overflow-hidden">
                    <div className="absolute -top-20 -left-12 w-80 h-44 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />

                    <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-5">
                        {/* 左側：會員身分 */}
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                            <div className="relative shrink-0 scale-95 sm:scale-100 origin-left">
                                <MemberLevelCrown level={userProfile.userLevel} size="sm" />
                            </div>
                            <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h1 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate">
                                        {userProfile.username}
                                    </h1>
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/45 text-[10.5px] sm:text-[11px] font-black text-[#FDE68A] shrink-0">
                                        <Crown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                                        <span>{currentLevel}</span>
                                        {effectiveRebateRate > 0 && (
                                            <span className="text-amber-200/90 font-mono tabular-nums pl-1 sm:pl-1.5 border-l border-amber-300/35">
                                                +{effectiveRebateRate}% 回饋
                                            </span>
                                        )}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-400">
                                    {memberCodeDisplay && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={handleCopyMemberNo}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/10 hover:bg-amber-400/20 border border-amber-300/35 font-mono tabular-nums text-[10.5px] font-bold text-[#FDE68A] transition-colors cursor-pointer"
                                                title="點擊複製永久會員編號"
                                            >
                                                <span>{memberCodeDisplay}</span>
                                                {isCopiedMemberNo ? (
                                                    <Check className="w-3 h-3 text-emerald-400" />
                                                ) : (
                                                    <Copy className="w-2.5 h-2.5 opacity-75" />
                                                )}
                                            </button>
                                            <span className="text-slate-600">·</span>
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleCopyUid}
                                        className="inline-flex items-center gap-1 font-mono text-[10.5px] text-slate-400 hover:text-[#FDE68A] transition-colors cursor-pointer"
                                        title="點擊複製會員 UID"
                                    >
                                        <span>ID: {userProfile.id.slice(0, 10)}…</span>
                                        {isCopiedUid ? (
                                            <Check className="w-3 h-3 text-emerald-400" />
                                        ) : (
                                            <Copy className="w-3 h-3 opacity-70" />
                                        )}
                                    </button>
                                    {stats.daysJoined > 0 && (
                                        <>
                                            <span className="text-slate-600">·</span>
                                            <span className="tabular-nums">加入第 {stats.daysJoined} 天</span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* 右側：兌換碼與榮耀排行榜入口 */}
                        <div className="grid grid-cols-3 gap-1.5 w-full md:w-auto md:flex md:items-center md:gap-2 shrink-0">
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setIsRedeemModalOpen(true)}
                                className="w-full md:w-auto h-8 sm:h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-[#FDE68A] hover:text-amber-200 bg-amber-400/[0.08] hover:bg-amber-400/[0.15] border border-amber-300/35 hover:border-amber-300/60 rounded-xl transition-colors cursor-pointer whitespace-nowrap justify-center"
                                title="兌換活動代碼"
                            >
                                <Ticket className="w-3.5 h-3.5 text-[#FDE68A] mr-1 shrink-0" />
                                <span>兌換碼</span>
                            </Button>

                            <LeaderboardDialog
                                currentUser={leaderboardCurrentUser}
                                currentUserAP={currentUnlockedAP}
                                isUserAdmin={isUserAdmin}
                            >
                                <Button size="sm" variant="ghost" className="w-full md:w-auto h-8 sm:h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-slate-200 hover:text-[#FDE68A] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] hover:border-amber-300/40 rounded-xl transition-colors cursor-pointer whitespace-nowrap justify-center" title="消費實力排行榜">
                                    <ListOrdered className="w-3.5 h-3.5 text-[#FDE68A] mr-1 shrink-0" />
                                    <span>排行榜</span>
                                </Button>
                            </LeaderboardDialog>

                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setActiveTab('vip')}
                                className={cn(
                                    "md:hidden w-full h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-bold rounded-xl border transition-all cursor-pointer whitespace-nowrap justify-center",
                                    activeTab === 'vip'
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent font-black shadow-sm"
                                        : "text-slate-200 hover:text-[#FDE68A] bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.09]"
                                )}
                            >
                                <Crown className={cn("w-3.5 h-3.5 mr-1 shrink-0", activeTab === 'vip' ? "text-[#120d02]" : "text-[#FDE68A]")} />
                                <span>VIP 階級</span>
                            </Button>
                        </div>
                    </div>
                </div>

                {/* 1B. 下半部：黑金資產銘牌列（鑽石餘額 × P+ 紅利 × 我的卡庫） */}
                <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] border-t border-amber-300/15 bg-black/35">
                    {/* 鑽石餘額 + 快速儲值 */}
                    <div className="px-4 py-3 sm:px-6 sm:py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                                <DiamondIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                                <span>可用鑽石餘額</span>
                            </span>
                            <div className="text-lg sm:text-xl font-black font-mono text-white tabular-nums mt-0.5 leading-tight">
                                {Number(userProfile.points ?? userProfile.diamondBalance ?? 0).toLocaleString()}
                            </div>
                        </div>
                        <PurchasePointsDialog>
                            <button
                                type="button"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-[11px] font-black shadow-[0_4px_14px_rgba(251,191,36,0.22)] transition cursor-pointer shrink-0"
                            >
                                <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                                <span>儲值</span>
                            </button>
                        </PurchasePointsDialog>
                    </div>

                    {/* P+ 紅利點數 */}
                    <div className="px-4 py-3 sm:px-6 sm:py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                                <PPlusIcon className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                                <span>P+ 紅利點數</span>
                            </span>
                            <div className="text-lg sm:text-xl font-black font-mono text-[#FDE68A] tabular-nums mt-0.5 leading-tight">
                                {Number(userProfile.bonusPoints ?? 0).toLocaleString()}
                            </div>
                        </div>
                        <Link
                            href="/wish-pack"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-amber-400/15 border border-white/[0.08] hover:border-amber-300/40 text-[11px] font-bold text-amber-200/90 transition shrink-0"
                        >
                            <span>換實卡</span>
                            <ChevronRight className="w-3 h-3" />
                        </Link>
                    </div>

                    {/* 收藏庫張數 */}
                    <Link
                        href="/collection"
                        className="group px-4 py-3 sm:px-6 sm:py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                    >
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                                <Library className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
                                <span>我的收藏庫</span>
                            </span>
                            <div className="text-lg sm:text-xl font-black font-mono text-white tabular-nums mt-0.5 leading-tight">
                                {(userCards?.length ?? 0).toLocaleString()}
                                <span className="text-xs font-sans font-semibold text-slate-400 ml-1">張</span>
                            </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover:text-[#FDE68A] transition-colors shrink-0">
                            <span>進入卡庫</span>
                            <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                    </Link>
                </div>

            </div>

            {/* === 區塊一點五：VIP 每日專屬寶箱 === */}
            <VipDailyChestCard />

            {/* === 區塊二（一體化）：會員功能主控台（分頁導覽 × 內容展艙） === */}
            <div className="relative z-10 rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
                {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                <Tabs value={activeTab} onValueChange={setActiveTab} className="relative z-10">
                    {/* 內嵌分頁控制列：手機版顯示 3 項（基本資料／帳務紀錄／出貨管理），桌機版完整 4 項 */}
                    <div className="bg-black/40 border-b border-amber-300/15 p-2 sm:p-3">
                        <TabsList className="grid w-full grid-cols-3 md:grid-cols-4 bg-black/40 p-1 rounded-xl h-11 sm:h-12 border border-white/[0.07]">
                            <TabsTrigger value="vip" className="hidden md:flex rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all items-center justify-center gap-1.5 cursor-pointer">
                                <Crown className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                <span className="truncate">VIP 階級</span>
                            </TabsTrigger>
                            <TabsTrigger value="profile" className="rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                <UserIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                <span className="truncate">基本資料</span>
                            </TabsTrigger>
                            <TabsTrigger value="transactions" className="rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                <History className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                <span className="truncate">帳務紀錄</span>
                            </TabsTrigger>
                            <TabsTrigger value="shipping" className="rounded-lg data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#FDE68A] data-[state=active]:via-amber-300 data-[state=active]:to-amber-400 data-[state=active]:text-[#120d02] data-[state=active]:font-black text-slate-400 hover:text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                <Truck className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                                <span className="truncate">出貨管理</span>
                            </TabsTrigger>
                        </TabsList>
                    </div>

                    {/* 分頁 1: VIP 榮耀階級圖譜 */}
                    <TabsContent value="vip" className="mt-0 p-4 sm:p-6 animate-in fade-in duration-300">
                        <InteractiveHonorAtlas
                            currentLevel={userProfile.userLevel || '新手收藏家'}
                            totalSpent={userProfile.totalSpent || 0}
                            bonusPoints={userProfile.bonusPoints || 0}
                            diamondBalance={userProfile.points ?? userProfile.diamondBalance ?? 0}
                            username={userProfile.username || '收藏家'}
                            levelBenefits={systemConfig?.levelBenefits}
                        />
                    </TabsContent>

                    {/* 分頁 2: 個人資料修改 */}
                    <TabsContent value="profile" className="mt-0 animate-in fade-in duration-300">
                        {(() => {
                            const isShippingReady = Boolean(realName.trim() && phone.trim() && address.trim());
                            const isDirty =
                                username !== (userProfile.username || '') ||
                                realName !== (userProfile.realName || '') ||
                                phone !== (userProfile.phone || '') ||
                                address !== (userProfile.address || '');

                            return (
                                <>
                                    <div className="bg-black/25 border-b border-white/[0.07] py-4 px-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-3">
                                            <div className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                                            <div>
                                                <h2 className="text-base sm:text-lg font-bold flex items-center gap-2 text-white">
                                                    <UserIcon className="h-4 w-4 sm:h-5 sm:w-5 text-[#FDE68A]" /> 個人資料與收件設定
                                                </h2>
                                                <p className="text-slate-400 text-xs mt-0.5">
                                                    填妥真實姓名與手機即可直接參加「每日 Bingo」免費搶號，於我的卡庫申請實體出貨時也會自動帶入收件資訊。
                                                </p>
                                            </div>
                                        </div>
                                        <span
                                            className={cn(
                                                'inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border self-start sm:self-auto',
                                                isShippingReady
                                                    ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-400'
                                                    : 'bg-amber-400/10 border-amber-300/35 text-[#FDE68A]'
                                            )}
                                        >
                                            {isShippingReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                                            <span>{isShippingReady ? '收件資料已完整' : '尚有收件欄位待補齊'}</span>
                                        </span>
                                    </div>

                                    <div className="p-5 sm:p-7 space-y-6">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between">
                                                    <Label htmlFor="username" className="text-xs font-bold text-slate-300 tracking-wider">會員名稱</Label>
                                                    {userProfile.hasChangedUsername && (
                                                        <span className="text-[10px] text-rose-400 font-bold flex items-center gap-1">
                                                            <AlertCircle className="w-3 h-3" /> 已修改
                                                        </span>
                                                    )}
                                                </div>
                                                <Input 
                                                    id="username" 
                                                    value={username} 
                                                    onChange={(e) => setUsername(e.target.value)} 
                                                    disabled={userProfile.hasChangedUsername}
                                                    className={cn(
                                                        "h-11 bg-black/40 border-white/[0.1] rounded-xl transition-colors font-bold text-white",
                                                        userProfile.hasChangedUsername ? "opacity-50 cursor-not-allowed" : "focus:border-amber-300/60"
                                                    )} 
                                                    placeholder="請輸入 2-12 位會員名稱"
                                                />
                                                {!userProfile.hasChangedUsername ? (
                                                    <p className="text-[11px] text-amber-200/90 font-medium bg-amber-400/[0.08] p-2.5 rounded-xl border border-amber-300/25">
                                                        <Sparkles className="w-3.5 h-3.5 inline mr-1 text-[#FDE68A]" /> 
                                                        注意：會員名稱限修改 <span className="text-[#FDE68A] font-bold">一次</span>，長度限定為 <span className="text-[#FDE68A] font-bold">2 ~ 12</span> 個字。
                                                    </p>
                                                ) : (
                                                    <p className="text-[11px] text-slate-400">您已使用過更名機會。</p>
                                                )}
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="realName" className="text-xs font-bold text-slate-300 tracking-wider">收件姓名 (真實姓名)</Label>
                                                <Input id="realName" value={realName} onChange={(e) => setRealName(e.target.value)} placeholder="用於超商取貨與物流核對身份" className="h-11 bg-black/40 border-white/[0.1] rounded-xl focus:border-amber-300/60 transition-colors text-white" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="phone" className="text-xs font-bold text-slate-300 tracking-wider">聯絡電話</Label>
                                                <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="例如：0912345678" className="h-11 bg-black/40 border-white/[0.1] rounded-xl focus:border-amber-300/60 transition-colors text-white font-mono tabular-nums" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="address" className="text-xs font-bold text-slate-300 tracking-wider">預設收件地址 / 7-11 門市</Label>
                                                <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="例如：7-11 台北門市 或完整寄送地址" className="h-11 bg-black/40 border-white/[0.1] rounded-xl focus:border-amber-300/60 transition-colors text-white" />
                                            </div>
                                        </div>

                                        {/* 帳戶識別資訊卡（綁定信箱 + 安全 UID） */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-4 border-t border-white/[0.06]">
                                            <div className="p-3.5 bg-black/40 rounded-xl border border-white/[0.08] space-y-1.5">
                                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                                    <Mail className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                    <span>綁定登入信箱</span>
                                                </div>
                                                <p className="text-xs font-mono text-slate-200 truncate">{user?.email || userProfile.email || '未綁定'}</p>
                                            </div>

                                            <div className="p-3.5 bg-black/40 rounded-xl border border-white/[0.08] flex items-center justify-between gap-3">
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                                        <Shield className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                        <span>帳戶安全標籤 (UID)</span>
                                                    </div>
                                                    <code className="text-xs font-mono text-slate-200 block truncate">{userProfile.id}</code>
                                                </div>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={handleCopyUid}
                                                    className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-[#FDE68A] shrink-0 cursor-pointer"
                                                >
                                                    {isCopiedUid ? <Check className="w-3.5 h-3.5 text-emerald-400 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                                                    {isCopiedUid ? '已複製' : '複製'}
                                                </Button>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-3 pt-1">
                                            <Button
                                                onClick={handleSaveChanges}
                                                disabled={isSaving || !isDirty}
                                                className="w-full sm:w-auto h-11 px-8 font-black text-sm rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] active:scale-[0.98] transition-[transform,filter] cursor-pointer disabled:opacity-45"
                                            >
                                                {isSaving ? (
                                                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> 儲存中...</>
                                                ) : (
                                                    <><CheckCircle2 className="mr-2 h-4 w-4" /> 儲存變更內容</>
                                                )}
                                            </Button>

                                            {isDirty && !isSaving && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setUsername(userProfile.username || '');
                                                        setRealName(userProfile.realName || '');
                                                        setPhone(userProfile.phone || '');
                                                        setAddress(userProfile.address || '');
                                                    }}
                                                    className="h-11 px-4 rounded-xl border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-slate-300 cursor-pointer"
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> 還原修改
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </>
                            );
                        })()}
                    </TabsContent>

                    {/* 分頁 4: 交易帳務明細 */}
                    <TabsContent value="transactions" className="mt-0 animate-in fade-in duration-300">
                        <TransactionsTab transactions={allTransactions} isLoading={isTxLoading} />
                    </TabsContent>
                    
                    {/* 分頁 5: 出貨管理查詢 */}
                    <TabsContent value="shipping" className="mt-0 animate-in fade-in duration-300">
                        <ShippingOrdersTab userId={user.uid} />
                    </TabsContent>
                </Tabs>
            </div>

            {isRedeemModalOpen && (
                <PromoRedeemModal
                    open={isRedeemModalOpen}
                    onOpenChange={setIsRedeemModalOpen}
                    initialTab="redeem"
                />
            )}
        </div>
    );
}
