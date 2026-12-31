'use client';
import { useState, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRequest, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, doc, updateDoc, setDoc, writeBatch, serverTimestamp, where, limit, getDocs } from '@/lib/audited-firestore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import type { UserProfile } from '@/types/user-profile';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, User as UserIcon, Gem, Search, Ticket, ShieldCheck, ArrowUpDown, ArrowUp, ArrowDown, Filter, RotateCcw, Download, Clock, Briefcase, Mail, FileText, LogIn } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MemberLevelCrown, userLevels } from '@/components/member-level-crown';
import { cn, toSafeDate } from '@/lib/utils';
import { extractMemberCode, extractMemberNumber, formatMemberCode, formatMemberHash } from '@/lib/member-number';
import { Card } from '@/components/ui/card';
import { PPlusIcon } from '@/components/icons';
import { EventTicketDispatchDialog, EventTicketDispatchLogs } from '@/components/admin/event-ticket-manager';
import { isSuperAdminEmail } from '@/hooks/use-is-admin';
import { downloadCsv } from '@/lib/admin-csv';
import { PERMISSION_ITEMS } from '@/components/admin/users/AdminUserDialogs';

const UserDetailsDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.UserDetailsDialog), { ssr: false });
const ToggleRoleDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.ToggleRoleDialog), { ssr: false });
const AssignAgentDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.AssignAgentDialog), { ssr: false });
const ModifyPermissionsDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.ModifyPermissionsDialog), { ssr: false });
const ModifyPointsDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.ModifyPointsDialog), { ssr: false });
const GrantFreeTicketDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.GrantFreeTicketDialog), { ssr: false });
const BatchGrantFreeTicketsDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.BatchGrantFreeTicketsDialog), { ssr: false });
const QuickGrantAdminDialog = dynamic(() => import('@/components/admin/users/AdminUserDialogs').then((m) => m.QuickGrantAdminDialog), { ssr: false });

