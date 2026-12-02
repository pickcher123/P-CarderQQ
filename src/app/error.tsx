'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[App ErrorBoundary]', error);
  }, [error]);

  return (
    <div className="min-h-[80dvh] w-full flex items-center justify-center bg-[#070b14] px-4 py-12">
      <div className="relative w-full max-w-md rounded-2xl bg-[#0a0f1c] border border-white/[0.1] border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-7 sm:p-8 text-center space-y-5 overflow-hidden">
        <div className="absolute -top-14 left-1/2 -translate-x-1/2 w-56 h-28 bg-amber-400/10 blur-2xl pointer-events-none" />

        <div className="relative mx-auto w-14 h-14 rounded-2xl bg-white/[0.04] border border-amber-300/35 flex items-center justify-center">
          <AlertTriangle className="w-7 h-7 text-[#FDE68A]" />
        </div>

        <div className="space-y-2 relative">
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            頁面暫時發生異常
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            系統載入過程遇到非預期錯誤，您的帳戶點數與收藏卡片皆安全無虞。請點擊下方按鈕重新載入或返回首頁。
          </p>
          {error?.digest && (
            <p className="text-[11px] font-mono text-slate-500 pt-1">
              錯誤代碼：{error.digest}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2 relative">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-sm font-black shadow-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>重新載入頁面</span>
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-slate-200 text-sm font-bold transition-colors"
          >
            <Home className="w-4 h-4 text-[#FDE68A]" />
            <span>返回首頁</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
