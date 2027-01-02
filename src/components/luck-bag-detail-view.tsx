'use client';

import { useState,useMemo,useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useCollection,useFirestore,useUser,useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import {
  Loader2,Trophy,X,Dices,Users,HelpCircle,
  Sparkles,ShieldCheck,Flame,CheckCircle2,Award,Zap,RotateCcw,Share2,ZoomIn,Copy,Check,Tv
} from 'lucide-react';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
import { calculateLuckBagEconomics } from '@/lib/lucky-bags';
import { CardItem } from '@/components/card-item';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter,DialogTrigger } from '@/components/ui/dialog';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import type { LuckBagWithCount,CardData } from '@/app/(main)/lucky-bags/page';

const LuckBagLiveWheelPanel = dynamic(
  () => import('@/components/lucky-bags/LuckBagLiveWheelModal').then((m) => m.LuckBagLiveWheelPanel),
  { ssr: false }
);

interface LuckBagPurchase {
  id: string;
  userId: string;
  username?: string;
  luckBagId: string;
  spotNumber: number;
}

const PrizeDisplayCard = ({ 
    card, 
    levelText, 
    tier = 'first',
    onPreview 
}: { 
    card?: CardData, 
    levelText: string, 
    tier?: 'first' | 'second' | 'third' | 'other',
    onPreview: (_card: CardData) => void 
}) => {
    const tierStyles = {
        first: {
            border: 'border-amber-300/80 hover:border-yellow-200',
            bg: 'bg-gradient-to-b from-amber-500/25 via-[#1a1408] to-black',
            badgeBg: 'bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 text-stone-950 font-black shadow-[0_0_15px_rgba(245,158,11,0.6)]',
            icon: '👑',
            glow: 'hover:shadow-[0_0_25px_rgba(245,158,11,0.5)]',
            textColor: 'text-amber-300',
        },
        second: {
            border: 'border-amber-200/50 hover:border-yellow-100',
            bg: 'bg-gradient-to-b from-amber-200/15 via-[#161107] to-black',
            badgeBg: 'bg-gradient-to-r from-amber-200 via-yellow-100 to-amber-300 text-stone-950 font-black shadow-[0_0_12px_rgba(253,224,71,0.4)]',
            icon: '🥈',
            glow: 'hover:shadow-[0_0_20px_rgba(253,224,71,0.3)]',
            textColor: 'text-yellow-100',
        },
        third: {
            border: 'border-amber-600/50 hover:border-amber-500',
            bg: 'bg-gradient-to-b from-amber-700/20 via-[#161107] to-black',
            badgeBg: 'bg-gradient-to-r from-amber-600 to-amber-500 text-white font-black shadow-[0_0_10px_rgba(217,119,6,0.3)]',
            icon: '🥉',
            glow: 'hover:shadow-[0_0_15px_rgba(217,119,6,0.3)]',
            textColor: 'text-amber-200',
        },
        other: {
            border: 'border-amber-500/25 hover:border-amber-400/50',
            bg: 'bg-[#141008]',
            badgeBg: 'bg-[#241c09] text-amber-200 font-bold border border-amber-500/30',
            icon: '✨',
            glow: 'hover:shadow-[0_0_15px_rgba(245,158,11,0.2)]',
            textColor: 'text-amber-200/90',
        }
    }[tier];

    if (!card) {
        return (
            <div className="p-4 bg-[#181308]/60 rounded-2xl border border-dashed border-amber-500/20 h-full flex flex-col items-center justify-center opacity-50 text-amber-300/50 min-h-[160px]">
                <Trophy className="w-8 h-8 mb-2 text-amber-400/40"/>
                <p className="text-[11px] font-black uppercase tracking-wider">{levelText}</p>
                <p className="text-[10px] text-amber-300/40 mt-1">即將公開</p>
            </div>
        );
    }

    return (
        <div 
            className={cn(
                "relative group/prize rounded-2xl p-2 sm:p-3 border transition-all duration-300 flex flex-col cursor-zoom-in overflow-hidden",
                tierStyles.border,
                tierStyles.bg,
                tierStyles.glow
            )}
            onClick={() => onPreview(card)}
        >
            {/* Header Badge */}
            <div className="flex items-center justify-between gap-1 mb-2">
                <span className={cn("px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] tracking-wide inline-flex items-center gap-1", tierStyles.badgeBg)}>
                    <span>{tierStyles.icon}</span>
                    <span>{levelText}</span>
                </span>
            </div>

            {/* Card Visual Frame */}
            <div className="relative w-full aspect-[4/5] rounded-xl overflow-hidden bg-slate-950/60 transition-transform duration-300 group-hover/prize:scale-[1.02] flex items-center justify-center">
                <CardItem 
                    name={card.name} 
                    imageUrl={card.imageUrl} 
                    backImageUrl={card.backImageUrl} 
                    imageHint={card.name} 
                    isFlippable={false} 
                />
            </div>
        </div>
    );
}; 

