'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Sparkles, Package, ArrowRight, Eye, ShieldCheck, Zap, Gift, ArrowLeft } from 'lucide-react';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { cn } from '@/lib/utils';

interface DrawHubSelectorProps {
  onSelectGodPack: () => void;
}

/**
 * 抽卡專區入口大廳：只顯示 Wish Pack 與 God Pack 兩個大氣方塊（電腦版雙欄、手機版左右滑動）
 */
export function DrawHubSelector({ onSelectGodPack }: DrawHubSelectorProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) return;
    setActiveSlide(el.scrollLeft > maxScroll / 2 ? 1 : 0);
  };

  const scrollToSlide = (idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const target = el.children[idx] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    setActiveSlide(idx);
  };

  return (
    <div className="min-h-0 md:min-h-[calc(100vh-150px)] flex flex-col items-center justify-start md:justify-center pt-12 pb-0 sm:py-8 px-0 sm:px-4">
      {/* 置中簡潔大標題 */}
      <div className="text-center mb-8 sm:mb-10 space-y-1 px-4">
        <p className="text-[10.5px] sm:text-xs font-bold tracking-[0.26em] uppercase text-amber-300/80">
          P+ CARDER DRAW ARENA
        </p>
        <h1 className="text-2xl sm:text-4xl font-black font-headline tracking-wide text-white">
          選擇您的
          <span className="ml-1.5 bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
            抽卡模式
          </span>
        </h1>
        <p className="md:hidden text-[11px] text-slate-400">
          左右滑動切換模式
        </p>
      </div>

      {/* 兩個主體大方塊：手機版橫向左右滑動（snap-x），電腦版雙欄並排 */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex md:grid md:grid-cols-2 gap-3.5 sm:gap-6 w-full max-w-4xl overflow-x-auto md:overflow-visible snap-x snap-mandatory px-[11vw] md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* 1. Wish Pack */}
        <Link
          href="/wish-pack"
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-amber-300/45 bg-[#0a0f1c]/90 backdrop-blur-2xl p-4 sm:p-8 text-left shadow-[0_24px_64px_rgba(0,0,0,0.8)] transition-all duration-300 hover:border-amber-300/80 hover:-translate-y-1 hover:shadow-[0_28px_72px_rgba(251,191,36,0.16)] min-h-[210px] sm:min-h-[320px] w-[78vw] max-w-[300px] md:w-auto md:max-w-none shrink-0 snap-center"
        >
          {/* 頂部香檳金光線邊條 + 克制微光 */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
          <div className="pointer-events-none absolute -top-20 right-0 h-48 w-48 rounded-full bg-amber-400/12 blur-3xl transition-opacity duration-300 group-hover:opacity-100 opacity-75" />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl border border-amber-300/45 bg-gradient-to-br from-[#FDE68A]/25 via-amber-400/10 to-transparent text-[#FDE68A] shadow-inner">
                <Sparkles className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
              <span className="rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3 py-1 text-[11px] font-black text-[#120d02] shadow-sm">
                主打推薦
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-black font-headline tracking-wide bg-gradient-to-r from-[#FFFBEB] via-[#FDE68A] to-amber-300 bg-clip-text text-transparent">
                Wish Pack
              </h2>
              <p className="mt-1 text-xs sm:text-sm font-bold text-amber-200/85">
                許願自組卡包
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/[0.08] px-3 py-1.5 text-xs font-bold text-amber-100">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" /> 自選 A 賞
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/[0.08] px-3 py-1.5 text-xs font-bold text-amber-100">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-300" /> 公開機率
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/[0.08] px-3 py-1.5 text-xs font-bold text-amber-100">
                <Zap className="h-3.5 w-3.5 text-amber-300" /> 紅利保底
              </span>
            </div>
          </div>

          <div className="relative z-10 mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-white/[0.08] flex items-center justify-between">
            <span className="text-xs sm:text-sm font-black text-[#FDE68A] group-hover:text-amber-200 transition-colors">
              進入 Wish Pack
            </span>
            <span className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-md transition-transform duration-200 group-hover:translate-x-1">
              <ArrowRight className="h-4 w-4 stroke-[2.5]" />
            </span>
          </div>
        </Link>

        {/* 2. God Pack */}
        <button
          type="button"
          onClick={onSelectGodPack}
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.14] bg-[#0a0f1c]/90 backdrop-blur-2xl p-4 sm:p-8 text-left shadow-[0_24px_64px_rgba(0,0,0,0.8)] transition-all duration-300 hover:border-amber-300/60 hover:-translate-y-1 hover:shadow-[0_28px_72px_rgba(0,0,0,0.9)] cursor-pointer min-h-[210px] sm:min-h-[320px] w-[78vw] max-w-[300px] md:w-auto md:max-w-none shrink-0 snap-center"
        >
          {/* 頂部光線邊條 */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-white/35 group-hover:via-[#FDE68A]/90 to-transparent transition-colors" />
          <div className="pointer-events-none absolute -top-20 right-0 h-48 w-48 rounded-full bg-white/[0.05] group-hover:bg-amber-400/10 blur-3xl transition-colors duration-300" />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.05] text-slate-200 group-hover:border-amber-300/45 group-hover:text-[#FDE68A] transition-colors">
                <Package className="h-6 w-6 sm:h-7 sm:w-7" />
              </div>
              <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-bold text-slate-200 group-hover:border-amber-300/40 group-hover:text-amber-200 transition-colors">
                活動限定
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-black font-headline tracking-wide text-white group-hover:text-amber-100 transition-colors">
                God Pack
              </h2>
              <p className="mt-1 text-xs sm:text-sm font-bold text-slate-400 group-hover:text-amber-200/80 transition-colors">
                主題一番賞卡池
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-slate-100">
                <Eye className="h-3.5 w-3.5 text-amber-300" /> 公開機率
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-slate-100">
                <Package className="h-3.5 w-3.5 text-amber-300" /> 限量盲盒
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-slate-100">
                <Gift className="h-3.5 w-3.5 text-amber-300" /> 紅利回饋
              </span>
            </div>
          </div>

          <div className="relative z-10 mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-white/[0.08] flex items-center justify-between">
            <span className="text-xs sm:text-sm font-black text-slate-200 group-hover:text-[#FDE68A] transition-colors">
              進入 God Pack
            </span>
            <span className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white transition-all duration-200 group-hover:translate-x-1 group-hover:border-amber-300/60 group-hover:bg-gradient-to-r group-hover:from-[#FDE68A] group-hover:via-amber-300 group-hover:to-amber-400 group-hover:text-[#120d02]">
              <ArrowRight className="h-4 w-4 stroke-[2.5]" />
            </span>
          </div>
        </button>
      </div>

      {/* 手機版滑動指示圓點 */}
      <div className="flex md:hidden items-center justify-center gap-2 mt-4">
        {['Wish Pack', 'God Pack'].map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => scrollToSlide(idx)}
            aria-label={`切換至 ${label}`}
            className={cn(
              'h-2 rounded-full transition-all duration-300 cursor-pointer',
              activeSlide === idx
                ? 'w-7 bg-gradient-to-r from-[#FDE68A] to-amber-400'
                : 'w-2 bg-white/25 hover:bg-white/40'
            )}
          />
        ))}
      </div>
    </div>
  );
}

interface DrawModeSwitcherProps {
  activeMode: 'wish-pack' | 'god-pack';
  onBackToHub?: () => void;
  className?: string;
}

/**
 * 進入各抽卡專區後的精簡頂部導覽膠囊（方便返回大廳或一鍵切換另一模式）
 */
export function DrawModeSwitcher({ activeMode, onBackToHub, className }: DrawModeSwitcherProps) {
  const { systemConfig } = useSystemConfig();
  const { isFeatureEnabled } = useFeatureFlags(systemConfig);

  const wishPackEnabled = isFeatureEnabled('isWishPackEnabled');
  const godPackEnabled = isFeatureEnabled('isDrawEnabled');

  if (!wishPackEnabled || !godPackEnabled) return null;

  return (
    <div className={cn('flex items-center justify-center gap-2 flex-wrap', className)}>
      {onBackToHub ? (
        <button
          type="button"
          onClick={onBackToHub}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0a0f1c]/80 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-300/40 hover:text-amber-200 transition cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          抽卡大廳
        </button>
      ) : (
        <Link
          href="/draw"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0a0f1c]/80 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-300/40 hover:text-amber-200 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          抽卡大廳
        </Link>
      )}

      <div className="inline-flex items-center rounded-full border border-white/10 bg-[#0a0f1c]/85 p-1">
        <Link
          href="/wish-pack"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold transition',
            activeMode === 'wish-pack'
              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
              : 'text-slate-300 hover:text-white'
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Wish Pack
        </Link>
        <Link
          href="/draw?mode=god-pack"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold transition',
            activeMode === 'god-pack'
              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
              : 'text-slate-300 hover:text-white'
          )}
        >
          <Package className="h-3.5 w-3.5" />
          God Pack
        </Link>
      </div>
    </div>
  );
}
