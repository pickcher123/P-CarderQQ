'use client';

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavDrawIcon, NavCollectionIcon } from "@/components/icons";
import { Calendar, User, Sparkles } from "lucide-react";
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
  { id: 'wish-pack', href: '/wish-pack', label: '許願池', icon: Sparkles, flag: 'isWishPackEnabled' },
  { id: 'draw', href: '/draw?mode=god-pack', label: '一番賞', icon: NavDrawIcon, flag: 'isDrawEnabled' },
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

  return (
    <div className="fixed bottom-3 sm:bottom-4 left-0 right-0 z-50 lg:hidden pointer-events-none px-3 flex justify-center pb-[max(env(safe-area-inset-bottom),0px)]">
      {/* 旗艦級曜石浮空膠囊導覽列（原生 App 手感 × 香檳金頂部微光） */}
      <div
        className={cn(
          "pointer-events-auto relative w-full rounded-[28px] transition-[max-width] duration-200 ease-out-expo",
          count <= 4 ? "max-w-[348px]" : "max-w-[404px]"
        )}
      >
        <div className="relative w-full rounded-[28px] bg-[#080d19]/92 backdrop-blur-2xl border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_18px_42px_rgba(0,0,0,0.88)] px-1.5 py-1.5 overflow-hidden">
          {/* 頂部中央香檳金細光暈線 */}
          <div
            className="pointer-events-none absolute inset-x-12 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/65 to-transparent"
            aria-hidden="true"
          />

          <nav
            aria-label="行動版主導覽"
            className="grid items-center gap-0.5 relative z-10"
            style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
          >
            {visibleLinks.map((link) => {
              const baseHref = link.href.split('?')[0];
              const isActive =
                (baseHref === '/' && activePath === '/') ||
                (baseHref !== '/' && baseHref !== '' && activePath.startsWith(baseHref));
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
                    "relative flex flex-col items-center justify-center rounded-[22px] py-1.5 px-1 transition-[transform,background-color,color] duration-200 ease-out-expo active:scale-[0.92] group select-none min-h-[48px] touch-manipulation overflow-hidden",
                    isActive
                      ? "bg-gradient-to-b from-amber-300/[0.16] via-amber-400/[0.07] to-transparent"
                      : "[@media(hover:hover)]:hover:bg-white/[0.04]"
                  )}
                >
                  {/* 選中態頂部極細香檳光條（取代笨重內層框線） */}
                  {isActive && (
                    <span
                      className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent shadow-[0_0_8px_rgba(253,230,138,0.85)]"
                      aria-hidden="true"
                    />
                  )}

                  {/* 圖示 */}
                  <div className="relative z-10 flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6">
                    <Icon
                      className={cn(
                        "w-[19px] h-[19px] sm:w-[20px] sm:h-[20px] transition-[transform,color,filter] duration-200 ease-out-expo",
                        isActive
                          ? "text-[#FDE68A] scale-105 drop-shadow-[0_0_8px_rgba(253,230,138,0.45)]"
                          : "text-slate-400/90 [@media(hover:hover)]:group-hover:text-slate-200"
                      )}
                    />
                  </div>

                  {/* 標籤文字 */}
                  <span
                    className={cn(
                      "relative z-10 text-[10px] tracking-[0.02em] transition-colors duration-150 text-center leading-none whitespace-nowrap mt-1",
                      isActive
                        ? "font-black text-[#FDE68A]"
                        : "font-medium text-slate-400/90 [@media(hover:hover)]:group-hover:text-slate-200"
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
  );
}
