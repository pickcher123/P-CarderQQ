'use client';

import React from 'react';
import { Crown, Gem, Sparkles } from 'lucide-react';
import { SportCategoryIcon } from '@/components/icons';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import type { SportCategoryKey } from '@/components/icons';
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
  compact?: boolean;
  tierLabel?: string;
}

/** 與 /draw 旋轉門完全同款的 SVG 鋁箔鋸齒封邊 */
function FoilZigzagEdge({ position, fill }: { position: 'top' | 'bottom'; fill: string }) {
  const teeth = 26;
  const step = 100 / teeth;
  const pts: string[] = [];
  if (position === 'top') {
    pts.push('0,10');
    for (let i = 0; i < teeth; i++) {
      pts.push(`${(i * step + step / 2).toFixed(2)},0`);
      pts.push(`${((i + 1) * step).toFixed(2)},10`);
    }
    pts.push('100,10');
  } else {
    pts.push('0,0');
    for (let i = 0; i < teeth; i++) {
      pts.push(`${(i * step + step / 2).toFixed(2)},10`);
      pts.push(`${((i + 1) * step).toFixed(2)},0`);
    }
    pts.push('100,0');
  }

  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      className="w-full h-[6px] block shrink-0 pointer-events-none"
      aria-hidden="true"
    >
      <polygon points={pts.join(' ')} fill={fill} />
    </svg>
  );
}

const SPORT_FOIL_THEMES: Record<
  string,
  {
    iconKey: SportCategoryKey;
    label: string;
    bodyGradient: string;
    borderColor: string;
    crimpBg: string;
    crimpStroke: string;
    accentGlow: string;
    barGradient: string;
  }
