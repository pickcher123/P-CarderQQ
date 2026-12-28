'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';

const DrawPrizePreviewModal = dynamic(
    () => import('@/components/draw/DrawPrizePreviewModal').then((m) => m.DrawPrizePreviewModal),
    { ssr: false }
);
import { Button } from '@/components/ui/button';
import { CardItem } from '@/components/card-item';
import { RandomPlayerCard } from '@/components/random-player-card';
import { cn, cleanFirestoreData } from '@/lib/utils';
import Image from 'next/image';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import * as VisuallyHiddenPrimitive from "@radix-ui/react-visually-hidden";
import { Gem, Sparkles, Loader2, RotateCcw, ArrowLeft, PlayCircle, FastForward, Check, Disc3, RotateCw, Clock, ChevronsUp, X, ShieldCheck, Star, Trophy, Layers, Zap, AlertCircle, Ban, ChevronRight, Hash, Download } from 'lucide-react';
import { PackPreview, RevealComponent, DrawResults } from '@/components/draw';

const CelebrationVFX = dynamic(() => import('@/components/draw/CelebrationVFX').then(m => m.CelebrationVFX), { ssr: false });
const CloveSummoningAnimation = dynamic(() => import('@/components/draw/CloveSummoningAnimation').then(m => m.CloveSummoningAnimation), { ssr: false });
const KujiNumberPickerDialog = dynamic(() => import('@/components/draw/kuji-number-picker-dialog').then(m => m.KujiNumberPickerDialog), { ssr: false });
const BoxOpeningStage = dynamic(() => import('@/components/draw/BoxOpeningStage').then(m => m.BoxOpeningStage), { ssr: false });
const VictoryShareCardButton = dynamic(() => import('@/components/draw/VictoryShareCardButton').then(m => m.VictoryShareCardButton), { ssr: false });
import { extractMemberCode } from '@/lib/member-number';
import { rarityVisuals, pointPrizeRarityStyles } from '@/lib/draw-constants';
import { drawFromPool, drawKujiTickets } from '@/lib/draw-utils';
import { createProvablyFairRound } from '@/lib/provably-fair';
import { fetchFairCommitment, generateClientSeed, revealMatchesCommitment } from '@/lib/fair-client';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useUser, useAuth, useDoc, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { addDocumentNonBlocking, setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { collection, query, where, getDoc, doc, serverTimestamp, increment, runTransaction, getDocs, updateDoc, Timestamp, limit, setDoc, onSnapshot } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getApp } from 'firebase/app';
import type { UserProfile } from '@/types/user-profile';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import type { Card, CardPool, DrawnPrize, PointPrize, Rarity, Step } from '@/types/draw';
import { Logo, PPlusIcon, CrossedCardsIcon } from '@/components/icons';
import { DrawButtons } from '@/components/draw-buttons';
import { Badge } from '@/components/ui/badge';
import { userLevels } from '@/components/member-level-crown';
import { useToast } from '@/hooks/use-toast';
import { getTaiwanDateString } from '@/lib/daily-wheel';
import { format } from 'date-fns';
import { getEffectiveTicketCount, syncLocalPromoClaimsToFirestore, getLocalAvailableTicketsCount } from '@/lib/promo-draw-service';
import { usePoolCardsMap } from '@/lib/pool-cards-cache';
import {
  type PeelCorner,
  PEEL_CORNER_LABELS,
  detectPeelCorner,
  detectPeelDirectionFromSwipe,
  isNearCornerHotspot,
  computeCornerPeelPercent,
  getCornerPeelGeometry,
} from '@/lib/corner-peel';

// 方案 A 壓軸排序：多抽時自動將小獎（D白包/C銅包/普通卡）排在前面，將金包(A)/黑包(SP)/傳奇卡/最後賞留作最終壓軸
function sortPrizesForSuspense<T extends DrawnPrize>(prizes: T[]): T[] {
  if (!prizes || prizes.length <= 1) return prizes;
  const getRank = (p: any): number => {
    if (p?.type === 'last-prize' || p?.tierCode === 'LAST') return 100;
    if (p?.tierCode === 'SP') return 60;
    if (p?.tierCode === 'A') return 50;
    if (p?.rarity === 'legendary') return 45;
    if (p?.tierCode === 'B') return 30;
    if (p?.rarity === 'rare') return 25;
    if (p?.tierCode === 'C') return 20;
    if (p?.tierCode === 'D') return 10;
    return 0;
  };
  const getVal = (p: any): number =>
    Number(p?.sellPrice ?? p?.points ?? p?.value ?? 0) || 0;

  return [...prizes].sort((a, b) => {
    const rankDiff = getRank(a) - getRank(b);
    if (rankDiff !== 0) return rankDiff;
    return getVal(a) - getVal(b);
  });
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  if (process.env.NODE_ENV !== 'production') {
    const auth = getAuth(getApp());
    const errInfo: FirestoreErrorInfo = {
      error: errMsg,
      authInfo: {
        userId: auth.currentUser?.uid || 'unknown',
        email: auth.currentUser?.email || 'unknown',
        emailVerified: auth.currentUser?.emailVerified || false,
        isAnonymous: auth.currentUser?.isAnonymous || false,
        tenantId: auth.currentUser?.tenantId || null,
        providerInfo: auth.currentUser?.providerData.map(provider => ({
          providerId: provider.providerId,
          displayName: provider.displayName || '',
          email: provider.email || '',
          photoUrl: provider.photoURL || ''
        })) || []
      },
      operationType,
      path
    };
    console.error('Firestore Error Info: ', errInfo.error, errInfo.path, errInfo.authInfo);
  } else {
    console.error('Firestore Error:', operationType, path);
  }

  // 轉換為親切提示
  let userFriendlyMessage = '系統發生異常，請稍後再試。';
  const errorMessage = errMsg.toLowerCase();

  if (errorMessage.includes('permission')) {
    userFriendlyMessage = '權限不足，請重新整理頁面。';
  } else if (errorMessage.includes('unavailable') || errorMessage.includes('timeout')) {
    userFriendlyMessage = '交易逾時，若點數已扣除請稍候查看背包。';
  } else if (errorMessage.includes('insufficient') || errorMessage.includes('點數不足')) {
    userFriendlyMessage = '點數不足，無法進行抽卡。';
  } else if (errorMessage.includes('fully sold') || errorMessage.includes('sold out')) {
    userFriendlyMessage = '卡包已售罄。';
  }

  throw new Error(userFriendlyMessage);
}

// Types moved to @/types/draw.ts

const LOCK_DURATION = 120;

