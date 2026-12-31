// src/app/payment/result/page.tsx
'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Loader2, CheckCircle2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

const RETURN_TO_STORAGE_KEY = 'pcarder_payment_return_to';

function resolveSafeReturnTarget(): { href: string; label: string; shortName: string } {
  try {
    const raw = window.sessionStorage.getItem(RETURN_TO_STORAGE_KEY)?.trim() || '';
    window.sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
    if (
      raw.startsWith('/') &&
      !raw.startsWith('//') &&
      !raw.startsWith('/payment') &&
      !raw.startsWith('/admin') &&
      !raw.startsWith('/login')
    ) {
      if (raw.startsWith('/wish-pack')) {
        return { href: raw, label: '返回自選卡池繼續開抽', shortName: '自選卡池' };
      }
      if (raw.startsWith('/draw/open')) {
        return { href: raw, label: '返回剛剛的卡池繼續開抽', shortName: '原本卡池' };
      }
      if (raw.startsWith('/draw')) {
        return { href: raw, label: '返回一番賞卡池繼續開抽', shortName: '一番賞卡池' };
      }
      return { href: raw, label: '返回原本頁面', shortName: '原本頁面' };
    }
  } catch {
    // ignore storage access issues
  }
  return { href: '/draw?mode=god-pack', label: '返回抽卡大廳', shortName: '抽卡大廳' };
}

function PaymentResultContent() {
  const router = useRouter();
  const [isPopupMode, setIsPopupMode] = useState(false);
  const [returnTarget, setReturnTarget] = useState({
    href: '/draw?mode=god-pack',
    label: '返回抽卡大廳',
    shortName: '抽卡大廳',
  });

  useEffect(() => {
    const hasOpener = typeof window !== 'undefined' && Boolean(window.opener && !window.opener.closed);
    setIsPopupMode(hasOpener);

    if (hasOpener) {
      try {
        window.opener.postMessage(
          { type: 'PAYUNI_PAYMENT_RETURNED' },
          window.location.origin
        );
      } catch {
        // 忽略跨來源 postMessage 限制
      }
      const closeTimer = setTimeout(() => {
        window.close();
      }, 1800);
      return () => clearTimeout(closeTimer);
    }

    const resolved = resolveSafeReturnTarget();
    setReturnTarget(resolved);

    const redirectTimer = setTimeout(() => {
      router.push(resolved.href);
    }, 3500);
    return () => clearTimeout(redirectTimer);
  }, [router]);

  return (
    <div className="flex flex-col items-center justify-center text-center space-y-5">
      <div className="relative">
        <div className="absolute -inset-2 rounded-full bg-amber-400/15 blur-xl pointer-events-none" />
        <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300/20 via-[#12192c] to-black/80 border border-amber-300/45 flex items-center justify-center shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
          {isPopupMode ? (
            <CheckCircle2 className="h-8 w-8 text-emerald-400" />
          ) : (
            <Loader2 className="h-8 w-8 animate-spin text-[#FDE68A]" />
          )}
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-xl sm:text-2xl font-black text-white tracking-wide">
          {isPopupMode ? '付款程序已完成' : '正在同步您的儲值點數'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm">
          {isPopupMode ? (
            <>
              原視窗將即時更新您的鑽石餘額。
              <br />
              本視窗將於 2 秒內自動關閉。
            </>
          ) : (
            <>
              金流確認後鑽石將自動入帳，
              <br />
              即將自動帶您返回{returnTarget.shortName}。
            </>
          )}
        </p>
      </div>

      <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-400/25 px-3 py-1 rounded-full">
        <ShieldCheck className="w-3.5 h-3.5" />
        <span>PAYUNi 統一金流安全交易回傳</span>
      </div>

      <div className="pt-2 flex flex-wrap justify-center gap-3 w-full">
        {isPopupMode ? (
          <Button
            type="button"
            onClick={() => window.close()}
            className="h-10 px-6 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs cursor-pointer"
          >
            立即關閉視窗並返回抽卡
          </Button>
        ) : (
          <>
            <Button
              asChild
              className="h-10 px-6 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs"
            >
              <Link href={returnTarget.href}>{returnTarget.label}</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-10 px-5 rounded-xl border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 font-bold text-xs"
            >
              <Link href="/profile">查看會員中心</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export default function PaymentResultPage() {
  return (
    <div className="min-h-[100dvh] w-full bg-[#0a0f1c] flex items-center justify-center px-4 py-12 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[520px] h-[260px] bg-amber-400/10 blur-[120px] pointer-events-none" />
      <div className="relative w-full max-w-md rounded-2xl bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-7 sm:p-9">
        <Suspense
          fallback={
            <div className="flex flex-col items-center py-8 gap-3">
              <Loader2 className="h-10 w-10 animate-spin text-[#FDE68A]" />
              <span className="text-xs text-slate-400">正在確認付款狀態...</span>
            </div>
          }
        >
          <PaymentResultContent />
        </Suspense>
      </div>
    </div>
  );
}
