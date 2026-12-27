'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { ArrowLeft, Check, Gem, Loader2, Sparkles, X, Zap } from 'lucide-react';
import { doc } from 'firebase/firestore';
import { useUser, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import {
  CURRENT_TERMS_VERSION,
  hasLocalLegalConsent,
  setLocalLegalConsent,
  submitUserLegalConsent,
} from '@/lib/legal-consent';
import { WishPackFoilCard } from './WishPackFoilCard';
import { getWishDrawDiscountLabel, getWishDrawTotalCost } from '@/lib/wish-pack-math';
import { CloveSummoningAnimation } from '@/components/draw/CloveSummoningAnimation';
import { RevealComponent } from '@/components/draw/RevealComponent';
import { DrawResults } from '@/components/draw/DrawResults';
import { CelebrationVFX } from '@/components/draw/CelebrationVFX';
import { VictoryShareCardButton } from '@/components/draw/VictoryShareCardButton';
import { extractMemberCode } from '@/lib/member-number';
import { rarityVisuals, pointPrizeRarityStyles } from '@/lib/draw-constants';
import {
  type PeelCorner,
  detectPeelCorner,
  detectPeelDirectionFromSwipe,
  computeCornerPeelPercent,
} from '@/lib/corner-peel';
import type { HybridTierCode } from '@/types/draw';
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
  const userProfileRef = useMemoFirebase(
    () => (firestore && user && open ? doc(firestore, 'users', user.uid) : null),
    [firestore, user, open]
  );
  const { data: userProfile } = useDoc<any>(userProfileRef);
  const hasSavedLegalConsent = Boolean(
    user &&
      (userProfile?.termsAcceptedVersion === CURRENT_TERMS_VERSION || hasLocalLegalConsent(user.uid))
  );
  const [agreedTerms, setAgreedTerms] = useState(false);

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
      setRevealPercent(0);
      setPeelCorner('bottom');
      setShowCelebration('none');
      setIsSqueezing(false);
      setIsChanging(false);
      setPreviewCard(null);
      setPendingRedrawCount(null);
      setShowLegalTerms(false);
      setAgreedTerms(hasSavedLegalConsent);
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

  // 取得本次最高價值 A 賞／B 賞大獎供 9:16 炫耀戰績圖使用
  const bestWishShareHit = useMemo(() => {
    const bigHits = cumulativeOutcomes.filter(
      (o) => !o.isPoints && (o.tier === 'A' || o.tier === 'B')
    );
    if (bigHits.length === 0) return null;
    return [...bigHits].sort((a, b) => {
      const aRank = a.tier === 'A' ? 2 : 1;
      const bRank = b.tier === 'A' ? 2 : 1;
      if (aRank !== bRank) return bRank - aRank;
      return Number(b.value || 0) - Number(a.value || 0);
    })[0];
  }, [cumulativeOutcomes]);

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
    try {
      confetti({
        particleCount: 90,
        spread: 75,
        origin: { y: 0.55 },
        colors: ['#FDE68A', '#F59E0B', '#38BDF8', '#FFFFFF'],
      });
    } catch {
      // ignore
    }
  };

  const handleConfirmDraw = async (countToDraw: 1 | 3 | 10 = drawCount) => {
    if (submittingRef.current) return;
    if (!agreedTerms) return;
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

  // 與 /draw/open 完全一致的全方位 8 向滑動咪牌（上下左右＋四角）+ 輕觸翻牌 + ABCD 閃光特效
  const completeReveal = () => {
    setIsSqueezing(false);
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
    if (revealPercent >= 100) return;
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
    if (!isSqueezing || !squeezeStartRef.current || revealPercent >= 100) return;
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
    setRevealPercent(pct);
    if (pct >= 72) {
      completeReveal();
    }
  };

  const handleSqueezeEnd = () => {
    if (!isSqueezing) return;
    setIsSqueezing(false);
    // 防誤觸：必須實際滑動咪牌達 45% 以上才翻開，單純輕點不會直接翻開
    if (revealPercent >= 45) {
      completeReveal();
    } else {
      setRevealPercent(0);
    }
  };

  const handleNextCard = () => {
    setShowCelebration('none');
    if (currentIdx + 1 < currentBatchPrizes.length) {
      setIsChanging(true);
      setRevealPercent(0);
      setPeelCorner('bottom');
      setCurrentIdx((prev) => prev + 1);
      window.setTimeout(() => setIsChanging(false), 120);
    } else {
      setStage('summary');
    }
  };

  // === 階段 1：確認開抽（輕巧確認框） ===
  if (stage === 'confirm') {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3 sm:p-4 backdrop-blur-md">
        <div
          className={`relative flex max-h-[94vh] w-full ${
            selectedCardProbs.length > 0 ? 'max-w-xl' : 'max-w-sm'
          } flex-col overflow-hidden rounded-2xl border border-amber-300/40 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#060912] shadow-[0_28px_80px_rgba(0,0,0,0.95)]`}
        >
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>確認開抽專屬許願卡包</span>
            </div>
            {!submitting && (
              <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            )}
          </div>

          <div className="overflow-y-auto p-3 sm:p-4 flex flex-col items-center gap-2.5 sm:gap-3">
            <div className={`w-full flex flex-row items-stretch gap-2.5 sm:gap-3.5 ${selectedCardProbs.length === 0 ? 'justify-center' : ''}`}>
              {/* 有自選卡片時，全裝置皆隱藏左側卡包，把完整寬度留給目標大獎卡片展示 */}
              {selectedCardProbs.length === 0 && (
                <div className="shrink-0 flex items-center justify-center">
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
              )}

              {selectedCardProbs.length > 0 && (
                <div className="flex-1 min-w-0 flex flex-col rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 sm:p-3">
                  <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-white/[0.08] text-xs gap-1">
                    <span className="font-bold text-amber-200 truncate">
                      目標大獎（{selectedCardProbs.length}張）
                    </span>
                    <span className="text-xs font-black text-[#FDE68A] tabular-nums shrink-0">
                      總機率 {probAPct.toFixed(2)}%
                    </span>
                  </div>
                  <div
                    className={`flex-1 max-h-[260px] sm:max-h-[280px] overflow-y-auto grid gap-2 pr-0.5 content-start ${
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
                          className={`flex flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-black/40 p-1.5 ${
                            selectedCardProbs.length === 1 ? 'w-[156px] mx-auto' : ''
                          }`}
                        >
                          <div className="aspect-[3/4] w-full rounded bg-white/[0.02] flex items-center justify-center overflow-hidden">
                            {imgUrl ? (
                              <img
                                src={imgUrl}
                                alt={item.title}
                                className="h-full w-full object-contain"
                                loading="lazy"
                              />
                            ) : (
                              <Sparkles className="h-4 w-4 text-amber-300/30" />
                            )}
                          </div>
                          <div className="mt-1.5 text-center leading-tight tabular-nums">
                            <div className="truncate text-[10.5px] font-semibold text-slate-200">
                              NT${item.value.toLocaleString()}
                            </div>
                            <div className="mt-0.5 text-xs font-black text-[#FDE68A]">
                              {(item.probability * 100).toFixed(2)}%
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="w-full space-y-2.5">
              {singleDrawOnly ? (
                <div className="flex items-center justify-between rounded-xl border border-amber-300/35 bg-amber-400/10 px-3.5 py-2 text-xs">
                  <span className="font-bold text-[#FDE68A]">高階自選實卡池・單抽限定</span>
                  <span className="text-[11px] font-semibold text-slate-300">全池僅含自選 A＋B 賞實卡</span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {([1, 3, 10] as const).map((cnt) => {
                    const discounted = getWishDrawTotalCost(singlePrice, cnt);
                    const discountLabel = getWishDrawDiscountLabel(cnt);
                    const insufficient = userPoints !== null && userPoints < discounted;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setDrawCount(cnt)}
                        className={`relative rounded-xl border py-2 text-center transition cursor-pointer ${
                          drawCount === cnt
                            ? 'border-amber-300 bg-amber-400/20 text-[#FDE68A]'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                        } ${insufficient ? 'opacity-75' : ''}`}
                      >
                        {discountLabel && (
                          <span className="absolute -top-2 right-1.5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-1.5 py-0.5 text-[9px] font-black text-[#120d02] shadow-sm leading-none">
                            {discountLabel}
                          </span>
                        )}
                        <div className="text-xs sm:text-sm font-black">{cnt} 抽</div>
                        <div className={`text-[11px] tabular-nums ${insufficient ? 'text-rose-400 font-bold' : 'opacity-90'}`}>
                          {discounted.toLocaleString()} 鑽
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="rounded-xl border border-white/[0.08] bg-black/40 px-3.5 py-2 text-xs tabular-nums space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">本次消耗鑽石</span>
                  <span className="flex items-center gap-1 text-sm sm:text-base font-black text-[#FDE68A]">
                    <Gem className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-cyan-300" />
                    {totalCost.toLocaleString()} 鑽
                    {userPoints !== null && (
                      <span className={`ml-1 text-[11px] font-normal ${userPoints < totalCost ? 'text-rose-400 font-semibold' : 'text-slate-400'}`}>
                        （{userPoints < totalCost ? `餘額不足・剩 ${userPoints.toLocaleString()}` : `餘額 ${userPoints.toLocaleString()}`}）
                      </span>
                    )}
                  </span>
                </div>
                {!singleDrawOnly && (energyPerMiss ?? Math.round(singlePrice * (energyRatePct / 100))) > 0 && (
                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-emerald-300/90 font-semibold">
                      <Zap className="h-3 w-3 text-amber-300" />
                      <span>未中大獎保底回饋 {Math.round(energyRatePct)}% P+ 紅利</span>
                    </span>
                    <span className="font-bold text-[#FDE68A]">
                      +{(energyPerMiss ?? Math.round(singlePrice * (energyRatePct / 100))).toLocaleString()} P+ / 抽
                    </span>
                  </div>
                )}
              </div>

              {/* 開抽前主動勾選同意無七日鑑賞期與服務條款（每次開包皆明確顯示） */}
              <label className="flex items-start gap-2 rounded-xl border border-amber-300/35 bg-amber-400/[0.07] px-3 py-2 cursor-pointer select-none text-left">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={agreedTerms}
                  onClick={() => setAgreedTerms((prev) => !prev)}
                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                    agreedTerms
                      ? 'bg-[#FDE68A] border-[#FDE68A] text-[#120d02]'
                      : 'bg-black/50 border-amber-300/50 text-transparent'
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </button>
                <span className="text-[10.5px] text-slate-200 leading-snug">
                  我已滿 18 歲並同意{' '}
                  <Link
                    href="/legal"
                    target="_blank"
                    onClick={(e) => e.stopPropagation()}
                    className="text-[#FDE68A] underline underline-offset-2 font-bold"
                  >
                    服務條款與隱私權政策
                  </Link>
                  ，確認線上開抽屬一經提供即完成之數位服務，開抽後不適用 7 日鑑賞期。
                </span>
              </label>

              {userPoints !== null && userPoints < totalCost ? (
                <button
                  type="button"
                  onClick={() => onGoTopUp?.(Math.max(0, totalCost - userPoints))}
                  className="w-full rounded-xl border border-rose-400/50 bg-gradient-to-r from-rose-500/90 via-rose-500 to-amber-500/90 py-2.5 sm:py-3 text-xs sm:text-sm font-black text-white shadow-[0_8px_24px_rgba(244,63,94,0.3)] hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <Gem className="h-4 w-4 text-white" />
                  <span>
                    鑽石餘額不足（還差 {(totalCost - userPoints).toLocaleString()} 鑽）· 前往儲值 →
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || !agreedTerms}
                  onClick={() => handleConfirmDraw(drawCount)}
                  className="w-full rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 sm:py-3 text-xs sm:text-sm font-black text-[#120d02] shadow-[0_8px_28px_rgba(251,191,36,0.35)] hover:brightness-105 disabled:opacity-45 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>SHA-256 加密開獎中...</span>
                    </>
                  ) : (
                    <span>確認開抽（{drawCount} 抽・{totalCost.toLocaleString()} 鑽）</span>
                  )}
                </button>
              )}

              {/* 法律條款與消保免責聲明（點擊彈出置中視窗或前往完整頁） */}
              <div className="text-center text-[10px] text-slate-400 leading-relaxed">
                詳閱{' '}
                <button
                  type="button"
                  onClick={() => setShowLegalTerms(true)}
                  className="text-amber-200/90 underline underline-offset-2 hover:text-[#FDE68A] cursor-pointer"
                >
                  許願池條款摘要
                </button>
                {' · '}
                <Link href="/legal" target="_blank" className="text-amber-200/90 underline underline-offset-2 hover:text-[#FDE68A]">
                  完整服務條款與隱私權政策
                </Link>
              </div>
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
                  許願卡包服務條款與機率免責聲明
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
  const hasA = Boolean(result?.outcomes.some((o) => o.tier === 'A'));
  const hasB = Boolean(result?.outcomes.some((o) => o.tier === 'B'));
  const hasC = Boolean(result?.outcomes.some((o) => o.tier === 'C'));
  const highestRarity = hasA ? 'legendary' : hasB || hasC ? 'rare' : 'common';
  const hybridTier: HybridTierCode = hasA ? 'A' : hasB ? 'B' : hasC ? 'C' : 'D';
  const isRevealed = revealPercent >= 100;

  const allTargetWon = result?.stoppedEarlyReason === 'ALL_TARGET_WON';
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
            poolName="許願自組卡包"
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
                  step={isRevealed ? 'revealing' : 'squeezing'}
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
                      cardName: bestWishShareHit.title || '許願池典藏神卡',
                      imageUrl: bestWishShareHit.imageUrl,
                      tierLabel: bestWishShareHit.tier === 'A' ? '許願 A 賞爆擊' : '許願 B 賞大獎',
                      cardValue: Number(bestWishShareHit.value || 0),
                      singleDrawCost: Number(singlePrice || 0),
                      poolName: 'Wish Pack 許願卡包',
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
                    {disableRedraw ? '返回重新組包' : '返回許願池'}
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
                <div className="text-xs text-slate-400">許願自組卡包</div>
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
              <img src={previewCard.imageUrl} alt={previewCard.name} className="w-full max-h-[55vh] object-contain rounded-xl" />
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
