'use client';

import { useState,useEffect,useMemo,useId,useRef,memo } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useUser,useFirestore,useMemoFirebase,useDoc } from "@/firebase";
import { doc } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Trophy,Clock,Zap,Star,Diamond,Layers,X,Package,Sparkles,Eye,ChevronLeft,ChevronRight,Gift,Ticket,Lock,Unlock,Flame,AlertCircle,ShieldAlert,Heart,ShieldCheck,RefreshCw,Truck,ArrowRight,Loader2 } from 'lucide-react';
import { PPlusIcon,DiamondIcon,SportCategoryIcon,type SportCategoryKey } from '@/components/icons';
import { SafeImage } from '@/components/safe-image';
import { getTaiwanDateString } from '@/lib/daily-wheel';
import { format } from 'date-fns';
import { RandomPlayerCard } from '@/components/random-player-card';
import { userLevels } from '@/components/member-level-crown';
import { getEffectiveTicketCount,syncLocalPromoClaimsToFirestore } from '@/lib/promo-draw-service';
import { BlindBoxVisual } from '@/components/draw/BlindBoxVisual';
import { PoolRuleDisclosure } from '@/components/draw/pool-rule-disclosure';
import { FairCommitmentBadge } from '@/components/draw/fair-commitment-badge';
import { HYBRID_TIER_META } from '@/lib/hybrid-pool-preset';
import type { HybridTierCode } from '@/types/draw';
import { useAutoMatteImage } from '@/hooks/use-auto-matte-image';
import { isCardIdSettled } from '@/lib/pool-cards-cache';
import { useToast } from '@/hooks/use-toast';
import { useFavoritePools } from '@/hooks/use-favorite-pools';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { getBonusMultiplier } from '@/lib/bonus-event';

const PoolCardPreviewModal = dynamic(
    () => import('@/components/draw/PoolCardPreviewModal').then((m) => m.PoolCardPreviewModal),
    { ssr: false }
);
const PoolHybridBoardModal = dynamic(
    () => import('@/components/draw/PoolHybridBoardModal').then((m) => m.PoolHybridBoardModal),
    { ssr: false }
);

const VerifyAgeModal = dynamic(() => import('@/components/verify-age-modal').then(m => m.VerifyAgeModal), { ssr: false });
const PromoRedeemModal = dynamic(() => import('@/components/events/PromoRedeemModal').then(m => m.PromoRedeemModal), { ssr: false });
const PurchasePointsDialog = dynamic(() => import('@/components/purchase-points-dialog').then(m => m.PurchasePointsDialog), { ssr: false });

// (Re-adding interfaces and constants as in the file)
const RARITIES = ['legendary', 'rare', 'common'] as const;
type Rarity = typeof RARITIES[number];
const rarityStyles: Record<Rarity, { text: string, bg: string, border: string, shadow: string, label: string, icon: any, badgeBg: string }> = {
  legendary: { 
    text: 'text-amber-400', 
    bg: 'bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-950', 
    border: 'border-amber-500/50', 
    shadow: 'shadow-[0_0_20px_rgba(245,158,11,0.25)]', 
    label: 'A賞', 
    icon: Star,
    badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/50'
  },
  rare: { 
    text: 'text-purple-400', 
    bg: 'bg-gradient-to-br from-purple-500/20 via-slate-900 to-slate-950', 
    border: 'border-purple-500/50', 
    shadow: 'shadow-[0_0_20px_rgba(168,85,247,0.25)]', 
    label: 'B賞', 
    icon: Diamond,
    badgeBg: 'bg-purple-500/20 text-purple-300 border-purple-500/50'
  },
  common: { 
    text: 'text-cyan-400', 
    bg: 'bg-gradient-to-br from-cyan-500/15 via-slate-900 to-slate-950', 
    border: 'border-cyan-500/40', 
    shadow: 'shadow-[0_0_15px_rgba(34,211,238,0.2)]', 
    label: 'C賞', 
    icon: Layers,
    badgeBg: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
  },
};

interface CardData { id: string; name: string; imageUrl: string; backImageUrl?: string; imageHint: string; isSold?: boolean; category?: string; }
interface CardPool { id: string; name: string; description: string; price?: number; price3Draws?: number; price10Draws?: number; totalPacks?: number; remainingPacks?: number; hasProtection?: boolean; isFeatured?: boolean; currency?: 'diamond' | 'p-point' | 'both'; cardRarities?: { [cardId: string]: Rarity }; cards?: { cardId: string; quantity: number }[]; pointPrizes?: { prizeId: string; points: number; quantity: number; rarity: Rarity; name?: string; tierCode?: 'C' | 'D' }[]; lastPrizeCardId?: string; imageUrl?: string; startsAt?: { seconds: number; nanoseconds: number; }; expiresAt?: { seconds: number; nanoseconds: number; }; pointMultiplier?: number; pointMultiplierExpiresAt?: { seconds: number; nanoseconds: number; }; lockedBy?: string; lockedAt?: { seconds: number; nanoseconds: number; }; categoryId?: string; dailyLimit?: number; minLevel?: string; isAdult?: boolean; allowFreeDraw?: boolean; isEventPool?: boolean; exclusiveTicketOnly?: boolean; eventTicketName?: string; eventRules?: string; eventMaxDrawsPerUser?: number; isBlindBoxMode?: boolean; isHybridBlindSpMode?: boolean; spRevealed?: boolean; snipeAlertThreshold?: number; cardTiers?: Record<string, HybridTierCode>; cardCosts?: Record<string, number>; cardCertNumbers?: Record<string, string>; spBuybackPoints?: Record<string, number>; spUnlockProgressPct?: number; spEarlyBirdBonusPct?: number; spEarlyBirdBonusPPoints?: number; }
const LOCK_DURATION = 120;

