'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  X,
  Gem,
  RotateCw,
  ShieldCheck,
  Zap,
  Trophy,
  Package,
  ArrowRight,
} from 'lucide-react';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import { computeStandardBuybackDiamonds } from '@/lib/wish-pack-math';
import type { UnifiedWishCard } from '@/components/wish-pack/WishCardDetailModal';
import type { WishCardProbability, WishSharedPoolItem } from '@/types/wish-pack';

interface DemoOutcome {
  hitTarget: boolean;
  tier: 'A' | 'B' | 'C' | 'D';
  title: string;
  imageUrl: string;
  value: number;
  buybackDiamonds: number;
  energyGained: number;
}

interface WishPackDemoModalProps {
  open: boolean;
  onClose: () => void;
  playMode: 'sniper' | 'duel';
  selectedCards: UnifiedWishCard[];
  cardProbs: WishCardProbability[];
  probB: number;
  probC: number;
  singlePrice: number;
  energyPerMiss: number;
  sharedPools: WishSharedPoolItem[];
  onStartRealDraw: () => void;
}

function handleImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  const el = e.currentTarget;
  if (!el.dataset.fb) {
    el.dataset.fb = '1';
    el.src = PLACEHOLDER_CARD_IMAGE;
  }
}

export function WishPackDemoModal({
  open,
  onClose,
  playMode,
  selectedCards,
  cardProbs,
  probB,
  probC,
  singlePrice,
  energyPerMiss,
  sharedPools,
  onStartRealDraw,
}: WishPackDemoModalProps) {
  const [phase, setPhase] = useState<'opening' | 'result'>('opening');
  const [outcome, setOutcome] = useState<DemoOutcome | null>(null);
  const [trialCount, setTrialCount] = useState(0);

  const rollDemoOutcome = useCallback((): DemoOutcome => {
    const r = Math.random();
    let acc = 0;

    // 1. 優先依真實配置機率判定是否命中玩家自選卡片
    for (const item of cardProbs) {
      acc += item.probability;
      if (r <= acc) {
        const matched = selectedCards.find((c) => c.id === item.cardId) || selectedCards[0];
        const val = matched?.value || item.value || 1000;
        return {
          hitTarget: true,
          tier: matched?.rewardTier || 'A',
          title: matched?.title || item.title || '目標球卡',
          imageUrl: matched?.imageUrl || PLACEHOLDER_CARD_IMAGE,
          value: val,
          buybackDiamonds: computeStandardBuybackDiamonds(val),
          energyGained: 0,
        };
      }
    }

    // 雙卡 PK 模式 100% 只出所選卡片（防浮點尾差）
    if (playMode === 'duel' && selectedCards.length > 0) {
      const last = selectedCards[selectedCards.length - 1];
      return {
        hitTarget: true,
        tier: last.rewardTier || 'A',
        title: last.title,
        imageUrl: last.imageUrl || PLACEHOLDER_CARD_IMAGE,
        value: last.value,
        buybackDiamonds: computeStandardBuybackDiamonds(last.value),
        energyGained: 0,
      };
    }

    // 2. 選卡抽大獎未中目標 → 依真實副獎 B / C / 保底 D 機率抽取同分類公池實卡（嚴格禁止跨運動抽中他類 D 賞）
    const pickShared = (tier: 'B' | 'C' | 'D') => {
      const sport = selectedCards[0]?.sport;
      const subCat = selectedCards[0]?.subCategory;
      const tierPool = sharedPools.filter(
        (s) => s.rewardTier === tier && (s.stock === -1 || s.stock > 0)
      );
      const sportPool = sport ? tierPool.filter((s) => s.sport === sport) : tierPool;
      if (sportPool.length === 0) return null;
      if (sport === 'other' && subCat) {
        const subPool = sportPool.filter((s) => s.subCategory === subCat);
        if (subPool.length > 0) {
          return subPool[Math.floor(Math.random() * subPool.length)];
        }
      }
      return sportPool[Math.floor(Math.random() * sportPool.length)];
    };

    acc += Math.max(0, probB);
    if (r <= acc) {
      const card = pickShared('B');
      if (card) {
        return {
          hitTarget: false,
          tier: 'B',
          title: card.title,
          imageUrl: card.imageUrl || PLACEHOLDER_CARD_IMAGE,
          value: card.value,
          buybackDiamonds: computeStandardBuybackDiamonds(card.value),
          energyGained: energyPerMiss,
        };
      }
    }

    acc += Math.max(0, probC);
    if (r <= acc) {
      const card = pickShared('C');
      if (card) {
        return {
          hitTarget: false,
          tier: 'C',
          title: card.title,
          imageUrl: card.imageUrl || PLACEHOLDER_CARD_IMAGE,
          value: card.value,
          buybackDiamonds: computeStandardBuybackDiamonds(card.value),
          energyGained: energyPerMiss,
        };
      }
    }

    const dCard = pickShared('D');
    const dVal = dCard?.value || 150;
    return {
      hitTarget: false,
      tier: 'D',
      title: dCard?.title || '精選保底實體球卡',
      imageUrl: dCard?.imageUrl || PLACEHOLDER_CARD_IMAGE,
      value: dVal,
      buybackDiamonds: computeStandardBuybackDiamonds(dVal),
      energyGained: energyPerMiss,
    };
  }, [cardProbs, selectedCards, playMode, sharedPools, probB, probC, energyPerMiss]);

  const runSimulation = useCallback(() => {
    setPhase('opening');
    setOutcome(null);
    const next = rollDemoOutcome();
    const timer = window.setTimeout(() => {
      setOutcome(next);
      setTrialCount((c) => c + 1);
      setPhase('result');
    }, 950);
    return () => window.clearTimeout(timer);
  }, [rollDemoOutcome]);

  useEffect(() => {
    if (!open) return;
    setTrialCount(0);
    return runSimulation();
  }, [open, runSimulation]);

  if (!open) return null;

  const targetPreview = selectedCards[0];

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/82 p-3.5 sm:p-5 backdrop-blur-md animate-in fade-in-0 duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[420px] rounded-2xl border border-amber-300/30 border-t-2 border-t-amber-300/75 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 h-32 w-64 rounded-full bg-amber-400/12 blur-3xl" />

        {/* 頂部提示列 */}
        <div className="relative flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/12 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A]">
            <Sparkles className="h-3 w-3" />
            <span>免費試抽體驗 · 不扣鑽・不入庫</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉試抽視窗"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 主舞台 */}
        <div className="relative px-5 py-6">
          {phase === 'opening' || !outcome ? (
            <div className="flex flex-col items-center justify-center py-8 space-y-5 text-center">
              <div className="relative">
                <div className="absolute -inset-4 rounded-3xl bg-amber-400/20 blur-2xl animate-pulse" />
                <div className="relative h-44 w-32 rounded-2xl border border-amber-300/60 bg-gradient-to-b from-[#16203a] via-[#0d1426] to-[#060912] p-2 shadow-[0_18px_40px_rgba(0,0,0,0.85)] flex items-center justify-center overflow-hidden">
                  {targetPreview?.imageUrl ? (
                    <img
                      src={targetPreview.imageUrl}
                      alt=""
                      onError={handleImgError}
                      className="h-full w-full object-contain opacity-35 blur-[2px] scale-95 animate-pulse"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Sparkles className="h-10 w-10 text-[#FDE68A] animate-spin" />
                  )}
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent animate-pulse" />
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-base font-black text-[#FDE68A] tracking-wide">正在撕開專屬卡包…</p>
                <p className="text-xs text-slate-400">依目前真實機率模擬開出結果</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center space-y-4 animate-in fade-in-0 zoom-in-95 duration-200">
              {/* 結果標籤 */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${
                  outcome.hitTarget
                    ? 'border-amber-300/70 bg-amber-400/20 text-[#FDE68A]'
                    : outcome.tier === 'B' || outcome.tier === 'C'
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-cyan-400/40 bg-cyan-500/12 text-cyan-200'
                }`}
              >
                {outcome.hitTarget ? (
                  <>
                    <Trophy className="h-3.5 w-3.5" />
                    <span>{playMode === 'duel' ? 'PK 抽出卡片！（模擬）' : '命中目標神卡！（模擬）'}</span>
                  </>
                ) : outcome.tier === 'B' || outcome.tier === 'C' ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>隨機升級！抽中 {outcome.tier} 賞實卡（模擬）</span>
                  </>
                ) : (
                  <>
                    <Package className="h-3.5 w-3.5" />
                    <span>未中目標 · 必得保底實體卡（模擬）</span>
                  </>
                )}
              </div>

              {/* 卡圖展台 */}
              <div className="relative">
                <div
                  className={`absolute -inset-3 rounded-3xl blur-2xl pointer-events-none ${
                    outcome.hitTarget ? 'bg-amber-400/25' : 'bg-cyan-400/10'
                  }`}
                />
                <div
                  className={`relative h-52 w-38 rounded-2xl border p-2 bg-[#060913] shadow-[0_16px_40px_rgba(0,0,0,0.85)] flex items-center justify-center ${
                    outcome.hitTarget ? 'border-amber-300/75' : 'border-white/15'
                  }`}
                >
                  <img
                    src={outcome.imageUrl}
                    alt={outcome.title}
                    onError={handleImgError}
                    className="h-full w-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>

              {/* 卡名＋價值 */}
              <div className="space-y-1 max-w-[330px]">
                <h4 className="text-sm font-black text-white leading-snug line-clamp-2">
                  {outcome.title}
                </h4>
                <div className="flex items-center justify-center gap-2 text-xs font-bold tabular-nums">
                  <span className="text-[#FDE68A] font-black">
                    市價 NT${outcome.value.toLocaleString()}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-300">
                    賣回可得 💎 {outcome.buybackDiamonds.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* 1 句看懂正式規則 */}
              <div className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-left space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>
                    {outcome.hitTarget
                      ? '正式抽中可申請實體卡寄送到府，或一鍵 90% 賣回換鑽石！'
                      : '正式抽卡就算沒中目標，也 100% 拿實體卡，可寄出或一鍵賣回換鑽！'}
                  </span>
                </div>
                {outcome.energyGained > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200/90 tabular-nums">
                    <Zap className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span>未中還會額外送 +{outcome.energyGained.toLocaleString()} P+ 紅利點數，累積免費換神卡！</span>
                  </div>
                )}
              </div>

              {/* 雙按鈕：再免費試一次 / 立刻正式開抽 */}
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={runSimulation}
                  className="h-10 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 text-xs font-bold text-slate-200 hover:border-amber-300/45 hover:text-[#FDE68A] active:scale-[0.98] transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>再免費試抽 ({trialCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartRealDraw();
                  }}
                  className="h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3 text-xs font-black text-[#120d02] shadow-[0_8px_22px_rgba(251,191,36,0.22)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                >
                  <span>正式開抽</span>
                  <Gem className="h-3.5 w-3.5 shrink-0" />
                  <span>{singlePrice.toLocaleString()}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
