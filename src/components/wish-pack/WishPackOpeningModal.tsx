'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import { Diamond, Loader2, Scissors, Sparkles, X, Zap } from 'lucide-react';
import { WishPackFoilCard } from './WishPackFoilCard';
import type { WishCatalogCard, WishDrawOutcomeItem, WishSportCategory } from '@/types/wish-pack';

export interface WishDrawResponseData {
  outcomes: WishDrawOutcomeItem[];
  totalCost: number;
  totalEnergyGained: number;
  wishEnergy: number;
}

interface WishPackOpeningModalProps {
  open: boolean;
  onClose: () => void;
  sport: WishSportCategory | null;
  topCard: WishCatalogCard | null;
  selectedCount: number;
  singlePrice: number;
  probAPct: number;
  initialDrawCount: 1 | 3 | 10;
  userPoints: number | null;
  onExecuteDraw: (count: 1 | 3 | 10) => Promise<WishDrawResponseData | null>;
}

type Stage = 'confirm' | 'tear' | 'reveal' | 'summary';

export function WishPackOpeningModal({
  open,
  onClose,
  sport,
  topCard,
  selectedCount,
  singlePrice,
  probAPct,
  initialDrawCount,
  userPoints,
  onExecuteDraw,
}: WishPackOpeningModalProps) {
  const [stage, setStage] = useState<Stage>('confirm');
  const [drawCount, setDrawCount] = useState<1 | 3 | 10>(initialDrawCount);
  const [submitting, setSubmitting] = useState(false);
  const [tearing, setTearing] = useState(false);
  const [result, setResult] = useState<WishDrawResponseData | null>(null);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);

  useEffect(() => {
    if (open) {
      setStage('confirm');
      setDrawCount(initialDrawCount);
      setSubmitting(false);
      setTearing(false);
      setResult(null);
      setFlippedIndices([]);
    }
  }, [open, initialDrawCount]);

  if (!open) return null;

  const totalCost = singlePrice * drawCount;

  const handleConfirmDraw = async (countToDraw: 1 | 3 | 10 = drawCount) => {
    setDrawCount(countToDraw);
    setSubmitting(true);
    try {
      const data = await onExecuteDraw(countToDraw);
      if (data) {
        setResult(data);
        setFlippedIndices([]);
        setTearing(false);
        setStage('tear');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleTearPack = () => {
    if (tearing) return;
    setTearing(true);
    window.setTimeout(() => {
      setTearing(false);
      setStage('reveal');
    }, 650);
  };

  const triggerCelebration = () => {
    try {
      confetti({
        particleCount: 85,
        spread: 75,
        origin: { y: 0.55 },
        colors: ['#FDE68A', '#F59E0B', '#38BDF8', '#FFFFFF'],
      });
    } catch {
      // ignore
    }
  };

  const handleFlipCard = (idx: number, tier: string) => {
    if (flippedIndices.includes(idx)) return;
    setFlippedIndices((prev) => [...prev, idx]);
    if (tier === 'A' || tier === 'B') {
      triggerCelebration();
    }
  };

  const handleRevealAll = () => {
    if (!result) return;
    const all = result.outcomes.map((_, i) => i);
    setFlippedIndices(all);
    if (result.outcomes.some((o) => o.tier === 'A' || o.tier === 'B')) {
      triggerCelebration();
    }
  };

  const allFlipped = Boolean(result && flippedIndices.length >= result.outcomes.length);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 sm:p-5 backdrop-blur-md">
      <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-300/40 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#060912] shadow-[0_28px_80px_rgba(0,0,0,0.95)]">
        {/* 頂部香檳金光條 */}
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />

        {/* 標題與階段指示 */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Sparkles className="h-4 w-4 text-amber-300" />
            <span>
              {stage === 'confirm' && '步驟 1 / 4：確認開抽'}
              {stage === 'tear' && '步驟 2 / 4：撕開專屬卡包'}
              {stage === 'reveal' && '步驟 3 / 4：咪牌翻卡'}
              {stage === 'summary' && '步驟 4 / 4：開卡總結'}
            </span>
          </div>
          {!submitting && (
            <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* 主體區 */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {/* === 階段 1：確認開抽 === */}
          {stage === 'confirm' && (
            <div className="flex flex-col items-center gap-5">
              <WishPackFoilCard
                sport={sport}
                topCard={topCard}
                selectedCount={selectedCount}
                singlePrice={singlePrice}
                probAPct={probAPct}
                clickable={false}
              />

              <div className="w-full max-w-md space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {([1, 3, 10] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setDrawCount(cnt)}
                      className={`rounded-xl border py-2.5 text-center transition cursor-pointer ${
                        drawCount === cnt
                          ? 'border-amber-300 bg-amber-400/20 text-[#FDE68A]'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="text-sm font-black">{cnt} 抽</div>
                      <div className="text-[11px] tabular-nums opacity-80">
                        {(singlePrice * cnt).toLocaleString()} 鑽
                      </div>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/40 px-4 py-2.5 text-xs tabular-nums">
                  <span className="text-slate-400">本次消耗鑽石</span>
                  <span className="flex items-center gap-1 text-base font-black text-[#FDE68A]">
                    <Diamond className="h-4 w-4 text-cyan-300" />
                    {totalCost.toLocaleString()} 鑽
                    {userPoints !== null && (
                      <span className="ml-1 text-[11px] font-normal text-slate-400">
                        （餘額 {userPoints.toLocaleString()}）
                      </span>
                    )}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleConfirmDraw(drawCount)}
                  className="w-full rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-3.5 text-sm font-black text-[#120d02] shadow-[0_8px_28px_rgba(251,191,36,0.35)] hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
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
              </div>
            </div>
          )}

          {/* === 階段 2：撕開卡包 === */}
          {stage === 'tear' && (
            <div className="flex flex-col items-center justify-center py-4 gap-5">
              <div
                onClick={handleTearPack}
                className={`relative cursor-pointer transition-all duration-500 ${
                  tearing ? 'scale-110 opacity-0 -translate-y-4' : 'hover:scale-[1.03]'
                }`}
              >
                {/* 虛線撕開提示條 */}
                <div className="absolute inset-x-0 top-5 z-20 flex items-center justify-center pointer-events-none">
                  <div className="w-full border-t-2 border-dashed border-[#FDE68A] shadow-[0_0_14px_rgba(253,230,138,0.9)]" />
                  <span className="absolute rounded-full bg-[#FDE68A] px-3 py-0.5 text-[11px] font-black text-[#120d02] flex items-center gap-1 shadow-lg animate-pulse">
                    <Scissors className="h-3 w-3" />
                    點擊撕開卡包
                  </span>
                </div>

                <WishPackFoilCard
                  sport={sport}
                  topCard={topCard}
                  selectedCount={selectedCount}
                  singlePrice={singlePrice}
                  probAPct={probAPct}
                  clickable={false}
                />
              </div>

              <button
                type="button"
                onClick={handleTearPack}
                className="rounded-full border border-amber-300/50 bg-amber-400/15 px-6 py-2 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/25 cursor-pointer"
              >
                ✂️ 撕開卡包封口（共 {result?.outcomes.length || 0} 張）
              </button>
            </div>
          )}

          {/* === 階段 3：咪牌翻卡 === */}
          {stage === 'reveal' && result && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-300">
                  點擊卡片逐張咪牌翻開（已翻開 {flippedIndices.length} / {result.outcomes.length} 張）
                </p>
                {!allFlipped && (
                  <button
                    type="button"
                    onClick={handleRevealAll}
                    className="rounded-lg border border-amber-300/40 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20 cursor-pointer"
                  >
                    一鍵全開
                  </button>
                )}
              </div>

              <div className={`grid gap-3 ${result.outcomes.length === 1 ? 'grid-cols-1 max-w-[220px] mx-auto' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'}`}>
                {result.outcomes.map((o, idx) => {
                  const isFlipped = flippedIndices.includes(idx);
                  const isHighTier = o.tier === 'A' || o.tier === 'B';
                  return (
                    <button
                      key={o.userCardId || idx}
                      type="button"
                      onClick={() => handleFlipCard(idx, o.tier)}
                      className={`group relative aspect-[3/4] rounded-xl border transition-all duration-300 overflow-hidden cursor-pointer ${
                        isFlipped
                          ? o.tier === 'A'
                            ? 'border-amber-300 bg-amber-400/15 shadow-[0_0_24px_rgba(251,191,36,0.4)]'
                            : o.tier === 'B'
                            ? 'border-amber-300/60 bg-amber-400/10'
                            : 'border-white/15 bg-white/[0.04]'
                          : isHighTier
                          ? 'border-amber-300/80 bg-gradient-to-b from-[#231a08] via-[#0f1628] to-[#070b14] shadow-[0_0_18px_rgba(251,191,36,0.35)] animate-pulse'
                          : 'border-white/15 bg-gradient-to-b from-[#131b2e] to-[#070b14] hover:border-amber-300/45'
                      }`}
                    >
                      {!isFlipped ? (
                        <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
                          <div className="text-[10px] font-black tracking-[0.22em] text-[#FDE68A]/85">
                            P+ CARDER
                          </div>
                          <Sparkles className={`my-2 h-6 w-6 ${isHighTier ? 'text-amber-300' : 'text-slate-500'}`} />
                          <span className="text-[10px] text-slate-400">點擊翻開</span>
                        </div>
                      ) : (
                        <div className="flex h-full w-full flex-col p-2 text-left">
                          <span
                            className={`self-start rounded-full px-2 py-0.5 text-[10px] font-black ${
                              o.tier === 'A'
                                ? 'bg-amber-300 text-[#120d02]'
                                : o.tier === 'B'
                                ? 'bg-amber-400/25 text-amber-200'
                                : o.tier === 'C'
                                ? 'bg-cyan-400/20 text-cyan-200'
                                : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {o.tier} 賞
                          </span>
                          <div className="my-1.5 flex-1 flex items-center justify-center overflow-hidden">
                            {o.imageUrl ? (
                              <img src={o.imageUrl} alt={o.title} className="h-full w-full object-contain" />
                            ) : (
                              <Sparkles className="h-6 w-6 text-amber-300/40" />
                            )}
                          </div>
                          <div className="line-clamp-1 text-[10.5px] font-bold text-white">{o.title}</div>
                          <div className="text-[10px] font-bold text-amber-200 tabular-nums">
                            NT${o.value.toLocaleString()}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {allFlipped && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setStage('summary')}
                    className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-8 py-2.5 text-sm font-black text-[#120d02] cursor-pointer"
                  >
                    查看開卡總結 →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* === 階段 4：總結 & 再來一抽 === */}
          {stage === 'summary' && result && (
            <div className="space-y-5">
              <div className="rounded-xl border border-amber-300/30 bg-amber-400/[0.08] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-amber-200 font-bold">
                  <Zap className="h-4 w-4 text-amber-300" />
                  <span>本次累積許願能量：+{result.totalEnergyGained.toLocaleString()}</span>
                </div>
                <span className="text-slate-300 tabular-nums">
                  目前總能量：<strong className="text-[#FDE68A]">{result.wishEnergy.toLocaleString()}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[42vh] overflow-y-auto pr-1">
                {result.outcomes.map((o, i) => (
                  <div
                    key={o.userCardId || i}
                    className={`rounded-xl border p-2.5 flex flex-col gap-1.5 ${
                      o.tier === 'A'
                        ? 'border-amber-300 bg-amber-400/15'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                        {o.tier} 賞
                      </span>
                      <span className="text-[11px] font-bold text-amber-200 tabular-nums">
                        NT${o.value.toLocaleString()}
                      </span>
                    </div>
                    <div className="line-clamp-2 text-xs font-medium text-white">{o.title}</div>
                  </div>
                ))}
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {([1, 3, 10] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleConfirmDraw(cnt)}
                      className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-center text-[#120d02] font-black hover:brightness-105 disabled:opacity-50 cursor-pointer"
                    >
                      <div className="text-xs sm:text-sm">再來 {cnt} 抽</div>
                      <div className="text-[10px] tabular-nums opacity-80">
                        {(singlePrice * cnt).toLocaleString()} 鑽
                      </div>
                    </button>
                  ))}
                </div>
                <div className="flex justify-center gap-3">
                  <Link
                    href="/collection"
                    onClick={onClose}
                    className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-5 py-2 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20"
                  >
                    前往收藏庫查看
                  </Link>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-5 py-2 text-xs text-slate-300 hover:bg-white/[0.08] cursor-pointer"
                  >
                    返回許願池
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
