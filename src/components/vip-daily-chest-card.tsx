'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Gift,
  Lock,
  Sparkles,
  Gem,
  Ticket,
  Clock,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Loader2,
  ExternalLink,
  Trophy,
  Zap,
  ShieldCheck,
} from 'lucide-react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PurchasePointsDialog } from '@/components/purchase-points-dialog';
import {
  VIP_CHEST_TIERS,
  VIP_CHEST_TIER_LIST,
  type VipChestTierId,
  type VipChestRewardOption,
  type TopupCouponItem,
} from '@/lib/vip-chest';
import { cn } from '@/lib/utils';

interface ChestStatusResponse {
  success: boolean;
  todayKey: string;
  userLevel: string;
  deposit5Days: number;
  unlockedTier: VipChestTierId | null;
  targetTier: VipChestTierId;
  openedToday: boolean;
  lastReward: any | null;
  qualificationExpiresAt: string | null;
  activeCoupons: TopupCouponItem[];
}

function ChestTierEmblem({ tierId, unlocked }: { tierId: VipChestTierId; unlocked: boolean }) {
  if (tierId === 'silver') {
    return (
      <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="chestSilverBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#090d16" />
          </linearGradient>
          <linearGradient id="chestSilverRim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f1f5f9" />
            <stop offset="50%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id="chestSilverLid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        <polygon
          points="13,2 31,2 42,13 42,31 31,42 13,42 2,31 2,13"
          fill="url(#chestSilverBg)"
          stroke="url(#chestSilverRim)"
          strokeWidth={unlocked ? '1.8' : '1.3'}
        />
        <rect x="11" y="19" width="22" height="14" rx="2.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.2" />
        <path d="M10 19.5 L13.5 12.5 H30.5 L34 19.5 Z" fill="url(#chestSilverLid)" opacity="0.92" />
        <rect x="10.5" y="18.5" width="23" height="2.4" rx="1" fill="#cbd5e1" />
        <polygon points="22,16.8 25,20.5 22,24.2 19,20.5" fill="#e2e8f0" stroke="#0f172a" strokeWidth="0.9" />
      </svg>
    );
  }

  if (tierId === 'gold') {
    return (
      <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="chestGoldBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#261b08" />
            <stop offset="100%" stopColor="#0a0d16" />
          </linearGradient>
          <linearGradient id="chestGoldRim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="48%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
          <linearGradient id="chestGoldLid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <path
          d="M22 2.5 L39 9.5 V23.5 C39 32.8 31.8 39 22 41.8 C12.2 39 5 32.8 5 23.5 V9.5 Z"
          fill="url(#chestGoldBg)"
          stroke="url(#chestGoldRim)"
          strokeWidth={unlocked ? '1.8' : '1.3'}
        />
        <rect x="11.5" y="20" width="21" height="13" rx="2.5" fill="#171005" stroke="#F59E0B" strokeWidth="1.2" />
        <path d="M10.5 20.5 L14 13.5 H30 L33.5 20.5 Z" fill="url(#chestGoldLid)" />
        <rect x="16" y="13.5" width="2.2" height="19.5" fill="#FDE68A" opacity="0.65" />
        <rect x="25.8" y="13.5" width="2.2" height="19.5" fill="#FDE68A" opacity="0.65" />
        <rect x="11" y="19" width="22" height="2.6" rx="1" fill="#FDE68A" />
        <polygon points="22,16.5 25.4,20.5 22,25 18.6,20.5" fill="#FFFBEB" stroke="#92400E" strokeWidth="0.9" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="chestLegendBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2c0d19" />
          <stop offset="55%" stopColor="#140c18" />
          <stop offset="100%" stopColor="#090c14" />
        </linearGradient>
        <linearGradient id="chestLegendRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#FB7185" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="chestLegendLid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="55%" stopColor="#F43F5E" />
          <stop offset="100%" stopColor="#9F1239" />
        </linearGradient>
      </defs>
      <polygon
        points="22,2 40,12 40,32 22,42 4,32 4,12"
        fill="url(#chestLegendBg)"
        stroke="url(#chestLegendRim)"
        strokeWidth={unlocked ? '1.9' : '1.4'}
      />
      <rect x="11.5" y="20.5" width="21" height="12.5" rx="2.5" fill="#180810" stroke="#FDE68A" strokeWidth="1.1" />
      <path d="M10.5 21 L14.2 13.5 H29.8 L33.5 21 Z" fill="url(#chestLegendLid)" />
      <path d="M17.5 11.5 L20 13.5 L22 9.5 L24 13.5 L26.5 11.5" fill="none" stroke="#FDE68A" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="11" y="19.5" width="22" height="2.4" rx="1" fill="#FDE68A" />
      <polygon points="22,16.8 25.2,21 22,25.2 18.8,21" fill="#FFFBEB" stroke="#9F1239" strokeWidth="0.9" />
    </svg>
  );
}

const CHEST_TIER_STYLES: Record<
  VipChestTierId,
  {
    topLine: string;
    selectedBorder: string;
    selectedBg: string;
    titleColor: string;
    prizeColor: string;
    barColor: string;
  }
> = {
  silver: {
    topLine: 'from-transparent via-slate-300/65 to-transparent',
    selectedBorder: 'border-slate-300/60',
    selectedBg: 'bg-gradient-to-b from-slate-200/[0.1] via-[#0d1424] to-[#070b14]',
    titleColor: 'text-slate-100',
    prizeColor: 'text-slate-200',
    barColor: 'bg-slate-300/75',
  },
  gold: {
    topLine: 'from-transparent via-[#FDE68A]/80 to-transparent',
    selectedBorder: 'border-amber-300/65',
    selectedBg: 'bg-gradient-to-b from-amber-400/[0.14] via-[#0e1526] to-[#070b14]',
    titleColor: 'text-[#FDE68A]',
    prizeColor: 'text-[#FDE68A]',
    barColor: 'bg-gradient-to-r from-[#FDE68A] to-amber-400',
  },
  legend: {
    topLine: 'from-transparent via-rose-400/70 to-amber-300/75',
    selectedBorder: 'border-amber-300/65',
    selectedBg: 'bg-gradient-to-b from-rose-500/[0.12] via-[#121222] to-[#070b14]',
    titleColor: 'text-[#FDE68A]',
    prizeColor: 'text-amber-200',
    barColor: 'bg-gradient-to-r from-amber-300 to-rose-400',
  },
};

function RewardTypeIcon({ type }: { type: VipChestRewardOption['type'] }) {
  if (type === 'physical_card') return <Trophy className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />;
  if (type === 'diamonds') return <Gem className="w-3.5 h-3.5 text-cyan-300 shrink-0" />;
  if (type === 'topup_coupon') return <Ticket className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
  return <Zap className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
}

function PrizePoolInspector({ tierId }: { tierId: VipChestTierId }) {
  const tier = VIP_CHEST_TIERS[tierId];
  const style = CHEST_TIER_STYLES[tierId];
  // 由最大獎排到保底，讓玩家一眼聚焦最有感的大獎
  const orderedRewards = useMemo(() => [...tier.rewards].reverse(), [tier.rewards]);

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#070b14]/90 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
          <span className="text-xs font-black text-white truncate">
            {tier.name} 獎池內容與機率
          </span>
        </div>
        <span className="text-[10.5px] text-slate-400 shrink-0">點擊上方寶箱切換</span>
      </div>

      <div className="divide-y divide-white/[0.05]">
        {orderedRewards.map((r) => {
          const isGrand = r.rarityTag === '大獎';
          const isMid = r.rarityTag === '中獎';
          return (
            <div
              key={r.id}
              className={cn(
                'px-3.5 py-2 flex items-center justify-between gap-3 text-xs',
                isGrand && 'bg-gradient-to-r from-amber-400/[0.1] via-amber-400/[0.03] to-transparent'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <RewardTypeIcon type={r.type} />
                <span
                  className={cn(
                    'rounded-md px-1.5 py-0.5 text-[9.5px] font-black leading-none shrink-0 border',
                    isGrand
                      ? 'bg-amber-400/20 border-amber-300/50 text-[#FDE68A]'
                      : isMid
                      ? 'bg-cyan-400/12 border-cyan-300/35 text-cyan-200'
                      : r.rarityTag === '功能券'
                      ? 'bg-amber-400/10 border-amber-300/25 text-amber-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-slate-400'
                  )}
                >
                  {r.rarityTag}
                </span>
                <span
                  className={cn(
                    'truncate',
                    isGrand ? 'font-black text-[#FDE68A]' : 'font-semibold text-slate-200'
                  )}
                >
                  {r.label}
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="hidden sm:block w-16 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out)]',
                      isGrand ? style.barColor : 'bg-white/30'
                    )}
                    style={{ width: `${Math.max(8, Math.min(100, r.weight * 2))}%` }}
                  />
                </div>
                <span
                  className={cn(
                    'w-9 text-right font-numbers font-black text-[11.5px]',
                    isGrand ? 'text-[#FDE68A]' : 'text-slate-300'
                  )}
                >
                  {r.weight}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VipDailyChestCard({
  embedded = false,
  onNavigate,
}: {
  embedded?: boolean;
  onNavigate?: () => void;
} = {}) {
  const { user } = useUser();
  const { toast } = useToast();
  const [status, setStatus] = useState<ChestStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(embedded);
  const [inspectedTier, setInspectedTier] = useState<VipChestTierId>('gold');
  const [rewardModal, setRewardModal] = useState<any | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/vip-chest/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success) {
        setStatus(data);
        setInspectedTier(data.unlockedTier || data.targetTier || 'silver');
      }
    } catch (err) {
      console.error('Failed to fetch VIP chest status:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleOpenChest = async () => {
    if (!user || opening) return;
    setOpening(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/vip-chest/open', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        toast({
          variant: 'destructive',
          title: '無法開啟寶箱',
          description: data?.error || '請稍後再試',
        });
        return;
      }
      setRewardModal(data.reward);
      await fetchStatus();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '開啟失敗',
        description: err?.message || '網路異常，請稍後再試',
      });
    } finally {
      setOpening(false);
    }
  };

  // === 未登入訪客預覽（彈窗內嵌模式可直接點選三階寶箱檢視完整獎池與機率）===
  if (!user) {
    if (!embedded) return null;
    return (
      <div className="space-y-3.5">
        {/* 頂部精簡說明與登入引導 */}
        <div className="rounded-xl border border-white/[0.09] bg-[#070b14]/85 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300/35 bg-amber-400/12 text-[#FDE68A]">
              <Gift className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black text-white">
                近 5 日累計儲值達標，每日 00:00 免費開箱
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                抽鑽石、儲值加碼券與最高 B / A 賞實體球員卡
              </p>
            </div>
          </div>
          <Link href="/login" onClick={onNavigate} className="shrink-0">
            <Button
              type="button"
              className="w-full sm:w-auto h-9 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs active:scale-[0.97] transition-[transform,filter] duration-150 ease-[var(--ease-out)] [@media(hover:hover)]:hover:brightness-105 cursor-pointer"
            >
              登入查看資格
            </Button>
          </Link>
        </div>

        {/* 三階寶箱互動選卡 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {VIP_CHEST_TIER_LIST.map((tier) => {
            const style = CHEST_TIER_STYLES[tier.id];
            const isSelected = inspectedTier === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => setInspectedTier(tier.id)}
                className={cn(
                  'group relative overflow-hidden rounded-xl border p-3 text-left active:scale-[0.98] transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A]/70',
                  isSelected
                    ? `${style.selectedBorder} ${style.selectedBg}`
                    : 'border-white/[0.08] bg-[#070b14]/75 [@media(hover:hover)]:hover:border-white/[0.18] [@media(hover:hover)]:hover:bg-white/[0.03]'
                )}
              >
                <div className={`absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r ${style.topLine} pointer-events-none`} />
                <div className="flex items-center justify-between gap-2">
                  <div className="transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-105">
                    <ChestTierEmblem tierId={tier.id} unlocked={isSelected} />
                  </div>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-bold border',
                      isSelected
                        ? 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]'
                        : 'border-white/[0.09] bg-white/[0.03] text-slate-400'
                    )}
                  >
                    {isSelected ? '查看獎池中' : '查看獎池'}
                  </span>
                </div>
                <div className="mt-2.5">
                  <div className={cn('text-sm font-black tracking-[-0.01em]', style.titleColor)}>
                    {tier.name}
                  </div>
                  <p className="text-[11px] text-slate-400 font-numbers mt-0.5">
                    {tier.minVipLevelName}+ · 5日滿 NT${tier.minDeposit5Days.toLocaleString()}
                  </p>
                </div>
                <div className="mt-2.5 pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400 shrink-0">最大獎</span>
                  <span className={cn('font-bold truncate', style.prizeColor)}>
                    {tier.rewards[tier.rewards.length - 1]?.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* 互動獎池明細面板 */}
        <PrizePoolInspector tierId={inspectedTier} />

        {/* 底部極簡規則 */}
        <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 pt-0.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>每日 00:00 重置 · 達標後每日皆可免費開啟 1 次，未達高階將自動適用對應階級</span>
        </div>
      </div>
    );
  }

  // === 載入骨架屏（與內容等高，避免切換頁籤時跳動）===
  if (loading) {
    if (!embedded) return null;
    return (
      <div className="space-y-3.5 py-0.5">
        <div className="h-[64px] rounded-xl border border-white/[0.06] bg-white/[0.03] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[138px] rounded-xl border border-white/[0.06] bg-white/[0.03] animate-pulse" />
          ))}
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-[#070b14]/70 py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#FDE68A]" />
          <span>讀取 VIP 寶箱資格中...</span>
        </div>
      </div>
    );
  }

  const unlockedConfig = status?.unlockedTier ? VIP_CHEST_TIERS[status.unlockedTier] : null;
  const targetConfig = status?.targetTier ? VIP_CHEST_TIERS[status.targetTier] : VIP_CHEST_TIERS.silver;
  const deposit5Days = status?.deposit5Days || 0;
  const progressPct = Math.min(100, Math.round((deposit5Days / targetConfig.minDeposit5Days) * 100));
  const remainToTarget = Math.max(0, targetConfig.minDeposit5Days - deposit5Days);

  let qualifyRemainText = '';
  if (status?.qualificationExpiresAt) {
    const diffMs = new Date(status.qualificationExpiresAt).getTime() - Date.now();
    if (diffMs > 0) {
      const days = Math.floor(diffMs / 86400000);
      const hours = Math.floor((diffMs % 86400000) / 3600000);
      qualifyRemainText = days > 0 ? `剩餘 ${days} 天 ${hours} 小時` : `剩餘 ${Math.max(1, hours)} 小時`;
    }
  }

  const contentBody = (
    <div className={embedded ? 'space-y-3.5' : 'p-4 sm:p-5 space-y-4'}>
      {/* 1. 標題與主操作區 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {!embedded && (
            <div className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {!embedded && (
                <h2 className="text-base sm:text-lg font-black text-white tracking-[-0.02em] flex items-center gap-1.5">
                  <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-[#FDE68A]" />
                  <span>VIP 每日專屬寶箱</span>
                </h2>
              )}
              {unlockedConfig ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/45 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>已解鎖 · {unlockedConfig.name}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/[0.12] px-2.5 py-0.5 text-[11px] font-bold text-slate-300">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>尚未解鎖寶箱</span>
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-slate-400 mt-1">
              每日 00:00 重置 · 近 5 天累計儲值達標即可免費抽鑽石、儲值加碼券與實體球員卡
            </p>
          </div>
        </div>

        {/* 右側主操作按鈕 */}
        <div className="flex items-center gap-2 shrink-0">
          {status?.openedToday ? (
            <Button
              type="button"
              disabled
              className="w-full sm:w-auto h-9 px-4 rounded-xl bg-white/[0.05] border border-white/[0.1] text-slate-300 font-bold text-xs gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>今日已開啟（明日 00:00 重置）</span>
            </Button>
          ) : unlockedConfig ? (
            <Button
              type="button"
              disabled={opening}
              onClick={handleOpenChest}
              className="w-full sm:w-auto h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs sm:text-sm shadow-[0_6px_18px_rgba(251,191,36,0.25)] [@media(hover:hover)]:hover:brightness-105 active:scale-[0.97] transition-[transform,filter] duration-150 ease-[var(--ease-out)] cursor-pointer gap-1.5"
            >
              {opening ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>開啟 {unlockedConfig.name}</span>
            </Button>
          ) : (
            <PurchasePointsDialog>
              <Button
                type="button"
                className="w-full sm:w-auto h-9 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs sm:text-sm [@media(hover:hover)]:hover:brightness-105 active:scale-[0.97] transition-[transform,filter] duration-150 ease-[var(--ease-out)] cursor-pointer gap-1.5"
              >
                <Gem className="w-4 h-4" />
                <span>儲值解鎖寶箱</span>
              </Button>
            </PurchasePointsDialog>
          )}
        </div>
      </div>

      {/* 2. 近 5 天儲值資格進度 + 可用儲值加碼券 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className="md:col-span-7 rounded-xl bg-[#070b14]/85 border border-white/[0.08] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-bold">
              近 5 天累計儲值{' '}
              <span className="text-[#FDE68A] font-black font-numbers ml-1">
                NT${deposit5Days.toLocaleString()}
              </span>
            </span>
            {qualifyRemainText && unlockedConfig ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 font-numbers shrink-0">
                <Clock className="w-3 h-3" />
                資格{qualifyRemainText}
              </span>
            ) : (
              <span className="text-[11px] text-slate-400 font-numbers shrink-0">
                距 {targetConfig.name} 差 NT${remainToTarget.toLocaleString()}
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-[#FDE68A] to-amber-300 transition-[width] duration-300 ease-[var(--ease-out)]"
              style={{ width: `${Math.max(deposit5Days > 0 ? 4 : 0, progressPct)}%` }}
            />
          </div>
        </div>

        {/* 可用儲值加碼券 */}
        <div
          className={cn(
            mobileExpanded ? 'flex' : 'hidden',
            'md:flex md:col-span-5 rounded-xl bg-[#070b14]/85 border border-white/[0.08] px-3.5 py-2.5 items-center justify-between gap-2.5'
          )}
        >
          <div className="min-w-0">
            <div className="text-[10.5px] text-slate-400 font-bold flex items-center gap-1.5">
              <Ticket className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
              <span>可用儲值加碼券</span>
            </div>
            {status?.activeCoupons && status.activeCoupons.length > 0 ? (
              <div className="text-xs font-black text-[#FDE68A] truncate mt-0.5 font-numbers">
                {status.activeCoupons[0].label}（共 {status.activeCoupons.length} 張）
              </div>
            ) : (
              <div className="text-[11px] font-medium text-slate-400 mt-0.5 truncate">
                尚無可用加碼券 · 開箱隨機獲得
              </div>
            )}
          </div>
          {status?.activeCoupons && status.activeCoupons.length > 0 && (
            <PurchasePointsDialog>
              <button
                type="button"
                className="shrink-0 rounded-lg bg-amber-400/15 [@media(hover:hover)]:hover:bg-amber-400/25 active:scale-[0.96] border border-amber-300/45 px-2.5 py-1 text-[10.5px] font-black text-[#FDE68A] cursor-pointer transition-[transform,background-color] duration-150 ease-[var(--ease-out)]"
              >
                去使用
              </button>
            </PurchasePointsDialog>
          )}
        </div>
      </div>

      {/* 手機版收合／展開切換列（僅獨立頁顯示） */}
      {!embedded && (
        <button
          type="button"
          onClick={() => setMobileExpanded((v) => !v)}
          className="md:hidden w-full flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.03] active:scale-[0.98] border border-white/[0.08] py-2 text-[11px] font-bold text-slate-300 transition-[transform,background-color] duration-150 cursor-pointer"
        >
          <span>{mobileExpanded ? '收合寶箱詳情' : '展開三階寶箱、加碼券與機率'}</span>
          {mobileExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#FDE68A]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#FDE68A]" />
          )}
        </button>
      )}

      {/* 3. 三階互動寶箱卡片總覽（點擊任一寶箱立即於下方切換檢視獎池與機率） */}
      <div className={`${mobileExpanded ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-3 gap-2.5`}>
        {VIP_CHEST_TIER_LIST.map((tier) => {
          const isCurrentUnlocked = status?.unlockedTier === tier.id;
          const isNextTarget = !isCurrentUnlocked && status?.targetTier === tier.id;
          const isInspected = inspectedTier === tier.id;
          const style = CHEST_TIER_STYLES[tier.id];

          return (
            <button
              key={tier.id}
              type="button"
              onClick={() => setInspectedTier(tier.id)}
              className={cn(
                'group relative overflow-hidden rounded-xl border p-3 text-left active:scale-[0.98] transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A]/70',
                isInspected
                  ? `${style.selectedBorder} ${style.selectedBg}`
                  : isCurrentUnlocked
                  ? 'border-amber-300/45 bg-amber-400/[0.06] [@media(hover:hover)]:hover:border-amber-300/65'
                  : 'border-white/[0.08] bg-[#070b14]/75 [@media(hover:hover)]:hover:border-white/[0.18] [@media(hover:hover)]:hover:bg-white/[0.03]'
              )}
            >
              {/* 頂部階級光線條 */}
              <div className={`absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r ${style.topLine} pointer-events-none`} />

              <div className="flex items-center justify-between gap-2">
                <div className="transition-transform duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-105">
                  <ChestTierEmblem tierId={tier.id} unlocked={isCurrentUnlocked || isInspected} />
                </div>

                {isCurrentUnlocked ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-black text-emerald-300 shrink-0">
                    目前適用
                  </span>
                ) : isNextTarget ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/12 border border-amber-300/35 px-2 py-0.5 text-[10px] font-bold text-[#FDE68A] shrink-0">
                    下一目標
                  </span>
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-slate-500 shrink-0">
                    <Lock className="w-3 h-3" />
                  </span>
                )}
              </div>

              <div className="mt-2.5">
                <div className={cn('text-sm font-black tracking-[-0.01em]', isCurrentUnlocked ? 'text-[#FDE68A]' : style.titleColor)}>
                  {tier.name}
                </div>
                <p className="text-[11px] text-slate-400 font-numbers mt-0.5 leading-snug">
                  {tier.minVipLevelName}+ · 5日滿 NT${tier.minDeposit5Days.toLocaleString()}
                </p>
              </div>

              <div className="mt-2.5 pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400 shrink-0">最大獎</span>
                <span className={cn('font-bold truncate', style.prizeColor)}>
                  {tier.rewards[tier.rewards.length - 1]?.label}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4. 單一互動式獎池與機率明細面板（切換上方三階寶箱即時更新） */}
      <div className={`${mobileExpanded ? 'block' : 'hidden'} md:block`}>
        <PrizePoolInspector tierId={inspectedTier} />
      </div>
    </div>
  );

  return (
    <>
      {embedded ? (
        contentBody
      ) : (
        <div className="relative z-10 rounded-2xl border border-amber-300/30 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent pointer-events-none" />
          <div className="absolute -top-12 right-8 w-44 h-24 rounded-full bg-amber-400/10 blur-2xl pointer-events-none" />
          {contentBody}
        </div>
      )}

      {/* 開箱中獎結果彈窗 */}
      <Dialog open={Boolean(rewardModal)} onOpenChange={(o) => !o && setRewardModal(null)}>
        <DialogContent className="sm:max-w-md bg-[#0a0f1c] border border-amber-300/45 text-white rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black text-[#FDE68A] tracking-[-0.02em]">
              <Sparkles className="w-5 h-5" />
              <span>恭喜開啟 {rewardModal?.tierName}！</span>
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-xs">
              今日 VIP 專屬獎勵已即時發放至您的帳戶
            </DialogDescription>
          </DialogHeader>

          {rewardModal && (
            <div className="py-4 space-y-4 text-center">
              {rewardModal.type === 'physical_card' && rewardModal.card ? (
                <div className="space-y-3">
                  {rewardModal.card.imageUrl && (
                    <img
                      src={rewardModal.card.imageUrl}
                      alt={rewardModal.card.name}
                      className="mx-auto max-h-56 rounded-xl shadow-[0_16px_36px_rgba(0,0,0,0.85)] object-contain"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const el = e.currentTarget;
                        if (!el.dataset.fb) {
                          el.dataset.fb = '1';
                          el.src = PLACEHOLDER_CARD_IMAGE;
                        }
                      }}
                    />
                  )}
                  <div>
                    <span className="inline-block rounded-full bg-amber-400/20 border border-amber-300/50 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] mb-1">
                      大獎實體球員卡 · {rewardModal.card.tierCode} 賞
                    </span>
                    <p className="text-base font-black text-white">{rewardModal.card.name}</p>
                    <p className="text-xs text-slate-400 font-numbers mt-0.5">
                      參考市值 NT${Number(rewardModal.card.value || 0).toLocaleString()} · 已發入收藏庫
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-300/35 bg-gradient-to-b from-amber-400/[0.14] to-transparent py-6 px-4 space-y-2">
                  <span className="inline-block rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[10px] font-black text-[#FDE68A]">
                    {rewardModal.rarityTag || 'VIP 獎勵'}
                  </span>
                  <div className="text-2xl font-black text-white font-numbers">
                    {rewardModal.label}
                  </div>
                  {rewardModal.type === 'topup_coupon' && (
                    <p className="text-xs text-slate-300 font-numbers">
                      24 小時內儲值自動套用，單筆最高加贈 {Number(rewardModal.maxBonus || 0).toLocaleString()} 鑽
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-1">
                {rewardModal.type === 'physical_card' ? (
                  <Link
                    href="/collection"
                    onClick={() => {
                      setRewardModal(null);
                      onNavigate?.();
                    }}
                  >
                    <Button className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 active:scale-[0.97] transition-[transform,filter] duration-150 cursor-pointer">
                      <span>前往收藏庫查看</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                ) : rewardModal.type === 'topup_coupon' ? (
                  <PurchasePointsDialog>
                    <Button className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 active:scale-[0.97] transition-[transform,filter] duration-150 cursor-pointer">
                      <Gem className="w-3.5 h-3.5" />
                      <span>立即去儲值套用</span>
                    </Button>
                  </PurchasePointsDialog>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRewardModal(null)}
                  className="rounded-xl border-white/15 bg-white/[0.04] [@media(hover:hover)]:hover:bg-white/[0.08] text-slate-200 text-xs font-bold active:scale-[0.97] transition-[transform,background-color] duration-150 cursor-pointer"
                >
                  收下獎勵
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
