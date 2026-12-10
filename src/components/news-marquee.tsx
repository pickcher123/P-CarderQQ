'use client';

import { useFirestore } from '@/firebase';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { Megaphone, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { OFFICIAL_NEWS_LIST } from '@/lib/default-news';

interface NewsItem {
    id: string;
    title: string;
    category: string;
    isPinned?: boolean;
    isMarquee?: boolean;
    isDeleted?: boolean;
    createdAt?: any;
}

interface NewsMarqueeProps {
    isDrawing?: boolean;
}

// 模組級快取（TTL 5 分鐘）：全站換頁 0 重複讀取，不再對 news 開長連線 onSnapshot
const NEWS_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedMarqueeNews: NewsItem[] | null = null;
let cachedMarqueeNewsAt = 0;

export function NewsMarquee({ isDrawing }: NewsMarqueeProps) {
    const firestore = useFirestore();
    const [newsItems, setNewsItems] = useState<NewsItem[] | null>(cachedMarqueeNews);
    const [isLoading, setIsLoading] = useState<boolean>(cachedMarqueeNews === null);

    useEffect(() => {
        if (!firestore) return;
        const now = Date.now();
        if (cachedMarqueeNews && now - cachedMarqueeNewsAt < NEWS_CACHE_TTL_MS) {
            setNewsItems(cachedMarqueeNews);
            setIsLoading(false);
            return;
        }
        let cancelled = false;
        const q = query(collection(firestore, 'news'), orderBy('createdAt', 'desc'), limit(5));
        getDocs(q)
            .then((snap) => {
                if (cancelled) return;
                const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as NewsItem));
                cachedMarqueeNews = items;
                cachedMarqueeNewsAt = Date.now();
                setNewsItems(items);
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setIsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [firestore]);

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

    // 取得最新一則標記為跑馬燈的消息 (優先取置頂跑馬燈消息)
    const latestMarqueeItem = useMemo(() => {
        if (!effectiveNews || effectiveNews.length === 0) return null;
        return effectiveNews.find(n => n.isMarquee && n.isPinned) || 
               effectiveNews.find(n => n.isMarquee) || 
               effectiveNews[0];
    }, [effectiveNews]);

    if (isLoading || !latestMarqueeItem) {
        return null;
    }

    return (
        <div className={cn(
            "backdrop-blur-md border-b border-white/5 h-8 md:h-9 overflow-hidden relative shadow-sm transition-colors duration-500 w-full",
            isDrawing ? "bg-black/10" : "bg-black/10"
        )}>
            <div className="container mx-auto px-3 sm:px-6 md:px-8 flex items-center justify-between h-full overflow-hidden">
                <div className="flex items-center flex-1 min-w-0 overflow-hidden">
                    {/* 品牌標籤 */}
                    <div className="pr-2.5 sm:pr-3 z-20 flex items-center shrink-0">
                        <span className="text-[10px] md:text-[11px] font-black text-[#FDE68A] tracking-wider whitespace-nowrap">
                            公告
                        </span>
                    </div>

                    {/* 固定內容區塊 */}
                    <Link 
                        href={`/news?id=${latestMarqueeItem.id}`} 
                        className="flex items-center gap-2 md:gap-3 flex-1 min-w-0 text-[11px] md:text-sm text-slate-300 hover:text-white transition-colors group overflow-hidden h-full px-1.5 md:px-3"
                    >
                    <div className="flex items-center gap-2 md:gap-3 flex-1 min-w-0">
                        {/* 置頂消息動態脈衝燈 */}
                        {latestMarqueeItem.isPinned ? (
                            <div className="flex items-center justify-center shrink-0">
                                <span className="flex h-2 w-2 relative">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FDE68A]"></span>
                                </span>
                            </div>
                        ) : (
                            <Megaphone className="w-3 h-3 md:w-3.5 md:h-3.5 text-amber-300/60 shrink-0 transition-opacity" />
                        )}
                        
                        {/* 分類標籤：玻璃擬態風格 */}
                        <span className="bg-white/[0.05] border border-white/[0.1] text-[9px] md:text-[10px] font-bold px-1.5 md:px-2 py-0.5 rounded-full text-amber-200/90 shrink-0 transition-all">
                            {latestMarqueeItem.category}
                        </span>
                        
                        {/* 消息標題 */}
                        <span className="font-bold text-slate-200 group-hover:text-[#FDE68A] transition-colors truncate tracking-wide flex-1 min-w-0">
                            {latestMarqueeItem.title}
                        </span>
                        
                        {/* 引導圖示：點擊提示 */}
                        <div className="flex items-center gap-1 shrink-0 transition-all">
                            <span className="text-[10px] font-bold text-amber-200/75 hidden md:inline">詳情</span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#FDE68A] group-hover:translate-x-0.5 transition-transform" />
                        </div>
                    </div>
                </Link>
            </div>
        </div>
    </div>
  );
}
