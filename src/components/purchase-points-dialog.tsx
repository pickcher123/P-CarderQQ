'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useUser, useFirestore, useMemoFirebase, useDoc } from '@/firebase';
import { doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowRight, ShieldCheck, Check, Sparkles, Wallet } from 'lucide-react';
import { DiamondIcon, PPlusIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { UserProfile } from '@/types/user-profile';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { RefinedPoints } from '@/components/ui/refined-points';
import { getBonusMultiplier, isBonusEventActive } from '@/lib/bonus-event';

// 儲值包方案定義
const pointPackages = [
  { points: 1000, basePoints: 1000, bonusPoints: 0, price: 1000, label: '1,000 點', bonus: null },
  { points: 2000, basePoints: 2000, bonusPoints: 0, price: 2000, label: '2,000 點', bonus: null },
  { points: 3000, basePoints: 3000, bonusPoints: 0, price: 3000, label: '3,000 點', bonus: null },
  { points: 5300, basePoints: 5000, bonusPoints: 300, price: 5000, label: '5,000 點', bonus: 6 },
  { points: 10800, basePoints: 10000, bonusPoints: 800, price: 10000, label: '10,000 點', bonus: 8 },
  { points: 33000, basePoints: 30000, bonusPoints: 3000, price: 30000, label: '30,000 點', bonus: 10 },
];

function postToPayUni(url: string, params: Record<string, string>) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  form.style.display = 'none';
  for (const key in params) {
    if (params.hasOwnProperty(key)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = params[key];
      form.appendChild(input);
    }
  }
  document.body.appendChild(form);
  form.submit();
}

