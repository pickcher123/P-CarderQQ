'use client';

import React, { useMemo, useState } from 'react';
import { Upload, CheckCircle2, AlertTriangle, Loader2, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

export interface TrackingMatchOrder {
  id: string;
  userId: string;
  name: string;
  phone: string;
  shippingMethod: string;
  status: string;
  trackingNumber?: string;
}

export interface MatchedTrackingEntry {
  order: TrackingMatchOrder;
  trackingNumber: string;
  matchedBy: 'orderId' | 'phone' | 'name';
  rawLine: string;
}

export interface BatchTrackingImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: TrackingMatchOrder[];
  onApplyBatch: (entries: MatchedTrackingEntry[], markAsShipped: boolean, notifyUsers: boolean) => Promise<void>;
}

function normalizePhone(raw: string): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('886') && d.length >= 11) d = '0' + d.slice(3);
  return d;
}

export function BatchTrackingImportDialog({
  open,
  onOpenChange,
  orders,
  onApplyBatch,
}: BatchTrackingImportDialogProps) {
  const [rawText, setRawText] = useState('');
  const [markAsShipped, setMarkAsShipped] = useState(true);
  const [notifyUsers, setNotifyUsers] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsed = useMemo(() => {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const matched: MatchedTrackingEntry[] = [];
    const unmatched: Array<{ rawLine: string; reason: string }> = [];
    const usedOrderIds = new Set<string>();

    const eligibleOrders = orders.filter((o) => o.status !== 'cancelled');

    for (const line of lines) {
      // 支援 Tab（Excel 直接貼上）、逗號或空白分隔
      const cols = line
        .split(/\t|,|\s{2,}/)
        .map((c) => c.trim())
        .filter(Boolean);
      const tokens = cols.length >= 2 ? cols : line.split(/\s+/).map((c) => c.trim()).filter(Boolean);

      if (tokens.length < 2) {
        unmatched.push({ rawLine: line, reason: '欄位不足（需包含「收件人／電話／訂單號」與「物流單號」）' });
        continue;
      }

      const trackingNumber = tokens[tokens.length - 1].replace(/^['"]|['"]$/g, '').trim();
      const keyTokens = tokens.slice(0, -1);

      if (!trackingNumber || trackingNumber.length < 6) {
        unmatched.push({ rawLine: line, reason: `物流單號格式異常（${trackingNumber || '空'}）` });
        continue;
      }

      let found: TrackingMatchOrder | undefined;
      let matchedBy: 'orderId' | 'phone' | 'name' = 'name';

      // 1. 優先以訂單號（完整或前 8 碼）匹配
      for (const kt of keyTokens) {
        const cleanKey = kt.replace(/^#/, '').toLowerCase();
        if (cleanKey.length >= 6) {
          const hit = eligibleOrders.find(
            (o) => !usedOrderIds.has(o.id) && (o.id.toLowerCase() === cleanKey || o.id.toLowerCase().startsWith(cleanKey))
          );
          if (hit) {
            found = hit;
            matchedBy = 'orderId';
            break;
          }
        }
      }

      // 2. 其次以手機號碼匹配
      if (!found) {
        for (const kt of keyTokens) {
          const norm = normalizePhone(kt);
          if (norm.length >= 8) {
            const hit = eligibleOrders.find(
              (o) => !usedOrderIds.has(o.id) && normalizePhone(o.phone) === norm
            );
            if (hit) {
              found = hit;
              matchedBy = 'phone';
              break;
            }
          }
        }
      }

      // 3. 最後以收件人姓名匹配
      if (!found) {
        for (const kt of keyTokens) {
          const cleanName = kt.trim().toLowerCase();
          if (cleanName.length >= 2) {
            const hits = eligibleOrders.filter(
              (o) => !usedOrderIds.has(o.id) && (o.name || '').trim().toLowerCase() === cleanName
            );
            if (hits.length === 1) {
              found = hits[0];
              matchedBy = 'name';
              break;
            } else if (hits.length > 1) {
              unmatched.push({ rawLine: line, reason: `收件人「${kt}」有 ${hits.length} 筆待寄單，請改貼手機或訂單編號` });
              found = undefined;
              matchedBy = 'name';
              break;
            }
          }
        }
      }

      if (found) {
        usedOrderIds.add(found.id);
        matched.push({ order: found, trackingNumber, matchedBy, rawLine: line });
      } else if (!unmatched.some((u) => u.rawLine === line)) {
        unmatched.push({ rawLine: line, reason: '在目前分頁找不到對應訂單' });
      }
    }

    return { matched, unmatched };
  }, [rawText, orders]);

  const handleSubmit = async () => {
    if (parsed.matched.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onApplyBatch(parsed.matched, markAsShipped, notifyUsers);
      setRawText('');
      onOpenChange(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent className="w-[95vw] max-w-2xl max-h-[88dvh] flex flex-col p-0 overflow-hidden rounded-2xl bg-white text-slate-900">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg font-black text-slate-900">
            <Upload className="w-5 h-5 text-emerald-600" />
            <span>批次貼上回填物流單號</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 mt-0.5">
            直接從 7-11 交貨便或 Excel 複製兩欄貼上（支援「收件人姓名 / 手機 / 訂單短碼」＋「物流單號」，Tab、逗號或空白分隔皆可）
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-slate-700">貼上配對清單（每行一筆）</Label>
            <Textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={6}
              placeholder={`範例：\n王小明\tM98765432101\n0912345678, M98765432102\nA1B2C3D4 998877665544`}
              className="font-mono text-xs rounded-xl resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <Checkbox checked={markAsShipped} onCheckedChange={(v) => setMarkAsShipped(Boolean(v))} />
              <span>同步將配對訂單標記為「已出貨」</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <Checkbox checked={notifyUsers} onCheckedChange={(v) => setNotifyUsers(Boolean(v))} />
              <span>自動發送站內信通知玩家單號</span>
            </label>
          </div>

          {rawText.trim() && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-100">
                  成功配對 {parsed.matched.length} 筆
                </Badge>
                {parsed.unmatched.length > 0 && (
                  <Badge className="bg-rose-100 text-rose-800 border border-rose-300 hover:bg-rose-100">
                    無法配對 {parsed.unmatched.length} 筆
                  </Badge>
                )}
              </div>

              {parsed.matched.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 divide-y divide-emerald-100 max-h-44 overflow-y-auto">
                  {parsed.matched.map((m) => (
                    <div key={m.order.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="font-bold text-slate-800 truncate">{m.order.name}</span>
                        <span className="text-slate-400 font-mono">#{m.order.id.slice(0, 8).toUpperCase()}</span>
                      </div>
                      <span className="font-mono font-bold text-emerald-700 shrink-0">{m.trackingNumber}</span>
                    </div>
                  ))}
                </div>
              )}

              {parsed.unmatched.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 divide-y divide-rose-100 max-h-32 overflow-y-auto">
                  {parsed.unmatched.map((u, idx) => (
                    <div key={idx} className="px-3 py-1.5 flex items-start gap-2 text-[11px] text-rose-700">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="font-mono font-bold">{u.rawLine}</span>
                        <span className="ml-2 text-rose-600">→ {u.reason}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
            className="rounded-xl text-xs font-bold"
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={parsed.matched.length === 0 || isSubmitting}
            onClick={handleSubmit}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
          >
            {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>確認寫入 {parsed.matched.length} 筆物流單號</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
