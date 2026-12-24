'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth, useUser } from '@/firebase';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Crown,
  ExternalLink,
  Flame,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type RangeKey = 'all' | 'month' | '30d' | '7d';
type RiskLevel = 'safe' | 'warn' | 'danger';
type PlayerMetricMode = 'deposit' | 'spent';

interface AreaRow {
  id: string;
  name: string;
  drawsCount: number;
  revenue: number;
  issuedCost: number;
  profit: number;
  actualRtpPct: number;
  actualMarginPct: number;
  theoreticalRtpPct: number;
  theoreticalMarginPct: number;
  riskLevel: RiskLevel;
}

interface PoolMonitorRow {
  id: string;
  name: string;
  type: 'god-pack';
  unitPrice: number;
  totalPacks: number;
  remainingPacks: number;
  drawnPacks: number;
  drawsInRange: number;
  ticketDrawsInRange: number;
  isActive: boolean;
  isFeatured: boolean;
  isVipOnly: boolean;
  currency: string;
  theoreticalTotalRevenue: number;
  theoreticalTotalCost: number;
  remainingPrizeCost: number;
  theoreticalRtpPct: number;
  theoreticalMarginPct: number;
  actualRevenue: number;
  actualIssuedCost: number;
  actualProfit: number;
  actualRtpPct: number;
  actualMarginPct: number;
  riskLevel: RiskLevel;
}

interface PlayerRankRow {
  uid: string;
  username: string;
  email: string;
  userLevel: string;
  isAdmin: boolean;
  currentDiamonds: number;
  currentBonusPoints: number;
  totalDeposited: number;
  depositCount: number;
  totalDrawSpent: number;
  totalDraws: number;
  totalWonCardValue: number;
  wishWonValue: number;
  godPackWonValue: number;
  wishSpent: number;
  godPackSpent: number;
  bestHitName: string;
  bestHitValue: number;
  netVsDeposit: number;
  netVsSpent: number;
  rtpVsDepositPct: number | null;
  rtpVsSpentPct: number | null;
}

interface RiskControlPayload {
  success: boolean;
  range: RangeKey;
  excludeAdmins: boolean;
  generatedAt: string;
  summary: {
    totalGameRevenue: number;
    totalGameIssuedCost: number;
    totalGameProfit: number;
    totalDrawsAll: number;
    overallActualRtpPct: number;
    overallActualMarginPct: number;
    totalDepositedAll: number;
    totalDepositCount: number;
    totalBuybackDiamonds: number;
    depositVsWonProfit: number;
    godPackTicketDraws: number;
    activePoolCount: number;
    dangerPoolCount: number;
    warnPoolCount: number;
    trackedPlayersCount: number;
  };
  wishRtpConfig: {
    lambdaA: number;
    lambdaB: number;
    lambdaC: number;
    lambdaD: number;
    frontendMarkup: number;
    realWishStandardRtpPct: number;
    realWishStandardMarginPct: number;
    realWishAdvancedRtpPct: number;
    realWishAdvancedMarginPct: number;
  };
  gameAreas: AreaRow[];
  poolMonitors: PoolMonitorRow[];
  topWinnersByDeposit: PlayerRankRow[];
  topLosersByDeposit: PlayerRankRow[];
  topWinnersBySpent: PlayerRankRow[];
  topLosersBySpent: PlayerRankRow[];
}

function fmtNt(n: number, showSign = false): string {
  const rounded = Math.round(n || 0);
  const absStr = Math.abs(rounded).toLocaleString();
  if (showSign) {
    if (rounded > 0) return `+NT$${absStr}`;
    if (rounded < 0) return `-NT$${absStr}`;
    return 'NT$0';
  }
  return rounded < 0 ? `-NT$${absStr}` : `NT$${absStr}`;
}

function RiskBadge({ level, revenue }: { level: RiskLevel; revenue: number }) {
  if (revenue <= 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-bold text-slate-400">
        尚未開抽
      </span>
    );
  }
  if (level === 'danger') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/45 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
        <AlertTriangle className="h-3 w-3" />
        高危 / 虧損
      </span>
    );
  }
  if (level === 'warn') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/45 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black text-[#FDE68A]">
        <Activity className="h-3 w-3" />
        警戒觀察
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
      <CheckCircle2 className="h-3 w-3" />
      健康獲利
    </span>
  );
}

