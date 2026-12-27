'use client';
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { 
  Users, 
  Truck, 
  Ticket, 
  Archive, 
  Package, 
  Swords, 
  ShieldCheck, 
  Plus, 
  BarChartHorizontal, 
  Megaphone, 
  Trash2, 
  AlertTriangle, 
  FileText, 
  Loader2, 
  RefreshCw, 
  ArrowUpRight, 
  Share2, 
  Sparkles, 
  ExternalLink, 
  Activity, 
  Info, 
  Disc3,
  CheckCircle,
  CheckCircle2,
  Clock,
  Layers,
  ShoppingBag,
  Palette,
  Home,
  Wrench,
  ShieldAlert,
  Lock,
  Calendar,
  Handshake,
  Gem,
  Mail,
  Flame,
  UserPlus
} from 'lucide-react';
import { useRequest, useFirestore, useMemoFirebase, useDoc, useUser } from "@/firebase";
import { collection, doc, updateDoc, query, where, getDocs, writeBatch, setDoc } from "@/lib/audited-firestore";
import { getCountFromServer } from "firebase/firestore";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect, useMemo } from "react";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { SystemConfig } from "@/types/system";
import { APP_VERSION, DEFAULT_VERSION_CONFIG, formatAppVersion, getAppVersionFromSystem } from "@/lib/version";
import type { AppVersionConfig } from "@/types/system";
import { cn } from "@/lib/utils";
import Link from 'next/link';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface GenericDoc { id: string; [key: string]: any; }

import { isSuperAdminEmail } from "@/hooks/use-is-admin";
const WIPE_CONFIRM_PHRASE = 'CONFIRM-WIPE';

const QUICK_ACTIONS = [
  { 
    label: '新增卡片資產', 
    desc: '單張或批量上傳卡牌', 
    href: '/admin/cards/area/all', 
    icon: Plus, 
    accent: 'border-blue-200 text-blue-600 bg-blue-50/50 hover:bg-blue-50' 
  },
  { 
    label: '出貨訂單審核', 
    desc: '檢視待發貨與物流單', 
    href: '/admin/shipping', 
    icon: Truck, 
    accent: 'border-amber-200 text-amber-600 bg-amber-50/50 hover:bg-amber-50' 
  },
  { 
    label: '雙向站內信箱', 
    desc: '查看玩家回報與派發通知', 
    href: '/admin/announcements', 
    icon: Megaphone, 
    accent: 'border-purple-200 text-purple-600 bg-purple-50/50 hover:bg-purple-50' 
  },
  { 
    label: '營業報表分析', 
    desc: '營收流水與毛利統計', 
    href: '/admin/reports', 
    icon: BarChartHorizontal, 
    accent: 'border-emerald-200 text-emerald-600 bg-emerald-50/50 hover:bg-emerald-50' 
  },
];

const CORE_MODULES = [
  {
    category: '遊戲與卡池',
    items: [
      { label: '上傳卡片', desc: '卡片上傳與正反面裁切', href: '/admin/cards/scanner', icon: Plus },
      { label: '卡片總管', desc: '全站卡牌資產管理', href: '/admin/cards', icon: Archive },
      { label: '抽卡管理', desc: '轉蛋卡池機率配置', href: '/admin/card-pools', icon: Package },
      { label: '許願卡包', desc: 'Wish Pack A 賞與共用池管理', href: '/admin/wish-pack', icon: Sparkles },
    ]
  },
  {
    category: '數據與財務',
    items: [
      { label: '風險控管', desc: '全站 RTP、毛利率與玩家盈虧排行', href: '/admin/risk-control', icon: ShieldAlert },
      { label: '業務專區', desc: '業務業績、寄售分潤與電子合約', href: '/admin/agents', icon: Handshake },
      { label: '交易流水', desc: '點數消費與轉點紀錄', href: '/admin/orders', icon: FileText },
      { label: '儲值審核', desc: '金流儲值審核管理', href: '/admin/deposits', icon: Archive },
    ]
  },
  {
    category: '行銷與運營',
    items: [
      { label: '卡展行事曆', desc: '線下卡展活動日程與區域', href: '/admin/card-exhibitions', icon: Calendar },
      { label: '消息管理', desc: '最新消息與版本公告', href: '/admin/news', icon: FileText },
      { label: '站內信管理', desc: '雙向站內信與會員來信', href: '/admin/announcements', icon: Megaphone },
      { label: '出貨管理', desc: '實體卡片寄送與物流追蹤', href: '/admin/shipping', icon: Truck },
    ]
  }
];

