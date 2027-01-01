'use client';

import React from 'react';
import Link from 'next/link';
import { Settings } from 'lucide-react';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { Button } from '@/components/ui/button';
import { UnifiedEventCalendar } from '@/components/calendar/unified-event-calendar';
import { ScrollToTopButton } from '@/components/ui/scroll-to-top-button';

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
    <div className="relative px-1 pt-2 sm:pt-2 pb-1 flex flex-col items-center justify-center text-center">
      {/* 柔和香檳金頂部氛圍 */}
      <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-80 sm:w-[460px] h-36 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.11)_0%,transparent_70%)] pointer-events-none" />

      <div className="relative z-10 flex flex-col items-center gap-1.5">
        <h1 className="text-[28px] sm:text-4xl font-black font-headline tracking-[-0.02em] leading-none flex items-center justify-center gap-2">
          <span className="text-white">卡展</span>
          <span className="text-[#FDE68A]">行事曆</span>
        </h1>
        <p className="text-xs sm:text-[13px] text-slate-400 tracking-wide">
          台灣巡迴焦點 × 全球指標球卡展會即時行程
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen relative overflow-x-hidden text-white pb-28 lg:pb-16 pt-2 sm:pt-6">
      <div className="container mx-auto px-3 sm:px-6 max-w-6xl pt-1 sm:pt-3">
        <UnifiedEventCalendar headerSlot={headerContent} />
      </div>
      <ScrollToTopButton />
    </div>
  );
}

