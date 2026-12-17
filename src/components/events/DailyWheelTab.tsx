'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { doc, getDoc } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  DEFAULT_DAILY_WHEEL_CONFIG,
  getTaiwanDateString,
  normalizeDailyWheelConfig,
  type DailyWheelConfig,
  type DailyWheelSegment,
} from '@/lib/daily-wheel';
import { CheckCircle2, Disc3, Gem, Loader2, Sparkles, Trophy } from 'lucide-react';
import { PPlusIcon } from '@/components/icons';
import type { UserProfile } from '@/types/user-profile';

interface DailyWheelTabProps {
  userProfile?: UserProfile | null;
}

const SLICE_PALETTE = [
  '#151c2e',
  '#1e263b',
  '#171f33',
  '#232b42',
];

// 模組級快取：避免每次打開每日轉盤都重複讀取與顯示載入中
let cachedDailyWheelConfig: DailyWheelConfig | null = null;
let dailyWheelFetchPromise: Promise<DailyWheelConfig> | null = null;

export function prefetchDailyWheelConfig(firestore: any): Promise<DailyWheelConfig> {
  if (cachedDailyWheelConfig) return Promise.resolve(cachedDailyWheelConfig);
  if (dailyWheelFetchPromise) return dailyWheelFetchPromise;
  if (!firestore) return Promise.resolve(DEFAULT_DAILY_WHEEL_CONFIG);

  dailyWheelFetchPromise = getDoc(doc(firestore, 'systemConfig', 'dailyWheel'))
    .then((snap) => {
      const normalized = normalizeDailyWheelConfig(
        snap.exists() ? (snap.data() as Partial<DailyWheelConfig>) : null
      );
      cachedDailyWheelConfig = normalized;
      return normalized;
    })
    .catch(() => DEFAULT_DAILY_WHEEL_CONFIG)
    .finally(() => {
      dailyWheelFetchPromise = null;
    });

  return dailyWheelFetchPromise;
}