export const PoolCard = memo(function PoolCard({ pool, allCardsMap, userProfile, categoryName, desktopHorizontal = false }: { pool: CardPool, allCardsMap: Map<string, CardData>, userProfile: any, categoryName?: string, desktopHorizontal?: boolean }) {
    const { user, isUserLoading } = useUser();
    const firestore = useFirestore();
    const router = useRouter();
    const { toast } = useToast();
    const [isPurchaseDialogOpen, setIsPurchaseDialogOpen] = useState(false);
    const [purchaseShortfall, setPurchaseShortfall] = useState<number>(0);
    const { isFavorite, toggleFavorite } = useFavoritePools(userProfile?.favoritePoolIds);
    const isPoolTracked = isFavorite(pool.id);

    // 主題分類識別（籃球 / 棒球 / 足球 / 寶可夢 / 其他）
    const poolCategoryBadge = useMemo(() => {
        type CatKey = 'basketball' | 'baseball' | 'soccer' | 'pokemon' | 'other';
        const matchKey = (raw?: string | null): CatKey | null => {
            if (!raw) return null;
            const s = raw.toLowerCase();
            if (/籃球|nba|basketball|wnba|hoops/.test(s)) return 'basketball';
            if (/棒球|mlb|baseball|bowman|topps|cpbl|npb/.test(s)) return 'baseball';
            if (/足球|soccer|football|fifa|uefa|premier league|laliga|world cup/.test(s)) return 'soccer';
            if (/寶可夢|pokemon|pokémon|ptcg|tcg|皮卡丘|遊戲王|航海王|one piece|yugioh/.test(s)) return 'pokemon';
            if (/其他|綜合|精選|收藏|other|misc|娛樂|動漫/.test(s)) return 'other';
            return null;
        };

        let key: CatKey | null = matchKey(categoryName) ?? matchKey(pool.categoryId) ?? matchKey(pool.name);

        // 若分類名稱/ID/卡池名未命中，從卡池內卡片的 category 或卡名多數決自動推斷
        if (!key && Array.isArray(pool.cards) && pool.cards.length > 0) {
            const counts: Record<CatKey, number> = { basketball: 0, baseball: 0, soccer: 0, pokemon: 0, other: 0 };
            for (const c of pool.cards) {
                const card = allCardsMap.get(c.cardId);
                if (!card) continue;
                const k = matchKey(card.category) ?? matchKey(card.name);
                if (k && k !== 'other') {
                    counts[k] += Math.max(1, c.quantity || 1);
                }
            }
            const best = (Object.entries(counts) as [CatKey, number][])
                .filter(([k]) => k !== 'other')
                .sort((a, b) => b[1] - a[1])[0];
            if (best && best[1] > 0) {
                key = best[0];
            }
        }

        const resolvedKey: CatKey = key ?? 'other';
        const customLabel = categoryName?.trim();

        switch (resolvedKey) {
            case 'basketball':
                return {
                    key: 'basketball' as SportCategoryKey,
                    label: '籃球卡池',
                    badgeClass: 'border-orange-400/45 text-orange-200 shadow-[0_0_10px_rgba(251,146,60,0.18)]',
                };
            case 'baseball':
                return {
                    key: 'baseball' as SportCategoryKey,
                    label: '棒球卡池',
                    badgeClass: 'border-rose-400/45 text-rose-200 shadow-[0_0_10px_rgba(251,113,133,0.18)]',
                };
            case 'soccer':
                return {
                    key: 'soccer' as SportCategoryKey,
                    label: '足球卡池',
                    badgeClass: 'border-emerald-400/45 text-emerald-200 shadow-[0_0_10px_rgba(52,211,153,0.18)]',
                };
            case 'pokemon':
                return {
                    key: 'pokemon' as SportCategoryKey,
                    label: '寶可夢',
                    badgeClass: 'border-yellow-300/50 text-yellow-200 shadow-[0_0_10px_rgba(253,224,71,0.2)]',
                };
            default:
                return {
                    key: 'other' as SportCategoryKey,
                    label: customLabel && customLabel !== '其他' ? customLabel : '其他精選',
                    badgeClass: 'border-amber-300/40 text-amber-200 shadow-[0_0_10px_rgba(253,230,138,0.16)]',
                };
        }
    }, [categoryName, pool.categoryId, pool.name, pool.cards, allCardsMap]);
    const [currentTime, setCurrentTime] = useState(new Date());
    const [previewCard, setPreviewCard] = useState<any | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [isInventoryOpen, setIsInventoryOpen] = useState(false);
    const [inventoryFilterRarity, setInventoryFilterRarity] = useState<Rarity | 'all'>('all');
    const [inventoryFilterTier, setInventoryFilterTier] = useState<'all' | 'A' | 'SP' | 'B' | 'C' | 'D' | 'LAST'>('all');

    // 點擊卡池上的特定賞別（金包／黑包／銀包／銅包／星光包）開啟清冊時，保留全部獎項展示並平滑捲動至該賞位置
    useEffect(() => {
        if (!isInventoryOpen || !pool.isHybridBlindSpMode || inventoryFilterTier === 'all') return;
        const timer = setTimeout(() => {
            const targetEl = document.getElementById(`pool-${pool.id}-tier-${inventoryFilterTier}`);
            if (targetEl) {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }, 80);
        return () => clearTimeout(timer);
    }, [isInventoryOpen, pool.isHybridBlindSpMode, pool.id, inventoryFilterTier]);
    const [isHybridBoardOpen, setIsHybridBoardOpen] = useState(false);
    const [isGodPackRulesOpen, setIsGodPackRulesOpen] = useState(false);
    const [hybridBoardLogs, setHybridBoardLogs] = useState<any[]>([]);
    const [isLoadingBoardLogs, setIsLoadingBoardLogs] = useState(false);
    const [isAgeVerifiedModalOpen, setIsAgeVerifiedModalOpen] = useState(false);
    const [isFreeTicketConfirmOpen, setIsFreeTicketConfirmOpen] = useState(false);
    const [selectedCurrency, setSelectedCurrency] = useState<'diamond' | 'p-point'>('diamond');
    const [landscapeUrls, setLandscapeUrls] = useState<Record<string, boolean>>({});

    // 任一卡池彈窗開啟時鎖定底層捲動，確保手機版彈窗始終精準置中於當前可視螢幕
    const hasPortalModalOpen = isFreeTicketConfirmOpen || isGodPackRulesOpen || isHybridBoardOpen || isInventoryOpen || Boolean(previewCard);
    useEffect(() => {
        if (!hasPortalModalOpen || typeof document === 'undefined') return;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, [hasPortalModalOpen]);
    const [pendingDraws, setPendingDraws] = useState<number>(0);
    const [pendingTicketMode, setPendingTicketMode] = useState<'none' | 'free' | 'event'>('none');
    const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
    const [selectedPrizeIndex, setSelectedPrizeIndex] = useState(0);
    const [activeShowcaseTier, setActiveShowcaseTier] = useState<'A' | 'SP' | 'B' | 'C' | 'D' | 'LAST'>('A');
    const [showcaseDragX, setShowcaseDragX] = useState(0);
    const showcaseTouchRef = useRef<{ startX: number; startY: number; swiped: boolean } | null>(null);

    // 🌟 3D 陀螺儀微傾斜與雷射流光 (Holo Foil) - 透過純 DOM 與 CSS 變數處理，零 React 重繪
    const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const rotateX = ((y - centerY) / centerY) * -12; // 最大傾斜 12 度
        const rotateY = ((x - centerX) / centerX) * 12;
        const mousePercentX = Math.round((x / rect.width) * 100);
        const mousePercentY = Math.round((y / rect.height) * 100);

        el.style.transform = `perspective(700px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.02, 1.02, 1.02)`;
        el.style.setProperty('--sheen-x', `${mousePercentX}%`);
        el.style.setProperty('--sheen-y', `${mousePercentY}%`);
        el.style.setProperty('--sheen-opacity', '0.9');
    };

    const handleCardMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        el.style.transform = 'perspective(700px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
        el.style.setProperty('--sheen-opacity', '0');
    };

    const effectiveTickets = useMemo(() => {
        return getEffectiveTicketCount(userProfile);
    }, [userProfile]);

    // 免費券同步已上移至頁面層級統一執行，避免每張 PoolCard 重複觸發

    const isAuthReady = !isUserLoading;
    const todayStr = getTaiwanDateString();
    const needsPoolStatsListener = Boolean(
        (pool.dailyLimit && pool.dailyLimit > 0) ||
        (pool.isEventPool && pool.eventMaxDrawsPerUser && pool.eventMaxDrawsPerUser > 0)
    );
    const poolStatsRef = useMemoFirebase(
        () => (firestore && user?.uid && pool.id && needsPoolStatsListener) ? doc(firestore, 'users', user.uid, 'poolStats', pool.id) : null,
        [firestore, user?.uid, pool.id, needsPoolStatsListener]
    );
    const { data: poolStats, isLoading: isLoadingStats } = useDoc<any>(poolStatsRef);

    useEffect(() => {
        // 僅在「確實處於保護鎖定中」或「尚未開賣的倒數中」才每秒刷新；開賣後立即停止每秒重繪
        const nowMs = Date.now();
        const hasActiveLock = Boolean(pool.hasProtection !== false && pool.lockedAt && pool.lockedBy);
        const startMs = pool.startsAt && typeof pool.startsAt.seconds === 'number' ? pool.startsAt.seconds * 1000 : 0;
        const hasActiveUpcomingStart = startMs > nowMs;
        const expMs = pool.expiresAt && typeof pool.expiresAt.seconds === 'number' ? pool.expiresAt.seconds * 1000 : 0;
        const multExpMs = pool.pointMultiplierExpiresAt && typeof pool.pointMultiplierExpiresAt.seconds === 'number'
            ? pool.pointMultiplierExpiresAt.seconds * 1000
            : 0;
        const hasActiveExpiry = expMs > nowMs || multExpMs > nowMs;

        if (!hasActiveLock && !hasActiveUpcomingStart && !hasActiveExpiry) return;

        setCurrentTime(new Date());
        const intervalMs = (hasActiveLock || hasActiveUpcomingStart) ? 1000 : 5000;
        const timer = setInterval(() => {
            const tickNow = Date.now();
            setCurrentTime(new Date(tickNow));
            // 若倒數與過期都已結束且沒有鎖定，自動清除計時器避免空轉
            if (!hasActiveLock && !(startMs > tickNow) && !(expMs > tickNow) && !(multExpMs > tickNow)) {
                clearInterval(timer);
            }
        }, intervalMs);
        return () => clearInterval(timer);
    }, [pool.hasProtection, pool.lockedAt, pool.lockedBy, pool.startsAt, pool.expiresAt, pool.pointMultiplierExpiresAt]);

    const todayDrawCount = useMemo(() => {
        if (!poolStats || poolStats.lastDrawDate !== todayStr) return 0;
        return poolStats.count || 0;
    }, [poolStats, todayStr]);

    const isDailyLimitReached = useMemo(() => {
        return !!(pool.dailyLimit && pool.dailyLimit > 0 && todayDrawCount >= pool.dailyLimit);
    }, [pool.dailyLimit, todayDrawCount]);

    const isMultiplierActive = useMemo(() => {
        if (!pool.pointMultiplier || pool.pointMultiplier <= 1) return false;
        if (!pool.pointMultiplierExpiresAt) return true;
        return currentTime < new Date(pool.pointMultiplierExpiresAt.seconds * 1000);
    }, [pool.pointMultiplier, pool.pointMultiplierExpiresAt, currentTime]);

    // 安全數值解析：若資料庫曾被舊版序列化寫入異常物件（如 { operand }），自動由實際剩餘卡片與點數賞重算，永不崩潰
    const safeRemainingPacks = useMemo(() => {
        if (typeof pool.remainingPacks === 'number' && Number.isFinite(pool.remainingPacks)) {
            return Math.max(0, pool.remainingPacks);
        }
        const cardsSum = (pool.cards || []).reduce((sum, c) => sum + Math.max(0, Number(c?.quantity || 0)), 0);
        const pointsSum = (pool.pointPrizes || []).reduce((sum, p) => sum + Math.max(0, Number(p?.quantity || 0)), 0);
        return cardsSum + pointsSum;
    }, [pool.remainingPacks, pool.cards, pool.pointPrizes]);

    const safeTotalPacks = useMemo(() => {
        if (typeof pool.totalPacks === 'number' && Number.isFinite(pool.totalPacks) && pool.totalPacks > 0) {
            return pool.totalPacks;
        }
        return Math.max(1, safeRemainingPacks);
    }, [pool.totalPacks, safeRemainingPacks]);

    const poolStatus = useMemo(() => {
        const parseSafeDate = (val: any): Date | null => {
            if (!val) return null;
            try {
                if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
                if (typeof val?.toDate === 'function') {
                    const d = val.toDate();
                    return isNaN(d.getTime()) ? null : d;
                }
                if (typeof val?.seconds === 'number') {
                    const d = new Date(val.seconds * 1000);
                    return isNaN(d.getTime()) ? null : d;
                }
                if (typeof val === 'string' || typeof val === 'number') {
                    const d = new Date(val);
                    return isNaN(d.getTime()) ? null : d;
                }
            } catch {
                return null;
            }
            return null;
        };

        const rawStatus = String((pool as any).status || '').toLowerCase();
        const isEndedEarly = Boolean((pool as any).endedEarly) || rawStatus === 'ended';
        const isSoldOut = safeRemainingPacks <= 0 || rawStatus === 'ended' || rawStatus === 'sold_out';
        if (isSoldOut) {
            return {
                status: 'sold-out',
                disabled: true,
                message: isEndedEarly
                    ? '本卡池已提前完售結束，可點擊 A 賞查看大獎得主！'
                    : '本卡池已全數售罄，可點擊 A 賞查看大獎得主！',
            };
        }

        const expiresAtDate = parseSafeDate(pool.expiresAt);
        if (expiresAtDate && currentTime > expiresAtDate) {
            return { status: 'expired', disabled: true, message: '已結束' };
        }

        const startsAtDate = parseSafeDate(pool.startsAt);
        if (startsAtDate && currentTime < startsAtDate) {
            const diffSecs = Math.max(1, Math.ceil((startsAtDate.getTime() - currentTime.getTime()) / 1000));
            const days = Math.floor(diffSecs / 86400);
            const hours = Math.floor((diffSecs % 86400) / 3600);
            const mins = Math.floor((diffSecs % 3600) / 60);
            const secs = diffSecs % 60;
            const pad = (n: number) => String(n).padStart(2, '0');
            const countdownText = days > 0
                ? `${days}天 ${pad(hours)}:${pad(mins)}:${pad(secs)}`
                : `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
            let launchTimeLabel = '預定時間';
            try {
                launchTimeLabel = format(startsAtDate, "MM/dd HH:mm");
            } catch {
                launchTimeLabel = '預定時間';
            }
            return {
                status: 'not-started',
                disabled: true,
                message: `${launchTimeLabel} 開放`,
                countdownText,
                launchTimeLabel,
                remainingSeconds: diffSecs,
            };
        }

        if (pool.hasProtection !== false && pool.lockedAt && pool.lockedBy) {
            const lockTime = parseSafeDate(pool.lockedAt);
            if (lockTime) {
                const rawDiff = Math.floor((currentTime.getTime() - lockTime.getTime()) / 1000);
                if (rawDiff < LOCK_DURATION) {
                    const remaining = Math.min(LOCK_DURATION, Math.max(1, LOCK_DURATION - Math.max(0, rawDiff)));
                    return {
                        status: pool.lockedBy === user?.uid ? 'locked-by-me' : 'locked',
                        disabled: pool.lockedBy !== user?.uid,
                        message: `${remaining}秒`,
                        remainingSeconds: remaining,
                    };
                }
            }
        }
        if (!isAuthReady || isLoadingStats) return { status: 'loading', disabled: true, message: '驗證中...' };
        const currentUserLevel = String(userProfile?.userLevel || (userProfile as any)?.level || '新手收藏家').trim();
        const userLevelInfo = userLevels.find(l => l.level === currentUserLevel) || userLevels[0];
        const minLevelInfo = userLevels.find(l => l.level === pool.minLevel);
        if ((pool as any).isVipOnly) {
            const targetVipLevel = String(pool.minLevel || '進階收藏家').trim();
            if (currentUserLevel !== targetVipLevel) {
                return { status: 'level-too-low', disabled: true, message: `僅限「${targetVipLevel}」專屬（不可跨級）` };
            }
        } else if (pool.minLevel && pool.minLevel !== '新手收藏家' && userLevelInfo && minLevelInfo && userLevelInfo.threshold < minLevelInfo.threshold) {
             return { status: 'level-too-low', disabled: true, message: `需等級 ${pool.minLevel} 以上` };
        }
        if (isDailyLimitReached) return { status: 'limit-reached', disabled: true, message: '今日次數已用完' };
        const eventCap = Number((pool as any).eventMaxDrawsPerUser || 0);
        const totalDrawnByUser = Number(poolStats?.totalCount ?? poolStats?.count ?? 0);
        if (pool.isEventPool && eventCap > 0 && totalDrawnByUser >= eventCap) {
            return { status: 'limit-reached', disabled: true, message: `已達活動上限 (${eventCap} 抽)` };
        }
        return { status: 'open', disabled: false, message: '' };
    }, [pool, currentTime, user, isDailyLimitReached, isLoadingStats, isAuthReady, userProfile, safeRemainingPacks, poolStats]);
    
    const rarityDetails = useMemo(() => {
        const serverRarity = (pool as any).publicRarityRemaining;
        if (serverRarity && typeof serverRarity === 'object') {
            const counts = {
                legendary: Math.max(0, Number(serverRarity.legendary || 0)),
                rare: Math.max(0, Number(serverRarity.rare || 0)),
                common: Math.max(0, Number(serverRarity.common || 0)),
            };
            const total = counts.legendary + counts.rare + counts.common;
            return {
                legendary: { count: counts.legendary, prob: total > 0 ? (counts.legendary / total) * 100 : 0 },
                rare: { count: counts.rare, prob: total > 0 ? (counts.rare / total) * 100 : 0 },
                common: { count: counts.common, prob: total > 0 ? (counts.common / total) * 100 : 0 },
                total
            };
        }

        const counts = { legendary: 0, rare: 0, common: 0 };
        let total = 0;
        
        if (safeRemainingPacks > 0) {
            pool.cards?.forEach(c => {
                const r = pool.cardRarities?.[c.cardId] || 'common';
                const cardData = allCardsMap.get(c.cardId);
                if (c.quantity > 0 && cardData && !cardData.isSold) {
                    if (r in counts) counts[r as Rarity] += c.quantity;
                    total += c.quantity;
                }
            });
            pool.pointPrizes?.forEach(p => {
                const r = p.rarity || 'common';
                if (p.quantity > 0) {
                    if (r in counts) counts[r as Rarity] += p.quantity;
                    total += p.quantity;
                }
            });
        }

        return {
            legendary: { count: counts.legendary, prob: total > 0 ? (counts.legendary / total) * 100 : 0 },
            rare: { count: counts.rare, prob: total > 0 ? (counts.rare / total) * 100 : 0 },
            common: { count: counts.common, prob: total > 0 ? (counts.common / total) * 100 : 0 },
            total
        };
    }, [pool, allCardsMap, safeRemainingPacks]);

    // 🎯 頭獎雷達與即將售罄衝刺狀態計算
    const legendaryRemainingCount = rarityDetails.legendary.count;
    const remainingPacks = safeRemainingPacks;
    const totalPacks = safeTotalPacks;
    const remainingPercent = Math.max(0, Math.min(100, Math.round((remainingPacks / totalPacks) * 100)));
    const isLastChance = remainingPacks > 0 && remainingPercent <= 30;

    // 🎯 明池盲開 ＋ 隱藏 SP 模式即時統計（含各包色剩餘與初始總數）
    const hybridStats = useMemo(() => {
        const counts: Record<'A' | 'SP' | 'B' | 'C' | 'D', number> = { A: 0, SP: 0, B: 0, C: 0, D: 0 };
        const totals: Record<'A' | 'SP' | 'B' | 'C' | 'D', number> = { A: 0, SP: 0, B: 0, C: 0, D: 0 };
        const serverTier = (pool as any).publicTierRemaining;
        const serverTierTotal = (pool as any).publicTierTotal;
        if (pool.isHybridBlindSpMode) {
            if (serverTier && typeof serverTier === 'object') {
                counts.A = Math.max(0, Number(serverTier.A || 0));
                counts.SP = Math.max(0, Number(serverTier.SP || 0));
                counts.B = Math.max(0, Number(serverTier.B || 0));
                counts.C = Math.max(0, Number(serverTier.C || 0));
                counts.D = Math.max(0, Number(serverTier.D || 0));
            } else if (remainingPacks > 0) {
                pool.cards?.forEach((c) => {
                    if (!c?.cardId || c.quantity <= 0) return;
                    const cardData = allCardsMap.get(c.cardId);
                    if (cardData?.isSold) return;
                    const tier = pool.cardTiers?.[c.cardId] || (pool.cardRarities?.[c.cardId] === 'legendary' ? 'A' : pool.cardRarities?.[c.cardId] === 'rare' ? 'B' : 'C');
                    if (tier in counts) counts[tier as keyof typeof counts] += c.quantity;
                });
                pool.pointPrizes?.forEach((p) => {
                    if (!p || p.quantity <= 0) return;
                    const tier = p.tierCode || (p.rarity === 'rare' ? 'C' : 'D');
                    if (tier in counts) counts[tier as keyof typeof counts] += p.quantity;
                });
            }

            if (serverTierTotal && typeof serverTierTotal === 'object') {
                totals.A = Math.max(counts.A, Number(serverTierTotal.A || 0));
                totals.SP = Math.max(counts.SP, Number(serverTierTotal.SP || 0));
                totals.B = Math.max(counts.B, Number(serverTierTotal.B || 0));
                totals.C = Math.max(counts.C, Number(serverTierTotal.C || 0));
                totals.D = Math.max(counts.D, Number(serverTierTotal.D || 0));
            } else {
                pool.cards?.forEach((c) => {
                    if (!c?.cardId) return;
                    const tier = pool.cardTiers?.[c.cardId] || (pool.cardRarities?.[c.cardId] === 'legendary' ? 'A' : pool.cardRarities?.[c.cardId] === 'rare' ? 'B' : 'C');
                    if (tier in totals) totals[tier as keyof typeof totals] += Math.max(1, Number((c as any).initialQuantity ?? c.quantity ?? 1));
                });
                pool.pointPrizes?.forEach((p) => {
                    if (!p) return;
                    const tier = p.tierCode || (p.rarity === 'rare' ? 'C' : 'D');
                    if (tier in totals) totals[tier as keyof typeof totals] += Math.max(0, Number((p as any).initialQuantity ?? p.quantity ?? 0));
                });
                const sumT = totals.A + totals.SP + totals.B + totals.C + totals.D;
                if (totalPacks > sumT) {
                    totals.D += totalPacks - sumT;
                }
                (['A', 'SP', 'B', 'C', 'D'] as const).forEach((t) => {
                    if (totals[t] < counts[t]) totals[t] = counts[t];
                });
            }
        }
        const topSum = counts.A + counts.SP + counts.B;
        const doubleHitRatePct = remainingPacks > 0 ? (topSum / remainingPacks) * 100 : 0;
        const snipeThreshold = pool.snipeAlertThreshold ?? 15;
        const isSnipeAlert = Boolean(
            pool.isHybridBlindSpMode &&
            remainingPacks > 0 &&
            remainingPacks <= snipeThreshold &&
            (counts.A + counts.SP) > 0
        );
        return { counts, totals, doubleHitRatePct, isSnipeAlert };
    }, [pool, allCardsMap, remainingPacks, totalPacks]);

    // 🎯 動態抽卡選項：剩餘不足 10 包時不顯示 10 抽，並自動提供全包/包尾選項
    const drawOptions = useMemo(() => {
        if (remainingPacks <= 0) {
            return [{ count: 1, label: '1 抽', isAllIn: false, isMax: false }];
        }
        const limit = typeof pool.dailyLimit === 'number' && pool.dailyLimit > 0 ? pool.dailyLimit : Infinity;
        const allow3 = typeof pool.price3Draws === 'number' && pool.price3Draws > 0 && limit >= 3;
        const allow10 = typeof pool.price10Draws === 'number' && pool.price10Draws > 0 && limit >= 10;

        // 若未設定多抽價格（或每日限 1 抽），僅顯示單抽
        if (!allow3 && !allow10) {
            return [{ count: 1, label: '1 抽', isAllIn: remainingPacks === 1, isMax: true }];
        }

        const opts: { count: number; label: string; isAllIn: boolean; isMax: boolean }[] = [
            { count: 1, label: '1 抽', isAllIn: remainingPacks === 1, isMax: false },
        ];
        if (allow3 && remainingPacks >= 3) {
            opts.push({ count: 3, label: '3 抽', isAllIn: remainingPacks === 3, isMax: false });
        }
        if (allow10 && remainingPacks >= 10) {
            opts.push({ count: 10, label: '10 抽', isAllIn: remainingPacks === 10, isMax: false });
        } else if ((allow3 || allow10) && remainingPacks > 1 && remainingPacks < 10 && remainingPacks <= limit && !opts.some((o) => o.count === remainingPacks)) {
            opts.push({ count: remainingPacks, label: `${remainingPacks} 抽`, isAllIn: true, isMax: false });
        }
        opts[opts.length - 1].isMax = true;
        return opts;
    }, [remainingPacks, pool.price3Draws, pool.price10Draws, pool.dailyLimit]);

    const { systemConfig } = useSystemConfig();
    const foilGradientId = `foilGold-${useId().replace(/:/g, '')}`;

    // 🎯 伺服器同步之 SP 解封與破冰 P+ 加碼計算（精確浮點比對，杜絕四捨五入提早顯示解封）
    const spEarlyBirdInfo = useMemo(() => {
        const spUnlockPct = typeof pool.spUnlockProgressPct === 'number' && Number.isFinite(pool.spUnlockProgressPct)
            ? Math.max(0, Math.min(50, pool.spUnlockProgressPct))
            : 20;
        const earlyBirdPct = Math.max(0, Math.min(100, Number(pool.spEarlyBirdBonusPct || 0)));
        const baseEarlyBird = earlyBirdPct > 0
            ? Math.round(Number(pool.price || 0) * (earlyBirdPct / 100))
            : Math.round(Math.max(0, Number(pool.spEarlyBirdBonusPPoints || 0)));
        const drawBonusMult = getBonusMultiplier(systemConfig?.bonusEvent, 'drawBonus');
        const earlyBirdPPoints = Math.round(baseEarlyBird * drawBonusMult);

        const drawnPacks = Math.max(0, totalPacks - remainingPacks);
        const exactDrawnPct = totalPacks > 0 ? (drawnPacks / totalPacks) * 100 : 100;
        const isSpUnlocked = spUnlockPct === 0 || exactDrawnPct >= spUnlockPct;
        const displayDrawnPct = isSpUnlocked
            ? Math.min(100, Math.round(exactDrawnPct))
            : Math.min(Math.max(0, spUnlockPct - 1), Math.floor(exactDrawnPct));
        const unlockThresholdPacks = Math.ceil((spUnlockPct / 100) * totalPacks);
        const eligiblePacksLeft = isSpUnlocked ? 0 : Math.max(0, unlockThresholdPacks - drawnPacks);
        const showEarlyBird = remainingPacks > 0 && spUnlockPct > 0 && earlyBirdPPoints > 0 && !isSpUnlocked;

        return {
            spUnlockPct,
            earlyBirdPct,
            earlyBirdPPoints,
            drawBonusMult,
            exactDrawnPct,
            displayDrawnPct,
            isSpUnlocked,
            eligiblePacksLeft,
            showEarlyBird,
        };
    }, [pool.spUnlockProgressPct, pool.spEarlyBirdBonusPct, pool.spEarlyBirdBonusPPoints, pool.price, totalPacks, remainingPacks, systemConfig?.bonusEvent]);

    const lastPrizeCard = pool.lastPrizeCardId ? allCardsMap.get(pool.lastPrizeCardId) : null;
    
    // 判斷此卡池預計展示的實體卡是否仍在批次載入中，避免首次進入時閃現不屬於該卡池的預設封面圖
    const hasPendingShowcaseCards = useMemo(() => {
        const isGodPackOnlyA = Boolean(pool.isHybridBlindSpMode);
        const expectedIds = new Set<string>();

        if (pool.cards && pool.cards.length > 0) {
            for (const c of pool.cards) {
                if (!c?.cardId) continue;
                if (isGodPackOnlyA && pool.cardTiers?.[c.cardId] !== 'A') continue;
                if (pool.cardTiers?.[c.cardId] === 'SP' && (!pool.spRevealed || (c.quantity ?? 0) > 0)) continue;
                expectedIds.add(c.cardId);
            }
        }
        if (pool.cardRarities) {
            Object.keys(pool.cardRarities).forEach((id) => {
                if (!id) return;
                if (isGodPackOnlyA && pool.cardTiers?.[id] !== 'A') return;
                const qty = pool.cards?.filter(c => c.cardId === id).reduce((acc, c) => acc + (c.quantity || 0), 0) || 0;
                if (pool.cardTiers?.[id] === 'SP' && (!pool.spRevealed || qty > 0)) return;
                expectedIds.add(id);
            });
        }
        if (!isGodPackOnlyA && pool.lastPrizeCardId) {
            expectedIds.add(pool.lastPrizeCardId);
        }

        if (expectedIds.size === 0) return false;
        let hasUnsettled = false;
        for (const id of expectedIds) {
            if (allCardsMap.has(id)) return false;
            if (!isCardIdSettled(id)) hasUnsettled = true;
        }
        return hasUnsettled;
    }, [pool, allCardsMap]);

    const topPrizesPreview = useMemo(() => {
        // 卡片資料尚在載入中時不回退顯示 pool.imageUrl 或 SP 封面，統一交給「卡片載入中」狀態顯示
        if (hasPendingShowcaseCards) return [];

        const availableCards: any[] = [];
        const addedCardIds = new Set<string>();
        const isGodPackOnlyA = Boolean(pool.isHybridBlindSpMode);

        if (pool.cards && pool.cards.length > 0) {
            for (const c of pool.cards) {
                if (!c.cardId) continue;
                if (addedCardIds.has(c.cardId)) continue;
                if (isGodPackOnlyA && pool.cardTiers?.[c.cardId] !== 'A') {
                    addedCardIds.add(c.cardId);
                    continue;
                }
                if (pool.cardTiers?.[c.cardId] === 'SP' && (!pool.spRevealed || (c.quantity ?? 0) > 0)) {
                    addedCardIds.add(c.cardId);
                    continue;
                }

                const data = allCardsMap.get(c.cardId);
                if (data) {
                    const rarity = pool.cardRarities?.[c.cardId] || (data as any).rarity || 'common';
                    const cardVal = pool.cardCosts?.[c.cardId] ?? (data as any).sellPrice ?? (data as any).estimatedValue ?? (data as any).price ?? (data as any).points ?? (data as any).value ?? 0;
                    
                    availableCards.push({
                        ...data,
                        type: 'card',
                        rarity,
                        quantity: c.quantity ?? 0,
                        cardVal: Number(cardVal) || 0,
                    });
                    addedCardIds.add(c.cardId);
                }
            }
        }

        if (pool.cardRarities) {
            Object.entries(pool.cardRarities).forEach(([id, rarity]) => {
                if (addedCardIds.has(id)) return;
                if (isGodPackOnlyA && pool.cardTiers?.[id] !== 'A') {
                    addedCardIds.add(id);
                    return;
                }
                const qty = pool.cards?.filter(c => c.cardId === id).reduce((acc, c) => acc + (c.quantity || 0), 0) || 0;
                if (pool.cardTiers?.[id] === 'SP' && (!pool.spRevealed || qty > 0)) {
                    addedCardIds.add(id);
                    return;
                }
                const data = allCardsMap.get(id);
                if (data) {
                    const cardVal = pool.cardCosts?.[id] ?? (data as any).sellPrice ?? (data as any).estimatedValue ?? (data as any).price ?? (data as any).points ?? (data as any).value ?? 0;
                    availableCards.push({
                        ...data,
                        type: 'card',
                        rarity,
                        quantity: qty,
                        cardVal: Number(cardVal) || 0,
                    });
                    addedCardIds.add(id);
                }
            });
        }

        // 最後賞限定卡片僅於非 GodPack 一番賞模式納入輪播（GodPack 一番賞主圖只顯示 A 賞）
        if (!isGodPackOnlyA && pool.lastPrizeCardId && !addedCardIds.has(pool.lastPrizeCardId)) {
            const lpData = allCardsMap.get(pool.lastPrizeCardId);
            if (lpData) {
                const cardVal = (lpData as any).sellPrice ?? (lpData as any).estimatedValue ?? (lpData as any).price ?? (lpData as any).points ?? (lpData as any).value ?? 0;
                availableCards.push({
                    ...lpData,
                    type: 'card',
                    rarity: 'legendary',
                    quantity: 1,
                    isLastPrize: true,
                    cardVal: Number(cardVal) || 0,
                });
                addedCardIds.add(pool.lastPrizeCardId);
            }
        }

        availableCards.sort((a, b) => {
            // 最貴的卡片永遠優先顯示（依卡片價值由高到低排序）
            const valA = Number(a.cardVal) || 0;
            const valB = Number(b.cardVal) || 0;
            if (valB !== valA) {
                return valB - valA;
            }
            // 同價位時有庫存優先
            const aHasStock = (a.quantity || 0) > 0 ? 1 : 0;
            const bHasStock = (b.quantity || 0) > 0 ? 1 : 0;
            if (bHasStock !== aHasStock) {
                return bHasStock - aHasStock;
            }
            return (a.name || '').localeCompare(b.name || '');
        });

        // 若尚有未抽出之神秘 SP 大獎且無其他已公開實體卡可展示，直接展示 3D 神秘大問號封印卡（取代預設黑底封面）
        const hiddenSpPlaceholder = Array.isArray((pool as any).hiddenSpPlaceholders)
            ? (pool as any).hiddenSpPlaceholders[0]
            : null;
        const activeSpCard = (pool.cards || []).find(
            (c) => c?.cardId && (c.quantity || 0) > 0 && pool.cardTiers?.[c.cardId] === 'SP'
        );
        if (availableCards.length === 0 && (hiddenSpPlaceholder || activeSpCard)) {
            const spData = activeSpCard ? allCardsMap.get(activeSpCard.cardId) : null;
            const spMarketVal = Number(
                hiddenSpPlaceholder?.announcedValue ??
                (activeSpCard ? pool.cardCosts?.[activeSpCard.cardId] : undefined) ??
                (spData as any)?.sellPrice ??
                0
            );
            availableCards.push({
                id: hiddenSpPlaceholder ? `hidden-sp-showcase-${hiddenSpPlaceholder.id}` : `hidden-sp-showcase-${activeSpCard!.cardId}`,
                name: '神秘隱藏 SP 大獎',
                imageUrl: '/secret_sp_card.jpg?v=2',
                rarity: 'legendary',
                quantity: activeSpCard?.quantity || 1,
                cardVal: spMarketVal,
                isPoolCover: true,
                isHiddenSpShowcase: true,
            });
        } else if (availableCards.length === 0 && pool.imageUrl) {
            availableCards.push({
                id: pool.id || 'cover-prize',
                name: pool.name || '卡池大獎',
                imageUrl: pool.imageUrl,
                rarity: 'legendary',
                quantity: pool.remainingPacks ?? 1,
                cardVal: pool.price ?? 0,
                isPoolCover: true,
            });
        }

        return availableCards;
    }, [pool, allCardsMap, hasPendingShowcaseCards]);

    const safePrizeIndex = topPrizesPreview.length > 0 ? Math.min(selectedPrizeIndex, topPrizesPreview.length - 1) : 0;
    const currentFeaturedPrize = topPrizesPreview[safePrizeIndex];
    const mattedFeaturedPrizeImage = useAutoMatteImage(
        currentFeaturedPrize?.isHiddenSpShowcase ? undefined : currentFeaturedPrize?.imageUrl,
        {
            darkThreshold: 45,
            trimInset: 2,
            feather: true,
        }
    );

    const allPrizesInPool = useMemo(() => {
        const list: any[] = [];
        const isBlindSanitized = Boolean((pool as any).isBlindSanitized);
        if (pool.cards) {
            pool.cards.forEach(c => {
                const data = allCardsMap.get(c.cardId);
                const rarity = pool.cardRarities?.[c.cardId] || 'common';
                if (data) {
                    const resolvedVal = Number(
                        pool.cardCosts?.[c.cardId] ??
                        (data as any).sellPrice ??
                        (data as any).estimatedValue ??
                        (data as any).price ??
                        (data as any).value ??
                        0
                    );
                    list.push({
                        id: c.cardId,
                        type: 'card',
                        name: data.name,
                        imageUrl: data.imageUrl,
                        backImageUrl: data.backImageUrl,
                        rarity,
                        quantity: c.quantity,
                        sellPrice: Number.isFinite(resolvedVal) ? resolvedVal : 0,
                        isSoldOut: isBlindSanitized ? false : (c.quantity <= 0 || data.isSold),
                        isPoints: false,
                    });
                }
            });
        }
        // 補回伺服器端剝離真實 cardId 後之隱藏 SP 佔位卡，維持神秘 SP 賞單顯示同時徹底防透視
        const hiddenSps = Array.isArray((pool as any).hiddenSpPlaceholders)
            ? (pool as any).hiddenSpPlaceholders
            : [];
        hiddenSps.forEach((sp: any, idx: number) => {
            list.push({
                id: sp?.id || `hidden-sp-${idx + 1}`,
                type: 'card',
                tierCode: 'SP',
                name: '神秘隱藏 SP 大獎',
                imageUrl: '/secret_sp_card.jpg?v=2',
                rarity: 'legendary',
                quantity: 1,
                isSoldOut: false,
                isPoints: false,
                isHiddenSpPlaceholder: true,
                announcedValue: Number(sp?.announcedValue || 0),
                sellPrice: Number(sp?.announcedValue || 0),
            });
        });
        if (pool.pointPrizes) {
            pool.pointPrizes.forEach((p, idx) => {
                list.push({
                    id: p.prizeId || `pp-${idx}`,
                    type: 'points',
                    tierCode: p.tierCode,
                    name: p.name || '隨機球員 普/特 卡',
                    imageUrl: '',
                    rarity: p.rarity || 'common',
                    quantity: p.quantity,
                    isSoldOut: p.quantity <= 0,
                    isPoints: true,
                    points: p.points,
                });
            });
        }
        return list;
    }, [pool, allCardsMap]);

    // 🎯 依包色整理賞別卡片群組與價格區間（含最後賞 LAST，供 GodPack 左側包色展台與右側即時配率表聯動）
    const hybridTierGroups = useMemo(() => {
        const pullOrder = ['A', 'SP', 'B', 'C', 'D'] as const;
        type TierKey = 'A' | 'SP' | 'B' | 'C' | 'D' | 'LAST';
        type TierGroupItem = {
            tier: TierKey;
            prizes: any[];
            remaining: number;
            total: number;
            minPrice: number;
            maxPrice: number;
            isPointsOnly: boolean;
            pointsVal: number;
        };
        const groups: Record<TierKey, TierGroupItem> = {
            A: { tier: 'A', prizes: [], remaining: 0, total: 0, minPrice: 0, maxPrice: 0, isPointsOnly: false, pointsVal: 0 },
            SP: { tier: 'SP', prizes: [], remaining: 0, total: 0, minPrice: 0, maxPrice: 0, isPointsOnly: false, pointsVal: 0 },
            B: { tier: 'B', prizes: [], remaining: 0, total: 0, minPrice: 0, maxPrice: 0, isPointsOnly: false, pointsVal: 0 },
            C: { tier: 'C', prizes: [], remaining: 0, total: 0, minPrice: 0, maxPrice: 0, isPointsOnly: false, pointsVal: 0 },
            D: { tier: 'D', prizes: [], remaining: 0, total: 0, minPrice: 0, maxPrice: 0, isPointsOnly: false, pointsVal: 0 },
            LAST: { tier: 'LAST', prizes: [], remaining: 0, total: 0, minPrice: 0, maxPrice: 0, isPointsOnly: false, pointsVal: 0 },
        };

        pullOrder.forEach((tierCode) => {
            const prizes = allPrizesInPool
                .filter((x: any) => {
                    if (x.type === 'points' || x.isPoints) {
                        const pTier = x.tierCode || (x.rarity === 'rare' ? 'C' : 'D');
                        return pTier === tierCode;
                    }
                    const cTier = x.tierCode || pool.cardTiers?.[x.id] || (x.rarity === 'legendary' ? 'A' : x.rarity === 'rare' ? 'B' : 'C');
                    return cTier === tierCode;
                })
                .sort((a: any, b: any) => Number(b.sellPrice || b.announcedValue || 0) - Number(a.sellPrice || a.announcedValue || 0));

            const physicalPrices = prizes
                .filter((p: any) => !p.isPoints)
                .map((p: any) => Number(p.sellPrice || p.announcedValue || 0))
                .filter((v: number) => Number.isFinite(v) && v > 0);
            const isPointsOnly = prizes.length > 0 && prizes.every((p: any) => p.isPoints);
            const rawPts = isPointsOnly ? Number(prizes[0]?.points || 0) : 0;
            const pointsVal = Number.isFinite(rawPts) && rawPts > 0 && rawPts !== 50 ? Math.round(rawPts) : 40;

            groups[tierCode] = {
                tier: tierCode,
                prizes,
                remaining: hybridStats.counts[tierCode] || 0,
                total: hybridStats.totals[tierCode] || 0,
                minPrice: physicalPrices.length > 0 ? Math.min(...physicalPrices) : 0,
                maxPrice: physicalPrices.length > 0 ? Math.max(...physicalPrices) : 0,
                isPointsOnly,
                pointsVal,
            };
        });

        const hasLastPrize = Boolean(pool.lastPrizeCardId);
        if (hasLastPrize) {
            const lpVal = Number(
                (pool as any).lastPrizeCost ??
                (lastPrizeCard as any)?.sellPrice ??
                (lastPrizeCard as any)?.estimatedValue ??
                (lastPrizeCard as any)?.price ??
                (lastPrizeCard as any)?.value ??
                0
            );
            const lpEntry = lastPrizeCard
                ? [{
                      id: lastPrizeCard.id || pool.lastPrizeCardId,
                      type: 'card',
                      tierCode: 'LAST',
                      name: lastPrizeCard.name,
                      imageUrl: lastPrizeCard.imageUrl,
                      backImageUrl: lastPrizeCard.backImageUrl,
                      rarity: 'legendary',
                      quantity: (pool as any).lastPrizeClaimed ? 0 : 1,
                      sellPrice: Number.isFinite(lpVal) ? lpVal : 0,
                      isLastPrize: true,
                      isPoints: false,
                  }]
                : [];
            groups.LAST = {
                tier: 'LAST',
                prizes: lpEntry,
                remaining: (pool as any).lastPrizeClaimed ? 0 : 1,
                total: 1,
                minPrice: Number.isFinite(lpVal) && lpVal > 0 ? lpVal : 0,
                maxPrice: Number.isFinite(lpVal) && lpVal > 0 ? lpVal : 0,
                isPointsOnly: false,
                pointsVal: 0,
            };
        }

        const activePullTiers = pullOrder.filter(
            (t) => groups[t].total > 0 || groups[t].remaining > 0 || groups[t].prizes.length > 0
        );
        const activeTiers: TierKey[] = hasLastPrize ? [...activePullTiers, 'LAST'] : [...activePullTiers];

        return { groups, activePullTiers, activeTiers, hasLastPrize };
    }, [allPrizesInPool, pool, lastPrizeCard, hybridStats]);

    const safeShowcaseTier: 'A' | 'SP' | 'B' | 'C' | 'D' | 'LAST' = hybridTierGroups.activeTiers.includes(activeShowcaseTier)
        ? activeShowcaseTier
        : (hybridTierGroups.activeTiers[0] || 'A');

    const executeDraw = (draws: number, useTicket: boolean = false, useEventTicket: boolean = false) => {
        setIsFreeTicketConfirmOpen(false);
        const targetDraws = useTicket ? 1 : draws;
        const ticketQuery = useEventTicket
            ? '&useEventTicket=true'
            : useTicket
                ? '&useTicket=true'
                : '';

        if (useTicket && user?.uid && firestore) {
            syncLocalPromoClaimsToFirestore(firestore, user.uid);
        }

        if (pool.isAdult) {
            setPendingDraws(targetDraws);
            setPendingTicketMode(useEventTicket ? 'event' : useTicket ? 'free' : 'none');
            setIsAgeVerifiedModalOpen(true);
        } else {
            const currencyQuery = pool.currency === 'both' ? `&paymentCurrency=${selectedCurrency}` : '';
            setIsDrawing(true);
            setTimeout(() => {
                router.push(`/draw/open?poolId=${pool.id}&draws=${targetDraws}${ticketQuery}${currencyQuery}`);
            }, 400);
        }
    };

    const [isReleasingLock, setIsReleasingLock] = useState(false);

    const handleReleaseMyLock = async () => {
        if (!user || pool.lockedBy !== user.uid || isReleasingLock) return;
        setIsReleasingLock(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/draw/release-lock', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ poolId: pool.id }),
            });
            if (!res.ok) {
                throw new Error('解除開獎保護失敗');
            }
            toast({
                title: '已解除開獎保護',
                description: '其他玩家現在可以立即抽取此卡池。',
            });
        } catch (err) {
            console.warn('Release pool lock failed:', err);
        } finally {
            setIsReleasingLock(false);
        }
    };

    const handlePayWithCurrency = (draws: number) => {
        const isPPoint = pool.currency === 'p-point';
        const isBoth = pool.currency === 'both';
        const baseCost = (pool.price || 0) * draws;
        const requiredPrice = draws === 1
            ? (pool.price || 0)
            : draws === 3
                ? (pool.price3Draws || baseCost)
                : draws === 10
                    ? (pool.price10Draws || baseCost)
                    : baseCost;

        if (user && requiredPrice > 0) {
            if (isBoth) {
                if (selectedCurrency === 'p-point') {
                    const currentPPoints = userProfile?.bonusPoints ?? 0;
                    if (currentPPoints < requiredPrice) {
                        const shortfall = requiredPrice - currentPPoints;
                        toast({
                            variant: 'destructive',
                            title: 'P+ 紅利點數不足',
                            description: `本次 ${draws} 抽需要 ${requiredPrice.toLocaleString()} P+，尚缺 ${shortfall.toLocaleString()} P+（可切換回鑽石支付）。`,
                        });
                        setIsFreeTicketConfirmOpen(false);
                        return;
                    }
                } else {
                    const currentDiamonds = userProfile?.points ?? 0;
                    if (currentDiamonds < requiredPrice) {
                        const shortfall = requiredPrice - currentDiamonds;
                        toast({
                            title: '鑽石餘額不足',
                            description: `本次 ${draws} 抽需要 ${requiredPrice.toLocaleString()} 💎，尚缺 ${shortfall.toLocaleString()} 💎（可切換改用 P+ 紅利支付或立即儲值）！`,
                        });
                        setIsFreeTicketConfirmOpen(false);
                        setPurchaseShortfall(shortfall);
                        setIsPurchaseDialogOpen(true);
                        return;
                    }
                }
            } else if (isPPoint) {
                const currentPPoints = userProfile?.bonusPoints ?? 0;
                if (currentPPoints < requiredPrice) {
                    const shortfall = requiredPrice - currentPPoints;
                    toast({
                        variant: 'destructive',
                        title: 'P+ 紅利點數不足',
                        description: `本次 ${draws} 抽需要 ${requiredPrice.toLocaleString()} P+，尚缺 ${shortfall.toLocaleString()} P+。`,
                    });
                    setIsFreeTicketConfirmOpen(false);
                    return;
                }
            } else {
                const currentDiamonds = userProfile?.points ?? 0;
                if (currentDiamonds < requiredPrice) {
                    const shortfall = requiredPrice - currentDiamonds;
                    toast({
                        title: '鑽石餘額不足',
                        description: `本次 ${draws} 抽需要 ${requiredPrice.toLocaleString()} 💎，尚缺 ${shortfall.toLocaleString()} 💎，已為您開啟快速儲值！`,
                    });
                    setIsFreeTicketConfirmOpen(false);
                    setPurchaseShortfall(shortfall);
                    setIsPurchaseDialogOpen(true);
                    return;
                }
            }
        }
        executeDraw(draws, false);
    };

    const handleDraw = (draws: number) => {
        if (poolStatus.disabled) {
            toast({
                variant: 'destructive',
                title: poolStatus.status === 'locked' ? '開獎保護中' : '目前無法抽卡',
                description: poolStatus.status === 'locked'
                    ? `其他玩家正在開獎保護中（剩餘 ${poolStatus.message}），請稍候再試。`
                    : (poolStatus.message || '此卡池目前暫停抽取。'),
            });
            return;
        }
        if (draws === 1 && pool.allowFreeDraw !== false && effectiveTickets > 0) {
            setIsFreeTicketConfirmOpen(true);
            return;
        }
        handlePayWithCurrency(draws);
    };

    const handleDrawWithTicket = () => {
        if (poolStatus.disabled) {
            toast({
                variant: 'destructive',
                title: poolStatus.status === 'locked' ? '開獎保護中' : '目前無法抽卡',
                description: poolStatus.status === 'locked'
                    ? `其他玩家正在開獎保護中（剩餘 ${poolStatus.message}），請稍候再試。`
                    : (poolStatus.message || '此卡池目前暫停抽取。'),
            });
            return;
        }
        if (effectiveTickets <= 0) {
            setIsPromoModalOpen(true);
            return;
        }
        setIsFreeTicketConfirmOpen(true);
    };

    return (
        <div className="relative font-sans text-slate-100">
            {isPurchaseDialogOpen && (
                <PurchasePointsDialog
                    open={isPurchaseDialogOpen}
                    requiredShortfall={purchaseShortfall}
                    onOpenChange={(open) => {
                        setIsPurchaseDialogOpen(open);
                        if (!open) setPurchaseShortfall(0);
                    }}
                />
            )}
            {isPromoModalOpen && (
                <PromoRedeemModal 
                    open={isPromoModalOpen} 
                    initialTab="redeem"
                    onOpenChange={setIsPromoModalOpen} 
                />
            )}
            {isAgeVerifiedModalOpen && (
                <VerifyAgeModal 
                    isOpen={isAgeVerifiedModalOpen}
                    onClose={() => setIsAgeVerifiedModalOpen(false)}
                    onConfirm={() => {
                        setIsAgeVerifiedModalOpen(false);
                        const ticketQuery =
                            pendingTicketMode === 'event'
                                ? '&useEventTicket=true'
                                : pendingTicketMode === 'free'
                                    ? '&useTicket=true'
                                    : '';
                        const currencyQuery = pool.currency === 'both' ? `&paymentCurrency=${selectedCurrency}` : '';
                        router.push(`/draw/open?poolId=${pool.id}&draws=${pendingDraws}${ticketQuery}${currencyQuery}`);
                    }}
                />
            )}

            {/* 🎟️ 免費抽卡券使用確認視窗 (透過 Portal 掛載至 body，確保手機版永遠置中於當前螢幕) */}
            {isFreeTicketConfirmOpen && typeof document !== 'undefined' && createPortal(
                <div 
                    className="fixed inset-0 h-[100dvh] w-screen z-[100] flex items-center justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/80 backdrop-blur-md animate-in fade-in-0 duration-200"
                    onClick={() => setIsFreeTicketConfirmOpen(false)}
                >
                    <div 
                        className="relative max-w-md w-full bg-[#0b101d]/95 border-2 border-emerald-500/50 rounded-3xl p-5 sm:p-6 shadow-[0_0_50px_rgba(16,185,129,0.25)] text-center space-y-4"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* 頂部動態邊框 */}
                        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-emerald-400 via-amber-400 to-cyan-400 rounded-t-3xl" />

                        {/* 標題與圖示 */}
                        <div className="space-y-1.5 pt-1">
                            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 mx-auto flex items-center justify-center text-2xl shadow-inner">
                                🎟️
                            </div>
                            <h3 className="text-lg sm:text-xl font-black text-white font-headline">
                                是否使用活動免費抽卡券？
                            </h3>
                            <p className="text-xs text-slate-300">
                                卡池：<span className="font-bold text-amber-300">{pool.name}</span>
                            </p>
                        </div>

                        {/* 客戶持有票券資訊卡 */}
                        <div className="p-3.5 rounded-2xl bg-emerald-950/70 border border-emerald-500/40 shadow-inner flex items-center justify-between">
                            <div className="flex items-center gap-2 text-left">
                                <Ticket className="w-6 h-6 text-emerald-400 shrink-0" />
                                <div>
                                    <div className="text-[11px] font-bold text-slate-300">您目前持有的免費券</div>
                                    <div className="text-[10px] text-emerald-400/80">每次開獎消耗 1 張 (1抽)</div>
                                </div>
                            </div>
                            <div className="text-right">
                                <span className="font-mono font-black text-2xl text-emerald-300">
                                    {effectiveTickets}
                                </span>
                                <span className="text-xs font-bold text-slate-400 ml-1">張</span>
                            </div>
                        </div>

                        {/* 說明文字 */}
                        <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed px-1">
                            使用免費券開獎 <span className="text-emerald-300 font-bold">完全不消耗任何點數/鑽石</span>。您也可以選擇保留免費券，改用帳戶內的點數/鑽石進行抽卡。
                        </p>

                        {/* 操作按鈕組 */}
                        <div className="space-y-2 pt-1">
                            <Button
                                onClick={() => executeDraw(1, true)}
                                className="w-full h-11 sm:h-12 text-xs sm:text-sm font-black rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                            >
                                <Ticket className="w-4 h-4 fill-slate-950" />
                                <span>使用 1 張免費券開獎 (0 點)</span>
                            </Button>

                            <Button
                                variant="outline"
                                onClick={() => handlePayWithCurrency(1)}
                                className="w-full h-10 sm:h-11 text-xs font-black rounded-xl border-slate-700 bg-slate-900/80 text-slate-200 hover:bg-slate-800 hover:text-white active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                            >
                                {(pool.currency === 'p-point' || (pool.currency === 'both' && selectedCurrency === 'p-point')) ? (
                                    <PPlusIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                ) : (
                                    <DiamondIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                )}
                                <span>保留免費券，以 {pool.price?.toLocaleString()} {(pool.currency === 'p-point' || (pool.currency === 'both' && selectedCurrency === 'p-point')) ? 'P+ 紅利' : '鑽石'} 抽卡</span>
                            </Button>

                            <Button
                                variant="ghost"
                                onClick={() => setIsFreeTicketConfirmOpen(false)}
                                className="w-full h-8 text-[11px] font-bold text-slate-400 hover:text-white rounded-lg"
                            >
                                取消
                            </Button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
            
            {desktopHorizontal && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-2 rounded-[26px] sm:rounded-[34px] blur-2xl opacity-75"
                    style={{
                        background:
                            'radial-gradient(ellipse 92% 88% at 50% 50%, rgba(253,230,138,0.14) 0%, rgba(245,158,11,0.06) 55%, transparent 82%)',
                    }}
                />
            )}

            <div className={cn(
                "relative w-full flex flex-col justify-between transition-[transform,border-color,box-shadow] duration-300 group select-none overflow-hidden rounded-2xl sm:rounded-3xl",
                desktopHorizontal
                    ? "bg-[#080c17]/90 backdrop-blur-2xl border border-amber-300/35 shadow-[inset_0_1px_0_rgba(253,230,138,0.24),0_28px_80px_rgba(0,0,0,0.9),0_0_28px_rgba(253,230,138,0.16),0_0_64px_rgba(245,158,11,0.08)]"
                    : "bg-[#0a0f1c] hover:-translate-y-1 border border-amber-300/35 hover:border-amber-300/70 shadow-[0_20px_52px_rgba(0,0,0,0.85),0_0_24px_rgba(253,230,138,0.12)] hover:shadow-[0_26px_60px_rgba(0,0,0,0.92),0_0_32px_rgba(253,230,138,0.22)]"
            )}>
                {/* ================= 1. 頂部精品光線邊條與標題列 ================= */}
                <div className="relative w-full shrink-0 z-20 pointer-events-none">
                    {/* 頂部香檳金光線邊條 */}
                    <div className="w-full h-[2px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" />

                    {/* 頂部曜石玻璃列（左上角運動／主題圖示圓章＋置中卡池模式印記＋右上角追蹤愛心） */}
                    <div className={cn(
                        "relative w-full px-3.5 sm:px-4 py-2.5 bg-gradient-to-b from-white/[0.05] via-[#0d1322]/90 to-[#0a0f1c] grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-white/[0.08]",
                        isLastChance && "from-amber-400/[0.14] via-[#131726]/95 to-[#0a0f1c] border-amber-300/25"
                    )}>
                        {/* 左上角：純圖示主題圓章＋限定階級／限抽狀態 */}
                        <div className="relative z-10 justify-self-start flex items-center gap-1.5 min-w-0">
                            <div
                                className={cn(
                                    "w-6 h-6 rounded-full bg-[#0a0f1c]/95 border flex items-center justify-center shrink-0",
                                    poolCategoryBadge.badgeClass
                                )}
                                title={poolCategoryBadge.label}
                                aria-label={poolCategoryBadge.label}
                            >
                                <SportCategoryIcon category={poolCategoryBadge.key} className="w-3.5 h-3.5" />
                            </div>
                            {pool.minLevel && pool.minLevel !== '新手收藏家' && (
                                <span className="hidden sm:inline-flex items-center bg-white/[0.05] text-[#FDE68A] border border-amber-300/35 font-bold text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap">
                                    {pool.minLevel}限定
                                </span>
                            )}
                            {Number(pool.dailyLimit) > 0 && (
                                <span className="hidden sm:inline-flex items-center bg-white/[0.05] text-slate-200 border border-white/[0.12] font-mono font-bold text-[10px] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                                    每日限 {pool.dailyLimit} 抽
                                </span>
                            )}
                        </div>

                        <div className="relative z-10 justify-self-center text-center whitespace-nowrap">
                            <span className="text-[9.5px] sm:text-[10px] font-black text-[#FDE68A] tracking-[0.22em] uppercase font-mono drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                                {pool.isHybridBlindSpMode
                                    ? '✦ GODPACK 一番賞 ✦'
                                    : pool.isBlindBoxMode
                                    ? '✦ 神秘盲盒模式 ✦'
                                    : '✦ P+ CARDER OFFICIAL PACK ✦'}
                            </span>
                        </div>

                        <div className="relative z-10 justify-self-end flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
                            {pool.expiresAt && (() => {
                                try {
                                    const secs = typeof (pool.expiresAt as any).seconds === 'number'
                                        ? (pool.expiresAt as any).seconds
                                        : (typeof (pool.expiresAt as any).toMillis === 'function'
                                            ? Math.floor((pool.expiresAt as any).toMillis() / 1000)
                                            : null);
                                    if (!secs) return null;
                                    const expDate = new Date(secs * 1000);
                                    if (isNaN(expDate.getTime())) return null;
                                    return (
                                        <span className="inline-flex items-center gap-1 bg-white/[0.04] text-slate-300 border border-white/[0.1] font-mono font-bold text-[10px] px-2 sm:px-2.5 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0">
                                            <Clock className="w-2.5 h-2.5 text-[#FDE68A]" />
                                            {format(expDate, 'M/d')} 下架
                                        </span>
                                    );
                                } catch {
                                    return null;
                                }
                            })()}
                            <button
                                type="button"
                                title={isPoolTracked ? '已追蹤此卡池（點擊取消）' : '追蹤此卡池'}
                                aria-label={isPoolTracked ? '取消追蹤此卡池' : '追蹤此卡池'}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    const added = toggleFavorite(pool.id);
                                    toast({
                                        title: added ? '❤️ 已加入我的追蹤' : '已取消追蹤',
                                        description: added
                                            ? `「${pool.name}」進入尾盤時將於列表頂部提醒您！`
                                            : `已從我的追蹤移除「${pool.name}」`,
                                    });
                                }}
                                className={cn(
                                    "w-6 h-6 rounded-full flex items-center justify-center border transition-[background-color,border-color,color,transform] duration-150 active:scale-95 cursor-pointer shrink-0",
                                    isPoolTracked
                                        ? "bg-rose-500/25 border-rose-400/60 text-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.35)]"
                                        : "bg-[#0a0f1c]/95 hover:bg-rose-500/15 border-white/15 hover:border-rose-400/45 text-slate-300 hover:text-rose-200"
                                )}
                            >
                                <Heart className={cn("w-3 h-3", isPoolTracked ? "fill-rose-400 text-rose-400" : "text-slate-300")} />
                            </button>
                        </div>

                        {/* 頂部密封條下緣柔和微折線 */}
                        <div className="absolute bottom-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-amber-400/50 to-transparent" />
                    </div>
                </div>

                {/* ================= 2. 卡包袋身主體 (BOOSTER PACK MAIN BODY) ================= */}
                <div className={cn(
                    "relative w-full p-3 sm:p-5 flex flex-col justify-between transition-[border-color,box-shadow] duration-300 overflow-hidden",
                    desktopHorizontal ? "bg-[#080c17] lg:px-6 lg:py-5" : "bg-[#0a0f1c]",
                    isLastChance && "shadow-[inset_0_0_28px_rgba(245,158,11,0.12)]"
                )}>
                    {/* 詳情頁橫向大視窗：博物館級暗黑曜石 × 香檳金奢華展示櫃背景系統（純 CSS 漸層＋極細金工框線，零卡頓） */}
                    {desktopHorizontal && (
                        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
                            {/* 1. 曜石定向光影基底：左側卡片展台微幅提亮、邊緣沉入深黑曜石 */}
                            <div
                                className="absolute inset-0"
                                style={{
                                    background:
                                        'radial-gradient(ellipse 85% 88% at 27% 46%, #162038 0%, #0d1426 44%, #070b15 100%)',
                                }}
                            />

                            {/* 2. 精密斜向拉絲香檳金屬微紋理（搭配徑向遮罩，呈現高定腕錶盤般的細膩反光） */}
                            <div
                                className="absolute inset-0 opacity-90"
                                style={{
                                    backgroundImage:
                                        'repeating-linear-gradient(135deg, rgba(253,230,138,0.032) 0px, rgba(253,230,138,0.032) 1px, transparent 1px, transparent 18px), repeating-linear-gradient(45deg, rgba(255,255,255,0.012) 0px, rgba(255,255,255,0.012) 1px, transparent 1px, transparent 36px)',
                                    maskImage: 'radial-gradient(ellipse 85% 80% at 50% 42%, black 20%, transparent 100%)',
                                    WebkitMaskImage: 'radial-gradient(ellipse 85% 80% at 50% 42%, black 20%, transparent 100%)',
                                }}
                            />

                            {/* 3. 展櫃頂部香檳金聚光錐（從上方柔打向左側大獎卡展台） */}
                            <div
                                className="absolute inset-0"
                                style={{
                                    background:
                                        'radial-gradient(ellipse 52% 62% at 27% 12%, rgba(253,230,138,0.14) 0%, rgba(245,158,11,0.045) 45%, transparent 74%), radial-gradient(ellipse 38% 42% at 88% 8%, rgba(253,230,138,0.065) 0%, transparent 70%)',
                                }}
                            />

                            {/* 4. 展台底部極克制的地平反光弧線（強化左側球卡浮空立體感） */}
                            <div
                                className="hidden lg:block absolute left-[27%] bottom-[13%] -translate-x-1/2 w-[300px] h-[44px] rounded-full"
                                style={{
                                    background:
                                        'radial-gradient(ellipse at center, rgba(253,230,138,0.16) 0%, rgba(253,230,138,0.04) 52%, transparent 76%)',
                                }}
                            />
                            <div className="hidden lg:block absolute left-[27%] bottom-[16%] -translate-x-1/2 w-[230px] h-[18px] rounded-[100%] border border-amber-300/[0.16] opacity-80" />

                            {/* 5. 低調壓紋 P+CARDER 金庫暗紋浮水印 */}
                            <div className="hidden lg:flex absolute left-[27%] top-[52%] -translate-x-1/2 -translate-y-1/2 flex-col items-center select-none opacity-[0.045]">
                                <span className="font-brand text-5xl font-black tracking-[0.26em] text-[#FDE68A] whitespace-nowrap">
                                    P+CARDER
                                </span>
                                <span className="font-mono text-[9px] font-bold tracking-[0.55em] text-amber-200 mt-1">
                                    VAULT EDITION
                                </span>
                            </div>

                            {/* 6. 四角精密 1px 香檳金工角標 */}
                            <span className="absolute top-3.5 left-3.5 w-4 h-4 border-t border-l border-amber-300/35 rounded-tl-[4px]" />
                            <span className="absolute top-3.5 right-3.5 w-4 h-4 border-t border-r border-amber-300/35 rounded-tr-[4px]" />
                            <span className="absolute bottom-3.5 left-3.5 w-4 h-4 border-b border-l border-amber-300/35 rounded-bl-[4px]" />
                            <span className="absolute bottom-3.5 right-3.5 w-4 h-4 border-b border-r border-amber-300/35 rounded-br-[4px]" />

                            {/* 7. 內縮暗角景深框 */}
                            <div className="absolute inset-0 shadow-[inset_0_0_96px_rgba(0,0,0,0.68)]" />
                        </div>
                    )}

                    {/* 僅於列表卡片模式顯示卡包鋁箔拉絲與浮水印 */}
                    {!desktopHorizontal && (
                    <>
                    {/* 卡包左右兩側溫潤柔和高光 (Soft Metallic Cushion Highlights) */}
                    <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-r from-white/10 via-amber-300/15 to-transparent pointer-events-none z-10" />
                    <div className="absolute inset-y-0 right-0 w-1.5 bg-gradient-to-l from-white/10 via-amber-300/15 to-transparent pointer-events-none z-10" />

                    {/* 鋁箔斜向反光流光 (Holographic Foil Sheen on Hover) */}
                    <div className="absolute -inset-full bg-gradient-to-tr from-transparent via-white/10 to-transparent rotate-12 pointer-events-none -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out z-10" />

                    {/* 🌟 卡包一體化背景系統 (深黑曜石拉絲鋁箔、菱形光柵折射、卡片專屬聚光台與卡包立體摺痕) */}
                    <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
                        {/* 1. 底層：深黑曜石拉絲金屬鋁箔基底 (Obsidian Brushed Foil Base) */}
                        <div className="absolute inset-0 bg-gradient-to-b from-[#0a0f1c] via-[#0d1424] to-[#070a12]" />

                        {/* 2. 實體卡包斜向拉絲金屬微紋理 (Sleek Diagonal Brushed Foil Micro-Pattern) */}
                        <div 
                            className="absolute inset-0 opacity-[0.45] group-hover:opacity-[0.65] transition-opacity duration-700"
                            style={{
                                backgroundImage: `repeating-linear-gradient(135deg, rgba(253, 230, 138, 0.03) 0px, rgba(253, 230, 138, 0.03) 1px, transparent 1px, transparent 12px)`
                            }}
                        />

                        {/* 3. 卡包中央大獎卡專屬展台聚光光錐 (Center Spotlight Flare) */}
                        <div 
                            className={cn(
                                "absolute top-[18%] left-1/2 -translate-x-1/2 w-[280px] sm:w-[320px] h-[280px] rounded-full blur-2xl pointer-events-none transition-opacity duration-700",
                                isLastChance 
                                    ? "bg-[radial-gradient(circle,rgba(244,63,94,0.3)_0%,rgba(245,158,11,0.25)_40%,transparent_70%)] animate-pulse" 
                                    : "bg-[radial-gradient(circle,rgba(245,158,11,0.22)_0%,rgba(251,191,36,0.12)_35%,rgba(6,182,212,0.06)_55%,transparent_72%)]"
                            )} 
                        />

                        {/* 3.5. 🌟 背景 P+Carder 典藏卡包立體文字 LOGO 浮水印 */}
                        <div className="absolute top-[45%] -translate-y-1/2 inset-x-0 flex flex-col items-center justify-center pointer-events-none select-none z-[1] opacity-[0.20] group-hover:opacity-[0.30] transition-opacity duration-700">
                            <span className="font-headline font-black text-xl xs:text-2xl sm:text-[28px] tracking-[0.2em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-600 drop-shadow-[0_2px_10px_rgba(245,158,11,0.5)] italic">
                                P+CARDER
                            </span>
                            <span className="font-mono text-[6.5px] sm:text-[7.5px] font-black tracking-[0.35em] text-amber-200/90 uppercase -mt-0.5">
                                AUTHENTIC TRADING CARDS
                            </span>
                        </div>

                        {/* 4. 卡包幾何防偽線條與金屬折角飾線 */}
                        <svg viewBox="0 0 380 200" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none opacity-30 group-hover:opacity-45 transition-opacity duration-500" xmlns="http://www.w3.org/2000/svg">
                            <defs>
                                <linearGradient id={foilGradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.8" />
                                    <stop offset="50%" stopColor="#fde047" stopOpacity="1" />
                                    <stop offset="100%" stopColor="#d97706" stopOpacity="0.5" />
                                </linearGradient>
                            </defs>
                            <path d="M 0 45 L 35 45 L 55 25 L 90 25" stroke={`url(#${foilGradientId})`} strokeWidth="0.8" fill="none" />
                            <path d="M 380 45 L 345 45 L 325 25 L 290 25" stroke={`url(#${foilGradientId})`} strokeWidth="0.8" fill="none" />
                            <line x1="20" y1="180" x2="60" y2="180" stroke={`url(#${foilGradientId})`} strokeWidth="0.6" strokeDasharray="2 3" />
                            <line x1="340" y1="180" x2="380" y2="180" stroke={`url(#${foilGradientId})`} strokeWidth="0.6" strokeDasharray="2 3" />
                            <circle cx="55" cy="25" r="1.5" fill="#fde047" />
                            <circle cx="325" cy="25" r="1.5" fill="#fde047" />
                        </svg>

                        <div className="absolute top-0 inset-x-0 h-4 bg-gradient-to-b from-black/80 to-transparent pointer-events-none" />
                        <div className="absolute bottom-0 inset-x-0 h-4 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />

                        <div className="absolute inset-0 pointer-events-none overflow-hidden">
                            <span className="absolute bottom-12 left-[15%] w-1.2 h-1.2 rounded-full bg-amber-300 blur-[0.3px] animate-particle-1" />
                            <span className="absolute bottom-20 right-[18%] w-1 h-1 rounded-full bg-yellow-200 blur-[0.2px] animate-particle-2" />
                            <span className="absolute top-24 left-[30%] w-1 h-1 rounded-full bg-amber-400 blur-[0.3px] animate-particle-3" />
                        </div>

                        <div className="absolute inset-0 bg-radial-gradient from-transparent via-black/25 to-black/60 pointer-events-none" />
                    </div>
                    </>
                    )}

                    {/* 頂部微光裝飾線 (衝刺時轉為燃燒金紅流光) */}
                    <div className={cn(
                        "absolute top-0 left-0 w-full h-[2px] z-10 transition-opacity duration-500",
                        isLastChance 
                            ? "bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500 animate-pulse" 
                            : "bg-gradient-to-r from-transparent via-amber-400/70 to-transparent"
                    )}></div>

                {/* 內部核心內容 (提升至 z-10 確保文字與互動按鈕清晰；電腦版橫向模式改為頂部全寬置中標題 + 左右雙欄無框展台) */}
                <div className={cn(
                    "relative z-10 flex flex-col justify-between flex-1 w-full",
                    desktopHorizontal && "lg:grid lg:grid-cols-12 lg:gap-x-6 lg:gap-y-3 lg:items-center lg:px-4 lg:py-2"
                )}>
                {/* 📌 卡池主題標題與即時狀態（桌機版橫跨左右兩欄、置頂正中央） */}
                <div className={cn(
                    "mb-2.5 sm:mb-3 text-center",
                    desktopHorizontal && "lg:col-span-12 lg:mb-1"
                )}>
                    {/* 頂部關鍵狀態指示徽章 */}
                    <div className="flex items-center justify-center gap-1.5 mb-1.5 empty:mb-0 flex-wrap px-1">
                        {/* 1. 核心營運與保護鎖定狀態 */}
                        {poolStatus.status === 'sold-out' ? (
                            <Badge className="bg-rose-950/90 text-rose-200 border border-rose-500/55 font-black text-[10px] sm:text-[11px] px-2.5 py-0.5 rounded-full shadow-sm flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                                <span>
                                    {Boolean((pool as any).endedEarly) || String((pool as any).status || '').toLowerCase() === 'ended'
                                        ? '已完售・活動已結束'
                                        : '已全數售罄'}
                                </span>
                            </Badge>
                        ) : poolStatus.status === 'locked' ? (
                            <Badge className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-0 font-black text-[10px] sm:text-[11px] px-3 py-0.5 rounded-full shadow-[0_4px_14px_rgba(253,230,138,0.3)] flex items-center gap-1.5 tabular-nums">
                                <Lock className="w-3 h-3 text-[#120d02]" />
                                <span>有人抽卡中 · 剩餘 {poolStatus.message}</span>
                            </Badge>
                        ) : poolStatus.status === 'locked-by-me' ? (
                            <Badge className="bg-emerald-950/90 text-emerald-300 border border-emerald-400/50 font-black text-[10px] sm:text-[11px] px-2.5 py-0.5 rounded-full shadow-sm flex items-center gap-1.5 tabular-nums">
                                <Unlock className="w-3 h-3 text-emerald-400" />
                                <span>您保護中 · 剩餘 {poolStatus.message}</span>
                            </Badge>
                        ) : poolStatus.status === 'not-started' ? (
                            <Badge className="bg-white/[0.06] text-slate-200 border border-white/[0.15] font-bold text-[10px] sm:text-[11px] px-2.5 py-0.5 rounded-full shadow-sm flex items-center gap-1.5 tabular-nums">
                                <Clock className="w-3 h-3 text-[#FDE68A]" />
                                <span>{poolStatus.message}</span>
                            </Badge>
                        ) : poolStatus.status === 'expired' ? (
                            <Badge className="bg-white/[0.04] text-slate-400 border border-white/[0.1] font-bold text-[10px] sm:text-[11px] px-2.5 py-0.5 rounded-full">
                                <span>卡池已結束</span>
                            </Badge>
                        ) : null}

                        {/* 2. 頭獎在席即時狀況 */}
                        {pool.isHybridBlindSpMode ? null : pool.isBlindBoxMode ? (
                            <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/40 font-bold text-[10px] px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <Sparkles className="w-3 h-3 text-[#FDE68A]" />
                                <span>神秘盲盒</span>
                            </Badge>
                        ) : legendaryRemainingCount > 0 ? (
                            <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/40 font-bold text-[10px] px-2.5 py-0.5 rounded-full flex items-center gap-1 tabular-nums">
                                <Trophy className="w-3 h-3 text-[#FDE68A]" />
                                <span>頭獎在席 (剩 {legendaryRemainingCount})</span>
                            </Badge>
                        ) : (pool.remainingPacks ?? 0) > 0 ? (
                            <Badge className="bg-white/[0.04] text-slate-400 border border-white/[0.1] text-[10px] px-2.5 py-0.5 rounded-full">
                                <span>頭獎已開出</span>
                            </Badge>
                        ) : null}

                        {/* 3. 點數加倍活動 */}
                        {isMultiplierActive && (
                            <Badge className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-0 font-black text-[10px] px-2.5 py-0.5 rounded-full flex items-center gap-1 tabular-nums">
                                <Zap className="w-3 h-3 fill-[#120d02]" />
                                <span>點數 {pool.pointMultiplier} 倍加碼</span>
                            </Badge>
                        )}

                        {/* 4. 年齡/活動規則標籤 */}
                        {Boolean(pool.isAdult) && (
                            <span className="bg-rose-950/80 text-rose-300 border border-rose-500/40 font-bold text-[10px] px-2 py-0.5 rounded-full">
                                18+
                            </span>
                        )}
                        {Boolean(pool.isEventPool) && (
                            <span className="bg-amber-400/12 text-[#FDE68A] border border-amber-300/35 font-bold text-[10px] px-2 py-0.5 rounded-full">
                                活動限定
                            </span>
                        )}
                    </div>

                    {/* 卡池名稱（全寬正中大氣展示，兩側點綴香檳金極細光線） */}
                    <div className="flex items-center justify-center gap-3 px-2">
                        <span className="hidden sm:block h-px w-10 bg-gradient-to-r from-transparent to-amber-300/50 shrink-0" aria-hidden="true" />
                        <h2 className="text-lg sm:text-xl md:text-2xl font-black text-white tracking-tight break-words leading-tight text-center drop-shadow-md">
                            {pool.name}
                        </h2>
                        <span className="hidden sm:block h-px w-10 bg-gradient-to-l from-transparent to-amber-300/50 shrink-0" aria-hidden="true" />
                    </div>
                </div>

                <div className={cn(
                    desktopHorizontal && "lg:col-span-6 lg:flex lg:flex-col lg:justify-center lg:py-2 lg:px-2 lg:bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.06)_0%,transparent_72%)]"
                )}>

                {/* 🏆 主卡面展示區：GodPack 一番賞採用「包色切換展台（金包／銀包／銅包／星光包）」，點展台直開該賞完整卡表 */}
                {(() => {
                    if (pool.isHybridBlindSpMode && hybridTierGroups.activeTiers.length > 0) {
                        const tiers = hybridTierGroups.activeTiers;
                        const curIdx = Math.max(0, tiers.indexOf(safeShowcaseTier));
                        const prevTier = tiers[(curIdx - 1 + tiers.length) % tiers.length];
                        const nextTier = tiers[(curIdx + 1) % tiers.length];
                        const curGroup = hybridTierGroups.groups[safeShowcaseTier];
                        const getTierBoxName = (t: 'A' | 'SP' | 'B' | 'C' | 'D' | 'LAST') =>
                            t === 'LAST' ? '最後賞' : (HYBRID_TIER_META[t]?.boxName || t);
                        const curBoxName = getTierBoxName(safeShowcaseTier);
                        const isLastShowcase = safeShowcaseTier === 'LAST';
                        const tierTheme =
                            isLastShowcase
                                ? {
                                      title: 'text-[#FDE68A]',
                                      border: 'border-amber-300/65 hover:border-amber-200/95',
                                      bg: 'from-amber-400/[0.16] via-[#131024] to-[#070b15]',
                                      pill: 'border-amber-300/60 bg-gradient-to-r from-[#FDE68A]/20 to-amber-400/15 text-[#FDE68A]',
                                      dot: 'bg-amber-300',
                                  }
                                : safeShowcaseTier === 'A'
                                ? {
                                      title: 'text-[#FDE68A]',
                                      border: 'border-amber-300/50 hover:border-amber-300/85',
                                      bg: 'from-amber-400/[0.11] via-[#0b1122] to-[#070b15]',
                                      pill: 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]',
                                      dot: 'bg-[#FDE68A]',
                                  }
                                : safeShowcaseTier === 'SP'
                                ? {
                                      title: 'text-[#FDE68A]',
                                      border: 'border-amber-300/60 hover:border-amber-300/90',
                                      bg: 'from-amber-300/[0.12] via-[#090d18] to-black',
                                      pill: 'border-amber-300/55 bg-black/80 text-[#FDE68A]',
                                      dot: 'bg-amber-300',
                                  }
                                : safeShowcaseTier === 'B'
                                ? {
                                      title: 'text-slate-100',
                                      border: 'border-slate-300/40 hover:border-slate-200/75',
                                      bg: 'from-slate-300/[0.09] via-[#0b1122] to-[#070b15]',
                                      pill: 'border-slate-300/40 bg-slate-200/10 text-slate-100',
                                      dot: 'bg-slate-200',
                                  }
                                : safeShowcaseTier === 'C'
                                ? {
                                      title: 'text-emerald-300',
                                      border: 'border-emerald-400/45 hover:border-emerald-300/80',
                                      bg: 'from-emerald-500/[0.12] via-[#0b1122] to-[#070b15]',
                                      pill: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300',
                                      dot: 'bg-emerald-400',
                                  }
                                : {
                                      title: 'text-cyan-200',
                                      border: 'border-cyan-300/35 hover:border-cyan-300/70',
                                      bg: 'from-cyan-400/[0.08] via-[#0b1122] to-[#070b15]',
                                      pill: 'border-cyan-300/40 bg-cyan-400/12 text-cyan-200',
                                      dot: 'bg-cyan-300',
                                  };

                        const previewCards = curGroup.prizes.slice(0, 4);
                        const extraCount = Math.max(0, curGroup.prizes.length - 4);
                        const priceRangeLabel = curGroup.isPointsOnly
                            ? `回收價值 ${curGroup.pointsVal} 鑽`
                            : curGroup.minPrice > 0 && curGroup.maxPrice > 0
                            ? curGroup.minPrice === curGroup.maxPrice
                                ? `NT$${curGroup.maxPrice.toLocaleString()}`
                                : `NT$${curGroup.minPrice.toLocaleString()} ～ NT$${curGroup.maxPrice.toLocaleString()}`
                            : curGroup.prizes.length > 0
                            ? `共 ${curGroup.prizes.length} 款典藏卡`
                            : `${curBoxName}精選`;

                        return (
                            <div className="mb-2.5 w-full flex flex-col items-center">
                                {/* 頂部目前賞別名稱（極簡純標題） */}
                                <div className="flex items-center justify-center gap-1.5 mb-2">
                                    {isLastShowcase && <Star className="w-4 h-4 text-[#FDE68A] fill-[#FDE68A]" />}
                                    <span className={cn("text-base sm:text-lg font-black tracking-wider", tierTheme.title)}>
                                        {curBoxName}
                                    </span>
                                </div>

                                {/* 左右包色切換箭頭（精工曜石圓鍵）＋ 中央可點擊展開卡表展台 */}
                                <div className="relative w-full flex items-center justify-center gap-1.5 sm:gap-2">
                                    {tiers.length > 1 && (
                                        <button
                                            type="button"
                                            aria-label={`切換至 ${getTierBoxName(prevTier)}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveShowcaseTier(prevTier);
                                            }}
                                            className="shrink-0 flex flex-col items-center gap-1 group/prev cursor-pointer px-0.5"
                                        >
                                            <span className="w-8 h-8 rounded-full bg-gradient-to-b from-[#172138] to-[#0a0f1c] border border-white/[0.12] border-t-white/[0.22] [@media(hover:hover)]:group-hover/prev:border-amber-300/70 text-slate-200 [@media(hover:hover)]:group-hover/prev:text-[#FDE68A] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_16px_rgba(0,0,0,0.6)] transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.92]">
                                                <ChevronLeft className="w-4 h-4" />
                                            </span>
                                            <span className="text-[10.5px] font-black text-slate-400 [@media(hover:hover)]:group-hover/prev:text-[#FDE68A] transition-colors whitespace-nowrap">
                                                {getTierBoxName(prevTier)}
                                            </span>
                                        </button>
                                    )}

                                    {/* 中央展櫃框（支援手機左右滑動切換賞別；點擊展開該賞完整卡表） */}
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        aria-label={
                                            isLastShowcase
                                                ? `放大檢視最後賞大圖（${priceRangeLabel}）`
                                                : `查看「${curBoxName}」完整卡表（${priceRangeLabel}）`
                                        }
                                        onTouchStart={(e) => {
                                            if (tiers.length <= 1 || e.touches.length !== 1) return;
                                            const t = e.touches[0];
                                            showcaseTouchRef.current = { startX: t.clientX, startY: t.clientY, swiped: false };
                                        }}
                                        onTouchMove={(e) => {
                                            const st = showcaseTouchRef.current;
                                            if (!st || tiers.length <= 1 || e.touches.length !== 1) return;
                                            const dx = e.touches[0].clientX - st.startX;
                                            const dy = e.touches[0].clientY - st.startY;
                                            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
                                                st.swiped = true;
                                                setShowcaseDragX(Math.max(-36, Math.min(36, dx * 0.35)));
                                            }
                                        }}
                                        onTouchEnd={(e) => {
                                            const st = showcaseTouchRef.current;
                                            setShowcaseDragX(0);
                                            if (!st || tiers.length <= 1) return;
                                            const touch = e.changedTouches[0];
                                            if (touch) {
                                                const dx = touch.clientX - st.startX;
                                                const dy = touch.clientY - st.startY;
                                                if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
                                                    st.swiped = true;
                                                    setActiveShowcaseTier(dx < 0 ? nextTier : prevTier);
                                                }
                                            }
                                        }}
                                        onTouchCancel={() => {
                                            setShowcaseDragX(0);
                                            showcaseTouchRef.current = null;
                                        }}
                                        onClick={() => {
                                            if (showcaseTouchRef.current?.swiped) {
                                                showcaseTouchRef.current = null;
                                                return;
                                            }
                                            if (isLastShowcase && lastPrizeCard) {
                                                setPreviewCard({ ...lastPrizeCard, rarity: 'legendary', isLastPrize: true });
                                            } else {
                                                setInventoryFilterTier(safeShowcaseTier);
                                                setIsInventoryOpen(true);
                                            }
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                if (isLastShowcase && lastPrizeCard) {
                                                    setPreviewCard({ ...lastPrizeCard, rarity: 'legendary', isLastPrize: true });
                                                } else {
                                                    setInventoryFilterTier(safeShowcaseTier);
                                                    setIsInventoryOpen(true);
                                                }
                                            }
                                        }}
                                        style={showcaseDragX !== 0 ? { transform: `translateX(${showcaseDragX}px)` } : undefined}
                                        className={cn(
                                            "group/showcase relative flex-1 px-1 py-1 sm:px-1.5 cursor-pointer [@media(hover:hover)]:hover:-translate-y-0.5 select-none touch-pan-y",
                                            previewCards.length === 3 ? "max-w-[430px]" : "max-w-[340px]",
                                            showcaseDragX === 0 ? "transition-transform duration-200 ease-[var(--ease-out)]" : "transition-none"
                                        )}
                                    >
                                        {/* 🔒 保護鎖／預定倒數遮罩 */}
                                        {poolStatus.status === 'locked' && (
                                            <div className="absolute inset-0 z-[25] pointer-events-none flex items-center justify-center px-4">
                                                <div className="w-full max-w-[215px] rounded-2xl bg-[#0a0f1c]/95 border border-amber-300/55 shadow-xl px-3.5 py-2.5 text-center space-y-1.5">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <Lock className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                        <span className="text-xs font-black text-white">其他玩家抽卡中</span>
                                                    </div>
                                                    <p className="text-[11px] font-bold text-slate-300 tabular-nums">
                                                        剩餘 <span className="text-[#FDE68A] font-mono font-black">{poolStatus.message}</span> 後開放
                                                    </p>
                                                </div>
                                            </div>
                                        )}
                                        {poolStatus.status === 'not-started' && (
                                            <div className="absolute inset-0 z-[25] pointer-events-none flex items-center justify-center px-4">
                                                <div className="w-full max-w-[225px] rounded-2xl bg-[#0a0f1c]/95 border border-amber-300/55 shadow-xl px-3.5 py-3 text-center space-y-1">
                                                    <div className="text-[11px] font-black text-amber-200">預定開賣倒數</div>
                                                    <p className="text-base font-mono font-black text-[#FDE68A] tabular-nums">
                                                        {(poolStatus as any).countdownText || poolStatus.message}
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {/* 無邊框無黑底懸浮展台（1 張大圖 / 2 張並排 / 3 張橫向三連星展台（桌機首屏零截斷） / 4+ 張 2×2 緊湊陳列） */}
                                        {(() => {
                                            const isEndedPool = poolStatus.status === 'sold-out' || poolStatus.status === 'expired';
                                            const aPrizeWinners = ((pool as any).aPrizeWinners || {}) as Record<string, { username: string }>;
                                            const renderWinnerRibbon = (cardId: string) => {
                                                if (!isEndedPool || safeShowcaseTier !== 'A') return null;
                                                const winner = aPrizeWinners[cardId]?.username;
                                                if (!winner) return null;
                                                return (
                                                    <div className="absolute inset-x-1 bottom-1.5 z-20 flex justify-center pointer-events-none">
                                                        <span className="inline-flex items-center gap-1 max-w-full rounded-full bg-[#0a0f1c]/95 border border-amber-300/65 px-2 py-0.5 text-[10px] font-black text-[#FDE68A] shadow-[0_6px_16px_rgba(0,0,0,0.88)] truncate">
                                                            <Trophy className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                                                            <span className="truncate">{winner} 開走</span>
                                                        </span>
                                                    </div>
                                                );
                                            };
                                            return (
                                        <div className="min-h-[210px] sm:min-h-[235px] flex items-center justify-center">
                                            {(hasPendingShowcaseCards || (isLastShowcase && !lastPrizeCard)) && previewCards.length === 0 ? (
                                                <div className="flex flex-col items-center gap-2 text-[#FDE68A]">
                                                    <Loader2 className="w-6 h-6 animate-spin" />
                                                    <span className="text-xs font-bold">載入{curBoxName}卡面...</span>
                                                </div>
                                            ) : curGroup.isPointsOnly || previewCards.length === 1 ? (
                                                (() => {
                                                    const single = previewCards[0];
                                                    if (!single) return null;
                                                    return (
                                                        <div className="w-full flex flex-col items-center justify-center gap-2 py-1">
                                                            <div className="relative w-[160px] sm:w-[180px] aspect-[3/4] flex items-center justify-center">
                                                                {/* 卡片背後柔焦香檳光暈，讓評級盒浮於黑曜石展台之上 */}
                                                                <div
                                                                    aria-hidden="true"
                                                                    className="pointer-events-none absolute -inset-6 rounded-full"
                                                                    style={{
                                                                        background:
                                                                            'radial-gradient(ellipse at center, rgba(253,230,138,0.16) 0%, rgba(245,158,11,0.05) 45%, transparent 72%)',
                                                                    }}
                                                                />
                                                                {single.isPoints ? (
                                                                    <RandomPlayerCard
                                                                        rarity={single.rarity}
                                                                        points={single.points}
                                                                        title={single.name}
                                                                        showBuybackHint={true}
                                                                        className="!w-auto h-full aspect-[3/5] mx-auto !rounded-lg drop-shadow-[0_18px_34px_rgba(0,0,0,0.85)]"
                                                                    />
                                                                ) : (
                                                                    <SafeImage
                                                                        src={single.isHiddenSpPlaceholder ? '/secret_sp_card.jpg?v=2' : single.imageUrl}
                                                                        alt={single.name}
                                                                        sizes="200px"
                                                                        fill
                                                                        className={
                                                                            single.isHiddenSpPlaceholder
                                                                                ? 'object-cover rounded-xl drop-shadow-[0_18px_34px_rgba(0,0,0,0.85)]'
                                                                                : 'object-contain drop-shadow-[0_18px_34px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover/showcase:scale-[1.03]'
                                                                        }
                                                                    />
                                                                )}
                                                                {renderWinnerRibbon(single.id)}
                                                            </div>
                                                            <p className="text-xs font-bold text-slate-200 line-clamp-1 max-w-[260px] text-center">
                                                                {single.name}
                                                            </p>
                                                        </div>
                                                    );
                                                })()
                                            ) : previewCards.length === 2 ? (
                                                <div className="w-full grid grid-cols-2 gap-3 sm:gap-3.5">
                                                    {previewCards.map((c: any) => (
                                                        <div
                                                            key={c.id}
                                                            className="relative aspect-[3/4] flex items-center justify-center"
                                                        >
                                                            {c.isPoints ? (
                                                                <RandomPlayerCard
                                                                    rarity={c.rarity}
                                                                    points={c.points}
                                                                    title={c.name}
                                                                    showBuybackHint={false}
                                                                    className="!w-auto h-full aspect-[3/5] mx-auto !rounded-md drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]"
                                                                />
                                                            ) : (
                                                                <SafeImage
                                                                    src={c.isHiddenSpPlaceholder ? '/secret_sp_card.jpg?v=2' : c.imageUrl}
                                                                    alt={c.name}
                                                                    sizes="165px"
                                                                    fill
                                                                    className={
                                                                        c.isHiddenSpPlaceholder
                                                                            ? 'object-cover rounded-xl drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]'
                                                                            : 'object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover/showcase:scale-[1.03]'
                                                                    }
                                                                />
                                                            )}
                                                            {renderWinnerRibbon(c.id)}
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : previewCards.length === 3 ? (
                                                /* 三星橫向並排展台（單排 3 張完整呈現，徹底解決上 2 下 1 過高截斷抽卡鈕的問題） */
                                                <div className="w-full grid grid-cols-3 gap-2 sm:gap-2.5 items-center py-2">
                                                    {previewCards.map((c: any, idx: number) => (
                                                        <div
                                                            key={c.id}
                                                            className={cn(
                                                                "relative aspect-[3/4] flex items-center justify-center",
                                                                idx === 1 && "sm:-translate-y-1.5 sm:scale-[1.04] z-10"
                                                            )}
                                                        >
                                                            {c.isPoints ? (
                                                                <RandomPlayerCard
                                                                    rarity={c.rarity}
                                                                    points={c.points}
                                                                    title={c.name}
                                                                    showBuybackHint={false}
                                                                    className="!w-auto h-full aspect-[3/5] mx-auto !rounded-md drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)]"
                                                                />
                                                            ) : (
                                                                <SafeImage
                                                                    src={c.isHiddenSpPlaceholder ? '/secret_sp_card.jpg?v=2' : c.imageUrl}
                                                                    alt={c.name}
                                                                    sizes="140px"
                                                                    fill
                                                                    className={
                                                                        c.isHiddenSpPlaceholder
                                                                            ? 'object-cover rounded-xl drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)]'
                                                                            : 'object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover/showcase:scale-[1.03]'
                                                                    }
                                                                />
                                                            )}
                                                            {renderWinnerRibbon(c.id)}
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="w-full max-w-[290px] sm:max-w-[305px] grid grid-cols-2 gap-2.5 sm:gap-3">
                                                    {previewCards.map((c: any, idx: number) => (
                                                        <div
                                                            key={c.id}
                                                            className="relative aspect-[3/3.65] flex items-center justify-center"
                                                        >
                                                            {c.isPoints ? (
                                                                <RandomPlayerCard
                                                                    rarity={c.rarity}
                                                                    points={c.points}
                                                                    title={c.name}
                                                                    showBuybackHint={false}
                                                                    className="!w-auto h-full aspect-[3/5] mx-auto !rounded-md drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]"
                                                                />
                                                            ) : (
                                                                <SafeImage
                                                                    src={c.isHiddenSpPlaceholder ? '/secret_sp_card.jpg?v=2' : c.imageUrl}
                                                                    alt={c.name}
                                                                    sizes="155px"
                                                                    fill
                                                                    className={
                                                                        c.isHiddenSpPlaceholder
                                                                            ? 'object-cover rounded-xl drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)]'
                                                                            : 'object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover/showcase:scale-[1.03]'
                                                                    }
                                                                />
                                                            )}
                                                            {renderWinnerRibbon(c.id)}
                                                            {idx === 3 && extraCount > 0 && (
                                                                <div className="absolute inset-0 rounded-xl bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center z-20">
                                                                    <span className="text-base font-black text-[#FDE68A] font-numbers">
                                                                        +{extraCount}
                                                                    </span>
                                                                    <span className="text-[10px] font-bold text-slate-200">
                                                                        查看全部
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                            );
                                        })()}

                                        {/* 底部：該賞價值區間 ＋ 點擊查看該賞完整卡表／預覽提示 */}
                                        <div className="mt-2.5 flex flex-col items-center gap-1.5">
                                            <span className={cn("inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-numbers font-black", tierTheme.pill)}>
                                                {priceRangeLabel}
                                            </span>
                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-300 [@media(hover:hover)]:group-hover/showcase:text-[#FDE68A] transition-colors">
                                                <Eye className="w-3 h-3" />
                                                <span>
                                                    {isLastShowcase
                                                        ? '點此放大檢視最後賞大圖'
                                                        : `點此查看「${curBoxName}」完整卡表`}
                                                </span>
                                            </span>
                                        </div>
                                    </div>

                                    {tiers.length > 1 && (
                                        <button
                                            type="button"
                                            aria-label={`切換至 ${getTierBoxName(nextTier)}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveShowcaseTier(nextTier);
                                            }}
                                            className="shrink-0 flex flex-col items-center gap-1 group/next cursor-pointer px-0.5"
                                        >
                                            <span className="w-8 h-8 rounded-full bg-gradient-to-b from-[#172138] to-[#0a0f1c] border border-white/[0.12] border-t-white/[0.22] [@media(hover:hover)]:group-hover/next:border-amber-300/70 text-slate-200 [@media(hover:hover)]:group-hover/next:text-[#FDE68A] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_16px_rgba(0,0,0,0.6)] transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.92]">
                                                <ChevronRight className="w-4 h-4" />
                                            </span>
                                            <span className="text-[10.5px] font-black text-slate-400 [@media(hover:hover)]:group-hover/next:text-[#FDE68A] transition-colors whitespace-nowrap">
                                                {getTierBoxName(nextTier)}
                                            </span>
                                        </button>
                                    )}
                                </div>

                                {/* 底部包色快速切換圓點 */}
                                {tiers.length > 1 && (
                                    <div className="w-full mt-2.5 flex items-center justify-center gap-1.5">
                                        {tiers.map((t) => (
                                            <button
                                                key={t}
                                                type="button"
                                                aria-label={`切換至 ${getTierBoxName(t)}`}
                                                onClick={() => setActiveShowcaseTier(t)}
                                                className={cn(
                                                    "h-1.5 rounded-full transition-all cursor-pointer",
                                                    safeShowcaseTier === t
                                                        ? cn("w-5", tierTheme.dot)
                                                        : "w-1.5 bg-white/20 hover:bg-white/40"
                                                )}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    }

                    const featuredPrize = currentFeaturedPrize;
                    if (hasPendingShowcaseCards) {
                        return (
                            <div className="mb-2.5 w-full flex flex-col items-center">
                                <div className="relative w-full h-[250px] xs:h-[280px] sm:h-[315px] flex items-center justify-center select-none">
                                    <div className="w-[178px] sm:w-[196px] aspect-[3/4] max-h-[258px] rounded-xl bg-white/[0.03] border border-amber-300/25 shadow-[0_12px_32px_rgba(0,0,0,0.65)] flex flex-col items-center justify-center gap-3 px-4">
                                        <div className="w-10 h-10 rounded-full bg-amber-400/10 border border-amber-300/30 flex items-center justify-center">
                                            <Loader2 className="w-5 h-5 text-[#FDE68A] animate-spin" />
                                        </div>
                                        <span className="text-xs sm:text-sm font-bold text-[#FDE68A] tracking-wider">
                                            卡片載入中
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    }
                    if (!featuredPrize) return null;

                    return (
                        <div className="mb-2.5 w-full flex flex-col items-center">
                            {/* 🔴 獎品大圖：整合式科技黑曜金屬展台 (背景與卡池 100% 相同無縫貫穿，徹底消除異物隔閡感) */}
                            <div 
                                onClick={() => {
                                    if (featuredPrize.isHiddenSpShowcase) {
                                        setInventoryFilterTier('SP');
                                        setIsInventoryOpen(true);
                                    } else {
                                        setPreviewCard(featuredPrize);
                                    }
                                }}
                                onMouseMove={handleCardMouseMove}
                                onMouseLeave={handleCardMouseLeave}
                                style={{
                                    transition: 'transform 0.15s ease-out',
                                }}
                                className="group/card relative w-full h-[250px] xs:h-[280px] sm:h-[315px] overflow-visible cursor-pointer flex items-center justify-center select-none"
                            >
                                {/* 前景大氣懸浮金塵光斑 (立體光束景深粒子) */}
                                <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
                                    <span className="absolute top-[26%] left-[22%] w-1.5 h-1.5 rounded-full bg-amber-300 blur-[0.6px] opacity-75" />
                                    <span className="absolute top-[44%] right-[18%] w-1 h-1 rounded-full bg-yellow-200 blur-[0.4px] opacity-60" />
                                    <span className="absolute bottom-[20%] left-[26%] w-1.5 h-1.5 rounded-full bg-amber-400/60 blur-[0.6px] opacity-70" />
                                    <span className="absolute top-[62%] right-[24%] w-1 h-1 rounded-full bg-amber-300 blur-[0.5px] opacity-65" />
                                </div>

                                {/* 🔒 其他玩家抽卡中：高辨識度半透明遮罩＋靜態倒數進度條（不閃爍，且不影響點擊查看卡表） */}
                                {poolStatus.status === 'locked' && (
                                    <div className="absolute inset-0 z-[25] pointer-events-none bg-[#0a0f1c]/45 backdrop-blur-[1.5px] flex items-center justify-center px-4">
                                        <div className="w-full max-w-[215px] rounded-2xl bg-[#0a0f1c]/95 border border-amber-300/55 shadow-[0_14px_36px_rgba(0,0,0,0.85)] px-3.5 py-2.5 text-center space-y-1.5">
                                            <div className="flex items-center justify-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                                                <Lock className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                                                <span className="text-xs font-black text-white tracking-wide">其他玩家抽卡中</span>
                                            </div>
                                            <p className="text-[11px] font-bold text-slate-300 tabular-nums">
                                                保護倒數 <span className="text-[#FDE68A] font-mono font-black">{poolStatus.message}</span> 後開放
                                            </p>
                                            <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 transition-[width] duration-700 ease-linear"
                                                    style={{
                                                        width: `${Math.max(2, Math.min(100, (((poolStatus as any).remainingSeconds || 0) / LOCK_DURATION) * 100))}%`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* ⏳ 預定上架倒數中：暗黑曜石 × 香檳金開賣倒數膠囊（不阻擋點擊查看獎池卡表） */}
                                {poolStatus.status === 'not-started' && (
                                    <div className="absolute inset-0 z-[25] pointer-events-none bg-[#0a0f1c]/40 backdrop-blur-[1.5px] flex items-center justify-center px-4">
                                        <div className="relative overflow-hidden w-full max-w-[230px] rounded-2xl bg-[#0a0f1c]/95 border border-amber-300/55 shadow-[0_14px_36px_rgba(0,0,0,0.85)] px-3.5 py-3 text-center space-y-1.5">
                                            <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/85 to-transparent" />
                                            <div className="flex items-center justify-center gap-1.5">
                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                                                <Clock className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                                                <span className="text-[11px] font-black text-amber-200 tracking-wider">預定開賣倒數</span>
                                            </div>
                                            <p className="text-base sm:text-lg font-mono font-black text-[#FDE68A] tracking-wider tabular-nums leading-tight">
                                                {(poolStatus as any).countdownText || poolStatus.message}
                                            </p>
                                            <p className="text-[11px] font-medium text-slate-300 tabular-nums">
                                                預計 <span className="text-white font-bold">{(poolStatus as any).launchTimeLabel}</span> 準時開放
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* 柔和懸浮投影（依直式／橫向卡自動調整寬度） */}
                                {(() => {
                                    const imgKey = mattedFeaturedPrizeImage || featuredPrize.imageUrl || '';
                                    const isLandscape = Boolean(
                                        (featuredPrize as any)?.orientation === 'landscape' ||
                                        (imgKey && landscapeUrls[imgKey])
                                    );
                                    return (
                                        <>
                                            <div className={cn(
                                                "absolute bottom-1 left-1/2 -translate-x-1/2 pointer-events-none z-10 flex items-center justify-center transition-all duration-200",
                                                isLandscape ? "w-48 sm:w-56" : "w-36 sm:w-44"
                                            )}>
                                                <div className={cn("h-2.5 rounded-[100%] bg-black/75 blur-[5px] animate-card-shadow", isLandscape ? "w-40 sm:w-48" : "w-28 sm:w-36")} />
                                                <div className={cn("absolute h-2 rounded-[100%] bg-amber-300/15 blur-[6px] animate-card-shadow", isLandscape ? "w-32 sm:w-40" : "w-20 sm:w-28")} />
                                            </div>

                                            {/* 🎴 主卡牌本體（自動辨識直式／橫向卡，橫向卡放寬並優雅置中） */}
                                            <div className={cn(
                                                "absolute inset-x-0 top-1 bottom-1 sm:top-1.5 sm:bottom-1.5 flex flex-col items-center z-20 pointer-events-none",
                                                isLandscape ? "justify-center px-8 sm:px-10" : "justify-center"
                                            )}>
                                                <div className="relative w-full h-full max-h-[238px] xs:max-h-[268px] sm:max-h-[300px] flex items-center justify-center animate-card-levitate transition-transform duration-200 ease-out-expo [@media(hover:hover)_and_(pointer:fine)]:group-hover/card:scale-[1.04] [@media(hover:hover)_and_(pointer:fine)]:group-hover/card:-translate-y-1.5">
                                                    <div className={cn(
                                                        "relative w-full h-full flex justify-center",
                                                        isLandscape ? "items-center" : "items-center"
                                                    )}>
                                                        <div className={cn(
                                                            "relative w-full h-full flex justify-center transition-all duration-200",
                                                            featuredPrize.isHiddenSpShowcase
                                                                ? "max-w-[185px] sm:max-w-[205px] aspect-[3/4] max-h-[270px] rounded-xl overflow-hidden border border-amber-300/45 bg-[#0a0f1c] shadow-[0_14px_34px_rgba(0,0,0,0.78),0_0_24px_rgba(251,191,36,0.16)] items-center"
                                                                : isLandscape
                                                                    ? "overflow-visible max-w-[265px] sm:max-w-[295px] max-h-[200px] sm:max-h-[226px] items-center"
                                                                    : "overflow-visible max-w-[205px] sm:max-w-[225px] max-h-[236px] xs:max-h-[266px] sm:max-h-[296px] items-center"
                                                        )}>
                                                            <SafeImage 
                                                                src={imgKey} 
                                                                alt={featuredPrize.name} 
                                                                sizes="(max-width: 640px) 280px, 340px" 
                                                                fill 
                                                                onLoad={(e) => {
                                                                    if (featuredPrize.isHiddenSpShowcase) return;
                                                                    const imgEl = e.currentTarget as HTMLImageElement;
                                                                    if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
                                                                        const detected = imgEl.naturalWidth > imgEl.naturalHeight * 1.08;
                                                                        if (imgKey && landscapeUrls[imgKey] !== detected) {
                                                                            setLandscapeUrls((prev) => ({ ...prev, [imgKey]: detected }));
                                                                        }
                                                                    }
                                                                }}
                                                                className={cn(
                                                                    featuredPrize.isHiddenSpShowcase
                                                                        ? "object-cover object-center relative z-10"
                                                                        : "object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.55)] relative z-10",
                                                                    !featuredPrize.isHiddenSpShowcase && "object-center"
                                                                )}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </>
                                    );
                                })()}
                                
                                {/* 左上角：僅在展示最後賞時顯示最後賞角標（愛心追蹤已移至頂部封口右上角） */}
                                {featuredPrize.isLastPrize && (
                                    <div className="absolute top-2 left-2 z-40 flex items-center">
                                        <span className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[9px] px-2 py-0.5 rounded-full shadow-md uppercase tracking-wider flex items-center gap-0.5">
                                            <Star className="w-2.5 h-2.5 fill-[#120d02]" />
                                            <span>最後賞</span>
                                        </span>
                                    </div>
                                )}

                                {/* 右上角：GodPack 一番賞進入尾盤時顯示「尾盤狙擊／搶包衝刺」徽章；非一番賞池顯示「查看卡表」按鈕 */}
                                {pool.isHybridBlindSpMode ? (
                                    (hybridStats.isSnipeAlert || isLastChance) && (
                                        <div className="absolute top-2.5 right-2.5 z-40 pointer-events-none">
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-rose-400 text-[#120d02] font-black text-[10px] tracking-wide shadow-[0_4px_14px_rgba(244,63,94,0.35)] ring-1 ring-white/25">
                                                <Flame className="w-3 h-3 fill-[#120d02]" />
                                                <span>{hybridStats.isSnipeAlert ? '尾盤狙擊' : '搶包衝刺'}</span>
                                            </span>
                                        </div>
                                    )
                                ) : (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setInventoryFilterRarity('all');
                                            setIsInventoryOpen(true);
                                        }}
                                        className="absolute top-2 right-2 z-40 flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/80 hover:bg-amber-400/20 border border-white/15 hover:border-amber-300/50 text-[10px] font-bold text-slate-200 hover:text-[#FDE68A] transition-colors cursor-pointer"
                                    >
                                        <Eye className="w-3 h-3 text-amber-300" />
                                        <span>查看卡表</span>
                                    </button>
                                )}

                                {/* 左右切換大賞卡箭頭 (當有多張展示卡時顯示，z-40 確保不被完售遮罩擋住) */}
                                {topPrizesPreview.length > 1 && (
                                    <>
                                        <button
                                            type="button"
                                            aria-label="上一張展示卡"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedPrizeIndex((safePrizeIndex - 1 + topPrizesPreview.length) % topPrizesPreview.length);
                                            }}
                                            className="absolute left-0.5 sm:left-1 top-1/2 -translate-y-1/2 z-40 w-8 h-8 rounded-full bg-[#0a0f1c]/90 hover:bg-amber-400/20 border border-amber-300/35 hover:border-amber-300/75 text-[#FDE68A] flex items-center justify-center shadow-lg transition-[transform,background-color,border-color] cursor-pointer active:scale-95"
                                        >
                                            <ChevronLeft className="w-4 h-4" />
                                        </button>
                                        <button
                                            type="button"
                                            aria-label="下一張展示卡"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedPrizeIndex((safePrizeIndex + 1) % topPrizesPreview.length);
                                            }}
                                            className="absolute right-0.5 sm:right-1 top-1/2 -translate-y-1/2 z-40 w-8 h-8 rounded-full bg-[#0a0f1c]/90 hover:bg-amber-400/20 border border-amber-300/35 hover:border-amber-300/75 text-[#FDE68A] flex items-center justify-center shadow-lg transition-[transform,background-color,border-color] cursor-pointer active:scale-95"
                                        >
                                            <ChevronRight className="w-4 h-4" />
                                        </button>
                                    </>
                                )}

                                {/* 完售遮罩 (盲盒與 GodPack 一番賞不顯示個別卡片已抽出狀態，只看卡包剩餘數量) */}
                                {!pool.isBlindBoxMode && !pool.isHybridBlindSpMode && featuredPrize.quantity <= 0 && !featuredPrize.isPoolCover && (
                                    <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px] flex items-center justify-center z-30 pointer-events-none">
                                        <span className="px-3.5 py-1.5 rounded-xl bg-[#0a0f1c]/90 border border-rose-400/60 text-rose-300 font-black text-xs tracking-wider shadow-[0_8px_24px_rgba(0,0,0,0.75)]">
                                            已抽出
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* 展台下方：當前展示大獎價值與切換點（詳情頁補上卡名與市值，讓玩家滑圖時一眼掌握行情） */}
                            {desktopHorizontal && featuredPrize && !featuredPrize.isPoolCover && (
                                <div className="w-full mt-2.5 flex flex-col items-center gap-1 px-2 text-center">
                                    <p className="text-xs font-semibold text-slate-200 line-clamp-1 max-w-[300px]" title={featuredPrize.name}>
                                        {featuredPrize.name}
                                    </p>
                                    <div className="flex items-center justify-center gap-2 text-[11px] tabular-nums">
                                        {Number(featuredPrize.cardVal || 0) > 0 && (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-400/10 px-2.5 py-0.5 font-mono font-black text-[#FDE68A]">
                                                NT${Number(featuredPrize.cardVal).toLocaleString()}
                                            </span>
                                        )}
                                        {topPrizesPreview.length > 1 && (
                                            <span className="font-mono text-[10.5px] text-slate-400">
                                                {safePrizeIndex + 1} / {topPrizesPreview.length}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}

                            {topPrizesPreview.length > 1 && (
                                <div className="w-full mt-2 flex items-center justify-center gap-1.5">
                                    {topPrizesPreview.slice(0, 6).map((_, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            aria-label={`檢視第 ${idx + 1} 張卡片`}
                                            onClick={() => setSelectedPrizeIndex(idx)}
                                            className={cn(
                                                "h-1.5 rounded-full transition-all cursor-pointer",
                                                safePrizeIndex === idx
                                                    ? "w-4 bg-[#FDE68A]"
                                                    : "w-1.5 bg-white/20 hover:bg-white/40"
                                            )}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })()}
                </div>

                <div className={cn(
                    desktopHorizontal && "lg:col-span-6 lg:flex lg:flex-col lg:justify-center lg:px-6 lg:py-5 lg:rounded-2xl lg:bg-[#050811]/55 lg:backdrop-blur-md lg:border lg:border-white/[0.07] lg:shadow-[inset_0_1px_0_rgba(253,230,138,0.1),0_12px_36px_rgba(0,0,0,0.45)] lg:space-y-4"
                )}>
                        {desktopHorizontal && (
                            <div className="hidden lg:flex items-center justify-between pb-2.5 border-b border-white/[0.07]">
                                <div className="flex items-center gap-2.5">
                                    <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600" />
                                    <span className="text-sm font-black text-slate-100 tracking-[0.06em]">
                                        即時配率
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setInventoryFilterTier('all');
                                        setIsInventoryOpen(true);
                                    }}
                                    className="inline-flex items-center gap-0.5 text-xs font-bold text-[#FDE68A]/85 hover:text-[#FDE68A] transition-colors cursor-pointer"
                                >
                                    <span>查看完整卡表</span>
                                    <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        )}
                        {/* 📊 賞別即時配率表（去框化精品目錄風：極細底線分隔＋左側發光定位條，零多餘外框） */}
                        {pool.isHybridBlindSpMode ? (
                            <div className={cn(
                                desktopHorizontal
                                    ? "space-y-4"
                                    : "mb-2.5 space-y-2.5"
                            )}>
                                {(() => {
                                    const displayTiers = hybridTierGroups.activePullTiers.length > 0
                                        ? hybridTierGroups.activePullTiers
                                        : (['A', 'B', 'C', 'D'] as const);
                                    const denom = (hybridStats.counts.A + hybridStats.counts.SP + hybridStats.counts.B + hybridStats.counts.C + hybridStats.counts.D) || remainingPacks;

                                    const getRowStyle = (t: 'A' | 'SP' | 'B' | 'C' | 'D', isFocused: boolean) => {
                                        if (t === 'A' || t === 'SP') {
                                            return {
                                                dot: 'bg-gradient-to-br from-[#FDE68A] to-amber-500 shadow-[0_0_8px_rgba(253,230,138,0.55)]',
                                                bar: 'bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-500 shadow-[0_0_12px_rgba(253,230,138,0.65)]',
                                                name: 'text-[#FDE68A]',
                                                pct: 'text-[#FDE68A]',
                                                row: isFocused
                                                    ? 'bg-gradient-to-r from-amber-400/[0.14] via-amber-400/[0.04] to-transparent'
                                                    : 'hover:bg-white/[0.03]',
                                            };
                                        }
                                        if (t === 'B') {
                                            return {
                                                dot: 'bg-gradient-to-br from-white to-slate-400',
                                                bar: 'bg-gradient-to-b from-white via-slate-200 to-slate-400 shadow-[0_0_10px_rgba(226,232,240,0.45)]',
                                                name: 'text-slate-100',
                                                pct: 'text-slate-100',
                                                row: isFocused
                                                    ? 'bg-gradient-to-r from-slate-200/[0.12] via-slate-200/[0.03] to-transparent'
                                                    : 'hover:bg-white/[0.03]',
                                            };
                                        }
                                        if (t === 'C') {
                                            return {
                                                dot: 'bg-gradient-to-br from-emerald-300 to-emerald-500 shadow-[0_0_8px_rgba(52,211,153,0.45)]',
                                                bar: 'bg-gradient-to-b from-emerald-200 via-emerald-400 to-emerald-600 shadow-[0_0_10px_rgba(52,211,153,0.5)]',
                                                name: 'text-emerald-300',
                                                pct: 'text-emerald-300',
                                                row: isFocused
                                                    ? 'bg-gradient-to-r from-emerald-500/[0.14] via-emerald-500/[0.04] to-transparent'
                                                    : 'hover:bg-white/[0.03]',
                                            };
                                        }
                                        return {
                                            dot: 'bg-gradient-to-br from-cyan-200 to-sky-400',
                                            bar: 'bg-gradient-to-b from-cyan-200 via-sky-300 to-cyan-500 shadow-[0_0_10px_rgba(56,189,248,0.45)]',
                                            name: 'text-cyan-200',
                                            pct: 'text-slate-200',
                                            row: isFocused
                                                ? 'bg-gradient-to-r from-cyan-400/[0.12] via-cyan-400/[0.03] to-transparent'
                                                : 'hover:bg-white/[0.03]',
                                        };
                                    };

                                    return (
                                        <div className="divide-y divide-white/[0.06]">
                                            {displayTiers.map((t) => {
                                                const count = hybridStats.counts[t];
                                                const initTotal = Math.max(count, hybridStats.totals[t] || count);
                                                const pct = denom > 0 ? (count / denom) * 100 : 0;
                                                const pctLabel = pct <= 0 ? '0.0%' : pct >= 100 ? '100%' : `${pct.toFixed(1)}%`;
                                                const isFocused = safeShowcaseTier === t;
                                                const st = getRowStyle(t, isFocused);

                                                return (
                                                    <div
                                                        key={t}
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={() => {
                                                            if (safeShowcaseTier === t) {
                                                                setInventoryFilterTier(t);
                                                                setIsInventoryOpen(true);
                                                            } else {
                                                                setActiveShowcaseTier(t);
                                                            }
                                                        }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                e.preventDefault();
                                                                setActiveShowcaseTier(t);
                                                            }
                                                        }}
                                                        title={`點一下預覽${HYBRID_TIER_META[t].boxName}，再點一次查看完整卡表`}
                                                        className={cn(
                                                            'group/row relative w-full px-3 py-2.5 sm:px-3.5 sm:py-3 grid grid-cols-[minmax(76px,1fr)_auto_minmax(64px,auto)_auto] items-center gap-2 sm:gap-3 transition-colors duration-150 cursor-pointer select-none rounded-lg',
                                                            st.row
                                                        )}
                                                    >
                                                        {/* 選中時左側極細發光定位線 */}
                                                        {isFocused && (
                                                            <span className={cn('absolute left-0 top-2 bottom-2 w-[3px] rounded-full', st.bar)} aria-hidden="true" />
                                                        )}

                                                        {/* 欄 1：賞別名稱 */}
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <span className={cn('w-2 h-2 rounded-full shrink-0', st.dot)} />
                                                            <span className={cn('font-black text-sm sm:text-[15px] tracking-wide whitespace-nowrap', st.name)}>
                                                                {HYBRID_TIER_META[t].boxName}
                                                            </span>
                                                        </div>

                                                        {/* 欄 2：剩 X / Y 包 */}
                                                        <div className="text-right font-mono text-xs sm:text-[13px] tabular-nums whitespace-nowrap text-slate-400">
                                                            剩{' '}
                                                            <span className={cn('font-black', count > 0 ? 'text-white' : 'text-slate-500')}>
                                                                {count.toLocaleString()}
                                                            </span>
                                                            <span className="text-slate-500">/{initTotal.toLocaleString()}</span> 包
                                                        </div>

                                                        {/* 欄 3：即時機率 % */}
                                                        <div className={cn('text-right font-numbers font-black text-sm sm:text-base tabular-nums whitespace-nowrap', st.pct)}>
                                                            {pctLabel}
                                                        </div>

                                                        {/* 欄 4：極簡箭頭 */}
                                                        <button
                                                            type="button"
                                                            aria-label={`查看${HYBRID_TIER_META[t].boxName}完整卡表`}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setActiveShowcaseTier(t);
                                                                setInventoryFilterTier(t);
                                                                setIsInventoryOpen(true);
                                                            }}
                                                            className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 group-hover/row:text-[#FDE68A] hover:bg-amber-400/15 transition cursor-pointer shrink-0"
                                                        >
                                                            <ChevronRight className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                );
                                            })}

                                            {/* ★ 最後賞專屬列（無框香檳金柔光帶） */}
                                            {hybridTierGroups.hasLastPrize && (
                                                <div
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => {
                                                        if (safeShowcaseTier === 'LAST' && lastPrizeCard) {
                                                            setPreviewCard({ ...lastPrizeCard, rarity: 'legendary', isLastPrize: true });
                                                        } else {
                                                            setActiveShowcaseTier('LAST');
                                                        }
                                                    }}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            setActiveShowcaseTier('LAST');
                                                        }
                                                    }}
                                                    title="點一下預覽最後賞大獎，再點一次放大檢視"
                                                    className={cn(
                                                        'group/row relative w-full px-3 py-2.5 sm:px-3.5 sm:py-3 grid grid-cols-[minmax(76px,1fr)_auto_minmax(64px,auto)_auto] items-center gap-2 sm:gap-3 transition-colors duration-150 cursor-pointer select-none rounded-lg',
                                                        safeShowcaseTier === 'LAST'
                                                            ? 'bg-gradient-to-r from-amber-400/[0.16] via-amber-400/[0.05] to-transparent'
                                                            : 'bg-gradient-to-r from-amber-400/[0.05] via-transparent to-transparent hover:from-amber-400/[0.1]'
                                                    )}
                                                >
                                                    {safeShowcaseTier === 'LAST' && (
                                                        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-500 shadow-[0_0_12px_rgba(253,230,138,0.7)]" aria-hidden="true" />
                                                    )}

                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <Star className="w-3.5 h-3.5 text-[#FDE68A] fill-[#FDE68A] shrink-0" />
                                                        <span className="font-black text-sm sm:text-[15px] tracking-wide text-[#FDE68A] whitespace-nowrap">
                                                            最後賞
                                                        </span>
                                                    </div>

                                                    <div className="text-right font-mono text-xs sm:text-[13px] tabular-nums whitespace-nowrap text-amber-200/80">
                                                        {(pool as any).lastPrizeClaimed ? '已領取' : '抽完最後 1 包即送'}
                                                    </div>

                                                    <div className="text-right font-black text-xs sm:text-[13px] tabular-nums whitespace-nowrap text-[#FDE68A]">
                                                        {(pool as any).lastPrizeClaimed ? '0/1' : '贈送'}
                                                    </div>

                                                    <button
                                                        type="button"
                                                        aria-label="檢視最後賞大圖"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveShowcaseTier('LAST');
                                                            if (lastPrizeCard) {
                                                                setPreviewCard({ ...lastPrizeCard, rarity: 'legendary', isLastPrize: true });
                                                            } else {
                                                                setInventoryFilterTier('LAST');
                                                                setIsInventoryOpen(true);
                                                            }
                                                        }}
                                                        className="flex h-6 w-6 items-center justify-center rounded-full text-[#FDE68A]/70 group-hover/row:text-[#FDE68A] hover:bg-amber-400/15 transition cursor-pointer shrink-0"
                                                    >
                                                        <ChevronRight className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                                <div className="pt-2 space-y-1.5">
                                    <div className="flex justify-between items-center text-[11px] lg:text-xs font-mono gap-2">
                                        <span className="text-slate-400 font-semibold">剩餘總抽數</span>
                                        <span className="font-black text-[#FDE68A] tabular-nums shrink-0">
                                            {remainingPacks.toLocaleString()} <span className="text-slate-500 font-semibold">/ {totalPacks.toLocaleString()} 抽</span>
                                        </span>
                                    </div>
                                    <div className="relative h-1.5 w-full rounded-full overflow-hidden bg-white/[0.07]">
                                        <div
                                            className={cn(
                                                "h-full rounded-full transition-[width] duration-300 ease-out-expo",
                                                (hybridStats.isSnipeAlert || isLastChance)
                                                    ? "bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.45)]"
                                                    : "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 shadow-[0_0_8px_rgba(253,230,138,0.4)]"
                                            )}
                                            style={{ width: `${Math.max(remainingPacks > 0 ? 4 : 0, Math.min(100, remainingPercent))}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        ) : pool.isBlindBoxMode ? (
                            <div className="mb-2.5 bg-white/[0.04] rounded-xl border border-amber-300/25 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
                                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                        <span>盲盒神秘池</span>
                                    </div>
                                    <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                                        不公開即時機率與大獎開出狀態
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setInventoryFilterRarity('all');
                                        setIsInventoryOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-amber-400/15 border border-white/[0.1] hover:border-amber-300/45 text-[11px] font-bold text-slate-200 hover:text-[#FDE68A] transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                                >
                                    <Eye className="w-3 h-3 text-amber-300" />
                                    <span>主打陣容</span>
                                </button>
                            </div>
                        ) : (
                        <div className="mb-2.5 bg-white/[0.04] rounded-xl border border-white/[0.08] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                            {/* 3 欄可點擊賞別數據 (傳說金 / 稀有紫 / 普通銀) */}
                            <div className="grid grid-cols-3 gap-1.5 text-center font-mono">
                                {RARITIES.map((r) => {
                                    const detail = rarityDetails[r];
                                    const RarityIcon = rarityStyles[r].icon;
                                    const isSoldOut = detail.count <= 0;

                                    return (
                                        <button 
                                            key={r}
                                            type="button"
                                            onClick={() => {
                                                setInventoryFilterRarity(r);
                                                setIsInventoryOpen(true);
                                            }}
                                            title={`點擊查看${rarityStyles[r].label}剩餘卡牌`}
                                            className={cn(
                                                "flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-lg border text-xs transition-[transform,border-color,background-color,opacity] duration-150 cursor-pointer group/rarity active:scale-[0.97] select-none relative overflow-hidden",
                                                isSoldOut
                                                    ? "bg-black/35 border-white/[0.05] text-slate-500 opacity-65 hover:opacity-100 hover:border-white/15"
                                                    : r === 'legendary' 
                                                    ? "bg-amber-400/[0.12] border-amber-300/45 text-[#FDE68A] font-black shadow-[0_0_12px_rgba(251,191,36,0.12)] hover:border-amber-300/75 hover:bg-amber-400/20" 
                                                    : r === 'rare' 
                                                    ? "bg-purple-400/[0.1] border-purple-400/35 text-purple-200 font-bold hover:border-purple-300/60 hover:bg-purple-400/15" 
                                                    : "bg-white/[0.05] border-white/[0.14] text-slate-200 font-bold hover:border-white/30 hover:bg-white/[0.09]"
                                            )}
                                        >
                                            <RarityIcon className={cn(
                                                "w-3 h-3 shrink-0 group-hover/rarity:scale-110 transition-transform",
                                                r === 'common' && "text-slate-300"
                                            )} />
                                            <span className="text-[10px] font-black">{rarityStyles[r].label.replace('賞', '')}</span>
                                            <span className="font-black text-xs tabular-nums">{detail.count}</span>
                                        </button>
                                    );
                                })}
                            </div>

                    {/* 剩餘進度條 (香檳金流光風格) */}
                    <div className="mt-2.5 pt-2 border-t border-white/[0.06]">
                        <div className="flex justify-between items-center text-[10px] mb-1.5 font-mono">
                            <span className={cn("font-bold flex items-center gap-1.5", isLastChance ? "text-rose-300" : "text-slate-300")}>
                                <span className={cn("w-1.5 h-1.5 rounded-full", isLastChance ? "bg-rose-500 animate-ping" : "bg-[#FDE68A] animate-pulse")} />
                                {isLastChance ? '搶包倒數中' : '剩餘包數'}
                            </span>
                            <div className="flex items-center gap-1 tabular-nums">
                                <span className={cn("font-black", isLastChance ? "text-rose-300" : "text-[#FDE68A]")}>
                                    {remainingPacks.toLocaleString()}
                                </span>
                                <span className="text-slate-500">/ {totalPacks.toLocaleString()}</span>
                                <span className={cn(
                                    "font-black ml-1 px-1.5 py-0.5 rounded-md text-[9px]", 
                                    isLastChance 
                                        ? "bg-rose-500/20 text-rose-300 border border-rose-400/40" 
                                        : "bg-amber-400/10 text-[#FDE68A] border border-amber-300/30"
                                )}>
                                    {remainingPercent}%
                                </span>
                            </div>
                        </div>
                        <div className="h-2 w-full rounded-full overflow-hidden bg-black/60 border border-white/[0.08] p-[1px]">
                            <div 
                                className={cn(
                                    "h-full w-full rounded-full origin-left transition-transform duration-300 ease-out-expo will-change-transform",
                                    isLastChance 
                                        ? "bg-gradient-to-r from-amber-400 via-rose-500 to-red-500 animate-pulse" 
                                        : "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 shadow-[0_0_8px_rgba(251,191,36,0.45)]"
                                )}
                                style={{ transform: `scaleX(${Math.max(0, Math.min(100, remainingPercent)) / 100})` }}
                            />
                        </div>
                    </div>
                </div>
                        )}

                {/* 免費抽卡券提示（僅在持有免費券時優雅提示，0張時完全不佔空間） */}
                {pool.allowFreeDraw !== false && effectiveTickets > 0 && (
                    <div className="mb-2 p-1.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 text-emerald-300 font-bold text-[11px]">
                            <Ticket className="w-3.5 h-3.5" />
                            <span>持有免費券 {effectiveTickets} 張</span>
                        </div>
                        <Button
                            size="sm"
                            onClick={handleDrawWithTicket}
                            disabled={poolStatus.disabled || isDrawing}
                            className="h-6 px-2.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-[11px] cursor-pointer"
                        >
                            直接使用
                        </Button>
                    </div>
                )}

                {/* 🔥 開套破冰加碼提示條（SP 封印尚未解封且後台有設定破冰 P+ 回饋時自動顯示，精確對齊後端進度與加倍活動） */}
                {spEarlyBirdInfo.showEarlyBird && (
                    <div className="mb-2 px-2.5 py-1.5 rounded-xl bg-amber-400/[0.1] border border-amber-300/40 flex items-center justify-between gap-2 text-[11px] font-bold tabular-nums">
                        <span className="text-[#FDE68A] flex items-center gap-1.5 min-w-0 truncate">
                            <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" />
                            <span className="truncate">
                                {spEarlyBirdInfo.earlyBirdPct > 0
                                    ? `破冰加碼 消費金額 ${spEarlyBirdInfo.earlyBirdPct}% 紅利回饋${spEarlyBirdInfo.drawBonusMult > 1 ? ` · ${spEarlyBirdInfo.drawBonusMult}X` : ''}`
                                    : '破冰加碼 紅利回饋'}
                            </span>
                        </span>
                        <span className="text-[10px] font-mono text-amber-200/85 shrink-0">
                            {spEarlyBirdInfo.displayDrawnPct}%/{spEarlyBirdInfo.spUnlockPct}%
                        </span>
                    </div>
                )}

                {/* 📢 卡池即時狀態說明提示條 (當卡池處於保護、售罄、尚未開放等狀態時，清晰告知客人，文字穩定不閃爍) */}
                {(poolStatus.disabled || poolStatus.status === 'locked-by-me') && poolStatus.message && (
                    <div className={cn(
                        "relative overflow-hidden mb-2 px-3 py-2 rounded-xl border text-xs font-bold text-center flex items-center justify-center gap-1.5 shadow-sm transition-[background-color,border-color,color] duration-200 tabular-nums",
                        poolStatus.status === 'sold-out' 
                            ? "bg-rose-950/70 border-rose-500/40 text-rose-300"
                            : poolStatus.status === 'locked'
                            ? "bg-[#0a0f1c]/95 border-amber-300/45 text-amber-100"
                            : poolStatus.status === 'locked-by-me'
                            ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-300"
                            : poolStatus.status === 'not-started'
                            ? "bg-[#0a0f1c]/95 border-amber-300/45 text-amber-100"
                            : "bg-slate-900/80 border-slate-800 text-slate-300"
                    )}>
                        {poolStatus.status === 'sold-out' ? (
                            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : poolStatus.status === 'locked' ? (
                            <Lock className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                        ) : poolStatus.status === 'locked-by-me' ? (
                            <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : poolStatus.status === 'not-started' ? (
                            <Clock className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                        ) : (
                            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                        <span>
                            {poolStatus.status === 'sold-out' 
                                ? poolStatus.message
                                : poolStatus.status === 'locked'
                                ? `其他玩家抽卡保護中 · 剩餘 ${poolStatus.message} 後開放`
                                : poolStatus.status === 'locked-by-me'
                                ? `您正在開獎保護中（剩餘 ${poolStatus.message}）`
                                : poolStatus.status === 'not-started'
                                ? `預定 ${(poolStatus as any).launchTimeLabel || ''} 開抽 · 倒數 ${(poolStatus as any).countdownText || poolStatus.message}`
                                : poolStatus.message}
                        </span>
                        {poolStatus.status === 'locked-by-me' && (
                            <button
                                type="button"
                                onClick={handleReleaseMyLock}
                                disabled={isReleasingLock}
                                className="ml-1 px-2 py-0.5 rounded-full bg-emerald-400/15 hover:bg-emerald-400/25 border border-emerald-400/40 text-[10px] font-black text-emerald-200 transition-colors disabled:opacity-50 shrink-0"
                            >
                                {isReleasingLock ? '解除中...' : '提前解除'}
                            </button>
                        )}
                        {poolStatus.status === 'locked' && (
                            <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/[0.06]">
                                <div
                                    className="h-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 transition-[width] duration-700 ease-linear"
                                    style={{
                                        width: `${Math.max(2, Math.min(100, (((poolStatus as any).remainingSeconds || 0) / LOCK_DURATION) * 100))}%`,
                                    }}
                                />
                            </div>
                        )}
                    </div>
                )}

                {/* 抽卡操作按鈕列 */}
                {pool.exclusiveTicketOnly ? (
                    <div className="space-y-1.5 relative">
                        {isDrawing && (
                            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm rounded-xl">
                                <div className="flex space-x-1.5">
                                    <div className="w-2 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: '0s' }}></div>
                                    <div className="w-2 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                                    <div className="w-2 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
                                </div>
                            </div>
                        )}

                        {(() => {
                            const eventTickets = userProfile?.eventPoolTickets?.[pool.id] || 0;
                            return (
                                <div className="grid grid-cols-2 gap-2">
                                    <Button
                                        disabled={poolStatus.disabled || isDrawing || eventTickets < 1 || remainingPacks < 1}
                                        onClick={() => executeDraw(1, false, true)}
                                        className={cn(
                                            "h-10 rounded-xl font-black text-xs shadow flex items-center justify-center gap-1.5",
                                            eventTickets >= 1 && remainingPacks >= 1
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                                : "bg-slate-900 text-slate-500 border border-slate-800"
                                        )}
                                    >
                                        <Ticket className="w-3.5 h-3.5" />
                                        <span>單抽 (1張)</span>
                                    </Button>

                                    <Button
                                        disabled={poolStatus.disabled || isDrawing || eventTickets < 3 || remainingPacks < 3}
                                        onClick={() => executeDraw(3, false, true)}
                                        className={cn(
                                            "h-10 rounded-xl font-black text-xs shadow flex items-center justify-center gap-1.5",
                                            eventTickets >= 3 && remainingPacks >= 3
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                                : "bg-slate-900 text-slate-500 border border-slate-800"
                                        )}
                                    >
                                        <Sparkles className="w-3.5 h-3.5" />
                                        <span>三連抽 (3張)</span>
                                    </Button>
                                </div>
                            );
                        })()}
                    </div>
                ) : (
                    <div className="space-y-1.5 sm:space-y-2 mt-1">
                        {/* 雙幣別卡池：深槽曜石 💎 鑽石 / P+ 紅利 1:1 切換條 */}
                        {pool.currency === 'both' && (
                            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-black/50 p-1">
                                <button
                                    type="button"
                                    onClick={() => setSelectedCurrency('diamond')}
                                    className={cn(
                                        "flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-black transition-[background-color,color,box-shadow] duration-150 cursor-pointer tabular-nums",
                                        selectedCurrency === 'diamond'
                                            ? "bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]"
                                            : "text-slate-300 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/[0.04]"
                                    )}
                                >
                                    <DiamondIcon className={cn("w-3 h-3 shrink-0", selectedCurrency === 'diamond' ? "text-sky-700" : "text-cyan-300")} />
                                    <span>鑽石</span>
                                    <span className="opacity-80">({(userProfile?.points ?? 0).toLocaleString()})</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedCurrency('p-point')}
                                    className={cn(
                                        "flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-black transition-[background-color,color,box-shadow] duration-150 cursor-pointer tabular-nums",
                                        selectedCurrency === 'p-point'
                                            ? "bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]"
                                            : "text-slate-300 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/[0.04]"
                                    )}
                                >
                                    <PPlusIcon className={cn("w-3 h-3 shrink-0", selectedCurrency === 'p-point' ? "text-[#120d02]" : "text-[#FDE68A]")} />
                                    <span>P+ 紅利 1:1</span>
                                    <span className="opacity-80">({(userProfile?.bonusPoints ?? 0).toLocaleString()})</span>
                                </button>
                            </div>
                        )}
                        {/* 抽卡按鈕列 (1抽 / 3抽 / 5抽 / 10抽 / 全包，點擊後直接進入挑籤視窗) */}
                        <div className={cn(
                            "grid gap-1.5 sm:gap-2 relative",
                            drawOptions.length === 1 ? "grid-cols-1" :
                            drawOptions.length === 2 ? "grid-cols-2" : "grid-cols-3"
                        )}>
                        {isDrawing && (
                            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm rounded-xl">
                                <div className="flex space-x-1.5">
                                    <div className="w-2.5 h-2.5 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: '0s' }}></div>
                                    <div className="w-2.5 h-2.5 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                                    <div className="w-2.5 h-2.5 bg-amber-400 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
                                </div>
                            </div>
                        )}

                        {drawOptions.map((opt) => {
                            const drawCount = opt.count;
                            const canDraw = !poolStatus.disabled && remainingPacks >= drawCount;
                            const baseCost = (pool.price || 0) * drawCount;
                            const price = drawCount === 1 ? (pool.price || 0) 
                                        : drawCount === 3 ? (pool.price3Draws || baseCost) 
                                        : drawCount === 10 ? (pool.price10Draws || baseCost)
                                        : baseCost;
                            const savings = baseCost - price;
                            const label = opt.label;
                            const isPPoint = pool.currency === 'p-point' || (pool.currency === 'both' && selectedCurrency === 'p-point');
                            const isHighlighted = opt.isMax;
                            const activeBalance = isPPoint ? Number(userProfile?.bonusPoints ?? 0) : Number(userProfile?.points ?? 0);
                            const isBalanceShort = Boolean(user && userProfile && activeBalance < price);
                            
                            const isSingleDrawOnly = drawOptions.length === 1;
                            return (
                                <Button 
                                    key={drawCount}
                                    disabled={!canDraw || isDrawing}
                                    className={cn(
                                        "relative h-auto min-h-[54px] sm:min-h-[58px] lg:min-h-[68px] py-2 lg:py-2.5 rounded-xl transition-[transform,border-color,background-color,box-shadow,filter,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.96] active:translate-y-[1px] overflow-hidden border group cursor-pointer select-none",
                                        isSingleDrawOnly
                                            ? "px-4 sm:px-5 flex flex-row items-center justify-between gap-3"
                                            : "px-2 flex flex-col items-center justify-center",
                                        isHighlighted
                                            ? opt.isAllIn
                                                ? "bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#F43F5E] text-[#1a1103] border-[#FFFBEB]/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-2px_0_rgba(159,18,57,0.45),0_8px_22px_rgba(244,63,94,0.28)] [@media(hover:hover)]:hover:brightness-105"
                                                : "bg-gradient-to-b from-[#FFF7D6] via-[#FDE68A] to-[#DDA027] text-[#1a1103] border-[#FFFBEB]/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-2px_0_rgba(146,64,14,0.45),0_8px_22px_rgba(251,191,36,0.28)] [@media(hover:hover)]:hover:brightness-105 [@media(hover:hover)]:hover:-translate-y-0.5"
                                            : "bg-gradient-to-b from-[#172139] via-[#10182b] to-[#0a0f1d] border-white/[0.11] border-t-white/[0.2] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),inset_0_-2px_0_rgba(0,0,0,0.65),0_4px_12px_rgba(0,0,0,0.5)] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-amber-300/60 [@media(hover:hover)]:hover:from-amber-300/[0.16] [@media(hover:hover)]:hover:via-[#151e34] [@media(hover:hover)]:hover:to-[#0d1424] [@media(hover:hover)]:hover:shadow-[inset_0_1px_0_rgba(253,230,138,0.4),0_8px_18px_rgba(0,0,0,0.6)]"
                                    )}
                                    onClick={() => handleDraw(drawCount)}
                                >
                                    {/* 按鈕頂部微高光 */}
                                    <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none" />

                                    {isSingleDrawOnly ? (
                                        <>
                                            {/* 方案 A：單抽專屬橫向分欄精品 CTA */}
                                            <span className="flex items-center gap-1.5 font-black text-sm sm:text-base tracking-tight text-[#1a1103]">
                                                <Sparkles className="w-4 h-4 text-[#1a1103] shrink-0" />
                                                <span>立即開抽 · {label}</span>
                                            </span>
                                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#120d02]/90 border border-amber-200/35 text-[#FDE68A] font-numbers font-black text-xs sm:text-sm shadow-inner shrink-0">
                                                <span>{price.toLocaleString()}</span>
                                                {isPPoint ? (
                                                    <PPlusIcon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                                ) : (
                                                    <DiamondIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                                                )}
                                                <ArrowRight className="w-3.5 h-3.5 text-[#FDE68A] ml-0.5 group-hover:translate-x-0.5 transition-transform shrink-0" />
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            {/* 優惠/全包/餘額不足極簡角標 */}
                                            {opt.isAllIn ? (
                                                <span className="absolute top-0 right-0 bg-[#120d02]/90 text-[#FDE68A] font-black text-[8.5px] px-1.5 py-0.5 rounded-bl-lg leading-none z-10 border-l border-b border-amber-300/30">
                                                    全包
                                                </span>
                                            ) : savings > 0 ? (
                                                <span className={cn(
                                                    "absolute top-0 right-0 font-black font-numbers text-[8.5px] px-1.5 py-0.5 rounded-bl-lg leading-none z-10",
                                                    isHighlighted
                                                        ? "bg-[#1a1103]/90 text-[#FDE68A]"
                                                        : "bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#1a1103]"
                                                )}>
                                                    省{savings >= 10000 ? `${(savings / 1000).toFixed(0)}k` : savings}
                                                </span>
                                            ) : isBalanceShort ? (
                                                <span className={cn(
                                                    "absolute top-0 right-0 font-bold text-[8.5px] px-1.5 py-0.5 rounded-bl-lg leading-none z-10",
                                                    isHighlighted
                                                        ? "bg-[#1a1103]/85 text-rose-300"
                                                        : "bg-rose-500/20 text-rose-300"
                                                )}>
                                                    餘額不足
                                                </span>
                                            ) : null}

                                            {/* 抽數名稱 */}
                                            <span className={cn(
                                                "font-black text-xs sm:text-sm lg:text-[15px] tracking-tight leading-tight",
                                                isHighlighted 
                                                    ? "text-[#1a1103] drop-shadow-[0_1px_0_rgba(255,255,255,0.4)]" 
                                                    : "text-slate-100 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors"
                                            )}>
                                                {label}
                                            </span>
                                            
                                            {/* 價格標示 */}
                                            <span className={cn(
                                                "flex items-center justify-center font-numbers font-black text-xs sm:text-sm lg:text-[15px] tracking-tight mt-0.5 lg:mt-1 leading-none",
                                                isHighlighted ? "text-[#1a1103]" : isBalanceShort ? "text-rose-300" : "text-[#FDE68A]"
                                            )}>
                                                <span>{price.toLocaleString()}</span>
                                                {isPPoint ? (
                                                    <PPlusIcon className={cn("w-3.5 h-3.5 ml-1 shrink-0", isHighlighted ? "text-[#1a1103]" : "text-amber-300")} />
                                                ) : (
                                                    <DiamondIcon className={cn("w-3.5 h-3.5 ml-1 shrink-0", isHighlighted ? "text-[#1a1103]" : "text-cyan-300")} />
                                                )}
                                            </span>
                                        </>
                                    )}
                                </Button>
                            )
                        })}
                    </div>
                    <FairCommitmentBadge />
                    </div>
                )}
                </div>
                </div>
                </div>
            </div>
            
            {/* ❓ God Pack 一番賞 玩法說明彈窗（圖像化升級版） */}
            {isGodPackRulesOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 h-[100dvh] w-screen z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-in fade-in duration-150"
                    onClick={() => setIsGodPackRulesOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="God Pack 一番賞 玩法說明"
                        className="relative w-full max-w-xl rounded-2xl bg-[#0a0f1c] border border-amber-300/40 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden text-slate-100"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* 頂部香檳金光條與微光 */}
                        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" />
                        <div className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-64 h-24 rounded-full bg-amber-400/10 blur-2xl" />

                        {/* Header */}
                        <div className="relative flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/[0.08]">
                            <div className="flex items-center gap-2.5">
                                <span className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                <div>
                                    <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-1.5">
                                        <Sparkles className="w-4 h-4 text-[#FDE68A]" />
                                        <span>God Pack 一番賞 玩法說明</span>
                                    </h3>
                                    <p className="text-[11px] text-slate-400">盲盒的未知刺激感 × 一番賞公開即時機率</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsGodPackRulesOpen(false)}
                                className="w-8 h-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
                                aria-label="關閉玩法說明"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="p-4 sm:p-5 space-y-3.5 max-h-[74dvh] overflow-y-auto text-xs text-slate-300 leading-relaxed">
                            {/* 快速流程視覺條 */}
                            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1 sm:gap-2 p-2.5 rounded-xl bg-black/40 border border-white/[0.08]">
                                <div className="flex flex-col items-center text-center gap-1">
                                    <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-300/30 flex items-center justify-center text-[#FDE68A]">
                                        <Eye className="w-4 h-4" />
                                    </div>
                                    <span className="text-[10px] sm:text-[11px] font-black text-white">1. 看色包機率</span>
                                    <span className="text-[9px] text-slate-400">五色剩餘數全透明</span>
                                </div>
                                <ArrowRight className="w-3.5 h-3.5 text-amber-300/50 shrink-0" />
                                <div className="flex flex-col items-center text-center gap-1">
                                    <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-300/30 flex items-center justify-center text-[#FDE68A]">
                                        <Lock className="w-4 h-4" />
                                    </div>
                                    <span className="text-[10px] sm:text-[11px] font-black text-white">2. 鎖池撕盲包</span>
                                    <span className="text-[9px] text-slate-400 tabular-nums">120s 專屬防插隊</span>
                                </div>
                                <ArrowRight className="w-3.5 h-3.5 text-amber-300/50 shrink-0" />
                                <div className="flex flex-col items-center text-center gap-1">
                                    <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-300/30 flex items-center justify-center text-[#FDE68A]">
                                        <Gift className="w-4 h-4" />
                                    </div>
                                    <span className="text-[10px] sm:text-[11px] font-black text-white">3. 出貨 / 轉點</span>
                                    <span className="text-[9px] text-slate-400">入庫自由切換</span>
                                </div>
                            </div>

                            <PoolRuleDisclosure pool={pool as any} />

                            {/* 1. 五色卡包賞別圖鑑（迷你卡包外袋視覺化） */}
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <p className="font-black text-[#FDE68A] text-xs flex items-center gap-1.5">
                                        <Package className="w-3.5 h-3.5" />
                                        <span>賞別圖鑑</span>
                                    </p>
                                    <span className="text-[10px] text-slate-400">點擊各賞別即可查看完整卡表與即時機率</span>
                                </div>

                                <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                                    {[
                                        {
                                            name: 'SP賞',
                                            tier: '隱藏大獎',
                                            packClass: 'bg-gradient-to-b from-slate-800/90 via-black to-slate-950 border-amber-300/65 text-[#FDE68A] shadow-[0_6px_16px_rgba(0,0,0,0.65)]',
                                            notchClass: 'bg-amber-300/60',
                                            Icon: Sparkles,
                                        },
                                        {
                                            name: 'A賞',
                                            tier: '頂級大獎',
                                            packClass: 'bg-gradient-to-b from-[#FDE68A]/30 via-amber-400/18 to-amber-900/35 border-amber-300/65 text-[#FDE68A] shadow-[0_6px_16px_rgba(245,158,11,0.18)]',
                                            notchClass: 'bg-amber-300/50',
                                            Icon: Trophy,
                                        },
                                        {
                                            name: 'B賞',
                                            tier: '精選好卡',
                                            packClass: 'bg-gradient-to-b from-slate-200/20 via-slate-400/12 to-slate-800/40 border-slate-300/45 text-slate-100',
                                            notchClass: 'bg-slate-300/45',
                                            Icon: Star,
                                        },
                                        {
                                            name: 'C賞',
                                            tier: '回血好卡',
                                            packClass: 'bg-gradient-to-b from-emerald-500/25 via-emerald-900/20 to-slate-950/60 border-emerald-400/50 text-emerald-300',
                                            notchClass: 'bg-emerald-400/50',
                                            Icon: Layers,
                                        },
                                        {
                                            name: 'D賞',
                                            tier: '保底獎項',
                                            packClass: 'bg-gradient-to-b from-white/[0.08] via-white/[0.03] to-black/50 border-white/15 text-slate-300',
                                            notchClass: 'bg-white/25',
                                            Icon: Zap,
                                        },
                                    ].map((pack) => {
                                        const PackIcon = pack.Icon;
                                        return (
                                            <div
                                                key={pack.name}
                                                className={cn(
                                                    'relative rounded-xl border pt-2 pb-2 px-1 flex flex-col items-center text-center overflow-hidden',
                                                    pack.packClass
                                                )}
                                            >
                                                {/* 模擬卡包頂部封口線 */}
                                                <div className={cn('w-7 h-[2px] rounded-full mb-2 opacity-80', pack.notchClass)} />
                                                <div className="w-7 h-7 rounded-lg bg-black/35 border border-white/10 flex items-center justify-center mb-1.5">
                                                    <PackIcon className="w-3.5 h-3.5" />
                                                </div>
                                                <span className="text-[11px] font-black leading-tight">{pack.name}</span>
                                                <span className="text-[9px] font-bold opacity-85 mt-0.5 leading-tight">{pack.tier}</span>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* 黑金包 SP 賞專屬隱藏與集氣解鎖規則提示條 */}
                                <div className="rounded-xl bg-black/45 border border-amber-300/35 px-3 py-2.5 flex flex-col gap-1.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/45 text-[10px] font-black text-[#FDE68A] shrink-0">
                                            <Sparkles className="w-3 h-3" />
                                            SP 神秘封印寶庫
                                        </span>
                                        <span className="text-[11px] text-slate-200 leading-snug">
                                            <strong className="text-white">A賞大獎第 1 抽即有機會一發入魂！</strong>
                                            全池集氣推進至解鎖門檻（預設 <strong className="text-[#FDE68A] font-mono tabular-nums">{typeof pool.spUnlockProgressPct === 'number' ? pool.spUnlockProgressPct : 20}%</strong>）後，額外解除 <strong className="text-[#FDE68A]">SP賞神秘封印</strong>（不公開卡圖，僅公告大獎價值）。
                                        </span>
                                    </div>
                                    {(() => {
                                        const ebPct = Math.max(0, Math.min(100, Number(pool.spEarlyBirdBonusPct || 0)));
                                        const ebPts = ebPct > 0
                                            ? Math.round(Number(pool.price || 0) * (ebPct / 100))
                                            : Math.max(0, Number(pool.spEarlyBirdBonusPPoints || 0));
                                        if (ebPts <= 0) return null;
                                        return (
                                            <p className="text-[10.5px] text-emerald-300 font-semibold">
                                                🔥 破冰加碼：封印解除前享{' '}
                                                {ebPct > 0 ? (
                                                    <span className="font-mono font-black text-[#FDE68A] tabular-nums">消費金額 {ebPct}% 紅利回饋</span>
                                                ) : (
                                                    <span className="font-mono font-black text-[#FDE68A] tabular-nums">額外紅利回饋</span>
                                                )}
                                                ！
                                            </p>
                                        );
                                    })()}
                                </div>
                            </div>

                            {/* 2 & 3. 雙欄視覺資訊卡：盲盒刺激感 × 一番賞 ＋ 120秒鎖池 */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {/* 卡片 2：盲盒刺激感 × 一番賞結合 */}
                                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-amber-300/30 flex flex-col justify-between gap-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-black text-white flex items-center gap-1.5">
                                            <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
                                            <span>盲盒刺激感 × 一番賞</span>
                                        </p>
                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-400/15 border border-amber-300/35 text-[#FDE68A]">
                                            雙重體驗
                                        </span>
                                    </div>

                                    {/* 雙軌融合示意視覺 */}
                                    <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.06] grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 h-[74px]">
                                        <div className="rounded-lg bg-white/[0.04] border border-amber-300/30 p-1.5 text-center">
                                            <div className="text-[10px] font-black text-[#FDE68A]">盲盒驚喜</div>
                                            <div className="text-[9px] text-slate-400 mt-0.5">SP 集氣解封加碼</div>
                                        </div>
                                        <span className="text-xs font-black text-amber-300">×</span>
                                        <div className="rounded-lg bg-white/[0.04] border border-white/[0.1] p-1.5 text-center">
                                            <div className="text-[10px] font-black text-white">一番賞明池</div>
                                            <div className="text-[9px] text-slate-400 mt-0.5">開套即可拚 A 賞</div>
                                        </div>
                                    </div>

                                    <p className="text-[11px] text-slate-300 leading-snug">
                                        結合「盲盒開包未知心跳感」與「一番賞公開剩餘機制」：開套第 1 抽即有機會抱走 A 賞明卡，推進進度更可解鎖高價神秘 SP 封印與破冰紅利加碼！
                                    </p>
                                </div>

                                {/* 卡片 3：120 秒專屬鎖池保護 */}
                                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] flex flex-col justify-between gap-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-black text-white flex items-center gap-1.5">
                                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                                            <span>120 秒專屬鎖池</span>
                                        </p>
                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                                            自動防護
                                        </span>
                                    </div>

                                    {/* 迷你倒數保護條視覺 */}
                                    <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.06] flex flex-col justify-center gap-2 h-[74px]">
                                        <div className="flex items-center justify-between text-[10px]">
                                            <span className="inline-flex items-center gap-1 text-[#FDE68A] font-bold">
                                                <Lock className="w-3 h-3" />
                                                專屬保護中
                                            </span>
                                            <span className="font-mono font-black text-white tabular-nums">120s</span>
                                        </div>
                                        <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                                            <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-emerald-400" />
                                        </div>
                                        <div className="flex items-center justify-between text-[9px] text-slate-400">
                                            <span>✓ 杜絕尾盤插隊</span>
                                            <span>✓ 可提前一鍵解鎖</span>
                                        </div>
                                    </div>

                                    <p className="text-[11px] text-slate-400 leading-snug">
                                        開抽即啟動專屬倒數，安心連抽或思考是否全包，提早抽完也能手動解鎖。
                                    </p>
                                </div>
                            </div>

                            {/* 4. 尾盤全包 ＋ 雙軌自由處理（圖像化分流） */}
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <p className="font-black text-white flex items-center gap-1.5">
                                        <Flame className="w-3.5 h-3.5 text-rose-400" />
                                        <span>尾盤「全包」與入庫雙選擇</span>
                                    </p>
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-gradient-to-r from-amber-400/20 to-rose-500/20 border border-amber-300/35 text-[#FDE68A]">
                                        一次帶走剩餘獎項＋最後賞
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-black/40 border border-white/[0.08]">
                                        <div className="w-9 h-9 rounded-lg bg-amber-400/10 border border-amber-300/30 flex items-center justify-center text-[#FDE68A] shrink-0">
                                            <Truck className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[11px] font-black text-white">申請實體出貨</p>
                                            <p className="text-[10px] text-slate-400 leading-snug">存入收藏庫，隨時寄送 7-11／郵寄到府</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-black/40 border border-white/[0.08]">
                                        <div className="w-9 h-9 rounded-lg bg-cyan-400/10 border border-cyan-300/30 flex items-center justify-center text-cyan-300 shrink-0">
                                            <RefreshCw className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[11px] font-black text-white">一鍵轉點續抽</p>
                                            <p className="text-[10px] text-slate-400 leading-snug">即時換算鑽石與紅利 P+，無縫開下一包</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <p className="text-[11px] text-amber-200/90 bg-white/[0.03] border border-amber-300/25 px-3 py-2 rounded-xl font-bold">
                                ※ 實際獎品以「圖片」為主，敘述可能錯誤。
                            </p>
                        </div>

                        {/* Footer */}
                        <div className="px-4 sm:px-5 py-3.5 bg-black/40 border-t border-white/[0.08] flex items-center justify-between gap-3">
                            <span className="text-[10px] text-slate-400 hidden sm:inline">所有實體卡皆為現貨入庫 · 實際獎品以圖片為主</span>
                            <Button
                                type="button"
                                onClick={() => setIsGodPackRulesOpen(false)}
                                className="h-9 px-6 rounded-xl font-black text-xs bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] hover:brightness-105 ml-auto"
                            >
                                我了解了，開始抽卡
                            </Button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* 📊 GodPack 一番賞：即時看盤數據分析與抽卡機率彈窗（延遲載入） */}
            {isHybridBoardOpen && (
                <PoolHybridBoardModal
                    open={isHybridBoardOpen}
                    onClose={() => setIsHybridBoardOpen(false)}
                    poolName={pool.name}
                    poolPrice={pool.price || 0}
                    poolCurrency={pool.currency === 'p-point' || (pool.currency === 'both' && selectedCurrency === 'p-point') ? 'p-point' : 'diamond'}
                    remainingPacks={remainingPacks}
                    totalPacks={totalPacks}
                    hybridStats={hybridStats}
                    isLoadingBoardLogs={isLoadingBoardLogs}
                    hybridBoardLogs={hybridBoardLogs}
                />
            )}

            {isInventoryOpen && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 h-[100dvh] w-screen z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-in fade-in-0 duration-200" onClick={() => setIsInventoryOpen(false)}>
                    <div 
                        className="relative max-w-4xl w-full bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/30 border-t-2 border-t-amber-300/70 rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 max-h-[85dvh] sm:max-h-[88dvh] overflow-y-auto overflow-x-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)] group/modal" 
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="flex justify-between items-center mb-3 pb-2.5 border-b border-white/[0.08]">
                            <div className="flex items-center gap-2.5">
                                <div className="w-[3px] h-6 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                <div className="p-1.5 rounded-xl bg-white/[0.04] border border-amber-300/30 text-[#FDE68A]">
                                    <Package className="w-4 h-4" />
                                </div>
                                <h2 className="text-base sm:text-lg font-black text-white tracking-wider font-headline">
                                    卡池剩餘卡片清冊
                                </h2>
                            </div>
                            <Button 
                                variant="ghost" 
                                size="icon" 
                                className="rounded-full hover:bg-white/[0.08] text-slate-300 hover:text-[#FDE68A] transition-colors h-8 w-8 cursor-pointer"
                                onClick={() => setIsInventoryOpen(false)}
                            >
                                <X className="w-4 h-4" />
                            </Button>
                        </div>

                        {/* 賞別快速切換標籤列（支援直接單獨查看某一包色，或切回全部卡包完整一覽） */}
                        {pool.isHybridBlindSpMode ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-3">
                                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                    <button
                                        type="button"
                                        onClick={() => setInventoryFilterTier('all')}
                                        className={cn(
                                            'px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap border',
                                            inventoryFilterTier === 'all'
                                                ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-300 shadow-sm'
                                                : 'bg-white/[0.04] text-slate-300 hover:text-white border-white/10'
                                        )}
                                    >
                                        全部卡包
                                    </button>
                                    {hybridTierGroups.activeTiers.map((t) => {
                                        const isLast = t === 'LAST';
                                        const label = isLast
                                            ? `最後賞 (${(pool as any).lastPrizeClaimed ? '0/1' : '1/1'})`
                                            : `${HYBRID_TIER_META[t].boxName} (${hybridStats.counts[t]}/${Math.max(hybridStats.counts[t], hybridStats.totals[t] || hybridStats.counts[t])})`;
                                        return (
                                            <button
                                                key={t}
                                                type="button"
                                                onClick={() => setInventoryFilterTier(t)}
                                                className={cn(
                                                    'px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap border tabular-nums',
                                                    inventoryFilterTier === t
                                                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-300 shadow-sm'
                                                        : 'bg-white/[0.04] text-slate-300 hover:text-white border-white/10'
                                                )}
                                            >
                                                {label}
                                            </button>
                                        );
                                    })}
                                </div>
                                <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                                    剩餘 <span className="text-[#FDE68A] font-bold">{remainingPacks}</span> / {totalPacks} 包
                                </span>
                            </div>
                        ) : (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 no-scrollbar">
                            <button
                                type="button"
                                onClick={() => setInventoryFilterRarity('all')}
                                className={cn(
                                    "px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap border",
                                    inventoryFilterRarity === 'all'
                                        ? "bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 border-amber-300 shadow-md shadow-amber-500/20"
                                        : "bg-slate-900/80 text-slate-400 hover:text-white border-slate-800"
                                )}
                            >
                                全部賞別
                            </button>
                            {RARITIES.map(r => {
                                const style = rarityStyles[r];
                                const RarityIcon = style.icon;
                                const isSelected = inventoryFilterRarity === r;
                                const totalInRarity = rarityDetails[r]?.count || 0;

                                return (
                                    <button
                                        key={r}
                                        type="button"
                                        onClick={() => setInventoryFilterRarity(r)}
                                        className={cn(
                                            "px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 border",
                                            isSelected
                                                ? cn(style.bg, style.border, style.text, "shadow-md ring-1 ring-white/20")
                                                : "bg-slate-900/80 text-slate-400 hover:text-white border-slate-800"
                                        )}
                                    >
                                        <RarityIcon className="w-3 h-3" />
                                        <span>{style.label}</span>
                                        {!pool.isBlindBoxMode && (
                                            <span className={cn("text-[10px] px-1.5 py-0.2 rounded-full font-mono ml-0.5", isSelected ? "bg-black/50 text-white" : "bg-slate-950 text-slate-400")}>
                                                {totalInRarity}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                        )}

                        {/* 內容區域 - 直接展示卡片與獎項名冊 */}
                        <div className="space-y-4 sm:space-y-5">
                            {/* 剩餘 <= 30% 時顯示最後賞倒數提醒 */}
                            {lastPrizeCard && remainingPacks > 0 && remainingPercent <= 30 && (
                                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-amber-500/5 border border-amber-400/50 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <Flame className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
                                        <span className="font-black text-[#FDE68A] truncate">
                                            最後賞倒數提醒：卡池僅剩 {remainingPercent}%（{remainingPacks} 包），抽完最後一包即送最後賞！
                                        </span>
                                    </div>
                                    <span className="text-[10px] font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                                        剩 {remainingPacks}/{totalPacks}
                                    </span>
                                </div>
                            )}

                            {/* 各稀有度群組（選中特定包色時直接呈現該賞完整卡表，選「全部卡包」呈現全賞單；選「最後賞」只顯示下方最後賞專區） */}
                            {pool.isHybridBlindSpMode ? (
                                (inventoryFilterTier === 'all'
                                    ? (['A', 'SP', 'B', 'C', 'D'] as const)
                                    : inventoryFilterTier === 'LAST'
                                    ? ([] as const)
                                    : ([inventoryFilterTier] as const)
                                ).map((tierCode) => {
                                    const prizes = allPrizesInPool.filter((x: any) => {
                                        if (x.type === 'points' || x.isPoints) {
                                            const pTier = x.tierCode || (x.rarity === 'rare' ? 'C' : 'D');
                                            return pTier === tierCode;
                                        }
                                        const cTier = x.tierCode || pool.cardTiers?.[x.id] || (x.rarity === 'legendary' ? 'A' : x.rarity === 'rare' ? 'B' : 'C');
                                        return cTier === tierCode;
                                    });
                                    if (prizes.length === 0) return null;
                                    const meta = HYBRID_TIER_META[tierCode];
                                    const serverTierCounts = (pool as any).publicTierRemaining;
                                    const totalQtyInTier = serverTierCounts && typeof serverTierCounts === 'object'
                                        ? Math.max(0, Number(serverTierCounts[tierCode] || 0))
                                        : prizes.reduce((sum, p) => sum + (p.quantity || 0), 0);
                                    const isFocusedTier = inventoryFilterTier === tierCode;

                                    return (
                                        <div
                                            key={tierCode}
                                            id={`pool-${pool.id}-tier-${tierCode}`}
                                            className={cn(
                                                "space-y-2 scroll-mt-3 rounded-2xl transition-colors",
                                                isFocusedTier && "p-2.5 bg-amber-400/[0.05] ring-1 ring-amber-300/35"
                                            )}
                                        >
                                            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                                                <div className="flex items-center gap-2">
                                                    <BlindBoxVisual tier={tierCode} size="xs" />
                                                    <h3 className="font-black text-xs sm:text-sm tracking-wider text-[#FDE68A]">
                                                        {meta.label}
                                                    </h3>
                                                </div>
                                                <span className="text-[10px] sm:text-[11px] font-mono text-slate-400 bg-slate-900 px-2.5 py-0.5 rounded-full border border-slate-800">
                                                    {prizes.length} 款品項 · 剩餘 <span className="font-bold text-[#FDE68A]">{totalQtyInTier}</span> 包
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                                {prizes.map((c: any) => {
                                                    const isMaskedSp = Boolean(c.isHiddenSpPlaceholder || (tierCode === 'SP' && c.type !== 'points' && (!pool.spRevealed || (c.quantity ?? 0) > 0)));
                                                    const spMarketValue = Number(c.announcedValue ?? pool.cardCosts?.[c.id] ?? c.sellPrice ?? 0);
                                                    const { spUnlockPct, earlyBirdPct, earlyBirdPPoints, displayDrawnPct: drawnProgressPct, isSpUnlocked } = spEarlyBirdInfo;

                                                    if (isMaskedSp) {
                                                        return (
                                                            <div
                                                                key={`hidden-sp-${c.id}`}
                                                                className="relative flex flex-col items-center p-2.5 rounded-xl border border-amber-300/55 bg-[#0a0f1c] shadow-[0_0_20px_rgba(253,230,138,0.12)]"
                                                            >
                                                                <div className="w-full max-w-[148px] mx-auto aspect-[2.5/3.5] mb-2 rounded-lg bg-[#080d18] border border-amber-300/40 overflow-hidden relative shadow-[0_8px_22px_rgba(0,0,0,0.7)]">
                                                                    <img
                                                                        src="/secret_sp_card.jpg?v=2"
                                                                        alt="神秘隱藏 SP 大獎"
                                                                        className="w-full h-full object-cover select-none"
                                                                        draggable={false}
                                                                    />
                                                                    <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />
                                                                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 border border-amber-300/50 text-[9px] font-mono font-black tracking-wider text-[#FDE68A] backdrop-blur-sm">
                                                                        {isSpUnlocked ? 'SP 解封' : 'SP 封印'}
                                                                    </span>
                                                                </div>
                                                                <p className="text-[11px] font-black text-[#FDE68A] text-center">神秘隱藏 SP 大獎</p>
                                                                <p className="text-[11px] font-mono font-black text-white tabular-nums mt-0.5">
                                                                    {spMarketValue > 0 ? `公告價值 ${spMarketValue.toLocaleString()} 鑽` : '神秘高價大獎'}
                                                                </p>
                                                                <span
                                                                    className={cn(
                                                                        "mt-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold font-mono tabular-nums border text-center",
                                                                        isSpUnlocked
                                                                            ? "bg-amber-400/15 border-amber-300/45 text-[#FDE68A]"
                                                                            : "bg-white/[0.04] border-white/[0.1] text-slate-300"
                                                                    )}
                                                                >
                                                                    {isSpUnlocked ? '封印已解除 · 隨時開出' : `集氣解封 ${drawnProgressPct}% / ${spUnlockPct}%`}
                                                                </span>
                                                                {!isSpUnlocked && earlyBirdPPoints > 0 && (
                                                                    <span className="mt-1 text-[9.5px] font-bold text-emerald-400 font-mono tabular-nums text-center">
                                                                        {earlyBirdPct > 0
                                                                            ? `🔥 破冰加碼 消費金額 ${earlyBirdPct}% 紅利回饋`
                                                                            : '🔥 破冰加碼 紅利回饋'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    }

                                                    const isEndedPool = poolStatus.status === 'sold-out' || poolStatus.status === 'expired';
                                                    const aWinnerName =
                                                        isEndedPool && tierCode === 'A'
                                                            ? ((pool as any).aPrizeWinners?.[c.id]?.username as string | undefined)
                                                            : undefined;

                                                    return (
                                                        <div
                                                            key={c.id}
                                                            className={cn(
                                                                "group/item relative flex flex-col items-center p-2 rounded-xl border transition-[transform,border-color,background-color] duration-300 cursor-pointer hover:-translate-y-0.5",
                                                                aWinnerName
                                                                    ? "bg-gradient-to-b from-amber-400/[0.1] to-slate-900/90 border-amber-300/55 hover:border-amber-300/85"
                                                                    : "bg-slate-900/80 hover:bg-slate-900 border-slate-800 hover:border-amber-300/50"
                                                            )}
                                                            onClick={() => setPreviewCard(c)}
                                                        >
                                                            <div className="relative w-full aspect-[2.5/3.5] mb-1.5 rounded-lg overflow-hidden border border-white/15 bg-slate-900 flex flex-col items-center justify-center">
                                                                {c.type === 'points' ? (
                                                                    <RandomPlayerCard
                                                                        rarity={c.rarity}
                                                                        points={c.points}
                                                                        title={c.name}
                                                                        showBuybackHint={true}
                                                                        className="!w-auto h-full aspect-[3/5] mx-auto !rounded-lg"
                                                                    />
                                                                ) : (
                                                                    <SafeImage src={c.imageUrl} alt={c.name} sizes="160px" fill className="object-contain p-0.5" />
                                                                )}
                                                                {aWinnerName && (
                                                                    <div className="absolute inset-x-1 bottom-1 z-10 flex justify-center pointer-events-none">
                                                                        <span className="inline-flex items-center gap-1 max-w-full rounded-full bg-[#0a0f1c]/95 border border-amber-300/65 px-2 py-0.5 text-[9.5px] font-black text-[#FDE68A] shadow-md truncate">
                                                                            <Trophy className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                                                                            <span className="truncate">{aWinnerName} 開走</span>
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <p className="text-[11px] font-bold text-slate-100 leading-snug break-words w-full text-center">{c.name}</p>
                                                            {isEndedPool && tierCode === 'A' && c.type !== 'points' && (
                                                                aWinnerName ? (
                                                                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-300/45 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                                                                        <Trophy className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                                                                        <span>由 {aWinnerName} 開走</span>
                                                                    </span>
                                                                ) : (
                                                                    <span className="mt-1 inline-flex items-center rounded-full bg-white/[0.04] border border-white/[0.1] px-2 py-0.5 text-[10px] font-bold text-slate-400">
                                                                        未開出
                                                                    </span>
                                                                )
                                                            )}
                                                            {c.type === 'points' && (() => {
                                                                const rawPts = Number(c.points || 0);
                                                                const buybackVal = Number.isFinite(rawPts) && rawPts > 0 && rawPts !== 50 ? Math.round(rawPts) : 40;
                                                                return (
                                                                    <div className="flex flex-col items-center gap-0.5 mt-0.5">
                                                                        <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[10px] font-mono font-black text-[#FDE68A] tabular-nums">
                                                                            價值 {buybackVal} 鑽
                                                                        </span>
                                                                        <span className="text-[10px] font-mono text-slate-300 tabular-nums">
                                                                            剩餘: {c.quantity} 包
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })()}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                            (inventoryFilterRarity === 'all' ? RARITIES : RARITIES.filter(r => r === inventoryFilterRarity)).map(r => { 
                                const prizes = allPrizesInPool.filter(x => x.rarity === r); 
                                if (prizes.length === 0) return null; 
                                const style = rarityStyles[r];
                                const RarityIcon = style.icon;
                                const serverRarityCounts = (pool as any).publicRarityRemaining;
                                const totalQtyInRarity = serverRarityCounts && typeof serverRarityCounts === 'object'
                                    ? Math.max(0, Number(serverRarityCounts[r] || 0))
                                    : prizes.reduce((sum, p) => sum + (p.quantity || 0), 0);

                                return (
                                    <div key={r} className="space-y-2">
                                        {/* 稀有度標題列 - 超高對比與霓虹圖示 */}
                                        <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                                            <div className="flex items-center gap-1.5">
                                                <div className={cn("p-1 rounded-lg border", style.bg, style.border)}>
                                                    <RarityIcon className={cn("w-3.5 h-3.5 sm:w-4 sm:h-4", style.text)} />
                                                </div>
                                                <h3 className={cn("font-black text-xs sm:text-sm tracking-wider uppercase drop-shadow-[0_0_8px_rgba(255,255,255,0.1)]", style.text)}>
                                                    {style.label}
                                                </h3>
                                            </div>
                                            <span className="text-[10px] sm:text-[11px] font-mono text-slate-400 bg-slate-900 px-2.5 py-0.5 rounded-full border border-slate-800">
                                                {pool.isBlindBoxMode ? (
                                                    <>{prizes.length} 款品項 · <span className="text-[#FDE68A] font-bold">盲盒保密中</span></>
                                                ) : (
                                                    <>{prizes.length} 款品項 · 剩餘 <span className={cn("font-bold", style.text)}>{totalQtyInRarity}</span> 包</>
                                                )}
                                            </span>
                                        </div>

                                        {/* 該稀有度獎項列表 */}
                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                            {prizes.map(c => {
                                                const hideSoldOut = Boolean(pool.isBlindBoxMode || (pool as any).isBlindSanitized);
                                                const showSoldOut = !hideSoldOut && c.isSoldOut;
                                                const prizeTier = c.tierCode || pool.cardTiers?.[c.id];
                                                const isMaskedSp = Boolean(c.isHiddenSpPlaceholder || (prizeTier === 'SP' && c.type !== 'points' && (!pool.spRevealed || (c.quantity ?? 0) > 0)));
                                                const spMarketValue = Number(c.announcedValue ?? pool.cardCosts?.[c.id] ?? c.sellPrice ?? 0);
                                                const {
                                                    spUnlockPct,
                                                    earlyBirdPct,
                                                    earlyBirdPPoints,
                                                    displayDrawnPct: drawnProgressPct,
                                                    isSpUnlocked,
                                                } = spEarlyBirdInfo;

                                                if (isMaskedSp) {
                                                    return (
                                                        <div
                                                            key={`hidden-sp-${c.id}`}
                                                            className="relative flex flex-col items-center p-2.5 rounded-xl border border-amber-300/55 bg-[#0a0f1c] shadow-[0_0_20px_rgba(253,230,138,0.12)]"
                                                        >
                                                            <div className="w-full max-w-[148px] mx-auto aspect-[2.5/3.5] mb-2 rounded-lg bg-[#080d18] border border-amber-300/40 overflow-hidden relative shadow-[0_8px_22px_rgba(0,0,0,0.7)]">
                                                                <img
                                                                    src="/secret_sp_card.jpg?v=2"
                                                                    alt="神秘隱藏 SP 大獎"
                                                                    className="w-full h-full object-cover select-none"
                                                                    draggable={false}
                                                                />
                                                                <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />
                                                                <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 border border-amber-300/50 text-[9px] font-mono font-black tracking-wider text-[#FDE68A] backdrop-blur-sm">
                                                                    {isSpUnlocked ? 'SP 解封' : 'SP 封印'}
                                                                </span>
                                                            </div>
                                                            <p className="text-[11px] font-black text-[#FDE68A] text-center">神秘隱藏 SP 大獎</p>
                                                            <p className="text-[11px] font-mono font-black text-white tabular-nums mt-0.5">
                                                                {spMarketValue > 0 ? `公告價值 ${spMarketValue.toLocaleString()} 鑽` : '神秘高價大獎'}
                                                            </p>
                                                            <span
                                                                className={cn(
                                                                    "mt-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold font-mono tabular-nums border text-center",
                                                                    isSpUnlocked
                                                                        ? "bg-amber-400/15 border-amber-300/45 text-[#FDE68A]"
                                                                        : "bg-white/[0.04] border-white/[0.1] text-slate-300"
                                                                )}
                                                            >
                                                                {isSpUnlocked ? '封印已解除 · 隨時開出' : `集氣解封 ${drawnProgressPct}% / ${spUnlockPct}%`}
                                                            </span>
                                                            {!isSpUnlocked && earlyBirdPPoints > 0 && (
                                                                <span className="mt-1 text-[9.5px] font-bold text-emerald-400 font-mono tabular-nums text-center">
                                                                    {earlyBirdPct > 0
                                                                        ? `🔥 破冰加碼 消費金額 ${earlyBirdPct}% 紅利回饋`
                                                                        : '🔥 破冰加碼 紅利回饋'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    );
                                                }

                                                const isEndedPool = poolStatus.status === 'sold-out' || poolStatus.status === 'expired';
                                                const aWinnerName =
                                                    isEndedPool && r === 'legendary'
                                                        ? ((pool as any).aPrizeWinners?.[c.id]?.username as string | undefined)
                                                        : undefined;

                                                return (
                                                <div 
                                                    key={c.id} 
                                                    className={cn(
                                                        "group/item relative flex flex-col items-center p-2 rounded-xl border transition-[transform,border-color,opacity,background-color] duration-300 cursor-pointer",
                                                        aWinnerName
                                                            ? "bg-gradient-to-b from-amber-400/[0.1] to-slate-900/90 border-amber-300/55 hover:border-amber-300/85 hover:-translate-y-0.5"
                                                            : "bg-slate-900/80 hover:bg-slate-900 border-slate-800 hover:border-amber-300/50 hover:-translate-y-0.5",
                                                        showSoldOut && !aWinnerName && "opacity-50 grayscale hover:grayscale-0 hover:opacity-100"
                                                    )}
                                                    onClick={() => setPreviewCard(c)}
                                                >
                                                    {/* 卡片圖像/P+ 點數賞容器 */}
                                                    <div className={cn(
                                                        "relative w-full aspect-[2.5/3.5] mb-1.5 rounded-lg overflow-hidden border p-0.5 bg-gradient-to-b from-slate-700/80 via-slate-800/80 to-slate-900/90 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)] flex flex-col items-center justify-center",
                                                        aWinnerName ? "border-amber-300/60" : showSoldOut ? "border-slate-800" : style.border
                                                    )}>
                                                        {c.isPoints ? (
                                                            <RandomPlayerCard 
                                                                rarity={c.rarity} 
                                                                points={c.points} 
                                                                title={c.name}
                                                                showBuybackHint={true}
                                                                className="!w-auto h-full aspect-[3/5] mx-auto rounded-md"
                                                            />
                                                        ) : (
                                                            <SafeImage src={c.imageUrl} alt={c.name} sizes="140px" fill className="object-contain rounded-md p-0.5 relative z-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.3)]" />
                                                        )}

                                                        {/* A 賞得主標記 或 已售罄水印印章 */}
                                                        {aWinnerName ? (
                                                            <div className="absolute inset-x-1 bottom-1 z-20 flex justify-center pointer-events-none">
                                                                <span className="inline-flex items-center gap-1 max-w-full rounded-full bg-[#0a0f1c]/95 border border-amber-300/65 px-2 py-0.5 text-[9.5px] font-black text-[#FDE68A] shadow-md truncate">
                                                                    <Trophy className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                                                                    <span className="truncate">{aWinnerName} 開走</span>
                                                                </span>
                                                            </div>
                                                        ) : showSoldOut && (
                                                            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[1px] flex items-center justify-center z-10">
                                                                <span className="px-2 py-1 bg-rose-600/90 text-white font-black text-[10px] uppercase tracking-wider rounded border border-rose-400/50 shadow-lg">
                                                                    已完售
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* 剩餘數量／A 賞得主膠囊 Badge */}
                                                    {aWinnerName ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black bg-amber-400/15 border border-amber-300/45 text-[#FDE68A]">
                                                            <Trophy className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                                                            <span>由 {aWinnerName} 開走</span>
                                                        </span>
                                                    ) : hideSoldOut ? (
                                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-400/15 border border-amber-300/35 text-[#FDE68A]">
                                                            盲盒陣容
                                                        </span>
                                                    ) : !c.isSoldOut ? (
                                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-cyan-950/80 border border-cyan-400/40 text-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.15)] flex items-center gap-1">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                                                            剩餘: {c.quantity} 包
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-slate-950 border border-slate-800 text-slate-500">
                                                            0 包剩餘
                                                        </span>
                                                    )}
                                                </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })
                            )}

                            {/* 最後賞 特殊區塊（置於所有賞別之後；切到單獨包色時不干擾，選「全部」或「最後賞」時清楚呈現） */}
                            {lastPrizeCard && (
                                pool.isHybridBlindSpMode
                                    ? (inventoryFilterTier === 'all' || inventoryFilterTier === 'LAST')
                                    : (inventoryFilterRarity === 'all' || inventoryFilterRarity === 'legendary')
                            ) && (
                                <div 
                                    className={cn(
                                        "relative overflow-hidden border-2 p-3 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-purple-500/10 to-slate-950 flex flex-col sm:flex-row items-center gap-3 sm:gap-5 cursor-pointer hover:scale-[1.01] transition-[transform,border-color,box-shadow] group/last",
                                        remainingPacks > 0 && remainingPercent <= 30
                                            ? "border-amber-400/80 shadow-[0_0_28px_rgba(245,158,11,0.28)]"
                                            : "border-amber-400/40 shadow-[0_0_16px_rgba(245,158,11,0.12)]"
                                    )}
                                    onClick={() => setPreviewCard({ ...lastPrizeCard, rarity: 'legendary', isLastPrize: true })}
                                >
                                    <div className="relative z-10 w-20 sm:w-24 aspect-[2.5/3.5] rounded-xl overflow-hidden border-2 border-amber-400/60 p-0.5 bg-gradient-to-b from-slate-700/80 via-slate-800/80 to-slate-900/90 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)] shrink-0 shadow-lg group-hover/last:border-amber-300 mt-1 sm:mt-0">
                                        <SafeImage src={lastPrizeCard.imageUrl} alt="lp" sizes="120px" fill className="object-contain p-0.5 rounded-lg relative z-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.3)]" />
                                    </div>
                                    <div className="text-center sm:text-left flex-1">
                                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1">
                                            <span className="text-[11px] font-black text-amber-400 uppercase tracking-wider">【最後賞】抽完最後一包即刻獲得</span>
                                            {remainingPacks > 0 && remainingPercent <= 30 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 text-[10px] font-black tabular-nums">
                                                    <Flame className="w-3 h-3" /> 僅剩 {remainingPercent}% · 搶包衝刺
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-slate-300 leading-relaxed max-w-lg">
                                            本卡池最終限定大獎！清空此卡池剩餘存量時，將自動作為最終獎勵發放至您的收藏庫中。
                                        </p>
                                        <span className="inline-flex items-center gap-1 text-[10px] text-cyan-300 font-bold mt-1.5 hover:underline">
                                            <Eye className="w-3 h-3" /> 點擊放大查看卡牌詳細資訊
                                        </span>
                                    </div>
                                </div>
                            )}
                            <p className="text-[11px] text-amber-200/80 text-center pt-1 font-medium">
                                ※ 實際獎品以「圖片」為主，敘述可能錯誤。
                            </p>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* 卡片大圖預覽對話框（延遲載入） */}
            {!!previewCard && (
                <PoolCardPreviewModal
                    previewCard={previewCard}
                    pool={pool}
                    rarityStyles={rarityStyles}
                    onClose={() => setPreviewCard(null)}
                />
            )}
        </div>
    );
});
