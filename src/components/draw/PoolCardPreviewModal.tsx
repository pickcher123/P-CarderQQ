'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CardItem } from '@/components/card-item';
import { RandomPlayerCard } from '@/components/random-player-card';
import type { HybridTierCode } from '@/types/draw';

export interface PoolCardPreviewModalProps {
  previewCard: any;
  pool: {
    cardTiers?: Record<string, HybridTierCode>;
    isHybridBlindSpMode?: boolean;
    isBlindBoxMode?: boolean;
  };
  rarityStyles: Record<string, { label: string; badgeBg: string }>;
  onClose: () => void;
}

const TIER_BADGE_STYLES: Record<HybridTierCode, { label: string; cls: string }> = {
  A: { label: 'A 賞', cls: 'bg-amber-400/20 text-[#FDE68A] border-amber-300/60' },
  SP: { label: 'SP 賞', cls: 'bg-black/80 text-[#FDE68A] border-amber-300/75' },
  B: { label: 'B 賞', cls: 'bg-slate-200/15 text-slate-100 border-slate-300/50' },
  C: { label: 'C 賞', cls: 'bg-amber-800/35 text-amber-200 border-amber-500/55' },
  D: { label: 'D 賞', cls: 'bg-white/[0.08] text-slate-200 border-white/20' },
  LAST: { label: '最後賞', cls: 'bg-gradient-to-r from-[#FDE68A]/25 to-amber-400/25 text-[#FDE68A] border-amber-300/65' },
};

export function PoolCardPreviewModal({
  previewCard,
  pool,
  rarityStyles,
  onClose,
}: PoolCardPreviewModalProps) {
  if (!previewCard || typeof document === 'undefined') return null;

  const resolvedTier: HybridTierCode | undefined = previewCard.isLastPrize
    ? undefined
    : previewCard.tierCode ||
      (previewCard.id ? pool.cardTiers?.[previewCard.id] : undefined) ||
      (pool.isHybridBlindSpMode
        ? previewCard.rarity === 'legendary'
          ? 'A'
          : previewCard.rarity === 'rare'
            ? 'B'
            : 'C'
        : undefined);

  const badgeLabel = previewCard.isLastPrize
    ? '最後賞'
    : resolvedTier
      ? TIER_BADGE_STYLES[resolvedTier].label
      : rarityStyles[previewCard.rarity]?.label || previewCard.rarity;

  const badgeClass = previewCard.isLastPrize
    ? 'bg-gradient-to-r from-[#FDE68A]/25 to-amber-400/25 text-[#FDE68A] border-amber-300/65'
    : resolvedTier
      ? TIER_BADGE_STYLES[resolvedTier].cls
      : rarityStyles[previewCard.rarity]?.badgeBg || 'bg-slate-900 text-slate-300 border-white/10';

  return createPortal(
    <div
      className="fixed inset-0 h-[100dvh] w-screen z-[110] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/85 backdrop-blur-xl animate-in fade-in-0 duration-200 select-none"
      onClick={onClose}
    >
      <div
        className="relative max-w-[min(92vw,360px)] w-full bg-gradient-to-b from-slate-900/95 via-[#0c1220]/95 to-slate-950/95 border border-white/20 rounded-[28px] p-5 sm:p-6 flex flex-col items-center justify-center gap-3.5 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9),0_0_50px_rgba(255,255,255,0.06)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-32 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        <button
          type="button"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-all cursor-pointer z-20"
          onClick={onClose}
          aria-label="關閉預覽"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="text-center w-full px-2 flex flex-col items-center gap-1 pt-1">
          <div className="flex items-center gap-2 flex-wrap justify-center">
            <span
              className={cn(
                'text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border shadow-sm',
                badgeClass
              )}
            >
              {badgeLabel}
            </span>
            {previewCard.quantity !== undefined && !pool.isBlindBoxMode && !pool.isHybridBlindSpMode && !(pool as any).isBlindSanitized && (
              <span className="text-[10px] font-bold text-slate-400 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full font-mono tabular-nums">
                庫存 {previewCard.quantity} 包
              </span>
            )}
          </div>
          <h3 className="font-bold text-[11px] sm:text-xs text-slate-100 tracking-normal text-center leading-snug break-words mt-0.5">
            {previewCard.name}
          </h3>
        </div>

        <div className="w-full max-w-[220px] sm:max-w-[240px] aspect-[2.5/3.5] my-1 drop-shadow-[0_15px_30px_rgba(0,0,0,0.85)]">
          {previewCard.isPoints ? (
            <RandomPlayerCard
              rarity={previewCard.rarity}
              points={previewCard.points}
              title={previewCard.name}
              showBuybackHint={true}
              className="w-full h-full aspect-[2.5/3.5] rounded-xl"
            />
          ) : (
            <CardItem
              name={previewCard.name}
              imageUrl={previewCard.imageUrl}
              backImageUrl={previewCard.backImageUrl}
              imageHint={previewCard.name}
              rarity={previewCard.rarity}
              isFlippable={true}
              className="w-full h-full aspect-[2.5/3.5]"
            />
          )}
        </div>

        {!previewCard.isPoints && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-semibold text-slate-300 shadow-sm">
            <Sparkles className="w-3 h-3 text-amber-400 animate-pulse" />
            <span>點擊卡片可 3D 翻面觀看背卡</span>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
