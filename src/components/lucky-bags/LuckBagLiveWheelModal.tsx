'use client';

import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/firebase';
import {
  Crown,
  Loader2,
  Sparkles,
  Trophy,
  Tv,
  CheckCircle2,
  FastForward,
  Play,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LuckBagWithCount } from '@/app/(main)/lucky-bags/page';
import { DiamondIcon } from '@/components/icons';

export interface LiveWheelParticipant {
  spotNumber: number;
  userId: string;
  username: string;
}

interface WheelPrizeItem {
  prizeKey: string;
  tierLabel: string;
  prizeTitle: string;
  prizeType: 'card' | 'points';
  imageUrl?: string;
  sellPrice?: number;
  points?: number;
}

interface DrawnAssignment {
  prize: WheelPrizeItem;
  winner: LiveWheelParticipant;
}

interface LuckBagLiveWheelPanelProps {
  luckBag: LuckBagWithCount;
  participants: LiveWheelParticipant[];
  onFinalized: () => void;
}

const SLICE_PALETTE = ['#111827', '#1b150b', '#0f1d2e', '#191628', '#10211d'];

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function buildOrderedPrizes(luckBag: LuckBagWithCount): WheelPrizeItem[] {
  const list: WheelPrizeItem[] = [];
  if (luckBag.prizeCards?.first) {
    list.push({
      prizeKey: 'first',
      tierLabel: '頭獎',
      prizeTitle: luckBag.prizeCards.first.name,
      prizeType: 'card',
      imageUrl: luckBag.prizeCards.first.imageUrl,
      sellPrice: luckBag.prizeCards.first.sellPrice,
    });
  }
  if (luckBag.prizeCards?.second) {
    list.push({
      prizeKey: 'second',
      tierLabel: '貳獎',
      prizeTitle: luckBag.prizeCards.second.name,
      prizeType: 'card',
      imageUrl: luckBag.prizeCards.second.imageUrl,
      sellPrice: luckBag.prizeCards.second.sellPrice,
    });
  }
  if (luckBag.prizeCards?.third) {
    list.push({
      prizeKey: 'third',
      tierLabel: '參獎',
      prizeTitle: luckBag.prizeCards.third.name,
      prizeType: 'card',
      imageUrl: luckBag.prizeCards.third.imageUrl,
      sellPrice: luckBag.prizeCards.third.sellPrice,
    });
  }

  let nextTier = 4;
  (luckBag.otherPrizesList || []).forEach((c) => {
    list.push({
      prizeKey: c.prizeId,
      tierLabel: `${nextTier} 獎`,
      prizeTitle: c.name,
      prizeType: 'card',
      imageUrl: c.imageUrl,
      sellPrice: c.sellPrice,
    });
    nextTier++;
  });

  (luckBag.otherPointsList || []).forEach((p) => {
    const pts = Math.max(0, Number(p.points || 0));
    list.push({
      prizeKey: p.prizeId,
      tierLabel: `${nextTier} 獎（保底 ${pts} 鑽）`,
      prizeTitle: `${pts.toLocaleString()} 鑽石保底`,
      prizeType: 'points',
      points: pts,
    });
    nextTier++;
  });

  return list;
}

function polarToCartesian(r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: r * Math.cos(rad), y: r * Math.sin(rad) };
}

