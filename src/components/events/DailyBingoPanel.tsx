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

interface BingoStatusResponse {
  success: boolean;
  dateStr: string;
  serverNowMs: number;
  taiwanHour: number;
  taiwanMinute: number;
  config: DailyBingoConfig;
  status: 'open' | 'locked' | 'drawn';
  totalNumbers: number;
  pickedCount: number;
  picks: Record<string, DailyBingoPickPublic>;
  winners: PublicWinner[];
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
      toast({ title: `今日 ${totalNumbers} 個號碼已全數額滿`, description: '明日 00:00 準時開放新一期搶號！' });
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

  const drawTimeText = formatDrawTimeLabel(data.config.drawHour, data.config.drawMinute);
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

  return (
    <div className="space-y-3">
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
            每晚 <strong className="text-[#FDE68A] tabular-nums">{drawTimeText}</strong> 開獎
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

      {/* 3. 個人狀態橫幅（中獎慶祝 / 已選號 / 未登入 / 補填姓名電話） */}
      {data.myWin ? (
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
              今日已鎖定{' '}
              <strong className="text-[#FDE68A] text-sm font-black tabular-nums">
                第 {data.myNumber} 號
              </strong>
            </span>
          </div>
          <span className="text-[10.5px] text-slate-400">
            {data.status === 'drawn' ? '本期未中獎，明日再拚！' : `${drawTimeText} 自動開獎入帳`}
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
          <div className="flex items-center justify-between text-xs">
            <span className="font-black text-[#FDE68A] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" />
              今日開獎中獎號碼（{data.dateStr}）
            </span>
            <span className="text-[10px] text-slate-400 tabular-nums">
              共 {data.winners.filter((w) => Boolean(w.displayName)).length} 人中獎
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
          <span>點擊已佔格（有金點）可查看玩家名稱・{cutoffTimeText} 截單・{drawTimeText} 準時開獎</span>
        </span>
        {data.drawSeedHash && (
          <span className="font-mono text-[9.5px] text-slate-500">
            SHA-256: {data.drawSeedHash.slice(0, 10)}…
          </span>
        )}
      </div>
    </div>
  );
}
