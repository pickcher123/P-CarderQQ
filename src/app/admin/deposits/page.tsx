'use client';
import { useCollection, useFirestore, useMemoFirebase, useRequest } from '@/firebase';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { format } from 'date-fns';
import { useMemo, useState } from 'react';
import { Gem, User as UserIcon, Sparkles, Search, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { UserProfile } from '@/types/user-profile';
import { Badge } from '@/components/ui/badge';
import { PPlusIcon } from '@/components/icons';
import { cn } from '@/lib/utils';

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

export default function DepositsAdminPage() {
  const firestore = useFirestore();
  const [filter, setFilter] = useState<'all' | 'deposit' | 'admin'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending' | 'failed'>('all');
  const [searchTerm, setSearchTerm] = useState('');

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
        (tx) => tx.transactionType === 'Deposit' && (tx.section === 'deposit' || tx.section === 'admin')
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

  const summary = useMemo(() => {
    const list = deposits || [];
    let completedAmount = 0;
    let completedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    for (const tx of list) {
      const st = tx.status || 'completed';
      if (st === 'completed') {
        completedCount += 1;
        if (tx.currency !== 'p-point') completedAmount += Math.max(0, Number(tx.amount || 0));
      } else if (st === 'pending') {
        pendingCount += 1;
      } else if (st === 'failed' || st === 'cancelled') {
        failedCount += 1;
      }
    }
    return { completedAmount, completedCount, pendingCount, failedCount };
  }, [deposits]);

  const sortedDeposits = useMemo(() => {
    if (!deposits) return [];
    let filtered = [...deposits];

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
  }, [deposits, filter, statusFilter, searchTerm, userMap]);

  const isLoading = isLoadingDeposits || isLoadingUsers;

  return (
    <div className="container mx-auto p-6 md:p-8 text-slate-900 space-y-6">
      <div>
        <h1 className="font-headline text-3xl font-black tracking-tight">儲值管理</h1>
        <p className="mt-1.5 text-slate-600 font-bold text-sm">查看所有使用者的線上儲值、待付款訂單與管理員配點紀錄。</p>
      </div>

      {/* 對帳摘要 KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black text-slate-500">已入帳鑽石儲值總額</p>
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
            <p className="text-[11px] font-black text-slate-500">待付款／未完成訂單</p>
            <p className="text-2xl font-black font-code text-amber-700 tabular-nums mt-0.5">
              {summary.pendingCount}
            </p>
          </div>
          <Clock className="w-6 h-6 text-amber-500/70" />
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
                  <TabsTrigger value="pending" className="font-bold px-3 text-xs">待付款</TabsTrigger>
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

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto custom-scrollbar">
          <Table className="min-w-[820px] md:min-w-full">
            <TableHeader className="bg-slate-50">
            <TableRow className="border-b-slate-200">
              <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest py-5 pl-8">會員資訊</TableHead>
              <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest text-center">儲值金額</TableHead>
              <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest text-center">狀態</TableHead>
              <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">交易ID</TableHead>
              <TableHead className="text-right pr-8 text-slate-900 font-black uppercase text-[10px] tracking-widest">儲值時間</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading &&
              Array.from({ length: 8 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5} className="p-6"><Skeleton className="h-10 w-full rounded-xl" /></TableCell>
                </TableRow>
              ))}
            {!isLoading && sortedDeposits.map((tx) => {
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
                                <p className="text-sm font-black text-slate-900 truncate max-w-[150px]">{userMap[tx.userId] || '未知會員'}</p>
                                {tx.section === 'admin' && (
                                    <Badge variant="outline" className="text-[9px] font-black bg-amber-50 text-amber-700 border-amber-200 px-1.5 h-4 uppercase">
                                        <Sparkles className="w-2 h-2 mr-1" /> 管理員配點
                                    </Badge>
                                )}
                            </div>
                            <p className="text-[10px] font-mono font-bold text-slate-400 truncate">{tx.userId}</p>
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
                    ) : st === 'pending' ? (
                      <Badge className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold gap-1">
                        <Clock className="w-3 h-3" /> 待付款
                      </Badge>
                    ) : (
                      <Badge className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold gap-1">
                        <XCircle className="w-3 h-3" /> 失敗
                      </Badge>
                    )}
                </TableCell>
                <TableCell className="font-mono text-[10px] font-bold text-slate-400">{tx.id}</TableCell>
                <TableCell className="text-right pr-8 font-code text-xs text-slate-500 font-bold tabular-nums">
                  {txDate ? format(txDate, 'yyyy-MM-dd HH:mm') : 'N/A'}
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </div>
        {!isLoading && sortedDeposits.length === 0 && (
          <div className="text-center py-20 text-slate-400 font-bold italic">查無符合條件的儲值紀錄。</div>
        )}
      </div>
    </div>
  );
}
