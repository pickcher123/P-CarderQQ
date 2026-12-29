'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { User, LogIn, LogOut, Loader2, Package, Library, Plus, ChevronDown, Crown, Info, Wallet, Award, Calendar, HelpCircle, Sparkles } from 'lucide-react';
import { Logo, PPlusIcon, DiamondIcon, AdminConsoleIcon, CheckInTicketIcon } from '@/components/icons';
import { useUser, useAuth, useFirestore } from '@/firebase';
import { signOut } from 'firebase/auth';
import { useRouter, usePathname } from 'next/navigation';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import React, { useState, useEffect } from 'react';
import { useUserProfile } from '@/components/providers/user-profile-provider';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import type { SystemConfig } from '@/types/system';
import { userLevels } from '@/components/member-level-crown';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';

const PurchasePointsDialog = dynamic(
  () => import('@/components/purchase-points-dialog').then((m) => m.PurchasePointsDialog),
  { ssr: false }
);
const PromoRedeemModal = dynamic(
  () => import('@/components/events/PromoRedeemModal').then((m) => m.PromoRedeemModal),
  { ssr: false }
);
const BonusDoubleTicker = dynamic(
  () => import('@/components/events/bonus-double-banner').then((m) => m.BonusDoubleTicker),
  { ssr: false }
);
import { syncLocalPromoClaimsToFirestore } from '@/lib/promo-draw-service';
import { useToast } from '@/hooks/use-toast';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { RefinedPoints } from '@/components/ui/refined-points';
import { SafeImage } from '@/components/safe-image';
import { DEFAULT_DAILY_BINGO_CONFIG, resolveDailyBingoSchedule } from '@/lib/daily-bingo';
import { resolveMemberCashbackRate } from '@/lib/member-cashback';
import { extractMemberCode } from '@/lib/member-number';
import { isSuperAdminEmail, useIsAdmin } from '@/hooks/use-is-admin';

const navLinks = [
  { href: '/wish-pack', label: '自選卡池', icon: Sparkles, color: "text-[#FDE68A]", flag: 'isWishPackEnabled' },
  { href: '/draw?mode=god-pack', label: '一番賞池', icon: Package, color: "text-[#FDE68A]", flag: 'isDrawEnabled' },
  { href: '/exhibitions', label: '卡展日曆', icon: Calendar, color: "text-slate-100", flag: 'isExhibitionsEnabled' },
  { href: '/collection', label: '我的卡庫', icon: Library, color: "text-[#FDE68A]" },
];

