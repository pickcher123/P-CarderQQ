'use client';

import React from 'react';
import {
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';

export type CollectionShippingMethod = '7-11' | '郵寄' | '面交自取';

export interface StoreSuggestionItem {
  storeId: string;
  storeName: string;
  address: string;
}

export interface CollectionShippingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedCount: number;
  shippingMethod: CollectionShippingMethod;
  onShippingMethodChange: (val: CollectionShippingMethod) => void;
  hasFreeShipping: boolean;
  shippingFee: number;
  pickupAddress: string;
  addressLabel: string;
  shippingName: string;
  onShippingNameChange: (val: string) => void;
  shippingPhone: string;
  onShippingPhoneChange: (val: string) => void;
  shippingAddress: string;
  onShippingAddressChange: (val: string) => void;
  shippingStoreName: string;
  onShippingStoreNameChange: (val: string) => void;
  shippingStoreId: string;
  onShippingStoreIdChange: (val: string) => void;
  verifiedStoreAddress: string | null;
  onClearVerifiedStoreAddress: () => void;
  storeSuggestions: StoreSuggestionItem[];
  onSelectStoreSuggestion: (s: StoreSuggestionItem) => void;
  isSearchingStore: boolean;
  onLookup711Store: (queryStr: string, silent: boolean) => void;
  isProcessing: boolean;
  onConfirmShipping: () => void;
}

