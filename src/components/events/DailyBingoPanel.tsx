'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import {
  Sparkles,
  Trophy,
  Clock,
  Dices,
  CheckCircle2,
  UserCheck,
  Loader2,
  ShieldCheck,
  Lock,
  RefreshCw,
  User,
  Phone,
  History,
  Grid3X3,
} from 'lucide-react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { DiamondIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  formatDrawTimeLabel,
  isValidBingoPhone,
  type DailyBingoConfig,
  type DailyBingoPickPublic,
} from '@/lib/daily-bingo';

interface PublicWinner {
  number: number;
  tierId: string;
  tierName: string;
  diamonds: number;
  displayName: string | null;
  memberCode: string | null;
  isMe: boolean;
}

interface RecentBingoDraw {
  dateStr: string;
  totalNumbers: number;
  pickedCount: number;
  drawSeedHash: string | null;
  matchedWinnersCount: number;
  winners: PublicWinner[];
}

interface BingoStatusResponse {
  success: boolean;
  dateStr: string;
  serverNowMs: number;
  taiwanHour: number;
  taiwanMinute: number;
  isOvernightOpen?: boolean;
  nextOpenMinutesRemaining?: number;
  config: DailyBingoConfig;
  status: 'upcoming' | 'open' | 'locked' | 'drawn';
  totalNumbers: number;
  pickedCount: number;
  picks: Record<string, DailyBingoPickPublic>;
  winners: PublicWinner[];
  recentDraws?: RecentBingoDraw[];
  drawSeedHash: string | null;
  myNumber: number | null;
  myWin: PublicWinner | null;
  isProfileComplete: boolean;
  myRealName: string;
  myPhone: string;
}

