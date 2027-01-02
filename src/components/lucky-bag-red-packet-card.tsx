'use client';

import Link from 'next/link';
import { SafeImage } from '@/components/safe-image';
import { Badge } from '@/components/ui/badge';
import { Flame, Sparkles, Trophy, Crown, ArrowRight } from 'lucide-react';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useAutoMatteImage } from '@/hooks/use-auto-matte-image';
import type { LuckBagWithCount } from '@/app/(main)/lucky-bags/page';

interface LuckyBagRedPacketCardProps {
  bag: LuckBagWithCount;
  isCenter?: boolean;
  priority?: boolean;
  onClick?: () => void;
  className?: string;
  variant?: 'carousel' | 'standard';
}

/**
 * 滿團福袋卡片（與 GodPack 一番賞池統一：暗黑曜石 #0a0f1c × 香檳金 #FDE68A）
 */
export function LuckyBagRedPacketCard({
  bag,
  isCenter = false,
  priority = false,
  onClick,
  className,
  variant = 'carousel',
}: LuckyBagRedPacketCardProps) {
  const isDone = bag.status === '已開獎';
  const currency = bag.currency || 'diamond';
  const progress = Math.min(100, Math.round((bag.participantCount / (bag.totalParticipants || 1)) * 100));
  const isNearFull = progress >= 80 && !isDone;
  const remainingSlots = Math.max(0, (bag.totalParticipants || 0) - (bag.participantCount || 0));

  const shouldMatte = variant === 'standard' || isCenter;
  const mattedImageUrl = useAutoMatteImage(shouldMatte ? bag.prizeCards?.first?.imageUrl : undefined, {
    darkThreshold: 65,
    trimInset: 2,
    feather: true,
  });

  if (variant === 'standard') {
    return (
      <Link
        href={`/lucky-bags/${bag.id}`}
        className={cn(
          'group relative flex flex-col lg:flex-row p-4 sm:p-6 rounded-2xl border transition-all duration-300 cursor-pointer overflow-hidden select-none',
          'bg-[#0a0f1c]/95 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]',
          isDone
            ? 'border-white/[0.08] opacity-75'
            : isNearFull
            ? 'border-amber-300/60 hover:border-amber-300/80'
            : 'border-white/[0.1] hover:border-amber-300/45',
          'hover:-translate-y-1',
          className
        )}
      >
        {/* 頂部香檳金高光邊條 */}
        <div className="pointer-events-none absolute inset-x-10 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent" />

        {/* 左側：大獎卡展示 */}
        <div className="relative w-full lg:flex-[1.2] flex flex-col sm:flex-row items-center sm:items-stretch gap-4 sm:gap-5 p-4 rounded-xl bg-white/[0.03] border border-white/[0.08]">
          {/* 狀態角標 */}
          <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 flex-wrap">
            <Badge
              className={cn(
                'text-[10px] sm:text-[11px] font-black px-2.5 py-0.5 rounded-full border flex items-center gap-1',
                isDone
                  ? 'bg-black/60 text-slate-300 border-white/10'
                  : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-0'
              )}
            >
              {isDone ? (
                <span>已開獎</span>
              ) : (
                <>
                  <Sparkles className="w-3 h-3" />
                  <span>募集中</span>
                </>
              )}
            </Badge>

            {isNearFull && !isDone && (
              <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/45 text-[10px] sm:text-[11px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                <Flame className="w-3 h-3 text-amber-300" />
                <span>剩 {remainingSlots} 格滿團</span>
              </Badge>
            )}
          </div>

          {/* 頭獎卡展台 */}
          <div
            className={cn(
              'relative w-32 sm:w-44 aspect-[2.5/3.5] shrink-0 rounded-xl overflow-hidden border border-amber-300/35 bg-black/50 mt-7 sm:mt-0 transition-transform duration-300 group-hover:scale-[1.03] mx-auto sm:mx-0',
              isDone && 'opacity-60 grayscale-[30%]'
            )}
          >
            {bag.prizeCards?.first ? (
              <SafeImage
                src={mattedImageUrl || bag.prizeCards.first.imageUrl}
                alt={bag.prizeCards.first.name}
                fill
                showSkeleton={false}
                className="object-contain p-1"
                priority={priority}
                sizes="(max-width: 640px) 160px, 200px"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                <Crown className="w-8 h-8 text-[#FDE68A]/60 mb-1.5" />
                <span className="text-xs text-slate-400 font-bold">A 賞頭獎</span>
              </div>
            )}
            <div className="absolute bottom-1.5 inset-x-1.5 text-center">
              <span className="text-[10px] font-bold text-[#FDE68A] bg-black/80 px-2 py-0.5 rounded-md border border-amber-300/40 inline-flex items-center gap-1">
                <Crown className="w-3 h-3" />
                A 賞頭獎
              </span>
            </div>
          </div>

          {/* 福袋標題與資訊 */}
          <div className="w-full min-w-0 flex-1 flex flex-col justify-between text-center sm:text-left space-y-3 py-1">
            <div>
              <span className="text-[11px] font-bold text-[#FDE68A]/85 tracking-wide block mb-1">
                透明滿團福袋
              </span>
              <h3 className="text-base sm:text-xl font-black text-white group-hover:text-[#FDE68A] transition-colors line-clamp-2 leading-snug">
                {bag.name}
              </h3>
            </div>

            {bag.prizeCards?.first && (
              <div className="w-full min-w-0 flex items-center gap-2.5 text-xs text-slate-200 bg-black/40 p-2.5 rounded-xl border border-white/[0.08] text-left">
                <div className="w-7 h-7 rounded-lg bg-amber-400/10 border border-amber-300/35 flex items-center justify-center shrink-0">
                  <Trophy className="w-3.5 h-3.5 text-[#FDE68A]" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold text-[#FDE68A] block leading-none mb-1">
                    頭獎卡片
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                    {bag.prizeCards.first.name}
                  </p>
                </div>
              </div>
            )}

            {isDone && bag.winners?.first && (
              <div className="text-[11px] font-numbers tabular-nums font-black text-[#FDE68A] bg-amber-400/10 px-3 py-1 rounded-lg border border-amber-300/35 inline-flex items-center gap-1.5 w-fit mx-auto sm:mx-0">
                <Sparkles className="w-3.5 h-3.5" />
                <span>頭獎幸運兒：#{bag.winners.first} 號位</span>
              </div>
            )}
          </div>
        </div>

        {/* 右側：參與進度與控制面板 */}
        <div className="w-full lg:flex-1 flex flex-col justify-between p-2 sm:p-5 text-white mt-3 lg:mt-0 gap-4">
          <div className="space-y-4">
            <div className="flex justify-between items-end border-b border-white/[0.08] pb-3.5">
              <div className="space-y-1">
                <p className="text-[11px] font-bold text-slate-400">每格單價</p>
                <div className="flex items-center gap-1.5">
                  <p className="text-2xl sm:text-3xl font-black text-[#FDE68A] font-numbers tabular-nums tracking-tight">
                    {(bag.price || 0).toLocaleString()}
                  </p>
                  {currency === 'diamond' ? (
                    <DiamondIcon className="w-5 h-5 text-cyan-300 shrink-0" />
                  ) : (
                    <PPlusIcon className="w-5 h-5 text-[#FDE68A] shrink-0" />
                  )}
                </div>
              </div>
              <div className="text-right space-y-1">
                <p className="text-[11px] font-bold text-slate-400">認購進度</p>
                <p className="text-base sm:text-2xl font-black text-white font-numbers tabular-nums">
                  <span className="text-[#FDE68A]">{bag.participantCount}</span>
                  <span className="text-slate-400 font-normal text-sm sm:text-base">
                    {' '}
                    / {bag.totalParticipants} 格
                  </span>
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs font-numbers tabular-nums font-bold">
                <span className="text-slate-400">
                  剩 <span className="text-white">{remainingSlots}</span> 格滿團
                </span>
                <span className="text-[#FDE68A]">{progress}%</span>
              </div>
              <div className="w-full bg-black/50 h-2.5 rounded-full overflow-hidden border border-white/[0.08] p-0.5">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-700',
                    isDone
                      ? 'bg-slate-600'
                      : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500'
                  )}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>

          <div className="w-full flex items-center justify-center gap-2 font-black text-xs sm:text-sm text-[#120d02] bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-6 py-3 rounded-xl shadow-[0_4px_20px_rgba(251,191,36,0.25)] group-hover:brightness-105 active:scale-[0.98] transition-all">
            <span>{isDone ? '查看開獎結果' : '進入卡池 · 立即選位'}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </div>
      </Link>
    );
  }

  // === 3D 展示台直立卡片（比照 GodPack 一番賞池：暗黑曜石 × 香檳金微光外框 × 頭獎市值暴擊資訊）===
  const topPrizeValue = Number(bag.prizeCards?.first?.sellPrice || 0);
  const pricePerSpot = Math.max(1, Number(bag.price || 1));
  const topMultiplier = topPrizeValue > pricePerSpot ? Math.round((topPrizeValue / pricePerSpot) * 10) / 10 : 0;
  const subCardCount =
    (bag.prizeCards?.second ? 1 : 0) +
    (bag.prizeCards?.third ? 1 : 0) +
    (bag.otherPrizesList?.length || 0);
  const pointFloorCount = bag.otherPointsList?.length || 0;

  return (
    <div
      onClick={onClick}
      className={cn(
        'group relative w-full h-full rounded-[1.85rem] sm:rounded-[2.05rem] p-[1.5px] select-none transition-[transform,box-shadow,opacity] duration-300 cursor-pointer',
        isCenter
          ? 'bg-gradient-to-b from-[#FDE68A]/85 via-amber-400/35 to-amber-300/60 shadow-[0_26px_70px_rgba(0,0,0,0.94),0_0_48px_rgba(253,230,138,0.18)]'
          : 'bg-gradient-to-b from-white/[0.18] via-white/[0.06] to-white/[0.12] hover:from-amber-300/55 hover:to-amber-400/30 opacity-85 shadow-[0_18px_40px_rgba(0,0,0,0.85)]',
        className
      )}
    >
      {/* 外層極微光邊緣高光（僅中央聚焦卡） */}
      {isCenter && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[3px] rounded-[2.15rem] bg-gradient-to-b from-amber-200/[0.08] via-transparent to-amber-300/[0.06] blur-sm -z-10"
        />
      )}

      {/* 內層純淨曜石本體 */}
      <div className="relative w-full h-full rounded-[calc(1.85rem-1.5px)] sm:rounded-[calc(2.05rem-1.5px)] overflow-hidden flex flex-col justify-between bg-[#0a0f1c] ring-1 ring-inset ring-white/[0.06]">
        {/* 頂部精工金屬飾條 */}
        <div className="pointer-events-none absolute inset-x-10 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent z-30" />
        <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-0 w-14 h-[3px] rounded-b-full bg-[#FDE68A]/70 z-30" />

        {/* 四角精工金屬定位角標 */}
        <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-2.5 h-2.5 border-t border-l border-amber-300/45 rounded-tl-[4px] z-30" />
        <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-2.5 h-2.5 border-t border-r border-amber-300/45 rounded-tr-[4px] z-30" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 w-2.5 h-2.5 border-b border-l border-amber-300/35 rounded-bl-[4px] z-30" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 w-2.5 h-2.5 border-b border-r border-amber-300/35 rounded-br-[4px] z-30" />

        {/* 柔和頂光與內部斜向微光層 */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_14%,rgba(253,230,138,0.12),transparent_60%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-tr from-transparent via-amber-200/[0.03] to-transparent" />

        {/* 頂部資訊列：對齊一番賞池（左：實心鑽石＋價格 / 右：暴擊倍數＋募集中） */}
        <div className="relative z-20 flex items-center justify-between px-4 pt-4 pb-1 gap-2">
          <div className="inline-flex items-baseline gap-1.5">
            {currency === 'diamond' ? (
              <DiamondIcon className="w-4 h-4 text-cyan-300 self-center shrink-0" />
            ) : (
              <PPlusIcon className="w-4 h-4 text-[#FDE68A] self-center shrink-0" />
            )}
            <span className="text-xl sm:text-[22px] font-black font-numbers tabular-nums tracking-tight text-white leading-none">
              {(bag.price || 0).toLocaleString()}
            </span>
            <span className="text-[11px] font-bold text-slate-400">/格</span>
          </div>

          <div className="flex items-center gap-1.5">
            {topMultiplier >= 2 && (
              <span className="rounded-full bg-amber-400/15 border border-amber-300/40 px-2 py-0.5 text-[10px] font-black text-[#FDE68A] font-numbers tabular-nums">
                {topMultiplier}x
              </span>
            )}
            <span
              className={cn(
                'text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border',
                isDone
                  ? 'bg-black/60 text-slate-300 border-white/10'
                  : isNearFull
                  ? 'bg-amber-400/20 text-[#FDE68A] border-amber-300/50 animate-pulse'
                  : 'bg-white/[0.04] text-slate-300 border-white/[0.1]'
              )}
            >
              {isDone ? '已開獎' : isNearFull ? '即將滿團' : '募集中'}
            </span>
          </div>
        </div>

        {/* 中央頭獎展示區（更大更純淨的展台，比照一番賞池） */}
        <div className="relative flex-1 flex flex-col items-center justify-between px-4 pt-1 pb-4 z-10 min-h-0">
          <div className="relative w-full flex-1 min-h-[200px] sm:min-h-[235px] my-1 flex items-center justify-center overflow-hidden px-3 py-1">
            <div className="pointer-events-none absolute inset-2 rounded-full bg-[radial-gradient(circle_at_50%_46%,rgba(253,230,138,0.16),transparent_68%)]" />
            {bag.prizeCards?.first ? (
              <div className="relative w-full h-full max-h-[235px] sm:max-h-[265px] flex items-center justify-center">
                <SafeImage
                  src={mattedImageUrl || bag.prizeCards.first.imageUrl}
                  alt={bag.prizeCards.first.name}
                  fill
                  showSkeleton={false}
                  className="object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.88)] transition-transform duration-300 group-hover:scale-[1.04]"
                  sizes="(max-width: 640px) 240px, 300px"
                  priority={priority}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center">
                <Crown className="w-9 h-9 text-[#FDE68A]/60 mb-1.5" />
                <span className="text-xs text-slate-400 font-bold">A 賞頭獎</span>
              </div>
            )}
          </div>

          {/* 底部整合區：頭獎市值列 ＋ 剩餘格數與進度條（移除重複黃色按鈕，整體與一番賞池一致） */}
          <div className="w-full space-y-2.5 mt-1 shrink-0">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-0.5 rounded bg-gradient-to-r from-[#FDE68A] to-amber-400 px-1.5 py-0.5 text-[9.5px] font-black text-[#120d02] shrink-0 leading-none">
                    <Crown className="w-2.5 h-2.5" />
                    A賞
                  </span>
                  <p className="text-[11px] font-bold text-white truncate">
                    {bag.prizeCards?.first?.name || bag.name}
                  </p>
                </div>
                <p className="text-[10px] text-slate-400 mt-1 truncate font-numbers tabular-nums">
                  {bag.totalParticipants} 格 · 100% 必中{subCardCount > 0 ? ` · ${subCardCount + 1} 張實卡` : ''}{pointFloorCount > 0 ? ` · ${pointFloorCount} 格保底` : ''}
                </p>
              </div>
              {topPrizeValue > 0 && (
                <div className="shrink-0 text-right">
                  <span className="block text-[9.5px] font-semibold text-slate-400 leading-none">
                    頭獎市值
                  </span>
                  <span className="text-xs font-black font-numbers tabular-nums text-[#FDE68A]">
                    NT${topPrizeValue.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* 剩餘格數 ＋ 黃金進度條 */}
            <div className="space-y-1.5 px-0.5">
              <div className="flex justify-between items-center text-[11px] font-numbers tabular-nums">
                <span className="font-semibold text-slate-400">剩餘格數</span>
                <span className="font-black text-white">
                  <span className="text-[#FDE68A]">{remainingSlots}</span> / {bag.totalParticipants}
                </span>
              </div>
              <div className="w-full bg-white/[0.08] h-1.5 rounded-full overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-500',
                    isDone
                      ? 'bg-slate-600'
                      : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500'
                  )}
                  style={{ width: `${Math.max(progress, isDone ? 100 : 4)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