function BetaWipeDialog() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const [password, setPassword] = useState('');
  const [isWiping, setIsWiping] = useState(false);
  const [wipeProgress, setWipeProgress] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  // 僅限唯一最高管理員帳號可見與執行
  if (!isSuperAdminEmail(user?.email)) return null;

  const commitDeletesInChunks = async (refs: any[]) => {
    if (!firestore || refs.length === 0) return;
    const CHUNK_SIZE = 400; // 嚴格低於 Firestore 單一 writeBatch 500 筆上限
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(firestore);
      refs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  };

  const handleWipe = async () => {
    if (!firestore) return;
    if (password.trim().toUpperCase() !== WIPE_CONFIRM_PHRASE) {
      toast({ variant: 'destructive', title: '確認碼不正確', description: `請輸入 ${WIPE_CONFIRM_PHRASE} 以確認清除測試數據。` });
      return;
    }

    setIsWiping(true);
    setWipeProgress('準備清除全站測試資料...');
    try {
      const collectionsToClear: Array<{ name: string; label: string }> = [
        { name: 'transactions', label: '交易流水' },
        { name: 'shippingOrders', label: '出貨訂單' },
        { name: 'drawnCardLogs', label: '抽卡開獎與公平驗證紀錄' },
        { name: 'group_break_orders', label: '團拆訂單' },
        { name: 'referralLogs', label: '推薦邀請紀錄' },
        { name: 'referralPhoneClaims', label: '推薦手機綁定紀錄' },
        { name: 'eventTicketDispatches', label: '活動券發放紀錄' },
        { name: 'userPredictions', label: '賽事預測下注紀錄' },
        { name: 'wishes', label: '許願池紀錄' },
      ];

      let deletedDocCount = 0;
      for (const { name, label } of collectionsToClear) {
        setWipeProgress(`正在清除：${label} (${name})...`);
        const snap = await getDocs(collection(firestore, name));
        if (!snap.empty) {
          await commitDeletesInChunks(snap.docs.map(d => d.ref));
          deletedDocCount += snap.size;
        }
      }

      // 透過後端 Admin SDK 清除許願卡包抽卡紀錄、紅利帳本、每日轉盤中獎輪播與測試鎖卡狀態
      try {
        setWipeProgress('正在清除：許願卡包與每日轉盤測試紀錄...');
        const token = await user?.getIdToken();
        if (token) {
          const res = await fetch('/api/admin/wish-pack', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ target: 'clear_test_data' }),
          });
          const json = await res.json().catch(() => null);
          if (json?.success && typeof json.deletedCount === 'number') {
            deletedDocCount += json.deletedCount;
          }
        }
      } catch (e) {
        console.warn('WishPack test data cleanup warning:', e);
      }

      // announcements 僅清除「中獎榮譽榜跑馬燈」(含 timestamp 且無 title)，完整保留站內公告
      setWipeProgress('正在清除：中獎榮譽榜跑馬燈...');
      const annSnap = await getDocs(collection(firestore, 'announcements'));
      const hallOfFameRefs = annSnap.docs
        .filter(d => {
          const data = d.data() as any;
          return Boolean(data?.timestamp) && !data?.title;
        })
        .map(d => d.ref);
      await commitDeletesInChunks(hallOfFameRefs);
      deletedDocCount += hallOfFameRefs.length;

      const usersSnap = await getDocs(collection(firestore, 'users'));
      const totalUsers = usersSnap.docs.length;
      for (let idx = 0; idx < totalUsers; idx++) {
        const userDoc = usersSnap.docs[idx];
        setWipeProgress(`正在重置會員資產與子集合 (${idx + 1}/${totalUsers})...`);

        const subCollections = ['userCards', 'wonPrizes', 'missionProgress', 'poolStats', 'newsPreferences', 'transactions'];
        const subRefs: any[] = [];
        for (const sub of subCollections) {
          const subSnap = await getDocs(collection(firestore, 'users', userDoc.id, sub));
          subSnap.docs.forEach(sd => subRefs.push(sd.ref));
        }
        await commitDeletesInChunks(subRefs);
        deletedDocCount += subRefs.length;

        const userBatch = writeBatch(firestore);
        userBatch.update(userDoc.ref, {
          points: 0,
          bonusPoints: 0,
          totalSpent: 0,
          totalBonusEarned: 0,
          freeDrawTickets: 0,
          eventPoolTickets: {},
          inviteCount: 0,
          referralCount: 0,
          invitedBy: null,
          referredBy: null,
          achievementPoints: 0,
          claimedAchievements: [],
          claimedWelcomeTicket: false,
          claimedCommunityTicket: false,
          claimedPromoCodes: [],
          lastCheckInDate: null,
          checkInStreak: 0,
          lastDailyWheelDate: null,
          lastDailyWheelPrize: null,
          dailyWheelSpins: 0,
          wishEnergy: 0,
          wishEnergyExpiresAt: null,
          wishSavedCardIds: [],
          wishReservedCardId: null,
          wishReservedUntil: null,
          wishReserveCooldowns: {},
          wishLockFreeDate: null,
          wishLockFreeUsedToday: 0,
          userLevel: '新手收藏家',
          hasChangedUsername: false,
        });
        await userBatch.commit();
      }

      toast({
        title: '全站測試數據清除完成',
        description: `已清除 ${deletedDocCount.toLocaleString()} 筆測試紀錄並重置 ${totalUsers} 位會員資產（卡片主檔、卡池、公告與行事曆已完整保留）。`,
      });
      setIsOpen(false);
      setPassword('');
    } catch (error: any) {
      console.error('BetaWipe failed:', error);
      toast({
        variant: 'destructive',
        title: '清除失敗',
        description: error?.message ? `錯誤原因：${error.message}` : '請檢查網路連線與最高管理員權限後重試。',
      });
    } finally {
      setIsWiping(false);
      setWipeProgress('');
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="text-rose-600 border-rose-200 hover:bg-rose-50 text-xs font-semibold rounded-lg h-9">
          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> 清除全站測試數據
        </Button>
      </DialogTrigger>
      <DialogContent className="light bg-white text-slate-900 border-slate-200 shadow-xl rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-rose-600 font-bold text-lg">
            <AlertTriangle className="h-5 w-5" /> 危險操作確認
          </DialogTitle>
          <DialogDescription className="text-slate-600 text-xs pt-1.5 leading-relaxed">
            此操作將永久清空交易流水、出貨單、抽卡開獎紀錄、團拆／推薦／活動券／預測紀錄，並重置所有會員點數、收藏庫、轉盤兌換卡、簽到與成就狀態。（卡片主檔、卡池、最新消息、站內公告與卡展行事曆將自動保留）
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Label className="text-xs font-semibold text-slate-700">請輸入確認字串 <span className="font-mono text-rose-600">{WIPE_CONFIRM_PHRASE}</span></Label>
          <Input
            type="text"
            placeholder={`輸入 ${WIPE_CONFIRM_PHRASE} 以確認清除...`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isWiping}
            className="bg-slate-50 border-slate-200 rounded-lg text-xs font-mono"
          />
          {isWiping && wipeProgress && (
            <div className="flex items-center gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span className="truncate">{wipeProgress}</span>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={() => setIsOpen(false)} className="rounded-lg text-xs font-medium">
            取消
          </Button>
          <Button
            variant="destructive"
            onClick={handleWipe}
            disabled={isWiping || !password}
            className="rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700"
          >
            {isWiping ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Trash2 className="h-3.5 w-3.5 mr-1.5" />}
            確認永久重置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminDashboardPage() {
  const firestore = useFirestore();
  const { user: currentUser } = useUser();
  const { toast } = useToast();

  const [dashboardCounts, setDashboardCounts] = useState({
    totalUsers: 0,
    adminUsers: 0,
    totalCards: 0,
    cardsInStock: 0,
    pendingCount: 0,
    unreadMessages: 0,
    unresolvedAlerts: 0,
    wishCardsCount: 0,
    today: {
      depositAmount: 0,
      depositCount: 0,
      gameRevenue: 0,
      drawCount: 0,
      newUsersCount: 0,
    },
  });
  const [isLoadingCounts, setIsLoadingCounts] = useState(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState(0);

  // 透過後端 Admin SDK 聚合 API 取得儀表板 KPI 與今日即時戰情
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    setIsLoadingCounts(true);
    (async () => {
      try {
        const token = await currentUser.getIdToken();
        const res = await fetch('/api/admin/dashboard-stats', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!cancelled && json?.success && json.stats) {
          setDashboardCounts({
            totalUsers: Number(json.stats.totalUsers || 0),
            adminUsers: Number(json.stats.adminUsers || 0),
            totalCards: Number(json.stats.totalCards || 0),
            cardsInStock: Number(json.stats.cardsInStock || 0),
            pendingCount: Number(json.stats.pendingCount || 0),
            unreadMessages: Number(json.stats.unreadMessages || 0),
            unresolvedAlerts: Number(json.stats.unresolvedAlerts || 0),
            wishCardsCount: Number(json.stats.wishCardsCount || 0),
            today: {
              depositAmount: Number(json.stats.today?.depositAmount || 0),
              depositCount: Number(json.stats.today?.depositCount || 0),
              gameRevenue: Number(json.stats.today?.gameRevenue || 0),
              drawCount: Number(json.stats.today?.drawCount || 0),
              newUsersCount: Number(json.stats.today?.newUsersCount || 0),
            },
          });
          const now = new Date();
          setLastRefreshedAt(
            `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
          );
        }
      } catch (err) {
        console.error('Failed to fetch dashboard counts:', err);
      } finally {
        if (!cancelled) setIsLoadingCounts(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser, refreshTick]);

  const isLoadingUsers = isLoadingCounts;
  const isLoadingWishCards = isLoadingCounts;
  const isLoadingCards = isLoadingCounts;
  const isLoadingOrders = isLoadingCounts;

  const cardPoolsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'cardPools') : null, [firestore]);
  const { data: cardPools, isLoading: isLoadingCardPools } = useRequest<GenericDoc[]>(cardPoolsQuery);
  
  const systemConfigRef = useMemoFirebase(() => firestore ? doc(firestore, 'systemConfig', 'main') : null, [firestore]);
  const { data: systemConfig, forceRefetch } = useDoc<SystemConfig>(systemConfigRef);
  // 🚀 全站版本切換（公測版 / 正式版）
  const [versionStage, setVersionStage] = useState<'beta' | 'production' | 'rc'>('beta');
  const [versionNumber, setVersionNumber] = useState(DEFAULT_VERSION_CONFIG.versionNumber);
  const [versionCustomDisplay, setVersionCustomDisplay] = useState('');
  const [isSavingVersion, setIsSavingVersion] = useState(false);

  useEffect(() => {
    if (systemConfig?.appVersionConfig) {
      setVersionStage(systemConfig.appVersionConfig.stage || 'beta');
      setVersionNumber(systemConfig.appVersionConfig.versionNumber || DEFAULT_VERSION_CONFIG.versionNumber);
      setVersionCustomDisplay(systemConfig.appVersionConfig.customDisplay || '');
    }
  }, [systemConfig?.appVersionConfig]);

  const handleSaveVersionConfig = async () => {
    if (!systemConfigRef) return;
    setIsSavingVersion(true);
    try {
      const stageName = versionStage === 'production' ? '正式版' : (versionStage === 'rc' ? '候選版' : '公測版');
      const num = versionNumber.trim() || DEFAULT_VERSION_CONFIG.versionNumber;
      const calculatedDisplay = versionCustomDisplay.trim() || (stageName + ' ' + num);
      
      const newVersionConfig: AppVersionConfig = {
        stage: versionStage,
        versionNumber: num,
        customDisplay: calculatedDisplay,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.email || 'admin',
      };

      await setDoc(systemConfigRef, {
        appVersionConfig: newVersionConfig,
      }, { merge: true });

      toast({
        title: '✅ 全站版本設定已成功更新！',
        description: '當前全站已切換為：【' + calculatedDisplay + '】',
      });
      if (forceRefetch) forceRefetch();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '更新失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsSavingVersion(false);
    }
  };

    const [announcement, setAnnouncement] = useState('');
  const [isSavingAnnouncement, setIsSavingAnnouncement] = useState(false);
  // 🚧 全站維護模式狀態
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceTitle, setMaintenanceTitle] = useState('');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [maintenanceEndTime, setMaintenanceEndTime] = useState('');
  const [maintenanceContactUrl, setMaintenanceContactUrl] = useState('');
  const [isSavingMaintenance, setIsSavingMaintenance] = useState(false);
  
  useEffect(() => {
    if (systemConfig?.announcement) setAnnouncement(systemConfig.announcement);
    if (systemConfig?.maintenance) {
      setMaintenanceEnabled(Boolean(systemConfig.maintenance.enabled));
      setMaintenanceTitle(systemConfig.maintenance.title || '');
      setMaintenanceMessage(systemConfig.maintenance.message || '');
      setMaintenanceEndTime(systemConfig.maintenance.estimatedEndTime || '');
      setMaintenanceContactUrl(systemConfig.maintenance.contactUrl || '');
    }
  }, [systemConfig]);

  const handleToggleMaintenance = async (enabled: boolean) => {
    if (!systemConfigRef) return;
    try {
      await setDoc(systemConfigRef, {
        maintenance: {
          enabled,
          title: maintenanceTitle.trim() || '系統例行維護升級中',
          message: maintenanceMessage.trim() || '為維護最佳抽卡機台連線品質與系統安全，平台目前正在進行例行升級與維護作業。維護期間暫時關閉前台各項服務，預計很快恢復，造成不便敬請見諒！',
          estimatedEndTime: maintenanceEndTime.trim(),
          contactUrl: maintenanceContactUrl.trim(),
          lastUpdated: new Date().toISOString(),
          updatedBy: currentUser?.email || 'admin',
        }
      }, { merge: true });
      setMaintenanceEnabled(enabled);
      toast({
        title: enabled ? '🚧 全站維護模式已開啟' : '✅ 全站維護模式已解除',
        description: enabled ? '前台訪客目前已全面被攔截，僅會看到維護中頁面。' : '前台已重新開放正常訪問！',
      });
      if (forceRefetch) forceRefetch();
    } catch (error) {
      toast({ variant: 'destructive', title: '維護狀態更新失敗' });
    }
  };

  const handleSaveMaintenanceSettings = async () => {
    if (!systemConfigRef) return;
    setIsSavingMaintenance(true);
    try {
      await setDoc(systemConfigRef, {
        maintenance: {
          enabled: maintenanceEnabled,
          title: maintenanceTitle.trim() || '系統例行維護升級中',
          message: maintenanceMessage.trim() || '為維護最佳抽卡機台連線品質與系統安全，平台目前正在進行例行升級與維護作業。維護期間暫時關閉前台各項服務，預計很快恢復，造成不便敬請見諒！',
          estimatedEndTime: maintenanceEndTime.trim(),
          contactUrl: maintenanceContactUrl.trim(),
          lastUpdated: new Date().toISOString(),
          updatedBy: currentUser?.email || 'admin',
        }
      }, { merge: true });
      toast({
        title: '維護模式設定已儲存',
        description: maintenanceEnabled ? '目前維護中，前台訪客已即時同步看見最新維護公告。' : '設定已保存，維護模式目前為關閉狀態。',
      });
      if (forceRefetch) forceRefetch();
    } catch (error) {
      toast({ variant: 'destructive', title: '儲存失敗' });
    } finally {
      setIsSavingMaintenance(false);
    }
  };

  const isSuperAdmin = isSuperAdminEmail(currentUser?.email);
  const [isSystemTabUnlocked, setIsSystemTabUnlocked] = useState(false);
  const [systemPasscodeInput, setSystemPasscodeInput] = useState('');

  const totalUsers = dashboardCounts.totalUsers;
  const adminUsers = dashboardCounts.adminUsers;
  const totalCards = dashboardCounts.totalCards;
  const cardsInStock = dashboardCounts.cardsInStock;
  const pendingCount = dashboardCounts.pendingCount;
  const unreadMessages = dashboardCounts.unreadMessages;
  const unresolvedAlerts = dashboardCounts.unresolvedAlerts;
  const wishCardsCount = dashboardCounts.wishCardsCount;
  const todayStats = dashboardCounts.today;

  const activePoolsCount = useMemo(() => {
    if (!cardPools) return 0;
    const now = Math.floor(Date.now() / 1000);
    return cardPools.filter(p => {
      const hasStock = (p.remainingPacks ?? 0) > 0;
      const isStarted = !p.startsAt || p.startsAt.seconds <= now;
      const isNotExpired = !p.expiresAt || p.expiresAt.seconds > now;
      return hasStock && isStarted && isNotExpired;
    }).length;
  }, [cardPools]);

  // 剩餘低於 20% 的快完售在線卡池（提醒補池或準備下架）
  const lowStockPools = useMemo(() => {
    if (!cardPools) return [];
    const now = Math.floor(Date.now() / 1000);
    return cardPools
      .filter((p) => {
        const total = Number(p.totalPacks || 0);
        const rem = Number(p.remainingPacks ?? 0);
        if (total <= 0 || rem <= 0) return false;
        const isStarted = !p.startsAt || p.startsAt.seconds <= now;
        const isNotExpired = !p.expiresAt || p.expiresAt.seconds > now;
        return isStarted && isNotExpired && rem / total <= 0.2;
      })
      .map((p) => ({
        id: p.id,
        name: String(p.name || '未命名卡池'),
        remaining: Number(p.remainingPacks || 0),
        total: Number(p.totalPacks || 0),
        pct: Math.round((Number(p.remainingPacks || 0) / Number(p.totalPacks || 1)) * 100),
      }))
      .sort((a, b) => a.pct - b.pct);
  }, [cardPools]);

  const handleFeatureToggle = async (flagName: keyof NonNullable<SystemConfig['featureFlags']>, isEnabled: boolean) => {
    if (!systemConfigRef) return;
    try {
      await setDoc(systemConfigRef, {
        featureFlags: {
          [flagName]: isEnabled,
        },
        ...(flagName === 'showPromoHints' ? { showPromoCodeHints: isEnabled } : {}),
      }, { merge: true });
      toast({ title: '已更新開關', description: '模組運行狀態已即時生效。' });
      if (forceRefetch) forceRefetch();
    } catch (error) {
      toast({ variant: 'destructive', title: '更新失敗' });
    }
  };

  const handleSaveAnnouncement = async () => {
    if (!systemConfigRef) return;
    setIsSavingAnnouncement(true);
    try {
      await setDoc(systemConfigRef, { announcement }, { merge: true });
      toast({ title: '公告更新成功', description: '首頁跑馬燈已同步生效。' });
      if (forceRefetch) forceRefetch();
    } catch (e) {
      toast({ variant: 'destructive', title: '儲存失敗' });
    } finally {
      setIsSavingAnnouncement(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">營運總覽控制台</h1>
            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
              {getAppVersionFromSystem(systemConfig)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            全站會員、卡牌庫存、玩法模組與核心操作集中監控。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoadingCounts}
            onClick={() => setRefreshTick((v) => v + 1)}
            className="h-8 text-xs font-medium rounded-lg border-slate-200 cursor-pointer"
            title="重新整理今日即時戰情與 KPI"
          >
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5 text-slate-500", isLoadingCounts && "animate-spin")} />
            {lastRefreshedAt ? `更新 (${lastRefreshedAt})` : '重新整理'}
          </Button>
          <Button asChild variant="outline" size="sm" className="h-8 text-xs font-medium rounded-lg border-slate-200">
            <Link href="/admin/reports">
              <BarChartHorizontal className="mr-1.5 h-3.5 w-3.5 text-slate-500" />
              營運報表
            </Link>
          </Button>
          <Button asChild size="sm" className="h-8 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-sm">
            <Link href="/">
              <Home className="mr-1.5 h-3.5 w-3.5" />
              返回前台首頁
            </Link>
          </Button>
        </div>
      </div>

      {/* 🚧 Maintenance Warning Banner (當維護中開啟時置頂高亮警示) */}
      {systemConfig?.maintenance?.enabled && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl bg-amber-500/15 border-2 border-amber-500/80 text-amber-950 text-xs shadow-md gap-3 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm">
              <ShieldAlert className="h-5 w-5 fill-slate-950 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-amber-950 text-sm">【全站維護中】目前前台已全面對外封鎖</span>
                <span className="bg-amber-500 text-slate-950 font-black text-[10px] px-2 py-0.5 rounded-full">
                  一般訪客僅能看見維護畫面
                </span>
              </div>
              <p className="text-amber-900 text-xs mt-0.5 font-medium">
                標題：「{systemConfig.maintenance.title || '系統例行維護升級中'}」
                {systemConfig.maintenance.estimatedEndTime && ` · 預計恢復時間：${systemConfig.maintenance.estimatedEndTime}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={() => handleToggleMaintenance(false)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black text-xs h-8 px-4 rounded-lg shadow-sm cursor-pointer"
            >
              一鍵解除維護，開放前台訪問
            </Button>
          </div>
        </div>
      )}

      {/* 今日即時戰情中心 (Today Live Snapshot) */}
      <div className="rounded-2xl bg-slate-950 text-white p-4 sm:p-5 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <h2 className="text-xs sm:text-sm font-black tracking-wide text-white">今日營運即時快報</h2>
            <span className="text-[10px] font-semibold text-slate-400 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
              台灣時間 00:00 起
            </span>
          </div>
          <Link
            href="/admin/risk-control"
            className="text-[11px] font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1 transition-colors"
          >
            <span>查看即時風控與毛利</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Link
            href="/admin/deposits"
            className="rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 p-3.5 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400">今日已入帳儲值</span>
              <Gem className="h-4 w-4 text-emerald-400" />
            </div>
            {isLoadingCounts ? (
              <Skeleton className="h-7 w-24 mt-1.5 bg-white/10" />
            ) : (
              <p className="text-xl sm:text-2xl font-black font-mono text-emerald-300 tabular-nums mt-1">
                +{todayStats.depositAmount.toLocaleString()}
              </p>
            )}
            <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
              今日 {todayStats.depositCount} 筆完成入帳
            </p>
          </Link>

          <Link
            href="/admin/orders"
            className="rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 p-3.5 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400">今日抽卡流水</span>
              <Activity className="h-4 w-4 text-amber-300" />
            </div>
            {isLoadingCounts ? (
              <Skeleton className="h-7 w-24 mt-1.5 bg-white/10" />
            ) : (
              <p className="text-xl sm:text-2xl font-black font-mono text-amber-200 tabular-nums mt-1">
                {todayStats.gameRevenue.toLocaleString()}
              </p>
            )}
            <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
              今日共 {todayStats.drawCount} 筆遊戲消費
            </p>
          </Link>

          <Link
            href="/admin/users"
            className="rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 p-3.5 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400">今日新增會員</span>
              <UserPlus className="h-4 w-4 text-sky-400" />
            </div>
            {isLoadingCounts ? (
              <Skeleton className="h-7 w-16 mt-1.5 bg-white/10" />
            ) : (
              <p className="text-xl sm:text-2xl font-black font-mono text-white tabular-nums mt-1">
                +{todayStats.newUsersCount}
              </p>
            )}
            <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
              全站累積 {totalUsers.toLocaleString()} 位會員
            </p>
          </Link>

          <Link
            href="/admin/announcements"
            className={cn(
              "rounded-xl border p-3.5 transition-colors group",
              unreadMessages > 0
                ? "bg-rose-500/15 hover:bg-rose-500/20 border-rose-400/40"
                : "bg-white/[0.05] hover:bg-white/[0.09] border-white/10"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300">未讀玩家來信</span>
              <Mail className={cn("h-4 w-4", unreadMessages > 0 ? "text-rose-400" : "text-slate-400")} />
            </div>
            {isLoadingCounts ? (
              <Skeleton className="h-7 w-16 mt-1.5 bg-white/10" />
            ) : (
              <p className={cn("text-xl sm:text-2xl font-black font-mono tabular-nums mt-1", unreadMessages > 0 ? "text-rose-300" : "text-white")}>
                {unreadMessages}
              </p>
            )}
            <p className="text-[11px] text-slate-400 mt-1">
              {unreadMessages > 0 ? '點擊立即前往回覆 →' : '目前皆已回覆完成'}
            </p>
          </Link>
        </div>

        {/* 今日待辦提醒條（待出貨／未讀信／異常／快完售卡池） */}
        {(pendingCount > 0 || unreadMessages > 0 || unresolvedAlerts > 0 || lowStockPools.length > 0) && (
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400 mr-1">今日待辦：</span>
            {pendingCount > 0 && (
              <Link
                href="/admin/shipping"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-amber-200 text-[11px] font-bold transition-colors tabular-nums"
              >
                <Truck className="h-3 w-3" />
                <span>{pendingCount} 筆待出貨</span>
              </Link>
            )}
            {unreadMessages > 0 && (
              <Link
                href="/admin/announcements"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[11px] font-bold transition-colors tabular-nums"
              >
                <Mail className="h-3 w-3" />
                <span>{unreadMessages} 封玩家未讀信</span>
              </Link>
            )}
            {unresolvedAlerts > 0 && (
              <Link
                href="/admin/alerts"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[11px] font-bold transition-colors tabular-nums"
              >
                <AlertTriangle className="h-3 w-3" />
                <span>{unresolvedAlerts} 則未處理異常</span>
              </Link>
            )}
            {lowStockPools.slice(0, 3).map((pool) => (
              <Link
                key={pool.id}
                href="/admin/card-pools"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-400/35 text-orange-200 text-[11px] font-bold transition-colors tabular-nums"
              >
                <Flame className="h-3 w-3" />
                <span>{pool.name} 剩 {pool.remaining}/{pool.total} ({pool.pct}%)</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Action Notice (Pending Shipping Orders) */}
      {pendingCount > 0 && (
        <div className="flex items-center justify-between p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="h-6 w-6 rounded-md bg-amber-200/60 flex items-center justify-center shrink-0">
              <Truck className="h-3.5 w-3.5 text-amber-700" />
            </div>
            <div>
              <span className="font-bold">待處理提醒：</span>
              <span>目前有 <strong className="font-bold text-amber-950 underline">{pendingCount}</strong> 筆實體出貨訂單等待填寫物流單號與發貨。</span>
            </div>
          </div>
          <Button asChild size="sm" variant="outline" className="h-7 text-xs font-semibold bg-white border-amber-300 text-amber-900 hover:bg-amber-100/60 rounded-md shrink-0 ml-3">
            <Link href="/admin/shipping">
              即刻審核出貨 →
            </Link>
          </Button>
        </div>
      )}

      {/* 4 Core KPI Highlights */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Link href="/admin/users" className="block group">
          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl hover:border-slate-300 hover:shadow-sm transition-all h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2">
              <span className="text-xs font-bold text-slate-500">會員規模</span>
              <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <Users className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              {isLoadingUsers ? (
                <Skeleton className="h-7 w-20 my-1" />
              ) : (
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {totalUsers.toLocaleString()}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 tabular-nums">
                <span>{adminUsers} 位管理人員</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-600 font-semibold">持續成長</span>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/admin/cards" className="block group">
          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl hover:border-slate-300 hover:shadow-sm transition-all h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2">
              <span className="text-xs font-bold text-slate-500">在庫卡牌</span>
              <div className="h-8 w-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Archive className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              {isLoadingCards ? (
                <Skeleton className="h-7 w-20 my-1" />
              ) : (
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {cardsInStock.toLocaleString()}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 tabular-nums">
                <span>總建檔 {totalCards} 張</span>
                <span aria-hidden="true">·</span>
                <span>在庫率 {totalCards > 0 ? Math.round((cardsInStock / totalCards) * 100) : 0}%</span>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/admin/shipping" className="block group">
          <Card className={cn(
            "border-slate-200/90 shadow-xs bg-white rounded-xl hover:shadow-sm transition-all h-full",
            pendingCount > 0 ? "border-amber-300/90 bg-amber-50/25 hover:border-amber-400" : "hover:border-slate-300"
          )}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2">
              <span className="text-xs font-bold text-slate-500">待出貨訂單</span>
              <div className={cn(
                "h-8 w-8 rounded-lg flex items-center justify-center",
                pendingCount > 0 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"
              )}>
                <Truck className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              {isLoadingOrders ? (
                <Skeleton className="h-7 w-16 my-1" />
              ) : (
                <div className={cn("text-2xl font-bold font-mono tabular-nums", pendingCount > 0 ? "text-amber-700" : "text-slate-900")}>
                  {pendingCount}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                {pendingCount > 0 ? (
                  <span className="text-amber-700 font-semibold">點擊立即審核出貨</span>
                ) : (
                  <span className="text-slate-500">已全數完成發貨審核</span>
                )}
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/admin/card-pools" className="block group">
          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl hover:border-slate-300 hover:shadow-sm transition-all h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-2">
              <span className="text-xs font-bold text-slate-500">在線玩法專案</span>
              <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Package className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-0">
              {isLoadingCardPools || isLoadingWishCards ? (
                <Skeleton className="h-7 w-20 my-1" />
              ) : (
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {activePoolsCount}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 tabular-nums">
                <span>{activePoolsCount} 個抽卡池</span>
                <span aria-hidden="true">·</span>
                <span>{wishCardsCount} 張許願 A 賞</span>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.label}
              href={action.href}
              className={cn(
                "p-3.5 rounded-xl border bg-white shadow-2xs hover:shadow-sm transition-all flex items-center gap-3 group",
                action.accent
              )}
            >
              <div className="h-9 w-9 rounded-xl bg-white shadow-2xs flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <h3 className="text-[13px] font-bold text-slate-900 truncate">{action.label}</h3>
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{action.desc}</p>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Main Tabbed Management Center */}
      <Tabs defaultValue="modules" className="space-y-4">
        <TabsList className="bg-slate-100/90 p-1 rounded-lg border border-slate-200/80 flex-wrap">
          <TabsTrigger value="modules" className="rounded-md text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs px-3.5 py-1.5">
            功能模組導覽
          </TabsTrigger>
          <TabsTrigger 
            value="maintenance" 
            className={cn(
              "rounded-md text-xs font-bold data-[state=active]:bg-white data-[state=active]:shadow-xs px-3.5 py-1.5 flex items-center gap-1.5",
              maintenanceEnabled ? "text-amber-700 bg-amber-50/80 data-[state=active]:text-amber-800" : "text-slate-700"
            )}
          >
            <Wrench className="w-3.5 h-3.5 text-amber-600" />
            <span>全站維護模式</span>
            {maintenanceEnabled && (
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping ml-0.5" />
            )}
          </TabsTrigger>
          <TabsTrigger value="flags" className="rounded-md text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs px-3.5 py-1.5">
            前台模組開關
          </TabsTrigger>
          <TabsTrigger value="announcement" className="rounded-md text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs px-3.5 py-1.5">
            首頁公告維護
          </TabsTrigger>
          <TabsTrigger value="system" className="rounded-md text-xs font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs px-3.5 py-1.5">
            系統資訊與安全
          </TabsTrigger>
        </TabsList>

        {/* Tab 0: Maintenance Mode (全站維護模式專屬管理) */}
        <TabsContent value="maintenance" className="space-y-4">
          <Card className="border-amber-200/90 shadow-xs bg-white rounded-xl overflow-hidden">
            <CardHeader className="p-5 pb-3 border-b border-amber-100 bg-amber-50/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="h-5 w-5 text-amber-600" />
                  <span>全站網頁維護中模式 (Maintenance Mode)</span>
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  開啟後，所有外部訪客將無法查看前台任何網頁內容與卡池，只會看到全螢幕「正在維護中」畫面。
                </CardDescription>
              </div>

              {/* 即時開關狀態指示 */}
              <div className="flex items-center gap-3 bg-white p-2 rounded-xl border border-amber-200 shadow-2xs shrink-0">
                <div className="flex flex-col text-right">
                  <span className="text-[11px] font-bold text-slate-700">維護狀態</span>
                  <span className={cn(
                    "text-[10px] font-black",
                    maintenanceEnabled ? "text-amber-600" : "text-emerald-600"
                  )}>
                    {maintenanceEnabled ? "● 維護中（對外封鎖）" : "● 正常對外開放"}
                  </span>
                </div>
                <Switch 
                  checked={maintenanceEnabled}
                  onCheckedChange={handleToggleMaintenance}
                  className="data-[state=checked]:bg-amber-500"
                />
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-5">
              {/* 狀態說明橫幅 */}
              <div className={cn(
                "p-4 rounded-xl border text-xs flex items-start gap-3",
                maintenanceEnabled 
                  ? "bg-amber-50/80 border-amber-200 text-amber-900" 
                  : "bg-slate-50 border-slate-200 text-slate-700"
              )}>
                <ShieldAlert className={cn(
                  "h-5 w-5 shrink-0 mt-0.5",
                  maintenanceEnabled ? "text-amber-600" : "text-slate-400"
                )} />
                <div className="space-y-1">
                  <p className="font-bold">
                    {maintenanceEnabled ? "⚠️ 警告：全站維護中模式目前處於【開啟】狀態" : "ℹ️ 全站維護模式目前處於【關閉】狀態"}
                  </p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {maintenanceEnabled 
                      ? "所有造訪網站首頁、抽卡池、商城、會員中心等頁面的外部訪客均會被自動攔截，僅能看到下方設定的維護公告畫面與客服按鈕。管理員登入後可保有前台預覽權限。"
                      : "外部訪客目前可正常自由造訪網站全部功能。若您預計進行重大卡池更新或系統備份，可隨時開啟上方開關阻絕外部造訪。"}
                  </p>
                </div>
              </div>

              {/* 維護公告表單設定 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">維護公告主標題</Label>
                  <Input 
                    value={maintenanceTitle}
                    onChange={(e) => setMaintenanceTitle(e.target.value)}
                    placeholder="例：系統例行維護升級中"
                    className="text-xs bg-slate-50 border-slate-200"
                  />
                  <p className="text-[10px] text-slate-400">訪客進入畫面後最醒目的一級標題</p>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">預計恢復時間（選填）</Label>
                  <Input 
                    value={maintenanceEndTime}
                    onChange={(e) => setMaintenanceEndTime(e.target.value)}
                    placeholder="例：今日 18:00 或 2026-10-21 20:00"
                    className="text-xs bg-slate-50 border-slate-200"
                  />
                  <p className="text-[10px] text-slate-400">若填寫將會在維護畫面上顯示時鐘與預計恢復提示</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <Label className="text-xs font-bold text-slate-700">詳細維護說明文案</Label>
                  <span className="text-[11px] text-slate-400">{maintenanceMessage.length} 字元</span>
                </div>
                <textarea 
                  className="w-full min-h-[90px] p-3 rounded-lg border border-slate-200 font-normal text-xs focus:ring-1 focus:ring-amber-400 focus:border-amber-400 outline-none transition-colors resize-none placeholder:text-slate-400 bg-slate-50"
                  value={maintenanceMessage}
                  onChange={(e) => setMaintenanceMessage(e.target.value)}
                  placeholder="請輸入給訪客看的維護公告說明..."
                />
              </div>

              {/* 常用範本快捷填入 */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-400 font-medium">常用文案範本快捷套用：</span>
                {[
                  {
                    label: '例行升級',
                    title: '系統例行維護升級中',
                    msg: '為維護最佳抽卡機台連線品質與系統安全，平台目前正在進行例行升級與維護作業。維護期間暫時關閉前台各項服務，預計很快恢復，造成不便敬請見諒！'
                  },
                  {
                    label: '緊急修復',
                    title: '伺服器緊急維護中',
                    msg: '工程團隊目前正進行臨時性線路與資料庫效能優化，維護期間全站暫時停止訪問，預計 30 分鐘內恢復服務，感謝您的耐心等候！'
                  },
                  {
                    label: '新卡池改版',
                    title: '新卡池與全新活動籌備中',
                    msg: '全新特典卡池與全新福利機制即將震撼上架！目前正進行機台獎品上架與驗證測試，敬請鎖定官方社群，即刻見證最新發布！'
                  },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setMaintenanceTitle(tpl.title);
                      setMaintenanceMessage(tpl.msg);
                    }}
                    className="text-[11px] text-slate-600 bg-slate-100 hover:bg-amber-100 hover:text-amber-800 px-2.5 py-1 rounded-md transition-colors border border-slate-200"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">維護期間客服聯絡連結（選填）</Label>
                <Input 
                  value={maintenanceContactUrl}
                  onChange={(e) => setMaintenanceContactUrl(e.target.value)}
                  placeholder="例：https://line.me/ti/p/@your_line 或官方社群"
                  className="text-xs bg-slate-50 border-slate-200"
                />
                <p className="text-[10px] text-slate-400">訪客在維護頁面點擊「官方客服諮詢」時跳轉的網址</p>
              </div>

              {/* 訪客維護中畫面即時預覽 */}
              <div className="p-4 rounded-xl bg-slate-950 text-white border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3" /> 前台訪客所見畫面即時預覽
                  </span>
                  <span className="text-[10px] text-slate-400">全螢幕黑金深色風格</span>
                </div>
                <div className="p-4 rounded-lg bg-[#0d121f] border border-amber-500/30 text-center space-y-2">
                  <div className="h-8 w-8 mx-auto rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <Wrench className="w-4 h-4 animate-spin" />
                  </div>
                  <h4 className="font-bold text-sm text-white">
                    {maintenanceTitle || '系統例行維護升級中'}
                  </h4>
                  <p className="text-xs text-slate-300 max-w-md mx-auto line-clamp-2">
                    {maintenanceMessage || '為維護最佳連線品質與系統安全，平台目前正在進行例行升級作業...'}
                  </p>
                  {maintenanceEndTime && (
                    <span className="inline-block px-2.5 py-0.5 rounded bg-slate-900 border border-amber-500/30 text-[10px] text-amber-300 font-mono">
                      預計恢復時間：{maintenanceEndTime}
                    </span>
                  )}
                </div>
              </div>

              {/* 儲存按鈕 */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <Button 
                  disabled={isSavingMaintenance}
                  onClick={handleSaveMaintenanceSettings}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-xs h-9 px-5 shadow-sm"
                >
                  {isSavingMaintenance ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                  儲存並發布維護設定
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 1: Module Jump Grid */}
        <TabsContent value="modules" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {CORE_MODULES.map((group) => (
              <Card key={group.category} className="border-slate-200/90 shadow-xs bg-white rounded-xl">
                <CardHeader className="p-4 pb-2.5 border-b border-slate-100">
                  <CardTitle className="text-xs font-bold tracking-wider text-slate-600">
                    {group.category}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3 space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 text-slate-700 hover:text-slate-950 transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-8 w-8 rounded-lg bg-slate-100 group-hover:bg-white border border-transparent group-hover:border-slate-200 flex items-center justify-center shrink-0 transition-colors">
                            <Icon className="h-4 w-4 text-slate-600 group-hover:text-slate-900" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold truncate leading-tight">{item.label}</p>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.desc}</p>
                          </div>
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-700 shrink-0 ml-2" />
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Tab 2: Feature Flags */}
        <TabsContent value="flags" className="space-y-4">
          {/* 置頂全站維護模式快捷條 */}
          <div className={cn(
            "p-4 rounded-xl border flex items-center justify-between gap-4 transition-colors shadow-2xs",
            maintenanceEnabled ? "bg-amber-50 border-amber-300 text-amber-950" : "bg-white border-slate-200"
          )}>
            <div className="flex items-center gap-3">
              <div className={cn(
                "h-9 w-9 rounded-lg flex items-center justify-center shrink-0 shadow-2xs",
                maintenanceEnabled ? "bg-amber-500 text-slate-950 font-bold" : "bg-slate-100 text-slate-600"
              )}>
                <Wrench className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-black text-slate-900">【全站最高層級】網頁正在維護中模式</h3>
                  <span className={cn(
                    "text-[10px] px-2 py-0.5 rounded-full font-black",
                    maintenanceEnabled ? "bg-amber-500 text-slate-950 animate-pulse" : "bg-slate-100 text-slate-500"
                  )}>
                    {maintenanceEnabled ? "維護中 (全站對外封鎖)" : "正常營運中"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  開啟後，外部訪客造訪任何網址均只會看到維護中頁面，無法瀏覽卡池或使用功能。
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Switch
                checked={maintenanceEnabled}
                onCheckedChange={handleToggleMaintenance}
                className="data-[state=checked]:bg-amber-500"
              />
            </div>
          </div>
          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl">
            <CardHeader className="p-5 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600"/> 前台各玩法模組運行開關
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  即時啟用或暫停前台個別玩法與活動入口，變更即刻同步全站。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { label: '抽卡轉蛋池', flag: 'isDrawEnabled', desc: '控制全站轉蛋抽卡', defaultVal: true },
                  { label: 'Wish Pack 許願包', flag: 'isWishPackEnabled', desc: '自選大獎許願卡包專區', defaultVal: true },
                  { label: '卡展行事曆', flag: 'isExhibitionsEnabled', desc: '線下卡展行程資訊', defaultVal: true },
                  { label: '中獎跑馬燈廣播', flag: 'isMarqueeEnabled', desc: '首頁中獎輪播通知', defaultVal: true },
                  { label: '活動代碼公開展示', flag: 'showPromoHints', desc: '前台顯示優惠碼提示', defaultVal: false },
                ].map((feat) => {
                  const isChecked = systemConfig?.featureFlags?.[feat.flag as keyof NonNullable<SystemConfig['featureFlags']>] ?? feat.defaultVal;
                  return (
                    <div 
                      key={feat.flag} 
                      className={cn(
                        "p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3",
                        isChecked ? "bg-white border-slate-200" : "bg-slate-50/70 border-slate-200/60 opacity-80"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className={cn(
                            "h-1.5 w-1.5 rounded-full shrink-0",
                            isChecked ? "bg-emerald-500" : "bg-slate-400"
                          )}/>
                          <p className="font-semibold text-xs text-slate-900 truncate">{feat.label}</p>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">{feat.desc}</p>
                      </div>
                      <Switch
                        checked={isChecked}
                        onCheckedChange={(checked) => handleFeatureToggle(feat.flag as any, checked)}
                      />
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Announcements */}
        <TabsContent value="announcement">
          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl">
            <CardHeader className="p-5 pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-primary"/> 首頁跑馬燈系統即時公告
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                此公告將會置頂顯示在首頁跑馬燈與快訊欄位中，內容空白則自動隱藏。
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-medium">公告內容編輯</span>
                  <span className="text-[11px] text-slate-400">{announcement.length} 字元</span>
                </div>
                <textarea 
                  className="w-full min-h-[100px] p-3 rounded-lg border border-slate-200 font-normal text-xs focus:ring-1 focus:ring-slate-400 focus:border-slate-400 outline-none transition-colors resize-none placeholder:text-slate-400"
                  value={announcement}
                  onChange={(e) => setAnnouncement(e.target.value)}
                  placeholder="請輸入首頁即時顯示的跑馬燈公告內容..."
                />
              </div>

              {/* Quick Template Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-400 font-medium">常用範本快捷填入：</span>
                {[
                  { text: '【系統維護】伺服器將於本週三凌晨 03:00~05:00 進行例行升級優化。', label: '系統維護' },
                  { text: '【新品上架】全新限定特典抽卡池與 Wish Pack 許願卡池現已全面開放！', label: '新品上架' },
                  { text: '【物流公告】連假期間實體卡片出貨可能順延 1~2 個工作天，敬請見諒。', label: '出貨通知' },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setAnnouncement(tpl.text)}
                    className="text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200/80 px-2 py-1 rounded transition-colors"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              {/* Live Preview Box */}
              {announcement.trim() && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center gap-2 text-slate-400 text-[10px] font-semibold uppercase tracking-wider mb-1">
                    <Info className="h-3 w-3" /> 前台即時預覽效果
                  </div>
                  <p className="text-slate-800 font-medium">{announcement}</p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAnnouncement('')}
                  className="rounded-lg text-xs h-8 px-3 border-slate-200"
                >
                  清除內容
                </Button>
                <Button 
                  size="sm" 
                  disabled={isSavingAnnouncement}
                  onClick={handleSaveAnnouncement}
                  className="bg-slate-900 text-white font-semibold rounded-lg text-xs h-8 px-4 hover:bg-slate-800"
                >
                  {isSavingAnnouncement ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                  儲存並發布
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: System Information */}
        <TabsContent value="system" className="space-y-4">
          {!isSystemTabUnlocked ? (
            <Card className="bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 text-white rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
              <CardContent className="p-8 sm:p-10 flex flex-col items-center text-center max-w-md mx-auto space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center">
                  <Lock className="w-7 h-7 text-[#FDE68A]" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">系統資訊與安全驗證</h3>
                  <p className="text-xs text-slate-400">
                    此區域包含全站核心架構與機密保護設定，請輸入授權密碼後進入。
                  </p>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (systemPasscodeInput.trim() === '90301251') {
                      setIsSystemTabUnlocked(true);
                      setSystemPasscodeInput('');
                      toast({ title: '驗證成功', description: '已解鎖系統資訊與安全專區。' });
                    } else {
                      toast({ variant: 'destructive', title: '密碼錯誤', description: '請輸入正確的授權密碼。' });
                    }
                  }}
                  className="w-full space-y-3"
                >
                  <Input
                    type="password"
                    placeholder="請輸入授權密碼"
                    value={systemPasscodeInput}
                    onChange={(e) => setSystemPasscodeInput(e.target.value)}
                    className="h-11 bg-black/50 border-white/15 text-white text-center font-mono tracking-widest rounded-xl"
                  />
                  <Button
                    type="submit"
                    className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs cursor-pointer"
                  >
                    驗證並進入
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <>
          {/* 🚀 全站版本即時切換控制卡 */}
          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl overflow-hidden">
            <CardHeader className="p-5 pb-3 border-b border-slate-100 bg-gradient-to-r from-amber-50/50 via-white to-slate-50/50">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 border border-amber-500/20">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle className="text-sm font-bold text-slate-900">全站版本控制中心</CardTitle>
                    <p className="text-xs text-slate-500">隨時切換全站為「公測版本」或「正式版本」，即時同步更新全站各處徽章與頁尾顯示。</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span className="text-xs font-semibold text-slate-500">目前版本：</span>
                  <Badge className="bg-amber-100 text-amber-900 border-amber-300 font-mono font-bold text-xs px-2.5 py-0.5">
                    {getAppVersionFromSystem(systemConfig)}
                  </Badge>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 階段切換 */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">版本階段 (Stage)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVersionStage('beta')}
                      className={cn(
                        "p-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        versionStage === 'beta'
                          ? "bg-amber-500 text-slate-950 border-amber-400 shadow-xs font-black"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      )}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>公測版本 (Beta)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVersionStage('production')}
                      className={cn(
                        "p-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        versionStage === 'production'
                          ? "bg-emerald-600 text-white border-emerald-500 shadow-xs font-black"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      )}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>正式版本 (Prod)</span>
                    </button>
                  </div>
                </div>

                {/* 版本號碼 */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">版本號碼 (Version Code)</label>
                  <Input
                    placeholder="例如：10.0 或 10.1"
                    value={versionNumber}
                    onChange={(e) => setVersionNumber(e.target.value)}
                    className="h-10 font-mono text-sm"
                  />
                  <p className="text-[11px] text-slate-400">標準語意版號，如 10.0、10.1、1.0.0 等</p>
                </div>

                {/* 自訂完整名稱 */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">自訂前台完整顯示 (選填)</label>
                  <Input
                    placeholder={versionStage === "production" ? "例如：正式版 " + (versionNumber || "1.0") : "例如：公測版 " + (versionNumber || DEFAULT_VERSION_CONFIG.versionNumber)}
                    value={versionCustomDisplay}
                    onChange={(e) => setVersionCustomDisplay(e.target.value)}
                    className="h-10 text-sm"
                  />
                  <p className="text-[11px] text-slate-400">留空時系統會自動依階段組合（如：公測版 10.0 或 正式版 1.0）</p>
                </div>
              </div>

              {/* 預覽與儲存按鈕 */}
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>儲存後前台將顯示：</span>
                  <span className="font-bold font-mono text-slate-900 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                    {versionCustomDisplay.trim() || ((versionStage === "production" ? "正式版" : "公測版") + " " + (versionNumber.trim() || DEFAULT_VERSION_CONFIG.versionNumber))}
                  </span>
                </div>
                <Button
                  onClick={handleSaveVersionConfig}
                  disabled={isSavingVersion}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold h-9 px-5 rounded-lg text-xs cursor-pointer shadow-sm"
                >
                  {isSavingVersion ? '正在更新版本...' : '儲存全站版本設定'}
                </Button>
              </div>
            </CardContent>
          </Card>


          <Card className="border-slate-200/90 shadow-xs bg-white rounded-xl">
            <CardHeader className="p-5 pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-600"/> 系統架構與狀態
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                  <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">應用程式版本</p>
                  <p className="text-sm font-bold text-slate-800 mt-1 font-mono">{getAppVersionFromSystem(systemConfig)}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                  <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">資料庫連線</p>
                  <p className="text-sm font-bold text-emerald-600 mt-1 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    Firebase Firestore 正常
                  </p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                  <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">登入管理者</p>
                  <p className="text-sm font-bold text-slate-800 mt-1 truncate">{currentUser?.email}</p>
                </div>
              </div>

              {isSuperAdmin && (
                <div className="pt-4 border-t border-slate-100 space-y-4">
                  <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">最高主管維護功能</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">重置測試期間生成的交易訂單與帳號數據（需輸入授權密碼）。</p>
                    </div>
                    <BetaWipeDialog />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
