'use client';

import { useState, useEffect, useRef } from 'react';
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
import { Loader2, ArrowRight, ShieldCheck, Check, Sparkles, ExternalLink, CreditCard, Trash2, Crown, Zap, Lock } from 'lucide-react';
import { DiamondIcon } from '@/components/icons';
import { userLevels } from '@/components/member-level-crown';
import { cn } from '@/lib/utils';
import type { UserProfile } from '@/types/user-profile';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { RefinedPoints } from '@/components/ui/refined-points';
import { getBonusMultiplier, isBonusEventActive } from '@/lib/bonus-event';
import confetti from 'canvas-confetti';

// 儲值包方案定義
const pointPackages = [
  { points: 1000, basePoints: 1000, bonusPoints: 0, price: 1000, label: '1,000 點', bonus: null },
  { points: 2000, basePoints: 2000, bonusPoints: 0, price: 2000, label: '2,000 點', bonus: null },
  { points: 3000, basePoints: 3000, bonusPoints: 0, price: 3000, label: '3,000 點', bonus: null },
  { points: 5100, basePoints: 5000, bonusPoints: 100, price: 5000, label: '5,000 點', bonus: 2, isHot: true },
  { points: 10400, basePoints: 10000, bonusPoints: 400, price: 10000, label: '10,000 點', bonus: 4 },
  { points: 31800, basePoints: 30000, bonusPoints: 1800, price: 30000, label: '30,000 點', bonus: 6 },
];

const PAYUNI_POPUP_NAME = 'pcarder_payuni_checkout';

function openCenteredPaymentPopup(): Window | null {
  if (typeof window === 'undefined') return null;
  const width = Math.min(540, Math.max(380, window.screen.availWidth - 40));
  const height = Math.min(760, Math.max(580, window.screen.availHeight - 60));
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    'about:blank',
    PAYUNI_POPUP_NAME,
    `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes,noopener=no`
  );

  if (popup && !popup.closed) {
    try {
      popup.document.open();
      popup.document.write(`<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>P+Carder 安全金流連線中</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#0a0f1c; color:#f8fafc; font-family:system-ui,-apple-system,sans-serif; }
    .box { text-align:center; padding:32px 28px; border-radius:20px; background:rgba(255,255,255,0.03); border:1px solid rgba(253,230,138,0.3); box-shadow:0 24px 64px rgba(0,0,0,0.85); max-width:320px; }
    .ring { width:44px; height:44px; margin:0 auto 18px; border-radius:50%; border:3px solid rgba(253,230,138,0.2); border-top-color:#fde68a; animation:spin 0.85s linear infinite; }
    h1 { font-size:16px; margin:0 0 8px; color:#fde68a; letter-spacing:0.04em; }
    p { font-size:12px; margin:0; color:#94a3b8; line-height:1.6; }
    @keyframes spin { to { transform:rotate(360deg); } }
  </style>
</head>
<body>
  <div class="box">
    <div class="ring"></div>
    <h1>正在安全連線至 PAYUNi 統一金流</h1>
    <p>請稍候，付款完成後將自動關閉視窗並即時同步您的鑽石餘額。</p>
  </div>
</body>
</html>`);
      popup.document.close();
    } catch {
      // 跨網域或瀏覽器限制時略過初始畫面寫入
    }
  }

  return popup;
}

function postToPayUni(url: string, params: Record<string, string>, targetName?: string) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  if (targetName) {
    form.target = targetName;
  }
  form.style.display = 'none';
  for (const key in params) {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = params[key];
      form.appendChild(input);
    }
  }
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

