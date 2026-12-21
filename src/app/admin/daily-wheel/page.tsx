'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { setDoc } from '@/lib/audited-firestore';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  DEFAULT_DAILY_WHEEL_CONFIG,
  normalizeDailyWheelConfig,
  type DailyWheelConfig,
  type DailyWheelRewardType,
  type DailyWheelSegment,
} from '@/lib/daily-wheel';
import {
  Disc3,
  Gem,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PPlusIcon } from '@/components/icons';

export default function AdminDailyWheelPage() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [segments, setSegments] = useState<DailyWheelSegment[]>(
    DEFAULT_DAILY_WHEEL_CONFIG.segments
  );

  useEffect(() => {
    if (!firestore) return;
    let active = true;
    (async () => {
      try {
        const snap = await getDoc(doc(firestore, 'systemConfig', 'dailyWheel'));
        if (!active) return;
        const cfg = normalizeDailyWheelConfig(
          snap.exists() ? (snap.data() as Partial<DailyWheelConfig>) : null
        );
        setEnabled(cfg.enabled);
        setSegments(cfg.segments);
      } catch (err) {
        console.error('[AdminDailyWheel] load failed:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [firestore]);

  const stats = useMemo(() => {
    const totalWeight = segments.reduce(
      (sum, s) => sum + Math.max(0, Number(s.weight) || 0),
      0
    );
    let expectedPPoints = 0;
    let expectedDiamonds = 0;
    if (totalWeight > 0) {
      for (const s of segments) {
        const prob = Math.max(0, Number(s.weight) || 0) / totalWeight;
        const amt = Math.max(0, Number(s.amount) || 0);
        if (s.rewardType === 'diamonds') {
          expectedDiamonds += prob * amt;
        } else {
          expectedPPoints += prob * amt;
        }
      }
    }
    return { totalWeight, expectedPPoints, expectedDiamonds };
  }, [segments]);

  const updateSegment = (
    index: number,
    patch: Partial<DailyWheelSegment>
  ) => {
    setSegments((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  };

  const handleAddSegment = () => {
    if (segments.length >= 12) {
      toast({
        variant: 'destructive',
        title: '最多支援 12 個轉盤格',
        description: '建議維持 6～10 格，視覺與體驗最佳。',
      });
      return;
    }
    setSegments((prev) => [
      ...prev,
      {
        id: `seg-${Date.now()}`,
        label: '20 紅利',
        rewardType: 'p_points',
        amount: 20,
        weight: 10,
      },
    ]);
  };

  const handleRemoveSegment = (index: number) => {
    if (segments.length <= 2) {
      toast({
        variant: 'destructive',
        title: '至少需要 2 個轉盤格',
      });
      return;
    }
    setSegments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleResetDefault = () => {
    setEnabled(true);
    setSegments(DEFAULT_DAILY_WHEEL_CONFIG.segments);
    toast({ title: '已套用預設配置（請記得點「儲存設定」）' });
  };

  const handleSave = async () => {
    if (!firestore) return;
    const valid = segments.filter((s) => (Number(s.weight) || 0) > 0);
    if (valid.length < 2) {
      toast({
        variant: 'destructive',
        title: '設定無效',
        description: '請至少保留 2 個權重大於 0 的轉盤獎項。',
      });
      return;
    }

    setIsSaving(true);
    try {
      const payload: DailyWheelConfig = {
        enabled,
        segments: valid.map((s, idx) => ({
          id: s.id || `seg-${idx + 1}`,
          label:
            s.label.trim() ||
            (s.rewardType === 'diamonds'
              ? `${Math.round(Number(s.amount) || 0)} 鑽石`
              : `${Math.round(Number(s.amount) || 0)} 紅利`),
          rewardType: s.rewardType,
          amount: Math.max(0, Math.round(Number(s.amount) || 0)),
          weight: Math.max(0.01, Number(s.weight) || 0),
        })),
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(firestore, 'systemConfig', 'dailyWheel'), payload, {
        merge: true,
      });
      setSegments(payload.segments);
      toast({
        title: '每日轉盤設定已儲存',
        description: `共 ${payload.segments.length} 個獎項，前台已即時生效。`,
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
        <span>載入每日轉盤設定中...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* 標題列 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0a0f1c] border border-white/[0.08] border-t-amber-300/60 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <span className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
          <div>
            <h1 className="text-xl font-black text-white flex items-center gap-2">
              <Disc3 className="w-5 h-5 text-[#FDE68A]" />
              每日轉盤設定
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              自由設定轉盤獎品（紅利點數 / 鑽石）與中獎機率，每人每日（台灣時間 00:00 重置）免費抽 1 次
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs font-bold text-slate-200 cursor-pointer">
            <span>啟用轉盤</span>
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

      {/* 期望值成本儀表板 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-2xl p-4">
          <div className="text-[11px] font-bold text-slate-400">總權重 / 格數</div>
          <div className="text-2xl font-black text-white tabular-nums mt-1">
            {stats.totalWeight.toFixed(1)}{' '}
            <span className="text-xs font-bold text-slate-400">
              （{segments.length} 格）
            </span>
          </div>
        </div>
        <div className="bg-[#0a0f1c] border border-amber-300/25 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
            <PPlusIcon className="w-3.5 h-3.5" />
            單次平均發放紅利（期望值）
          </div>
          <div className="text-2xl font-black text-[#FDE68A] tabular-nums mt-1">
            {stats.expectedPPoints.toFixed(2)}{' '}
            <span className="text-xs font-bold text-amber-200/70">P+ / 次</span>
          </div>
        </div>
        <div className="bg-[#0a0f1c] border border-cyan-400/25 rounded-2xl p-4">
          <div className="text-[11px] font-bold text-cyan-200 flex items-center gap-1.5">
            <Gem className="w-3.5 h-3.5 text-cyan-300" />
            單次平均發放鑽石（期望值）
          </div>
          <div className="text-2xl font-black text-cyan-300 tabular-nums mt-1">
            {stats.expectedDiamonds.toFixed(2)}{' '}
            <span className="text-xs font-bold text-cyan-200/70">鑽 / 次</span>
          </div>
        </div>
      </div>

      {/* 獎項清單編輯器 */}
      <div className="bg-[#0a0f1c] border border-white/[0.08] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#FDE68A]" />
            轉盤獎項與機率設定
          </h2>
          <Button
            type="button"
            onClick={handleAddSegment}
            variant="outline"
            className="h-9 rounded-xl border-amber-300/35 bg-amber-400/10 hover:bg-amber-400/20 text-[#FDE68A] text-xs font-black gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            新增獎項格
          </Button>
        </div>

        <div className="space-y-2">
          {segments.map((seg, idx) => {
            const pct =
              stats.totalWeight > 0
                ? ((Math.max(0, Number(seg.weight) || 0) / stats.totalWeight) * 100).toFixed(2)
                : '0.00';
            return (
              <div
                key={seg.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]"
              >
                <div className="sm:col-span-1 text-xs font-black text-slate-400 tabular-nums">
                  #{idx + 1}
                </div>

                {/* 顯示名稱 */}
                <div className="sm:col-span-3">
                  <label className="text-[10px] text-slate-400 block mb-1">
                    轉盤顯示文字
                  </label>
                  <Input
                    value={seg.label}
                    onChange={(e) => updateSegment(idx, { label: e.target.value })}
                    placeholder="例：50 紅利"
                    className="h-9 bg-black/40 border-white/10 text-white text-xs rounded-lg"
                  />
                </div>

                {/* 獎品類型 */}
                <div className="sm:col-span-3">
                  <label className="text-[10px] text-slate-400 block mb-1">
                    獎品類型
                  </label>
                  <select
                    value={seg.rewardType}
                    onChange={(e) => {
                      const nextType = e.target.value as DailyWheelRewardType;
                      updateSegment(idx, {
                        rewardType: nextType,
                        label: `${seg.amount} ${nextType === 'diamonds' ? '鑽石' : '紅利'}`,
                      });
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0d1424] border border-white/10 text-white text-xs font-bold focus:outline-none focus:border-amber-300/50"
                  >
                    <option value="p_points">紅利點數 (P+)</option>
                    <option value="diamonds">鑽石</option>
                  </select>
                </div>

                {/* 數量 */}
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-slate-400 block mb-1">
                    發放數量
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={seg.amount}
                    onChange={(e) => {
                      const amt = Math.max(0, Math.round(Number(e.target.value) || 0));
                      updateSegment(idx, {
                        amount: amt,
                        label: `${amt} ${seg.rewardType === 'diamonds' ? '鑽石' : '紅利'}`,
                      });
                    }}
                    className="h-9 bg-black/40 border-white/10 text-white text-xs tabular-nums rounded-lg"
                  />
                </div>

                {/* 權重與機率 */}
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-slate-400 block mb-1">
                    機率權重（實算 {pct}%）
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={seg.weight}
                    onChange={(e) =>
                      updateSegment(idx, {
                        weight: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="h-9 bg-black/40 border-white/10 text-[#FDE68A] font-bold text-xs tabular-nums rounded-lg"
                  />
                </div>

                {/* 刪除 */}
                <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveSegment(idx)}
                    className="h-9 w-9 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
