'use client';

import React, { useState, useEffect } from 'react';
import { Gem, Lock, RotateCw, Sparkles, X, Zap, ShieldCheck, Check } from 'lucide-react';
import type { WishCatalogCard } from '@/types/wish-pack';
import { computeStandardBuybackDiamonds } from '@/lib/wish-pack-math';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';

export interface UnifiedWishCard extends WishCatalogCard {
  /** 'A' 來自 wish_catalog，'B' / 'C' 來自 wish_shared_pools */
  rewardTier: 'A' | 'B' | 'C';
  sourceCol: 'catalog' | 'shared';
}

interface WishCardDetailModalProps {
  card: UnifiedWishCard | null;
  onClose: () => void;
  isSelected: boolean;
  isDuelMode: boolean;
  onSelectCard: (card: UnifiedWishCard) => void;
  isReservedByOther: boolean;
  isReservedByMe: boolean;
  lockingId: string | null;
  onLockCard: (card: UnifiedWishCard) => void;
  userLockQuota: { freeRemainingToday: number } | null;
  userBonusPoints: number | null;
  redeemingId: string | null;
  onRedeemCard: (card: UnifiedWishCard) => void;
}

export function WishCardDetailModal({
  card,
  onClose,
  isSelected,
  isDuelMode,
  onSelectCard,
  isReservedByOther,
  isReservedByMe,
  lockingId,
  onLockCard,
  userLockQuota,
  userBonusPoints,
  redeemingId,
  onRedeemCard,
}: WishCardDetailModalProps) {
  const [showBack, setShowBack] = useState(false);

  useEffect(() => {
    setShowBack(false);
  }, [card?.id]);

  if (!card) return null;

  const buybackVal =
    typeof card.buybackDiamonds === 'number' && card.buybackDiamonds > 0
      ? card.buybackDiamonds
      : computeStandardBuybackDiamonds(card.value, card.rewardTier);
  const canRedeemNow =
    !isReservedByOther &&
    userBonusPoints !== null &&
    userBonusPoints >= card.value &&
    card.stock > 0;
  const activeImg = showBack && card.backImageUrl ? card.backImageUrl : card.imageUrl;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in-0 duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.1] border-t-amber-300/65 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/80 to-transparent" />

        <button
          type="button"
          onClick={onClose}
          aria-label="關閉預覽"
          className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/60 text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-5 space-y-4">
          {/* 卡片大圖展示 + 翻面 */}
          <div className="relative mx-auto w-full max-w-[240px] aspect-[3/4] rounded-xl border border-white/10 bg-black/50 p-2 flex items-center justify-center overflow-hidden">
            {activeImg ? (
              <img
                src={activeImg}
                alt={card.title}
                className="h-full w-full object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.8)]"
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
              <Sparkles className="h-10 w-10 text-amber-300/40" />
            )}

            <span
              className={`absolute left-2.5 top-2.5 rounded-full border px-2 py-0.5 text-[10px] font-black tracking-wider ${
                card.rewardTier === 'A'
                  ? 'border-amber-300/60 bg-amber-400/20 text-[#FDE68A]'
                  : card.rewardTier === 'B'
                  ? 'border-cyan-300/40 bg-cyan-500/15 text-cyan-200'
                  : 'border-white/15 bg-black/70 text-slate-200'
              }`}
            >
              {card.rewardTier}賞
            </span>

            {card.backImageUrl && (
              <button
                type="button"
                onClick={() => setShowBack((prev) => !prev)}
                className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-300/50 hover:text-[#FDE68A] transition cursor-pointer"
              >
                <RotateCw className="h-3 w-3" />
                {showBack ? '看正面' : '看背卡'}
              </button>
            )}
          </div>

          {/* 標題與核心價值 */}
          <div className="space-y-2 text-center">
            <h3 className="text-sm sm:text-base font-black text-white leading-snug">
              {card.title}
            </h3>
            <div className="flex items-center justify-center gap-3 text-xs tabular-nums">
              <span className="rounded-lg border border-amber-300/30 bg-amber-400/10 px-2.5 py-1 font-black text-[#FDE68A]">
                市價 NT${card.value.toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-bold text-slate-300">
                <Gem className="h-3 w-3 text-cyan-300" />
                買回 {buybackVal.toLocaleString()} 鑽
              </span>
            </div>
          </div>

          {/* 主按鈕：選為狙擊目標 */}
          <button
            type="button"
            disabled={isReservedByOther}
            onClick={() => {
              onSelectCard(card);
              onClose();
            }}
            className="w-full rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-3 text-sm font-black text-[#120d02] shadow-lg shadow-amber-500/15 hover:brightness-105 disabled:opacity-45 transition cursor-pointer flex items-center justify-center gap-1.5"
          >
            {isReservedByOther ? (
              <>
                <Lock className="h-4 w-4" />
                <span>其他玩家鎖定衝刺中</span>
              </>
            ) : isSelected ? (
              <>
                <Check className="h-4 w-4" />
                <span>{isDuelMode ? '已在對決清單（點擊移除）' : '已鎖定此目標卡'}</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>{isDuelMode ? '加入直球對決（100% 池內出卡）' : '加入卡包・以小搏大'}</span>
              </>
            )}
          </button>

          {/* 進階輔助功能（鎖定保護 / P+ 直接兌換）收斂於彈窗內，不干擾主選卡牆 */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/[0.08]">
            <button
              type="button"
              disabled={isReservedByOther || isReservedByMe || lockingId === card.id}
              onClick={() => onLockCard(card)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-300/40 hover:text-[#FDE68A] disabled:opacity-50 transition cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="truncate">
                {isReservedByMe
                  ? '已為您鎖定中'
                  : lockingId === card.id
                  ? '鎖定中...'
                  : (userLockQuota?.freeRemainingToday ?? 0) > 0
                  ? `免費鎖卡 5 分鐘`
                  : '100 鑽鎖卡 5 分鐘'}
              </span>
            </button>

            <button
              type="button"
              disabled={!canRedeemNow || redeemingId === card.id}
              onClick={() => onRedeemCard(card)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer disabled:opacity-45 ${
                canRedeemNow
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-white/10 bg-white/[0.03] text-slate-400'
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {redeemingId === card.id
                  ? '兌換中...'
                  : canRedeemNow
                  ? `P+ 免費直接兌換`
                  : `需 ${card.value.toLocaleString()} P+`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
