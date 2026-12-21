'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function MainSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Main ErrorBoundary]', error?.message || 'Unexpected error');
  }, [error]);

  return (
    <div className="min-h-[65vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-6 sm:p-8 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center text-[#FDE68A] text-xl font-black">
          !
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg sm:text-xl font-black text-white">頁面載入發生異常</h2>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            您的鑽石與卡片資產完全安全，請點擊下方按鈕重新載入此頁面。
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-sm font-black cursor-pointer hover:brightness-105 transition-all"
          >
            重新整理頁面
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.1] text-slate-200 text-sm font-bold hover:bg-white/[0.08] transition-all"
          >
            返回首頁
          </Link>
        </div>
      </div>
    </div>
  );
}
