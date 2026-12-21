'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Sparkles, Gift } from 'lucide-react';

interface WhyChooseBentoGridProps {
  onCommunityJoin?: () => void;
  isCommunityClaimed?: boolean;
  isClaimingCommunity?: boolean;
}

interface PillarCardItem {
  num: string;
  tag: string;
  heroText: string;
  title: string;
  subtitle: string;
  href: string;
  actionLabel: string;
}

const PILLAR_ITEMS: PillarCardItem[] = [
  {
    num: '01',
    tag: 'PROVABLY FAIR × BASE',
    heroText: '100% 公開驗證',
    title: 'SHA-256 公平驗證 × Base 公鏈存證',
    subtitle: '每筆開獎皆採 SHA-256 密碼學驗證，並定時寫入 Base 主網公鏈存證，隨時可至 Basescan 獨立查驗',
    href: '/fairness',
    actionLabel: '線上公平與公鏈驗證',
  },
  {
    num: '02',
    tag: 'WISH PACK × GOD PACK',
    heroText: '創新福袋玩法',
    title: 'Wish Pack × God Pack',
    subtitle: '選擇你喜歡的玩法，把行銷費用省下來，回饋給所有玩家',
    href: '/wish-pack',
    actionLabel: '前往許願福袋',
  },
  {
    num: '03',
    tag: '1:1 BONUS GUARANTEE',
    heroText: '1:1 紅利回饋保底',
    title: '每抽累積 1:1 等值 P+ 紅利 · 絕不歸零',
    subtitle: '許願福袋（初／中級場回饋 10%）與 VIP 消費皆享 1:1 等值 P+ 紅利累積，點數可直接 1:1 兌換卡庫實卡或抽雙幣池，抽久必有保底回血',
    href: '/profile',
    actionLabel: '查看會員回饋與紅利',
  },
];

export function WhyChooseBentoGrid(_props: WhyChooseBentoGridProps) {
  return (
    <section className="py-10 sm:py-16 container px-3 sm:px-4 max-w-6xl mx-auto relative">
      {/* 精簡區塊標題 */}
      <div className="text-center mb-8 sm:mb-12">
        <h2 className="text-3xl sm:text-5xl font-black font-headline tracking-tight text-white">
          為什麼選擇 <span className="text-[#FDE68A]">P+Carder</span>
        </h2>
      </div>

      {/* 三核心大字排版卡片（零圖片負擔、極速載入、高衝擊力） */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {PILLAR_ITEMS.map((item) => (
          <Link key={item.num} href={item.href} className="block w-full h-full outline-none">
            <div className="group relative h-full rounded-2xl bg-[#0a0f1c] border border-white/[0.09] hover:border-amber-300/55 overflow-hidden flex flex-col justify-between transition-[border-color,transform] duration-200 shadow-[0_20px_48px_rgba(0,0,0,0.65)]">
              {/* 頂部香檳金極細微光線 */}
              <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-amber-300/70 to-transparent" />
              {/* 右上角極淡香檳金柔光 */}
              <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-amber-400/[0.08] blur-2xl pointer-events-none" />
              {/* 右上角浮水印編號 */}
              <span
                aria-hidden="true"
                className="absolute top-4 right-5 font-mono font-black text-5xl sm:text-6xl text-white/[0.04] select-none pointer-events-none tabular-nums"
              >
                {item.num}
              </span>

              {/* 大字主張區（手機與電腦皆置中對齊） */}
              <div className="relative z-10 p-6 sm:p-8 flex-1 flex flex-col items-center text-center justify-between gap-6">
                <div className="space-y-3 flex flex-col items-center text-center">
                  <div className="text-2xl sm:text-3xl lg:text-[2rem] font-black tracking-tight leading-tight bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-500 bg-clip-text text-transparent pt-1 tabular-nums">
                    {item.heroText}
                  </div>

                  <h3 className="text-base sm:text-lg font-black text-white tracking-tight leading-snug group-hover:text-[#FDE68A] transition-colors">
                    {item.title}
                  </h3>

                  <p className="text-xs sm:text-[13px] text-slate-400 leading-relaxed max-w-sm">
                    {item.subtitle}
                  </p>
                </div>

                <div className="w-full pt-4 border-t border-white/[0.08] flex items-center justify-center gap-2 text-xs sm:text-sm font-bold">
                  <span className="inline-flex items-center gap-1.5 text-[#FDE68A]/90 group-hover:text-[#FDE68A] transition-colors">
                    {item.num === '01' ? (
                      <ShieldCheck className="w-4 h-4 text-cyan-300" />
                    ) : item.num === '03' ? (
                      <Gift className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-[#FDE68A]" />
                    )}
                    <span>{item.actionLabel}</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#FDE68A] group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
