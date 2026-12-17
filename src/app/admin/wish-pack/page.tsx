'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, useFirestore, useStorage, useUser } from '@/firebase';
import { useAdminCardsDataset } from '@/lib/admin-cards-cache';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  Sparkles,
  Plus,
  Trash2,
  Edit3,
  RefreshCw,
  AlertTriangle,
  Layers,
  BarChart3,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  Download,
  Search,
  Upload,
  Loader2,
  Lock,
  Unlock,
  ShieldCheck,
} from 'lucide-react';
import { computeStandardBuybackDiamonds, DEFAULT_WISH_PACK_RTP, type WishPackRtpConfig } from '@/lib/wish-pack-math';
import type {
  WishCatalogCard,
  WishPriceTier,
  WishSharedPoolItem,
  WishSportCategory,
} from '@/types/wish-pack';

interface AdminStats {
  totalDraws: number;
  totalRevenue: number;
  totalIssuedValue: number;
  realizedMarginPct: number;
  activeEnergyLiability: number;
  activeEnergyHolders: number;
}

interface RecentDrawRow {
  id: string;
  uid: string;
  singlePrice: number;
  drawCount: number;
  totalCost: number;
  totalEnergyGained: number;
  issuedValue: number;
  aHits: number;
  createdAt: string | null;
}

interface AllCardCandidate {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  backImageUrl?: string;
  value: number;
  alreadyImported: boolean;
}

const SPORT_LABELS: Record<WishSportCategory, string> = {
  basketball: '籃球',
  baseball: '棒球',
  soccer: '足球',
  pokemon: '寶可夢',
  other: '其他',
};

const TIER_LABELS: Record<WishPriceTier, string> = {
  light: '輕量檔 (99~499)',
  mid: '進階檔 (500~2,999)',
  high: '頂級檔 (3,000~10,000)',
};

