'use client';

import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Gem,
  Package,
  Sparkles,
  Swords,
  Truck,
  X,
  Zap,
} from 'lucide-react';

export const WISHPACK_GUIDE_DISMISSED_KEY = 'pcarder_wishpack_guide_dismissed_v2';

interface WishPackGuideModalProps {
  open: boolean;
  onClose: () => void;
}

/** 圖 1：A/B/C 賞卡片自由混搭（1~10 張） */
function StepPickCardsIllustration() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex items-center justify-center overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,rgba(253,230,138,0.14),transparent_68%)]" />
      <div className="relative flex items-end justify-center gap-2">
        {/* 左：C 賞卡 */}
        <div className="w-11 h-16 rounded-lg bg-[#0d1424] border border-emerald-400/40 -rotate-6 translate-y-1 flex flex-col items-center justify-between p-1.5 opacity-85">
          <span className="text-[7px] font-black text-emerald-300">C賞</span>
          <div className="w-6 h-6 rounded bg-emerald-400/10 border border-emerald-400/25" />
          <div className="w-6 h-1 rounded-full bg-white/15" />
        </div>

        {/* 中：A 賞焦點卡（打勾） */}
        <div className="relative w-14 h-20 rounded-xl bg-gradient-to-b from-amber-400/20 via-[#10182a] to-[#0a0f1c] border border-amber-300/75 shadow-[0_8px_22px_rgba(245,158,11,0.22)] flex flex-col items-center justify-between p-1.5 z-10">
          <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] flex items-center justify-center shadow">
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
          <span className="text-[8px] font-black text-[#FDE68A]">A賞</span>
          <div className="w-8 h-9 rounded-md bg-amber-300/15 border border-amber-300/35 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
          </div>
          <div className="w-9 h-1 rounded-full bg-[#FDE68A]/70" />
        </div>

        {/* 右：B 賞卡（打勾） */}
        <div className="relative w-11 h-16 rounded-lg bg-[#0d1424] border border-slate-300/45 rotate-6 translate-y-1 flex flex-col items-center justify-between p-1.5 opacity-95">
          <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-300/90 text-[#120d02] flex items-center justify-center">
            <Check className="w-2.5 h-2.5 stroke-[3]" />
          </span>
          <span className="text-[7px] font-black text-slate-200">B賞</span>
          <div className="w-6 h-6 rounded bg-slate-200/10 border border-slate-300/25" />
          <div className="w-6 h-1 rounded-full bg-white/20" />
        </div>
      </div>
    </div>
  );
}

/** 圖 2：雙模式切換 ＋ 機率拉桿自由配 */
function StepModeOddsIllustration() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex flex-col items-center justify-center gap-2.5 px-4 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(253,230,138,0.12),transparent_68%)]" />
      {/* 雙模式膠囊 */}
      <div className="relative z-10 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/60 p-0.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2.5 py-0.5 text-[9px] font-black text-[#120d02]">
          <Crosshair className="w-2.5 h-2.5" />
          以小搏大
        </span>
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[9px] font-bold text-slate-300">
          <Swords className="w-2.5 h-2.5 text-amber-300" />
          直球對決
        </span>
      </div>

      {/* 迷你金額／機率拉桿視覺 */}
      <div className="relative z-10 w-full max-w-[165px] rounded-xl border border-amber-300/30 bg-[#0d1424]/90 px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between text-[9px] font-black tabular-nums">
          <span className="inline-flex items-center gap-0.5 text-cyan-300">
            <Gem className="w-2.5 h-2.5" />
            自由定價
          </span>
          <span className="text-[#FDE68A]">15.0%</span>
        </div>
        <div className="relative h-1.5 w-full rounded-full bg-white/10">
          <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-amber-400 to-[#FDE68A]" />
          <span className="absolute top-1/2 left-[60%] -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#FDE68A] border-2 border-[#0a0f1c] shadow" />
        </div>
      </div>
    </div>
  );
}

/** 圖 3：開撕入庫 ＋ 實體寄出 / 換鑽 / 賺 P+ */
function StepOpenRewardIllustration() {
  return (
    <div className="relative h-28 sm:h-32 w-full flex flex-col items-center justify-center gap-2 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(253,230,138,0.16),transparent_68%)]" />
      {/* 撕包出卡 */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="w-10 h-11 rounded-lg bg-gradient-to-b from-amber-300/35 to-amber-500/15 border border-amber-300/75 flex items-center justify-center shadow-[0_0_16px_rgba(253,230,138,0.3)] -mb-3 z-10">
          <Sparkles className="w-4 h-4 text-[#FDE68A]" />
        </div>
        <div className="w-14 h-7 rounded-b-lg rounded-t-sm bg-[#0f172a] border border-amber-300/40 flex items-center justify-center">
          <Package className="w-3.5 h-3.5 text-amber-300/80" />
        </div>
      </div>

      {/* 三重回饋膠囊 */}
      <div className="relative z-10 flex items-center gap-1.5">
        <span className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[8.5px] font-bold text-slate-200">
          <Truck className="w-2.5 h-2.5 text-amber-300" />
          寄出
        </span>
        <span className="inline-flex items-center gap-0.5 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-2 py-0.5 text-[8.5px] font-bold text-cyan-200">
          <Gem className="w-2.5 h-2.5" />
          換鑽
        </span>
        <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[8.5px] font-black text-emerald-300">
          <Zap className="w-2.5 h-2.5" />
          賺 P+
        </span>
      </div>
    </div>
  );
}

const GUIDE_STEPS = [
  {
    key: 'pick',
    title: '挑卡或 1 秒劇本',
    subtitle: '自選 1～10 張，或一鍵幫你配',
    Visual: StepPickCardsIllustration,
  },
  {
    key: 'mode',
    title: '選玩法＆調火力',
    subtitle: '以小搏大調機率・對決只出你選的卡',
    Visual: StepModeOddsIllustration,
  },
  {
    key: 'reward',
    title: '撕包開獎＋賺 P+',
    subtitle: '實體寄出／9 折換鑽・集滿 P+ 免費換卡',
    Visual: StepOpenRewardIllustration,
  },
] as const;

export function WishPackGuideModal({ open, onClose }: WishPackGuideModalProps) {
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
            自選卡池・3 步上手
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            自己配卡，<span className="text-[#FDE68A]">自己定機率</span>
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
