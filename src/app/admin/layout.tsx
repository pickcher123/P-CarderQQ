'use client';
import { useUser, useDoc, useFirestore, useMemoFirebase, useAuth } from "@/firebase";
import { initiateGoogleSignIn } from "@/firebase/non-blocking-login";
import { signOut } from "firebase/auth";
import { doc } from "firebase/firestore";
import type { UserProfile } from "@/types/user-profile";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { LoadingSpinner } from "@/components/loading-spinner";
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { cn } from "@/lib/utils";
import {
  updateAdminAuditContext,
  recordAdminBackendLogin,
  clearAdminBackendLoginSessionFlag,
  setAdminAuditFirestore,
  logAdminApiCall,
} from "@/lib/admin-audit";
import {
  LayoutDashboard,
  CreditCard,
  ChevronLeft,
  ChevronsLeft,
  Package,
  Swords,
  Ticket,
  Truck,
  FileText,
  BarChartHorizontal,
  Newspaper,
  Menu,
  Users2,
  Gift,
  RefreshCw,
  UserCircle,
  Palette,
  Megaphone,
  Calendar,
  Search,
  ChevronRight,
  ChevronDown,
  ExternalLink,
  ShieldCheck,
  Disc3,
  Crown,
  Mail,
  Share2,
  ShieldAlert,
  Activity,
  X,
  Compass,
  Home,
  UploadCloud,
  LogIn,
  Wrench,
  Sparkles,
  Handshake,
  CornerDownLeft,
  UserSearch,
  Bot
} from 'lucide-react';
import type { SystemConfig } from '@/types/system';
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

import { isSuperAdminEmail, useIsAdmin } from "@/hooks/use-is-admin";

interface NavItem {
  href: string;
  label: string;
  icon: any;
  permission: string | null;
  desc: string;
}

interface NavSection {
  title: string;
  badge: string;
  items: NavItem[];
}

const sidebarNavItems: NavSection[] = [
  {
    title: '日常營運',
    badge: '日常',
    items: [
      { href: '/admin', label: '營運總覽', icon: LayoutDashboard, permission: null, desc: '今日即時數據與待辦處理' },
      { href: '/admin/shipping', label: '出貨管理', icon: Truck, permission: 'shipping', desc: '實體卡片寄送與物流單號' },
      { href: '/admin/deposits', label: '儲值管理', icon: CreditCard, permission: 'deposits', desc: '金流儲值審核與入帳紀錄' },
      { href: '/admin/users', label: '會員資訊', icon: UserCircle, permission: 'users', desc: '帳號查詢、權限與點數管理' },
      { href: '/admin/announcements', label: '站內信管理', icon: Megaphone, permission: 'announcements', desc: '玩家來信回覆與站內通知' },
      { href: '/admin/ai-support', label: 'AI 客服中心', icon: Bot, permission: 'ai-support', desc: 'LINE@ 與站內 AI 客服知識庫' },
    ],
  },
  {
    title: '卡片與卡池',
    badge: '商品',
    items: [
      { href: '/admin/cards/scanner', label: 'AI 上架建檔', icon: UploadCloud, permission: 'cards', desc: '掃描裁切、AI 判讀與快速入庫' },
      { href: '/admin/cards', label: '卡片總管', icon: CreditCard, permission: 'cards', desc: '卡牌資產庫與庫存管理' },
      { href: '/admin/card-pools', label: '一番賞卡池', icon: Package, permission: 'card-pools', desc: 'GodPack 一番賞卡池與配率設定' },
      { href: '/admin/wish-pack', label: '自選卡池', icon: Sparkles, permission: 'card-pools', desc: 'A 賞卡庫、共用池與機率參數' },
      { href: '/admin/lucky-bags', label: '滿團福袋', icon: Gift, permission: 'card-pools', desc: '10～20 格透明湊團與期望值設定' },
    ],
  },
  {
    title: '報表與財務',
    badge: '財務',
    items: [
      { href: '/admin/reports', label: '營業報表', icon: BarChartHorizontal, permission: 'reports', desc: '營收與毛利統計分析' },
      { href: '/admin/risk-control', label: '風險控管', icon: ShieldAlert, permission: 'reports', desc: 'RTP、毛利率與玩家盈虧監控' },
      { href: '/admin/orders', label: '交易紀錄', icon: FileText, permission: 'orders', desc: '點數消費流水與轉點明細' },
      { href: '/admin/agents', label: '業務專區', icon: Handshake, permission: 'agents', desc: '業務業績、寄售分潤與合約' },
    ],
  },
  {
    title: '行銷與活動',
    badge: '活動',
    items: [
      { href: '/admin/rewards', label: '會員回饋', icon: Gift, permission: 'rewards', desc: '等級權益、每日轉盤與優惠券' },
      { href: '/admin/daily-bingo', label: '每日 Bingo', icon: Disc3, permission: 'rewards', desc: '每日免費選號開獎與名額設定' },
      { href: '/admin/news', label: '消息管理', icon: Newspaper, permission: 'news', desc: '最新消息與專題文章' },
      { href: '/admin/card-exhibitions', label: '卡展行事曆', icon: Calendar, permission: 'card-exhibitions', desc: '線下卡展活動日程' },
      { href: '/admin/marketing-emails', label: '行銷郵件', icon: Mail, permission: 'marketing-emails', desc: '全體與指定會員郵件群發' },
    ],
  },
  {
    title: '系統與安全',
    badge: '系統',
    items: [
      { href: '/admin/alerts', label: '異常預警', icon: ShieldAlert, permission: 'alerts', desc: '庫存與金流異常即時監控' },
      { href: '/admin/login-logs', label: '登入紀錄', icon: LogIn, permission: 'login-logs', desc: '玩家登入時間、IP 與裝置' },
      { href: '/admin/blockchain', label: '區塊鏈存證', icon: ShieldCheck, permission: 'alerts', desc: 'Base 公鏈開獎雜湊存證' },
      { href: '/admin/activity-logs', label: '操作日誌', icon: FileText, permission: 'activity-logs', desc: '管理員後台操作軌跡' },
    ],
  },
];

