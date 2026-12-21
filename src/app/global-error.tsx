'use client';

import { useEffect } from 'react';
import './globals.css';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Global ErrorBoundary]', error);
  }, [error]);

  return (
    <html lang="zh-Hant" className="bg-[#070b14] text-slate-100">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>系統發生非預期錯誤｜P+Carder</title>
      </head>
      <body className="min-h-[100dvh] w-full m-0 p-4 flex items-center justify-center bg-[#070b14] font-sans antialiased">
        <div className="w-full max-w-md rounded-2xl bg-[#0a0f1c] border border-white/10 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-7 sm:p-8 text-center space-y-5">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center text-[#FDE68A] text-2xl font-black">
            !
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-black text-white">
              系統發生非預期錯誤
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              很抱歉造成不便，您的點數與卡片資產不受影響。請重新整理頁面以恢復正常瀏覽。
            </p>
            {error?.digest && (
              <p className="text-[11px] font-mono text-slate-500">
                錯誤代碼：{error.digest}
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-sm font-black cursor-pointer"
            >
              重新載入
            </button>
            <a
              href="/"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white/[0.05] border border-white/10 text-slate-200 text-sm font-bold no-underline"
            >
              返回首頁
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
