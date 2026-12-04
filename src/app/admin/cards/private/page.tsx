'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCollection, useFirestore, useStorage, useMemoFirebase } from '@/firebase';
import { collection, doc, updateDoc, deleteDoc, serverTimestamp } from '@/lib/audited-firestore';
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
} from 'lucide-react';
import { format } from 'date-fns';

const PRIVATE_VAULT_PIN = '2242';
const SESSION_UNLOCK_KEY = 'pcarder_private_vault_unlocked_v1';
const SPORT_CATEGORIES = ['全部', '籃球', '棒球', '足球', '女孩卡', '女優', 'TCG', '其他'];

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

  const stats = useMemo(() => {
    const list = vaultCards || [];
    const totalValue = list.reduce((sum, c) => {
      const p = Number(c.sellPrice || 0);
      return sum + (Number.isFinite(p) && p > 0 ? p : 0);
    }, 0);
    return { count: list.length, totalValue };
  }, [vaultCards]);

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

  const handleSaveEdit = async () => {
    if (!firestore || !editingCard || isSavingEdit) return;
    if (!editingCard.name?.trim()) {
      toast({ variant: 'destructive', title: '請輸入卡片名稱' });
      return;
    }
    setIsSavingEdit(true);
    try {
      await updateDoc(doc(firestore, 'privateVaultCards', editingCard.id), {
        name: editingCard.name.trim(),
        inventoryCode: editingCard.inventoryCode?.trim() || null,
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
      </div>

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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {filteredCards.map((card) => {
            const createdDate = parseCardDate(card.createdAt);
            return (
              <Card
                key={card.id}
                className="rounded-2xl border-slate-200 bg-white overflow-hidden hover:shadow-md transition-all flex flex-col"
              >
                <div
                  onClick={() => {
                    setPreviewCard(card);
                    setPreviewSide('front');
                  }}
                  className="relative aspect-[3/4] bg-slate-900 cursor-pointer group overflow-hidden"
                >
                  <SafeImage
                    src={card.imageUrl || '/placeholder.png'}
                    alt={card.name}
                    fill
                    className="object-contain p-2 group-hover:scale-105 transition-transform duration-300"
                  />
                  {card.inventoryCode && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-slate-900/85 text-amber-300 text-[10px] font-mono font-bold border border-amber-300/30">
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
                      onValueChange={(v) => setEditingCard({ ...editingCard, category: v })}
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
                  <Label className="text-xs font-bold text-slate-700">庫存代碼</Label>
                  <Input
                    value={editingCard.inventoryCode || ''}
                    onChange={(e) => setEditingCard({ ...editingCard, inventoryCode: e.target.value })}
                    className="h-9 text-xs font-mono bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                    placeholder="選填"
                  />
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
                  disabled={isSavingEdit}
                  className="h-9 text-xs font-black bg-slate-900 hover:bg-slate-800 text-white"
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
