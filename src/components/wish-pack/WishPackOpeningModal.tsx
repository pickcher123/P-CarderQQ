'use client';

import React,{ useEffect,useMemo,useRef,useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowLeft,ArrowRight,Check,Gem,Loader2,ShieldCheck,Sparkles,X,Zap } from 'lucide-react';
import { useUser,useFirestore } from '@/firebase';
import { useUserProfile } from '@/components/providers/user-profile-provider';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import {
  CURRENT_TERMS_VERSION,
  hasLocalLegalConsent,
  setLocalLegalConsent,
  submitUserLegalConsent,
} from '@/lib/legal-consent';
import { WishPackFoilCard } from './WishPackFoilCard';
import { getWishDrawDiscountLabel,getWishDrawTotalCost } from '@/lib/wish-pack-math';
import { CloveSummoningAnimation } from '@/components/draw/CloveSummoningAnimation';
import { RevealComponent } from '@/components/draw/RevealComponent';
import { DrawResults } from '@/components/draw/DrawResults';
import { CelebrationVFX } from '@/components/draw/CelebrationVFX';
import { VictoryShareCardButton } from '@/components/draw/VictoryShareCardButton';
import { extractMemberCode } from '@/lib/member-number';
import { rarityVisuals,pointPrizeRarityStyles } from '@/lib/draw-constants';
import {
  type PeelCorner,
  detectPeelCorner,
  detectPeelDirectionFromSwipe,
  computeCornerPeelPercent,
} from '@/lib/corner-peel';
import type {
  WishCardProbability,
  WishCatalogCard,
  WishDrawOutcomeItem,
  WishSportCategory,
} from '@/types/wish-pack';

export interface WishDrawResponseData {
  outcomes: WishDrawOutcomeItem[];
  totalCost: number;
  totalEnergyGained: number;
  wishEnergy: number;
  stoppedEarlyReason?: string | null;
}

interface WishPackOpeningModalProps {
  open: boolean;
  onClose: () => void;
  sport: WishSportCategory | null;
  topCard: WishCatalogCard | null;
  selectedCount: number;
  singlePrice: number;
  probAPct: number;
  tierLabel?: string;
  singleDrawOnly?: boolean;
  energyPerMiss?: number;
  energyRatePct?: number;
  selectedCardProbs?: WishCardProbability[];
  selectedCards?: WishCatalogCard[];
  initialDrawCount: 1 | 3 | 10;
  userPoints: number | null;
  userBonusPoints?: number | null;
  onExecuteDraw: (count: 1 | 3 | 10) => Promise<WishDrawResponseData | null>;
  onGoTopUp?: (shortfall?: number) => void;
}

type Stage = 'confirm' | 'tear' | 'reveal' | 'summary';

const DRAW_STAGE_BG = '/draw_background.jpg';

