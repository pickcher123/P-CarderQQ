'use client';

import React, { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { format } from 'date-fns';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { ProvablyFairData } from '@/lib/provably-fair';

const TransactionFairnessModal = dynamic(
  () => import('@/components/transaction-fairness-modal').then((m) => m.TransactionFairnessModal),
  { ssr: false }
);

export interface ProfileTransaction {
  id: string;
  userId: string;
  transactionDate: { seconds: number };
  amount: number;
  currency?: 'diamond' | 'p-point';
  transactionType: 'Purchase' | 'Deposit' | 'Withdrawal' | 'QuickSell' | 'Refund' | 'Issuance';
  section?: 'draw' | 'lucky-bag' | 'betting' | 'admin' | 'shipping' | 'group-break' | 'deposit' | 'arena';
  details?: string;
  provablyFair?: ProvablyFairData;
}

function translateDetails(details?: string): string {
  if (typeof details !== 'string' || !details) return '-';

  let match = details.match(/^Draw (\d+) from pool: (.*)$/);
  if (match) return `從「${match[2]}」卡池抽 ${match[1]} 次`;

  match = details.match(/^Won (.*) P-Points from pool: (.*)$/);
  if (match) return `從「${match[2]}」卡池贏得 ${match[1]} P+`;

  match = details.match(/^Bet on (.*)\. Currency: (.*)\. Spots: \[(.*)\]\. Result: (.*)\. Win: (.*)$/);
  if (match) {
    const [, cardName, currency, spots, result, didWin] = match;
    const curName = currency === 'diamond' ? '鑽石' : 'P+';
    const winText = didWin === 'true' ? '中獎' : '未中獎';
    return `拼卡「${cardName}」(${curName})。選號: [${spots}]。結果: ${result} (${winText})`;
  }

  match = details.match(/^Direct purchase of card: (.*) via (.*)$/);
  if (match) {
    const [, cardName, currency] = match;
    const curName = currency === 'diamond' ? '鑽石' : 'P+';
    return `直購卡片: ${cardName} (${curName})`;
  }

  match = details.match(/^Purchased (\d+) spots in Luck Bag: (.*)$/);
  if (match) return `購買「${match[2]}」福袋 ${match[1]} 格`;

  if (details.startsWith('Refund for cancelled shipping order')) return '取消運單退款';

  match = details.match(/^Quick sold (\d+) cards\.$/);
  if (match) return `快速轉點 ${match[1]} 張卡片`;

  if (details.startsWith('快速轉點')) return details;
  if (details.startsWith('紅利兌換:')) return details;
  if (details.startsWith('運單手續費')) return '出貨運費支付';
  if (details.startsWith('線上儲值')) return details;
  if (details.startsWith('管理員手動調整')) return details;
  if (details.startsWith('獲得福袋大獎')) return details;
  if (details.startsWith('獲得福袋獎項')) return details;
  if (details.startsWith('PAYUNi TradeNo:')) return '線上儲值成功';

  return details;
}

export function TransactionsTab({
  transactions,
  isLoading,
}: {
  transactions: ProfileTransaction[] | null;
  isLoading: boolean;
}) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'draw' | 'lucky-bag' | 'betting' | 'recycle' | 'reward' | 'other'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(30);

  const resolveTxDateSeconds = (tx: any): number => {
    const raw = tx?.transactionDate || tx?.createdAt;
    if (!raw) return 0;
    if (typeof raw?.seconds === 'number') return raw.seconds;
    if (typeof raw?._seconds === 'number') return raw._seconds;
    if (typeof raw?.toDate === 'function') return Math.floor(raw.toDate().getTime() / 1000);
    return 0;
  };

  const resolveTxDetails = (tx: any): string => tx?.details || tx?.description || '';

  const getTxCategory = (tx: ProfileTransaction): 'draw' | 'lucky-bag' | 'betting' | 'recycle' | 'reward' | 'other' => {
    const sec = String(tx.section || '');
    const typ = String(tx.transactionType || (tx as any).type || '');
    if (sec === 'lucky-bag' || typ.startsWith('lucky_bag')) return 'lucky-bag';
    if (sec === 'draw' || typ === 'Draw') return 'draw';
    if (sec === 'betting' || sec === 'betting-direct') return 'betting';
    if (typ === 'QuickSell') return 'recycle';
    if (typ === 'Deposit' || typ === 'Reward' || typ === 'Refund' || sec === 'achievement' || sec === 'admin') return 'reward';
    return 'other';
  };

  const filteredSorted = useMemo(() => {
    if (!transactions) return [];
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        if (categoryFilter !== 'all' && getTxCategory(tx) !== categoryFilter) return false;
        if (q) {
          const text = `${translateDetails(resolveTxDetails(tx))} ${tx.section || ''} ${tx.transactionType || ''}`.toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => resolveTxDateSeconds(b) - resolveTxDateSeconds(a));
  }, [transactions, categoryFilter, searchQuery]);

  const visibleTx = useMemo(() => filteredSorted.slice(0, visibleLimit), [filteredSorted, visibleLimit]);

  const summaryStats = useMemo(() => {
    let diamondNet = 0;
    let pplusNet = 0;
    filteredSorted.forEach((tx) => {
      const amt = Number(tx.amount || 0);
      const cur = String(tx.currency || '');
      if (cur === 'p-point') pplusNet += amt;
      else if (cur !== 'free_ticket' && cur !== 'event_ticket') diamondNet += amt;
    });
    return { count: filteredSorted.length, diamondNet, pplusNet };
  }, [filteredSorted]);

  return (
    <div className="overflow-hidden">
      <div className="bg-black/25 border-b border-white/[0.07] py-4 px-5 sm:px-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
            <h2 className="text-base sm:text-lg font-bold text-white">帳務紀錄</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{summaryStats.count} 筆</span>
          </div>

          <div className="relative w-full sm:w-52 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(30);
              }}
              placeholder="搜尋紀錄..."
              className="h-8 pl-8 rounded-full bg-black/40 border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus-visible:ring-amber-300/40"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: '全部' },
            { id: 'draw', label: '抽卡' },
            { id: 'lucky-bag', label: '滿團福袋' },
            { id: 'recycle', label: '轉點' },
            { id: 'reward', label: '儲值 / 獎勵' },
            { id: 'other', label: '其他' },
          ].map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(tab.id as any);
                  setVisibleLimit(30);
                }}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer',
                  active
                    ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06]'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {isLoading ? (
          <div className="p-5 space-y-2.5">
            <Skeleton className="h-12 w-full rounded-xl bg-white/[0.04]" />
            <Skeleton className="h-12 w-full rounded-xl bg-white/[0.04]" />
            <Skeleton className="h-12 w-full rounded-xl bg-white/[0.04]" />
          </div>
        ) : visibleTx.length === 0 ? (
          <div className="py-14 text-center text-xs font-semibold text-slate-400">
            查無符合條件的帳務紀錄
          </div>
        ) : (
          visibleTx.map((tx) => {
            const cat = getTxCategory(tx);
            const dotCls =
              cat === 'draw' || cat === 'lucky-bag'
                ? 'bg-[#FDE68A]'
                : cat === 'recycle' || cat === 'reward'
                ? 'bg-emerald-400'
                : 'bg-slate-500';
            const displayDetails = translateDetails(resolveTxDetails(tx));
            const dateSec = resolveTxDateSeconds(tx);
            const isGameTx =
              Boolean((tx as any).provablyFair) ||
              tx.section === 'betting' ||
              tx.section === 'draw' ||
              tx.section === 'lucky-bag' ||
              (String(tx.section) === 'wish-pack' && String(tx.transactionType) !== 'Reward') ||
              (displayDetails &&
                (displayDetails.includes('拼卡') ||
                  displayDetails.includes('抽卡') ||
                  displayDetails.includes('連抽') ||
                  displayDetails.includes('福袋') ||
                  displayDetails.includes('許願自組卡包')));
            const amt = Number(tx.amount || 0);

            return (
              <div
                key={tx.id}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span className={cn('w-2 h-2 rounded-full mt-1.5 shrink-0', dotCls)} />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs sm:text-[13px] font-semibold text-slate-100 truncate" title={displayDetails}>
                      {displayDetails}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {dateSec ? format(new Date(dateSec * 1000), 'yyyy-MM-dd HH:mm') : '-'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {isGameTx && <TransactionFairnessModal transaction={tx} />}
                  <div
                    className={cn(
                      'font-mono tabular-nums text-sm font-black inline-flex items-center gap-1 min-w-[74px] justify-end',
                      amt > 0 ? 'text-emerald-400' : 'text-white'
                    )}
                  >
                    <span>
                      {amt > 0 ? '+' : ''}
                      {amt.toLocaleString()}
                    </span>
                    {tx.currency === 'p-point' ? (
                      <PPlusIcon className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    ) : (
                      <DiamondIcon className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {!isLoading && filteredSorted.length > visibleLimit && (
        <div className="p-4 border-t border-white/[0.06] flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVisibleLimit((prev) => prev + 30)}
            className="h-8 px-4 rounded-full border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-slate-200 cursor-pointer tabular-nums"
          >
            載入更多（尚餘 {filteredSorted.length - visibleLimit} 筆）
          </Button>
        </div>
      )}
    </div>
  );
}