export function Header({ systemConfig }: { systemConfig: SystemConfig | null }) {
  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const { isFeatureEnabled } = useFeatureFlags(systemConfig);

  // 路由切換完成後清除即時點擊高光狀態
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const handleLogout = async () => {
    if (auth) {
      await signOut(auth);
      router.push('/');
    }
  };

  const { userProfile, isProfileLoading } = useUserProfile();

  // 閒置時統一預載核心導覽頁面一次（含網路省流檢查，避免手機與桌機重複預載）
  useEffect(() => {
    const conn = (navigator as any)?.connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }
    const enabledRoutes = [
      ...navLinks
        .filter((link) => !link.flag || isFeatureEnabled(link.flag))
        .map((link) => link.href),
      '/profile',
    ];

    const prefetchRoutes = () => {
      enabledRoutes.forEach((href) => {
        if (href.split('?')[0] !== window.location.pathname) {
          try {
            router.prefetch(href);
          } catch {
            // ignore
          }
        }
      });
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleId = (window as any).requestIdleCallback(prefetchRoutes, { timeout: 2000 });
      return () => (window as any).cancelIdleCallback(idleId);
    }
    const timer = setTimeout(prefetchRoutes, 1200);
    return () => clearTimeout(timer);
  }, [router, isFeatureEnabled]);

  // 用戶登入時自動同步本地儲存之領券福利至 Firestore
  useEffect(() => {
    if (user && firestore) {
      syncLocalPromoClaimsToFirestore(firestore, user.uid).catch((e) => {
        console.warn('Auto sync promo claims in header warning:', e);
      });
    }
  }, [user, firestore]);
  
  const currentLevel = userProfile?.userLevel || '新手收藏家';
  const levelInfo = userLevels.find(l => l.level === currentLevel) || userLevels[0];
  const LevelIcon = levelInfo.icon || Award;
  const isHighTier = Boolean(levelInfo && (levelInfo.threshold ?? 0) >= 100000);
  const { isAdmin: isHookAdmin, isSuperAdmin } = useIsAdmin();
  const isUserAdmin = Boolean(user && (
    isHookAdmin ||
    isSuperAdmin ||
    isSuperAdminEmail(user.email) ||
    userProfile?.role?.toLowerCase() === 'admin' ||
    userProfile?.role?.toLowerCase() === 'superadmin' ||
    userProfile?.isAdmin === true
  ));
  const activeBingoRoundStr = resolveDailyBingoSchedule(DEFAULT_DAILY_BINGO_CONFIG).roundDateStr;
  const hasPickedBingoToday = Boolean(
    user && (userProfile as any)?.lastDailyBingoDate === activeBingoRoundStr
  );
  const showWheelReminder = !isProfileLoading && !hasPickedBingoToday;

  return (
    <header className="sticky top-0 z-40 w-full overflow-x-clip border-b border-white/[0.08] bg-[#070b14]/94 backdrop-blur-md pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      {/* 頂部柔光氛圍 */}
      <div className="absolute top-0 left-10 sm:left-1/4 w-48 sm:w-80 h-10 bg-white/[0.04] blur-2xl pointer-events-none -z-10" />
      <div className="absolute top-0 right-10 sm:right-1/4 w-36 sm:w-64 h-10 bg-amber-400/10 blur-2xl pointer-events-none -z-10" />
      {/* 底部細微香檳金光線 */}
      <div className="absolute bottom-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-amber-300/40 to-transparent pointer-events-none" />

      <div className="container flex h-14 sm:h-16 items-center justify-between px-2.5 sm:px-6 md:px-8 gap-1.5 sm:gap-3 min-w-0">
        {/* 左區：品牌 Logo ＋ 靠左主導覽 */}
        <div className="flex items-center min-w-0 shrink gap-3 xl:gap-5">
          <Logo className="shrink-0" />

          <nav
            aria-label="主導覽"
            className="hidden lg:flex items-center gap-0.5 xl:gap-1 rounded-full bg-white/[0.025] border border-white/[0.06] p-1 text-xs xl:text-sm font-medium"
          >
            {navLinks
              .filter((link) => !link.flag || isFeatureEnabled(link.flag))
              .map((link) => {
                const Icon = link.icon;
                const activePath = (pendingHref || pathname).split('?')[0];
                const basePath = link.href.split('?')[0];
                const isActive = activePath.startsWith(basePath);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    prefetch={true}
                    onMouseEnter={() => router.prefetch(link.href)}
                    onClick={() => {
                      if (!pathname.startsWith(basePath)) {
                        setPendingHref(link.href);
                      }
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      "relative flex items-center gap-1.5 transition-[color,background-color,transform] duration-150 ease-out-expo active:scale-[0.97] whitespace-nowrap py-1.5 px-3 xl:px-3.5 rounded-full",
                      isActive
                        ? "text-[#FDE68A] font-semibold"
                        : "text-slate-300/80 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/[0.04]"
                    )}
                  >
                    {isActive && (
                      <span
                        className="absolute inset-0 rounded-full bg-gradient-to-b from-amber-300/[0.16] to-amber-400/[0.06] border border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,251,235,0.25),0_2px_10px_rgba(251,191,36,0.12)] -z-10"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={cn(
                        "h-3.5 w-3.5 transition-colors duration-150",
                        isActive ? link.color : "text-slate-400"
                      )}
                    />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
          </nav>
        </div>

        {/* 右區：輕量快捷入口 ＋ 鑽石膠囊 ＋ VIP 頭像 */}
        <div className="flex items-center justify-end gap-1 sm:gap-2 shrink-0 ml-auto">
            {/* 電腦版會員中心（無重框輕量膠囊，減少框框排排站） */}
            {user && (
              <Link
                href="/profile"
                prefetch={true}
                onMouseEnter={() => router.prefetch('/profile')}
                onClick={() => {
                  if (!pathname.startsWith('/profile')) {
                    setPendingHref('/profile');
                  }
                }}
                aria-current={(pendingHref || pathname).startsWith('/profile') ? 'page' : undefined}
                className={cn(
                  "hidden lg:flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3 rounded-full transition-[background-color,color,transform] duration-150 ease-out-expo active:scale-[0.97] shrink-0 whitespace-nowrap",
                  (pendingHref || pathname).startsWith('/profile')
                    ? "bg-amber-400/[0.14] text-[#FDE68A] font-semibold"
                    : "text-slate-300 [@media(hover:hover)]:hover:bg-white/[0.06] [@media(hover:hover)]:hover:text-[#FDE68A]"
                )}
              >
                <User className="h-3.5 w-3.5 text-[#FDE68A]/90 shrink-0" />
                <span className="text-xs font-medium tracking-wide">會員中心</span>
              </Link>
            )}

            {/* 每日抽獎按鈕（平常無框輕量；未領今日免費抽時亮起香檳微框與提示點） */}
            <div className="relative shrink-0">
              <button
                type="button"
                id="header-free-ticket-btn"
                onClick={() => setIsPromoModalOpen(true)}
                className={cn(
                  "relative flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-full transition-[background-color,border-color,color,transform] duration-150 ease-out-expo active:scale-[0.97] group cursor-pointer shrink-0",
                  showWheelReminder
                    ? "bg-amber-400/[0.1] [@media(hover:hover)]:hover:bg-amber-400/[0.18] border border-amber-300/45 text-[#FDE68A]"
                    : "border border-white/[0.08] sm:border-transparent bg-white/[0.04] sm:bg-transparent [@media(hover:hover)]:hover:bg-white/[0.06] text-slate-300 [@media(hover:hover)]:hover:text-white"
                )}
                title="每日抽獎"
              >
                <div className="relative flex items-center justify-center">
                  <CheckInTicketIcon className="h-4 w-4 text-amber-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:-rotate-6 transition-transform duration-150 ease-out-expo" />
                  {showWheelReminder && (
                    <span className="absolute -top-1 -right-1 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400 ring-1 ring-[#070b14]" />
                    </span>
                  )}
                </div>
                <span className="text-xs font-medium tracking-wide hidden sm:inline">
                  {showWheelReminder ? '今日免費抽' : '每日抽獎'}
                </span>
              </button>
            </div>

            {user && (
              <span className="hidden lg:block h-4 w-px bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />
            )}

            {/* 點數區塊 (曜石香檳膠囊 ＋ 內嵌微金儲值圓鈕) */}
            {user && (
              <div className="flex items-center min-w-0">
                <div className="flex items-center h-8 sm:h-9 bg-[#0a0f1c]/95 rounded-full border border-white/[0.12] [@media(hover:hover)]:hover:border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_16px_rgba(0,0,0,0.45)] backdrop-blur-xl p-0.5 pl-1 sm:pl-1.5 gap-0.5 group/capsule transition-[border-color,box-shadow] duration-150 ease-out-expo">
                  <Popover>
                    <PopoverTrigger asChild>
                      <button 
                        id="header-points-trigger"
                        className="flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 h-full rounded-full [@media(hover:hover)]:hover:bg-white/[0.06] active:scale-[0.97] transition-[background-color,transform] duration-150 group outline-none cursor-pointer"
                      >
                        <div className="relative flex items-center justify-center shrink-0">
                          <DiamondIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-110 transition-transform duration-150" />
                        </div>
                        {isProfileLoading ? (
                          <span className="font-numbers text-xs text-slate-400 animate-pulse leading-none">...</span>
                        ) : (
                          <div className="flex items-center justify-center leading-none">
                            <RefinedPoints
                              value={userProfile?.points ?? 0}
                              currency="diamond"
                              size="sm"
                              animate
                              variant="luxury"
                            />
                          </div>
                        )}
                        <ChevronDown className="hidden sm:block h-3 w-3 text-slate-400 group-hover:text-[#FDE68A] transition-colors duration-200 ml-0.5 shrink-0" />
                      </button>
                    </PopoverTrigger>
                    
                    <PopoverContent className="w-80 p-4 bg-[#0a0f1c]/95 backdrop-blur-2xl border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)]" align="end" sideOffset={10} collisionPadding={16}>
                      <div className="space-y-4">
                        <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                          <div className="flex items-center gap-1.5">
                            <Wallet className="w-3.5 h-3.5 text-[#FDE68A]" />
                            <p className="text-[11px] text-slate-200 font-bold tracking-wider">資產概覽</p>
                          </div>
                          <Badge variant="outline" className="text-[9px] font-black border-amber-300/40 text-[#FDE68A] px-1.5 h-4.5 bg-amber-400/10">
                            {userProfile?.userLevel || '新手收藏家'}
                          </Badge>
                        </div>

                        {/* 鑽石餘額 */}
                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.1] flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.12] flex items-center justify-center">
                              <DiamondIcon className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-white block">鑽石餘額</span>
                              <span className="text-[10px] text-slate-400 font-medium">卡池抽卡專用代幣</span>
                            </div>
                          </div>
                          <RefinedPoints
                            value={userProfile?.points ?? 0}
                            currency="diamond"
                            size="lg"
                            animate
                            variant="luxury"
                          />
                        </div>

                        {/* 紅利 P+ 點 */}
                        <div className="p-3 rounded-xl bg-white/[0.03] border border-amber-300/25 flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-300/30 flex items-center justify-center">
                              <PPlusIcon className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-[#FDE68A] block">紅利 P+ 點</span>
                              <span className="text-[10px] text-amber-200/85 font-semibold tabular-nums">
                                目前等級消費回饋 {resolveMemberCashbackRate(userProfile?.userLevel, systemConfig)}%
                              </span>
                            </div>
                          </div>
                          <RefinedPoints 
                            value={userProfile?.bonusPoints ?? 0}
                            currency="pplus"
                            size="lg"
                            animate
                            variant="luxury"
                          />
                        </div>

                        {/* 加值按鈕（延遲掛載 PurchasePointsDialog，未點擊 0 JS 下載） */}
                        <Button 
                          id="popover-recharge-btn"
                          variant="luxury"
                          onClick={() => setIsPurchaseModalOpen(true)}
                          className="w-full h-9 text-xs"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1 text-[#120d02] stroke-[3]" /> 前往儲值 / 加值
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>

                  {/* 快捷加值按鈕 (+)：內嵌微金圓點，0 鑽未領首儲禮時顯示「首儲送券」 */}
                  <div className="h-full flex items-center">
                    <button 
                      type="button"
                      id="header-add-points-btn"
                      title="立即儲值"
                      onClick={() => setIsPurchaseModalOpen(true)}
                      className={cn(
                        "flex items-center justify-center gap-1 rounded-full bg-amber-300/18 [@media(hover:hover)]:hover:bg-gradient-to-r [@media(hover:hover)]:hover:from-[#FFF3C4] [@media(hover:hover)]:hover:via-[#FDE68A] [@media(hover:hover)]:hover:to-amber-400 text-[#FDE68A] [@media(hover:hover)]:hover:text-[#120d02] active:scale-[0.94] transition-[background-color,color,transform] duration-150 group outline-none cursor-pointer",
                        Number(userProfile?.points ?? 0) === 0 && !(userProfile as any)?.claimedFirstDepositBonus
                          ? "h-6 sm:h-7 px-2"
                          : "h-6 w-6 sm:h-7 sm:w-7"
                      )}
                    >
                      {Number(userProfile?.points ?? 0) === 0 && !(userProfile as any)?.claimedFirstDepositBonus && (
                        <span className="hidden sm:inline text-[10px] font-black tracking-wide whitespace-nowrap">
                          首儲送券
                        </span>
                      )}
                      <Plus className="h-3.5 w-3.5 stroke-[2.6]" />
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* 頭像區塊 (立體尊爵版) */}
          <div className="flex items-center">
              {isUserLoading ? (
                <div className="h-8 w-8 flex items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              ) : user ? (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                    <button 
                      id="header-avatar-trigger"
                      className="relative flex items-center justify-center [@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 active:scale-[0.97] transition-transform duration-150 ease-out-expo outline-none group ml-0.5 sm:ml-1 cursor-pointer"
                    >
                      <div className="relative flex items-center justify-center transition-all duration-150 group-hover:brightness-110">
                        {/* 頭像／等級徽章主體 */}
                        {userProfile?.photoURL ? (
                          <>
                            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden relative bg-transparent">
                              <SafeImage 
                                src={userProfile.photoURL} 
                                alt={userProfile?.username || user?.displayName || 'User'} 
                                fill
                                sizes="40px"
                                className="object-cover" 
                              />
                            </div>
                            {/* 自訂頭像時保留右下角等級微型皇冠角標 */}
                            <div className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center w-3.5 h-3.5 rounded-full bg-transparent">
                              <Crown className={cn(
                                "w-2.5 h-2.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]",
                                isHighTier ? "text-amber-400 fill-amber-400/40" : "text-slate-300"
                              )} />
                            </div>
                          </>
                        ) : (
                          <LevelIcon className={cn(
                            "w-9 h-9 sm:w-10 sm:h-10 drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]",
                            levelInfo.animate
                          )} />
                        )}
                      </div>
                    </button>
                    </DropdownMenuTrigger>

                    <DropdownMenuContent className="min-w-[240px] p-2 bg-[#090d19]/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.85)]" align="end" sideOffset={8}>
                      {/* 用戶資訊 Header */}
                      <DropdownMenuLabel className="font-normal p-2.5 pb-2">
                          {(() => {
                            const memberCode = extractMemberCode(userProfile);
                            return (
                              <div className="flex items-center gap-3">
                                <div className="flex flex-col items-center gap-1 shrink-0">
                                  {userProfile?.photoURL ? (
                                    <div className="w-11 h-11 rounded-full shrink-0 relative overflow-hidden">
                                      <SafeImage 
                                        src={userProfile.photoURL} 
                                        alt={userProfile?.username || user?.displayName || 'User'} 
                                        fill
                                        sizes="44px"
                                        className="rounded-full object-cover" 
                                      />
                                    </div>
                                  ) : (
                                    <LevelIcon className={cn("w-11 h-11 shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]", levelInfo.color)} />
                                  )}
                                  <Badge variant="outline" className={cn("text-[9px] font-black uppercase tracking-tighter px-1.5 h-4 border leading-none", levelInfo.border, levelInfo.color)}>
                                    {userProfile?.userLevel || '新手收藏家'}
                                  </Badge>
                                </div>
                                <div className="flex flex-col min-w-0 justify-center">
                                  <p className="text-sm font-black text-white truncate">{userProfile?.username || user.displayName || '球卡玩家'}</p>
                                  {memberCode && (
                                    <span className="mt-1 inline-flex items-center self-start rounded-full border border-amber-300/35 bg-amber-400/10 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#FDE68A] tabular-nums">
                                      {memberCode}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                      </DropdownMenuLabel>

                      <DropdownMenuSeparator className="bg-white/10" />

                      {/* 個人功能選單（精簡保留：管理員後台、常見問題與關於我們） */}
                      <div className="p-1 space-y-1">
                          {isUserAdmin && (
                              <DropdownMenuItem asChild className="rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-100 hover:text-amber-200 font-medium border border-white/[0.08] cursor-pointer py-2">
                                  <Link href="/admin" className="flex items-center justify-between w-full">
                                      <div className="flex items-center">
                                          <AdminConsoleIcon className="mr-2 h-4 w-4 text-amber-400/90" />
                                          <span>後台管理中心</span>
                                      </div>
                                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 font-mono font-semibold tracking-wider border border-amber-400/25">ADMIN</span>
                                  </Link>
                              </DropdownMenuItem>
                          )}
                          <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-slate-200 hover:text-white focus:bg-white/10">
                              <Link href="/guide" className="font-semibold text-xs flex items-center py-2 px-1 text-slate-100 hover:text-[#FDE68A] transition-colors">
                                <HelpCircle className="mr-2.5 h-4 w-4 text-amber-300" />
                                <span>常見問題</span>
                              </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild className="rounded-xl cursor-pointer text-slate-200 hover:text-white focus:bg-white/10">
                              <Link href="/about" className="font-semibold text-xs flex items-center py-2 px-1 text-slate-300 hover:text-white transition-colors">
                                <Info className="mr-2.5 h-4 w-4 text-slate-400" />
                                <span>關於我們</span>
                              </Link>
                          </DropdownMenuItem>
                      </div>

                      <DropdownMenuSeparator className="bg-white/10" />

                      <div className="p-1">
                          <DropdownMenuItem onClick={handleLogout} className="rounded-xl text-rose-400 focus:bg-rose-500/10 focus:text-rose-300 font-bold cursor-pointer text-xs">
                              <LogOut className="mr-2.5 h-4 w-4" />
                              登出帳戶
                          </DropdownMenuItem>
                      </div>
                    </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button
                  size="sm"
                  variant="luxury"
                  onClick={() => {
                    const currentPath =
                      typeof window !== 'undefined'
                        ? `${window.location.pathname}${window.location.search}`
                        : pathname || '/';
                    if (currentPath && currentPath !== '/' && !currentPath.startsWith('/login')) {
                      router.push(`/login?redirect=${encodeURIComponent(currentPath)}`);
                    } else {
                      router.push('/login');
                    }
                  }}
                  className="h-8 sm:h-9 px-3 sm:px-4 rounded-xl"
                >
                  <LogIn className="mr-1.5 h-4 w-4" />
                  登入
                </Button>
              )}
          </div>
        </div>
      </div>

      {/* 🔥 全站頂部紅利加倍即時跑馬燈（僅在後台開啟活動時按需動態載入） */}
      {systemConfig?.bonusEvent?.isActive === true && (
        <BonusDoubleTicker onOpenDetail={() => setIsPromoModalOpen(true)} />
      )}

      {/* 💎 儲值彈窗（按需掛載，未點擊時 0 JS 下載） */}
      {isPurchaseModalOpen && (
        <PurchasePointsDialog
          open={isPurchaseModalOpen}
          onOpenChange={setIsPurchaseModalOpen}
        />
      )}

      {/* 🎁 全站開幕領券中心 / 兌換碼彈窗（按需掛載，未開啟時 0 JS 與 0 Firestore 讀取） */}
      {isPromoModalOpen && (
        <PromoRedeemModal
          open={isPromoModalOpen}
          onOpenChange={setIsPromoModalOpen}
          onApplyReward={(_targetEvent, freePlays) => {
            toast({
              title: '🎉 兌換成功！',
              description: `已成功兌換 ${freePlays} 次免費試玩機會！`,
            });
          }}
        />
      )}
    </header>
  );
}