export function WishPackOpeningModal({
  open,
  onClose,
  sport,
  topCard,
  selectedCount,
  singlePrice,
  probAPct,
  tierLabel = 'A 賞',
  singleDrawOnly = false,
  energyPerMiss,
  energyRatePct = 10,
  selectedCardProbs = [],
  selectedCards = [],
  initialDrawCount,
  userPoints,
  userBonusPoints = null,
  onExecuteDraw,
  onGoTopUp,
}: WishPackOpeningModalProps) {
  const [stage, setStage] = useState<Stage>('confirm');
  const [drawCount, setDrawCount] = useState<1 | 3 | 10>(initialDrawCount);
  const [showLegalTerms, setShowLegalTerms] = useState(false);
  const [pendingRedrawCount, setPendingRedrawCount] = useState<1 | 3 | 10 | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<WishDrawResponseData | null>(null);
  const [cumulativeOutcomes, setCumulativeOutcomes] = useState<WishDrawOutcomeItem[]>([]);
  const [cumulativeEnergyGained, setCumulativeEnergyGained] = useState(0);

  const { user } = useUser();
  const firestore = useFirestore();
  const { userProfile } = useUserProfile();
  const hasSavedLegalConsent = Boolean(
    user &&
      (userProfile?.termsAcceptedVersion === CURRENT_TERMS_VERSION || hasLocalLegalConsent(user.uid))
  );
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [highlightTermsError, setHighlightTermsError] = useState(false);

  useEffect(() => {
    if (user && userProfile?.termsAcceptedVersion === CURRENT_TERMS_VERSION) {
      setLocalLegalConsent(user.uid);
    }
  }, [user, userProfile?.termsAcceptedVersion]);

  // 與 /draw/open 完全一致的全方位 8 向咪牌狀態
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealPercent, setRevealPercent] = useState(0);
  const [peelCorner, setPeelCorner] = useState<PeelCorner>('bottom');
  const [showCelebration, setShowCelebration] = useState<'none' | 'rare' | 'legendary'>('none');
  const [isSqueezing, setIsSqueezing] = useState(false);
  const [isChanging, setIsChanging] = useState(false);
  const [previewCard, setPreviewCard] = useState<any | null>(null);
  const squeezeRef = useRef<HTMLDivElement | null>(null);
  const squeezeStartRef = useRef<{ x: number; y: number; corner: PeelCorner; lockedDir: boolean } | null>(null);
  const revealPercentRef = useRef(0);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (open) {
      setStage('confirm');
      setDrawCount(singleDrawOnly ? 1 : initialDrawCount);
      setSubmitting(false);
      submittingRef.current = false;
      setResult(null);
      setCumulativeOutcomes([]);
      setCumulativeEnergyGained(0);
      setCurrentIdx(0);
      revealPercentRef.current = 0;
      setRevealPercent(0);
      setPeelCorner('bottom');
      setShowCelebration('none');
      setIsSqueezing(false);
      setIsChanging(false);
      setPreviewCard(null);
      setPendingRedrawCount(null);
      setShowLegalTerms(false);
      setAgreedTerms(hasSavedLegalConsent);
      setHighlightTermsError(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDrawCount, singleDrawOnly]);

  useEffect(() => {
    if (open && hasSavedLegalConsent) {
      setAgreedTerms(true);
    }
  }, [open, hasSavedLegalConsent]);

  const mapOutcomesToPrizes = (outcomes: WishDrawOutcomeItem[]) =>
    outcomes.map((o) => {
      // 對齊官方 rarityVisuals（A 賞 = legendary 金光 / B,C 賞 = rare 冰藍閃光 / D 賞 = common）
      const rarity =
        o.tier === 'A'
          ? 'legendary'
          : o.tier === 'B' || o.tier === 'C'
          ? 'rare'
          : 'common';
      const rawIsPoints = (o as any).isPoints;
      const isPoints =
        typeof rawIsPoints === 'boolean'
          ? rawIsPoints
          : o.tier === 'D' && !o.imageUrl && (o.value === 10 || o.value === 40);
      const rawPoints = Number((o as any).points || 0);
      return {
        id: o.userCardId,
        name: o.title,
        imageUrl: o.imageUrl || '',
        backImageUrl: o.backImageUrl || '',
        rarity,
        tier: o.tier,
        type: isPoints ? 'points' : 'card',
        isPoints,
        points: isPoints ? (rawPoints > 0 ? rawPoints : o.value >= 40 ? 40 : 10) : 0,
        value: o.value,
      };
    });

  // 本輪咪牌用（僅翻本輪新抽到的卡片）
  const currentBatchPrizes = useMemo(
    () => (result ? mapOutcomesToPrizes(result.outcomes) : []),
    [result]
  );

  // 本次總結用（累計本次連抽所有戰利品，與 /draw/open 邏輯完全一致）
  const allSessionPrizes = useMemo(
    () => mapOutcomesToPrizes(cumulativeOutcomes),
    [cumulativeOutcomes]
  );

  // 取得本次最高價值 A 賞／B 賞（或直球對決中標實體卡）供 9:16 炫耀戰績圖使用
  const bestWishShareHit = useMemo(() => {
    const bigHits = cumulativeOutcomes.filter(
      (o) => !o.isPoints && (o.tier === 'A' || o.tier === 'B' || singleDrawOnly)
    );
    if (bigHits.length === 0) return null;
    return [...bigHits].sort((a, b) => {
      const aRank = a.tier === 'A' ? 3 : a.tier === 'B' ? 2 : 1;
      const bRank = b.tier === 'A' ? 3 : b.tier === 'B' ? 2 : 1;
      if (aRank !== bRank) return bRank - aRank;
      return Number(b.value || 0) - Number(a.value || 0);
    })[0];
  }, [cumulativeOutcomes, singleDrawOnly]);

  // 開啟全螢幕開卡視窗時鎖定背景頁面捲動，避免能往下滑動（必須位於 early return 之前）
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [open]);

  if (!open) return null;

  const totalCost = getWishDrawTotalCost(singlePrice, drawCount);
  const currentPrize = currentBatchPrizes[currentIdx] || null;

  const triggerCelebration = () => {
    import('canvas-confetti')
      .then(({ default: confetti }) => {
        confetti({
          particleCount: 90,
          spread: 75,
          origin: { y: 0.55 },
          colors: ['#FDE68A', '#F59E0B', '#38BDF8', '#FFFFFF'],
        });
      })
      .catch(() => {
        // ignore
      });
  };

  const handleConfirmDraw = async (countToDraw: 1 | 3 | 10 = drawCount) => {
    if (submittingRef.current) return;
    if (!agreedTerms) {
      setHighlightTermsError(true);
      return;
    }
    submittingRef.current = true;
    setDrawCount(countToDraw);
    setSubmitting(true);
    try {
      if (user && !hasSavedLegalConsent && agreedTerms) {
        const token = await user.getIdToken();
        await submitUserLegalConsent(token, user.uid, 'wish-pack');
      }
      const data = await onExecuteDraw(countToDraw);
      if (data) {
        setResult(data);
        setCumulativeOutcomes((prev) => [...prev, ...(data.outcomes || [])]);
        setCumulativeEnergyGained((prev) => Math.round((prev + (data.totalEnergyGained || 0)) * 100) / 100);
        setCurrentIdx(0);
        revealPercentRef.current = 0;
        setRevealPercent(0);
        setShowCelebration('none');
        setIsSqueezing(false);
        setStage('tear');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // 與 /draw/open 完全一致的全方位 8 向滑動咪牌（上下左右＋四角）+ 單張快開 + ABCD 閃光特效
  const completeReveal = () => {
    setIsSqueezing(false);
    revealPercentRef.current = 100;
    setRevealPercent(100);
    if (currentPrize) {
      const vfx = rarityVisuals[currentPrize.rarity]?.celebration || 'none';
      setShowCelebration(vfx);
      if (vfx !== 'none') {
        triggerCelebration();
      }
    }
  };

  const handleSqueezeStart = (e: React.PointerEvent) => {
    if (revealPercentRef.current >= 100) return;
    const rect = squeezeRef.current?.getBoundingClientRect();
    const initialCorner = rect ? detectPeelCorner(e.clientX, e.clientY, rect) : 'bottom';
    setPeelCorner(initialCorner);
    setIsSqueezing(true);
    squeezeStartRef.current = { x: e.clientX, y: e.clientY, corner: initialCorner, lockedDir: false };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSqueezeMove = (e: React.PointerEvent) => {
    if (!isSqueezing || !squeezeStartRef.current || revealPercentRef.current >= 100) return;
    const dx = e.clientX - squeezeStartRef.current.x;
    const dy = e.clientY - squeezeStartRef.current.y;
    const dist = Math.hypot(dx, dy);

    // 拖曳超過 10px 時自動依手勢向量判定上下左右／四角方向
    if (!squeezeStartRef.current.lockedDir && dist >= 10) {
      const swipeDir = detectPeelDirectionFromSwipe(dx, dy);
      squeezeStartRef.current.corner = swipeDir;
      squeezeStartRef.current.lockedDir = true;
      setPeelCorner(swipeDir);
    }

    const rect = squeezeRef.current?.getBoundingClientRect();
    const pct = computeCornerPeelPercent(
      squeezeStartRef.current.corner,
      dx,
      dy,
      rect?.width || 220,
      rect?.height || 340
    );
    revealPercentRef.current = pct;
    setRevealPercent(pct);
    if (pct >= 72) {
      completeReveal();
    }
  };

  const handleSqueezeEnd = () => {
    if (!isSqueezing) return;
    setIsSqueezing(false);
    // 使用 ref 避免快速滑動放開時讀到尚未 commit 的舊 state 而意外彈回
    if (revealPercentRef.current >= 45) {
      completeReveal();
    } else {
      revealPercentRef.current = 0;
      setRevealPercent(0);
    }
  };

  const handleNextCard = () => {
    setShowCelebration('none');
    if (currentIdx + 1 < currentBatchPrizes.length) {
      setIsChanging(true);
      revealPercentRef.current = 0;
      setRevealPercent(0);
      setPeelCorner('bottom');
      setCurrentIdx((prev) => prev + 1);
      window.setTimeout(() => setIsChanging(false), 120);
    } else {
      setStage('summary');
    }
  };

  // === 階段 1：確認開抽（暗黑曜石 × 香檳金精煉確認艙，適用初／中／高級三難度） ===
  if (stage === 'confirm') {
    const isBeginnerModal = !singleDrawOnly && tierLabel.includes('B');
    const difficultyTag = singleDrawOnly
      ? { label: '高級・決戰場', cls: 'border-rose-400/45 bg-rose-500/15 text-rose-200' }
      : isBeginnerModal
      ? { label: '初級・小資場', cls: 'border-cyan-300/40 bg-cyan-400/12 text-cyan-200' }
      : { label: '中級・經典場', cls: 'border-amber-300/40 bg-amber-400/12 text-[#FDE68A]' };
    const isInsufficient = userPoints !== null && userPoints < totalCost;
    const afterBalance = userPoints !== null ? Math.max(0, userPoints - totalCost) : null;
    const perDrawEnergy = energyPerMiss ?? Math.round(singlePrice * (energyRatePct / 100));

    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-md">
        <div
          className={`relative flex max-h-[92dvh] w-full ${
            selectedCardProbs.length > 0 ? 'max-w-[500px]' : 'max-w-sm'
          } flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0a0f1c] shadow-[0_28px_80px_rgba(0,0,0,0.92)]`}
        >
          {/* 頂部香檳金極細光線 */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/85 to-transparent z-20" />

          {/* 1. 精簡頂部標題列（帶難度徽章） */}
          <div className="relative flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 sm:px-5 py-3.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600 shrink-0" aria-hidden="true" />
              <span className="text-sm sm:text-base font-black text-white tracking-wide truncate">
                確認開抽
              </span>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${difficultyTag.cls}`}>
                {difficultyTag.label}
              </span>
            </div>
            {!submitting && (
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉視窗"
                className="rounded-lg p-1 text-slate-400 [@media(hover:hover)]:hover:bg-white/[0.06] [@media(hover:hover)]:hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            )}
          </div>

          {/* 2. 中央目標大獎展台（去框降噪，放大球卡實圖） */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-3">
            {selectedCardProbs.length === 0 ? (
              <div className="flex justify-center py-2">
                <div className="w-[152px] shrink-0">
                  <WishPackFoilCard
                    sport={sport}
                    topCard={topCard}
                    selectedCount={selectedCount}
                    singlePrice={singlePrice}
                    probAPct={probAPct}
                    tierLabel={tierLabel}
                    clickable={false}
                    compact
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-bold text-slate-200">
                    目標大獎
                    <span className="ml-1.5 font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                      {selectedCardProbs.length} 張
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] tabular-nums">
                    {singleDrawOnly ? '100% 池內出卡' : `總命中率 ${probAPct.toFixed(2)}%`}
                  </span>
                </div>

                <div
                  className={`max-h-[248px] sm:max-h-[272px] overflow-y-auto overscroll-contain grid gap-2.5 pr-0.5 content-start ${
                    selectedCardProbs.length === 1
                      ? 'grid-cols-1'
                      : selectedCardProbs.length === 2
                      ? 'grid-cols-2 max-w-[340px] mx-auto w-full'
                      : selectedCardProbs.length === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-3 sm:grid-cols-4'
                  }`}
                >
                  {selectedCardProbs.map((item) => {
                    const matched = selectedCards.find((c) => c.id === item.cardId);
                    const imgUrl = matched?.imageUrl || '';
                    return (
                      <div
                        key={item.cardId}
                        className={`relative flex flex-col items-center rounded-xl border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-black/35 p-2 ${
                          selectedCardProbs.length === 1 ? 'w-[164px] mx-auto' : ''
                        }`}
                      >
                        {(singleDrawOnly || isBeginnerModal) && matched?.rewardTier && (
                          <span
                            className={`absolute top-1.5 left-1.5 z-10 rounded px-1.5 py-[1px] text-[8.5px] font-black border backdrop-blur-md ${
                              matched.rewardTier === 'C'
                                ? 'bg-[#0a0f1c]/85 border-emerald-400/45 text-emerald-300'
                                : matched.rewardTier === 'B'
                                ? 'bg-[#0a0f1c]/85 border-cyan-300/45 text-cyan-200'
                                : 'bg-[#0a0f1c]/85 border-amber-300/50 text-[#FDE68A]'
                            }`}
                          >
                            {matched.rewardTier}賞
                          </span>
                        )}
                        <div className="aspect-[3/4] w-full flex items-center justify-center overflow-hidden">
                          {imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={item.title}
                              className="h-full w-full object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.75)]"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const el = e.currentTarget;
                                if (!el.dataset.fb) {
                                  el.dataset.fb = '1';
                                  el.src = PLACEHOLDER_CARD_IMAGE;
                                }
                              }}
                            />
                          ) : (
                            <Sparkles className="h-5 w-5 text-amber-300/30" />
                          )}
                        </div>
                        <div className="mt-2 w-full pt-1.5 border-t border-white/[0.06] text-center leading-tight tabular-nums">
                          <div className="truncate text-[10.5px] font-medium text-slate-300">
                            NT${item.value.toLocaleString()}
                          </div>
                          <div className="mt-0.5 font-numbers text-xs sm:text-[13px] font-black text-[#FDE68A]">
                            {(item.probability * 100).toFixed(singleDrawOnly ? 0 : 2)}%
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 抽數切換（初／中級：1 / 3 / 10 抽，折扣內嵌不撞框；高級：精簡單抽說明） */}
            {singleDrawOnly ? (
              <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px]">
                <span className="font-bold text-[#FDE68A]">直球對決・單抽限定</span>
                <span className="text-slate-400">全池皆自選實卡（無 D 賞）</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {([1, 3, 10] as const).map((cnt) => {
                  const discounted = getWishDrawTotalCost(singlePrice, cnt);
                  const discountLabel = getWishDrawDiscountLabel(cnt);
                  const insufficient = userPoints !== null && userPoints < discounted;
                  const isActiveCount = drawCount === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setDrawCount(cnt)}
                      className={`relative rounded-xl border px-2 py-2.5 text-center transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out-expo active:scale-[0.97] cursor-pointer ${
                        isActiveCount
                          ? 'border-amber-300/75 bg-gradient-to-b from-amber-300/[0.16] to-amber-400/[0.04] shadow-[inset_0_1px_0_rgba(255,251,235,0.28),0_6px_18px_rgba(245,158,11,0.14)]'
                          : 'border-white/[0.08] bg-white/[0.03] [@media(hover:hover)]:hover:border-white/20 [@media(hover:hover)]:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span className={`text-xs sm:text-sm font-black ${isActiveCount ? 'text-[#FDE68A]' : 'text-white'}`}>
                          {cnt} 抽
                        </span>
                        {discountLabel && (
                          <span className="rounded-full bg-amber-300/20 border border-amber-300/40 px-1.5 py-[1px] text-[9px] font-black text-[#FDE68A] leading-none">
                            {discountLabel}
                          </span>
                        )}
                      </div>
                      <div
                        className={`mt-1 font-numbers text-[11px] font-bold tabular-nums ${
                          insufficient
                            ? 'text-rose-400'
                            : isActiveCount
                            ? 'text-amber-100'
                            : 'text-slate-400'
                        }`}
                      >
                        {discounted.toLocaleString()} 鑽
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. 精簡結帳艙（消耗＋開抽後餘額＋合規勾選＋金箔主按鈕） */}
          <div className="relative z-10 border-t border-white/[0.08] bg-black/45 px-4 sm:px-5 py-3.5 space-y-2.5 shrink-0">
            {/* 消耗與餘額預覽 */}
            <div className="space-y-1.5 tabular-nums">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-slate-400">本次消耗</span>
                <div className="flex items-baseline gap-1.5 flex-wrap justify-end">
                  <span className="inline-flex items-center gap-1 font-numbers text-base sm:text-lg font-black text-[#FDE68A] leading-none">
                    <Gem className="h-3.5 w-3.5 text-cyan-300 shrink-0 self-center" />
                    <span>{totalCost.toLocaleString()} 鑽</span>
                  </span>
                  {userPoints !== null && (
                    <span className={`text-[11px] font-medium ${isInsufficient ? 'text-rose-400 font-bold' : 'text-slate-400'}`}>
                      {isInsufficient
                        ? `· 餘額不足（剩 ${userPoints.toLocaleString()}）`
                        : `· 餘額 ${userPoints.toLocaleString()} → ${afterBalance?.toLocaleString()}`}
                    </span>
                  )}
                </div>
              </div>

              {!singleDrawOnly && perDrawEnergy > 0 && (
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 text-emerald-300/90 font-medium">
                    <Zap className="h-3 w-3 text-amber-300 shrink-0" />
                    <span>未中大獎保底回饋 {Math.round(energyRatePct)}% P+ 紅利</span>
                  </span>
                  <span className="font-mono font-bold text-[#FDE68A]">
                    +{perDrawEnergy.toLocaleString()} P+ / 抽
                  </span>
                </div>
              )}
            </div>

            {/* 開抽前合規勾選列（去除多餘厚框，整合條款摘要連結） */}
            <button
              type="button"
              role="checkbox"
              aria-checked={agreedTerms}
              onClick={() => {
                setAgreedTerms((prev) => !prev);
                setHighlightTermsError(false);
              }}
              className={`w-full flex items-start gap-2 rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer select-none border ${
                highlightTermsError && !agreedTerms
                  ? 'bg-rose-500/10 border-rose-400/50'
                  : agreedTerms
                  ? 'bg-transparent border-transparent'
                  : 'bg-white/[0.025] border-white/[0.07] [@media(hover:hover)]:hover:border-amber-300/35'
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded-[5px] flex items-center justify-center border transition-colors shrink-0 ${
                  agreedTerms
                    ? 'bg-[#FDE68A] border-[#FDE68A] text-[#120d02]'
                    : highlightTermsError
                    ? 'bg-rose-500/15 border-rose-400 text-transparent'
                    : 'bg-white/[0.04] border-amber-300/50 text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span className="text-[10.5px] text-slate-300 leading-snug">
                我已滿 18 歲並同意{' '}
                <Link
                  href="/legal"
                  target="_blank"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[#FDE68A] underline underline-offset-2 font-semibold"
                >
                  服務條款
                </Link>
                {' · '}
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowLegalTerms(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowLegalTerms(true);
                    }
                  }}
                  className="text-amber-200/90 underline underline-offset-2 font-semibold [@media(hover:hover)]:hover:text-[#FDE68A]"
                >
                  條款摘要
                </span>
                <span className="text-slate-400">（數位開抽不適用 7 日鑑賞期）</span>
                {highlightTermsError && !agreedTerms && (
                  <span className="block text-[10.5px] font-bold text-rose-400 mt-0.5">
                    請先勾選同意條款以繼續開抽
                  </span>
                )}
              </span>
            </button>

            {/* 主行動按鈕 */}
            {isInsufficient && userPoints !== null ? (
              <button
                type="button"
                onClick={() => onGoTopUp?.(Math.max(0, totalCost - userPoints))}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-rose-500 via-rose-500 to-amber-500 text-xs sm:text-sm font-black text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_24px_rgba(244,63,94,0.3)] [@media(hover:hover)]:hover:brightness-110 active:scale-[0.98] transition-[transform,filter] duration-150 ease-out-expo flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
              >
                <Gem className="h-4 w-4 text-white shrink-0" />
                <span>餘額不足（差 {(totalCost - userPoints).toLocaleString()} 鑽）· 立即儲值</span>
                <ArrowRight className="h-4 w-4 stroke-[2.5] shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleConfirmDraw(drawCount)}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-xs sm:text-sm font-black text-[#120d02] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_10px_28px_rgba(245,158,11,0.34)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.98] disabled:opacity-50 transition-[transform,filter,box-shadow] duration-150 ease-out-expo flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>SHA-256 加密開獎中…</span>
                  </>
                ) : (
                  <>
                    <span>確認開抽 · {drawCount} 抽（{totalCost.toLocaleString()} 鑽）</span>
                    <ArrowRight className="h-4 w-4 stroke-[2.5]" />
                  </>
                )}
              </button>
            )}

            <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
              <ShieldCheck className="h-3 w-3 text-emerald-400 shrink-0" />
              <span>每抽獨立隨機 · SHA-256 公開公平驗證</span>
            </div>
          </div>
        </div>

        {/* 獨立置中法律條款彈窗 */}
        {showLegalTerms && (
          <div
            onClick={() => setShowLegalTerms(false)}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-amber-300/40 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.95)] space-y-3"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <h3 className="text-sm font-bold text-[#FDE68A]">
                  自選卡池服務條款與機率免責聲明
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLegalTerms(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[55vh] overflow-y-auto space-y-2.5 text-xs text-slate-300 leading-relaxed pr-1">
                <p>1. <strong className="text-white">獨立機率與公開驗證</strong>：本服務每抽皆為獨立隨機開獎，全程採用 SHA-256 伺服器加密種子與 Provably Fair 公開雜湊驗證，所有機率皆依實際卡片估值即時運算公開。</p>
                <p>2. <strong className="text-white">無七日鑑賞期聲明</strong>：依《消費者保護法》第 19 條及「通訊交易解除權合理例外情事適用準則」，本商品屬「非以有形媒介提供之數位內容或一經提供即為完成之線上服務」，點擊確認開抽並完成開獎後即視為履約完成，恕不接受撤銷或退還鑽石。</p>
                <p>3. <strong className="text-white">實體卡片與庫存保護</strong>：因本玩法為多人即時獨立抽卡，若多筆交易同時命中最後一張庫存，系統將以伺服器交易順序為準並自動退還未成交項目之鑽石或紅利，不影響其他已成交獎項。</p>
                <p>4. <strong className="text-white">P+ 紅利回饋</strong>：依會員等級鑽石消費所回饋之 P+ 紅利點數為平台贈與之會員禮遇，限於本平台站內兌換卡片或獎品，不得要求折換現金。</p>
              </div>
              <button
                type="button"
                onClick={() => setShowLegalTerms(false)}
                className="w-full rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] cursor-pointer"
              >
                我已閱讀並了解
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // === 階段 2 / 3 / 4：與 /draw/open 100% 同款全螢幕 P+CARDER 舞台 ===
  const isRevealed = revealPercent >= 100;

  const cumulativeHitCounts = new Map<string, number>();
  for (const o of cumulativeOutcomes) {
    if (o.cardId && !o.isPoints) {
      cumulativeHitCounts.set(o.cardId, (cumulativeHitCounts.get(o.cardId) || 0) + 1);
    }
  }
  const anyTargetDepleted = selectedCards.some((c) => {
    const stock = Number(c.stock ?? 1);
    if (stock < 0) return false;
    return (cumulativeHitCounts.get(c.id) || 0) >= stock;
  });

  const allTargetWon = result?.stoppedEarlyReason === 'ALL_TARGET_WON' || anyTargetDepleted;
  const disableRedraw = singleDrawOnly || allTargetWon;

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col justify-between items-center h-[100dvh] max-h-[100dvh] w-screen p-2 sm:p-4 overflow-hidden overscroll-none ${stage === 'reveal' ? 'touch-none' : 'touch-pan-x'} select-none text-white`}
      style={{
        backgroundImage: `url("${DRAW_STAGE_BG}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      {/* 與 /draw/open 完全一致的深色景深遮罩 + ABCD 賞別閃光特效 */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[5]" />
      <CelebrationVFX type={showCelebration} />

      {/* 頂部導覽列（撕包階段隱藏，避免與 CloveSummoningAnimation 內建頂欄重疊；中央顯示所剩鑽石與 P+ 紅利） */}
      {stage !== 'tear' && (
        <div className="w-full max-w-4xl mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2 z-[30] shrink-0 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0a0f1c]/85 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回</span>
            </button>
          </div>

          {/* 中央即時餘額膠囊：所剩鑽石 + P+ 紅利 */}
          <div className="inline-flex items-center gap-2.5 sm:gap-3.5 px-3.5 py-1.5 rounded-full bg-[#0a0f1c]/90 backdrop-blur-md border border-amber-300/30 text-xs font-bold tabular-nums shadow-[0_8px_24px_rgba(0,0,0,0.6)]">
            <span className="inline-flex items-center gap-1 text-white">
              <Gem className="w-3.5 h-3.5 text-cyan-300" />
              <span>{userPoints !== null ? userPoints.toLocaleString() : '--'}</span>
            </span>
            <span className="h-3 w-px bg-white/15" aria-hidden="true" />
            <span className="inline-flex items-center gap-1 text-[#FDE68A]">
              <span className="text-[10px] font-black px-1 py-0.2 rounded bg-amber-400/20 border border-amber-300/35">P+</span>
              <span>{userBonusPoints !== null ? userBonusPoints.toLocaleString() : '--'}</span>
            </span>
          </div>

          <div className="flex justify-end">
            {stage !== 'summary' && (
              <button
                type="button"
                onClick={() => {
                  setShowCelebration('none');
                  setStage('summary');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black shadow-[0_4px_18px_rgba(251,191,36,0.35)] hover:brightness-105 transition cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-[#120d02]" />
                <span>跳過</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 中央主舞台（固定一屏不可往下滑） */}
      <div className="relative z-20 flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden py-1">
        {/* === 階段 2：全螢幕 CloveSummoningAnimation 撕包 === */}
        {stage === 'tear' && result && (
          <CloveSummoningAnimation
            highestRarity="common"
            drawCount={result.outcomes.length}
            poolName="自選卡池"
            hybridTier="D"
            forceStarlightPack
            packTitleOverride="WISH PACK"
            onAnimationComplete={() => setStage('reveal')}
          />
        )}

        {/* === 階段 3：全螢幕 RevealComponent 咪牌翻卡（100% 同款） === */}
        {stage === 'reveal' && currentPrize && (
          <div className="flex flex-col items-center justify-center gap-2.5 sm:gap-3 w-full max-w-md px-3">
            {/* 上方資訊（翻開後顯示 第 X / N 項 + 卡名 + 賞別膠囊） */}
            {isRevealed && (
              <div className="text-center space-y-1 animate-fade-in-up">
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  第 {currentIdx + 1} / {currentBatchPrizes.length} 項
                </div>
                <div className="text-base sm:text-lg font-black text-white leading-snug">
                  {currentPrize.name}
                </div>
                <div className="inline-flex items-center gap-2">
                  <span className="rounded-full bg-[#0a0f1c]/90 border border-white/20 px-3 py-0.5 text-xs font-black text-[#FDE68A]">
                    {currentPrize.tier} 賞
                  </span>
                </div>
              </div>
            )}

            {/* 官方同款 RevealComponent + A/B/C/D 賞雙層能量衝擊波閃光（依視窗高度自動限幅防止撞到底部操作列） */}
            <div className="relative w-[min(205px,58vw,34dvh)] sm:w-[min(225px,35dvh)] md:w-[min(245px,35dvh)] flex items-center justify-center">
              {isRevealed && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0.9 }}
                    animate={{ scale: [0.8, 2.2], opacity: [0.9, 0] }}
                    transition={{
                      duration: 1.1,
                      ease: 'easeOut',
                      repeat: currentPrize.tier === 'A' || currentPrize.tier === 'B' ? 2 : 1,
                      repeatDelay: 0.35,
                    }}
                    className={`absolute w-full h-full rounded-[2.2rem] border-2 transform-gpu will-change-transform ${
                      currentPrize.tier === 'B'
                        ? 'border-slate-200 shadow-[0_0_24px_rgba(226,232,240,0.7)]'
                        : currentPrize.tier === 'C'
                        ? 'border-amber-600 shadow-[0_0_22px_rgba(217,119,6,0.65)]'
                        : currentPrize.tier === 'D'
                        ? 'border-white shadow-[0_0_20px_rgba(255,255,255,0.55)]'
                        : 'border-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.75)]'
                    }`}
                  />
                  {(currentPrize.tier === 'A' || currentPrize.tier === 'B') && (
                    <motion.div
                      initial={{ scale: 0.8, opacity: 0.7 }}
                      animate={{ scale: [0.8, 2.6], opacity: [0.7, 0] }}
                      transition={{ duration: 1.25, ease: 'easeOut', delay: 0.2, repeat: 2, repeatDelay: 0.35 }}
                      className={`absolute w-full h-full rounded-[2.8rem] border transform-gpu will-change-transform ${
                        currentPrize.tier === 'B'
                          ? 'border-slate-300 shadow-[0_0_28px_rgba(203,213,225,0.5)]'
                          : 'border-yellow-200 shadow-[0_0_32px_rgba(245,158,11,0.55)]'
                      }`}
                    />
                  )}
                </div>
              )}
              <div className="relative z-10 w-full">
                <RevealComponent
                  currentPrize={currentPrize}
                  step={isRevealed ? 'revealing' : 'ready-to-reveal'}
                  isChanging={isChanging}
                  isSqueezing={isSqueezing}
                  revealPercent={revealPercent}
                  peelCorner={peelCorner}
                  rarityVisuals={rarityVisuals}
                  pointPrizeRarityStyles={pointPrizeRarityStyles}
                  handleSqueezeStart={handleSqueezeStart}
                  handleSqueezeMove={handleSqueezeMove}
                  handleSqueezeEnd={handleSqueezeEnd}
                  completeReveal={completeReveal}
                  squeezeRef={squeezeRef}
                />
              </div>
            </div>
          </div>
        )}

        {/* === 階段 4：全螢幕 DrawResults 戰利品總結（累計本次所有連抽） === */}
        {stage === 'summary' && result && (
          <div className="w-full max-w-5xl flex flex-col items-center gap-4 px-2">
            <div className="text-center space-y-1">
              <div className="text-xl sm:text-2xl font-black text-white">
                開卡戰利品總結（共 {allSessionPrizes.length} 項）
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-amber-400/10 px-4 py-1 text-xs font-bold text-[#FDE68A] tabular-nums">
                <Zap className="w-3.5 h-3.5 text-amber-300" />
                <span>本次累計 P+ 紅利回饋 +{cumulativeEnergyGained.toLocaleString()}</span>
                <span className="text-slate-400">｜</span>
                <span>目前 P+ 紅利 {result.wishEnergy.toLocaleString()}</span>
              </div>
            </div>

            <DrawResults
              sessionPrizes={allSessionPrizes}
              pointPrizeRarityStyles={pointPrizeRarityStyles}
              setPreviewCard={setPreviewCard}
            />
          </div>
        )}
      </div>

      {/* 底部操作面板（z-30 浮於景深遮罩之上，與 /draw/open 完全一致） */}
      {((stage === 'reveal' && isRevealed) || stage === 'summary') && (
        <div className="relative z-30 w-full max-w-md mx-auto shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="rounded-2xl border border-amber-300/30 bg-[#0a0f1c]/90 backdrop-blur-xl p-3 shadow-[0_16px_48px_rgba(0,0,0,0.85)] space-y-2.5">
            {stage === 'reveal' && currentIdx + 1 < currentBatchPrizes.length ? (
              <button
                type="button"
                onClick={handleNextCard}
                className="w-full rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-3 text-sm font-black text-[#120d02] hover:brightness-105 cursor-pointer"
              >
                下一張（{currentIdx + 2} / {currentBatchPrizes.length}）→
              </button>
            ) : (
              <>
                {/* 第一排：一般場顯示 1/3/10 連抽；高級單抽限定場或目標大獎全數抱走時直接引導返回重配 */}
                {!disableRedraw && (
                  <div className="grid grid-cols-3 gap-2">
                    {([1, 3, 10] as const).map((cnt) => {
                      const isTen = cnt === 10;
                      const discounted = getWishDrawTotalCost(singlePrice, cnt);
                      const discountLabel = getWishDrawDiscountLabel(cnt);
                      const insufficient = userPoints !== null && userPoints < discounted;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            if (insufficient) {
                              onGoTopUp?.(userPoints !== null ? Math.max(0, discounted - userPoints) : discounted);
                              return;
                            }
                            setPendingRedrawCount(cnt);
                          }}
                          className={`relative rounded-xl py-2 px-2 text-center transition disabled:opacity-50 cursor-pointer ${
                            insufficient
                              ? 'border border-rose-400/40 bg-rose-950/40 text-rose-200 hover:bg-rose-900/50 font-bold'
                              : isTen
                              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-md'
                              : 'border border-white/10 bg-white/[0.04] text-white hover:border-amber-300/40 font-bold'
                          }`}
                        >
                          {discountLabel && !insufficient && (
                            <span
                              className={`absolute -top-2 right-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-black shadow-sm leading-none ${
                                isTen
                                  ? 'bg-[#120d02] text-[#FDE68A] border border-amber-300/50'
                                  : 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                              }`}
                            >
                              {discountLabel}
                            </span>
                          )}
                          <div className="text-xs sm:text-sm">
                            {insufficient ? '前往儲值' : cnt === 1 ? '1 抽' : `${cnt} 連抽`}
                          </div>
                          <div className={`mt-0.5 text-[11px] tabular-nums flex items-center justify-center gap-0.5 ${insufficient ? 'text-rose-300' : isTen ? 'text-[#120d02]' : 'text-amber-200'}`}>
                            <Gem className={`w-3 h-3 ${insufficient ? 'text-rose-300' : isTen ? 'text-sky-700' : 'text-cyan-300'}`} />
                            <span>{discounted.toLocaleString()}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 中出 A 賞／B 賞實體大獎時：一鍵生成 9:16 黑金炫耀戰績圖 */}
                {bestWishShareHit && (
                  <VictoryShareCardButton
                    className="w-full h-9"
                    label="📸 儲存 9:16 大獎炫耀戰績圖"
                    options={{
                      cardName: bestWishShareHit.title || '自選卡池典藏神卡',
                      imageUrl: bestWishShareHit.imageUrl,
                      tierLabel: bestWishShareHit.tier === 'A' ? '自選 A 賞爆擊' : '自選 B 賞大獎',
                      cardValue: Number(bestWishShareHit.value || 0),
                      singleDrawCost: Number(singlePrice || 0),
                      poolName: '自選卡池',
                      playerName: userProfile?.username || user?.displayName || 'P+ 藏家',
                      memberNo: extractMemberCode(userProfile),
                      inviteCode: userProfile?.inviteCode,
                    }}
                  />
                )}

                {/* 第二排：返回卡池 / 查看本次總結（或前往收藏庫） */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className={`rounded-xl py-2.5 text-xs font-bold cursor-pointer ${
                      disableRedraw
                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-md'
                        : 'border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    {disableRedraw ? '返回重新組包' : '返回自選卡池'}
                  </button>
                  {stage === 'reveal' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCelebration('none');
                        setStage('summary');
                      }}
                      className="rounded-xl border border-amber-300/35 bg-amber-400/10 py-2.5 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20 cursor-pointer"
                    >
                      查看本次總結
                    </button>
                  ) : (
                    <Link
                      href="/collection"
                      onClick={onClose}
                      className="rounded-xl border border-amber-300/35 bg-amber-400/10 py-2.5 text-center text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20"
                    >
                      前往收藏庫
                    </Link>
                  )}
                </div>

                {/* 極簡公平驗證小標章（隨時可查驗 SHA-256 與 Base 公鏈存證） */}
                <div className="flex items-center justify-center pt-0.5">
                  <Link
                    href="/fairness"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-400 hover:text-[#FDE68A] transition-colors"
                  >
                    <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>已通過 SHA-256 公平驗證・查看公鏈存證</span>
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 防誤觸：許願卡包再來一抽／連抽二次確認彈窗 */}
      {pendingRedrawCount && (() => {
        const discounted = getWishDrawTotalCost(singlePrice, pendingRedrawCount);
        const discountLabel = getWishDrawDiscountLabel(pendingRedrawCount);
        return (
          <div
            onClick={() => setPendingRedrawCount(null)}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-amber-300/45 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.92)] space-y-4 text-center"
            >
              <div className="space-y-1">
                <div className="text-sm font-black text-[#FDE68A]">確認再次開抽？</div>
                <div className="text-xs text-slate-400">自選卡池</div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3 space-y-1.5 text-xs tabular-nums">
                <div className="flex items-center justify-between text-slate-300">
                  <span>本次抽數</span>
                  <span className="font-bold text-white">
                    {pendingRedrawCount} 抽{discountLabel ? `（${discountLabel}）` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300 border-t border-white/[0.08] pt-1.5">
                  <span>消耗鑽石</span>
                  <span className="text-sm font-black text-[#FDE68A]">
                    {discounted.toLocaleString()} 鑽
                  </span>
                </div>
                {userPoints !== null && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>目前餘額</span>
                    <span>{userPoints.toLocaleString()} 鑽</span>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRedrawCount(null)}
                  className="rounded-xl border border-white/15 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    const cnt = pendingRedrawCount;
                    setPendingRedrawCount(null);
                    handleConfirmDraw(cnt);
                  }}
                  className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  確認開抽
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 點擊戰利品放大預覽 */}
      {previewCard && (
        <div
          onClick={() => setPreviewCard(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm cursor-pointer"
        >
          <div className="max-w-xs w-full rounded-2xl border border-amber-300/40 bg-[#0a0f1c] p-4 text-center space-y-2">
            {previewCard.imageUrl ? (
              <img
                src={previewCard.imageUrl}
                alt={previewCard.name}
                className="w-full max-h-[55vh] object-contain rounded-xl"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const el = e.currentTarget;
                  if (!el.dataset.fb) {
                    el.dataset.fb = '1';
                    el.src = PLACEHOLDER_CARD_IMAGE;
                  }
                }}
              />
            ) : (
              <div className="py-12 text-amber-200 font-bold">{previewCard.name}</div>
            )}
            <div className="text-sm font-bold text-white">{previewCard.name}</div>
            <div className="text-xs font-bold text-amber-200 tabular-nums">
              {previewCard.isPoints
                ? `${Number(previewCard.points || previewCard.value || 10).toLocaleString()} 鑽（普/特卡點數）`
                : `NT$${Number(previewCard.value || 0).toLocaleString()}`}
            </div>
          </div>
        </div>
      )}
      {/* 連抽／再來一抽即時讀取動畫遮罩（避免等待 API 回應時畫面看似卡住） */}
      {submitting && (
        <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/80 backdrop-blur-md">
          <div className="relative flex flex-col items-center gap-4 rounded-2xl border border-amber-300/40 bg-[#0a0f1c]/95 px-8 py-6 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
            <div className="relative flex h-14 w-14 items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-amber-300/20" />
              <div className="absolute inset-0 rounded-full border-2 border-t-[#FDE68A] border-r-amber-400/70 animate-spin" />
              <Sparkles className="h-5 w-5 text-[#FDE68A] animate-pulse" />
            </div>
            <div className="text-center space-y-1">
              <div className="text-sm font-black text-[#FDE68A] tracking-wide">
                正在密封專屬卡包...
              </div>
              <div className="text-[11px] text-slate-400">
                SHA-256 伺服器加密開獎中，請稍候片刻
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
