'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { PPlusIcon } from '@/components/icons';
import { Badge } from '@/components/ui/badge';

interface RandomPlayerCardProps {
  rarity?: 'common' | 'rare' | 'legendary' | string;
  count?: number;
  className?: string;
  onClick?: () => void;
  showBuybackHint?: boolean;
  points?: number;
  title?: string;
}

export function RandomPlayerCard({
  rarity = 'common',
  count = 1,
  className,
  onClick,
  showBuybackHint = true,
  points,
}: RandomPlayerCardProps) {
  const isSpecial = rarity === 'rare' || rarity === 'legendary';
  const displayTitle = isSpecial ? '隨機球員 特卡' : '隨機球員 普/特卡';
  const rawPoints = Number(points || 0);
  const buybackDiamonds =
    Number.isFinite(rawPoints) && rawPoints > 0 && rawPoints !== 50
      ? Math.round(rawPoints)
      : 40;

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative w-full aspect-[3/5] rounded-xl overflow-hidden select-none cursor-pointer transition-transform duration-200 ease-out-expo [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.02] group shadow-xl bg-[#0a0f1c]',
        className
      )}
    >
      {/* 1. PSA 鑑定殼實體底圖 */}
      <img
        src="/images/psa-slab-frame.jpg"
        alt="PSA Slab"
        className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
      />

      {/* 2. 極簡上方標籤 */}
      <div className="absolute top-[5.6%] left-[7.6%] right-[7.6%] h-[12.8%] bg-[#f7f7f7] rounded-[2px] px-2 py-1 flex items-center justify-between gap-1 pointer-events-none select-none overflow-hidden shadow-inner">
        <div className="min-w-0 leading-tight text-[#111827] font-mono">
          <div className="text-[7px] sm:text-[8px] font-black tracking-tight truncate">
            P+CARDER
          </div>
          <div className="text-[6.5px] sm:text-[7.5px] font-bold text-slate-600 truncate">
            {isSpecial ? 'SPECIAL' : 'MYSTERY'}
          </div>
        </div>
        <div className="text-right shrink-0 leading-tight text-[#111827] font-mono">
          <div className="text-[7px] sm:text-[8px] font-black">
            {isSpecial ? 'GEM 10' : 'MINT 9'}
          </div>
        </div>
      </div>

      {/* 3. 極簡暗黑曜石 × 香檳金卡面（僅保留品牌徽記、標題與價值） */}
      <div
        className={cn(
          'absolute top-[25.2%] left-[11.2%] right-[11.2%] bottom-[6.8%] rounded-md overflow-hidden flex flex-col items-center justify-center p-2.5 sm:p-3 border text-center gap-2',
          isSpecial
            ? 'bg-gradient-to-b from-[#171206] via-[#0a0f1c] to-[#080c16] border-amber-300/50'
            : 'bg-gradient-to-b from-[#10182b] via-[#0a0f1c] to-[#070b14] border-white/15'
        )}
      >
        <div
          className={cn(
            'absolute -inset-6 rounded-full blur-2xl opacity-20 group-hover:opacity-35 transition-opacity pointer-events-none',
            isSpecial ? 'bg-amber-400' : 'bg-amber-300/45'
          )}
        />

        <PPlusIcon className="relative z-10 w-5 h-5 sm:w-6 sm:h-6 text-[#FDE68A]/90" />

        <h3 className="relative z-10 font-headline font-black text-[11px] sm:text-xs md:text-sm tracking-tight leading-snug text-[#FDE68A]">
          {displayTitle}
        </h3>

        {showBuybackHint && (
          <span className="relative z-10 px-2.5 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/40 text-[9.5px] sm:text-[10.5px] font-mono font-black text-[#FDE68A] tabular-nums">
            價值 {buybackDiamonds} 鑽
          </span>
        )}
      </div>

      {/* Stack Count Badge (if count > 1) */}
      {count > 1 && (
        <div className="absolute top-2 right-2 z-20">
          <Badge className="bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] font-black text-xs sm:text-sm px-2.5 py-0.5 rounded-full shadow-lg border border-amber-200/70">
            x{count}
          </Badge>
        </div>
      )}
    </div>
  );
}
