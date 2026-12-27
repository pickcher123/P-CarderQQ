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
  Crown,
  EyeOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface GodPackIntroGateProps {
  onContinue: (dontShowAgain: boolean) => void;
}

/** 步驟 01 圖像：三包卡池展台，中間金包高亮＋剩餘進度條 */
function SelectPoolVisual() {
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden select-none" aria-hidden="true">
      <div className="absolute w-24 h-24 rounded-full bg-amber-400/14 blur-xl pointer-events-none" />

      {/* 左側背景卡池 */}
      <div className="relative -mr-4 -rotate-[10deg] translate-y-1.5 w-11 h-[62px] sm:w-13 sm:h-[72px] rounded-lg border border-white/15 bg-gradient-to-b from-[#162036] to-[#0a0f1c] p-1 shadow-lg opacity-75">
        <div className="h-1.5 rounded-full bg-white/15 mb-1" />
        <div className="h-8 sm:h-10 rounded-[4px] bg-slate-800/70 border border-white/[0.06]" />
      </div>

      {/* 中央精選金包卡池 */}
      <div className="relative z-10 w-14 h-[78px] sm:w-16 sm:h-[88px] rounded-lg border border-amber-300/80 bg-gradient-to-b from-[#2b2110] via-[#13192b] to-[#080c16] p-1 shadow-[0_8px_22px_rgba(245,158,11,0.3)] flex flex-col justify-between">
        <span className="absolute -top-1.5 -right-1.5 z-20 px-1 py-[1px] rounded-full bg-[#FDE68A] text-[#120d02] text-[7px] font-black leading-none shadow">
          金包
        </span>
        <div className="flex items-center justify-center gap-0.5 pt-0.5">
          <Crown className="w-2.5 h-2.5 text-[#FDE68A]" />
          <span className="text-[6.5px] font-black text-amber-200 tracking-wider">GOD</span>
        </div>
        <div className="h-9 sm:h-11 rounded-[4px] bg-gradient-to-br from-amber-300/22 via-[#151e34] to-[#070b14] border border-amber-300/35 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
        </div>
        <div className="space-y-0.5 px-0.5 pb-0.5">
          <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
            <div className="h-full w-[32%] rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400" />
          </div>
        </div>
      </div>

      {/* 右側背景卡池 */}
      <div className="relative -ml-4 rotate-[10deg] translate-y-1.5 w-11 h-[62px] sm:w-13 sm:h-[72px] rounded-lg border border-white/15 bg-gradient-to-b from-[#162036] to-[#0a0f1c] p-1 shadow-lg opacity-75">
        <div className="h-1.5 rounded-full bg-white/15 mb-1" />
        <div className="h-8 sm:h-10 rounded-[4px] bg-emerald-400/15 border border-white/[0.06]" />
      </div>
    </div>
  );
}

/** 步驟 02 圖像：選 1/3/10 抽＋即時公開機率 × 盲包內容不曝光 */
function BlindPackOddsVisual() {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center px-3 sm:px-4 gap-2 select-none" aria-hidden="true">
      {/* 抽數按鈕（無挑號） */}
      <div className="w-full flex items-center justify-center gap-1 text-[8.5px] font-black tabular-nums">
        <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-slate-300">1抽</span>
        <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-slate-300">3抽</span>
        <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-sm">
          10抽
        </span>
      </div>

      {/* 明池機率 × 神秘盲包並排示意 */}
      <div className="w-full max-w-[126px] grid grid-cols-2 gap-1.5">
        {/* 左：即時公布機率 */}
        <div className="rounded-lg border border-amber-300/40 bg-amber-400/[0.1] px-1.5 py-1.5 flex flex-col items-center justify-center text-center">
          <span className="text-[8px] font-bold text-amber-200/90 leading-none">即時機率</span>
          <span className="font-numbers text-xs sm:text-sm font-black text-[#FDE68A] tabular-nums mt-0.5 leading-none">
            公開 %
          </span>
        </div>

        {/* 右：不公開已抽內容 */}
        <div className="rounded-lg border border-white/12 bg-white/[0.04] px-1.5 py-1.5 flex flex-col items-center justify-center text-center">
          <EyeOff className="w-3 h-3 text-slate-300 mb-0.5" />
          <span className="text-[8px] font-bold text-slate-300 leading-none">內容保密</span>
        </div>
      </div>
    </div>
  );
}

/** 步驟 03 圖像：撕開一番賞金包出卡＋寄出／換鑽雙出口 */
function TearPrizeVisual() {
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center gap-2 select-none" aria-hidden="true">
      <div className="absolute top-2 w-24 h-16 rounded-full bg-amber-300/16 blur-xl pointer-events-none" />

      <div className="relative flex flex-col items-center">
        <div className="relative z-10 -mb-4 w-11 h-11 rounded-md border border-amber-200/85 bg-gradient-to-b from-[#FFFBEB]/25 via-amber-300/20 to-[#0e1526] flex items-center justify-center shadow-[0_0_16px_rgba(253,230,138,0.45)]">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
        </div>
        <div className="relative z-20 w-16 h-9 rounded-b-lg rounded-t-[3px] border border-amber-300/45 bg-gradient-to-b from-[#1f1a12] via-[#101627] to-[#080c16] flex items-center justify-center shadow-lg">
          <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
          <span className="text-[7px] font-black tracking-[0.14em] text-amber-200/85">GODPACK</span>
        </div>
      </div>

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
    id: 'pool',
    title: '挑選主題卡池',
    tag: '完整大獎卡表 · 剩餘公開',
    Visual: SelectPoolVisual,
  },
  {
    id: 'draw',
    title: '選抽數・開明池盲包',
    tag: '即時公布機率 · 不曝光已抽卡',
    Visual: BlindPackOddsVisual,
  },
  {
    id: 'open',
    title: '撕包咪牌入庫',
    tag: '實體寄出 · 即時換鑽',
    Visual: TearPrizeVisual,
  },
];

export function GodPackIntroGate({ onContinue }: GodPackIntroGateProps) {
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
            <span>GODPACK 一番賞 · 3 步上手</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-black font-headline tracking-wide text-white leading-tight">
            明池盲包，
            <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
              機率即時公開
            </span>
          </h1>
        </div>

        {/* 三步驟圖像卡片（電腦向右箭頭；手機向下箭頭，一屏看完） */}
        <div className="relative z-10 px-4 sm:px-7 pb-5 sm:pb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 relative">
            {VISUAL_STEPS.map((step, idx) => {
              const Visual = step.Visual;
              return (
                <div key={step.id} className="relative flex flex-col md:flex-row items-center">
                  <div className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] overflow-hidden flex md:flex-col items-center">
                    <div className="relative w-[124px] h-[96px] sm:w-[140px] md:w-full md:h-[124px] shrink-0 bg-gradient-to-b from-white/[0.03] to-black/35 border-r md:border-r-0 md:border-b border-white/[0.06]">
                      <Visual />
                    </div>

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
            <span>我知道了，進入一番賞</span>
            <ArrowRight className="w-4 h-4 stroke-[2.5]" />
          </Button>
        </div>
      </div>
    </div>
  );
}
