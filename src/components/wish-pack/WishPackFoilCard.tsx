'use client';

import React from 'react';
import { Crown, Diamond, Sparkles } from 'lucide-react';
import type { WishCatalogCard, WishSportCategory } from '@/types/wish-pack';

interface WishPackFoilCardProps {
  sport: WishSportCategory | null;
  topCard: WishCatalogCard | null;
  selectedCount: number;
  singlePrice: number;
  probAPct: number;
  pulseKey?: number;
  onClick?: () => void;
  clickable?: boolean;
  ctaHint?: string;
}

const SPORT_FOIL_THEMES: Record<
  string,
  {
    emoji: string;
    label: string;
    bodyBg: string;
    border: string;
    crimp: string;
    glow: string;
    badgeBg: string;
  }
> = {
  basketball: {
    emoji: '🏀',
    label: '籃球專屬包',
    bodyBg: 'from-[#2a1f0d] via-[#14100a] to-[#0a0d16]',
    border: 'border-amber-300/60',
    crimp: 'rgba(251, 191, 36, 0.55)',
    glow: 'rgba(251, 191, 36, 0.28)',
    badgeBg: 'bg-amber-500/20 border-amber-300/45 text-amber-200',
  },
  baseball: {
    emoji: '⚾',
    label: '棒球專屬包',
    bodyBg: 'from-[#0d1f3c] via-[#0a1326] to-[#070b14]',
    border: 'border-sky-300/55',
    crimp: 'rgba(56, 189, 248, 0.55)',
    glow: 'rgba(56, 189, 248, 0.25)',
    badgeBg: 'bg-sky-500/20 border-sky-300/45 text-sky-200',
  },
  soccer: {
    emoji: '⚽',
    label: '足球專屬包',
    bodyBg: 'from-[#0c291f] via-[#091815] to-[#070b14]',
    border: 'border-emerald-300/55',
    crimp: 'rgba(52, 211, 153, 0.55)',
    glow: 'rgba(16, 185, 129, 0.25)',
    badgeBg: 'bg-emerald-500/20 border-emerald-300/45 text-emerald-200',
  },
  pokemon: {
    emoji: '⚡',
    label: '寶可夢專屬包',
    bodyBg: 'from-[#23123a] via-[#130d24] to-[#070b14]',
    border: 'border-violet-300/55',
    crimp: 'rgba(167, 139, 250, 0.55)',
    glow: 'rgba(139, 92, 246, 0.25)',
    badgeBg: 'bg-violet-500/20 border-violet-300/45 text-violet-200',
  },
  other: {
    emoji: '✨',
    label: '典藏專屬包',
    bodyBg: 'from-[#1c1a16] via-[#0f1320] to-[#070b14]',
    border: 'border-amber-300/45',
    crimp: 'rgba(253, 230, 138, 0.45)',
    glow: 'rgba(253, 230, 138, 0.2)',
    badgeBg: 'bg-amber-400/15 border-amber-300/35 text-amber-200',
  },
};

export function WishPackFoilCard({
  sport,
  topCard,
  selectedCount,
  singlePrice,
  probAPct,
  pulseKey = 0,
  onClick,
  clickable = true,
  ctaHint,
}: WishPackFoilCardProps) {
  const theme = SPORT_FOIL_THEMES[sport || 'basketball'] || SPORT_FOIL_THEMES.other;

  return (
    <div className="relative flex flex-col items-center">
      {/* 背後微光暈 */}
      <div
        className="pointer-events-none absolute -inset-3 rounded-3xl blur-2xl opacity-70 transition-all duration-500"
        style={{ background: `radial-gradient(circle, ${theme.glow} 0%, transparent 70%)` }}
        aria-hidden="true"
      />

      <div
        key={pulseKey}
        role={clickable && onClick ? 'button' : undefined}
        tabIndex={clickable && onClick ? 0 : undefined}
        onClick={clickable ? onClick : undefined}
        className={`group relative w-full max-w-[270px] rounded-2xl border ${theme.border} bg-gradient-to-b ${theme.bodyBg} shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden transition-transform duration-300 ${
          clickable && onClick ? 'cursor-pointer hover:scale-[1.02] active:scale-[0.98]' : ''
        }`}
      >
        {/* 頂部金屬鋸齒壓紋 */}
        <div
          className="h-3 w-full border-b border-white/10"
          style={{
            backgroundImage: `repeating-linear-gradient(90deg, ${theme.crimp} 0px, ${theme.crimp} 2px, transparent 2px, transparent 6px)`,
          }}
        />

        {/* 卡包抬頭 */}
        <div className="px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-black tracking-[0.22em] text-[#FDE68A]/90">
              P+ CARDER
            </div>
            <div className="text-xs font-bold text-white truncate">
              {theme.label}
            </div>
          </div>
          <div className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${theme.badgeBg}`}>
            <span>{theme.emoji}</span>
            <span className="tabular-nums">{selectedCount} 張 A 賞</span>
          </div>
        </div>

        {/* 中央透明視窗：展示最大獎卡片 */}
        <div className="px-3.5">
          <div className="relative aspect-[3/4] w-full rounded-xl border border-white/15 bg-black/55 p-2.5 flex items-center justify-center overflow-hidden shadow-inner">
            {topCard ? (
              <>
                {topCard.imageUrl ? (
                  <img
                    src={topCard.imageUrl}
                    alt={topCard.title}
                    className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-center px-2">
                    <Sparkles className="h-8 w-8 text-amber-300/50" />
                    <span className="text-xs font-bold text-slate-200 line-clamp-3">{topCard.title}</span>
                  </div>
                )}

                {/* 最大賞與估值銘牌 */}
                <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/80 border border-amber-300/50 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                    <Crown className="h-3 w-3 text-amber-300" />
                    最大賞
                  </span>
                  <span className="rounded-full bg-black/85 border border-white/15 px-2 py-0.5 text-[10.5px] font-black text-white tabular-nums">
                    NT${topCard.value.toLocaleString()}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center text-center gap-2 px-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-dashed border-amber-300/40 bg-amber-400/5">
                  <Sparkles className="h-6 w-6 text-amber-300/60" />
                </div>
                <div className="text-xs font-bold text-slate-300">尚未裝入 A 賞</div>
                <div className="text-[10.5px] text-slate-500 leading-relaxed">
                  點擊左側卡片即可裝入您的專屬卡包
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 卡包底部：動態單抽價 + A 賞機率 */}
        <div className="px-3.5 pt-3 pb-2.5 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-center gap-1 text-base font-black text-[#FDE68A]">
              <Diamond className="h-4 w-4 text-cyan-300 fill-cyan-300/20" />
              <span>{selectedCount > 0 ? singlePrice.toLocaleString() : '---'}</span>
              <span className="text-[10.5px] font-medium text-slate-400">/抽</span>
            </div>
            <div className="text-[11px] font-bold text-amber-200/90">
              A 賞 {selectedCount > 0 ? `${probAPct.toFixed(2)}%` : '--%'}
            </div>
          </div>

          {ctaHint && selectedCount > 0 && (
            <div className="rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-1.5 text-center text-[11px] font-black text-[#120d02] shadow-sm group-hover:brightness-105">
              {ctaHint}
            </div>
          )}
        </div>

        {/* 底部金屬鋸齒壓紋 */}
        <div
          className="h-3 w-full border-t border-white/10"
          style={{
            backgroundImage: `repeating-linear-gradient(90deg, ${theme.crimp} 0px, ${theme.crimp} 2px, transparent 2px, transparent 6px)`,
          }}
        />
      </div>
    </div>
  );
}
