'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth, useFirestore, useUser } from '@/firebase';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  Sparkles,
  Zap,
  Check,
  X,
  Search,
  ShieldCheck,
  Gift,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  Loader2,
  Gem,
  Info,
  Lock,
} from 'lucide-react';
import {
  DEFAULT_WISH_PACK_RTP,
  WISH_PACK_CONFIG,
  calculateWishPackByPrice,
  calculateWishPackByProb,
  computeDPhysicalCardProb,
  computeSharedPoolAverages,
  getLegalPriceRange,
  type WishPackRtpConfig,
} from '@/lib/wish-pack-math';
import { WishPackFoilCard } from '@/components/wish-pack/WishPackFoilCard';
import {
  WishPackOpeningModal,
  type WishDrawResponseData,
} from '@/components/wish-pack/WishPackOpeningModal';
import type {
  WishCatalogCard,
  WishDrawOutcomeItem,
  WishPriceTier,
  WishSharedPoolItem,
  WishSportCategory,
  WishUserEnergyState,
} from '@/types/wish-pack';

const SPORT_FILTERS: { id: 'all' | WishSportCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'basketball', label: '籃球' },
  { id: 'baseball', label: '棒球' },
  { id: 'soccer', label: '足球' },
  { id: 'pokemon', label: '寶可夢' },
  { id: 'other', label: '其他' },
];