export default function OpenPackPage() {
    const { user, isUserLoading } = useUser();
    const firestore = useFirestore();
    const searchParams = useSearchParams();
    const router = useRouter();
    const { toast } = useToast();
    
    const [step, setStep] = useState<Step>('init-loading');
    const stepRef = useRef<Step>('init-loading');
    useEffect(() => { stepRef.current = step; }, [step]);
    const [isTrialMode, setIsTrialMode] = useState(false);
    const [isSubmittingDraw, setIsSubmittingDraw] = useState(false);
    const [summoningNumbers, setSummoningNumbers] = useState<number[]>([]);
    const [drawnPrizes, setDrawnPrizes] = useState<DrawnPrize[]>([]);
    const [sessionPrizes, setSessionPrizes] = useState<DrawnPrize[]>([]);
    const [sessionCashbackPPoints, setSessionCashbackPPoints] = useState<number>(0);
    const [revealedIndex, setRevealedIndex] = useState(-1);
    const [error, setError] = useState<string | null>(null);
    const [cashbackPPoints, setCashbackPPoints] = useState(0);
    const [cardPool, setCardPool] = useState<CardPool | null>(null);
    const [lockCountdown, setLockCountdown] = useState<number>(0);
    const [isReleasingLock, setIsReleasingLock] = useState<boolean>(false);
    const lockExpiresAtMsRef = useRef<number | null>(null);
    const [showCelebration, setShowCelebration] = useState<'none' | 'rare' | 'legendary'>('none');
    const [revealPercent, setRevealPercent] = useState(0);
    const [isSqueezing, setIsSqueezing] = useState(false);
    const [isChanging, setIsChanging] = useState(false); 
    const [landingVFX, setLandingVFX] = useState<'none' | 'rare' | 'legendary'>('none');
    const [previewCard, setPreviewCard] = useState<any | null>(null);
    const [isPickNumberOpen, setIsPickNumberOpen] = useState(false);
    const [targetPickCount, setTargetPickCount] = useState<number>(1);

    const topRarityCelebration = useMemo(() => {
        if (drawnPrizes.length === 0) return 'none';
        const hasLegendary = drawnPrizes.some(p => p.rarity === 'legendary');
        const hasRare = drawnPrizes.some(p => p.rarity === 'rare');
        return hasLegendary ? 'legendary' : (hasRare ? 'rare' : 'none');
    }, [drawnPrizes]);
    
    const currentPrize = drawnPrizes[revealedIndex];
    const isLegendaryRevealed = (step === 'revealing' || revealPercent === 100) && currentPrize && (currentPrize.rarity === 'legendary' || currentPrize.type === 'last-prize');

    // 傳奇卡片震撼現世時觸發手機震動體感回饋
    useEffect(() => {
        if (isLegendaryRevealed && typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
                navigator.vibrate([60, 40, 100, 50, 180]);
            } catch {
                // ignore
            }
        }
    }, [isLegendaryRevealed]);

    const squeezeRef = useRef<HTMLDivElement>(null);
    const squeezeRafRef = useRef<number | null>(null);
    const pendingRevealPctRef = useRef<number>(0);
    const lastCommittedRevealPctRef = useRef<number>(0);
    const lastRevealAtRef = useRef<number>(0);
    const cancelSqueezeRaf = useCallback(() => {
        if (squeezeRafRef.current !== null) {
            cancelAnimationFrame(squeezeRafRef.current);
            squeezeRafRef.current = null;
        }
    }, []);
    useEffect(() => {
        return () => cancelSqueezeRaf();
    }, [cancelSqueezeRaf]);
    const prizeScrollRef = useRef<HTMLDivElement>(null);
    const [isDraggingPrizeShelf, setIsDraggingPrizeShelf] = useState(false);
    const prizeDragStateRef = useRef<{
        isDown: boolean;
        pointerId: number | null;
        startX: number;
        startScrollLeft: number;
        lastX: number;
        lastTime: number;
        velocity: number;
        hasMoved: boolean;
        inertiaRafId: number | null;
        suppressClickUntil: number;
    }>({
        isDown: false,
        pointerId: null,
        startX: 0,
        startScrollLeft: 0,
        lastX: 0,
        lastTime: 0,
        velocity: 0,
        hasMoved: false,
        inertiaRafId: null,
        suppressClickUntil: 0,
    });

    const stopPrizeShelfInertia = useCallback(() => {
        if (prizeDragStateRef.current.inertiaRafId !== null) {
            cancelAnimationFrame(prizeDragStateRef.current.inertiaRafId);
            prizeDragStateRef.current.inertiaRafId = null;
        }
    }, []);

    useEffect(() => {
        return () => stopPrizeShelfInertia();
    }, [stopPrizeShelfInertia]);

    const handlePrizeShelfPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        // 觸控裝置交由瀏覽器原生橫向慣性滑動，滑鼠／觸控筆啟用 1:1 拖曳捲動
        if (e.pointerType === 'touch' || e.button !== 0) return;
        const el = prizeScrollRef.current;
        if (!el || el.scrollWidth <= el.clientWidth) return;

        stopPrizeShelfInertia();
        const state = prizeDragStateRef.current;
        state.isDown = true;
        state.pointerId = e.pointerId;
        state.startX = e.clientX;
        state.startScrollLeft = el.scrollLeft;
        state.lastX = e.clientX;
        state.lastTime = performance.now();
        state.velocity = 0;
        state.hasMoved = false;
    }, [stopPrizeShelfInertia]);

    const handlePrizeShelfPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const state = prizeDragStateRef.current;
        if (!state.isDown || state.pointerId !== e.pointerId) return;
        const el = prizeScrollRef.current;
        if (!el) return;

        const dx = e.clientX - state.startX;
        if (!state.hasMoved) {
            if (Math.abs(dx) < 5) return;
            state.hasMoved = true;
            setIsDraggingPrizeShelf(true);
            try {
                el.setPointerCapture(e.pointerId);
            } catch {
                // ignore
            }
        }

        const now = performance.now();
        const dt = Math.max(1, now - state.lastTime);
        const stepDx = e.clientX - state.lastX;
        state.velocity = stepDx / dt; // px per ms
        state.lastX = e.clientX;
        state.lastTime = now;

        el.scrollLeft = state.startScrollLeft - dx;
    }, []);

    const handlePrizeShelfPointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const state = prizeDragStateRef.current;
        if (!state.isDown || state.pointerId !== e.pointerId) return;
        const el = prizeScrollRef.current;
        const wasDragging = state.hasMoved;
        const releaseVelocity = state.velocity;

        state.isDown = false;
        state.pointerId = null;

        if (el) {
            try {
                if (el.hasPointerCapture(e.pointerId)) {
                    el.releasePointerCapture(e.pointerId);
                }
            } catch {
                // ignore
            }
        }

        if (wasDragging) {
            state.suppressClickUntil = Date.now() + 220;
            // 若放開瞬間有速度，補上平滑慣性滑行
            if (el && Math.abs(releaseVelocity) > 0.2) {
                let v = releaseVelocity * 16; // px per frame (~60fps)
                const stepInertia = () => {
                    if (!prizeScrollRef.current || Math.abs(v) < 0.4) {
                        prizeDragStateRef.current.inertiaRafId = null;
                        setIsDraggingPrizeShelf(false);
                        return;
                    }
                    prizeScrollRef.current.scrollLeft -= v;
                    v *= 0.92;
                    prizeDragStateRef.current.inertiaRafId = requestAnimationFrame(stepInertia);
                };
                prizeDragStateRef.current.inertiaRafId = requestAnimationFrame(stepInertia);
            } else {
                setIsDraggingPrizeShelf(false);
            }
        } else {
            setIsDraggingPrizeShelf(false);
        }
    }, []);

    const handlePrizeShelfClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (Date.now() < prizeDragStateRef.current.suppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, []);

    const handlePrizeShelfWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
        const el = prizeScrollRef.current;
        if (!el || el.scrollWidth <= el.clientWidth) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            stopPrizeShelfInertia();
            el.scrollLeft += e.deltaY;
        }
    }, [stopPrizeShelfInertia]);

    const [peelCorner, setPeelCorner] = useState<PeelCorner>('tr');
    const startGestureRef = useRef<{
        x: number;
        y: number;
        time: number;
        width: number;
        height: number;
        corner: PeelCorner;
    }>({ x: 0, y: 0, time: 0, width: 230, height: 368, corner: 'tr' });
    const poolId = searchParams.get('poolId');

    // 手動提前解除保護鎖定（經由後端驗證 API 釋放，不再由前端直寫 cardPools）
    const handleReleaseLock = useCallback(async () => {
        if (!poolId || !user || isReleasingLock) return;
        setIsReleasingLock(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch('/api/draw/release-lock', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ poolId }),
            });
            if (!res.ok) {
                throw new Error('解除保護鎖失敗');
            }
            lockExpiresAtMsRef.current = null;
            setLockCountdown(0);
            setCardPool((prev) => (prev ? { ...prev, lockedBy: undefined, lockedAt: undefined } : prev));
            toast({
                title: '已解除開獎保護',
                description: '卡池已立即開放給其他玩家抽卡。',
            });
        } catch (err) {
            console.warn('Release lock failed:', err);
        } finally {
            setIsReleasingLock(false);
        }
    }, [poolId, user, isReleasingLock, toast]);
    const rawInitialDraws = parseInt(searchParams.get('draws') || '1', 10);
    const initialDrawCount = Number.isFinite(rawInitialDraws) && rawInitialDraws >= 1 ? Math.min(100, rawInitialDraws) : 1;
    const isUsingTicket = searchParams.get('useTicket') === 'true';
    const isUsingEventTicket = searchParams.get('useEventTicket') === 'true';
    const isTrialParam = searchParams.get('trial') === 'true';
    
    const numbersParam = searchParams.get('numbers');
    const parsedInitialNumbers = useMemo(() => {
        if (!numbersParam) return [];
        return numbersParam.split(',')
            .map(n => parseInt(n.trim(), 10))
            .filter(n => !isNaN(n) && n > 0);
    }, [numbersParam]);
    const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
    const hasAppliedInitialNumbersRef = useRef(false);

    useEffect(() => {
        if (!hasAppliedInitialNumbersRef.current && parsedInitialNumbers.length > 0) {
            setSelectedNumbers(parsedInitialNumbers);
            hasAppliedInitialNumbersRef.current = true;
        }
    }, [parsedInitialNumbers]);

    // 即時防護：若卡池籤表中的號碼已開出，強制自 selectedNumbers 中剔除
    useEffect(() => {
        if (cardPool?.kujiTickets && cardPool.kujiTickets.length > 0) {
            const drawnNums = new Set(cardPool.kujiTickets.filter(t => t.isDrawn).map(t => t.number));
            setSelectedNumbers(prev => {
                const filtered = prev.filter(num => !drawnNums.has(num));
                return filtered.length === prev.length ? prev : filtered;
            });
        }
    }, [cardPool?.kujiTickets]);

    useEffect(() => {
        if (isTrialParam) {
            setIsTrialMode(true);
        }
    }, [isTrialParam]);
    
    const { systemConfig } = useSystemConfig();
    const userProfileRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, "users", user.uid) : null, [firestore, user]);
    const { data: userProfile, isLoading: isLoadingUserProfile } = useDoc<UserProfile>(userProfileRef);
    
    const [isMounted, setIsMounted] = useState(false);
    useEffect(() => { setIsMounted(true); }, []);
    const initialPayCurParam = searchParams.get('paymentCurrency');
    const [paymentCurrency, setPaymentCurrency] = useState<'diamond' | 'p-point'>(
        initialPayCurParam === 'p-point' ? 'p-point' : 'diamond'
    );
    const [pendingRedrawConfirm, setPendingRedrawConfirm] = useState<{
        count: number;
        forceTicket?: boolean;
        forceEventTicket?: boolean;
    } | null>(null);

    const todayStr = getTaiwanDateString();
    const poolStatsRef = useMemoFirebase(() => 
        (firestore && user?.uid && poolId) ? doc(firestore, 'users', user.uid, 'poolStats', poolId) : null, 
        [firestore, user?.uid, poolId]
    );
    const { data: poolStats, isLoading: isLoadingStats } = useDoc<any>(poolStatsRef);

    const todayDrawCount = useMemo(() => {
        if (!poolStats || poolStats.lastDrawDate !== todayStr) return 0;
        return poolStats.count || 0;
    }, [poolStats, todayStr]);

    const isLimitReachedForInitial = useMemo(() => {
        if (!cardPool?.dailyLimit || cardPool.dailyLimit <= 0) return false;
        if (isLoadingStats) return true;
        return todayDrawCount + initialDrawCount > cardPool.dailyLimit;
    }, [cardPool, todayDrawCount, initialDrawCount, isLoadingStats]);

    const isLimitReachedForSingle = useMemo(() => {
        if (!cardPool?.dailyLimit || cardPool.dailyLimit <= 0) return false;
        return todayDrawCount + 1 > cardPool.dailyLimit;
    }, [cardPool, todayDrawCount]);

    const bestShareHit = useMemo(() => {
        if (isTrialMode) return null;
        const poolList = sessionPrizes.length > 0 ? sessionPrizes : drawnPrizes;
        const candidates = poolList.filter((p: any) => {
            if (!p || p.type === 'points' || p.isPoints) return false;
            const tier = String(p.tierCode || '').toUpperCase();
            return (
                p.type === 'last-prize' ||
                tier === 'LAST' ||
                tier === 'SP' ||
                tier === 'A' ||
                p.rarity === 'legendary' ||
                p.rarity === 'rare'
            );
        });
        if (candidates.length === 0) return null;
        const score = (p: any) => {
            const tier = String(p.tierCode || '').toUpperCase();
            const tierBoost =
                p.type === 'last-prize' || tier === 'LAST'
                    ? 4_000_000
                    : tier === 'SP'
                    ? 3_000_000
                    : tier === 'A' || p.rarity === 'legendary'
                    ? 2_000_000
                    : 1_000_000;
            return tierBoost + Number(p.sellPrice || p.value || 0);
        };
        return [...candidates].sort((a, b) => score(b) - score(a))[0];
    }, [isTrialMode, sessionPrizes, drawnPrizes]);

    useEffect(() => {
        if (!isMounted || step === 'error' || step === 'init-loading') return;
        const tick = () => {
            if (!lockExpiresAtMsRef.current) {
                setLockCountdown(0);
                return;
            }
            const remaining = Math.max(0, Math.ceil((lockExpiresAtMsRef.current - Date.now()) / 1000));
            setLockCountdown(remaining);
            if (remaining === 0) {
                lockExpiresAtMsRef.current = null;
            }
        };
        tick();
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
    }, [isMounted, step]);

    const syncPoolFromServer = useCallback(async () => {
        if (!poolId) return;
        try {
            const res = await fetch(`/api/draw/pools?poolId=${encodeURIComponent(poolId)}`, {
                cache: 'no-store',
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.success || !json.pool) {
                if (stepRef.current === 'init-loading' || stepRef.current === 'waiting-to-start') {
                    setError(json?.error || '找不到指定的卡池。');
                    setStep('error');
                }
                return;
            }
            const poolData = json.pool as CardPool;

            // 解析鎖定時間（同時相容 Firestore Timestamp 與 Date）
            const getLockSecs = (val: any): number | null => {
                if (!val) return null;
                if (typeof val.seconds === 'number') return val.seconds;
                if (typeof val.toMillis === 'function') return Math.floor(val.toMillis() / 1000);
                const ms = new Date(val).getTime();
                return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
            };

            const lockSecs = getLockSecs(poolData.lockedAt);
            const hasActiveLock =
                poolData.hasProtection !== false &&
                Boolean(poolData.lockedBy) &&
                lockSecs !== null &&
                Math.floor(Date.now() / 1000 - lockSecs) < LOCK_DURATION;

            const isProtectedRevealStage =
                isDrawingRef.current ||
                stepRef.current === 'summoning' ||
                stepRef.current === 'ready-to-reveal' ||
                stepRef.current === 'revealing' ||
                stepRef.current === 'done';

            if (hasActiveLock && lockSecs !== null) {
                const rawDiff = Math.floor(Date.now() / 1000 - lockSecs);
                const remaining = Math.min(LOCK_DURATION, Math.max(1, LOCK_DURATION - Math.max(0, rawDiff)));

                // Auth 尚未載入完成時先不誤判他人鎖定，避免剛進場／重整把本人卡死在錯誤頁
                if (!isTrialParam && isUserLoading) {
                    setCardPool(poolData);
                    return;
                }

                // 檢查是否由其他玩家鎖定（非試抽模式一律阻擋；正在開獎／翻牌／結算中絕不洗掉畫面）
                if (!isTrialParam && (!user || poolData.lockedBy !== user.uid)) {
                    if (!isProtectedRevealStage) {
                        setError(`此卡池正處於 120 秒開獎保護中（由其他玩家鎖定中，剩餘 ${remaining} 秒），請稍後再試。`);
                        setStep('error');
                    }
                    return;
                }

                // 若為本人鎖定，與真實鎖定時間精準同步倒數
                if (user && poolData.lockedBy === user.uid) {
                    lockExpiresAtMsRef.current = Date.now() + remaining * 1000;
                    setLockCountdown(remaining);
                }
            } else if (!poolData.lockedBy || (user && poolData.lockedBy !== user.uid)) {
                lockExpiresAtMsRef.current = null;
                setLockCountdown(0);
            }

            setCardPool(poolData);
            setStep(prev => (prev === 'init-loading' ? 'waiting-to-start' : prev));
        } catch (e: any) {
            console.error(e);
            if (stepRef.current === 'init-loading' || stepRef.current === 'waiting-to-start') {
                setError(e?.message || '載入卡池資訊失敗');
                setStep('error');
            }
        }
    }, [poolId, user, isUserLoading, isTrialParam]);

    useEffect(() => {
        if (!poolId) {
            setError("缺少卡池編號，請從抽卡大廳重新進入。");
            setStep('error');
            return;
        }
        syncPoolFromServer();
        const timer = window.setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            if (stepRef.current === 'waiting-to-start' || stepRef.current === 'done') {
                syncPoolFromServer();
            }
        }, 12000);
        return () => window.clearInterval(timer);
    }, [poolId, syncPoolFromServer]);

    // 按需批次載入此卡池實際使用的卡片（與首頁／抽卡大廳共用記憶體快取，從大廳進來 0 Reads！）
    const currentPoolList = useMemo(() => (cardPool ? [cardPool] : null), [cardPool]);
    const allCardsMap = usePoolCardsMap(firestore, currentPoolList) as unknown as Map<string, Card>;

    // Dynamically enrich drawn prizes if allCardsMap loads or updates
    useEffect(() => {
        if (!allCardsMap || allCardsMap.size === 0) return;
        const enrichPrize = (p: DrawnPrize): DrawnPrize => {
            if (p.type === 'card' || p.type === 'last-prize') {
                const card = allCardsMap.get(p.id);
                if (card) {
                    const validCategory = (card.category && card.category !== '抽賞' && card.category !== 'all')
                        ? card.category
                        : ((p.category && p.category !== '抽賞' && p.category !== 'all') ? p.category : '一般');
                    return {
                        ...p,
                        name: card.name || p.name,
                        imageUrl: card.imageUrl || p.imageUrl,
                        backImageUrl: card.backImageUrl || p.backImageUrl,
                        category: validCategory,
                        rarity: p.rarity || card.rarity || 'common',
                        sellPrice: card.sellPrice ?? p.sellPrice ?? 0,
                        serialNumber: p.serialNumber || (card as any).serialNumber || '',
                    };
                }
            }
            return p;
        };
        setDrawnPrizes(prev => prev.map(enrichPrize));
        setSessionPrizes(prev => prev.map(enrichPrize));
    }, [allCardsMap]);

    const performTrialDraw = useCallback((count: number, chosenNumbers?: number[]) => {
        if (!cardPool) return;
        setIsTrialMode(true);
        let drawn: any[] = [];
        const numbersToDraw = (chosenNumbers && chosenNumbers.length > 0) ? chosenNumbers : (selectedNumbers.length > 0 ? selectedNumbers : undefined);
        const isKujiPool = !!(cardPool.enablePickNumber || (cardPool.kujiTickets && cardPool.kujiTickets.length > 0) || (numbersToDraw && numbersToDraw.length > 0));

        if (numbersToDraw && numbersToDraw.length > 0) {
            const kujiRes = drawKujiTickets(cardPool, numbersToDraw, numbersToDraw.length, allCardsMap);
            drawn = kujiRes.drawn;
        } else {
            const { drawn: normalDrawn } = drawFromPool(cardPool, count, allCardsMap, true);
            drawn = normalDrawn;
        }

        if (drawn.length === 0) {
            toast({ variant: 'destructive', title: '告示', description: '卡池目前已無獎項可供試手氣。' });
            return;
        }
        const orderedTrialDrawn = sortPrizesForSuspense(drawn);
        setDrawnPrizes(orderedTrialDrawn);
        setSessionPrizes(prev => [...prev, ...orderedTrialDrawn]);
        setRevealedIndex(0);
        setRevealPercent(0);
        setIsSqueezing(false);
        setShowCelebration('none');
        setLandingVFX('none');
        setSummoningNumbers(numbersToDraw && numbersToDraw.length > 0 ? numbersToDraw : []);
        setStep('summoning');
        setSelectedNumbers([]);
        setTargetPickCount(1);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.has('numbers') || url.searchParams.has('pick')) {
                url.searchParams.delete('numbers');
                url.searchParams.delete('pick');
                window.history.replaceState({}, '', url.toString());
            }
        }
        toast({
            title: numbersToDraw && numbersToDraw.length > 0
                ? `🎯 試抽自選號碼 (#${numbersToDraw.join(', #')})`
                : '🧪 免費試手氣模式啟動',
            description: '此為純模擬開獎體驗，完全未扣除點數，亦不會派發卡牌與扣減庫存！',
        });
    }, [cardPool, allCardsMap, toast, selectedNumbers]);

    // Auto-trigger pick number dialog if URL param has pick=true
    useEffect(() => {
        if (cardPool && searchParams.get('pick') === 'true' && step === 'waiting-to-start') {
            setIsPickNumberOpen(true);
        }
    }, [cardPool, searchParams, step]);

    const isDrawingRef = useRef(false);
    const nextPrizeTimersRef = useRef<number[]>([]);

    const clearNextPrizeTimers = useCallback(() => {
        nextPrizeTimersRef.current.forEach((id) => window.clearTimeout(id));
        nextPrizeTimersRef.current = [];
    }, []);

    useEffect(() => {
        return () => clearNextPrizeTimers();
    }, [clearNextPrizeTimers]);

    const performDraw = useCallback(async (
        count: number, 
        forceUseTicket?: boolean, 
        forceUseEventTicket?: boolean,
        chosenNumbers?: number[],
    ) => {
        if (isDrawingRef.current) return;
        const rawNumbers = (chosenNumbers && chosenNumbers.length > 0) ? chosenNumbers : (selectedNumbers.length > 0 ? selectedNumbers : undefined);
        const numbersToDraw = rawNumbers ? rawNumbers.filter(num => {
            if (!cardPool?.kujiTickets) return true;
            const t = cardPool.kujiTickets.find(ticket => ticket.number === num);
            return !t || !t.isDrawn;
        }) : undefined;
        if (rawNumbers && numbersToDraw && numbersToDraw.length === 0) {
            toast({ variant: 'destructive', title: '選取的號碼已被抽走', description: '您所選的號碼已被其他玩家抽出，請重新選號後再試。' });
            return;
        }
        const isEventExclusive = !!(cardPool?.isEventPool && cardPool?.exclusiveTicketOnly);
        const useEventTicketMode = forceUseEventTicket !== undefined 
            ? forceUseEventTicket 
            : (isUsingEventTicket || isEventExclusive);
        const useTicketMode = !useEventTicketMode && (forceUseTicket !== undefined ? forceUseTicket : isUsingTicket);

        if (!user) {
            toast({ variant: 'destructive', title: '請先登入', description: '正式開獎需要登入帳戶以扣除點數與發放卡牌。' });
            return;
        }
        if (!firestore || !cardPool) {
            toast({ variant: 'destructive', title: '錯誤', description: '系統尚未就緒，請重試。' });
            return;
        }
        const wasTrialMode = isTrialMode;
        if (!poolId) return;
        setIsSubmittingDraw(true);

        if (useTicketMode && user?.uid && firestore) {
            try {
                await syncLocalPromoClaimsToFirestore(firestore, user.uid);
            } catch (e) {
                console.warn('Sync promo claims failed:', e);
            }
        }

        isDrawingRef.current = true;
        setStep('loading');
        
        try {
            let usedServerApi = false;
            let result: any = null;

            // 1. 優先透過後端防作弊 API (/api/draw/execute) 進行伺服器端身分驗證、扣款與抽卡運算
            try {
                const idToken = await user.getIdToken();
                const committedHash = await fetchFairCommitment(idToken);
                const apiRes = await fetch('/api/draw/execute', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                    },
                    body: JSON.stringify({
                        poolId,
                        count,
                        useTicketMode,
                        useEventTicketMode,
                        numbersToDraw,
                        paymentCurrency: cardPool.currency === 'both' ? paymentCurrency : (cardPool.currency === 'p-point' ? 'p-point' : 'diamond'),
                        clientSeed: generateClientSeed(),
                        expectedServerHash: committedHash || undefined,
                    }),
                });
                const apiData = await apiRes.json().catch(() => null);

                if (apiRes.ok && apiData?.success) {
                    usedServerApi = true;
                    result = apiData;
                    const cbPts = Number(apiData.memberCashbackPPoints || 0) + Number(apiData.totalEarlyBirdPPoints || 0);
                    setCashbackPPoints(cbPts);
                    setSessionCashbackPPoints((prev) => (wasTrialMode ? cbPts : prev + cbPts));
                    if (!(await revealMatchesCommitment(committedHash, apiData.fairness))) {
                        toast({
                            variant: 'destructive',
                            title: '公平驗證警示',
                            description: '開獎公開的伺服器種子與開獎前的承諾雜湊不符，請截圖並聯繫客服。',
                        });
                    }
                } else if (apiData?.code === 'ADMIN_UNAVAILABLE' && apiData?.allowDevFallback) {
                    // 僅於本機開發環境且未設定 Firebase Admin 憑證時自動降級，正式環境絕不允許降級
                    console.info('[Dev] Firebase Admin 尚未配置本地憑證，暫時使用本地開發模式抽卡；部署至正式環境後將自動啟用 100% 後端防作弊運算。');
                } else {
                    throw new Error(apiData?.error || '抽卡驗證失敗，請稍後再試。');
                }
            } catch (apiErr: any) {
                // 若為伺服器端明確回傳的業務錯誤（如點數不足、保護鎖定、售罄、限抽），直接拋出不降級
                if (apiErr?.message && !String(apiErr.message).includes('Failed to fetch')) {
                    throw apiErr;
                }
                if (process.env.NODE_ENV === 'production') {
                    throw new Error('伺服器連線異常，請稍後再試。');
                }
            }

            if (!result) {
                result = await runTransaction(firestore, async (transaction) => {
                const userDocRef = doc(firestore, 'users', user.uid);
                const poolDocRef = doc(firestore, 'cardPools', poolId);
                const poolStatsRef = doc(firestore, 'users', user.uid, 'poolStats', poolId);                

                // 1. 讀取最新資料 (所有 transaction.get 必須在任何寫入之前執行)
                const userSnap = await transaction.get(userDocRef);
                const poolSnap = await transaction.get(poolDocRef);
                const poolStatsSnap = await transaction.get(poolStatsRef);

                if (!poolSnap.exists()) throw new Error('此卡池已下架或不存在。');

                const poolData = poolSnap.data() as CardPool;

                // 讀取卡池內所有關聯實體卡片主檔 (必須在任何寫入前完成讀取，同時作為原子鎖定 isSold 之依據)
                const txCardsMap = new Map<string, Card>(allCardsMap);
                const existingAllCardIds = new Set<string>();
                const referencedCardIds = new Set<string>();
                if (Array.isArray(poolData.cards)) {
                    poolData.cards.forEach((c: any) => {
                        if (c?.cardId) referencedCardIds.add(String(c.cardId));
                    });
                }
                if (Array.isArray(poolData.kujiTickets)) {
                    poolData.kujiTickets.forEach((t: any) => {
                        if (t?.cardId) referencedCardIds.add(String(t.cardId));
                    });
                }
                if (poolData.lastPrizeCardId) {
                    referencedCardIds.add(String(poolData.lastPrizeCardId));
                }

                if (referencedCardIds.size > 0) {
                    const fetchedCardSnaps = await Promise.all(
                        Array.from(referencedCardIds).map((cid) => transaction.get(doc(firestore, 'allCards', cid)))
                    );
                    fetchedCardSnaps.forEach((cSnap) => {
                        if (cSnap.exists()) {
                            existingAllCardIds.add(cSnap.id);
                            txCardsMap.set(cSnap.id, { id: cSnap.id, ...cSnap.data() } as Card);
                        }
                    });
                }

                let userData = userSnap.data();
                if (!userSnap.exists()) {
                    userData = {
                        id: user.uid,
                        username: user.displayName || '新玩家',
                        points: 1000,
                        bonusPoints: 0,
                        freeDrawTickets: 0,
                        eventPoolTickets: {},
                        role: 'user',
                        userLevel: '普通會員',
                        createdAt: serverTimestamp()
                    };
                    transaction.set(userDocRef, userData);
                }

                // 驗證 120 秒開獎保護鎖定
                if (poolData.hasProtection !== false && poolData.lockedAt && poolData.lockedBy && poolData.lockedBy !== user.uid) {
                    const lockSecs = typeof (poolData.lockedAt as any).seconds === 'number'
                        ? (poolData.lockedAt as any).seconds
                        : (typeof (poolData.lockedAt as any).toMillis === 'function'
                            ? Math.floor((poolData.lockedAt as any).toMillis() / 1000)
                            : Math.floor(new Date(poolData.lockedAt as any).getTime() / 1000));
                    const rawDiff = Math.floor(Date.now() / 1000 - lockSecs);
                    if (rawDiff < LOCK_DURATION) {
                        const remaining = Math.min(LOCK_DURATION, Math.max(1, LOCK_DURATION - Math.max(0, rawDiff)));
                        throw new Error(`開獎保護中：其他玩家正在開獎，請稍等 ${remaining} 秒。`);
                    }
                }

                // 驗證活動專屬限制：若為 exclusiveTicketOnly，禁止一般貨幣/免費券抽卡
                if (poolData.isEventPool && poolData.exclusiveTicketOnly && !useEventTicketMode) {
                    throw new Error(`此卡池為專屬活動卡池，僅限使用管理員派發之【${poolData.eventTicketName || '專屬活動抽卡券'}】！`);
                }

                const actualDrawCount = useTicketMode ? 1 : count;

                // 檢查卡池剩餘庫存包數，防止超抽
                if (poolData.remainingPacks !== undefined && poolData.remainingPacks !== null) {
                    if (poolData.remainingPacks <= 0) {
                        throw new Error('此卡池已全數售罄！');
                    }
                    if (poolData.remainingPacks < actualDrawCount) {
                        throw new Error(`卡池目前僅剩餘 ${poolData.remainingPacks} 包，無法抽取 ${actualDrawCount} 包！`);
                    }
                }

                const basePrice = poolData.price || cardPool.price || 0;
                const cost = (useEventTicketMode || useTicketMode) 
                    ? 0 
                    : (actualDrawCount === 1 
                        ? basePrice 
                        : actualDrawCount === 3 
                            ? (poolData.price3Draws || cardPool.price3Draws || basePrice * 3) 
                            : actualDrawCount === 10 
                                ? (poolData.price10Draws || cardPool.price10Draws || basePrice * 10) 
                                : basePrice * actualDrawCount);
                const effectivePayCurrency = cardPool.currency === 'both' ? paymentCurrency : (cardPool.currency === 'p-point' ? 'p-point' : 'diamond');
                const currencyField = effectivePayCurrency === 'p-point' ? 'bonusPoints' : 'points';
                const balance = (userData as any)[currencyField] || 0;
                const tickets = (userData as any).freeDrawTickets || 0;
                const localTickets = getLocalAvailableTicketsCount();

                const eventTicketsMap = (userData as any).eventPoolTickets || {};
                const currentEventTickets = typeof eventTicketsMap[poolId] === 'number' ? eventTicketsMap[poolId] : 0;

                if (useEventTicketMode) {
                    if (currentEventTickets < actualDrawCount) {
                        throw new Error(`【${poolData.eventTicketName || '活動專屬抽卡券'}】不足！您持有 ${currentEventTickets} 張，本次需消耗 ${actualDrawCount} 張。此券僅能由管理員依活動規則指名派發。`);
                    }
                } else if (useTicketMode) {
                    if (poolData.allowFreeDraw === false) throw new Error('此卡池目前未開放免費抽卡券兌換。');
                    if (tickets < 1 && localTickets < 1) throw new Error('您的活動免費抽卡券不足，請先至「會員中心 → 兌換碼」領取！');
                } else {
                    if (balance < cost) throw new Error('點數不足，無法抽卡。');
                }

                // 檢查活動專屬每人最大抽取限制
                if (poolData.isEventPool && poolData.eventMaxDrawsPerUser && poolData.eventMaxDrawsPerUser > 0) {
                    const poolStatsData = poolStatsSnap.exists() ? poolStatsSnap.data() : { count: 0, totalCount: 0 };
                    const userTotalDraws = (poolStatsData.totalCount || poolStatsData.count || 0);
                    if (userTotalDraws + actualDrawCount > poolData.eventMaxDrawsPerUser) {
                        throw new Error(`此活動卡池每位玩家最多僅限抽取 ${poolData.eventMaxDrawsPerUser} 次，您目前已累積抽取 ${userTotalDraws} 次。`);
                    }
                }

                // 2. 進行抽選 (傳入完整 txCardsMap 確保大獎圖案與資訊 100% 載入)
                const isKujiPool = !!(poolData.enablePickNumber || (poolData.kujiTickets && poolData.kujiTickets.length > 0));
                let drawn: any[] = [];
                let updatedCards: any[] = [];
                let updatedPointPrizes: any[] = [];
                let updatedTickets: any[] | undefined = undefined;

                if (isKujiPool || (numbersToDraw && numbersToDraw.length > 0)) {
                    if (poolData.kujiTickets && poolData.kujiTickets.length > 0 && numbersToDraw && numbersToDraw.length > 0) {
                        for (const num of numbersToDraw) {
                            const found = poolData.kujiTickets.find(t => t.number === num);
                            if (!found) throw new Error(`號碼 #${num} 不存在於此卡池中。`);
                            if (found.isDrawn) throw new Error(`號碼 #${num} 剛剛已被其他玩家抽走，請重新挑選其他號碼！`);
                        }
                    }
                    const kujiRes = drawKujiTickets(poolData, numbersToDraw, actualDrawCount, txCardsMap);
                    drawn = kujiRes.drawn;
                    updatedCards = kujiRes.updatedCards;
                    updatedPointPrizes = kujiRes.updatedPointPrizes;
                    updatedTickets = kujiRes.updatedTickets;
                } else {
                    const normalRes = drawFromPool(poolData, actualDrawCount, txCardsMap, false);
                    drawn = normalRes.drawn;
                    updatedCards = normalRes.updatedCards;
                    updatedPointPrizes = normalRes.updatedPointPrizes;
                }

                if (drawn.length === 0) throw new Error('卡池目前已無獎項可供抽取。');

                const packsConsumed = drawn.length;
                let claimLastPrize = false;

                // 檢查並派發最後賞 (Last One Prize)
                if (
                    poolData.remainingPacks !== undefined &&
                    poolData.remainingPacks !== null &&
                    poolData.remainingPacks - packsConsumed <= 0 &&
                    poolData.lastPrizeCardId &&
                    !(poolData as any).lastPrizeClaimed
                ) {
                    const lpId = String(poolData.lastPrizeCardId);
                    const lpDetails = txCardsMap.get(lpId);
                    drawn.push({
                        id: lpId,
                        name: lpDetails?.name || '最後賞限定大獎',
                        imageUrl: lpDetails?.imageUrl || '',
                        backImageUrl: lpDetails?.backImageUrl || '',
                        serialNumber: '',
                        imageHint: lpDetails?.name || '最後賞限定大獎',
                        category: (lpDetails?.category && lpDetails.category !== '抽賞' && lpDetails.category !== 'all') ? lpDetails.category : '一般',
                        rarity: 'legendary',
                        sellPrice: lpDetails?.sellPrice || 0,
                        type: 'last-prize',
                    });
                    claimLastPrize = true;
                }

                // 3. 處理獲獎結果並寫入收藏庫，同時將抽出的實體大獎卡片原子標記為 isSold: true 永久鎖定防重複調用
                const drawSource = useEventTicketMode ? 'event_ticket_draw' : (useTicketMode ? 'promo_ticket_draw' : 'draw');
                const soldCardIdsToLock = new Set<string>();

                for (const prize of drawn) {
                    const newUserCardRef = doc(collection(firestore, 'users', user.uid, 'userCards'));
                    const serialNumber = `${Math.floor(Math.random() * 9000) + 1000}`;
                    const isPointOrRandom = prize.type === 'points' || Boolean(prize.isPoints) || Boolean(prize.name?.includes('隨機球員'));
                    const rawId = String(prize.id || '');

                    const cardPayload: any = isPointOrRandom
                        ? {
                            cardId: rawId.startsWith('random-player-') ? rawId : `random-player-${rawId || 'points_50'}`,
                            name: prize.name || '隨機球員 普/特 卡',
                            userId: user.uid,
                            category: '抽賞',
                            rarity: prize.rarity || 'common',
                            isFoil: false,
                            isPoints: true,
                            points: Number(prize.points || 50),
                            source: drawSource,
                            poolId: poolId,
                            poolName: poolData.name || cardPool.name || '',
                            serialNumber: serialNumber,
                            createdAt: serverTimestamp()
                        }
                        : {
                            cardId: rawId,
                            name: prize.name || '典藏球員卡',
                            imageUrl: prize.imageUrl || '',
                            backImageUrl: prize.backImageUrl || '',
                            sellPrice: Number(prize.sellPrice || 0),
                            userId: user.uid,
                            category: (prize.category && !['抽賞', 'all', 'normal'].includes(prize.category)) ? prize.category : '一般',
                            rarity: prize.rarity || 'common',
                            isFoil: prize.rarity === 'legendary' || prize.type === 'last-prize',
                            isPoints: false,
                            source: drawSource,
                            poolId: poolId,
                            poolName: poolData.name || cardPool.name || '',
                            serialNumber: serialNumber,
                            ...(prize.tierCode ? { tierCode: prize.tierCode } : {}),
                            ...(prize.buybackPoints ? { buybackPoints: prize.buybackPoints } : {}),
                            createdAt: serverTimestamp()
                        };

                    if (prize.ticketNumber !== undefined && prize.ticketNumber !== null) {
                        cardPayload.ticketNumber = prize.ticketNumber;
                    }
                    transaction.set(newUserCardRef, cleanFirestoreData(cardPayload));
                    prize.serialNumber = serialNumber;
                    prize.userCardId = newUserCardRef.id;

                    if (!isPointOrRandom && rawId && existingAllCardIds.has(rawId)) {
                        soldCardIdsToLock.add(rawId);
                    }
                }

                // 原子鎖定已抽出的大獎卡片狀態，防止任何卡池/福袋/拼卡再次調用
                soldCardIdsToLock.forEach((soldCardId) => {
                    transaction.update(doc(firestore, 'allCards', soldCardId), {
                        isSold: true,
                        status: 'sold',
                        soldVia: 'draw',
                        soldFromPoolId: poolId,
                        soldBy: user.uid,
                        soldAt: serverTimestamp(),
                    });
                });

                // 4. 套用使用者資產更新 (扣除專屬券、免費券或花費)
                const updateFields: any = {};
                if (useEventTicketMode) {
                    const nextTickets = Math.max(0, currentEventTickets - actualDrawCount);
                    updateFields[`eventPoolTickets.${poolId}`] = nextTickets;
                } else if (useTicketMode) {
                    updateFields.freeDrawTickets = Math.max(0, tickets - 1);
                } else if (effectivePayCurrency === 'p-point') {
                    updateFields.bonusPoints = increment(-cost);
                } else {
                    updateFields.points = increment(-cost);
                }
                transaction.update(userDocRef, cleanFirestoreData(updateFields));

                // 5. 更新卡池資料 (全面清理 undefined 屬性，杜絕 Transaction.update 錯誤)
                const nextRemainingPacks = Math.max(0, Number(poolData.remainingPacks ?? 0) - packsConsumed);
                const poolUpdates: any = {
                    remainingPacks: increment(-packsConsumed),
                    cards: updatedCards
                };
                if (poolData.hasProtection !== false) {
                    if (nextRemainingPacks > 0) {
                        // 啟動／刷新 120 秒開獎保護鎖定，防止其他玩家同時搶抽
                        poolUpdates.lockedBy = user.uid;
                        poolUpdates.lockedAt = serverTimestamp();
                    } else {
                        // 卡池已抽完，立即解除保護鎖
                        poolUpdates.lockedBy = null;
                        poolUpdates.lockedAt = null;
                    }
                }
                if (updatedPointPrizes && updatedPointPrizes.length > 0) {
                    poolUpdates.pointPrizes = updatedPointPrizes;
                }
                if (updatedTickets && updatedTickets.length > 0) {
                    poolUpdates.kujiTickets = updatedTickets;
                }
                if (claimLastPrize) {
                    poolUpdates.lastPrizeClaimed = true;
                }
                const spDrawnInClientTx = drawn.some((p: any) => p.tierCode === 'SP');
                if (spDrawnInClientTx) {
                    poolUpdates.spRevealed = true;
                }
                transaction.update(poolDocRef, cleanFirestoreData(poolUpdates));

                // 若為明池盲開＋隱藏 SP 模式，寫入公開開獎紀錄（防作弊證明）
                if (poolData.isHybridBlindSpMode) {
                    const totalPacksNum = Number(poolData.totalPacks || 100);
                    const prevRemainingNum = Number(poolData.remainingPacks ?? totalPacksNum);
                    const rawDisplayName = String(userData?.displayName || userData?.username || userData?.email || user.uid);
                    const maskedUsername = rawDisplayName.length <= 2
                        ? `${rawDisplayName[0] || 'u'}***`
                        : `${rawDisplayName.slice(0, 2)}***${rawDisplayName.slice(-1)}`;
                    drawn.forEach((p: any, idx: number) => {
                        const pullNumber = p.type === 'last-prize'
                            ? totalPacksNum
                            : Math.max(1, totalPacksNum - prevRemainingNum + idx + 1);
                        const publicLogRef = doc(collection(firestore, 'cardPools', poolId, 'drawLogs'));
                        transaction.set(publicLogRef, cleanFirestoreData({
                            poolId,
                            pullNumber,
                            userId: user.uid,
                            maskedUsername,
                            tierCode: p.type === 'last-prize' ? 'LAST' : (p.tierCode || (p.rarity === 'legendary' ? 'A' : p.rarity === 'rare' ? 'B' : 'D')),
                            prizeId: String(p.id || ''),
                            prizeName: p.name || '典藏卡包獎項',
                            userCardId: p.userCardId || null,
                            isOpened: true,
                            redeemedAsPoints: false,
                            createdAt: serverTimestamp(),
                        }));
                    });
                }

                // 6. 紀錄交易日誌與 Provably Fair 開獎參數
                const pfRound = await createProvablyFairRound({
                    clientSeed: `${user.uid.substring(0, 8)}_${Date.now()}`,
                    outcomeType: 'draw',
                    poolSize: cardPool.totalPacks || 80
                });

                const notablePrize = drawn.find((p: any) => (p.type === 'card' || p.type === 'last-prize') && (p.rarity === 'legendary' || p.rarity === 'rare')) || drawn[0];
                const primaryCardName = notablePrize?.name || (notablePrize as any)?.cardName || '卡牌';
                const prizeSummaryText = drawn.length === 1
                    ? `獲得【${primaryCardName}】`
                    : `獲得【${primaryCardName}】等共 ${drawn.length} 張卡牌`;

                const transactionRef = doc(collection(firestore, 'transactions'));
                transaction.set(transactionRef, cleanFirestoreData({
                    userId: user.uid,
                    transactionType: 'Draw',
                    currency: useEventTicketMode ? 'event_ticket' : (useTicketMode ? 'free_ticket' : effectivePayCurrency),
                    amount: (useEventTicketMode || useTicketMode) ? 0 : -cost,
                    details: useEventTicketMode
                        ? `在活動卡池 [${cardPool.name}] 使用專屬抽卡券【${cardPool.eventTicketName || '活動券'}】 (${actualDrawCount} 抽) - ${prizeSummaryText}`
                        : (useTicketMode
                            ? `在卡池 [${cardPool.name}] 使用活動免費抽卡券 (1抽) - ${prizeSummaryText}`
                            : `在卡池 [${cardPool.name}] 進行 ${count} 連抽 - ${prizeSummaryText}`),
                    transactionDate: serverTimestamp(),
                    section: 'draw',
                    provablyFair: {
                        serverSeed: pfRound.serverSeed,
                        serverHash: pfRound.serverHash,
                        clientSeed: pfRound.clientSeed,
                        nonce: pfRound.nonce,
                        outcomeType: 'pack',
                        cardName: primaryCardName,
                        poolSize: cardPool.totalPacks || 80,
                        timestamp: Date.now()
                    }
                }));

                // 紀錄抽卡日誌
                const logRef = doc(collection(firestore, 'drawnCardLogs'));
                transaction.set(logRef, cleanFirestoreData({
                    userId: user.uid,
                    poolId: poolId,
                    agentId: cardPool.agentId || null,
                    drawnAt: serverTimestamp(),
                    cost: cost,
                    count: actualDrawCount,
                    isTicket: useTicketMode || useEventTicketMode,
                    isEventTicket: useEventTicketMode,
                    eventTicketName: useEventTicketMode ? (cardPool.eventTicketName || '活動專屬抽卡券') : null
                }));
                
                // 7. 更新統計
                const todayStr = getTaiwanDateString();
                const poolStatsData = poolStatsSnap.exists() ? poolStatsSnap.data() : { count: 0, totalCount: 0, lastDrawDate: '' };
                const newCount = (poolStatsData.lastDrawDate === todayStr ? (poolStatsData.count || 0) : 0) + packsConsumed;
                const newTotalCount = (poolStatsData.totalCount || poolStatsData.count || 0) + packsConsumed;
                transaction.set(poolStatsRef, cleanFirestoreData({
                  count: newCount,
                  totalCount: newTotalCount,
                  lastDrawDate: todayStr
                }), { merge: true });

                return {
                    drawn,
                    packsConsumed,
                    claimLastPrize,
                    updatedCards,
                    updatedPointPrizes,
                    updatedTickets,
                    winnerName: (userData as any)?.username || user.displayName || '神秘藏家'
                };
            });
            }

            if (result && result.drawn) {
                // 若是從試抽模式切換為正式抽卡，立即關閉試抽旗標並清空假試抽戰利品，避免真假獎混放
                if (wasTrialMode) {
                    setIsTrialMode(false);
                }
                // 多抽自動以「由小獎到大獎」壓軸排序，將金包 / SP 黑包 / 最後賞留作最終壓軸
                const orderedDrawn = sortPrizesForSuspense(result.drawn);
                setDrawnPrizes(orderedDrawn);
                setSessionPrizes(prev => (wasTrialMode ? orderedDrawn : [...prev, ...orderedDrawn]));
                setRevealedIndex(0);
                setRevealPercent(0);
                setIsSqueezing(false);
                setShowCelebration('none');
                setLandingVFX('none');
                setSummoningNumbers(numbersToDraw && numbersToDraw.length > 0 ? numbersToDraw : []);
                setStep('summoning');
                setSelectedNumbers([]);
                setTargetPickCount(1);

                // 立即更新本地 cardPool 狀態，確保已抽出的號碼立即在前端標記為 isDrawn: true，杜絕下一抽重複選取
                const nextLocalRemaining = Math.max(0, (cardPool.remainingPacks || 0) - result.packsConsumed);
                if (cardPool.hasProtection !== false && nextLocalRemaining > 0) {
                    lockExpiresAtMsRef.current = Date.now() + LOCK_DURATION * 1000;
                    setLockCountdown(LOCK_DURATION);
                } else {
                    lockExpiresAtMsRef.current = null;
                    setLockCountdown(0);
                }
                setCardPool(prev => prev ? {
                    ...prev,
                    remainingPacks: Math.max(0, (prev.remainingPacks || 0) - result.packsConsumed),
                    cards: result.updatedCards || prev.cards,
                    pointPrizes: (result.updatedPointPrizes && result.updatedPointPrizes.length > 0) ? result.updatedPointPrizes : prev.pointPrizes,
                    kujiTickets: (result.updatedTickets && result.updatedTickets.length > 0) ? result.updatedTickets : prev.kujiTickets,
                    ...(result.claimLastPrize ? { lastPrizeClaimed: true } : {}),
                } as CardPool : prev);
                if (usedServerApi) {
                    syncPoolFromServer();
                }

                // 若抽中稀有賞或傳奇賞大獎，非同步發布中獎榮譽榜公告（後端模式已於伺服器發布，不重複寫入）
                const bigHits = (!usedServerApi && !cardPool.isBlindBoxMode)
                    ? result.drawn.filter(
                        (p: any) => (p.type === 'card' || p.type === 'last-prize') && (p.rarity === 'legendary' || p.rarity === 'rare')
                    )
                    : [];
                if (bigHits.length > 0) {
                    Promise.allSettled(
                        bigHits.map((hit: any) =>
                            setDoc(doc(collection(firestore, 'announcements')), cleanFirestoreData({
                                username: result.winnerName,
                                action: hit.type === 'last-prize' ? '抱走了最後賞' : '抽中了',
                                prize: hit.name || '精選頂級球員卡',
                                prizeImageUrl: hit.imageUrl || '',
                                rarity: hit.rarity || 'legendary',
                                section: 'draw',
                                poolName: cardPool.name || '',
                                timestamp: serverTimestamp(),
                            }))
                        )
                    ).catch(() => {});
                }

                if (typeof window !== 'undefined') {
                    const url = new URL(window.location.href);
                    if (url.searchParams.has('numbers') || url.searchParams.has('pick')) {
                        url.searchParams.delete('numbers');
                        url.searchParams.delete('pick');
                        window.history.replaceState({}, '', url.toString());
                    }
                }
            }

        } catch (error: any) {
            console.error("抽卡失敗:", error);
            setError(error.message);
            setStep('error');
            
            if (error.message.includes('permission')) {
                toast({ 
                    variant: 'destructive', 
                    title: '連線被阻擋', 
                    description: 'Firestore 規則可能已恢復限制，請確認 Rules 設定。' 
                });
            }
        } finally {
            isDrawingRef.current = false;
            setIsSubmittingDraw(false);
        }
    }, [poolId, firestore, user, cardPool, isTrialMode, isUsingTicket, isUsingEventTicket, toast, allCardsMap, selectedNumbers, paymentCurrency]);

    const handleSqueezeStart = (e: React.PointerEvent) => {
        if (step !== 'ready-to-reveal' || isChanging) return;
        window.getSelection()?.removeAllRanges();
        const rect = squeezeRef.current?.getBoundingClientRect();
        const corner = rect ? detectPeelCorner(e.clientX, e.clientY, rect) : 'bottom';
        setPeelCorner(corner);
        startGestureRef.current = {
            x: e.clientX,
            y: e.clientY,
            time: Date.now(),
            width: rect?.width || 230,
            height: rect?.height || 368,
            corner,
            locked: false,
        } as any;
        pendingRevealPctRef.current = 0;
        lastCommittedRevealPctRef.current = 0;
        setIsSqueezing(true);
        try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
            // ignore pointer capture failure on synthetic events
        }
    };

    const handleSqueezeMove = (e: React.PointerEvent) => {
        if (!isSqueezing) return;
        const g = startGestureRef.current as typeof startGestureRef.current & { locked?: boolean };
        const dx = e.clientX - g.x;
        const dy = e.clientY - g.y;
        const dist = Math.hypot(dx, dy);

        // 依據實際滑動向量動態決定全方位 8 向翻開方向
        if (!g.locked && dist >= 10) {
            const dir = detectPeelDirectionFromSwipe(dx, dy);
            g.corner = dir;
            g.locked = true;
            setPeelCorner(dir);
        }

        const nextPct = computeCornerPeelPercent(g.corner, dx, dy, g.width, g.height);
        pendingRevealPctRef.current = nextPct;
        if (nextPct >= 92) {
            if (squeezeRafRef.current !== null) {
                cancelAnimationFrame(squeezeRafRef.current);
                squeezeRafRef.current = null;
            }
            lastCommittedRevealPctRef.current = 100;
            setIsSqueezing(false);
            completeReveal();
            return;
        }
        // 以 requestAnimationFrame 合併手勢更新並略過微小位移，避免舊手機每幀重繪整頁
        if (squeezeRafRef.current === null) {
            squeezeRafRef.current = requestAnimationFrame(() => {
                squeezeRafRef.current = null;
                const quantized = Math.round(pendingRevealPctRef.current);
                if (Math.abs(quantized - lastCommittedRevealPctRef.current) >= 2 || quantized === 0) {
                    lastCommittedRevealPctRef.current = quantized;
                    setRevealPercent(quantized);
                }
            });
        }
    };

    const handleSqueezeEnd = (e: React.PointerEvent) => {
        if (!isSqueezing) return;
        if (squeezeRafRef.current !== null) {
            cancelAnimationFrame(squeezeRafRef.current);
            squeezeRafRef.current = null;
        }
        setIsSqueezing(false);
        const g = startGestureRef.current;
        const elapsed = Date.now() - g.time;
        const moveDist = Math.hypot(e.clientX - g.x, e.clientY - g.y);
        const rect = squeezeRef.current?.getBoundingClientRect();

        // 輕觸卡片任意處（或四個折角）即可立即掀開，不限於角落熱區
        if (elapsed < 300 && moveDist < 12) {
            setPeelCorner(g.corner);
            completeReveal();
            return;
        }

        if (Math.max(revealPercent, pendingRevealPctRef.current) >= 40) {
            completeReveal();
        } else {
            pendingRevealPctRef.current = 0;
            lastCommittedRevealPctRef.current = 0;
            setRevealPercent(0);
        }
    };

    const completeReveal = () => {
        lastRevealAtRef.current = Date.now();
        cancelSqueezeRaf();
        clearNextPrizeTimers();
        pendingRevealPctRef.current = 100;
        lastCommittedRevealPctRef.current = 100;
        setIsChanging(false);
        setIsSqueezing(false);
        setRevealPercent(100);
        setStep('revealing');
        const p = drawnPrizes[revealedIndex];
        if (p) {
            if (p.rarity === 'legendary' || p.type === 'last-prize') {
                setShowCelebration('legendary');
            } else {
                const celeb = rarityVisuals[p.rarity]?.celebration;
                if (celeb && celeb !== 'none') {
                    setShowCelebration(celeb);
                }
            }
        }
    };

    const nextPrize = () => {
        if (isChanging) return;
        cancelSqueezeRaf();
        clearNextPrizeTimers();
        window.getSelection()?.removeAllRanges();
        
        pendingRevealPctRef.current = 0;
        lastCommittedRevealPctRef.current = 0;
        setIsChanging(true);
        setRevealPercent(0);
        setIsSqueezing(false);
        setShowCelebration('none');
        
        const outerId = window.setTimeout(() => {
            setRevealedIndex(prev => Math.min(prev + 1, Math.max(0, drawnPrizes.length - 1)));
            setStep('ready-to-reveal');
            
            const innerId = window.setTimeout(() => {
                setIsChanging(false);
            }, 200);
            nextPrizeTimersRef.current.push(innerId);
        }, 400);
        nextPrizeTimersRef.current.push(outerId);
    };

    const skipAllToDone = () => {
        cancelSqueezeRaf();
        clearNextPrizeTimers();
        window.getSelection()?.removeAllRanges();
        pendingRevealPctRef.current = 100;
        lastCommittedRevealPctRef.current = 100;
        setIsChanging(false);
        setIsSqueezing(false);
        setRevealPercent(100);
        setShowCelebration('none');
        setRevealedIndex(Math.max(0, drawnPrizes.length - 1));
        setStep('done');
    };

    const activeBackgroundUrl = '/draw_background.jpg';

    if (step === 'init-loading' || !isMounted) {
        return (
            <div 
                className="flex h-screen items-center justify-center bg-background relative overflow-hidden"
                style={{ backgroundImage: `url("${activeBackgroundUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }}
            >
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[5]" />
                <div className="relative z-10">
                    <Loader2 className="animate-spin text-primary w-12 h-12" />
                </div>
            </div>
        );
    }

    if (step === 'waiting-to-start' && cardPool) {
        const levelNames = userLevels.map(l => l.level);
        const currentUserLevel = String(userProfile?.userLevel || (userProfile as any)?.level || '新手收藏家').trim();
        const rawLevelIdx = levelNames.indexOf(currentUserLevel);
        // 舊會員等級若未對應清單（如「普通會員」），安全降級為 0 級（新手收藏家），且無等級限制卡池在讀取會員資料時不誤擋
        const userLevelIdx = user ? (rawLevelIdx >= 0 ? rawLevelIdx : 0) : -1;
        const rawMinIdx = cardPool.minLevel ? levelNames.indexOf(cardPool.minLevel) : 0;
        const minLevelIdx = rawMinIdx >= 0 ? rawMinIdx : 0;
        const isLevelMet = (cardPool as any).isVipOnly
            ? (!isLoadingUserProfile && Boolean(user) && currentUserLevel === String(cardPool.minLevel || '進階收藏家').trim())
            : minLevelIdx === 0
            ? Boolean(user) || isTrialMode
            : !isLoadingUserProfile && userLevelIdx >= minLevelIdx;
        
        return (
            <div 
                className="flex flex-col justify-center items-center min-h-[100dvh] w-full p-2 sm:p-4 relative overflow-y-auto select-none" 
                style={{ backgroundImage: `url("${activeBackgroundUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }}
            >
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[5]" />
                <div className="relative z-10 w-full min-h-full flex flex-col justify-center items-center my-auto py-2">
                    {cardPool.currency === 'both' && (
                        <div className="mb-3 inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-[#0a0f1c]/90 p-1 shadow-lg backdrop-blur-md">
                            <button
                                type="button"
                                onClick={() => setPaymentCurrency('diamond')}
                                className={cn(
                                    "rounded-full px-3.5 py-1.5 text-xs font-black transition cursor-pointer tabular-nums",
                                    paymentCurrency === 'diamond'
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                        : "text-slate-300 hover:text-white"
                                )}
                            >
                                💎 鑽石支付（{(userProfile?.points || 0).toLocaleString()}）
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaymentCurrency('p-point')}
                                className={cn(
                                    "rounded-full px-3.5 py-1.5 text-xs font-black transition cursor-pointer tabular-nums",
                                    paymentCurrency === 'p-point'
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                        : "text-slate-300 hover:text-white"
                                )}
                            >
                                P+ 紅利 1:1（{(userProfile?.bonusPoints || 0).toLocaleString()}）
                            </button>
                        </div>
                    )}
                    <PackPreview 
                        cardPool={{
                            ...cardPool,
                            currency: cardPool.currency === 'both' ? paymentCurrency : cardPool.currency,
                        }}
                        initialDrawCount={selectedNumbers.length > 0 ? selectedNumbers.length : initialDrawCount}
                        selectedNumbers={selectedNumbers}
                        isLevelMet={isLevelMet}
                        isLimitReachedForInitial={isLimitReachedForInitial}
                        isLoadingStats={isLoadingStats}
                        isUsingTicket={isUsingTicket}
                        isUsingEventTicket={isUsingEventTicket || !!(cardPool.isEventPool && cardPool.exclusiveTicketOnly)}
                        eventPoolTickets={poolId && userProfile?.eventPoolTickets ? (userProfile.eventPoolTickets[poolId] || 0) : 0}
                        freeDrawTickets={getEffectiveTicketCount(userProfile)}
                        performDraw={(count, forceTicket, forceEventTicket, numbers) => performDraw(count, forceTicket, forceEventTicket, numbers || selectedNumbers)}
                        performTrialDraw={(count, numbers) => performTrialDraw(count, numbers || selectedNumbers)}
                        onOpenPickNumber={
                            (cardPool.enablePickNumber || (cardPool.kujiTickets && cardPool.kujiTickets.length > 0))
                                ? () => setIsPickNumberOpen(true)
                                : undefined
                        }
                    />
                </div>

                {/* 🎯 一番賞自選號碼彈窗（確保在開獎確認頁面點擊開獎/選號時立即響應彈出） */}
                <KujiNumberPickerDialog
                    isOpen={isPickNumberOpen}
                    onClose={() => setIsPickNumberOpen(false)}
                    cardPool={
                    cardPool
                        ? {
                              ...cardPool,
                              currency: cardPool.currency === 'both' ? paymentCurrency : cardPool.currency,
                          }
                        : cardPool
                }
                    isTrialMode={isTrialMode}
                    useTicketMode={isUsingTicket}
                    useEventTicketMode={isUsingEventTicket || Boolean(cardPool?.isEventPool && cardPool?.exclusiveTicketOnly)}
                    availableEventTickets={poolId && userProfile?.eventPoolTickets ? (userProfile.eventPoolTickets[poolId] || 0) : 0}
                    initialSelectedNumbers={selectedNumbers}
                    targetPickCount={targetPickCount}
                    userBalance={
                        userProfile 
                            ? ((cardPool?.currency === 'p-point' || (cardPool?.currency === 'both' && paymentCurrency === 'p-point')) ? (userProfile.bonusPoints || 0) : (userProfile.points || 0))
                            : 0
                    }
                    isDrawing={isSubmittingDraw}
                    onSelectNumbersOnly={(chosenNumbers) => {
                        setSelectedNumbers(chosenNumbers);
                        setIsPickNumberOpen(false);
                        toast({
                            title: '🎯 已鎖定自選號碼',
                            description: `已選取番號：#${chosenNumbers.join(', #')}，點擊下方「啟動開獎」即可開始抽卡！`,
                        });
                    }}
                    onConfirmDraw={(chosenNumbers, asTrial) => {
                        setSelectedNumbers(chosenNumbers);
                        setIsPickNumberOpen(false);
                        if (asTrial || isTrialMode) {
                            performTrialDraw(chosenNumbers.length, chosenNumbers);
                        } else {
                            performDraw(chosenNumbers.length, isUsingTicket, isUsingEventTicket || Boolean(cardPool?.isEventPool && cardPool?.exclusiveTicketOnly), chosenNumbers);
                        }
                    }}
                />
            </div>
        );
    }

    if (step === 'loading' || step === 'error') {
        return (
            <div 
                className="flex flex-col h-[100dvh] items-center justify-center p-6 text-white select-none relative overflow-hidden"
                style={{ backgroundImage: `url("${activeBackgroundUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }}
            >
                <div className="absolute inset-0 bg-[#0a0f1c]/78 backdrop-blur-md z-[5]" />
                {/* 氛圍香檳金微光 */}
                <motion.div
                    aria-hidden="true"
                    className="absolute z-[6] w-72 h-72 rounded-full bg-amber-400/15 blur-[90px] pointer-events-none"
                    animate={{ scale: [0.92, 1.08, 0.92], opacity: [0.45, 0.8, 0.45] }}
                    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                />

                {step === 'loading' ? (
                    <div className="relative z-10 flex flex-col items-center justify-center text-center">
                        {/* 立體懸浮卡包 ＋ 雙層香檳金軌道環 */}
                        <div className="relative w-44 h-44 flex items-center justify-center mb-6" style={{ perspective: 900 }}>
                            {/* 外圈細光環（順時針旋轉） */}
                            <motion.div
                                aria-hidden="true"
                                className="absolute inset-1 rounded-full border border-amber-300/20"
                                animate={{ rotate: 360 }}
                                transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                            >
                                <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#FDE68A] shadow-[0_0_12px_rgba(253,230,138,0.95)]" />
                            </motion.div>

                            {/* 內圈虛線金環（逆時針旋轉） */}
                            <motion.div
                                aria-hidden="true"
                                className="absolute inset-5 rounded-full border border-dashed border-amber-300/35"
                                animate={{ rotate: -360 }}
                                transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
                            />

                            {/* 四角閃耀星芒點綴 */}
                            {[
                                { pos: 'top-4 right-5', delay: 0 },
                                { pos: 'bottom-6 left-4', delay: 0.6 },
                                { pos: 'top-10 left-3', delay: 1.1 },
                                { pos: 'bottom-8 right-6', delay: 1.5 },
                            ].map((s, idx) => (
                                <motion.span
                                    key={idx}
                                    aria-hidden="true"
                                    className={cn('absolute w-1.5 h-1.5 rotate-45 bg-[#FDE68A] rounded-[1px]', s.pos)}
                                    animate={{ scale: [0.4, 1.25, 0.4], opacity: [0.25, 0.95, 0.25] }}
                                    transition={{ duration: 1.8, repeat: Infinity, delay: s.delay, ease: 'easeInOut' }}
                                />
                            ))}

                            {/* 懸浮曜石香檳金卡包本體 */}
                            <motion.div
                                className="relative w-[84px] h-[122px] rounded-xl bg-gradient-to-b from-[#171d2e] via-[#0d1220] to-[#080c16] border border-amber-300/60 shadow-[0_18px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(253,230,138,0.18)] overflow-hidden flex flex-col items-center justify-between py-2.5"
                                animate={{
                                    y: [0, -7, 0],
                                    rotateY: [-10, 10, -10],
                                }}
                                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                            >
                                {/* 頂部封口壓紋 */}
                                <div className="w-full px-2 flex flex-col gap-[2px] opacity-60">
                                    <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" />
                                    <div className="h-[1px] w-full bg-white/15" />
                                </div>

                                {/* 中央 P+ 品牌 Logo */}
                                <div className="relative flex items-center justify-center">
                                    <PPlusIcon className="w-11 h-11 text-[#FDE68A] drop-shadow-[0_0_14px_rgba(253,230,138,0.45)]" />
                                </div>

                                {/* 底部封口壓紋 */}
                                <div className="w-full px-2 flex flex-col gap-[2px] opacity-60">
                                    <div className="h-[1px] w-full bg-white/15" />
                                    <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" />
                                </div>

                                {/* 斜向香檳金流光掃描 */}
                                <motion.div
                                    aria-hidden="true"
                                    className="absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-[#FDE68A]/35 to-transparent skew-x-[-20deg] pointer-events-none"
                                    animate={{ x: ['-40%', '340%'] }}
                                    transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.4 }}
                                />
                            </motion.div>
                        </div>

                        {/* 文字與極細流光進度條 */}
                        <p className="text-base sm:text-lg font-black text-white tracking-wide">
                            正在為您準備專屬卡包...
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                            核對即時庫存與機率封包中
                        </p>

                        {/* 流動香檳金光條 */}
                        <div className="mt-5 w-48 h-1 rounded-full bg-white/[0.08] overflow-hidden relative">
                            <motion.div
                                className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#FDE68A] to-amber-400"
                                animate={{ x: ['-100%', '220%'] }}
                                transition={{ duration: 1.35, repeat: Infinity, ease: 'easeInOut' }}
                            />
                        </div>
                    </div>
                ) : (
                    <div className="relative z-10 w-full max-w-sm rounded-2xl bg-[#0a0f1c]/95 border border-white/[0.1] border-t-2 border-t-amber-300/60 p-6 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)] space-y-4">
                        <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-400/35 flex items-center justify-center mx-auto">
                            <AlertCircle className="w-6 h-6 text-rose-400" />
                        </div>
                        <p className="text-sm font-bold text-slate-200 leading-relaxed">{error}</p>
                        <Button className="w-full h-11 rounded-xl font-black bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] hover:brightness-105" asChild>
                            <Link href={poolId ? `/draw?mode=god-pack&poolId=${poolId}` : '/draw?mode=god-pack'}>返回原卡池</Link>
                        </Button>
                    </div>
                )}
            </div>
        );
    }

    if (step === 'summoning' && drawnPrizes.length > 0) {
        const tierOrder: Record<string, number> = { LAST: 6, SP: 5, A: 4, B: 3, C: 2, D: 1 };
        const useGodPackAnim = Boolean(cardPool?.isHybridBlindSpMode || cardPool?.isBlindBoxMode);
        const topHybridTier = useGodPackAnim
            ? drawnPrizes.reduce((best: any, cur: any) => {
                  const t = cur?.tierCode || (cur?.type === 'last-prize' ? 'LAST' : cur?.rarity === 'legendary' ? 'A' : cur?.rarity === 'rare' ? 'B' : 'D');
                  return !best || (tierOrder[t] || 0) > (tierOrder[best] || 0) ? t : best;
              }, undefined)
            : undefined;
        const packBreakdown = drawnPrizes.map((p: any) => ({
            tier: useGodPackAnim
                ? (p?.tierCode || (p?.type === 'last-prize' ? 'LAST' : p?.rarity === 'legendary' ? 'A' : p?.rarity === 'rare' ? 'B' : 'D'))
                : undefined,
            rarity: p?.rarity || 'common',
        }));
        return (
            <CloveSummoningAnimation
                highestRarity={topRarityCelebration}
                drawCount={drawnPrizes.length}
                poolName={cardPool?.name || '頂級卡包'}
                backgroundUrl={activeBackgroundUrl}
                selectedNumbers={summoningNumbers.length > 0 ? summoningNumbers : undefined}
                hybridTier={topHybridTier}
                packBreakdown={packBreakdown}
                onAnimationComplete={() => {
                    setStep('ready-to-reveal');
                }}
            />
        );
    }

    const visual = currentPrize ? (rarityVisuals[currentPrize.rarity] || rarityVisuals.common) : rarityVisuals.common;

    const canDraw3 = !isLoadingStats && (!cardPool?.dailyLimit || cardPool.dailyLimit === 0 || (todayDrawCount + 3 <= cardPool.dailyLimit));
    const canDraw10 = !isLoadingStats && (!cardPool?.dailyLimit || cardPool.dailyLimit === 0 || (todayDrawCount + 10 <= cardPool.dailyLimit));

    return (
        <motion.div 
            animate={isLegendaryRevealed ? {
                x: [0, -9, 9, -7, 7, -5, 5, -2, 2, 0],
                y: [0, 7, -7, 5, -5, 3, -3, 1, -1, 0],
            } : { x: 0, y: 0 }}
            transition={{ duration: 0.65, ease: "easeOut" }}
            className="flex flex-col justify-between items-center min-h-[100dvh] w-full p-2 sm:p-4 pb-[max(1rem,env(safe-area-inset-bottom))] relative overflow-x-hidden overflow-y-auto select-none" 
            style={{ backgroundImage: `url("${activeBackgroundUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }}
        >
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[5]" />
            <CelebrationVFX type={landingVFX !== 'none' ? landingVFX : showCelebration} />
            
            {/* Top Navigation Bar */}
            <div className="w-full max-w-3xl mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2 z-[25] shrink-0 px-1 pt-1">
                <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => router.push(poolId ? `/draw?mode=god-pack&poolId=${encodeURIComponent(poolId)}` : '/draw?mode=god-pack')} 
                    className="justify-self-start font-bold text-white/65 hover:text-white hover:bg-white/10 text-xs h-8 px-2.5 rounded-xl transition-colors"
                >
                    <ArrowLeft className="mr-1 h-3.5 w-3.5" /> 返回
                </Button>

                <div className="justify-self-center flex items-center justify-center">
                    {!isTrialMode && cardPool?.hasProtection !== false && (step !== 'done' || lockCountdown > 0) && (
                        <div className={cn(
                            "flex items-center gap-1.5 px-3 py-1 rounded-full backdrop-blur-md border shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors whitespace-nowrap",
                            lockCountdown === 0
                                ? "bg-[#0a0f1c]/90 border-white/[0.12] text-slate-400"
                                : lockCountdown <= 30
                                ? "bg-rose-950/75 border-rose-400/50 text-rose-200"
                                : "bg-[#0a0f1c]/85 border-amber-300/35 text-amber-200"
                        )}>
                            <span className={cn(
                                "w-1.5 h-1.5 rounded-full shrink-0",
                                lockCountdown === 0
                                    ? "bg-slate-500"
                                    : lockCountdown <= 30
                                    ? "bg-rose-400 animate-pulse"
                                    : "bg-emerald-400 animate-pulse"
                            )} />
                            <ShieldCheck className={cn(
                                "h-3.5 w-3.5 shrink-0",
                                lockCountdown === 0
                                    ? "text-slate-400"
                                    : lockCountdown <= 30
                                    ? "text-rose-300"
                                    : "text-[#FDE68A]"
                            )} />
                            {lockCountdown > 0 ? (
                                <>
                                    <span className="text-[11px] font-bold tracking-wide flex items-center gap-1">
                                        <span className="text-slate-300">保護時間</span>
                                        <span className={cn(
                                            "font-mono font-black tabular-nums",
                                            lockCountdown <= 30 ? "text-rose-300" : "text-[#FDE68A]"
                                        )}>
                                            {lockCountdown}s
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleReleaseLock}
                                        disabled={isReleasingLock}
                                        className="ml-1 pl-1.5 border-l border-white/15 text-[10px] font-bold text-slate-300 hover:text-[#FDE68A] transition-colors disabled:opacity-50"
                                        title="提前結束保護時間，開放其他玩家抽卡"
                                    >
                                        {isReleasingLock ? '解除中' : '解除'}
                                    </button>
                                </>
                            ) : (
                                <span className="text-[11px] font-bold tracking-wide">保護時間已結束</span>
                            )}
                        </div>
                    )}
                </div>

                {/* Top-Right Quick Skip & Settlement Button */}
                <div className="justify-self-end flex items-center justify-end">
                    {step !== 'done' && drawnPrizes.length > 0 && (drawnPrizes.length > 1 || revealPercent < 100) && (
                        <Button
                            size="sm"
                            onClick={skipAllToDone}
                            className="h-8 px-3 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-[10px] sm:text-xs shadow-[0_0_14px_rgba(245,158,11,0.3)] border border-amber-200/50 gap-1 active:scale-95 transition-transform"
                        >
                            <Zap className="w-3 h-3 fill-[#120d02]" />
                            <span>一鍵跳過結算</span>
                        </Button>
                    )}
                </div>
            </div>
            
            {/* Status & Title Header */}
            <div className="w-full flex flex-col items-center justify-center shrink-0 z-[15] select-none py-1 min-h-[48px]">
                {(step === 'ready-to-reveal' || step === 'revealing') && currentPrize && revealPercent === 100 && (
                    <div className="text-center animate-fade-in-up select-none w-full max-w-xl px-3">
                        <p className="text-[10px] text-slate-400 font-bold tracking-[0.18em] tabular-nums">
                            {currentPrize.type === 'last-prize' ? '最後賞限定' : `第 ${revealedIndex + 1} / ${drawnPrizes.length} 項`}
                        </p>
                        <div className="flex items-center justify-center mt-0.5">
                            {(currentPrize.type === 'points' || currentPrize.isPoints || currentPrize.name?.includes('隨機球員')) ? (
                                <h2 className="text-xs sm:text-sm font-bold text-white leading-snug text-center break-words">
                                    {currentPrize.rarity === 'rare' || currentPrize.rarity === 'legendary' ? '隨機球員 特卡' : '隨機球員 普/特 卡'}
                                </h2>
                            ) : (
                                <h2 className="text-[11px] sm:text-xs font-bold text-white leading-snug text-center break-words">
                                    {currentPrize.name}
                                </h2>
                            )}
                        </div>
                        <div className="flex items-center justify-center gap-1.5 mt-1 flex-wrap">
                            <span className={cn(
                                "text-xs sm:text-sm font-black uppercase tracking-widest px-3.5 py-1 rounded-full border",
                                currentPrize.tierCode === 'A' || currentPrize.tierCode === 'LAST' || (!currentPrize.tierCode && visual.label === 'LEGENDARY')
                                    ? "bg-amber-400/15 text-[#FDE68A] border-amber-300/40"
                                    : currentPrize.tierCode === 'SP'
                                    ? "bg-[#0a0f1c] text-[#FDE68A] border-amber-300/65"
                                    : currentPrize.tierCode === 'B' || (!currentPrize.tierCode && visual.label === 'RARE')
                                    ? "bg-slate-200/15 text-slate-100 border-slate-300/45"
                                    : currentPrize.tierCode === 'C'
                                    ? "bg-amber-700/30 text-amber-200 border-amber-500/45"
                                    : "bg-white/[0.08] text-slate-200 border-white/[0.15]"
                            )}>
                                {currentPrize.tierCode === 'A'
                                    ? 'A 賞'
                                    : currentPrize.tierCode === 'SP'
                                    ? 'SP 賞'
                                    : currentPrize.tierCode === 'B'
                                    ? 'B 賞'
                                    : currentPrize.tierCode === 'C'
                                    ? 'C 賞'
                                    : currentPrize.tierCode === 'D'
                                    ? 'D 賞'
                                    : currentPrize.tierCode === 'LAST'
                                    ? '最後賞'
                                    : (currentPrize.type === 'points' || currentPrize.isPoints || currentPrize.name?.includes('隨機球員'))
                                    ? (currentPrize.rarity === 'rare' || currentPrize.rarity === 'legendary' ? '特卡' : '普/特卡')
                                    : visual.label}
                            </span>
                        </div>
                    </div>
                )}
                {step === 'done' && (
                    <div className="text-center animate-fade-in-up select-none space-y-1">
                        <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#FDE68A]" />
                            <span className="text-[10px] font-bold tracking-widest text-[#FDE68A] uppercase">開獎結算</span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-200 font-bold tabular-nums">
                            本次共獲得 <span className="text-[#FDE68A] font-black">{sessionPrizes.length}</span> 項戰利品
                        </p>
                        {sessionCashbackPPoints > 0 && (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/45 text-[11px] sm:text-xs font-black text-[#FDE68A] tabular-nums">
                                <span>🎁 本次消費回饋 +{sessionCashbackPPoints.toLocaleString()} P+ 紅利</span>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Central Stage: Scratch / Reveal OR Result Shelf */}
            {step !== 'done' ? (
                <div className="flex-1 flex flex-col items-center justify-center w-full relative z-[20] min-h-0 py-1">
                    <motion.div 
                        initial={{ y: -300, opacity: 0, scale: 0.6, rotate: -8 }}
                        animate={isLegendaryRevealed ? { 
                            y: [0, -12, 4, 0], 
                            scale: [1, 1.1, 0.98, 1], 
                            rotate: [0, -2, 2, 0], 
                            opacity: 1 
                        } : { y: 0, opacity: 1, scale: 1, rotate: 0 }}
                        transition={isLegendaryRevealed ? {
                            duration: 0.55,
                            ease: "easeOut",
                        } : { 
                            type: 'spring', 
                            stiffness: 200, 
                            damping: 18,
                            mass: 0.9
                        }}
                        className="flex flex-col items-center w-[min(62vw,200px,28dvh)] sm:w-[min(200px,27dvh)] relative transform-gpu will-change-transform"
                    >
                        {/* 依卡包顏色發散的能量衝擊波（改為有限次數播放以降低手機 GPU 負載） */}
                        {(isLegendaryRevealed || (revealPercent === 100 && Boolean(currentPrize?.tierCode))) && (
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[-1]">
                                <motion.div
                                    initial={{ scale: 0.8, opacity: 0.9 }}
                                    animate={{ scale: [0.8, 2.2], opacity: [0.9, 0] }}
                                    transition={{
                                        duration: 1.1,
                                        ease: "easeOut",
                                        repeat: (isLegendaryRevealed || currentPrize?.tierCode === 'SP' || currentPrize?.tierCode === 'A' || currentPrize?.tierCode === 'B') ? 2 : 1,
                                        repeatDelay: 0.35,
                                    }}
                                    className={cn(
                                        "absolute w-full h-full rounded-[2.2rem] border-2 transform-gpu will-change-transform",
                                        currentPrize?.tierCode === 'SP'
                                            ? "border-purple-400 shadow-[0_0_28px_rgba(168,85,247,0.7)]"
                                            : currentPrize?.tierCode === 'B'
                                            ? "border-slate-200 shadow-[0_0_24px_rgba(226,232,240,0.7)]"
                                            : currentPrize?.tierCode === 'C'
                                            ? "border-amber-600 shadow-[0_0_22px_rgba(217,119,6,0.65)]"
                                            : currentPrize?.tierCode === 'D'
                                            ? "border-white shadow-[0_0_20px_rgba(255,255,255,0.55)]"
                                            : "border-amber-300 shadow-[0_0_26px_rgba(251,191,36,0.6)]"
                                    )}
                                />
                                {(isLegendaryRevealed || currentPrize?.tierCode === 'SP' || currentPrize?.tierCode === 'A' || currentPrize?.tierCode === 'B') && (
                                    <motion.div
                                        initial={{ scale: 0.8, opacity: 0.7 }}
                                        animate={{ scale: [0.8, 2.6], opacity: [0.7, 0] }}
                                        transition={{ duration: 1.25, ease: "easeOut", delay: 0.2, repeat: 2, repeatDelay: 0.35 }}
                                        className={cn(
                                            "absolute w-full h-full rounded-[2.8rem] border transform-gpu will-change-transform",
                                            currentPrize?.tierCode === 'SP'
                                                ? "border-amber-300 shadow-[0_0_32px_rgba(253,230,138,0.55)]"
                                                : currentPrize?.tierCode === 'B'
                                                ? "border-slate-300 shadow-[0_0_28px_rgba(203,213,225,0.5)]"
                                                : "border-yellow-200 shadow-[0_0_32px_rgba(245,158,11,0.5)]"
                                        )}
                                    />
                                )}
                            </div>
                        )}

                        <div className={cn(
                            "relative w-full aspect-[2.5/4] p-0.5 sm:p-1 bg-slate-900 border-[3px] sm:border-[4px] rounded-[1.4rem] sm:rounded-[1.6rem] shadow-2xl overflow-hidden transition-all duration-500 flex items-center justify-center shrink-0", 
                            revealPercent === 100 && currentPrize?.tierCode
                                ? currentPrize.tierCode === 'A' || currentPrize.tierCode === 'LAST'
                                    ? "border-amber-400 shadow-[0_0_85px_rgba(245,158,11,1),0_0_160px_rgba(251,191,36,0.75)] ring-4 ring-amber-300/90 scale-[1.03]"
                                    : currentPrize.tierCode === 'SP'
                                    ? "border-amber-300 shadow-[0_0_85px_rgba(168,85,247,0.8),0_0_140px_rgba(253,230,138,0.65)] ring-4 ring-amber-300/80 scale-[1.03]"
                                    : currentPrize.tierCode === 'B'
                                    ? "border-slate-200 shadow-[0_0_75px_rgba(226,232,240,0.85)] ring-2 ring-slate-200/80 scale-[1.02]"
                                    : currentPrize.tierCode === 'C'
                                    ? "border-amber-600 shadow-[0_0_65px_rgba(217,119,6,0.75)] ring-2 ring-amber-500/70"
                                    : "border-white shadow-[0_0_55px_rgba(248,250,252,0.7)] ring-2 ring-white/75"
                                : isLegendaryRevealed
                                ? "border-amber-400 shadow-[0_0_85px_rgba(245,158,11,1),0_0_160px_rgba(251,191,36,0.75),inset_0_0_30px_rgba(254,240,138,0.85)] ring-4 ring-amber-300/90 scale-[1.03]"
                                : (step === 'revealing' && revealPercent === 100 && visual.glow),
                            !isLegendaryRevealed && !(revealPercent === 100 && currentPrize?.tierCode) && "border-slate-950"
                        )}>
                            {(() => {
                                const peelGeo = getCornerPeelGeometry(peelCorner, revealPercent);
                                return (
                                    <div 
                                        ref={squeezeRef} 
                                        className={cn(
                                            "relative bg-transparent rounded-[1.1rem] sm:rounded-[1.3rem] border-2 border-slate-950/60 overflow-hidden w-full h-full flex items-center justify-center select-none transition-transform duration-150",
                                            step === 'ready-to-reveal' ? "touch-none cursor-grab active:cursor-grabbing" : "cursor-pointer"
                                        )}
                                        style={{ transform: isSqueezing && revealPercent > 0 ? peelGeo.tiltTransform : 'none' }}
                                        onPointerDown={handleSqueezeStart} 
                                        onPointerMove={handleSqueezeMove} 
                                        onPointerUp={handleSqueezeEnd} 
                                        onPointerCancel={handleSqueezeEnd}
                                    >
                                        <div
                                            onClickCapture={(e) => {
                                                if (Date.now() - lastRevealAtRef.current < 320) {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                }
                                            }}
                                            className={cn(
                                                "relative w-full h-full z-10 flex items-center justify-center select-none transition-opacity duration-200",
                                                step === 'revealing' && revealPercent >= 100 ? "pointer-events-auto" : "pointer-events-none",
                                                isChanging ? "opacity-0" : "opacity-100"
                                            )}
                                        >
                                            {currentPrize && (
                                                (currentPrize.type === 'card' || currentPrize.type === 'last-prize') ? (
                                                    <div className="relative w-full h-full rounded-xl overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.5)]">
                                                        <CardItem 
                                                            key={`${revealedIndex}-${currentPrize.id}`}
                                                            name={currentPrize.name} 
                                                            imageUrl={currentPrize.imageUrl} 
                                                            backImageUrl={currentPrize.backImageUrl} 
                                                            imageHint={currentPrize.name} 
                                                            rarity={currentPrize.rarity} 
                                                            serialNumber={currentPrize.serialNumber} 
                                                            isFlippable={true} 
                                                            className="w-full h-full aspect-[2.5/4]"
                                                            priority 
                                                        />
                                                    </div>
                                                ) : (
                                                    <div className="relative w-full h-full rounded-xl overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.5)]">
                                                        <RandomPlayerCard 
                                                            rarity={currentPrize.rarity} 
                                                            points={currentPrize.points} 
                                                            title={currentPrize.rarity === 'rare' || currentPrize.rarity === 'legendary' ? '隨機球員 特卡' : '隨機球員 普/特 卡'} 
                                                            showBuybackHint={false} 
                                                            className="w-full h-full aspect-[2.5/4] !rounded-xl"
                                                        />
                                                    </div>
                                                )
                                            )}
                                        </div>

                                        {/* 四角自由撕開遮罩 (支援左上 / 右上 / 左下 / 右下任一角往內滑動或輕觸掀開) */}
                                        <div 
                                            className={cn(
                                                "absolute inset-0 z-30 bg-[#0a0f1c] rounded-[1.1rem] sm:rounded-[1.3rem] border-2 sm:border-3 border-amber-300/45 flex flex-col items-center justify-center pointer-events-none select-none shadow-[inset_0_0_24px_rgba(251,191,36,0.16)]",
                                                isSqueezing || isChanging
                                                    ? "transition-none"
                                                    : "transition-[clip-path,opacity] duration-400 ease-out-smooth",
                                                revealPercent >= 100 ? "opacity-0 invisible" : "opacity-100"
                                            )} 
                                            style={{ clipPath: peelGeo.coverClipPath }} 
                                        >
                                            {/* 四個角落的擬真微折角引導標記 */}
                                            {revealPercent === 0 && (
                                                <>
                                                    <div className="absolute top-1.5 left-1.5 w-6 h-6 border-t-2 border-l-2 border-amber-300/80 rounded-tl-lg flex items-start justify-start p-0.5">
                                                        <div className="w-2.5 h-2.5 bg-gradient-to-br from-amber-300/60 to-transparent rounded-tl-sm" />
                                                    </div>
                                                    <div className="absolute top-1.5 right-1.5 w-6 h-6 border-t-2 border-r-2 border-amber-300/80 rounded-tr-lg flex items-start justify-end p-0.5">
                                                        <div className="w-2.5 h-2.5 bg-gradient-to-bl from-amber-300/60 to-transparent rounded-tr-sm" />
                                                    </div>
                                                    <div className="absolute bottom-1.5 left-1.5 w-6 h-6 border-b-2 border-l-2 border-amber-300/80 rounded-bl-lg flex items-end justify-start p-0.5">
                                                        <div className="w-2.5 h-2.5 bg-gradient-to-tr from-amber-300/60 to-transparent rounded-bl-sm" />
                                                    </div>
                                                    <div className="absolute bottom-1.5 right-1.5 w-6 h-6 border-b-2 border-r-2 border-amber-300/80 rounded-br-lg flex items-end justify-end p-0.5">
                                                        <div className="w-2.5 h-2.5 bg-gradient-to-tl from-amber-300/60 to-transparent rounded-br-sm" />
                                                    </div>
                                                </>
                                            )}

                                            <div className="relative">
                                                <div className="absolute inset-0 bg-amber-400/20 blur-xl" />
                                                <Disc3 className="w-10 h-10 sm:w-12 sm:h-12 text-[#FDE68A] animate-spin-slow mb-2 sm:mb-3 relative z-10" />
                                            </div>
                                            <span className="font-headline text-xs sm:text-sm font-black text-[#FDE68A] tracking-[0.25em] italic drop-shadow-md">P+ CARDER</span>
                                            <p className="text-[10px] text-slate-300 mt-2 sm:mt-3 font-bold tracking-wider text-center px-3">
                                                {isSqueezing && revealPercent > 0
                                                    ? `正從${PEEL_CORNER_LABELS[peelCorner]}掀開...`
                                                    : '全方向滑動掀開，或輕觸翻牌'}
                                            </p>
                                        </div>

                                        {/* 3D 擬真鋁箔折角反光層 (隨所選角落動態對角翻折) */}
                                        {revealPercent > 0 && revealPercent < 100 && (
                                            <div
                                                className={cn(
                                                    "absolute inset-0 z-40 pointer-events-none select-none drop-shadow-[0_8px_16px_rgba(0,0,0,0.85)]",
                                                    isSqueezing
                                                        ? "transition-none"
                                                        : "transition-[clip-path,opacity] duration-400 ease-out-smooth"
                                                )}
                                                style={{
                                                    clipPath: peelGeo.flapClipPath,
                                                    background: peelGeo.flapGradient,
                                                }}
                                            />
                                        )}
                                    </div>
                                );
                            })()}
                        </div>

                        {currentPrize?.ticketNumber && (
                            <div className="mt-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] font-black text-xs shadow-md flex items-center gap-1 tabular-nums">
                                <span>一番賞番號 #{currentPrize.ticketNumber}</span>
                            </div>
                        )}

                        {step === 'ready-to-reveal' && (
                            <div className="flex items-center gap-2 mt-2.5 sm:mt-3 shrink-0">
                                <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    onClick={completeReveal}
                                    className="h-8 px-3.5 sm:px-4 rounded-full bg-white/[0.06] border border-white/[0.15] text-[10px] sm:text-xs font-bold text-white hover:bg-white/[0.12] hover:border-amber-300/40 transition-all shadow-lg shrink-0 cursor-pointer"
                                >
                                    <FastForward className="w-3.5 h-3.5 mr-1 text-[#FDE68A]" /> 翻開本張
                                </Button>
                                {drawnPrizes.length > 1 && (
                                    <Button 
                                        variant="ghost" 
                                        size="sm" 
                                        onClick={skipAllToDone}
                                        className="h-8 px-3.5 sm:px-4 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[10px] sm:text-xs font-black hover:brightness-105 transition-all shadow-lg shrink-0 cursor-pointer"
                                    >
                                        <Zap className="w-3.5 h-3.5 mr-1 fill-[#120d02]" /> 全部跳過結算
                                    </Button>
                                )}
                            </div>
                        )}
                    </motion.div>
                </div>
            ) : (
                <div className="flex-1 w-full max-w-5xl px-2 sm:px-4 z-20 min-h-0 flex flex-col justify-center relative select-none py-1">
                    {/* Horizontal draggable & swipeable prize shelf (centered when <= 3 items) */}
                    <div 
                        id="prize-scroll-container"
                        ref={prizeScrollRef}
                        onPointerDown={handlePrizeShelfPointerDown}
                        onPointerMove={handlePrizeShelfPointerMove}
                        onPointerUp={handlePrizeShelfPointerEnd}
                        onPointerCancel={handlePrizeShelfPointerEnd}
                        onClickCapture={handlePrizeShelfClickCapture}
                        onWheel={handlePrizeShelfWheel}
                        onDragStart={(e) => e.preventDefault()}
                        className={cn(
                            "flex flex-row gap-3 sm:gap-4 py-2 px-2 overflow-x-auto scrollbar-hide items-center min-h-0 touch-pan-x [&_img]:select-none [&_img]:pointer-events-none",
                            isDraggingPrizeShelf ? "cursor-grabbing scroll-auto" : "snap-x snap-mandatory scroll-smooth",
                            !isDraggingPrizeShelf && sessionPrizes.length > 1 && "cursor-grab",
                            sessionPrizes.length === 1 ? "justify-center" : sessionPrizes.length <= 3 && "sm:justify-center"
                        )}
                    >
                        {sessionPrizes.map((p, i) => (
                            <div 
                                key={i} 
                                className="animate-fade-in-up snap-center w-[min(135px,24dvh)] sm:w-[min(150px,23dvh)] md:w-[min(165px,24dvh)] flex-shrink-0 relative flex flex-col gap-1.5" 
                                style={{ animationDelay: `${i * 70}ms` }}
                            >
                                {p.ticketNumber && (
                                    <div className="absolute top-2 left-2 z-30 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] font-black text-[10px] shadow-md pointer-events-none tabular-nums">
                                        #{p.ticketNumber}
                                    </div>
                                )}
                                {p.type === 'points' || p.isPoints || p.name?.includes('隨機球員') ? (
                                    <div className={cn(
                                        "w-full aspect-[2.5/4] shrink-0 rounded-xl overflow-hidden shadow-2xl border border-white/[0.1] hover:border-amber-300/45 transition-all duration-200 relative",
                                        isDraggingPrizeShelf ? "cursor-grabbing" : "hover:scale-[1.03]"
                                    )}>
                                        <RandomPlayerCard 
                                            rarity={p.rarity} 
                                            points={p.points}
                                            title={p.name}
                                            className="w-full h-full aspect-[2.5/4] rounded-xl hover:scale-100"
                                            onClick={() => setPreviewCard({ ...p, isPoints: true })} 
                                        />
                                    </div>
                                ) : (
                                    <div 
                                        className={cn(
                                            "w-full aspect-[2.5/4] shrink-0 rounded-xl overflow-hidden shadow-2xl border border-white/[0.1] hover:border-amber-300/45 transition-all duration-200 group relative",
                                            isDraggingPrizeShelf ? "cursor-grabbing" : "hover:scale-[1.03] cursor-zoom-in"
                                        )}
                                        onClick={() => setPreviewCard({ ...p, rarity: p.rarity })}
                                    >
                                        <CardItem 
                                            name={p.name} 
                                            imageUrl={p.imageUrl}
                                            backImageUrl={p.backImageUrl} 
                                            imageHint={p.name} 
                                            rarity={p.rarity} 
                                            className="w-full h-full aspect-[2.5/4] hover:scale-100"
                                            isFlippable={false}
                                        />
                                    </div>
                                )}
                                <div className="shrink-0 px-2 py-1 rounded-lg bg-[#0a0f1c]/90 border border-white/[0.08] text-center">
                                    <p className="text-[11px] font-bold text-slate-200 truncate">{p.name || '戰利品'}</p>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Left / Right Scroll Buttons on Desktop */}
                    {sessionPrizes.length > 2 && (
                        <>
                            <button 
                                type="button"
                                aria-label="向左滑動戰利品"
                                className="absolute left-1 top-1/2 -translate-y-1/2 z-50 bg-[#0a0f1c]/85 backdrop-blur-md p-2.5 rounded-full border border-amber-300/40 shadow-xl hover:bg-amber-400/15 transition-all hidden md:flex items-center justify-center cursor-pointer text-[#FDE68A]"
                                onClick={() => {
                                    stopPrizeShelfInertia();
                                    prizeScrollRef.current?.scrollBy({ left: -260, behavior: 'smooth' });
                                }}
                            >
                                <ChevronRight className="w-5 h-5 rotate-180" />
                            </button>

                            <button 
                                type="button"
                                aria-label="向右滑動戰利品"
                                className="absolute right-1 top-1/2 -translate-y-1/2 z-50 bg-[#0a0f1c]/85 backdrop-blur-md p-2.5 rounded-full border border-amber-300/40 shadow-xl hover:bg-amber-400/15 transition-all hidden md:flex items-center justify-center cursor-pointer text-[#FDE68A]"
                                onClick={() => {
                                    stopPrizeShelfInertia();
                                    prizeScrollRef.current?.scrollBy({ left: 260, behavior: 'smooth' });
                                }}
                            >
                                <ChevronRight className="w-5 h-5" />
                            </button>
                        </>
                    )}

                </div>
            )}

            {/* Bottom Action Area: Strictly Anchored, Compact & Mobile-Safe */}
            <div className="w-full max-w-md shrink-0 z-30 pb-2 sm:pb-4 px-2">
                 {(step === 'revealing' || step === 'done') && (
                    <div className="bg-[#0a0f1c]/95 backdrop-blur-2xl border border-white/[0.1] border-t-2 border-t-amber-300/60 p-3 sm:p-4 rounded-2xl w-full shadow-[0_24px_64px_rgba(0,0,0,0.88)] animate-fade-in-up transition-all space-y-2.5">
                        {cashbackPPoints > 0 && (
                            <div className="flex items-center justify-center gap-1.5 font-bold text-[11px] text-[#FDE68A] tabular-nums">
                                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                                <span>VIP 回饋：+{cashbackPPoints}</span>
                                <PPlusIcon className="w-3.5 h-3.5 text-amber-300" />
                            </div>
                        )}

                        {step === 'done' && bestShareHit && (
                            <VictoryShareCardButton
                                className="w-full h-9"
                                label="📸 儲存 9:16 大獎炫耀戰績圖"
                                options={{
                                    cardName: bestShareHit.name || '典藏球員神卡',
                                    imageUrl: (bestShareHit as any).imageUrl,
                                    tierLabel:
                                        bestShareHit.type === 'last-prize' || bestShareHit.tierCode === 'LAST'
                                            ? '最後賞限定大獎'
                                            : bestShareHit.tierCode === 'SP'
                                            ? 'SP 隱藏大獎'
                                            : bestShareHit.tierCode === 'A' || bestShareHit.rarity === 'legendary'
                                            ? 'A 賞傳奇爆擊'
                                            : '稀有神卡大獎',
                                    cardValue: Number((bestShareHit as any).sellPrice || (bestShareHit as any).value || 0),
                                    singleDrawCost: Number(cardPool?.price || 0),
                                    poolName: cardPool?.name || 'GodPack 一番賞',
                                    playerName: userProfile?.username || user?.displayName || 'P+ 藏家',
                                    memberNo: extractMemberCode(userProfile),
                                    inviteCode: userProfile?.inviteCode,
                                }}
                            />
                        )}
                        
                        {step === 'revealing' && revealedIndex < drawnPrizes.length - 1 ? (
                            <div className="space-y-2">
                                <Button 
                                    onClick={nextPrize} 
                                    className="w-full h-11 sm:h-12 font-black bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] rounded-xl shadow-[0_8px_24px_rgba(251,191,36,0.28)] text-xs sm:text-sm hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer tabular-nums"
                                >
                                    {drawnPrizes[revealedIndex+1]?.type === 'last-prize' ? '揭曉最後賞限定！' : `揭曉下一項 (${revealedIndex+2}/${drawnPrizes.length})`}
                                </Button>
                                <Button 
                                    variant="outline"
                                    onClick={skipAllToDone} 
                                    className="w-full h-8 font-bold bg-white/[0.04] border-white/[0.1] text-amber-200 rounded-xl text-[11px] hover:bg-white/[0.08] hover:border-amber-300/40 active:scale-[0.98] transition-all cursor-pointer gap-1"
                                >
                                    <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                                    <span>跳過剩餘動畫，直接結算全部</span>
                                </Button>
                            </div>
                        ) : (step === 'done' || (step === 'revealing' && revealedIndex === drawnPrizes.length - 1)) && (
                            <div className="space-y-2">
                                {cardPool?.currency === 'both' && (
                                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-amber-300/35 bg-black/55 p-1">
                                        <button
                                            type="button"
                                            onClick={() => setPaymentCurrency('diamond')}
                                            className={cn(
                                                "rounded-lg py-1.5 text-[11px] font-black transition cursor-pointer tabular-nums",
                                                paymentCurrency === 'diamond'
                                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                                    : "text-slate-300 hover:text-white"
                                            )}
                                        >
                                            💎 鑽石（{(userProfile?.points || 0).toLocaleString()}）
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPaymentCurrency('p-point')}
                                            className={cn(
                                                "rounded-lg py-1.5 text-[11px] font-black transition cursor-pointer tabular-nums",
                                                paymentCurrency === 'p-point'
                                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]"
                                                    : "text-slate-300 hover:text-white"
                                            )}
                                        >
                                            P+ 紅利 1:1（{(userProfile?.bonusPoints || 0).toLocaleString()}）
                                        </button>
                                    </div>
                                )}
                                <div className="flex gap-2 w-full">
                                    {isLimitReachedForSingle ? (
                                        <Button disabled className="flex-1 h-12 text-xs font-bold rounded-xl bg-white/[0.04] text-slate-500 border border-white/[0.08]">
                                            今日次數已用完
                                        </Button>
                                    ) : (
                                        <DrawButtons 
                                            isLoadingStats={isLoadingStats}
                                            isLimitReachedForSingle={isLimitReachedForSingle}
                                            canDraw3={canDraw3}
                                            canDraw10={canDraw10}
                                            cardPool={
                                                cardPool
                                                    ? {
                                                          ...cardPool,
                                                          currency: cardPool.currency === 'both' ? paymentCurrency : cardPool.currency,
                                                      }
                                                    : null
                                            }
                                            performDraw={(count, forceTicket, forceEventTicket) =>
                                                setPendingRedrawConfirm({ count, forceTicket, forceEventTicket })
                                            }
                                            performTrialDraw={(count) => performTrialDraw(count, undefined)}
                                            isTrialMode={isTrialMode}
                                            freeDrawTickets={getEffectiveTicketCount(userProfile)}
                                            eventPoolTickets={poolId && userProfile?.eventPoolTickets ? (userProfile.eventPoolTickets[poolId] || 0) : 0}
                                            onOpenPickNumber={
                                                (cardPool?.enablePickNumber || (cardPool?.kujiTickets && cardPool.kujiTickets.length > 0))
                                                    ? (count) => {
                                                        setSelectedNumbers([]);
                                                        setTargetPickCount(count || 1);
                                                        setIsPickNumberOpen(true);
                                                    }
                                                    : undefined
                                            }
                                        />
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-2 pt-0.5">
                                    <Button asChild variant="outline" className="h-9 text-xs font-semibold border-white/[0.1] rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 hover:text-white">
                                        <Link href={poolId ? `/draw?mode=god-pack&poolId=${poolId}` : '/draw?mode=god-pack'}>返回卡池</Link>
                                    </Button>
                                    
                                    {step === 'done' ? (
                                        <Button asChild variant="outline" className="h-9 text-xs font-bold border-amber-300/40 text-[#FDE68A] rounded-xl bg-amber-400/[0.12] hover:bg-amber-400/[0.2] hover:text-amber-200">
                                            <Link href="/collection">前往收藏庫</Link>
                                        </Button>
                                    ) : (
                                        <Button 
                                            onClick={() => setStep('done')} 
                                            variant="outline" 
                                            className="h-9 text-xs font-bold border-amber-300/40 text-[#FDE68A] rounded-xl bg-amber-400/[0.12] hover:bg-amber-400/[0.2] hover:text-amber-200 cursor-pointer"
                                        >
                                            查看本次總結
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
            
            {/* 一番賞自選號碼彈窗 */}
            <KujiNumberPickerDialog
                isOpen={isPickNumberOpen}
                onClose={() => setIsPickNumberOpen(false)}
                cardPool={
                    cardPool
                        ? {
                              ...cardPool,
                              currency: cardPool.currency === 'both' ? paymentCurrency : cardPool.currency,
                          }
                        : cardPool
                }
                isTrialMode={isTrialMode}
                useTicketMode={false}
                useEventTicketMode={Boolean(cardPool?.isEventPool && cardPool?.exclusiveTicketOnly)}
                availableEventTickets={poolId && userProfile?.eventPoolTickets ? (userProfile.eventPoolTickets[poolId] || 0) : 0}
                initialSelectedNumbers={selectedNumbers}
                targetPickCount={targetPickCount}
                userBalance={
                    userProfile 
                        ? ((cardPool?.currency === 'p-point' || (cardPool?.currency === 'both' && paymentCurrency === 'p-point')) ? (userProfile.bonusPoints || 0) : (userProfile.points || 0))
                        : 0
                }
                isDrawing={isSubmittingDraw}
                onSelectNumbersOnly={(chosenNumbers) => {
                    setSelectedNumbers(chosenNumbers);
                    setIsPickNumberOpen(false);
                    toast({
                        title: '🎯 已鎖定自選號碼',
                        description: `已選取番號：#${chosenNumbers.join(', #')}，點擊下方「啟動開獎」即可開始抽卡！`,
                    });
                }}
                onConfirmDraw={(chosenNumbers, asTrial) => {
                    setSelectedNumbers(chosenNumbers);
                    setIsPickNumberOpen(false);
                    if (asTrial || isTrialMode) {
                        performTrialDraw(chosenNumbers.length, chosenNumbers);
                    } else {
                        performDraw(chosenNumbers.length, false, Boolean(cardPool?.isEventPool && cardPool?.exclusiveTicketOnly), chosenNumbers);
                    }
                }}
            />

            {/* Full Screen Card Zoom Dialog (延遲載入) */}
            {previewCard && (
                <DrawPrizePreviewModal
                    previewCard={previewCard}
                    onClose={() => setPreviewCard(null)}
                />
            )}
            {/* 防誤觸：再來一抽／連抽二次確認彈窗 */}
            {pendingRedrawConfirm && cardPool && (() => {
                const cnt = pendingRedrawConfirm.count;
                const basePrice = Number(cardPool.price || 0);
                const cost = (pendingRedrawConfirm.forceTicket || pendingRedrawConfirm.forceEventTicket)
                    ? 0
                    : cnt === 1
                    ? basePrice
                    : cnt === 3
                    ? (cardPool.price3Draws || basePrice * 3)
                    : cnt === 10
                    ? (cardPool.price10Draws || basePrice * 10)
                    : basePrice * cnt;
                const effCur = cardPool.currency === 'both' ? paymentCurrency : (cardPool.currency === 'p-point' ? 'p-point' : 'diamond');
                const curLabel = pendingRedrawConfirm.forceEventTicket
                    ? (cardPool.eventTicketName || '活動專屬券')
                    : pendingRedrawConfirm.forceTicket
                    ? '活動免費抽卡券'
                    : effCur === 'p-point'
                    ? 'P+ 紅利'
                    : '鑽石';
                const curBalance = effCur === 'p-point' ? (userProfile?.bonusPoints || 0) : (userProfile?.points || 0);
                const insufficientBalance = cost > 0 && curBalance < cost;
                const insufficientStock = (cardPool.remainingPacks ?? 0) < cnt;
                const cannotRedraw = insufficientBalance || insufficientStock || isSubmittingDraw;
                return (
                    <div
                        onClick={() => setPendingRedrawConfirm(null)}
                        className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
                    >
                        <div
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-xs rounded-2xl border border-amber-300/45 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.92)] space-y-4 text-center"
                        >
                            <div className="space-y-1">
                                <div className="text-sm font-black text-[#FDE68A]">確認再次開抽？</div>
                                <div className="text-xs text-slate-400 truncate">{cardPool.name}</div>
                            </div>
                            <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3 space-y-1.5 text-xs tabular-nums">
                                <div className="flex items-center justify-between text-slate-300">
                                    <span>本次抽數</span>
                                    <span className="font-bold text-white">{cnt} 抽</span>
                                </div>
                                <div className="flex items-center justify-between text-slate-300">
                                    <span>支付方式</span>
                                    <span className="font-bold text-[#FDE68A]">{curLabel}</span>
                                </div>
                                <div className="flex items-center justify-between text-slate-300 border-t border-white/[0.08] pt-1.5">
                                    <span>消耗金額</span>
                                    <span className="text-sm font-black text-[#FDE68A]">
                                        {cost > 0 ? `${cost.toLocaleString()} ${effCur === 'p-point' ? 'P+' : '鑽'}` : `免費（用券）`}
                                    </span>
                                </div>
                                {cost > 0 && (
                                    <div className={cn("flex items-center justify-between text-[11px]", insufficientBalance ? "text-rose-400 font-bold" : "text-slate-400")}>
                                        <span>目前餘額</span>
                                        <span>{curBalance.toLocaleString()} {effCur === 'p-point' ? 'P+' : '鑽'}</span>
                                    </div>
                                )}
                                {insufficientStock && (
                                    <div className="text-[11px] font-bold text-rose-400 pt-1">
                                        卡池剩餘張數不足（僅剩 {cardPool.remainingPacks ?? 0} 抽）
                                    </div>
                                )}
                                {insufficientBalance && !insufficientStock && (
                                    <div className="text-[11px] font-bold text-rose-400 pt-1">
                                        {curLabel}餘額不足，請先儲值或減少抽數
                                    </div>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setPendingRedrawConfirm(null)}
                                    className="rounded-xl border border-white/15 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                                >
                                    取消
                                </button>
                                <button
                                    type="button"
                                    disabled={cannotRedraw}
                                    onClick={() => {
                                        const req = pendingRedrawConfirm;
                                        setPendingRedrawConfirm(null);
                                        performDraw(req.count, req.forceTicket, req.forceEventTicket, undefined);
                                    }}
                                    className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {insufficientStock ? '庫存不足' : insufficientBalance ? '餘額不足' : '確認開抽'}
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </motion.div>
    );
}