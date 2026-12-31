'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Trophy, RefreshCw, Gem, AlertCircle } from 'lucide-react';
import { collection, query, limit, getDocs } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DiamondIcon } from '@/components/icons';
import { MemberLevelCrown } from '@/components/member-level-crown';
import { cn } from '@/lib/utils';

interface LeaderboardEntry {
  id: string;
  username: string;
  userLevel: string;
  totalSpent: number;
  achievementPoints: number;
  claimedAchievementsCount: number;
}

export interface LeaderboardDialogProps {
  children: React.ReactNode;
  currentUser?: { id: string; username: string; userLevel: string; totalSpent: number; claimedCount: number } | null;
  isUserAdmin?: boolean;
}

export function LeaderboardDialog({
  children,
  currentUser,
  isUserAdmin,
}: LeaderboardDialogProps) {
  const firestore = useFirestore();
  const [open, setOpen] = useState(false);
  const [spendingRanking, setSpendingRanking] = useState<LeaderboardEntry[]>([]);
  const [mySpendingRank, setMySpendingRank] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (currentUser?.id) params.set('uid', currentUser.id);
      if (forceRefresh) params.set('refresh', '1');

      const res = await fetch(`/api/leaderboard?${params.toString()}`);
      const data = await res.json().catch(() => ({}));

      let spendList: LeaderboardEntry[] = Array.isArray(data?.spendingRanking) ? data.spendingRanking : [];

      if (spendList.length === 0 && firestore && isUserAdmin) {
        try {
          const snap = await getDocs(query(collection(firestore, 'users'), limit(100)));
          const entries: LeaderboardEntry[] = snap.docs.map((d) => {
            const u = d.data() || {};
            return {
              id: d.id,
              username: String(u.username || u.displayName || '匿名收藏家'),
              userLevel: String(u.userLevel || '新手收藏家'),
              totalSpent: Math.max(0, Number(u.totalSpent) || 0),
              achievementPoints: Math.max(0, Number(u.achievementPoints) || 0),
              claimedAchievementsCount: Array.isArray(u.claimedAchievements) ? u.claimedAchievements.length : 0,
            };
          });
          spendList = [...entries].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 20);
        } catch {
          // ignore client fallback errors
        }
      }

      setSpendingRanking(spendList);

      const spendRank = currentUser?.id ? (spendList.findIndex((u) => u.id === currentUser.id) + 1 || data?.myRanks?.spending || null) : null;
      setMySpendingRank(spendRank);
    } catch {
      setLoadError('排行榜暫時無法載入，請稍後重試。');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, firestore, isUserAdmin]);

  useEffect(() => {
    if (!open) return;
    fetchLeaderboard(false);
  }, [open, fetchLeaderboard]);

  const currentList = spendingRanking;
  const topThree = currentList.slice(0, 3);
  const restList = currentList.slice(3);
  const podiumOrder = [
    topThree[1] ? { entry: topThree[1], rank: 2 } : null,
    topThree[0] ? { entry: topThree[0], rank: 1 } : null,
    topThree[2] ? { entry: topThree[2], rank: 3 } : null,
  ].filter(Boolean) as Array<{ entry: LeaderboardEntry; rank: 1 | 2 | 3 }>;

  const renderScore = (u: LeaderboardEntry) => (
    <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-white">
      <span>{(u.totalSpent || 0).toLocaleString()}</span>
      <DiamondIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
    </span>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="w-[calc(100vw-24px)] sm:w-full max-w-2xl max-h-[88dvh] overflow-hidden rounded-2xl bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/25 border-t-2 border-t-amber-300/70 p-0 gap-0 flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-white">
        <DialogHeader className="p-5 sm:p-6 pb-4 bg-black/40 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center justify-between gap-3 pr-8">
            <div className="flex items-center gap-3">
              <div className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
              <div className="text-left">
                <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl font-black font-headline tracking-wider text-white">
                  <Trophy className="h-5 w-5 text-[#FDE68A]" />
                  榮耀排行榜殿堂
                </DialogTitle>
                <DialogDescription className="text-slate-400 text-xs mt-0.5">
                  全站 Top 20 頂尖藏家即時榜單
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isLoading}
              onClick={() => fetchLeaderboard(true)}
              className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-slate-300 hover:text-[#FDE68A] cursor-pointer shrink-0"
              title="重新整理榜單"
            >
              <RefreshCw className={cn('w-3.5 h-3.5 mr-1', isLoading && 'animate-spin')} />
              更新
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 flex flex-col overflow-hidden min-h-0">
          <div className="flex items-center justify-center gap-1.5 h-11 bg-black/40 border-b border-white/[0.08] px-4 shrink-0 text-xs font-bold text-[#FDE68A]">
            <Gem className="h-3.5 w-3.5 text-cyan-300" />
            <span>消費實力榜</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-0">
            {isLoading ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <Skeleton className="h-32 rounded-2xl bg-white/[0.04]" />
                  <Skeleton className="h-36 rounded-2xl bg-amber-400/[0.06]" />
                  <Skeleton className="h-32 rounded-2xl bg-white/[0.04]" />
                </div>
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-xl bg-white/[0.04]" />
                ))}
              </div>
            ) : loadError ? (
              <div className="py-12 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
                <p className="text-sm font-bold text-slate-300">{loadError}</p>
                <Button size="sm" variant="outline" onClick={() => fetchLeaderboard(true)} className="rounded-xl border-amber-300/40 text-[#FDE68A]">
                  重新載入
                </Button>
              </div>
            ) : currentList.length === 0 ? (
              <div className="py-14 text-center space-y-2.5">
                <Trophy className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-slate-300">目前暫無上榜紀錄</p>
                <p className="text-xs text-slate-500">抽卡消費後即可角逐全站消費實力榜！</p>
              </div>
            ) : (
              <>
                {podiumOrder.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:gap-3 items-end pt-2">
                    {podiumOrder.map(({ entry, rank }) => {
                      const isFirst = rank === 1;
                      const isMe = currentUser?.id === entry.id;
                      return (
                        <div
                          key={entry.id}
                          className={cn(
                            'relative rounded-2xl p-3 sm:p-3.5 border flex flex-col items-center text-center gap-2 transition-colors',
                            isFirst
                              ? 'bg-gradient-to-b from-amber-400/[0.15] via-[#0a0f1c] to-[#0a0f1c] border-amber-300/55 shadow-[0_12px_32px_rgba(245,158,11,0.16)] pb-4'
                              : rank === 2
                                ? 'bg-white/[0.04] border-slate-300/25'
                                : 'bg-white/[0.03] border-amber-600/30'
                          )}
                        >
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-mono font-black border',
                              isFirst
                                ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent'
                                : rank === 2
                                  ? 'bg-slate-300/15 text-slate-200 border-slate-300/30'
                                  : 'bg-amber-700/25 text-amber-300 border-amber-500/35'
                            )}
                          >
                            NO.{rank}
                          </span>
                          <MemberLevelCrown level={entry.userLevel} size={isFirst ? 'md' : 'sm'} />
                          <div className="min-w-0 w-full space-y-0.5">
                            <p className="text-xs sm:text-sm font-black text-white truncate">
                              {entry.username}
                              {isMe && <span className="ml-1 text-[10px] text-[#FDE68A]">(我)</span>}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">{entry.userLevel}</p>
                          </div>
                          <div className="text-xs sm:text-sm">{renderScore(entry)}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {restList.length > 0 && (
                  <div className="space-y-2">
                    {restList.map((u, idx) => {
                      const rank = idx + 4;
                      const isMe = currentUser?.id === u.id;
                      return (
                        <div
                          key={u.id}
                          className={cn(
                            'flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors',
                            isMe
                              ? 'bg-amber-400/[0.1] border-amber-300/45'
                              : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.05]'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="w-7 text-center font-mono tabular-nums font-black text-sm text-slate-400 shrink-0">
                              {rank}
                            </span>
                            <MemberLevelCrown level={u.userLevel} size="sm" />
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-white truncate">
                                {u.username}
                                {isMe && <span className="ml-1.5 text-[10px] font-black text-[#FDE68A]">(我)</span>}
                              </p>
                              <span className="text-[10px] text-slate-400">{u.userLevel}</span>
                            </div>
                          </div>
                          <div className="shrink-0 text-sm">{renderScore(u)}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {currentUser && (
          <div className="px-5 py-3.5 bg-black/50 border-t border-amber-300/20 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-300/40 text-xs font-mono font-black text-[#FDE68A] tabular-nums shrink-0">
                {mySpendingRank ? `第 ${mySpendingRank} 名` : '未進前 20'}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{currentUser.username}（我的成績）</p>
                <p className="text-[10px] text-slate-400">{currentUser.userLevel}</p>
              </div>
            </div>
            <div className="text-sm shrink-0">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-white">
                <span>{currentUser.totalSpent.toLocaleString()}</span>
                <DiamondIcon className="w-3.5 h-3.5 text-cyan-300" />
              </span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
