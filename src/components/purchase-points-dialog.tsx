'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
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
import { useUserProfile } from '@/components/providers/user-profile-provider';
import { doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowRight, ShieldCheck, Check, Sparkles, ExternalLink, CreditCard, Trash2, Zap } from 'lucide-react';
import { DiamondIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { UserProfile } from '@/types/user-profile';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { RefinedPoints } from '@/components/ui/refined-points';
import { getBonusMultiplier, isBonusEventActive } from '@/lib/bonus-event';
import {
  CURRENT_TERMS_VERSION,
  hasLocalLegalConsent,
  setLocalLegalConsent,
  submitUserLegalConsent,
} from '@/lib/legal-consent';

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
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [highlightTermsError, setHighlightTermsError] = useState(false);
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

  const { userProfile } = useUserProfile();

  const hasSavedLegalConsent = Boolean(
    user &&
      ((userProfile as any)?.termsAcceptedVersion === CURRENT_TERMS_VERSION ||
        hasLocalLegalConsent(user.uid))
  );

  useEffect(() => {
    if (user && (userProfile as any)?.termsAcceptedVersion === CURRENT_TERMS_VERSION) {
      setLocalLegalConsent(user.uid);
    }
  }, [user, userProfile]);

  // 即時監聽當前等待入帳的儲值單狀態（金流 Notify 完成瞬間自動通知並關閉小視窗）
  const pendingTxRef = useMemoFirebase(
    () => (firestore && user && pendingOrder?.merTradeNo ? doc(firestore, 'transactions', pendingOrder.merTradeNo) : null),
    [firestore, user, pendingOrder?.merTradeNo]
  );
  const { data: pendingTxDoc } = useDoc<any>(pendingTxRef);

  useEffect(() => {
    if (isOpen) {
      setAgreedTerms(false);
      setHighlightTermsError(false);
    }
  }, [isOpen]);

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
      import('canvas-confetti')
        .then(({ default: confetti }) => {
          confetti({
            particleCount: 80,
            spread: 75,
            origin: { y: 0.6 },
          });
        })
        .catch(() => {});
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
  const isFirstDepositEligible = Boolean(
    user && userProfile && !(userProfile as any).claimedFirstDepositBonus
  );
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

  // 計算 VIP 儲值加碼（與後端 notify/route.ts 同步）
  const currentUserLevel = String(userProfile?.userLevel || '新手收藏家').trim();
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
    if (!agreedTerms) {
      setHighlightTermsError(true);
      toast({
        variant: 'destructive',
        title: '請先勾選同意條款',
        description: '儲值前請先勾選同意服務條款與退費規則。',
      });
      return;
    }
    setIsProcessing(true);

    // 同步於點擊事件中開啟置中付款小視窗（避開瀏覽器彈窗攔截），原頁面完全不跳離
    const popup = openCenteredPaymentPopup();
    popupRef.current = popup;
    const usePopupMode = Boolean(popup && !popup.closed);

    try {
      const idToken = await user.getIdToken();
      if (!hasSavedLegalConsent && agreedTerms) {
        await submitUserLegalConsent(idToken, user.uid, 'purchase');
      }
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
        // 若瀏覽器攔截小視窗（例如部分 App 內建瀏覽器），先記住目前卡池／頁面路徑，付款完成自動帶回原處
        try {
          const currentPath = `${window.location.pathname}${window.location.search}`;
          if (
            currentPath.startsWith('/') &&
            !currentPath.startsWith('//') &&
            !currentPath.startsWith('/payment') &&
            !currentPath.startsWith('/admin')
          ) {
            window.sessionStorage.setItem('pcarder_payment_return_to', currentPath);
          }
        } catch {
          // ignore storage errors
        }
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
      const errMsg = error instanceof Error && error.message ? error.message : '無法連接支付閘道，請稍後再試。';
      toast({ variant: 'destructive', title: '儲值失敗', description: errMsg });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent className="w-[calc(100vw-24px)] sm:w-full max-w-[440px] max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl bg-[#0a0f1c] backdrop-blur-2xl border border-white/[0.1] shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-white">
        {/* 頂部香檳金極細光線 */}
        <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/80 to-transparent pointer-events-none z-30" />

        {/* 1. 極簡頂部標題列 */}
        <div className="relative px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
          <div className="absolute -top-12 -left-10 w-56 h-24 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.1)_0%,transparent_70%)] pointer-events-none" />
          <DialogHeader className="relative z-10 text-left pr-8">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <DialogTitle className="text-base sm:text-lg font-black font-headline tracking-wide leading-tight flex items-center gap-1">
                    <span className="text-white">鑽石</span>
                    <span className="text-[#FDE68A]">儲值</span>
                  </DialogTitle>
                  <DialogDescription className="text-slate-400 text-[11px] leading-tight mt-0.5">
                    {isBonusActive && bonusMultiplier > 1 ? (
                      <span className="text-[#FDE68A] font-bold">限時 {bonusMultiplier}X 加贈中</span>
                    ) : (
                      <>最高加贈 <span className="text-[#FDE68A] font-bold tabular-nums">{maxBonusPct}%</span> · 即時入帳</>
                    )}
                  </DialogDescription>
                </div>
              </div>

              {user && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] shrink-0">
                  <DiamondIcon className="w-3.5 h-3.5 shrink-0" />
                  <RefinedPoints
                    value={userProfile?.points ?? 0}
                    currency="diamond"
                    size="sm"
                    variant="luxury"
                  />
                </div>
              )}
            </div>
          </DialogHeader>

          {/* 精簡單行提醒條（首儲加贈／餘額缺口，無厚重雙層外框） */}
          {safeShortfall > 0 ? (
            <div className="relative z-10 mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#FDE68A] bg-amber-400/[0.08] rounded-lg px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1.5 font-bold tabular-nums">
                <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>還差 {safeShortfall.toLocaleString()} 鑽即可開抽</span>
              </span>
              <span className="text-[10px] font-semibold text-amber-200/80 whitespace-nowrap">已選最佳方案</span>
            </div>
          ) : isFirstDepositEligible ? (
            <div className="relative z-10 mt-2.5 flex items-center gap-1.5 text-[11px] font-bold text-[#FDE68A] bg-amber-400/[0.08] rounded-lg px-2.5 py-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">首儲限定：不限金額自動加贈抽卡券 ×1</span>
            </div>
          ) : null}
        </div>

        {/* 2. 六方案精簡 3×2 選擇格（零重疊、無巢狀膠囊、基準線對齊） */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5">
          <div className="grid grid-cols-3 gap-2.5">
            {effectivePackages.map((pkg) => {
              const isSelected = selectedPackage.price === pkg.price;
              const isRecommended = recommendedPkgPrice === pkg.price;
              return (
                <button
                  key={pkg.price}
                  type="button"
                  onClick={() => setSelectedPackage({ ...pkg, bonus: pkg.bonus ?? 0 })}
                  className={cn(
                    'group relative flex flex-col justify-between p-2.5 rounded-xl border text-center outline-none cursor-pointer transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out-expo active:scale-[0.97]',
                    isSelected
                      ? 'bg-gradient-to-b from-amber-300/[0.15] via-amber-400/[0.06] to-white/[0.02] border-amber-300/70 shadow-[inset_0_1px_0_rgba(255,251,235,0.28),0_8px_22px_rgba(245,158,11,0.14)]'
                      : isRecommended
                      ? 'bg-amber-400/[0.05] border-amber-300/40 [@media(hover:hover)]:hover:border-amber-300/65'
                      : 'bg-white/[0.03] border-white/[0.08] [@media(hover:hover)]:hover:border-white/[0.2] [@media(hover:hover)]:hover:bg-white/[0.05]'
                  )}
                >
                  {/* 頂列：左角標（內嵌不跨行撞框）＋右選中勾 */}
                  <div className="flex items-center justify-between h-4 mb-1.5">
                    {(pkg.bonus || isRecommended) ? (
                      <span
                        className={cn(
                          'text-[9.5px] font-black px-1.5 py-0.5 rounded-full leading-none tabular-nums tracking-tight whitespace-nowrap',
                          pkg.isDoubleEvent
                            ? 'bg-gradient-to-r from-amber-400 to-rose-500 text-white'
                            : 'bg-amber-300/20 text-[#FDE68A] border border-amber-300/35'
                        )}
                      >
                        {isRecommended
                          ? (pkg.bonus ? `推薦 +${pkg.bonus}%` : '推薦')
                          : pkg.isDoubleEvent
                          ? `+${pkg.bonus}%`
                          : `+${pkg.bonus}%`}
                      </span>
                    ) : (
                      <span />
                    )}

                    {isSelected && (
                      <span className="w-4 h-4 rounded-full bg-[#FDE68A] text-[#120d02] flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3.2]" />
                      </span>
                    )}
                  </div>

                  {/* 中央主數值（六格水平對齊） */}
                  <div className="flex flex-col items-center justify-center py-0.5">
                    <div className="flex items-center justify-center gap-1">
                      <RefinedPoints
                        value={pkg.points}
                        currency="diamond"
                        size="base"
                        variant="luxury"
                        className="font-black"
                      />
                      <DiamondIcon
                        className={cn(
                          'w-3.5 h-3.5 shrink-0 transition-transform duration-150',
                          isSelected ? 'scale-105' : 'opacity-80'
                        )}
                      />
                    </div>
                    <span
                      className={cn(
                        'h-3.5 mt-0.5 text-[10px] font-bold tabular-nums leading-tight',
                        pkg.bonusPoints > 0
                          ? (isSelected ? 'text-[#FDE68A]' : 'text-amber-300/80')
                          : 'text-transparent select-none'
                      )}
                      aria-hidden={pkg.bonusPoints <= 0}
                    >
                      {pkg.bonusPoints > 0 ? `+${pkg.bonusPoints.toLocaleString()} 鑽` : '—'}
                    </span>
                  </div>

                  {/* 底部純粹金額（移除巢狀黑底膠囊，更乾淨） */}
                  <div
                    className={cn(
                      'mt-2 pt-1.5 border-t text-[11px] font-numbers font-bold tabular-nums transition-colors',
                      isSelected
                        ? 'border-amber-300/30 text-[#FDE68A]'
                        : 'border-white/[0.06] text-slate-300 [@media(hover:hover)]:group-hover:text-white'
                    )}
                  >
                    NT$ {pkg.price.toLocaleString()}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. 精簡結帳區（去框降噪、單側勾選對齊、即時引導） */}
        <div className="relative z-10 bg-black/40 border-t border-white/[0.07] px-4 sm:px-5 py-3.5 space-y-2.5 shrink-0">
          {/* 實得摘要 */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-slate-300 min-w-0 flex-wrap">
              <span className="font-semibold text-slate-400 shrink-0">實得</span>
              {(currentSelectedPkg.bonusPoints + vipExtraDiamonds + couponExtraDiamonds) > 0 && (
                <span className="text-[10px] font-bold text-[#FDE68A] bg-amber-400/12 rounded-full px-1.5 py-0.5 tabular-nums whitespace-nowrap">
                  含贈 +{(currentSelectedPkg.bonusPoints + vipExtraDiamonds + couponExtraDiamonds).toLocaleString()}
                </span>
              )}
              {isFirstDepositEligible && (
                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/12 rounded-full px-1.5 py-0.5 whitespace-nowrap">
                  + 抽卡券 ×1
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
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

          {pendingOrder && (
            <div className="rounded-xl bg-amber-400/[0.08] border border-amber-300/35 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-4 h-4 text-[#FDE68A] animate-spin shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#FDE68A] truncate">
                    {pendingTxDoc?.paymentStatus === 'awaiting_payment'
                      ? '已取號，等待 ATM 轉帳入帳…'
                      : '等待付款入帳中…'}
                  </p>
                  <p className="text-[10px] text-slate-300 truncate tabular-nums">
                    {pendingTxDoc?.atmPayNo
                      ? `${pendingTxDoc.atmBankType ? `(${pendingTxDoc.atmBankType}) ` : ''}${pendingTxDoc.atmPayNo} · 轉帳後自動入帳`
                      : `NT$ ${pendingOrder.price.toLocaleString()} → ${pendingOrder.expectedPoints.toLocaleString()} 鑽`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    if (popupRef.current && !popupRef.current.closed) {
                      popupRef.current.focus();
                    } else {
                      setPendingOrder(null);
                    }
                  }}
                  className="h-7 px-2 text-[11px] gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>視窗</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPendingOrder(null)}
                  className="h-7 px-2 text-slate-400 text-[11px]"
                >
                  取消
                </Button>
              </div>
            </div>
          )}

          {/* VIP 寶箱儲值 +% 加碼券（僅有可用券時出現） */}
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
              <div className="rounded-xl bg-amber-400/[0.08] border border-amber-300/35 px-3 py-1.5 flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-[#FDE68A] truncate tabular-nums">
                  {activeCoupon.label} · 剩 {remainHours}h {selectedCouponId ? `(+${estBonus.toLocaleString()} 鑽)` : ''}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCouponId((prev) => (prev ? null : activeCoupon.id))
                  }
                  className={cn(
                    'shrink-0 px-2 py-0.5 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer',
                    selectedCouponId
                      ? 'bg-amber-400/20 border-amber-300/55 text-[#FDE68A]'
                      : 'bg-white/[0.04] border-white/[0.12] text-slate-400 [@media(hover:hover)]:hover:text-white'
                  )}
                >
                  {selectedCouponId ? '已套用' : '套用'}
                </button>
              </div>
            );
          })()}

          {/* 精簡勾選列：記憶卡號 ＋ 服務條款統一靠左對齊，去除多餘外框 */}
          <div className="space-y-1.5 pt-0.5">
            {savedCard?.card4No ? (
              <div className="flex items-center justify-between gap-2 px-1 py-0.5 text-[11px] text-slate-300">
                <span className="flex items-center gap-1.5 min-w-0 truncate tabular-nums">
                  <CreditCard className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                  <span className="truncate">
                    已記憶 •••• {savedCard.card4No}
                    {savedCard.cardBankName ? ` (${savedCard.cardBankName})` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleUnbindCard}
                  disabled={isUnbindingCard}
                  className="shrink-0 inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-400 [@media(hover:hover)]:hover:text-rose-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isUnbindingCard ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                  <span>解除</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                role="checkbox"
                aria-checked={rememberCard}
                onClick={() => setRememberCard((prev) => !prev)}
                className="w-full flex items-center gap-2 px-1 py-0.5 text-left text-[11px] text-slate-400 [@media(hover:hover)]:hover:text-slate-200 transition-colors cursor-pointer select-none"
              >
                <span
                  className={cn(
                    'w-4 h-4 rounded-[5px] flex items-center justify-center border transition-colors shrink-0',
                    rememberCard
                      ? 'bg-[#FDE68A] border-[#FDE68A] text-[#120d02]'
                      : 'bg-white/[0.04] border-white/25 text-transparent'
                  )}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
                <span className="truncate">記住卡號加速下次結帳（PAYUNi 加密）</span>
              </button>
            )}

            {/* 儲值前主動勾選同意條款（維持每次開啟需主動勾選） */}
            <button
              type="button"
              role="checkbox"
              aria-checked={agreedTerms}
              onClick={() => {
                setAgreedTerms((prev) => !prev);
                setHighlightTermsError(false);
              }}
              className={cn(
                'w-full flex items-start gap-2 rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer select-none border',
                highlightTermsError && !agreedTerms
                  ? 'bg-rose-500/10 border-rose-400/50'
                  : agreedTerms
                  ? 'bg-transparent border-transparent'
                  : 'bg-white/[0.025] border-white/[0.07] [@media(hover:hover)]:hover:border-amber-300/35'
              )}
            >
              <span
                className={cn(
                  'mt-0.5 w-4 h-4 rounded-[5px] flex items-center justify-center border transition-colors shrink-0',
                  agreedTerms
                    ? 'bg-[#FDE68A] border-[#FDE68A] text-[#120d02]'
                    : highlightTermsError
                    ? 'bg-rose-500/15 border-rose-400 text-transparent'
                    : 'bg-white/[0.04] border-amber-300/50 text-transparent'
                )}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span className="text-[11px] text-slate-300 leading-snug">
                我已滿 18 歲並同意{' '}
                <Link
                  href="/legal"
                  target="_blank"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[#FDE68A] underline underline-offset-2 font-semibold"
                >
                  服務條款與退費規則
                </Link>
                <span className="text-slate-400">（數位抽卡不適用 7 日鑑賞期）</span>
                {highlightTermsError && !agreedTerms && (
                  <span className="block text-[10.5px] font-bold text-rose-400 mt-0.5">
                    請先勾選此項以繼續支付
                  </span>
                )}
              </span>
            </button>
          </div>

          {/* 主支付按鈕：常駐清晰香檳金箔質感，未勾選點擊時精準引導不死灰 */}
          <Button
            variant="luxury"
            onClick={handlePurchase}
            disabled={isProcessing}
            className="w-full h-11 text-sm"
          >
            {isProcessing ? (
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>連線安全金流中…</span>
              </span>
            ) : (
              <span className="flex items-center justify-center gap-1.5 tabular-nums">
                <span>立即支付 NT$ {currentSelectedPkg.price.toLocaleString()}</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </span>
            )}
          </Button>

          {/* 精簡單行金流信任標記 */}
          <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>信用卡 · Apple Pay · ATM · PAYUNi 安全加密入帳</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

