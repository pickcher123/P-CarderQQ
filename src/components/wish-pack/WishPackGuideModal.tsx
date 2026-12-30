'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Gem,
  Play,
  ShieldCheck,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';

export const WISHPACK_GUIDE_DISMISSED_KEY = 'pcarder_wishpack_guide_dismissed_v3';

interface WishPackGuideModalProps {
  open: boolean;
  initialDontShowAgain?: boolean;
  onClose: (dontShowAgain: boolean) => void;
}

/** 圖 1：點左側任一張球卡直接鎖定 */
function StepPickCardIllustration() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex items-center justify-center overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,rgba(253,230,138,0.16),transparent_68%)]" />
      <div className="relative flex items-end justify-center gap-2.5">
        <div className="w-11 h-16 rounded-lg bg-[#0d1424] border border-white/10 -rotate-6 translate-y-1 flex flex-col items-center justify-between p-1.5 opacity-60">
          <span className="text-[7px] font-bold text-slate-400">球卡</span>
          <div className="w-6 h-7 rounded bg-white/[0.04]" />
          <div className="w-6 h-1 rounded-full bg-white/15" />
        </div>

        {/* 中：選中目標卡 */}
        <div className="relative w-16 h-[88px] rounded-xl bg-gradient-to-b from-amber-400/22 via-[#10182a] to-[#0a0f1c] border border-amber-300/80 shadow-[0_10px_26px_rgba(245,158,11,0.25)] flex flex-col items-center justify-between p-1.5 z-10">
          <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] flex items-center justify-center shadow">
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
          <span className="text-[8px] font-black text-[#FDE68A]">目標神卡</span>
          <div className="w-9 h-10 rounded-md bg-amber-300/15 border border-amber-300/35 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-[#FDE68A]" />
          </div>
          <span className="rounded-full bg-amber-400/20 px-1.5 py-0.2 text-[7.5px] font-black text-[#FDE68A]">
            ✓ 已選
          </span>
        </div>

        <div className="w-11 h-16 rounded-lg bg-[#0d1424] border border-white/10 rotate-6 translate-y-1 flex flex-col items-center justify-between p-1.5 opacity-60">
          <span className="text-[7px] font-bold text-slate-400">球卡</span>
          <div className="w-6 h-7 rounded bg-white/[0.04]" />
          <div className="w-6 h-1 rounded-full bg-white/15" />
        </div>
      </div>
    </div>
  );
}

/** 圖 2：三段預算直覺選 ＋ 雙模式切換 ＋ 免費試抽 */
function StepBudgetIllustration() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex flex-col items-center justify-center gap-2 px-3.5 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(253,230,138,0.12),transparent_68%)]" />
      {/* 雙模式膠囊 */}
      <div className="relative z-10 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/60 p-0.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2.5 py-0.5 text-[8.5px] font-black text-[#120d02]">
          <Crosshair className="w-2.5 h-2.5" />
          選卡抽大獎
        </span>
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[8.5px] font-bold text-slate-300">
          <Swords className="w-2.5 h-2.5 text-amber-300" />
          雙卡 PK
        </span>
      </div>

      {/* 三顆預算按鈕縮圖 */}
      <div className="relative z-10 grid grid-cols-3 gap-1 w-full max-w-[186px]">
        <div className="rounded-lg border border-amber-300/70 bg-amber-400/15 py-1.5 text-center">
          <div className="text-[7.5px] font-black text-[#FDE68A]">小試手氣</div>
          <div className="mt-0.5 inline-flex items-center gap-0.5 text-[8.5px] font-black text-white tabular-nums">
            <Gem className="w-2 h-2 text-cyan-300" />
            低門檻
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0d1424]/90 py-1.5 text-center">
          <div className="text-[7.5px] font-bold text-slate-300">熱門推薦</div>
          <div className="mt-0.5 text-[8px] font-bold text-amber-200/80">高 CP</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0d1424]/90 py-1.5 text-center">
          <div className="text-[7.5px] font-bold text-slate-300">重擊衝刺</div>
          <div className="mt-0.5 text-[8px] font-bold text-amber-200/80">高命中</div>
        </div>
      </div>

      <span className="relative z-10 inline-flex items-center gap-1 text-[8.5px] font-bold text-slate-300">
        <Play className="w-2 h-2 fill-current text-[#FDE68A]" />
        <span>支援「免費試抽」先體驗</span>
      </span>
    </div>
  );
}

/** 圖 3：紅利保底・滿額直接免費兌換心儀神卡 */
function StepRewardIllustration() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex flex-col items-center justify-center gap-2.5 px-4 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(253,230,138,0.16),transparent_68%)]" />

      {/* 紅利點數 → 免費兌換神卡 */}
      <div className="relative z-10 flex items-center justify-center gap-2.5">
        <div className="inline-flex items-center gap-1 rounded-xl border border-amber-300/45 bg-amber-400/15 px-2.5 py-1.5 shadow-[0_0_16px_rgba(251,191,36,0.18)]">
          <Zap className="w-3.5 h-3.5 text-[#FDE68A] fill-[#FDE68A]/35 shrink-0" />
          <div className="text-left leading-none">
            <div className="text-[9.5px] font-black text-[#FDE68A] tabular-nums">+P+ 紅利</div>
            <div className="mt-0.5 text-[7.5px] font-bold text-amber-200/80">未中保底送</div>
          </div>
        </div>

        <ChevronRight className="w-3.5 h-3.5 text-amber-300/75 shrink-0" />

        <div className="relative w-12 h-14 rounded-lg bg-gradient-to-b from-amber-300/25 via-[#0f172a] to-[#0a0f1c] border border-amber-300/70 flex flex-col items-center justify-between py-1.5 px-1 shadow-[0_0_18px_rgba(253,230,138,0.28)]">
          <span className="text-[7px] font-black text-[#FDE68A] leading-none">神卡</span>
          <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
          <span className="rounded-full bg-emerald-400/20 border border-emerald-400/50 px-1 py-0.2 text-[6.5px] font-black text-emerald-300 leading-none">
            免費換
          </span>
        </div>
      </div>

      {/* 迷你紅利滿額進度條 */}
      <div className="relative z-10 w-full max-w-[168px] space-y-1">
        <div className="flex items-center justify-between text-[8px] font-bold leading-none">
          <span className="text-slate-400">保底紅利累積</span>
          <span className="text-emerald-300 font-black">滿額免費兌換 ✓</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div className="h-full w-full rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-emerald-400" />
        </div>
      </div>
    </div>
  );
}