export function PurchasePointsDialog({
  children,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setIsOpen = controlledOnOpenChange ?? setInternalOpen;
  const [selectedPackage, setSelectedPackage] = useState<(typeof pointPackages)[0]>(pointPackages[0]);
  const [isProcessing, setIsProcessing] = useState(false);
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const userProfileRef = useMemoFirebase(
    () => (firestore && user ? doc(firestore, 'users', user.uid) : null),
    [firestore, user]
  );
  const { data: userProfile } = useDoc<UserProfile>(userProfileRef);

  const { systemConfig } = useSystemConfig();

  const bonusMultiplier = getBonusMultiplier(systemConfig?.bonusEvent, 'purchase');
  const isBonusActive = isBonusEventActive(systemConfig?.bonusEvent) && bonusMultiplier > 1;

  const effectivePackages = pointPackages.map(pkg => {
    if (!pkg.bonusPoints || !isBonusActive) return { ...pkg, isDoubleEvent: false };
    const multipliedBonus = pkg.bonusPoints * bonusMultiplier;
    return {
      ...pkg,
      bonusPoints: multipliedBonus,
      points: pkg.basePoints + multipliedBonus,
      bonus: pkg.bonus ? pkg.bonus * bonusMultiplier : null,
      isDoubleEvent: true,
    };
  });

  const currentSelectedPkg = effectivePackages.find(p => p.price === selectedPackage.price) || selectedPackage;

  const handlePurchase = async () => {
    if (!user || !user.email) {
      toast({ variant: 'destructive', title: '錯誤', description: '您必須先登入才能儲值。' });
      return;
    }
    setIsProcessing(true);
    try {
      const idToken = await user.getIdToken();
      const response = await fetch('/api/payuni', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          orderDetails: {
            amt: currentSelectedPkg.price,
            prodDesc: `P+Carder 點數 - ${currentSelectedPkg.label}`,
            email: user.email,
          },
        }),
      });
      if (!response.ok) throw new Error('無法建立支付請求');
      const paymentData = await response.json();
      postToPayUni(paymentData.ApiUrl, {
        MerID: paymentData.MerID,
        Version: paymentData.Version,
        EncryptInfo: paymentData.EncryptInfo,
        HashInfo: paymentData.HashInfo,
      });
      setIsOpen(false);
    } catch (error) {
      toast({ variant: 'destructive', title: '儲值失敗', description: '無法連接支付閘道，請稍後再試。' });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent className="w-[calc(100vw-24px)] sm:w-full max-w-[460px] max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] backdrop-blur-2xl border border-amber-300/25 shadow-[0_28px_80px_rgba(0,0,0,0.9)] text-white">
        {/* 頂部與底部香檳金光線邊條 + 四角精雕角標 */}
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-30" />
        <div className="absolute inset-x-8 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-30" />
        <span className="absolute top-2 left-2 w-3 h-3 border-t border-l border-amber-300/50 rounded-tl-[3px] pointer-events-none z-30" aria-hidden="true" />
        <span className="absolute top-2 right-2 w-3 h-3 border-t border-r border-amber-300/50 rounded-tr-[3px] pointer-events-none z-30" aria-hidden="true" />
        <span className="absolute bottom-2 left-2 w-3 h-3 border-b border-l border-amber-300/35 rounded-bl-[3px] pointer-events-none z-30" aria-hidden="true" />
        <span className="absolute bottom-2 right-2 w-3 h-3 border-b border-r border-amber-300/35 rounded-br-[3px] pointer-events-none z-30" aria-hidden="true" />

        {/* 1. 頂部標題與餘額艙 */}
        <div className="relative px-5 pt-5 pb-4 border-b border-amber-300/15 overflow-hidden">
          <div className="absolute -top-14 -left-10 w-64 h-32 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
          <DialogHeader className="relative z-10 space-y-3 text-left pr-9">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/40 shadow-[inset_0_1px_0_rgba(253,230,138,0.3)] flex items-center justify-center shrink-0">
                <DiamondIcon className="h-5 w-5 drop-shadow-[0_0_8px_rgba(34,211,238,0.55)]" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <span className="text-[9.5px] font-mono font-bold tracking-[0.22em] text-amber-200/70 uppercase block">
                  DIAMOND RECHARGE
                </span>
                <DialogTitle className="text-lg font-black font-headline tracking-wide leading-tight flex items-center gap-1">
                  <span className="text-white">鑽石</span>
                  <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
                    儲值中心
                  </span>
                </DialogTitle>
                <DialogDescription className="text-slate-400 text-[11px] leading-tight">
                  即時入帳 · {isBonusActive && bonusMultiplier > 1 ? (
                    <span className="text-[#FDE68A] font-bold">限時狂歡 {bonusMultiplier}X 加贈中</span>
                  ) : (
                    <>高額方案享最高 <span className="text-[#FDE68A] font-bold">10%</span> 加贈</>
                  )}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {user && (
            <div className="relative z-10 mt-3.5 px-3.5 py-2 rounded-xl bg-black/40 border border-white/[0.08] flex items-center justify-between">
              <span className="text-[11px] text-slate-400 font-medium">目前鑽石餘額</span>
              <div className="flex items-center gap-1.5">
                <DiamondIcon className="w-3.5 h-3.5 shrink-0" />
                <RefinedPoints 
                  value={userProfile?.points ?? 0}
                  currency="diamond"
                  size="sm"
                  variant="luxury"
                />
              </div>
            </div>
          )}
        </div>

        {/* 2. 方案選擇艙 (3 Columns with generous vertical spacing) */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-5 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
          <div className="grid grid-cols-3 gap-x-2.5 gap-y-4">
            {effectivePackages.map((pkg) => {
              const isSelected = selectedPackage.price === pkg.price;
              return (
                <button
                  key={pkg.price}
                  type="button"
                  onClick={() => setSelectedPackage(pkg)}
                  className={cn(
                    'group relative flex flex-col items-center justify-between px-2.5 pt-4 pb-3 rounded-xl border transition-all duration-200 text-center outline-none cursor-pointer',
                    isSelected
                      ? 'bg-gradient-to-b from-amber-400/[0.14] via-[#11192d] to-[#0a0f1c] border-amber-300/70 shadow-[inset_0_1px_0_rgba(253,230,138,0.3),0_10px_24px_rgba(245,158,11,0.16)]'
                      : 'bg-white/[0.03] border-white/[0.08] hover:border-amber-300/35 hover:bg-white/[0.05]'
                  )}
                >
                  {/* Bonus Tag */}
                  {pkg.bonus ? (
                    <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10">
                      <div className={cn(
                        'text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-md border whitespace-nowrap tracking-wide leading-tight',
                        pkg.isDoubleEvent 
                          ? 'bg-gradient-to-r from-amber-400 to-rose-500 text-white border-amber-200/60 animate-pulse' 
                          : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200/80'
                      )}>
                        {pkg.isDoubleEvent ? `+${pkg.bonus}% (${bonusMultiplier}X)` : `+${pkg.bonus}%`}
                      </div>
                    </div>
                  ) : null}

                  {/* Selected Check Dot */}
                  {isSelected && (
                    <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-amber-400/20 border border-amber-300/60 flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 text-[#FDE68A] stroke-[3]" />
                    </div>
                  )}

                  {/* Main Points Amount */}
                  <div className="flex items-center justify-center gap-1 mt-0.5">
                    <RefinedPoints 
                      value={pkg.points}
                      currency="diamond"
                      size="base"
                      variant="luxury"
                      className="font-black"
                    />
                    <DiamondIcon className={cn(
                      'w-3.5 h-3.5 shrink-0 transition-transform duration-200',
                      isSelected
                        ? 'drop-shadow-[0_0_8px_rgba(34,211,238,0.75)] scale-110'
                        : 'opacity-85 group-hover:opacity-100'
                    )} />
                  </div>

                  {/* Bonus Subtext */}
                  <div className="h-4 flex items-center justify-center mt-1">
                    {pkg.bonusPoints > 0 ? (
                      <span className={cn(
                        'text-[10px] font-semibold tabular-nums',
                        isSelected ? 'text-[#FDE68A]' : 'text-amber-300/80'
                      )}>
                        含贈 {pkg.bonusPoints.toLocaleString()} 鑽
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-medium">標準方案</span>
                    )}
                  </div>

                  {/* NT$ Price */}
                  <div
                    className={cn(
                      'w-full text-[11px] font-numbers font-bold mt-2.5 py-1.5 rounded-lg transition-colors tabular-nums border',
                      isSelected
                        ? 'bg-amber-400/15 text-[#FDE68A] border-amber-300/40'
                        : 'bg-black/35 text-slate-300 border-white/[0.07] group-hover:border-white/15'
                    )}
                  >
                    NT$ {pkg.price.toLocaleString()}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. 底部結帳摘要與支付艙 */}
        <div className="relative z-10 bg-black/40 border-t border-white/[0.08] px-5 py-4 space-y-3">
          {/* Selected Summary Row */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
              <span>本次實得</span>
              {currentSelectedPkg.bonusPoints > 0 && (
                <span className="text-[11px] text-amber-200/90 font-medium tabular-nums">
                  ({currentSelectedPkg.basePoints.toLocaleString()} + {currentSelectedPkg.bonusPoints.toLocaleString()} 贈)
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <RefinedPoints
                value={currentSelectedPkg.points}
                currency="diamond"
                size="lg"
                animate
                variant="luxury"
              />
              <DiamondIcon className="w-4 h-4 shrink-0" />
            </div>
          </div>

          {/* Primary Payment CTA */}
          <Button
            onClick={handlePurchase}
            disabled={isProcessing}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-sm shadow-[0_10px_28px_rgba(245,158,11,0.28)] transition-[filter,transform] active:scale-[0.98] cursor-pointer"
          >
            {isProcessing ? (
              <div className="flex items-center gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>連接金流中...</span>
              </div>
            ) : (
              <span className="flex items-center justify-center gap-1.5 tabular-nums">
                <span>立即支付 NT$ {currentSelectedPkg.price.toLocaleString()}</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </span>
            )}
          </Button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>支援信用卡 / ATM 轉帳 · PAYUNi 安全加密</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

