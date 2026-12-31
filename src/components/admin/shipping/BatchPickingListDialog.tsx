'use client';

import React, { useMemo, useState } from 'react';
import { Printer, Check, Package, Search, X, ClipboardList, Download } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SafeImage } from '@/components/safe-image';
import { downloadCsv } from '@/lib/admin-csv';
import { cn } from '@/lib/utils';

export interface PickingOrderInput {
  id: string;
  name: string;
  phone: string;
  shippingMethod: string;
  address: string;
  storeName?: string | null;
  storeId?: string | null;
  redemptionItem?: string;
  cardIds: Array<{
    cardId: string;
    sourceCardId?: string;
    inventoryCode?: string;
    name?: string;
    imageUrl?: string;
    serialNumber?: string;
    rarity?: string;
    category?: string;
  }>;
}

export interface PickingCardLookup {
  id: string;
  name?: string | null;
  imageUrl?: string | null;
  inventoryCode?: string | null;
  category?: string | null;
}

interface PickingItemRow {
  rowKey: string;
  inventoryCode: string;
  cardName: string;
  imageUrl: string;
  category: string;
  orderId: string;
  orderShortId: string;
  recipientName: string;
  recipientPhone: string;
  shippingMethod: string;
  isRedemption: boolean;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface BatchPickingListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: PickingOrderInput[];
  cardMap: Map<string, PickingCardLookup>;
  scopeLabel: string;
}

