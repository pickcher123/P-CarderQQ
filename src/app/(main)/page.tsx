'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/button';
import { ChevronRight, Sparkles, Calendar, Megaphone, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRequest, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { sanitizeHtml } from '@/lib/sanitize-html';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useState, useMemo, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { SafeImage } from '@/components/safe-image';
import { HeroStageFloor } from '@/components/hero-stage-floor';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from '@/components/ui/carousel';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { OFFICIAL_NEWS_LIST } from '@/lib/default-news';

const NewsPopup = dynamic(() => import('@/components/news-popup').then(m => m.NewsPopup), { ssr: false });
const NewsHeroPopupModal = dynamic(() => import('@/components/news/OpeningKobeDmBanner').then(m => m.NewsHeroPopupModal), { ssr: false });
const FloatingCardsBackground = dynamic(() => import('@/components/floating-cards-background').then(m => m.FloatingCardsBackground), { ssr: false });
const WhyChooseBentoGrid = dynamic(() => import('@/components/home/WhyChooseBentoGrid').then(m => m.WhyChooseBentoGrid), { ssr: false });
const HomeBigWinsShowcase = dynamic(() => import('@/components/home/HomeBigWinsShowcase').then(m => m.HomeBigWinsShowcase), { ssr: false });
const GetYourPackModal = dynamic(() => import('@/components/home/GetYourPackModal').then(m => m.GetYourPackModal), { ssr: false });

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
}

