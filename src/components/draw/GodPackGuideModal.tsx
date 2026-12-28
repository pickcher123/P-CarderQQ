'use client';

import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crown,
  EyeOff,
  Gem,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';

export const GODPACK_GUIDE_DISMISSED_KEY = 'pcarder_godpack_guide_dismissed_v2';

interface GodPackGuideModalProps {
  open: boolean;
  onClose: () => void;
}

/** 圖 1：挑選主題卡池（完整大獎卡表・剩餘公開） */
function SelectPoolVisual() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex items-center justify-center overflow-hidden select-none" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,rgba(253,230,138,0.14),transparent_68%)]" />

      {/* 左側背景卡池 */}
      <div className="relative -mr-4 -rotate-[10deg] translate-y-1.5 w-11 h-[62px] sm:w-12 sm:h-[70px] rounded-lg border border-white/15 bg-gradient-to-b from-[#162036] to-[#0a0f1c] p-1 shadow-lg opacity-75">
        <div className="h-1.5 rounded-full bg-white/15 mb-1" />
        <div className="h-8 sm:h-9 rounded-[4px] bg-slate-800/70 border border-white/[0.06]" />
      </div>

      {/* 中央精選 A 賞卡池 */}
      <div className="relative z-10 w-14 h-[78px] sm:w-16 sm:h-[86px] rounded-lg border border-amber-300/80 bg-gradient-to-b from-[#2b2110] via-[#13192b] to-[#080c16] p-1 shadow-[0_8px_22px_rgba(245,158,11,0.3)] flex flex-col justify-between">
        <span className="absolute -top-1.5 -right-1.5 z-20 px-1.5 py-[1px] rounded-full bg-[#FDE68A] text-[#120d02] text-[7.5px] font-black leading-none shadow">
          A賞
        </span>
        <div className="flex items-center justify-center gap-0.5 pt-0.5">
          <Crown className="w-2.5 h-2.5 text-[#FDE68A]" />
          <span className="text-[6.5px] font-black text-amber-200 tracking-wider">GOD</span>
        </div>
        <div className="h-9 sm:h-10 rounded-[4px] bg-gradient-to-br from-amber-300/22 via-[#151e34] to-[#070b14] border border-amber-300/35 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
        </div>
        <div className="space-y-0.5 px-0.5 pb-0.5">
          <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
            <div className="h-full w-[38%] rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400" />
          </div>
        </div>
      </div>

      {/* 右側背景卡池 */}
      <div className="relative -ml-4 rotate-[10deg] translate-y-1.5 w-11 h-[62px] sm:w-12 sm:h-[70px] rounded-lg border border-white/15 bg-gradient-to-b from-[#162036] to-[#0a0f1c] p-1 shadow-lg opacity-75">
        <div className="h-1.5 rounded-full bg-white/15 mb-1" />
        <div className="h-8 sm:h-9 rounded-[4px] bg-emerald-400/15 border border-white/[0.06]" />
      </div>
    </div>
  );
}

/** 圖 2：選抽數・開明池盲包（公開機率・內容保密） */
function BlindPackOddsVisual() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex flex-col items-center justify-center px-4 gap-2.5 overflow-hidden select-none" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(253,230,138,0.12),transparent_68%)]" />
      {/* 1/3/10 抽按鈕 */}
      <div className="relative z-10 flex items-center justify-center gap-1.5 text-[9px] font-black tabular-nums">
        <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-300">1抽</span>
        <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-300">3抽</span>
        <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-sm">
          10抽
        </span>
      </div>

      {/* 即時機率 × 盲包保密並排 */}
      <div className="relative z-10 w-full max-w-[146px] grid grid-cols-2 gap-1.5">
        <div className="rounded-lg border border-amber-300/40 bg-amber-400/[0.1] px-2 py-1.5 flex flex-col items-center justify-center text-center">
          <span className="text-[8px] font-bold text-amber-200/90 leading-none">即時機率</span>
          <span className="font-numbers text-xs sm:text-sm font-black text-[#FDE68A] tabular-nums mt-0.5 leading-none">
            公開 %
          </span>
        </div>

        <div className="rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1.5 flex flex-col items-center justify-center text-center">
          <EyeOff className="w-3 h-3 text-slate-300 mb-0.5" />
          <span className="text-[8px] font-bold text-slate-300 leading-none">內容保密</span>
        </div>
      </div>
    </div>
  );
}

