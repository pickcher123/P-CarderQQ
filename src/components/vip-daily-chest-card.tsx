'use client';

import { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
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
  type TopupCouponItem,
} from '@/lib/vip-chest';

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

export function VipDailyChestCard() {
  const { user } = useUser();
  const { toast } = useToast();
  const [status, setStatus] = useState<ChestStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [showOdds, setShowOdds] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [rewardModal, setRewardModal] = useState<any | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/vip-chest/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success) {
        setStatus(data);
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

  if (!user || loading) {
    return null;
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

  return (
    <>
      <div className="relative z-10 rounded-2xl border border-amber-300/30 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
        {/* 頂部香檳金光線邊條 */}
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent pointer-events-none" />
        <div className="absolute -top-12 right-8 w-44 h-24 rounded-full bg-amber-400/10 blur-2xl pointer-events-none" />

        <div className="p-4 sm:p-5 space-y-4">
          {/* 標題列 */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black text-white tracking-wide flex items-center gap-1.5">
                    <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-[#FDE68A]" />
                    <span>VIP 每日專屬寶箱</span>
                  </h2>
                  {unlockedConfig ? (
                    <span className="rounded-full bg-amber-400/15 border border-amber-300/45 px-2.5 py-0.5 text-[10px] font-black text-[#FDE68A]">
                      已解鎖 · {unlockedConfig.name}
                    </span>
                  ) : (
                    <span className="rounded-full bg-white/[0.05] border border-white/[0.12] px-2.5 py-0.5 text-[10px] font-bold text-slate-400">
                      未解鎖
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  每日 00:00 重置 · 近 5 天內累計儲值達標即可免費開箱抽鑽石、儲值加碼券與實體球員卡
                </p>
              </div>
            </div>

            {/* 右側主操作按鈕 */}
            <div className="flex items-center gap-2 shrink-0">
              {status?.openedToday ? (
                <Button
                  type="button"
                  disabled
                  className="h-10 px-4 rounded-xl bg-white/[0.05] border border-white/[0.1] text-slate-300 font-bold text-xs gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>今日已開啟（明日 00:00 重置）</span>
                </Button>
              ) : unlockedConfig ? (
                <Button
                  type="button"
                  disabled={opening}
                  onClick={handleOpenChest}
                  className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs sm:text-sm shadow-[0_6px_20px_rgba(251,191,36,0.28)] hover:brightness-105 cursor-pointer gap-1.5"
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
                    className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs sm:text-sm cursor-pointer gap-1.5"
                  >
                    <Gem className="w-4 h-4" />
                    <span>儲值解鎖寶箱</span>
                  </Button>
                </PurchasePointsDialog>
              )}
            </div>
          </div>

          {/* 5 天儲值資格進度列 + 可用加碼券提醒 */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div className="md:col-span-2 rounded-xl bg-white/[0.03] border border-white/[0.08] px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-bold">
                  近 5 天累計儲值：<span className="text-[#FDE68A] font-black tabular-nums">NT${deposit5Days.toLocaleString()}</span>
                </span>
                {qualifyRemainText && unlockedConfig ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 tabular-nums">
                    <Clock className="w-3 h-3" />
                    資格{qualifyRemainText}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    距 {targetConfig.name} 尚差 NT${remainToTarget.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="h-2 w-full rounded-full bg-black/50 overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 via-[#FDE68A] to-amber-300 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* 目前持有可用儲值券（手機版收合於展開區內，電腦版常駐顯示） */}
            <div className={`${mobileExpanded ? 'flex' : 'hidden'} md:flex rounded-xl bg-white/[0.03] border border-white/[0.08] px-3.5 py-2.5 items-center justify-between gap-2`}>
              <div className="min-w-0">
                <div className="text-[10.5px] text-slate-400 font-bold flex items-center gap-1">
                  <Ticket className="w-3.5 h-3.5 text-[#FDE68A]" />
                  <span>可用儲值加碼券</span>
                </div>
                {status?.activeCoupons && status.activeCoupons.length > 0 ? (
                  <div className="text-xs font-black text-[#FDE68A] truncate mt-0.5 tabular-nums">
                    {status.activeCoupons[0].label}（共 {status.activeCoupons.length} 張）
                  </div>
                ) : (
                  <div className="text-xs font-bold text-slate-500 mt-0.5">尚無未使用加碼券</div>
                )}
              </div>
              {status?.activeCoupons && status.activeCoupons.length > 0 && (
                <PurchasePointsDialog>
                  <button
                    type="button"
                    className="shrink-0 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/40 px-2.5 py-1 text-[10.5px] font-black text-[#FDE68A] cursor-pointer transition"
                  >
                    去使用
                  </button>
                </PurchasePointsDialog>
              )}
            </div>
          </div>

          {/* 手機版收合／展開切換列 */}
          <button
            type="button"
            onClick={() => setMobileExpanded((v) => !v)}
            className="md:hidden w-full flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] py-2 text-[11px] font-bold text-slate-300 transition cursor-pointer"
          >
            <span>{mobileExpanded ? '收合寶箱詳情' : '展開三階寶箱、加碼券與機率'}</span>
            {mobileExpanded ? <ChevronUp className="w-3.5 h-3.5 text-[#FDE68A]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#FDE68A]" />}
          </button>

          {/* 三階寶箱卡片總覽（手機版預設隱藏，點擊上方展開） */}
          <div className={`${mobileExpanded ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-3 gap-2.5`}>
            {VIP_CHEST_TIER_LIST.map((tier) => {
              const isCurrentUnlocked = status?.unlockedTier === tier.id;
              return (
                <div
                  key={tier.id}
                  className={`rounded-xl border px-3.5 py-3 transition-all ${
                    isCurrentUnlocked
                      ? 'border-amber-300/60 bg-gradient-to-b from-amber-400/[0.12] to-white/[0.02]'
                      : 'border-white/[0.08] bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-black ${isCurrentUnlocked ? 'text-[#FDE68A]' : 'text-slate-200'}`}>
                      {tier.name}
                    </span>
                    {isCurrentUnlocked ? (
                      <span className="text-[10px] font-black text-emerald-400">目前適用</span>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    {tier.minVipLevelName}以上 · 5日儲滿 NT${tier.minDeposit5Days.toLocaleString()}
                  </p>
                  <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">最大獎</span>
                    <span className="font-bold text-amber-200 truncate">
                      {tier.rewards[tier.rewards.length - 1]?.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 展開查看各階獎池機率（手機版同步收合在展開區內） */}
          <div className={`${mobileExpanded ? 'block' : 'hidden'} md:block`}>
            <button
              type="button"
              onClick={() => setShowOdds((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-[#FDE68A] transition cursor-pointer"
            >
              <span>{showOdds ? '收合三階寶箱獎池與機率' : '查看三階寶箱獎池與機率'}</span>
              {showOdds ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showOdds && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {VIP_CHEST_TIER_LIST.map((tier) => (
                  <div
                    key={tier.id}
                    className="rounded-xl bg-black/40 border border-white/[0.07] p-3 space-y-1.5"
                  >
                    <div className="text-xs font-black text-[#FDE68A] mb-1">{tier.name} 獎池</div>
                    {tier.rewards.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-300 truncate">{r.label}</span>
                        <span className="font-mono font-bold text-slate-400 tabular-nums shrink-0">
                          {r.weight}%
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 開箱中獎結果彈窗 */}
      <Dialog open={Boolean(rewardModal)} onOpenChange={(o) => !o && setRewardModal(null)}>
        <DialogContent className="sm:max-w-md bg-[#0a0f1c] border border-amber-300/45 text-white rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black text-[#FDE68A]">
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
                      className="mx-auto max-h-56 rounded-xl border border-amber-300/40 shadow-lg object-contain"
                    />
                  )}
                  <div>
                    <span className="inline-block rounded-full bg-amber-400/20 border border-amber-300/50 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] mb-1">
                      大獎實體球員卡 · {rewardModal.card.tierCode} 賞
                    </span>
                    <p className="text-base font-black text-white">{rewardModal.card.name}</p>
                    <p className="text-xs text-slate-400 tabular-nums mt-0.5">
                      參考市值 NT${Number(rewardModal.card.value || 0).toLocaleString()} · 已發入收藏庫
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-300/35 bg-gradient-to-b from-amber-400/[0.14] to-transparent py-6 px-4 space-y-2">
                  <span className="inline-block rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[10px] font-black text-[#FDE68A]">
                    {rewardModal.rarityTag || 'VIP 獎勵'}
                  </span>
                  <div className="text-2xl font-black text-white tabular-nums">
                    {rewardModal.label}
                  </div>
                  {rewardModal.type === 'topup_coupon' && (
                    <p className="text-xs text-slate-300 tabular-nums">
                      24 小時內儲值自動套用，單筆最高加贈 {Number(rewardModal.maxBonus || 0).toLocaleString()} 鑽
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-1">
                {rewardModal.type === 'physical_card' ? (
                  <Link href="/collection" onClick={() => setRewardModal(null)}>
                    <Button className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 cursor-pointer">
                      <span>前往收藏庫查看</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  </Link>
                ) : rewardModal.type === 'topup_coupon' ? (
                  <PurchasePointsDialog>
                    <Button className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 cursor-pointer">
                      <Gem className="w-3.5 h-3.5" />
                      <span>立即去儲值套用</span>
                    </Button>
                  </PurchasePointsDialog>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRewardModal(null)}
                  className="rounded-xl border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 text-xs font-bold cursor-pointer"
                >
                  太棒了，收下獎勵
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
