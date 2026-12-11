'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useFirestore, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, doc, serverTimestamp, increment, runTransaction, arrayUnion } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import {
    AlertCircle, Sparkles, X, Play,
    RotateCcw, Dices, ShieldCheck, Library, ShoppingBag, Loader2, ZoomIn
} from 'lucide-react';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
import { SafeImage } from '@/components/safe-image';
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
import { fetchFairCommitment, generateClientSeed, revealMatchesCommitment } from '@/lib/fair-client';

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
    const [isCardPreviewOpen, setIsCardPreviewOpen] = useState(false);
    const [selectedNumbers, setSelectedNumbers] = useState<number[]>([1]);
    const [paymentCurrency, setPaymentCurrency] = useState<'diamond' | 'pplus'>('diamond');
    const [isSpinning, setIsSpinning] = useState(false);
    const [spinTransition, setSpinTransition] = useState(false);
    const [wheelRotation, setWheelRotation] = useState(0);
    const [finalResult, setFinalResult] = useState<{
        spot: number;
        won: boolean;
        via?: 'spin' | 'direct_buy';
        cashbackPoints?: number;
        consolationPoints?: number;
    } | null>(null);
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
    const isUnpriced = !(card?.sellPrice && card.sellPrice > 0);
    // 旋轉動畫期間暫緩將 Firestore 即時售出狀態套用到畫面，避免提前劇透中獎結果
    const displayOutOfStock = !isSpinning && isOutOfStock;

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
                    title: '提示：最多可選 9 格 (90% 主卡命中率)',
                    description: '為維持公平機制，單次轉盤最多選擇 9 個號碼（未中主卡仍必得保底球員普/特卡）。',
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
            setFinalResult({ spot: 0, won: true, via: 'direct_buy' });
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
        if (!user || !firestore || !card || selectedNumbers.length === 0 || isSpinning || isDirectBuying || isOutOfStock || isUnpriced) return;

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
            const committedHash = await fetchFairCommitment(idToken);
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
                    clientSeed: generateClientSeed(),
                    expectedServerHash: committedHash || undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || '拼卡挑戰失敗，請稍後再試。');
            }
            if (!(await revealMatchesCommitment(committedHash, data.fairness))) {
                toast({
                    variant: 'destructive',
                    title: '公平驗證警示',
                    description: '開獎公開的伺服器種子與開獎前的承諾雜湊不符，請截圖並聯繫客服。',
                });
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
                const cbPts = Number((transactionResult as any).cashbackPoints || 0);
                const cPts = Number((transactionResult as any).consolationCard?.points || 10);
                setFinalResult({
                    spot: transactionResult.spot,
                    won: transactionResult.won,
                    via: 'spin',
                    cashbackPoints: cbPts,
                    consolationPoints: cPts,
                });
                setCurrentRoundFairness(transactionResult.fairness);

                const cbText = cbPts > 0 ? `，並回饋 +${cbPts.toLocaleString()} P+ 紅利` : '';
                if (transactionResult.won) {
                    toast({
                        title: '恭喜獲得主卡！',
                        description: `命中 #${transactionResult.spot}，成功獲得「${card.name}」（已入庫）${cbText}。`,
                    });
                } else {
                    toast({
                        title: '已獲得保底球員普/特卡！',
                        description: `指針停在 #${transactionResult.spot}，獲得【隨機球員 普/特 卡（價值 ${cPts} 鑽）】${cbText}。`,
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
        if (isSpinning || isDirectBuying) return;
        if (!open) {
            setIsCardPreviewOpen(false);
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
            <DialogContent className="max-w-4xl w-[96vw] sm:w-[95vw] max-h-[94dvh] flex flex-col gap-0 overflow-hidden p-0 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 text-slate-100 rounded-2xl shadow-[0_28px_80px_rgba(0,0,0,0.9)] [&>button]:hidden">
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

                {/* 1. 固定頂部列：標題 + 餘額 + 關閉（手機版將餘額整合進頂部列，省出一整行空間） */}
                <div className="relative z-30 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-6 py-2.5 sm:py-3.5 bg-black/40 border-b border-amber-300/15">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <span className="w-[3px] h-5 sm:h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                            <h3 className="text-xs sm:text-lg font-black tracking-wide truncate flex items-center gap-1 sm:gap-1.5">
                                <span className="text-white hidden xs:inline">球員卡</span>
                                <span className="text-amber-300/60 font-normal hidden xs:inline">·</span>
                                <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                                    命運轉盤拼卡
                                </span>
                            </h3>
                            <p className="text-[11px] text-slate-400 tracking-wide hidden sm:block">
                                每格 10% 中獎機率 · 抽中立即存入個人收藏庫
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                        <div className="flex items-center gap-2 sm:gap-2.5 text-[11px] sm:text-xs font-mono font-bold tabular-nums bg-black/45 border border-amber-300/20 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5">
                            <span className="flex items-center gap-1 text-cyan-300">
                                <DiamondIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                {diamondBalance.toLocaleString()}
                            </span>
                            <span className="h-3 w-px bg-white/[0.12]" />
                            <span className="flex items-center gap-1 text-[#FDE68A]">
                                <PPlusIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                                {pplusBalance.toLocaleString()}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => handleDialogClose(false)}
                            disabled={isSpinning || isDirectBuying}
                            className="p-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                            aria-label="關閉對話框"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* 2. 主內容艙（手機版：上方橫向精簡卡訊 × 中央轉盤 × 底部控制台一屏免滑；桌機版：左右雙欄） */}
                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col lg:flex-row overscroll-contain">
                    {/* 手機／平板專屬：精簡橫向卡片摘要條（純淨縮圖不擋臉，點擊直接放大至畫面正中央檢視） */}
                    <div className="flex lg:hidden items-center gap-3 px-3 py-2 bg-black/30 border-b border-white/[0.08] shrink-0">
                        <button
                            type="button"
                            onClick={() => setIsCardPreviewOpen(true)}
                            className={cn(
                                "relative w-[48px] aspect-[2.5/3.6] rounded-lg overflow-hidden border border-amber-300/45 bg-black/60 shrink-0 shadow-md cursor-pointer active:scale-95 transition-transform",
                                displayOutOfStock && "grayscale-[0.9] opacity-60"
                            )}
                            aria-label="放大檢視卡片"
                        >
                            <SafeImage
                                src={card.imageUrl}
                                alt={card.name}
                                fill
                                className="object-cover"
                                sizes="64px"
                            />
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-xs font-bold text-white leading-snug break-words">
                                    {card.name}
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => setIsCardPreviewOpen(true)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/35 text-[10px] font-bold text-[#FDE68A] shrink-0 cursor-pointer active:scale-95 transition-transform"
                                >
                                    <ZoomIn className="w-3 h-3" />
                                    <span>看大圖</span>
                                </button>
                            </div>
                            <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums flex-wrap">
                                <span className="inline-flex items-center gap-1 text-slate-400">
                                    <span className="font-sans">原值</span>
                                    <DiamondIcon className="w-3 h-3" />
                                    <strong className="text-cyan-300 font-bold">{card.sellPrice ? card.sellPrice.toLocaleString() : '---'}</strong>
                                </span>
                                <span className="text-white/15">|</span>
                                <span className="inline-flex items-center gap-1 text-slate-400">
                                    <span className="font-sans">單格</span>
                                    <DiamondIcon className="w-3 h-3" />
                                    <strong className="text-[#FDE68A] font-bold">{diamondUnitPrice.toLocaleString()}</strong>
                                </span>
                            </div>
                        </div>
                        {displayOutOfStock && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-950/90 border border-rose-400/60 text-rose-200 text-[10px] font-bold shrink-0">
                                已抽出
                            </span>
                        )}
                    </div>

                    {/* 桌機版左欄：大尺寸卡片展示與價格摘要 */}
                    <div className="hidden lg:flex w-[38%] p-6 flex-col items-center justify-between bg-black/25 border-r border-white/[0.08] gap-5">
                        <div className="w-full flex flex-col items-center space-y-4">
                            <div className={cn(
                                "relative w-full max-w-[224px] aspect-[2.5/3.6] rounded-xl overflow-hidden border border-amber-300/25 bg-black/55 p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.65)]",
                                displayOutOfStock && "grayscale-[0.9] opacity-60"
                            )}>
                                <CardItem
                                    name={card.name}
                                    imageUrl={card.imageUrl}
                                    backImageUrl={card.backImageUrl}
                                    imageHint={card.imageHint || card.name}
                                    isFlippable={!displayOutOfStock}
                                    rarity={(card.rarity as any) || 'legendary'}
                                />

                                {displayOutOfStock && (
                                    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm rounded-xl p-2 pointer-events-none">
                                        <span className="border border-rose-400/70 bg-rose-950/90 px-4 py-1.5 rounded-lg text-rose-200 font-bold text-sm tracking-widest">
                                            已被玩家抽出
                                        </span>
                                    </div>
                                )}
                            </div>

                            <div className="text-center space-y-3 w-full">
                                <h2 className="text-base sm:text-lg font-bold text-white leading-snug break-words">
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

                    {/* 右欄（手機版為整個主舞台）：轉盤舞台 × 底部一體化控制台 */}
                    <div className="w-full lg:w-[62%] flex-1 flex flex-col justify-between">
                        {/* 轉盤聚光舞台 */}
                        <div className="flex-1 px-3 sm:px-6 py-1.5 sm:py-4 flex items-center justify-center bg-[radial-gradient(ellipse_70%_55%_at_50%_45%,rgba(253,230,138,0.06),transparent_72%)]">
                            <FortuneWheel
                                idPrefix="bet-wheel"
                                selectedNumbers={selectedNumbers}
                                wheelRotation={wheelRotation}
                                spinTransition={spinTransition}
                                disabled={isSpinning || isOutOfStock}
                                onToggleNumber={toggleNumber}
                                sizeClassName="w-[184px] h-[184px] sm:w-[240px] sm:h-[240px] lg:w-[280px] lg:h-[280px]"
                            />
                        </div>

                        {/* 底部一體化選號與啟動控制台 */}
                        <div className="bg-black/40 border-t border-amber-300/15 p-2.5 sm:p-5 space-y-2 sm:space-y-3 shrink-0">
                            {/* 支付幣別 + 快捷選號 */}
                            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                                <div className="grid grid-cols-2 bg-black/45 p-0.5 sm:p-1 rounded-xl border border-white/[0.08] shrink-0">
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => setPaymentCurrency('diamond')}
                                        className={cn(
                                            'px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums',
                                            paymentCurrency === 'diamond'
                                                ? 'bg-amber-400/15 border border-amber-300/40 text-cyan-200'
                                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                        )}
                                    >
                                        <DiamondIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                        <span>{diamondUnitPrice}/格</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => setPaymentCurrency('pplus')}
                                        className={cn(
                                            'px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums',
                                            paymentCurrency === 'pplus'
                                                ? 'bg-amber-400/15 border border-amber-300/40 text-[#FDE68A]'
                                                : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                        )}
                                    >
                                        <PPlusIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                                        <span>{pplusUnitPrice.toLocaleString()}/格</span>
                                    </button>
                                </div>

                                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-emerald-300 text-[10.5px] sm:text-xs font-bold whitespace-nowrap">
                                    <span>🎁 保底 1 張隨機球員卡</span>
                                </div>

                                <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('random')}
                                        className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.08] hover:border-amber-300/35 text-slate-200 text-[10.5px] sm:text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                    >
                                        <Dices className="w-3 h-3 text-[#FDE68A]" /> 隨機
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('odd')}
                                        className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.08] hover:border-amber-300/35 text-slate-300 hover:text-white text-[10.5px] sm:text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        單數
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('even')}
                                        className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.08] hover:border-amber-300/35 text-slate-300 hover:text-white text-[10.5px] sm:text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        雙數
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSpinning || isOutOfStock}
                                        onClick={() => handleQuickSelect('high8')}
                                        className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg bg-amber-400/10 hover:bg-amber-400/20 border border-amber-300/30 text-[#FDE68A] text-[10.5px] sm:text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        8格
                                    </button>
                                    {selectedNumbers.length > 0 && (
                                        <button
                                            type="button"
                                            disabled={isSpinning || isOutOfStock}
                                            onClick={() => handleQuickSelect('clear')}
                                            className="p-1 sm:p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
                                            title="清空選號"
                                        >
                                            <RotateCcw className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* 內嵌 1~10 號碼鍵盤槽 */}
                            <div className="p-1 sm:p-1.5 rounded-xl bg-black/45 border border-white/[0.07] grid grid-cols-5 sm:grid-cols-10 gap-1 sm:gap-1.5">
                                {numbers.map(num => {
                                    const isSelected = selectedNumbers.includes(num);
                                    return (
                                        <button
                                            key={num}
                                            type="button"
                                            disabled={isSpinning || isOutOfStock}
                                            onClick={() => toggleNumber(num)}
                                            className={cn(
                                                'h-7 sm:h-8 rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer tabular-nums',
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
                                            {finalResult.via === 'direct_buy' ? (
                                                <ShoppingBag className="w-4 h-4" />
                                            ) : (
                                                `#${finalResult.spot}`
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="font-semibold text-sm truncate">
                                                {finalResult.via === 'direct_buy'
                                                    ? '直購成功，卡片已存入收藏庫'
                                                    : finalResult.won
                                                    ? `命中 #${finalResult.spot}，獲得主卡「${card.name}」`
                                                    : `停在 #${finalResult.spot}・獲得【隨機球員 普/特 卡（價值 ${finalResult.consolationPoints || 10} 鑽）】`}
                                            </div>
                                            {finalResult.via !== 'direct_buy' && (
                                                <div className="text-xs text-slate-400 font-mono flex items-center gap-2 flex-wrap">
                                                    <span>已選格數：[{selectedNumbers.join(', ')}]</span>
                                                    {Number(finalResult.cashbackPoints || 0) > 0 && (
                                                        <span className="text-[#FDE68A] font-bold">
                                                            🎁 回饋 +{Number(finalResult.cashbackPoints).toLocaleString()} P+
                                                        </span>
                                                    )}
                                                </div>
                                            )}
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
                                            href={`/fairness?serverSeed=${encodeURIComponent(currentRoundFairness.serverSeed)}&serverHash=${encodeURIComponent(currentRoundFairness.serverHash)}&clientSeed=${encodeURIComponent(currentRoundFairness.clientSeed)}&nonce=${currentRoundFairness.nonce}&tab=bet&prob=${winProbability}`}
                                            target="_blank"
                                            className="text-emerald-400 hover:underline font-medium shrink-0"
                                        >
                                            公平驗證 ↗
                                        </Link>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 啟動轉盤 ＋ 直接購買按鈕列（手機也並排同列省空間） */}
                        <div className={cn('grid gap-2', directBuyDiamondPrice > 0 ? 'grid-cols-3' : 'grid-cols-1')}>
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <button
                                    type="button"
                                    disabled={isOutOfStock || isUnpriced || selectedNumbers.length === 0 || isSpinning || isDirectBuying || isInsufficientFunds}
                                    className={cn(
                                        'w-full h-10 sm:h-11 rounded-xl font-bold tracking-wide flex items-center justify-center gap-1.5 sm:gap-2 transition-all text-xs sm:text-sm cursor-pointer select-none px-2',
                                        directBuyDiamondPrice > 0 && 'col-span-2',
                                        isSpinning
                                            ? 'bg-white/[0.04] text-amber-200 border border-amber-300/30 cursor-not-allowed'
                                            : displayOutOfStock || isInsufficientFunds || isUnpriced
                                            ? 'bg-rose-950/40 border border-rose-500/30 text-rose-300 cursor-not-allowed'
                                            : selectedNumbers.length > 0 && !isDirectBuying
                                            ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_8px_22px_rgba(245,158,11,0.28)]'
                                            : 'bg-white/[0.04] text-slate-500 border border-white/[0.08] cursor-not-allowed'
                                    )}
                                >
                                    {isSpinning ? (
                                        <><Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin shrink-0" /> 轉盤旋轉中...</>
                                    ) : displayOutOfStock ? (
                                        <><AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span className="truncate">已被抽出</span></>
                                    ) : isUnpriced ? (
                                        <><AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span className="truncate">尚未定價</span></>
                                    ) : isInsufficientFunds ? (
                                        <><AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span className="truncate">餘額不足 ({totalPrice.toLocaleString()})</span></>
                                    ) : selectedNumbers.length === 0 ? (
                                        <><Dices className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> 請選號碼</>
                                    ) : (
                                        <><Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" /> <span className="truncate tabular-nums">轉盤 {winProbability}% · {totalPrice.toLocaleString()} {paymentCurrency === 'pplus' ? 'P+' : '鑽'}</span></>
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
                                            'w-full h-10 sm:h-11 px-2 sm:px-3 rounded-xl font-bold tracking-wide flex items-center justify-center gap-1 sm:gap-1.5 transition-all text-[11px] sm:text-sm cursor-pointer select-none border tabular-nums',
                                            displayOutOfStock || isDirectBuyInsufficientFunds || isSpinning
                                                ? 'bg-white/[0.03] border-white/[0.08] text-slate-500 cursor-not-allowed'
                                                : 'bg-white/[0.04] hover:bg-amber-400/15 border-amber-300/45 hover:border-amber-300/80 text-[#FDE68A]'
                                        )}
                                    >
                                        {isDirectBuying ? (
                                            <><Loader2 className="w-4 h-4 animate-spin" /> 購買中...</>
                                        ) : displayOutOfStock ? (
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

                {/* 手機／平板置中大圖預覽層（點縮圖或「看大圖」放大至畫面正中央再次確認卡面） */}
                {isCardPreviewOpen && (
                    <div
                        className="absolute inset-0 z-50 bg-[#060912]/92 backdrop-blur-md flex flex-col items-center justify-center p-5 gap-3.5 animate-in fade-in zoom-in-95 duration-150"
                        onClick={() => setIsCardPreviewOpen(false)}
                    >
                        <button
                            type="button"
                            onClick={() => setIsCardPreviewOpen(false)}
                            className="absolute top-3.5 right-3.5 p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.15] text-slate-200 hover:text-white cursor-pointer"
                            aria-label="關閉大圖預覽"
                        >
                            <X className="w-4 h-4" />
                        </button>

                        <div
                            className="relative w-[min(74vw,260px)] aspect-[2.5/3.6] rounded-2xl overflow-hidden border-2 border-amber-300/60 bg-black/70 p-1.5 shadow-[0_24px_64px_rgba(0,0,0,0.9),0_0_40px_rgba(253,230,138,0.18)]"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <CardItem
                                name={card.name}
                                imageUrl={card.imageUrl}
                                backImageUrl={card.backImageUrl}
                                imageHint={card.imageHint || card.name}
                                isFlippable={true}
                                rarity={(card.rarity as any) || 'legendary'}
                            />
                        </div>

                        <div className="text-center space-y-1 max-w-[280px] px-2" onClick={(e) => e.stopPropagation()}>
                            <p className="text-sm font-bold text-white leading-snug break-words">{card.name}</p>
                            <p className="text-[11px] text-amber-200/80 font-medium">
                                {card.backImageUrl ? '點擊卡片可翻面檢視背面 · 點擊空白處返回轉盤' : '點擊空白處返回轉盤'}
                            </p>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
