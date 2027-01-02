'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useFirestore, useUser } from '@/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  getCountFromServer,
  Timestamp,
} from '@/lib/audited-firestore';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Gift,
  Plus,
  Sparkles,
  Trash2,
  Play,
  RotateCcw,
  Calculator,
  Search,
  Check,
  Loader2,
  Trophy,
  Eye,
  EyeOff,
  Pencil,
  BookmarkPlus,
  Tv,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  LUCK_BAG_TEMPLATES,
  calculateLuckBagEconomics,
  type LuckBagStatus,
} from '@/lib/lucky-bags';

interface SimpleCard {
  id: string;
  name: string;
  imageUrl?: string;
  sellPrice?: number;
  isSold?: boolean;
  category?: string;
}

interface OtherPrizeDraft {
  prizeId: string;
  type: 'card' | 'points';
  cardId?: string;
  points?: number;
}

interface AdminLuckBagItem {
  id: string;
  name: string;
  totalParticipants: number;
  price: number;
  status?: LuckBagStatus;
  currency?: 'diamond' | 'p-point';
  maxSpotsPerUser?: number;
  closerBonusP?: number;
  autoDrawOnFull?: boolean;
  expiresAt?: any;
  prizes?: {
    first?: string;
    second?: string;
    third?: string;
  };
  otherPrizes?: OtherPrizeDraft[];
  participantCount: number;
}

interface AdminTemplateItem {
  id: string;
  label: string;
  totalParticipants: number;
  price: number;
  maxSpotsPerUser: number;
  closerBonusP: number;
  durationHours: number;
  fillerPoints: number;
}

const DEFAULT_ADMIN_TEMPLATES: AdminTemplateItem[] = LUCK_BAG_TEMPLATES.map((t) => ({
  id: t.id,
  label: t.label,
  totalParticipants: t.totalParticipants,
  price: t.price,
  maxSpotsPerUser: Math.max(1, Math.floor(t.totalParticipants * t.maxPerUserRatio)),
  closerBonusP: t.closerBonusP,
  durationHours: t.durationHours,
  fillerPoints: t.tierPlan.find((p) => p.tier === 'other')?.suggestedValue || 110,
}));

const CATEGORY_LABEL_MAP: Record<string, string> = {
  all: '全部',
  basketball: '籃球',
  nba: '籃球',
  football: '足球',
  soccer: '足球',
  baseball: '棒球',
  mlb: '棒球',
  pokemon: '寶可夢 TCG',
  tcg: 'TCG 卡牌',
  onepiece: '航海王',
  other: '其他',
  general: '綜合',
};

function getCategoryLabel(cat: string): string {
  const key = cat.trim().toLowerCase();
  return CATEGORY_LABEL_MAP[key] || cat;
}

