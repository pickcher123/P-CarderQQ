'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  X,
  Loader2,
  Wallet,
  Users,
  FileText,
  ArrowUpRight,
  RotateCcw,
  Unlink,
  ExternalLink,
  FileSignature,
  Tablet,
  Link2,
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

interface AgentOption {
  id: string;
  name: string;
  contact?: string;
  defaultConsignmentRate?: number;
}

interface ContractSummary {
  id: string;
  signToken: string;
  contractNo: string;
  agentId: string;
  agentName: string;
  status: 'pending' | 'signed' | 'void';
  payoutCycle: string;
  partyBName: string;
  cardSnapshotCount: number;
  signedAt: string | null;
  createdAt: string | null;
}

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
  const router = useRouter();
  const auth = useAuth();
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const { allCards } = useAdminCardsDataset(firestore);

  const [tab, setTab] = useState<'cards' | 'partners' | 'plans'>('cards');
  const [items, setItems] = useState<ConsignmentRecord[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [contracts, setContracts] = useState<ContractSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedPitch, setCopiedPitch] = useState(false);

  // 開立電子合約／平板現場簽約彈窗
  const [showContractModal, setShowContractModal] = useState(false);
  const [contractAgentId, setContractAgentId] = useState('');
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentContact, setNewAgentContact] = useState('');
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [contractPayoutCycle, setContractPayoutCycle] = useState<'monthly' | 'weekly'>('monthly');
  const [contractFeePayer, setContractFeePayer] = useState<'platform' | 'owner'>('platform');
  const [contractReturnPayer, setContractReturnPayer] = useState<'owner' | 'negotiated'>('owner');
  const [contractCourt, setContractCourt] = useState('臺中');
  const [creatingContract, setCreatingContract] = useState(false);

  // 清單篩選
  const [statusFilter, setStatusFilter] = useState<'all' | ConsignmentStatus>('all');
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // 快速套用寄售方案彈窗（直接綁定現有 allCards + 既有業務 agents）
  const [showBindModal, setShowBindModal] = useState(false);
  const [cardSearch, setCardSearch] = useState('');
  const [selectedSourceCardId, setSelectedSourceCardId] = useState('');
  const [selectedCardValue, setSelectedCardValue] = useState(0);
  const [selectedCardTitle, setSelectedCardTitle] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [payoutRatePct, setPayoutRatePct] = useState('90');
  const [planType, setPlanType] = useState<ConsignmentPlanType>('standard_cycle');
  const [rentCurrency, setRentCurrency] = useState<FlagshipRentCurrency>('cash');
  const [monthlyRentPct, setMonthlyRentPct] = useState('1.5');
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
      const [res, cRes] = await Promise.all([
        fetch('/api/admin/consignment', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/admin/consignment/contracts', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || '載入寄售清單失敗');
      setItems(json.items || []);
      setAgents(Array.isArray(json.agents) ? json.agents : []);
      const cJson = await cRes.json().catch(() => null);
      if (cRes.ok && cJson?.success && Array.isArray(cJson.contracts)) {
        setContracts(cJson.contracts);
      }
    } catch (e: any) {
      setError(e?.message || '載入失敗');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    if (!isUserLoading && user) {
      loadData();
    } else if (!isUserLoading) {
      setLoading(false);
    }
  }, [isUserLoading, user, loadData]);

  const consignedIds = useMemo(() => new Set(items.map((i) => i.sourceCardId)), [items]);

  const candidateCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    return (allCards || [])
      .filter((c: any) => !c?.isSold)
      .filter((c: any) => {
        if (!q) return true;
        return (
          String(c?.name || c?.title || '').toLowerCase().includes(q) ||
          String(c?.agentName || '').toLowerCase().includes(q)
        );
      })
      .sort((a: any, b: any) => Number(b?.sellPrice || 0) - Number(a?.sellPrice || 0))
      .slice(0, 50);
  }, [allCards, cardSearch]);

  const handleSelectCandidate = (card: any) => {
    setSelectedSourceCardId(card.id);
    setSelectedCardTitle(String(card?.name || card?.title || '未命名卡片'));
    setSelectedCardValue(Math.max(0, Math.round(Number(card?.sellPrice ?? card?.price ?? 0))));
    if (card?.agentId) {
      setSelectedAgentId(String(card.agentId));
    }
  };

  const resetBindForm = () => {
    setCardSearch('');
    setSelectedSourceCardId('');
    setSelectedCardTitle('');
    setSelectedCardValue(0);
    setSelectedAgentId('');
    setPayoutRatePct('90');
    setPlanType('standard_cycle');
    setRentCurrency('cash');
    setMonthlyRentPct('1.5');
    setNote('');
  };

  const handleBindCard = async () => {
    if (!selectedSourceCardId) {
      setError('請先從卡片總管點選一張卡片');
      return;
    }
    if (!selectedAgentId) {
      setError('請選擇要綁定對帳的業務');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const token = await getToken();
      const agentObj = agents.find((a) => a.id === selectedAgentId);
      const parsedPct = Math.min(100, Math.max(1, Number(payoutRatePct) || 90));
      const parsedRentPct = Math.min(100, Math.max(0, Number(monthlyRentPct) || 0));
      const res = await fetch('/api/admin/consignment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'bind_card',
          id: selectedSourceCardId,
          agentId: selectedAgentId,
          agentName: agentObj?.name || '',
          payoutRate: Math.round(parsedPct * 100) / 10000,
          planType,
          rentCurrency,
          ...(planType === 'flagship_rent'
            ? { monthlyRentRate: Math.round(parsedRentPct * 100) / 10000 }
            : {}),
          note: note.trim(),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '套用寄售方案失敗');
      setShowBindModal(false);
      resetBindForm();
      flashSuccess('已將寄售方案與業務綁定回卡片總管！');
      await loadData();
    } catch (e: any) {
      setError(e?.message || '操作失敗');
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
      if (agentFilter !== 'all' && (item.agentId || '__unassigned__') !== agentFilter) return false;
      if (!q) return true;
      return (
        item.cardTitle.toLowerCase().includes(q) ||
        item.ownerName.toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, agentFilter, searchTerm]);

  const handleQuickCreateAgent = async () => {
    if (!newAgentName.trim()) {
      setError('請輸入新業務名稱');
      return;
    }
    setCreatingAgent(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/consignment/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'create_agent',
          name: newAgentName.trim(),
          contact: newAgentContact.trim(),
        }),
      });
      const json = await res.json();
      if (!json.success || !json.agent) throw new Error(json.error || '建立業務失敗');
      setAgents((prev) => [...prev, json.agent]);
      setContractAgentId(json.agent.id);
      setNewAgentName('');
      setNewAgentContact('');
      flashSuccess(`已新增業務「${json.agent.name}」並自動選取！`);
    } catch (e: any) {
      setError(e?.message || '建立業務失敗');
    } finally {
      setCreatingAgent(false);
    }
  };

  const handleLaunchContract = async (mode: 'tablet' | 'copy', overrideAgentId?: string) => {
    const targetAgentId = overrideAgentId || contractAgentId;
    if (!targetAgentId) {
      setError('請先選擇要簽約的業務');
      return;
    }
    setCreatingContract(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/consignment/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'create_contract',
          agentId: targetAgentId,
          payoutCycle: contractPayoutCycle,
          transferFeePayer: contractFeePayer,
          returnShippingPayer: contractReturnPayer,
          jurisdictionCourt: contractCourt.trim() || '臺中',
        }),
      });
      const json = await res.json();
      if (!json.success || !json.signPath) throw new Error(json.error || '開立電子合約失敗');
      setShowContractModal(false);
      if (mode === 'tablet') {
        router.push(json.signPath);
        return;
      }
      const fullUrl = `${window.location.origin}${json.signPath}`;
      try {
        await navigator.clipboard.writeText(fullUrl);
        flashSuccess(`已開立合約 ${json.contractNo} 並複製簽約連結，可直接貼 LINE 傳給對方！`);
      } catch {
        window.prompt('複製以下線上簽約連結傳給對方：', fullUrl);
      }
      await loadData();
    } catch (e: any) {
      setError(e?.message || '開立電子合約失敗');
    } finally {
      setCreatingContract(false);
    }
  };

  // 依「指定業務」自動分組彙整對帳總表（包含所有已建業務，讓還沒上架卡片的新業務也能先簽總約）
  const agentSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        agentKey: string;
        agentName: string;
        agentContact: string;
        activeCount: number;
        activeValue: number;
        pendingCount: number;
        pendingCashDue: number;
        accruedBonusOrRentCash: number;
        accruedRentDiamonds: number;
        settledCash: number;
        totalRecycles: number;
        latestSignedContract: ContractSummary | null;
        latestPendingContract: ContractSummary | null;
      }
    >();

    agents.forEach((a) => {
      map.set(a.id, {
        agentKey: a.id,
        agentName: a.name,
        agentContact: a.contact || '',
        activeCount: 0,
        activeValue: 0,
        pendingCount: 0,
        pendingCashDue: 0,
        accruedBonusOrRentCash: 0,
        accruedRentDiamonds: 0,
        settledCash: 0,
        totalRecycles: 0,
        latestSignedContract: null,
        latestPendingContract: null,
      });
    });

    items.forEach((item) => {
      const key = item.agentId || '__unassigned__';
      const entry = map.get(key) || {
        agentKey: key,
        agentName: item.ownerName || '未指定業務',
        agentContact: item.ownerContact || '',
        activeCount: 0,
        activeValue: 0,
        pendingCount: 0,
        pendingCashDue: 0,
        accruedBonusOrRentCash: 0,
        accruedRentDiamonds: 0,
        settledCash: 0,
        totalRecycles: 0,
        latestSignedContract: null,
        latestPendingContract: null,
      };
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

    contracts.forEach((c) => {
      const entry = map.get(c.agentId);
      if (!entry) return;
      if (c.status === 'signed' && !entry.latestSignedContract) {
        entry.latestSignedContract = c;
      } else if (c.status === 'pending' && !entry.latestPendingContract) {
        entry.latestPendingContract = c;
      }
    });

    return Array.from(map.values()).sort(
      (a, b) =>
        b.pendingCashDue - a.pendingCashDue ||
        b.activeValue - a.activeValue ||
        (b.latestSignedContract ? 1 : 0) - (a.latestSignedContract ? 1 : 0)
    );
  }, [items, agents, contracts]);

  // 彈窗即時試算
  const previewFin = useMemo(() => {
    const tier: 'A' | 'B' | 'C' | 'D' =
      selectedCardValue >= 8000 ? 'A' : selectedCardValue >= 3000 ? 'B' : selectedCardValue >= 600 ? 'C' : 'D';
    const safePct = Math.min(100, Math.max(1, Number(payoutRatePct) || 90));
    const safeRentPct = Math.min(100, Math.max(0, Number(monthlyRentPct) || 0));
    return computeConsignmentFinancials({
      agreedValue: selectedCardValue,
      payoutRate: safePct / 100,
      planType,
      rewardTier: tier,
      recycleCount: 1,
      rentCurrency,
      monthlyRentRate: safeRentPct / 100,
      rentMonthsAccrued: 1,
      maxRentMonths: CONSIGNMENT_PLANS.flagship_rent.maxRentMonths,
    });
  }, [selectedCardValue, payoutRatePct, monthlyRentPct, planType, rentCurrency]);

  return (
    <div className="bg-[#060912] text-slate-100 p-4 sm:p-6 space-y-5 rounded-2xl">
      {/* 頂部標題列 */}
      <div className="rounded-2xl border border-amber-300/25 border-t-2 border-t-amber-300/65 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-[3px] h-10 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <Handshake className="h-5 w-5 text-[#FDE68A]" />
              合作寄售與分潤中心（綁定業務自動對帳）
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              直接連動卡片總管「綁定業務＋鎖定基準價＋寄售方案」・<span className="text-[#FDE68A] font-semibold">玩家出貨或抽中滿 7 天未賣回結算 90%</span>・真抽卡買回自動累計 +2% 分紅
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!contractAgentId && agents[0]) setContractAgentId(agents[0].id);
              setShowContractModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-black text-[#120d02] shadow-[0_8px_24px_rgba(245,158,11,0.28)] hover:brightness-105 cursor-pointer"
          >
            <Tablet className="h-4 w-4" />
            平板現場簽約 / 電子合約
          </button>
          <button
            type="button"
            onClick={() => setShowBindModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20 transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            套用現有卡片
          </button>
          <button
            type="button"
            onClick={handleCopyPitch}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition cursor-pointer"
          >
            {copiedPitch ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedPitch ? '已複製文案' : '複製文案'}
          </button>
          <Link
            href="/admin/cards/area/all"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            卡片總管
          </Link>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            重整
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
          <div className="text-[11px] text-slate-400">寄售中卡片 / 基準總值</div>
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
          { id: 'partners' as const, label: `業務對帳與電子合約 (${agentSummaries.length})`, icon: Users },
          { id: 'plans' as const, label: '雙軌方案與招商圖', icon: Crown },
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
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                className="rounded-xl border border-white/[0.1] bg-black/50 px-3 py-2 text-xs font-bold text-slate-200 outline-none focus:border-amber-300/50 cursor-pointer"
              >
                <option value="all" className="bg-[#0a0f1c]">全部業務</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id} className="bg-[#0a0f1c]">
                    👤 {a.name}
                  </option>
                ))}
                <option value="__unassigned__" className="bg-[#0a0f1c]">未指定業務</option>
              </select>
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="搜尋業務或卡片名稱..."
                  className="w-full rounded-xl border border-white/[0.1] bg-black/40 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/50"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#FDE68A]" />
              正在從卡片總管同步寄售資料...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-bold text-slate-300">目前尚無設定寄售方案的卡片</p>
              <p className="text-xs text-slate-500">
                在「卡片總管」新增／編輯卡片時直接選擇「綁定業務」＋「合作寄售方案」，或點右上角「快速套用現有卡片」即可自動出現在這裡計算！
              </p>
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
                    {/* 左：卡片資訊與綁定業務 */}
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
                              ? `方案 B・招牌月租 (${Math.round((item.monthlyRentRate || 0) * 10000) / 100}% ${item.rentCurrency === 'diamonds' ? '鑽' : '現'})`
                              : `方案 A・標準循環 ${Math.round((item.payoutRate ?? 0.9) * 1000) / 10}%`}
                          </span>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => {
                              const curPct = Math.round((item.payoutRate ?? 0.9) * 1000) / 10;
                              const input = window.prompt(
                                `單獨調整「${item.cardTitle}」的寄售實領比例（%），範圍 1～100：`,
                                String(curPct)
                              );
                              if (input === null) return;
                              const nextPct = Number(input);
                              if (!Number.isFinite(nextPct) || nextPct < 1 || nextPct > 100) {
                                setError('請輸入 1 到 100 之間的有效比例');
                                return;
                              }
                              runAction(
                                item.id,
                                { action: 'update_payout_rate', payoutRate: Math.round(nextPct * 100) / 10000 },
                                `已將此卡寄售實領比例調整為 ${nextPct}%`
                              );
                            }}
                            className="rounded-full border border-amber-300/45 bg-amber-400/15 hover:bg-amber-400/25 px-2 py-0.5 text-[10px] font-black text-[#FDE68A] cursor-pointer transition tabular-nums"
                            title="點擊單獨修改這張卡的寄售實領 % 數"
                          >
                            實領 {Math.round((item.payoutRate ?? 0.9) * 1000) / 10}% ✎
                          </button>
                          {isFlagship && (
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => {
                                const curRentPct = Math.round((item.monthlyRentRate || 0) * 10000) / 100;
                                const input = window.prompt(
                                  `單獨調整「${item.cardTitle}」的每月${item.rentCurrency === 'diamonds' ? '鑽石' : '現金'}月租比例（%），範圍 0～100：`,
                                  String(curRentPct)
                                );
                                if (input === null) return;
                                const nextRentPct = Number(input);
                                if (!Number.isFinite(nextRentPct) || nextRentPct < 0 || nextRentPct > 100) {
                                  setError('請輸入 0 到 100 之間的有效月租比例');
                                  return;
                                }
                                runAction(
                                  item.id,
                                  { action: 'update_rent_rate', monthlyRentRate: Math.round(nextRentPct * 100) / 10000 },
                                  `已將此卡每月月租比例調整為 ${nextRentPct}%`
                                );
                              }}
                              className="rounded-full border border-cyan-300/45 bg-cyan-400/15 hover:bg-cyan-400/25 px-2 py-0.5 text-[10px] font-black text-cyan-200 cursor-pointer transition tabular-nums"
                              title="點擊單獨修改這張卡的每月月租 % 數"
                            >
                              月租 {Math.round((item.monthlyRentRate || 0) * 10000) / 100}% ✎
                            </button>
                          )}
                          {item.isSevenDayEligible ? (
                            <span className="rounded-full border border-amber-300/70 bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-0.5 text-[10px] font-black text-[#120d02]">
                              已抽走滿 {item.daysSinceSold} 天・視同成交可撥款
                            </span>
                          ) : item.liveAllCardSold && item.status === 'active' ? (
                            <span className="rounded-full border border-rose-400/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                              {item.daysSinceSold !== null && item.daysSinceSold !== undefined
                                ? `已抽走 ${item.daysSinceSold} 天（滿 7 天或出貨即結算）`
                                : '總管已售出・請確認是否出貨'}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-sm font-bold text-white truncate">{item.cardTitle}</div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                          <span>
                            綁定業務：<strong className="text-[#FDE68A]">👤 {item.ownerName}</strong>
                          </span>
                          <span>
                            鎖定基準價：NT${item.agreedValue.toLocaleString()}
                            {item.liveAllCardValue !== undefined && item.liveAllCardValue !== item.agreedValue && (
                              <span className="ml-1 text-slate-500">（目前總管價 NT${item.liveAllCardValue.toLocaleString()}）</span>
                            )}
                          </span>
                          <span>
                            成交底價({Math.round((item.payoutRate ?? 0.9) * 1000) / 10}%)：NT${f.basePayoutCash.toLocaleString()}
                          </span>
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
                                runAction(item.id, { action: 'update_status', status: 'shipped_pending_payout' }, '已標記為「確定成交待撥款」')
                              }
                              className="rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-1.5 text-[11px] font-black text-[#120d02] hover:brightness-105 disabled:opacity-40 cursor-pointer"
                            >
                              {item.isSevenDayEligible ? '確認滿7天待撥' : '標記成交待撥'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (!window.confirm(`確認將「${item.cardTitle}」標記為已退還給業務「${item.ownerName}」？`)) return;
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
                              if (!window.confirm(`確認已撥款 NT$${f.totalCashDueOnShipment.toLocaleString()} 給業務「${item.ownerName}」並結清？`)) return;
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
                            if (!window.confirm(`確定要解除「${item.cardTitle}」的寄售方案標記嗎？（不會刪除卡片總管裡的卡片）`)) return;
                            runAction(item.id, { action: 'unbind' }, '已解除寄售標記（卡片保留於總管）');
                          }}
                          title="解除寄售標記（不刪除卡片）"
                          className="rounded-lg border border-white/10 p-1.5 text-slate-500 hover:text-rose-400 hover:border-rose-400/35 cursor-pointer"
                        >
                          <Unlink className="h-3.5 w-3.5" />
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

      {/* === 分頁 2：業務寄售對帳與電子合約 === */}
      {tab === 'partners' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-[#FDE68A]" />
                  指定業務寄售對帳 & 電子合約綁定
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  直接依業務管理寄售對帳與線上電子合約，點「平板現場簽約」即可讓卡主當場手寫簽名並自動綁定！
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowContractModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3.5 py-2 text-xs font-black text-[#120d02] cursor-pointer"
              >
                <FileSignature className="h-3.5 w-3.5" />
                新增業務 / 開立合約
              </button>
            </div>

            {agentSummaries.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">尚無業務資料，點擊右上角「新增業務 / 開立合約」即可開始。</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {agentSummaries.map((p) => {
                  const isRealAgent = p.agentKey !== '__unassigned__';
                  return (
                    <div
                      key={p.agentKey}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
                            <span>👤 {p.agentName}</span>
                            {p.latestSignedContract ? (
                              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                ✅ 已簽署電子合約
                              </span>
                            ) : p.latestPendingContract ? (
                              <span className="rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-[#FDE68A]">
                                ⏳ 合約待簽署
                              </span>
                            ) : (
                              <span className="rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                                未簽約
                              </span>
                            )}
                          </div>
                          {p.agentContact && <div className="text-[11px] text-slate-400 mt-0.5">{p.agentContact}</div>}
                        </div>
                        {p.pendingCashDue > 0 ? (
                          <span className="shrink-0 rounded-full border border-amber-300/50 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] tabular-nums">
                            待撥款 NT${p.pendingCashDue.toLocaleString()}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-400">
                            無待撥款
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

                      {/* 電子合約快速操作列 */}
                      {isRealAgent && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={creatingContract}
                            onClick={() => handleLaunchContract('tablet', p.agentKey)}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-1.5 text-[11px] font-black text-[#120d02] hover:brightness-105 cursor-pointer"
                          >
                            <Tablet className="h-3.5 w-3.5" />
                            {p.latestSignedContract ? '平板追加簽約' : '平板現場簽約'}
                          </button>
                          <button
                            type="button"
                            disabled={creatingContract}
                            onClick={() => handleLaunchContract('copy', p.agentKey)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-bold text-[#FDE68A] hover:bg-amber-400/20 cursor-pointer"
                          >
                            <Link2 className="h-3 w-3" />
                            傳簽約連結
                          </button>
                          {p.latestSignedContract && (
                            <Link
                              href={`/consignment-sign/${p.latestSignedContract.signToken}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                            >
                              <FileSignature className="h-3 w-3" />
                              查看合約 / PDF
                            </Link>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setAgentFilter(p.agentKey);
                          setStatusFilter('all');
                          setTab('cards');
                        }}
                        className="w-full rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] py-1.5 text-[11px] font-bold text-slate-300 hover:text-[#FDE68A] transition cursor-pointer"
                      >
                        檢視此業務全部寄售卡片 →
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 歷史電子合約存證紀錄 */}
          {contracts.length > 0 && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5 space-y-3">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-[#FDE68A]" />
                電子合約存證紀錄（{contracts.length} 份）
              </h3>
              <div className="space-y-2">
                {contracts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                          c.status === 'signed'
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                            : c.status === 'void'
                            ? 'border-white/15 bg-white/[0.05] text-slate-500'
                            : 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]'
                        }`}
                      >
                        {c.status === 'signed' ? '已簽署' : c.status === 'void' ? '已作廢' : '待簽署'}
                      </span>
                      <span className="font-mono font-bold text-[#FDE68A]">{c.contractNo}</span>
                      <span className="text-white font-bold">👤 {c.agentName}</span>
                      {c.partyBName && c.partyBName !== c.agentName && (
                        <span className="text-slate-400">（簽署人：{c.partyBName}）</span>
                      )}
                      <span className="text-slate-500 tabular-nums">· 附卡 {c.cardSnapshotCount} 張</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/consignment-sign/${c.signToken}`}
                        className="rounded-lg border border-amber-300/40 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-[#FDE68A] hover:bg-amber-400/20"
                      >
                        {c.status === 'signed' ? '檢視 / 列印 PDF' : '開啟平板簽約'}
                      </Link>
                      {c.status === 'pending' && (
                        <button
                          type="button"
                          onClick={async () => {
                            const url = `${window.location.origin}/consignment-sign/${c.signToken}`;
                            try {
                              await navigator.clipboard.writeText(url);
                              flashSuccess('已複製此合約的遠端簽約連結！');
                            } catch {
                              window.prompt('複製連結：', url);
                            }
                          }}
                          className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.08] cursor-pointer"
                        >
                          複製連結
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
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

          {/* 3 條保護條款 + LINE 招商圖與話術 */}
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

      {/* === 快速幫現有卡片套用寄售方案彈窗 === */}
      {showBindModal && (
        <div
          onClick={() => setShowBindModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl border border-amber-300/35 border-t-2 border-t-amber-300/70 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Handshake className="h-4 w-4 text-[#FDE68A]" />
                快速套用現有卡片為寄售方案
              </h2>
              <button type="button" onClick={() => setShowBindModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* 1. 選卡 */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#FDE68A]">1. 選擇卡片總管中的現有卡片</label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={cardSearch}
                    onChange={(e) => setCardSearch(e.target.value)}
                    placeholder="搜尋球員名、卡名或已綁定業務..."
                    className="w-full rounded-xl border border-white/[0.1] bg-black/45 pl-8 pr-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-white/[0.08] bg-black/35 p-1.5 space-y-1">
                  {candidateCards.map((c: any) => {
                    const isPicked = selectedSourceCardId === c.id;
                    const already = consignedIds.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCandidate(c)}
                        className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                          isPicked
                            ? 'bg-amber-400/20 border border-amber-300/50 text-[#FDE68A]'
                            : 'hover:bg-white/[0.05] text-slate-200 border border-transparent'
                        }`}
                      >
                        <span className="truncate font-medium">
                          {String(c.name || c.title || '未命名')}
                          {c.agentName ? ` · 👤${c.agentName}` : ''}
                          {already ? '（已套用寄售）' : ''}
                        </span>
                        <span className="shrink-0 font-bold text-amber-200 tabular-nums">
                          NT${Number(c.sellPrice || 0).toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. 選既有業務 ＋ 單卡實領比例 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#FDE68A] mb-1.5">2. 綁定對帳業務（從現有業務清單選擇）</label>
                  <select
                    value={selectedAgentId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedAgentId(nextId);
                      const found = agents.find((a) => a.id === nextId);
                      if (found && Number(found.defaultConsignmentRate) > 0) {
                        setPayoutRatePct(String(Math.round(found.defaultConsignmentRate! * 1000) / 10));
                      }
                    }}
                    className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2.5 text-xs font-bold text-white outline-none focus:border-amber-300/60"
                  >
                    <option value="" className="bg-[#0a0f1c]">請選擇指定業務...</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id} className="bg-[#0a0f1c]">
                        👤 {a.name}（預設 {Math.round(((a.defaultConsignmentRate ?? 0.9) * 100) * 10) / 10}%）
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#FDE68A] mb-1.5">單卡寄售實領 (%)</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step={0.5}
                      value={payoutRatePct}
                      onChange={(e) => setPayoutRatePct(e.target.value)}
                      className="w-full rounded-xl border border-amber-300/40 bg-black/50 px-3 py-2.5 text-xs font-mono font-black text-[#FDE68A] outline-none focus:border-amber-300 text-right tabular-nums"
                    />
                    <span className="text-xs font-black text-amber-200">%</span>
                  </div>
                </div>
              </div>

              {/* 3. 選寄售方案 */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#FDE68A]">3. 選擇寄售分潤方案</label>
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
                      出貨 90% ＋ A 賞(8,000+)每次回池 +2%（上限 10%）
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
                      出貨 90% ＋ 每月 1.5% 現金或 2% 鑽石（封頂 3 月）
                    </div>
                  </button>
                </div>

                {planType === 'flagship_rent' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 rounded-xl border border-white/[0.08] bg-black/35 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">月租發放方式：</span>
                      <button
                        type="button"
                        onClick={() => {
                          setRentCurrency('cash');
                          setMonthlyRentPct('1.5');
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          rentCurrency === 'cash'
                            ? 'border-amber-300/60 bg-amber-400/15 text-[#FDE68A]'
                            : 'border-white/10 text-slate-400'
                        }`}
                      >
                        現金
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRentCurrency('diamonds');
                          setMonthlyRentPct('2');
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          rentCurrency === 'diamonds'
                            ? 'border-cyan-300/60 bg-cyan-400/15 text-cyan-200'
                            : 'border-white/10 text-slate-400'
                        }`}
                      >
                        站內鑽石
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">月租比例</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={monthlyRentPct}
                        onChange={(e) => setMonthlyRentPct(e.target.value)}
                        className="w-18 rounded-lg border border-amber-300/40 bg-black/60 px-2 py-1 text-xs font-mono font-black text-[#FDE68A] text-right outline-none focus:border-amber-300 tabular-nums"
                      />
                      <span className="text-[11px] font-bold text-amber-200">% / 月</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 即時試算 */}
              {selectedCardValue > 0 && (
                <div className="rounded-xl border border-amber-300/25 bg-black/45 p-3 text-xs space-y-1 tabular-nums">
                  <div className="text-[11px] text-slate-400 truncate">已選：{selectedCardTitle}</div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>出貨底價實付（{Math.min(100, Math.max(1, Number(payoutRatePct) || 90))}%）</span>
                    <span className="font-black text-[#FDE68A]">NT${previewFin.basePayoutCash.toLocaleString()}</span>
                  </div>
                  {planType === 'standard_cycle' ? (
                    <div className="flex items-center justify-between text-slate-400 text-[11px]">
                      <span>A 賞單次回池 / 封頂上限</span>
                      <span>
                        {previewFin.recycleBonusCash > 0
                          ? `+NT$${previewFin.recycleBonusCash.toLocaleString()} / 次（上限 NT$${previewFin.recycleBonusCapCash.toLocaleString()}）`
                          : `未滿 NT$8,000，採純寄售 ${Math.min(100, Math.max(1, Number(payoutRatePct) || 90))}%`}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-slate-400 text-[11px]">
                      <span>每月招牌租金（封頂 3 月）</span>
                      <span className="text-cyan-300 font-semibold">
                        {rentCurrency === 'diamonds'
                          ? `+${previewFin.rentDiamondsAccrued.toLocaleString()} 鑽 / 月`
                          : `+NT$${previewFin.rentCashAccrued.toLocaleString()} / 月`}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">備註（選填）</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="例如：約定寄放 60 天..."
                  className="w-full rounded-xl border border-white/[0.1] bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-black/40">
              <button
                type="button"
                onClick={() => setShowBindModal(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-white/[0.06] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleBindCard}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                套用並綁定業務
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === 開立電子合約 / 平板現場簽約彈窗 === */}
      {showContractModal && (
        <div
          onClick={() => setShowContractModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-amber-300/40 border-t-2 border-t-amber-300/75 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Tablet className="h-4 w-4 text-[#FDE68A]" />
                開立線上電子合約（支援平板手寫簽名）
              </h2>
              <button type="button" onClick={() => setShowContractModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* 選既有業務或現場快速新增業務 */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#FDE68A]">1. 選擇要綁定簽約的業務帳號</label>
                <select
                  value={contractAgentId}
                  onChange={(e) => setContractAgentId(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2.5 text-xs font-bold text-white outline-none focus:border-amber-300/60"
                >
                  <option value="" className="bg-[#0a0f1c]">請選擇指定業務...</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id} className="bg-[#0a0f1c]">
                      👤 {a.name}
                    </option>
                  ))}
                </select>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 space-y-2">
                  <div className="text-[11px] font-bold text-slate-400">還沒有這個業務？現場直接建一個：</div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newAgentName}
                      onChange={(e) => setNewAgentName(e.target.value)}
                      placeholder="新業務／卡商名稱"
                      className="rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-300/50"
                    />
                    <input
                      value={newAgentContact}
                      onChange={(e) => setNewAgentContact(e.target.value)}
                      placeholder="電話或 LINE（選填）"
                      className="rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-300/50"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={creatingAgent || !newAgentName.trim()}
                    onClick={handleQuickCreateAgent}
                    className="rounded-lg border border-amber-300/40 bg-amber-400/15 px-3 py-1 text-[11px] font-bold text-[#FDE68A] hover:bg-amber-400/25 disabled:opacity-40 cursor-pointer"
                  >
                    {creatingAgent ? '建立中...' : '+ 新增業務並自動選取'}
                  </button>
                </div>
              </div>

              {/* 合約條款快速選項 */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">撥款週期</label>
                  <select
                    value={contractPayoutCycle}
                    onChange={(e) => setContractPayoutCycle(e.target.value as any)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-2.5 py-2 text-xs font-bold text-white outline-none"
                  >
                    <option value="monthly" className="bg-[#0a0f1c]">月結（次月 5 日）</option>
                    <option value="weekly" className="bg-[#0a0f1c]">週結（每週五結算）</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">跨行匯費負擔</label>
                  <select
                    value={contractFeePayer}
                    onChange={(e) => setContractFeePayer(e.target.value as any)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-2.5 py-2 text-xs font-bold text-white outline-none"
                  >
                    <option value="platform" className="bg-[#0a0f1c]">平台（甲方）負擔</option>
                    <option value="owner" className="bg-[#0a0f1c]">卡主貨款內扣</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">提前退卡運費</label>
                  <select
                    value={contractReturnPayer}
                    onChange={(e) => setContractReturnPayer(e.target.value as any)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-2.5 py-2 text-xs font-bold text-white outline-none"
                  >
                    <option value="owner" className="bg-[#0a0f1c]">乙方負擔</option>
                    <option value="negotiated" className="bg-[#0a0f1c]">雙方協議</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">管轄地方法院</label>
                  <input
                    value={contractCourt}
                    onChange={(e) => setContractCourt(e.target.value)}
                    placeholder="臺中"
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs font-bold text-white outline-none"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                開立時會自動把此業務目前於卡片總管設定好的寄售卡片帶入「附件一點交明細表」；若尚未建卡，則自動以「業務長期框架總約」形式簽署。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 px-5 py-4 border-t border-white/[0.08] bg-black/40">
              <button
                type="button"
                disabled={creatingContract || !contractAgentId}
                onClick={() => handleLaunchContract('copy')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/10 py-2.5 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20 disabled:opacity-40 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                產生連結傳 LINE 遠端簽署
              </button>
              <button
                type="button"
                disabled={creatingContract || !contractAgentId}
                onClick={() => handleLaunchContract('tablet')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-2.5 text-xs font-black text-[#120d02] hover:brightness-105 disabled:opacity-40 cursor-pointer"
              >
                {creatingContract ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Tablet className="h-3.5 w-3.5" />}
                直接用這台平板現場簽約 →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
