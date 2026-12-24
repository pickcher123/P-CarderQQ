'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { setDoc } from '@/lib/audited-firestore';
import { useFirestore, useUser } from '@/firebase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import {
  Loader2,
  Save,
  Plus,
  Trash2,
  RotateCcw,
  Trophy,
  Play,
  RefreshCw,
  Gem,
  Users,
  Clock,
} from 'lucide-react';
import {
  DEFAULT_DAILY_BINGO_CONFIG,
  DEFAULT_DAILY_BINGO_PRIZES,
  normalizeDailyBingoConfig,
  type DailyBingoConfig,
  type DailyBingoPrizeTier,
} from '@/lib/daily-bingo';

interface TodayBingoStatus {
  dateStr: string;
  status: 'upcoming' | 'open' | 'locked' | 'drawn';
  totalNumbers: number;
  pickedCount: number;
  winners: Array<{
    number: number;
    tierName: string;
    diamonds: number;
    displayName: string | null;
    memberCode: string | null;
  }>;
  drawSeedHash: string | null;
}

export default function AdminDailyBingoPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [config, setConfig] = useState<DailyBingoConfig>(DEFAULT_DAILY_BINGO_CONFIG);
  const [todayStatus, setTodayStatus] = useState<TodayBingoStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const loadConfig = useCallback(async () => {
    if (!firestore) return;
    setLoading(true);
    try {
      const snap = await getDoc(doc(firestore, 'systemConfig', 'dailyBingo'));
      const normalized = normalizeDailyBingoConfig(
        snap.exists() ? (snap.data() as Partial<DailyBingoConfig>) : null
      );
      setConfig(normalized);
    } catch (err) {
      console.error('[AdminDailyBingo] loadConfig error:', err);
    } finally {
      setLoading(false);
    }
  }, [firestore]);

  const loadTodayStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const headers: Record<string, string> = {};
      if (user) {
        const token = await user.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/daily-bingo/status', { headers, cache: 'no-store' });
      const json = await res.json();
      if (json?.success) {
        setTodayStatus({
          dateStr: json.dateStr,
          status: json.status,
          totalNumbers: json.totalNumbers,
          pickedCount: json.pickedCount,
          winners: json.winners || [],
          drawSeedHash: json.drawSeedHash || null,
        });
      }
    } catch (err) {
      console.error('[AdminDailyBingo] loadTodayStatus error:', err);
    } finally {
      setLoadingStatus(false);
    }
  }, [user]);

  useEffect(() => {
    loadConfig();
    loadTodayStatus();
  }, [loadConfig, loadTodayStatus]);

  const updatePrize = (idx: number, patch: Partial<DailyBingoPrizeTier>) => {
    setConfig((prev) => ({
      ...prev,
      prizes: prev.prizes.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  };

  const addPrizeTier = () => {
    setConfig((prev) => ({
      ...prev,
      prizes: [
        ...prev.prizes,
        {
          id: `tier_${Date.now()}`,
          tierName: `加碼獎 ${prev.prizes.length + 1}`,
          diamonds: 30,
          count: 5,
        },
      ],
    }));
  };

  const removePrizeTier = (idx: number) => {
    setConfig((prev) => {
      if (prev.prizes.length <= 1) return prev;
      return {
        ...prev,
        prizes: prev.prizes.filter((_, i) => i !== idx),
      };
    });
  };

  const handleSave = async () => {
    if (!firestore || saving) return;
    setSaving(true);
    try {
      const normalized = normalizeDailyBingoConfig(config);
      await setDoc(
        doc(firestore, 'systemConfig', 'dailyBingo'),
        {
          ...normalized,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setConfig(normalized);
      toast({
        title: '✅ 已儲存每日 Bingo 設定',
        description: `共 ${normalized.prizes.length} 個獎項、總計 ${normalized.prizes.reduce((s, p) => s + p.count, 0)} 個中獎名額（全部發鑽石）。`,
      });
      await loadTodayStatus();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '儲存失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleManualDraw = async () => {
    if (!user || drawing) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        '確定要立即執行今日每日 Bingo 開獎嗎？\n開獎後將立即抽出中獎號碼並自動匯入鑽石至中獎會員帳戶，且今日無法重開。'
      )
    ) {
      return;
    }

    setDrawing(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/cron/daily-bingo-draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ force: true }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || '開獎失敗');
      }
      toast({
        title: json.alreadyDrawn ? '今日已完成開獎' : '🎉 今日每日 Bingo 開獎完成！',
        description: `共 ${json.matchedWinnersCount} 位藏家中獎，已自動發放 ${Number(json.totalDiamondsIssued || 0).toLocaleString()} 鑽石。`,
      });
      await loadTodayStatus();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '手動開獎失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setDrawing(false);
    }
  };

  const totalWinnerSlots = config.prizes.reduce((s, p) => s + Math.max(0, Number(p.count) || 0), 0);
  const maxTotalDiamonds = config.prizes.reduce(
    (s, p) => s + Math.max(0, Number(p.diamonds) || 0) * Math.max(0, Number(p.count) || 0),
    0
  );
  const hitRatePct = config.totalNumbers > 0 ? ((totalWinnerSlots / config.totalNumbers) * 100).toFixed(1) : '0.0';

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> 正在載入每日 Bingo 設定...
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900">
      {/* 今日即時盤況與手動開獎控制 */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              今日每日 Bingo 盤況
              {todayStatus && (
                <span className="text-xs font-mono font-bold text-slate-500">
                  ({todayStatus.dateStr})
                </span>
              )}
            </CardTitle>
            <CardDescription className="text-xs">
              {config.openHour * 60 + config.openMinute > config.drawHour * 60 + config.drawMinute
                ? `每晚 ${String(config.drawHour).padStart(2, '0')}:${String(config.drawMinute).padStart(2, '0')} 系統自動開獎，開獎後於 ${String(config.openHour).padStart(2, '0')}:${String(config.openMinute).padStart(2, '0')} 自動開放下一期搶號（亦可隨時手動開獎）。`
                : `每日 ${String(config.openHour).padStart(2, '0')}:${String(config.openMinute).padStart(2, '0')} 開放選號，每晚 ${String(config.drawHour).padStart(2, '0')}:${String(config.drawMinute).padStart(2, '0')} 系統自動開獎（支援排程與到期首訪自動開獎），亦可隨時手動開獎。`}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadTodayStatus}
              disabled={loadingStatus}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loadingStatus ? 'animate-spin' : ''}`} />
              重新整理
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={drawing || todayStatus?.status === 'drawn'}
              onClick={handleManualDraw}
              className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
            >
              {drawing ? (
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 mr-1" />
              )}
              {todayStatus?.status === 'drawn' ? '今日已開獎' : '立即手動開獎'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-indigo-500" /> 本期已選號
              </div>
              <div className="mt-1 text-xl font-black text-slate-900 tabular-nums">
                {todayStatus ? `${todayStatus.pickedCount} / ${todayStatus.totalNumbers}` : '--'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-500" /> 本期狀態
              </div>
              <div className="mt-1 text-base font-black text-slate-900">
                {todayStatus?.status === 'drawn'
                  ? '🎉 已開獎派點'
                  : todayStatus?.status === 'locked'
                  ? '🔒 已截單待開獎'
                  : todayStatus?.status === 'upcoming'
                  ? `⏳ 待 ${String(config.openHour).padStart(2, '0')}:${String(config.openMinute).padStart(2, '0')} 開放`
                  : '🟢 開放選號中'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500">總中獎名額 / 機率</div>
              <div className="mt-1 text-xl font-black text-slate-900 tabular-nums">
                {totalWinnerSlots} 名{' '}
                <span className="text-xs font-bold text-emerald-600">({hitRatePct}%)</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Gem className="w-3.5 h-3.5 text-sky-500" /> 滿額最高發出
              </div>
              <div className="mt-1 text-xl font-black text-sky-600 tabular-nums">
                {maxTotalDiamonds.toLocaleString()} 鑽
              </div>
            </div>
          </div>

          {todayStatus?.status === 'drawn' && todayStatus.winners.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2">
              <div className="text-xs font-black text-amber-900">
                今日中獎名單（共 {todayStatus.winners.filter((w) => Boolean(w.displayName)).length} 人中獎 / {todayStatus.winners.length} 個中獎號）
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {todayStatus.winners.map((w, idx) => (
                  <div
                    key={`${w.number}-${idx}`}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs flex items-center justify-between tabular-nums ${
                      w.displayName
                        ? 'border-amber-300 bg-white font-bold text-slate-900'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <span>
                      <strong className="text-amber-700">#{w.number}</strong> {w.tierName} ({w.diamonds}💎)
                    </span>
                    <span className="truncate max-w-[110px]">
                      {w.displayName ? `${w.displayName} (${w.memberCode})` : '空號流局'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 基本規則與獎項設定 */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg">每日 Bingo 規則與鑽石獎項設定</CardTitle>
            <CardDescription className="text-xs">
              所有獎項皆直接發放鑽石至中獎會員帳戶，不管參加人數多少，每個號碼的中獎機率固定為 1/{config.totalNumbers}。
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setConfig({
                  ...DEFAULT_DAILY_BINGO_CONFIG,
                  prizes: DEFAULT_DAILY_BINGO_PRIZES.map((p) => ({ ...p })),
                })
              }
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" /> 還原預設
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1" />
              )}
              儲存設定
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* 開關與時間 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start">
              <span className="text-xs font-bold text-slate-700">啟用每日 Bingo</span>
              <Switch
                checked={config.enabled}
                onCheckedChange={(v) => setConfig((prev) => ({ ...prev, enabled: v }))}
              />
            </div>

            <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start">
              <span className="text-xs font-bold text-slate-700">必備姓名＋電話才能選號</span>
              <Switch
                checked={config.requireNameAndPhone}
                onCheckedChange={(v) => setConfig((prev) => ({ ...prev, requireNameAndPhone: v }))}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">號碼總數（1 ～ N）</label>
              <Input
                type="number"
                min={20}
                max={500}
                value={config.totalNumbers}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    totalNumbers: Math.max(20, Math.min(500, Number(e.target.value) || 200)),
                  }))
                }
                className="h-9 bg-white text-sm font-bold tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">每日開放選號時間（台灣時間）</label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  max={23}
                  value={config.openHour}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      openHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                    }))
                  }
                  className="h-9 bg-white text-sm font-bold tabular-nums text-center"
                />
                <span className="font-bold text-slate-500">:</span>
                <Input
                  type="number"
                  min={0}
                  max={59}
                  value={config.openMinute}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      openMinute: Math.max(0, Math.min(59, Number(e.target.value) || 0)),
                    }))
                  }
                  className="h-9 bg-white text-sm font-bold tabular-nums text-center"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">每日開獎時間（台灣時間）</label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  max={23}
                  value={config.drawHour}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      drawHour: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                    }))
                  }
                  className="h-9 bg-white text-sm font-bold tabular-nums text-center"
                />
                <span className="font-bold text-slate-500">:</span>
                <Input
                  type="number"
                  min={0}
                  max={59}
                  value={config.drawMinute}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      drawMinute: Math.max(0, Math.min(59, Number(e.target.value) || 0)),
                    }))
                  }
                  className="h-9 bg-white text-sm font-bold tabular-nums text-center"
                />
              </div>
            </div>
          </div>

          {/* 獎項清單 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-800">鑽石獎項與名額設定</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addPrizeTier}
                className="rounded-xl text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> 新增獎項
              </Button>
            </div>

            <div className="space-y-2">
              {config.prizes.map((tier, idx) => (
                <div
                  key={tier.id}
                  className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                >
                  <div className="col-span-4 sm:col-span-4 space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">獎項名稱</label>
                    <Input
                      value={tier.tierName}
                      onChange={(e) => updatePrize(idx, { tierName: e.target.value })}
                      className="h-9 bg-white text-xs font-bold"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-3 space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">獎金（鑽石）</label>
                    <Input
                      type="number"
                      min={1}
                      value={tier.diamonds}
                      onChange={(e) =>
                        updatePrize(idx, { diamonds: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="h-9 bg-white text-xs font-black text-sky-700 tabular-nums"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-3 space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">中獎名額（人）</label>
                    <Input
                      type="number"
                      min={1}
                      value={tier.count}
                      onChange={(e) =>
                        updatePrize(idx, { count: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="h-9 bg-white text-xs font-black tabular-nums"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-2 flex flex-col items-end justify-between gap-1 pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={config.prizes.length <= 1}
                      onClick={() => removePrizeTier(idx)}
                      className="h-8 w-8 p-0 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="刪除此獎項"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
