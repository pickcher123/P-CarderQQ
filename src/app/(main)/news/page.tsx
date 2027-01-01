'use client';

import { useState,useEffect,useMemo,useRef,Suspense } from 'react';
import { SafeImage } from '@/components/safe-image';
import { useRequest,useFirestore,useMemoFirebase } from '@/firebase';
import { collection,query,orderBy,limit } from 'firebase/firestore';
import { sanitizeHtml } from '@/lib/sanitize-html';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Newspaper,
  Calendar,
  ChevronLeft,
  Loader2,Pin,
  Search,ArrowRight,X,Megaphone,
  Share2,
  ExternalLink
} from 'lucide-react';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { OFFICIAL_NEWS_LIST } from '@/lib/default-news';
import { OpeningKobeDmBanner } from '@/components/news/OpeningKobeDmBanner';
import { useToast } from '@/hooks/use-toast';
import { ScrollToTopButton } from '@/components/ui/scroll-to-top-button';

interface NewsItem {
    id: string;
    title: string;
    content: string;
    category: string;
    type: 'text' | 'image';
    imageUrl?: string;
    createdAt?: { seconds: number };
    isPinned?: boolean;
    isDeleted?: boolean;
    websiteUrl?: string;
    eventUrl?: string;
}

function NewsPageContent() {
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const { toast } = useToast();

  const resolveShareUrl = (raw?: string, fallbackPath?: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pcarder.com';
    const trimmed = (raw || '').trim();
    if (!trimmed) return fallbackPath ? `${origin}${fallbackPath}` : origin;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `${origin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  };

  const handleShareNews = async (item: NewsItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const websiteLink = resolveShareUrl(item.websiteUrl);
    const eventLink = resolveShareUrl(item.eventUrl, `/news?id=${encodeURIComponent(item.id)}`);
    const shareText = `📢 ${item.title}\n\n🌐 官網連結：${websiteLink}\n🎯 活動連結：${eventLink}`;

    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: item.title,
          text: shareText,
          url: eventLink,
        });
        return;
      }
    } catch {
      // 使用者取消或不支援原生分享時退回剪貼簿複製
    }

    try {
      await navigator.clipboard.writeText(shareText);
      toast({
        title: '已複製分享內容與連結！',
        description: '已包含公告標題、官網連結與活動連結，可直接貼上分享。',
      });
    } catch {
      toast({
        variant: 'destructive',
        title: '複製失敗',
        description: '請手動複製網址進行分享。',
      });
    }
  };

  const newsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'news'), orderBy('createdAt', 'desc'), limit(50));
  }, [firestore]);

  const { data: newsItems, isLoading: isLoadingNews } = useRequest<NewsItem[]>(newsQuery);

  // 合併雲端最新消息與官方旗艦公告 (置頂優先，接著時間由新到舊)
  const effectiveNews = useMemo(() => {
    const rawItems = newsItems || [];
    const customItems = rawItems.filter(n => !n.isDeleted);
    const existingIds = new Set(rawItems.map(n => n.id));
    const remainingOfficial = OFFICIAL_NEWS_LIST.filter(n => !existingIds.has(n.id));
    const all = [...customItems, ...remainingOfficial];
    return all.sort((a, b) => {
      const aPinned = Boolean(a.isPinned);
      const bPinned = Boolean(b.isPinned);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
    });
  }, [newsItems]);

  // 取得所有現有分類與統計數量
  const { categories, categoryCounts } = useMemo(() => {
    if (!effectiveNews || effectiveNews.length === 0) return { categories: ['ALL'], categoryCounts: { ALL: 0 } as Record<string, number> };
    const cats = new Set<string>();
    const counts: Record<string, number> = { ALL: effectiveNews.length };
    
    effectiveNews.forEach(n => {
      const cat = n.category?.trim() || '官方公告';
      cats.add(cat);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return { 
      categories: ['ALL', ...Array.from(cats)],
      categoryCounts: counts
    };
  }, [effectiveNews]);

  const autoOpenedIdRef = useRef<string | null>(null);

  // 當網址帶有 id 參數時，僅自動開啟一次對應的消息詳細內容（關閉後不再因即時更新重開）
  useEffect(() => {
    const targetId = searchParams.get('id');
    if (targetId && autoOpenedIdRef.current !== targetId && effectiveNews && effectiveNews.length > 0) {
      const item = effectiveNews.find(n => n.id === targetId);
      if (item) {
        autoOpenedIdRef.current = targetId;
        setSelectedNews(item);
      }
    }
  }, [searchParams, effectiveNews]);

  // 篩選與排序邏輯 (置頂優先，接著是時間)
  const filteredNews = useMemo(() => {
    if (!effectiveNews) return [];
    return effectiveNews.filter(item => {
      const matchesCat = selectedCategory === 'ALL' || (item.category?.trim() || '官方公告') === selectedCategory;
      const matchesSearch = !searchTerm.trim() || 
        item.title?.toLowerCase().includes(searchTerm.toLowerCase()) || 
        (item.content && item.content.toLowerCase().includes(searchTerm.toLowerCase()));
      return matchesCat && matchesSearch;
    }).sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
    });
  }, [effectiveNews, selectedCategory, searchTerm]);

  return (
    <div className="min-h-screen pb-24 pt-4 sm:pt-8 text-slate-100 selection:bg-amber-500/30 selection:text-amber-200 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[360px] bg-amber-400/[0.06] blur-[140px] pointer-events-none" />

      <div className="container px-3.5 sm:px-6 max-w-7xl mx-auto relative z-10 space-y-4">
        {/* 上方返回導覽 */}
        <div className="flex items-center justify-between gap-4">
          <Button 
            variant="ghost" 
            asChild 
            className="h-9 px-3.5 text-xs font-bold text-slate-300 hover:text-[#FDE68A] bg-white/[0.04] hover:bg-amber-400/10 rounded-xl border border-white/[0.09] hover:border-amber-300/40 transition-all"
          >
            <Link href="/">
              <ChevronLeft className="mr-1.5 h-4 w-4 text-[#FDE68A]" /> 返回首頁
            </Link>
          </Button>
          <Button
            asChild
            variant="ghost"
            className="h-9 px-3.5 text-xs font-bold text-slate-300 hover:text-[#FDE68A] bg-white/[0.04] hover:bg-amber-400/10 rounded-xl border border-white/[0.09] hover:border-amber-300/40 transition-all"
          >
            <Link href="/changelog">
              歷史更新日誌 &rarr;
            </Link>
          </Button>
        </div>

        {/* 一體化最新消息展櫃（標題 × 搜尋分類列 × 消息網格） */}
        <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
          <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
          <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
          <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

          {/* 1. 標題艙 */}
          <div className="relative p-5 sm:p-7 border-b border-amber-300/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden">
            <div className="absolute -top-20 -left-10 w-80 h-44 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
            <div className="relative z-10 flex items-center gap-3.5 sm:gap-4">
              <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.35)] flex items-center justify-center shrink-0">
                <Newspaper className="w-5 h-5 sm:w-7 sm:h-7 text-[#FDE68A]" />
              </div>
              <div className="space-y-1">
                <h1 className="font-headline text-2xl sm:text-3xl font-black tracking-wide flex items-center gap-1.5">
                  <span className="text-white">最新</span>
                  <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">消息公告</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-400">
                  掌握官方活動公告、機台更新與限定企劃
                </p>
              </div>
            </div>
            <div className="relative z-10 flex items-center gap-2 self-start sm:self-auto">
              <span className="text-xs font-mono font-bold text-[#FDE68A] px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/35 tabular-nums">
                共 {filteredNews.length} 則公告
              </span>
            </div>
          </div>

          {/* 1.5 開幕慶宣傳 DM（即時讀取後台 Kobe 卡池與卡片主檔） */}
          <OpeningKobeDmBanner />

          {/* 2. 內嵌搜尋與分類控制列 */}
          <div className="relative z-10 bg-black/35 border-b border-white/[0.07] px-4 sm:px-7 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => {
                const count = categoryCounts[cat] || 0;
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 border cursor-pointer tabular-nums",
                      isSelected
                        ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200 font-black shadow-sm"
                        : "bg-white/[0.03] text-slate-300 border-white/[0.08] hover:border-amber-300/35 hover:text-white"
                    )}
                  >
                    <span>{cat === 'ALL' ? '全部消息' : cat}</span>
                    <span className={cn(
                      "text-[10px] px-1.5 py-0.2 rounded-full font-mono font-black",
                      isSelected ? "bg-[#120d02]/15 text-[#120d02]" : "bg-white/[0.06] text-slate-400"
                    )}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-amber-200/60" />
              <Input
                type="text"
                placeholder="搜尋消息標題或活動關鍵字..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-8 h-9 bg-white/[0.03] border-white/[0.09] rounded-xl text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/50 focus-visible:ring-0"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 3. 內嵌消息卡片展艙 */}
          <div className="relative z-10 p-4 sm:p-7 bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-start">
              {isLoadingNews ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="aspect-video w-full rounded-xl overflow-hidden bg-white/[0.03] border border-white/[0.08]">
                    <Skeleton className="w-full h-full" />
                  </div>
                ))
              ) : (
                filteredNews.map((item) => {
                  const hasCoverImage = item.type === 'image' && Boolean(item.imageUrl);
                  const createdSec = item.createdAt?.seconds;
                  const formattedDate =
                    typeof createdSec === 'number' && Number.isFinite(createdSec)
                      ? format(new Date(createdSec * 1000), 'yyyy-MM-dd')
                      : '';
                  return (
                  <div 
                    key={item.id} 
                    onClick={() => setSelectedNews(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedNews(item);
                      }
                    }}
                    className="group relative block cursor-pointer select-none"
                    role="button"
                    tabIndex={0}
                    aria-label={item.title}
                  >
                    <div className={cn(
                      "overflow-hidden bg-white/[0.03] hover:bg-white/[0.05] border rounded-xl transition-[border-color,background-color,transform] duration-200 shadow-[0_8px_24px_rgba(0,0,0,0.45)]",
                      item.isPinned 
                        ? "border-amber-300/45 hover:border-amber-300/75" 
                        : "border-white/[0.08] hover:border-amber-300/45",
                      "group-hover:-translate-y-1"
                    )}>
                      {hasCoverImage ? (
                        /* 純圖片公告卡：完全貼合圖片尺寸 + 右上角日期標記，點擊開啟完整文字詳情 */
                        <div className="aspect-[16/9] relative overflow-hidden bg-black/60 w-full">
                          <SafeImage 
                            src={item.imageUrl!} 
                            alt={item.title} 
                            fill 
                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                          />
                          {item.isPinned && (
                            <div className="absolute top-2.5 left-2.5 z-10">
                              <span className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[10.5px] px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
                                <Pin className="w-3 h-3 fill-[#120d02]" />
                                <span>置頂</span>
                              </span>
                            </div>
                          )}
                          {formattedDate && (
                            <div className="absolute top-2.5 right-2.5 z-10">
                              <span className="bg-[#0a0f1c]/80 backdrop-blur-sm border border-white/15 text-slate-200 font-code text-[11px] tabular-nums px-2 py-0.5 rounded shadow">
                                {formattedDate}
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* 無封面圖時保留純文字公告卡 */
                        <div className="p-4 sm:p-5 flex flex-col justify-between flex-1 space-y-3.5">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                                <span className="text-[#FDE68A]">{item.category || '官方公告'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-code tabular-nums">{item.createdAt ? format(new Date(item.createdAt.seconds * 1000), 'yyyy-MM-dd') : '---'}</span>
                              </div>
                              {item.isPinned && (
                                <span className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-[10.5px] px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <Pin className="w-3 h-3 fill-[#120d02]" />
                                  <span>置頂</span>
                                </span>
                              )}
                            </div>

                            <h3 className="font-headline text-base font-bold text-white group-hover:text-[#FDE68A] transition-colors line-clamp-2 leading-snug">
                              {item.title}
                            </h3>
                            
                            {item.content && (
                              <p className="text-xs text-slate-400 line-clamp-3 leading-relaxed font-normal">
                                {item.content.replace(/<[^>]+>/g, '')}
                              </p>
                            )}
                          </div>

                          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={(e) => handleShareNews(item, e)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-amber-400/15 border border-white/[0.08] hover:border-amber-300/40 text-slate-300 hover:text-[#FDE68A] font-semibold transition-all cursor-pointer"
                              title="分享公告（附官網與活動連結）"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>分享</span>
                            </button>
                            <span className="text-[#FDE68A] font-semibold flex items-center gap-1 text-xs group-hover:translate-x-0.5 transition-transform">
                              <span>閱讀全文</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })
              )}

              {!isLoadingNews && filteredNews.length === 0 && (
                <div className="col-span-full py-16 text-center rounded-xl bg-black/25 border border-white/[0.06] p-8 max-w-xl mx-auto">
                  <Newspaper className="h-10 w-10 mx-auto mb-3 text-amber-300/40" />
                  <h3 className="text-base font-bold text-slate-200 mb-1">找不到相關消息</h3>
                  <p className="text-xs text-slate-400 mb-4">請嘗試更換分類標籤或搜尋其他關鍵字</p>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => { setSelectedCategory('ALL'); setSearchTerm(''); }}
                    className="rounded-xl border-amber-300/35 bg-amber-400/10 text-xs font-bold text-[#FDE68A] hover:bg-amber-400/20"
                  >
                    重設所有篩選
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 消息詳細視窗 (Dialog) */}
      <Dialog open={!!selectedNews} onOpenChange={(open) => !open && setSelectedNews(null)}>
        <DialogContent className={cn(
            "bg-slate-950/98 backdrop-blur-2xl border border-slate-800 p-0 overflow-hidden shadow-2xl rounded-2xl sm:rounded-3xl text-slate-100 w-[94vw] sm:w-[90vw] md:w-full max-h-[88vh] flex flex-col",
            selectedNews?.type === 'image' ? "sm:max-w-4xl" : "sm:max-w-3xl"
        )}>
          <DialogHeader className="sr-only">
            <DialogTitle>{selectedNews?.title}</DialogTitle>
            <DialogDescription>最新消息詳情</DialogDescription>
          </DialogHeader>
          
          {/* 圖片橫幅 (若為圖片模式) */}
          {selectedNews?.type === 'image' && selectedNews?.imageUrl && (
            <div className="relative w-full bg-black/95 flex items-center justify-center overflow-hidden shrink-0 max-h-[220px] sm:max-h-[320px] border-b border-slate-800/80">
              <SafeImage 
                src={selectedNews.imageUrl} 
                alt={selectedNews.title} 
                className="w-full h-full object-cover sm:object-contain max-h-[220px] sm:max-h-[320px]"
                width={1200}
                height={800}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent pointer-events-none" />
            </div>
          )}

          {/* 滾動內容區域 */}
          <div className="flex-1 overflow-y-auto min-h-0 p-5 sm:p-8 space-y-4 sm:space-y-6 text-white custom-scrollbar">
            {/* 標籤與時間 */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-amber-500 text-slate-950 font-black px-2.5 sm:px-3 py-0.5 sm:py-1 text-xs border-none shadow-md">
                  {selectedNews?.category || '官方公告'}
                </Badge>
                {selectedNews?.isPinned && (
                  <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1">
                    <Megaphone className="h-3 w-3" /> 置頂快訊
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-slate-400 text-xs font-mono">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {typeof selectedNews?.createdAt?.seconds === 'number' && Number.isFinite(selectedNews.createdAt.seconds)
                    ? format(new Date(selectedNews.createdAt.seconds * 1000), 'yyyy-MM-dd HH:mm')
                    : '---'}
                </span>
              </div>
            </div>

            {/* 完整標題 (絕不 truncate) */}
            <div>
              <h2 className="text-lg sm:text-2xl md:text-3xl font-black font-headline leading-snug tracking-tight text-left text-white break-words">
                {selectedNews?.title}
              </h2>
            </div>

            <Separator className="bg-slate-800" />

            {/* 內文區域 */}
            {selectedNews?.content && (
              <div 
                className="prose prose-invert max-w-none text-slate-300 leading-relaxed text-xs sm:text-sm md:text-base font-medium break-words space-y-3"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedNews.content) }}
              />
            )}
          </div>

          {/* 底部固定操作列 */}
          <div className="shrink-0 p-4 sm:p-5 bg-slate-900/90 border-t border-slate-800/90 backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {selectedNews && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleShareNews(selectedNews)}
                  className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-xs font-black gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  分享公告（附官網＋活動連結）
                </Button>
              )}
              {selectedNews?.eventUrl && (
                <Button asChild variant="outline" size="sm" className="rounded-xl border-amber-300/40 text-[#FDE68A] hover:text-white hover:bg-amber-400/15 text-xs font-bold gap-1">
                  <Link
                    href={selectedNews.eventUrl}
                    target={/^https?:\/\//i.test(selectedNews.eventUrl) ? '_blank' : undefined}
                    rel={/^https?:\/\//i.test(selectedNews.eventUrl) ? 'noopener noreferrer' : undefined}
                  >
                    前往活動連結
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="rounded-xl border-white/15 text-slate-300 hover:text-[#FDE68A] hover:bg-white/[0.06] text-xs font-bold">
                <Link href="/changelog">
                  歷史更新日誌 &rarr;
                </Link>
              </Button>
            </div>
            <Button 
              onClick={() => setSelectedNews(null)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-bold h-9 px-5 rounded-xl border border-slate-700 ml-auto"
            >
              關閉
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ScrollToTopButton />
    </div>
  );
}

export default function NewsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center"><Loader2 className="animate-spin h-10 w-10 text-amber-400" /></div>}>
      <NewsPageContent />
    </Suspense>
  );
}