const GUIDE_STEPS = [
  {
    num: '1',
    key: 'pick',
    title: '挑一張目標卡',
    subtitle: '點左側球卡直接鎖定；想混搭多張可點左下「多卡選項」',
    Visual: StepPickCardIllustration,
  },
  {
    num: '2',
    key: 'budget',
    title: '選預算或雙卡 PK',
    subtitle: '3 檔預算一鍵切換，還能先按「免費試抽」不扣鑽體驗',
    Visual: StepBudgetIllustration,
  },
  {
    num: '3',
    key: 'reward',
    title: '紅利保底免費換卡',
    subtitle: '未中目標每抽皆送 P+ 紅利，累積滿額直接免費兌換心儀神卡',
    Visual: StepRewardIllustration,
  },
] as const;

export function WishPackGuideModal({
  open,
  initialDontShowAgain = false,
  onClose,
}: WishPackGuideModalProps) {
  const [dontShowAgain, setDontShowAgain] = useState(initialDontShowAgain);

  useEffect(() => {
    if (open) {
      setDontShowAgain(initialDontShowAgain);
    }
  }, [open, initialDontShowAgain]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/82 p-3 sm:p-5 backdrop-blur-md animate-in fade-in-0 duration-150"
      onClick={() => onClose(dontShowAgain)}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-white/10 border-t-2 border-t-amber-300/70 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部香檳金柔光 */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-amber-400/[0.08] to-transparent" />

        {/* 右上關閉鈕 */}
        <button
          type="button"
          onClick={() => onClose(dontShowAgain)}
          aria-label="關閉玩法說明"
          className="absolute right-3.5 top-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* 標題 */}
        <div className="relative px-5 pt-6 pb-4 text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-0.5 text-[11px] font-black tracking-wider text-[#FDE68A]">
            <Sparkles className="w-3 h-3" />
            自選卡池 · 3 步快速上手
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            挑卡 <span className="text-[#FDE68A]">→</span> 選預算{' '}
            <span className="text-[#FDE68A]">→</span> 馬上開抽
          </h3>
          <p className="text-xs text-slate-400 inline-flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>抽抽皆出實體球卡，支援「免費試抽」零風險體驗</span>
          </p>
        </div>

        {/* 三張橫向視覺導覽卡 */}
        <div className="relative px-4 sm:px-6 pb-5">
          <div className="flex flex-col sm:flex-row items-stretch justify-center gap-2 sm:gap-2.5">
            {GUIDE_STEPS.map((step, idx) => {
              const Visual = step.Visual;
              return (
                <React.Fragment key={step.key}>
                  <div className="flex-1 rounded-xl border border-white/[0.08] bg-white/[0.03] overflow-hidden flex flex-col">
                    <div className="border-b border-white/[0.06] bg-black/25">
                      <Visual />
                    </div>
                    <div className="px-3.5 py-3 text-center space-y-1">
                      <div className="inline-flex items-center justify-center gap-1.5 text-sm font-black text-white">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FDE68A] text-[10.5px] font-black text-[#120d02]">
                          {step.num}
                        </span>
                        <span>{step.title}</span>
                      </div>
                      <div className="text-[11px] font-medium text-slate-400 leading-relaxed">
                        {step.subtitle}
                      </div>
                    </div>
                  </div>

                  {idx < GUIDE_STEPS.length - 1 && (
                    <div className="flex items-center justify-center shrink-0 py-0.5 sm:py-0">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-amber-300/85">
                        <ChevronRight className="hidden sm:block w-3.5 h-3.5" />
                        <ChevronDown className="sm:hidden w-3.5 h-3.5" />
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* 底部操作列：左下角「我知道了，以後不再顯示」勾選框 ＋ 右下角開始按鈕 */}
        <div className="relative flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-white/[0.08] bg-black/35 px-5 py-4">
          <button
            type="button"
            role="checkbox"
            aria-checked={dontShowAgain}
            onClick={() => setDontShowAgain((prev) => !prev)}
            className="flex items-center gap-2.5 text-left cursor-pointer select-none group self-start sm:self-center"
          >
            <span
              className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                dontShowAgain
                  ? 'border-[#FDE68A] bg-[#FDE68A] text-[#120d02]'
                  : 'border-white/30 bg-white/[0.04] text-transparent group-hover:border-amber-300/60'
              }`}
            >
              <Check className="h-3 w-3 stroke-[3.2]" />
            </span>
            <span className="text-xs font-bold text-slate-200 group-hover:text-white transition-colors">
              我知道了，以後不再顯示
            </span>
          </button>

          <button
            type="button"
            onClick={() => onClose(dontShowAgain)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-7 py-2.5 text-sm font-black text-[#120d02] shadow-[0_8px_24px_rgba(245,158,11,0.25)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
          >
            <span>開始挑卡</span>
            <ChevronRight className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>
      </div>
    </div>
  );
}
