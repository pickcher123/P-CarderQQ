'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCollection, useFirestore, useStorage, useMemoFirebase } from '@/firebase';
import { collection, doc, updateDoc, deleteDoc, writeBatch, serverTimestamp } from '@/lib/audited-firestore';
import { invalidateAdminCardsCache, useAdminCardsDataset } from '@/lib/admin-cards-cache';
import {
  computeNextSequentialInventoryCode,
  findDuplicateInMemory,
  findInventoryCodeConflicts,
  formatInventoryConflictSummary,
  isAutoSequentialInventoryCode,
  normalizeInventoryCode,
  resolveInventoryPrefix,
} from '@/lib/inventory-code-guard';
import { ref, deleteObject } from 'firebase/storage';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SafeImage } from '@/components/safe-image';
import { useToast } from '@/hooks/use-toast';
import {
  Lock,
  Unlock,
  ArrowLeft,
  Search,
  UploadCloud,
  Trash2,
  Edit,
  Eye,
  EyeOff,
  ShieldCheck,
  Wallet,
  RotateCw,
  Loader2,
  KeyRound,
  Building2,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { format } from 'date-fns';

const PRIVATE_VAULT_PIN = '2242';
const SESSION_UNLOCK_KEY = 'pcarder_private_vault_unlocked_v1';
const SPORT_CATEGORIES = ['全部', '籃球', '棒球', '足球', '美足', 'Marvel', 'Disney', '女孩卡', '女優', 'TCG', '其他'];

interface PrivateVaultCard {
  id: string;
  inventoryCode?: string | null;
  name: string;
  category?: string;
  sellPrice?: number;
  grade?: string;
  rarity?: string;
  cardNumber?: string;
  certNumber?: string | null;
  imageUrl?: string;
  backImageUrl?: string | null;
  description?: string;
  createdAt?: any;
}

function parseCardDate(raw: any): Date | null {
  if (!raw) return null;
  if (typeof raw?.seconds === 'number' && Number.isFinite(raw.seconds)) {
    return new Date(raw.seconds * 1000);
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default function PrivateVaultAdminPage() {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { toast } = useToast();

  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [hideValue, setHideValue] = useState<boolean>(false);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sportFilter, setSportFilter] = useState<string>('全部');
  const [sortBy, setSortBy] = useState<'date-desc' | 'price-desc' | 'price-asc' | 'name-asc'>('date-desc');

  const [previewCard, setPreviewCard] = useState<PrivateVaultCard | null>(null);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');

  const [editingCard, setEditingCard] = useState<PrivateVaultCard | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [deletingCardId, setDeletingCardId] = useState<string | null>(null);
  const [transferCard, setTransferCard] = useState<{ card: PrivateVaultCard; category: string; sellPrice: number } | null>(null);
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBatchProcessing, setIsBatchProcessing] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 30;

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && sessionStorage.getItem(SESSION_UNLOCK_KEY) === 'true') {
        setIsUnlocked(true);
      }
    } catch {}
  }, []);

  // 僅在輸入正確密碼解鎖後才查詢私密卡庫獨立集合 `privateVaultCards`
  const vaultQuery = useMemoFirebase(
    () => (firestore && isUnlocked ? collection(firestore, 'privateVaultCards') : null),
    [firestore, isUnlocked]
  );
  const { data: vaultCards, isLoading } = useCollection<PrivateVaultCard>(vaultQuery);

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === PRIVATE_VAULT_PIN) {
      setIsUnlocked(true);
      setPinError('');
      setPinInput('');
      try {
        sessionStorage.setItem(SESSION_UNLOCK_KEY, 'true');
      } catch {}
    } else {
      setPinError('密碼錯誤，請重新輸入。');
      setPinInput('');
    }
  };

  const handleLockVault = () => {
    setIsUnlocked(false);
    try {
      sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    } catch {}
    toast({ title: '私密卡庫已上鎖', description: '下次進入需重新輸入密碼。' });
  };

  const { allCards: companyAllCards } = useAdminCardsDataset(isUnlocked ? firestore : null);

  const allUsedInventoryCodes = useMemo(() => {
    const set = new Set<string>();
    (companyAllCards || []).forEach((c: any) => {
      const code = normalizeInventoryCode(c?.inventoryCode);
      if (code) set.add(code);
    });
    (vaultCards || []).forEach((c) => {
      if (editingCard?.id && c.id === editingCard.id) return;
      const code = normalizeInventoryCode(c.inventoryCode);
      if (code) set.add(code);
    });
    return set;
  }, [companyAllCards, vaultCards, editingCard?.id]);

  const computeAutoCodeForPrivateCategory = (category: string, currentCode?: string | null, force = false) => {
    const normCurrent = normalizeInventoryCode(currentCode);
    const targetPrefix = resolveInventoryPrefix(category);
    if (!force && normCurrent) {
      const isAuto = isAutoSequentialInventoryCode(normCurrent);
      const hasConflict = allUsedInventoryCodes.has(normCurrent);
      const prefixMatches = new RegExp(`^${targetPrefix}\\d{4,}$`).test(normCurrent);
      if (!hasConflict && (!isAuto || prefixMatches)) {
        return normCurrent;
      }
    }
    return computeNextSequentialInventoryCode(category, allUsedInventoryCodes);
  };

  const editingCodeConflict = useMemo(() => {
    if (!editingCard?.inventoryCode) return null;
    const privHit = findDuplicateInMemory(editingCard.inventoryCode, vaultCards, editingCard.id);
    if (privHit) return { ...privHit, where: '私密卡庫' };
    const pubHit = findDuplicateInMemory(editingCard.inventoryCode, companyAllCards);
    if (pubHit) return { ...pubHit, where: '公司主卡庫' };
    return null;
  }, [editingCard?.inventoryCode, editingCard?.id, vaultCards, companyAllCards]);

  const stats = useMemo(() => {
    const list = vaultCards || [];
    const totalValue = list.reduce((sum, c) => {
      const p = Number(c.sellPrice || 0);
      return sum + (Number.isFinite(p) && p > 0 ? p : 0);
    }, 0);
    return { count: list.length, totalValue };
  }, [vaultCards]);

  // 各運動／分類張數與總估值統計（依總金額由高到低排序）
  const categoryStats = useMemo(() => {
    const list = vaultCards || [];
    const map = new Map<string, { category: string; count: number; totalValue: number }>();
    for (const c of list) {
      const cat = (c.category || '其他').trim() || '其他';
      const price = Number(c.sellPrice || 0);
      const validPrice = Number.isFinite(price) && price > 0 ? price : 0;
      const existing = map.get(cat);
      if (existing) {
        existing.count += 1;
        existing.totalValue += validPrice;
      } else {
        map.set(cat, { category: cat, count: 1, totalValue: validPrice });
      }
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        percent: stats.totalValue > 0 ? Math.round((item.totalValue / stats.totalValue) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.totalValue - a.totalValue || b.count - a.count);
  }, [vaultCards, stats.totalValue]);

  const filteredCards = useMemo(() => {
    let list = [...(vaultCards || [])];
    if (sportFilter !== '全部') {
      list = list.filter((c) => (c.category || '其他') === sportFilter);
    }
    const kw = searchTerm.trim().toLowerCase();
    if (kw) {
      list = list.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(kw) ||
          (c.inventoryCode || '').toLowerCase().includes(kw) ||
          (c.description || '').toLowerCase().includes(kw) ||
          (c.certNumber || '').toLowerCase().includes(kw)
      );
    }
    list.sort((a, b) => {
      if (sortBy === 'price-desc') return Number(b.sellPrice || 0) - Number(a.sellPrice || 0);
      if (sortBy === 'price-asc') return Number(a.sellPrice || 0) - Number(b.sellPrice || 0);
      if (sortBy === 'name-asc') return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
      const da = parseCardDate(a.createdAt)?.getTime() || 0;
      const db = parseCardDate(b.createdAt)?.getTime() || 0;
      return db - da;
    });
    return list;
  }, [vaultCards, sportFilter, searchTerm, sortBy]);

  useEffect(() => {
    setCurrentPage(1);
  }, [sportFilter, searchTerm, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredCards.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedCards = useMemo(
    () => filteredCards.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredCards, safePage]
  );

  const toggleSelectCard = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectPage = () => {
    const pageIds = paginatedCards.map((c) => c.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const handleBatchTransferToCompany = async () => {
    if (!firestore || selectedIds.size === 0 || isBatchProcessing) return;
    const targets = (vaultCards || []).filter((c) => selectedIds.has(c.id));
    if (targets.length === 0) return;
    if (typeof window !== 'undefined' && !window.confirm(`確定要將已勾選的 ${targets.length} 張私密卡片批次轉移至公司主卡庫嗎？`)) {
      return;
    }
    setIsBatchProcessing(true);
    try {
      const conflicts = await findInventoryCodeConflicts(
        firestore,
        targets.map((c) => ({
          code: c.inventoryCode,
          excludeDocId: c.id,
          excludeCollection: 'privateVaultCards',
          label: c.name,
        })),
        { knownAllCards: companyAllCards || [], knownPrivateCards: vaultCards || [] }
      );
      if (conflicts.length > 0) {
        toast({
          variant: 'destructive',
          title: '庫存編號重複，無法轉移',
          description: formatInventoryConflictSummary(conflicts),
        });
        setIsBatchProcessing(false);
        return;
      }

      // 每張卡需 2 筆寫入（set allCards + delete privateVaultCards），每批 200 張 = 400 寫入安全低於 500 上限
      for (let i = 0; i < targets.length; i += 200) {
        const chunk = targets.slice(i, i + 200);
        const batch = writeBatch(firestore);
        for (const card of chunk) {
          const newRef = doc(collection(firestore, 'allCards'));
          batch.set(newRef, {
            name: card.name?.trim() || '未命名卡片',
            inventoryCode: normalizeInventoryCode(card.inventoryCode) || null,
            category: card.category || '其他',
            sellPrice: Math.max(0, Number(card.sellPrice) || 0),
            grade: card.grade || 'RAW',
            rarity: card.rarity || 'rare',
            cardNumber: card.cardNumber || '',
            certNumber: card.certNumber || null,
            imageUrl: card.imageUrl || '',
            backImageUrl: card.backImageUrl || null,
            description: card.description || '',
            isSold: false,
            isRecycled: false,
            status: 'available',
            source: 'private-vault-transfer',
            createdAt: serverTimestamp(),
            transferredFromPrivateAt: serverTimestamp(),
          });
          batch.delete(doc(firestore, 'privateVaultCards', card.id));
        }
        await batch.commit();
      }
      invalidateAdminCardsCache();
      setSelectedIds(new Set());
      toast({ title: '批次轉移成功', description: `已將 ${targets.length} 張卡片移入公司主卡庫。` });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '批次轉移失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsBatchProcessing(false);
    }
  };

  const handleBatchDelete = async () => {
    if (!firestore || selectedIds.size === 0 || isBatchProcessing) return;
    const targets = (vaultCards || []).filter((c) => selectedIds.has(c.id));
    if (targets.length === 0) return;
    if (typeof window !== 'undefined' && !window.confirm(`確定要永久刪除已勾選的 ${targets.length} 張私密卡片嗎？此操作無法復原。`)) {
      return;
    }
    setIsBatchProcessing(true);
    try {
      for (let i = 0; i < targets.length; i += 400) {
        const chunk = targets.slice(i, i + 400);
        const batch = writeBatch(firestore);
        for (const card of chunk) {
          batch.delete(doc(firestore, 'privateVaultCards', card.id));
        }
        await batch.commit();
      }
      setSelectedIds(new Set());
      toast({ title: '批次刪除完成', description: `已從私密卡庫移除 ${targets.length} 張卡片。` });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '批次刪除失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsBatchProcessing(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!firestore || !editingCard || isSavingEdit) return;
    if (!editingCard.name?.trim()) {
      toast({ variant: 'destructive', title: '請輸入卡片名稱' });
      return;
    }
    const normalizedCode = normalizeInventoryCode(editingCard.inventoryCode);
    setIsSavingEdit(true);
    try {
      if (normalizedCode) {
        const conflicts = await findInventoryCodeConflicts(
          firestore,
          [
            {
              code: normalizedCode,
              excludeDocId: editingCard.id,
              excludeCollection: 'privateVaultCards',
              label: editingCard.name,
            },
          ],
          { knownAllCards: companyAllCards || [], knownPrivateCards: vaultCards || [] }
        );
        if (conflicts.length > 0) {
          toast({
            variant: 'destructive',
            title: '庫存編號重複，無法儲存',
            description: formatInventoryConflictSummary(conflicts),
          });
          setIsSavingEdit(false);
          return;
        }
      }
      await updateDoc(doc(firestore, 'privateVaultCards', editingCard.id), {
        name: editingCard.name.trim(),
        inventoryCode: normalizedCode || null,
        category: editingCard.category || '籃球',
        sellPrice: Math.max(0, Number(editingCard.sellPrice) || 0),
        grade: editingCard.grade?.trim() || 'RAW',
        description: editingCard.description?.trim() || '',
        updatedAt: serverTimestamp(),
      });
      setEditingCard(null);
      toast({ title: '已更新私密卡片資訊' });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '更新失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteCard = async (card: PrivateVaultCard) => {
    if (!firestore || deletingCardId) return;
    if (typeof window !== 'undefined' && !window.confirm(`確定要從私密卡庫永久刪除「${card.name}」嗎？`)) {
      return;
    }
    setDeletingCardId(card.id);
    try {
      if (storage) {
        if (card.imageUrl && card.imageUrl.includes('firebasestorage.googleapis.com')) {
          await deleteObject(ref(storage, card.imageUrl)).catch(() => {});
        }
        if (card.backImageUrl && card.backImageUrl.includes('firebasestorage.googleapis.com')) {
          await deleteObject(ref(storage, card.backImageUrl)).catch(() => {});
        }
      }
      await deleteDoc(doc(firestore, 'privateVaultCards', card.id));
      toast({ title: '已從私密卡庫移除' });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '刪除失敗', description: err?.message || '請稍後再試' });
    } finally {
      setDeletingCardId(null);
    }
  };

  // 將私人卡片原子轉移至公司主卡庫（allCards）並從 privateVaultCards 移除（保留原圖檔不刪 Storage）
  const handleConfirmTransferToCompany = async () => {
    if (!firestore || !transferCard || isTransferring) return;
    const { card, category, sellPrice } = transferCard;
    setIsTransferring(true);
    try {
      const normalizedCode = normalizeInventoryCode(card.inventoryCode);
      if (normalizedCode) {
        const conflicts = await findInventoryCodeConflicts(
          firestore,
          [
            {
              code: normalizedCode,
              excludeDocId: card.id,
              excludeCollection: 'privateVaultCards',
              label: card.name,
            },
          ],
          { knownAllCards: companyAllCards || [], knownPrivateCards: vaultCards || [] }
        );
        if (conflicts.length > 0) {
          toast({
            variant: 'destructive',
            title: '庫存編號重複，無法轉移至主卡庫',
            description: formatInventoryConflictSummary(conflicts),
          });
          setIsTransferring(false);
          return;
        }
      }
      const batch = writeBatch(firestore);
      const newCompanyCardRef = doc(collection(firestore, 'allCards'));
      batch.set(newCompanyCardRef, {
        name: card.name?.trim() || '未命名卡片',
        inventoryCode: normalizedCode || null,
        category: category || card.category || '其他',
        sellPrice: Math.max(0, Number(sellPrice) || 0),
        grade: card.grade || 'RAW',
        rarity: card.rarity || 'rare',
        cardNumber: card.cardNumber || '',
        certNumber: card.certNumber || null,
        imageUrl: card.imageUrl || '',
        backImageUrl: card.backImageUrl || null,
        description: card.description || '',
        isSold: false,
        isRecycled: false,
        status: 'available',
        source: 'private-vault-transfer',
        createdAt: serverTimestamp(),
        transferredFromPrivateAt: serverTimestamp(),
      });
      batch.delete(doc(firestore, 'privateVaultCards', card.id));
      await batch.commit();
      invalidateAdminCardsCache();
      setTransferCard(null);
      toast({
        title: '已轉移至公司卡庫',
        description: `「${card.name}」已移入公司【${category || '其他'}】卡庫，可立即配置至卡池或拼卡。`,
      });
    } catch (err: any) {
      console.error(err);
      toast({
        variant: 'destructive',
        title: '轉移失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsTransferring(false);
    }
  };

  // 未解鎖畫面：暗黑曜石 × 香檳金密碼驗證閘門
  if (!isUnlocked) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <div className="relative w-full max-w-md rounded-2xl bg-[#0a0f1c] border border-white/[0.1] border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-7 sm:p-8 text-white overflow-hidden">
          <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-56 h-24 bg-amber-400/10 blur-2xl pointer-events-none" />

          <div className="relative flex flex-col items-center text-center space-y-3 mb-6">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-amber-300/40 flex items-center justify-center">
              <Lock className="w-6 h-6 text-[#FDE68A]" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">私密卡庫（個人典藏）</h1>
              <p className="text-xs text-slate-400 mt-1">
                此區域與全站完全隔離，請輸入專屬密碼以解鎖檢視。
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockSubmit} className="space-y-4 relative">
            <div className="space-y-1.5">
              <Label htmlFor="vault-pin" className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#FDE68A]" />
                <span>輸入存取密碼</span>
              </Label>
              <Input
                id="vault-pin"
                type="password"
                inputMode="numeric"
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  if (pinError) setPinError('');
                }}
                placeholder="請輸入密碼..."
                className="h-11 rounded-xl bg-black/40 border-white/[0.12] focus-visible:ring-amber-300/60 text-center text-lg font-mono tracking-[0.4em] text-white"
              />
              {pinError && (
                <p className="text-xs font-bold text-rose-400 text-center pt-1">{pinError}</p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-sm"
              >
                <Unlock className="w-4 h-4 mr-1.5" />
                解鎖進入私密卡庫
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => router.push('/admin/cards')}
                className="w-full h-9 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.05] text-xs font-bold"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                返回卡片資產管理
              </Button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push('/admin/cards')}
              className="h-8 px-2 text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4 mr-1" />
              返回卡片總管
            </Button>
            <Badge className="bg-slate-900 text-amber-300 border border-amber-300/40 text-[10px] font-black">
              <Lock className="w-3 h-3 mr-1" /> 個人私密隔離
            </Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2.5">
            <span>私密卡庫（個人收藏）</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>獨立存放於專屬私密空間，前台與後台所有卡池、拚卡、福袋與團拆皆無法檢視或調動此區卡片。</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            className="h-9 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-white font-black text-xs shadow-sm"
          >
            <Link href="/admin/cards/scanner">
              <UploadCloud className="w-4 h-4 mr-1.5" />
              掃描上傳私人卡
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleLockVault}
            className="h-9 rounded-xl border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs gap-1.5"
          >
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>立即上鎖</span>
          </Button>
        </div>
      </div>

      {/* Vault Value Summary */}
      <div className="rounded-2xl bg-[#0a0f1c] border border-amber-300/35 p-5 sm:p-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center shrink-0">
            <Wallet className="w-6 h-6 text-[#FDE68A]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-amber-200/90">私密卡庫總估值</span>
              <button
                type="button"
                onClick={() => setHideValue((v) => !v)}
                className="text-slate-400 hover:text-amber-200 transition-colors"
                title={hideValue ? '顯示金額' : '隱藏金額'}
              >
                {hideValue ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
              {isLoading ? (
                <Skeleton className="h-8 w-40 bg-white/10" />
              ) : (
                <>
                  <span className="text-2xl sm:text-3xl font-black font-code text-[#FDE68A] tabular-nums">
                    {hideValue ? 'NT$ ••••••' : `NT$ ${stats.totalValue.toLocaleString()}`}
                  </span>
                  <span className="text-xs font-bold text-slate-300 tabular-nums">
                    （共 {stats.count.toLocaleString()} 張個人私藏卡）
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 各運動分類統計儀表板 */}
      {!isLoading && categoryStats.length > 0 && (
        <div className="rounded-2xl bg-[#0a0f1c] border border-white/[0.08] p-4 sm:p-5 text-white shadow-lg space-y-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
              <BarChart3 className="w-4 h-4 text-[#FDE68A]" />
              <h2 className="text-sm font-black text-white tracking-tight">各運動分類資產統計儀表板</h2>
            </div>
            <span className="text-[11px] text-slate-400">
              點擊分類卡片可快速篩選{sportFilter !== '全部' ? `（目前篩選：${sportFilter}）` : ''}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {categoryStats.map((item) => {
              const isSelected = sportFilter === item.category;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => setSportFilter(isSelected ? '全部' : item.category)}
                  className={`text-left rounded-xl p-3 border transition-all cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-amber-400/[0.12] border-amber-300/60 shadow-[0_0_20px_rgba(251,191,36,0.12)]'
                      : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs font-black ${isSelected ? 'text-[#FDE68A]' : 'text-slate-100'}`}>
                      {item.category}
                    </span>
                    <span className="text-[11px] font-bold font-code text-slate-300 bg-black/40 border border-white/10 px-2 py-0.5 rounded-full tabular-nums">
                      {item.count.toLocaleString()} 張
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-1">
                    <span className="text-sm sm:text-base font-black font-code text-[#FDE68A] tabular-nums truncate">
                      {hideValue ? 'NT$ •••' : `NT$ ${item.totalValue.toLocaleString()}`}
                    </span>
                    <span className="text-[10px] font-code font-bold text-slate-400 tabular-nums shrink-0">
                      {item.percent}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 transition-all duration-300"
                      style={{ width: `${Math.max(4, Math.min(100, item.percent))}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold text-slate-600">
          <span className="tabular-nums">
            第 {safePage} / {totalPages} 頁（共 {filteredCards.length.toLocaleString()} 張）
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-8 rounded-xl bg-white border-slate-300 text-slate-700"
            >
              <ChevronLeft className="w-4 h-4 mr-1" /> 上一頁
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 rounded-xl bg-white border-slate-300 text-slate-700"
            >
              下一頁 <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="搜尋卡片名稱、編號、鑑定號碼或個人備註..."
            className="h-10 pl-9 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold"
          />
        </div>

        <Select value={sportFilter} onValueChange={setSportFilter}>
          <SelectTrigger className="w-[120px] h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="light bg-white text-slate-900 border-slate-200 shadow-xl">
            {SPORT_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c} className="text-xs font-bold">
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
          <SelectTrigger className="w-[140px] h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="light bg-white text-slate-900 border-slate-200 shadow-xl">
            <SelectItem value="date-desc" className="text-xs font-bold">最新入庫優先</SelectItem>
            <SelectItem value="price-desc" className="text-xs font-bold">估值高到低</SelectItem>
            <SelectItem value="price-asc" className="text-xs font-bold">估值低到高</SelectItem>
            <SelectItem value="name-asc" className="text-xs font-bold">名稱排序</SelectItem>
          </SelectContent>
        </Select>

        {paginatedCards.length > 0 && (
          <Button
            type="button"
            variant="outline"
            onClick={handleToggleSelectPage}
            className="h-10 rounded-xl border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs"
          >
            {paginatedCards.every((c) => selectedIds.has(c.id)) ? '取消全選本頁' : '全選本頁'}
          </Button>
        )}
      </div>

      {/* 批次操作列 */}
      {selectedIds.size > 0 && (
        <div className="sticky top-2 z-30 rounded-2xl bg-[#0a0f1c] border border-amber-300/45 p-3 sm:px-5 text-white shadow-xl flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-[#FDE68A] font-mono font-black tabular-nums">
              已選取 {selectedIds.size} 張
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-400 hover:text-white underline text-[11px] cursor-pointer"
            >
              取消選取
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isBatchProcessing}
              onClick={handleBatchTransferToCompany}
              className="h-8 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black gap-1.5"
            >
              {isBatchProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Building2 className="w-3.5 h-3.5" />}
              <span>批次轉移至公司 ({selectedIds.size})</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={isBatchProcessing}
              onClick={handleBatchDelete}
              className="h-8 rounded-xl text-xs font-black gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>批次刪除</span>
            </Button>
          </div>
        </div>
      )}

      {/* Cards Grid */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-16 px-4 text-center space-y-3">
          <Lock className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-black text-slate-700">
            {stats.count === 0 ? '私密卡庫目前還沒有卡片' : '找不到符合搜尋條件的私密卡片'}
          </p>
          <p className="text-xs text-slate-400">
            前往掃描器上傳卡片後，於最後步驟點選「加入私人卡庫」即可安全收錄於此。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {paginatedCards.map((card) => {
            const createdDate = parseCardDate(card.createdAt);
            const isSelected = selectedIds.has(card.id);
            return (
              <Card
                key={card.id}
                className={`rounded-2xl bg-white overflow-hidden hover:shadow-md transition-all flex flex-col ${
                  isSelected ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-slate-200'
                }`}
              >
                <div
                  onClick={() => {
                    setPreviewCard(card);
                    setPreviewSide('front');
                  }}
                  className="relative aspect-[3/4] bg-slate-900 cursor-pointer group overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectCard(card.id);
                    }}
                    className={`absolute top-2 left-2 z-20 w-6 h-6 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-amber-400 border-amber-300 text-slate-950 shadow'
                        : 'bg-black/60 border-white/40 text-transparent hover:border-white'
                    }`}
                    title="勾選批次操作"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </button>
                  <SafeImage
                    src={card.imageUrl || '/placeholder.png'}
                    alt={card.name}
                    fill
                    className="object-contain p-2 group-hover:scale-105 transition-transform duration-300"
                  />
                  {card.inventoryCode && (
                    <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-slate-900/85 text-amber-300 text-[10px] font-mono font-bold border border-amber-300/30">
                      {card.inventoryCode}
                    </span>
                  )}
                  {card.backImageUrl && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold">
                      雙面
                    </span>
                  )}
                </div>

                <CardContent className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                        {card.category || '其他'}
                      </Badge>
                      {createdDate && (
                        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                          {format(createdDate, 'yyyy/MM/dd')}
                        </span>
                      )}
                    </div>
                    <h3 className="text-xs font-black text-slate-900 line-clamp-2 leading-snug" title={card.name}>
                      {card.name}
                    </h3>
                    {card.description && (
                      <p className="text-[10px] text-slate-500 line-clamp-1">{card.description}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                    <span className="text-sm font-black font-code text-amber-700 tabular-nums">
                      {hideValue ? 'NT$ •••' : `NT$ ${Number(card.sellPrice || 0).toLocaleString()}`}
                    </span>
                    <div className="flex items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setTransferCard({
                            card,
                            category: card.category || '其他',
                            sellPrice: Number(card.sellPrice || 0),
                          })
                        }
                        className="h-7 w-7 text-slate-500 hover:text-blue-600"
                        title="轉移至公司卡庫"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setEditingCard(card)}
                        className="h-7 w-7 text-slate-500 hover:text-slate-900"
                        title="編輯"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={deletingCardId === card.id}
                        onClick={() => handleDeleteCard(card)}
                        className="h-7 w-7 text-slate-400 hover:text-rose-600"
                        title="刪除"
                      >
                        {deletingCardId === card.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold text-slate-600">
            <span className="tabular-nums">
              第 {safePage} / {totalPages} 頁（共 {filteredCards.length.toLocaleString()} 張）
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-8 rounded-xl bg-white border-slate-300 text-slate-700"
              >
                <ChevronLeft className="w-4 h-4 mr-1" /> 上一頁
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 rounded-xl bg-white border-slate-300 text-slate-700"
              >
                下一頁 <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
        </div>
      )}

      {/* 放大檢視正反面 Dialog */}
      <Dialog open={Boolean(previewCard)} onOpenChange={(open) => { if (!open) setPreviewCard(null); }}>
        <DialogContent className="max-w-xl bg-[#0a0f1c] text-white border-white/15 rounded-2xl">
          {previewCard && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-black text-white pr-6">{previewCard.name}</DialogTitle>
                <DialogDescription className="text-xs text-slate-400">
                  估值：NT$ {Number(previewCard.sellPrice || 0).toLocaleString()}
                  {previewCard.inventoryCode ? ` · 代碼：${previewCard.inventoryCode}` : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="relative aspect-[3/4] max-h-[60vh] mx-auto w-full bg-black/50 rounded-xl overflow-hidden border border-white/10">
                <SafeImage
                  src={(previewSide === 'back' && previewCard.backImageUrl ? previewCard.backImageUrl : previewCard.imageUrl) || '/placeholder.png'}
                  alt={previewCard.name}
                  fill
                  className="object-contain p-2"
                />
              </div>
              {previewCard.backImageUrl && (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setPreviewSide((s) => (s === 'front' ? 'back' : 'front'))}
                    className="rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>切換檢視{previewSide === 'front' ? '背面' : '正面'}</span>
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 轉移至公司卡庫 Dialog */}
      <Dialog open={Boolean(transferCard)} onOpenChange={(open) => { if (!open && !isTransferring) setTransferCard(null); }}>
        <DialogContent className="light max-w-md bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl">
          {transferCard && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span>轉移卡片至公司卡庫</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  轉移後此卡片將加入公司主卡庫（可上架至卡池、拼卡或福袋），並從私人空間移除。
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 py-2">
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-slate-200 shrink-0">
                    <SafeImage
                      src={transferCard.card.imageUrl || '/placeholder.png'}
                      alt={transferCard.card.name}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-slate-900 line-clamp-2">{transferCard.card.name}</p>
                    {transferCard.card.inventoryCode && (
                      <p className="text-[10px] font-mono text-slate-500 mt-0.5">代碼：{transferCard.card.inventoryCode}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">公司卡庫分類</Label>
                    <Select
                      value={transferCard.category}
                      onValueChange={(v) => setTransferCard({ ...transferCard, category: v })}
                    >
                      <SelectTrigger className="h-9 text-xs font-bold bg-white border-slate-300 text-slate-900">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="light bg-white text-slate-900 border-slate-200 shadow-xl">
                        {SPORT_CATEGORIES.filter((c) => c !== '全部').map((c) => (
                          <SelectItem key={c} value={c} className="text-xs font-bold">
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">公司售價 (鑽石)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={transferCard.sellPrice}
                      onChange={(e) => setTransferCard({ ...transferCard, sellPrice: Number(e.target.value) })}
                      className="h-9 text-xs font-mono font-bold bg-white border-slate-300 text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={isTransferring}
                  onClick={() => setTransferCard(null)}
                  className="h-9 text-xs font-bold bg-white border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                >
                  取消
                </Button>
                <Button
                  onClick={handleConfirmTransferToCompany}
                  disabled={isTransferring}
                  className="h-9 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isTransferring ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Building2 className="w-3.5 h-3.5 mr-1" />}
                  確認轉移至公司
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 編輯私密卡片 Dialog */}
      <Dialog open={Boolean(editingCard)} onOpenChange={(open) => { if (!open) setEditingCard(null); }}>
        <DialogContent className="light max-w-md bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl">
          {editingCard && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-black text-slate-900">編輯私密卡片</DialogTitle>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">卡片名稱</Label>
                  <Input
                    value={editingCard.name}
                    onChange={(e) => setEditingCard({ ...editingCard, name: e.target.value })}
                    className="h-9 text-xs font-bold bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">估價 (NT$)</Label>
                    <Input
                      type="number"
                      value={editingCard.sellPrice ?? 0}
                      onChange={(e) => setEditingCard({ ...editingCard, sellPrice: Number(e.target.value) })}
                      className="h-9 text-xs font-mono font-bold bg-white border-slate-300 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">分類</Label>
                    <Select
                      value={editingCard.category || '籃球'}
                      onValueChange={(v) =>
                        setEditingCard((prev) =>
                          prev
                            ? {
                                ...prev,
                                category: v,
                                inventoryCode: computeAutoCodeForPrivateCategory(v, prev.inventoryCode),
                              }
                            : prev
                        )
                      }
                    >
                      <SelectTrigger className="h-9 text-xs font-bold bg-white border-slate-300 text-slate-900">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="light bg-white text-slate-900 border-slate-200 shadow-xl">
                        {SPORT_CATEGORIES.filter((c) => c !== '全部').map((c) => (
                          <SelectItem key={c} value={c} className="text-xs font-bold">
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label className={`text-xs font-bold ${editingCodeConflict ? 'text-rose-600' : 'text-slate-700'}`}>
                      庫存代碼
                    </Label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCard((prev) =>
                          prev
                            ? {
                                ...prev,
                                inventoryCode: computeAutoCodeForPrivateCategory(prev.category || '籃球', prev.inventoryCode, true),
                              }
                            : prev
                        )
                      }
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      自動取號 ({resolveInventoryPrefix(editingCard.category || '籃球')}4碼)
                    </button>
                  </div>
                  <Input
                    value={editingCard.inventoryCode || ''}
                    onChange={(e) => setEditingCard({ ...editingCard, inventoryCode: e.target.value.toUpperCase() })}
                    className={`h-9 text-xs font-mono text-slate-900 placeholder:text-slate-400 ${
                      editingCodeConflict ? 'bg-rose-50 border-2 border-rose-500 text-rose-900' : 'bg-white border-slate-300'
                    }`}
                    placeholder="例如 BK0001"
                  />
                  {editingCodeConflict && (
                    <p className="text-[11px] font-bold text-rose-600">
                      ⚠️ 編號「{editingCodeConflict.code}」已被{editingCodeConflict.where}「{editingCodeConflict.name}」使用，不可重複！
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">個人備註</Label>
                  <Textarea
                    value={editingCard.description || ''}
                    onChange={(e) => setEditingCard({ ...editingCard, description: e.target.value })}
                    className="text-xs min-h-[72px] bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                    placeholder="例如：購入價格、卡展入手來源..."
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setEditingCard(null)}
                  className="h-9 text-xs font-bold bg-white border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                >
                  取消
                </Button>
                <Button
                  onClick={handleSaveEdit}
                  disabled={isSavingEdit || Boolean(editingCodeConflict)}
                  className="h-9 text-xs font-black bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
                >
                  {isSavingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                  儲存變更
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
