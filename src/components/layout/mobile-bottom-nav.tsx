'use client';

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { 
  NavDrawIcon, 
  NavBetIcon, 
  NavLuckyBagIcon, 
  NavGroupBreakIcon, 
  NavCollectionIcon 
} from "@/components/icons";
import { Trophy, Calendar, Gift, User, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SystemConfig } from '@/types/system';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useToast } from '@/hooks/use-toast';

const PromoRedeemModal = dynamic(
  () => import('@/components/events/PromoRedeemModal').then((m) => m.PromoRedeemModal),
  { ssr: false }
);

interface MobileBottomNavProps {
  systemConfig?: SystemConfig | null;
}

interface MobileNavItem {
  id: string;
  href?: string;
  label: string;
  icon: any;
  activeColor: string;
  activeBg: string;
  dotColor: string;
  flag?: string;
  isAction?: boolean;
  action?: () => void;
  badge?: string;
}

export function MobileBottomNav({ systemConfig }: MobileBottomNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const { toast } = useToast();
  const { isFeatureEnabled } = useFeatureFlags(systemConfig);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // 路由切換完成後清除即時點擊高光狀態
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  // 掛載後於瀏覽器閒置時預先載入常用分頁一次，避免與首屏圖片/資料搶頻寬
  useEffect(() => {
    if (!isMounted) return;
    const conn = (navigator as any)?.connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }
    const routesToPrefetch = ['/draw', '/bet', '/exhibitions', '/collection', '/profile'];
    const doPrefetch = () => {
      routesToPrefetch.forEach((r) => {
        if (r !== window.location.pathname) {
          try {
            router.prefetch(r);
          } catch {
            // ignore
          }
        }
      });
    };
    const timer = window.setTimeout(() => {
      if (typeof (window as any).requestIdleCallback === 'function') {
        (window as any).requestIdleCallback(doPrefetch, { timeout: 2000 });
      } else {
        doPrefetch();
      }
    }, 2500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted]);
  
  if (!isMounted) {
    return null;
  }

  // 行動版所有可選區域導覽項目
  const allNavItems: MobileNavItem[] = [
    { 
      id: 'draw',
      href: '/draw', 
      label: '抽卡', 
      icon: NavDrawIcon, 
      activeColor: "text-[#FDE68A]", 
      activeBg: "bg-white/[0.08] border-amber-300/30 text-white",
      dotColor: "bg-[#FDE68A]",
      flag: 'isDrawEnabled'
    },
    { 
      id: 'wish-pack',
      href: '/wish-pack', 
      label: '許願包', 
      icon: Sparkles, 
      activeColor: "text-[#FDE68A]", 
      activeBg: "bg-white/[0.08] border-amber-300/30 text-white",
      dotColor: "bg-[#FDE68A]",
      flag: 'isWishPackEnabled'
    },
    { 
      id: 'bet',
      href: '/bet', 
      label: '拼卡', 
      icon: NavBetIcon, 
      activeColor: "text-[#FDE68A]", 
      activeBg: "bg-white/[0.08] border-amber-300/30 text-white",
      dotColor: "bg-[#FDE68A]",
      flag: 'isBettingEnabled'
    },
    { 
      id: 'calendar',
      href: '/exhibitions', 
      label: '卡展', 
      icon: Calendar, 
      activeColor: "text-white", 
      activeBg: "bg-white/[0.08] border-white/20 text-white",
      dotColor: "bg-slate-200",
      flag: 'isExhibitionsEnabled'
    },
    { 
      id: 'collection',
      href: '/collection', 
      label: '收藏庫', 
      icon: NavCollectionIcon, 
      activeColor: "text-[#FDE68A]", 
      activeBg: "bg-white/[0.08] border-amber-300/30 text-white",
      dotColor: "bg-[#FDE68A]" 
    },
    { 
      id: 'profile',
      href: '/profile', 
      label: '會員中心', 
      icon: User, 
      activeColor: "text-[#FDE68A]", 
      activeBg: "bg-white/[0.08] border-amber-300/30 text-white",
      dotColor: "bg-[#FDE68A]" 
    },
  ];

  // 根據管理員後台開放區域多寡動態過濾項目（利用本地快取保證重新整理時 0ms 響應，絕不閃爍）
  const visibleLinks = allNavItems.filter(link => {
    if (link.flag && !isFeatureEnabled(link.flag)) {
      return false;
    }
    return true;
  });

  const count = visibleLinks.length;
  // 當項目多於 6 個時，啟用水平平滑滾動，否則等寬均分排列
  const isScrollable = count >= 7;

  return (
    <>
      <div className="fixed bottom-2.5 sm:bottom-4 left-0 right-0 z-50 lg:hidden pointer-events-none px-2 sm:px-3 flex justify-center pb-[max(env(safe-area-inset-bottom),0px)]">
        {/* 懸浮導覽膠囊 - 暗黑曜石 × 香檳金 */}
        <div className={cn(
          "pointer-events-auto relative w-full rounded-full transition-[max-width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
          count <= 4 ? "max-w-[340px]" : count <= 5 ? "max-w-[400px]" : count === 6 ? "max-w-[450px]" : "max-w-[98vw]"
        )}>
          {/* 100% 不透明暗黑曜石底色 + 靜態香檳金細框（移除持續重繪動畫以提升手機順暢度） */}
          <div className="relative w-full rounded-full bg-[#0a0f1c] border border-amber-300/35 shadow-[0_12px_32px_rgba(0,0,0,0.75)] p-1 sm:p-1.5 overflow-hidden">
            {/* 頂部細微香檳金高光線 */}
            <div className="pointer-events-none absolute inset-x-10 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-200/45 to-transparent" />
            <nav
                className={cn(
                  "items-center relative z-10",
                  isScrollable 
                    ? "flex overflow-x-auto no-scrollbar scroll-smooth gap-0.5 px-0.5 justify-start snap-x"
                    : "grid justify-between gap-0.5"
                )}
                style={!isScrollable ? { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` } : undefined}
              >
                {visibleLinks.map((link) => {
                  const isAction = link.isAction;
                  const activePath = pendingHref || pathname;
                  const isActive = !isAction && (
                    (link.href === '/' && activePath === '/') || 
                    (link.href !== '/' && activePath.startsWith(link.href!))
                  );
                  const Icon = link.icon;

                  const innerContent = (
                    <>
                      {/* 圖示與角標 */}
                      <div className="relative z-10 flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 my-0.5">
                        <Icon className={cn(
                          "w-[18px] h-[18px] sm:w-[20px] sm:h-[20px] transition-[transform,color] duration-150", 
                          isActive 
                            ? "text-[#FDE68A] scale-105" 
                            : "text-slate-400 group-hover:text-slate-200"
                        )} />

                        {/* 角標 (例如領券的「送」) */}
                        {link.badge && (
                          <span className="absolute -top-1.5 -right-2 bg-pink-500 text-white font-black text-[8px] leading-none px-1 py-0.5 rounded-full shadow-[0_0_6px_rgba(236,72,153,0.8)] animate-pulse">
                            {link.badge}
                          </span>
                        )}
                      </div>

                      {/* 標籤文字：禁止折行，保證排版簡潔 */}
                      <span className={cn(
                        "relative z-10 text-[10px] tracking-tight transition-colors duration-150 text-center leading-none whitespace-nowrap mt-0.5",
                        isActive 
                          ? "font-black text-[#FDE68A]" 
                          : "font-medium text-slate-400 group-hover:text-slate-200"
                      )}>
                        {link.label}
                      </span>
                    </>
                  );

                  if (isAction) {
                    return (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => setIsPromoModalOpen(true)}
                        id={`mobile-nav-${link.id}`}
                        className={cn(
                          "relative flex flex-col items-center justify-center py-1 px-1 rounded-full transition-transform duration-150 active:scale-[0.95] group select-none min-h-[46px]",
                          isScrollable ? "flex-1 min-w-[48px] snap-center" : "",
                          "hover:bg-white/[0.04] text-slate-400 hover:text-amber-200"
                        )}
                      >
                        {innerContent}
                      </button>
                    );
                  }

                  return (
                    <Link
                      key={link.id}
                      href={link.href!}
                      prefetch={true}
                      onClick={() => {
                        if (link.href && !pathname.startsWith(link.href)) {
                          setPendingHref(link.href);
                        }
                      }}
                      id={`mobile-nav-${link.id}`}
                      className={cn(
                        "relative flex flex-col items-center justify-center py-1 px-1 rounded-full transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out active:scale-[0.94] group select-none min-h-[46px] touch-manipulation",
                        isScrollable ? "flex-1 min-w-[48px] snap-center" : "",
                        isActive
                          ? "bg-gradient-to-b from-amber-300/[0.16] to-amber-400/[0.05] border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.28),0_0_12px_rgba(253,230,138,0.12)]"
                          : "border border-transparent hover:bg-white/[0.04]"
                      )}
                    >
                      {innerContent}
                    </Link>
                  );
                })}
              </nav>
          </div>
        </div>
      </div>

      {/* 🎁 手機版底部導覽列點擊領券時才動態載入兌換彈窗 */}
      {isPromoModalOpen && (
        <PromoRedeemModal
          open={isPromoModalOpen}
          onOpenChange={setIsPromoModalOpen}
          onApplyReward={(targetEvent, freePlays) => {
            toast({
              title: '🎉 兌換成功！',
              description: `已成功兌換 ${freePlays} 次免費試玩機會！`,
            });
          }}
        />
      )}
    </>
  );
}
