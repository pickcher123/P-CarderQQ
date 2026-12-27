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
    <div className="fixed bottom-2.5 sm:bottom-4 left-0 right-0 z-50 lg:hidden pointer-events-none px-2.5 sm:px-3 flex justify-center pb-[max(env(safe-area-inset-bottom),0px)]">
      {/* 懸浮導覽膠囊 - 暗黑曜石 × 香檳金 */}
      <div
        className={cn(
          "pointer-events-auto relative w-full rounded-full transition-[max-width] duration-200 ease-out-expo",
          count <= 4 ? "max-w-[340px]" : "max-w-[400px]"
        )}
      >
        <div className="relative w-full rounded-full bg-[#0a0f1c]/95 backdrop-blur-xl border border-amber-300/35 shadow-[0_14px_36px_rgba(0,0,0,0.82)] p-1 sm:p-1.5 overflow-hidden">
          {/* 頂部細微香檳金高光線 */}
          <div className="pointer-events-none absolute inset-x-10 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-200/50 to-transparent" />
          <nav
            aria-label="行動版主導覽"
            className="grid items-center justify-between gap-0.5 relative z-10"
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
                    "relative flex flex-col items-center justify-center py-1 px-1 rounded-full transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out-expo active:scale-[0.94] group select-none min-h-[46px] touch-manipulation",
                    isActive
                      ? "bg-gradient-to-b from-amber-300/[0.18] to-amber-400/[0.06] border border-amber-300/50 shadow-[inset_0_1px_0_rgba(255,251,235,0.32),0_0_14px_rgba(253,230,138,0.14)]"
                      : "border border-transparent [@media(hover:hover)]:hover:bg-white/[0.04]"
                  )}
                >
                  <div className="relative z-10 flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 my-0.5">
                    <Icon
                      className={cn(
                        "w-[18px] h-[18px] sm:w-[20px] sm:h-[20px] transition-[transform,color] duration-200 ease-out-expo",
                        isActive
                          ? "text-[#FDE68A] scale-105"
                          : "text-slate-400 [@media(hover:hover)]:group-hover:text-slate-200"
                      )}
                    />
                  </div>
                  <span
                    className={cn(
                      "relative z-10 text-[10px] tracking-tight transition-colors duration-150 text-center leading-none whitespace-nowrap mt-0.5",
                      isActive
                        ? "font-black text-[#FDE68A]"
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
  );
}