export default function RiskControlAdminPage() {
  const auth = useAuth();
  const { user, isUserLoading } = useUser();

  const [range, setRange] = useState<RangeKey>('all');
  const [excludeAdmins, setExcludeAdmins] = useState<boolean>(true);
  const [playerMode, setPlayerMode] = useState<PlayerMetricMode>('deposit');
  const [showTop10, setShowTop10] = useState<boolean>(false);
  const [poolFilter, setPoolFilter] = useState<'all' | 'active' | 'risk'>('all');
  const [data, setData] = useState<RiskControlPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!auth?.currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(
        `/api/admin/risk-control?range=${encodeURIComponent(range)}&excludeAdmins=${excludeAdmins ? 'true' : 'false'}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || '讀取風險控管數據失敗');
      }
      setData(json as RiskControlPayload);
    } catch (err: any) {
      setError(err?.message || '讀取失敗，請稍後重試');
    } finally {
      setLoading(false);
    }
  }, [auth, range, excludeAdmins]);

  useEffect(() => {
    if (!isUserLoading && user) {
      loadData();
    } else if (!isUserLoading) {
      setLoading(false);
    }
  }, [isUserLoading, user, loadData]);

  const filteredPools = useMemo(() => {
    const list = data?.poolMonitors || [];
    if (poolFilter === 'active') return list.filter((p) => p.isActive);
    if (poolFilter === 'risk') return list.filter((p) => p.riskLevel === 'danger' || p.riskLevel === 'warn');
    return list;
  }, [data?.poolMonitors, poolFilter]);

  const winnersList = useMemo(() => {
    const raw =
      playerMode === 'deposit'
        ? data?.topWinnersByDeposit || []
        : data?.topWinnersBySpent || [];
    return raw.slice(0, showTop10 ? 10 : 3);
  }, [data, playerMode, showTop10]);

  const losersList = useMemo(() => {
    const raw =
      playerMode === 'deposit'
        ? data?.topLosersByDeposit || []
        : data?.topLosersBySpent || [];
    return raw.slice(0, showTop10 ? 10 : 3);
  }, [data, playerMode, showTop10]);

  const summary = data?.summary;

  return (
    <div className="bg-[#060912] text-slate-100 p-4 sm:p-6 rounded-2xl space-y-6">
      {/* 頂部曜石×香檳金標題控制列 */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.1] border-t-2 border-t-amber-300/65 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div
          className="pointer-events-none absolute -top-12 right-12 w-72 h-24 bg-amber-400/10 blur-2xl"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-[3px] h-10 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-wide text-white flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-[#FDE68A]" />
                風險控管中心
                <span className="text-[10px] font-bold tracking-widest uppercase px-2.5 py-0.5 rounded-full bg-amber-400/10 border border-amber-300/35 text-[#FDE68A]">
                  RTP × 毛利率 × 盈虧監控
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                即時監控全站各遊戲區域與單一卡池之「理論 vs 實際 RTP／毛利率／目前淨收益」，以及「儲值 vs 抽中卡片價值」前 3 名賺最多／虧最多玩家。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 時間範圍膠囊 */}
            <div className="inline-flex rounded-xl bg-black/45 p-1 border border-white/[0.08]">
              {(
                [
                  { id: 'all', label: '全部累計' },
                  { id: 'month', label: '本月' },
                  { id: '30d', label: '近 30 天' },
                  { id: '7d', label: '近 7 天' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer',
                    range === opt.id
                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                      : 'text-slate-400 hover:text-white'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* 排除管理員測試帳號開關 */}
            <button
              type="button"
              onClick={() => setExcludeAdmins((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer',
                excludeAdmins
                  ? 'border-amber-300/45 bg-amber-400/12 text-[#FDE68A]'
                  : 'border-white/10 bg-white/[0.04] text-slate-400 hover:text-white'
              )}
              title="避免管理員測試抽卡影響真實玩家數據與毛利"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{excludeAdmins ? '已排除測試管理員' : '含管理員帳號'}</span>
            </button>

            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-bold text-slate-100 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 text-[#FDE68A]', loading && 'animate-spin')} />
              <span>重新計算</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>⚠️ {error}</span>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 font-bold hover:bg-rose-500/30 cursor-pointer"
          >
            重試
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="h-7 w-7 animate-spin text-[#FDE68A]" />
          <p className="text-xs font-bold">正在計算全站 RTP、各池毛利率與玩家盈虧帳本...</p>
        </div>
      ) : summary && data ? (
        <>
          {/* 四大核心風險 KPI 卡片 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* KPI 1: 全站目前淨收益 & 毛利率 */}
            <div className="rounded-2xl border border-amber-300/30 bg-[#0a0f1c] p-5 space-y-2 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-bold">目前遊戲淨收益（抽卡毛利）</span>
                <Coins className="h-4 w-4 text-[#FDE68A]" />
              </div>
              <div
                className={cn(
                  'text-2xl sm:text-3xl font-black tabular-nums tracking-tight',
                  summary.totalGameProfit >= 0 ? 'text-[#FDE68A]' : 'text-rose-400'
                )}
              >
                {fmtNt(summary.totalGameProfit, true)}
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/[0.06] tabular-nums">
                <span className="text-slate-400">
                  營收 {fmtNt(summary.totalGameRevenue)} · 派獎 {fmtNt(summary.totalGameIssuedCost)}
                </span>
                <span
                  className={cn(
                    'font-black',
                    summary.overallActualMarginPct >= 20
                      ? 'text-emerald-400'
                      : summary.overallActualMarginPct >= 5
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  )}
                >
                  毛利 {summary.overallActualMarginPct.toFixed(1)}%
                </span>
              </div>
            </div>

            {/* KPI 2: 全站實際 RTP */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-bold">全站實際 RTP（返獎率）</span>
                <RiskBadge
                  level={
                    summary.overallActualRtpPct >= 95
                      ? 'danger'
                      : summary.overallActualRtpPct >= 80
                      ? 'warn'
                      : 'safe'
                  }
                  revenue={summary.totalGameRevenue}
                />
              </div>
              <div className="text-2xl sm:text-3xl font-black text-white tabular-nums tracking-tight">
                {summary.overallActualRtpPct.toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-400 pt-1 border-t border-white/[0.06] tabular-nums flex items-center justify-between">
                <span>累計總抽數：{summary.totalDrawsAll.toLocaleString()} 抽</span>
                <span className="text-slate-500">含免費券 {summary.godPackTicketDraws} 抽</span>
              </div>
            </div>

            {/* KPI 3: 真實儲值 vs 抽中卡片價值 */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-bold">累計儲值 vs 派獎成本差額</span>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <div
                className={cn(
                  'text-2xl sm:text-3xl font-black tabular-nums tracking-tight',
                  summary.depositVsWonProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                )}
              >
                {fmtNt(summary.depositVsWonProfit, true)}
              </div>
              <div className="text-[11px] text-slate-400 pt-1 border-t border-white/[0.06] tabular-nums flex items-center justify-between">
                <span>總儲值 {fmtNt(summary.totalDepositedAll)}（{summary.totalDepositCount} 筆）</span>
                <span className="text-cyan-300/80">買回 {summary.totalBuybackDiamonds.toLocaleString()} 鑽</span>
              </div>
            </div>

            {/* KPI 4: 異常與風險監控 */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-bold">卡池風險警戒狀態</span>
                <AlertTriangle
                  className={cn(
                    'h-4 w-4',
                    summary.dangerPoolCount > 0
                      ? 'text-rose-400'
                      : summary.warnPoolCount > 0
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                  )}
                />
              </div>
              <div className="flex items-baseline gap-3 tabular-nums">
                <span
                  className={cn(
                    'text-2xl sm:text-3xl font-black',
                    summary.dangerPoolCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                  )}
                >
                  {summary.dangerPoolCount} 高危
                </span>
                <span className="text-sm font-bold text-amber-300">
                  {summary.warnPoolCount} 警戒
                </span>
              </div>
              <div className="text-[11px] text-slate-400 pt-1 border-t border-white/[0.06] tabular-nums flex items-center justify-between">
                <span>上架中一番賞：{summary.activePoolCount} 池</span>
                <span>追蹤玩家：{summary.trackedPlayersCount} 人</span>
              </div>
            </div>
          </div>

          {/* 玩家盈虧排行榜：前三名賺最多 vs 前三名虧最多 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                <div>
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#FDE68A]" />
                    玩家盈虧排行榜（Top {showTop10 ? '10' : '3'} 賺最多 × 虧最多）
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {playerMode === 'deposit'
                      ? '目前基準：抽中卡片原始總價值 − 累計儲值金額（正值＝歐皇大賺，負值＝高儲低中待關懷）'
                      : '目前基準：抽中卡片原始總價值 − 抽卡總消耗鑽石（反映純抽卡手氣與實戰 RTP）'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-black/45 p-1 border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setPlayerMode('deposit')}
                    className={cn(
                      'px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer',
                      playerMode === 'deposit'
                        ? 'bg-amber-400/20 text-[#FDE68A] border border-amber-300/40'
                        : 'text-slate-400 hover:text-white'
                    )}
                  >
                    依儲值計算（推薦）
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerMode('spent')}
                    className={cn(
                      'px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer',
                      playerMode === 'spent'
                        ? 'bg-amber-400/20 text-[#FDE68A] border border-amber-300/40'
                        : 'text-slate-400 hover:text-white'
                    )}
                  >
                    依抽卡消耗計算
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTop10((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-bold text-slate-300 cursor-pointer"
                >
                  {showTop10 ? '收合為 Top 3' : '展開至 Top 10'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 左欄：前三名賺最多（高歐氣 / 風控關注） */}
              <div className="rounded-xl border border-rose-400/25 bg-gradient-to-b from-rose-500/[0.06] to-transparent p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300">
                      <Crown className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-white">賺最多玩家（風控關注）</h3>
                      <p className="text-[10px] text-rose-300/80">玩家抽中價值遠高於投入成本</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-rose-300">
                    Top {winnersList.length}
                  </span>
                </div>

                {winnersList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">目前區間尚無玩家紀錄</div>
                ) : (
                  <div className="space-y-2.5">
                    {winnersList.map((p, idx) => {
                      const net = playerMode === 'deposit' ? p.netVsDeposit : p.netVsSpent;
                      const rtp = playerMode === 'deposit' ? p.rtpVsDepositPct : p.rtpVsSpentPct;
                      return (
                        <div
                          key={p.uid}
                          className="rounded-xl border border-white/[0.08] bg-black/40 p-3.5 space-y-2 hover:border-amber-300/35 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={cn(
                                  'w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 tabular-nums',
                                  idx === 0
                                    ? 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                                    : idx === 1
                                    ? 'bg-slate-200 text-slate-900'
                                    : idx === 2
                                    ? 'bg-amber-700/80 text-amber-100'
                                    : 'bg-white/10 text-slate-300'
                                )}
                              >
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="text-sm font-black text-white truncate flex items-center gap-1.5">
                                  <span>{p.username}</span>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/[0.06] text-amber-200/90 shrink-0">
                                    {p.userLevel}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono truncate">
                                  {p.email || p.uid}
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className={cn(
                                  'text-sm font-black flex items-center justify-end gap-0.5',
                                  net >= 0 ? 'text-rose-400' : 'text-emerald-400'
                                )}
                              >
                                <ArrowUpRight className="h-3.5 w-3.5" />
                                {fmtNt(net, true)}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                個人 RTP：{rtp !== null ? `${rtp.toFixed(1)}%` : '免儲開抽'}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 rounded-lg bg-white/[0.03] border border-white/[0.06] px-2.5 py-1.5 text-[11px] tabular-nums">
                            <div>
                              <span className="text-[10px] text-slate-500 block">累計儲值</span>
                              <span className="font-bold text-slate-200">{fmtNt(p.totalDeposited)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">抽卡消耗</span>
                              <span className="font-bold text-slate-200">{fmtNt(p.totalDrawSpent)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">抽中價值</span>
                              <span className="font-black text-[#FDE68A]">{fmtNt(p.totalWonCardValue)}</span>
                            </div>
                          </div>

                          {p.bestHitValue > 0 && (
                            <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2">
                              <span className="truncate">
                                最高單張：<strong className="text-slate-200">{p.bestHitName}</strong>
                              </span>
                              <span className="shrink-0 font-bold text-[#FDE68A] tabular-nums">
                                {fmtNt(p.bestHitValue)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 右欄：前三名虧最多（VIP 關懷對象） */}
              <div className="rounded-xl border border-emerald-400/25 bg-gradient-to-b from-emerald-500/[0.05] to-transparent p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-emerald-300">
                      <TrendingDown className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-white">虧最多玩家（VIP 關懷建議）</h3>
                      <p className="text-[10px] text-emerald-300/80">高儲值低回報，適合主動關懷或送券留客</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                    Top {losersList.length}
                  </span>
                </div>

                {losersList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">目前區間尚無玩家紀錄</div>
                ) : (
                  <div className="space-y-2.5">
                    {losersList.map((p, idx) => {
                      const net = playerMode === 'deposit' ? p.netVsDeposit : p.netVsSpent;
                      const rtp = playerMode === 'deposit' ? p.rtpVsDepositPct : p.rtpVsSpentPct;
                      return (
                        <div
                          key={p.uid}
                          className="rounded-xl border border-white/[0.08] bg-black/40 p-3.5 space-y-2 hover:border-amber-300/35 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-6 h-6 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-xs font-black text-slate-200 shrink-0 tabular-nums">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="text-sm font-black text-white truncate flex items-center gap-1.5">
                                  <span>{p.username}</span>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/[0.06] text-amber-200/90 shrink-0">
                                    {p.userLevel}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono truncate">
                                  {p.email || p.uid}
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className={cn(
                                  'text-sm font-black flex items-center justify-end gap-0.5',
                                  net <= 0 ? 'text-emerald-400' : 'text-rose-400'
                                )}
                              >
                                <ArrowDownRight className="h-3.5 w-3.5" />
                                {fmtNt(net, true)}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                個人 RTP：{rtp !== null ? `${rtp.toFixed(1)}%` : '0.0%'}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 rounded-lg bg-white/[0.03] border border-white/[0.06] px-2.5 py-1.5 text-[11px] tabular-nums">
                            <div>
                              <span className="text-[10px] text-slate-500 block">累計儲值</span>
                              <span className="font-bold text-slate-200">{fmtNt(p.totalDeposited)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">抽卡消耗</span>
                              <span className="font-bold text-slate-200">{fmtNt(p.totalDrawSpent)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">抽中價值</span>
                              <span className="font-black text-cyan-300">{fmtNt(p.totalWonCardValue)}</span>
                            </div>
                          </div>

                          <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2 tabular-nums">
                            <span>目前餘額：{p.currentDiamonds.toLocaleString()} 鑽 · {p.currentBonusPoints.toLocaleString()} P+</span>
                            <span>共 {p.totalDraws.toLocaleString()} 抽</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 各遊戲區域 RTP 與毛利率監控總表 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                <div>
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#FDE68A]" />
                    全遊戲區域 RTP 與毛利率監控
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    對照「理論設計（含對外 +10% 溢價換算之真實成本）」與「實際至今開出數據」，即時揪出異常高返獎區域。
                  </p>
                </div>
              </div>
              <div className="text-[11px] rounded-xl bg-black/45 border border-white/[0.08] px-3 py-1.5 text-slate-300 tabular-nums">
                現行 Wish 參數：A {Math.round(data.wishRtpConfig.lambdaA * 100)}% · B {Math.round(data.wishRtpConfig.lambdaB * 100)}% · C {Math.round(data.wishRtpConfig.lambdaC * 100)}% · D {Math.round(data.wishRtpConfig.lambdaD * 100)}%（溢價 ×{data.wishRtpConfig.frontendMarkup}）
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
              <table className="w-full text-xs text-left">
                <thead className="bg-black/50 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/[0.08]">
                  <tr>
                    <th className="px-4 py-3">遊戲區域</th>
                    <th className="px-3 py-3 text-right">累計抽數</th>
                    <th className="px-3 py-3 text-right">總營收（收鑽）</th>
                    <th className="px-3 py-3 text-right">派獎真實成本</th>
                    <th className="px-3 py-3 text-right">目前淨收益</th>
                    <th className="px-3 py-3 text-right">理論 RTP / 毛利</th>
                    <th className="px-3 py-3 text-right">實際 RTP / 毛利</th>
                    <th className="px-4 py-3 text-center">風險燈號</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] tabular-nums">
                  {data.gameAreas.map((area) => (
                    <tr key={area.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-4 py-3.5 font-bold text-white whitespace-nowrap">{area.name}</td>
                      <td className="px-3 py-3.5 text-right text-slate-300">{area.drawsCount.toLocaleString()}</td>
                      <td className="px-3 py-3.5 text-right font-bold text-slate-100">{fmtNt(area.revenue)}</td>
                      <td className="px-3 py-3.5 text-right text-slate-300">{fmtNt(area.issuedCost)}</td>
                      <td
                        className={cn(
                          'px-3 py-3.5 text-right font-black',
                          area.profit >= 0 ? 'text-[#FDE68A]' : 'text-rose-400'
                        )}
                      >
                        {fmtNt(area.profit, true)}
                      </td>
                      <td className="px-3 py-3.5 text-right text-slate-400 whitespace-nowrap">
                        {area.theoreticalRtpPct.toFixed(1)}% /{' '}
                        <span className="text-emerald-300 font-bold">{area.theoreticalMarginPct.toFixed(1)}%</span>
                      </td>
                      <td className="px-3 py-3.5 text-right whitespace-nowrap">
                        <span
                          className={cn(
                            'font-black',
                            area.revenue <= 0
                              ? 'text-slate-500'
                              : area.actualRtpPct >= 95
                              ? 'text-rose-400'
                              : area.actualRtpPct >= 80
                              ? 'text-[#FDE68A]'
                              : 'text-white'
                          )}
                        >
                          {area.revenue > 0 ? `${area.actualRtpPct.toFixed(1)}%` : '-'}
                        </span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span
                          className={cn(
                            'font-bold',
                            area.revenue <= 0
                              ? 'text-slate-500'
                              : area.actualMarginPct >= 20
                              ? 'text-emerald-400'
                              : area.actualMarginPct >= 0
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          )}
                        >
                          {area.revenue > 0 ? `${area.actualMarginPct.toFixed(1)}%` : '-'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <RiskBadge level={area.riskLevel} revenue={area.revenue} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 每個 GodPack 一番賞卡池獨立毛利率與風險監控 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                <div>
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Flame className="h-4 w-4 text-[#FDE68A]" />
                    個別卡池毛利率與風險監控（共 {filteredPools.length} 池）
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    自動把高危／虧損卡池置頂警示，協助您隨時掌握每池剩餘大獎成本與即時獲利狀態。
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-xl bg-black/45 p-1 border border-white/[0.08] w-fit">
                {(
                  [
                    { id: 'all', label: `全部 (${data.poolMonitors.length})` },
                    { id: 'active', label: `進行中 (${summary.activePoolCount})` },
                    {
                      id: 'risk',
                      label: `高危/警戒 (${data.poolMonitors.filter((p) => p.riskLevel !== 'safe').length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPoolFilter(f.id)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer',
                      poolFilter === f.id
                        ? 'bg-amber-400/20 text-[#FDE68A] border border-amber-300/40'
                        : 'text-slate-400 hover:text-white'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredPools.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 rounded-xl border border-white/[0.06] bg-black/30">
                目前篩選條件下無卡池資料
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-black/50 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/[0.08]">
                    <tr>
                      <th className="px-4 py-3">卡池名稱</th>
                      <th className="px-3 py-3 text-right">進度 / 單價</th>
                      <th className="px-3 py-3 text-right">設計理論 RTP / 毛利</th>
                      <th className="px-3 py-3 text-right">已收營收</th>
                      <th className="px-3 py-3 text-right">已派成本</th>
                      <th className="px-3 py-3 text-right">目前收益</th>
                      <th className="px-3 py-3 text-right">實際 RTP / 毛利</th>
                      <th className="px-3 py-3 text-right">剩餘獎品成本</th>
                      <th className="px-4 py-3 text-center">風險狀態</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {filteredPools.map((pool) => {
                      const pctDrawn = Math.min(100, Math.round((pool.drawnPacks / Math.max(1, pool.totalPacks)) * 100));
                      return (
                        <tr key={pool.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <Link
                                href={`/admin/card-pools/p/${pool.id}`}
                                className="font-bold text-white hover:text-[#FDE68A] transition-colors inline-flex items-center gap-1"
                              >
                                <span>{pool.name}</span>
                                <ExternalLink className="h-3 w-3 opacity-50" />
                              </Link>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              {pool.isActive ? (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 font-bold">
                                  進行中
                                </span>
                              ) : (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-white/10 text-slate-400 font-bold">
                                  已下架/草稿
                                </span>
                              )}
                              {pool.isFeatured && (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-amber-400/15 text-[#FDE68A] border border-amber-300/35 font-bold">
                                  精選
                                </span>
                              )}
                              {pool.isVipOnly && (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 font-bold">
                                  VIP
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <div className="font-bold text-slate-200">
                              {pool.drawnPacks}/{pool.totalPacks} ({pctDrawn}%)
                            </div>
                            <div className="text-[10px] text-slate-400">{pool.unitPrice.toLocaleString()} 鑽/抽</div>
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap text-slate-400">
                            {pool.theoreticalRtpPct.toFixed(1)}% /{' '}
                            <span
                              className={cn(
                                'font-bold',
                                pool.theoreticalMarginPct >= 20
                                  ? 'text-emerald-300'
                                  : pool.theoreticalMarginPct >= 0
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              )}
                            >
                              {pool.theoreticalMarginPct.toFixed(1)}%
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-slate-100 whitespace-nowrap">
                            {fmtNt(pool.actualRevenue)}
                            {pool.ticketDrawsInRange > 0 && (
                              <div className="text-[10px] text-slate-500 font-normal">
                                含 {pool.ticketDrawsInRange} 免費券
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-300 whitespace-nowrap">
                            {fmtNt(pool.actualIssuedCost)}
                          </td>
                          <td
                            className={cn(
                              'px-3 py-3 text-right font-black whitespace-nowrap',
                              pool.actualProfit >= 0 ? 'text-[#FDE68A]' : 'text-rose-400'
                            )}
                          >
                            {fmtNt(pool.actualProfit, true)}
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <span
                              className={cn(
                                'font-black',
                                pool.actualRevenue <= 0
                                  ? 'text-slate-500'
                                  : pool.actualRtpPct >= 95
                                  ? 'text-rose-400'
                                  : pool.actualRtpPct >= 80
                                  ? 'text-[#FDE68A]'
                                  : 'text-white'
                              )}
                            >
                              {pool.actualRevenue > 0 ? `${pool.actualRtpPct.toFixed(1)}%` : '-'}
                            </span>
                            <span className="text-slate-500 mx-1">/</span>
                            <span
                              className={cn(
                                'font-bold',
                                pool.actualRevenue <= 0
                                  ? 'text-slate-500'
                                  : pool.actualMarginPct >= 20
                                  ? 'text-emerald-400'
                                  : pool.actualMarginPct >= 0
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              )}
                            >
                              {pool.actualRevenue > 0 ? `${pool.actualMarginPct.toFixed(1)}%` : '-'}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right text-slate-300 whitespace-nowrap">
                            {fmtNt(pool.remainingPrizeCost)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <RiskBadge level={pool.riskLevel} revenue={pool.actualRevenue} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
