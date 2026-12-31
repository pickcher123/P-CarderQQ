import { Skeleton } from '@/components/ui/skeleton';

export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-in fade-in-0 duration-150">
      {/* 頁首標題骨架 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48 rounded-lg bg-slate-200/80" />
          <Skeleton className="h-4 w-72 rounded-md bg-slate-200/60" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28 rounded-xl bg-slate-200/80" />
          <Skeleton className="h-9 w-32 rounded-xl bg-slate-200/80" />
        </div>
      </div>

      {/* 頂部 KPI 卡片骨架 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3 shadow-sm"
          >
            <Skeleton className="h-4 w-24 rounded bg-slate-200/70" />
            <Skeleton className="h-7 w-32 rounded-lg bg-slate-200/90" />
            <Skeleton className="h-3 w-20 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      {/* 主表格／內容區塊骨架 */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100">
          <Skeleton className="h-9 w-64 rounded-xl bg-slate-200/70" />
          <Skeleton className="h-9 w-36 rounded-xl bg-slate-200/70" />
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-xl bg-slate-100" />
        ))}
      </div>
    </div>
  );
}