export function BatchPickingListDialog({
  open,
  onOpenChange,
  orders,
  cardMap,
  scopeLabel,
}: BatchPickingListDialogProps) {
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());
  const [keyword, setKeyword] = useState('');
  const [hideChecked, setHideChecked] = useState(false);

  const allItems = useMemo<PickingItemRow[]>(() => {
    const rows: PickingItemRow[] = [];
    for (const order of orders) {
      const orderShortId = order.id.slice(0, 8).toUpperCase();
      if (order.redemptionItem && (!order.cardIds || order.cardIds.length === 0)) {
        rows.push({
          rowKey: `${order.id}::redemption`,
          inventoryCode: '',
          cardName: `[紅利／獎品] ${order.redemptionItem}`,
          imageUrl: '',
          category: '實體獎品',
          orderId: order.id,
          orderShortId,
          recipientName: order.name || '-',
          recipientPhone: order.phone || '-',
          shippingMethod: order.shippingMethod || '-',
          isRedemption: true,
        });
        continue;
      }

      (order.cardIds || []).forEach((c, idx) => {
        const master =
          (c.sourceCardId ? cardMap.get(c.sourceCardId) : undefined) ||
          (c.cardId ? cardMap.get(c.cardId) : undefined);
        const inventoryCode = String(c.inventoryCode || master?.inventoryCode || '').trim().toUpperCase();
        const cardName = String(c.name || master?.name || c.cardId || '未知卡片').trim();
        const imageUrl = String(c.imageUrl || master?.imageUrl || '').trim();
        const category = String(c.category || master?.category || '').trim();

        rows.push({
          rowKey: `${order.id}::${c.cardId || idx}::${idx}`,
          inventoryCode,
          cardName,
          imageUrl,
          category,
          orderId: order.id,
          orderShortId,
          recipientName: order.name || '-',
          recipientPhone: order.phone || '-',
          shippingMethod: order.shippingMethod || '-',
          isRedemption: false,
        });
      });
    }

    // 依庫存編號（inventoryCode）自然排序，讓倉庫由頭到尾一次順手揀完；無編號排最後
    return rows.sort((a, b) => {
      if (a.inventoryCode && !b.inventoryCode) return -1;
      if (!a.inventoryCode && b.inventoryCode) return 1;
      if (a.inventoryCode && b.inventoryCode) {
        const cmp = a.inventoryCode.localeCompare(b.inventoryCode, 'en', { numeric: true });
        if (cmp !== 0) return cmp;
      }
      return a.recipientName.localeCompare(b.recipientName, 'zh-Hant');
    });
  }, [orders, cardMap]);

  const visibleItems = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return allItems.filter((item) => {
      if (hideChecked && checkedKeys.has(item.rowKey)) return false;
      if (!q) return true;
      return (
        item.inventoryCode.toLowerCase().includes(q) ||
        item.cardName.toLowerCase().includes(q) ||
        item.recipientName.toLowerCase().includes(q) ||
        item.orderShortId.toLowerCase().includes(q)
      );
    });
  }, [allItems, checkedKeys, hideChecked, keyword]);

  const toggleCheck = (key: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExportCsv = () => {
    const headers = ['已揀', '庫存編號', '卡片名稱', '分類', '收件人', '聯絡電話', '配送方式', '訂單編號'];
    const rows = allItems.map((it) => [
      checkedKeys.has(it.rowKey) ? 'V' : '',
      it.inventoryCode || '未編號',
      it.cardName,
      it.category || '-',
      it.recipientName,
      it.recipientPhone,
      it.shippingMethod,
      it.orderShortId,
    ]);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(`P+Carder_合併揀貨總表_${today}.csv`, headers, rows);
  };

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=960,height=780');
    if (!win) return;
    const nowStr = new Date().toLocaleString('zh-TW');
    const bodyRows = allItems
      .map(
        (it, idx) => `
        <tr>
          <td style="text-align:center;">☐</td>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="font-family:monospace;font-weight:700;">${escapeHtml(it.inventoryCode || '—')}</td>
          <td>${escapeHtml(it.cardName)}</td>
          <td>${escapeHtml(it.recipientName)}<br/><span style="font-size:11px;color:#555;">${escapeHtml(it.recipientPhone)}</span></td>
          <td style="text-align:center;">${escapeHtml(it.shippingMethod)}</td>
          <td style="font-family:monospace;text-align:center;">#${escapeHtml(it.orderShortId)}</td>
        </tr>`
      )
      .join('');

    win.document.write(`<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <title>P+Carder 合併揀貨總表</title>
  <style>
    body { font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif; color: #111; margin: 20px; }
    h1 { font-size: 18px; margin: 0 0 6px; }
    .meta { font-size: 12px; color: #555; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #bbb; padding: 6px 8px; vertical-align: middle; }
    th { background: #f3f4f6; text-align: left; }
    @media print { body { margin: 8mm; } }
  </style>
</head>
<body>
  <h1>P+Carder 倉庫合併揀貨總表（${escapeHtml(scopeLabel)}）</h1>
  <div class="meta">列印時間：${escapeHtml(nowStr)} ｜ 訂單數：${orders.length} 筆 ｜ 總揀貨件數：${allItems.length} 件（已依庫存編號排序）</div>
  <table>
    <thead>
      <tr>
        <th style="width:36px;text-align:center;">核對</th>
        <th style="width:40px;text-align:center;">#</th>
        <th style="width:110px;">庫存編號</th>
        <th>卡片／獎品名稱</th>
        <th style="width:130px;">收件人</th>
        <th style="width:76px;text-align:center;">方式</th>
        <th style="width:92px;text-align:center;">訂單短碼</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-4xl max-h-[88dvh] flex flex-col p-0 overflow-hidden rounded-2xl bg-white text-slate-900">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-black text-slate-900">
                <ClipboardList className="w-5 h-5 text-amber-600" />
                <span>合併揀貨總表（{scopeLabel}）</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 mt-0.5 tabular-nums">
                共 {orders.length} 筆訂單、{allItems.length} 件商品，已依庫存編號由小到大自動排序（已揀 {checkedKeys.size}/{allItems.length}）
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={allItems.length === 0}
                className="h-9 rounded-xl text-xs font-bold gap-1.5 border-slate-300"
              >
                <Download className="w-3.5 h-3.5" />
                <span>匯出 CSV</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePrint}
                disabled={allItems.length === 0}
                className="h-9 rounded-xl text-xs font-bold gap-1.5 bg-slate-900 hover:bg-slate-800 text-white"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>列印 A4 揀貨單</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="px-6 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-white">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋編號、卡名、收件人或單號..."
              className="h-9 pl-8 pr-8 rounded-xl text-xs"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={hideChecked ? 'default' : 'outline'}
              size="sm"
              onClick={() => setHideChecked((v) => !v)}
              className="h-8 rounded-lg text-xs font-bold"
            >
              {hideChecked ? '顯示全部' : '只看未揀項目'}
            </Button>
            {checkedKeys.size > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCheckedKeys(new Set())}
                className="h-8 rounded-lg text-xs text-slate-500"
              >
                重設勾選
              </Button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3 space-y-2">
          {visibleItems.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400 space-y-2">
              <Package className="w-8 h-8 mx-auto opacity-40" />
              <p>{allItems.length === 0 ? '目前沒有可揀貨的商品項目' : '目前篩選條件下已全部揀貨完畢！'}</p>
            </div>
          ) : (
            visibleItems.map((item) => {
              const checked = checkedKeys.has(item.rowKey);
              return (
                <div
                  key={item.rowKey}
                  onClick={() => toggleCheck(item.rowKey)}
                  className={cn(
                    'flex items-center gap-3 p-2.5 rounded-xl border transition cursor-pointer select-none',
                    checked
                      ? 'bg-emerald-50/70 border-emerald-200 opacity-65'
                      : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/30'
                  )}
                >
                  <div
                    className={cn(
                      'w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition',
                      checked ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                    )}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </div>

                  <div className="w-24 shrink-0">
                    {item.inventoryCode ? (
                      <Badge className="font-mono font-black text-xs bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-100">
                        {item.inventoryCode}
                      </Badge>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-medium">未編號</span>
                    )}
                  </div>

                  <div className="relative w-10 h-13 rounded-md overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center">
                    {item.imageUrl ? (
                      <SafeImage src={item.imageUrl} alt={item.cardName} fill sizes="44px" className="object-contain p-0.5" />
                    ) : (
                      <Package className="w-4 h-4 text-slate-400" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className={cn('text-xs sm:text-sm font-bold text-slate-900 truncate', checked && 'line-through')}>
                      {item.cardName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      訂單 #{item.orderShortId} · {item.shippingMethod}
                      {item.category ? ` · ${item.category}` : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-slate-800">{item.recipientName}</p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">{item.recipientPhone}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
