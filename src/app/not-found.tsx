import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-[100dvh] bg-[#070b14] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-7 sm:p-8 text-center space-y-5">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center font-brand font-black text-xl text-[#FDE68A] tabular-nums">
          404
        </div>
        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-black text-white">找不到此頁面</h1>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            您造訪的連結可能已失效、下架或輸入有誤，請返回首頁繼續探索。
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <Link
            href="/"
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-sm font-black hover:brightness-105 transition-all"
          >
            回到 P+Carder 首頁
          </Link>
          <Link
            href="/wish-pack"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-slate-200 text-sm font-bold hover:bg-white/[0.08] transition-all"
          >
            前往許願卡包
          </Link>
        </div>
      </div>
    </div>
  );
}
