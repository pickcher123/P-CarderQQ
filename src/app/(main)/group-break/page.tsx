'use client';

import { useCollection, useFirestore, useMemoFirebase, useDoc } from '@/firebase';
import { collection, query, where, orderBy, doc } from 'firebase/firestore';
import Link from 'next/link';
import { SafeImage } from '@/components/safe-image';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { 
  Users, Users2, Info, ChevronDown, ChevronUp, Sparkles, Gem, ChevronRight, 
  Package, Trophy, Settings, Disc3, Monitor, Radio, ShieldCheck, Target, 
  Dices, Percent, Award, Coins 
} from 'lucide-react';
import { PPlusIcon } from '@/components/icons';
import { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSystemConfig } from '@/components/providers/system-config-provider';

interface GroupBreak {
  id: string;
  title: string;
  imageUrl: string;
  pricePerSpot?: number;
  totalSpots?: number;
  breakType: 'spot' | 'team';
  spots?: { userId?: string }[];
  teams?: { userId?: string; price?: number }[];
  status: 'draft' | 'published' | 'in_progress' | 'completed';
  currency?: 'diamond' | 'p-point';
  createdAt: { seconds: number, nanoseconds: number };
}

const GroupBreakCard = ({ groupBreak, index, cardOpacity }: { groupBreak: GroupBreak, index: number, cardOpacity: number }) => {
  const b = groupBreak;
  const participantCount = b.breakType === 'team' 
    ? (b.teams?.filter(t => t.userId).length || 0)
    : (b.spots?.filter(s => s.userId).length || 0);
  
  const totalSpots = b.breakType === 'team'
    ? (b.teams?.length || 0)
    : (b.totalSpots || 0);

  const progress = totalSpots > 0 ? Math.min(100, Math.round((participantCount / totalSpots) * 100)) : 0;
  const isFull = totalSpots > 0 && participantCount >= totalSpots;
  const isCompleted = b.status === 'completed';
  const isInProgress = b.status === 'in_progress';
  const currency = b.currency || 'p-point';

  const minTeamPrice = useMemo(() => {
    if (b.breakType !== 'team' || !b.teams?.length) return 0;
    const prices = b.teams.map(t => t.price || 0).filter(p => p > 0);
    return prices.length ? Math.min(...prices) : 0;
  }, [b]);

  return (
    <Link 
        href={`/group-break/${b.id}`} 
        className={cn(
            "group relative flex flex-col p-3.5 sm:p-5 bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] rounded-xl shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-[border-color,background-color,transform] duration-200 hover:border-amber-300/50 hover:-translate-y-0.5 select-none",
            "animate-fade-in-up"
        )}
    >
        {/* 上方封面圖片容器 */}
        <div className="relative aspect-[16/10] sm:aspect-[16/10] rounded-lg overflow-hidden bg-black/60 border border-white/[0.08] shadow-inner flex items-center justify-center p-1.5 sm:p-2">
            {b.imageUrl && (
              <div 
                className="absolute inset-0 bg-cover bg-center blur-2xl scale-125 opacity-25 pointer-events-none"
                style={{ backgroundImage: `url(${b.imageUrl})` }}
              />
            )}
            <SafeImage 
                src={b.imageUrl} 
                alt={b.title} 
                fill 
                className={cn(
                    "object-contain p-1 transition-all duration-500 group-hover:scale-105",
                    isCompleted && "grayscale brightness-60"
                )} 
            />

            {/* 狀態標籤 */}
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
                {isCompleted ? (
                  <Badge className="bg-slate-900/90 text-slate-300 font-bold text-[11px] px-2.5 py-0.5 rounded-full border border-white/10">
                    已結束
                  </Badge>
                ) : isInProgress ? (
                  <Badge className="bg-rose-500/90 text-white font-bold text-[11px] px-2.5 py-0.5 rounded-full shadow-md border-none">
                    直播中
                  </Badge>
                ) : isFull ? (
                  <Badge className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[11px] px-2.5 py-0.5 rounded-full shadow-md border-none">
                    已滿團
                  </Badge>
                ) : (
                  <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold text-[11px] px-2.5 py-0.5 rounded-full backdrop-blur-md">
                    開團中
                  </Badge>
                )}
            </div>
        </div>

        {/* 下方標題與資訊欄 */}
        <div className="mt-3 space-y-2.5">
            <h3 className="font-headline text-base sm:text-lg font-black text-white tracking-tight group-hover:text-[#FDE68A] transition-colors line-clamp-1">
                {b.title}
            </h3>
            <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">參與金額</span>
                    <div className="flex items-center gap-1.5">
                        {currency === 'diamond' ? (
                            <Gem className="w-4 h-4 text-cyan-300 shrink-0" />
                        ) : (
                            <PPlusIcon className="w-4 h-4 text-amber-300 shrink-0" />
                        )}
                        <span className={cn("font-code text-xl sm:text-2xl font-black tabular-nums", currency === 'diamond' ? "text-cyan-300" : "text-[#FDE68A]")}>
                            {b.breakType === 'spot' 
                              ? `${b.pricePerSpot?.toLocaleString()}` 
                              : minTeamPrice > 0 ? `${minTeamPrice.toLocaleString()} 起` : '依隊伍定價'}
                        </span>
                        {b.breakType === 'spot' && <span className="text-[10px] font-bold text-slate-400">/ 位置</span>}
                    </div>
                </div>

                <div className="text-right space-y-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-end gap-2">
                        <span>募集進度</span>
                        <span className="font-code text-white text-xs font-black tabular-nums">{participantCount} / {totalSpots}</span>
                    </div>
                    <div className="w-28 sm:w-36 h-2 bg-black/50 rounded-full overflow-hidden border border-white/[0.08]">
                        <div className="h-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 transition-all duration-700" style={{ width: `${progress}%` }} />
                    </div>
                </div>
            </div>
        </div>
    </Link>
  );
};


