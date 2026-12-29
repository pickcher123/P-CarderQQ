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
  id: 'fair' | 'modes' | 'bonus';
  metric: string;
  metricUnit: string;
  title: string;
  subtitle: string;
  href: string;
  actionLabel: string;
  surfaceCls: string;
  topLineCls: string;
  glowBg: string;
  metricCls: string;
  iconBgCls: string;
}

const PILLAR_ITEMS: PillarCardItem[] = [
  {
    id: 'fair',
    metric: '100%',
    metricUnit: 'SHA-256 × Base 主網',
    title: '公開可驗的公平機制',
    subtitle: '每筆開獎皆採 SHA-256 密碼學驗證，並定期將 Merkle Root 寫入 Base 主網公鏈存證，隨時可於 Basescan 獨立查驗。',
    href: '/fairness',
    actionLabel: '前往線上公鏈查驗',
    surfaceCls:
      'border-white/[0.09] bg-[#0a0f1c]/95 [@media(hover:hover)]:hover:border-cyan-300/45',
    topLineCls: 'via-cyan-300/70',
    glowBg: 'radial-gradient(ellipse at 18% 0%, rgba(56,189,248,0.12) 0%, transparent 65%)',
    metricCls: 'text-cyan-200',
    iconBgCls: 'border-cyan-300/30 bg-cyan-400/10 text-cyan-300',
  },
  {
    id: 'modes',
    metric: '自選',
    metricUnit: '自選卡池 × GodPack 一番賞',
    title: '把預算回饋給真正愛卡的人',
    subtitle: '大獎自己挑、機率與單抽預算自己配；省下傳統行銷抽成，把高價值實卡與回饋直接留在卡池裡。',
    href: '/wish-pack',
    actionLabel: '立即體驗自選卡池',
    surfaceCls:
      'border-amber-300/35 bg-[#0a0f1c]/95 [@media(hover:hover)]:hover:border-amber-300/70',
    topLineCls: 'via-[#FDE68A]/90',
    glowBg: 'radial-gradient(ellipse at 50% 0%, rgba(251,191,36,0.16) 0%, transparent 68%)',
    metricCls: 'text-[#FDE68A]',
    iconBgCls: 'border-amber-300/35 bg-amber-400/15 text-[#FDE68A]',
  },
  {
    id: 'bonus',
    metric: '1:1',
    metricUnit: 'P+ 紅利保底・絕不歸零',
    title: '每抽累積等值紅利直接換卡',
    subtitle: '自選卡池（以小搏大回饋 10%）與 VIP 消費同步累積 1:1 等值 P+ 紅利，可直接兌換卡庫實體球星卡或抽雙幣池。',
    href: '/profile',
    actionLabel: '查看會員回饋權益',
    surfaceCls:
      'border-white/[0.09] bg-[#0a0f1c]/95 [@media(hover:hover)]:hover:border-emerald-300/45',
    topLineCls: 'via-emerald-400/70',
    glowBg: 'radial-gradient(ellipse at 82% 0%, rgba(16,185,129,0.12) 0%, transparent 65%)',
    metricCls: 'text-emerald-300',
    iconBgCls: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  },
];

export function WhyChooseBentoGrid(_props: WhyChooseBentoGridProps) {
  return (
    <section className="py-12 sm:py-16 container px-3 sm:px-4 max-w-6xl mx-auto relative">
      {/* 標題區：克制留白與高對比層次 */}
      <div className="text-center mb-8 sm:mb-10 space-y-2">
        <h2 className="text-3xl sm:text-5xl font-black font-headline tracking-[-0.025em] text-white">
          為什麼選擇 <span className="text-[#FDE68A]">P+Carder</span>
        </h2>
      </div>

      {/* 高質感不透明曜石三柱（徹底隔絕後方雜訊，視覺重心置中於中間主推卡片） */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        {PILLAR_ITEMS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className="group block w-full h-full outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 rounded-2xl"
          >
            <div
              className={`relative h-full rounded-2xl border overflow-hidden flex flex-col justify-between transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)] active:scale-[0.98] [@media(hover:hover)]:hover:-translate-y-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_42px_rgba(0,0,0,0.65)] ${item.surfaceCls}`}
            >
              {/* 頂部細緻分級光線 */}
              <div
                className={`h-[1.5px] w-full bg-gradient-to-r from-transparent ${item.topLineCls} to-transparent`}
                aria-hidden="true"
              />
              {/* 對應色系柔和頂光 */}
              <div
                className="pointer-events-none absolute inset-0 opacity-80 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-200"
                style={{ background: item.glowBg }}
                aria-hidden="true"
              />

              <div className="relative z-10 p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  {/* 頂部數據錨點＋對應圖示 */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div
                        className={`font-numbers text-3xl sm:text-4xl font-black tracking-[-0.03em] leading-none ${item.metricCls}`}
                      >
                        {item.metric}
                      </div>
                      <div className="mt-1.5 text-[11px] font-bold tracking-wide text-slate-300/85">
                        {item.metricUnit}
                      </div>
                    </div>
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-105 ${item.iconBgCls}`}
                    >
                      {item.id === 'fair' ? (
                        <ShieldCheck className="w-5 h-5" />
                      ) : item.id === 'bonus' ? (
                        <Gift className="w-5 h-5" />
                      ) : (
                        <Sparkles className="w-5 h-5" />
                      )}
                    </div>
                  </div>

                  {/* 標題與清晰說明 */}
                  <div className="space-y-2">
                    <h3 className="text-base sm:text-lg font-black text-white tracking-[-0.01em] leading-snug [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors duration-150">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-slate-300/85 leading-relaxed">
                      {item.subtitle}
                    </p>
                  </div>
                </div>

                {/* 底部精工行動導引條 */}
                <div className="pt-3.5 border-t border-white/[0.07] flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-[13px] font-bold text-[#FDE68A]/90 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors">
                    {item.actionLabel}
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.1] bg-gradient-to-b from-[#161f36] to-[#0a0f1c] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] [@media(hover:hover)]:group-hover:border-amber-300/55 [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:translate-x-0.5">
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
