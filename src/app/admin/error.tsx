'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function AdminSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Admin ErrorBoundary]', error?.message || 'Unexpected error');
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-lg p-6 text-center space-y-4">
        <h2 className="text-lg font-black text-slate-900">後台模組載入異常</h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          請重新載入此模組；若持續發生，請確認網路連線或重新登入管理員帳號。
        </p>
        <div className="flex items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer hover:bg-slate-800"
          >
            重新載入
          </button>
          <Link
            href="/admin"
            className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
          >
            返回營運總覽
          </Link>
        </div>
      </div>
    </div>
  );
}
