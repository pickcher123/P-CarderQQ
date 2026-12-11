'use client';

import React from 'react';
import * as VisuallyHiddenPrimitive from '@radix-ui/react-visually-hidden';
import { Sparkles, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CardItem } from '@/components/card-item';
import { RandomPlayerCard } from '@/components/random-player-card';

export interface DrawPrizePreviewModalProps {
  previewCard: any | null;
  onClose: () => void;
}

export function DrawPrizePreviewModal({ previewCard, onClose }: DrawPrizePreviewModalProps) {
  const isPointsCard = Boolean(
    previewCard?.isPoints || previewCard?.type === 'points' || previewCard?.name?.includes('隨機球員')
  );

  return (
    <Dialog open={!!previewCard} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[min(92vw,360px)] bg-slate-950/95 backdrop-blur-2xl border border-white/10 rounded-[28px] p-5 flex flex-col items-center justify-center gap-3.5 [&>button:last-child]:hidden z-[200] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] overflow-hidden">
        <DialogTitle>
          <VisuallyHiddenPrimitive.Root>卡片預覽</VisuallyHiddenPrimitive.Root>
        </DialogTitle>
        {previewCard && (
          <div className="w-full flex flex-col items-center gap-3">
            <div className="text-center w-full px-2 space-y-1">
              <p className="text-[11px] sm:text-xs font-bold text-slate-100 leading-snug break-words px-1">{previewCard.name}</p>
              {!isPointsCard && (
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {previewCard.category && (
                    <span className="text-[10px] font-bold text-slate-300 px-2 py-0.5 rounded-full bg-white/10 border border-white/15">
                      {previewCard.category}
                    </span>
                  )}
                  {(previewCard.sellPrice || 0) > 0 && (
                    <span className="text-[10px] font-code font-black text-amber-300 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 tabular-nums">
                      參考估值 {Number(previewCard.sellPrice).toLocaleString()}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="w-full max-w-[230px] aspect-[2.5/4] drop-shadow-[0_15px_30px_rgba(0,0,0,0.85)]">
              {isPointsCard ? (
                <RandomPlayerCard
                  rarity={previewCard.rarity}
                  points={previewCard.points}
                  title={previewCard.name}
                  showBuybackHint={false}
                  className="w-full h-full aspect-[2.5/4] rounded-xl"
                />
              ) : (
                <CardItem
                  name={previewCard.name}
                  imageUrl={previewCard.imageUrl}
                  backImageUrl={previewCard.backImageUrl}
                  imageHint={previewCard.name}
                  rarity={previewCard.rarity}
                  isFlippable={true}
                  className="w-full h-full aspect-[2.5/4]"
                />
              )}
            </div>
            {!previewCard.isPoints && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-semibold text-slate-300">
                <Sparkles className="w-3 h-3 text-amber-400 animate-pulse" />
                <span>點擊卡片可 3D 翻面觀看背卡</span>
              </div>
            )}
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full bg-white/5 hover:bg-white/15 border border-white/10 h-9 w-9 text-slate-300 hover:text-white transition-all"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </DialogContent>
    </Dialog>
  );
}