interface AdminBadgeCounts {
  pendingShipping: number;
  unreadMessages: number;
  unresolvedAlerts: number;
}

const SIDEBAR_COLLAPSE_KEY = 'pcarder_admin_sidebar_collapsed_v1';
const SIDEBAR_GROUPS_KEY = 'pcarder_admin_sidebar_groups_v1';
const DEFAULT_OPEN_GROUPS: Record<string, boolean> = {
  日常營運: true,
  卡片與卡池: true,
  報表與財務: false,
  行銷與活動: false,
  系統與安全: false,
};

const EXTRA_QUICK_JUMP_ITEMS: Array<{ href: string; label: string; desc: string; category: string; permission: string | null }> = [
  { href: '/admin/conversions', label: '轉點紀錄', desc: '卡片回收與轉點流水明細', category: '數據與財務', permission: 'orders' },
  { href: '/admin/consignment', label: '寄售管理', desc: '寄售卡片審核與分潤對帳', category: '數據與財務', permission: 'agents' },
  { href: '/admin/daily-wheel', label: '每日轉盤設定', desc: '轉盤獎項機率與配額管理', category: '用戶與物流', permission: 'rewards' },
  { href: '/admin/coupons', label: '優惠券與活動碼', desc: '兌換碼建立與發放追蹤', category: '用戶與物流', permission: 'rewards' },
  { href: '/admin/cards/area/all', label: '全部卡片資產庫', desc: '檢視、搜尋與批次管理全站卡片', category: '遊戲與卡池', permission: 'cards' },
];