/** 圖 3：撕包咪牌入庫（實體寄出・即時換鑽・最後賞） */
function TearPrizeVisual() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex flex-col items-center justify-center gap-2 overflow-hidden select-none" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(253,230,138,0.16),transparent_68%)]" />

      <div className="relative z-10 flex flex-col items-center">
        <div className="relative z-10 -mb-3.5 w-10 h-11 rounded-lg border border-amber-200/85 bg-gradient-to-b from-[#FFFBEB]/25 via-amber-300/20 to-[#0e1526] flex items-center justify-center shadow-[0_0_16px_rgba(253,230,138,0.4)]">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
        </div>
        <div className="relative z-20 w-16 h-8 rounded-b-lg rounded-t-[3px] border border-amber-300/45 bg-gradient-to-b from-[#1f1a12] via-[#101627] to-[#080c16] flex items-center justify-center shadow-lg">
          <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
          <span className="text-[7px] font-black tracking-[0.14em] text-amber-200/85">GODPACK</span>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[9px] font-bold text-slate-200">
          <Truck className="w-2.5 h-2.5 text-[#FDE68A]" />
          <span>寄出</span>
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/35 text-[9px] font-bold text-[#FDE68A]">
          <Gem className="w-2.5 h-2.5 text-cyan-300" />
          <span>換鑽</span>
        </span>
      </div>
    </div>
  );
}

const GUIDE_STEPS = [
  {
    key: 'pool',
    title: '挑選主題卡池',
    subtitle: '完整賞單・剩餘包數公開',
    Visual: SelectPoolVisual,
  },
  {
    key: 'draw',
    title: '選抽數・開明池盲包',
    subtitle: '即時公布機率・不曝光已抽卡',
    Visual: BlindPackOddsVisual,
  },
  {
    key: 'open',
    title: '撕包咪牌入庫',
    subtitle: '實體寄出・即時換鑽・尾抽送最後賞',
    Visual: TearPrizeVisual,
  },
] as const;

export function GodPackGuideModal({ open, onClose }: GodPackGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-md animate-in fade-in-0 duration-150"
      onClick={onClose}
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
          onClick={onClose}
          aria-label="關閉玩法說明"
          className="absolute right-3.5 top-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* 標題 */}
        <div className="relative px-5 pt-6 pb-4 text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-0.5 text-[11px] font-black tracking-wider text-[#FDE68A]">
            <Sparkles className="w-3 h-3" />
            GODPACK 一番賞・3 步上手
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            明池盲包，<span className="text-[#FDE68A]">機率即時公開</span>
          </h3>
        </div>

        {/* 三張橫向視覺導覽卡（桌機橫排＋向右箭頭；手機直排＋向下箭頭） */}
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
                    <div className="px-3 py-3 text-center space-y-0.5">
                      <div className="text-sm font-black text-white">{step.title}</div>
                      <div className="text-[11px] font-medium text-slate-400">{step.subtitle}</div>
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

        {/* 底部操作列：按我知道了即不再自動彈出，日後點右上 ? 查看 */}
        <div className="relative flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-white/[0.08] bg-black/30 px-5 py-4">
          <span className="text-[11px] text-slate-400">
            日後可隨時點右上角 <strong className="text-[#FDE68A]">?</strong> 重看玩法說明
          </span>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-7 py-2.5 text-sm font-black text-[#120d02] shadow-[0_8px_24px_rgba(245,158,11,0.25)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
          >
            <span>我知道了</span>
            <ChevronRight className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>
      </div>
    </div>
  );
}