export function CollectionShippingDialog({
  open,
  onOpenChange,
  selectedCount,
  shippingMethod,
  onShippingMethodChange,
  hasFreeShipping,
  shippingFee,
  pickupAddress,
  addressLabel,
  shippingName,
  onShippingNameChange,
  shippingPhone,
  onShippingPhoneChange,
  shippingAddress,
  onShippingAddressChange,
  shippingStoreName,
  onShippingStoreNameChange,
  shippingStoreId,
  onShippingStoreIdChange,
  verifiedStoreAddress,
  onClearVerifiedStoreAddress,
  storeSuggestions,
  onSelectStoreSuggestion,
  isSearchingStore,
  onLookup711Store,
  isProcessing,
  onConfirmShipping,
}: CollectionShippingDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!isProcessing) onOpenChange(next); }}>
      <AlertDialogContent className="w-[95vw] max-w-lg bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl p-0 overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-white max-h-[90dvh] flex flex-col">
        {/* 極簡標題列 */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-black/30 flex-shrink-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
            <AlertDialogTitle className="text-base sm:text-lg font-black text-white tracking-tight truncate">
              申請出貨・{selectedCount} 張
            </AlertDialogTitle>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/10 border border-amber-300/30 text-[11px] font-bold text-[#FDE68A] shrink-0">
            <Truck className="w-3 h-3 shrink-0" />
            <span>週一、四出貨</span>
          </span>
          <AlertDialogDescription className="sr-only">
            選擇物流方式並填寫收件資訊以申請實體卡牌出貨
          </AlertDialogDescription>
        </div>

        <div className="px-5 py-4 space-y-3.5 overflow-y-auto flex-1">
          {/* 配送方式（緊湊三選一） */}
          <RadioGroup
            value={shippingMethod}
            onValueChange={(val: CollectionShippingMethod) => onShippingMethodChange(val)}
            className="grid grid-cols-3 gap-2 w-full"
          >
            <div
              onClick={() => onShippingMethodChange('7-11')}
              className={cn(
                'py-2.5 px-2 rounded-xl border flex flex-col items-center justify-center text-center cursor-pointer transition-all gap-0.5 min-w-0',
                shippingMethod === '7-11'
                  ? 'bg-amber-400/[0.12] border-amber-300/65 text-white'
                  : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.06]'
              )}
            >
              <Package className={cn('w-4 h-4', shippingMethod === '7-11' ? 'text-[#FDE68A]' : 'text-slate-400')} />
              <span className="text-xs font-black text-white whitespace-nowrap">7-11 超商</span>
              <span className="text-[10px] font-bold text-[#FDE68A] font-code whitespace-nowrap tabular-nums">
                {hasFreeShipping ? '免運' : `${shippingFee} 鑽`}
              </span>
            </div>

            <div
              onClick={() => onShippingMethodChange('郵寄')}
              className={cn(
                'py-2.5 px-2 rounded-xl border flex flex-col items-center justify-center text-center cursor-pointer transition-all gap-0.5 min-w-0',
                shippingMethod === '郵寄'
                  ? 'bg-amber-400/[0.12] border-amber-300/65 text-white'
                  : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.06]'
              )}
            >
              <Truck className={cn('w-4 h-4', shippingMethod === '郵寄' ? 'text-[#FDE68A]' : 'text-slate-400')} />
              <span className="text-xs font-black text-white whitespace-nowrap">掛號郵寄</span>
              <span className="text-[10px] font-bold text-[#FDE68A] font-code whitespace-nowrap tabular-nums">
                {hasFreeShipping ? '免運' : `${shippingFee} 鑽`}
              </span>
            </div>

            <div
              onClick={() => onShippingMethodChange('面交自取')}
              className={cn(
                'py-2.5 px-2 rounded-xl border flex flex-col items-center justify-center text-center cursor-pointer transition-all gap-0.5 min-w-0',
                shippingMethod === '面交自取'
                  ? 'bg-amber-400/[0.12] border-amber-300/65 text-white'
                  : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.06]'
              )}
            >
              <MapPin className={cn('w-4 h-4', shippingMethod === '面交自取' ? 'text-[#FDE68A]' : 'text-slate-400')} />
              <span className="text-xs font-black text-white whitespace-nowrap">門市自取</span>
              <span className="text-[10px] font-bold text-emerald-400 whitespace-nowrap">免運</span>
            </div>
          </RadioGroup>

          {/* 收件人姓名 & 電話 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-400">收件姓名 *</Label>
              <Input
                value={shippingName}
                onChange={(e) => onShippingNameChange(e.target.value)}
                placeholder="真實姓名"
                className="h-9 bg-black/40 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-400">聯絡電話 *</Label>
              <Input
                value={shippingPhone}
                onChange={(e) => onShippingPhoneChange(e.target.value)}
                placeholder="0912345678"
                className="h-9 bg-black/40 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white font-mono tabular-nums"
              />
            </div>
          </div>

          {/* 配送地址 / 7-11 門市 */}
          <div className="space-y-2 w-full">
            {shippingMethod === '7-11' ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-[#FDE68A]" />
                    <span>7-11 取貨門市 *</span>
                  </Label>
                  <a
                    href="https://emap.pcsc.com.tw/emap.aspx"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FDE68A] hover:underline"
                  >
                    <span>官方地圖查店號</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex gap-1.5">
                    <Input
                      value={shippingStoreName}
                      onChange={(e) => {
                        onShippingStoreNameChange(e.target.value);
                        onClearVerifiedStoreAddress();
                      }}
                      onBlur={() => {
                        if (shippingStoreName.trim().length >= 2 && !shippingStoreId.trim()) {
                          onLookup711Store(shippingStoreName.trim(), true);
                        }
                      }}
                      placeholder="門市名稱（如：長津門市）"
                      className="h-9 bg-black/40 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onLookup711Store(shippingStoreName.trim() || shippingStoreId.trim(), false)}
                      disabled={isSearchingStore}
                      className="h-9 px-2.5 rounded-xl bg-amber-300/10 hover:bg-amber-300/20 border-amber-300/35 text-[#FDE68A] text-[11px] font-bold shrink-0 gap-1"
                      title="自動查詢 7-11 官方店號"
                    >
                      {isSearchingStore ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      <span>查店號</span>
                    </Button>
                  </div>
                  <Input
                    value={shippingStoreId}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      onShippingStoreIdChange(digits);
                      if (digits.length === 6 && !shippingStoreName.trim()) {
                        onLookup711Store(digits, true);
                      }
                    }}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6 碼店號（例：960096）"
                    className="h-9 bg-black/40 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white font-mono tabular-nums"
                  />
                </div>
                {verifiedStoreAddress && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-[11px] text-emerald-300">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {shippingStoreName}（{shippingStoreId}）· {verifiedStoreAddress}
                    </span>
                  </div>
                )}
                {storeSuggestions.length > 0 && (
                  <div className="rounded-xl bg-[#0a0f1c] border border-amber-300/35 p-1.5 space-y-1 max-h-36 overflow-y-auto">
                    {storeSuggestions.map((s) => (
                      <button
                        key={s.storeId}
                        type="button"
                        onClick={() => onSelectStoreSuggestion(s)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <span>{s.storeName}</span>
                            <span className="font-mono tabular-nums text-[10px] text-[#FDE68A] bg-amber-300/10 px-1.5 py-0.5 rounded">
                              {s.storeId}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 truncate">{s.address}</p>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : shippingMethod === '面交自取' ? (
              <div className="px-3 py-2.5 bg-white/[0.03] rounded-xl border border-amber-300/25 text-xs text-slate-200 space-y-0.5">
                <p className="font-bold flex items-center gap-1.5 text-[#FDE68A]">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{pickupAddress}</span>
                </p>
                <p className="text-[11px] text-slate-400">下單後請聯繫官方 LINE 預約取件。</p>
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-slate-400">{addressLabel} *</Label>
                <Input
                  value={shippingAddress}
                  onChange={(e) => onShippingAddressChange(e.target.value)}
                  placeholder="請輸入完整收件地址"
                  className="h-9 bg-black/40 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white"
                />
              </div>
            )}
          </div>

          {/* 單行極簡開箱提醒 */}
          <p className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
            <span>收到包裹請全程開箱錄影，以維護售後權益。</span>
          </p>
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-black/35 flex items-center justify-end gap-2 flex-shrink-0">
          <AlertDialogCancel className="flex-1 sm:flex-initial h-9 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border-white/[0.1] text-xs font-bold mt-0">
            取消
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirmShipping();
            }}
            disabled={isProcessing}
            className="flex-1 sm:flex-initial h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shadow-lg whitespace-nowrap"
          >
            {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : '確認提交出貨'}
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