export function DailyWheelTab({ userProfile }: DailyWheelTabProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [config, setConfig] = useState<DailyWheelConfig>(
    () => cachedDailyWheelConfig || DEFAULT_DAILY_WHEEL_CONFIG
  );
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [wonPrize, setWonPrize] = useState<DailyWheelSegment | null>(null);
  const [spunTodayLocal, setSpunTodayLocal] = useState(false);
  const [winners, setWinners] = useState<
    { id: string; maskedName: string; prizeLabel: string; rewardType: string; date: string }[]
  >([]);
  const [tickerIndex, setTickerIndex] = useState(0);
  const spinTimerRef = useRef<number | null>(null);

  const loadWinners = React.useCallback(async () => {
    try {
      const res = await fetch('/api/daily-wheel/winners');
      const json = await res.json();
      if (json.success && Array.isArray(json.winners)) {
        setWinners(json.winners);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadWinners();
  }, [loadWinners]);

  // 中獎紀錄上下輪播計時器（每 2.8 秒向上切換一筆）
  useEffect(() => {
    if (winners.length <= 1) return;
    const id = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % winners.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [winners.length]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  const todayStr = useMemo(() => getTaiwanDateString(), []);
  const hasSpunToday =
    spunTodayLocal || (userProfile as any)?.lastDailyWheelDate === todayStr;

  useEffect(() => {
    if (!firestore) return;
    if (cachedDailyWheelConfig) {
      setConfig(cachedDailyWheelConfig);
      return;
    }
    let active = true;
    prefetchDailyWheelConfig(firestore).then((normalized) => {
      if (active) setConfig(normalized);
    });
    return () => {
      active = false;
    };
  }, [firestore]);

  const segments = config.segments;
  const sliceAngle = 360 / segments.length;

  const handleSpin = async () => {
    if (!user) {
      toast({
        variant: 'destructive',
        title: '請先登入會員',
        description: '登入會員即可每日免費轉 1 次幸運轉盤！',
      });
      return;
    }
    if (isSpinning || hasSpunToday || !config.enabled) return;

    setIsSpinning(true);
    setWonPrize(null);

    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/daily-wheel/spin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '轉盤執行失敗');
      }

      const winningIndex: number = data.winningIndex;
      const prize: DailyWheelSegment = data.prize;

      // 計算目標角度：指針在正上方 (0deg)，扇形 i 的中心在 (i + 0.5) * sliceAngle
      const centerAngle = (winningIndex + 0.5) * sliceAngle;
      const targetMod = (360 - centerAngle) % 360;
      const currentMod = ((rotation % 360) + 360) % 360;
      const delta = ((targetMod - currentMod) + 360) % 360;
      const nextRotation = rotation + 360 * 5 + delta;

      setRotation(nextRotation);

      spinTimerRef.current = window.setTimeout(() => {
        spinTimerRef.current = null;
        setIsSpinning(false);
        setSpunTodayLocal(true);
        setWonPrize(prize);
        loadWinners();
        try {
          confetti({
            particleCount: 60,
            spread: 65,
            origin: { y: 0.55 },
            colors: ['#FDE68A', '#F59E0B', '#38BDF8', '#FFFFFF'],
          });
        } catch {
          // ignore
        }
        toast({
          title: `🎉 恭喜獲得 ${prize.label}！`,
          description:
            prize.rewardType === 'diamonds'
              ? `${prize.amount} 鑽石已即時入帳至您的錢包。`
              : `${prize.amount} 紅利 P+ 已即時入帳至您的帳戶。`,
        });
      }, 4200);
    } catch (err: any) {
      setIsSpinning(false);
      toast({
        variant: 'destructive',
        title: '無法進行每日轉盤',
        description: err?.message || '請稍後再試',
      });
    }
  };

  if (isLoadingConfig) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-xs">
        <Loader2 className="w-4 h-4 animate-spin text-[#FDE68A]" />
        <span>載入每日轉盤中...</span>
      </div>
    );
  }

  return (
    <div className="relative space-y-3 select-none">
      {/* 頂部：每日轉盤中獎榜（上下輪播） */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 flex items-center gap-2.5 overflow-hidden">
        <div className="flex items-center gap-1 shrink-0 rounded-full bg-amber-400/15 border border-amber-300/30 px-2 py-0.5 text-[10px] font-bold text-[#FDE68A]">
          <Trophy className="w-3 h-3" />
          <span>中獎榜</span>
        </div>
        <div className="relative flex-1 h-6 overflow-hidden">
          {winners.length === 0 ? (
            <div className="h-6 flex items-center text-[11px] text-slate-400 truncate">
              今日幸運轉盤進行中，立即轉動成為下一位得主！
            </div>
          ) : (
            <div
              className="transition-transform duration-500 ease-out"
              style={{ transform: `translateY(-${(tickerIndex % winners.length) * 24}px)` }}
            >
              {winners.map((w) => (
                <div
                  key={w.id}
                  className="h-6 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="truncate text-slate-200">
                    <span className="font-semibold text-white">{w.maskedName}</span>
                    <span className="text-slate-400 mx-1">抽中</span>
                    <span
                      className={cn(
                        'font-bold tabular-nums',
                        w.rewardType === 'diamonds' ? 'text-cyan-300' : 'text-[#FDE68A]'
                      )}
                    >
                      {w.prizeLabel}
                    </span>
                  </div>
                  {w.date && (
                    <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">
                      {w.date.slice(5)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SVG 轉盤主體 + 旁邊陪跑小狗 */}
      <div className="relative flex flex-col items-center justify-center py-2">
        {/* 頂部香檳金指針 */}
        <div className="relative z-20 -mb-2.5">
          <div className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[16px] border-t-[#FDE68A] drop-shadow-[0_2px_8px_rgba(253,230,138,0.85)]" />
        </div>

        {/* 轉盤右下角符號小狗：待機乖乖坐著，轉盤旋轉時奔跑彈跳 */}
        <div
          aria-hidden="true"
          className="absolute right-1 sm:right-4 bottom-2 z-20 flex flex-col items-center select-none pointer-events-none"
        >
          <div
            className={cn(
              'text-2xl sm:text-3xl leading-none transition-transform duration-200',
              isSpinning
                ? 'animate-bounce drop-shadow-[0_0_10px_rgba(253,230,138,0.7)]'
                : 'opacity-90'
            )}
          >
            <span className={cn('inline-block', isSpinning && '-scale-x-100')}>
              {isSpinning ? '🐕' : '🐶'}
            </span>
          </div>
          {isSpinning && (
            <span className="text-[10px] font-black text-[#FDE68A] tracking-widest animate-pulse mt-0.5">
              💨🐾
            </span>
          )}
        </div>

        {/* 外框光環 */}
        <div className="relative w-[240px] h-[240px] sm:w-[272px] sm:h-[272px] rounded-full p-1.5 bg-gradient-to-b from-amber-300/60 via-amber-500/30 to-amber-300/50 shadow-[0_12px_40px_rgba(0,0,0,0.75),0_0_24px_rgba(253,230,138,0.12)]">
          <div
            className="w-full h-full rounded-full overflow-hidden bg-[#0a0f1c] will-change-transform"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: isSpinning
                ? 'transform 4.1s cubic-bezier(0.16, 1, 0.3, 1)'
                : 'none',
            }}
          >
            <svg viewBox="0 0 200 200" className="w-full h-full">
              {segments.map((seg, i) => {
                const startRad = ((i * sliceAngle - 90) * Math.PI) / 180;
                const endRad = (((i + 1) * sliceAngle - 90) * Math.PI) / 180;
                const x1 = 100 + 100 * Math.cos(startRad);
                const y1 = 100 + 100 * Math.sin(startRad);
                const x2 = 100 + 100 * Math.cos(endRad);
                const y2 = 100 + 100 * Math.sin(endRad);
                const largeArc = sliceAngle > 180 ? 1 : 0;
                const pathD = `M100,100 L${x1},${y1} A100,100 0 ${largeArc},1 ${x2},${y2} Z`;
                const midAngle = (i + 0.5) * sliceAngle;
                const isDiamond = seg.rewardType === 'diamonds';

                return (
                  <g key={seg.id}>
                    <path
                      d={pathD}
                      fill={
                        isDiamond
                          ? '#162438'
                          : SLICE_PALETTE[i % SLICE_PALETTE.length]
                      }
                      stroke="rgba(253, 230, 138, 0.28)"
                      strokeWidth="0.9"
                    />
                    <g transform={`rotate(${midAngle} 100 100)`}>
                      <text
                        x="100"
                        y="30"
                        textAnchor="middle"
                        fill={isDiamond ? '#67E8F9' : '#FDE68A'}
                        fontSize="9.5"
                        fontWeight="900"
                      >
                        {seg.label}
                      </text>
                    </g>
                  </g>
                );
              })}
              {/* 中心底圓（作為按鈕底托） */}
              <circle
                cx="100"
                cy="100"
                r="24"
                fill="#0a0f1c"
                stroke="rgba(253, 230, 138, 0.45)"
                strokeWidth="1.5"
              />
            </svg>
          </div>

          {/* 正中央固定啟動按鈕 */}
          <button
            type="button"
            onClick={handleSpin}
            disabled={isSpinning || hasSpunToday || !config.enabled}
            aria-label="開始每日轉盤"
            className={cn(
              'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full flex flex-col items-center justify-center font-black transition-all duration-150 select-none',
              hasSpunToday || !config.enabled
                ? 'bg-[#0a0f1c] border-2 border-white/20 text-slate-400 cursor-not-allowed shadow-inner'
                : 'bg-gradient-to-b from-[#FEF3C7] via-[#FDE68A] to-amber-400 text-[#120d02] border-2 border-[#FFFBEB]/80 shadow-[0_0_24px_rgba(253,230,138,0.55),inset_0_1px_0_rgba(255,255,255,0.75)] hover:brightness-105 active:scale-95 cursor-pointer'
            )}
          >
            {isSpinning ? (
              <Loader2 className="w-5 h-5 animate-spin text-[#120d02]" />
            ) : hasSpunToday ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 mb-0.5" />
                <span className="text-[10px] leading-none">已領</span>
              </>
            ) : !config.enabled ? (
              <span className="text-[10px] leading-none">維護中</span>
            ) : (
              <>
                <span className="text-sm sm:text-base leading-none tracking-tight">
                  開始
                </span>
                <span className="text-[9px] font-extrabold opacity-75 mt-0.5 leading-none">
                  FREE
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 中獎小跳窗（浮層顯示，不撐開高度也不出現捲軸） */}
      {wonPrize && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          onClick={() => setWonPrize(null)}
        >
          <div
            className="relative w-full max-w-xs rounded-2xl border border-amber-300/55 bg-[#0a0f1c] p-5 text-center shadow-[0_24px_64px_rgba(0,0,0,0.9)] space-y-3 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent rounded-t-2xl" />
            <div className="mx-auto w-11 h-11 rounded-full bg-amber-400/15 border border-amber-300/45 flex items-center justify-center text-[#FDE68A]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-amber-200/80">每日轉盤中獎</p>
              <h3 className="text-xl font-black text-white tabular-nums">
                恭喜獲得 {wonPrize.label}
              </h3>
              <p className="text-[11px] text-slate-400">
                獎勵已自動發放至您的會員錢包
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWonPrize(null)}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black shadow-[0_6px_20px_rgba(251,191,36,0.28)] hover:brightness-105 transition cursor-pointer"
            >
              太棒了，收下獎勵
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
