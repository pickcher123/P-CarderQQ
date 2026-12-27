'use client';

import { useState } from 'react';
import {
  Sparkles,
  Check,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Truck,
  Gem,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface WishIntroGateProps {
  onContinue: (dontShowAgain: boolean) => void;
}

/** 步驟 01 圖像：三張扇形鑑定卡，中間卡高亮勾選 */
function PickCardsVisual() {
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden select-none" aria-hidden="true">
      {/* 柔和底光 */}
      <div className="absolute w-24 h-24 rounded-full bg-amber-400/12 blur-xl pointer-events-none" />

      {/* 左側斜卡 */}
      <div className="relative -mr-5 -rotate-[12deg] translate-y-1.5 w-12 h-[66px] sm:w-14 sm:h-[76px] rounded-lg border border-white/15 bg-gradient-to-b from-[#172038] to-[#0a0f1c] p-1 shadow-lg opacity-80">
        <div className="h-2 rounded-[2px] bg-white/10 mb-1" />
        <div className="flex-1 h-9 sm:h-11 rounded-[4px] bg-gradient-to-br from-slate-700/40 to-slate-900/90 border border-white/[0.06]" />
      </div>

      {/* 中央選中金框大獎卡 */}
      <div className="relative z-10 w-14 h-[76px] sm:w-16 sm:h-[88px] rounded-lg border border-amber-300/80 bg-gradient-to-b from-[#251f14] via-[#13192b] to-[#080c16] p-1 shadow-[0_8px_22px_rgba(245,158,11,0.28)]">
        {/* 右上勾選標記 */}
        <span className="absolute -top-1.5 -right-1.5 z-20 w-4 h-4 rounded-full bg-[#FDE68A] text-[#120d02] flex items-center justify-center shadow">
          <Check className="w-2.5 h-2.5 stroke-[3.5]" />
        </span>
        {/* PSA 鑑定頭條 */}
        <div className="h-2.5 rounded-[2px] bg-gradient-to-r from-amber-300/85 to-amber-500/80 mb-1 flex items-center justify-center">
          <span className="text-[6px] font-black text-[#120d02] tracking-wider leading-none">A 賞</span>
        </div>
        {/* 卡面剪影 */}
        <div className="relative h-11 sm:h-[54px] rounded-[4px] bg-gradient-to-br from-amber-300/20 via-[#151e34] to-[#070b14] border border-amber-300/30 flex items-center justify-center overflow-hidden">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
          <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/15 to-transparent" />
        </div>
      </div>

      {/* 右側斜卡 */}
      <div className="relative -ml-5 rotate-[12deg] translate-y-1.5 w-12 h-[66px] sm:w-14 sm:h-[76px] rounded-lg border border-white/15 bg-gradient-to-b from-[#172038] to-[#0a0f1c] p-1 shadow-lg opacity-80">
        <div className="h-2 rounded-[2px] bg-white/10 mb-1" />
        <div className="flex-1 h-9 sm:h-11 rounded-[4px] bg-gradient-to-br from-cyan-400/15 to-slate-900/90 border border-white/[0.06]" />
      </div>
    </div>
  );
}

/** 步驟 02 圖像：機率 × 金額連動滑桿視覺 */
function TuneOddsVisual() {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center px-3 sm:px-4 gap-2 select-none" aria-hidden="true">
      {/* 勝率與單抽數值 */}
      <div className="w-full flex items-baseline justify-between gap-1">
        <span className="font-numbers text-xl sm:text-2xl font-black text-[#FDE68A] leading-none tabular-nums">
          50<span className="text-xs font-bold ml-0.5">%</span>
        </span>
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[9.5px] font-bold text-slate-200 tabular-nums">
          <Gem className="w-2.5 h-2.5 text-cyan-300" />
          <span>500/抽</span>
        </span>
      </div>

      {/* 香檳金拉桿 */}
      <div className="relative w-full h-2 rounded-full bg-white/[0.08] border border-white/[0.06]">
        <div className="h-full w-[58%] rounded-full bg-gradient-to-r from-amber-500/80 via-[#FDE68A] to-amber-300" />
        <span className="absolute top-1/2 left-[58%] -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#FFFBEB] border-2 border-amber-400 shadow-[0_0_12px_rgba(253,230,138,0.8)]" />
      </div>

      {/* 快捷檔位點 */}
      <div className="w-full flex items-center justify-between text-[9px] font-mono font-bold tabular-nums">
        <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-400">10%</span>
        <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-[#FDE68A] border border-amber-300/40">50%</span>
        <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-400">90%</span>
      </div>
    </div>
  );
}

/** 步驟 03 圖像：金屬卡包撕開出卡＋寄出／回收雙出口 */
function OpenPackVisual() {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center gap-2 select-none" aria-hidden="true">
      <div className="absolute top-2 w-24 h-16 rounded-full bg-amber-300/15 blur-xl pointer-events-none" />

      {/* 撕開卡包＋露頭實體卡 */}
      <div className="relative flex flex-col items-center">
        {/* 露出的發光卡片 */}
        <div className="relative z-10 -mb-4 w-11 h-11 rounded-md border border-amber-200/85 bg-gradient-to-b from-[#FFFBEB]/25 via-amber-300/20 to-[#0e1526] flex items-center justify-center shadow-[0_0_16px_rgba(253,230,138,0.45)]">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
        </div>
        {/* 撕開的箔金卡包袋身 */}
        <div className="relative z-20 w-16 h-9 rounded-b-lg rounded-t-[3px] border border-amber-300/45 bg-gradient-to-b from-[#1f1a12] via-[#101627] to-[#080c16] flex items-center justify-center shadow-lg">
          <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
          <span className="text-[7px] font-black tracking-[0.16em] text-amber-200/85">WISH</span>
        </div>
      </div>

      {/* 雙出口小標籤 */}
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[9px] font-bold text-slate-200">
          <Truck className="w-2.5 h-2.5 text-[#FDE68A]" />
          <span>寄出</span>
        </span>
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/35 text-[9px] font-bold text-[#FDE68A]">
          <Gem className="w-2.5 h-2.5 text-cyan-300" />
          <span>換鑽</span>
        </span>
      </div>
    </div>
  );
}