export default function AdminWishPackPage() {
  const auth = useAuth();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user, isUserLoading } = useUser();
  const { allCards: cachedAllCards } = useAdminCardsDataset(firestore);
  const allCardsById = useMemo(() => {
    const m = new Map<string, any>();
    (cachedAllCards || []).forEach((c: any) => {
      if (c?.id) m.set(c.id, c);
    });
    return m;
  }, [cachedAllCards]);
  const resolveCardImage = (imageUrl?: string, sourceCardId?: string) =>
    imageUrl || (sourceCardId ? String(allCardsById.get(sourceCardId)?.imageUrl || '') : '');
  const [tab, setTab] = useState<'catalog' | 'shared' | 'stats'>('catalog');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<WishCatalogCard[]>([]);
  const [sharedPools, setSharedPools] = useState<WishSharedPoolItem[]>([]);
  const [availableAllCards, setAvailableAllCards] = useState<AllCardCandidate[]>([]);
  const [isWishPackEnabled, setIsWishPackEnabled] = useState<boolean>(true);
  const [enableRandomFillerCards, setEnableRandomFillerCards] = useState<boolean>(true);
  const [togglingFiller, setTogglingFiller] = useState(false);
  const [togglingFeature, setTogglingFeature] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importDest, setImportDest] = useState<'auto' | 'catalog' | 'shared'>('auto');
  const [importRewardTier, setImportRewardTier] = useState<'B' | 'C' | 'D'>('B');
  const [importSearch, setImportSearch] = useState('');
  const [importCategoryFilter, setImportCategoryFilter] = useState<string>('ALL');
  const [importPriceFilter, setImportPriceFilter] = useState<'ALL' | 'UNDER_1K' | '1K_5K' | '5K_20K' | 'OVER_20K'>('ALL');
  const [importPage, setImportPage] = useState(1);
  const [selectedImportIds, setSelectedImportIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentDraws, setRecentDraws] = useState<RecentDrawRow[]>([]);
  const [sharedSportFilter, setSharedSportFilter] = useState<'all' | WishSportCategory>('all');
  const [sharedRewardFilter, setSharedRewardFilter] = useState<'ALL' | 'B' | 'C' | 'D'>('ALL');
  const [sharedPage, setSharedPage] = useState(1);
  const [catalogSportFilter, setCatalogSportFilter] = useState<'all' | WishSportCategory>('all');
  const [catalogPage, setCatalogPage] = useState(1);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [sharedTierFilter, setSharedTierFilter] = useState<WishPriceTier>('mid');

  // RTP 密碼保護設定面板狀態
  const [rtpConfig, setRtpConfig] = useState<WishPackRtpConfig>(DEFAULT_WISH_PACK_RTP);
  const [rtpDraft, setRtpDraft] = useState<WishPackRtpConfig>(DEFAULT_WISH_PACK_RTP);
  const [rtpUnlocked, setRtpUnlocked] = useState(false);
  const [rtpPasswordInput, setRtpPasswordInput] = useState('');
  const [verifiedRtpPassword, setVerifiedRtpPassword] = useState('');
  const [verifyingRtpPwd, setVerifyingRtpPwd] = useState(false);
  const [showRtpUnlockModal, setShowRtpUnlockModal] = useState(false);
  const [showRtpConfirmModal, setShowRtpConfirmModal] = useState(false);
  const [savingRtp, setSavingRtp] = useState(false);

  // 編輯彈窗狀態
  const [modalMode, setModalMode] = useState<'catalog' | 'shared' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formSport, setFormSport] = useState<WishSportCategory>('basketball');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formBackImageUrl, setFormBackImageUrl] = useState('');
  const [formValue, setFormValue] = useState('15000');
  const [formStock, setFormStock] = useState('1');
  const [formBuyback, setFormBuyback] = useState('10500');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formPriceTier, setFormPriceTier] = useState<WishPriceTier>('mid');
  const [formRewardTier, setFormRewardTier] = useState<'B' | 'C' | 'D'>('B');

  const getToken = useCallback(async () => {
    const u = user || auth?.currentUser;
    if (!u) throw new Error('請先登入管理員帳號');
    return u.getIdToken();
  }, [user, auth]);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg((prev) => (prev === msg ? null : prev)), 3500);
  };

  const loadCandidates = useCallback(async () => {
    setLoadingCandidates(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/wish-pack?includeCandidates=1', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.availableAllCards)) {
        setAvailableAllCards(json.availableAllCards);
      }
    } catch {
      // ignore
    } finally {
      setLoadingCandidates(false);
    }
  }, [getToken]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/wish-pack', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const text = await res.text();
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`伺服器回應格式錯誤 (HTTP ${res.status})`);
      }
      if (!json.success) throw new Error(json.error || '讀取失敗');
      setCatalog(json.catalog || []);
      setSharedPools(json.sharedPools || []);
      setAvailableAllCards(json.availableAllCards || []);
      setIsWishPackEnabled(json.isWishPackEnabled !== false);
      setEnableRandomFillerCards(json.rtpConfig?.enableRandomFillerCards !== false);
      if (json.rtpConfig) {
        setRtpConfig(json.rtpConfig);
        setRtpDraft(json.rtpConfig);
      }
      setStats(json.stats || null);
      setRecentDraws(json.recentDraws || []);
    } catch (e: any) {
      setError(e?.message || '讀取許願卡包資料失敗');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    if (isUserLoading) return;
    if (user || auth?.currentUser) {
      loadData();
    } else {
      setLoading(false);
    }
  }, [isUserLoading, user?.uid, auth, loadData]);

  const handleUploadImage = async (file: File) => {
    if (!storage) {
      setError('圖片儲存服務尚未就緒，請改用圖片網址');
      return;
    }
    setUploadingImage(true);
    setError(null);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `wish-pack/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const fileRef = storageRef(storage, path);
      await uploadBytes(fileRef, file);
      const url = await getDownloadURL(fileRef);
      setFormImageUrl(url);
      showSuccess('圖片上傳成功');
    } catch (e: any) {
      setError(e?.message || '圖片上傳失敗');
    } finally {
      setUploadingImage(false);
    }
  };

  const openCatalogModal = (card?: WishCatalogCard) => {
    setModalMode('catalog');
    setEditId(card?.id || null);
    setFormTitle(card?.title || '');
    setFormSport(card?.sport || 'basketball');
    setFormImageUrl(card?.imageUrl || '');
    setFormBackImageUrl(card?.backImageUrl || '');
    setFormValue(String(card?.value ?? 15000));
    setFormStock(String(card?.stock ?? 1));
    setFormBuyback(String(card?.buybackDiamonds ?? computeStandardBuybackDiamonds(card?.value ?? 15000, 'A')));
    setFormIsActive(card ? card.isActive : true);
  };

  const openSharedModal = (item?: WishSharedPoolItem) => {
    setModalMode('shared');
    setEditId(item?.id || null);
    setFormTitle(item?.title || '');
    setFormImageUrl(item?.imageUrl || '');
    setFormBackImageUrl(item?.backImageUrl || '');
    setFormPriceTier(item?.priceTier || sharedTierFilter);
    setFormRewardTier(item?.rewardTier || 'B');
    setFormSport((item?.sport || 'basketball') as WishSportCategory);
    setFormValue(String(item?.value ?? 4000));
    setFormStock(String(item?.stock ?? -1));
    setFormBuyback(String(item?.buybackDiamonds ?? computeStandardBuybackDiamonds(item?.value ?? 4000, item?.rewardTier || 'B')));
    setFormIsActive(item ? item.isActive : true);
  };

  const handleSave = async () => {
    if (!modalMode) return;
    setSaving(true);
    setError(null);
    try {
      const token = await getToken();
      const payload =
        modalMode === 'catalog'
          ? {
              target: 'catalog',
              id: editId,
              title: formTitle,
              sport: formSport,
              imageUrl: formImageUrl,
              backImageUrl: formBackImageUrl,
              value: Number(formValue),
              stock: Number(formStock),
              buybackDiamonds: Number(formBuyback),
              isActive: formIsActive,
            }
          : {
              target: 'shared',
              id: editId,
              title: formTitle,
              sport: formSport,
              priceTier: formPriceTier,
              rewardTier: formRewardTier,
              imageUrl: formImageUrl,
              backImageUrl: formBackImageUrl,
              value: Number(formValue),
              stock: Number(formStock),
              buybackDiamonds: Number(formBuyback),
              isActive: formIsActive,
            };

      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '儲存失敗');
      setModalMode(null);
      showSuccess(editId ? '已更新項目' : '已新增項目');
      await loadData();
    } catch (e: any) {
      setError(e?.message || '儲存失敗');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRandomFiller = async () => {
    setTogglingFiller(true);
    setError(null);
    try {
      const token = await getToken();
      const nextState = !enableRandomFillerCards;
      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target: 'toggle_random_filler', enabled: nextState }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '切換隨機小卡開關失敗');
      setEnableRandomFillerCards(nextState);
    } catch (e: any) {
      setError(e?.message || '切換隨機小卡開關失敗');
    } finally {
      setTogglingFiller(false);
    }
  };

  const handleToggleFeature = async () => {
    setTogglingFeature(true);
    setError(null);
    try {
      const token = await getToken();
      const nextState = !isWishPackEnabled;
      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target: 'toggle_feature', enabled: nextState }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '切換開關失敗');
      setIsWishPackEnabled(nextState);
    } catch (e: any) {
      setError(e?.message || '切換前台開關失敗');
    } finally {
      setTogglingFeature(false);
    }
  };

  const handleSyncAllAvailable = async () => {
    if (!confirm('確定要將「卡片總管」中所有未售出且未被其他池子使用的卡片，一鍵自動分運動與 A/B/C/D 賞匯入許願池嗎？')) {
      return;
    }
    setSyncingAll(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ target: 'sync_all_available' }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '一鍵同步失敗');
      const b = json.breakdown || { A: 0, B: 0, C: 0, D: 0 };
      showSuccess(
        json.importedCount > 0
          ? `已一鍵同步 ${json.importedCount} 張卡片（A賞 ${b.A}、B賞 ${b.B}、C賞 ${b.C}、D賞 ${b.D}）`
          : '目前卡片總管沒有新的未分配卡片可匯入'
      );
      await loadData();
    } catch (e: any) {
      setError(e?.message || '一鍵同步失敗');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleImportAllCards = async () => {
    if (selectedImportIds.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          target: 'import_from_all_cards',
          dest: importDest,
          rewardTier: importRewardTier,
          cardIds: selectedImportIds,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '匯入失敗');
      setShowImportModal(false);
      setSelectedImportIds([]);
      const b = json.breakdown;
      const summary =
        b && importDest === 'auto'
          ? `已自動分類匯入 ${json.importedCount} 張（A賞 ${b.A}、B賞 ${b.B}、C賞 ${b.C}、D賞 ${b.D}）`
          : `已成功匯入 ${json.importedCount || selectedImportIds.length} 張卡片至許願池`;
      showSuccess(summary);
      await loadData();
    } catch (e: any) {
      setError(e?.message || '從卡片總管匯入失敗');
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async (target: 'catalog' | 'shared', id: string, title: string) => {
    if (!confirm(`確定要刪除「${title}」嗎？`)) return;
    try {
      const token = await getToken();
      const res = await fetch(`/api/admin/wish-pack?target=${target}&id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '刪除失敗');
      await loadData();
    } catch (e: any) {
      setError(e?.message || '刪除失敗');
    }
  };

  const handleUnlockRtp = async () => {
    if (!rtpPasswordInput.trim()) {
      setError('請輸入 RTP 安全密碼');
      return;
    }
    setVerifyingRtpPwd(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ target: 'verify_rtp_password', password: rtpPasswordInput.trim() }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '密碼驗證失敗');
      setVerifiedRtpPassword(rtpPasswordInput.trim());
      setRtpPasswordInput('');
      setRtpDraft(rtpConfig);
      setRtpUnlocked(true);
      setShowRtpUnlockModal(false);
      showSuccess('RTP 設定面板已解鎖');
    } catch (e: any) {
      setError(e?.message || '密碼錯誤');
    } finally {
      setVerifyingRtpPwd(false);
    }
  };

  const handleConfirmSaveRtp = async () => {
    setSavingRtp(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/wish-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          target: 'update_rtp',
          password: verifiedRtpPassword,
          rtp: rtpDraft,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '儲存 RTP 設定失敗');
      if (json.rtpConfig) {
        setRtpConfig(json.rtpConfig);
        setRtpDraft(json.rtpConfig);
      }
      setShowRtpConfirmModal(false);
      setRtpUnlocked(false);
      setVerifiedRtpPassword('');
      showSuccess('RTP 設定已更新並自動重新上鎖！');
    } catch (e: any) {
      setError(e?.message || '儲存 RTP 設定失敗');
    } finally {
      setSavingRtp(false);
    }
  };

  const sportFilteredShared =
    sharedSportFilter === 'all'
      ? sharedPools
      : sharedPools.filter((s) => (s.sport || 'basketball') === sharedSportFilter);

  const filteredShared =
    sharedRewardFilter === 'ALL'
      ? sportFilteredShared
      : sportFilteredShared.filter((s) => s.rewardTier === sharedRewardFilter);

  return (
    <div className="space-y-6 text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5">
        <div className="flex items-center gap-3">
          <div className="h-8 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-300" />
              許願自組卡包管理（Wish Pack v2）
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              A 賞總值上限 NT$150,000・初／中／高級三難度戰場・<span className="text-emerald-300 font-semibold">新卡上傳自動依運動與金額分類進池</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleToggleFeature}
            disabled={togglingFeature}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              isWishPackEnabled
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-rose-400/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
            }`}
          >
            {isWishPackEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {isWishPackEnabled ? '前台顯示中' : '前台已隱藏'}
          </button>
          <button
            onClick={handleToggleRandomFiller}
            disabled={togglingFiller}
            title="關閉後 D 賞將 100% 只出實體卡片，並自動依實體 D 賞平均價值動態墊高最低單抽金額"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              enableRandomFillerCards
                ? 'border-amber-300/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                : 'border-cyan-300/45 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25'
            }`}
          >
            {enableRandomFillerCards ? '隨機小卡(10/40鑽)：開啟' : '全實體 D 賞（已關隨機小卡）'}
          </button>
          <button
            onClick={handleSyncAllAvailable}
            disabled={syncingAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.1] disabled:opacity-50 cursor-pointer"
            title="新卡上傳已自動分類進池；此按鈕僅供補同步舊卡或特殊漏網卡片"
          >
            {syncingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {syncingAll ? '同步中...' : '補漏同步舊卡'}
          </button>
        </div>
      </div>

      {/* 即時池況總覽 KPI 列（不切分頁也能一眼掌握全池健康度） */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-slate-400">A 賞在架卡片</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-[#FDE68A] tabular-nums">
              {catalog.filter((c) => c.isActive && c.stock >= 1).length}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">/ 共 {catalog.length} 張</span>
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-slate-400">B / C / D 共用池在架</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-black text-cyan-300 tabular-nums">
              {sharedPools.filter((s) => s.isActive && (s.stock === -1 || s.stock >= 1)).length}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">/ 共 {sharedPools.length} 張</span>
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-4">
          <div className="text-[11px] text-slate-400">實測毛利率（近 100 筆）</div>
          <div className="mt-1 text-xl font-black text-emerald-400 tabular-nums">
            {stats ? `${stats.realizedMarginPct.toFixed(1)}%` : '--'}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.05] p-4 flex flex-col justify-between">
          <div className="text-[11px] text-emerald-300 font-semibold">🔗 卡片總管即時連動</div>
          <a
            href="/admin/cards"
            className="mt-1 text-xs font-bold text-white hover:text-[#FDE68A] underline underline-offset-2"
          >
            前往卡片總管改名／改價 →
          </a>
        </div>
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl bg-[#0a0f1c] p-1.5 border border-white/[0.1] w-fit shadow-lg">
        {[
          { id: 'catalog', label: `A 賞卡庫 (${catalog.length})`, icon: Sparkles },
          { id: 'shared', label: `B/C/D 分檔共用池 (${sharedPools.length})`, icon: Layers },
          { id: 'stats', label: '營運數據與能量負債', icon: BarChart3 },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: A 賞卡庫（運動分類 + 均價統計 + 分頁） */}
      {tab === 'catalog' && (() => {
        const filteredCatalog =
          catalogSportFilter === 'all'
            ? catalog
            : catalog.filter((c) => (c.sport || 'basketball') === catalogSportFilter);
        const activeCatalog = filteredCatalog.filter((c) => c.isActive && c.stock > 0);
        const totalCatalogVal = activeCatalog.reduce((acc, c) => acc + c.value, 0);
        const avgCatalogVal = activeCatalog.length > 0 ? Math.round(totalCatalogVal / activeCatalog.length) : 0;

        const CATALOG_PAGE_SIZE = 30;
        const catalogTotalPages = Math.max(1, Math.ceil(filteredCatalog.length / CATALOG_PAGE_SIZE));
        const safeCatalogPage = Math.min(catalogPage, catalogTotalPages);
        const pagedCatalog = filteredCatalog.slice(
          (safeCatalogPage - 1) * CATALOG_PAGE_SIZE,
          safeCatalogPage * CATALOG_PAGE_SIZE
        );

        return (
        <div className="space-y-4">
          {/* 高對比運動分類控制艙 + A 賞統計 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'basketball', 'baseball', 'soccer', 'pokemon', 'other'] as const).map((sp) => {
                const cnt =
                  sp === 'all'
                    ? catalog.length
                    : catalog.filter((c) => (c.sport || 'basketball') === sp).length;
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => { setCatalogSportFilter(sp); setCatalogPage(1); }}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer tabular-nums ${
                      catalogSportFilter === sp
                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200'
                        : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {sp === 'all' ? '全部運動' : SPORT_LABELS[sp]} ({cnt})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
              <div className="text-slate-400">
                上架中 <span className="font-bold text-emerald-300">{activeCatalog.length}</span> 張
              </div>
              <div className="text-slate-400">
                A 賞均價 <span className="font-bold text-amber-200">NT${avgCatalogVal.toLocaleString()}</span>
              </div>
              <div className="text-slate-400">
                總估值 <span className="font-bold text-white">NT${totalCatalogVal.toLocaleString()}</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] bg-white/[0.02] text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3">卡片</th>
                    <th className="px-4 py-3">分類</th>
                    <th className="px-4 py-3 text-right">估值（NT$）</th>
                    <th className="px-4 py-3 text-right">庫存</th>
                    <th className="px-4 py-3 text-center">狀態</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {pagedCatalog.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        此運動分類尚無 A 賞卡片（卡片總管上傳估值 ≥ NT$8,000 的卡片將自動歸類至此）。
                      </td>
                    </tr>
                  ) : (
                    pagedCatalog.map((c) => (
                      <tr key={c.id} className="hover:bg-white/[0.03]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {resolveCardImage(c.imageUrl, c.sourceCardId) ? (
                              <img
                                src={resolveCardImage(c.imageUrl, c.sourceCardId)}
                                alt={c.title}
                                loading="lazy"
                                className="h-12 w-9 rounded object-cover border border-white/10"
                              />
                            ) : (
                              <div className="h-12 w-9 rounded bg-white/5 border border-white/10" />
                            )}
                            <div className="font-medium text-white">{c.title}</div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                          {SPORT_LABELS[c.sport] || c.sport}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-amber-200 tabular-nums whitespace-nowrap">
                          NT${c.value.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span className={c.stock < 1 ? 'text-rose-400 font-bold' : 'text-slate-200'}>
                            {c.stock}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {c.isActive && c.stock >= 1 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" /> 上架中
                            </span>
                          ) : (
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-slate-400">
                              {c.stock < 1 ? '無庫存' : '已下架'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openCatalogModal(c)}
                              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:text-amber-200"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete('catalog', c.id, c.title)}
                              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {catalogTotalPages > 1 && (
              <div className="flex items-center justify-between border-t border-white/[0.08] px-4 py-3 text-xs text-slate-300 tabular-nums">
                <span>
                  共 {filteredCatalog.length} 張・第 {safeCatalogPage} / {catalogTotalPages} 頁
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeCatalogPage <= 1}
                    onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-slate-200 hover:bg-white/[0.1] disabled:opacity-40 cursor-pointer"
                  >
                    上一頁
                  </button>
                  <button
                    type="button"
                    disabled={safeCatalogPage >= catalogTotalPages}
                    onClick={() => setCatalogPage((p) => Math.min(catalogTotalPages, p + 1))}
                    className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-slate-200 hover:bg-white/[0.1] disabled:opacity-40 cursor-pointer"
                  >
                    下一頁
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Tab 2: 統一 B/C/D 共用池（運動分類 + 獨立 B/C/D 賞篩選 + B/C/D 均價統計 + 分頁） */}
      {tab === 'shared' && (() => {
        const activeB = sportFilteredShared.filter((s) => s.isActive && s.rewardTier === 'B' && s.value > 0 && (s.stock === -1 || s.stock > 0));
        const activeC = sportFilteredShared.filter((s) => s.isActive && s.rewardTier === 'C' && s.value > 0 && (s.stock === -1 || s.stock > 0));
        const activeD = sportFilteredShared.filter((s) => s.isActive && s.rewardTier === 'D' && s.value > 0 && (s.stock === -1 || s.stock > 0));
        const avgB = activeB.length > 0 ? Math.round(activeB.reduce((a, b) => a + b.value, 0) / activeB.length) : 0;
        const avgC = activeC.length > 0 ? Math.round(activeC.reduce((a, b) => a + b.value, 0) / activeC.length) : 0;
        const avgD = activeD.length > 0 ? Math.round(activeD.reduce((a, b) => a + b.value, 0) / activeD.length) : 0;
        const effB = avgB || 5000;
        const effC = avgC || 1500;
        const bProbMin = Math.min(25, (0.12 * 99 * 100) / effB);
        const bProbMax = Math.min(25, (0.12 * 30000 * 100) / effB);
        const cProbMin = Math.min(35, (0.10 * 99 * 100) / effC);
        const cProbMax = Math.min(35, (0.10 * 30000 * 100) / effC);
        const bHealthy = avgB >= 3500 && avgB <= 6000;
        const cHealthy = avgC >= 1000 && avgC <= 2500;

        const SHARED_PAGE_SIZE = 30;
        const sharedTotalPages = Math.max(1, Math.ceil(filteredShared.length / SHARED_PAGE_SIZE));
        const safeSharedPage = Math.min(sharedPage, sharedTotalPages);
        const pagedShared = filteredShared.slice(
          (safeSharedPage - 1) * SHARED_PAGE_SIZE,
          safeSharedPage * SHARED_PAGE_SIZE
        );

        // 檢查所有「已有上架 A 賞」的運動，是否有 B 賞 < 3 張 或 C 賞 < 5 張
        const activeASports = Array.from(
          new Set(catalog.filter((c) => c.isActive && c.stock > 0).map((c) => c.sport))
        );
        const lowCountWarnings = activeASports
          .map((sp) => {
            const bCnt = sharedPools.filter((s) => s.isActive && (s.sport || 'basketball') === sp && s.rewardTier === 'B' && (s.stock === -1 || s.stock > 0)).length;
            const cCnt = sharedPools.filter((s) => s.isActive && (s.sport || 'basketball') === sp && s.rewardTier === 'C' && (s.stock === -1 || s.stock > 0)).length;
            return { sport: sp, bCnt, cCnt, lowB: bCnt < 3, lowC: cCnt < 5 };
          })
          .filter((w) => w.lowB || w.lowC);

        return (
        <div className="space-y-4">
          {/* 高對比篩選控制艙：運動分類 × 獨立 B / C / D 賞別 */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'basketball', 'baseball', 'soccer', 'pokemon', 'other'] as const).map((sp) => {
                const cnt =
                  sp === 'all'
                    ? sharedPools.length
                    : sharedPools.filter((s) => (s.sport || 'basketball') === sp).length;
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => { setSharedSportFilter(sp); setSharedPage(1); }}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer tabular-nums ${
                      sharedSportFilter === sp
                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200'
                        : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {sp === 'all' ? '全部運動' : SPORT_LABELS[sp]} ({cnt})
                  </button>
                );
              })}
            </div>

            {/* 獨立 B / C / D 賞切換 */}
            <div className="inline-flex rounded-xl bg-black/50 p-1 border border-white/10">
              {(['ALL', 'B', 'C', 'D'] as const).map((rw) => {
                const rwCnt =
                  rw === 'ALL'
                    ? sportFilteredShared.length
                    : sportFilteredShared.filter((s) => s.rewardTier === rw).length;
                return (
                  <button
                    key={rw}
                    type="button"
                    onClick={() => { setSharedRewardFilter(rw); setSharedPage(1); }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer tabular-nums ${
                      sharedRewardFilter === rw
                        ? 'bg-amber-400 text-[#120d02]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {rw === 'ALL' ? '全部賞別' : `${rw} 賞`} ({rwCnt})
                  </button>
                );
              })}
            </div>
          </div>

          {/* B / C 賞低於建議張數提醒器（B < 3 張、C < 5 張） */}
          {lowCountWarnings.length > 0 && (
            <div className="rounded-2xl border border-rose-400/40 bg-[#1a0b12] px-4 py-3 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-200">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>B / C 賞備貨張數不足提醒（建議每種已開 A 賞的運動：B 賞 ≥ 3 張、C 賞 ≥ 5 張）</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-0.5">
                {lowCountWarnings.map((w) => (
                  <span
                    key={w.sport}
                    className="rounded-lg border border-rose-400/30 bg-black/45 px-2.5 py-1 text-[11px] text-rose-200 tabular-nums"
                  >
                    <strong>{SPORT_LABELS[w.sport]}</strong>：
                    {w.lowB && <span className="text-amber-300"> B 賞僅 {w.bCnt}/3 張</span>}
                    {w.lowB && w.lowC && '、'}
                    {w.lowC && <span className="text-cyan-300"> C 賞僅 {w.cCnt}/5 張</span>}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* B / C / D 賞均價統計紀錄器（三欄，隨運動分類即時統計） */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-amber-300/30 bg-[#0a0f1c] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-200">B 賞均價（{activeB.length} 張）</div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  avgB === 0
                    ? 'bg-slate-700/60 text-slate-300'
                    : bHealthy
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                }`}>
                  {avgB === 0 ? '預設 NT$5,000' : bHealthy ? '健康區間' : avgB < 3500 ? '偏低' : '偏高'}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <div className="text-xl font-black text-[#FDE68A]">
                  NT${(avgB || 5000).toLocaleString()}
                </div>
                <div className="text-[10.5px] text-slate-400">建議 3,500~6,000</div>
              </div>
              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06] tabular-nums">
                <span>99 鑽：<strong className="text-slate-200">{bProbMin.toFixed(2)}%</strong></span>
                <span>3萬鑽：<strong className="text-amber-200">{bProbMax.toFixed(1)}%</strong></span>
              </div>
            </div>

            <div className="rounded-2xl border border-cyan-300/25 bg-[#0a0f1c] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-cyan-200">C 賞均價（{activeC.length} 張）</div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  avgC === 0
                    ? 'bg-slate-700/60 text-slate-300'
                    : cHealthy
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                }`}>
                  {avgC === 0 ? '預設 NT$1,500' : cHealthy ? '健康區間' : avgC < 1000 ? '偏低' : '偏高'}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <div className="text-xl font-black text-cyan-300">
                  NT${(avgC || 1500).toLocaleString()}
                </div>
                <div className="text-[10.5px] text-slate-400">建議 1,000~2,500</div>
              </div>
              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06] tabular-nums">
                <span>99 鑽：<strong className="text-slate-200">{cProbMin.toFixed(2)}%</strong></span>
                <span>3萬鑽：<strong className="text-cyan-300">{cProbMax.toFixed(1)}%</strong></span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/15 bg-[#0a0f1c] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-200">D 賞均價（{activeD.length} 張）</div>
                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-white/10 text-slate-300">
                  反比動態權重
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <div className="text-xl font-black text-white">
                  NT${avgD.toLocaleString()}
                </div>
                <div className="text-[10.5px] text-slate-400">建議 ≤ 599</div>
              </div>
              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06]">
                <span>低價抽：10/40 鑽普特卡為主</span>
                <span className="text-emerald-400 font-bold">毛利鎖定</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-white/[0.02] text-xs text-slate-400">
                <tr>
                  <th className="px-4 py-3">層級</th>
                  <th className="px-4 py-3">獎項名稱</th>
                  <th className="px-4 py-3 text-right">估值</th>
                  <th className="px-4 py-3 text-right">庫存（-1=無限）</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredShared.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      此檔次尚未設定共用池獎項（未設定時系統將自動使用內建保底獎項）。
                    </td>
                  </tr>
                ) : (
                  pagedShared.map((item) => {
                    const lowStock = item.stock >= 0 && item.stock < 5;
                    return (
                      <tr key={item.id} className="hover:bg-white/[0.03]">
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              item.rewardTier === 'B'
                                ? 'bg-amber-400/20 text-amber-200'
                                : item.rewardTier === 'C'
                                  ? 'bg-cyan-400/15 text-cyan-300'
                                  : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {item.rewardTier} 賞
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-white">{item.title}</td>
                        <td className="px-4 py-3 text-right text-amber-200 tabular-nums">
                          NT${item.value.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {item.stock === -1 ? (
                            <span className="text-emerald-400 text-xs">無限供應</span>
                          ) : (
                            <span className={lowStock ? 'text-rose-400 font-bold' : 'text-slate-200'}>
                              {item.stock} {lowStock ? '(低庫存)' : ''}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openSharedModal(item)}
                              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:text-amber-200"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete('shared', item.id, item.title)}
                              className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {sharedTotalPages > 1 && (
              <div className="border-t border-white/[0.08] px-4 py-3 flex items-center justify-between text-xs text-slate-300 tabular-nums">
                <span>顯示第 {(safeSharedPage - 1) * SHARED_PAGE_SIZE + 1} ～ {Math.min(safeSharedPage * SHARED_PAGE_SIZE, filteredShared.length)} 筆，共 {filteredShared.length} 筆</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeSharedPage <= 1}
                    onClick={() => setSharedPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
                  >
                    上一頁
                  </button>
                  <span>第 {safeSharedPage} / {sharedTotalPages} 頁</span>
                  <button
                    type="button"
                    disabled={safeSharedPage >= sharedTotalPages}
                    onClick={() => setSharedPage((p) => Math.min(sharedTotalPages, p + 1))}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
                  >
                    下一頁
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Tab 3: 營運數據、能量負債與 RTP 安全控制面板 */}
      {tab === 'stats' && stats && (
        <div className="space-y-6">
          {/* RTP 密碼保護設定面板 */}
          {(() => {
            const currentTotal =
              (rtpConfig.lambdaA + rtpConfig.lambdaB + rtpConfig.lambdaC + rtpConfig.lambdaD + rtpConfig.energyRate) * 100;
            const draftTotal =
              (rtpDraft.lambdaA + rtpDraft.lambdaB + rtpDraft.lambdaC + rtpDraft.lambdaD + rtpDraft.energyRate) * 100;
            const draftMargin = 100 - draftTotal;
            return (
              <div className="rounded-2xl border border-amber-300/35 bg-[#0a0f1c] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                      rtpUnlocked
                        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-300/40 bg-amber-400/10 text-amber-300'
                    }`}>
                      {rtpUnlocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        許願池 RTP 返獎率控制面板
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rtpUnlocked
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}>
                          {rtpUnlocked ? '已解鎖（修改後自動上鎖）' : '密碼鎖定中'}
                        </span>
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        後端伺服器雙重密碼驗證，修改即時同步至全站公開機率與抽卡引擎
                      </p>
                    </div>
                  </div>

                  {!rtpUnlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setRtpPasswordInput('');
                        setShowRtpUnlockModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-bold text-[#120d02]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      輸入密碼解鎖修改
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRtpDraft(rtpConfig);
                          setRtpUnlocked(false);
                          setVerifiedRtpPassword('');
                        }}
                        className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.08]"
                      >
                        取消並上鎖
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRtpConfirmModal(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-bold text-[#120d02]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        儲存並再次確認
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  {(
                    [
                      { key: 'lambdaA' as const, label: 'A 賞直中 (%)', max: 50 },
                      { key: 'lambdaB' as const, label: 'B 賞預算 (%)', max: 40 },
                      { key: 'lambdaC' as const, label: 'C 賞預算 (%)', max: 40 },
                      { key: 'lambdaD' as const, label: 'D 賞預算 (%)', max: 30 },
                      { key: 'energyRate' as const, label: '許願能量 (%)', max: 50 },
                    ] as const
                  ).map((field) => (
                    <div key={field.key} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                      <label className="block text-[11px] text-slate-400 mb-1.5">{field.label}</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max={field.max}
                        disabled={!rtpUnlocked}
                        value={Math.round((rtpUnlocked ? rtpDraft[field.key] : rtpConfig[field.key]) * 10000) / 100}
                        onChange={(e) => {
                          const pct = Math.max(0, Math.min(field.max, Number(e.target.value) || 0));
                          setRtpDraft((prev) => ({ ...prev, [field.key]: Math.round(pct * 100) / 10000 }));
                        }}
                        className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-sm font-bold text-amber-200 tabular-nums outline-none disabled:opacity-60 focus:border-amber-300/60"
                      />
                    </div>
                  ))}

                  <div className="rounded-xl border border-amber-300/35 bg-amber-400/[0.08] p-3 flex flex-col justify-between">
                    <div className="text-[11px] text-amber-200/80">總 RTP / 毛利</div>
                    <div className="tabular-nums">
                      <div className="text-base font-black text-[#FDE68A]">
                        {(rtpUnlocked ? draftTotal : currentTotal).toFixed(1)}%
                      </div>
                      <div className={`text-[11px] font-bold ${draftMargin < 20 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        毛利 {(rtpUnlocked ? draftMargin : 100 - currentTotal).toFixed(1)}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5">
              <div className="text-xs text-slate-400">累計總抽數（近 300 筆）</div>
              <div className="mt-2 text-2xl font-bold text-white tabular-nums">
                {stats.totalDraws.toLocaleString()} 抽
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5">
              <div className="text-xs text-slate-400">累計抽卡營收</div>
              <div className="mt-2 text-2xl font-bold text-amber-200 tabular-nums">
                NT${stats.totalRevenue.toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] p-5">
              <div className="text-xs text-slate-400">實測毛利率（不含未兌換能量）</div>
              <div className="mt-2 text-2xl font-bold text-emerald-400 tabular-nums">
                {stats.realizedMarginPct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded-2xl border border-amber-300/45 bg-[#0a0f1c] p-5 shadow-[inset_0_0_24px_rgba(251,191,36,0.08)]">
              <div className="text-xs text-amber-200/90 font-semibold">全站未兌換許願能量（遞延負債）</div>
              <div className="mt-2 text-2xl font-bold text-[#FDE68A] tabular-nums">
                NT${stats.activeEnergyLiability.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-300">
                持有會員數：{stats.activeEnergyHolders} 人
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c] overflow-hidden">
            <div className="border-b border-white/[0.08] px-4 py-3 text-sm font-semibold text-white">
              近期抽卡紀錄
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/[0.02] text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">會員 UID</th>
                    <th className="px-4 py-2.5 text-right">單抽價</th>
                    <th className="px-4 py-2.5 text-right">抽數</th>
                    <th className="px-4 py-2.5 text-right">消費總額</th>
                    <th className="px-4 py-2.5 text-right">中 A 賞</th>
                    <th className="px-4 py-2.5 text-right">累積能量</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {recentDraws.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        尚無許願卡包抽卡紀錄
                      </td>
                    </tr>
                  ) : (
                    recentDraws.map((row) => (
                      <tr key={row.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-2.5 font-mono text-slate-300">{row.uid.slice(0, 12)}...</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{row.singlePrice.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{row.drawCount}</td>
                        <td className="px-4 py-2.5 text-right text-amber-200 tabular-nums">
                          {row.totalCost.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {row.aHits > 0 ? (
                            <span className="text-emerald-400 font-bold">{row.aHits}</span>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right text-cyan-300 tabular-nums">
                          +{row.totalEnergyGained.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 從卡片總管調用彈窗（支援 A 賞 & B/C/D 賞、自動排除已調用卡片、分類+價格篩選、分頁） */}
      {showImportModal && (() => {
        const PAGE_SIZE = 12;
        const matchCategory = (cat: string) => {
          if (importCategoryFilter === 'ALL') return true;
          const s = cat.toLowerCase();
          if (importCategoryFilter === 'basketball') return s.includes('籃') || s.includes('basket') || s.includes('nba');
          if (importCategoryFilter === 'baseball') return s.includes('棒') || s.includes('base') || s.includes('mlb');
          if (importCategoryFilter === 'soccer') return s.includes('足') || s.includes('soc') || s.includes('foot');
          if (importCategoryFilter === 'pokemon') return s.includes('寶') || s.includes('poke') || s.includes('ptcg');
          return !s.includes('籃') && !s.includes('basket') && !s.includes('nba') && !s.includes('棒') && !s.includes('base') && !s.includes('mlb') && !s.includes('足') && !s.includes('soc') && !s.includes('foot') && !s.includes('寶') && !s.includes('poke') && !s.includes('ptcg');
        };
        const matchPrice = (v: number) => {
          if (importPriceFilter === 'ALL') return true;
          if (importPriceFilter === 'UNDER_1K') return v < 1000;
          if (importPriceFilter === '1K_5K') return v >= 1000 && v < 5000;
          if (importPriceFilter === '5K_20K') return v >= 5000 && v < 20000;
          return v >= 20000;
        };
        const filteredCandidates = availableAllCards.filter((c) => {
          const q = importSearch.trim().toLowerCase();
          const matchQ = !q || c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
          return matchQ && matchCategory(c.category) && matchPrice(c.value);
        });
        const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / PAGE_SIZE));
        const safePage = Math.min(importPage, totalPages);
        const pageCards = filteredCandidates.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl border border-amber-300/40 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-white/[0.08] p-4 sm:p-5">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  從卡片總管一鍵自動分類調用（A / B / C / D 賞）
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  自動分級：A 賞 ≥ NT$8,000 ｜ B 賞 NT$3,000~7,999 ｜ C 賞 NT$600~2,999 ｜ D 賞 ≤ NT$599（可用 {filteredCandidates.length} 張・已勾選 {selectedImportIds.length} 張）
                </p>
              </div>
              <button onClick={() => setShowImportModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 搜尋 + 分類 + 價格區間 + BCD 賞別選擇 */}
            <div className="border-b border-white/[0.08] px-4 sm:px-5 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={importSearch}
                    onChange={(e) => { setImportSearch(e.target.value); setImportPage(1); }}
                    placeholder="搜尋卡片名稱或分類..."
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                  />
                </div>
                <select
                  value={importCategoryFilter}
                  onChange={(e) => { setImportCategoryFilter(e.target.value); setImportPage(1); }}
                  className="rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="ALL">全部分類</option>
                  <option value="basketball">籃球</option>
                  <option value="baseball">棒球</option>
                  <option value="soccer">足球</option>
                  <option value="pokemon">寶可夢</option>
                  <option value="other">其他</option>
                </select>
                <select
                  value={importPriceFilter}
                  onChange={(e) => { setImportPriceFilter(e.target.value as any); setImportPage(1); }}
                  className="rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="ALL">全部價位</option>
                  <option value="UNDER_1K">NT$1,000 以下</option>
                  <option value="1K_5K">NT$1,000 ~ 5,000</option>
                  <option value="5K_20K">NT$5,000 ~ 20,000</option>
                  <option value="OVER_20K">NT$20,000 以上</option>
                </select>
                {importDest === 'shared' && (
                  <select
                    value={importRewardTier}
                    onChange={(e) => setImportRewardTier(e.target.value as 'B' | 'C' | 'D')}
                    className="rounded-xl border border-amber-300/40 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200 outline-none"
                  >
                    <option value="B" className="bg-[#0d1424]">匯入為 B 賞</option>
                    <option value="C" className="bg-[#0d1424]">匯入為 C 賞</option>
                    <option value="D" className="bg-[#0d1424]">匯入為 D 賞</option>
                  </select>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {pageCards.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  沒有符合條件的可用卡片
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {pageCards.map((c) => {
                    const checked = selectedImportIds.includes(c.id);
                    const autoTier = c.value >= 8000 ? 'A' : c.value >= 3000 ? 'B' : c.value >= 600 ? 'C' : 'D';
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setSelectedImportIds((prev) =>
                            prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                          )
                        }
                        className={`relative flex flex-col rounded-xl border p-2.5 text-left transition ${
                          checked
                            ? 'border-amber-300/70 bg-amber-400/15'
                            : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
                        }`}
                      >
                        <span
                          className={`absolute left-2 top-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-black ${
                            autoTier === 'A'
                              ? 'bg-gradient-to-r from-amber-300 to-rose-400 text-[#120d02]'
                              : autoTier === 'B'
                              ? 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                              : autoTier === 'C'
                              ? 'bg-cyan-400/25 border border-cyan-300/40 text-cyan-200'
                              : 'bg-slate-800/90 border border-white/15 text-slate-300'
                          }`}
                        >
                          自動 {autoTier} 賞
                        </span>
                        <div className="aspect-[3/4] w-full rounded-lg bg-black/40 overflow-hidden mb-2 flex items-center justify-center">
                          {resolveCardImage(c.imageUrl, c.id) ? (
                            <img src={resolveCardImage(c.imageUrl, c.id)} alt={c.title} className="h-full w-full object-contain" loading="lazy" />
                          ) : (
                            <Sparkles className="h-6 w-6 text-amber-300/30" />
                          )}
                        </div>
                        <div className="line-clamp-2 text-xs font-medium text-white">{c.title}</div>
                        <div className="mt-1.5 flex items-center justify-between text-xs tabular-nums">
                          <span className="font-bold text-amber-200">NT${c.value.toLocaleString()}</span>
                          <span className="text-[10px] text-slate-500 truncate max-w-[60px]">{c.category}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.08] p-4 flex flex-col gap-2">
              {error && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* 分頁控制 */}
                <div className="flex items-center gap-2 text-xs text-slate-300 tabular-nums">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setImportPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 hover:bg-white/[0.08] disabled:opacity-40"
                  >
                    上一頁
                  </button>
                  <span>第 {safePage} / {totalPages} 頁</span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setImportPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 hover:bg-white/[0.08] disabled:opacity-40"
                  >
                    下一頁
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowImportModal(false)}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-slate-300"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleImportAllCards}
                    disabled={importing || selectedImportIds.length === 0}
                    className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-bold text-[#120d02] disabled:opacity-50"
                  >
                    {importing
                      ? '匯入中...'
                      : `確認自動分類匯入 (${selectedImportIds.length} 張)`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* RTP 解鎖密碼彈窗 */}
      {showRtpUnlockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-amber-300/40 bg-[#0a0f1c] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-300" />
                驗證 RTP 安全密碼
              </h3>
              <button onClick={() => setShowRtpUnlockModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-slate-400">請輸入 8 位數安全密碼以解鎖 RTP 設定</label>
              <input
                type="password"
                autoFocus
                value={rtpPasswordInput}
                onChange={(e) => setRtpPasswordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleUnlockRtp();
                }}
                placeholder="輸入安全密碼..."
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white tracking-widest outline-none focus:border-amber-300/60"
              />
              {error && (
                <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRtpUnlockModal(false)}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-slate-300"
              >
                取消
              </button>
              <button
                type="button"
                disabled={verifyingRtpPwd}
                onClick={handleUnlockRtp}
                className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-bold text-[#120d02] disabled:opacity-50"
              >
                {verifyingRtpPwd ? '驗證中...' : '確認解鎖'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RTP 二次確認彈窗 */}
      {showRtpConfirmModal && (() => {
        const prevTotal = (rtpConfig.lambdaA + rtpConfig.lambdaB + rtpConfig.lambdaC + rtpConfig.lambdaD + rtpConfig.energyRate) * 100;
        const nextTotal = (rtpDraft.lambdaA + rtpDraft.lambdaB + rtpDraft.lambdaC + rtpDraft.lambdaD + rtpDraft.energyRate) * 100;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-rose-400/45 bg-[#0a0f1c] p-5 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 text-amber-200 font-bold text-sm border-b border-white/[0.08] pb-3">
                <AlertTriangle className="h-4 w-4 text-amber-300" />
                再次確認：即將變更全站許願池 RTP
              </div>
              <div className="space-y-2 text-xs text-slate-300 tabular-nums">
                <div className="flex justify-between rounded-lg bg-white/[0.03] px-3 py-2">
                  <span>A 賞 / B 賞 / C 賞 / D 賞 / 能量</span>
                  <span className="font-bold text-amber-200">
                    {(rtpDraft.lambdaA * 100).toFixed(1)}% / {(rtpDraft.lambdaB * 100).toFixed(1)}% / {(rtpDraft.lambdaC * 100).toFixed(1)}% / {(rtpDraft.lambdaD * 100).toFixed(1)}% / {(rtpDraft.energyRate * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-amber-400/10 border border-amber-300/30 px-3 py-2.5">
                  <span className="font-bold text-white">總 RTP 變更</span>
                  <span className="font-black text-[#FDE68A]">
                    {prevTotal.toFixed(1)}% → {nextTotal.toFixed(1)}%（毛利 {(100 - nextTotal).toFixed(1)}%）
                  </span>
                </div>
                <p className="text-[11px] text-rose-300">
                  ※ 確認後將立即寫入伺服器並同步生效，面板會自動重新上鎖。
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRtpConfirmModal(false)}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-slate-300"
                >
                  返回檢查
                </button>
                <button
                  type="button"
                  disabled={savingRtp}
                  onClick={handleConfirmSaveRtp}
                  className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-bold text-[#120d02] disabled:opacity-50"
                >
                  {savingRtp ? '寫入中...' : '確認修改並上鎖'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 新增 / 編輯彈窗 */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-amber-300/35 bg-[#0a0f1c] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h2 className="text-base font-bold text-white">
                {editId ? '編輯' : '新增'}
                {modalMode === 'catalog' ? ' A 賞卡片' : ' B/C/D 共用池獎項'}
              </h2>
              <button onClick={() => setModalMode(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-400 mb-1">名稱</label>
                <input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="例：2009 Panini Prestige Kobe Auto PSA 8"
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-white outline-none focus:border-amber-300/60"
                />
              </div>

              {modalMode === 'catalog' ? (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">分類</label>
                  <select
                    value={formSport}
                    onChange={(e) => setFormSport(e.target.value as WishSportCategory)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-white outline-none"
                  >
                    <option value="basketball">籃球</option>
                    <option value="baseball">棒球</option>
                    <option value="soccer">足球</option>
                    <option value="pokemon">寶可夢</option>
                    <option value="other">其他</option>
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">運動分類</label>
                    <select
                      value={formSport}
                      onChange={(e) => setFormSport(e.target.value as WishSportCategory)}
                      className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-white outline-none"
                    >
                      <option value="basketball">籃球</option>
                      <option value="baseball">棒球</option>
                      <option value="soccer">足球</option>
                      <option value="pokemon">寶可夢</option>
                      <option value="other">其他</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">獎項層級（依卡片價位分級）</label>
                    <select
                      value={formRewardTier}
                      onChange={(e) => setFormRewardTier(e.target.value as 'B' | 'C' | 'D')}
                      className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-white outline-none"
                    >
                      <option value="B">B 賞（高價池）</option>
                      <option value="C">C 賞（中價池）</option>
                      <option value="D">D 賞（保底小卡）</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">估值（NT$）</label>
                  <input
                    type="number"
                    value={formValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormValue(val);
                      if (!editId && modalMode === 'catalog') {
                        const num = Number(val);
                        if (Number.isFinite(num) && num > 0) {
                          setFormBuyback(String(computeStandardBuybackDiamonds(num, modalMode === 'catalog' ? 'A' : formRewardTier)));
                        }
                      }
                    }}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-white tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    庫存{modalMode === 'shared' ? ' (-1=無限)' : ''}
                  </label>
                  <input
                    type="number"
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-white tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">買回鑽石</label>
                  <input
                    type="number"
                    value={formBuyback}
                    onChange={(e) => setFormBuyback(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-white tabular-nums outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-400">正面圖片（網址或直接上傳）</label>
                  <label className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20 cursor-pointer">
                    {uploadingImage ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                    <span>{uploadingImage ? '上傳中...' : '上傳圖片'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingImage}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadImage(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2.5">
                  <input
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-white outline-none"
                  />
                  {formImageUrl && (
                    <img
                      src={formImageUrl}
                      alt="預覽"
                      className="h-10 w-8 rounded border border-white/15 bg-black/50 object-contain shrink-0"
                    />
                  )}
                </div>
              </div>

              {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-300 pt-1">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="rounded border-white/20"
                />
                上架啟用
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setModalMode(null)}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-slate-300 hover:bg-white/[0.08]"
              >
                取消
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-bold text-[#120d02] disabled:opacity-50"
              >
                {saving ? '儲存中...' : '確認儲存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