export default function Home() {
  const firestore = useFirestore();
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);
  const [isPackChoiceOpen, setIsPackChoiceOpen] = useState(false);
  const [newsApi, setNewsApi] = useState<CarouselApi>();
  const [newsCurrent, setNewsCurrent] = useState(0);

  useEffect(() => {
    if (!newsApi) return;
    setNewsCurrent(newsApi.selectedScrollSnap());
    const onSelect = () => {
      setNewsCurrent(newsApi.selectedScrollSnap());
    };
    newsApi.on('select', onSelect);
    return () => {
      newsApi.off('select', onSelect);
    };
  }, [newsApi]);

  const newsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'news'), orderBy('createdAt', 'desc'), limit(30));
  }, [firestore]);

  const { data: newsItems, isLoading: isLoadingNews } = useRequest<NewsItem[]>(newsQuery);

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
    }).slice(0, 10);
  }, [newsItems]);

  const { systemConfig } = useSystemConfig();

  return (
    <div className="flex flex-col min-h-screen">
      <NewsPopup prefetchedNews={newsItems} />
      
      {/* 英雄區塊 (Hero Section) */}
      <section className="relative min-h-[calc(100svh-4rem)] flex items-center justify-center overflow-hidden py-10 md:py-14">
        {(systemConfig?.showFloatingBackground !== false) && <FloatingCardsBackground />}

        {/* 立體賽博光學展台底座與透視地坪材質 (Cyber-Luxe Stage Floor Material) */}
        <HeroStageFloor />

        {/* Ambient Top Glow (純徑向漸層，零 GPU blur 開銷) */}
        <div
          className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[680px] h-[400px] rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at center, rgba(245,158,11,0.11) 0%, transparent 70%)' }}
        />
        <div
          className="absolute top-1/3 left-1/3 w-[460px] h-[300px] rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at center, rgba(6,182,212,0.08) 0%, transparent 70%)' }}
        />

        <div className="container relative z-10 text-center space-y-6 sm:space-y-8 px-4 max-w-5xl mx-auto my-auto">
          {systemConfig?.announcement && (
            <div className="max-w-2xl mx-auto mb-4 animate-fade-in-up">
              <div className="bg-[#0a0f1c]/95 border border-amber-300/30 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 text-left shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
                <div className="p-2.5 bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#E0A326] rounded-xl shrink-0 text-[#1a1103] shadow-sm">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-slate-200 font-bold text-xs sm:text-sm leading-snug truncate">{systemConfig.announcement}</p>
                </div>
              </div>
            </div>
          )}
          
          <div className="space-y-4 sm:space-y-5 animate-fade-in-up">
            {/* 裝飾發光層移至 h1 外，避免螢幕閱讀器重複朗讀 P+CARDER */}
            <div className="relative inline-block mx-auto max-w-full">
              <span
                className="font-brand text-[3.1rem] xs:text-[3.5rem] sm:text-6xl md:text-7xl lg:text-8xl xl:text-9xl font-black tracking-tight leading-none absolute inset-0 flex items-center justify-center text-amber-400/20 blur-[28px] sm:blur-[34px] pointer-events-none select-none whitespace-nowrap"
                aria-hidden="true"
              >
                P+CARDER
              </span>
              <h1 className="font-brand text-[3.1rem] xs:text-[3.5rem] sm:text-6xl md:text-7xl lg:text-8xl xl:text-9xl font-black tracking-tight leading-none relative select-none whitespace-nowrap inline-block bg-clip-text text-transparent bg-gradient-to-b from-white via-slate-100 to-[#FDE68A]/95 drop-shadow-[0_4px_30px_rgba(245,158,11,0.32)]">
                P+CARDER
              </h1>
            </div>

            {/* 標題底部光學地平飾條 */}
            <div className="flex flex-nowrap items-center justify-center gap-2.5 sm:gap-3.5 my-2.5 sm:my-3 opacity-95 pointer-events-none w-full max-w-lg mx-auto px-2 sm:px-4 overflow-hidden">
              <div className="h-[1px] flex-1 max-w-[40px] sm:max-w-[76px] bg-gradient-to-r from-transparent via-amber-400/60 to-amber-300 shrink" />
              <div className="flex items-center gap-2 text-sm sm:text-base font-bold tracking-[0.2em] whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rotate-45 bg-amber-300 shrink-0" />
                <span className="whitespace-nowrap text-[#FDE68A] drop-shadow-[0_1px_12px_rgba(253,230,138,0.28)]">
                  抽卡，從來不只是抽卡而已
                </span>
                <span className="w-1.5 h-1.5 rotate-45 bg-amber-300 shrink-0" />
              </div>
              <div className="h-[1px] flex-1 max-w-[40px] sm:max-w-[76px] bg-gradient-to-l from-transparent via-amber-400/60 to-amber-300 shrink" />
            </div>
            
            <p className="text-sm sm:text-lg md:text-xl text-slate-200 max-w-3xl mx-auto font-semibold tracking-wider leading-relaxed px-2">
              <span className="whitespace-nowrap">創新玩法</span>
              <span className="text-amber-300/60 mx-1.5 sm:mx-2">×</span>
              <span className="whitespace-nowrap">紅利保底</span>
              <span className="text-amber-300/60 mx-1.5 sm:mx-2">×</span>
              <span className="whitespace-nowrap text-[#FDE68A]">公鏈存證</span>
            </p>
          </div>
          
          {/* 快捷操作按鈕組：髮絲紋 18K 香檳金主 CTA */}
          <div className="flex flex-col items-center justify-center animate-fade-in-up pt-3 sm:pt-4 max-w-xl mx-auto">
            <div className="relative inline-flex items-center justify-center">
              {/* 低調外圍香檳柔光暈 */}
              <div
                className="pointer-events-none absolute -inset-1 rounded-full bg-gradient-to-r from-amber-300/30 via-[#FDE68A]/40 to-amber-400/30 blur-md opacity-70"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => setIsPackChoiceOpen(true)}
                className="group relative overflow-hidden h-12 sm:h-[52px] px-8 sm:px-9 rounded-full font-black text-sm sm:text-base tracking-wide bg-gradient-to-b from-[#FFF7D6] via-[#FDE68A] to-[#DDA027] text-[#1a1103] border border-[#FFFBEB]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.92),inset_0_-2px_0_rgba(146,64,14,0.42),0_12px_30px_rgba(245,158,11,0.34),0_2px_8px_rgba(0,0,0,0.5)] [@media(hover:hover)]:hover:brightness-105 [@media(hover:hover)]:hover:-translate-y-0.5 active:scale-[0.96] active:translate-y-[1px] transition-[transform,filter,box-shadow] duration-150 ease-[var(--ease-out)] flex items-center justify-center gap-2 cursor-pointer"
              >
                {/* 表面斜向流光掃過 */}
                <span
                  className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent skew-x-[-20deg] animate-[shimmer_2.8s_ease-in-out_infinite]"
                  aria-hidden="true"
                />
                <Sparkles className="relative z-10 w-4 h-4 fill-[#1a1103] stroke-[#1a1103] shrink-0" />
                <span className="relative z-10 drop-shadow-[0_1px_0_rgba(255,255,255,0.4)]">Get Your Pack</span>
                <ArrowRight className="relative z-10 w-4 h-4 shrink-0 transition-transform duration-150 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        </div>

        {/* 底部平滑過渡流光帶 */}
        <div className="absolute bottom-0 inset-x-0 h-16 bg-gradient-to-t from-background/90 to-transparent pointer-events-none z-[5]" />
      </section>

      {/* 為什麼選擇 P+Carder */}
      <WhyChooseBentoGrid />

      {/* 實戰大獎榮耀榜（許願池爆擊機率與賠率專區 × GodPack 一番賞大獎） */}
      <HomeBigWinsShowcase />

      {/* 最新消息（無實心厚底色，與星空背景自然融合） */}
      <section className="relative py-12 sm:py-20 border-t border-white/[0.06] overflow-hidden">
        <div className="container relative z-10 px-3 sm:px-4 max-w-6xl mx-auto">
            
            {/* 區塊標題列（置中對齊，呼應上方標題視覺） */}
            <div className="flex flex-col items-center justify-center text-center gap-3.5 pb-4 mb-6 sm:mb-8">
                <h2 className="text-3xl sm:text-5xl font-black font-headline tracking-[-0.025em] text-white leading-none">
                    最新<span className="text-[#FDE68A]">消息</span>
                </h2>

                <Button
                    variant="ghost"
                    asChild
                    className="h-9 px-4 rounded-full border border-white/[0.12] border-t-white/[0.2] bg-gradient-to-b from-[#172139] to-[#0a0f1c] [@media(hover:hover)]:hover:border-amber-300/60 [@media(hover:hover)]:hover:from-amber-300/[0.14] font-bold text-[#FDE68A] hover:text-[#FDE68A] text-xs sm:text-sm shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_18px_rgba(0,0,0,0.45)] transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96]"
                >
                    <Link href="/news" className="flex items-center gap-1 whitespace-nowrap">
                        <span>查看全部消息</span>
                        <ChevronRight className="h-4 w-4" />
                    </Link>
                </Button>
            </div>
            
            {/* 進站精選活動跳窗 */}
            <NewsHeroPopupModal />

            {/* 卡片輪播 */}
            <Carousel 
                setApi={setNewsApi}
                opts={{ align: "start", loop: false }} 
                className="w-full relative"
            >
                <CarouselContent className="-ml-3 sm:-ml-4 items-start">
                    {isLoadingNews ? (
                        Array.from({ length: 2 }).map((_, i) => (
                            <CarouselItem key={i} className="pl-3 sm:pl-4 basis-[86%] xs:basis-[82%] sm:basis-1/2">
                                <div className="aspect-[16/9] w-full rounded-2xl overflow-hidden bg-[#0a0f1c]/90 border border-white/[0.08]">
                                    <Skeleton className="w-full h-full" />
                                </div>
                            </CarouselItem>
                        ))
                    ) : (
                        effectiveNews.map((item) => {
                            const hasCoverImage = item.type === 'image' && Boolean(item.imageUrl);
                            const formattedDate = typeof item.createdAt?.seconds === 'number' && Number.isFinite(item.createdAt.seconds)
                              ? format(new Date(item.createdAt.seconds * 1000), 'yyyy-MM-dd')
                              : '';
                            const cleanTitle = (item.title || '')
                              .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/gu, '')
                              .trim() || item.title;
                            const rawSnippet = item.content
                              ? item.content
                                  .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
                                  .replace(/<[^>]+>/g, ' ')
                                  .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]+/gu, '')
                                  .replace(/\s+/g, ' ')
                                  .trim()
                              : '';

                            return (
                                <CarouselItem key={item.id} className="pl-3 sm:pl-4 basis-[86%] xs:basis-[82%] sm:basis-1/2">
                                    <div 
                                      onClick={() => setSelectedNews(item)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          setSelectedNews(item);
                                        }
                                      }}
                                      className="group block cursor-pointer select-none text-left"
                                      role="button"
                                      tabIndex={0}
                                      aria-label={cleanTitle}
                                    >
                                        <div className={cn(
                                          "overflow-hidden bg-[#0a0f1c]/95 border border-white/[0.1] [@media(hover:hover)]:hover:border-amber-300/55 transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)] active:scale-[0.985] rounded-2xl shadow-[0_14px_34px_rgba(0,0,0,0.58)]",
                                          !hasCoverImage && "border-t-2 border-t-amber-300/55 flex flex-col justify-between"
                                        )}>
                                            
                                            {hasCoverImage ? (
                                              /* 純圖片公告卡：完全貼合圖片尺寸 + 右上角日期標記，點擊開啟完整文字詳情 */
                                              <div className="aspect-[16/9] w-full relative overflow-hidden bg-slate-950">
                                                  <SafeImage 
                                                      src={item.imageUrl} 
                                                      alt={cleanTitle} 
                                                      width={600}
                                                      height={338}
                                                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                                  />

                                                  {item.isPinned && (
                                                      <div className="absolute top-2.5 left-2.5 z-10">
                                                          <span className="bg-amber-400 text-slate-950 font-bold text-[11px] px-2 py-0.5 rounded shadow">
                                                              置頂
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
                                              /* 無封面圖：與圖片卡完全一致的 16:9 比例，避免撐高輪播造成手機版下方大片留白 */
                                              <div className="aspect-[16/9] w-full p-4 sm:p-5 flex flex-col justify-between gap-2 overflow-hidden">
                                                  <div className="space-y-1.5 sm:space-y-2 min-h-0">
                                                      <div className="flex items-center justify-between gap-2">
                                                          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-medium">
                                                              <span className="text-amber-300/90">{item.category || '官方公告'}</span>
                                                              <span aria-hidden="true">·</span>
                                                              <span className="font-code tabular-nums">{formattedDate || '---'}</span>
                                                          </div>
                                                          {item.isPinned && (
                                                              <span className="bg-amber-400/15 text-amber-300 border border-amber-400/30 font-semibold text-[10px] px-2 py-0.5 rounded">
                                                                  置頂
                                                              </span>
                                                          )}
                                                      </div>

                                                      <h3 className="font-headline font-bold text-sm sm:text-base text-white group-hover:text-amber-200 transition-colors line-clamp-2 leading-snug text-left">
                                                          {cleanTitle}
                                                      </h3>

                                                      <p className="text-[11px] sm:text-xs text-slate-400 line-clamp-2 sm:line-clamp-3 leading-relaxed text-left">
                                                          {rawSnippet || '點擊查看完整公告內容'}
                                                      </p>
                                                  </div>

                                                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-end text-[11px] sm:text-xs shrink-0">
                                                      <span className="text-amber-300 group-hover:text-amber-200 font-medium flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                                                          <span>閱讀全文</span>
                                                          <ChevronRight className="w-3.5 h-3.5" />
                                                      </span>
                                                  </div>
                                              </div>
                                            )}

                                        </div>
                                    </div>
                                </CarouselItem>
                            );
                        })
                    )}
                </CarouselContent>
                
                <CarouselPrevious className="hidden md:flex left-2 h-10 w-10 rounded-full bg-gradient-to-b from-[#172138] to-[#0a0f1c] border border-white/[0.14] border-t-white/[0.22] text-[#FDE68A] [@media(hover:hover)]:hover:border-amber-300/70 [@media(hover:hover)]:hover:bg-[#1a243d] [@media(hover:hover)]:hover:text-[#FDE68A] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_22px_rgba(0,0,0,0.75)] active:scale-[0.93]" />
                <CarouselNext className="hidden md:flex right-2 h-10 w-10 rounded-full bg-gradient-to-b from-[#172138] to-[#0a0f1c] border border-white/[0.14] border-t-white/[0.22] text-[#FDE68A] [@media(hover:hover)]:hover:border-amber-300/70 [@media(hover:hover)]:hover:bg-[#1a243d] [@media(hover:hover)]:hover:text-[#FDE68A] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_22px_rgba(0,0,0,0.75)] active:scale-[0.93]" />

                {/* 手機專用滑動指示圓點 (修正為 effectiveNews 同步數量) */}
                {effectiveNews.length > 1 && (
                    <div className="flex sm:hidden justify-center items-center gap-1.5 mt-3.5">
                        {effectiveNews.map((_, dotIdx) => (
                            <button
                                key={dotIdx}
                                type="button"
                                onClick={() => newsApi?.scrollTo(dotIdx)}
                                aria-label={`切換至消息 ${dotIdx + 1}`}
                                className={cn(
                                    "h-1.5 transition-all duration-300 rounded-full",
                                    newsCurrent === dotIdx 
                                        ? "w-6 bg-amber-400" 
                                        : "w-1.5 bg-slate-700/80 hover:bg-slate-600"
                                )}
                            />
                        ))}
                    </div>
                )}
            </Carousel>
        </div>
      </section>

      {/* News Details Dialog (電腦版：左圖右文，手機版：上圖下文) */}
      <Dialog open={!!selectedNews} onOpenChange={(open) => !open && setSelectedNews(null)}>
        <DialogContent className={cn(
            "bg-[#0a0f1c] backdrop-blur-2xl border border-white/[0.1] border-t-2 border-t-amber-300/65 p-0 overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)] rounded-2xl sm:rounded-3xl w-[94vw] sm:w-[92vw] max-h-[88vh] flex flex-col",
            selectedNews?.type === 'image' && selectedNews?.imageUrl ? "md:max-w-5xl" : "sm:max-w-3xl"
        )}>
          <DialogHeader className="sr-only">
            <DialogTitle>{selectedNews?.title || '消息詳情'}</DialogTitle>
            <DialogDescription>{selectedNews?.category || '最新消息'}</DialogDescription>
          </DialogHeader>

          {/* 主體區：有圖片時電腦版採「左圖右文」雙欄佈局 */}
          <div className={cn(
            "flex-1 min-h-0 flex flex-col overflow-hidden",
            selectedNews?.type === 'image' && selectedNews?.imageUrl && "md:flex-row"
          )}>
            {/* 左側圖片區 (電腦版固定寬度完整展示，手機版在上方) */}
            {selectedNews?.type === 'image' && selectedNews?.imageUrl && (
              <div className="relative w-full md:w-[46%] lg:w-[48%] bg-[#060912] flex items-center justify-center overflow-hidden shrink-0 max-h-[220px] sm:max-h-[280px] md:max-h-none md:min-h-[420px] border-b md:border-b-0 md:border-r border-white/[0.08] p-3 sm:p-5">
                <SafeImage
                  src={selectedNews.imageUrl}
                  alt={selectedNews.title}
                  width={1200}
                  height={675}
                  className="object-contain w-full h-full max-h-[200px] sm:max-h-[250px] md:max-h-[62vh] rounded-xl"
                />
              </div>
            )}

            {/* 右側可滾動文字區 */}
            <div className="flex-1 overflow-y-auto min-h-0 p-5 sm:p-7 space-y-4 sm:space-y-5 text-white custom-scrollbar">
              {/* 標籤與時間 */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.08] pr-7">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black px-2.5 sm:px-3 py-0.5 sm:py-1 text-xs border-none shadow-sm">
                    {selectedNews?.category || '官方公告'}
                  </Badge>
                  {selectedNews?.isPinned && (
                    <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/35 text-xs font-bold flex items-center gap-1">
                      <Megaphone className="h-3 w-3" /> 置頂快訊
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-slate-400 text-xs font-mono tabular-nums">
                  <Calendar className="h-3.5 w-3.5 text-[#FDE68A]" />
                  <span>{typeof selectedNews?.createdAt?.seconds === 'number' && Number.isFinite(selectedNews.createdAt.seconds) ? format(new Date(selectedNews.createdAt.seconds * 1000), 'yyyy-MM-dd HH:mm') : '---'}</span>
                </div>
              </div>

              {/* 完整標題 */}
              <div>
                <h2 className="text-lg sm:text-xl md:text-2xl font-black font-headline leading-snug tracking-tight text-left text-white break-words">
                  {selectedNews?.title}
                </h2>
              </div>

              <Separator className="bg-white/[0.08]" />

              {/* 內文區域（經統一 XSS 淨化處理） */}
              {selectedNews?.content && (
                <div
                  className="prose prose-invert max-w-none text-slate-300 leading-relaxed text-xs sm:text-sm md:text-[15px] font-medium break-words space-y-3"
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedNews.content) }}
                />
              )}
            </div>
          </div>

          {/* 底部固定操作列 */}
          <div className="shrink-0 p-4 sm:px-6 sm:py-4 bg-black/40 border-t border-white/[0.08] backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="outline" size="sm" className="rounded-xl border-amber-300/35 bg-white/[0.03] text-[#FDE68A] hover:text-[#120d02] hover:bg-amber-300 text-xs font-bold transition-colors">
              <Link href="/changelog">
                查看完整歷史更新日誌 (Changelog) &rarr;
              </Link>
            </Button>
            <Button
              onClick={() => setSelectedNews(null)}
              className="bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 text-xs sm:text-sm font-bold h-9 px-5 rounded-xl border border-white/[0.1] ml-auto"
            >
              關閉
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 🎴 Get Your Pack 神秘卡包二選一彈窗 */}
      {isPackChoiceOpen && (
        <GetYourPackModal
          open={isPackChoiceOpen}
          onOpenChange={setIsPackChoiceOpen}
        />
      )}
    </div>
  );
}