const VISUAL_STEPS = [
  {
    num: '01',
    title: '挑選大獎卡',
    tag: '自選 · 懶人組合',
    Visual: PickCardsVisual,
  },
  {
    num: '02',
    title: '自訂勝率金額',
    tag: '最高 90% 透明機率',
    Visual: TuneOddsVisual,
  },
  {
    num: '03',
    title: '撕包咪牌入庫',
    tag: '實體寄出 · 即時換鑽',
    Visual: OpenPackVisual,
  },
];

export function WishIntroGate({ onContinue }: WishIntroGateProps) {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  return (
    <div className="min-h-[calc(100dvh-150px)] md:min-h-[calc(100vh-140px)] flex flex-col justify-center py-5 sm:py-8 px-3 sm:px-4 max-w-3xl mx-auto animate-page-enter">
      <div className="relative rounded-2xl border border-white/[0.1] bg-[#0a0f1c]/78 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.82)] overflow-hidden">
        {/* 頂部香檳金極細光線 */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/80 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[380px] h-36 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)]"
          aria-hidden="true"
        />

        {/* 極簡標題 */}
        <div className="relative z-10 px-5 sm:px-7 pt-5 sm:pt-7 pb-4 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/35 text-[10.5px] font-bold tracking-[0.18em] text-[#FDE68A]">
            <Sparkles className="w-3 h-3 text-amber-300" />
            <span>WISH PACK · 3 步上手</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-black font-headline tracking-wide text-white leading-tight">
            大獎與機率，
            <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
              由你決定
            </span>
          </h1>
        </div>

        {/* 三步驟圖像卡片（電腦三欄向右箭頭；手機橫向緊湊圖左文右＋向下箭頭，一屏看完） */}
        <div className="relative z-10 px-4 sm:px-7 pb-5 sm:pb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 relative">
            {VISUAL_STEPS.map((step, idx) => {
              const Visual = step.Visual;
              return (
                <div key={step.num} className="relative flex flex-col md:flex-row items-center">
                  <div className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] overflow-hidden flex md:flex-col items-center">
                    {/* 圖像舞台 */}
                    <div className="relative w-[124px] h-[96px] sm:w-[140px] md:w-full md:h-[124px] shrink-0 bg-gradient-to-b from-white/[0.03] to-black/35 border-r md:border-r-0 md:border-b border-white/[0.06]">
                      <Visual />
                    </div>

                    {/* 極短標題＋副標 */}
                    <div className="flex-1 px-3.5 py-3 md:w-full md:text-center md:px-3 md:py-3 space-y-0.5">
                      <h2 className="text-sm sm:text-[15px] font-black text-white leading-snug">
                        {step.title}
                      </h2>
                      <p className="text-[11px] font-medium text-slate-400">
                        {step.tag}
                      </p>
                    </div>
                  </div>

                  {/* 步驟連接小箭頭（手機往下／電腦往右） */}
                  {idx < VISUAL_STEPS.length - 1 && (
                    <>
                      <div
                        className="flex md:hidden absolute left-1/2 -bottom-[19px] -translate-x-1/2 z-20 w-6 h-6 rounded-full bg-[#0a0f1c] border border-amber-300/45 items-center justify-center text-[#FDE68A] shadow"
                        aria-hidden="true"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </div>
                      <div
                        className="hidden md:flex absolute -right-[19px] top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-[#0a0f1c] border border-amber-300/45 items-center justify-center text-[#FDE68A] shadow"
                        aria-hidden="true"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 底部操作列：以後不再顯示 + 我知道了 CTA */}
        <div className="relative z-10 px-4 sm:px-7 py-3.5 sm:py-4 bg-black/40 border-t border-white/[0.08] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={dontShowAgain}
            onClick={() => setDontShowAgain((prev) => !prev)}
            className="inline-flex items-center justify-center sm:justify-start gap-2.5 py-1 text-xs text-slate-300 [@media(hover:hover)]:hover:text-white transition-colors cursor-pointer select-none"
          >
            <span
              className={cn(
                'w-4 h-4 rounded-[5px] flex items-center justify-center border transition-colors shrink-0',
                dontShowAgain
                  ? 'bg-[#FDE68A] border-[#FDE68A] text-[#120d02]'
                  : 'bg-white/[0.05] border-white/25 text-transparent'
              )}
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
            <span>以後不再顯示</span>
          </button>

          <Button
            type="button"
            variant="luxury"
            onClick={() => onContinue(dontShowAgain)}
            className="h-11 px-7 text-sm shrink-0"
          >
            <span>我知道了，選擇難度</span>
            <ArrowRight className="w-4 h-4 stroke-[2.5]" />
          </Button>
        </div>
      </div>
    </div>
  );
}
