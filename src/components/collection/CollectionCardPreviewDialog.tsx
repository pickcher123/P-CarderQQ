'use client';

import React from 'react';
import * as VisuallyHiddenPrimitive from '@radix-ui/react-visually-hidden';
import { motion } from 'framer-motion';
import { CheckSquare, Gem, RefreshCw, RotateCw } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CardItem } from '@/components/card-item';

export interface CollectionCardPreviewDialogProps {
  previewCard: any | null;
  buyback: { diamonds: number; pPoints: number; rebateRatePct: number } | null;
  isSelected: boolean;
  onClose: () => void;
  onToggleSelect: (cardId: string, nextSelected: boolean) => void;
  onQuickSellSingle: (cardId: string) => void;
}

export function CollectionCardPreviewDialog({
  previewCard,
  buyback,
  isSelected,
  onClose,
  onToggleSelect,
  onQuickSellSingle,
}: CollectionCardPreviewDialogProps) {
  return (
    <Dialog open={!!previewCard} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[min(94vw,400px)] bg-[#0a0f1c]/95 backdrop-blur-3xl border border-white/[0.1] border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.9)] p-5 sm:p-6 overflow-hidden flex flex-col items-center justify-center gap-4 rounded-2xl text-white">
        <DialogTitle>
          <VisuallyHiddenPrimitive.Root>Card Showroom</VisuallyHiddenPrimitive.Root>
        </DialogTitle>
        {previewCard && buyback && (
          <div className="w-full flex flex-col items-center gap-4">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-44 bg-amber-400/10 blur-2xl pointer-events-none" />

            <div className="flex flex-col items-center text-center gap-1.5 relative z-10">
              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                {previewCard.category && (
                  <span className="bg-white/[0.05] text-[#FDE68A] border border-amber-300/35 text-[10px] px-2 py-0.5 rounded-full font-bold">
                    {previewCard.category}
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-xl font-black font-headline tracking-tight text-white uppercase max-w-xs text-center leading-snug drop-shadow-md">
                {previewCard.name}
              </h2>
            </div>

            <div className="w-full max-w-[210px] aspect-[2.5/3.5] perspective-1000 my-1 relative z-10">
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="relative w-full h-full group"
              >
                <div className="absolute -inset-4 bg-amber-400/15 blur-xl opacity-75 group-hover:opacity-100 transition-opacity pointer-events-none" />
                <CardItem
                  name={previewCard.name}
                  imageUrl={previewCard.imageUrl}
                  backImageUrl={previewCard.backImageUrl}
                  imageHint={previewCard.imageHint}
                  rarity={previewCard.rarity}
                  isFlippable={true}
                  priority={true}
                />
              </motion.div>
            </div>

            <div className="flex flex-col items-center gap-2.5 w-full pt-1 relative z-10">
              {previewCard.source === 'wish-pack-redeem' || previewCard.source === 'group-break' ? (
                <div className="w-full bg-amber-400/[0.08] border border-amber-300/35 px-4 py-2.5 rounded-xl text-xs text-amber-200 font-bold text-center">
                  {previewCard.source === 'wish-pack-redeem'
                    ? 'P+ 紅利兌換典藏卡・僅供收藏與出貨（不可轉鑽）'
                    : '團拆限定卡・僅供收藏與出貨（不可轉鑽）'}
                </div>
              ) : (
                <div className="w-full bg-white/[0.03] border border-white/[0.1] px-4 py-2.5 rounded-xl text-xs font-code font-black text-white shadow-md space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 font-sans text-xs flex items-center gap-1.5">
                      <Gem className="w-3.5 h-3.5 text-cyan-300" />
                      轉點估值:
                    </span>
                    <span className="text-cyan-300 text-sm font-bold tabular-nums">
                      {buyback.diamonds.toLocaleString()} 鑽石
                    </span>
                  </div>
                  {(buyback.rebateRatePct > 0 || buyback.pPoints > 0) && (
                    <div className="flex items-center justify-between text-[11px] font-sans font-bold text-slate-400 pt-1 border-t border-white/[0.06]">
                      <span>會員回饋 ({buyback.rebateRatePct}%)</span>
                      <span className="text-[#FDE68A] font-mono tabular-nums">
                        +{buyback.pPoints.toLocaleString()} P+
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 w-full pt-0.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onToggleSelect(previewCard.id, !isSelected);
                    onClose();
                  }}
                  className="flex-1 h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.14] hover:border-amber-300/45 text-white text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[#FDE68A]" />
                  <span>{isSelected ? '取消勾選' : '加入選取清單'}</span>
                </Button>
                {previewCard.source !== 'group-break' && previewCard.source !== 'wish-pack-redeem' && (
                  <Button
                    type="button"
                    onClick={() => onQuickSellSingle(previewCard.id)}
                    className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-xs font-black gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>單張快速轉點</span>
                  </Button>
                )}
              </div>

              <p className="text-[10.5px] font-bold text-slate-400 flex items-center gap-1.5">
                <RotateCw className="w-3.5 h-3.5 text-cyan-300 animate-spin-slow" />
                點擊卡片即可 3D 翻轉觀看背卡
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
