'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useFirestore, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, doc, serverTimestamp, increment, runTransaction, arrayUnion } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import {
    AlertCircle, Sparkles, X, Play,
    RotateCcw, Dices, ShieldCheck, Library, ShoppingBag, Loader2
} from 'lucide-react';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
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
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from '@/components/ui/dialog';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { CardItem } from '@/components/card-item';
import { FortuneWheel } from '@/components/fortune-wheel';
import { useToast } from '@/hooks/use-toast';
import { userLevels } from '@/components/member-level-crown';
import type { UserProfile } from '@/types/user-profile';
import type { LevelBenefit } from '@/types/system';
import Link from 'next/link';
import { createProvablyFairRound, sanitizeFirestorePayload, type ProvablyFairData } from '@/lib/provably-fair';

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

export function BettingGameDialog({
    card,
    children,
    categoryName,
    onSpinStart,
    onClose,
    disabled = false
}: {
    card: CardData;
    children: React.ReactNode;
    categoryName: string;
    onSpinStart?: () => void;
    onClose?: () => void;
    disabled?: boolean;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [selectedNumbers, setSelectedNumbers] = useState<number[]>([1]);
    const [paymentCurrency, setPaymentCurrency] = useState<'diamond' | 'pplus'>('diamond');
    const [isSpinning, setIsSpinning] = useState(false);
    const [spinTransition, setSpinTransition] = useState(false);
    const [wheelRotation, setWheelRotation] = useState(0);
    const [finalResult, setFinalResult] = useState<{ spot: number; won: boolean } | null>(null);
    const [currentRoundFairness, setCurrentRoundFairness] = useState<ProvablyFairData | null>(null);
    const [markedSoldInSession, setMarkedSoldInSession] = useState(false);
    const [isDirectBuying, setIsDirectBuying] = useState(false);

    const { user } = useUser();
    const firestore = useFirestore();
    const { toast } = useToast();

    const userProfileRef = useMemoFirebase(
        () => (firestore && user && isOpen) ? doc(firestore, 'users', user.uid) : null,
        [firestore, user, isOpen]
    );
    const { data: userProfile } = useDoc<UserProfile>(userProfileRef);
    const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!isOpen && spinTimerRef.current) {
            clearTimeout(spinTimerRef.current);
            spinTimerRef.current = null;
        }
        return () => {
            if (spinTimerRef.current) {
                clearTimeout(spinTimerRef.current);
                spinTimerRef.current = null;
            }
        };
    }, [isOpen]);

    // 彈窗開啟時即時訂閱該張卡片主檔狀態，確保其他玩家剛抽出時立即鎖定按鈕
    const liveCardRef = useMemoFirebase(
        () => (firestore && card?.id && isOpen) ? doc(firestore, 'allCards', card.id) : null,
        [firestore, card?.id, isOpen]
    );
    const { data: liveCardData } = useDoc<CardData>(liveCardRef);

    const isOutOfStock = Boolean(
        disabled ||
        card?.isSold ||
        (card as any)?.status === 'sold' ||
        liveCardData?.isSold ||
        (liveCardData as any)?.status === 'sold' ||
        markedSoldInSession ||
        finalResult?.won
    );

    const diamondBalance = userProfile?.points ?? 0;
    const pplusBalance = userProfile?.bonusPoints ?? 0;

    // 單格價格：卡片原價的 10%
    const diamondUnitPrice = useMemo(() => {
        if (!card?.sellPrice) return 10;
        return Math.max(1, Math.round(card.sellPrice * 0.1));
    }, [card?.sellPrice]);

    const pplusUnitPrice = useMemo(() => diamondUnitPrice * 10, [diamondUnitPrice]);

    const unitPrice = paymentCurrency === 'diamond' ? diamondUnitPrice : pplusUnitPrice;
    const totalPrice = selectedNumbers.length * unitPrice;
    const currentBalance = paymentCurrency === 'diamond' ? diamondBalance : pplusBalance;
    const isInsufficientFunds = currentBalance < totalPrice;
    const winProbability = selectedNumbers.length * 10;

    // 直購價格：卡片原價（鑽石 = sellPrice，紅利 P+ = sellPrice * 10）
    const directBuyDiamondPrice = Math.max(0, Number(card?.sellPrice || 0));
    const directBuyPplusPrice = directBuyDiamondPrice * 10;
    const directBuyPrice = paymentCurrency === 'diamond' ? directBuyDiamondPrice : directBuyPplusPrice;
    const isDirectBuyInsufficientFunds = currentBalance < directBuyPrice;

    const numbers = useMemo(() => Array.from({ length: 10 }, (_, i) => i + 1), []);

    const toggleNumber = (num: number) => {
        if (isOutOfStock || isSpinning) return;
        setFinalResult(null);

        if (selectedNumbers.includes(num)) {
            setSelectedNumbers(selectedNumbers.filter(n => n !== num));
        } else {
            if (selectedNumbers.length >= 9) {
                toast({
                    title: '提示：最多可選 9 格 (90% 勝率)',
                    description: '為維持公平競技機制，單次轉盤最多選擇 9 個號碼。',
                });
                return;
            }
            setSelectedNumbers([...selectedNumbers, num].sort((a, b) => a - b));
        }
    };

    const handleQuickSelect = (type: 'random' | 'odd' | 'even' | 'high8' | 'clear') => {
        if (isOutOfStock || isSpinning) return;
        setFinalResult(null);

        if (type === 'odd') {
            setSelectedNumbers([1, 3, 5, 7, 9]);
        } else if (type === 'even') {
            setSelectedNumbers([2, 4, 6, 8, 10]);
        } else if (type === 'high8') {
            const shuffled = [...numbers].sort(() => Math.random() - 0.5).slice(0, 8).sort((a, b) => a - b);
            setSelectedNumbers(shuffled);
        } else if (type === 'random') {
            const randomNum = Math.floor(Math.random() * 10) + 1;
            setSelectedNumbers([randomNum]);
        } else if (type === 'clear') {
            setSelectedNumbers([]);
        }
    };

    const handleDirectBuy = async () => {
        if (!user || !firestore || !card || isSpinning || isDirectBuying || isOutOfStock || directBuyDiamondPrice <= 0) return;

        if (userProfile && card.minLevel && card.minLevel !== '不限' && card.minLevel !== '新手收藏家') {
            const levelNames = userLevels.map(l => l.level);
            const userLvl = userProfile.userLevel || '新手收藏家';
            const userLvlIndex = levelNames.indexOf(userLvl);
            const reqLvlIndex = levelNames.indexOf(card.minLevel);
            if (userLvlIndex < reqLvlIndex) {
                toast({
                    variant: 'destructive',
                    title: '等級權限不足',
                    description: `本項目僅限「${card.minLevel}」以上會員購買，您目前的階級為「${userLvl}」。`,
                });
                return;
            }
        }

        if (isDirectBuyInsufficientFunds) {
            toast({
                variant: 'destructive',
                title: '點數餘額不足',
                description: `直購需要 ${directBuyPrice.toLocaleString()} ${paymentCurrency === 'diamond' ? '鑽石' : 'P+ 點'}，目前僅有 ${currentBalance.toLocaleString()}`,
            });
            return;
        }

        setIsDirectBuying(true);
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
                    paymentCurrency: paymentCurrency === 'pplus' ? 'p-point' : 'diamond',
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '直接購買失敗，請稍後再試。');
            }

            setMarkedSoldInSession(true);
            setFinalResult({ spot: 0, won: true });
            setCurrentRoundFairness(null);
            toast({
                title: '直購成功！',
                description: `已直接購入「${card.name}」，卡片已存入您的收藏庫。`,
            });
        } catch (e: any) {
            console.error('Direct buy error:', e);
            const msg = String(e?.message || '系統連線異常，請稍後再試');
            if (msg.includes('已售出') || msg.includes('已被其他玩家抽出') || msg.includes('已下架')) {
                setMarkedSoldInSession(true);
            }
            toast({
                title: '直購失敗',
                description: msg,
                variant: 'destructive',
            });
        } finally {
            setIsDirectBuying(false);
        }
    };

    const handleSpinWheel = async () => {
        if (!user || !firestore || !card || selectedNumbers.length === 0 || isSpinning || isOutOfStock) return;

        if (userProfile && card.minLevel && card.minLevel !== '不限' && card.minLevel !== '新手收藏家') {
            const levelNames = userLevels.map(l => l.level);
            const userLvl = userProfile.userLevel || '新手收藏家';
            const userLvlIndex = levelNames.indexOf(userLvl);
            const reqLvlIndex = levelNames.indexOf(card.minLevel);
            if (userLvlIndex < reqLvlIndex) {
                toast({
                    variant: 'destructive',
                    title: '等級權限不足',
                    description: `本項目僅限「${card.minLevel}」以上會員挑戰，您目前的階級為「${userLvl}」。`,
                });
                return;
            }
        }

        if (isInsufficientFunds) {
            toast({
                variant: 'destructive',
                title: '點數餘額不足',
                description: `需要 ${totalPrice.toLocaleString()} ${paymentCurrency === 'diamond' ? '鑽石' : 'P+ 點'}，目前僅有 ${currentBalance.toLocaleString()}`,
            });
            return;
        }

        if (onSpinStart) onSpinStart();
        setIsSpinning(true);
        setSpinTransition(false);
        setFinalResult(null);

        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/bet/execute', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    mode: 'spin',
                    cardId: card.id,
                    categoryName,
                    paymentCurrency,
                    selectedNumbers,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '拼卡挑戰失敗，請稍後再試。');
            }
            const transactionResult = {
                won: Boolean(data.won),
                spot: Number(data.spot),
                fairness: data.fairness as ProvablyFairData,
            };

            const sliceCenterDeg = (transactionResult.spot - 1) * 36;
            const targetMod = (360 - sliceCenterDeg) % 360;
            const currentMod = ((wheelRotation % 360) + 360) % 360;
            const delta = (targetMod - currentMod + 360) % 360;
            const nextRotation = wheelRotation + 360 * 5 + delta;

            setSpinTransition(true);
            setWheelRotation(nextRotation);

            if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
            spinTimerRef.current = setTimeout(() => {
                spinTimerRef.current = null;
                setIsSpinning(false);
                setSpinTransition(false);
                setFinalResult({
                    spot: transactionResult.spot,
                    won: transactionResult.won,
                });
                setCurrentRoundFairness(transactionResult.fairness);

                if (transactionResult.won) {
                    toast({
                        title: '恭喜中獎！',
                        description: `命中 #${transactionResult.spot}，成功贏得「${card.name}」，已存入您的收藏庫。`,
                    });
                } else {
                    toast({
                        title: '未命中幸運格',
                        description: `指針停在 #${transactionResult.spot}，未命中 [${selectedNumbers.join(', ')}]。`,
                        variant: 'destructive',
                    });
                }
            }, 5700);
        } catch (e: any) {
            console.error('Betting error:', e);
            const msg = String(e?.message || '系統連線異常，請稍後再試');
            if (msg.includes('已售出') || msg.includes('已被其他玩家抽出') || msg.includes('已下架')) {
                setMarkedSoldInSession(true);
            }
            toast({
                title: '拼卡失敗',
                description: msg,
                variant: 'destructive',
            });
            setIsSpinning(false);
            setSpinTransition(false);
        }
    };

    const handleDialogClose = (open: boolean) => {
        if (isSpinning) return;
        if (!open) {
            setFinalResult(null);
            setCurrentRoundFairness(null);
            setSelectedNumbers([1]);
            setSpinTransition(false);
            setMarkedSoldInSession(false);
            if (onClose) onClose();
        }
        setIsOpen(open);
    };

    return (
        <Dialog open={isOpen} onOpenChange={handleDialogClose}>
            <DialogTrigger asChild disabled={disabled}>
                {children}
            </DialogTrigger>
            <DialogContent className="max-w-4xl w-[95vw] max-h-[92vh] flex flex-col gap-0 overflow-hidden p-0 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 text-slate-100 rounded-2xl shadow-[0_28px_80px_rgba(0,0,0,0.9)] [&>button]:hidden">
                {/* 頂部與底部香檳金光線邊條 + 四角精雕角標 */}
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-40" />
                <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-40" />
                <span className="absolute top-2 left-2 w-3 h-3 border-t border-l border-amber-300/50 rounded-tl-[3px] pointer-events-none z-40" aria-hidden="true" />
                <span className="absolute top-2 right-2 w-3 h-3 border-t border-r border-amber-300/50 rounded-tr-[3px] pointer-events-none z-40" aria-hidden="true" />
                <span className="absolute bottom-2 left-2 w-3 h-3 border-b border-l border-amber-300/35 rounded-bl-[3px] pointer-events-none z-40" aria-hidden="true" />
                <span className="absolute bottom-2 right-2 w-3 h-3 border-b border-r border-amber-300/35 rounded-br-[3px] pointer-events-none z-40" aria-hidden="true" />

                <VisuallyHidden>
                    <DialogTitle>球員卡命運轉盤拼卡 - {card.name}</DialogTitle>
                </VisuallyHidden>

                {/* 1. 固定頂部列：標題 + 餘額 + 關閉（永不捲動裁切） */}
                <div className="relative z-30 shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-black/40 border-b border-amber-300/15">
                    <div className="flex items-center gap-3 min-w-0">
                        <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                            <h3 className="text-sm sm:text-lg font-black tracking-wide truncate flex items-center gap-1.5">
                                <span className="text-white">球員卡</span>
                                <span className="text-amber-300/60 font-normal">·</span>
                                <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                    命運轉盤拼卡
                                </span>
                            </h3>
                            <p className="text-[11px] text-slate-400 tracking-wide hidden sm:block">
                                每格 10% 中獎機率 · 抽中立即存入個人收藏庫
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        <div className="hidden sm:flex items-center gap-2.5 text-xs font-mono font-bold tabular-nums bg-black/45 border border-amber-300/20 rounded-xl px-3 py-1.5">
                            <span className="flex items-center gap-1 text-cyan-300">
                                <DiamondIcon className="w-3.5 h-3.5" />
                                {diamondBalance.toLocaleString()}
                            </span>
                            <span className="h-3 w-px bg-white/[0.12]" />
                            <span className="flex items-center gap-1 text-[#FDE68A]">
                                <PPlusIcon className="w-3.5 h-3.5 text-amber-300" />
                                {pplusBalance.toLocaleString()}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => handleDialogClose(false)}
                            disabled={isSpinning}
                            className="p-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                            aria-label="關閉對話框"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* 2. 可捲動主內容艙（左展示 × 右轉盤控制台） */}
                <div className="flex-1 overflow-y-auto flex flex-col lg:flex-row overscroll-contain">
                    {/* 左欄：卡片展示與價格摘要 */}
                    <div className="w-full lg:w-[38%] p-5 sm:p-6 flex flex-col items-center justify-between bg-black/25 border-b lg:border-b-0 lg:border-r border-white/[0.08] gap-5">
                        <div className="w-full flex flex-col items-center space-y-4">
                            <div className={cn(
                                "relative w-full max-w-[190px] sm:max-w-[224px] aspect-[2.5/3.6] rounded-xl overflow-hidden border border-amber-300/25 bg-black/55 p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.65)]",
                                isOutOfStock && "grayscale-[0.9] opacity-60"
                            )}>
                                <CardItem
                                    name={card.name}
                                    imageUrl={card.imageUrl}
                                    backImageUrl={card.backImageUrl}
                                    imageHint={card.imageHint || card.name}
                                    isFlippable={!isOutOfStock}
                                    rarity={(card.rarity as any) || 'legendary'}
                                />

                                {isOutOfStock && (
                                    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm rounded-xl p-2 pointer-events-none">
                                        <span className="border border-rose-400/70 bg-rose-950/90 px-4 py-1.5 rounded-lg text-rose-200 font-bold text-sm tracking-widest">
                                            已被玩家抽出
                                        </span>
                                    </div>
                                )}
                            </div>

                            <div className="text-center space-y-3 w-full">
                                <h2 className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-2">
                                    {card.name}
                                </h2>

                                <div className="grid grid-cols-2 divide-x divide-amber-200/[0.09] py-2.5 rounded-xl bg-black/40 border border-amber-300/20">
                                    <div className="px-2 text-center">
                                        <span className="text-[11px] text-slate-400 block">卡片原值</span>
                                        <span className="text-sm font-mono font-bold text-cyan-300 inline-flex items-center gap-1 mt-0.5 tabular-nums">
                                            <DiamondIcon className="w-3.5 h-3.5" />
                                            {card.sellPrice ? card.sellPrice.toLocaleString() : '---'}
                                        </span>
                                    </div>
                                    <div className="px-2 text-center">
                                        <span className="text-[11px] text-slate-400 block">單格挑戰</span>
                                        <span className="text-sm font-mono font-bold text-[#FDE68A] inline-flex items-center gap-1 mt-0.5 tabular-nums">
                                            <DiamondIcon className="w-3.5 h-3.5" />
                                            {diamondUnitPrice.toLocaleString()}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="pt-3 border-t border-white/[0.06] w-full flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/90 shrink-0" />
                            <span>Provably Fair 公平驗證 · 中獎直入收藏庫</span>
                        </div>
                    </div>

                    {/* 右欄：轉盤舞台 × 底部一體化控制台 */}
                    <div className="w-full lg:w-[62%] flex flex-col justify-between">
                        {/* 手機版內嵌餘額條 */}
                        <div className="flex sm:hidden items-center justify-between px-4 py-2.5 bg-black/30 border-b border-white/[0.07] text-xs font-mono tabular-nums">
                            <span className="text-slate-400 font-sans text-[11px]">我的餘額</span>
                            <div className="flex items-center gap-3">
                                <span className="flex items-center gap-1 text-cyan-300 font-bold">
                                    <DiamondIcon className="w-3.5 h-3.5" />
                                    {diamondBalance.toLocaleString()}
                                </span>
                                <span className="flex items-center gap-1 text-[#FDE68A] font-bold">
                                    <PPlusIcon className="w-3.5 h-3.5 text-amber-300" />
                                    {pplusBalance.toLocaleString()}
                                </span>
                            </div>
                        </div>

                        {/* 轉盤聚光舞台 */}
                        <div className="flex-1 px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-center bg-[radial-gradient(ellipse_70%_55%_at_50%_45%,rgba(253,230,138,0.06),transparent_72%)]">
                            <FortuneWheel
                                idPrefix="bet-wheel"
                                selectedNumbers={selectedNumbers}
                                wheelRotation={wheelRotation}
                                spinTransition={spinTransition}
                                disabled={isSpinning || isOutOfStock}
                                onToggleNumber={toggleNumber}
                            />
                        </div>

                        {/* 底部一體化選號與啟動控制台 */}
                        <div className="bg-black/40 border-t border-amber-300/15 p-4 sm:p-5 space-y-3">
                            {/* 支付幣別 + 快捷選號 */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="grid grid-cols-2 bg-black/45 p-1 rounded-xl border border-white/[0.08] shrink-0">
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => setPaymentCurrency('diamond')}
                                        className={cn(
                                            'px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums',
                                            paymentCurrency === 'diamond'
                                                ? 'bg-amber-400/15 border border-amber-300/40 text-cyan-200'
                                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                        )}
                                    >
                                        <DiamondIcon className="w-3.5 h-3.5" />
                                        <span>{diamondUnitPrice}/格</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => setPaymentCurrency('pplus')}
                                        className={cn(
                                            'px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums',
                                            paymentCurrency === 'pplus'
                                                ? 'bg-amber-400/15 border border-amber-300/40 text-[#FDE68A]'
                                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                        )}
                                    >
                                        <PPlusIcon className="w-3.5 h-3.5 text-amber-300" />
                                        <span>{pplusUnitPrice.toLocaleString()}/格</span>
                                    </button>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('random')}
                                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.08] hover:border-amber-300/35 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                    >
                                        <Dices className="w-3 h-3 text-[#FDE68A]" /> 隨機
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('odd')}
                                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.08] hover:border-amber-300/35 text-slate-300 hover:text-white text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        單數
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('even')}
                                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.08] hover:border-amber-300/35 text-slate-300 hover:text-white text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        雙數
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('high8')}
                                        className="px-2.5 py-1.5 rounded-lg bg-amber-400/10 hover:bg-amber-400/20 border border-amber-300/30 text-[#FDE68A] text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        8格 (80%)
                                    </button>
                                    {selectedNumbers.length > 0 && (
                                        <button
                                            type="button"
                                            disabled={isSpinning || isOutOfStock}
                                            onClick={() => handleQuickSelect('clear')}
                                            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
                                            title="清空選號"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* 內嵌 1~10 號碼鍵盤槽 */}
                            <div className="p-1.5 rounded-xl bg-black/45 border border-white/[0.07] grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                                {numbers.map(num => {
                                    const isSelected = selectedNumbers.includes(num);
                                    return (
                                        <button
                                            key={num}
                                            type="button"
                                            disabled={isSpinning || isOutOfStock}
                                            onClick={() => toggleNumber(num)}
                                            className={cn(
                                                'h-8 rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer tabular-nums',
                                                isSelected
                                                    ? 'bg-amber-400/20 border-amber-300/75 text-[#FDE68A] font-black shadow-[inset_0_1px_0_rgba(253,230,138,0.25)]'
                                                    : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:border-amber-300/35 hover:text-white'
                                            )}
                                        >
                                            {num}
                                        </button>
                                    );
                                })}
                            </div>

                        {/* 開獎結果提示 */}
                        {finalResult && (
                            <div className={cn(
                                'p-3.5 rounded-xl border space-y-2.5 animate-in fade-in zoom-in-95',
                                finalResult.won
                                    ? 'bg-emerald-950/40 border-emerald-400/40 text-emerald-100'
                                    : 'bg-rose-950/35 border-rose-500/30 text-rose-100'
                            )}>
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className={cn(
                                            'w-10 h-10 rounded-lg flex items-center justify-center font-mono text-base font-bold border shrink-0',
                                            finalResult.won
                                                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                                                : 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                                        )}>
                                            #{finalResult.spot}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="font-semibold text-sm truncate">
                                                {finalResult.won ? `命中 #${finalResult.spot}，成功獲得卡片` : `指針停在 #${finalResult.spot}，差一點點`}
                                            </div>
                                            <div className="text-xs text-slate-400 font-mono">
                                                已選格數：[{selectedNumbers.join(', ')}]
                                            </div>
                                        </div>
                                    </div>
                                    {finalResult.won ? (
                                        <Button asChild size="sm" className="h-8 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs shrink-0">
                                            <Link href="/collection" className="flex items-center gap-1">
                                                <Library className="w-3.5 h-3.5" />
                                                前往收藏庫
                                            </Link>
                                        </Button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => { setFinalResult(null); setCurrentRoundFairness(null); }}
                                            className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white shrink-0 cursor-pointer"
                                        >
                                            再轉一次
                                        </button>
                                    )}
                                </div>

                                {currentRoundFairness && (
                                    <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-slate-400">
                                        <span className="font-mono truncate max-w-[220px]">Hash: {currentRoundFairness.serverHash.slice(0, 18)}...</span>
                                        <Link
                                            href={`/fairness?serverSeed=${encodeURIComponent(currentRoundFairness.serverSeed)}&serverHash=${encodeURIComponent(currentRoundFairness.serverHash)}&clientSeed=${encodeURIComponent(currentRoundFairness.clientSeed)}&nonce=${currentRoundFairness.nonce}&tab=bet&prob=10`}
                                            target="_blank"
                                            className="text-emerald-400 hover:underline font-medium shrink-0"
                                        >
                                            公平驗證 ↗
                                        </Link>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 啟動轉盤 ＋ 直接購買按鈕列 */}
                        <div className={cn('grid gap-2', directBuyDiamondPrice > 0 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1')}>
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <button
                                    type="button"
                                    disabled={isOutOfStock || selectedNumbers.length === 0 || isSpinning || isDirectBuying || isInsufficientFunds}
                                    className={cn(
                                        'w-full h-11 rounded-xl font-bold tracking-wide flex items-center justify-center gap-2 transition-all text-sm cursor-pointer select-none',
                                        directBuyDiamondPrice > 0 && 'sm:col-span-2',
                                        isOutOfStock || isInsufficientFunds
                                            ? 'bg-rose-950/40 border border-rose-500/30 text-rose-300 cursor-not-allowed'
                                            : selectedNumbers.length > 0 && !isSpinning && !isDirectBuying
                                            ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_8px_22px_rgba(245,158,11,0.28)]'
                                            : 'bg-white/[0.04] text-slate-500 border border-white/[0.08] cursor-not-allowed'
                                    )}
                                >
                                    {isOutOfStock ? (
                                        <><AlertCircle className="w-4 h-4" /> 此卡片已被玩家抽出</>
                                    ) : isSpinning ? (
                                        <><Sparkles className="w-4 h-4 animate-spin" /> 轉盤旋轉中...</>
                                    ) : isInsufficientFunds ? (
                                        <><AlertCircle className="w-4 h-4" /> 餘額不足 (需 {totalPrice.toLocaleString()} {paymentCurrency === 'pplus' ? 'P+' : '鑽石'})</>
                                    ) : selectedNumbers.length === 0 ? (
                                        <><Dices className="w-4 h-4" /> 請選擇至少 1 個幸運格</>
                                    ) : (
                                        <><Play className="w-4 h-4 fill-current" /> 啟動轉盤 · {selectedNumbers.length} 格 ({winProbability}%) · {totalPrice.toLocaleString()} {paymentCurrency === 'pplus' ? 'P+' : '鑽石'}</>
                                    )}
                                </button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="rounded-2xl bg-[#0a0f1c] border border-white/[0.12] text-slate-100 max-w-md shadow-2xl">
                                <AlertDialogHeader>
                                    <AlertDialogTitle className="font-bold text-white text-base">
                                        確認啟動命運轉盤
                                    </AlertDialogTitle>
                                </AlertDialogHeader>
                                <div className="p-4 rounded-xl border border-white/[0.08] bg-black/35 text-xs text-slate-300 space-y-2.5">
                                    <div className="flex justify-between border-b border-white/[0.06] pb-2">
                                        <span className="text-slate-400">目標球員卡</span>
                                        <span className="font-semibold text-white truncate max-w-[200px]">{card.name}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-white/[0.06] pb-2">
                                        <span className="text-slate-400">選取號碼</span>
                                        <span className="font-mono font-bold text-[#FDE68A] tabular-nums">[{selectedNumbers.join(', ')}] ({winProbability}%)</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-slate-400">本次消耗</span>
                                        <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                                            {totalPrice.toLocaleString()} {paymentCurrency === 'pplus' ? '紅利 P+ 點' : '鑽石'}
                                        </span>
                                    </div>
                                </div>
                                <AlertDialogFooter className="gap-2">
                                    <AlertDialogCancel className="h-9 rounded-lg font-medium bg-white/[0.05] text-slate-300 border-white/[0.1] hover:bg-white/[0.1]">
                                        取消
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                        onClick={handleSpinWheel}
                                        className="h-9 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black border-none"
                                    >
                                        確認轉動
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>

                        {directBuyDiamondPrice > 0 && (
                            <AlertDialog>
                                <AlertDialogTrigger asChild>
                                    <button
                                        type="button"
                                        disabled={isOutOfStock || isSpinning || isDirectBuying || isDirectBuyInsufficientFunds}
                                        className={cn(
                                            'w-full h-11 px-3 rounded-xl font-bold tracking-wide flex items-center justify-center gap-1.5 transition-all text-xs sm:text-sm cursor-pointer select-none border tabular-nums',
                                            isOutOfStock || isDirectBuyInsufficientFunds
                                                ? 'bg-white/[0.03] border-white/[0.08] text-slate-500 cursor-not-allowed'
                                                : 'bg-white/[0.04] hover:bg-amber-400/15 border-amber-300/45 hover:border-amber-300/80 text-[#FDE68A]'
                                        )}
                                    >
                                        {isDirectBuying ? (
                                            <><Loader2 className="w-4 h-4 animate-spin" /> 購買中...</>
                                        ) : isOutOfStock ? (
                                            <span>已售出</span>
                                        ) : isDirectBuyInsufficientFunds ? (
                                            <span className="truncate">直購餘額不足</span>
                                        ) : (
                                            <>
                                                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                                                <span className="truncate">直購 {directBuyPrice.toLocaleString()} {paymentCurrency === 'pplus' ? 'P+' : '💎'}</span>
                                            </>
                                        )}
                                    </button>
                                </AlertDialogTrigger>
                                <AlertDialogContent className="rounded-2xl bg-[#0a0f1c] border border-white/[0.12] text-slate-100 max-w-md shadow-2xl">
                                    <AlertDialogHeader>
                                        <AlertDialogTitle className="font-bold text-white text-base">
                                            確認直接購買此球員卡
                                        </AlertDialogTitle>
                                    </AlertDialogHeader>
                                    <div className="p-4 rounded-xl border border-white/[0.08] bg-black/35 text-xs text-slate-300 space-y-2.5">
                                        <div className="flex justify-between border-b border-white/[0.06] pb-2">
                                            <span className="text-slate-400">目標球員卡</span>
                                            <span className="font-semibold text-white truncate max-w-[200px]">{card.name}</span>
                                        </div>
                                        <div className="flex justify-between border-b border-white/[0.06] pb-2">
                                            <span className="text-slate-400">取得方式</span>
                                            <span className="font-bold text-emerald-400">100% 直接入手 · 立即入庫</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-400">本次消耗</span>
                                            <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                                                {directBuyPrice.toLocaleString()} {paymentCurrency === 'pplus' ? '紅利 P+ 點' : '鑽石'}
                                            </span>
                                        </div>
                                    </div>
                                    <AlertDialogFooter className="gap-2">
                                        <AlertDialogCancel className="h-9 rounded-lg font-medium bg-white/[0.05] text-slate-300 border-white/[0.1] hover:bg-white/[0.1]">
                                            取消
                                        </AlertDialogCancel>
                                        <AlertDialogAction
                                            onClick={handleDirectBuy}
                                            className="h-9 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black border-none"
                                        >
                                            確認直購
                                        </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        )}
                        </div>
                        <p className="text-[11px] text-amber-200/80 text-center font-medium pt-0.5">
                            ※ 實際獎品以「圖片」為主，敘述可能錯誤。
                        </p>
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
