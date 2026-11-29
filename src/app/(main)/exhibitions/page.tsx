'use client';

import React from 'react';
import Link from 'next/link';
import { Settings, CalendarDays, Sparkles } from 'lucide-react';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { Button } from '@/components/ui/button';
import { UnifiedEventCalendar } from '@/components/calendar/unified-event-calendar';

export default function ExhibitionsPage() {
  const { systemConfig } = useSystemConfig();

  if (systemConfig?.featureFlags?.isExhibitionsEnabled === false) {
    return (
      <div className="container py-32 flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6 animate-fade-in-up">
        <div className="p-8 rounded-full bg-[#0a0f1c]/90 border border-amber-300/30 shadow-[0_0_40px_rgba(251,191,36,0.12)]">
          <Settings className="w-16 h-16 text-[#FDE68A]" />
        </div>
        <div className="space-y-2">
          <h2 className="text-3xl font-black font-headline tracking-widest text-white">維護中</h2>
          <p className="text-slate-400 text-sm max-w-md mx-auto leading-relaxed">
            卡展行事曆目前暫停開放，我們正在進行展訊更新與優化，請稍後再試。
          </p>
        </div>
        <Button asChild variant="outline" className="h-11 px-8 rounded-xl border-amber-300/40 text-[#FDE68A] hover:bg-amber-400/15 font-bold">
          <Link href="/">返回大廳</Link>
        </Button>
      </div>
    );
  }

  const headerContent = (
    <div className="relative px-4 py-4 sm:px-7 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 overflow-hidden">
      {/* 柔和香檳金與微光氛圍 */}
      <div className="absolute -top-20 left-8 w-80 h-44 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
      <div className="absolute -bottom-20 right-8 w-72 h-40 bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.08)_0%,transparent_72%)] pointer-events-none" />

      <div className="relative z-10 flex items-center gap-3.5 sm:gap-4">
        <div className="relative shrink-0">
          <div className="absolute -inset-1 rounded-2xl bg-amber-300/20 blur-md pointer-events-none" />
          <div className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.35),0_8px_20px_rgba(0,0,0,0.55)] flex items-center justify-center">
            <CalendarDays className="w-5 h-5 sm:w-7 sm:h-7 text-[#FDE68A] drop-shadow-[0_0_10px_rgba(253,230,138,0.4)]" />
          </div>
        </div>
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-3xl font-black font-headline tracking-wide flex items-center gap-1.5">
              <span className="text-white">卡展</span>
              <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                行事曆
              </span>
            </h1>
            <span className="inline-flex items-center gap-1 text-[9.5px] sm:text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A]">
              <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              <span>全球展訊雷達</span>
            </span>
          </div>
          <p className="text-[11px] sm:text-sm text-slate-400 leading-snug">
            一鍵掌握台灣巡迴、亞洲與美國大型球卡展覽日程與出攤情報
          </p>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 flex-wrap self-start sm:self-auto shrink-0">
        <div className="flex items-center gap-1.5 text-[10.5px] sm:text-xs font-bold text-slate-200 bg-black/40 border border-white/[0.1] rounded-full px-2.5 py-1 sm:px-3 sm:py-1.5">
          <span>🇹🇼 台灣</span>
          <span className="text-white/25">·</span>
          <span>🌏 亞洲</span>
          <span className="text-white/25">·</span>
          <span>🇺🇸 美國</span>
        </div>
        <div className="flex items-center gap-1.5 text-[10.5px] sm:text-xs font-bold text-emerald-200 bg-emerald-500/15 border border-emerald-400/35 rounded-full px-2.5 py-1 sm:px-3 sm:py-1.5">
          <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>即時同步</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen relative overflow-x-hidden text-white pb-24 pt-1.5 sm:pt-6">
      <div className="container mx-auto px-3 sm:px-6 max-w-6xl pt-1 sm:pt-4">
        <UnifiedEventCalendar hideHeader={true} headerSlot={headerContent} />
      </div>
    </div>
  );
}