export default function GroupBreakPage() {
  const firestore = useFirestore();
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'available' | 'sold' | 'team' | 'spot'>('all');

  const { systemConfig } = useSystemConfig();
  
  const groupBreaksQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'groupBreaks'), where('status', 'in', ['published', 'in_progress', 'completed']));
  }, [firestore]);

  const { data: groupBreaks, isLoading } = useCollection<GroupBreak>(groupBreaksQuery);

  const { publishedBreaks, completedBreaks } = useMemo(() => {
    if (!groupBreaks) return { publishedBreaks: [], completedBreaks: [] };
    const sorted = [...groupBreaks].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    const active = sorted.filter(b => b.status === 'published' || b.status === 'in_progress');
    const completed = sorted.filter(b => b.status === 'completed');
    return { publishedBreaks: active, completedBreaks: completed };
  }, [groupBreaks]);

  const filteredPublishedBreaks = useMemo(() => {
    return publishedBreaks.filter(b => {
      const participantCount = b.breakType === 'team' 
        ? (b.teams?.filter(t => t.userId).length || 0)
        : (b.spots?.filter(s => s.userId).length || 0);
      const totalSpots = b.breakType === 'team' ? (b.teams?.length || 0) : (b.totalSpots || 0);
      const isFull = totalSpots > 0 && participantCount >= totalSpots;

      if (filterMode === 'available') return !isFull;
      if (filterMode === 'sold') return isFull;
      if (filterMode === 'team') return b.breakType === 'team';
      if (filterMode === 'spot') return b.breakType === 'spot';
      return true;
    });
  }, [publishedBreaks, filterMode]);

  const displayedCompletedBreaks = showAllCompleted ? completedBreaks : completedBreaks.slice(0, 4);

  if (!isLoading && systemConfig?.featureFlags?.isGroupBreakEnabled === false) {
    return (
        <div className="container py-32 flex flex-col items-center justify-center min-h-[60vh] text-center space-y-8 animate-fade-in-up">
            <div className="p-10 rounded-full bg-cyan-500/10 border border-cyan-500/20 animate-pulse shadow-[0_0_50px_rgba(6,182,212,0.2)]">
                <Settings className="w-20 h-20 text-cyan-400" />
            </div>
            <div className="space-y-3">
                <h2 className="text-4xl font-black font-headline tracking-widest text-white italic">維護中</h2>
                <p className="text-muted-foreground font-medium max-w-md mx-auto leading-relaxed">
                    團拆正在調整直播串流配置與獎品派發系統，請各位藏友耐心等候。
                </p>
            </div>
            <Button asChild variant="outline" className="h-12 px-10 rounded-xl border-cyan-500/30 hover:bg-cyan-500/5 text-cyan-400 font-bold transition-all">
                <Link href="/">返回榮耀大廳</Link>
            </Button>
        </div>
    )
  }

  const cardOpacity = systemConfig?.cardOpacity ?? 0.85;

  return (
    <div className="min-h-screen relative overflow-hidden pb-24 text-white">
      {/* Background Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[420px] bg-gradient-to-b from-amber-500/10 via-amber-400/5 to-transparent blur-[140px] pointer-events-none -z-10" />

      <div className="container px-3 sm:px-6 py-3 sm:py-8 max-w-7xl mx-auto space-y-6 sm:space-y-8">

        {/* === 區塊一（一體化）：直播團拆抬頭 × 篩選列 × 開團中場次 === */}
        <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden">
            {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
            <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
            <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
            <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

            {/* 1A. 頂部標題與狀態摘要 */}
            <div className="relative p-5 sm:p-7 border-b border-amber-300/15 overflow-hidden">
                <div className="absolute -top-20 -left-10 w-80 h-44 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 sm:gap-4">
                        <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.35),0_8px_20px_rgba(0,0,0,0.55)] flex items-center justify-center shrink-0">
                            <Radio className="w-5 h-5 sm:w-7 sm:h-7 text-[#FDE68A]" />
                        </div>
                        <div className="space-y-1">
                            <h1 className="font-headline text-2xl sm:text-3xl font-black tracking-wide flex items-center gap-1.5">
                                <span className="text-white">直播</span>
                                <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">團拆</span>
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                                線上實體拆盒直播，公開透明分配各隊伍或位置球星卡
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Dialog>
                            <DialogTrigger asChild>
                                <Button className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-xs font-black shadow-[0_6px_18px_rgba(245,158,11,0.28)] transition-all gap-1.5 group cursor-pointer">
                                    <Dices className="w-3.5 h-3.5 text-[#120d02] group-hover:rotate-45 transition-transform" />
                                    <span>玩法說明</span>
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="w-[calc(100vw-24px)] sm:w-full max-w-2xl max-h-[86dvh] overflow-y-auto rounded-2xl bg-[#0a0f1c]/95 border border-white/[0.1] border-t-2 border-t-amber-300/65 text-white backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
                                <DialogHeader>
                                    <DialogTitle className="text-xl md:text-2xl font-black text-[#FDE68A] flex items-center gap-2 font-headline">
                                        <Target className="w-6 h-6 text-[#FDE68A]" />
                                        團拆模式規則說明
                                    </DialogTitle>
                                </DialogHeader>
                                <div className="space-y-4 py-3 text-sm text-slate-300">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                            <div className="flex items-center gap-2 text-[#FDE68A] font-bold">
                                                <Users className="w-4 h-4" /> 自由認購位置
                                            </div>
                                            <p className="text-xs text-slate-400">購買「團拆活動」中的特定位置或隊伍名額。</p>
                                        </div>
                                        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                            <div className="flex items-center gap-2 text-[#FDE68A] font-bold">
                                                <Award className="w-4 h-4" /> 滿團即安排拆卡
                                            </div>
                                            <p className="text-xs text-slate-400">當所有名額售出後，活動狀態轉為「已滿團」備拆。</p>
                                        </div>
                                        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                            <div className="flex items-center gap-2 text-rose-400 font-bold">
                                                <Radio className="w-4 h-4" /> 線上直播拆盒
                                            </div>
                                            <p className="text-xs text-slate-400">平台安排線上直播，現場開封實體卡盒配對分配。</p>
                                        </div>
                                        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                                            <div className="flex items-center gap-2 text-emerald-400 font-bold">
                                                <ShieldCheck className="w-4 h-4" /> 開獎紀錄查驗
                                            </div>
                                            <p className="text-xs text-slate-400">活動結束後可隨時於頁面回放查看最終配對結果。</p>
                                        </div>
                                    </div>
                                </div>
                            </DialogContent>
                        </Dialog>

                        <div className="h-9 px-3.5 rounded-xl bg-black/40 border border-white/[0.08] flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                            <span className="text-xs text-slate-300 font-medium">開團中</span>
                            <span className="font-code font-black text-emerald-300 text-sm tabular-nums">
                                {isLoading ? '--' : publishedBreaks.length}
                            </span>
                        </div>

                        <div className="h-9 px-3.5 rounded-xl bg-black/40 border border-white/[0.08] flex items-center gap-2">
                            <span className="text-xs text-slate-400 font-medium">已完結</span>
                            <span className="font-code font-bold text-[#FDE68A] text-sm tabular-nums">
                                {isLoading ? '--' : completedBreaks.length}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* 1B. 內嵌篩選控制列 */}
            <div className="relative z-10 bg-black/35 border-b border-white/[0.07] px-4 sm:px-7 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                    <h2 className="text-sm sm:text-base font-bold tracking-tight font-headline text-white">
                        開團中場次
                    </h2>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-black/50 border border-white/[0.08] self-start sm:self-auto overflow-x-auto max-w-full">
                    {[
                        { id: 'all', label: `全部 (${publishedBreaks.length})` },
                        { id: 'available', label: '未滿團' },
                        { id: 'sold', label: '已滿團' },
                        { id: 'team', label: '隊伍制' },
                        { id: 'spot', label: '位置制' },
                    ].map((tab) => {
                        const isActive = filterMode === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFilterMode(tab.id as any)}
                                className={cn(
                                    "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap tabular-nums",
                                    isActive
                                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm"
                                        : "text-slate-400 hover:text-white"
                                )}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 1C. 內嵌開團場次展示艙 */}
            <div className="relative z-10 p-4 sm:p-7 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5">
                    {isLoading && Array.from({ length: 2 }).map((_, i) => (
                        <div key={i} className="aspect-video rounded-xl overflow-hidden bg-white/[0.03] border border-white/[0.08]"><Skeleton className="h-full w-full" /></div>
                    ))}
                    {!isLoading && filteredPublishedBreaks.map((b, i) => (
                        <GroupBreakCard key={b.id} groupBreak={b} index={i} cardOpacity={cardOpacity} />
                    ))}
                    {!isLoading && filteredPublishedBreaks.length === 0 && (
                        <div className="col-span-full text-center py-14 sm:py-16 text-slate-400 border border-white/[0.06] rounded-xl bg-black/25 space-y-2.5">
                            <p className="font-bold text-sm text-slate-200 tracking-wide">
                                {filterMode !== 'all' ? '此分類下暫無對應的開團場次' : '目前沒有正在開團或播映的場次'}
                            </p>
                            {filterMode !== 'all' ? (
                                <Button size="sm" variant="outline" onClick={() => setFilterMode('all')} className="rounded-xl border-amber-300/35 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20 text-xs font-bold">
                                    查看全部開團場次
                                </Button>
                            ) : (
                                <p className="text-xs text-slate-500">請關注官方發布訊息，下一波團拆即將上架！</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>

        {/* === 區塊二（一體化）：精彩回顧紀錄 === */}
        <div className="relative rounded-2xl border border-amber-300/20 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_20px_56px_rgba(0,0,0,0.7)] overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-300/60 to-transparent pointer-events-none z-20" />
            <div className="px-4 sm:px-7 py-4 bg-black/30 border-b border-white/[0.07] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                    <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                    <Trophy className="w-4 h-4 text-[#FDE68A]" />
                    <h2 className="text-base sm:text-lg font-black tracking-wide font-headline text-white">
                        精彩回顧紀錄
                    </h2>
                    <span className="text-xs font-code font-bold text-[#FDE68A] tabular-nums">
                        {completedBreaks.length} 場
                    </span>
                </div>
            </div>

            <div className="p-4 sm:p-7 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5 opacity-95">
                    {!isLoading && displayedCompletedBreaks.map((b, i) => (
                        <GroupBreakCard key={b.id} groupBreak={b} index={i} cardOpacity={cardOpacity} />
                    ))}
                    {!isLoading && completedBreaks.length === 0 && (
                        <div className="col-span-full text-center py-12 rounded-xl bg-black/25 border border-white/[0.06] text-slate-500 text-xs">
                            <p>目前沒有已完成的團拆紀錄。</p>
                        </div>
                    )}
                </div>

                {!isLoading && completedBreaks.length > 4 && (
                    <div className="pt-1 flex justify-center">
                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => setShowAllCompleted(!showAllCompleted)}
                            className="rounded-xl px-6 h-10 border-amber-300/35 bg-amber-400/10 hover:bg-amber-400/20 text-[#FDE68A] font-bold shadow-lg transition-all cursor-pointer"
                        >
                            {showAllCompleted ? (
                                <><ChevronUp className="mr-1.5 h-4 w-4" /> 收合紀錄</>
                            ) : (
                                <><ChevronDown className="mr-1.5 h-4 w-4" /> 查看更多紀錄 ({completedBreaks.length - 4})</>
                            )}
                        </Button>
                    </div>
                )}
            </div>
        </div>

      </div>
    </div>
  );
}