> = {
  basketball: {
    iconKey: 'basketball',
    label: '籃球專屬包',
    bodyGradient: 'from-[#3a240c] via-[#1c1309] to-[#0c0a09]',
    borderColor: 'border-amber-300/65',
    crimpBg: '#2b1b0a',
    crimpStroke: 'rgba(253, 230, 138, 0.45)',
    accentGlow: 'rgba(251, 191, 36, 0.36)',
    barGradient: 'from-[#FDE68A] via-amber-400 to-amber-500',
  },
  baseball: {
    iconKey: 'baseball',
    label: '棒球專屬包',
    bodyGradient: 'from-[#0e274d] via-[#0b1730] to-[#070b14]',
    borderColor: 'border-sky-300/60',
    crimpBg: '#0b1e3d',
    crimpStroke: 'rgba(125, 211, 252, 0.45)',
    accentGlow: 'rgba(56, 189, 248, 0.34)',
    barGradient: 'from-sky-200 via-sky-400 to-blue-500',
  },
  soccer: {
    iconKey: 'soccer',
    label: '足球專屬包',
    bodyGradient: 'from-[#0d3526] via-[#091d17] to-[#070b14]',
    borderColor: 'border-emerald-300/60',
    crimpBg: '#09281d',
    crimpStroke: 'rgba(110, 231, 183, 0.45)',
    accentGlow: 'rgba(16, 185, 129, 0.34)',
    barGradient: 'from-emerald-200 via-emerald-400 to-teal-500',
  },
  girls: {
    iconKey: 'other',
    label: '女孩卡專屬包',
    bodyGradient: 'from-[#3d172c] via-[#1c0d19] to-[#0a0811]',
    borderColor: 'border-rose-300/60',
    crimpBg: '#2e1121',
    crimpStroke: 'rgba(253, 164, 175, 0.45)',
    accentGlow: 'rgba(244, 114, 182, 0.32)',
    barGradient: 'from-rose-200 via-pink-300 to-amber-300',
  },
  actress: {
    iconKey: 'other',
    label: '女優專屬包',
    bodyGradient: 'from-[#3b1520] via-[#1b0c12] to-[#09080f]',
    borderColor: 'border-rose-300/65',
    crimpBg: '#2c1018',
    crimpStroke: 'rgba(251, 113, 133, 0.45)',
    accentGlow: 'rgba(244, 63, 94, 0.32)',
    barGradient: 'from-amber-200 via-rose-300 to-rose-500',
  },
  tcg: {
    iconKey: 'pokemon',
    label: 'TCG 專屬包',
    bodyGradient: 'from-[#2e164d] via-[#170e2b] to-[#090814]',
    borderColor: 'border-violet-300/60',
    crimpBg: '#23113c',
    crimpStroke: 'rgba(196, 181, 253, 0.45)',
    accentGlow: 'rgba(139, 92, 246, 0.34)',
    barGradient: 'from-violet-200 via-purple-400 to-fuchsia-500',
  },
  other: {
    iconKey: 'other',
    label: '典藏專屬包',
    bodyGradient: 'from-[#251f14] via-[#111524] to-[#070b14]',
    borderColor: 'border-amber-300/50',
    crimpBg: '#1c1810',
    crimpStroke: 'rgba(253, 230, 138, 0.4)',
    accentGlow: 'rgba(253, 230, 138, 0.28)',
    barGradient: 'from-[#FDE68A] via-amber-300 to-amber-500',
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
  compact = false,
  tierLabel = 'A 賞',
}: WishPackFoilCardProps) {
  const theme = SPORT_FOIL_THEMES[sport || 'basketball'] || SPORT_FOIL_THEMES.other;
  const shortTier = tierLabel.replace(/\s*賞$/, '') || 'A';

  return (
    <div className={`relative flex flex-col items-center ${compact ? 'py-0.5' : 'py-2'}`}>
      {/* 卡包背後柔和運動色光暈 */}
      <div
        className={`pointer-events-none absolute rounded-[36px] blur-2xl opacity-80 transition-all duration-500 ${compact ? '-inset-2' : '-inset-4'}`}
        style={{ background: `radial-gradient(circle, ${theme.accentGlow} 0%, transparent 72%)` }}
        aria-hidden="true"
      />

      {/* 3D 實體鋁箔卡包本體（與 /draw 同款：鋸齒邊 + 熱壓封口 + 雙側撕口 + 枕頭膨脹光澤 + 斜向流光） */}
      <div
        role={clickable && onClick ? 'button' : undefined}
        tabIndex={clickable && onClick ? 0 : undefined}
        onClick={clickable ? onClick : undefined}
        className={`group relative flex flex-col w-full ${compact ? 'max-w-[168px]' : 'max-w-[248px]'} transition-transform duration-300 [filter:drop-shadow(0_16px_24px_rgba(0,0,0,0.85))] ${
          clickable && onClick ? 'cursor-pointer hover:-translate-y-1 hover:scale-[1.02] active:scale-[0.98]' : ''
        }`}
      >
        {/* 1. 頂部鋸齒鋁箔邊 */}
        <FoilZigzagEdge position="top" fill={theme.crimpBg} />

        {/* 2. 頂部金屬熱壓封口帶 */}
        <div
          className="relative h-3.5 w-full flex items-center justify-center overflow-hidden border-x border-amber-300/25"
          style={{
            backgroundColor: theme.crimpBg,
            backgroundImage: `linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 45%, rgba(0,0,0,0.55) 100%), repeating-linear-gradient(90deg, ${theme.crimpStroke} 0px, ${theme.crimpStroke} 1.5px, transparent 1.5px, transparent 5px)`,
          }}
        >
          <div className="absolute inset-x-0 bottom-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/75 to-transparent" />
        </div>

        {/* 3. 卡包鼓脹主體 */}
        <div
          className={`relative overflow-hidden border-x bg-gradient-to-b ${theme.bodyGradient} ${theme.borderColor} shadow-[inset_0_0_24px_rgba(253,230,138,0.12)]`}
        >
          {/* 左／右側真實撕開缺口 (Tear Notch) */}
          <span
            className="absolute top-3 -left-[5px] w-2.5 h-2.5 rotate-45 bg-[#0a0f1c] border-r border-t border-amber-300/45 z-30 pointer-events-none"
            aria-hidden="true"
          />
          <span
            className="absolute top-3 -right-[5px] w-2.5 h-2.5 rotate-45 bg-[#0a0f1c] border-l border-b border-amber-300/45 z-30 pointer-events-none"
            aria-hidden="true"
          />

          {/* 3D 枕頭立體膨脹陰影 + 鋁箔雙側金屬反光條 */}
          <div
            className="absolute inset-0 pointer-events-none z-20"
            style={{
              background:
                'linear-gradient(90deg, rgba(0,0,0,0.58) 0%, rgba(255,255,255,0.12) 11%, rgba(255,255,255,0.02) 26%, transparent 50%, rgba(255,255,255,0.02) 74%, rgba(255,255,255,0.13) 89%, rgba(0,0,0,0.60) 100%)',
            }}
          />
          {/* 頂部與底部膨脹弧光 */}
          <div
            className="absolute inset-0 pointer-events-none z-20"
            style={{
              background:
                'linear-gradient(180deg, rgba(253,230,138,0.14) 0%, transparent 14%, transparent 86%, rgba(0,0,0,0.55) 100%)',
            }}
          />
          {/* 香檳金斜向流光掃過 */}
          {selectedCount > 0 && (
            <div className="absolute inset-0 overflow-hidden pointer-events-none z-20">
              <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-[#FEF3C7]/30 to-transparent animate-foil-sweep" />
            </div>
          )}

          {/* 卡包頂部燙金品牌頭標 + 運動圖示圓章 */}
          <div className={`relative z-10 flex items-center justify-between gap-1.5 ${compact ? 'px-2 pt-1.5 pb-1' : 'px-3 pt-2.5 pb-1.5'}`}>
            <div className="flex flex-col items-start min-w-0">
              <span className={`${compact ? 'text-[8.5px]' : 'text-[10px]'} font-black tracking-[0.18em] bg-gradient-to-r from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent leading-none`}>
                P+ CARDER
              </span>
              <span className={`${compact ? 'text-[9.5px]' : 'text-[11px]'} font-black tracking-wide text-white mt-0.5 truncate max-w-full`}>
                {theme.label} · {selectedCount}張
              </span>
            </div>
            <span className={`${compact ? 'w-5 h-5' : 'w-7 h-7'} rounded-full bg-black/50 border border-amber-300/35 flex items-center justify-center shrink-0`}>
              <SportCategoryIcon category={theme.iconKey} className={compact ? 'w-3 h-3' : 'w-4 h-4'} />
            </span>
          </div>

          {/* 中央透明開窗：展示所選最大獎卡片 */}
          <div className={`relative z-10 ${compact ? 'px-2' : 'px-3'}`}>
            <div className={`relative ${compact ? 'aspect-[4/5] p-1.5' : 'aspect-[3/4] p-2'} w-full rounded-xl border border-amber-300/25 bg-black/60 flex items-center justify-center overflow-hidden shadow-[inset_0_2px_14px_rgba(0,0,0,0.85)]`}>
              {topCard ? (
                <>
                  {topCard.imageUrl ? (
                    <img
                      src={topCard.imageUrl}
                      alt={topCard.title}
                      className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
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
                    <div className="flex flex-col items-center gap-2 text-center px-2">
                      <Sparkles className="h-8 w-8 text-amber-300/50" />
                      <span className="text-xs font-bold text-slate-200 line-clamp-3">{topCard.title}</span>
                    </div>
                  )}

                  {/* 最大賞與估值銘牌 */}
                  <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/85 border border-amber-300/55 px-2 py-0.5 text-[9.5px] font-black text-[#FDE68A] whitespace-nowrap">
                      <Crown className="h-2.5 w-2.5 text-amber-300 shrink-0" />
                      最大賞
                    </span>
                    <span className="rounded-full bg-black/85 border border-white/15 px-2 py-0.5 text-[10px] font-black text-white tabular-nums">
                      NT${topCard.value.toLocaleString()}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center text-center gap-1.5 px-3">
                  <div className="text-xs font-bold text-slate-300">尚未裝入 {tierLabel}</div>
                  <div className="text-[10px] text-slate-500 leading-relaxed">
                    點擊左側卡片即可裝入您的專屬卡包
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 卡包底部：動態單抽價 + 目標賞機率 + 進度光條 */}
          <div className={`relative z-10 ${compact ? 'px-2 pt-1.5 pb-2 space-y-1.5' : 'px-3 pt-2.5 pb-2.5 space-y-2'}`}>
            <div className="flex items-baseline justify-between gap-1 tabular-nums">
              <div className={`flex items-center gap-1 ${compact ? 'text-xs' : 'text-base'} font-black text-[#FDE68A]`}>
                <Gem className={`${compact ? 'h-3 w-3' : 'h-4 w-4'} text-cyan-300 shrink-0`} />
                <span>{singlePrice > 0 ? singlePrice.toLocaleString() : '---'}</span>
                <span className="text-[9px] font-medium text-slate-400">/抽</span>
              </div>
              <div className={`${compact ? 'text-[9.5px]' : 'text-[11px]'} font-bold text-amber-200/95 whitespace-nowrap`}>
                {selectedCount > 0
                  ? probAPct >= 99.99
                    ? '自選實卡 100%'
                    : `${shortTier} ${probAPct.toFixed(2)}%`
                  : `待選 ${tierLabel}`}
              </div>
            </div>

            {/* 能量比例微光條 */}
            <div className="h-1 w-full rounded-full bg-black/55 overflow-hidden">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${theme.barGradient} transition-all duration-300`}
                style={{ width: `${selectedCount > 0 ? Math.min(100, Math.max(8, probAPct * 4)) : 28}%` }}
              />
            </div>

            {ctaHint && (
              <div className="rounded-lg bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 py-1.5 text-center text-[11px] font-black text-[#120d02] shadow-[0_4px_14px_rgba(251,191,36,0.35)] group-hover:brightness-105">
                {ctaHint}
              </div>
            )}
          </div>
        </div>

        {/* 4. 底部金屬熱壓封口帶 */}
        <div
          className="relative h-3.5 w-full overflow-hidden border-x border-amber-300/25"
          style={{
            backgroundColor: theme.crimpBg,
            backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.5) 0%, transparent 55%, rgba(255,255,255,0.12) 100%), repeating-linear-gradient(90deg, ${theme.crimpStroke} 0px, ${theme.crimpStroke} 1.5px, transparent 1.5px, transparent 5px)`,
          }}
        >
          <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#FDE68A]/55 to-transparent" />
        </div>

        {/* 5. 底部鋸齒鋁箔邊 */}
        <FoilZigzagEdge position="bottom" fill={theme.crimpBg} />
      </div>
    </div>
  );
}
