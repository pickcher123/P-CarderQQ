'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { useAdminCardsDataset } from '@/lib/admin-cards-cache';
import {
  Handshake,
  Plus,
  Copy,
  Check,
  RefreshCw,
  Search,
  Crown,
  Sparkles,
  ShieldCheck,
  Trash2,
  X,
  Loader2,
  Wallet,
  Users,
  FileText,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import {
  CONSIGNMENT_PITCH_TEMPLATE,
  CONSIGNMENT_PLANS,
  CONSIGNMENT_PROTECTION_RULES,
  computeConsignmentFinancials,
  type ConsignmentPlanType,
  type ConsignmentRecord,
  type ConsignmentStatus,
  type FlagshipRentCurrency,
} from '@/lib/consignment';

const STATUS_META: Record<
  ConsignmentStatus,
  { label: string; badgeCls: string }
> = {
  active: {
    label: '寄售中',
    badgeCls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
  },
  shipped_pending_payout: {
    label: '已出貨待撥款',
    badgeCls: 'border-amber-300/50 bg-amber-400/20 text-[#FDE68A]',
  },
  settled: {
    label: '已結清',
    badgeCls: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200',
  },
  returned: {
    label: '已退卡',
    badgeCls: 'border-white/15 bg-white/[0.06] text-slate-400',
  },
};

export default function AdminConsignmentPage() {
  const auth = useAuth();
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const { allCards } = useAdminCardsDataset(firestore);

  const [tab, setTab] = useState<'cards' | 'partners' | 'plans'>('cards');
  const [items, setItems] = useState<ConsignmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedPitch, setCopiedPitch] = useState(false);

  // 清單篩選
  const [statusFilter, setStatusFilter] = useState<'all' | ConsignmentStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // 新增寄售卡彈窗狀態
  const [showAddModal, setShowAddModal] = useState(false);
  const [cardSearch, setCardSearch] = useState('');
  const [selectedSourceCardId, setSelectedSourceCardId] = useState('');
  const [cardTitle, setCardTitle] = useState('');
  const [sport, setSport] = useState('basketball');
  const [agreedValue, setAgreedValue] = useState('10000');
  const [rewardTier, setRewardTier] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [ownerName, setOwnerName] = useState('');
  const [ownerContact, setOwnerContact] = useState('');
  const [planType, setPlanType] = useState<ConsignmentPlanType>('standard_cycle');
  const [rentCurrency, setRentCurrency] = useState<FlagshipRentCurrency>('cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  const getToken = useCallback(async () => {
    if (!auth?.currentUser) throw new Error('請先登入管理員帳號');
    return auth.currentUser.getIdToken();
  }, [auth]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/consignment', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '載入寄售清單失敗');
      setItems(json.items || []);
    } catch (e: any) {
      setError(e?.message || '載入失敗');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    if (!isUserLoading && user) {
      loadData();
    }
  }, [isUserLoading, user, loadData]);

  // 篩選卡片總管供匯入（優先顯示未售出且尚未在寄售中的卡）
  const activeConsignedSourceIds = useMemo(
    () => new Set(items.filter((i) => i.status === 'active' && i.sourceCardId).map((i) => i.sourceCardId)),
    [items]
  );

  const candidateCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    return (allCards || [])
      .filter((c: any) => !c?.isSold)
      .filter((c: any) => {
        if (!q) return true;
        return String(c?.name || c?.title || '').toLowerCase().includes(q);
      })
      .sort((a: any, b: any) => Number(b?.sellPrice || 0) - Number(a?.sellPrice || 0))
      .slice(0, 40);
  }, [allCards, cardSearch]);

  const handleSelectCandidate = (card: any) => {
    const val = Math.max(0, Math.round(Number(card?.sellPrice ?? card?.price ?? 0)));
    setSelectedSourceCardId(card.id);
    setCardTitle(String(card?.name || card?.title || '未命名卡片'));
    setAgreedValue(String(val));
    const cat = String(card?.category || '').toLowerCase();
    if (cat.includes('棒') || cat.includes('base')) setSport('baseball');
    else if (cat.includes('足') || cat.includes('soc')) setSport('soccer');
    else if (cat.includes('寶') || cat.includes('poke')) setSport('pokemon');
    else setSport('basketball');

    if (val >= 8000) setRewardTier('A');
    else if (val >= 3000) setRewardTier('B');
    else if (val >= 600) setRewardTier('C');
    else setRewardTier('D');
  };

  const resetAddForm = () => {
    setCardSearch('');
    setSelectedSourceCardId('');
    setCardTitle('');
    setAgreedValue('10000');
    setRewardTier('A');
    setOwnerName('');
    setOwnerContact('');
    setPlanType('standard_cycle');
    setRentCurrency('cash');
    setNote('');
  };

  const handleCreate = async () => {
    if (!ownerName.trim()) {
      setError('請填寫卡主名稱');
      return;
    }
    if (!cardTitle.trim()) {
      setError('請選擇卡片或填寫卡片名稱');
      return;
    }
    const val = Math.round(Number(agreedValue) || 0);
    if (val <= 0) {
      setError('核定基準卡價必須大於 0');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/consignment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'create',
          sourceCardId: selectedSourceCardId,
          cardTitle: cardTitle.trim(),
          sport,
          rewardTier,
          agreedValue: val,
          ownerName: ownerName.trim(),
          ownerContact: ownerContact.trim(),
          planType,
          rentCurrency,
          note: note.trim(),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '新增寄售卡片失敗');
      setShowAddModal(false);
      resetAddForm();
      flashSuccess('已成功登記寄售卡片！');
      await loadData();
    } catch (e: any) {
      setError(e?.message || '新增失敗');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (id: string, payload: Record<string, any>, msg: string) => {
    setBusyId(id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/consignment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id, ...payload }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '操作失敗');
      flashSuccess(msg);
      await loadData();
    } catch (e: any) {
      setError(e?.message || '操作失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyPitch = async () => {
    try {
      await navigator.clipboard.writeText(CONSIGNMENT_PITCH_TEMPLATE);
      setCopiedPitch(true);
      flashSuccess('已複製 LINE 招商合作方案文案！');
      setTimeout(() => setCopiedPitch(false), 2500);
    } catch {
      window.prompt('複製以下合作方案文案：', CONSIGNMENT_PITCH_TEMPLATE);
    }
  };

  // KPI 統計
  const kpi = useMemo(() => {
    let activeCount = 0;
    let activeTotalValue = 0;
    let pendingPayoutCount = 0;
    let pendingPayoutCash = 0;
    let accruedExtraCash = 0;
    let accruedExtraDiamonds = 0;
    let settledTotalCash = 0;

    items.forEach((item) => {
      const f = computeConsignmentFinancials(item);
      if (item.status === 'active') {
        activeCount++;
        activeTotalValue += item.agreedValue;
        accruedExtraCash += f.recycleBonusCash + f.rentCashAccrued;
        accruedExtraDiamonds += f.rentDiamondsAccrued;
      } else if (item.status === 'shipped_pending_payout') {
        pendingPayoutCount++;
        pendingPayoutCash += f.totalCashDueOnShipment;
        accruedExtraDiamonds += f.rentDiamondsAccrued;
      } else if (item.status === 'settled') {
        settledTotalCash += f.totalCashDueOnShipment;
      }
    });

    return {
      activeCount,
      activeTotalValue,
      pendingPayoutCount,
      pendingPayoutCash,
      accruedExtraCash,
      accruedExtraDiamonds,
      settledTotalCash,
    };
  }, [items]);

  // 篩選後清單
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.cardTitle.toLowerCase().includes(q) ||
        item.ownerName.toLowerCase().includes(q) ||
        (item.ownerContact || '').toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, searchTerm]);

  // 依卡主分組對帳總表
  const partnerSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        ownerName: string;
        ownerContact: string;
        activeCount: number;
        activeValue: number;
        pendingCount: number;
        pendingCashDue: number;
        accruedBonusOrRentCash: number;
        accruedRentDiamonds: number;
        settledCash: number;
        totalRecycles: number;
      }
    >();

    items.forEach((item) => {
      const key = item.ownerName || '未命名卡主';
      const entry = map.get(key) || {
        ownerName: key,
        ownerContact: item.ownerContact || '',
        activeCount: 0,
        activeValue: 0,
        pendingCount: 0,
        pendingCashDue: 0,
        accruedBonusOrRentCash: 0,
        accruedRentDiamonds: 0,
        settledCash: 0,
        totalRecycles: 0,
      };
      if (!entry.ownerContact && item.ownerContact) entry.ownerContact = item.ownerContact;
      const f = computeConsignmentFinancials(item);
      entry.totalRecycles += item.recycleCount || 0;

      if (item.status === 'active') {
        entry.activeCount += 1;
        entry.activeValue += item.agreedValue;
        entry.accruedBonusOrRentCash += f.recycleBonusCash + f.rentCashAccrued;
        entry.accruedRentDiamonds += f.rentDiamondsAccrued;
      } else if (item.status === 'shipped_pending_payout') {
        entry.pendingCount += 1;
        entry.pendingCashDue += f.totalCashDueOnShipment;
        entry.accruedRentDiamonds += f.rentDiamondsAccrued;
      } else if (item.status === 'settled') {
        entry.settledCash += f.totalCashDueOnShipment;
      }
      map.set(key, entry);
    });

    return Array.from(map.values()).sort(
      (a, b) => b.pendingCashDue - a.pendingCashDue || b.activeValue - a.activeValue
    );
  }, [items]);

  // 新增彈窗即時試算
  const previewFin = useMemo(() => {
    const val = Math.max(0, Math.round(Number(agreedValue) || 0));
    return computeConsignmentFinancials({
      agreedValue: val,
      payoutRate: 0.9,
      planType,
      rewardTier,
      recycleCount: 1,
      rentCurrency,
      rentMonthsAccrued: 1,
      maxRentMonths: CONSIGNMENT_PLANS.flagship_rent.maxRentMonths,
    });
  }, [agreedValue, planType, rewardTier, rentCurrency]);

  return (
    <div className="min-h-screen bg-[#060912] text-slate-100 p-4 sm:p-6 space-y-5">
      {/* 頂部標題列 */}
      <div className="rounded-2xl border border-amber-300/25 border-t-2 border-t-amber-300/65 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-[3px] h-10 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <Handshake className="h-5 w-5 text-[#FDE68A]" />
              合作寄售與分潤中心（Consignment Hub）
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              雙軌寄售方案管理・<span className="text-[#FDE68A] font-semibold">以「玩家實體出貨」為結算點</span>・收藏庫 85 折買回自動累計回池循環 +2% 分紅
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyPitch}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20 transition cursor-pointer"
          >
            {copiedPitch ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedPitch ? '已複製招商文案' : '一鍵複製招商方案'}
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            重整
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-black text-[#120d02] shadow-[0_8px_24px_rgba(245,158,11,0.28)] hover:brightness-105 cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            新增寄售卡片
          </button>
        </div>
      </div>

      {/* 訊息提示 */}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-rose-200 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300">
          ✅ {successMsg}
        </div>
      )}

      {/* 4 張財務 KPI 卡 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-slate-400">寄售中卡片 / 核定總值</div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-xl font-black text-[#FDE68A]">{kpi.activeCount} 張</span>
            <span className="text-xs text-slate-400">NT${kpi.activeTotalValue.toLocaleString()}</span>
          </div>
        </div>
        <div className="rounded-2xl border border-amber-300/35 bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-amber-200/80">已出貨待撥款（本期待付）</div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-xl font-black text-white">NT${kpi.pendingPayoutCash.toLocaleString()}</span>
            <span className="text-xs text-amber-300">{kpi.pendingPayoutCount} 筆</span>
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-slate-400">在架累計分紅／月租預估</div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-xl font-black text-emerald-400">NT${kpi.accruedExtraCash.toLocaleString()}</span>
            {kpi.accruedExtraDiamonds > 0 && (
              <span className="text-xs text-cyan-300">+{kpi.accruedExtraDiamonds.toLocaleString()} 鑽</span>
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-slate-400">歷史已結清撥款</div>
          <div className="mt-1 text-xl font-black text-slate-100 tabular-nums">
            NT${kpi.settledTotalCash.toLocaleString()}
          </div>
        </div>
      </div>

      {/* 分頁切換器 */}
      <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/40 p-1 gap-1">
        {[
          { id: 'cards' as const, label: `寄售卡片清單 (${items.length})`, icon: FileText },
          { id: 'partners' as const, label: `卡主對帳總表 (${partnerSummaries.length})`, icon: Users },
          { id: 'plans' as const, label: '雙軌方案與招商話術', icon: Crown },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* === 分頁 1：寄售卡片清單 === */}
      {tab === 'cards' && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'active', label: '寄售中' },
                  { id: 'shipped_pending_payout', label: '已出貨待撥款' },
                  { id: 'settled', label: '已結清' },
                  { id: 'returned', label: '已退卡' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold border transition cursor-pointer ${
                    statusFilter === f.id
                      ? 'border-amber-300/60 bg-amber-400/15 text-[#FDE68A]'
                      : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜尋卡主名稱或卡片..."
                className="w-full rounded-xl border border-white/[0.1] bg-black/40 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/50"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#FDE68A]" />
              正在載入寄售資料...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-bold text-slate-300">目前尚無符合條件的寄售卡片</p>
              <p className="text-xs text-slate-500">點擊右上角「新增寄售卡片」即可從卡片總管快速綁定卡主與拆帳方案。</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredItems.map((item) => {
                const f = computeConsignmentFinancials(item);
                const statusInfo = STATUS_META[item.status];
                const isFlagship = item.planType === 'flagship_rent';
                const eligibleRecycle =
                  !isFlagship &&
                  item.rewardTier === 'A' &&
                  item.agreedValue >= CONSIGNMENT_PLANS.standard_cycle.minRecycleValue;
                const isBusy = busyId === item.id;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.045] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition"
                  >
                    {/* 左：卡片資訊與卡主 */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="h-16 w-12 rounded-lg border border-white/10 bg-black/50 overflow-hidden shrink-0 flex items-center justify-center">
                        {item.cardImageUrl ? (
                          <img src={item.cardImageUrl} alt={item.cardTitle} className="h-full w-full object-contain" />
                        ) : (
                          <Sparkles className="h-4 w-4 text-amber-300/50" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusInfo.badgeCls}`}>
                            {statusInfo.label}
                          </span>
                          <span className="rounded px-1.5 py-0.5 text-[10px] font-black bg-white/[0.06] text-slate-200 border border-white/10">
                            {item.rewardTier} 賞
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              isFlagship
                                ? 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]'
                                : 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200'
                            }`}
                          >
                            {isFlagship
                              ? `方案 B・招牌月租 (${item.rentCurrency === 'diamonds' ? '2% 鑽' : '1.5% 現'})`
                              : '方案 A・標準循環 90%'}
                          </span>
                          {item.liveAllCardSold && item.status === 'active' && (
                            <span className="rounded-full border border-rose-400/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                              總管已售出・請確認是否申請出貨
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-white truncate">{item.cardTitle}</div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                          <span>
                            卡主：<strong className="text-slate-200">{item.ownerName}</strong>
                            {item.ownerContact ? ` (${item.ownerContact})` : ''}
                          </span>
                          <span>核定原價：NT${item.agreedValue.toLocaleString()}</span>
                          <span>出貨底價(90%)：NT${f.basePayoutCash.toLocaleString()}</span>
                        </div>
                        {item.note && (
                          <div className="text-[11px] text-slate-500 truncate">備註：{item.note}</div>
                        )}
                      </div>
                    </div>

                    {/* 中：分紅／月租累積與應付總額 */}
                    <div className="flex flex-wrap items-center gap-3 lg:gap-4 shrink-0">
                      {isFlagship ? (
                        <div className="rounded-lg border border-amber-300/25 bg-black/40 px-3 py-2 text-xs tabular-nums min-w-[165px]">
                          <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                            <span>月租進度（封頂 {item.maxRentMonths} 月）</span>
                            <span className={f.isRentCapped ? 'text-amber-300 font-bold' : 'text-slate-200'}>
                              {item.rentMonthsAccrued}/{item.maxRentMonths} 月
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="font-bold text-[#FDE68A]">
                              {item.rentCurrency === 'diamonds'
                                ? `+${f.rentDiamondsAccrued.toLocaleString()} 鑽`
                                : `+NT$${f.rentCashAccrued.toLocaleString()}`}
                            </span>
                            {item.status === 'active' && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy || item.rentMonthsAccrued <= 0}
                                  onClick={() => runAction(item.id, { action: 'increment_rent_month', delta: -1 }, '已調整月租月數')}
                                  className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                                >
                                  -1月
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || f.isRentCapped}
                                  onClick={() => runAction(item.id, { action: 'increment_rent_month', delta: 1 }, '已計提 1 個月招牌月租')}
                                  className="rounded border border-amber-300/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-[#FDE68A] hover:bg-amber-400/25 disabled:opacity-30 cursor-pointer"
                                >
                                  +1月
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : eligibleRecycle ? (
                        <div className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs tabular-nums min-w-[165px]">
                          <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                            <span>回池循環 (+2%/次)</span>
                            <span className={f.isRecycleCapped ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
                              {item.recycleCount} 次（{f.recycleBonusPct}%）
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="font-bold text-emerald-400">
                              +NT${f.recycleBonusCash.toLocaleString()}
                            </span>
                            {item.status === 'active' && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy || item.recycleCount <= 0}
                                  onClick={() => runAction(item.id, { action: 'increment_recycle', delta: -1 }, '已修正循環次數')}
                                  className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || f.isRecycleCapped}
                                  onClick={() => runAction(item.id, { action: 'increment_recycle', delta: 1 }, '已累計 +1 次回池循環分紅')}
                                  className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-30 cursor-pointer"
                                >
                                  +1回池
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 text-[11px] text-slate-500 min-w-[140px]">
                          B 賞以下純寄售 90%
                        </div>
                      )}

                      {/* 出貨應付總額 */}
                      <div className="text-right tabular-nums min-w-[115px]">
                        <div className="text-[10px] text-slate-400">出貨實付總計</div>
                        <div className="text-base font-black text-[#FDE68A]">
                          NT${f.totalCashDueOnShipment.toLocaleString()}
                        </div>
                        {f.totalDiamondsDue > 0 && (
                          <div className="text-[10.5px] font-bold text-cyan-300">
                            +{f.totalDiamondsDue.toLocaleString()} 鑽
                          </div>
                        )}
                      </div>

                      {/* 狀態操作鈕 */}
                      <div className="flex items-center gap-1.5">
                        {item.status === 'active' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(item.id, { action: 'update_status', status: 'shipped_pending_payout' }, '已標記為「已出貨待撥款」')
                              }
                              className="rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-1.5 text-[11px] font-black text-[#120d02] hover:brightness-105 disabled:opacity-40 cursor-pointer"
                            >
                              標記出貨
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (!window.confirm(`確認將「${item.cardTitle}」標記為已退還給 ${item.ownerName}？`)) return;
                                runAction(item.id, { action: 'update_status', status: 'returned' }, '已標記為退卡');
                              }}
                              className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.08] cursor-pointer"
                            >
                              退卡
                            </button>
                          </>
                        )}
                        {item.status === 'shipped_pending_payout' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (!window.confirm(`確認已撥款 NT$${f.totalCashDueOnShipment.toLocaleString()} 給 ${item.ownerName} 並結清此單？`)) return;
                              runAction(item.id, { action: 'update_status', status: 'settled' }, '已確認撥款並結清！');
                            }}
                            className="rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-black text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                          >
                            確認撥款結清
                          </button>
                        )}
                        {(item.status === 'settled' || item.status === 'returned') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => runAction(item.id, { action: 'update_status', status: 'active' }, '已恢復為寄售中')}
                            title="恢復為寄售中"
                            className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (!window.confirm(`確定要刪除「${item.cardTitle}」的寄售紀錄嗎？`)) return;
                            runAction(item.id, { action: 'delete' }, '已刪除寄售紀錄');
                          }}
                          title="刪除紀錄"
                          className="rounded-lg border border-white/10 p-1.5 text-slate-500 hover:text-rose-400 hover:border-rose-400/35 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* === 分頁 2：卡主對帳總表 === */}
      {tab === 'partners' && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#FDE68A]" />
                卡主應付對帳總表
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                自動依卡主彙整「已出貨待撥款金額」、「在架卡片總值」與「累計循環分紅／招牌月租」，方便月底一次對帳撥款。
              </p>
            </div>
          </div>

          {partnerSummaries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">尚無寄售卡主資料</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {partnerSummaries.map((p) => (
                <div
                  key={p.ownerName}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-white">{p.ownerName}</div>
                      {p.ownerContact && <div className="text-[11px] text-slate-400">{p.ownerContact}</div>}
                    </div>
                    {p.pendingCashDue > 0 ? (
                      <span className="rounded-full border border-amber-300/50 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] tabular-nums">
                        待撥款 NT${p.pendingCashDue.toLocaleString()}
                      </span>
                    ) : (
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-300">
                        本期無待撥款
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-black/40 border border-white/[0.06] p-2.5 text-center tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-400">在架寄售</div>
                      <div className="text-xs font-bold text-white mt-0.5">
                        {p.activeCount} 張 · NT${p.activeValue.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">累計循環／月租</div>
                      <div className="text-xs font-bold text-emerald-400 mt-0.5">
                        NT${p.accruedBonusOrRentCash.toLocaleString()}
                        {p.accruedRentDiamonds > 0 ? ` +${p.accruedRentDiamonds.toLocaleString()}鑽` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">歷史已結清</div>
                      <div className="text-xs font-bold text-slate-200 mt-0.5">
                        NT${p.settledCash.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* === 分頁 3：雙軌方案與招商話術 === */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 方案 A */}
            <div className="rounded-2xl border border-amber-300/45 border-t-2 border-t-amber-300/80 bg-[#0a0f1c] p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold tracking-[0.2em] text-amber-300/80">
                    {CONSIGNMENT_PLANS.standard_cycle.enName}
                  </span>
                  <h2 className="text-lg font-black text-white mt-0.5">
                    {CONSIGNMENT_PLANS.standard_cycle.name}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">{CONSIGNMENT_PLANS.standard_cycle.target}</p>
                </div>
                <span className="shrink-0 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-0.5 text-[10.5px] font-black text-[#120d02]">
                  {CONSIGNMENT_PLANS.standard_cycle.badge}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/40 border border-white/[0.08] p-3 text-center tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-400">出貨實領</div>
                  <div className="text-base font-black text-[#FDE68A] mt-0.5">90%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">每次回池分紅</div>
                  <div className="text-base font-black text-emerald-400 mt-0.5">+2%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">分紅封頂</div>
                  <div className="text-base font-black text-white mt-0.5">10%</div>
                </div>
              </div>

              <ul className="space-y-2 text-xs text-slate-300">
                {CONSIGNMENT_PLANS.standard_cycle.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 方案 B */}
            <div className="rounded-2xl border border-white/[0.12] border-t-2 border-t-amber-300/50 bg-[#0a0f1c] p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold tracking-[0.2em] text-amber-200/70">
                    {CONSIGNMENT_PLANS.flagship_rent.enName}
                  </span>
                  <h2 className="text-lg font-black text-white mt-0.5">
                    {CONSIGNMENT_PLANS.flagship_rent.name}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">{CONSIGNMENT_PLANS.flagship_rent.target}</p>
                </div>
                <span className="shrink-0 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-0.5 text-[10.5px] font-bold text-[#FDE68A]">
                  {CONSIGNMENT_PLANS.flagship_rent.badge}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/40 border border-white/[0.08] p-3 text-center tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-400">出貨實領</div>
                  <div className="text-base font-black text-[#FDE68A] mt-0.5">90%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">展示月租二選一</div>
                  <div className="text-sm font-black text-cyan-300 mt-1">1.5%現 / 2%鑽</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">安全封頂</div>
                  <div className="text-base font-black text-white mt-0.5">3 個月</div>
                </div>
              </div>

              <ul className="space-y-2 text-xs text-slate-300">
                {CONSIGNMENT_PLANS.flagship_rent.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <Crown className="h-3.5 w-3.5 text-[#FDE68A] shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 3 條保護條款 + LINE 話術預覽 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-3">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                合作前必簽 3 大平台保護條款
              </h3>
              <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                {CONSIGNMENT_PROTECTION_RULES.map((rule, idx) => (
                  <li key={rule} className="flex items-start gap-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] p-3">
                    <span className="text-[#FDE68A] font-black tabular-nums">0{idx + 1}.</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-2xl border border-amber-300/25 bg-[#0a0f1c] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <ArrowUpRight className="h-4 w-4 text-[#FDE68A]" />
                  LINE 招商圖片 & 話術範本
                </h3>
                <div className="flex items-center gap-1.5">
                  <a
                    href="/consignment-partner-plan.jpg"
                    download="P+Carder_合作寄售雙軌方案.jpg"
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 py-1.5 text-[11px] font-bold text-[#FDE68A] hover:bg-amber-400/25 cursor-pointer"
                  >
                    下載招商圖
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyPitch}
                    className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3 py-1.5 text-[11px] font-black text-[#120d02] cursor-pointer"
                  >
                    {copiedPitch ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedPitch ? '已複製' : '複製文案'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-3 items-start">
                <a
                  href="/consignment-partner-plan.jpg"
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-xl overflow-hidden border border-amber-300/35 hover:border-amber-300/70 transition"
                  title="點擊檢視高解析原圖"
                >
                  <img
                    src="/consignment-partner-plan.jpg"
                    alt="P+Carder 合作寄售雙軌方案"
                    className="w-full h-auto object-cover"
                  />
                </a>
                <pre className="whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-black/45 p-3.5 text-[11.5px] leading-relaxed text-slate-200 font-sans max-h-60 overflow-y-auto">
                  {CONSIGNMENT_PITCH_TEMPLATE}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === 新增寄售卡片彈窗 === */}
      {showAddModal && (
        <div
          onClick={() => setShowAddModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-amber-300/35 border-t-2 border-t-amber-300/70 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Handshake className="h-4 w-4 text-[#FDE68A]" />
                登記新寄售卡片
              </h2>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* 步驟 1：從卡片總管挑選卡片 */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#FDE68A]">1. 從卡片總管選取卡片（綁定後回收將自動累計分紅）</label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={cardSearch}
                    onChange={(e) => setCardSearch(e.target.value)}
                    placeholder="輸入球員名或卡名快速搜尋卡片總管..."
                    className="w-full rounded-xl border border-white/[0.1] bg-black/45 pl-8 pr-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-white/[0.08] bg-black/35 p-1.5 space-y-1">
                  {candidateCards.map((c: any) => {
                    const isPicked = selectedSourceCardId === c.id;
                    const already = activeConsignedSourceIds.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={already}
                        onClick={() => handleSelectCandidate(c)}
                        className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition cursor-pointer disabled:opacity-40 ${
                          isPicked
                            ? 'bg-amber-400/20 border border-amber-300/50 text-[#FDE68A]'
                            : 'hover:bg-white/[0.05] text-slate-200 border border-transparent'
                        }`}
                      >
                        <span className="truncate font-medium">
                          {String(c.name || c.title || '未命名')}
                          {already ? '（已登記寄售中）' : ''}
                        </span>
                        <span className="shrink-0 font-bold text-amber-200 tabular-nums">
                          NT${Number(c.sellPrice || 0).toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 步驟 2：卡主與核定原價 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">卡片名稱</label>
                  <input
                    value={cardTitle}
                    onChange={(e) => setCardTitle(e.target.value)}
                    placeholder="選擇卡片後自動帶入"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">核定原價 (NT$)</label>
                    <input
                      type="number"
                      value={agreedValue}
                      onChange={(e) => setAgreedValue(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-xs text-[#FDE68A] font-bold tabular-nums outline-none focus:border-amber-300/50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">對應賞別</label>
                    <select
                      value={rewardTier}
                      onChange={(e) => setRewardTier(e.target.value as any)}
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0a0f1c] px-2.5 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                    >
                      <option value="A">A 賞</option>
                      <option value="B">B 賞</option>
                      <option value="C">C 賞</option>
                      <option value="D">D 賞</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">卡主名稱 *</label>
                  <input
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="例如：阿明卡店 / 王小明"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">聯絡方式（LINE / 電話）</label>
                  <input
                    value={ownerContact}
                    onChange={(e) => setOwnerContact(e.target.value)}
                    placeholder="選填，方便撥款通知"
                    className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                  />
                </div>
              </div>

              {/* 步驟 3：選擇方案 */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#FDE68A]">2. 選擇合作分潤方案</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPlanType('standard_cycle')}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                      planType === 'standard_cycle'
                        ? 'border-amber-300/65 bg-amber-400/[0.12]'
                        : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="text-xs font-black text-white">方案 A｜標準循環寄售</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      出貨實領 90% ＋ A 賞(8,000+)每次買回回池 +2%（上限 10%）
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanType('flagship_rent')}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                      planType === 'flagship_rent'
                        ? 'border-amber-300/65 bg-amber-400/[0.12]'
                        : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="text-xs font-black text-[#FDE68A]">方案 B｜招牌神卡邀請制</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      出貨實領 90% ＋ 每月 1.5% 現金或 2% 鑽石（封頂 3 月）
                    </div>
                  </button>
                </div>

                {planType === 'flagship_rent' && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[11px] text-slate-400">月租發放方式：</span>
                    <button
                      type="button"
                      onClick={() => setRentCurrency('cash')}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        rentCurrency === 'cash'
                          ? 'border-amber-300/60 bg-amber-400/15 text-[#FDE68A]'
                          : 'border-white/10 text-slate-400'
                      }`}
                    >
                      現金 1.5% / 月（最高 4.5%）
                    </button>
                    <button
                      type="button"
                      onClick={() => setRentCurrency('diamonds')}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        rentCurrency === 'diamonds'
                          ? 'border-cyan-300/60 bg-cyan-400/15 text-cyan-200'
                          : 'border-white/10 text-slate-400'
                      }`}
                    >
                      站內鑽石 2% / 月（最高 6%）
                    </button>
                  </div>
                )}
              </div>

              {/* 即時試算摘要 */}
              <div className="rounded-xl border border-amber-300/25 bg-black/45 p-3 text-xs space-y-1 tabular-nums">
                <div className="flex items-center justify-between text-slate-300">
                  <span>玩家出貨時基本實付（90%）</span>
                  <span className="font-black text-[#FDE68A]">NT${previewFin.basePayoutCash.toLocaleString()}</span>
                </div>
                {planType === 'standard_cycle' ? (
                  <div className="flex items-center justify-between text-slate-400 text-[11px]">
                    <span>A 賞單次回池分紅 / 封頂上限</span>
                    <span>
                      {previewFin.recycleBonusCash > 0
                        ? `+NT$${previewFin.recycleBonusCash.toLocaleString()} / 次（封頂 +NT$${previewFin.recycleBonusCapCash.toLocaleString()}）`
                        : '未達 A 賞 NT$8,000 門檻，採純寄售 90%'}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-slate-400 text-[11px]">
                    <span>每月招牌展示租金（封頂 3 個月）</span>
                    <span className="text-cyan-300 font-semibold">
                      {rentCurrency === 'diamonds'
                        ? `+${previewFin.rentDiamondsAccrued.toLocaleString()} 鑽 / 月（3 月封頂 ${(previewFin.rentDiamondsAccrued * 3).toLocaleString()} 鑽）`
                        : `+NT$${previewFin.rentCashAccrued.toLocaleString()} / 月（3 月封頂 NT$${(previewFin.rentCashAccrued * 3).toLocaleString()}）`}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">備註（選填）</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="例如：約定先放 60 天、PSA 10 原盒寄放..."
                  className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-black/40">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-white/[0.06] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                確認登記寄售
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
