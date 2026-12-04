'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { SafeImage } from '@/components/safe-image';

interface WhyChooseBentoGridProps {
  onCommunityJoin?: () => void;
  isCommunityClaimed?: boolean;
  isClaimingCommunity?: boolean;
}

interface PillarCardItem {
  num: string;
  tag: string;
  title: string;
  subtitle: string;
  image: string;
  href: string;
  actionLabel: string;
}

const PILLAR_ITEMS: PillarCardItem[] = [
  {
    num: '01',
    tag: 'PROVABLY FAIR',
    title: '全公開機率獨立驗證',
    subtitle: '後端加密抽獎＋雜湊承諾種子，每一抽的開獎亂數皆可獨立複算驗證',
    image: '/images/why-choose/provably-fair.jpg',
    href: '/fairness',
    actionLabel: '線上公平驗證',
  },
  {
    num: '02',
    tag: 'SECOND CHANCE',
    title: '二次中獎機會・紅利拚卡',
    subtitle: '抽卡失利賺 P+ 紅利回饋，自選心儀好卡再拚一次大獎',
    image: '/images/why-choose/flexible-play.jpg',
    href: '/bet',
    actionLabel: '前往自選拚卡',
  },
];

export function WhyChooseBentoGrid(_props: WhyChooseBentoGridProps) {
  return (
    <section className="py-10 sm:py-16 container px-3 sm:px-4 max-w-5xl mx-auto relative">
      {/* 精簡區塊標題 */}
      <div className="text-center mb-7 sm:mb-10 space-y-2">
        <h2 className="text-2xl sm:text-3xl font-black font-headline tracking-tight text-white">
          為什麼選擇 <span className="text-[#FDE68A]">P+Carder</span>
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto">
          公開驗證・二次中獎，給藏家最純粹透明且充滿驚喜的開卡體驗
        </p>
      </div>

      {/* 雙核心旗艦展示卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
        {PILLAR_ITEMS.map((item) => (
          <Link key={item.num} href={item.href} className="block w-full h-full outline-none">
            <div className="group h-full rounded-2xl bg-[#0a0f1c] border border-white/[0.09] hover:border-amber-300/50 overflow-hidden flex flex-col transition-[border-color,transform] duration-200 shadow-[0_20px_48px_rgba(0,0,0,0.65)]">
              {/* 頂部香檳金極細微光線 */}
              <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />

              {/* 主視覺圖像區 */}
              <div className="relative w-full aspect-[16/10] overflow-hidden bg-[#0a0f1c]">
                <SafeImage
                  src={item.image}
                  alt={item.title}
                  fill
                  sizes="(max-width: 768px) 94vw, 48vw"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
                {/* 底部平滑融色漸層 */}
                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0a0f1c] via-[#0a0f1c]/60 to-transparent pointer-events-none" />
                {/* 左上角極簡編號角標 */}
                <div className="absolute top-3.5 left-3.5 flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#0a0f1c]/85 border border-amber-300/35 text-[11px] font-mono font-bold text-[#FDE68A] tracking-widest tabular-nums">
                    {item.num}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-black/60 border border-white/10 text-[10px] font-mono font-semibold text-slate-300 tracking-wider">
                    {item.tag}
                  </span>
                </div>
              </div>

              {/* 標題與行動列 */}
              <div className="px-5 pb-5 pt-2 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <h3 className="text-lg sm:text-xl font-black text-white tracking-tight leading-snug group-hover:text-[#FDE68A] transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                    {item.subtitle}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs sm:text-sm font-bold">
                  <span className="inline-flex items-center gap-1.5 text-[#FDE68A]/90 group-hover:text-[#FDE68A] transition-colors">
                    {item.num === '01' ? (
                      <ShieldCheck className="w-4 h-4 text-cyan-300" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-[#FDE68A]" />
                    )}
                    <span>{item.actionLabel}</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#FDE68A] group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