function SidebarNav({
  isCollapsed,
  permissions,
  isSuperAdmin,
  badges,
  onItemClick,
}: {
  isCollapsed: boolean;
  permissions?: string[];
  isSuperAdmin: boolean;
  badges?: AdminBadgeCounts;
  onItemClick?: () => void;
}) {
  const pathname = usePathname();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(DEFAULT_OPEN_GROUPS);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_GROUPS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setOpenGroups({ ...DEFAULT_OPEN_GROUPS, ...parsed });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleGroup = (title: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [title]: !prev[title] };
      try {
        localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const getBadgeForHref = (href: string): { count: number; tone: 'amber' | 'rose' } | null => {
    if (!badges) return null;
    if (href === '/admin/shipping' && badges.pendingShipping > 0) {
      return { count: badges.pendingShipping, tone: 'amber' };
    }
    if (href === '/admin/announcements' && badges.unreadMessages > 0) {
      return { count: badges.unreadMessages, tone: 'rose' };
    }
    if (href === '/admin/alerts' && badges.unresolvedAlerts > 0) {
      return { count: badges.unresolvedAlerts, tone: 'rose' };
    }
    return null;
  };

  const canView = (permission: string | null) => {
    if (isSuperAdmin || !permission) return true;
    if (permissions === undefined) return true;
    return permissions.includes(permission);
  };

  const allNavHrefs = useMemo(
    () => sidebarNavItems.flatMap((s) => s.items.map((i) => i.href)),
    []
  );

  const isHrefActive = (href: string) => {
    const hasMoreSpecificMatch = allNavHrefs.some(
      (otherHref) =>
        otherHref !== href &&
        otherHref.startsWith(href + '/') &&
        (pathname === otherHref || pathname.startsWith(otherHref + '/'))
    );
    return (
      pathname === href ||
      (href !== '/admin' && pathname.startsWith(href + '/') && !hasMoreSpecificMatch)
    );
  };

  return (
    <nav className="space-y-1.5 py-3">
      {sidebarNavItems.map((section) => {
        const visibleItems = section.items.filter((item) => canView(item.permission));
        if (visibleItems.length === 0) return null;

        const hasActiveChild = visibleItems.some((item) => isHrefActive(item.href));
        const sectionBadgeCount = visibleItems.reduce(
          (sum, item) => sum + (getBadgeForHref(item.href)?.count || 0),
          0
        );
        const hasRoseBadge = visibleItems.some((item) => getBadgeForHref(item.href)?.tone === 'rose');
        const isGroupExpanded = isCollapsed || hasActiveChild || Boolean(openGroups[section.title]);

        return (
          <div key={section.title} className="px-2.5">
            {!isCollapsed && (
              <button
                type="button"
                onClick={() => toggleGroup(section.title)}
                aria-expanded={isGroupExpanded}
                className="w-full flex items-center justify-between px-2.5 py-1.5 mb-0.5 rounded-lg text-[11px] font-bold tracking-wider text-slate-400 hover:text-slate-700 hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <span>{section.title}</span>
                  {!isGroupExpanded && sectionBadgeCount > 0 && (
                    <span
                      className={cn(
                        "inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-full text-[10px] font-black tabular-nums",
                        hasRoseBadge
                          ? "bg-rose-100 text-rose-700"
                          : "bg-amber-100 text-amber-800"
                      )}
                    >
                      {sectionBadgeCount > 99 ? '99+' : sectionBadgeCount}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 text-slate-400 transition-transform duration-150",
                    !isGroupExpanded && "-rotate-90"
                  )}
                />
              </button>
            )}

            {isGroupExpanded && (
              <div className={cn("space-y-0.5", !isCollapsed && "pb-1.5")}>
                {visibleItems.map((item) => {
                  const isActive = isHrefActive(item.href);
                  const IconComponent = item.icon;
                  const badge = getBadgeForHref(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onItemClick}
                      title={
                        isCollapsed
                          ? `${item.label}${badge ? ` (${badge.count})` : ''} — ${item.desc}`
                          : item.desc
                      }
                      className={cn(
                        "group relative flex items-center rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors duration-150",
                        isActive
                          ? "bg-slate-900 text-white shadow-xs"
                          : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-950",
                        isCollapsed && "justify-center px-2 py-2.5"
                      )}
                    >
                      <IconComponent
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isActive ? "text-amber-400" : "text-slate-400 group-hover:text-slate-700"
                        )}
                      />

                      {!isCollapsed && (
                        <div className="ml-2.5 min-w-0 flex-1 flex items-center justify-between gap-2">
                          <span className="truncate">{item.label}</span>
                          {badge ? (
                            <span
                              className={cn(
                                "inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black tabular-nums shrink-0",
                                badge.tone === 'rose'
                                  ? isActive
                                    ? "bg-rose-500 text-white"
                                    : "bg-rose-100 text-rose-700"
                                  : isActive
                                  ? "bg-amber-400 text-slate-950"
                                  : "bg-amber-100 text-amber-800"
                              )}
                            >
                              {badge.count > 99 ? '99+' : badge.count}
                            </span>
                          ) : isActive ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                          ) : null}
                        </div>
                      )}
                      {isCollapsed && badge && (
                        <span
                          className={cn(
                            "absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white",
                            badge.tone === 'rose' ? "bg-rose-500" : "bg-amber-500"
                          )}
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function MobileHeader({
  permissions,
  isSuperAdmin,
  isMaintenanceActive,
  badges,
  onOpenQuickSearch,
}: {
  permissions?: string[];
  isSuperAdmin: boolean;
  isMaintenanceActive?: boolean;
  badges?: AdminBadgeCounts;
  onOpenQuickSearch?: () => void;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const totalAttention = (badges?.pendingShipping || 0) + (badges?.unreadMessages || 0) + (badges?.unresolvedAlerts || 0);
  const currentPage = sidebarNavItems
    .flatMap(s => s.items)
    .filter(item => item.href === pathname || (item.href !== '/admin' && pathname.startsWith(item.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur px-4 md:hidden">
      <div className="flex items-center gap-3">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="relative h-9 w-9 rounded-lg hover:bg-slate-100">
              <Menu className="h-5 w-5 text-slate-800" />
              {totalAttention > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
              )}
              <span className="sr-only">切換選單</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="flex flex-col p-0 w-[280px] bg-white border-r-slate-200">
            <div className="h-14 border-b border-slate-200 px-5 flex items-center justify-between bg-slate-900 text-white">
              <Link href="/admin" className="flex items-center gap-2.5 font-bold tracking-tight text-white" onClick={() => setOpen(false)}>
                <div className="h-7 w-7 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4 w-4"/>
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black tracking-wide">P+CARDER</span>
                  <span className="text-[10px] text-slate-400 font-medium tracking-wider">後台管理中心</span>
                </div>
              </Link>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              <SidebarNav isCollapsed={false} permissions={permissions} isSuperAdmin={isSuperAdmin} badges={badges} onItemClick={() => setOpen(false)} />
            </div>
            <div className="border-t border-slate-200 p-3 bg-slate-50">
              <Link 
                href="/" 
                className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 transition-colors text-slate-700"
              >
                <div className="flex items-center gap-2">
                  <Home className="h-4 w-4 text-slate-500" />
                  <span>返回前台首頁</span>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400"/>
              </Link>
            </div>
          </SheetContent>
        </Sheet>
        
        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-slate-400 font-medium">後台</span>
          <span className="text-slate-300">/</span>
          <h1 className="font-bold text-slate-900 truncate max-w-[140px]">{currentPage?.label || '控制台'}</h1>
        </div>
      </div>
      
      <div className="flex items-center gap-1.5">
        {onOpenQuickSearch && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onOpenQuickSearch}
            className="h-8 w-8 rounded-lg text-slate-600 hover:bg-slate-100"
            title="快速搜尋模組或會員"
          >
            <Search className="h-4 w-4" />
          </Button>
        )}
        {isMaintenanceActive && (
          <span className="text-[10px] font-black text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-ping" />
            維護中
          </span>
        )}
        <Link 
          href="/" 
          className="text-xs font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg transition-colors border border-slate-200/80 shadow-2xs"
        >
          <Home className="h-3.5 w-3.5 text-slate-600" />
          <span>前台</span>
        </Link>
      </div>
    </header>
  );
}

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const pathname = usePathname();
  const router = useRouter();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [badges, setBadges] = useState<AdminBadgeCounts>({
    pendingShipping: 0,
    unreadMessages: 0,
    unresolvedAlerts: 0,
  });
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickSelectedIdx, setQuickSelectedIdx] = useState(0);
  const quickInputRef = useRef<HTMLInputElement | null>(null);

  // 記住側邊欄收合狀態
  useEffect(() => {
    try {
      if (localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1') {
        setIsCollapsed(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // 全局快捷鍵 Ctrl+K / ⌘K 開啟指令搜尋列
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsQuickSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (isQuickSearchOpen) {
      setQuickQuery('');
      setQuickSelectedIdx(0);
      setTimeout(() => quickInputRef.current?.focus(), 20);
    }
  }, [isQuickSearchOpen]);

  const userProfileRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, "users", user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: isProfileLoading } = useDoc<UserProfile>(userProfileRef);

  const systemConfigRef = useMemoFirebase(() => firestore ? doc(firestore, 'systemConfig', 'main') : null, [firestore]);
  const { data: systemConfig } = useDoc<SystemConfig>(systemConfigRef);
  const isMaintenanceActive = Boolean(systemConfig?.maintenance?.enabled);

  const auth = useAuth();
  const [isSigningIn, setIsSigningIn] = useState(false);

  const isSuperAdmin = useMemo(() => {
    return isSuperAdminEmail(user?.email);
  }, [user]);

  const handleAdminGoogleLogin = async () => {
    if (!auth) return;
    setIsSigningIn(true);
    clearAdminBackendLoginSessionFlag();
    try {
      await initiateGoogleSignIn(auth);
    } catch (error) {
      console.error('Admin Google sign-in failed:', error);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleAdminSwitchAccount = async () => {
    if (!auth) return;
    setIsSigningIn(true);
    clearAdminBackendLoginSessionFlag();
    try {
      await signOut(auth);
      await initiateGoogleSignIn(auth);
    } catch (error) {
      console.error('Admin switch account failed:', error);
    } finally {
      setIsSigningIn(false);
    }
  };

  const currentNav = useMemo(() => {
    const matches = sidebarNavItems.flatMap(s => s.items).filter(item =>
      item.href === pathname || (item.href !== '/admin' && pathname.startsWith(item.href + '/'))
    );
    return matches.sort((a, b) => b.href.length - a.href.length)[0];
  }, [pathname]);

  const currentCategory = useMemo(() => {
    if (!currentNav) return undefined;
    return sidebarNavItems.find(s => s.items.some(i => i.href === currentNav.href));
  }, [currentNav]);

  const { isAdmin: isHookAdmin, isLoading: isHookAdminLoading } = useIsAdmin();

  // 額外監聽 admins/{user.uid}
  const adminDocRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, "admins", user.uid);
  }, [firestore, user]);
  const { data: adminDoc } = useDoc<any>(adminDocRef);

  // 額外監聽以 email 為鍵名之 admins/{email}
  const cleanEmail = user?.email?.toLowerCase().trim();
  const adminEmailDocRef = useMemoFirebase(() => {
    if (!firestore || !cleanEmail) return null;
    return doc(firestore, "admins", cleanEmail);
  }, [firestore, cleanEmail]);
  const { data: adminEmailDoc } = useDoc<any>(adminEmailDocRef);

  // 統合計算 effectivePermissions：三路完整判定
  const effectivePermissions: string[] | undefined = useMemo(() => {
    if (isSuperAdmin) return undefined; // 超級管理員完全無任何模組限制
    if (userProfile?.permissions !== undefined && Array.isArray(userProfile.permissions)) {
      return userProfile.permissions;
    }
    if (adminDoc?.permissions !== undefined && Array.isArray(adminDoc.permissions)) {
      return adminDoc.permissions;
    }
    if (adminEmailDoc?.permissions !== undefined && Array.isArray(adminEmailDoc.permissions)) {
      return adminEmailDoc.permissions;
    }
    return undefined; // 若皆未特別設定限制，則預設全模組通行
  }, [isSuperAdmin, userProfile?.permissions, adminDoc?.permissions, adminEmailDoc?.permissions]);

  const isUserAdmin = Boolean(
    isSuperAdmin || 
    isHookAdmin ||
    userProfile?.role?.toLowerCase() === 'admin' || 
    userProfile?.role?.toLowerCase() === 'superadmin' ||
    userProfile?.isAdmin === true ||
    adminDoc?.isAdmin === true ||
    adminEmailDoc?.isAdmin === true
  );

  // 極省讀數：透過 Admin SDK count API 拉取側邊欄待辦紅點（出貨／站內信／異常），90 秒更新一次
  useEffect(() => {
    if (!user || !isUserAdmin) return;
    let cancelled = false;

    const loadBadges = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/dashboard-stats?scope=badges', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => null);
        if (!cancelled && json?.success && json.badges) {
          setBadges({
            pendingShipping: Number(json.badges.pendingShipping || 0),
            unreadMessages: Number(json.badges.unreadMessages || 0),
            unresolvedAlerts: Number(json.badges.unresolvedAlerts || 0),
          });
        }
      } catch {
        // ignore network hiccups
      }
    };

    loadBadges();
    const interval = setInterval(loadBadges, 90_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user, isUserAdmin, pathname]);

  // 全局快捷搜尋項目清單（依據管理員權限動態過濾）
  const quickJumpOptions = useMemo(() => {
    const canView = (permission: string | null) => {
      if (isSuperAdmin || !permission) return true;
      if (effectivePermissions === undefined) return true;
      return effectivePermissions.includes(permission);
    };

    const base = sidebarNavItems.flatMap((sec) =>
      sec.items
        .filter((it) => canView(it.permission))
        .map((it) => ({
          href: it.href,
          label: it.label,
          desc: it.desc,
          category: sec.title,
          isMemberSearch: false,
        }))
    );

    const extras = EXTRA_QUICK_JUMP_ITEMS
      .filter((it) => canView(it.permission))
      .map((it) => ({
        href: it.href,
        label: it.label,
        desc: it.desc,
        category: it.category,
        isMemberSearch: false,
      }));

    const all = [...base, ...extras];
    const q = quickQuery.trim().toLowerCase();
    if (!q) return all;

    const matched = all.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.desc.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.href.toLowerCase().includes(q)
    );

    if (canView('users')) {
      return [
        {
          href: `/admin/users?search=${encodeURIComponent(quickQuery.trim())}`,
          label: `搜尋會員：「${quickQuery.trim()}」`,
          desc: '前往會員資訊並自動篩選姓名、會員編號、Email 或 UID',
          category: '快速查會員',
          isMemberSearch: true,
        },
        ...matched,
      ];
    }
    return matched;
  }, [isSuperAdmin, effectivePermissions, quickQuery]);

  const handleQuickJumpSelect = useCallback(
    (href: string) => {
      setIsQuickSearchOpen(false);
      router.push(href);
    },
    [router]
  );

  // 同步管理員操作稽核上下文 + 自動記錄管理員進入後台與後端 API 操作
  useEffect(() => {
    if (!user || !isUserAdmin || !firestore) {
      setAdminAuditFirestore(null);
      return;
    }

    setAdminAuditFirestore(firestore);

    const displayName =
      userProfile?.username ||
      adminDoc?.username ||
      user.displayName ||
      (user.email ? user.email.split('@')[0] : '管理員');

    updateAdminAuditContext({
      uid: user.uid,
      email: user.email || '',
      name: displayName,
      isSuperAdmin,
      routePath: pathname || '/admin',
    });

    // 自動記錄管理員進入後台（同步寫入操作日誌與登入紀錄，若新管理員權限文件尚在背景同步則自動重試）
    let cancelled = false;
    let retryTimer1: ReturnType<typeof setTimeout> | null = null;
    let retryTimer2: ReturnType<typeof setTimeout> | null = null;

    const triggerBackendLoginRecord = async () => {
      const ok = await recordAdminBackendLogin(firestore, {
        uid: user.uid,
        email: user.email || '',
        name: displayName,
        photoURL: user.photoURL || null,
        isSuperAdmin,
        routePath: pathname || '/admin',
      });
      if (!ok && !cancelled) {
        retryTimer1 = setTimeout(async () => {
          if (cancelled) return;
          const ok2 = await recordAdminBackendLogin(firestore, {
            uid: user.uid,
            email: user.email || '',
            name: displayName,
            photoURL: user.photoURL || null,
            isSuperAdmin,
            routePath: pathname || '/admin',
          });
          if (!ok2 && !cancelled) {
            retryTimer2 = setTimeout(() => {
              if (!cancelled) {
                void recordAdminBackendLogin(firestore, {
                  uid: user.uid,
                  email: user.email || '',
                  name: displayName,
                  photoURL: user.photoURL || null,
                  isSuperAdmin,
                  routePath: pathname || '/admin',
                });
              }
            }, 3000);
          }
        }, 1800);
      }
    };

    void triggerBackendLoginRecord();

    return () => {
      cancelled = true;
      if (retryTimer1) clearTimeout(retryTimer1);
      if (retryTimer2) clearTimeout(retryTimer2);
    };
  }, [user, isUserAdmin, isSuperAdmin, userProfile?.username, adminDoc?.username, pathname, firestore]);

  // 攔截管理員呼叫 /api/admin/* 的變更型操作 (POST / PUT / PATCH / DELETE)
  // 相容預覽環境或擴充套件將 window.fetch 設為唯讀 getter 的情況，避免拋出 TypeError
  useEffect(() => {
    if (!user || !isUserAdmin || !firestore || typeof window === 'undefined') return;

    const rawFetch = window.fetch;
    if (typeof rawFetch !== 'function') return;

    const boundOriginalFetch = rawFetch.bind(window);
    const wrappedFetch: typeof window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      let finalInit = init;
      try {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
        if (urlStr.includes('/api/admin/') || urlStr.includes('/api/cron/')) {
          const headers = new Headers(init?.headers || {});
          if (!headers.has('Authorization')) {
            const token = await user.getIdToken();
            if (token) {
              headers.set('Authorization', `Bearer ${token}`);
              finalInit = { ...init, headers };
            }
          }
        }
      } catch {
        // ignore token attach error
      }
      const response = await boundOriginalFetch(input, finalInit);
      logAdminApiCall(input, finalInit, response, firestore);
      return response;
    };

    try {
      Object.assign(wrappedFetch, rawFetch);
    } catch {
      // ignore non-writable static properties on fetch
    }

    const ownDescriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
    let installedViaDefineProperty = false;
    let installedViaAssignment = false;

    try {
      if (!ownDescriptor) {
        const proto = Object.getPrototypeOf(window);
        const protoDescriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'fetch') : undefined;
        if (!protoDescriptor || protoDescriptor.writable || protoDescriptor.set) {
          window.fetch = wrappedFetch;
          installedViaAssignment = true;
        } else if (protoDescriptor.configurable !== false) {
          Object.defineProperty(window, 'fetch', {
            configurable: true,
            enumerable: true,
            writable: true,
            value: wrappedFetch,
          });
          installedViaDefineProperty = true;
        }
      } else if (ownDescriptor.writable || typeof ownDescriptor.set === 'function') {
        window.fetch = wrappedFetch;
        installedViaAssignment = true;
      } else if (ownDescriptor.configurable) {
        Object.defineProperty(window, 'fetch', {
          configurable: true,
          enumerable: ownDescriptor.enumerable ?? true,
          get: () => wrappedFetch,
        });
        installedViaDefineProperty = true;
      }
    } catch {
      // 若瀏覽器或預覽沙盒鎖定 window.fetch，由各頁面 adminFetch 接手記錄，不影響後台運作
    }

    return () => {
      try {
        if (installedViaDefineProperty) {
          if (ownDescriptor) {
            Object.defineProperty(window, 'fetch', ownDescriptor);
          } else {
            Reflect.deleteProperty(window, 'fetch');
          }
        } else if (installedViaAssignment) {
          window.fetch = rawFetch;
        }
      } catch {
        // ignore cleanup errors on locked window properties
      }
    };
  }, [user, isUserAdmin, firestore]);

  // 超級管理員無需等待載入即可通行；一般使用者等待 profile 與 hook 驗證完畢（若已確認管理員身分則直接放行）
  if (isUserLoading || (!isSuperAdmin && !isUserAdmin && (isProfileLoading || isHookAdminLoading))) {
    return (
      <div className="flex h-screen items-center justify-center bg-white">
        <LoadingSpinner />
      </div>
    );
  }

  if (!user || !isUserAdmin) {
    return (
      <div className="flex h-screen flex-col items-center justify-center text-center bg-slate-900/50 backdrop-blur-sm p-4">
        <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-200 text-slate-900 flex flex-col items-center animate-in fade-in zoom-in-95 duration-200">
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/80 mb-4 text-amber-600 shadow-sm">
            <ShieldAlert className="h-10 w-10" />
          </div>
          
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">管理員身分驗證</h1>
          
          <p className="text-slate-500 mt-2 text-xs sm:text-sm leading-relaxed max-w-xs">
            {user 
              ? `目前登入的帳號（${user.email || '未設定信箱'}）尚未具備管理員權限。請切換為指定之管理員信箱。` 
              : '您尚未登入管理員帳號，請點擊下方按鈕以 Google 快速登入管理員後台。'}
          </p>

          <div className="w-full space-y-2.5 mt-6">
            {!user ? (
              <Button 
                onClick={handleAdminGoogleLogin}
                disabled={isSigningIn}
                className="w-full h-11 rounded-xl bg-slate-900 text-white hover:bg-slate-800 font-bold text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
              >
                <LogIn className="h-4 w-4 text-amber-400" />
                <span>{isSigningIn ? '正在驗證 Google 登入...' : '以 Google 登入管理員帳號'}</span>
              </Button>
            ) : (
              <div className="space-y-2 w-full">
                <Button 
                  onClick={handleAdminSwitchAccount}
                  disabled={isSigningIn}
                  className="w-full h-11 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                >
                  <RefreshCw className={cn("h-4 w-4", isSigningIn && "animate-spin")} />
                  <span>{isSigningIn ? '切換中...' : '切換為其他 Google 管理員帳號'}</span>
                </Button>
                <Button 
                  variant="outline"
                  onClick={() => auth && signOut(auth)}
                  className="w-full h-9 rounded-xl border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer"
                >
                  登出目前帳號
                </Button>
              </div>
            )}

            <Button asChild variant="ghost" className="w-full h-9 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100">
              <Link href="/">
                <Home className="mr-1.5 h-3.5 w-3.5" />
                返回前台首頁
              </Link>
            </Button>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 w-full text-center">
            <p className="text-[10px] text-slate-400">
              如需管理員權限，請聯繫系統最高主管協助開通。
            </p>
          </div>
        </div>
      </div>
    );
  }

  const EXTRA_ROUTE_PERMISSIONS: Array<{ prefix: string; permission: string }> = [
    { prefix: '/admin/consignment', permission: 'agents' },
    { prefix: '/admin/conversions', permission: 'orders' },
    { prefix: '/admin/daily-wheel', permission: 'rewards' },
    { prefix: '/admin/daily-bingo', permission: 'rewards' },
    { prefix: '/admin/coupons', permission: 'rewards' },
    { prefix: '/admin/betting', permission: 'card-pools' },
    { prefix: '/admin/lucky-bags', permission: 'card-pools' },
    { prefix: '/admin/group-break', permission: 'card-pools' },
    { prefix: '/admin/materials', permission: 'alerts' },
  ];

  const allPermissionMatchers = [
    ...sidebarNavItems
      .flatMap(s => s.items)
      .filter(i => i.href !== '/admin' && i.permission)
      .map(i => ({ prefix: i.href, permission: i.permission! })),
    ...EXTRA_ROUTE_PERMISSIONS,
  ].sort((a, b) => b.prefix.length - a.prefix.length);

  const pagePermission = allPermissionMatchers.find(
    m => pathname === m.prefix || pathname.startsWith(m.prefix + '/')
  )?.permission;

  const isDenied = Boolean(
    pagePermission && 
    !isSuperAdmin && 
    effectivePermissions !== undefined && 
    !effectivePermissions.includes(pagePermission)
  );

  if (isDenied) {
    return (
      <div className="flex h-screen flex-col items-center justify-center text-center bg-white p-6">
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 mb-4 shadow-sm">
          <ShieldAlert className="h-10 w-10" />
        </div>
        <h1 className="text-xl font-black text-slate-900">模組授權不足</h1>
        <p className="text-slate-500 mt-2 text-xs max-w-sm leading-relaxed">
          您的管理員帳號尚未被授權存取此特定模組。請聯繫最高主管為您開通相應模組權限。
        </p>
        <Button asChild variant="outline" className="mt-6 rounded-xl text-xs font-bold border-slate-200">
          <Link href="/admin">返回管理儀表板</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="light flex min-h-screen bg-[#f8fafc] text-slate-900 antialiased font-sans">
      {/* Desktop Sidebar */}
      <aside className={cn(
        "relative hidden h-screen border-r border-slate-200/85 bg-white transition-all duration-200 md:flex flex-col select-none shrink-0",
        isCollapsed ? "w-[70px]" : "w-[236px]"
      )}>
        {/* Unified Clean Brand Header */}
        <div className="flex h-14 items-center justify-between border-b border-slate-100 px-3.5 shrink-0">
          <Link href="/admin" className={cn("flex items-center gap-2.5 font-bold tracking-tight transition-all", isCollapsed && "justify-center w-full")}>
            <div className="h-8 w-8 rounded-xl bg-[#0a0f1c] text-[#FDE68A] border border-amber-300/35 flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="h-4 w-4"/>
            </div>
            {!isCollapsed && (
              <div className="flex flex-col leading-tight">
                <span className="text-[13px] font-black tracking-wide text-slate-900">P+CARDER</span>
                <span className="text-[10px] text-slate-400 font-semibold">後台管理中心</span>
              </div>
            )}
          </Link>
        </div>

        {/* Navigation List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <SidebarNav 
            isCollapsed={isCollapsed} 
            permissions={effectivePermissions} 
            isSuperAdmin={isSuperAdmin}
            badges={badges}
          />
        </div>

        {/* Admin Identity Footer */}
        <div className="mt-auto border-t border-slate-100 p-2.5 shrink-0">
          {!isCollapsed ? (
            <div className="px-2 py-1.5 flex items-center gap-2.5 rounded-xl bg-slate-50/90 border border-slate-200/70">
              <div className="h-7 w-7 rounded-full bg-[#0a0f1c] text-[#FDE68A] text-xs font-black flex items-center justify-center shrink-0">
                {user.email?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-bold text-slate-900 truncate">{userProfile?.username || user?.displayName || '管理員'}</p>
                  <span className={cn(
                    "text-[9.5px] font-bold px-1.5 py-0.2 rounded shrink-0",
                    isSuperAdmin ? "bg-amber-100 text-amber-800" : "bg-slate-200/70 text-slate-600"
                  )}>
                    {isSuperAdmin ? '主管' : '管理員'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 truncate">{user.email}</p>
              </div>
            </div>
          ) : (
            <div
              title={`${userProfile?.username || user?.displayName || '管理員'} (${user.email || ''})`}
              className="mx-auto h-8 w-8 rounded-full bg-[#0a0f1c] text-[#FDE68A] text-xs font-black flex items-center justify-center"
            >
              {user.email?.charAt(0).toUpperCase() || 'A'}
            </div>
          )}
        </div>

        {/* Collapse Handle */}
        <button 
          onClick={toggleSidebarCollapsed} 
          title={isCollapsed ? "展開側邊欄" : "收合側邊欄"}
          className="absolute -right-3 top-16 h-6 w-6 rounded-full bg-white text-slate-500 flex items-center justify-center shadow-xs border border-slate-200 hover:text-slate-900 hover:bg-slate-50 transition-colors z-30 cursor-pointer"
        >
          <ChevronsLeft className={cn("h-3 w-3 transition-transform", isCollapsed && "rotate-180")}/>
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 h-screen overflow-hidden">
        <MobileHeader 
          permissions={effectivePermissions} 
          isSuperAdmin={isSuperAdmin}
          isMaintenanceActive={isMaintenanceActive}
          badges={badges}
          onOpenQuickSearch={() => setIsQuickSearchOpen(true)}
        />
        
        {/* Desktop Header */}
        <header className="hidden md:flex h-14 items-center justify-between gap-4 px-6 border-b border-slate-200/85 bg-white shrink-0">
          <div className="flex items-center gap-2 text-[13px] text-slate-500 font-medium min-w-0">
            <Link href="/admin" className="hover:text-slate-900 transition-colors shrink-0">後台</Link>
            {currentCategory && (
              <>
                <span className="text-slate-300">/</span>
                <span className="shrink-0">{currentCategory.title}</span>
              </>
            )}
            {currentNav && currentNav.href !== '/admin' && (
              <>
                <span className="text-slate-300">/</span>
                <span className="font-bold text-slate-900 truncate">{currentNav.label}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            {/* 單一統一快搜入口 */}
            <button
              type="button"
              onClick={() => setIsQuickSearchOpen(true)}
              className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              title="快速跳轉頁面或搜尋會員 (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <span className="text-xs font-medium hidden lg:inline">快搜功能／查會員...</span>
              <kbd className="inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400">
                Ctrl K
              </kbd>
            </button>

            {isMaintenanceActive && (
              <Link 
                href="/admin"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-200/70 transition-colors"
                title="目前全站處於維護模式，外部訪客已被全面阻斷"
              >
                <Wrench className="h-3.5 w-3.5 text-amber-700" />
                <span>維護中</span>
              </Link>
            )}

            {/* 僅保留單一「返回前台」出口 */}
            <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
              <Link 
                href="/" 
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 font-semibold text-xs transition-colors"
                title="返回前台首頁"
              >
                <Home className="h-3.5 w-3.5 text-slate-600" />
                <span>返回前台</span>
              </Link>
              <Link 
                href="/" 
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                title="在新分頁另開前台"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </header>

        {/* Scrollable Content Body */}
        <main className="flex-1 overflow-y-auto custom-scrollbar bg-[#f8fafc]">
          <div className="p-4 md:p-6 max-w-7xl mx-auto w-full">
            {children}
          </div>
        </main>
      </div>

      {/* 全局快速指令面板 (Ctrl+K / ⌘K) */}
      {isQuickSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 backdrop-blur-[2px] pt-[12vh] px-4"
          onClick={() => setIsQuickSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100">
              <Search className="h-4 w-4 text-slate-400 shrink-0" />
              <input
                ref={quickInputRef}
                type="text"
                value={quickQuery}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setQuickSelectedIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setQuickSelectedIdx((prev) =>
                      quickJumpOptions.length > 0 ? (prev + 1) % quickJumpOptions.length : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setQuickSelectedIdx((prev) =>
                      quickJumpOptions.length > 0
                        ? (prev - 1 + quickJumpOptions.length) % quickJumpOptions.length
                        : 0
                    );
                  } else if (e.key === 'Enter' && quickJumpOptions[quickSelectedIdx]) {
                    e.preventDefault();
                    handleQuickJumpSelect(quickJumpOptions[quickSelectedIdx].href);
                  }
                }}
                placeholder="輸入功能名稱（如：出貨、寄售、轉點）或會員名稱／編號..."
                className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none font-medium"
              />
              <button
                type="button"
                onClick={() => setIsQuickSearchOpen(false)}
                className="text-[11px] font-mono text-slate-400 hover:text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="max-h-[340px] overflow-y-auto p-2 space-y-0.5 custom-scrollbar">
              {quickJumpOptions.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 font-medium">
                  找不到符合的功能模組
                </div>
              ) : (
                quickJumpOptions.map((item, idx) => {
                  const isSelected = idx === quickSelectedIdx;
                  return (
                    <button
                      key={`${item.href}-${idx}`}
                      type="button"
                      onMouseEnter={() => setQuickSelectedIdx(idx)}
                      onClick={() => handleQuickJumpSelect(item.href)}
                      className={cn(
                        "w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors cursor-pointer",
                        isSelected ? "bg-slate-900 text-white" : "hover:bg-slate-50 text-slate-800"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={cn(
                            "h-7 w-7 rounded-lg flex items-center justify-center shrink-0",
                            item.isMemberSearch
                              ? isSelected
                                ? "bg-amber-400 text-slate-950"
                                : "bg-amber-100 text-amber-700"
                              : isSelected
                                ? "bg-white/15 text-amber-300"
                                : "bg-slate-100 text-slate-500"
                          )}
                        >
                          {item.isMemberSearch ? (
                            <UserSearch className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold truncate">{item.label}</span>
                            <span
                              className={cn(
                                "text-[10px] px-1.5 py-0.2 rounded font-semibold shrink-0",
                                isSelected ? "bg-white/15 text-slate-200" : "bg-slate-100 text-slate-500"
                              )}
                            >
                              {item.category}
                            </span>
                          </div>
                          <p
                            className={cn(
                              "text-[11px] truncate mt-0.5",
                              isSelected ? "text-slate-300" : "text-slate-400"
                            )}
                          >
                            {item.desc}
                          </p>
                        </div>
                      </div>
                      {isSelected && <CornerDownLeft className="h-3.5 w-3.5 text-amber-300 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-medium">
              <span>↑↓ 切換項目 · Enter 立即前往</span>
              <span>支援直接輸入會員編號 PC-xxxx 查帳號</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
