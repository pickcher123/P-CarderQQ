'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { collection, query, where, limit } from 'firebase/firestore';
import {
  Package,
  Truck,
  Copy,
  Check,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Eye,
} from 'lucide-react';
import { useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { useCardTemplatesByIds } from '@/lib/pool-cards-cache';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { SafeImage } from '@/components/safe-image';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type OrderStatus = 'pending' | 'processing' | 'shipped' | 'redeemed' | 'cancelled';

interface ShippedCard {
  cardId: string;
  rarity: string;
  isFoil: boolean;
  category: string;
}

interface ShippingOrder {
  id: string;
  userId: string;
  cardIds: ShippedCard[];
  cardCount: number;
  name: string;
  phone: string;
  address: string;
  status: OrderStatus;
  shippingMethod: '7-11' | '郵寄' | '面交自取';
  createdAt: { seconds: number };
  trackingNumber?: string;
  fee: number;
  redemptionItem?: string;
}

const statusText: Record<string, string> = {
  pending: '待處理',
  processing: '處理中',
  shipped: '已出貨',
  redeemed: '已核銷（無法重複使用）',
  cancelled: '已取消',
};

export function ShippingOrdersTab({ userId }: { userId: string }) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isCancelling, setIsCancelling] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [copiedTrackingId, setCopiedTrackingId] = useState<string | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'done' | 'cancelled'>('all');
  const [previewShippedCard, setPreviewShippedCard] = useState<{
    name: string;
    imageUrl: string;
    backImageUrl?: string;
    rarity?: string;
    tierCode?: string;
    serialNumber?: string;
    orderId: string;
  } | null>(null);
  const [showPreviewBack, setShowPreviewBack] = useState(false);

  const shippingQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'shippingOrders'), where('userId', '==', userId), limit(100));
  }, [firestore, userId]);
  const { data: orders, isLoading, forceRefetch } = useCollection<ShippingOrder>(shippingQuery);

  const sortedOrders = useMemo(
    () => (orders ? [...orders].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)) : []),
    [orders]
  );

  const expandedCardIds = useMemo(() => {
    if (!expandedOrderId) return [];
    const target = sortedOrders.find((o) => o.id === expandedOrderId);
    const rawList = Array.isArray((target as any)?.cardIds) ? (target as any).cardIds : [];
    return Array.from(
      new Set<string>(
        rawList
          .map((c: any) => (typeof c === 'string' ? c : c?.cardId))
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )
    );
  }, [expandedOrderId, sortedOrders]);
  const shippedCardTemplatesMap = useCardTemplatesByIds(firestore, expandedCardIds);

  const statusCounts = useMemo(() => {
    const counts = { all: sortedOrders.length, active: 0, done: 0, cancelled: 0 };
    sortedOrders.forEach((o) => {
      if (o.status === 'pending' || o.status === 'processing') counts.active++;
      else if (o.status === 'shipped' || o.status === 'redeemed' || (o.status as string) === 'completed') counts.done++;
      else if (o.status === 'cancelled') counts.cancelled++;
    });
    return counts;
  }, [sortedOrders]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return sortedOrders;
    if (statusFilter === 'active') return sortedOrders.filter((o) => o.status === 'pending' || o.status === 'processing');
    if (statusFilter === 'done') return sortedOrders.filter((o) => o.status === 'shipped' || o.status === 'redeemed' || (o.status as string) === 'completed');
    return sortedOrders.filter((o) => o.status === 'cancelled');
  }, [sortedOrders, statusFilter]);

  const handleCopyTracking = (orderId: string, tracking: string) => {
    navigator.clipboard.writeText(tracking);
    setCopiedTrackingId(orderId);
    toast({ title: '已複製物流單號', description: tracking });
    setTimeout(() => setCopiedTrackingId(null), 2000);
  };

  const handleTrack711 = (orderId: string, tracking: string) => {
    navigator.clipboard?.writeText(tracking).catch(() => {});
    setCopiedTrackingId(orderId);
    toast({ title: '已複製單號並開啟 7-11 貨態查詢', description: `請於 7-11 查詢頁面貼上單號：${tracking}` });
    setTimeout(() => setCopiedTrackingId(null), 2000);
    window.open('https://eservice.7-11.com.tw/e-tracking/search.aspx', '_blank', 'noopener,noreferrer');
  };

  const handleCancelOrder = async (order: ShippingOrder) => {
    if (!userId || order.status !== 'pending') return;
    setIsCancelling(order.id);
    setConfirmCancelId(null);
    try {
      const { getAuth } = await import('firebase/auth');
      const idToken = await getAuth().currentUser?.getIdToken();
      if (!idToken) throw new Error('請重新登入後再試。');

      const res = await fetch('/api/shipping/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({ orderId: order.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || '取消訂單失敗');
      }
      toast({ title: '訂單已取消', description: '運費與卡片已完整退回您的帳戶與收藏庫。' });
      if (forceRefetch) forceRefetch();
    } catch (e: any) {
      toast({ variant: 'destructive', title: '取消失敗', description: e?.message || '取消訂單失敗' });
    } finally {
      setIsCancelling(null);
    }
  };

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'pending': return 'bg-amber-400/15 text-[#FDE68A] border-amber-300/40';
      case 'processing': return 'bg-cyan-400/15 text-cyan-300 border-cyan-300/35';
      case 'shipped': return 'bg-emerald-400/15 text-emerald-300 border-emerald-400/35';
      case 'completed': return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45';
      case 'cancelled': return 'bg-rose-500/15 text-rose-300 border-rose-400/35';
      default: return 'bg-white/[0.06] text-slate-300 border-white/[0.12]';
    }
  };

  return (
    <div className="overflow-hidden">
      <div className="bg-black/25 border-b border-white/[0.07] py-4 px-5 sm:px-6 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
            <h2 className="text-base sm:text-lg font-bold text-white">出貨管理</h2>
            <span className="hidden sm:inline text-xs text-slate-500">每週一、四出貨</span>
          </div>
          <Button asChild size="sm" variant="outline" className="h-8 px-3 rounded-xl border-amber-300/35 bg-amber-400/[0.08] hover:bg-amber-400/[0.16] text-[#FDE68A] text-xs font-bold shrink-0">
            <Link href="/collection">申請出貨</Link>
          </Button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: '全部' },
            { id: 'active', label: '處理中' },
            { id: 'done', label: '已出貨' },
            { id: 'cancelled', label: '已取消' },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            const cnt = statusCounts[tab.id as keyof typeof statusCounts] || 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer inline-flex items-center gap-1.5 tabular-nums',
                  active
                    ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06]'
                )}
              >
                <span>{tab.label}</span>
                {cnt > 0 && (
                  <span className={cn('text-[10px] font-mono', active ? 'text-[#120d02]/75' : 'text-slate-500')}>
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {isLoading ? (
          <div className="p-5 space-y-3">
            <Skeleton className="h-16 w-full rounded-xl bg-white/[0.04]" />
            <Skeleton className="h-16 w-full rounded-xl bg-white/[0.04]" />
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Truck className="w-7 h-7 text-slate-600 mx-auto" />
            <p className="text-xs font-semibold text-slate-400">暫無出貨紀錄</p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const rawCardList = Array.isArray((order as any).cardIds) ? (order as any).cardIds : [];
            const isExpanded = expandedOrderId === order.id;
            const feeVal = Number((order as any).fee || 0);

            return (
              <div
                key={order.id}
                className="px-5 py-4 hover:bg-white/[0.02] transition-colors space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-white truncate">
                      {order.redemptionItem ? order.redemptionItem : `實體球員卡 × ${order.cardCount} 張`}
                    </span>
                    <Badge variant="outline" className={cn('text-[10px] font-bold px-2 py-0 shrink-0', statusBadgeClass(order.status))}>
                      {statusText[order.status] || order.status}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {rawCardList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer transition"
                      >
                        <span>{isExpanded ? '收起' : '明細'}</span>
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    )}

                    {order.status === 'pending' && !order.redemptionItem && (
                      confirmCancelId === order.id ? (
                        <div className="inline-flex items-center gap-1 bg-rose-950/60 border border-rose-400/40 rounded-lg px-2 py-0.5">
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(order)}
                            disabled={!!isCancelling}
                            className="px-2 py-0.5 text-[11px] bg-rose-500 hover:bg-rose-400 text-white font-bold rounded cursor-pointer"
                          >
                            {isCancelling === order.id ? '...' : '確認取消'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="px-1.5 py-0.5 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                          >
                            保留
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(order.id)}
                          disabled={!!isCancelling}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-400 hover:bg-rose-500/10 border border-rose-400/20 cursor-pointer transition"
                        >
                          取消
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11.5px] text-slate-400">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="font-mono tabular-nums text-slate-500">
                      {order.createdAt?.seconds ? format(new Date(order.createdAt.seconds * 1000), 'MM/dd HH:mm') : '-'}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>{order.shippingMethod || '寄送'}</span>
                    <span className="text-slate-600">·</span>
                    <span className="tabular-nums">{feeVal > 0 ? `${feeVal}💎` : '免運'}</span>
                    {(order as any).name && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-300 truncate max-w-[200px]">
                          {(order as any).name} {(order as any).address ? `(${(order as any).address})` : ''}
                        </span>
                      </>
                    )}
                  </div>

                  {order.trackingNumber && (
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={() => handleCopyTracking(order.id, order.trackingNumber!)}
                        className="inline-flex items-center gap-1 text-[#FDE68A] hover:underline cursor-pointer"
                        title="點擊複製物流單號"
                      >
                        <span>{order.trackingNumber}</span>
                        {copiedTrackingId === order.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 opacity-75" />}
                      </button>
                      {order.shippingMethod === '7-11' && (
                        <button
                          type="button"
                          onClick={() => handleTrack711(order.id, order.trackingNumber!)}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-300/15 hover:bg-amber-300/25 border border-amber-300/35 text-[10px] font-bold text-[#FDE68A] cursor-pointer"
                        >
                          <span>查貨態</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isExpanded && rawCardList.length > 0 && (
                  <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto overscroll-contain pr-1">
                    {rawCardList.map((c: any, idx: number) => {
                      const cid = typeof c === 'string' ? c : c?.cardId;
                      const tpl = cid ? (shippedCardTemplatesMap.get(cid) as any) : null;
                      const displayName = c?.name || tpl?.name || `球員卡 (${String(cid || '').slice(0, 8)})`;
                      const displayImage = c?.imageUrl || tpl?.imageUrl || '';
                      const displayBackImage = c?.backImageUrl || tpl?.backImageUrl || '';
                      const displayRarity = c?.rarity || tpl?.rarity || '';
                      const displayTier = c?.tierCode || '';
                      const displaySerial = c?.serialNumber || '';

                      return (
                        <button
                          key={`${cid || idx}-${idx}`}
                          type="button"
                          onClick={() => {
                            setShowPreviewBack(false);
                            setPreviewShippedCard({
                              name: displayName,
                              imageUrl: displayImage,
                              backImageUrl: displayBackImage || undefined,
                              rarity: displayRarity || undefined,
                              tierCode: displayTier || undefined,
                              serialNumber: displaySerial || undefined,
                              orderId: order.id,
                            });
                          }}
                          className="group flex items-center gap-2.5 p-2 rounded-xl bg-black/35 hover:bg-amber-400/[0.08] border border-white/[0.07] hover:border-amber-300/40 text-left transition cursor-pointer"
                        >
                          <div className="relative w-10 h-13 rounded-md overflow-hidden bg-[#070b14] border border-white/10 shrink-0 flex items-center justify-center">
                            {displayImage ? (
                              <SafeImage
                                src={displayImage}
                                alt={displayName}
                                fill
                                sizes="44px"
                                className="object-contain p-0.5"
                              />
                            ) : (
                              <Package className="w-3.5 h-3.5 text-slate-600" />
                            )}
                          </div>
                          <span className="text-xs font-bold text-slate-200 group-hover:text-[#FDE68A] line-clamp-2 flex-1 leading-snug">
                            {displayName}
                          </span>
                          <Eye className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-300 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <Dialog
        open={Boolean(previewShippedCard)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewShippedCard(null);
            setShowPreviewBack(false);
          }
        }}
      >
        <DialogContent className="w-[calc(100vw-24px)] max-w-md rounded-2xl bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/35 shadow-[0_24px_64px_rgba(0,0,0,0.9)] text-white p-5">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />
          <DialogHeader className="text-left space-y-1 pr-8">
            <DialogTitle className="text-sm sm:text-base font-black text-white leading-snug">
              {previewShippedCard?.name}
            </DialogTitle>
            <DialogDescription className="text-[11px] text-slate-400 font-mono flex items-center gap-2 flex-wrap">
              <span>出貨單號 #{previewShippedCard?.orderId.slice(0, 8).toUpperCase()}</span>
              {previewShippedCard?.serialNumber && (
                <>
                  <span>·</span>
                  <span>#{previewShippedCard.serialNumber}</span>
                </>
              )}
              {previewShippedCard?.rarity && (
                <span className="text-[#FDE68A] uppercase font-bold">{previewShippedCard.rarity}</span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="relative w-full aspect-[3/4] max-h-[58vh] rounded-xl overflow-hidden bg-[#060912] border border-white/[0.08] flex items-center justify-center p-3">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(253,230,138,0.1),transparent_70%)] pointer-events-none" />
            {(showPreviewBack && previewShippedCard?.backImageUrl) || previewShippedCard?.imageUrl ? (
              <SafeImage
                src={(showPreviewBack && previewShippedCard?.backImageUrl) ? previewShippedCard.backImageUrl : (previewShippedCard?.imageUrl || '')}
                alt={previewShippedCard?.name || '出貨卡片'}
                fill
                sizes="(max-width: 640px) 90vw, 420px"
                className="object-contain p-3 relative z-10"
              />
            ) : (
              <div className="text-center space-y-2 text-slate-500">
                <Package className="w-10 h-10 mx-auto opacity-40" />
                <p className="text-xs">暫無此卡片圖片</p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {previewShippedCard?.backImageUrl ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPreviewBack((prev) => !prev)}
                className="h-9 px-3.5 rounded-xl border-amber-300/40 bg-amber-400/10 hover:bg-amber-400/20 text-[#FDE68A] text-xs font-bold gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{showPreviewBack ? '切換回正面' : '翻看卡片背面'}</span>
              </Button>
            ) : (
              <span className="text-[11px] text-slate-500">實體現貨核對無誤</span>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setPreviewShippedCard(null);
                setShowPreviewBack(false);
              }}
              className="h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs cursor-pointer"
            >
              關閉預覽
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