function describeSlice(r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(r, endAngle);
  const end = polarToCartesian(r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', 0, 0, 'L', start.x, start.y, 'A', r, r, 0, largeArc, 0, end.x, end.y, 'Z'].join(' ');
}

export function LuckBagLiveWheelPanel({
  luckBag,
  participants,
  onFinalized,
}: LuckBagLiveWheelPanelProps) {
  const { user } = useUser();
  const { toast } = useToast();

  // 從大獎排到最後獎；轉盤從最後獎倒抽至貳獎，最後剩餘 1 位為頭獎得主
  const orderedPrizes = useMemo(() => buildOrderedPrizes(luckBag), [luckBag]);
  const topPrize = orderedPrizes[0] || null;
  const spinQueue = useMemo(() => orderedPrizes.slice(1).reverse(), [orderedPrizes]);

  const sortedParticipants = useMemo(
    () => [...participants].sort((a, b) => a.spotNumber - b.spotNumber),
    [participants]
  );

  const hasParticipants = sortedParticipants.length > 0;
  const hasPrizeCountMismatch =
    hasParticipants && orderedPrizes.length !== sortedParticipants.length;
  const isWheelReady = hasParticipants && !hasPrizeCountMismatch;

  // 由雲端 liveDrawDraft 還原已確定之中獎進度（重整頁面不遺失）
  const restoredState = useMemo(() => {
    const draft = Array.isArray(luckBag.liveDrawDraft) ? luckBag.liveDrawDraft : [];
    const bySpot = new Map(sortedParticipants.map((p) => [p.spotNumber, p]));
    const byPrizeKey = new Map(spinQueue.map((p) => [p.prizeKey, p]));

    const validAssignments: DrawnAssignment[] = [];
    const usedSpots = new Set<number>();
    const usedKeys = new Set<string>();

    for (const d of draft) {
      const p = byPrizeKey.get(d.prizeKey);
      const w = bySpot.get(d.spotNumber);
      if (p && w && !usedSpots.has(w.spotNumber) && !usedKeys.has(p.prizeKey)) {
        validAssignments.push({ prize: p, winner: w });
        usedSpots.add(w.spotNumber);
        usedKeys.add(p.prizeKey);
      }
    }

    const rem = sortedParticipants.filter((p) => !usedSpots.has(p.spotNumber));
    const nextIdx = spinQueue.findIndex((p) => !usedKeys.has(p.prizeKey));

    return {
      assignments: validAssignments,
      remaining: rem,
      spinIndex: nextIdx === -1 ? spinQueue.length : nextIdx,
    };
  }, [luckBag.liveDrawDraft, sortedParticipants, spinQueue]);

  const [remaining, setRemaining] = useState<LiveWheelParticipant[]>(restoredState.remaining);
  const [spinIndex, setSpinIndex] = useState<number>(restoredState.spinIndex);
  const [assignments, setAssignments] = useState<DrawnAssignment[]>(restoredState.assignments);
  const [rotation, setRotation] = useState(0);
  const [animateSpin, setAnimateSpin] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [pendingReveal, setPendingReveal] = useState<{
    prize: WheelPrizeItem;
    winner: LiveWheelParticipant;
  } | null>(null);
  const [savingProgress, setSavingProgress] = useState(false);
  const [isSubmittingFinal, setIsSubmittingFinal] = useState(false);

  const spinTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  // 若 participants 或雲端草稿首次載入完成（且目前不在轉動或揭曉停頓中），同步還原進度
  useEffect(() => {
    if (sortedParticipants.length === 0 || isSpinning || pendingReveal) return;
    if (!hydratedRef.current || restoredState.assignments.length > assignments.length) {
      setRemaining(restoredState.remaining);
      setSpinIndex(restoredState.spinIndex);
      setAssignments(restoredState.assignments);
      hydratedRef.current = true;
    }
  }, [sortedParticipants.length, restoredState, assignments.length, isSpinning, pendingReveal]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const persistProgress = useCallback(
    async (nextAssignments: DrawnAssignment[]) => {
      if (!user) return;
      setSavingProgress(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/lucky-bags/live-progress', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            luckBagId: luckBag.id,
            assignments: nextAssignments.map((a) => ({
              prizeKey: a.prize.prizeKey,
              spotNumber: a.winner.spotNumber,
            })),
          }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json?.error || '進度儲存失敗');
        }
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: '儲存轉盤進度失敗',
          description: err?.message || '請檢查網路連線',
        });
      } finally {
        setSavingProgress(false);
      }
    },
    [user, luckBag.id, toast]
  );

  const currentTargetPrize = spinQueue[spinIndex] || null;
  const isAllEliminationDone =
    isWheelReady && !pendingReveal && (remaining.length <= 1 || spinIndex >= spinQueue.length);
  const grandWinner = isAllEliminationDone ? remaining[0] || null : null;

  const fullOrderedSummary = useMemo<DrawnAssignment[]>(() => {
    if (!isAllEliminationDone || !topPrize || !grandWinner) return [];
    const byKey = new Map(assignments.map((a) => [a.prize.prizeKey, a]));
    return orderedPrizes
      .map((p) => {
        if (p.prizeKey === topPrize.prizeKey) {
          return { prize: p, winner: grandWinner };
        }
        return byKey.get(p.prizeKey) || null;
      })
      .filter((x): x is DrawnAssignment => Boolean(x));
  }, [isAllEliminationDone, topPrize, grandWinner, assignments, orderedPrizes]);

  useEffect(() => {
    if (isAllEliminationDone && grandWinner) {
      import('canvas-confetti')
        .then(({ default: confetti }) => {
          confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
        })
        .catch(() => {});
    }
  }, [isAllEliminationDone, grandWinner]);

  const handleSpin = () => {
    if (!isWheelReady || isSpinning || pendingReveal || !currentTargetPrize || remaining.length <= 1) return;

    const count = remaining.length;
    const pickedIdx = secureRandomInt(count);
    const winner = remaining[pickedIdx];
    const sliceAngle = 360 / count;
    const centerDeg = (pickedIdx + 0.5) * sliceAngle;
    const jitter = (Math.random() - 0.5) * sliceAngle * 0.42;
    const targetMod = (((360 - (centerDeg + jitter)) % 360) + 360) % 360;

    const curMod = ((rotation % 360) + 360) % 360;
    const delta = ((targetMod - curMod + 360) % 360) + 5 * 360;
    const nextRot = rotation + delta;

    setIsSpinning(true);
    setAnimateSpin(true);
    setRotation(nextRot);

    const spunPrize = currentTargetPrize;
    spinTimerRef.current = window.setTimeout(async () => {
      setIsSpinning(false);
      // 轉出來的瞬間立即確定並寫入雲端資料庫（重整頁面也絕對保留）
      const committed = [...assignments, { prize: spunPrize, winner }];
      setAssignments(committed);
      setPendingReveal({ prize: spunPrize, winner });
      await persistProgress(committed);
    }, 3850);
  };

  const handleRemoveWinnerAndNext = () => {
    if (!pendingReveal) return;
    const { winner } = pendingReveal;
    setRemaining((prev) => prev.filter((p) => p.spotNumber !== winner.spotNumber));
    setSpinIndex((prev) => prev + 1);
    setPendingReveal(null);
    setAnimateSpin(false);
    setRotation(0);
  };

  const handleFastForwardToTopThree = async () => {
    if (!isWheelReady || isSpinning || pendingReveal) return;
    const keepTargetRemaining = 3;
    if (remaining.length <= keepTargetRemaining) return;

    const rem = [...remaining];
    let idx = spinIndex;
    const newAssignments: DrawnAssignment[] = [];

    while (rem.length > keepTargetRemaining && idx < spinQueue.length) {
      const p = spinQueue[idx];
      const pickIdx = secureRandomInt(rem.length);
      const w = rem[pickIdx];
      newAssignments.push({ prize: p, winner: w });
      rem.splice(pickIdx, 1);
      idx++;
    }

    const committed = [...assignments, ...newAssignments];
    setAssignments(committed);
    setRemaining(rem);
    setSpinIndex(idx);
    setAnimateSpin(false);
    setRotation(0);

    await persistProgress(committed);
    toast({
      title: `已抽出並鎖定 ${newAssignments.length} 個獎項`,
      description: '接下來的參獎、貳獎與最後頭獎請用轉盤揭曉！',
    });
  };

  const handleFinalizeAndDistribute = async () => {
    if (
      !user ||
      !isWheelReady ||
      fullOrderedSummary.length !== sortedParticipants.length ||
      fullOrderedSummary.length === 0 ||
      isSubmittingFinal
    ) {
      return;
    }
    setIsSubmittingFinal(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/lucky-bags/finalize-live-draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          luckBagId: luckBag.id,
          assignments: fullOrderedSummary.map((item) => ({
            prizeKey: item.prize.prizeKey,
            spotNumber: item.winner.spotNumber,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || '發放獎項失敗');
      }
      toast({
        title: '🎉 直播開獎完成並已發放所有獎項！',
        description: '所有得主名單與 SHA-256 驗證紀錄已公開至前台。',
      });
      onFinalized();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '發放失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsSubmittingFinal(false);
    }
  };

  const sliceAngle = remaining.length > 0 ? 360 / remaining.length : 360;

  return (
    <div className="rounded-2xl border border-amber-300/35 bg-[#060912]/90 p-4 sm:p-5 space-y-4 shadow-inner">
      {/* 標題與雲端即時鎖定狀態 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <Tv className="w-4 h-4 text-[#FDE68A] shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white truncate">
            直播大轉盤開獎舞台（進度即時雲端鎖定）
          </h3>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-numbers">
          {savingProgress ? (
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Loader2 className="w-3 h-3 animate-spin" /> 寫入名單中...
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <Lock className="w-3 h-3" /> 已開結果自動保留
            </span>
          )}
          <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/40">
            轉盤剩餘 {remaining.length} / {sortedParticipants.length} 人
          </Badge>
        </div>
      </div>

      {!isWheelReady ? (
        <div className="rounded-2xl border border-rose-400/35 bg-rose-500/[0.08] p-6 text-center space-y-2">
          <p className="text-sm sm:text-base font-black text-rose-200">
            {!hasParticipants
              ? '⏳ 正在載入參賽玩家名單或目前尚無參賽紀錄...'
              : `⚠️ 獎項數量（${orderedPrizes.length}）與參賽格數（${sortedParticipants.length}）不一致`}
          </p>
          <p className="text-xs text-slate-300">
            {!hasParticipants
              ? '請稍候名單同步完成後再開啟大轉盤。'
              : '可能部分實體獎品卡片已異動或缺少配置，請於後台確認完整獎項後再進行開獎。'}
          </p>
        </div>
      ) : !isAllEliminationDone ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* 左側：滿版超大 SVG 大轉盤舞台 */}
          <div className="lg:col-span-6 flex flex-col items-center space-y-4">
            <div className="relative w-full max-w-[490px] aspect-square flex items-center justify-center">
              <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                <div className="w-0 h-0 border-l-[14px] border-r-[14px] border-t-[26px] border-l-transparent border-r-transparent border-t-[#FDE68A] drop-shadow-[0_4px_12px_rgba(253,230,138,0.85)]" />
              </div>

              <div className="w-full h-full rounded-full p-2.5 bg-gradient-to-b from-[#FDE68A]/75 via-amber-500/30 to-[#FDE68A]/65 shadow-[0_0_56px_rgba(251,191,36,0.2)]">
                <div
                  className="w-full h-full rounded-full overflow-hidden bg-[#060912]"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: animateSpin
                      ? 'transform 3.85s cubic-bezier(0.12, 0.88, 0.16, 1)'
                      : 'none',
                  }}
                >
                  <svg viewBox="-220 -220 440 440" className="w-full h-full">
                    {remaining.map((p, i) => {
                      const startAngle = i * sliceAngle;
                      const endAngle = (i + 1) * sliceAngle;
                      const midAngle = (startAngle + endAngle) / 2;
                      const isHighlighted = pendingReveal?.winner.spotNumber === p.spotNumber;
                      const fill = isHighlighted
                        ? '#b45309'
                        : SLICE_PALETTE[i % SLICE_PALETTE.length];

                      const textPos = polarToCartesian(remaining.length > 12 ? 150 : 134, midAngle);
                      const fontSize = remaining.length > 15 ? 10.5 : remaining.length > 10 ? 12 : 13.5;

                      return (
                        <g key={p.spotNumber}>
                          <path
                            d={describeSlice(216, startAngle, endAngle)}
                            fill={fill}
                            stroke="rgba(253, 230, 138, 0.35)"
                            strokeWidth="1.2"
                          />
                          <text
                            x={textPos.x}
                            y={textPos.y}
                            fill={isHighlighted ? '#FFFBEB' : '#FDE68A'}
                            fontSize={fontSize}
                            fontWeight="800"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            transform={`rotate(${midAngle - 90}, ${textPos.x}, ${textPos.y})`}
                          >
                            #{p.spotNumber} {p.username.slice(0, 7)}
                          </text>
                        </g>
                      );
                    })}
                    <circle cx="0" cy="0" r="34" fill="#0a0f1c" stroke="#FDE68A" strokeWidth="2.5" />
                    <text
                      x="0"
                      y="2"
                      fill="#FDE68A"
                      fontSize="13"
                      fontWeight="900"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      P+
                    </text>
                  </svg>
                </div>
              </div>
            </div>

            {pendingReveal ? (
              <div className="w-full max-w-[490px] rounded-2xl border border-amber-300/65 bg-gradient-to-r from-amber-400/20 via-[#0d1424] to-amber-400/15 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-[0_0_28px_rgba(251,191,36,0.22)]">
                <div className="text-center sm:text-left min-w-0">
                  <p className="text-xs font-bold text-[#FDE68A]">
                    🎉 已鎖定【{pendingReveal.prize.tierLabel}】得主
                  </p>
                  <p className="text-lg font-black text-white font-numbers truncate">
                    #{pendingReveal.winner.spotNumber} {pendingReveal.winner.username}
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={handleRemoveWinnerAndNext}
                  className="w-full sm:w-auto h-11 px-6 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-sm cursor-pointer shrink-0"
                >
                  <span>移出轉盤 · 抽下一獎</span>
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </Button>
              </div>
            ) : (
              <div className="w-full max-w-[490px] flex flex-col sm:flex-row items-center gap-2.5">
                <Button
                  type="button"
                  disabled={isSpinning}
                  onClick={handleSpin}
                  className="w-full sm:flex-1 h-12 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-base shadow-[0_6px_24px_rgba(251,191,36,0.28)] hover:brightness-105 cursor-pointer"
                >
                  {isSpinning ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin mr-2" />
                      <span>大轉盤轉動中...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 mr-2 fill-[#120d02]" />
                      <span>開始轉動（抽 {currentTargetPrize?.tierLabel}）</span>
                    </>
                  )}
                </Button>

                {remaining.length > 4 && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSpinning}
                    onClick={handleFastForwardToTopThree}
                    className="w-full sm:w-auto h-12 px-4 rounded-xl border-white/[0.14] bg-white/[0.04] text-slate-200 hover:border-amber-300/45 hover:text-[#FDE68A] font-bold text-xs cursor-pointer shrink-0"
                  >
                    <FastForward className="w-4 h-4 mr-1.5" />
                    <span>快轉留前 3 獎</span>
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* 右側：超清晰本輪大獎展示 ＋ 壓軸頭獎 ＋ 已鎖定中獎紀錄 */}
          <div className="lg:col-span-6 space-y-4">
            {/* 1. 本輪抽出獎品（大圖＋完整名稱＋市值，直播觀眾一眼看清） */}
            {currentTargetPrize && (
              <div className="rounded-2xl border border-amber-300/45 bg-gradient-to-br from-amber-400/[0.12] via-[#0a0f1c] to-black/70 p-4 sm:p-5 shadow-[0_12px_36px_rgba(0,0,0,0.6)]">
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/[0.08]">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-3 py-1 text-xs font-black text-[#120d02]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>本輪正在抽出：{currentTargetPrize.tierLabel}</span>
                  </span>
                  <Badge className="bg-black/55 border-white/[0.12] text-slate-200 font-numbers text-xs px-2.5 py-1">
                    第 {Math.min(spinIndex + 1, spinQueue.length)} / {spinQueue.length} 轉
                  </Badge>
                </div>

                <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-4">
                  <div className="relative w-32 h-44 sm:w-36 sm:h-48 shrink-0 rounded-xl border border-amber-300/35 bg-[radial-gradient(circle_at_50%_45%,rgba(253,230,138,0.16),transparent_72%)] bg-black/55 p-2 flex items-center justify-center">
                    {currentTargetPrize.imageUrl ? (
                      <img
                        src={currentTargetPrize.imageUrl}
                        alt={currentTargetPrize.prizeTitle}
                        className="w-full h-full object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.88)]"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-center">
                        <DiamondIcon className="w-10 h-10 text-cyan-300" />
                        <span className="text-sm font-black text-[#FDE68A] font-numbers">
                          {currentTargetPrize.points?.toLocaleString()} 鑽
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between text-center sm:text-left py-1 space-y-2">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                        獎品名稱與資訊
                      </span>
                      <h4 className="text-base sm:text-xl font-black text-white leading-snug break-words">
                        {currentTargetPrize.prizeTitle}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                      {Number(currentTargetPrize.sellPrice || 0) > 0 && (
                        <div className="rounded-xl border border-amber-300/30 bg-black/45 px-3 py-1.5">
                          <span className="text-[10px] text-slate-400 block leading-none">參考市值</span>
                          <span className="text-sm font-black text-[#FDE68A] font-numbers">
                            NT${Number(currentTargetPrize.sellPrice).toLocaleString()}
                          </span>
                        </div>
                      )}
                      {currentTargetPrize.prizeType === 'points' && (
                        <div className="rounded-xl border border-cyan-400/30 bg-black/45 px-3 py-1.5">
                          <span className="text-[10px] text-slate-400 block leading-none">發放形式</span>
                          <span className="text-sm font-black text-cyan-300">自動入帳鑽石</span>
                        </div>
                      )}
                      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5">
                        <span className="text-[10px] text-slate-400 block leading-none">轉盤剩餘人數</span>
                        <span className="text-sm font-black text-white font-numbers">
                          {remaining.length} 位（中標機率 {(100 / Math.max(1, remaining.length)).toFixed(1)}%）
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. 壓軸頭獎卡片預告 */}
            {topPrize && (
              <div className="rounded-xl border border-amber-300/40 bg-amber-400/[0.07] p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {topPrize.imageUrl && (
                    <img
                      src={topPrize.imageUrl}
                      alt={topPrize.prizeTitle}
                      className="w-10 h-13 object-contain rounded-lg bg-black/50 border border-amber-300/30 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="text-[10.5px] font-black text-[#FDE68A] block">
                      👑 壓軸頭獎（轉盤最後留存 1 人獨得）
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                      {topPrize.prizeTitle}
                    </p>
                  </div>
                </div>
                {Number(topPrize.sellPrice || 0) > 0 && (
                  <span className="shrink-0 rounded-lg bg-[#FDE68A] px-2.5 py-1 text-[11px] font-black text-[#120d02] font-numbers">
                    NT${Number(topPrize.sellPrice).toLocaleString()}
                  </span>
                )}
              </div>
            )}

            {/* 3. 已鎖定中獎紀錄列表 */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-2">
                <h4 className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-[#FDE68A]" />
                  <span>已鎖定中獎紀錄（{assignments.length} / {spinQueue.length} 項）</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[240px] overflow-y-auto custom-scrollbar pr-0.5">
                {assignments.length === 0 ? (
                  <div className="sm:col-span-2 py-8 text-center text-xs text-slate-500">
                    點擊「開始轉動」抽出第一個獎項後，結果將立即鎖定並顯示於此。
                  </div>
                ) : (
                  [...assignments].reverse().map((item) => (
                    <div
                      key={item.prize.prizeKey}
                      className="rounded-xl border border-white/[0.07] bg-black/45 p-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {item.prize.imageUrl ? (
                          <img
                            src={item.prize.imageUrl}
                            alt={item.prize.prizeTitle}
                            className="w-7 h-9 object-contain rounded bg-black/50 shrink-0"
                          />
                        ) : (
                          <div className="w-7 h-9 rounded bg-white/[0.04] flex items-center justify-center shrink-0">
                            <DiamondIcon className="w-3.5 h-3.5 text-cyan-300" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold text-[#FDE68A] block">
                            {item.prize.tierLabel}
                          </span>
                          <span className="text-slate-200 truncate block text-[11px] font-semibold">
                            {item.prize.prizeTitle}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-amber-400/15 border border-amber-300/35 px-2 py-0.5 text-[11px] font-black font-numbers text-[#FDE68A]">
                        #{item.winner.spotNumber} {item.winner.username}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* 階段二：全部獎項鎖定完畢 → 確認發放所有獎項 */
        <div className="space-y-4">
          {topPrize && grandWinner && (
            <div className="rounded-2xl border border-amber-300/65 bg-gradient-to-r from-amber-400/[0.16] via-[#0d1424] to-amber-400/[0.1] p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDE68A] to-amber-500 text-[#120d02] flex items-center justify-center shadow-lg shrink-0">
                  <Crown className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-black text-[#FDE68A] uppercase tracking-wider">
                    👑 最終留存頭獎得主誕生
                  </span>
                  <h4 className="text-xl sm:text-2xl font-black text-white font-numbers truncate">
                    #{grandWinner.spotNumber} {grandWinner.username}
                  </h4>
                  <p className="text-xs font-bold text-amber-200/80 truncate">{topPrize.prizeTitle}</p>
                </div>
              </div>
              <Badge className="bg-amber-400/20 text-[#FDE68A] border border-amber-300/45 px-3 py-1 text-xs font-bold shrink-0">
                待管理員確認發放
              </Badge>
            </div>
          )}

          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-2.5">
            <h5 className="text-xs font-black text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
              <span>完整中獎名單確認（共 {fullOrderedSummary.length} 項）</span>
            </h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto custom-scrollbar pr-0.5">
              {fullOrderedSummary.map((entry, i) => (
                <div
                  key={entry.prize.prizeKey}
                  className={cn(
                    'rounded-xl border p-2 flex items-center justify-between gap-2 text-xs',
                    i === 0
                      ? 'border-amber-300/55 bg-amber-400/[0.09]'
                      : 'border-white/[0.08] bg-black/45'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {entry.prize.imageUrl ? (
                      <img
                        src={entry.prize.imageUrl}
                        alt={entry.prize.prizeTitle}
                        className="w-7 h-9 object-contain rounded bg-black/50 shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-9 rounded bg-white/[0.04] flex items-center justify-center shrink-0">
                        <DiamondIcon className="w-3.5 h-3.5 text-cyan-300" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-black text-[#FDE68A] block">
                        {entry.prize.tierLabel}
                      </span>
                      <span className="text-[11px] font-bold text-white truncate block">
                        {entry.prize.prizeTitle}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-white/[0.06] border border-white/[0.1] px-2 py-0.5 text-[11px] font-black font-numbers text-[#FDE68A]">
                    #{entry.winner.spotNumber} {entry.winner.username}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <Button
            type="button"
            disabled={isSubmittingFinal}
            onClick={handleFinalizeAndDistribute}
            className="w-full h-12 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-sm shadow-[0_6px_28px_rgba(251,191,36,0.35)] hover:brightness-105 cursor-pointer"
          >
            {isSubmittingFinal ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                <span>發放與存證中...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 mr-2" />
                <span>確認無誤並發放所有獎項</span>
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
