'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { MEMBER_LEVEL_ORDER, type MemberLevelName } from '@/lib/daily-wheel';
import {
  DEFAULT_VIP_DAILY_POOL_CONFIG,
  normalizeVipDailyPoolConfig,
  type VipDailyPoolConfig,
  type VipPoolPrize,
  type VipPoolRewardType,
} from '@/lib/vip-daily-pool';
import {
  Crown,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';

export default function AdminVipPoolPage() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [title, setTitle] = useState(DEFAULT_VIP_DAILY_POOL_CONFIG.title);
  const [description, setDescription] = useState(
    DEFAULT_VIP_DAILY_POOL_CONFIG.description
  );
  const [minVipLevel, setMinVipLevel] = useState<MemberLevelName>(
    DEFAULT_VIP_DAILY_POOL_CONFIG.minVipLevel
  );
  const [prizes, setPrizes] = useState<VipPoolPrize[]>(
    DEFAULT_VIP_DAILY_POOL_CONFIG.prizes
  );

  useEffect(() => {
    if (!firestore) return;
    let active = true;
    (async () => {
      try {
        const snap = await getDoc(doc(firestore, 'systemConfig', 'vipDailyPool'));
        if (!active) return;
        const cfg = normalizeVipDailyPoolConfig(
          snap.exists() ? (snap.data() as Partial<VipDailyPoolConfig>) : null
        );
        setEnabled(cfg.enabled);
        setTitle(cfg.title);
        setDescription(cfg.description);
        setMinVipLevel(cfg.minVipLevel);
        setPrizes(cfg.prizes);
      } catch (err) {
        console.error('[AdminVipPool] load failed:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [firestore]);

  const stats = useMemo(() => {
    const totalWeight = prizes.reduce(
      (sum, p) => sum + Math.max(0, Number(p.weight) || 0),
      0
    );
    const emptyWeight = prizes
      .filter((p) => p.rewardType === 'empty')
      .reduce((sum, p) => sum + Math.max(0, Number(p.weight) || 0), 0);
    const hitRatePct =
      totalWeight > 0 ? ((totalWeight - emptyWeight) / totalWeight) * 100 : 0;
    const emptyRatePct = totalWeight > 0 ? (emptyWeight / totalWeight) * 100 : 0;
    return { totalWeight, hitRatePct, emptyRatePct };
  }, [prizes]);

  const updatePrize = (index: number, patch: Partial<VipPoolPrize>) => {
    setPrizes((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  };

  const handleAddPrize = () => {
    setPrizes((prev) => [
      ...prev,
      {
        id: `vip-${Date.now()}`,
        label: '100 紅利 P+',
        rewardType: 'p_points',
        amount: 100,
        weight: 10,
        cardImageUrl: '',
      },
    ]);
  };

  const handleRemovePrize = (index: number) => {
    if (prizes.length <= 1) {
      toast({ variant: 'destructive', title: '至少需要保留 1 個獎項' });
      return;
    }
    setPrizes((prev) => prev.filter((_, i) => i !== index));
  };

  const handleResetDefault = () => {
    setEnabled(true);
    setTitle(DEFAULT_VIP_DAILY_POOL_CONFIG.title);
    setDescription(DEFAULT_VIP_DAILY_POOL_CONFIG.description);
    setMinVipLevel(DEFAULT_VIP_DAILY_POOL_CONFIG.minVipLevel);
    setPrizes(DEFAULT_VIP_DAILY_POOL_CONFIG.prizes);
    toast({ title: '已恢復預設配置（請記得點「儲存設定」）' });
  };

  const handleSave = async () => {
    if (!firestore) return;
    const valid = prizes.filter((p) => (Number(p.weight) || 0) > 0);
    if (valid.length < 1) {
      toast({
        variant: 'destructive',
        title: '設定無效',
        description: '請至少保留 1 個機率權重大於 0 的獎項。',
      });
      return;
    }

    setIsSaving(true);
    try {
      const payload: VipDailyPoolConfig = {
        enabled,
        title: title.trim() || DEFAULT_VIP_DAILY_POOL_CONFIG.title,
        description:
          description.trim() || DEFAULT_VIP_DAILY_POOL_CONFIG.description,
        minVipLevel,
        prizes: valid.map((p, idx) => ({
          id: p.id || `vip-${idx + 1}`,
          label: p.label.trim() || '獎項',
          rewardType: p.rewardType,
          amount:
            p.rewardType === 'empty'
              ? 0
              : Math.max(0, Math.round(Number(p.amount) || 0)),
          weight: Math.max(0.01, Number(p.weight) || 0),
          cardImageUrl: p.cardImageUrl?.trim() || '',
        })),
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(firestore, 'systemConfig', 'vipDailyPool'), payload, {
        merge: true,
      });
      setPrizes(payload.prizes);
      toast({
        title: 'VIP 卡池設定已儲存',
        description: `門檻：${payload.minVipLevel}以上，共 ${payload.prizes.length} 個機率獎項。`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '儲存失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#FDE68A]" />
        <span>載入 VIP 卡池設定中...</span>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* 標題列 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0a0f1c] border border-white/[0.08] border-t-amber-300/60 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <span className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
          <div>
            <h1 className="text-xl font-black text-white flex items-center gap-2">
              <Crown className="w-5 h-5 text-[#FDE68A]" />
              VIP 每日免費卡池管理
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              純機率制（不限獎品數量），指定等級以上每日免費抽 1 次，支援空門、好卡、紅利與鑽石
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs font-bold text-slate-200 cursor-pointer">
            <span>啟用卡池</span>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </label>
          <Button
            variant="outline"
            onClick={handleResetDefault}
            className="h-10 rounded-xl border-white/10 bg-white/[0.03] text-slate-300 hover:text-white text-xs font-bold gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            恢復預設
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving}
            className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 shadow-lg"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            儲存設定
          </Button>
        </div>
      </div>

      {/* 基本設定 & 機率統計 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#0a0f1c] border border-amber-300/30 rounded-2xl p-4 space-y-1.5">
          <label className="text-[11px] font-bold text-amber-200 block">
            最低解鎖會員等級
          </label>
          <select
            value={minVipLevel}
            onChange={(e) => setMinVipLevel(e.target.value as MemberLevelName)}
            className="w-full h-10 px-3 rounded-xl bg-black/50 border border-amber-300/35 text-[#FDE68A] text-sm font-black focus:outline-none"
          >
            {MEMBER_LEVEL_ORDER.map((lv) => (
              <option key={lv} value={lv} className="bg-[#0a0f1c] text-white">
                {lv}以上
              </option>
            ))}
          </select>
        </div>

        <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-400">綜合中獎率（非空門）</div>
          <div className="text-2xl font-black text-emerald-400 tabular-nums mt-1">
            {stats.hitRatePct.toFixed(2)}%
          </div>
        </div>

        <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-400">空門機率（銘謝惠顧）</div>
          <div className="text-2xl font-black text-slate-300 tabular-nums mt-1">
            {stats.emptyRatePct.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* 卡池名稱與說明 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0a0f1c] border border-white/[0.08] rounded-2xl p-4">
        <div>
          <label className="text-[11px] font-bold text-slate-400 block mb-1">
            卡池標題
          </label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-9 bg-black/40 border-white/10 text-white text-xs rounded-lg"
          />
        </div>
        <div>
          <label className="text-[11px] font-bold text-slate-400 block mb-1">
            副標題說明
          </label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="h-9 bg-black/40 border-white/10 text-white text-xs rounded-lg"
          />
        </div>
      </div>

      {/* 獎項機率列表 */}
      <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#FDE68A]" />
            獎項與公開機率設定（不限數量）
          </h2>
          <Button
            type="button"
            onClick={handleAddPrize}
            variant="outline"
            className="h-9 rounded-xl border-amber-300/35 bg-amber-400/10 hover:bg-amber-400/20 text-[#FDE68A] text-xs font-black gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            新增獎項
          </Button>
        </div>

        <div className="space-y-2.5">
          {prizes.map((p, idx) => {
            const pct =
              stats.totalWeight > 0
                ? ((Math.max(0, Number(p.weight) || 0) / stats.totalWeight) * 100).toFixed(2)
                : '0.00';
            return (
              <div
                key={p.id}
                className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-slate-400 block mb-1">
                      獎項類型
                    </label>
                    <select
                      value={p.rewardType}
                      onChange={(e) => {
                        const nextType = e.target.value as VipPoolRewardType;
                        updatePrize(idx, {
                          rewardType: nextType,
                          amount: nextType === 'empty' ? 0 : p.amount || 50,
                          label:
                            nextType === 'empty'
                              ? '銘謝惠顧（明日再戰）'
                              : nextType === 'card'
                                ? 'VIP 精選球星卡'
                                : nextType === 'diamonds'
                                  ? `${p.amount || 20} 鑽石`
                                  : `${p.amount || 50} 紅利 P+`,
                        });
                      }}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0d1424] border border-white/10 text-white text-xs font-bold focus:outline-none"
                    >
                      <option value="empty">銘謝惠顧（空門）</option>
                      <option value="p_points">紅利點數 (P+)</option>
                      <option value="diamonds">鑽石</option>
                      <option value="card">實體好卡（直入收藏庫）</option>
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="text-[10px] text-slate-400 block mb-1">
                      獎項名稱
                    </label>
                    <Input
                      value={p.label}
                      onChange={(e) => updatePrize(idx, { label: e.target.value })}
                      className="h-9 bg-black/40 border-white/10 text-white text-xs rounded-lg"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] text-slate-400 block mb-1">
                      {p.rewardType === 'card'
                        ? '卡片估值(鑽)'
                        : p.rewardType === 'empty'
                          ? '數量（無）'
                          : '發放數量'}
                    </label>
                    <Input
                      type="number"
                      min={0}
                      disabled={p.rewardType === 'empty'}
                      value={p.rewardType === 'empty' ? 0 : p.amount}
                      onChange={(e) =>
                        updatePrize(idx, {
                          amount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                        })
                      }
                      className="h-9 bg-black/40 border-white/10 text-white text-xs tabular-nums rounded-lg"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] text-slate-400 block mb-1">
                      權重（{pct}%）
                    </label>
                    <Input
                      type="number"
                      min={0}
                      step="0.5"
                      value={p.weight}
                      onChange={(e) =>
                        updatePrize(idx, {
                          weight: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="h-9 bg-black/40 border-white/10 text-[#FDE68A] font-bold text-xs tabular-nums rounded-lg"
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemovePrize(idx)}
                      className="h-9 w-9 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                {p.rewardType === 'card' && (
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      卡片圖片網址（選填）
                    </label>
                    <Input
                      value={p.cardImageUrl || ''}
                      onChange={(e) =>
                        updatePrize(idx, { cardImageUrl: e.target.value })
                      }
                      placeholder="https://..."
                      className="h-8 bg-black/40 border-white/10 text-slate-200 text-xs rounded-lg"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
