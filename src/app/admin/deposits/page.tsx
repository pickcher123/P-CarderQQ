'use client';
import { useFirestore, useMemoFirebase, useRequest } from '@/firebase';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { format } from 'date-fns';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Gem, User as UserIcon, Sparkles, Search, CheckCircle2, XCircle, Calendar, Download, Copy, Check, ExternalLink } from 'lucide-react';
import type { UserProfile } from '@/types/user-profile';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PPlusIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { downloadCsv } from '@/lib/admin-csv';
import { useToast } from '@/hooks/use-toast';

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface Transaction {
    id: string;
    userId: string;
    transactionDate?: any;
    createdAt?: any;
    amount: number;
    transactionType: 'Purchase' | 'Deposit' | 'Withdrawal' | 'QuickSell' | 'Refund';
    section?: string;
    currency?: 'diamond' | 'p-point';
    details?: string;
    status?: 'pending' | 'completed' | 'failed' | 'cancelled';
}

function toSafeDate(val: any): Date | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate();
  if (typeof val.seconds === 'number' && Number.isFinite(val.seconds)) return new Date(val.seconds * 1000);
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getMonthKey(tx: Transaction): string {
  const d = toSafeDate(tx.transactionDate || tx.createdAt);
  return d ? format(d, 'yyyy-MM') : 'unknown';
}

function formatMonthLabel(monthKey: string): string {
  if (monthKey === 'all') return '全部月份';
  if (monthKey === 'unknown') return '未記錄日期';
  const [y, m] = monthKey.split('-');
  return `${y} 年 ${Number(m)} 月`;
}