export function PurchasePointsDialog({
  children,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  requiredShortfall,
}: {
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  requiredShortfall?: number;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setIsOpen = controlledOnOpenChange ?? setInternalOpen;
  const [selectedPackage, setSelectedPackage] = useState<(typeof pointPackages)[0]>(pointPackages[0]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [rememberCard, setRememberCard] = useState(true);
  const [isUnbindingCard, setIsUnbindingCard] = useState(false);
  const [activeCoupons, setActiveCoupons] = useState<
    Array<{ id: string; label: string; bonusRate: number; maxBonus: number; expiresAt: string }>
  >([]);
  const [selectedCouponId, setSelectedCouponId] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{
    merTradeNo: string;
    expectedPoints: number;
    price: number;
    initialBalance: number;
  } | null>(null);
  const popupRef = useRef<Window | null>(null);
  const handledTradeRef = useRef<string | null>(null);
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const userProfileRef = useMemoFirebase(
    () => (firestore && user ? doc(firestore, 'users', user.uid) : null),
    [firestore, user]
  );
  const { data: userProfile } = useDoc<UserProfile>(userProfileRef);

  // 即時監聽當前等待入帳的儲值單狀態（金流 Notify 完成瞬間自動通知並關閉小視窗）
  const pendingTxRef = useMemoFirebase(
    () => (firestore && user && pendingOrder?.merTradeNo ? doc(firestore, 'transactions', pendingOrder.merTradeNo) : null),
    [firestore, user, pendingOrder?.merTradeNo]
  );
  const { data: pendingTxDoc } = useDoc<any>(pendingTxRef);

  // 彈窗開啟時載入 VIP 寶箱可用的「儲值 +% 加碼券」（修正使用 isOpen，確保非受控模式如頂部 + 號也能載入）
  useEffect(() => {
    if (!isOpen || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/vip-chest/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!cancelled && data?.success && Array.isArray(data.activeCoupons)) {
          setActiveCoupons(data.activeCoupons);
          setSelectedCouponId(data.activeCoupons[0]?.id || null);
        }
      } catch {
        // 讀取失敗不阻斷儲值流程
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user]);

  // 監聽付款結果小視窗回傳的 postMessage
  useEffect(() => {
    if (!pendingOrder) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'PAYUNI_PAYMENT_RETURNED') {
        toast({
          title: '付款資訊已送出',
          description: '正在等候金流系統確認並即時發放鑽石，請稍候數秒...',
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [pendingOrder, toast]);

  // 偵測到交易完成或鑽石餘額增加時，立即慶祝入帳並自動關閉付款小視窗與儲值彈窗
  useEffect(() => {
    if (!pendingOrder) return;
    if (handledTradeRef.current === pendingOrder.merTradeNo) return;

    const currentBalance = Number(userProfile?.points ?? 0);
    const isTxCompleted =
      pendingTxDoc?.status === 'completed' ||
      pendingTxDoc?.status === 'success' ||
      pendingTxDoc?.status === 'paid';
    const isBalanceCredited = currentBalance >= pendingOrder.initialBalance + Math.min(pendingOrder.expectedPoints, pendingOrder.price);

    if (isTxCompleted || isBalanceCredited) {
      handledTradeRef.current = pendingOrder.merTradeNo;
      try {
        if (popupRef.current && !popupRef.current.closed) {
          popupRef.current.close();
        }
      } catch {
        // 忽略跨網域關閉限制
      }
      popupRef.current = null;
      const creditedPoints = pendingOrder.expectedPoints;
      setPendingOrder(null);
      setIsOpen(false);
      confetti({
        particleCount: 80,
        spread: 75,
        origin: { y: 0.6 },
      });
      toast({
        title: '🎉 儲值成功！鑽石已即時入帳',
        description: `已入帳 ${creditedPoints.toLocaleString()} 鑽石，您可直接於本頁繼續抽卡！`,
      });
    } else if (pendingTxDoc?.status === 'failed' || pendingTxDoc?.status === 'cancelled') {
      handledTradeRef.current = pendingOrder.merTradeNo;
      setPendingOrder(null);
      toast({
        variant: 'destructive',
        title: '付款未完成',
        description: '本次付款已取消或授權失敗，請重新嘗試或更換付款方式。',
      });
    }
  }, [pendingOrder, pendingTxDoc?.status, userProfile?.points, setIsOpen, toast]);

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

  const maxBonusPct = effectivePackages.reduce((max, p) => Math.max(max, p.bonus || 0), 0);
  const safeShortfall =
    typeof requiredShortfall === 'number' && Number.isFinite(requiredShortfall) && requiredShortfall > 0
      ? Math.ceil(requiredShortfall)
      : 0;
  const recommendedPkgPrice =
    safeShortfall > 0
      ? (effectivePackages.find((p) => p.points >= safeShortfall) || effectivePackages[effectivePackages.length - 1]).price
      : null;

  // 當由「餘額不足」帶入缺口開啟彈窗時，自動預選最剛好足夠開抽的儲值方案
  useEffect(() => {
    if (!isOpen || !recommendedPkgPrice) return;
    const match = pointPackages.find((p) => p.price === recommendedPkgPrice);
    if (match) {
      setSelectedPackage(match);
    }
  }, [isOpen, recommendedPkgPrice]);

  const currentSelectedPkg = effectivePackages.find(p => p.price === selectedPackage.price) || selectedPackage;

  // 計算 VIP 等級升級進度與 VIP 儲值加碼（與後端 notify/route.ts 同步）
  const currentUserLevel = String(userProfile?.userLevel || '新手收藏家').trim();
  const currentTotalSpent = Math.max(0, Number(userProfile?.totalSpent || 0));
  const nextVipLevel = userLevels.find((l) => l.threshold > currentTotalSpent) || null;
  const currentVipIdx = Math.max(0, userLevels.findIndex((l) => l.level === currentUserLevel));
  const prevThreshold = nextVipLevel
    ? (userLevels[Math.max(0, userLevels.indexOf(nextVipLevel) - 1)]?.threshold ?? 0)
    : userLevels[userLevels.length - 1].threshold;
  const customBenefit = Array.isArray(systemConfig?.levelBenefits)
    ? systemConfig.levelBenefits.find((b: any) => b?.level === currentUserLevel)
    : null;
  const vipDepositBonusRate =
    typeof customBenefit?.depositBonus === 'number' && Number.isFinite(customBenefit.depositBonus) && customBenefit.depositBonus > 0
      ? customBenefit.depositBonus
      : 0;
  const vipExtraDiamonds = vipDepositBonusRate > 0 ? Math.floor(currentSelectedPkg.price * (vipDepositBonusRate / 100)) : 0;
  const activeSelectedCoupon = selectedCouponId
    ? activeCoupons.find((c) => c.id === selectedCouponId) || null
    : null;
  const couponExtraDiamonds = activeSelectedCoupon
    ? Math.min(
        Math.floor((currentSelectedPkg.price * activeSelectedCoupon.bonusRate) / 100),
        activeSelectedCoupon.maxBonus > 0 ? activeSelectedCoupon.maxBonus : Number.MAX_SAFE_INTEGER
      )
    : 0;
  const totalReceiveDiamonds = currentSelectedPkg.points + vipExtraDiamonds + couponExtraDiamonds;
  const savedCard = (userProfile as any)?.savedPayUniCard as
    | {
        card6No?: string;
        card4No?: string;
        cardBankName?: string;
        creditLife?: string;
      }
    | undefined;

  const handleUnbindCard = async () => {
    if (!user || isUnbindingCard) return;
    setIsUnbindingCard(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/payuni/token/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '解除記憶卡號失敗');
      toast({
        title: '已解除記憶卡號',
        description: data?.message || '下次結帳將不會自動帶入舊卡。',
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: '解除失敗',
        description: error?.message || '無法解除記憶卡號，請稍後再試。',
      });
    } finally {
      setIsUnbindingCard(false);
    }
  };

  const handlePurchase = async () => {
    if (!user || !user.email) {
      toast({ variant: 'destructive', title: '錯誤', description: '您必須先登入才能儲值。' });
      return;
    }
    setIsProcessing(true);

    // 同步於點擊事件中開啟置中付款小視窗（避開瀏覽器彈窗攔截），原頁面完全不跳離
    const popup = openCenteredPaymentPopup();
    popupRef.current = popup;
    const usePopupMode = Boolean(popup && !popup.closed);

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
            rememberCard,
            ...(selectedCouponId ? { couponId: selectedCouponId } : {}),
          },
        }),
      });
      if (!response.ok) throw new Error('無法建立支付請求');
      const paymentData = await response.json();

      const params = {
        MerID: paymentData.MerID,
        Version: paymentData.Version,
        EncryptInfo: paymentData.EncryptInfo,
        HashInfo: paymentData.HashInfo,
      };

      if (usePopupMode && popup && !popup.closed) {
        postToPayUni(paymentData.ApiUrl, params, PAYUNI_POPUP_NAME);
        popup.focus();
        if (paymentData.merTradeNo) {
          handledTradeRef.current = null;
          setPendingOrder({
            merTradeNo: paymentData.merTradeNo,
            expectedPoints: totalReceiveDiamonds,
            price: currentSelectedPkg.price,
            initialBalance: Number(userProfile?.points ?? 0),
          });
        }
      } else {
        // 若瀏覽器攔截小視窗（例如部分 App 內建瀏覽器），自動無縫退回原頁跳轉模式
        postToPayUni(paymentData.ApiUrl, params);
        setIsOpen(false);
      }
    } catch (error) {
      try {
        if (popup && !popup.closed) popup.close();
      } catch {
        // ignore
      }
      popupRef.current = null;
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
        <div className="relative px-4 sm:px-5 pt-4 pb-3 border-b border-amber-300/15 overflow-hidden shrink-0">
          <div className="absolute -top-14 -left-10 w-64 h-32 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
          <DialogHeader className="relative z-10 space-y-3 text-left pr-9">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/40 shadow-[inset_0_1px_0_rgba(253,230,138,0.3)] flex items-center justify-center shrink-0">
                <DiamondIcon className="h-5 w-5 drop-shadow-[0_0_8px_rgba(34,211,238,0.55)]" />
              </div>
              <div className="min-w-0 space-y-0.5">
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
                    <>高額方案享最高 <span className="text-[#FDE68A] font-bold tabular-nums">{maxBonusPct}%</span> 加贈</>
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

          {safeShortfall > 0 && (
            <div className="relative z-10 mt-2.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-400/[0.14] via-amber-400/[0.06] to-transparent border border-amber-300/40 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#FDE68A] tabular-nums">
                <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>還差 {safeShortfall.toLocaleString()} 鑽即可開抽</span>
              </span>
              <span className="text-[10px] font-semibold text-amber-200/80 whitespace-nowrap">已自動推薦方案</span>
            </div>
          )}
        </div>

        {/* 2. 方案選擇艙 (3 Columns with balanced spacing) */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
          <div className="grid grid-cols-3 gap-x-2.5 gap-y-3.5 pt-1">
            {effectivePackages.map((pkg) => {
              const isSelected = selectedPackage.price === pkg.price;
              const isRecommended = recommendedPkgPrice === pkg.price;
              return (
                <button
                  key={pkg.price}
                  type="button"
                  onClick={() => setSelectedPackage({ ...pkg, bonus: pkg.bonus ?? 0 })}
                  className={cn(
                    'group relative flex flex-col items-center justify-between px-2.5 pt-4 pb-3 rounded-xl border transition-all duration-200 text-center outline-none cursor-pointer',
                    isSelected
                      ? 'bg-gradient-to-b from-amber-400/[0.14] via-[#11192d] to-[#0a0f1c] border-amber-300/70 shadow-[inset_0_1px_0_rgba(253,230,138,0.3),0_10px_24px_rgba(245,158,11,0.16)]'
                      : isRecommended
                      ? 'bg-amber-400/[0.06] border-amber-300/45 hover:border-amber-300/65'
                      : 'bg-white/[0.03] border-white/[0.08] hover:border-amber-300/35 hover:bg-white/[0.05]'
                  )}
                >
                  {/* Bonus / Recommended Tag */}
                  {(pkg.bonus || isRecommended) ? (
                    <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10">
                      <div className={cn(
                        'text-[10px] font-black px-2 py-0.5 rounded-full shadow-md border whitespace-nowrap tracking-wide leading-tight',
                        pkg.isDoubleEvent 
                          ? 'bg-gradient-to-r from-amber-400 to-rose-500 text-white border-amber-200/60 animate-pulse' 
                          : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200/80'
                      )}>
                        {isRecommended
                          ? (pkg.bonus ? `推薦 +${pkg.bonus}%` : '剛好夠抽')
                          : pkg.isDoubleEvent
                          ? `+${pkg.bonus}% (${bonusMultiplier}X)`
                          : (pkg as any).isHot
                          ? `🔥 +${pkg.bonus}%`
                          : `+${pkg.bonus}%`}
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
                  <div className="h-4 flex items-center justify-center mt-1 w-full">
                    {pkg.bonusPoints > 0 ? (
                      <span className={cn(
                        'text-[10px] font-semibold tabular-nums whitespace-nowrap',
                        isSelected ? 'text-[#FDE68A]' : 'text-amber-300/80'
                      )}>
                        含贈 {pkg.bonusPoints.toLocaleString()} 鑽
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-medium whitespace-nowrap">標準方案</span>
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
        <div className="relative z-10 bg-black/40 border-t border-white/[0.08] px-4 sm:px-5 py-3 space-y-2.5 shrink-0">
          {/* Selected Summary Row */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-slate-400 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
              <span className="shrink-0">本次實得</span>
              {(currentSelectedPkg.bonusPoints + vipExtraDiamonds + couponExtraDiamonds) > 0 && (
                <span className="text-[10.5px] text-amber-200/90 font-medium tabular-nums truncate">
                  (含贈 {(currentSelectedPkg.bonusPoints + vipExtraDiamonds + couponExtraDiamonds).toLocaleString()} 鑽)
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <RefinedPoints
                value={totalReceiveDiamonds}
                currency="diamond"
                size="lg"
                animate
                variant="luxury"
              />
              <DiamondIcon className="w-4 h-4 shrink-0" />
            </div>
          </div>

          {/* VIP 等級升級距離預覽進度條 */}
          {user && nextVipLevel && (() => {
            const span = Math.max(1, nextVipLevel.threshold - prevThreshold);
            const curPct = Math.min(100, Math.max(0, Math.round(((currentTotalSpent - prevThreshold) / span) * 100)));
            const projectedSpent = currentTotalSpent + totalReceiveDiamonds;
            const projPct = Math.min(100, Math.max(curPct, Math.round(((projectedSpent - prevThreshold) / span) * 100)));
            const willUnlockNext = projectedSpent >= nextVipLevel.threshold;
            const remainingToNext = Math.max(0, nextVipLevel.threshold - currentTotalSpent);
            return (
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-200 truncate">
                    <Crown className="w-3 h-3 text-[#FDE68A] shrink-0" />
                    {willUnlockNext ? (
                      <span className="text-[#FDE68A]">
                        儲值並投入抽卡可晉升【{nextVipLevel.level}】
                      </span>
                    ) : (
                      <span className="tabular-nums">
                        距【{nextVipLevel.level}】還差 {remainingToNext.toLocaleString()} 消費
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-[10px] font-bold text-amber-200/80 tabular-nums">
                    {willUnlockNext ? `享 ${nextVipLevel.rebateRate}% 回饋` : `${curPct}% → ${projPct}%`}
                  </span>
                </div>
                <div className="relative h-1.5 w-full rounded-full bg-black/60 overflow-hidden">
                  {/* 預覽本次方案推進進度 */}
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-amber-300/35 transition-all duration-300"
                    style={{ width: `${projPct}%` }}
                  />
                  {/* 目前實際累計進度 */}
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 transition-all duration-300"
                    style={{ width: `${curPct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {pendingOrder && (
            <div className="rounded-xl bg-amber-400/[0.08] border border-amber-300/40 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-4 h-4 text-[#FDE68A] animate-spin shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black text-[#FDE68A] truncate">
                    付款視窗已開啟 · 等待入帳中
                  </p>
                  <p className="text-[10.5px] text-slate-300 truncate tabular-nums">
                    NT$ {pendingOrder.price.toLocaleString()} → 實得 {pendingOrder.expectedPoints.toLocaleString()} 鑽
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (popupRef.current && !popupRef.current.closed) {
                      popupRef.current.focus();
                    } else {
                      setPendingOrder(null);
                    }
                  }}
                  className="h-7 px-2.5 rounded-lg border-amber-300/40 bg-amber-400/15 hover:bg-amber-400/25 text-[#FDE68A] text-[11px] font-bold cursor-pointer gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>切換視窗</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPendingOrder(null)}
                  className="h-7 px-2 rounded-lg text-slate-400 hover:text-white text-[11px] cursor-pointer"
                >
                  取消
                </Button>
              </div>
            </div>
          )}

          {/* VIP 寶箱儲值 +% 加碼券（有可用券時自動套用） */}
          {activeCoupons.length > 0 && (() => {
            const activeCoupon = activeCoupons.find((c) => c.id === selectedCouponId) || activeCoupons[0];
            const estBonus = activeCoupon
              ? Math.min(
                  Math.floor((currentSelectedPkg.price * activeCoupon.bonusRate) / 100),
                  activeCoupon.maxBonus > 0 ? activeCoupon.maxBonus : Number.MAX_SAFE_INTEGER
                )
              : 0;
            const remainHours = activeCoupon
              ? Math.max(1, Math.ceil((new Date(activeCoupon.expiresAt).getTime() - Date.now()) / 3600000))
              : 0;
            return (
              <div className="rounded-xl bg-gradient-to-r from-amber-400/[0.12] via-amber-400/[0.05] to-transparent border border-amber-300/40 px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11.5px] font-black text-[#FDE68A] flex items-center gap-1.5">
                    <span>🎟️ {activeCoupon.label}</span>
                    <span className="text-[10px] font-bold text-amber-200/80 tabular-nums">
                      （剩 {remainHours} 小時）
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-300 tabular-nums mt-0.5">
                    {selectedCouponId
                      ? `本次儲值額外加贈 +${estBonus.toLocaleString()} 鑽${activeCoupon.maxBonus > 0 ? `（上限 ${activeCoupon.maxBonus.toLocaleString()} 鑽）` : '（無上限）'}`
                      : '已暫停使用加碼券'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCouponId((prev) => (prev ? null : activeCoupon.id))
                  }
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                    selectedCouponId
                      ? 'bg-amber-400/20 border-amber-300/60 text-[#FDE68A]'
                      : 'bg-white/[0.04] border-white/[0.12] text-slate-400 hover:text-white'
                  }`}
                >
                  {selectedCouponId ? '已套用' : '套用'}
                </button>
              </div>
            );
          })()}

          {/* 記憶卡號快速結帳狀態 / 切換 */}
          {savedCard?.card4No ? (
            <div className="rounded-xl bg-white/[0.03] border border-amber-300/30 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CreditCard className="w-4 h-4 text-[#FDE68A] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-100 truncate tabular-nums">
                    已記憶卡號 •••• {savedCard.card4No}
                    {savedCard.cardBankName ? ` · ${savedCard.cardBankName}` : ''}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    結帳頁將自動帶入，免重填卡號
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleUnbindCard}
                disabled={isUnbindingCard}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-400/25 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isUnbindingCard ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Trash2 className="w-3 h-3" />
                )}
                <span>解除</span>
              </button>
            </div>
          ) : (
            <label className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.02] border border-white/[0.07] hover:border-amber-300/30 px-3 py-2 cursor-pointer select-none transition-colors">
              <div className="flex items-start gap-2 min-w-0">
                <CreditCard className="w-3.5 h-3.5 text-[#FDE68A] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="text-[11.5px] text-slate-200 font-medium block truncate">
                    記住信用卡號，下次結帳免重填
                  </span>
                  <span className="text-[10px] text-slate-400 block leading-tight mt-0.5">
                    由統一金流 PAYUNi 銀行級加密，本平台不儲存卡號
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="checkbox"
                aria-checked={rememberCard}
                onClick={() => setRememberCard((prev) => !prev)}
                className={cn(
                  'w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0',
                  rememberCard
                    ? 'bg-[#FDE68A] border-[#FDE68A] text-[#120d02]'
                    : 'bg-black/40 border-white/25 text-transparent'
                )}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </button>
            </label>
          )}

          {/* Primary Payment CTA */}
          <Button
            onClick={handlePurchase}
            disabled={isProcessing}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-sm shadow-[0_10px_28px_rgba(245,158,11,0.28)] transition-[filter,transform] active:scale-[0.98] cursor-pointer"
          >
            {isProcessing ? (
              <div className="flex items-center gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>開啟安全付款視窗中...</span>
              </div>
            ) : (
              <span className="flex items-center justify-center gap-1.5 tabular-nums">
                <span>立即支付 NT$ {currentSelectedPkg.price.toLocaleString()}</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </span>
            )}
          </Button>

          <div className="space-y-2 pt-0.5">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {['信用卡一鍵快付', 'Apple Pay', 'ATM 轉帳', 'PAYUNi 統一金流'].map((method) => (
                <span
                  key={method}
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.03] border border-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-slate-300"
                >
                  {method === 'PAYUNi 統一金流' && <Lock className="w-2.5 h-2.5 text-emerald-400" />}
                  {method}
                </span>
              ))}
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {savedCard?.card4No
                  ? '已啟用記憶卡號快付 · 付款完自動關閉並 3 秒內即時入鑽'
                  : '安全結帳不離開本頁 · 付款完成自動即時入鑽'}
              </span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

