'use client';

import React from 'react';
import { Check, Gem, Heart, Loader2, Sparkles, Trash2, X, Zap } from 'lucide-react';
import { WISH_PACK_CONFIG } from '@/lib/wish-pack-math';
import type { WishCatalogCard, WishSharedPoolItem, WishSportCategory } from '@/types/wish-pack';

export interface SavedWishPresetItem {
  id: string;
  playMode: 'sniper' | 'duel';
  sport: WishSportCategory;
  cardIds: string[];
  singlePrice: number;
  customProbs?: Record<string, number>;
  previewCards: Array<{ id: string; title: string; imageUrl: string; value: number }>;
  savedAt: number;
}

export interface WishPackAuxiliaryModalsProps {
  redeemConfirmCard: WishCatalogCard | null;
  redeemingId: string | null;
  onCloseRedeemConfirm: () => void;
  onConfirmRedeem: () => void;

  poolPreviewTier: 'B' | 'C' | 'D' | null;
  poolPreviewItems: WishSharedPoolItem[];
  onClosePoolPreview: () => void;

  showPresetsModal: boolean;
  savedPresets: SavedWishPresetItem[];
  cardMap: Map<string, WishCatalogCard>;
  onClosePresetsModal: () => void;
  onApplyPreset: (preset: SavedWishPresetItem) => void;
  onDeletePreset: (id: string) => void;

  onCardImgError: (e: React.SyntheticEvent<HTMLImageElement>) => void;
}

function isReservationActive(reservedUntil?: string | null): boolean {
  if (!reservedUntil) return false;
  const ms = Date.parse(reservedUntil);
  return Number.isFinite(ms) && ms > Date.now();
}