export default function UsersAdminPage() {
  const firestore = useFirestore();
  const { user: currentUser } = useUser();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [isEventDispatchOpen, setIsEventDispatchOpen] = useState(false);
  const [isEventLogsOpen, setIsEventLogsOpen] = useState(false);
  const isSuperAdmin = isSuperAdminEmail(currentUser?.email);
  const [isSyncingAdmins, setIsSyncingAdmins] = useState(false);
  const [isSyncingMemberNos, setIsSyncingMemberNos] = useState(false);

  // 支援從其他後台頁面帶入 ?search=UID 或 ?q=關鍵字 深連結自動定位會員
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const initialSearch = params.get('search') || params.get('q');
    if (initialSearch) {
      setSearchTerm(initialSearch);
    }
  }, []);

  const handleSyncAllAdmins = async () => {
    if (!firestore) return;
    setIsSyncingAdmins(true);
    try {
      let count = 0;
      const allModuleIds = PERMISSION_ITEMS.map(p => p.id);
      let batch = writeBatch(firestore);
      let opsInBatch = 0;
      const flushBatchIfNeeded = async () => {
        if (opsInBatch >= 450) {
          await batch.commit();
          batch = writeBatch(firestore);
          opsInBatch = 0;
        }
      };

      // 全庫掃描：不受分頁 50 筆限制
      const [usersSnap, adminsSnap] = await Promise.all([
        getDocs(collection(firestore, 'users')),
        getDocs(collection(firestore, 'admins'))
      ]);
      
      const adminEmailsFromAdminsCol = new Set<string>();
      adminsSnap.forEach(d => {
        const data = d.data();
        if (data.email) adminEmailsFromAdminsCol.add(data.email.toLowerCase().trim());
        if (d.id.includes('@')) adminEmailsFromAdminsCol.add(d.id.toLowerCase().trim());
      });

      // 1. 先處理 admins 集合中的所有紀錄，確保全部擁有小寫 email 鍵值與完整 admin 標記（保留既有自訂模組權限）
      for (const d of adminsSnap.docs) {
        const data = d.data();
        const emailFromData = (data.email || (d.id.includes('@') ? d.id : '')).toLowerCase().trim();
        const customPermissions = Array.isArray(data.permissions) ? data.permissions : allModuleIds;
        if (emailFromData) {
          adminEmailsFromAdminsCol.add(emailFromData);
          batch.set(doc(firestore, 'admins', emailFromData), {
            email: emailFromData,
            uid: data.uid || (d.id.includes('@') ? '' : d.id),
            role: 'admin',
            isAdmin: true,
            permissions: customPermissions,
            updatedAt: serverTimestamp()
          }, { merge: true });
          opsInBatch++;
          await flushBatchIfNeeded();
        }
      }

      // 2. 遍歷全站使用者，凡符合信箱或 UID 或標記為管理員者，同步管理員身分並保留自訂權限
      for (const uDoc of usersSnap.docs) {
        const u = uDoc.data();
        const cleanEmail = u.email?.toLowerCase()?.trim() || '';
        const matchingAdminDoc = adminsSnap.docs.find(ad => ad.id === uDoc.id || ad.id.toLowerCase() === cleanEmail || ad.data()?.email?.toLowerCase()?.trim() === cleanEmail);
        const isAdm = 
          u.role?.toLowerCase() === 'admin' || 
          u.role?.toLowerCase() === 'superadmin' || 
          u.isAdmin === true || 
          isSuperAdminEmail(u.email) ||
          (cleanEmail && adminEmailsFromAdminsCol.has(cleanEmail)) ||
          Boolean(matchingAdminDoc);

        if (isAdm) {
          const userDocRef = doc(firestore, 'users', uDoc.id);
          const adminDocRef = doc(firestore, 'admins', uDoc.id);
          
          // 保留管理員已特別設定的授權，不強制重置
          const effectiveUserPermissions = Array.isArray(u.permissions) 
            ? u.permissions 
            : (matchingAdminDoc && Array.isArray(matchingAdminDoc.data()?.permissions) ? matchingAdminDoc.data().permissions : allModuleIds);

          batch.set(userDocRef, {
            role: 'admin',
            isAdmin: true,
            permissions: effectiveUserPermissions,
            updatedAt: serverTimestamp()
          }, { merge: true });
          opsInBatch++;

          batch.set(adminDocRef, {
            uid: uDoc.id,
            email: cleanEmail,
            username: u.username || '',
            role: 'admin',
            isAdmin: true,
            permissions: effectiveUserPermissions,
            updatedAt: serverTimestamp()
          }, { merge: true });
          opsInBatch++;

          if (cleanEmail) {
            batch.set(doc(firestore, 'admins', cleanEmail), {
              uid: uDoc.id,
              email: cleanEmail,
              username: u.username || '',
              role: 'admin',
              isAdmin: true,
              permissions: effectiveUserPermissions,
              updatedAt: serverTimestamp()
            }, { merge: true });
            opsInBatch++;
          }

          count++;
          await flushBatchIfNeeded();
        }
      }

      if (opsInBatch > 0) {
        await batch.commit();
      }
      toast({
        title: '✅ 全體管理員權限已修復同步',
        description: `已為全系統 ${count} 位管理員補齊全部 ${PERMISSION_ITEMS.length} 個後台模組授權並同步至安全清冊！`
      });
      forceRefetch?.();
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '同步失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsSyncingAdmins(false);
    }
  };

  const usersQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'users'), limit(2000)) : null, [firestore]);
  const { data: users, isLoading, forceRefetch } = useRequest<UserProfile[]>(usersQuery);

  const poolsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'cardPools'), limit(200)) : null, [firestore]);
  const { data: allPools } = useRequest<any[]>(poolsQuery);

  const eventPoolOptions = useMemo(() => {
    if (!allPools) return [];
    return allPools.map(p => ({
      id: p.id,
      name: p.name,
      isEventPool: p.isEventPool,
      exclusiveTicketOnly: p.exclusiveTicketOnly,
      eventTicketName: p.eventTicketName,
    }));
  }, [allPools]);
  
  type SortKey = 'memberNo' | 'name' | 'level' | 'points' | 'bonusPoints' | 'tickets' | 'role';
  const [sortKey, setSortKey] = useState<SortKey>('memberNo');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [roleFilter, setRoleFilter] = useState<'all' | 'user' | 'admin' | 'hasAgent'>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');

  const handleHeaderSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const handleSyncMemberNumbers = async () => {
    if (!currentUser || isSyncingMemberNos) return;
    setIsSyncingMemberNos(true);
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/admin/users/sync-member-numbers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '同步會員編號失敗');
      }
      toast({
        title: '✅ 永久會員編號已同步完成',
        description: `共掃描 ${data.totalUsers} 位會員，本次新配發 ${data.newlyAssigned} 位、格式標準化 ${data.normalizedFormat} 位，目前最新編號至 ${formatMemberCode(data.lastMemberNumber) || '-'}。`,
      });
      forceRefetch?.();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '同步會員編號失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsSyncingMemberNos(false);
    }
  };

  // 優先使用資料庫永久編號 (memberNumber)；僅對尚未補寫的舊會員做暫時估算
  const { memberNumberMap, unassignedMemberCount } = useMemo(() => {
    const map = new Map<string, { num: number; code: string; persisted: boolean }>();
    if (!users) return { memberNumberMap: map, unassignedMemberCount: 0 };

    let maxPersisted = 0;
    const unassigned: UserProfile[] = [];

    for (const u of users) {
      const persistedNum = extractMemberNumber(u);
      if (persistedNum) {
        if (persistedNum > maxPersisted) maxPersisted = persistedNum;
        map.set(u.id, {
          num: persistedNum,
          code: formatMemberCode(persistedNum),
          persisted: true,
        });
      } else {
        unassigned.push(u);
      }
    }

    unassigned.sort((a, b) => {
      const timeA = toSafeDate(a.createdAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const timeB = toSafeDate(b.createdAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    });

    let cursor = maxPersisted;
    for (const u of unassigned) {
      cursor += 1;
      map.set(u.id, {
        num: cursor,
        code: formatMemberCode(cursor),
        persisted: false,
      });
    }

    return { memberNumberMap: map, unassignedMemberCount: unassigned.length };
  }, [users]);

  const getLevelRank = (level?: string) => {
    const idx = userLevels.findIndex(l => l.level === (level || '新手收藏家'));
    return idx >= 0 ? idx : 0;
  };

  const filteredUsers = useMemo(() => {
    if (!users) return [];
    const q = searchTerm.trim().toLowerCase();
    const numericQ = q.replace(/^(?:pc-|#)/, '').replace(/^0+(?=\d)/, '');

    const result = users.filter(u => {
      if (roleFilter === 'admin' && u.role !== 'admin') return false;
      if (roleFilter === 'user' && u.role === 'admin') return false;
      if (roleFilter === 'hasAgent' && !u.agentName) return false;
      if (levelFilter !== 'all' && (u.userLevel || '新手收藏家') !== levelFilter) return false;

      if (!q) return true;
      const memberInfo = memberNumberMap.get(u.id);
      const memberNo = memberInfo?.num;
      const formattedHash = memberNo ? formatMemberHash(memberNo).toLowerCase() : '';
      const formattedCode = memberInfo?.code ? memberInfo.code.toLowerCase() : '';
      return (
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        (u.agentName && u.agentName.toLowerCase().includes(q)) ||
        formattedHash.includes(q) ||
        formattedCode.includes(q) ||
        (memberNo !== undefined && numericQ.length > 0 && String(memberNo) === numericQ)
      );
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return result.sort((a, b) => {
      switch (sortKey) {
        case 'memberNo': {
          const numA = memberNumberMap.get(a.id)?.num ?? 0;
          const numB = memberNumberMap.get(b.id)?.num ?? 0;
          return (numA - numB) * dir;
        }
        case 'name': {
          const nameA = (a.username || a.email || '').toLowerCase();
          const nameB = (b.username || b.email || '').toLowerCase();
          return nameA.localeCompare(nameB, 'zh-Hant') * dir;
        }
        case 'level': {
          const rankDiff = getLevelRank(a.userLevel) - getLevelRank(b.userLevel);
          if (rankDiff !== 0) return rankDiff * dir;
          return ((a.points || 0) - (b.points || 0)) * dir;
        }
        case 'points':
          return ((a.points || 0) - (b.points || 0)) * dir;
        case 'bonusPoints':
          return ((a.bonusPoints || 0) - (b.bonusPoints || 0)) * dir;
        case 'tickets': {
          const tA = (a.freeDrawTickets || 0) + Object.values(a.eventPoolTickets || {}).reduce((s, v) => s + v, 0);
          const tB = (b.freeDrawTickets || 0) + Object.values(b.eventPoolTickets || {}).reduce((s, v) => s + v, 0);
          return (tA - tB) * dir;
        }
        case 'role': {
          const roleScore = (u: UserProfile) => (u.role === 'admin' ? 2 : u.agentName ? 1 : 0);
          const diff = roleScore(a) - roleScore(b);
          if (diff !== 0) return diff * dir;
          return (a.agentName || '').localeCompare(b.agentName || '', 'zh-Hant') * dir;
        }
        default:
          return 0;
      }
    });
  }, [users, searchTerm, roleFilter, levelFilter, sortKey, sortDir, memberNumberMap]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-70" />;
    return sortDir === 'asc'
      ? <ArrowUp className="w-3 h-3 text-amber-600" />
      : <ArrowDown className="w-3 h-3 text-amber-600" />;
  };

  const hasActiveFilters = roleFilter !== 'all' || levelFilter !== 'all' || sortKey !== 'memberNo' || sortDir !== 'desc' || Boolean(searchTerm.trim());

  return (
    <div className="space-y-6">
      {/* 頁面頂部標題與搜尋列 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div className="shrink-0">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight whitespace-nowrap">會員管理</h1>
            <Badge variant="secondary" className="font-bold text-xs bg-slate-100 text-slate-700 border-slate-200">
              共 {users?.length || 0} 位
            </Badge>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 font-bold whitespace-nowrap">
            查閱並管理全站會員資料、帳戶資產與活動抽卡券發放。
          </p>
        </div>

        {/* 搜尋框在右上角 */}
        <div className="relative w-full sm:w-80 lg:w-96 shrink-0">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input 
            placeholder="搜尋編號(PC-0001 / #0001)、名稱、Email、業務或 UID..." 
            className="pl-12 h-11 sm:h-12 bg-white border-slate-200 rounded-2xl shadow-xs font-bold text-slate-900 placeholder:text-slate-400" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
          />
        </div>
      </div>

      {/* 快捷操作功能列：支援 flex-wrap 自然換行，絕不擠壓標題 */}
      <div className="flex flex-wrap items-center gap-2.5 p-3.5 bg-slate-100/80 border border-slate-200 rounded-2xl">
        <div className="flex items-center gap-1.5 text-xs font-black text-slate-500 uppercase tracking-wider mr-1 shrink-0">
          <span>快捷操作</span>
          <span>:</span>
        </div>
        <Button
          onClick={() => setIsEventDispatchOpen(true)}
          className="h-10 sm:h-11 px-3.5 rounded-xl font-black bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 shadow-xs flex items-center gap-1.5 text-xs shrink-0"
        >
          <Ticket className="w-4 h-4" />
          <span>派發活動專屬券</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => setIsEventLogsOpen(true)}
          className="h-10 sm:h-11 px-3.5 rounded-xl font-bold border-purple-200 text-purple-900 bg-white hover:bg-purple-50 flex items-center gap-1.5 text-xs shrink-0"
        >
          <Clock className="w-4 h-4 text-purple-600" />
          <span>專屬券派發紀錄</span>
        </Button>
        <BatchGrantFreeTicketsDialog onComplete={() => forceRefetch?.()} />
        <Button
          type="button"
          variant="outline"
          disabled={isSyncingMemberNos}
          onClick={handleSyncMemberNumbers}
          className={cn(
            "h-10 sm:h-11 px-3.5 rounded-xl font-bold flex items-center gap-1.5 text-xs shrink-0",
            unassignedMemberCount > 0
              ? "border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
              : "border-slate-200 text-slate-700 bg-white hover:bg-slate-50"
          )}
          title="為尚未配發永久編號的會員依註冊順序一次補齊，已配號會員完全不變動"
        >
          {isSyncingMemberNos ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          )}
          <span>
            {unassignedMemberCount > 0
              ? `補齊永久編號 (${unassignedMemberCount})`
              : '檢查／同步永久編號'}
          </span>
        </Button>
      </div>

      {/* 篩選與排序列 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-500">
            <Filter className="w-3.5 h-3.5" />
            <span>篩選與排序</span>
          </div>
          <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as any)}>
            <SelectTrigger className="h-9 w-[125px] rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-800">
              <SelectValue placeholder="角色篩選" />
            </SelectTrigger>
            <SelectContent className="light rounded-xl">
              <SelectItem value="all" className="text-xs font-bold">全部角色</SelectItem>
              <SelectItem value="user" className="text-xs font-bold">一般會員</SelectItem>
              <SelectItem value="admin" className="text-xs font-bold">系統管理員</SelectItem>
              <SelectItem value="hasAgent" className="text-xs font-bold">已綁定業務</SelectItem>
            </SelectContent>
          </Select>
          <Select value={levelFilter} onValueChange={setLevelFilter}>
            <SelectTrigger className="h-9 w-[135px] rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-800">
              <SelectValue placeholder="等級篩選" />
            </SelectTrigger>
            <SelectContent className="light rounded-xl">
              <SelectItem value="all" className="text-xs font-bold">全部等級</SelectItem>
              {userLevels.map(l => (
                <SelectItem key={l.level} value={l.level} className="text-xs font-bold">
                  {l.level}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={`${sortKey}:${sortDir}`}
            onValueChange={(v) => {
              const [k, d] = v.split(':') as [SortKey, 'asc' | 'desc'];
              setSortKey(k);
              setSortDir(d);
            }}
          >
            <SelectTrigger className="h-9 w-[175px] rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-800">
              <SelectValue placeholder="排序方式" />
            </SelectTrigger>
            <SelectContent className="light rounded-xl">
              <SelectItem value="memberNo:desc" className="text-xs font-bold">最新註冊（編號由大到小）</SelectItem>
              <SelectItem value="memberNo:asc" className="text-xs font-bold">最早註冊（#0001 起）</SelectItem>
              <SelectItem value="points:desc" className="text-xs font-bold">鑽石餘額：由高到低</SelectItem>
              <SelectItem value="points:asc" className="text-xs font-bold">鑽石餘額：由低到高</SelectItem>
              <SelectItem value="bonusPoints:desc" className="text-xs font-bold">P 點餘額：由高到低</SelectItem>
              <SelectItem value="tickets:desc" className="text-xs font-bold">抽卡券數：由多到少</SelectItem>
              <SelectItem value="level:desc" className="text-xs font-bold">等級稱號：由高到低</SelectItem>
              <SelectItem value="level:asc" className="text-xs font-bold">等級稱號：由低到高</SelectItem>
              <SelectItem value="role:desc" className="text-xs font-bold">系統角色：管理員優先</SelectItem>
              <SelectItem value="name:asc" className="text-xs font-bold">會員名稱：A → Z</SelectItem>
            </SelectContent>
          </Select>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchTerm('');
                setRoleFilter('all');
                setLevelFilter('all');
                setSortKey('memberNo');
                setSortDir('desc');
              }}
              className="h-9 px-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-900 gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重設</span>
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          <div className="text-xs font-bold text-slate-500 tabular-nums">
            顯示 <span className="text-slate-900 font-black">{filteredUsers.length}</span> / {users?.length || 0} 位會員
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={filteredUsers.length === 0}
            onClick={() => {
              const headers = [
                '會員編號',
                'UID',
                '暱稱',
                '真實姓名',
                'Email',
                '聯絡電話',
                '會員等級',
                '系統角色',
                '鑽石餘額',
                'P+ 紅利',
                '免費抽卡券',
                '累計消費',
                '註冊日期',
              ];
              const rows = filteredUsers.map((u) => {
                const info = memberNumberMap.get(u.id);
                const code = info?.code || extractMemberCode(u) || '';
                const regDate = toSafeDate((u as any).createdAt);
                return [
                  code,
                  u.id,
                  u.username || '',
                  u.realName || '',
                  u.email || '',
                  u.phone || '',
                  u.userLevel || '新手收藏家',
                  u.role || 'user',
                  Number(u.points || 0),
                  Number(u.bonusPoints || 0),
                  Number(u.freeDrawTickets || 0),
                  Number(u.totalSpent || 0),
                  regDate ? format(regDate, 'yyyy-MM-dd HH:mm') : '',
                ];
              });
              const today = new Date().toISOString().slice(0, 10);
              downloadCsv(`P+Carder_會員名單_${today}.csv`, headers, rows);
              toast({ title: '已匯出會員名單 CSV', description: `共 ${rows.length} 位會員（支援 Excel 直接開啟）` });
            }}
            className="h-8 px-3 rounded-xl border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 font-bold text-xs gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>匯出 CSV</span>
          </Button>
        </div>
      </div>

      <Card className="border-slate-200/90 shadow-xs overflow-hidden rounded-2xl bg-white">
        <div className="overflow-x-auto custom-scrollbar">
            <Table className="w-full min-w-[880px]">
            <TableHeader className="bg-slate-50">
                <TableRow className="border-b-slate-200">
                    <TableHead className="pl-4 pr-2 text-[11px] font-bold text-slate-600 py-3.5 whitespace-nowrap w-[108px]">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('memberNo')}
                          className="inline-flex items-center gap-1 hover:text-amber-700 transition-colors cursor-pointer select-none"
                          title="按會員編號／註冊日期排序"
                        >
                          <span>會員編號</span>
                          {renderSortIcon('memberNo')}
                        </button>
                    </TableHead>
                    <TableHead className="px-3 text-[11px] font-bold text-slate-600 py-3.5 min-w-[190px]">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('name')}
                          className="inline-flex items-center gap-1 hover:text-amber-700 transition-colors cursor-pointer select-none"
                          title="按會員名稱排序"
                        >
                          <span>會員資訊</span>
                          {renderSortIcon('name')}
                        </button>
                    </TableHead>
                    <TableHead className="px-3 text-[11px] font-bold text-slate-600 whitespace-nowrap w-[132px]">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('level')}
                            className="inline-flex items-center gap-0.5 hover:text-amber-700 transition-colors cursor-pointer select-none"
                            title="按會員等級高低排序"
                          >
                            <span>等級</span>
                            {renderSortIcon('level')}
                          </button>
                          <span className="text-slate-300">/</span>
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('role')}
                            className="inline-flex items-center gap-0.5 hover:text-amber-700 transition-colors cursor-pointer select-none"
                            title="按系統角色排序"
                          >
                            <span>角色</span>
                            {renderSortIcon('role')}
                          </button>
                        </div>
                    </TableHead>
                    <TableHead className="px-3 text-[11px] font-bold text-slate-600 whitespace-nowrap w-[145px]">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('points')}
                          className="inline-flex items-center gap-1 hover:text-amber-700 transition-colors cursor-pointer select-none"
                          title="按鑽石餘額排序"
                        >
                          <span>帳戶資產</span>
                          {renderSortIcon('points')}
                        </button>
                    </TableHead>
                    <TableHead className="text-right pl-3 pr-4 text-[11px] font-bold text-slate-600 whitespace-nowrap">管理操作</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {isLoading ? Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={5} className="p-5"><Skeleton className="h-12 w-full rounded-xl" /></TableCell></TableRow>
                )) : filteredUsers.length > 0 ? filteredUsers.map((user) => {
                    const memberInfo = memberNumberMap.get(user.id);
                    const memberNo = memberInfo?.num;
                    const memberCode = memberInfo?.code || formatMemberCode(memberNo);
                    const isPersistedNo = Boolean(memberInfo?.persisted);
                    const joinedDate = toSafeDate(user.createdAt);
                    return (
                    <TableRow key={user.id} className={cn("hover:bg-slate-50/80 transition-colors border-b-slate-100", isSuperAdminEmail(user.email) && "bg-blue-50/40")}>
                    <TableCell className="pl-4 pr-2 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                            <span
                              className={cn(
                                "inline-flex items-center justify-center w-fit px-2 py-0.5 rounded-lg border font-mono tabular-nums text-xs font-black",
                                isPersistedNo
                                  ? "bg-amber-50 border-amber-200 text-amber-900"
                                  : "bg-slate-100 border-dashed border-slate-300 text-slate-600"
                              )}
                              title={isPersistedNo ? `永久固定會員編號 (${formatMemberHash(memberNo)})` : '尚未寫入資料庫，點擊上方「補齊永久編號」即可固定'}
                            >
                                {memberCode || formatMemberHash(memberNo)}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                {joinedDate ? format(joinedDate, 'yyyy/MM/dd') : '-'}
                            </span>
                        </div>
                    </TableCell>
                    <TableCell className="px-3 py-3.5 max-w-[240px]"><UserDetailsDialog user={user} /></TableCell>
                    <TableCell className="px-3 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        <Badge variant="outline" className="font-bold text-[10px] border-slate-200 text-slate-700 h-5 px-2 bg-white whitespace-nowrap inline-flex items-center justify-center shrink-0">
                          {user.userLevel || '新手收藏家'}
                        </Badge>
                        <div className="flex items-center gap-1 flex-wrap">
                          <Badge variant={user.role === 'admin' ? 'destructive' : 'secondary'} className={cn("text-[9px] uppercase font-black h-5 px-1.5 border-none", user.role === 'admin' ? "bg-red-600 text-white" : "bg-slate-100 text-slate-600")}>{user.role}</Badge>
                          {user.agentName && (
                            <Badge variant="outline" className="text-[9px] font-bold h-5 px-1.5 bg-sky-50 text-sky-700 border-sky-200 inline-flex items-center gap-0.5">
                              <Briefcase className="w-2.5 h-2.5 text-sky-600" />
                              {user.agentName}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-3.5 font-code whitespace-nowrap">
                        <div className="flex flex-col gap-0.5 tabular-nums">
                            <span className="flex items-center gap-1.5 text-sm font-black text-slate-900">{user.points?.toLocaleString() || 0} <Gem className="w-3.5 h-3.5 text-cyan-600" /></span>
                            <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700">{user.bonusPoints?.toLocaleString() || 0} <PPlusIcon className="w-3.5 h-3.5" /></span>
                            <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                {user.freeDrawTickets || 0} <Ticket className="w-3 h-3 text-emerald-600" />
                                <span className="text-[10px] text-emerald-600/80 font-semibold">免費券</span>
                            </span>
                            {user.eventPoolTickets && Object.values(user.eventPoolTickets).some(v => v > 0) && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 w-fit">
                                    活動券 {Object.values(user.eventPoolTickets).reduce((a, b) => a + b, 0)}
                                </span>
                            )}
                        </div>
                    </TableCell>
                    <TableCell className="text-right pl-2 pr-4 py-3.5">
                      <div className="flex justify-end gap-1.5 flex-wrap items-center max-w-[360px] ml-auto">
                        {isSuperAdmin && !isSuperAdminEmail(user.email) && (
                            <>
                                <ToggleRoleDialog user={user} onUpdate={() => forceRefetch?.()} />
                                {user.role === 'admin' && <ModifyPermissionsDialog user={user} onUpdate={() => forceRefetch?.()} />}
                                <AssignAgentDialog user={user} onUpdate={() => forceRefetch?.()} />
                            </>
                        )}
                        <GrantFreeTicketDialog user={user} onUpdate={() => forceRefetch?.()} />
                        <Link href={`/admin/marketing-emails?targetUser=${user.id}`}>
                            <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-indigo-200 text-indigo-600 hover:bg-indigo-50 hover:border-indigo-300 shadow-2xs flex items-center gap-1 cursor-pointer">
                                <Mail className="w-3 h-3" />
                                寄信
                            </Button>
                        </Link>
                        {(user.role === 'admin' || isSuperAdminEmail(user.email)) && (
                            <Link href={`/admin/activity-logs?admin=${encodeURIComponent(user.email || user.id)}`}>
                                <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 shadow-2xs flex items-center gap-1 cursor-pointer" title="查看此管理員的所有後台操作紀錄">
                                    <FileText className="w-3 h-3 text-amber-600" />
                                    操作紀錄
                                </Button>
                            </Link>
                        )}
                        <Link href={`/admin/login-logs?search=${encodeURIComponent(user.id)}`}>
                            <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-cyan-200 text-cyan-600 hover:bg-cyan-50 hover:border-cyan-300 shadow-2xs flex items-center gap-1 cursor-pointer" title="查看該玩家登入歷史紀錄">
                                <LogIn className="w-3 h-3" />
                                登入紀錄
                            </Button>
                        </Link>
                        <ModifyPointsDialog user={user} onUpdate={() => forceRefetch?.()} />
                      </div>
                    </TableCell>
                    </TableRow>
                    );
                }) : (
                    <TableRow>
                        <TableCell colSpan={5} className="py-20 text-center text-slate-400 font-bold text-sm">
                            查無符合條件的會員
                        </TableCell>
                    </TableRow>
                )}
            </TableBody>
            </Table>
        </div>
      </Card>

      {/* 🎟️ 派發活動專屬抽卡券 Dialog */}
      <EventTicketDispatchDialog
          open={isEventDispatchOpen}
          onOpenChange={setIsEventDispatchOpen}
          allPools={eventPoolOptions}
          onSuccess={() => forceRefetch?.()}
      />

      {/* 📋 全站活動專屬券派發紀錄 Dialog */}
      <Dialog open={isEventLogsOpen} onOpenChange={setIsEventLogsOpen}>
          <DialogContent className="max-w-4xl bg-slate-50 border-slate-200 p-6 rounded-3xl shadow-2xl max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                  <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
                      <Ticket className="w-5 h-5 text-amber-500" />
                      全站活動專屬抽卡券派發與稽核紀錄
                  </DialogTitle>
              </DialogHeader>
              <div className="pt-2">
                  <EventTicketDispatchLogs title="全站活動抽卡券派發與稽核記錄" />
              </div>
          </DialogContent>
      </Dialog>
    </div>
  );
}