export function DailyBingoPanel() {
  const { user } = useUser();
  const { toast } = useToast();

  const [data, setData] = useState<BingoStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeRangeIdx, setActiveRangeIdx] = useState(0);
  const [inspectedNumber, setInspectedNumber] = useState<number | null>(null);
  const [pendingPickNumber, setPendingPickNumber] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewTab, setViewTab] = useState<'board' | 'history'>('board');
  const [selectedHistoryIdx, setSelectedHistoryIdx] = useState(0);
  const [onlyMatchedHistory, setOnlyMatchedHistory] = useState(false);

  // 姓名與電話補填欄位（未填寫過基本資料的會員可於此一步完成）
  const [realNameInput, setRealNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');

  const fetchStatus = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const headers: Record<string, string> = {};
        if (user) {
          const token = await user.getIdToken();
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch('/api/daily-bingo/status', { headers, cache: 'no-store' });
        const json = (await res.json()) as BingoStatusResponse;
        if (json?.success) {
          setData(json);
          if (json.myRealName && !realNameInput) setRealNameInput(json.myRealName);
          if (json.myPhone && !phoneInput) setPhoneInput(json.myPhone);
          // 若自己已選號，自動切到對應區間
          if (!silent && json.myNumber) {
            const idx = Math.floor((json.myNumber - 1) / 50);
            setActiveRangeIdx(Math.max(0, idx));
          }
        }
      } catch (err) {
        console.error('[DailyBingoPanel] fetchStatus error:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user]
  );

  useEffect(() => {
    fetchStatus(false);
  }, [fetchStatus]);

  const totalNumbers = data?.totalNumbers || 200;
  const ranges = useMemo(() => {
    const out: Array<{ start: number; end: number; label: string }> = [];
    for (let s = 1; s <= totalNumbers; s += 50) {
      const e = Math.min(totalNumbers, s + 49);
      out.push({ start: s, end: e, label: `${s}-${e}` });
    }
    return out;
  }, [totalNumbers]);

  const winnerByNumber = useMemo(() => {
    const m = new Map<number, PublicWinner>();
    (data?.winners || []).forEach((w) => m.set(w.number, w));
    return m;
  }, [data?.winners]);

  const activeRange = ranges[activeRangeIdx] || ranges[0] || { start: 1, end: 50, label: '1-50' };

  const handleCellClick = (num: number) => {
    if (!data) return;
    const picked = data.picks[String(num)];
    const winner = winnerByNumber.get(num);

    // 尚未到開放選號時間 -> 提示開放時間
    if (data.status === 'upcoming' && !picked && !winner) {
      toast({
        title: `尚未開放選號`,
        description: `每日 Bingo 將於今日 ${formatDrawTimeLabel(data.config.openHour, data.config.openMinute)} 準時開放選號，敬請期待！`,
      });
      return;
    }

    // 已被選走或已開獎/鎖盤 -> 檢視該號碼詳情（顯示玩家名稱與會員編號）
    if (picked || winner || data.status !== 'open' || data.myNumber !== null) {
      setPendingPickNumber(null);
      setInspectedNumber(num);
      return;
    }

    // 未登入提示
    if (!user) {
      toast({
        title: '請先登入會員',
        description: '登入並完成姓名與電話設定後，即可免費選 1 個幸運號碼！',
      });
      return;
    }

    // 空號 -> 選中待確認
    setInspectedNumber(null);
    setPendingPickNumber(num);
  };

  const handleRandomPick = () => {
    if (!data || data.status !== 'open' || data.myNumber !== null) return;
    if (!user) {
      toast({
        title: '請先登入會員',
        description: '登入會員即可免費隨機選號參加每晚 21:00 Bingo 開獎！',
      });
      return;
    }
    const available: number[] = [];
    for (let n = 1; n <= totalNumbers; n++) {
      if (!data.picks[String(n)]) available.push(n);
    }
    if (available.length === 0) {
      toast({
        title: `今日 ${totalNumbers} 個號碼已全數額滿`,
        description: `明日 ${formatDrawTimeLabel(data.config.openHour, data.config.openMinute)} 準時開放新一期搶號！`,
      });
      return;
    }
    const chosen = available[Math.floor(Math.random() * available.length)];
    setActiveRangeIdx(Math.floor((chosen - 1) / 50));
    setInspectedNumber(null);
    setPendingPickNumber(chosen);
  };

  const handleConfirmPick = async () => {
    if (!user || !data || !pendingPickNumber || submitting) return;

    const needProfile = data.config.requireNameAndPhone && !data.isProfileComplete;
    const trimmedName = realNameInput.trim();
    const trimmedPhone = phoneInput.trim();

    if (needProfile) {
      if (trimmedName.length < 2) {
        toast({
          variant: 'destructive',
          title: '請填寫真實姓名',
          description: '完成姓名與電話後即可免費選號（至少 2 個字）。',
        });
        return;
      }
      if (!isValidBingoPhone(trimmedPhone)) {
        toast({
          variant: 'destructive',
          title: '請填寫正確手機／電話',
          description: '請輸入 9～12 碼數字電話（例如 0912345678）。',
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/daily-bingo/pick', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          number: pendingPickNumber,
          ...(needProfile ? { realName: trimmedName, phone: trimmedPhone } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || '選號失敗，請改選其他號碼。');
      }

      confetti({
        particleCount: 45,
        spread: 60,
        origin: { y: 0.65 },
      });

      toast({
        title: `🎯 成功鎖定第 ${json.number} 號！`,
        description: `每晚 ${formatDrawTimeLabel(data.config.drawHour, data.config.drawMinute)} 準時開獎，中獎鑽石將自動匯入您的帳戶！`,
      });
      setPendingPickNumber(null);
      setInspectedNumber(json.number);
      await fetchStatus(true);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '選號失敗',
        description: err?.message || '請稍後再試',
      });
      await fetchStatus(true);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#FDE68A]" />
        <span>讀取號碼中...</span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-xs text-slate-400">暫時無法載入每日 Bingo 資料</p>
        <button
          type="button"
          onClick={() => fetchStatus(false)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-400/10 px-4 py-2 text-xs font-bold text-[#FDE68A] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 重新整理
        </button>
      </div>
    );
  }

  if (!data.config.enabled) {
    return (
      <div className="py-14 text-center space-y-2">
        <Lock className="w-8 h-8 text-amber-300/50 mx-auto" />
        <p className="text-sm font-bold text-white">每日 Bingo 維護中</p>
        <p className="text-xs text-slate-400">敬請期待下一期開放！</p>
      </div>
    );
  }

  const openTimeText = formatDrawTimeLabel(data.config.openHour, data.config.openMinute);
  const drawTimeText = formatDrawTimeLabel(data.config.drawHour, data.config.drawMinute);
  const isOvernightOpen =
    data.isOvernightOpen ??
    data.config.openHour * 60 + data.config.openMinute >
      data.config.drawHour * 60 + data.config.drawMinute;
  const minsUntilNextOpen =
    typeof data.nextOpenMinutesRemaining === 'number'
      ? Math.max(0, data.nextOpenMinutesRemaining)
      : Math.max(
          0,
          data.config.openHour * 60 + data.config.openMinute - (data.taiwanHour * 60 + data.taiwanMinute)
        );
  const untilOpenLabel =
    minsUntilNextOpen >= 60
      ? `${Math.floor(minsUntilNextOpen / 60)} 小時 ${minsUntilNextOpen % 60} 分`
      : `${minsUntilNextOpen} 分鐘`;
  const cutoffTotalMin = Math.max(
    0,
    data.config.drawHour * 60 + data.config.drawMinute - data.config.cutoffMinutesBeforeDraw
  );
  const cutoffTimeText = formatDrawTimeLabel(
    Math.floor(cutoffTotalMin / 60),
    cutoffTotalMin % 60
  );
  const inspectedPick = inspectedNumber ? data.picks[String(inspectedNumber)] : null;
  const inspectedWin = inspectedNumber ? winnerByNumber.get(inspectedNumber) : null;
  const needInlineProfile = Boolean(
    user && data.config.requireNameAndPhone && !data.isProfileComplete && !data.myNumber && data.status === 'open'
  );
  const recentDraws = data.recentDraws || [];
  const activeHistoryDraw = recentDraws[selectedHistoryIdx] || recentDraws[0] || null;
  const displayedHistoryWinners = activeHistoryDraw
    ? onlyMatchedHistory
      ? activeHistoryDraw.winners.filter((w) => Boolean(w.displayName))
      : activeHistoryDraw.winners
    : [];

  return (
    <div className="space-y-3">
      {/* 0. 頂部檢視切換（本期選號盤 × 近 3 期開獎名單） */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/50 p-1 border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setViewTab('board')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer',
            viewTab === 'board'
              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm'
              : 'text-slate-400 hover:text-white'
          )}
        >
          <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">本期選號（{data.dateStr.slice(5)}）</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setViewTab('history');
            setSelectedHistoryIdx(0);
          }}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer',
            viewTab === 'history'
              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-sm'
              : 'text-slate-400 hover:text-white'
          )}
        >
          <History className="w-3.5 h-3.5 shrink-0" />
          <span>近 3 期開獎名單</span>
          {recentDraws.length > 0 && (
            <span
              className={cn(
                'px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums',
                viewTab === 'history' ? 'bg-[#120d02]/15 text-[#120d02]' : 'bg-white/[0.08] text-amber-200'
              )}
            >
              {recentDraws.length}
            </span>
          )}
        </button>
      </div>

      {viewTab === 'history' ? (
        <div className="space-y-3">
          {recentDraws.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-black/40 py-12 px-4 text-center space-y-2">
              <Trophy className="w-8 h-8 text-amber-300/40 mx-auto" />
              <p className="text-sm font-bold text-slate-200">尚無歷史開獎紀錄</p>
              <p className="text-xs text-slate-400">每晚 {drawTimeText} 開獎後將自動收錄最近 3 期中獎號碼與名單。</p>
            </div>
          ) : (
            <>
              {/* 最近 3 期日期頁籤 */}
              <div className="grid grid-cols-3 gap-1.5">
                {recentDraws.map((draw, idx) => {
                  const isActive = idx === selectedHistoryIdx;
                  return (
                    <button
                      key={draw.dateStr}
                      type="button"
                      onClick={() => setSelectedHistoryIdx(idx)}
                      className={cn(
                        'rounded-xl border px-2.5 py-2 text-left transition cursor-pointer',
                        isActive
                          ? 'border-amber-300/60 bg-gradient-to-b from-amber-400/[0.15] to-white/[0.03]'
                          : 'border-white/[0.08] bg-white/[0.025] hover:border-amber-300/35'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={cn('text-xs font-black font-mono tabular-nums', isActive ? 'text-[#FDE68A]' : 'text-slate-200')}>
                          {draw.dateStr.slice(5)}
                        </span>
                        {idx === 0 && (
                          <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-amber-400/20 text-[#FDE68A]">
                            最新
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums truncate">
                        {draw.matchedWinnersCount} 人中獎 · {draw.pickedCount}/{draw.totalNumbers} 號
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeHistoryDraw && (
                <div className="rounded-xl border border-amber-300/25 bg-black/45 p-3 space-y-3">
                  {/* 期別摘要 + 篩選切換 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
                    <div className="space-y-0.5">
                      <div className="text-xs font-black text-[#FDE68A] flex items-center gap-1.5 tabular-nums">
                        <Trophy className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeHistoryDraw.dateStr} 開獎結果</span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 tabular-nums">
                        共 {activeHistoryDraw.pickedCount} / {activeHistoryDraw.totalNumbers} 人參與 ·{' '}
                        <span className="text-emerald-300 font-bold">{activeHistoryDraw.matchedWinnersCount} 人中獎</span>
                      </div>
                    </div>

                    <div className="inline-flex items-center rounded-lg bg-black/50 p-0.5 border border-white/[0.08] text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setOnlyMatchedHistory(false)}
                        className={cn(
                          'px-2 py-1 rounded-md font-bold transition cursor-pointer tabular-nums',
                          !onlyMatchedHistory ? 'bg-amber-400/20 text-[#FDE68A]' : 'text-slate-400 hover:text-white'
                        )}
                      >
                        全部獎號 ({activeHistoryDraw.winners.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnlyMatchedHistory(true)}
                        className={cn(
                          'px-2 py-1 rounded-md font-bold transition cursor-pointer tabular-nums',
                          onlyMatchedHistory ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
                        )}
                      >
                        中獎名單 ({activeHistoryDraw.matchedWinnersCount})
                      </button>
                    </div>
                  </div>

                  {/* 中獎號碼與中獎玩家列表 */}
                  {displayedHistoryWinners.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      本期所有開出獎號皆為空號流局，可切換「全部獎號」檢視開出號碼。
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[300px] overflow-y-auto pr-0.5">
                      {displayedHistoryWinners.map((w, wIdx) => {
                        const isMatched = Boolean(w.displayName);
                        return (
                          <div
                            key={`${activeHistoryDraw.dateStr}-${w.number}-${wIdx}`}
                            className={cn(
                              'rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums',
                              w.isMe
                                ? 'border-emerald-400/60 bg-emerald-500/15'
                                : isMatched
                                ? 'border-amber-300/40 bg-amber-400/[0.08]'
                                : 'border-white/[0.06] bg-white/[0.02]'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={cn(
                                  'inline-flex h-6 min-w-[34px] items-center justify-center rounded-md font-mono text-[11px] font-black shrink-0',
                                  w.isMe
                                    ? 'bg-emerald-400 text-[#052e16]'
                                    : isMatched
                                    ? 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                                    : 'bg-white/[0.06] text-slate-300'
                                )}
                              >
                                #{w.number}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className={cn('text-[11px] font-bold', isMatched ? 'text-white' : 'text-slate-300')}>
                                    {w.tierName}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-cyan-300">
                                    {w.diamonds}
                                    <DiamondIcon className="w-2.5 h-2.5" />
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="text-right min-w-0 shrink-0">
                              {isMatched ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className={cn('text-[11px] font-bold truncate max-w-[110px]', w.isMe ? 'text-emerald-300' : 'text-[#FDE68A]')}>
                                    {w.isMe ? `🎉 ${w.displayName}` : w.displayName}
                                  </span>
                                  {w.memberCode && (
                                    <span className="text-[9.5px] font-mono text-slate-400">
                                      {w.memberCode}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[10.5px] text-slate-500">空號流局</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {activeHistoryDraw.drawSeedHash && (
                    <div className="pt-1.5 border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-400" />
                        <span>SHA-256 密碼學開獎紀錄</span>
                      </span>
                      <span className="font-mono">{activeHistoryDraw.drawSeedHash.slice(0, 14)}…</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
      <>
      {/* 1. 本期鑽石獎池一覽 */}
      <div className="grid grid-cols-4 gap-1.5">
        {data.config.prizes.map((tier, idx) => (
          <div
            key={tier.id}
            className={cn(
              'rounded-xl border px-2 py-2 text-center tabular-nums',
              idx === 0
                ? 'border-amber-300/55 bg-gradient-to-b from-amber-400/[0.16] to-amber-400/[0.04]'
                : 'border-white/[0.09] bg-white/[0.03]'
            )}
          >
            <div
              className={cn(
                'text-[10px] font-bold',
                idx === 0 ? 'text-[#FDE68A]' : 'text-slate-400'
              )}
            >
              {tier.tierName} · {tier.count}名
            </div>
            <div className="mt-0.5 flex items-center justify-center gap-0.5">
              <DiamondIcon className="w-3 h-3 text-cyan-300 shrink-0" />
              <span
                className={cn(
                  'text-sm sm:text-base font-black leading-none',
                  idx === 0 ? 'text-[#FDE68A]' : 'text-white'
                )}
              >
                {tier.diamonds}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 2. 期數狀態與參與人數列 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/[0.08] px-3 py-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-slate-300">
          <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>
            {isOvernightOpen ? '每晚' : '每日'}{' '}
            <strong className="text-[#FDE68A] tabular-nums">{openTimeText}</strong> 開放搶號
            <span className="text-slate-500 mx-1">·</span>
            <strong className="text-[#FDE68A] tabular-nums">{drawTimeText}</strong> 開獎
            <span className="text-slate-500 mx-1">·</span>
            固定機率 <strong className="text-white tabular-nums">1/{totalNumbers}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-bold text-amber-200 tabular-nums">
            已搶 {data.pickedCount} / {totalNumbers} 號
          </span>
          <button
            type="button"
            onClick={() => fetchStatus(true)}
            disabled={refreshing}
            title="重新整理盤面"
            className="text-slate-400 hover:text-amber-200 transition cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* 3. 個人狀態橫幅（未開放倒數 / 截單鎖盤 / 中獎慶祝 / 已選號 / 未登入 / 補填姓名電話） */}
      {data.status === 'upcoming' ? (
        <div className="rounded-xl border border-amber-300/45 bg-gradient-to-r from-amber-400/[0.14] via-amber-400/[0.06] to-black/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-[#FDE68A] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-black text-[#FDE68A] tabular-nums">
                今日 {openTimeText} 準時開放選號（剩餘 {untilOpenLabel}）
              </div>
              <div className="text-[11px] text-slate-300">
                開放後免費選 1 號，每晚 {drawTimeText} 準時開獎送鑽石！
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[10px] font-bold text-[#FDE68A] shrink-0">
            即將開放
          </span>
        </div>
      ) : data.status === 'locked' && !data.myNumber ? (
        <div className="rounded-xl border border-white/[0.12] bg-white/[0.03] px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-200">
            <Lock className="w-4 h-4 text-amber-300 shrink-0" />
            <span>本期已截止選號，將於 <strong className="text-[#FDE68A] tabular-nums">{drawTimeText}</strong> 準時開獎</span>
          </div>
          <span className="text-[10.5px] text-slate-400 shrink-0">{isOvernightOpen ? `今晚 ${openTimeText} 開下期` : `明日 ${openTimeText} 開放`}</span>
        </div>
      ) : data.myWin ? (
        <div className="rounded-xl border border-amber-300/65 bg-gradient-to-r from-amber-400/20 via-amber-300/10 to-emerald-500/15 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-5 h-5 text-[#FDE68A] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-black text-[#FDE68A]">
                🎉 恭喜您！第 {data.myWin.number} 號喜中【{data.myWin.tierName}】
              </div>
              <div className="text-[11px] text-emerald-300 font-semibold">
                +{data.myWin.diamonds} 鑽石已自動匯入您的帳戶！
              </div>
            </div>
          </div>
        </div>
      ) : data.myNumber ? (
        <div className="rounded-xl border border-amber-300/40 bg-amber-400/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#FDE68A] shrink-0" />
            <span className="text-slate-200">
              本期已鎖定{' '}
              <strong className="text-[#FDE68A] text-sm font-black tabular-nums">
                第 {data.myNumber} 號
              </strong>
            </span>
          </div>
          <span className="text-[10.5px] text-slate-400 tabular-nums">
            {data.status === 'drawn' ? '本期未中獎，下期再拚！' : `${data.dateStr} ${drawTimeText} 自動開獎`}
          </span>
        </div>
      ) : !user ? (
        <div className="rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-300">
            登入並填寫姓名＋電話，即可免費選 1 號拚 {data.config.prizes[0]?.diamonds ?? 300} 鑽！
          </span>
          <Link
            href="/login"
            className="rounded-lg bg-gradient-to-r from-[#FDE68A] to-amber-400 px-3 py-1 text-[11px] font-black text-[#120d02] shrink-0"
          >
            前往登入
          </Link>
        </div>
      ) : needInlineProfile ? (
        <div className="rounded-xl border border-amber-300/40 bg-amber-400/[0.07] p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>先填寫姓名與電話，即可點選下方 1～{totalNumbers} 號免費參加！</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="真實姓名（例如：王小明）"
                value={realNameInput}
                onChange={(e) => setRealNameInput(e.target.value)}
                className="w-full h-9 rounded-lg border border-white/15 bg-black/50 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/70"
              />
            </div>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                inputMode="tel"
                placeholder="手機號碼（例如：0912345678）"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="w-full h-9 rounded-lg border border-white/15 bg-black/50 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/70 tabular-nums"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* 4. 開獎結果總覽（21:00 已開獎時顯示） */}
      {data.status === 'drawn' && data.winners.length > 0 && (
        <div className="rounded-xl border border-amber-300/35 bg-black/50 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
            <span className="font-black text-[#FDE68A] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" />
              本期開獎中獎號碼（{data.dateStr}）
            </span>
            <span className="text-[10px] text-slate-400 tabular-nums">
              {isOvernightOpen && minsUntilNextOpen > 0
                ? `剩餘 ${untilOpenLabel} · ${openTimeText} 開放下期搶號`
                : `共 ${data.winners.filter((w) => Boolean(w.displayName)).length} 人中獎`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.winners.map((w) => (
              <button
                key={`${w.tierId}-${w.number}`}
                type="button"
                onClick={() => {
                  setActiveRangeIdx(Math.floor((w.number - 1) / 50));
                  setInspectedNumber(w.number);
                }}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold tabular-nums cursor-pointer transition',
                  w.isMe
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : w.displayName
                    ? 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]'
                    : 'border-white/10 bg-white/[0.03] text-slate-400'
                )}
              >
                <span className="font-black">#{w.number}</span>
                <span className="text-[9.5px] opacity-85">{w.tierName}</span>
                <span className="text-cyan-300">{w.diamonds}💎</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 5. 點擊號碼後的確認條／玩家檢視條 */}
      {pendingPickNumber !== null && (
        <div className="rounded-xl border border-amber-300/65 bg-gradient-to-r from-amber-400/[0.16] via-amber-400/[0.08] to-black/50 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-black text-[#FDE68A] tabular-nums">
              確定免費選擇第 {pendingPickNumber} 號？
            </div>
            <div className="text-[10.5px] text-slate-300">
              每人每日限選 1 號，鎖定後不可更改
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setPendingPickNumber(null)}
              className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmPick}
              className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3.5 py-1.5 text-xs font-black text-[#120d02] shadow hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>確認選號</span>
            </button>
          </div>
        </div>
      )}

      {inspectedNumber !== null && pendingPickNumber === null && (
        <div className="rounded-xl border border-white/[0.12] bg-black/55 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-black text-[#FDE68A] tabular-nums mr-2">
              第 {inspectedNumber} 號
            </span>
            {inspectedPick ? (
              <span className="text-slate-200">
                藏家 <strong className="text-white">{inspectedPick.displayName}</strong>
                <span className="ml-1.5 text-[10.5px] font-mono text-amber-200/80">
                  ({inspectedPick.memberCode})
                </span>
              </span>
            ) : (
              <span className="text-slate-400">尚未有人選中（空號）</span>
            )}
            {inspectedWin && (
              <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 px-2 py-0.5 text-[10px] font-black text-[#FDE68A]">
                🏆 {inspectedWin.tierName} {inspectedWin.diamonds}💎
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setInspectedNumber(null)}
            className="text-[10.5px] text-slate-400 hover:text-white shrink-0 cursor-pointer"
          >
            關閉
          </button>
        </div>
      )}

      {/* 6. 區間切換分頁（1-50 / 51-100 / 101-150 / 151-200）+ 隨機選號 */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 flex-1 rounded-xl bg-black/45 p-1 border border-white/[0.08]">
          {ranges.map((r, idx) => (
            <button
              key={r.label}
              type="button"
              onClick={() => setActiveRangeIdx(idx)}
              className={cn(
                'flex-1 rounded-lg py-1.5 text-[11px] font-bold tabular-nums transition cursor-pointer',
                activeRangeIdx === idx
                  ? 'bg-amber-400/20 text-[#FDE68A] border border-amber-300/45'
                  : 'text-slate-400 hover:text-white'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>

        {data.status === 'open' && !data.myNumber && (
          <button
            type="button"
            onClick={handleRandomPick}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-300/40 bg-amber-400/12 hover:bg-amber-400/20 px-2.5 py-2 text-[11px] font-bold text-[#FDE68A] transition shrink-0 cursor-pointer"
            title="隨機幫我挑一個空號"
          >
            <Dices className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">隨機</span>
          </button>
        )}
      </div>

      {/* 7. 50 格數字盤面（每頁 50 號，點擊空號可選、點擊已選號可看玩家名稱與會員編號） */}
      <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
        {Array.from(
          { length: activeRange.end - activeRange.start + 1 },
          (_, i) => activeRange.start + i
        ).map((num) => {
          const picked = data.picks[String(num)];
          const isMine = data.myNumber === num;
          const isPending = pendingPickNumber === num;
          const isInspected = inspectedNumber === num;
          const winInfo = winnerByNumber.get(num);

          return (
            <button
              key={num}
              type="button"
              onClick={() => handleCellClick(num)}
              className={cn(
                'relative h-9 sm:h-9 rounded-lg border text-xs font-black tabular-nums transition-all cursor-pointer flex items-center justify-center select-none',
                winInfo
                  ? 'border-amber-300 bg-gradient-to-b from-amber-300/35 to-amber-500/15 text-[#FFFBEB] ring-1 ring-amber-300/70 shadow-[0_0_12px_rgba(251,191,36,0.35)]'
                  : isMine
                  ? 'border-amber-200 bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_12px_rgba(251,191,36,0.35)]'
                  : isPending
                  ? 'border-amber-300 bg-amber-400/25 text-[#FDE68A] scale-105'
                  : picked
                  ? isInspected
                    ? 'border-amber-300/70 bg-white/[0.1] text-amber-200'
                    : 'border-white/[0.06] bg-white/[0.06] text-slate-400 hover:border-amber-300/40 hover:text-slate-200'
                  : 'border-white/[0.1] bg-white/[0.025] text-slate-200 hover:border-amber-300/60 hover:bg-amber-400/[0.1] hover:text-[#FDE68A]'
              )}
              title={
                picked
                  ? `第 ${num} 號：${picked.displayName} (${picked.memberCode})`
                  : `第 ${num} 號（可選擇）`
              }
            >
              <span>{num}</span>
              {/* 已佔格右上角小金點（方便一眼看出哪些號碼已被搶走，點擊看玩家） */}
              {picked && !isMine && !winInfo && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-400/75" />
              )}
              {winInfo && (
                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-300 text-[#120d02] text-[8px] font-black flex items-center justify-center shadow">
                  ★
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 8. 底部規則說明 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] text-slate-400 border-t border-white/[0.07]">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{isOvernightOpen ? '每晚' : '每日'} {openTimeText} 開放搶號・{cutoffTimeText} 截單・{drawTimeText} 準時開獎（點擊金點可看玩家）</span>
        </span>
        {data.drawSeedHash && (
          <span className="font-mono text-[9.5px] text-slate-500">
            SHA-256: {data.drawSeedHash.slice(0, 10)}…
          </span>
        )}
      </div>
      </>
      )}
    </div>
  );
}