export default function AdminLuckyBagsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [bags, setBags] = useState<AdminLuckBagItem[]>([]);
  const [cards, setCards] = useState<SimpleCard[]>([]);
  const [occupiedInPools, setOccupiedInPools] = useState<Set<string>>(() => new Set());
  const [templates, setTemplates] = useState<AdminTemplateItem[]>(DEFAULT_ADMIN_TEMPLATES);
  const [editingTemplate, setEditingTemplate] = useState<AdminTemplateItem | null>(null);
  const [savingTemplates, setSavingTemplates] = useState(false);

  // 表單狀態
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('小資快閃滿團福袋 #01');
  const [totalParticipants, setTotalParticipants] = useState(10);
  const [price, setPrice] = useState(299);
  const [maxSpotsPerUser, setMaxSpotsPerUser] = useState(4);
  const [closerBonusP, setCloserBonusP] = useState(50);
  const [durationHours, setDurationHours] = useState(24);
  const [autoDrawOnFull, setAutoDrawOnFull] = useState(true);

  const [firstCardId, setFirstCardId] = useState('');
  const [secondCardId, setSecondCardId] = useState('');
  const [thirdCardId, setThirdCardId] = useState('');
  const [otherPrizes, setOtherPrizes] = useState<OtherPrizeDraft[]>([]);
  const [fillerPoints, setFillerPoints] = useState(110);

  const [cardSearch, setCardSearch] = useState('');
  const [cardCategory, setCardCategory] = useState<string>('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'low' | 'mid' | 'high' | 'vip'>('all');
  const [priceSort, setPriceSort] = useState<'desc' | 'asc'>('desc');
  const [pickingSlot, setPickingSlot] = useState<'first' | 'second' | 'third' | 'other'>('first');

  const cardsMap = useMemo(() => {
    const m = new Map<string, SimpleCard>();
    cards.forEach((c) => m.set(c.id, c));
    return m;
  }, [cards]);

  const loadData = useCallback(async () => {
    if (!firestore) return;
    setLoading(true);
    try {
      const [bagsSnap, cardsSnap, tplSnap, poolsSnap] = await Promise.all([
        getDocs(query(collection(firestore, 'luckBags'), orderBy('order', 'asc'))).catch(() =>
          getDocs(collection(firestore, 'luckBags'))
        ),
        getDocs(collection(firestore, 'allCards')),
        getDoc(doc(firestore, 'systemConfig', 'luckyBagTemplates')).catch(() => null),
        getDocs(collection(firestore, 'cardPools')).catch(() => null),
      ]);

      const poolOccupied = new Set<string>();
      const nowSec = Math.floor(Date.now() / 1000);
      poolsSnap?.docs.forEach((pd) => {
        const d = (pd.data() || {}) as Record<string, any>;
        const st = String(d.status || '').toLowerCase();
        if (d.isActive === false || st === 'draft' || st === 'ended' || st === 'sold_out' || st === 'archived') {
          return;
        }
        const expSec =
          typeof d.expiresAt?.seconds === 'number'
            ? d.expiresAt.seconds
            : typeof d.expiresAt?.toMillis === 'function'
            ? Math.floor(d.expiresAt.toMillis() / 1000)
            : null;
        if (expSec !== null && expSec <= nowSec) return;
        const remaining =
          typeof d.remainingPacks === 'number' && Number.isFinite(d.remainingPacks)
            ? d.remainingPacks
            : Array.isArray(d.cards)
            ? d.cards.reduce((s: number, c: any) => s + Math.max(0, Number(c?.quantity || 0)), 0)
            : 0;
        if (remaining <= 0) return;
        if (Array.isArray(d.cards)) {
          d.cards.forEach((entry: any) => {
            const cid = String(entry?.cardId || '').trim();
            if (cid) poolOccupied.add(cid);
          });
        }
        const lastId = String(d.lastPrizeCardId || '').trim();
        if (lastId && !d.lastPrizeClaimed) poolOccupied.add(lastId);
      });
      setOccupiedInPools(poolOccupied);

      if (tplSnap?.exists() && Array.isArray(tplSnap.data()?.templates) && tplSnap.data()!.templates.length > 0) {
        setTemplates(tplSnap.data()!.templates as AdminTemplateItem[]);
      }

      const loadedCards: SimpleCard[] = cardsSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SimpleCard, 'id'>) }))
        .filter((c) => !c.isSold);
      setCards(loadedCards);

      const loadedBags = await Promise.all(
        bagsSnap.docs.map(async (d) => {
          const data = d.data() as any;
          const cntSnap = await getCountFromServer(
            collection(firestore, 'luckBags', d.id, 'luckBagPurchases')
          ).catch(() => null);
          return {
            id: d.id,
            ...data,
            participantCount: cntSnap ? cntSnap.data().count : 0,
          } as AdminLuckBagItem;
        })
      );
      setBags(loadedBags);
    } catch (err: any) {
      toast({ variant: 'destructive', title: '載入失敗', description: err?.message });
    } finally {
      setLoading(false);
    }
  }, [firestore, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const persistTemplates = async (nextTemplates: AdminTemplateItem[], successTitle: string) => {
    if (!firestore) return;
    setSavingTemplates(true);
    try {
      await setDoc(
        doc(firestore, 'systemConfig', 'luckyBagTemplates'),
        { templates: nextTemplates, updatedAt: serverTimestamp() },
        { merge: true }
      );
      setTemplates(nextTemplates);
      toast({ title: successTitle });
    } catch (err: any) {
      toast({ variant: 'destructive', title: '模板儲存失敗', description: err?.message });
    } finally {
      setSavingTemplates(false);
    }
  };

  const applyTemplate = (tpl: AdminTemplateItem) => {
    setName(`${tpl.label.split('（')[0]} #01`);
    setTotalParticipants(tpl.totalParticipants);
    setPrice(tpl.price);
    setMaxSpotsPerUser(tpl.maxSpotsPerUser);
    setCloserBonusP(tpl.closerBonusP);
    setDurationHours(tpl.durationHours);
    setFillerPoints(tpl.fillerPoints);
    toast({ title: `已套用「${tpl.label}」`, description: `建議單格保底 ${tpl.fillerPoints} 鑽` });
  };

  const handleSaveCurrentAsTemplate = () => {
    const newTpl: AdminTemplateItem = {
      id: `tpl_${Date.now()}`,
      label: `${name.trim() || '自訂模板'}（${totalParticipants} 格）`,
      totalParticipants,
      price,
      maxSpotsPerUser,
      closerBonusP,
      durationHours,
      fillerPoints,
    };
    setEditingTemplate(newTpl);
  };

  // 計算當前設定的獎項總數與期望值
  const configuredPrizeValues = useMemo(() => {
    const vals: number[] = [];
    if (firstCardId) vals.push(Number(cardsMap.get(firstCardId)?.sellPrice || 0));
    if (secondCardId) vals.push(Number(cardsMap.get(secondCardId)?.sellPrice || 0));
    if (thirdCardId) vals.push(Number(cardsMap.get(thirdCardId)?.sellPrice || 0));
    otherPrizes.forEach((p) => {
      if (p.type === 'points') vals.push(Number(p.points || 0));
      else if (p.cardId) vals.push(Number(cardsMap.get(p.cardId)?.sellPrice || 0));
    });
    return vals;
  }, [firstCardId, secondCardId, thirdCardId, otherPrizes, cardsMap]);

  const economics = useMemo(
    () => calculateLuckBagEconomics(totalParticipants, price, configuredPrizeValues),
    [totalParticipants, price, configuredPrizeValues]
  );

  const remainingToFill = Math.max(0, totalParticipants - configuredPrizeValues.length);

  const handleAutoFillPoints = () => {
    if (remainingToFill <= 0) return;
    const next: OtherPrizeDraft[] = [...otherPrizes];
    for (let i = 0; i < remainingToFill; i++) {
      next.push({
        prizeId: `pts_${Date.now()}_${i}`,
        type: 'points',
        points: Math.max(10, Math.round(fillerPoints)),
      });
    }
    setOtherPrizes(next);
  };

  const occupiedInOtherBags = useMemo(() => {
    const map = new Map<string, string>();
    bags.forEach((bag) => {
      if (bag.id === editingId || bag.status === '已流團退款') return;
      const label = bag.name || bag.id;
      if (bag.prizes?.first) map.set(bag.prizes.first, label);
      if (bag.prizes?.second) map.set(bag.prizes.second, label);
      if (bag.prizes?.third) map.set(bag.prizes.third, label);
      bag.otherPrizes?.forEach((p) => {
        if (p.type !== 'points' && p.cardId) map.set(p.cardId, label);
      });
    });
    return map;
  }, [bags, editingId]);

  const handlePickCard = (card: SimpleCard) => {
    const conflictBag = occupiedInOtherBags.get(card.id);
    if (conflictBag) {
      toast({
        variant: 'destructive',
        title: '此卡已在其他福袋中',
        description: `已被「${conflictBag}」選用，為防止重複售出請改選其他卡片。`,
      });
      return;
    }
    if (occupiedInPools.has(card.id)) {
      toast({
        variant: 'destructive',
        title: '此卡正在一番賞卡池中',
        description: '該卡正於進行中卡池販售，不可重複配置進滿團福袋。',
      });
      return;
    }
    const usedInOtherSlot =
      (pickingSlot !== 'first' && card.id === firstCardId) ||
      (pickingSlot !== 'second' && card.id === secondCardId) ||
      (pickingSlot !== 'third' && card.id === thirdCardId) ||
      otherPrizes.some((p) => p.type === 'card' && p.cardId === card.id);
    if (usedInOtherSlot) {
      toast({
        variant: 'destructive',
        title: '此卡片已配置在本團其他格位',
        description: '同一張實體卡只能對應一個獎項格位。',
      });
      return;
    }

    if (pickingSlot === 'first') {
      setFirstCardId(card.id);
    } else if (pickingSlot === 'second') {
      setSecondCardId(card.id);
    } else if (pickingSlot === 'third') {
      setThirdCardId(card.id);
    } else {
      if (configuredPrizeValues.length >= totalParticipants) {
        toast({ variant: 'destructive', title: '格位已滿', description: `總共只有 ${totalParticipants} 格` });
        return;
      }
      setOtherPrizes((prev) => [
        ...prev,
        { prizeId: `card_${Date.now()}_${prev.length}`, type: 'card', cardId: card.id },
      ]);
    }
  };

  const handleSaveBag = async (publishNow: boolean) => {
    if (!firestore) return;
    if (!name.trim()) {
      toast({ variant: 'destructive', title: '請輸入福袋名稱' });
      return;
    }
    if (!firstCardId) {
      toast({ variant: 'destructive', title: '請至少指定 A 賞（頭獎）卡片' });
      return;
    }
    const assignedCardIds = [
      firstCardId,
      secondCardId,
      thirdCardId,
      ...otherPrizes.filter((p) => p.type === 'card' && p.cardId).map((p) => String(p.cardId)),
    ].filter(Boolean);
    if (new Set(assignedCardIds).size !== assignedCardIds.length) {
      toast({
        variant: 'destructive',
        title: '獎項卡片重複',
        description: '同一張實體卡不可同時放入多個獎項格位，請檢查並更換。',
      });
      return;
    }
    for (const cid of assignedCardIds) {
      const conflictBag = occupiedInOtherBags.get(cid);
      if (conflictBag) {
        toast({
          variant: 'destructive',
          title: '卡片與其他福袋衝突',
          description: `卡片（${cardsMap.get(cid)?.name || cid}）已被「${conflictBag}」選用。`,
        });
        return;
      }
      if (occupiedInPools.has(cid)) {
        toast({
          variant: 'destructive',
          title: '卡片與一番賞卡池衝突',
          description: `卡片（${cardsMap.get(cid)?.name || cid}）目前仍在進行中卡池內。`,
        });
        return;
      }
    }
    if (configuredPrizeValues.length !== totalParticipants) {
      toast({
        variant: 'destructive',
        title: '獎項數與總格數未對齊',
        description: `目前配置 ${configuredPrizeValues.length} 個獎項，需剛好等於 ${totalParticipants} 格（可按「一鍵補滿保底」）`,
      });
      return;
    }

    setSaving(true);
    try {
      const expiresAt =
        durationHours > 0
          ? Timestamp.fromMillis(Date.now() + durationHours * 3600 * 1000)
          : null;

      const payload: Record<string, any> = {
        name: name.trim(),
        totalParticipants,
        price,
        currency: 'diamond',
        maxSpotsPerUser,
        closerBonusP,
        autoDrawOnFull,
        expiresAt,
        status: publishNow ? 'published' : 'draft',
        prizes: {
          first: firstCardId,
          ...(secondCardId ? { second: secondCardId } : {}),
          ...(thirdCardId ? { third: thirdCardId } : {}),
        },
        otherPrizes,
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        await updateDoc(doc(firestore, 'luckBags', editingId), payload);
        toast({ title: '已更新滿團福袋設定' });
      } else {
        await addDoc(collection(firestore, 'luckBags'), {
          ...payload,
          order: bags.length + 1,
          createdAt: serverTimestamp(),
        });
        toast({ title: publishNow ? '已建立並上架滿團福袋' : '已儲存福袋草稿' });
      }

      setEditingId(null);
      setFirstCardId('');
      setSecondCardId('');
      setThirdCardId('');
      setOtherPrizes([]);
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '儲存失敗', description: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleEditBag = (bag: AdminLuckBagItem) => {
    setEditingId(bag.id);
    setName(bag.name || '');
    setTotalParticipants(Math.max(2, Number(bag.totalParticipants || 10)));
    setPrice(Math.max(1, Number(bag.price || 100)));
    setMaxSpotsPerUser(Math.max(0, Number(bag.maxSpotsPerUser ?? 0)));
    setCloserBonusP(Math.max(0, Number(bag.closerBonusP ?? 0)));
    setAutoDrawOnFull(bag.autoDrawOnFull !== false);
    setFirstCardId(bag.prizes?.first || '');
    setSecondCardId(bag.prizes?.second || '');
    setThirdCardId(bag.prizes?.third || '');
    setOtherPrizes(Array.isArray(bag.otherPrizes) ? [...bag.otherPrizes] : []);

    if (bag.expiresAt) {
      const expMs =
        typeof bag.expiresAt?.toMillis === 'function'
          ? bag.expiresAt.toMillis()
          : Date.parse(String(bag.expiresAt));
      if (Number.isFinite(expMs) && expMs > Date.now()) {
        setDurationHours(Math.max(1, Math.round((expMs - Date.now()) / 3600000)));
      } else {
        setDurationHours(24);
      }
    } else {
      setDurationHours(0);
    }

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    toast({ title: `已載入「${bag.name}」至編輯表單` });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setFirstCardId('');
    setSecondCardId('');
    setThirdCardId('');
    setOtherPrizes([]);
  };

  const handleTogglePublish = async (bag: AdminLuckBagItem) => {
    if (!firestore) return;
    const nextStatus: LuckBagStatus = bag.status === 'published' ? 'draft' : 'published';
    try {
      await updateDoc(doc(firestore, 'luckBags', bag.id), { status: nextStatus });
      toast({ title: nextStatus === 'published' ? '已上架開賣' : '已下架為草稿' });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '切換失敗', description: err?.message });
    }
  };

  const handleToggleDrawMode = async (bag: AdminLuckBagItem) => {
    if (!firestore) return;
    const nextAutoDraw = bag.autoDrawOnFull === false;
    try {
      await updateDoc(doc(firestore, 'luckBags', bag.id), { autoDrawOnFull: nextAutoDraw });
      toast({
        title: nextAutoDraw ? '已切換為「滿團自動開獎」' : '已切換為「站長直播開獎」',
      });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '切換失敗', description: err?.message });
    }
  };

  const handleAdminAction = async (bag: AdminLuckBagItem, action: 'draw' | 'refund') => {
    if (!user) return;
    setActionLoadingId(bag.id);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/lucky-bags/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ luckBagId: bag.id, action }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || '操作失敗');
      }
      toast({
        title: action === 'draw' ? '🎉 滿團福袋已開獎完成！' : '💸 已完成流團全額退鑽',
      });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '操作失敗', description: err?.message });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeleteBag = async (bag: AdminLuckBagItem) => {
    if (!firestore) return;
    if (bag.participantCount > 0 && bag.status !== '已流團退款' && bag.status !== '已開獎') {
      toast({ variant: 'destructive', title: '尚有玩家認購', description: '請先執行「流團全額退鑽」後再刪除' });
      return;
    }
    try {
      await deleteDoc(doc(firestore, 'luckBags', bag.id));
      toast({ title: '已刪除福袋' });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '刪除失敗', description: err?.message });
    }
  };

  const cardCategories = useMemo(() => {
    const counts = new Map<string, number>();
    cards.forEach((c) => {
      const key = (c.category || 'other').trim().toLowerCase() || 'other';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [
      { id: 'all', label: '全部', count: cards.length },
      ...Array.from(counts.entries()).map(([id, count]) => ({
        id,
        label: getCategoryLabel(id),
        count,
      })),
    ];
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    const byCat =
      cardCategory === 'all'
        ? cards
        : cards.filter((c) => ((c.category || 'other').trim().toLowerCase() || 'other') === cardCategory);
    const byPrice = byCat.filter((c) => {
      const val = Number(c.sellPrice || 0);
      if (priceFilter === 'low') return val < 500;
      if (priceFilter === 'mid') return val >= 500 && val < 3000;
      if (priceFilter === 'high') return val >= 3000 && val < 10000;
      if (priceFilter === 'vip') return val >= 10000;
      return true;
    });
    const list = q
      ? byPrice.filter((c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
      : byPrice;
    const sorted = [...list].sort((a, b) => {
      const pa = Number(a.sellPrice || 0);
      const pb = Number(b.sellPrice || 0);
      return priceSort === 'desc' ? pb - pa : pa - pb;
    });
    return sorted.slice(0, 60);
  }, [cards, cardSearch, cardCategory, priceFilter, priceSort]);

  return (
    <div className="space-y-6 text-slate-900">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2">
            <Gift className="w-7 h-7 text-amber-500" />
            滿團福袋管理（10～20 格透明團）
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
            一鍵套用 10 / 15 / 20 格標準期望值模板，即時試算返獎率（RTP）與平台毛利，滿團自動密碼學開獎。
          </p>
        </div>
      </div>

      {/* 自訂福袋模板區（可套用、編輯、新增、刪除） */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-black text-slate-600 uppercase tracking-wider">
            福袋快速模板（點擊套用，或點右上角編輯／新增）
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSaveCurrentAsTemplate}
              className="h-8 text-xs font-bold border-amber-300 text-amber-800 hover:bg-amber-50"
            >
              <BookmarkPlus className="w-3.5 h-3.5 mr-1" />
              將目前參數存為模板
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={savingTemplates}
              onClick={() => persistTemplates(DEFAULT_ADMIN_TEMPLATES, '已恢復預設 3 組模板')}
              className="h-8 text-xs text-slate-500"
            >
              恢復預設
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="relative rounded-2xl border border-slate-200 bg-white p-4 hover:border-amber-400 hover:bg-amber-50/40 transition-all shadow-xs group"
            >
              <button
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="w-full text-left cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 pr-14">
                  <span className="font-black text-sm text-slate-900 truncate">{tpl.label}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 font-medium font-mono">
                  {tpl.totalParticipants} 格 · {tpl.price} 鑽 · 保底 {tpl.fillerPoints} 鑽
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  限購 {tpl.maxSpotsPerUser || '不限'} 格 · 關門 +{tpl.closerBonusP} P+
                </p>
              </button>

              <div className="absolute top-3 right-3 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditingTemplate({ ...tpl })}
                  title="編輯模板"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-700 hover:bg-amber-100/70 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {templates.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      persistTemplates(
                        templates.filter((t) => t.id !== tpl.id),
                        '已刪除模板'
                      )
                    }
                    title="刪除模板"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* 左側：建立／編輯表單 + 即時期望值計算機 */}
        <Card className="xl:col-span-7 border-slate-200 bg-white rounded-2xl shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="text-base font-black flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              {editingId ? '編輯滿團福袋' : '建立全新滿團福袋'}
            </CardTitle>
            <CardDescription className="text-xs">
              設定格數與單價後，從右側選擇大獎卡片並補滿剩餘保底格位。
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">福袋名稱</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="h-10 rounded-xl" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">總格數（10 / 15 / 20）</Label>
                <Input
                  type="number"
                  min={2}
                  max={100}
                  value={totalParticipants}
                  onChange={(e) => setTotalParticipants(Math.max(2, Number(e.target.value || 10)))}
                  className="h-10 rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">每格單價（鑽石）</Label>
                <Input
                  type="number"
                  min={10}
                  value={price}
                  onChange={(e) => setPrice(Math.max(1, Number(e.target.value || 100)))}
                  className="h-10 rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">單人限購格數（0 = 不限）</Label>
                <Input
                  type="number"
                  min={0}
                  value={maxSpotsPerUser}
                  onChange={(e) => setMaxSpotsPerUser(Math.max(0, Number(e.target.value || 0)))}
                  className="h-10 rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">關門推手紅利（最後 1 格贈 P+）</Label>
                <Input
                  type="number"
                  min={0}
                  value={closerBonusP}
                  onChange={(e) => setCloserBonusP(Math.max(0, Number(e.target.value || 0)))}
                  className="h-10 rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">募集倒數小時數（0 = 無限）</Label>
                <Input
                  type="number"
                  min={0}
                  value={durationHours}
                  onChange={(e) => setDurationHours(Math.max(0, Number(e.target.value || 0)))}
                  className="h-10 rounded-xl font-mono"
                />
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">開獎模式切換</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoDrawOnFull(true)}
                    className={cn(
                      'rounded-xl border p-3 text-left transition cursor-pointer',
                      autoDrawOnFull
                        ? 'border-emerald-500 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                      <Zap className={cn('w-4 h-4', autoDrawOnFull ? 'text-emerald-600' : 'text-slate-400')} />
                      <span>滿團自動開獎</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">最後一格售出秒開獎並自動發卡</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoDrawOnFull(false)}
                    className={cn(
                      'rounded-xl border p-3 text-left transition cursor-pointer',
                      !autoDrawOnFull
                        ? 'border-amber-500 bg-amber-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                      <Tv className={cn('w-4 h-4', !autoDrawOnFull ? 'text-amber-600' : 'text-slate-400')} />
                      <span>站長直播開獎</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">滿團先鎖定，待您直播按「立即開獎」</p>
                  </button>
                </div>
              </div>
            </div>

            {/* 即時期望值 & 毛利面板 */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-amber-900">
                <span className="inline-flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-amber-600" />
                  即時期望值（EV）與毛利試算
                </span>
                <span className="font-mono">
                  已配置 {configuredPrizeValues.length} / {totalParticipants} 格
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center">
                <div className="rounded-lg bg-white p-2 border border-amber-100">
                  <p className="text-[10px] text-slate-500">滿團總收款</p>
                  <p className="text-sm font-black font-mono text-slate-900">
                    {economics.totalRevenue.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 border border-amber-100">
                  <p className="text-[10px] text-slate-500">單格期望值 EV</p>
                  <p className="text-sm font-black font-mono text-amber-700">
                    {economics.evPerSlot} 鑽
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 border border-amber-100">
                  <p className="text-[10px] text-slate-500">玩家返獎率 RTP</p>
                  <p className="text-sm font-black font-mono text-emerald-700">
                    {economics.rtpPct}%
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 border border-amber-100">
                  <p className="text-[10px] text-slate-500">平台毛利</p>
                  <p
                    className={cn(
                      'text-sm font-black font-mono',
                      economics.grossMargin >= 0 ? 'text-slate-900' : 'text-rose-600'
                    )}
                  >
                    {economics.grossMargin.toLocaleString()} ({economics.grossMarginPct}%)
                  </p>
                </div>
              </div>
            </div>

            {/* 賞別插槽選擇 */}
            <div className="space-y-2.5">
              <Label className="text-xs font-bold text-slate-600">獎項配置（點擊插槽後從右側點選卡片）</Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { key: 'first' as const, label: 'A 賞（頭獎）', id: firstCardId, clear: () => setFirstCardId('') },
                  { key: 'second' as const, label: 'B 賞（二獎）', id: secondCardId, clear: () => setSecondCardId('') },
                  { key: 'third' as const, label: 'C 賞（三獎）', id: thirdCardId, clear: () => setThirdCardId('') },
                ].map((slot) => {
                  const card = slot.id ? cardsMap.get(slot.id) : null;
                  const active = pickingSlot === slot.key;
                  return (
                    <div
                      key={slot.key}
                      onClick={() => setPickingSlot(slot.key)}
                      className={cn(
                        'rounded-xl border p-2.5 cursor-pointer transition-all',
                        active ? 'border-amber-500 bg-amber-50/70' : 'border-slate-200 bg-slate-50/50'
                      )}
                    >
                      <div className="flex items-center justify-between text-[11px] font-black">
                        <span>{slot.label}</span>
                        {card && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              slot.clear();
                            }}
                            className="text-rose-500 hover:underline"
                          >
                            清除
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-700 font-bold truncate mt-1">
                        {card ? `${card.name} ($${Number(card.sellPrice || 0).toLocaleString()})` : '點擊右側選卡'}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* 其他格位＋一鍵補滿保底 */}
              <div className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPickingSlot('other')}
                    className={cn(
                      'text-xs font-black px-2.5 py-1 rounded-lg border cursor-pointer',
                      pickingSlot === 'other'
                        ? 'border-amber-500 bg-amber-100 text-amber-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    )}
                  >
                    其餘格位（{otherPrizes.length}）{pickingSlot === 'other' ? ' · 選卡中' : ''}
                  </button>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="number"
                      min={10}
                      value={fillerPoints}
                      onChange={(e) => setFillerPoints(Number(e.target.value || 100))}
                      className="h-8 w-20 text-xs font-mono"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={remainingToFill <= 0}
                      onClick={handleAutoFillPoints}
                      className="h-8 text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      補滿剩餘 {remainingToFill} 格點數保底
                    </Button>
                  </div>
                </div>

                {otherPrizes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {otherPrizes.map((p, i) => {
                      const c = p.cardId ? cardsMap.get(p.cardId) : null;
                      return (
                        <Badge
                          key={p.prizeId}
                          variant="outline"
                          className="text-[11px] bg-slate-50 flex items-center gap-1 pr-1"
                        >
                          <span>
                            {p.type === 'points'
                              ? `保底 ${p.points} 鑽`
                              : c?.name?.slice(0, 12) || '卡片'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setOtherPrizes((prev) => prev.filter((_, idx) => idx !== i))
                            }
                            className="text-slate-400 hover:text-rose-600 ml-0.5 cursor-pointer"
                          >
                            ×
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button
                type="button"
                disabled={saving}
                onClick={() => handleSaveBag(true)}
                className="flex-1 h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                {editingId ? '更新並上架' : '儲存並立即上架'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => handleSaveBag(false)}
                className="h-11 rounded-xl font-bold"
              >
                {editingId ? '更新為草稿' : '存為草稿'}
              </Button>
              {editingId && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={handleCancelEdit}
                  className="h-11 rounded-xl font-bold text-slate-500"
                >
                  取消編輯
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 右側：卡片挑選器（支援分類 + 價位篩選與排序） */}
        <Card className="xl:col-span-5 border-slate-200 bg-white rounded-2xl shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm font-black">庫存未售卡片庫（{cards.length} 張可用）</CardTitle>
              <button
                type="button"
                onClick={() => setPriceSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg hover:bg-amber-100 cursor-pointer"
              >
                價格 {priceSort === 'desc' ? '高 → 低' : '低 → 高'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {cardCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCardCategory(cat.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer',
                    cardCategory === cat.id
                      ? 'border-amber-400 bg-amber-100 text-amber-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  )}
                >
                  {cat.label} ({cat.count})
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all' as const, label: '全部價位' },
                { id: 'low' as const, label: '$500以下' },
                { id: 'mid' as const, label: '$500–2,999' },
                { id: 'high' as const, label: '$3,000–9,999' },
                { id: 'vip' as const, label: '萬元以上' },
              ].map((pf) => (
                <button
                  key={pf.id}
                  type="button"
                  onClick={() => setPriceFilter(pf.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer',
                    priceFilter === pf.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  )}
                >
                  {pf.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={cardSearch}
                onChange={(e) => setCardSearch(e.target.value)}
                placeholder="搜尋球星／卡片名稱..."
                className="pl-9 h-9 rounded-xl text-xs"
              />
            </div>
          </CardHeader>
          <CardContent className="p-3">
            <div className="grid grid-cols-2 gap-2 max-h-[500px] overflow-y-auto pr-1">
              {filteredCards.map((card) => {
                const isPicked =
                  card.id === firstCardId ||
                  card.id === secondCardId ||
                  card.id === thirdCardId ||
                  otherPrizes.some((p) => p.cardId === card.id);
                const conflictBag = occupiedInOtherBags.get(card.id);
                const isInPool = occupiedInPools.has(card.id);
                const hasConflict = Boolean(conflictBag || isInPool);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handlePickCard(card)}
                    className={cn(
                      'text-left rounded-xl border p-2 transition-all cursor-pointer flex items-center gap-2',
                      isPicked
                        ? 'border-amber-400 bg-amber-50'
                        : hasConflict
                        ? 'border-rose-200 bg-rose-50/40 opacity-65'
                        : 'border-slate-200 hover:border-amber-300 hover:bg-slate-50'
                    )}
                  >
                    {card.imageUrl ? (
                      <img
                        src={card.imageUrl}
                        alt={card.name}
                        className="w-10 h-14 object-contain rounded bg-slate-100 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-14 rounded bg-slate-100 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1 mb-0.5">
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-500">
                          {getCategoryLabel(card.category || 'other')}
                        </span>
                        {conflictBag && (
                          <span className="inline-block rounded bg-rose-100 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-700">
                            他團佔用
                          </span>
                        )}
                        {!conflictBag && isInPool && (
                          <span className="inline-block rounded bg-rose-100 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-700">
                            卡池佔用
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-bold text-slate-800 line-clamp-2 leading-tight">
                        {card.name}
                      </p>
                      <p className="text-[11px] font-black font-mono text-amber-700 mt-1">
                        NT${Number(card.sellPrice || 0).toLocaleString()}
                      </p>
                    </div>
                    {isPicked && <Check className="w-4 h-4 text-amber-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 下方：現有滿團福袋列表 */}
      <Card className="border-slate-200 bg-white rounded-2xl shadow-sm">
        <CardHeader className="border-b border-slate-100 pb-3">
          <CardTitle className="text-base font-black flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            現有滿團福袋列表（{bags.length}）
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">載入中...</div>
          ) : bags.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">尚無滿團福袋，請於上方建立</div>
          ) : (
            <div className="space-y-2.5">
              {bags.map((bag) => (
                <div
                  key={bag.id}
                  className={cn(
                    'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors',
                    editingId === bag.id ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200'
                  )}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-sm text-slate-900">{bag.name}</span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-bold',
                          bag.status === 'published'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : bag.status === '已開獎'
                            ? 'border-amber-200 bg-amber-50 text-amber-700'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        )}
                      >
                        {bag.status === 'published' ? '募集中' : bag.status || '草稿'}
                      </Badge>
                      {bag.status !== '已開獎' && bag.status !== '已流團退款' && (
                        <button
                          type="button"
                          onClick={() => handleToggleDrawMode(bag)}
                          title="點擊切換自動開獎／直播開獎"
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer',
                            bag.autoDrawOnFull === false
                              ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          )}
                        >
                          {bag.autoDrawOnFull === false ? (
                            <>
                              <Tv className="w-3 h-3" /> 直播開獎
                            </>
                          ) : (
                            <>
                              <Zap className="w-3 h-3" /> 自動開獎
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-mono">
                      進度 {bag.participantCount} / {bag.totalParticipants} 格 · 單價 {bag.price} 鑽
                      {bag.closerBonusP ? ` · 關門紅利 +${bag.closerBonusP} P+` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {bag.status !== '已開獎' && bag.status !== '已流團退款' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEditBag(bag)}
                          className="h-8 text-xs font-bold"
                        >
                          <Pencil className="w-3.5 h-3.5 mr-1" /> 編輯
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleTogglePublish(bag)}
                          className="h-8 text-xs font-bold"
                        >
                          {bag.status === 'published' ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5 mr-1" /> 下架
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5 mr-1" /> 上架
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          disabled={
                            actionLoadingId === bag.id ||
                            bag.participantCount < bag.totalParticipants
                          }
                          onClick={() => handleAdminAction(bag, 'draw')}
                          className="h-8 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950"
                        >
                          {bag.autoDrawOnFull === false ? (
                            <>
                              <Tv className="w-3.5 h-3.5 mr-1" /> 直播開獎
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 mr-1" /> 立即開獎
                            </>
                          )}
                        </Button>
                        {bag.participantCount > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actionLoadingId === bag.id}
                            onClick={() => handleAdminAction(bag, 'refund')}
                            className="h-8 text-xs font-bold text-rose-600 border-rose-200 hover:bg-rose-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" /> 流團退鑽
                          </Button>
                        )}
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteBag(bag)}
                      className="h-8 text-xs text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 模板編輯／新增跳窗 */}
      <Dialog open={Boolean(editingTemplate)} onOpenChange={(o) => !o && setEditingTemplate(null)}>
        <DialogContent className="light sm:max-w-md bg-white text-slate-900 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-black text-lg">編輯福袋模板</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              設定後會儲存在雲端，之後可一鍵套用快速開團。
            </DialogDescription>
          </DialogHeader>
          {editingTemplate && (
            <div className="grid grid-cols-2 gap-3 py-2">
              <div className="col-span-2 space-y-1">
                <Label className="text-xs font-bold">模板名稱</Label>
                <Input
                  value={editingTemplate.label}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, label: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">總格數</Label>
                <Input
                  type="number"
                  min={2}
                  value={editingTemplate.totalParticipants}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      totalParticipants: Math.max(2, Number(e.target.value || 10)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">單格單價 (鑽)</Label>
                <Input
                  type="number"
                  min={1}
                  value={editingTemplate.price}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      price: Math.max(1, Number(e.target.value || 100)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">單人限購格數</Label>
                <Input
                  type="number"
                  min={0}
                  value={editingTemplate.maxSpotsPerUser}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      maxSpotsPerUser: Math.max(0, Number(e.target.value || 0)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">關門紅利 (P+)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editingTemplate.closerBonusP}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      closerBonusP: Math.max(0, Number(e.target.value || 0)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">募集倒數 (小時)</Label>
                <Input
                  type="number"
                  min={0}
                  value={editingTemplate.durationHours}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      durationHours: Math.max(0, Number(e.target.value || 0)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">預設保底點數 (鑽)</Label>
                <Input
                  type="number"
                  min={10}
                  value={editingTemplate.fillerPoints}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      fillerPoints: Math.max(10, Number(e.target.value || 100)),
                    })
                  }
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingTemplate(null)}>
              取消
            </Button>
            <Button
              disabled={savingTemplates || !editingTemplate?.label.trim()}
              onClick={async () => {
                if (!editingTemplate) return;
                const exists = templates.some((t) => t.id === editingTemplate.id);
                const next = exists
                  ? templates.map((t) => (t.id === editingTemplate.id ? editingTemplate : t))
                  : [...templates, editingTemplate];
                await persistTemplates(next, exists ? '已更新模板' : '已新增模板');
                setEditingTemplate(null);
              }}
              className="bg-slate-900 text-white font-bold"
            >
              儲存模板
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