export default function DepositsAdminPage() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [filter, setFilter] = useState<'all' | 'deposit' | 'admin'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed'>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (text: string, key: string, label: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      toast({ title: `已複製${label}`, description: text });
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    }).catch(() => {});
  };

  // 使用單欄位 transactionDate 降冪索引抓取最新交易，避免未排序 limit 隨機截斷最新儲值訂單
  const depositsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(
      collection(firestore, 'transactions'),
      orderBy('transactionDate', 'desc'),
      limit(2000)
    );
  }, [firestore]);

  const { data: rawTransactions, isLoading: isLoadingDeposits } = useRequest<Transaction[]>(depositsQuery);
  const deposits = useMemo(
    () =>
      (rawTransactions || []).filter(
        (tx) =>
          tx.transactionType === 'Deposit' &&
          (tx.section === 'deposit' || tx.section === 'admin') &&
          tx.status !== 'pending'
      ),
    [rawTransactions]
  );

  // 單次讀取會員清單（避免全庫即時監聽耗費讀取量）
  const usersQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'users'), limit(2000)) : null, [firestore]);
  const { data: users, isLoading: isLoadingUsers } = useRequest<UserProfile[]>(usersQuery);

  const userMap = useMemo(() => {
      const map: Record<string, string> = {};
      users?.forEach(u => map[u.id] = u.username);
      return map;
  }, [users]);

  // 依月份彙總（用於月份快速切換與每月對帳小計）
  const monthlyStats = useMemo(() => {
    const map = new Map<
      string,
      { monthKey: string; completedAmount: number; completedCount: number; failedCount: number; paidUsers: Set<string> }
    >();

    for (const tx of deposits) {
      if (filter === 'deposit' && tx.section !== 'deposit') continue;
      if (filter === 'admin' && tx.section !== 'admin') continue;

      const key = getMonthKey(tx);
      if (!map.has(key)) {
        map.set(key, {
          monthKey: key,
          completedAmount: 0,
          completedCount: 0,
          failedCount: 0,
          paidUsers: new Set<string>(),
        });
      }
      const bucket = map.get(key)!;
      const st = tx.status || 'completed';
      if (st === 'completed') {
        bucket.completedCount += 1;
        if (tx.userId) bucket.paidUsers.add(tx.userId);
        if (tx.currency !== 'p-point') bucket.completedAmount += Math.max(0, Number(tx.amount || 0));
      } else if (st === 'failed' || st === 'cancelled') {
        bucket.failedCount += 1;
      }
    }

    return Array.from(map.values())
      .map((item) => ({
        monthKey: item.monthKey,
        completedAmount: item.completedAmount,
        completedCount: item.completedCount,
        failedCount: item.failedCount,
        paidUserCount: item.paidUsers.size,
      }))
      .sort((a, b) => {
        if (a.monthKey === 'unknown') return 1;
        if (b.monthKey === 'unknown') return -1;
        return b.monthKey.localeCompare(a.monthKey);
      });
  }, [deposits, filter]);

  // 全部月份合計（用於「全部月份」切換鈕）
  const allTimeSummary = useMemo(() => {
    let completedAmount = 0;
    let completedCount = 0;
    for (const m of monthlyStats) {
      completedAmount += m.completedAmount;
      completedCount += m.completedCount;
    }
    return { completedAmount, completedCount };
  }, [monthlyStats]);

  // 目前選定月份（與來源）的 KPI 摘要
  const summary = useMemo(() => {
    let completedAmount = 0;
    let completedCount = 0;
    let failedCount = 0;
    const paidUsers = new Set<string>();
    for (const tx of deposits) {
      if (filter === 'deposit' && tx.section !== 'deposit') continue;
      if (filter === 'admin' && tx.section !== 'admin') continue;
      if (monthFilter !== 'all' && getMonthKey(tx) !== monthFilter) continue;

      const st = tx.status || 'completed';
      if (st === 'completed') {
        completedCount += 1;
        if (tx.userId) paidUsers.add(tx.userId);
        if (tx.currency !== 'p-point') completedAmount += Math.max(0, Number(tx.amount || 0));
      } else if (st === 'failed' || st === 'cancelled') {
        failedCount += 1;
      }
    }
    return { completedAmount, completedCount, paidUserCount: paidUsers.size, failedCount };
  }, [deposits, filter, monthFilter]);

  const sortedDeposits = useMemo(() => {
    if (!deposits) return [];
    let filtered = [...deposits];

    if (monthFilter !== 'all') {
      filtered = filtered.filter((tx) => getMonthKey(tx) === monthFilter);
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter(tx => {
        const st = tx.status || 'completed';
        if (statusFilter === 'failed') return st === 'failed' || st === 'cancelled';
        return st === statusFilter;
      });
    }
    
    if (filter === 'deposit') {
      filtered = filtered.filter(tx => tx.section === 'deposit');
    } else if (filter === 'admin') {
      filtered = filtered.filter(tx => tx.section === 'admin');
    }

    if (searchTerm.trim()) {
      const kw = searchTerm.trim().toLowerCase();
      filtered = filtered.filter(tx => {
        const uname = (userMap[tx.userId] || '').toLowerCase();
        return uname.includes(kw) || tx.userId.toLowerCase().includes(kw) || tx.id.toLowerCase().includes(kw);
      });
    }

    return filtered.sort((a, b) => {
      const tA = toSafeDate(a.transactionDate || a.createdAt)?.getTime() || 0;
      const tB = toSafeDate(b.transactionDate || b.createdAt)?.getTime() || 0;
      return tB - tA;
    });
  }, [deposits, filter, statusFilter, monthFilter, searchTerm, userMap]);

  // 依月份分組呈現，每組附帶該月小計
  const groupedByMonth = useMemo(() => {
    const groups: {
      monthKey: string;
      items: Transaction[];
      completedAmount: number;
      completedCount: number;
      paidUserCount: number;
    }[] = [];
    const indexMap = new Map<string, number>();

    for (const tx of sortedDeposits) {
      const key = getMonthKey(tx);
      let idx = indexMap.get(key);
      if (idx === undefined) {
        idx = groups.length;
        indexMap.set(key, idx);
        groups.push({
          monthKey: key,
          items: [],
          completedAmount: 0,
          completedCount: 0,
          paidUserCount: 0,
        });
      }
      groups[idx].items.push(tx);
    }

    for (const g of groups) {
      const paidUsers = new Set<string>();
      for (const tx of g.items) {
        const st = tx.status || 'completed';
        if (st === 'completed') {
          g.completedCount += 1;
          if (tx.userId) paidUsers.add(tx.userId);
          if (tx.currency !== 'p-point') g.completedAmount += Math.max(0, Number(tx.amount || 0));
        }
      }
      g.paidUserCount = paidUsers.size;
    }

    return groups;
  }, [sortedDeposits]);

  const isLoading = isLoadingDeposits || isLoadingUsers;

  const handleExportCsv = () => {
    if (sortedDeposits.length === 0) {
      toast({ variant: 'destructive', title: '目前沒有可匯出的儲值紀錄' });
      return;
    }
    const label = monthFilter === 'all' ? '全部月份' : monthFilter;
    const rows = sortedDeposits.map((tx) => {
      const txDate = toSafeDate(tx.transactionDate || tx.createdAt);
      const st = tx.status || 'completed';
      return [
        txDate ? format(txDate, 'yyyy-MM-dd HH:mm:ss') : '',
        userMap[tx.userId] || '未知會員',
        tx.userId,
        tx.section === 'admin' ? '管理員配點' : '線上儲值',
        tx.currency === 'p-point' ? '紅利 P+' : '鑽石',
        Number(tx.amount || 0),
        st === 'completed' ? '已入帳' : '失敗',
        tx.id,
      ];
    });
    downloadCsv(
      `P+Carder_儲值紀錄_${label}.csv`,
      ['儲值時間', '會員名稱', 'UID', '來源', '幣別', '金額', '狀態', '交易ID'],
      rows
    );
    toast({ title: '已匯出 CSV 對帳報表', description: `共 ${rows.length} 筆紀錄（${label}）` });
  };

  return (
    <div className="container mx-auto p-6 md:p-8 text-slate-900 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-3xl font-black tracking-tight">儲值管理</h1>
          <p className="mt-1.5 text-slate-600 font-bold text-sm">查看所有使用者的已入帳線上儲值與管理員配點紀錄（已自動排除未付款訂單）。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Badge variant="outline" className="bg-white border-slate-200 text-slate-700 font-bold px-3 py-1.5 gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-600" />
            目前檢視：{formatMonthLabel(monthFilter)}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading || sortedDeposits.length === 0}
            onClick={handleExportCsv}
            className="h-8 rounded-lg bg-white border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            匯出 CSV ({sortedDeposits.length})
          </Button>
        </div>
      </div>

      {/* 對帳摘要 KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black text-slate-500">
              {monthFilter === 'all' ? '已入帳鑽石儲值總額' : `${formatMonthLabel(monthFilter)} 入帳總額`}
            </p>
            <p className="text-2xl font-black font-code text-emerald-700 tabular-nums mt-0.5">
              {summary.completedAmount.toLocaleString()}
            </p>
          </div>
          <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold tabular-nums">
            {summary.completedCount} 筆完成
          </Badge>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black text-slate-500">
              {monthFilter === 'all' ? '實際儲值會員數' : `${formatMonthLabel(monthFilter)} 儲值會員數`}
            </p>
            <p className="text-2xl font-black font-code text-slate-900 tabular-nums mt-0.5">
              {summary.paidUserCount}
            </p>
          </div>
          <UserIcon className="w-6 h-6 text-slate-400" />
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black text-slate-500">失敗／取消訂單</p>
            <p className="text-2xl font-black font-code text-rose-600 tabular-nums mt-0.5">
              {summary.failedCount}
            </p>
          </div>
          <XCircle className="w-6 h-6 text-rose-400/70" />
        </div>
      </div>

      {/* 月份快速切換與月營收小計列 */}
      {!isLoading && monthlyStats.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-500">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>依月份篩選對帳</span>
          </div>
          <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 custom-scrollbar">
            <button
              type="button"
              onClick={() => setMonthFilter('all')}
              className={cn(
                'shrink-0 text-left px-4 py-2.5 rounded-xl border transition-all min-w-[148px]',
                monthFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black">全部月份</span>
                <span className={cn('text-[10px] font-bold tabular-nums', monthFilter === 'all' ? 'text-slate-300' : 'text-slate-400')}>
                  {allTimeSummary.completedCount} 筆
                </span>
              </div>
              <p className={cn('text-sm font-black font-code tabular-nums mt-1', monthFilter === 'all' ? 'text-emerald-300' : 'text-emerald-700')}>
                +{allTimeSummary.completedAmount.toLocaleString()} 鑽
              </p>
            </button>

            {monthlyStats.map((m) => {
              const isActive = monthFilter === m.monthKey;
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => setMonthFilter(m.monthKey)}
                  className={cn(
                    'shrink-0 text-left px-4 py-2.5 rounded-xl border transition-all min-w-[158px]',
                    isActive
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black tabular-nums">{formatMonthLabel(m.monthKey)}</span>
                    <span className={cn('text-[10px] font-bold tabular-nums', isActive ? 'text-emerald-100' : 'text-slate-400')}>
                      {m.completedCount} 筆
                    </span>
                  </div>
                  <p className={cn('text-sm font-black font-code tabular-nums mt-1', isActive ? 'text-white' : 'text-emerald-700')}>
                    +{m.completedAmount.toLocaleString()} 鑽
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 篩選與搜尋列 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs value={filter} onValueChange={(v: any) => setFilter(v)}>
              <TabsList className="bg-slate-100 p-1 h-10">
                  <TabsTrigger value="all" className="font-bold px-4 text-xs">全部來源</TabsTrigger>
                  <TabsTrigger value="deposit" className="font-bold px-4 text-xs">線上儲值</TabsTrigger>
                  <TabsTrigger value="admin" className="font-bold px-4 text-xs">管理員配點</TabsTrigger>
              </TabsList>
          </Tabs>
          <Tabs value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
              <TabsList className="bg-slate-100 p-1 h-10">
                  <TabsTrigger value="all" className="font-bold px-3 text-xs">全部狀態</TabsTrigger>
                  <TabsTrigger value="completed" className="font-bold px-3 text-xs">已入帳</TabsTrigger>
                  <TabsTrigger value="failed" className="font-bold px-3 text-xs">失敗</TabsTrigger>
              </TabsList>
          </Tabs>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="搜尋會員名稱、UID 或交易單號..."
            className="pl-9 h-10 rounded-xl bg-white border-slate-200 text-xs"
          />
        </div>
      </div>

      {/* 依月份分組列表 */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm p-6 space-y-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-xl" />
          ))}
        </div>
      ) : groupedByMonth.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm text-center py-20 text-slate-400 font-bold italic">
          查無符合條件的儲值紀錄。
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByMonth.map((group) => (
            <div key={group.monthKey} className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              {/* 月份區段標題與月小計 */}
              <div className="px-6 py-3.5 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100/80 border border-emerald-200 flex items-center justify-center">
                    <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                  </div>
                  <h2 className="text-sm font-black text-slate-900 tracking-tight tabular-nums">
                    {formatMonthLabel(group.monthKey)}
                  </h2>
                  <Badge variant="outline" className="bg-white text-slate-600 border-slate-200 text-[11px] font-bold tabular-nums">
                    {group.items.length} 筆紀錄
                  </Badge>
                  <Badge variant="outline" className="bg-white text-slate-600 border-slate-200 text-[11px] font-bold tabular-nums">
                    {group.paidUserCount} 位儲值會員
                  </Badge>
                </div>
                <div className="flex items-center gap-1.5 text-sm font-black font-code text-emerald-700 tabular-nums">
                  <span className="text-xs font-sans font-bold text-slate-500">本月入帳小計</span>
                  <span>+{group.completedAmount.toLocaleString()}</span>
                  <Gem className="h-3.5 w-3.5" />
                </div>
              </div>

              <div className="overflow-x-auto custom-scrollbar">
                <Table className="min-w-[820px] md:min-w-full">
                  <TableHeader className="bg-slate-50/40">
                    <TableRow className="border-b-slate-200">
                      <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest py-4 pl-8">會員資訊</TableHead>
                      <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest text-center">儲值金額</TableHead>
                      <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest text-center">狀態</TableHead>
                      <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">交易ID</TableHead>
                      <TableHead className="text-right pr-8 text-slate-900 font-black uppercase text-[10px] tracking-widest">儲值時間</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.items.map((tx) => {
                      const st = tx.status || 'completed';
                      const txDate = toSafeDate(tx.transactionDate || tx.createdAt);
                      return (
                        <TableRow key={tx.id} className="hover:bg-slate-50/50 transition-colors border-b-slate-100">
                          <TableCell className="pl-8 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0 border border-slate-200">
                                <UserIcon className="w-4 h-4 text-slate-400" />
                              </div>
                              <div className="overflow-hidden">
                                <div className="flex items-center gap-2">
                                  <Link
                                    href={`/admin/users?search=${encodeURIComponent(tx.userId)}`}
                                    className="text-sm font-black text-slate-900 hover:text-emerald-700 hover:underline truncate max-w-[150px] inline-flex items-center gap-1 group/u"
                                    title="點擊前往會員資訊查看完整帳號與卡庫"
                                  >
                                    <span className="truncate">{userMap[tx.userId] || '未知會員'}</span>
                                    <ExternalLink className="w-3 h-3 text-slate-300 group-hover/u:text-emerald-600 shrink-0" />
                                  </Link>
                                  {tx.section === 'admin' && (
                                    <Badge variant="outline" className="text-[9px] font-black bg-amber-50 text-amber-700 border-amber-200 px-1.5 h-4 uppercase">
                                      <Sparkles className="w-2 h-2 mr-1" /> 管理員配點
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  <p className="text-[10px] font-mono font-bold text-slate-400 truncate max-w-[165px]">{tx.userId}</p>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(tx.userId, `uid-${tx.id}`, 'UID')}
                                    className="p-0.5 rounded text-slate-300 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                    title="複製會員 UID"
                                  >
                                    {copiedKey === `uid-${tx.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className={cn(
                              "flex items-center justify-center gap-1.5 font-black font-code text-base tabular-nums",
                              tx.currency === 'p-point' ? "text-amber-600" : "text-emerald-600"
                            )}>
                              {Number(tx.amount || 0) > 0 ? '+' : ''}{Number(tx.amount || 0).toLocaleString()}
                              {tx.currency === 'p-point' ? <PPlusIcon className="h-4 w-4" /> : <Gem className="h-4 w-4" />}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            {st === 'completed' ? (
                              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold gap-1">
                                <CheckCircle2 className="w-3 h-3" /> 已入帳
                              </Badge>
                            ) : (
                              <Badge className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold gap-1">
                                <XCircle className="w-3 h-3" /> 失敗
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-[10px] font-bold text-slate-400">
                            <div className="inline-flex items-center gap-1.5">
                              <span>{tx.id}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(tx.id, `tx-${tx.id}`, '交易單號')}
                                className="p-1 rounded text-slate-300 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                title="複製交易單號"
                              >
                                {copiedKey === `tx-${tx.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          </TableCell>
                          <TableCell className="text-right pr-8 font-code text-xs text-slate-500 font-bold tabular-nums">
                            {txDate ? format(txDate, 'yyyy-MM-dd HH:mm') : 'N/A'}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
