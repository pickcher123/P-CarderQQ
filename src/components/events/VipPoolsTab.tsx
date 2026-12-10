'use client';

import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import Link from 'next/link';
import { doc, getDoc } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { getTaiwanDateString, meetsVipLevel } from '@/lib/daily-wheel';
import {
  DEFAULT_VIP_DAILY_POOL_CONFIG,
  normalizeVipDailyPoolConfig,
  type VipDailyPoolConfig,
  type VipPoolPrize,
} from '@/lib/vip-daily-pool';
import {
  CheckCircle2,
  Crown,
  Gem,
  Loader2,
  Lock,
  Sparkles,
  Award,
  CircleOff,
} from 'lucide-react';
import { PPlusIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { UserProfile } from '@/types/user-profile';

interface VipPoolsTabProps {
  userProfile?: UserProfile | null;
  onNavigate?: () => void;
}

export function VipPoolsTab({ userProfile, onNavigate }: VipPoolsTabProps) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [config, setConfig] = useState<VipDailyPoolConfig>(
    DEFAULT_VIP_DAILY_POOL_CONFIG
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawnTodayLocal, setDrawnTodayLocal] = useState(false);
  const [lastResult, setLastResult] = useState<VipPoolPrize | null>(null);

  const userLevel = (userProfile as any)?.level || '新手收藏家';
  const todayStr = useMemo(() => getTaiwanDateString(), []);
  const hasDrawnToday =
    drawnTodayLocal || (userProfile as any)?.lastVipPoolDate === todayStr;
  const isUnlocked = meetsVipLevel(userLevel, config.minVipLevel);

  useEffect(() => {
    if (!firestore) return;
    let active = true;
    (async () => {
      try {
        const snap = await getDoc(doc(firestore, 'systemConfig', 'vipDailyPool'));
        if (!active) return;
        setConfig(
          normalizeVipDailyPoolConfig(
            snap.exists() ? (snap.data() as Partial<VipDailyPoolConfig>) : null
          )
        );
      } catch {
        // fallback to default
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [firestore]);

  const totalWeight = useMemo(
    () => config.prizes.reduce((sum, p) => sum + p.weight, 0),
    [config.prizes]
  );

  const handleDraw = async () => {
    if (!user) {
      toast({
        variant: 'destructive',
        title: '請先登入會員',
        description: '登入會員即可查看資格並參與 VIP 每日免費抽！',
      });
      return;
    }
    if (!isUnlocked || hasDrawnToday || isDrawing || !config.enabled) return;

    setIsDrawing(true);
    setLastResult(null);

    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/vip-pool/draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '抽獎失敗');
      }

      const prize: VipPoolPrize = data.prize;
      window.setTimeout(() => {
        setIsDrawing(false);
        setDrawnTodayLocal(true);
        setLastResult(prize);

        if (prize.rewardType !== 'empty') {
          try {
            confetti({
              particleCount: prize.rewardType === 'card' ? 100 : 55,
              spread: 70,
              origin: { y: 0.55 },
              colors: ['#FDE68A', '#F59E0B', '#38BDF8', '#FFFFFF'],
            });
          } catch {
            // ignore
          }
          toast({
            title: `🎉 恭喜獲得 ${prize.label}！`,
            description:
              prize.rewardType === 'card'
                ? '實體好卡已直接存入您的典藏庫！'
                : '獎勵已即時入帳至您的會員錢包。',
          });
        } else {
          toast({
            title: prize.label,
            description: '明日 00:00 重置後可再次免費挑戰！',
          });
        }
      }, 900);
    } catch (err: any) {
      setIsDrawing(false);
      toast({
        variant: 'destructive',
        title: '無法抽獎',
        description: err?.message || '請稍後再試',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="py-10 flex items-center justify-center gap-2 text-slate-400 text-xs">
        <Loader2 className="w-4 h-4 animate-spin text-[#FDE68A]" />
        <span>載入 VIP 專屬卡池中...</span>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* VIP 門檻與個人狀態 */}
      <div className="p-3.5 rounded-xl bg-gradient-to-r from-amber-400/[0.12] via-white/[0.03] to-transparent border border-amber-300/35 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center shrink-0">
            <Crown className="w-4.5 h-4.5 text-[#FDE68A]" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-white truncate">
              {config.title}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              門檻：<span className="text-[#FDE68A] font-bold">{config.minVipLevel}以上</span>
              {' · '}您目前為 <span className="text-white font-bold">{userLevel}</span>
            </div>
          </div>
        </div>
        <span
          className={cn(
            'text-[10px] font-black px-2 py-0.5 rounded-full border shrink-0',
            !isUnlocked
              ? 'bg-black/40 border-white/15 text-slate-400'
              : hasDrawnToday
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : 'bg-amber-400/15 border-amber-300/40 text-[#FDE68A]'
          )}
        >
          {!isUnlocked ? '未達門檻' : hasDrawnToday ? '今日已抽' : '今日免費 1 次'}
        </span>
      </div>

      {/* 抽獎結果揭曉 */}
      {lastResult && (
        <div
          className={cn(
            'p-3.5 rounded-xl border text-center space-y-1',
            lastResult.rewardType === 'empty'
              ? 'bg-white/[0.03] border-white/15'
              : 'bg-amber-400/15 border-amber-300/50'
          )}
        >
          <div
            className={cn(
              'text-sm font-black flex items-center justify-center gap-1.5',
              lastResult.rewardType === 'empty' ? 'text-slate-300' : 'text-[#FDE68A]'
            )}
          >
            {lastResult.rewardType === 'empty' ? (
              <CircleOff className="w-4 h-4 text-slate-400" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{lastResult.label}</span>
          </div>
          <p className="text-[11px] text-slate-400">
            {lastResult.rewardType === 'empty'
              ? '這次差一點點，明天 00:00 再來免費試手氣！'
              : lastResult.rewardType === 'card'
                ? '好卡已直接存入您的典藏庫，可前往查看！'
                : '獎勵已即時入帳至您的會員錢包'}
          </p>
        </div>
      )}

      {/* 主操作按鈕 */}
      {isUnlocked ? (
        <Button
          type="button"
          onClick={handleDraw}
          disabled={isDrawing || hasDrawnToday || !config.enabled}
          className={cn(
            'w-full h-11 rounded-xl font-black text-sm tracking-wide transition-all cursor-pointer',
            hasDrawnToday || !config.enabled
              ? 'bg-white/[0.05] text-slate-400 border border-white/10'
              : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_6px_24px_rgba(251,191,36,0.28)] hover:brightness-105 active:scale-[0.98]'
          )}
        >
          {isDrawing ? (
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              開獎中...
            </span>
          ) : hasDrawnToday ? (
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              今日已完成免費抽（明天 00:00 重置）
            </span>
          ) : !config.enabled ? (
            'VIP 卡池維護中'
          ) : (
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              VIP 每日免費抽 1 次
            </span>
          )}
        </Button>
      ) : (
        <Link
          href="/profile"
          onClick={onNavigate}
          className="w-full h-11 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
        >
          <Lock className="w-3.5 h-3.5 text-amber-300/80" />
          <span>升級至「{config.minVipLevel}」即可每日免費抽 1 次</span>
        </Link>
      )}

      {/* 公開機率列表（不顯示數量，僅顯示機率） */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 px-0.5">
          <span>獎項與公開機率</span>
          <span>純機率制・不限張數</span>
        </div>
        <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-0.5">
          {config.prizes.map((p) => {
            const pct =
              totalWeight > 0
                ? ((p.weight / totalWeight) * 100).toFixed(
                    (p.weight / totalWeight) * 100 < 1 ? 2 : 1
                  )
                : '0';
            return (
              <div
                key={p.id}
                className={cn(
                  'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs',
                  p.rewardType === 'card'
                    ? 'bg-amber-400/[0.08] border-amber-300/35'
                    : 'bg-white/[0.03] border-white/[0.07]'
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {p.rewardType === 'card' ? (
                    <Award className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                  ) : p.rewardType === 'diamonds' ? (
                    <Gem className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  ) : p.rewardType === 'p_points' ? (
                    <PPlusIcon className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CircleOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <span
                    className={cn(
                      'font-bold truncate',
                      p.rewardType === 'card'
                        ? 'text-[#FDE68A]'
                        : p.rewardType === 'diamonds'
                          ? 'text-cyan-200'
                          : p.rewardType === 'empty'
                            ? 'text-slate-400'
                            : 'text-slate-100'
                    )}
                  >
                    {p.label}
                  </span>
                </div>
                <span className="font-mono font-black text-[#FDE68A] tabular-nums shrink-0">
                  {pct}%
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
