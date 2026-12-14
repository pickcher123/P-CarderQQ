'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth, useStorage, useUser } from '@/firebase';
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
} from 'lucide-react';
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
  const storage = useStorage();
  const { user, isUserLoading } = useUser();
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
  const [togglingFeature, setTogglingFeature] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importSearch, setImportSearch] = useState('');
  const [selectedImportIds, setSelectedImportIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentDraws, setRecentDraws] = useState<RecentDrawRow[]>([]);
  const [sharedTierFilter, setSharedTierFilter] = useState<WishPriceTier>('mid');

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
    setFormBuyback(String(card?.buybackDiamonds ?? Math.round((card?.value ?? 15000) * 0.7)));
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
    setFormValue(String(item?.value ?? 4000));
    setFormStock(String(item?.stock ?? -1));
    setFormBuyback(String(item?.buybackDiamonds ?? 10));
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
          cardIds: selectedImportIds,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '匯入失敗');
      setShowImportModal(false);
      setSelectedImportIds([]);
      showSuccess(`已成功匯入 ${json.importedCount || selectedImportIds.length} 張卡片至許願池`);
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

  const filteredShared = sharedPools.filter((s) => s.priceTier === sharedTierFilter);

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
              A 賞總值上限 NT$150,000・25% 許願能量（4x 保底・90 天滾動展延）・15% 隨機 A 賞
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleToggleFeature}
            disabled={togglingFeature}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              isWishPackEnabled
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-rose-400/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
            }`}
          >
            {isWishPackEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {isWishPackEnabled ? '前台顯示中' : '前台已隱藏'}
          </button>
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            重新整理
          </button>
          {tab === 'catalog' && (
            <>
              <button
                onClick={() => {
                  setSelectedImportIds([]);
                  setImportSearch('');
                  setShowImportModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-bold text-[#120d02]"
              >
                <Download className="h-4 w-4" />
                從卡片總管調用
              </button>
              <button
                onClick={() => openCatalogModal()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/20"
              >
                <Plus className="h-4 w-4" />
                手動新增
              </button>
            </>
          )}
          {tab === 'shared' && (
            <button
              onClick={() => openSharedModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-4 py-2 text-xs font-bold text-[#120d02]"
            >
              <Plus className="h-4 w-4" />
              新增共用池獎項
            </button>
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
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 rounded-xl bg-black/40 p-1.5 border border-white/[0.08] w-fit">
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
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-amber-400/15 text-amber-200 border border-amber-300/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: A 賞卡庫 */}
      {tab === 'catalog' && (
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
                {catalog.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      尚未建立任何 A 賞卡片，點擊右上角「新增 A 賞卡片」開始上架。
                    </td>
                  </tr>
                ) : (
                  catalog.map((c) => (
                    <tr key={c.id} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {c.imageUrl ? (
                            <img
                              src={c.imageUrl}
                              alt={c.title}
                              className="h-12 w-9 rounded object-cover border border-white/10"
                            />
                          ) : (
                            <div className="h-12 w-9 rounded bg-white/5 border border-white/10" />
                          )}
                          <div className="font-medium text-white">{c.title}</div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">
                        {SPORT_LABELS[c.sport] || c.sport}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-amber-200 tabular-nums">
                        NT${c.value.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span className={c.stock < 1 ? 'text-rose-400 font-bold' : 'text-slate-200'}>
                          {c.stock}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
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
                      <td className="px-4 py-3 text-right">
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
        </div>
      )}

      {/* Tab 2: B/C/D 分檔共用池 */}
      {tab === 'shared' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['light', 'mid', 'high'] as WishPriceTier[]).map((tier) => (
              <button
                key={tier}
                onClick={() => setSharedTierFilter(tier)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
                  sharedTierFilter === tier
                    ? 'border-amber-300/50 bg-amber-400/15 text-amber-200'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-white'
                }`}
              >
                {TIER_LABELS[tier]}
              </button>
            ))}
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
                  filteredShared.map((item) => {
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
          </div>
        </div>
      )}

      {/* Tab 3: 營運數據與能量負債 */}
      {tab === 'stats' && stats && (
        <div className="space-y-6">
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
            <div className="rounded-2xl border border-amber-300/30 bg-amber-400/[0.06] p-5">
              <div className="text-xs text-amber-200/80">全站未兌換許願能量（遞延負債）</div>
              <div className="mt-2 text-2xl font-bold text-amber-200 tabular-nums">
                NT${stats.activeEnergyLiability.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-400">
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

      {/* 從卡片總管調用彈窗 */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-amber-300/40 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-white/[0.08] p-5">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Download className="h-4 w-4 text-amber-300" />
                  從卡片總管（allCards）調用至許願池 A 賞
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  僅顯示未售出且估值 NT$1 ～ NT$150,000 的卡片（已勾選 {selectedImportIds.length} 張）
                </p>
              </div>
              <button onClick={() => setShowImportModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-white/[0.08] px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={importSearch}
                  onChange={(e) => setImportSearch(e.target.value)}
                  placeholder="搜尋卡片名稱或分類..."
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-amber-300/50"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {availableAllCards
                .filter((c) => {
                  const q = importSearch.trim().toLowerCase();
                  if (!q) return true;
                  return c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
                })
                .map((c) => {
                  const checked = selectedImportIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setSelectedImportIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className={`flex flex-col rounded-xl border p-2.5 text-left transition ${
                        checked
                          ? 'border-amber-300/70 bg-amber-400/15'
                          : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="aspect-[3/4] w-full rounded-lg bg-black/40 overflow-hidden mb-2 flex items-center justify-center">
                        {c.imageUrl ? (
                          <img src={c.imageUrl} alt={c.title} className="h-full w-full object-contain" />
                        ) : (
                          <Sparkles className="h-6 w-6 text-amber-300/30" />
                        )}
                      </div>
                      <div className="line-clamp-2 text-xs font-medium text-white">{c.title}</div>
                      <div className="mt-1.5 flex items-center justify-between text-xs tabular-nums">
                        <span className="font-bold text-amber-200">NT${c.value.toLocaleString()}</span>
                        {c.alreadyImported && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            已在池內
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>

            <div className="border-t border-white/[0.08] p-4 flex flex-col gap-2">
              {error && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <div className="flex justify-end gap-2">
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
                  {importing ? '匯入中...' : `確認匯入 (${selectedImportIds.length} 張)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                    <label className="block text-xs text-slate-400 mb-1">對應單抽檔次</label>
                    <select
                      value={formPriceTier}
                      onChange={(e) => setFormPriceTier(e.target.value as WishPriceTier)}
                      className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-white outline-none"
                    >
                      <option value="light">輕量檔 (99~499)</option>
                      <option value="mid">進階檔 (500~2,999)</option>
                      <option value="high">頂級檔 (3,000~10,000)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">獎項層級</label>
                    <select
                      value={formRewardTier}
                      onChange={(e) => setFormRewardTier(e.target.value as 'B' | 'C' | 'D')}
                      className="w-full rounded-xl border border-white/10 bg-[#0d1424] px-3 py-2 text-white outline-none"
                    >
                      <option value="B">B 賞（3~5P）</option>
                      <option value="C">C 賞（1~1.5P）</option>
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
                          setFormBuyback(String(Math.round(num * 0.7)));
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