export function WishPackAuxiliaryModals({
  redeemConfirmCard,
  redeemingId,
  onCloseRedeemConfirm,
  onConfirmRedeem,
  poolPreviewTier,
  poolPreviewItems,
  onClosePoolPreview,
  showPresetsModal,
  savedPresets,
  cardMap,
  onClosePresetsModal,
  onApplyPreset,
  onDeletePreset,
  onCardImgError,
}: WishPackAuxiliaryModalsProps) {
  return (
    <>
      {/* === P+ 紅利免費兌換確認視窗 === */}
      {redeemConfirmCard && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          onClick={() => !redeemingId && onCloseRedeemConfirm()}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-emerald-400/40 bg-[#0a0f1c] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-emerald-300 font-black text-base">
              <Zap className="h-5 w-5" />
              <span>確認使用 P+ 紅利免費兌換？</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              將扣除 <strong className="text-[#FDE68A] tabular-nums">{redeemConfirmCard.value.toLocaleString()} P+</strong>，直接把「
              <strong className="text-white">{redeemConfirmCard.title}</strong>」收入您的收藏卡庫（限收藏或申請實體出貨，不可轉鑽）！
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(redeemingId)}
                onClick={onCloseRedeemConfirm}
                className="rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(redeemingId)}
                onClick={() => onConfirmRedeem()}
                className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {redeemingId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                <span>確認兌換</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === 保底公池預覽視窗（B / C / D 賞）=== */}
      {poolPreviewTier && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
          onClick={onClosePoolPreview}
        >
          <div
            className="w-full max-w-2xl max-h-[82dvh] flex flex-col overflow-hidden rounded-2xl border border-white/10 border-t-amber-300/65 bg-[#0a0f1c] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#FDE68A]">
                  {poolPreviewTier} 賞保底獎池清單
                </h3>
                <p className="text-[11px] text-slate-400">未中目標卡時，將依機率抽出以下保底好禮</p>
              </div>
              <button
                type="button"
                onClick={onClosePoolPreview}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.05] text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {poolPreviewItems.length === 0 ? (
                <div className="col-span-full py-10 text-center text-xs text-slate-400">
                  此賞別由系統隨機實體卡／回血點數保底派發
                </div>
              ) : (
                poolPreviewItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 text-center space-y-1.5"
                  >
                    <div className="aspect-[3/4] w-full rounded-lg bg-black/50 overflow-hidden flex items-center justify-center p-1">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          onError={onCardImgError}
                          className="h-full w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Sparkles className="h-6 w-6 text-amber-300/40" />
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-white line-clamp-2">{item.title}</div>
                    <div className="text-[11px] font-black text-[#FDE68A] tabular-nums">
                      NT${item.value.toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 我的收藏配置彈窗（點擊愛心隨時一鍵調用）=== */}
      {showPresetsModal && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-black/80 p-3.5 sm:p-5 backdrop-blur-md animate-in fade-in-0 duration-150"
          onClick={onClosePresetsModal}
        >
          <div
            className="relative w-full max-w-lg max-h-[82dvh] flex flex-col rounded-2xl border border-white/10 border-t-2 border-t-amber-300/70 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="w-[3px] h-6 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                <div className="flex items-center gap-1.5">
                  <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
                  <h3 className="text-base font-black text-white">我的自選配置</h3>
                  <span className="text-xs font-mono font-bold text-slate-400 tabular-nums">
                    ({savedPresets.length})
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClosePresetsModal}
                aria-label="關閉收藏配置"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {savedPresets.length === 0 ? (
                <div className="py-12 text-center space-y-2.5">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-500">
                    <Heart className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-200">還沒有儲存的配置</p>
                  <p className="text-xs text-slate-400">
                    選好球卡與機率後，點擊右下角「♡ 收藏」即可保存，下次隨時一鍵叫出！
                  </p>
                </div>
              ) : (
                savedPresets.map((preset) => {
                  const liveAvailableCount = preset.cardIds.filter((id) => {
                    const c = cardMap.get(id);
                    return Boolean(c && (!isReservationActive(c.reservedUntil) || c.reservedByMe));
                  }).length;
                  const canApply =
                    preset.playMode === 'duel'
                      ? liveAvailableCount >= WISH_PACK_CONFIG.ADVANCED_MIN_CARDS
                      : liveAvailableCount >= 1;

                  return (
                    <div
                      key={preset.id}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.03] hover:border-amber-300/35 p-3 flex items-center justify-between gap-3 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="flex items-center -space-x-2 shrink-0">
                          {preset.previewCards.slice(0, 3).map((pc) => (
                            <div
                              key={pc.id}
                              className="h-12 w-9 rounded-md border border-white/15 bg-[#050811] overflow-hidden shadow-md"
                            >
                              {pc.imageUrl ? (
                                <img
                                  src={pc.imageUrl}
                                  alt={pc.title}
                                  onError={onCardImgError}
                                  className="h-full w-full object-contain"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5 text-slate-600 m-auto mt-4" />
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="rounded-full border border-amber-300/35 bg-amber-400/12 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                              {preset.playMode === 'duel' ? '直球對決' : '以小搏大'}
                            </span>
                            <span className="text-xs font-black text-white tabular-nums">
                              {preset.cardIds.length} 張
                            </span>
                            {preset.playMode === 'sniper' && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 font-numbers">
                                <Gem className="h-3 w-3 shrink-0" />
                                {preset.singlePrice.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] tabular-nums">
                            <span
                              className={
                                liveAvailableCount === preset.cardIds.length
                                  ? 'text-emerald-400 font-bold'
                                  : liveAvailableCount > 0
                                  ? 'text-amber-300 font-bold'
                                  : 'text-rose-400 font-bold'
                              }
                            >
                              {liveAvailableCount === preset.cardIds.length
                                ? '全部現貨可抽'
                                : liveAvailableCount > 0
                                ? `尚有 ${liveAvailableCount}/${preset.cardIds.length} 張有貨`
                                : '已全數售出'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!canApply}
                          onClick={() => onApplyPreset(preset)}
                          className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3.5 py-2 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                        >
                          套用
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePreset(preset.id)}
                          aria-label="刪除此配置"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-rose-400/40 hover:text-rose-400 transition cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