export function LuckBagDetailView({ luckBag }: { luckBag: LuckBagWithCount }) {
    const { user } = useUser();
    const { isAdmin, isSuperAdmin } = useIsAdmin();
    const isAdminUser = isAdmin || isSuperAdmin;
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const [selectedSpots, setSelectedSpots] = useState<Set<number>>(new Set());
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isConfirming, setIsConfirming] = useState(false);
    const [previewCard, setPreviewCard] = useState<CardData | null>(null);
    const [isLiveWheelOpen, setIsLiveWheelOpen] = useState(() =>
        Boolean(Array.isArray(luckBag.liveDrawDraft) && luckBag.liveDrawDraft.length > 0)
    );
    
    // 隨機選號狀態
    const [isRandomPickOpen, setIsRandomPickOpen] = useState(false);
    const [randomPickCount, setRandomPickCount] = useState(1);
    
    // 參與名單狀態
    const [isListOpen, setIsListOpen] = useState(false);
    const [copiedHash, setCopiedHash] = useState(false);

    const purchasesQuery = useMemoFirebase(() => 
        (firestore && luckBag.id) ? collection(firestore, 'luckBags', luckBag.id, 'luckBagPurchases') : null, 
        [firestore, luckBag.id]
    );
    const { data: purchases, forceRefetch } = useCollection<LuckBagPurchase>(purchasesQuery);
    
    const { takenSpots, participantCount } = useMemo(() => {
        const spotSet = new Set<number>();
        const mineSet = new Set<number>();
        purchases?.forEach(p => { 
            spotSet.add(p.spotNumber); 
            if (p.userId === user?.uid) mineSet.add(p.spotNumber); 
        });
        return { takenSpots: { all: spotSet, mine: mineSet }, participantCount: spotSet.size };
    }, [purchases, user]);

    const isCompleted = luckBag.status === '已開獎';
    const isRefunded = luckBag.status === '已流團退款';
    const currency = luckBag.currency || 'p-point';
    const totalParticipants = luckBag.totalParticipants || 1;
    const remainingSpotsCount = Math.max(0, totalParticipants - participantCount);
    const progress = Math.min(100, Math.round((participantCount / totalParticipants) * 100));

    const expiresAtMs = useMemo(() => {
        const exp = (luckBag as any).expiresAt;
        if (!exp) return null;
        if (typeof exp?.toMillis === 'function') return exp.toMillis();
        if (typeof exp?.seconds === 'number') return exp.seconds * 1000;
        if (typeof exp === 'number') return exp;
        const parsed = Date.parse(String(exp));
        return Number.isFinite(parsed) ? parsed : null;
    }, [luckBag]);

    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
        if (!expiresAtMs || isCompleted || isRefunded || expiresAtMs <= Date.now()) return;
        const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
        return () => window.clearInterval(timer);
    }, [expiresAtMs, isCompleted, isRefunded]);

    const isExpired = Boolean(
        !isCompleted &&
        !isRefunded &&
        expiresAtMs &&
        expiresAtMs <= nowMs &&
        participantCount < totalParticipants
    );
    const isPurchaseBlocked = isCompleted || isRefunded || isExpired || participantCount >= totalParticipants;

    const handleSpotClick = (spot: number) => {
        if (isPurchaseBlocked || takenSpots.all.has(spot)) return;
        setSelectedSpots(prev => {
            const next = new Set(prev);
            if (next.has(spot)) next.delete(spot);
            else next.add(spot);
            return next;
        });
    };

    const handleClearSelection = () => {
        setSelectedSpots(new Set());
    };

    const handleQuickPickBatch = (count: number) => {
        if (isPurchaseBlocked) {
            toast({ variant: 'destructive', title: isRefunded ? '本團已流團退款' : '目前無法選位' });
            return;
        }
        const available: number[] = [];
        for (let i = 1; i <= totalParticipants; i++) {
            if (!takenSpots.all.has(i) && !selectedSpots.has(i)) {
                available.push(i);
            }
        }

        if (available.length === 0) {
            toast({ variant: 'destructive', title: '名額已滿', description: '目前無可用格數供選擇。' });
            return;
        }

        const pickCount = Math.min(count, available.length);
        const shuffled = [...available].sort(() => 0.5 - Math.random());
        const picked = shuffled.slice(0, pickCount);
        
        setSelectedSpots(prev => {
            const next = new Set(prev);
            picked.forEach(s => next.add(s));
            return next;
        });
        toast({ title: `已隨機追加 ${pickCount} 個號碼` });
    };

    const handleRandomPick = () => {
        if (isPurchaseBlocked) {
            toast({ variant: 'destructive', title: isRefunded ? '本團已流團退款' : '目前無法選位' });
            return;
        }
        const available: number[] = [];
        for (let i = 1; i <= totalParticipants; i++) {
            if (!takenSpots.all.has(i) && !selectedSpots.has(i)) {
                available.push(i);
            }
        }

        if (available.length < randomPickCount) {
            toast({ variant: 'destructive', title: '名額不足', description: `剩餘可用位置僅剩 ${available.length} 個。` });
            return;
        }

        const shuffled = [...available].sort(() => 0.5 - Math.random());
        const picked = shuffled.slice(0, randomPickCount);
        
        setSelectedSpots(prev => {
            const next = new Set(prev);
            picked.forEach(s => next.add(s));
            return next;
        });
        setIsRandomPickOpen(false);
        toast({ title: `已隨機選取 ${randomPickCount} 個號碼` });
    };

    const handlePurchase = async () => {
        if (!user || selectedSpots.size === 0) return;
        setIsSubmitting(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/lucky-bags/purchase', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    luckBagId: luckBag.id,
                    spotNumbers: Array.from(selectedSpots),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data?.error || '選號失敗，請稍後再試');
            }
            if (forceRefetch) forceRefetch();
            toast({ title: '🎉 購買成功！', description: `已成功鎖定 ${selectedSpots.size} 個號碼。` });
            setSelectedSpots(new Set());
            setIsConfirming(false);
        } catch (error: any) { 
            toast({ variant: 'destructive', title: '選號失敗', description: error.message }); 
        } finally { 
            setIsSubmitting(false); 
        }
    };

    const handleCopyInvite = async () => {
        const remaining = Math.max(0, totalParticipants - participantCount);
        const url = typeof window !== 'undefined' ? window.location.href : '';
        const text = `🔥【P+Carder 滿團福袋催團中！】\n📦 ${luckBag.name}\n💎 單格只要 ${(luckBag.price || 0).toLocaleString()} ${currency === 'diamond' ? '鑽' : 'P+'}\n⏳ 進度：${participantCount} / ${totalParticipants} 格（只差 ${remaining} 格馬上開獎！）\n👉 立即搶位：${url}`;
        try {
            await navigator.clipboard.writeText(text);
            toast({ title: '已複製催團文案', description: '可直接貼到 LINE／Discord 群組揪團！' });
        } catch {
            toast({ variant: 'destructive', title: '複製失敗' });
        }
    };

    const economics = useMemo(() => {
        const vals: number[] = [];
        if (luckBag.prizeCards?.first?.sellPrice) vals.push(Number(luckBag.prizeCards.first.sellPrice));
        if (luckBag.prizeCards?.second?.sellPrice) vals.push(Number(luckBag.prizeCards.second.sellPrice));
        if (luckBag.prizeCards?.third?.sellPrice) vals.push(Number(luckBag.prizeCards.third.sellPrice));
        luckBag.otherPrizesList?.forEach((c) => vals.push(Number(c.sellPrice || 0)));
        luckBag.otherPointsList?.forEach((p) => vals.push(Number(p.points || 0)));
        return calculateLuckBagEconomics(totalParticipants, luckBag.price || 0, vals);
    }, [luckBag, totalParticipants]);

    return (
        <div className="relative w-full rounded-2xl sm:rounded-3xl overflow-hidden bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
            {/* Top Atmospheric Glow Bar */}
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/80 to-transparent z-20" />

            {isAdminUser && !isCompleted && participantCount >= totalParticipants && isLiveWheelOpen ? (
                <div className="p-4 sm:p-6 lg:p-8 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
                        <div className="flex items-center gap-3 min-w-0">
                            <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                            <div className="min-w-0">
                                <h1 className="text-lg sm:text-2xl font-black text-white truncate">
                                    {luckBag.name}
                                </h1>
                                <p className="text-xs text-slate-400">
                                    滿團直播淘汰大轉盤 · 共 {totalParticipants} 格（每轉結果即時鎖定）
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex items-center rounded-xl border border-white/[0.08] bg-black/50 p-1 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setIsLiveWheelOpen(true)}
                                    className="px-3.5 py-1.5 rounded-lg font-black bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] cursor-pointer"
                                >
                                    🎡 直播大轉盤
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsLiveWheelOpen(false)}
                                    className="px-3.5 py-1.5 rounded-lg font-bold text-slate-300 hover:text-white cursor-pointer"
                                >
                                    📋 返回卡表與格位
                                </button>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setIsListOpen(true)}
                                className="h-9 px-3.5 rounded-xl border-white/[0.12] bg-white/[0.04] text-xs font-bold text-slate-200 cursor-pointer"
                            >
                                <Users className="w-3.5 h-3.5 mr-1.5 text-[#FDE68A]" /> 參賽名單 ({participantCount})
                            </Button>
                        </div>
                    </div>

                    <LuckBagLiveWheelPanel
                        luckBag={luckBag}
                        participants={(purchases || []).map((p) => ({
                            spotNumber: p.spotNumber,
                            userId: p.userId,
                            username: p.username || '玩家',
                        }))}
                        onFinalized={() => {
                            if (forceRefetch) forceRefetch();
                            if (typeof window !== 'undefined') window.location.reload();
                        }}
                    />
                </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[680px]">
                {/* 左側：獎項卡牌展台 (Dark Obsidian × Champagne Gold) */}
                <div className="lg:col-span-5 p-4 sm:p-6 lg:p-7 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-white/[0.02] backdrop-blur-xl">
                    <div className="space-y-5">
                        {/* Header Title & Status */}
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                                {isCompleted ? (
                                    <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/35 px-2.5 py-1 rounded-full text-xs font-black flex items-center gap-1.5">
                                        <Trophy className="w-3.5 h-3.5 text-[#FDE68A]" />
                                        活動已順利開獎
                                    </Badge>
                                ) : participantCount >= totalParticipants ? (
                                    <Badge className="bg-amber-400/20 text-[#FDE68A] border border-amber-300/45 px-2.5 py-1 rounded-full text-xs font-black flex items-center gap-1.5">
                                        <Sparkles className="w-3.5 h-3.5 text-[#FDE68A] animate-spin" />
                                        {luckBag.autoDrawOnFull === false ? '已額滿 · 待站長直播開獎' : '已額滿 · 待系統公開派獎'}
                                    </Badge>
                                ) : (
                                    <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/40 px-2.5 py-1 rounded-full text-xs font-black flex items-center gap-1.5">
                                        <Flame className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                                        募集中 · 差 {Math.max(0, totalParticipants - participantCount)} 格滿團
                                    </Badge>
                                )}

                                <div className="text-[11px] font-bold text-slate-300 bg-white/[0.04] px-2.5 py-1 rounded-full border border-white/[0.08] tabular-nums">
                                    總席位：{totalParticipants} 格
                                </div>

                                {!isCompleted && (
                                    <div className={cn(
                                        "inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border",
                                        luckBag.autoDrawOnFull === false
                                            ? "border-amber-300/35 bg-amber-400/10 text-[#FDE68A]"
                                            : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                                    )}>
                                        {luckBag.autoDrawOnFull === false ? (
                                            <>
                                                <Tv className="w-3 h-3" />
                                                <span>滿團直播開獎</span>
                                            </>
                                        ) : (
                                            <>
                                                <Zap className="w-3 h-3" />
                                                <span>滿團自動開獎</span>
                                            </>
                                        )}
                                    </div>
                                )}

                                {!isCompleted && participantCount < totalParticipants && (
                                    <button
                                        type="button"
                                        onClick={handleCopyInvite}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FDE68A] bg-amber-400/10 hover:bg-amber-400/20 border border-amber-300/35 px-2.5 py-1 rounded-full transition cursor-pointer"
                                    >
                                        <Share2 className="w-3 h-3" />
                                        <span>複製催團文案</span>
                                    </button>
                                )}
                            </div>

                            <h1 className="font-headline text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white leading-tight">
                                {luckBag.name}
                            </h1>

                            {/* Price & EV Plate */}
                            <div className="flex flex-wrap items-center gap-2.5">
                                <div className="inline-flex items-center gap-3 p-2.5 sm:p-3 rounded-xl bg-black/40 border border-white/[0.1]">
                                    <span className="text-xs font-bold text-slate-400 pl-1">
                                        每格單價
                                    </span>
                                    <div className="flex items-center gap-1.5 text-[#FDE68A] font-numbers font-black text-2xl sm:text-3xl leading-none tabular-nums">
                                        {currency === 'diamond' ? (
                                            <DiamondIcon className="w-5 h-5 text-cyan-300" />
                                        ) : (
                                            <PPlusIcon className="w-5 h-5" />
                                        )}
                                        <span>{(luckBag.price || 0).toLocaleString()}</span>
                                        <span className="text-xs text-slate-400 font-bold ml-0.5">
                                            {currency === 'diamond' ? '鑽石' : 'P+ 點'}
                                        </span>
                                    </div>
                                </div>

                                {economics.totalPrizeValue > 0 && (
                                    <div className="inline-flex flex-col justify-center px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px] tabular-nums">
                                        <span className="text-slate-400 font-medium">單格期望值 / 返獎</span>
                                        <span className="font-black text-emerald-400">
                                            {economics.evPerSlot} 鑽（{economics.rtpPct}%）
                                        </span>
                                    </div>
                                )}
                            </div>

                            {(Number(luckBag.maxSpotsPerUser || 0) > 0 || Number(luckBag.closerBonusP || 0) > 0) && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                                    {Number(luckBag.maxSpotsPerUser || 0) > 0 && (
                                        <span className="rounded-lg bg-white/[0.03] border border-white/[0.08] px-2.5 py-1">
                                            單人限購 {luckBag.maxSpotsPerUser} 格
                                        </span>
                                    )}
                                    {Number(luckBag.closerBonusP || 0) > 0 && (
                                        <span className="rounded-lg bg-amber-400/10 border border-amber-300/30 text-[#FDE68A] px-2.5 py-1 font-bold">
                                            關門推手加贈 +{luckBag.closerBonusP} P+
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Top Prizes Showcase Gallery */}
                        <div className="space-y-3 pt-2">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Award className="w-4 h-4 text-amber-400" />
                                    <h3 className="text-xs sm:text-sm font-black text-amber-200 tracking-wider uppercase">
                                        重點大獎卡牌鑑賞
                                    </h3>
                                </div>
                                <span className="text-[10px] text-amber-300/60 font-bold">
                                    機率透明 · 100% 包含
                                </span>
                            </div>

                            {/* Top 3 Prize Cards Grid */}
                            <div className="grid grid-cols-3 gap-2 sm:gap-3">
                                <PrizeDisplayCard 
                                    card={luckBag.prizeCards.first} 
                                    levelText="頭獎" 
                                    tier="first" 
                                    onPreview={setPreviewCard} 
                                />
                                <PrizeDisplayCard 
                                    card={luckBag.prizeCards.second} 
                                    levelText="貳獎" 
                                    tier="second" 
                                    onPreview={setPreviewCard} 
                                />
                                <PrizeDisplayCard 
                                    card={luckBag.prizeCards.third} 
                                    levelText="參獎" 
                                    tier="third" 
                                    onPreview={setPreviewCard} 
                                />
                            </div>

                            {/* 4獎以後實卡快捷賞析列（有額外實體卡時直接露出，點擊即可放大與翻背卡） */}
                            {luckBag.otherPrizesList?.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                                        <span>四獎以後精選實卡（點擊放大）</span>
                                        <span className="font-numbers text-[#FDE68A]">
                                            {luckBag.otherPrizesList.length} 張
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[172px] overflow-y-auto custom-scrollbar pr-0.5">
                                        {luckBag.otherPrizesList.map((prize, idx) => (
                                            <button
                                                key={prize.prizeId}
                                                type="button"
                                                onClick={() => setPreviewCard(prize)}
                                                title={`${idx + 4} 獎：${prize.name}`}
                                                className="group/mini relative rounded-xl border border-white/[0.08] bg-white/[0.03] hover:border-amber-300/55 hover:bg-amber-400/[0.06] p-1.5 flex flex-col items-center gap-1 transition cursor-pointer text-left"
                                            >
                                                <div className="w-full flex items-center justify-between gap-1">
                                                    <span className="rounded bg-white/[0.08] px-1 py-0.5 text-[9px] font-black text-[#FDE68A] font-numbers leading-none">
                                                        {idx + 4}獎
                                                    </span>
                                                    <ZoomIn className="w-2.5 h-2.5 text-slate-400 group-hover/mini:text-[#FDE68A]" />
                                                </div>
                                                <div className="relative w-full aspect-[3/4] rounded-lg overflow-hidden bg-black/40 flex items-center justify-center">
                                                    <img
                                                        src={prize.imageUrl}
                                                        alt={prize.name}
                                                        className="w-full h-full object-contain group-hover/mini:scale-105 transition-transform duration-200"
                                                    />
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Other Prizes / Points Section */}
                            {(luckBag.otherPrizesList?.length > 0 || luckBag.otherPointsList?.length > 0) && (
                                <Dialog>
                                    <DialogTrigger asChild>
                                        <button className="w-full p-2.5 sm:p-3 bg-white/[0.03] hover:bg-white/[0.05] rounded-xl border border-white/[0.1] hover:border-amber-300/50 flex items-center justify-between gap-2 cursor-pointer transition-all group">
                                            <div className="flex items-center gap-2">
                                                <Trophy className="w-4 h-4 text-[#FDE68A] group-hover:scale-110 transition-transform" />
                                                <span className="text-xs font-bold text-slate-200 group-hover:text-[#FDE68A]">
                                                    查看完整獎項名冊（點擊實卡可放大）
                                                </span>
                                            </div>
                                            <span className="text-[10px] font-bold text-[#FDE68A] bg-amber-400/10 px-2 py-0.5 rounded-full border border-amber-300/30 font-numbers">
                                                共 {(luckBag.otherPrizesList?.length || 0) + (luckBag.otherPointsList?.length || 0) + (luckBag.prizeCards.first ? 1 : 0) + (luckBag.prizeCards.second ? 1 : 0) + (luckBag.prizeCards.third ? 1 : 0)} 格
                                            </span>
                                        </button>
                                    </DialogTrigger>
                                    <DialogContent className="max-w-md bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 text-slate-100 rounded-2xl backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)] p-6">
                                        <DialogHeader>
                                            <DialogTitle className="text-lg font-black text-white flex items-center gap-2">
                                                <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                                                <span>完整獎項內容名冊</span>
                                            </DialogTitle>
                                            <DialogDescription className="text-slate-400 text-xs">
                                                點選任一張實卡獎項即可放大檢視正反面與細節。
                                            </DialogDescription>
                                        </DialogHeader>
                                        <ScrollArea className="max-h-[58vh] pr-2 mt-2">
                                            <div className="space-y-2">
                                                {[
                                                    { label: '👑 頭獎', card: luckBag.prizeCards.first, highlight: 'border-amber-300/50 bg-amber-400/[0.08] text-[#FDE68A]' },
                                                    { label: '🥈 貳獎', card: luckBag.prizeCards.second, highlight: 'border-amber-200/30 bg-white/[0.04] text-amber-100' },
                                                    { label: '🥉 參獎', card: luckBag.prizeCards.third, highlight: 'border-amber-500/30 bg-white/[0.03] text-amber-200' },
                                                ]
                                                    .filter((entry) => Boolean(entry.card))
                                                    .map((entry) => (
                                                        <button
                                                            key={entry.label}
                                                            type="button"
                                                            onClick={() => entry.card && setPreviewCard(entry.card)}
                                                            className={cn(
                                                                'w-full p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition cursor-pointer hover:border-amber-300/70 text-left',
                                                                entry.highlight
                                                            )}
                                                        >
                                                            <div className="flex items-center gap-2.5 min-w-0">
                                                                <img
                                                                    src={entry.card!.imageUrl}
                                                                    alt={entry.card!.name}
                                                                    className="w-9 h-12 object-contain rounded bg-black/40 shrink-0"
                                                                />
                                                                <div className="min-w-0">
                                                                    <span className="font-black text-[11px] block">{entry.label}</span>
                                                                    <span className="font-bold text-xs text-white truncate block max-w-[210px]">
                                                                        {entry.card!.name}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                            <ZoomIn className="w-4 h-4 text-[#FDE68A] shrink-0" />
                                                        </button>
                                                    ))}

                                                {luckBag.otherPrizesList?.map((prize, idx) => (
                                                    <button
                                                        key={prize.prizeId}
                                                        type="button"
                                                        onClick={() => setPreviewCard(prize)}
                                                        className="w-full p-2.5 bg-white/[0.03] hover:bg-amber-400/[0.06] rounded-xl border border-white/[0.08] hover:border-amber-300/45 flex items-center justify-between gap-2.5 transition cursor-pointer text-left"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <img
                                                                src={prize.imageUrl}
                                                                alt={prize.name}
                                                                className="w-9 h-12 object-contain rounded bg-black/40 shrink-0"
                                                            />
                                                            <div className="min-w-0">
                                                                <span className="font-black text-[11px] text-[#FDE68A] block font-numbers">
                                                                    {idx + 4} 獎
                                                                </span>
                                                                <span className="font-bold text-xs text-slate-100 truncate block max-w-[210px]">
                                                                    {prize.name}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 shrink-0">
                                                            <ZoomIn className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                            看卡
                                                        </span>
                                                    </button>
                                                ))}

                                                {luckBag.otherPointsList?.map((pointPrize) => (
                                                    <div key={pointPrize.prizeId} className="p-2.5 bg-white/[0.02] rounded-xl border border-white/[0.06] flex items-center justify-between">
                                                        <span className="font-bold text-xs text-slate-400">保底點數獎</span>
                                                        <span className="font-bold text-xs text-cyan-300 font-numbers">
                                                            {pointPrize.points.toLocaleString()} {currency === 'p-point' ? 'P+ 點' : '鑽石'}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </ScrollArea>
                                    </DialogContent>
                                </Dialog>
                            )}
                        </div>
                    </div>

                    {/* Trust Guarantee Note */}
                    <div className="mt-6 p-3.5 bg-[#161108]/90 rounded-2xl border border-amber-500/30 flex items-start gap-3 shadow-inner">
                        <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                            <p className="text-[11px] font-black text-amber-300 uppercase tracking-wider">
                                系統公正選號與派獎保證
                            </p>
                            <p className="text-[11px] font-bold text-amber-200/80 leading-relaxed">
                                自由挑選幸運序號，募集額滿後系統即時公開隨機配對，卡片直接安全入庫。
                            </p>
                        </div>
                    </div>
                </div>

                {/* 右側：序號選位與下單互動區 */}
                <div className="lg:col-span-7 p-4 sm:p-6 lg:p-7 flex flex-col justify-between bg-[#0a0f1c]/95 backdrop-blur-2xl">
                    {!isCompleted ? (
                        <>
                            <div className="space-y-4">
                                {/* Header Stats & Progress */}
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-[11px] font-black text-amber-300/70 uppercase tracking-wider">
                                                募集進度
                                            </p>
                                            <div className="flex items-baseline gap-2 mt-0.5">
                                                <span className="text-2xl sm:text-3xl font-black font-numbers text-yellow-100">
                                                    {participantCount}
                                                </span>
                                                <span className="text-amber-200/50 text-sm font-bold">
                                                    / {totalParticipants} 格
                                                </span>
                                                <span className="text-xs font-bold text-amber-400 ml-1">
                                                    ({progress}%)
                                                </span>
                                            </div>
                                        </div>

                                        {/* Action buttons */}
                                        <div className="flex items-center gap-2">
                                            <Button 
                                                variant="outline" 
                                                size="sm" 
                                                className="bg-[#181308] border-amber-500/30 text-amber-200 hover:bg-amber-500/20 hover:text-yellow-200 font-bold h-9 text-xs px-3 rounded-xl transition-all shadow-sm cursor-pointer"
                                                onClick={() => setIsListOpen(true)}
                                            >
                                                <Users className="w-3.5 h-3.5 mr-1 text-amber-400" /> 名單
                                            </Button>

                                            <Button 
                                                variant="outline" 
                                                size="sm" 
                                                disabled={isPurchaseBlocked}
                                                className="bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:from-yellow-300 hover:to-amber-300 text-stone-950 font-black h-9 text-xs px-3 rounded-xl transition-all shadow-[0_0_12px_rgba(245,158,11,0.35)] border border-yellow-200 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                                                onClick={() => setIsRandomPickOpen(true)}
                                            >
                                                <Dices className="w-3.5 h-3.5 mr-1 text-stone-950" /> 隨機選號
                                            </Button>

                                            {selectedSpots.size > 0 && (
                                                <Button 
                                                    variant="ghost" 
                                                    size="sm" 
                                                    className="h-9 px-2 text-xs text-amber-400/80 hover:text-amber-200 hover:bg-amber-500/10 font-bold rounded-xl cursor-pointer"
                                                    onClick={handleClearSelection}
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5 mr-1" /> 清空
                                                </Button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Progress Bar */}
                                    <div className="h-3 w-full bg-[#181308] rounded-full overflow-hidden border border-amber-500/30 p-0.5 relative">
                                        <div 
                                            className="h-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-300 rounded-full transition-all duration-700 shadow-[0_0_12px_rgba(245,158,11,0.6)]" 
                                            style={{ width: `${progress}%` }} 
                                        />
                                    </div>

                                    {/* Quick Pick Shortcuts */}
                                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                        <span className="text-[11px] font-bold text-amber-300/70 mr-1">快捷加選:</span>
                                        {[1, 3, 5, 10].map(n => (
                                            <button
                                                key={n}
                                                type="button"
                                                disabled={isPurchaseBlocked || remainingSpotsCount < n}
                                                onClick={() => handleQuickPickBatch(n)}
                                                className="px-2.5 py-1 rounded-lg bg-[#181308] hover:bg-amber-500/20 border border-amber-500/30 hover:border-amber-400 text-[11px] font-bold text-amber-200 hover:text-yellow-200 transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                                            >
                                                +{n} 格
                                            </button>
                                        ))}
                                        {remainingSpotsCount > 0 && !isPurchaseBlocked && (
                                            <button
                                                type="button"
                                                onClick={() => handleQuickPickBatch(remainingSpotsCount)}
                                                className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-yellow-400/20 to-amber-400/30 hover:bg-amber-500/35 border border-amber-400/60 text-[11px] font-black text-yellow-300 transition-all ml-auto cursor-pointer shadow-sm"
                                            >
                                                ⚡ 包下剩餘 ({remainingSpotsCount}格)
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Status Legend */}
                                <div className="flex items-center gap-3 text-[10px] font-bold text-amber-300/70 px-1">
                                    <div className="flex items-center gap-1">
                                        <div className="w-3 h-3 rounded-md bg-[#181308] border border-amber-500/30" />
                                        <span>可選擇</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <div className="w-3 h-3 rounded-md bg-gradient-to-br from-yellow-300 via-amber-400 to-yellow-500 border border-yellow-200" />
                                        <span className="text-amber-400">已選中</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <div className="w-3 h-3 rounded-md bg-[#2a200a] border border-amber-400" />
                                        <span className="text-amber-300">我的號碼</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <div className="w-3 h-3 rounded-md bg-[#100e08]/60 border border-stone-800/40 opacity-50" />
                                        <span className="text-stone-500">已售出</span>
                                    </div>
                                </div>

                                {/* 號碼棋盤格 (Grid Board) */}
                                <div className="border border-amber-500/30 bg-[#0e0b06]/95 rounded-2xl p-3 shadow-inner max-h-[360px] overflow-y-auto">
                                    <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-7 xl:grid-cols-8 gap-2 p-1">
                                        {Array.from({ length: totalParticipants }).map((_, i) => { 
                                             const spot = i + 1; 
                                            const taken = takenSpots.all.has(spot); 
                                            const isMine = takenSpots.mine.has(spot);
                                            const isSelected = selectedSpots.has(spot);

                                            return (
                                                <button 
                                                    key={spot} 
                                                    type="button"
                                                    disabled={taken || isPurchaseBlocked}
                                                    onClick={() => handleSpotClick(spot)} 
                                                    className={cn(
                                                        "relative aspect-square rounded-xl flex flex-col items-center justify-center font-black transition-all duration-200 border cursor-pointer select-none", 
                                                        isMine ? "bg-gradient-to-b from-[#2e220a] to-[#1c1507] text-amber-300 border-amber-400/80 shadow-[0_0_12px_rgba(245,158,11,0.3)] cursor-not-allowed" :
                                                        taken ? "bg-[#100d08]/50 text-stone-600 border-stone-800/30 cursor-not-allowed opacity-40" : 
                                                        isSelected ? "bg-gradient-to-br from-yellow-300 via-amber-400 to-yellow-500 text-stone-950 font-black border-yellow-200 scale-105 shadow-[0_0_20px_rgba(245,158,11,0.7)] z-10" : 
                                                        "bg-[#181308] border-amber-500/25 text-amber-100 hover:border-amber-400 hover:text-yellow-200 hover:bg-amber-500/20 active:scale-95"
                                                    )}
                                                >
                                                    <span className="font-numbers text-xs sm:text-sm">{spot}</span>
                                                    {isMine && (
                                                        <span className="text-[8px] font-black text-amber-400 leading-none mt-0.5">我的</span>
                                                    )}
                                                    {isSelected && (
                                                        <CheckCircle2 className="w-3 h-3 text-stone-950 absolute top-1 right-1" />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            {/* 結帳與操作面板 */}
                            <div className="mt-6 pt-5 border-t border-amber-500/20 space-y-4">
                                {isRefunded ? (
                                    <div className="p-4 sm:p-5 text-center space-y-2 bg-rose-500/[0.06] rounded-2xl border border-rose-400/30">
                                        <p className="text-base sm:text-lg font-black text-rose-300 tracking-wide">
                                            💸 本團已流團並全額退鑽
                                        </p>
                                        <p className="text-xs font-bold text-slate-300">
                                            因未於截止前湊滿格數，系統已將所有認購鑽石全額退還至各藏友帳戶。
                                        </p>
                                    </div>
                                ) : isExpired ? (
                                    <div className="p-4 sm:p-5 text-center space-y-2 bg-amber-500/[0.06] rounded-2xl border border-amber-400/35">
                                        <p className="text-base sm:text-lg font-black text-amber-300 tracking-wide">
                                            ⏰ 本團募集時間已截止（待流團全額退鑽）
                                        </p>
                                        <p className="text-xs font-bold text-slate-300">
                                            目前暫停新增認購，後續將由系統或管理員統一執行流團退鑽作業。
                                        </p>
                                    </div>
                                ) : participantCount >= totalParticipants ? (
                                    <div className="p-4 sm:p-5 text-center space-y-3 bg-white/[0.03] rounded-2xl border border-amber-300/35">
                                        <div className="space-y-1">
                                            <p className="text-base sm:text-lg font-black text-[#FDE68A] tracking-wide">
                                                {luckBag.revealLottery
                                                    ? `✨ 直播開獎進行中（已揭曉 ${Array.isArray(luckBag.liveDrawDraft) ? luckBag.liveDrawDraft.length : 0} 項）`
                                                    : `🎉 本團已全數額滿（${totalParticipants} / ${totalParticipants} 格）`}
                                            </p>
                                            <p className="text-xs font-bold text-slate-300">
                                                {luckBag.autoDrawOnFull === false
                                                    ? '雙方可先於「名單」核對格號，管理員可切換至「直播大轉盤」依序抽出並鎖定結果。'
                                                    : '所有席位已售罄，系統即將或正在安排公開派獎入庫。'}
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() => setIsListOpen(true)}
                                                className="h-10 px-4 rounded-xl border-white/[0.14] bg-white/[0.04] text-slate-200 hover:border-amber-300/45 hover:text-[#FDE68A] font-bold text-xs cursor-pointer"
                                            >
                                                <Users className="w-4 h-4 mr-1.5 text-[#FDE68A]" />
                                                核對完整名單與號碼 ({participantCount} 人)
                                            </Button>

                                            {isAdminUser && (
                                                <Button
                                                    type="button"
                                                    onClick={() => setIsLiveWheelOpen(true)}
                                                    className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs shadow-[0_4px_20px_rgba(251,191,36,0.3)] hover:brightness-105 cursor-pointer"
                                                >
                                                    <Tv className="w-4 h-4 mr-1.5" />
                                                    {Array.isArray(luckBag.liveDrawDraft) && luckBag.liveDrawDraft.length > 0
                                                        ? `繼續直播大轉盤（已開 ${luckBag.liveDrawDraft.length} 項）`
                                                        : '開啟直播大轉盤開獎（管理員限定）'}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                                        <div className="w-full sm:w-auto text-center sm:text-left">
                                            <div className="flex items-center justify-center sm:justify-start gap-2">
                                                <span className="text-xs font-bold text-amber-300/70 uppercase tracking-wider">
                                                    已選 {selectedSpots.size} 格
                                                </span>
                                                {selectedSpots.size > 0 && (
                                                    <span className="text-[11px] font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/30">
                                                        即時試算
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center justify-center sm:justify-start gap-2 text-2xl sm:text-3xl font-black font-numbers text-amber-300 mt-1">
                                                {(selectedSpots.size * (luckBag.price || 0)).toLocaleString()}
                                                {currency === 'diamond' ? (
                                                    <DiamondIcon className="w-6 h-6 text-cyan-300" />
                                                ) : (
                                                    <PPlusIcon className="w-6 h-6" />
                                                )}
                                                <span className="text-xs text-amber-300/70 font-bold">
                                                    {currency === 'diamond' ? '鑽石' : '點'}
                                                </span>
                                            </div>
                                        </div>

                                        <Button 
                                            className="w-full sm:w-auto h-13 sm:h-14 rounded-2xl px-8 font-black bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 text-stone-950 hover:from-yellow-300 hover:to-amber-300 shadow-[0_0_25px_rgba(245,158,11,0.5)] transition-all active:scale-95 text-base cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border border-yellow-200" 
                                            disabled={selectedSpots.size === 0 || isSubmitting} 
                                            onClick={() => setIsConfirming(true)}
                                        >
                                            {isSubmitting ? (
                                                <div className="flex items-center gap-2">
                                                    <Loader2 className="w-5 h-5 animate-spin text-stone-950" />
                                                    <span>正在處理訂單...</span>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2">
                                                    <Zap className="w-5 h-5 fill-stone-950" />
                                                    <span>鎖定號碼並結帳 ({selectedSpots.size}格)</span>
                                                </div>
                                            )}
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        /* 已開獎狀態 */
                        <div className="flex flex-col items-center justify-center h-full text-center space-y-6 py-10">
                            <div className="p-4 rounded-full bg-amber-500/15 border border-amber-500/40 shadow-[0_0_30px_rgba(245,158,11,0.3)]">
                                <Trophy className="w-16 h-16 text-amber-400 animate-bounce" />
                            </div>
                            <div className="space-y-1">
                                <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-wider text-amber-400 font-headline">
                                    活動已圓滿開獎
                                </h2>
                                <p className="text-xs sm:text-sm text-slate-400 font-bold">
                                    恭喜所有獲獎藏友！卡片已全數登記並同步發放至收藏庫。
                                </p>
                            </div>
                            {luckBag.winners && (
                                <div className="w-full max-w-md p-6 bg-slate-950/80 border border-amber-500/30 rounded-3xl space-y-2 shadow-2xl">
                                    <span className="text-[11px] font-black uppercase text-amber-400/90 tracking-[0.25em]">
                                        👑 頭獎得主號碼
                                    </span>
                                    <p className="text-5xl sm:text-6xl font-black font-numbers text-amber-400 drop-shadow-[0_0_15px_rgba(245,158,11,0.5)]">
                                        # {luckBag.winners.first}
                                    </p>
                                    <p className="text-xs font-bold text-cyan-300 pt-1">
                                        得獎玩家：{purchases?.find(p => p.spotNumber === luckBag.winners?.first)?.username || (luckBag as any).winnerDetails?.first?.username || '查驗中...'}
                                    </p>
                                </div>
                            )}
                            <div className="flex flex-wrap items-center justify-center gap-2.5">
                                <Button 
                                    variant="outline" 
                                    className="rounded-xl border-white/20 bg-slate-900 text-slate-200 hover:bg-slate-800 font-bold px-6 h-11 cursor-pointer" 
                                    onClick={() => setIsListOpen(true)}
                                >
                                    查看格位參賽名單
                                </Button>
                            </div>

                            {/* 完整公開中獎名單一覽（自動開獎／直播大轉盤皆即時呈現） */}
                            {(() => {
                                const summaryRows =
                                    Array.isArray(luckBag.liveDrawResults) && luckBag.liveDrawResults.length > 0
                                        ? luckBag.liveDrawResults
                                        : (() => {
                                              const rows: Array<{
                                                  prizeKey: string;
                                                  tierLabel: string;
                                                  prizeTitle: string;
                                                  spotNumber: number;
                                                  username: string;
                                              }> = [];
                                              const findName = (spot?: number) =>
                                                  spot
                                                      ? purchases?.find((p) => p.spotNumber === spot)?.username ||
                                                        '幸運藏家'
                                                      : '';
                                              if (luckBag.winners?.first && luckBag.prizeCards?.first) {
                                                  rows.push({
                                                      prizeKey: 'first',
                                                      tierLabel: '頭獎',
                                                      prizeTitle: luckBag.prizeCards.first.name,
                                                      spotNumber: luckBag.winners.first,
                                                      username:
                                                          (luckBag as any).winnerDetails?.first?.username ||
                                                          findName(luckBag.winners.first),
                                                  });
                                              }
                                              if (luckBag.winners?.second && luckBag.prizeCards?.second) {
                                                  rows.push({
                                                      prizeKey: 'second',
                                                      tierLabel: '貳獎',
                                                      prizeTitle: luckBag.prizeCards.second.name,
                                                      spotNumber: luckBag.winners.second,
                                                      username:
                                                          (luckBag as any).winnerDetails?.second?.username ||
                                                          findName(luckBag.winners.second),
                                                  });
                                              }
                                              if (luckBag.winners?.third && luckBag.prizeCards?.third) {
                                                  rows.push({
                                                      prizeKey: 'third',
                                                      tierLabel: '參獎',
                                                      prizeTitle: luckBag.prizeCards.third.name,
                                                      spotNumber: luckBag.winners.third,
                                                      username:
                                                          (luckBag as any).winnerDetails?.third?.username ||
                                                          findName(luckBag.winners.third),
                                                  });
                                              }
                                              let fallbackTier = 4;
                                              luckBag.otherPrizesList?.forEach((c) => {
                                                  const spot = luckBag.winners?.[c.prizeId];
                                                  if (spot) {
                                                      rows.push({
                                                          prizeKey: c.prizeId,
                                                          tierLabel: `${fallbackTier} 獎`,
                                                          prizeTitle: c.name,
                                                          spotNumber: spot,
                                                          username:
                                                              (luckBag as any).winnerDetails?.[c.prizeId]?.username ||
                                                              findName(spot),
                                                      });
                                                  }
                                                  fallbackTier++;
                                              });
                                              luckBag.otherPointsList?.forEach((p) => {
                                                  const spot = luckBag.winners?.[p.prizeId];
                                                  if (spot) {
                                                      rows.push({
                                                          prizeKey: p.prizeId,
                                                          tierLabel: `${fallbackTier} 獎`,
                                                          prizeTitle: `${Number(p.points || 0).toLocaleString()} 鑽石保底`,
                                                          spotNumber: spot,
                                                          username:
                                                              (luckBag as any).winnerDetails?.[p.prizeId]?.username ||
                                                              findName(spot),
                                                      });
                                                  }
                                                  fallbackTier++;
                                              });
                                              return rows;
                                          })();

                                if (summaryRows.length === 0) return null;
                                return (
                                    <div className="w-full max-w-xl rounded-2xl border border-white/[0.1] bg-white/[0.03] p-4 text-left space-y-2.5">
                                        <div className="flex items-center justify-between text-xs font-black text-[#FDE68A]">
                                            <span className="inline-flex items-center gap-1.5">
                                                <Trophy className="w-4 h-4" />
                                                <span>本團完整公開中獎名單（{summaryRows.length} 項）</span>
                                            </span>
                                            <span className="text-[10px] font-semibold text-slate-400">
                                                {luckBag.drawMethod === 'live-wheel' ? '📺 直播大轉盤開出' : '⚡ 公平隨機開出'}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto custom-scrollbar pr-0.5">
                                            {summaryRows.map((row, idx) => (
                                                <div
                                                    key={`${row.prizeKey}-${idx}`}
                                                    className={cn(
                                                        'rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs',
                                                        idx === 0
                                                            ? 'border-amber-300/50 bg-amber-400/[0.09]'
                                                            : 'border-white/[0.07] bg-black/40'
                                                    )}
                                                >
                                                    <div className="min-w-0">
                                                        <span className="text-[10px] font-black text-[#FDE68A] block">
                                                            {row.tierLabel}
                                                        </span>
                                                        <span className="text-[11px] font-bold text-slate-200 truncate block">
                                                            {row.prizeTitle}
                                                        </span>
                                                    </div>
                                                    <span className="shrink-0 rounded-md bg-white/[0.06] border border-white/[0.09] px-2 py-0.5 text-[11px] font-black font-numbers text-[#FDE68A]">
                                                        #{row.spotNumber} {row.username}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()}

                            {luckBag.drawSeedHash && (
                                <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-white/[0.03] px-4 py-3 text-left space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
                                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                            <span>SHA-256 密碼學開獎雜湊驗證</span>
                                        </span>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                try {
                                                    await navigator.clipboard.writeText(luckBag.drawSeedHash || '');
                                                    setCopiedHash(true);
                                                    toast({ title: '已複製開獎雜湊' });
                                                    window.setTimeout(() => setCopiedHash(false), 1800);
                                                } catch {
                                                    // ignore
                                                }
                                            }}
                                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-black/40 px-2 py-1 text-[10.5px] font-bold text-slate-300 hover:border-amber-300/45 hover:text-[#FDE68A] transition cursor-pointer"
                                        >
                                            {copiedHash ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                            <span>{copiedHash ? '已複製' : '複製雜湊'}</span>
                                        </button>
                                    </div>
                                    <p className="font-mono text-[11px] text-slate-400 break-all select-all">
                                        {luckBag.drawSeedHash}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
            )}
            
            {/* 卡片大圖預覽 Modal (典藏級卡磚預覽) */}
            <Dialog open={!!previewCard} onOpenChange={(open) => !open && setPreviewCard(null)}>
                <DialogContent className="max-w-[min(92vw,360px)] bg-[#141008]/98 backdrop-blur-2xl border border-amber-500/30 rounded-[28px] p-5 flex flex-col items-center justify-center gap-3.5 [&>button:last-child]:hidden shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] overflow-hidden">
                    <DialogTitle asChild>
                        <VisuallyHidden>卡片大圖鑑賞</VisuallyHidden>
                    </DialogTitle>
                    {previewCard && (
                        <div className="w-full flex flex-col items-center gap-3">
                            <div className="text-center w-full px-2">
                                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/15 text-amber-300 inline-block mb-1">
                                    福袋大賞品項
                                </span>
                                <h3 className="font-headline font-black text-sm sm:text-base text-yellow-100 tracking-tight text-center leading-snug line-clamp-2">
                                    {previewCard.name}
                                </h3>
                            </div>
                            <div className="w-full max-w-[240px] aspect-[2.5/3.5] drop-shadow-[0_15px_30px_rgba(0,0,0,0.85)]">
                                <CardItem 
                                    name={previewCard.name} 
                                    imageUrl={previewCard.imageUrl} 
                                    backImageUrl={previewCard.backImageUrl} 
                                    imageHint={previewCard.name} 
                                    rarity="legendary" 
                                    isFlippable={true}
                                />
                            </div>
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1c160b] border border-amber-500/30 text-[11px] font-semibold text-amber-200">
                                <Sparkles className="w-3 h-3 text-amber-400 animate-pulse" />
                                <span>點擊卡片可 3D 翻面觀看背卡</span>
                            </div>
                        </div>
                    )}
                    <Button 
                        variant="ghost" 
                        size="icon" 
                        className="rounded-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 h-9 w-9 text-amber-200 hover:text-yellow-200 transition-all cursor-pointer" 
                        onClick={() => setPreviewCard(null)}
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </DialogContent>
            </Dialog>

            {/* 隨機選號 Dialog */}
            <Dialog open={isRandomPickOpen} onOpenChange={setIsRandomPickOpen}>
                <DialogContent className="max-w-[min(95vw,360px)] rounded-3xl bg-[#141008] border border-amber-500/40 p-6 text-white backdrop-blur-2xl shadow-2xl">
                    <DialogTitle className="font-headline font-black text-xl tracking-tight uppercase text-amber-300 flex items-center gap-2">
                        <Dices className="w-5 h-5 text-amber-400" />
                        電腦隨機號碼選取
                    </DialogTitle>
                    <DialogHeader>
                        <DialogDescription className="text-amber-200/70 font-bold text-xs">
                            輸入您想要由系統隨機為您鎖定的格數數量。
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        <Label className="text-[10px] font-black uppercase text-amber-300/80 mb-2 block text-center">
                            購買格數（剩餘可用 {remainingSpotsCount} 格）
                        </Label>
                        <Input 
                            type="number" 
                            min={1} 
                            max={remainingSpotsCount || 1} 
                            value={randomPickCount} 
                            onChange={(e) => setRandomPickCount(Number(e.target.value))} 
                            className="h-14 bg-[#1e170c] border-amber-500/30 rounded-2xl font-numbers text-3xl font-black text-center text-amber-300 focus-visible:ring-amber-500"
                        />
                    </div>
                    <DialogFooter className="sm:flex-col gap-2">
                        <Button 
                            onClick={handleRandomPick} 
                            className="w-full h-12 font-black rounded-2xl bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 text-stone-950 hover:from-yellow-300 hover:to-amber-300 shadow-lg cursor-pointer border border-yellow-200"
                        >
                            確認隨機挑選
                        </Button>
                        <Button 
                            variant="ghost" 
                            onClick={() => setIsRandomPickOpen(false)} 
                            className="w-full h-10 font-bold text-amber-300/70 hover:text-amber-200 cursor-pointer"
                        >
                            取消
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 參與名單/開獎公示 Dialog */}
            <Dialog open={isListOpen} onOpenChange={setIsListOpen}>
                <DialogContent className="max-w-4xl h-[85vh] sm:h-auto sm:max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden bg-[#141008] border border-amber-500/40 rounded-3xl text-white backdrop-blur-2xl shadow-2xl">
                    <DialogHeader className="p-6 bg-[#1a140b] border-b border-amber-500/25 shrink-0">
                        <DialogTitle className="font-headline font-black text-xl uppercase flex items-center gap-3 text-amber-300">
                            <Users className="w-6 h-6 text-amber-400" /> 
                            福袋號碼與藏友公示名單
                        </DialogTitle>
                        <DialogDescription className="text-amber-200/70 font-bold text-xs">
                            即時公開透明：檢視本福袋所有序號的參與狀態。
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto p-6 bg-[#0f0c07]/90 overscroll-contain">
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                            {Array.from({ length: totalParticipants }).map((_, i) => {
                                const spotNum = i + 1;
                                const p = purchases?.find(x => x.spotNumber === spotNum);
                                const isMySpot = p?.userId === user?.uid;
                                const winner = luckBag.winners && (
                                    luckBag.winners.first === spotNum ? '頭獎' :
                                    luckBag.winners.second === spotNum ? '貳獎' :
                                    luckBag.winners.third === spotNum ? '參獎' : null
                                );

                                return (
                                    <div 
                                        key={spotNum} 
                                        className={cn(
                                            "flex flex-col p-3 rounded-2xl border transition-all",
                                            winner ? "bg-amber-500/20 border-amber-400 shadow-lg shadow-amber-500/20" : 
                                            isMySpot ? "bg-gradient-to-b from-[#2e220a] to-[#1c1507] border-amber-400/80 text-amber-300" :
                                            p ? "bg-[#181308] border-amber-500/20" : "bg-[#100d08]/50 border-dashed border-amber-500/10 opacity-50"
                                        )}
                                    >
                                        <div className="flex justify-between items-start mb-1">
                                            <span className={cn("font-numbers font-black text-base", winner ? "text-yellow-300" : isMySpot ? "text-amber-300" : "text-amber-200/70")}>
                                                #{spotNum}
                                            </span>
                                            {winner && (
                                                <Badge className="bg-gradient-to-r from-yellow-400 to-amber-500 text-stone-950 font-black text-[9px] px-1.5 border-none uppercase shadow-sm">
                                                    👑 {winner}
                                                </Badge>
                                            )}
                                            {!winner && isMySpot && (
                                                <Badge className="bg-amber-500/25 text-amber-300 border border-amber-400/40 font-bold text-[9px] px-1.5">
                                                    我的
                                                </Badge>
                                            )}
                                        </div>
                                        <div className="truncate">
                                            {p ? (
                                                <p className="font-bold text-xs text-amber-100 truncate">{p.username || '神秘藏友'}</p>
                                            ) : (
                                                <p className="text-[10px] text-amber-300/40 font-medium italic">待選號</p>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                    <div className="p-4 border-t border-amber-500/25 bg-[#181308] shrink-0">
                        <Button onClick={() => setIsListOpen(false)} className="w-full h-12 rounded-2xl font-black bg-[#241c0c] border border-amber-500/30 text-amber-200 hover:bg-amber-500/20 hover:text-yellow-200 cursor-pointer">
                            關閉名單
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* 交易確認 Dialog */}
            <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
                <AlertDialogContent className="max-w-[min(95vw,420px)] rounded-3xl bg-[#141008] border border-amber-500/40 text-white backdrop-blur-2xl shadow-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="font-black text-xl uppercase tracking-tight text-amber-300 flex items-center gap-2">
                            <ShieldCheck className="w-5 h-5 text-amber-400" />
                            福袋選號購買確認
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="text-amber-100/90 font-bold space-y-4 pt-2">
                                <p className="text-sm leading-relaxed">
                                    確定要支付 <span className="text-amber-300 font-numbers font-black text-xl">{(selectedSpots.size * (luckBag.price || 0)).toLocaleString()}</span> {currency === 'diamond' ? '鑽石 💎' : 'P+ 點數'} 鎖定所選的 <span className="text-white font-black">{selectedSpots.size}</span> 個序號嗎？
                                </p>
                                
                                <div className="p-2.5 bg-[#1a140b] rounded-xl border border-amber-500/30 text-xs font-numbers text-amber-200 flex flex-wrap gap-1.5">
                                    <span className="font-sans font-bold text-amber-300/70">已選序號：</span>
                                    {Array.from(selectedSpots).sort((a,b) => a-b).map(num => (
                                        <span key={num} className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-black">
                                            #{num}
                                        </span>
                                    ))}
                                </div>

                                <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-left text-xs leading-relaxed space-y-1">
                                    <p className="font-black text-amber-300 flex items-center gap-1.5">
                                        <HelpCircle className="w-4 h-4 text-amber-400" /> 溫馨提醒：
                                    </p>
                                    <ul className="list-none pl-0 space-y-1 font-bold text-amber-200/80">
                                        <li>● 福袋屬募集制公平抽獎，一旦結帳鎖定恕無法退貨或取消。</li>
                                        <li>● 募集全滿後系統自動派獎，中獎卡片會直接登記在個人收藏庫。</li>
                                    </ul>
                                </div>
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="gap-3 mt-4">
                        <AlertDialogCancel className="h-12 rounded-xl font-bold bg-[#1e170c] border border-amber-500/30 text-amber-200 hover:bg-amber-500/20 hover:text-white flex-1 cursor-pointer">
                            取消
                        </AlertDialogCancel>
                        <AlertDialogAction 
                            onClick={handlePurchase} 
                            disabled={isSubmitting} 
                            className="h-12 rounded-xl font-black bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 text-stone-950 hover:from-yellow-300 hover:to-amber-300 shadow-lg flex-1 cursor-pointer border border-yellow-200"
                        >
                            確定購買
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
