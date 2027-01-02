'use client';

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavDrawIcon, NavCollectionIcon } from "@/components/icons";
import { Calendar, User, Sparkles, Gift } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SystemConfig } from '@/types/system';
import { useFeatureFlags } from '@/hooks/use-feature-flags';

interface MobileBottomNavProps {
  systemConfig?: SystemConfig | null;
}

interface MobileNavItem {
  id: string;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  flag?: string;
}

const MOBILE_NAV_ITEMS: MobileNavItem[] = [
  { id: 'wish-pack', href: '/wish-pack', label: '自選池', icon: Sparkles, flag: 'isWishPackEnabled' },
  { id: 'draw', href: '/draw?mode=god-pack', label: '一番賞', icon: NavDrawIcon, flag: 'isDrawEnabled' },
  { id: 'lucky-bags', href: '/lucky-bags', label: '福袋', icon: Gift, flag: 'isLuckyBagEnabled' },
  { id: 'calendar', href: '/exhibitions', label: '卡展', icon: Calendar, flag: 'isExhibitionsEnabled' },
  { id: 'collection', href: '/collection', label: '卡庫', icon: NavCollectionIcon },
  { id: 'profile', href: '/profile', label: '會員', icon: User },
];

export function MobileBottomNav({ systemConfig }: MobileBottomNavProps) {
  const pathname = usePathname();
  const [isMounted, setIsMounted] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const { isFeatureEnabled } = useFeatureFlags(systemConfig);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // 路由切換完成後清除即時點擊高光狀態
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  if (!isMounted) {
    return null;
  }

  const visibleLinks = MOBILE_NAV_ITEMS.filter(
    (link) => !link.flag || isFeatureEnabled(link.flag)
  );
  const count = visibleLinks.length;
  if (count === 0) return null;

  const activePath = (pendingHref || pathname).split('?')[0];
  const activeIdx = visibleLinks.findIndex((link) => {
    const baseHref = link.href.split('?')[0];
    return (
      (baseHref === '/' && activePath === '/') ||
      (baseHref !== '/' && baseHref !== '' && activePath.startsWith(baseHref))
    );
  });

  return (
    <div className="fixed bottom-3 sm:bottom-4 left-0 right-0 z-50 lg:hidden pointer-events-none px-3 flex justify-center pb-[max(env(safe-area-inset-bottom),0px)]">
      {/* 旗艦級純色曜石浮空膠囊導覽列（100% 不透明底座 × 香檳金環繞流光 × 滑動精密選中膠囊） */}
      <div
        className={cn(
          "pointer-events-auto relative w-full rounded-[28px] transition-[max-width] duration-200 ease-out-expo",
          count <= 4 ? "max-w-[348px]" : count === 5 ? "max-w-[404px]" : "max-w-[440px]"
        )}
      >
        {/* 外部極克制的香檳金柔和微光 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[2px] rounded-[30px] bg-gradient-to-r from-amber-300/[0.08] via-[#FDE68A]/[0.16] to-amber-300/[0.08] blur-[6px]"
        />

        {/* 1.5px 環繞流光邊框容器 */}
        <div className="relative w-full rounded-[28px] p-[1.5px] overflow-hidden bg-amber-200/[0.15] shadow-[0_18px_42px_rgba(0,0,0,0.96),0_0_24px_rgba(253,230,138,0.12)]">
          {/* 緩慢繞行外緣的香檳金流光（純 transform 旋轉，支援 reduced-motion） */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div
              className="w-[480px] h-[480px] shrink-0 animate-[spin_8s_linear_infinite] motion-reduce:animate-none"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 0deg, rgba(253,230,138,0.06) 40deg, rgba(253,230,138,0.68) 78deg, rgba(255,251,235,0.92) 90deg, rgba(245,158,11,0.45) 108deg, rgba(253,230,138,0.06) 145deg, transparent 185deg, rgba(253,230,138,0.05) 235deg, rgba(253,230,138,0.42) 270deg, rgba(253,230,138,0.05) 305deg, transparent 360deg)",
              }}
            />
          </div>

          {/* 100% 不透明暗黑曜石底座，完全隔絕後方星點與卡片 */}
          <div className="relative z-10 w-full rounded-[26.5px] bg-[#0a0f1c] shadow-[inset_0_1px_0_rgba(253,230,138,0.14),inset_0_-1px_0_rgba(0,0,0,0.85)] p-1.5 overflow-hidden">
            {/* 頂部中央香檳金細光暈線 */}
            <div
              className="pointer-events-none absolute inset-x-12 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#FDE68A]/55 to-transparent"
              aria-hidden="true"
            />

            <nav
              aria-label="行動版主導覽"
              className="grid items-center relative z-10"
              style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
            >
              {/* GPU 加速滑動選中態精密曜石金鍵帽 */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div
                  className={cn(
                    "relative h-full px-0.5 transition-[transform,opacity] duration-200 ease-out-expo",
                    activeIdx >= 0 ? "opacity-100" : "opacity-0"
                  )}
                  style={{
                    width: `calc(100% / ${count})`,
                    transform: `translateX(${Math.max(0, activeIdx) * 100}%)`,
                  }}
                >
                  <div className="relative w-full h-full rounded-[21px] bg-gradient-to-b from-amber-300/[0.22] via-amber-400/[0.09] to-[#080d18] border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.5),0_4px_14px_rgba(251,191,36,0.16)]">
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent shadow-[0_0_8px_rgba(253,230,138,0.9)]" />
                  </div>
                </div>
              </div>

              {visibleLinks.map((link, idx) => {
                const baseHref = link.href.split('?')[0];
                const isActive = idx === activeIdx;
                const Icon = link.icon;

                return (
                  <Link
                    key={link.id}
                    href={link.href}
                    prefetch={true}
                    onClick={() => {
                      if (baseHref && !pathname.startsWith(baseHref)) {
                        setPendingHref(link.href);
                      }
                    }}
                    id={`mobile-nav-${link.id}`}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      "relative z-10 flex flex-col items-center justify-center rounded-[21px] py-1.5 px-1 transition-[transform,color] duration-150 ease-out-expo active:scale-[0.9] group select-none min-h-[50px] touch-manipulation",
                      !isActive && "[@media(hover:hover)]:hover:text-slate-200"
                    )}
                  >
                    {/* 圖示 */}
                    <div className="relative z-10 flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6">
                      <Icon
                        className={cn(
                          "w-[19px] h-[19px] sm:w-[20px] sm:h-[20px] transition-[transform,color,filter] duration-200 ease-out-expo",
                          isActive
                            ? "text-[#FDE68A] -translate-y-[1px] scale-[1.06] drop-shadow-[0_0_8px_rgba(253,230,138,0.48)]"
                            : "text-slate-400 [@media(hover:hover)]:group-hover:text-slate-200"
                        )}
                      />
                    </div>

                    {/* 標籤文字 */}
                    <span
                      className={cn(
                        "relative z-10 text-[10.5px] tracking-[0.03em] transition-colors duration-150 text-center leading-none whitespace-nowrap mt-1",
                        isActive
                          ? "font-bold text-[#FDE68A]"
                          : "font-medium text-slate-400 [@media(hover:hover)]:group-hover:text-slate-200"
                      )}
                    >
                      {link.label}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
}
