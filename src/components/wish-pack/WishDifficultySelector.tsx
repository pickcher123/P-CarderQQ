'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Flame, ShieldCheck, Sparkles, Star, Zap } from 'lucide-react';
import type { WishDifficulty } from '@/types/wish-pack';

interface WishDifficultySelectorProps {
  onSelect: (difficulty: WishDifficulty) => void;
}

export function WishDifficultySelector({ onSelect }: WishDifficultySelectorProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeSlide, setActiveSlide] = useState(1);

  // 手機版一進入即預設將「中級・經典場」置中（左右微露初級與高級）
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof window === 'undefined' || window.innerWidth >= 768) return;
    const middleCard = el.children[1] as HTMLElement | undefined;
    if (!middleCard) return;
    const targetLeft = middleCard.offsetLeft - (el.clientWidth - middleCard.clientWidth) / 2;
    el.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
    setActiveSlide(1);
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) return;
    const ratio = el.scrollLeft / maxScroll;
    setActiveSlide(ratio < 0.33 ? 0 : ratio < 0.72 ? 1 : 2);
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

  const tiers: {
    id: WishDifficulty;
    levelTag: string;
    title: string;
    subtitle: string;
    badge: string;
    badgeCls: string;
    borderCls: string;
    topLineCls: string;
    icon: typeof Sparkles;
    iconCls: string;
    chips: string[];
    ctaLabel: string;
    ctaCls: string;
  }[] = [
    {
      id: 'beginner',
      levelTag: 'LV.1 BEGINNER',
      title: '初級・小資場',
      subtitle: '無 A 賞・自選 1 張 B 賞 ＋ C / D 賞',
      badge: '小資首選',
      badgeCls: 'border-cyan-300/40 bg-cyan-400/15 text-cyan-200',
      borderCls: 'border-white/[0.12] hover:border-cyan-300/55',
      topLineCls: 'via-cyan-300/75',
      icon: Star,
      iconCls: 'border-cyan-300/35 bg-cyan-400/10 text-cyan-200',
      chips: ['自選 1 張 B 賞', '最高 30% 機率', '回饋 10% P+ 紅利'],
      ctaLabel: '進入初級場',
      ctaCls:
        'border border-white/15 bg-white/[0.06] text-white group-hover:border-cyan-300/60 group-hover:bg-cyan-300 group-hover:text-[#08131a]',
    },
    {
      id: 'intermediate',
      levelTag: 'LV.2 CLASSIC',
      title: '中級・經典場',
      subtitle: '自選 1～10 張 A 賞 ＋ B / C / D 全賞',
      badge: '人氣推薦',
      badgeCls: 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent',
      borderCls: 'border-amber-300/50 hover:border-amber-300/85',
      topLineCls: 'via-[#FDE68A]',
      icon: Sparkles,
      iconCls: 'border-amber-300/45 bg-gradient-to-br from-[#FDE68A]/25 to-amber-500/10 text-[#FDE68A]',
      chips: ['自選 1～10 張 A 賞', 'B/C/D 全賞', '回饋 10% P+ 紅利'],
      ctaLabel: '進入中級場',
      ctaCls:
        'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-md',
    },
    {
      id: 'advanced',
      levelTag: 'LV.3 HIGH ROLLER',
      title: '高級・決戰場',
      subtitle: 'A ＋ B 賞自由混搭・100% 必中實卡（無 D 賞）',
      badge: '100% 必中實卡',
      badgeCls: 'bg-gradient-to-r from-amber-400 to-rose-500 text-white border-transparent',
      borderCls: 'border-rose-400/35 hover:border-rose-400/75',
      topLineCls: 'via-rose-400/85',
      icon: Flame,
      iconCls: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
      chips: ['單張最高 80%', '自訂配比合計 100%', '僅限單抽'],
      ctaLabel: '挑戰高級場',
      ctaCls:
        'border border-rose-400/40 bg-rose-500/15 text-rose-200 group-hover:bg-gradient-to-r group-hover:from-amber-400 group-hover:to-rose-500 group-hover:text-white group-hover:border-transparent',
    },
  ];

  return (
    <div className="min-h-0 md:min-h-[calc(100vh-150px)] flex flex-col justify-start md:justify-center pt-5 pb-0 sm:py-8 px-0 sm:px-4 max-w-6xl mx-auto">
      {/* 頂部返回抽卡大廳 + 置中標題 */}
      <div className="relative flex flex-col items-center text-center mb-8 sm:mb-10 gap-1 px-4">
        <div className="self-start sm:self-auto sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 mb-1 sm:mb-0">
          <Link
            href="/draw"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a0f1c]/90 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-300/45 hover:text-[#FDE68A] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回
          </Link>
        </div>

        <p className="mt-5 sm:mt-0 text-[11px] font-bold tracking-[0.26em] uppercase text-amber-300/80">
          WISH PACK · SELECT DIFFICULTY
        </p>
        <h1 className="text-2xl sm:text-4xl font-black font-headline tracking-wide text-white">
          選擇您的
          <span className="ml-1.5 bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
            許願難度
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          <span className="md:hidden">左右滑動切換難度・</span>依預算與刺激度自由挑選戰場
        </p>
      </div>

      {/* 三張難度選擇卡片：手機版橫向左右滑動（snap-x），電腦版三欄並排 */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex md:grid md:grid-cols-3 gap-3.5 sm:gap-5 overflow-x-auto md:overflow-visible snap-x snap-mandatory px-[11vw] md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tiers.map((tier) => {
          const Icon = tier.icon;
          return (
            <button
              key={tier.id}
              type="button"
              onClick={() => onSelect(tier.id)}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-[#0a0f1c]/92 backdrop-blur-2xl p-4 sm:p-6 text-left shadow-[0_24px_64px_rgba(0,0,0,0.8)] transition-all duration-300 hover:-translate-y-1 cursor-pointer min-h-[210px] sm:min-h-[270px] w-[78vw] max-w-[300px] md:w-auto md:max-w-none shrink-0 snap-center ${tier.borderCls}`}
            >
              {/* 頂部光線邊條 */}
              <div
                className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent ${tier.topLineCls} to-transparent`}
              />

              <div className="relative z-10 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl border ${tier.iconCls}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black ${tier.badgeCls}`}
                  >
                    {tier.badge}
                  </span>
                </div>

                <div>
                  <div className="text-[10px] font-bold tracking-[0.2em] text-slate-400">
                    {tier.levelTag}
                  </div>
                  <h2 className="mt-0.5 text-xl sm:text-2xl font-black font-headline text-white">
                    {tier.title}
                  </h2>
                  <p className="mt-1 text-xs font-bold text-amber-200/90">
                    {tier.subtitle}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {tier.chips.map((chip) => (
                    <span
                      key={chip}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-200"
                    >
                      {tier.id === 'advanced' ? (
                        <Flame className="h-2.5 w-2.5 text-rose-400" />
                      ) : tier.id === 'beginner' ? (
                        <Zap className="h-2.5 w-2.5 text-cyan-300" />
                      ) : (
                        <ShieldCheck className="h-2.5 w-2.5 text-amber-300" />
                      )}
                      {chip}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative z-10 mt-5 pt-3.5 border-t border-white/[0.08] flex items-center justify-between">
                <span className="text-xs font-black text-slate-200 group-hover:text-[#FDE68A] transition-colors">
                  {tier.ctaLabel}
                </span>
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-200 group-hover:translate-x-1 ${tier.ctaCls}`}
                >
                  <ArrowRight className="h-4 w-4 stroke-[2.5]" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 手機版滑動指示圓點 */}
      <div className="flex md:hidden items-center justify-center gap-2 mt-4">
        {tiers.map((tier, idx) => (
          <button
            key={tier.id}
            type="button"
            onClick={() => scrollToSlide(idx)}
            aria-label={`切換至 ${tier.title}`}
            className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
              activeSlide === idx
                ? 'w-7 bg-gradient-to-r from-[#FDE68A] to-amber-400'
                : 'w-2 bg-white/25 hover:bg-white/40'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