export default function WishPackPage() {
  const auth = useAuth();
  const firestore = useFirestore();
  const { user } = useUser();

  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<WishCatalogCard[]>([]);
  const [sharedPools, setSharedPools] = useState<WishSharedPoolItem[]>([]);
  const [rtpConfig, setRtpConfig] = useState<WishPackRtpConfig>(DEFAULT_WISH_PACK_RTP);
  const [sharedRewardFilter, setSharedRewardFilter] = useState<'ALL' | 'B' | 'C' | 'D'>('ALL');
  const [userState, setUserState] = useState<WishUserEnergyState | null>(null);
  const [userPoints, setUserPoints] = useState<number | null>(null);
  const [userBonusPoints, setUserBonusPoints] = useState<number | null>(null);

  // 篩選與搜尋
  const [sportFilter, setSportFilter] = useState<'all' | WishSportCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // 自選 A 賞池狀態
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'price' | 'prob'>('price');
  const [singlePrice, setSinglePrice] = useState<number>(1000);
  const [targetProbPct, setTargetProbPct] = useState<number>(1.5);

  // 手機版步驟切換
  const [mobileStep, setMobileStep] = useState<1 | 2>(1);

  // 互動彈窗狀態
  const [drawing, setDrawing] = useState(false);
  const [reservingId, setReservingId] = useState<string | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingInitialCount, setOpeningInitialCount] = useState<1 | 3 | 10>(1);
  const [packPulseKey, setPackPulseKey] = useState(0);
  const packTargetRef = useRef<HTMLDivElement | null>(null);
  const [flyingCard, setFlyingCard] = useState<{
    id: string;
    imageUrl: string;
    title: string;
    fromX: number;
    fromY: number;
    fromW: number;
    fromH: number;
    toX: number;
    toY: number;
    active: boolean;
  } | null>(null);
  const [drawResult, setDrawResult] = useState<{
    outcomes: WishDrawOutcomeItem[];
    totalCost: number;
    totalEnergyGained: number;
    wishEnergy: number;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const showToast = (type: 'error' | 'success', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4500);
  };

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (auth?.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/wish-pack/catalog', { headers });
      const json = await res.json();

      // 若本機開發環境無 Admin SDK 金鑰導致 503，自動降級改由前端 Firestore SDK 直接讀取真實資料
      if (!json.success && res.status === 503 && firestore) {
        const [catSnap, shSnap, rtpSnap, uSnap] = await Promise.all([
          getDocs(query(collection(firestore, 'wish_catalog'), where('isActive', '==', true))),
          getDocs(query(collection(firestore, 'wish_shared_pools'), where('isActive', '==', true))),
          getDoc(doc(firestore, 'systemConfig', 'wishPackRtp')).catch(() => null),
          auth?.currentUser ? getDoc(doc(firestore, 'users', auth.currentUser.uid)).catch(() => null) : Promise.resolve(null),
        ]);
        const list: WishCatalogCard[] = catSnap.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              title: String(data.title || '未命名卡片'),
              sport: (data.sport || 'basketball') as WishCatalogCard['sport'],
              imageUrl: String(data.imageUrl || ''),
              backImageUrl: data.backImageUrl ? String(data.backImageUrl) : undefined,
              value: Number(data.value || 0),
              stock: Number(data.stock || 0),
              buybackDiamonds: Number(data.buybackDiamonds || 0),
              isActive: Boolean(data.isActive),
            };
          })
          .filter((c) => c.stock >= 1 && c.value > 0)
          .sort((a, b) => b.value - a.value);

        const shList: WishSharedPoolItem[] = shSnap.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              priceTier: (data.priceTier || 'mid') as WishPriceTier,
              rewardTier: (['B', 'C', 'D'].includes(data.rewardTier) ? data.rewardTier : 'D') as 'B' | 'C' | 'D',
              sport: (data.sport || 'basketball') as WishSportCategory,
              title: String(data.title || '未命名獎項'),
              imageUrl: String(data.imageUrl || ''),
              value: Number(data.value || 0),
              buybackDiamonds: Number(data.buybackDiamonds || 0),
              stock: Number(data.stock ?? -1),
              isActive: Boolean(data.isActive),
            };
          })
          .filter((s) => s.stock === -1 || s.stock >= 1);

        setCatalog(list);
        setSharedPools(shList);
        if (rtpSnap?.exists()) setRtpConfig(rtpSnap.data() as any);
        if (uSnap?.exists()) {
          const ud = uSnap.data() as any;
          setUserPoints(typeof ud.points === 'number' ? ud.points : null);
          setUserBonusPoints(typeof ud.bonusPoints === 'number' ? ud.bonusPoints : null);
          setUserState({
            wishEnergy: Number(ud.wishEnergy || 0),
            wishEnergyExpiresAt: null,
            isExpired: false,
            daysRemaining: 90,
            wishSavedCardIds: Array.isArray(ud.wishSavedCardIds) ? ud.wishSavedCardIds : [],
          });
        }
        return;
      }

      if (!json.success) throw new Error(json.error || '讀取卡庫失敗');

      const list: WishCatalogCard[] = json.catalog || [];
      setCatalog(list);
      setSharedPools(Array.isArray(json.sharedPools) ? json.sharedPools : []);
      if (json.rtpConfig) setRtpConfig(json.rtpConfig);
      setUserState(json.userState || null);
      setUserPoints(typeof json.userPoints === 'number' ? json.userPoints : null);
      setUserBonusPoints(typeof json.userBonusPoints === 'number' ? json.userBonusPoints : null);

      // 若有上次儲存且仍在庫的卡片，自動恢復
      if (json.userState?.wishSavedCardIds?.length && selectedIds.length === 0) {
        const validIds = json.userState.wishSavedCardIds.filter((id: string) =>
          list.some((c) => c.id === id)
        );
        if (validIds.length > 0) setSelectedIds(validIds);
      }
    } catch (e: any) {
      showToast('error', e?.message || '讀取許願卡庫失敗');
    } finally {
      setLoading(false);
    }
  }, [auth, selectedIds.length]);

  useEffect(() => {
    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const selectedCards = useMemo(
    () => selectedIds.map((id) => catalog.find((c) => c.id === id)).filter(Boolean) as WishCatalogCard[],
    [selectedIds, catalog]
  );

  const totalSelectedValue = useMemo(
    () => selectedCards.reduce((sum, c) => sum + c.value, 0),
    [selectedCards]
  );

  const legalRange = useMemo(() => {
    if (selectedCards.length === 0) return { minPrice: 99, maxPrice: 10000, harmonicMean: 0 };
    return getLegalPriceRange(selectedCards);
  }, [selectedCards]);

  // 切換選卡時自動修正單抽價至合法區間
  useEffect(() => {
    if (selectedCards.length === 0) return;
    setSinglePrice((prev) => Math.max(legalRange.minPrice, Math.min(legalRange.maxPrice, prev)));
  }, [legalRange.minPrice, legalRange.maxPrice, selectedCards.length]);

  const topSelectedCard = useMemo(() => {
    if (selectedCards.length === 0) return null;
    return [...selectedCards].sort((a, b) => b.value - a.value)[0];
  }, [selectedCards]);

  const lockedSport: WishSportCategory | null =
    selectedCards.length > 0 ? selectedCards[0].sport : null;

  const activeSharedSport: WishSportCategory | null =
    lockedSport || (sportFilter !== 'all' ? sportFilter : null);

  const sportFilteredSharedPools = useMemo(() => {
    if (!activeSharedSport) return sharedPools;
    return sharedPools.filter((s) => (s.sport || 'basketball') === activeSharedSport);
  }, [sharedPools, activeSharedSport]);

  const sharedAvg = useMemo(
    () => computeSharedPoolAverages(sportFilteredSharedPools),
    [sportFilteredSharedPools]
  );

  const calculation = useMemo(() => {
    if (selectedCards.length === 0) return null;
    try {
      return mode === 'price'
        ? calculateWishPackByPrice(selectedCards, singlePrice, sharedAvg, rtpConfig)
        : calculateWishPackByProb(selectedCards, targetProbPct / 100, sharedAvg, rtpConfig);
    } catch {
      return null;
    }
  }, [selectedCards, mode, singlePrice, targetProbPct, sharedAvg, rtpConfig]);

  const handleReserveCard = async (card: WishCatalogCard, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員再鎖定卡片。');
      return;
    }
    setReservingId(card.id);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/reserve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cardId: card.id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '鎖定失敗');
      showToast('success', `已為您鎖定「${card.title}」10 分鐘保護！期間他人無法抽走。`);
      await loadCatalog();
    } catch (err: any) {
      showToast('error', err?.message || '鎖定卡片失敗');
    } finally {
      setReservingId(null);
    }
  };

  const toggleCard = (card: WishCatalogCard, sourceEl?: HTMLElement | null) => {
    if (selectedIds.includes(card.id)) {
      setSelectedIds((prev) => prev.filter((id) => id !== card.id));
      return;
    }
    if (card.reservedUntil && !card.reservedByMe) {
      showToast('error', '此卡片正由其他藏家衝刺鎖定中，請稍候再試。');
      return;
    }
    if (lockedSport && card.sport !== lockedSport) {
      const sportName = SPORT_FILTERS.find((f) => f.id === lockedSport)?.label || lockedSport;
      showToast('error', `目前專屬池已鎖定「${sportName}」，A 賞不可混搭其他運動分類。`);
      return;
    }
    if (selectedIds.length >= WISH_PACK_CONFIG.MAX_CARDS) {
      showToast('error', `A 賞池最多只能挑選 ${WISH_PACK_CONFIG.MAX_CARDS} 張卡片。`);
      return;
    }
    if (totalSelectedValue + card.value > WISH_PACK_CONFIG.MAX_TOTAL_VALUE) {
      showToast(
        'error',
        `加入此卡會超過總值上限 NT$${WISH_PACK_CONFIG.MAX_TOTAL_VALUE.toLocaleString()}。`
      );
      return;
    }

    // 觸發「卡片縮小飛進專屬卡包」拋物線動畫
    if (sourceEl && packTargetRef.current) {
      const fromRect = sourceEl.getBoundingClientRect();
      const toRect = packTargetRef.current.getBoundingClientRect();
      if (toRect.width > 0 && toRect.height > 0) {
        const flyId = `${card.id}-${Date.now()}`;
        setFlyingCard({
          id: flyId,
          imageUrl: card.imageUrl || '',
          title: card.title,
          fromX: fromRect.left,
          fromY: fromRect.top,
          fromW: fromRect.width,
          fromH: fromRect.height,
          toX: toRect.left + toRect.width / 2 - fromRect.width / 2,
          toY: toRect.top + toRect.height / 2 - fromRect.height / 2,
          active: false,
        });
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setFlyingCard((prev) => (prev && prev.id === flyId ? { ...prev, active: true } : prev));
          });
        });
        window.setTimeout(() => {
          setFlyingCard((prev) => (prev && prev.id === flyId ? null : prev));
          setPackPulseKey((k) => k + 1);
        }, 520);
      }
    }

    setSelectedIds((prev) => [...prev, card.id]);
  };

  // 開啟五階段開包儀式（確認 → 撕包 → 咪牌 → 總結 → 再來一抽）
  const openPackCeremony = (count: 1 | 3 | 10) => {
    if (!calculation || selectedCards.length === 0) return;
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員再開始開卡！');
      return;
    }
    setOpeningInitialCount(count);
    setOpeningModalOpen(true);
  };

  // 實際執行開抽 API（供 WishPackOpeningModal 呼叫）
  const executeWishDraw = async (count: 1 | 3 | 10): Promise<WishDrawResponseData | null> => {
    if (!calculation || !auth?.currentUser) return null;
    setDrawing(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cardIds: selectedIds,
          singlePrice: calculation.singlePrice,
          drawCount: count,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '開抽失敗');
      if (typeof json.pointsAfter === 'number') setUserPoints(json.pointsAfter);
      await loadCatalog();
      return {
        outcomes: json.outcomes || [],
        totalCost: json.totalCost || calculation.singlePrice * count,
        totalEnergyGained: json.totalEnergyGained || 0,
        wishEnergy: json.wishEnergy ?? 0,
      };
    } catch (e: any) {
      showToast('error', e?.message || '開抽失敗，請稍後再試');
      return null;
    } finally {
      setDrawing(false);
    }
  };

  const handleDraw = async (drawCount: 1 | 3 | 10) => {
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員後再進行許願抽卡。');
      return;
    }
    if (!calculation || selectedIds.length === 0) {
      showToast('error', '請先挑選至少 1 張 A 賞卡片。');
      return;
    }

    setDrawing(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/draw', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cardIds: selectedIds,
          singlePrice: calculation.singlePrice,
          drawCount,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '抽卡失敗');

      setDrawResult({
        outcomes: json.outcomes || [],
        totalCost: json.totalCost,
        totalEnergyGained: json.totalEnergyGained,
        wishEnergy: json.wishEnergy,
      });
      setUserPoints(json.nextPoints);
      setUserState((prev) => ({
        wishEnergy: json.wishEnergy,
        wishEnergyExpiresAt: json.wishEnergyExpiresAt,
        isExpired: false,
        daysRemaining: WISH_PACK_CONFIG.ENERGY_EXPIRE_DAYS,
        wishSavedCardIds: selectedIds,
      }));
      // 背景刷新庫存
      loadCatalog();
    } catch (e: any) {
      showToast('error', e?.message || '抽卡發生錯誤，請稍後再試。');
    } finally {
      setDrawing(false);
    }
  };

  const handleRedeem = async (card: WishCatalogCard) => {
    if (!auth?.currentUser) {
      showToast('error', '請先登入會員。');
      return;
    }
    if (!confirm(`確定消耗 ${card.value.toLocaleString()} 許願能量兌換「${card.title}」嗎？`)) {
      return;
    }

    setRedeemingId(card.id);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/wish-pack/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cardId: card.id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '兌換失敗');

      showToast('success', `兌換成功！「${card.title}」已直接存入您的收藏庫。`);
      setUserState((prev) =>
        prev ? { ...prev, wishEnergy: json.wishEnergy } : prev
      );
      await loadCatalog();
    } catch (e: any) {
      showToast('error', e?.message || '兌換失敗');
    } finally {
      setRedeemingId(null);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((c) => {
      if (sportFilter !== 'all' && c.sport !== sportFilter) return false;
      if (q && !c.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, sportFilter, searchQuery]);

  const currentEnergy = userState?.wishEnergy ?? 0;

  // 能量兌換列表：優先顯示已達標可兌換卡片
  const sortedRedeemCards = useMemo(() => {
    return [...catalog].sort((a, b) => {
      const aCan = currentEnergy >= a.value ? 1 : 0;
      const bCan = currentEnergy >= b.value ? 1 : 0;
      if (aCan !== bCan) return bCan - aCan;
      return b.value - a.value;
    });
  }, [catalog, currentEnergy]);

  return (
    <div className="min-h-screen text-slate-100 pb-24">
      {/* 許願池品牌級置中標題區（對齊 GodPack 一番賞與幸運拼卡） */}
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:pt-8 pb-2">
        <div className="relative flex flex-col items-center justify-center text-center gap-2">
          <h1 className="text-2xl sm:text-4xl font-black font-headline tracking-wide flex items-center justify-center gap-2 leading-tight">
            <span className="text-white">許願</span>
            <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
              自組卡包
            </span>
          </h1>

          {/* 特色標籤列 */}
          <div className="inline-flex items-center justify-center flex-wrap gap-1.5 sm:gap-2" aria-label="許願自組卡包特色：自選 A 賞、動態機率、能量保底">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[10.5px] sm:text-xs font-bold text-[#FDE68A]">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
              自選 A 賞
            </span>
            <span className="text-amber-300/50 text-xs font-black" aria-hidden="true">×</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[10.5px] sm:text-xs font-bold text-[#FDE68A]">
              <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
              公開機率
            </span>
            <span className="text-amber-300/50 text-xs font-black" aria-hidden="true">×</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-amber-300/30 text-[10.5px] sm:text-xs font-bold text-[#FDE68A]">
              <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
              25% 能量保底
            </span>
          </div>

          {/* 能量兌換與說明按鈕（桌機右上角、手機置中） */}
          <div className="mt-1 sm:mt-0 sm:absolute sm:right-0 sm:top-1/2 sm:-translate-y-1/2 flex items-center gap-2">
            <button
              onClick={() => setShowRedeemModal(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/10 px-3.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 tabular-nums cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              <span>能量 {currentEnergy.toLocaleString()}</span>
              <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-[#120d02]">
                兌換
              </span>
            </button>

            <button
              onClick={() => setShowRulesModal(true)}
              className="rounded-full border border-amber-300/35 bg-[#0a0f1c]/90 p-2 text-[#FDE68A] hover:bg-amber-400/15 cursor-pointer"
              title="玩法說明"
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Toast 提示 */}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 z-50 -translate-x-1/2 w-[90%] max-w-md">
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl flex items-center gap-2 backdrop-blur-xl ${
              toastMsg.type === 'error'
                ? 'border-rose-400/40 bg-rose-950/90 text-rose-200'
                : 'border-emerald-400/40 bg-emerald-950/90 text-emerald-200'
            }`}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{toastMsg.text}</span>
          </div>
        </div>
      )}

      {/* 主內容：桌面雙欄 / 手機兩步 */}
      <div className="mx-auto max-w-7xl px-4 pt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* 左欄：A 賞卡庫挑選區 */}
          <div className={`lg:col-span-7 space-y-4 ${mobileStep === 2 ? 'hidden lg:block' : 'block'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {SPORT_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSportFilter(f.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      sportFilter === f.id
                        ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-bold'
                        : 'border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋球員或卡片..."
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-300/50"
                />
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02] py-20 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-amber-300 mb-2" />
                <span className="text-xs">讀取許願 A 賞卡庫中...</span>
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] py-16 text-center text-sm text-slate-400">
                目前沒有符合條件的可選 A 賞卡片，請稍後再來或調整篩選條件。
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredCatalog.map((card) => {
                  const isSelected = selectedIds.includes(card.id);
                  const isReservedByOther = Boolean(card.reservedUntil && !card.reservedByMe);
                  const isLockedOut = isReservedByOther || Boolean(lockedSport && card.sport !== lockedSport);
                  const canRedeemNow = currentEnergy >= card.value;
                  const canReserveNow = !card.reservedUntil && currentEnergy >= Math.ceil(card.value * 0.75);
                  const remainMin = card.reservedUntil
                    ? Math.max(1, Math.ceil((new Date(card.reservedUntil).getTime() - Date.now()) / 60000))
                    : 0;
                  return (
                    <div
                      key={card.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => toggleCard(card, e.currentTarget)}
                      className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition ${
                        isSelected
                          ? 'border-amber-300/65 bg-gradient-to-b from-amber-400/[0.12] to-white/[0.03] cursor-pointer'
                          : isLockedOut
                          ? 'border-white/[0.05] bg-white/[0.01] opacity-45 cursor-not-allowed'
                          : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.05] hover:border-white/20 cursor-pointer'
                      }`}
                    >
                      {isSelected && (
                        <div className="absolute right-2.5 top-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-amber-300 text-[#120d02] shadow">
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </div>
                      )}
                      {card.reservedByMe ? (
                        <div className="absolute left-2.5 top-2.5 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-[#120d02] flex items-center gap-1 shadow">
                          <Lock className="h-2.5 w-2.5" />
                          <span>我已鎖定 {remainMin}分</span>
                        </div>
                      ) : isReservedByOther ? (
                        <div className="absolute left-2.5 top-2.5 z-10 rounded-full bg-rose-500/90 px-2 py-0.5 text-[10px] font-bold text-white flex items-center gap-1">
                          <Lock className="h-2.5 w-2.5" />
                          <span>鎖定中 {remainMin}分</span>
                        </div>
                      ) : canRedeemNow ? (
                        <div className="absolute left-2.5 top-2.5 z-10 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold text-white">
                          能量可換
                        </div>
                      ) : null}

                      <div className="aspect-[3/4] w-full bg-black/40 p-3 flex items-center justify-center overflow-hidden">
                        {card.imageUrl ? (
                          <img
                            src={card.imageUrl}
                            alt={card.title}
                            className="h-full w-full object-contain transition duration-300 group-hover:scale-105"
                            loading="lazy"
                          />
                        ) : (
                          <Sparkles className="h-8 w-8 text-amber-300/30" />
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div className="line-clamp-2 text-xs font-medium text-slate-100 leading-snug">
                          {card.title}
                        </div>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-sm font-bold text-amber-200 tabular-nums">
                            NT${card.value.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            庫存 {card.stock}
                          </span>
                        </div>
                        {canReserveNow && (
                          <button
                            type="button"
                            disabled={reservingId === card.id}
                            onClick={(e) => handleReserveCard(card, e)}
                            className="mt-1.5 w-full rounded-lg border border-amber-300/45 bg-amber-400/15 py-1 text-[10.5px] font-bold text-[#FDE68A] hover:bg-amber-400/25 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Lock className="h-3 w-3" />
                            <span>{reservingId === card.id ? '鎖定中...' : '鎖定保護 10 分鐘'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 統一 B / C / D 賞共用卡池與動態公開機率 */}
            <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#0a0f1c]/90 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-6 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      {activeSharedSport
                        ? `${SPORT_FILTERS.find((f) => f.id === activeSharedSport)?.label || ''} B / C / D 賞共用卡池與公開機率`
                        : 'B / C / D 賞共用卡池與公開機率'}
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      {lockedSport
                        ? `已鎖定同運動分流：本池 B / C / D 賞僅會抽出「${SPORT_FILTERS.find((f) => f.id === lockedSport)?.label}」卡片！`
                        : 'A 賞限同運動分類，B / C / D 賞將自動對應同一運動；單抽價越高，機率同步提升！'}
                    </p>
                  </div>
                </div>

                {/* 賞別篩選器 */}
                <div className="inline-flex rounded-xl bg-black/45 p-1 border border-white/[0.08]">
                  {(
                    [
                      { id: 'ALL', label: '全部' },
                      { id: 'B', label: 'B 賞' },
                      { id: 'C', label: 'C 賞' },
                      { id: 'D', label: 'D 賞' },
                    ] as const
                  ).map((t) => {
                    const isActive = sharedRewardFilter === t.id;
                    const count =
                      t.id === 'ALL'
                        ? sportFilteredSharedPools.length
                        : sportFilteredSharedPools.filter((s) => s.rewardTier === t.id).length;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSharedRewardFilter(t.id)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer tabular-nums ${
                          isActive
                            ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {t.label} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 公開動態機率總覽（四賞別，隨單抽價即時跳動） */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl border border-amber-300/35 bg-amber-400/[0.08] px-3 py-2">
                  <div className="text-[10px] text-amber-200/80">A 賞（自選大獎）</div>
                  <div className="mt-0.5 font-black text-[#FDE68A] tabular-nums">
                    {calculation ? `${(calculation.probA * 100).toFixed(2)}%` : '依單抽價動態計算'}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-300/20 bg-white/[0.03] px-3 py-2">
                  <div className="text-[10px] text-slate-400">B 賞（高價池）</div>
                  <div className="mt-0.5 font-bold text-amber-200 tabular-nums">
                    {calculation
                      ? `${(calculation.probB * 100).toFixed(2)}%`
                      : `最高 ${(WISH_PACK_CONFIG.MAX_PROB_B * 100).toFixed(0)}%`}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-300/20 bg-white/[0.03] px-3 py-2">
                  <div className="text-[10px] text-slate-400">C 賞（中價池）</div>
                  <div className="mt-0.5 font-bold text-cyan-300 tabular-nums">
                    {calculation
                      ? `${(calculation.probC * 100).toFixed(2)}%`
                      : `最高 ${(WISH_PACK_CONFIG.MAX_PROB_C * 100).toFixed(0)}%`}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                  <div className="text-[10px] text-slate-400">D 賞（保底小卡）</div>
                  <div className="mt-0.5 font-bold text-slate-200 tabular-nums">
                    {calculation ? `${(calculation.probD * 100).toFixed(2)}%` : '剩餘保底機率'}
                  </div>
                </div>
              </div>

              {/* 所有 B / C / D 賞卡片列表 */}
              {(() => {
                const visibleCards =
                  sharedRewardFilter === 'ALL'
                    ? sportFilteredSharedPools
                    : sportFilteredSharedPools.filter((s) => s.rewardTier === sharedRewardFilter);
                if (visibleCards.length === 0) {
                  return (
                    <div className="rounded-xl border border-dashed border-white/10 bg-black/25 py-8 text-center text-xs text-slate-400">
                      此賞別尚無上架卡片（抽中時將自動以等值鑽石／保底小卡補發）
                    </div>
                  );
                }
                const sumInvFor = (tier: 'B' | 'C' | 'D') =>
                  sportFilteredSharedPools
                    .filter((s) => s.rewardTier === tier && s.value > 0)
                    .reduce((acc, s) => acc + 1 / Math.max(1, s.value), 0);
                const sumInvB = sumInvFor('B');
                const sumInvC = sumInvFor('C');
                const sumInvD = sumInvFor('D');
                const dPhysProb = calculation
                  ? computeDPhysicalCardProb(
                      calculation.singlePrice,
                      calculation.probD,
                      sharedAvg.avgDValue,
                      rtpConfig.lambdaD
                    )
                  : 0;

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {visibleCards.map((item) => {
                      let cardProbPct: string | null = null;
                      if (calculation && item.value > 0) {
                        const inv = 1 / Math.max(1, item.value);
                        if (item.rewardTier === 'B' && sumInvB > 0) {
                          cardProbPct = `${(calculation.probB * (inv / sumInvB) * 100).toFixed(2)}%`;
                        } else if (item.rewardTier === 'C' && sumInvC > 0) {
                          cardProbPct = `${(calculation.probC * (inv / sumInvC) * 100).toFixed(2)}%`;
                        } else if (item.rewardTier === 'D' && sumInvD > 0) {
                          cardProbPct = `${(calculation.probD * dPhysProb * (inv / sumInvD) * 100).toFixed(2)}%`;
                        }
                      }
                      return (
                      <div
                        key={item.id}
                        className="relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]"
                      >
                        <span
                          className={`absolute left-2 top-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-black ${
                            item.rewardTier === 'B'
                              ? 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02]'
                              : item.rewardTier === 'C'
                              ? 'bg-cyan-400/20 border border-cyan-300/40 text-cyan-200'
                              : 'bg-slate-800/90 border border-white/15 text-slate-300'
                          }`}
                        >
                          {item.rewardTier} 賞
                        </span>
                        <div className="aspect-[3/4] w-full bg-black/40 p-2 flex items-center justify-center overflow-hidden">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              className="h-full w-full object-contain"
                              loading="lazy"
                            />
                          ) : (
                            <Sparkles className="h-6 w-6 text-amber-300/25" />
                          )}
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                          <div className="line-clamp-2 text-[11px] font-medium text-slate-100 leading-snug">
                            {item.title}
                          </div>
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="font-bold text-amber-200">
                              NT${item.value.toLocaleString()}
                            </span>
                            <span className="text-[10.5px] font-bold text-cyan-300">
                              {cardProbPct ?? '待選A賞'}
                            </span>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* 右欄：專屬許願池試算與開抽面板 */}
          <div className={`lg:col-span-5 lg:sticky lg:top-20 ${mobileStep === 1 ? 'hidden lg:block' : 'block'}`}>
            <div className="rounded-2xl border border-white/[0.1] border-t-amber-300/65 bg-[#0a0f1c] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] space-y-5">
              {/* 手機版返回選卡按鈕 */}
              <button
                onClick={() => setMobileStep(1)}
                className="lg:hidden inline-flex items-center gap-1 text-xs text-amber-300 font-medium"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> 返回重新選卡
              </button>

              {/* 專屬金屬卡包即時預覽（隨運動變色、顯示最大獎、點擊即開始開卡儀式） */}
              <div ref={packTargetRef} className="pt-1 pb-2">
                <WishPackFoilCard
                  sport={lockedSport || (sportFilter !== 'all' ? sportFilter : 'basketball')}
                  topCard={topSelectedCard}
                  selectedCount={selectedCards.length}
                  singlePrice={calculation?.singlePrice ?? singlePrice}
                  probAPct={calculation ? calculation.probA * 100 : 0}
                  pulseKey={packPulseKey}
                  clickable={selectedCards.length > 0 && Boolean(calculation)}
                  onClick={() => openPackCeremony(1)}
                  ctaHint="✨ 點擊卡包開始開卡"
                />
              </div>

              {/* 已選張數與總值進度 */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    我的專屬 A 賞池（{selectedCards.length} / {WISH_PACK_CONFIG.MAX_CARDS} 張）
                  </span>
                  <span className="text-amber-200 font-semibold tabular-nums">
                    NT${totalSelectedValue.toLocaleString()} / 150,000
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 transition-all"
                    style={{
                      width: `${Math.min(100, (totalSelectedValue / WISH_PACK_CONFIG.MAX_TOTAL_VALUE) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {/* 已選卡片列表（顯示反比機率） */}
              {selectedCards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] py-8 text-center text-xs text-slate-400">
                  請從左側挑選 1～10 張心儀卡片加入專屬 A 賞池
                </div>
              ) : (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {calculation?.cards.map((item) => (
                    <div
                      key={item.cardId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-slate-100">{item.title}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          NT${item.value.toLocaleString()} ・ 能量保底 {item.redeemDraws} 抽
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-amber-200 tabular-nums">
                          {(item.probability * 100).toFixed(3)}%
                        </div>
                        <div className="text-[10px] text-slate-500">單抽直中</div>
                      </div>
                      <button
                        onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== item.cardId))}
                        className="rounded-lg p-1 text-slate-500 hover:bg-white/10 hover:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* 定價 / 定率模式切換 */}
              {calculation && (
                <>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/40 p-1 border border-white/[0.08]">
                    <button
                      onClick={() => setMode('price')}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        mode === 'price'
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      定價模式（自訂單抽價）
                    </button>
                    <button
                      onClick={() => setMode('prob')}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        mode === 'prob'
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      定率模式（自訂 A 賞率）
                    </button>
                  </div>

                  {/* 滑桿控制 */}
                  {mode === 'price' ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400">單抽金額（可拖動或直接輸入）</span>
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <Gem className="h-4 w-4 text-cyan-300 shrink-0" />
                          <input
                            type="number"
                            min={legalRange.minPrice}
                            max={legalRange.maxPrice}
                            value={singlePrice}
                            onChange={(e) => setSinglePrice(Number(e.target.value) || 0)}
                            onBlur={() =>
                              setSinglePrice((prev) =>
                                Math.max(legalRange.minPrice, Math.min(legalRange.maxPrice, Math.round(prev || legalRange.minPrice)))
                              )
                            }
                            className="w-24 rounded-lg border border-amber-300/35 bg-black/50 px-2 py-1 text-right text-sm font-black text-amber-200 tabular-nums outline-none focus:border-amber-300"
                          />
                          <span className="text-xs font-bold text-slate-300">/ 抽</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={legalRange.minPrice}
                        max={legalRange.maxPrice}
                        step={10}
                        value={Math.max(legalRange.minPrice, Math.min(legalRange.maxPrice, singlePrice))}
                        onChange={(e) => setSinglePrice(Number(e.target.value))}
                        className="w-full accent-amber-300"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                        <span>最低 {legalRange.minPrice.toLocaleString()}</span>
                        <span>最高 {legalRange.maxPrice.toLocaleString()}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400">目標 A 賞總機率（可拖動或直接輸入）</span>
                        <div className="flex items-center gap-1 tabular-nums">
                          <input
                            type="number"
                            min={0.5}
                            max={25}
                            step={0.1}
                            value={targetProbPct}
                            onChange={(e) => setTargetProbPct(Number(e.target.value) || 0)}
                            onBlur={() =>
                              setTargetProbPct((prev) => Math.max(0.5, Math.min(25, Number(prev) || 0.5)))
                            }
                            className="w-20 rounded-lg border border-amber-300/35 bg-black/50 px-2 py-1 text-right text-sm font-black text-amber-200 tabular-nums outline-none focus:border-amber-300"
                          />
                          <span className="text-xs font-bold text-amber-200">%</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={25}
                        step={0.1}
                        value={targetProbPct}
                        onChange={(e) => setTargetProbPct(Number(e.target.value))}
                        className="w-full accent-amber-300"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                        <span>0.5%</span>
                        <span>系統試算單抽：{calculation.singlePrice.toLocaleString()} 鑽</span>
                        <span>25%</span>
                      </div>
                    </div>
                  )}

                  {/* 即時機率與能量摘要 */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-center">
                    <div>
                      <div className="text-[10px] text-slate-400">A 賞總機率</div>
                      <div className="mt-0.5 text-sm font-bold text-amber-200 tabular-nums">
                        {(calculation.probA * 100).toFixed(2)}%
                      </div>
                    </div>
                    <div className="border-x border-white/[0.08]">
                      <div className="text-[10px] text-slate-400">未中累積能量</div>
                      <div className="mt-0.5 text-sm font-bold text-emerald-400 tabular-nums">
                        +{calculation.energyPerMiss.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">B+C 賞機率</div>
                      <div className="mt-0.5 text-xs font-bold text-cyan-300 tabular-nums">
                        {((calculation.probB + calculation.probC) * 100).toFixed(2)}%
                      </div>
                    </div>
                  </div>

                  {/* 開抽按鈕組 */}
                  <div className="grid grid-cols-3 gap-2.5">
                    {([1, 3, 10] as const).map((cnt) => {
                      const cost = calculation.singlePrice * cnt;
                      const isTen = cnt === 10;
                      return (
                        <button
                          key={cnt}
                          disabled={drawing}
                          onClick={() => openPackCeremony(cnt)}
                          className={`rounded-xl py-3 px-2 text-center transition disabled:opacity-50 cursor-pointer ${
                            isTen
                              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-extrabold shadow-lg shadow-amber-500/15'
                              : 'border border-white/15 bg-white/[0.05] text-white hover:border-amber-300/50 hover:bg-white/[0.08] font-bold'
                          }`}
                        >
                          <div className="text-sm">{cnt} 抽</div>
                          <div className="mt-0.5 text-[11px] tabular-nums opacity-90">
                            {cost.toLocaleString()} 鑽
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>每抽皆為獨立機率・接入 Provably Fair 公開雜湊驗證</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 手機版 Step 1 底部懸浮摘要列 */}
      {mobileStep === 1 && selectedCards.length > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-40 lg:hidden">
          <button
            onClick={() => setMobileStep(2)}
            className="flex w-full items-center justify-between rounded-2xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-3.5 text-[#120d02] shadow-2xl"
          >
            <div className="text-left">
              <div className="text-xs font-extrabold">
                已選 {selectedCards.length} / {WISH_PACK_CONFIG.MAX_CARDS} 張 A 賞
              </div>
              <div className="text-[11px] font-semibold tabular-nums opacity-80">
                總值 NT${totalSelectedValue.toLocaleString()}
              </div>
            </div>
            <div className="inline-flex items-center gap-1 text-sm font-black">
              設定抽卡 <ChevronRight className="h-4 w-4" />
            </div>
          </button>
        </div>
      )}

      {/* 許願能量兌換彈窗 */}
      {showRedeemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-amber-300/40 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-white/[0.08] p-5">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Gift className="h-5 w-5 text-amber-300" />
                  許願能量兌換中心（跨池通用）
                </h2>
                <p className="mt-1 text-xs text-slate-400 tabular-nums">
                  目前可用能量：
                  <span className="font-bold text-amber-200 ml-1">
                    {currentEnergy.toLocaleString()}
                  </span>
                  {userState?.daysRemaining !== null && userState?.daysRemaining !== undefined && (
                    <span className="ml-2 text-emerald-400">
                      （剩餘 {userState.daysRemaining} 天・任一抽自動續期 90 天）
                    </span>
                  )}
                </p>
              </div>
              <button
                onClick={() => setShowRedeemModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {sortedRedeemCards.map((card) => {
                const canRedeem = currentEnergy >= card.value;
                const pct = Math.min(100, (currentEnergy / card.value) * 100);
                return (
                  <div
                    key={card.id}
                    className={`flex items-center gap-3 rounded-xl border p-3 ${
                      canRedeem
                        ? 'border-amber-300/50 bg-amber-400/[0.08]'
                        : 'border-white/[0.08] bg-white/[0.02]'
                    }`}
                  >
                    <div className="h-14 w-11 shrink-0 rounded bg-black/40 overflow-hidden flex items-center justify-center">
                      {card.imageUrl ? (
                        <img src={card.imageUrl} alt={card.title} className="h-full w-full object-contain" />
                      ) : (
                        <Sparkles className="h-4 w-4 text-amber-300/30" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">{card.title}</div>
                      <div className="mt-1 flex items-center justify-between text-xs tabular-nums">
                        <span className="text-amber-200 font-bold">
                          需 {card.value.toLocaleString()} 能量
                        </span>
                        <span className="text-slate-400">{pct.toFixed(1)}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
                        <div
                          className={`h-full rounded-full ${
                            canRedeem ? 'bg-emerald-400' : 'bg-amber-300/60'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                    <button
                      disabled={!canRedeem || redeemingId === card.id}
                      onClick={() => handleRedeem(card)}
                      className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                        canRedeem
                          ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                          : 'border border-white/10 bg-white/[0.04] text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {redeemingId === card.id ? '兌換中...' : canRedeem ? '立即兌換' : '能量不足'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* A 賞卡片縮小飛入專屬卡包動畫層 */}
      {flyingCard && (
        <div
          className="fixed z-50 pointer-events-none rounded-2xl border-2 border-amber-300 bg-[#0a0f1c]/95 shadow-[0_0_32px_rgba(251,191,36,0.55)] overflow-hidden flex items-center justify-center p-2"
          style={{
            left: flyingCard.fromX,
            top: flyingCard.fromY,
            width: flyingCard.fromW,
            height: flyingCard.fromH,
            transform: flyingCard.active
              ? `translate3d(${flyingCard.toX - flyingCard.fromX}px, ${flyingCard.toY - flyingCard.fromY}px, 0) scale(0.22) rotate(10deg)`
              : 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
            opacity: flyingCard.active ? 0.15 : 1,
            transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 520ms ease-in',
            willChange: 'transform, opacity',
          }}
        >
          {flyingCard.imageUrl ? (
            <img src={flyingCard.imageUrl} alt={flyingCard.title} className="h-full w-full object-contain" />
          ) : (
            <Sparkles className="h-10 w-10 text-amber-300" />
          )}
        </div>
      )}

      {/* 五階段專屬開卡儀式彈窗（確認 → 撕包 → 咪牌 → 總結 → 再來一抽） */}
      <WishPackOpeningModal
        open={openingModalOpen}
        onClose={() => setOpeningModalOpen(false)}
        sport={lockedSport || (sportFilter !== 'all' ? sportFilter : 'basketball')}
        topCard={topSelectedCard}
        selectedCount={selectedCards.length}
        singlePrice={calculation?.singlePrice ?? singlePrice}
        probAPct={calculation ? calculation.probA * 100 : 0}
        initialDrawCount={openingInitialCount}
        userPoints={userPoints}
        userBonusPoints={userBonusPoints}
        onExecuteDraw={executeWishDraw}
      />

      {/* 開抽結果彈窗 */}
      {drawResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-amber-300/50 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between border-b border-white/[0.08] p-5">
              <div>
                <h2 className="text-lg font-bold text-amber-200 flex items-center gap-2">
                  <Sparkles className="h-5 w-5" />
                  許願開卡結果（共 {drawResult.outcomes.length} 抽）
                </h2>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  本次累積許願能量：
                  <span className="text-emerald-400 font-bold ml-1">
                    +{drawResult.totalEnergyGained.toLocaleString()}
                  </span>
                  （目前總能量 {drawResult.wishEnergy.toLocaleString()}）
                </p>
              </div>
              <button
                onClick={() => setDrawResult(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {drawResult.outcomes.map((o) => (
                <div
                  key={`${o.drawIndex}-${o.userCardId}`}
                  className={`rounded-xl border p-3 flex flex-col justify-between ${
                    o.tier === 'A'
                      ? 'border-amber-300 bg-amber-400/15'
                      : o.tier === 'B'
                        ? 'border-cyan-300/40 bg-cyan-400/10'
                        : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        o.tier === 'A'
                          ? 'bg-amber-300 text-[#120d02]'
                          : o.tier === 'B'
                            ? 'bg-cyan-300 text-[#0a0f1c]'
                            : 'bg-white/15 text-slate-200'
                      }`}
                    >
                      {o.tier} 賞
                    </span>
                    {o.energyGained > 0 && (
                      <span className="text-[10px] text-emerald-400 tabular-nums">
                        +{o.energyGained} ⚡
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-white line-clamp-2">{o.title}</div>
                  <div className="mt-2 text-[11px] text-slate-400 tabular-nums">
                    已存入收藏庫 #{o.serialNumber}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-white/[0.08] p-4 flex justify-end gap-2">
              <Link
                href="/collection"
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
              >
                前往收藏庫查看
              </Link>
              <button
                onClick={() => setDrawResult(null)}
                className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-bold text-[#120d02]"
              >
                繼續抽卡
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 玩法規則彈窗 */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0a0f1c] p-6 space-y-3 text-xs text-slate-300 leading-relaxed">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-bold text-amber-200">許願自組卡包規則說明</h3>
              <button onClick={() => setShowRulesModal(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <p>1. 自選 1～10 張 A 賞卡片（總價值上限 NT$150,000），越貴的卡片單抽直中率越低，完全公平透明。</p>
            <p>2. 每次抽卡皆為獨立機率，不鎖池 24 小時；未中 A 賞時除獲得 B/C/D 賞卡片外，每抽再累積單抽金額 25% 的「許願能量」。</p>
            <p>3. 許願能量全站跨池通用，累積達任一張 A 賞卡片價值即可直接免費兌換帶走。</p>
            <p>4. 許願能量採 90 天滾動展延：90 天內有任一筆抽卡紀錄，帳戶內所有能量自動續期 90 天。</p>
          </div>
        </div>
      )}
    </div>
  );
}
