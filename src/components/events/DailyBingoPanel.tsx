'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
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
  Star,
  X,
  Share2,
  Download,
  Copy,
} from 'lucide-react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { DiamondIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { generateBingoShareImage } from '@/lib/bingo-share-image';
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
  const [generatingShare, setGeneratingShare] = useState(false);
  const [sharePreview, setSharePreview] = useState<{
    dataUrl: string;
    blob: Blob;
    dateStr: string;
  } | null>(null);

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

      import('canvas-confetti')
        .then(({ default: confetti }) => {
          confetti({
            particleCount: 45,
            spread: 60,
            origin: { y: 0.65 },
          });
        })
        .catch(() => {});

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
      <div className="space-y-3 py-1">
        {/* 讀取骨架屏：維持彈窗高度不跳動，並保留「讀取號碼中...」提示 */}
        <div className="flex items-center justify-between gap-2">
          <div className="h-7 w-40 rounded-full bg-white/[0.05] animate-pulse" />
          <div className="h-7 w-36 rounded-full bg-white/[0.05] animate-pulse" />
        </div>
        <div className="h-[68px] rounded-xl border border-white/[0.06] bg-white/[0.03] animate-pulse" />
        <div className="rounded-xl border border-white/[0.06] bg-[#070b14]/70 py-14 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#FDE68A]" />
          <span className="font-medium tracking-wide">讀取號碼中...</span>
        </div>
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
  const matchedHistoryWinners = activeHistoryDraw
    ? activeHistoryDraw.winners.filter((w) => Boolean(w.displayName))
    : [];

  const handleOpenShareImage = async (draw: RecentBingoDraw) => {
    if (generatingShare) return;
    setGeneratingShare(true);
    try {
      const { dataUrl, blob } = await generateBingoShareImage(draw);
      setSharePreview({ dataUrl, blob, dateStr: draw.dateStr });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '圖片產生失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setGeneratingShare(false);
    }
  };

  const handleDownloadShareImage = () => {
    if (!sharePreview) return;
    const link = document.createElement('a');
    link.href = sharePreview.dataUrl;
    link.download = `P-Carder-Bingo-${sharePreview.dateStr}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: '已下載開獎結果圖片' });
  };

  const handleShareOrCopyImage = async () => {
    if (!sharePreview) return;
    const file = new File([sharePreview.blob], `P-Carder-Bingo-${sharePreview.dateStr}.png`, {
      type: 'image/png',
    });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: `P+Carder ${sharePreview.dateStr} 每日 Bingo 開獎結果`,
          files: [file],
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof ClipboardItem !== 'undefined'
    ) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': sharePreview.blob })]);
        toast({
          title: '已複製開獎圖片',
          description: '可直接至 LINE、Discord 或群組貼上分享！',
        });
        return;
      } catch {
        // fallback to download
      }
    }

    handleDownloadShareImage();
  };
  const fillPercent = Math.min(100, Math.round((data.pickedCount / Math.max(1, totalNumbers)) * 100));
  const remainingSlots = Math.max(0, totalNumbers - data.pickedCount);
  const myRangeIdx = data.myNumber ? Math.floor((data.myNumber - 1) / 50) : -1;

  return (
    <div className="space-y-3">
      {/* 0. 頂部輕量狀態列：期別與即時剩餘進度 × 滑動式次級分頁切換 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-400/[0.08] px-2.5 text-[11px] font-black text-[#FDE68A] font-numbers">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                data.status === 'open' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-300'
              )}
            />
            <span>{data.dateStr.slice(5)} 期</span>
          </span>
          <div className="flex items-center gap-2 text-[11px] text-slate-300 font-numbers">
            <span className="font-bold text-slate-200">
              已搶 <strong className="text-[#FDE68A]">{data.pickedCount}</strong>/{totalNumbers}
              {data.status === 'open' && (
                <span className="hidden xs:inline text-slate-400 font-medium ml-1.5">
                  (剩 {remainingSlots})
                </span>
              )}
            </span>
            <div className="hidden sm:block w-16 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 transition-[width] duration-300 ease-out-expo"
                style={{ width: `${Math.max(4, fillPercent)}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => fetchStatus(true)}
              disabled={refreshing}
              title="重新整理盤面"
              aria-label="重新整理盤面"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.09] bg-gradient-to-b from-[#161f36] to-[#0b101e] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_2px_4px_rgba(0,0,0,0.45)] [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.92] active:translate-y-[0.5px] transition-[transform,color,border-color] duration-150 ease-out-expo cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
            </button>
          </div>
        </div>

        {/* 克制次級分段切換（凹槽曜石底座 × 微金屬浮起切換塊） */}
        <div className="relative inline-grid grid-cols-2 items-center rounded-full bg-[#060912] p-0.5 border border-white/[0.09] shadow-[inset_0_2px_5px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.05)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-gradient-to-b from-white/[0.15] via-white/[0.08] to-white/[0.04] border border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_rgba(0,0,0,0.55)] transition-transform duration-200 ease-out-expo"
            style={{ transform: viewTab === 'history' ? 'translateX(100%)' : 'translateX(0%)' }}
          />
          <button
            type="button"
            onClick={() => setViewTab('board')}
            className={cn(
              'relative z-10 inline-flex h-7 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-bold transition-[color,transform] duration-150 ease-out-expo active:scale-[0.97] cursor-pointer whitespace-nowrap',
              viewTab === 'board'
                ? 'text-[#FDE68A]'
                : 'text-slate-400 [@media(hover:hover)]:hover:text-white'
            )}
          >
            <Grid3X3 className="w-3 h-3 shrink-0" />
            <span>選號盤</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewTab('history');
              setSelectedHistoryIdx(0);
            }}
            className={cn(
              'relative z-10 inline-flex h-7 items-center justify-center gap-1.5 rounded-full px-3 text-[11px] font-bold transition-[color,transform] duration-150 ease-out-expo active:scale-[0.97] cursor-pointer whitespace-nowrap',
              viewTab === 'history'
                ? 'text-[#FDE68A]'
                : 'text-slate-400 [@media(hover:hover)]:hover:text-white'
            )}
          >
            <History className="w-3 h-3 shrink-0" />
            <span>近 3 期</span>
            {recentDraws.length > 0 && (
              <span className="px-1.5 rounded-full text-[9.5px] font-numbers bg-amber-400/15 text-[#FDE68A]">
                {recentDraws.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {viewTab === 'history' ? (
        <div className="space-y-3">
          {recentDraws.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#070b14]/80 py-12 px-4 text-center space-y-2">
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
                        'rounded-xl border px-2.5 py-2 text-left active:scale-[0.97] transition-[transform,border-color,background-color] duration-150 ease-out-expo cursor-pointer',
                        isActive
                          ? 'border-amber-300/60 bg-gradient-to-b from-amber-400/[0.14] to-[#0a0f1c]'
                          : 'border-white/[0.08] bg-[#070b14]/80 [@media(hover:hover)]:hover:border-amber-300/35'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={cn('text-xs font-black font-numbers', isActive ? 'text-[#FDE68A]' : 'text-slate-200')}>
                          {draw.dateStr.slice(5)}
                        </span>
                        {idx === 0 && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-amber-400/20 text-[#FDE68A] leading-none">
                            最新
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 font-numbers truncate">
                        {draw.matchedWinnersCount} 人中獎 · {draw.pickedCount}/{draw.totalNumbers} 號
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeHistoryDraw && (
                <div className="rounded-xl border border-white/[0.09] bg-[#070b14]/85 p-3 space-y-3">
                  {/* 期別摘要 + 一鍵生成分享圖 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                    <div className="space-y-0.5">
                      <div className="text-xs font-black text-[#FDE68A] flex items-center gap-1.5 font-numbers">
                        <Trophy className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeHistoryDraw.dateStr} 開獎結果</span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 font-numbers">
                        共 {activeHistoryDraw.pickedCount} / {activeHistoryDraw.totalNumbers} 人參與 ·{' '}
                        <span className="text-emerald-300 font-bold">{activeHistoryDraw.matchedWinnersCount} 人中獎</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenShareImage(activeHistoryDraw)}
                      disabled={generatingShare}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3 py-1.5 text-[11px] font-black text-[#120d02] shadow-[0_4px_16px_rgba(251,191,36,0.22)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.97] transition-[transform,filter] duration-150 cursor-pointer disabled:opacity-60"
                    >
                      {generatingShare ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                      <span>分享開獎圖</span>
                    </button>
                  </div>

                  {/* 整合視圖：中獎名單 ＋ 全部開出獎號 */}
                  <div className="space-y-3 max-h-[340px] overflow-y-auto custom-scrollbar pr-0.5">
                    {/* 中獎名單 */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[#FDE68A] font-numbers">
                          🏆 中獎名單 ({matchedHistoryWinners.length})
                        </span>
                      </div>
                      {matchedHistoryWinners.length === 0 ? (
                        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] py-3 text-center text-[11px] text-slate-400">
                          本期所有開出獎號皆為空號流局
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {matchedHistoryWinners.map((w, wIdx) => (
                            <div
                              key={`hit-${activeHistoryDraw.dateStr}-${w.number}-${wIdx}`}
                              className={cn(
                                'rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 text-xs font-numbers',
                                w.isMe
                                  ? 'border-emerald-400/55 bg-emerald-500/12'
                                  : 'border-amber-300/35 bg-amber-400/[0.06]'
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={cn(
                                    'inline-flex h-6 min-w-[36px] items-center justify-center rounded-md font-numbers text-[11px] font-black shrink-0',
                                    w.isMe
                                      ? 'bg-emerald-400 text-[#052e16]'
                                      : 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                                  )}
                                >
                                  #{w.number}
                                </span>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[11px] font-bold text-white truncate">
                                    {w.tierName}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-black text-cyan-300 shrink-0">
                                    {w.diamonds}
                                    <DiamondIcon className="w-2.5 h-2.5" />
                                  </span>
                                </div>
                              </div>

                              <div className="text-right min-w-0 shrink-0">
                                <div className="flex flex-col items-end leading-tight">
                                  <span className={cn('inline-flex items-center gap-1 text-[11px] font-bold truncate max-w-[120px]', w.isMe ? 'text-emerald-300' : 'text-[#FDE68A]')}>
                                    {w.isMe && (
                                      <span className="rounded bg-emerald-400/20 border border-emerald-400/40 px-1 py-0 text-[9px] font-black text-emerald-300">
                                        我
                                      </span>
                                    )}
                                    <span className="truncate">{w.displayName}</span>
                                  </span>
                                  {w.memberCode && (
                                    <span className="text-[9.5px] font-mono text-slate-400">
                                      {w.memberCode}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 全部開出獎號 */}
                    <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-slate-300 font-numbers">
                          🎯 全部開出獎號 ({activeHistoryDraw.winners.length})
                        </span>
                        <span className="text-[10px] font-medium text-slate-500">
                          金色為有人中獎
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {activeHistoryDraw.winners.map((w, wIdx) => {
                          const isMatched = Boolean(w.displayName);
                          return (
                            <div
                              key={`all-${activeHistoryDraw.dateStr}-${w.number}-${wIdx}`}
                              className={cn(
                                'rounded-lg border px-2 py-1.5 flex items-center justify-between gap-1.5 text-[11px] font-numbers',
                                w.isMe
                                  ? 'border-emerald-400/50 bg-emerald-500/10'
                                  : isMatched
                                  ? 'border-amber-300/35 bg-amber-400/[0.05]'
                                  : 'border-white/[0.06] bg-white/[0.02]'
                              )}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={cn(
                                    'inline-flex h-5 min-w-[30px] items-center justify-center rounded font-numbers text-[10px] font-black shrink-0',
                                    w.isMe
                                      ? 'bg-emerald-400 text-[#052e16]'
                                      : isMatched
                                      ? 'bg-[#FDE68A] text-[#120d02]'
                                      : 'bg-white/[0.06] text-slate-300'
                                  )}
                                >
                                  #{w.number}
                                </span>
                                <span className={cn('truncate font-semibold', isMatched ? 'text-white' : 'text-slate-400')}>
                                  {w.tierName}
                                </span>
                              </div>
                              <span className={cn('text-[10px] shrink-0 font-bold', isMatched ? 'text-emerald-300' : 'text-slate-500')}>
                                {isMatched ? '★ 中獎' : '空號'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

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
      {/* 1. 一體化本期鑽石獎池展條（gap-px 精準 1px 內框線，桌機 4×1、手機 2×2 皆零多餘邊線） */}
      <div className="rounded-xl border border-white/[0.09] bg-white/[0.07] grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden">
        {data.config.prizes.map((tier, idx) => (
          <div
            key={tier.id}
            className={cn(
              'relative px-3 py-2.5 text-center font-numbers overflow-hidden',
              idx === 0
                ? 'bg-[#090f1d]'
                : 'bg-[#070b14]'
            )}
          >
            {idx === 0 && (
              <>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-amber-400/[0.15] via-amber-400/[0.04] to-transparent" />
                <div className="pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
              </>
            )}
            <div className="relative z-10 flex items-center justify-center gap-1">
              {idx === 0 && <Trophy className="w-3 h-3 text-[#FDE68A] shrink-0" />}
              <span
                className={cn(
                  'text-[11px] font-bold',
                  idx === 0 ? 'text-[#FDE68A]' : 'text-slate-400'
                )}
              >
                {tier.tierName}
              </span>
              <span className="text-[10px] text-slate-500 font-semibold">×{tier.count}</span>
            </div>
            <div className="relative z-10 mt-1 flex items-center justify-center gap-1">
              <DiamondIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span
                className={cn(
                  'text-base sm:text-[19px] font-black leading-none tracking-[-0.02em]',
                  idx === 0 ? 'text-[#FDE68A]' : 'text-white'
                )}
              >
                {tier.diamonds}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 2. 個人票券／開獎狀態橫幅（單一條理清晰的焦點票根欄，零 Emoji 雜訊） */}
      {data.status === 'upcoming' ? (
        <div className="rounded-xl border border-amber-300/40 bg-gradient-to-r from-amber-400/[0.12] via-amber-400/[0.04] to-[#070b14] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-amber-400/12 text-[#FDE68A]">
              <Clock className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-black text-[#FDE68A] font-numbers">
                今日 {openTimeText} 準時開放搶號（剩餘 {untilOpenLabel}）
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                免費選 1 號，每晚 {drawTimeText} 自動開獎送鑽石
              </div>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[10px] font-bold text-[#FDE68A] shrink-0">
            即將開放
          </span>
        </div>
      ) : data.status === 'locked' && !data.myNumber ? (
        <div className="rounded-xl border border-white/[0.09] bg-[#070b14]/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-200">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>本期已截單，將於 <strong className="text-[#FDE68A] font-numbers">{drawTimeText}</strong> 準時開獎</span>
          </div>
          <span className="text-[10.5px] text-slate-400 shrink-0 font-numbers">{isOvernightOpen ? `今晚 ${openTimeText} 開下期` : `明日 ${openTimeText} 開放`}</span>
        </div>
      ) : data.myWin ? (
        <div className="rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-400/[0.18] via-amber-300/[0.08] to-emerald-500/[0.12] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-sm">
              <Trophy className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-black text-[#FDE68A] font-numbers">
                恭喜中獎！第 {data.myWin.number} 號喜獲【{data.myWin.tierName}】
              </div>
              <div className="text-[11px] text-emerald-300 font-semibold font-numbers inline-flex items-center gap-1 mt-0.5">
                <DiamondIcon className="w-3 h-3 text-cyan-300 shrink-0" />
                <span>+{data.myWin.diamonds} 鑽石已自動匯入您的帳戶</span>
              </div>
            </div>
          </div>
        </div>
      ) : data.myNumber ? (
        <button
          type="button"
          onClick={() => {
            if (myRangeIdx >= 0) setActiveRangeIdx(myRangeIdx);
            setInspectedNumber(data.myNumber);
          }}
          className="group w-full text-left relative rounded-xl border border-amber-300/40 bg-gradient-to-r from-amber-400/[0.12] via-[#0e1629] to-[#0a0f1c] px-3.5 py-2.5 flex items-center justify-between gap-2 overflow-hidden active:scale-[0.99] transition-[transform,border-color] duration-150 ease-out-expo [@media(hover:hover)]:hover:border-amber-300/65 cursor-pointer"
          title="點擊快速定位我的號碼"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 min-w-[42px] items-center justify-center rounded-lg border border-[#FFFBEB]/75 bg-gradient-to-b from-[#FFF7D6] via-[#FDE68A] to-[#D99B26] px-2 font-numbers text-xs font-black text-[#1a1103] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(146,64,14,0.4),0_4px_12px_rgba(251,191,36,0.32)] shrink-0">
              #{data.myNumber}
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-black text-white flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>本期已鎖定幸運號碼</span>
              </div>
              <div className="text-[10.5px] text-slate-400 font-numbers mt-0.5">
                固定機率 1/{totalNumbers} · {data.status === 'drawn' ? '本期未中獎，下期再拚！' : `${data.dateStr} ${drawTimeText} 自動開獎`}
              </div>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
            已參賽
          </span>
        </button>
      ) : !user ? (
        <div className="rounded-xl border border-white/[0.09] bg-[#070b14]/85 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-300 leading-snug">
            登入並完成姓名＋電話，即可免費選 1 號拚 <strong className="text-[#FDE68A] font-numbers">{data.config.prizes[0]?.diamonds ?? 300} 鑽</strong>
          </span>
          <Link
            href="/login"
            className="rounded-lg border border-[#FFFBEB]/50 bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#E0A326] px-3.5 py-1.5 text-[11px] font-black text-[#1a1103] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(146,64,14,0.38),0_4px_12px_rgba(251,191,36,0.28)] active:scale-[0.96] active:translate-y-[0.5px] transition-[transform,filter] duration-150 ease-out-expo [@media(hover:hover)]:hover:brightness-105 shrink-0"
          >
            前往登入
          </Link>
        </div>
      ) : needInlineProfile ? (
        <div className="rounded-xl border border-amber-300/35 bg-amber-400/[0.06] p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#FDE68A]">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>先填寫姓名與電話，即可點選下方 1～{totalNumbers} 號免費參加</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="真實姓名（例如：王小明）"
                value={realNameInput}
                onChange={(e) => setRealNameInput(e.target.value)}
                className="w-full h-9 rounded-lg border border-white/15 bg-[#070b14] pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/70 transition-colors duration-150"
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
                className="w-full h-9 rounded-lg border border-white/15 bg-[#070b14] pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/70 transition-colors duration-150 font-numbers"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* 4. 開獎結果總覽（21:00 已開獎時顯示） */}
      {data.status === 'drawn' && data.winners.length > 0 && (
        <div className="rounded-xl border border-amber-300/30 bg-[#070b14]/85 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
            <span className="font-black text-[#FDE68A] flex items-center gap-1.5 font-numbers">
              <Trophy className="w-3.5 h-3.5" />
              本期開獎中獎號碼（{data.dateStr}）
            </span>
            <span className="text-[10px] text-slate-400 font-numbers">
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
                  'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold font-numbers cursor-pointer active:scale-[0.96] transition-[transform,border-color,background-color] duration-150 ease-out-expo',
                  w.isMe
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : w.displayName
                    ? 'border-amber-300/45 bg-amber-400/12 text-[#FDE68A]'
                    : 'border-white/10 bg-white/[0.03] text-slate-400'
                )}
              >
                <span className="font-black">#{w.number}</span>
                <span className="text-[9.5px] opacity-85">{w.tierName}</span>
                <span className="inline-flex items-center gap-0.5 text-cyan-300">
                  {w.diamonds}
                  <DiamondIcon className="w-2.5 h-2.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 5. 點擊號碼後的確認條／玩家檢視條 */}
      {pendingPickNumber !== null && (
        <div className="rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-400/[0.15] via-[#121a2d] to-[#0a0f1c] px-3 py-2.5 flex items-center justify-between gap-2.5 animate-in fade-in-0 zoom-in-[0.98] duration-150">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 min-w-[38px] items-center justify-center rounded-lg bg-gradient-to-br from-[#FFF3C4] via-[#FDE68A] to-amber-400 px-2 font-numbers text-xs font-black text-[#120d02] shrink-0">
              #{pendingPickNumber}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-black text-[#FDE68A] font-numbers">
                確定免費鎖定第 {pendingPickNumber} 號？
              </div>
              <div className="text-[10.5px] text-slate-300">
                每人每日限選 1 號，鎖定後不可更改
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setPendingPickNumber(null)}
              className="h-8 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 text-[11px] font-bold text-slate-300 [@media(hover:hover)]:hover:text-white active:scale-[0.96] transition-[transform,color] duration-150 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmPick}
              className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#FFFBEB]/55 bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#E0A326] px-3.5 text-xs font-black text-[#1a1103] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1.5px_0_rgba(146,64,14,0.38),0_4px_14px_rgba(251,191,36,0.3)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.96] active:translate-y-[0.5px] disabled:opacity-50 transition-[transform,filter] duration-150 ease-out-expo cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>確認選號</span>
            </button>
          </div>
        </div>
      )}

      {inspectedNumber !== null && pendingPickNumber === null && (
        <div className="rounded-xl border border-white/[0.12] bg-[#070b14]/90 px-3 py-2 flex items-center justify-between gap-2 text-xs animate-in fade-in-0 duration-150">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span className="inline-flex h-6 min-w-[34px] items-center justify-center rounded-md border border-amber-300/40 bg-amber-400/12 px-1.5 font-numbers text-[11px] font-black text-[#FDE68A] shrink-0">
              #{inspectedNumber}
            </span>
            {inspectedPick ? (
              <span className="text-slate-200 truncate">
                藏家 <strong className="text-white">{inspectedPick.displayName}</strong>
                <span className="ml-1.5 text-[10.5px] font-mono text-amber-200/80">
                  ({inspectedPick.memberCode})
                </span>
              </span>
            ) : (
              <span className="text-slate-400">尚未有人選中（空號）</span>
            )}
            {inspectedWin && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-300/45 px-2 py-0.5 text-[10px] font-black text-[#FDE68A] font-numbers">
                <Trophy className="w-2.5 h-2.5 shrink-0" />
                <span>{inspectedWin.tierName}</span>
                <span className="inline-flex items-center gap-0.5 text-cyan-300">
                  {inspectedWin.diamonds}
                  <DiamondIcon className="w-2.5 h-2.5" />
                </span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setInspectedNumber(null)}
            aria-label="關閉號碼檢視"
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 [@media(hover:hover)]:hover:bg-white/[0.06] [@media(hover:hover)]:hover:text-white active:scale-[0.92] transition-[transform,color,background-color] duration-150 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6. 盤面控制列：精密凹槽區間切換（含「我的號碼」位置提示點） + 精工隨機選號鍵 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[#060912] p-1 border border-white/[0.09] shadow-[inset_0_2px_5px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.05)]">
          {ranges.map((r, idx) => {
            const hasMine = idx === myRangeIdx;
            const isActive = activeRangeIdx === idx;
            return (
              <button
                key={r.label}
                type="button"
                onClick={() => setActiveRangeIdx(idx)}
                className={cn(
                  'relative h-7 rounded-lg px-3.5 text-[11px] font-black font-numbers active:scale-[0.96] transition-[transform,background-color,color,box-shadow,border-color] duration-150 ease-out-expo cursor-pointer border',
                  isActive
                    ? 'border-amber-300/55 bg-gradient-to-b from-amber-300/[0.22] via-amber-400/[0.11] to-[#121829] text-[#FDE68A] shadow-[inset_0_1px_0_rgba(253,230,138,0.45),0_2px_8px_rgba(0,0,0,0.55)]'
                    : 'border-transparent text-slate-400 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/[0.05]'
                )}
              >
                <span>{r.label}</span>
                {hasMine && (
                  <span
                    aria-label="我的號碼在此區間"
                    className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#FDE68A] shadow-[0_0_6px_rgba(253,230,138,0.85)] ring-2 ring-[#060912]"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[10.5px] text-slate-400">
          {data.status === 'open' && !data.myNumber && (
            <button
              type="button"
              onClick={handleRandomPick}
              className="h-9 inline-flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-gradient-to-b from-amber-300/[0.2] via-amber-400/[0.1] to-[#111728] shadow-[inset_0_1px_0_rgba(253,230,138,0.45),inset_0_-1px_0_rgba(0,0,0,0.5),0_3px_10px_rgba(0,0,0,0.5)] [@media(hover:hover)]:hover:border-amber-300/75 [@media(hover:hover)]:hover:from-amber-300/[0.28] active:scale-[0.96] active:translate-y-[0.5px] px-3.5 text-[11.5px] font-black text-[#FDE68A] transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out-expo cursor-pointer"
              title="隨機幫我挑一個空號"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>隨機選號</span>
            </button>
          )}
        </div>
      </div>

      {/* 7. 50 格精工曜石按鍵矩陣盤面（立體斜面高光可選鍵 × 內凹已搶格 × 18K 香檳金銘牌我的號碼） */}
      <div className="rounded-xl border border-white/[0.09] bg-[#060a13] p-2.5 shadow-[inset_0_2px_10px_rgba(0,0,0,0.75)] space-y-2.5">
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 sm:gap-2">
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
                  'relative h-9 rounded-[10px] border text-xs font-numbers font-black transition-[transform,border-color,background-color,box-shadow,color] duration-150 ease-out-expo active:scale-[0.94] active:translate-y-[1px] cursor-pointer flex items-center justify-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A]/70',
                  winInfo
                    ? 'border-[#FDE68A] bg-gradient-to-b from-amber-300/35 via-amber-500/18 to-[#171207] text-[#FFFBEB] shadow-[inset_0_1px_0_rgba(255,251,235,0.6),0_0_16px_rgba(251,191,36,0.38)]'
                    : isMine
                    ? 'border-[#FFFBEB]/85 bg-gradient-to-b from-[#FFF7D6] via-[#FDE68A] to-[#D99B26] text-[#1a1103] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-2px_0_rgba(146,64,14,0.45),0_4px_16px_rgba(251,191,36,0.38)]'
                    : isPending
                    ? 'border-[#FDE68A] bg-gradient-to-b from-amber-300/30 via-amber-400/15 to-[#12192c] text-[#FFFBEB] -translate-y-[1px] shadow-[inset_0_1px_0_rgba(255,251,235,0.55),0_4px_14px_rgba(251,191,36,0.28)]'
                    : picked
                    ? isInspected
                      ? 'border-amber-300/65 bg-gradient-to-b from-amber-400/[0.16] to-[#0b1120] text-[#FDE68A] shadow-[inset_0_1px_0_rgba(253,230,138,0.35)]'
                      : 'border-white/[0.04] bg-[#080d18] text-slate-500/80 shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)] [@media(hover:hover)]:hover:border-amber-300/35 [@media(hover:hover)]:hover:text-slate-200'
                    : 'border-white/[0.1] border-t-white/[0.18] bg-gradient-to-b from-[#18223a] via-[#10182b] to-[#0b1120] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),inset_0_-1.5px_0_rgba(0,0,0,0.65),0_2px_5px_rgba(0,0,0,0.5)] [@media(hover:hover)]:hover:-translate-y-[1px] [@media(hover:hover)]:hover:border-amber-300/60 [@media(hover:hover)]:hover:from-amber-300/[0.18] [@media(hover:hover)]:hover:via-[#151e34] [@media(hover:hover)]:hover:to-[#0d1424] [@media(hover:hover)]:hover:text-[#FDE68A] [@media(hover:hover)]:hover:shadow-[inset_0_1px_0_rgba(253,230,138,0.45),0_5px_12px_rgba(0,0,0,0.65)] active:shadow-[inset_0_2px_5px_rgba(0,0,0,0.8)]'
                )}
                title={
                  picked
                    ? `第 ${num} 號：${picked.displayName} (${picked.memberCode})`
                    : `第 ${num} 號（可選擇）`
                }
              >
                <span className={cn(isMine && 'drop-shadow-[0_1px_0_rgba(255,255,255,0.45)]')}>
                  {num}
                </span>
                {picked && !isMine && !winInfo && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#FDE68A]/85 shadow-[0_0_5px_rgba(253,230,138,0.65)]" />
                )}
                {winInfo && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-gradient-to-b from-[#FFF7D6] to-[#E0A326] text-[#1a1103] flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                    <Star className="w-2 h-2 fill-current" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 盤面內置精簡圖例（與實體立體鍵帽視覺呼應） */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[10.5px] text-slate-400">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px] border border-white/20 bg-gradient-to-b from-[#1b2640] to-[#0b1120] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]" />
              <span>可選</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FDE68A]/85 shadow-[0_0_5px_rgba(253,230,138,0.65)]" />
              <span>已搶（點擊看藏家）</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px] border border-[#FFFBEB]/60 bg-gradient-to-b from-[#FFF7D6] via-[#FDE68A] to-[#D99B26]" />
              <span>我的號碼</span>
            </span>
          </div>
          <span className="hidden sm:inline font-numbers text-[10px] text-slate-500">
            顯示 {activeRange.start}–{activeRange.end} / {totalNumbers}
          </span>
        </div>
      </div>

      {/* 8. 單行極簡開獎規則與公平驗證列 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10.5px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-numbers">
            {isOvernightOpen ? '每晚' : '每日'} {openTimeText} 開放搶號 · {cutoffTimeText} 截單 · {drawTimeText} 準時開獎
          </span>
        </span>
        {data.drawSeedHash && (
          <span className="font-mono text-[9.5px] text-slate-500">
            SHA-256: {data.drawSeedHash.slice(0, 10)}…
          </span>
        )}
      </div>
      </>
      )}

      {/* 分享開獎圖預覽跳窗 */}
      <Dialog open={Boolean(sharePreview)} onOpenChange={(open) => !open && setSharePreview(null)}>
        <DialogContent className="sm:max-w-lg bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 text-slate-100 rounded-2xl p-5 shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
          <DialogHeader className="space-y-1">
            <DialogTitle className="flex items-center gap-2 text-base font-black text-white">
              <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
              <span>{sharePreview?.dateStr} 開獎結果分享圖</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              已整合中獎名單與全部獎號，可直接複製圖片貼至 LINE／群組或下載儲存。
            </DialogDescription>
          </DialogHeader>

          {sharePreview && (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-white/[0.08] bg-black/50 p-2 max-h-[60vh] overflow-y-auto custom-scrollbar">
                <img
                  src={sharePreview.dataUrl}
                  alt={`${sharePreview.dateStr} 每日 Bingo 開獎結果`}
                  className="w-full h-auto rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleShareOrCopyImage}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 px-4 text-xs font-black text-[#120d02] shadow-[0_4px_16px_rgba(251,191,36,0.22)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.98] transition-[transform,filter] duration-150 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>複製／分享到群組</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadShareImage}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] py-2.5 px-4 text-xs font-bold text-slate-200 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.98] transition-[transform,border-color,color] duration-150 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下載圖片 (PNG)</span>
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
