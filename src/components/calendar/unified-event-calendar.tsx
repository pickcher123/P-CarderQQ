'use client';

import React,{ useState,useMemo,useCallback,useEffect } from 'react';
import { useFirestore,useRequest,useMemoFirebase } from '@/firebase';
import { collection,query,orderBy } from 'firebase/firestore';
import {
  format,
  isSameDay,differenceInCalendarDays
} from 'date-fns';
import {
  Calendar as CalendarIcon,
  ChevronRight,
  MapPin,
  ExternalLink,Search,
  Share2,ArrowRight,
  Info,
  X,
  Download,
  Clock,
  Copy,
  RotateCcw,
  Loader2
} from 'lucide-react';
import { generateExhibitionShareCard } from '@/lib/exhibition-share-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { SafeImage } from '@/components/safe-image';
import {
  type Exhibition,
  type ExhibitionGlobalRegion,
  detectGlobalRegion,
  extractCity,
  detectTaiwanSubArea,
  type TaiwanSubArea,
} from '@/lib/exhibition-geo';
import { useToast } from '@/hooks/use-toast';

export type CardExhibitionRegion = 'all' | 'taiwan' | 'asia' | 'usa';
export type ExhibitionTimeStatus = 'all' | 'upcoming' | 'ongoing' | 'ended';

const getExhibitionTimeStatus = (startDate: Date, endDate: Date): Exclude<ExhibitionTimeStatus, 'all'> => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    if (today >= start && today <= end) return 'ongoing';
    if (today < start) return 'upcoming';
    return 'ended';
};

const WEEKDAY_NAMES = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'] as const;

function getExhibitionDateMeta(startDate: Date, endDate: Date) {
    const startDay = WEEKDAY_NAMES[startDate.getDay()];
    const durationDays = Math.max(1, differenceInCalendarDays(endDate, startDate) + 1);
    const endDayShort = WEEKDAY_NAMES[endDate.getDay()].replace('週', '');
    const weekdayText = durationDays > 1 ? `${startDay}–${endDayShort}` : startDay;
    return { weekdayText, durationDays };
}

export interface RegionConfig {
    id: CardExhibitionRegion;
    label: string;
    flag: string;
    shortName: string;
    dotClass: string;
    pillClass: string;
}

export const REGION_CONFIGS: Record<CardExhibitionRegion, RegionConfig> = {
    all: {
        id: 'all',
        label: '全球',
        flag: '🌐',
        shortName: '全球',
        dotClass: 'bg-cyan-400',
        pillClass: 'bg-cyan-400/12 text-cyan-200 border-cyan-400/35',
    },
    taiwan: {
        id: 'taiwan',
        label: '台灣',
        flag: '🇹🇼',
        shortName: '台灣',
        dotClass: 'bg-emerald-400',
        pillClass: 'bg-emerald-400/12 text-emerald-200 border-emerald-400/35',
    },
    asia: {
        id: 'asia',
        label: '亞洲',
        flag: '🌏',
        shortName: '亞洲',
        dotClass: 'bg-cyan-300',
        pillClass: 'bg-cyan-400/12 text-cyan-200 border-cyan-300/35',
    },
    usa: {
        id: 'usa',
        label: '美國',
        flag: '🇺🇸',
        shortName: '美國',
        dotClass: 'bg-amber-300',
        pillClass: 'bg-amber-400/15 text-[#FDE68A] border-amber-300/40',
    },
};

// 所有卡展資料統一由後台 `/admin/card-exhibitions`（Firestore `card_exhibitions` 集合）管理，
// 不再於前台硬編碼預設或補錄卡展，確保前後台 100% 同步。

export interface UnifiedCalendarExhibitionEvent {
    id: string;
    title: string;
    startDate: Date;
    endDate: Date;
    timeStr: string;
    openHours?: string;
    location: string;
    region: ExhibitionGlobalRegion;
    description: string;
    imageUrl?: string;
    officialUrl?: string;
    rawExhibition: Exhibition;
}

interface UnifiedEventCalendarProps {
    defaultRegion?: CardExhibitionRegion;
    showSpotlight?: boolean;
    headerSlot?: React.ReactNode;
}

// 模組級記憶體快取：跨頁轉場回卡展行事曆時 0ms 秒開，徹底消除先閃空狀態再跳回畫面的抖動
let cachedExhibitionsList: Exhibition[] | null = null;

/**
 * 自動拆解展覽名稱尾端之半形 (...) 或全形 （...）括號內容，
 * 讓主標題與括號內的中文／副名稱自然分成兩行顯示（含未來所有 AI 檢索結果）。
 */
function splitExhibitionTitle(rawTitle: string): { main: string; sub: string | null } {
    const trimmed = String(rawTitle || '').trim();
    const match = trimmed.match(/^(.*?)\s*[（(]([^()（）]+)[）)]\s*$/);
    if (match && match[1].trim() && match[2].trim()) {
        return {
            main: match[1].trim(),
            sub: match[2].trim(),
        };
    }
    return { main: trimmed, sub: null };
}

function buildCityPhotoUrl(ev: Pick<UnifiedCalendarExhibitionEvent, 'id' | 'location' | 'title' | 'region'>): string {
    const cityHint = `${extractCity(ev.location)} ${ev.location || ''} ${ev.title || ''}`.trim().slice(0, 80);
    const params = new URLSearchParams({
        city: cityHint,
        region: ev.region || 'taiwan',
        seed: ev.id || ev.title || 'cardshow',
    });
    return `/api/exhibitions/city-photo?${params.toString()}`;
}

export function UnifiedEventCalendar({ 
    defaultRegion = 'all',
    showSpotlight = true,
    headerSlot,
}: UnifiedEventCalendarProps) {
    const firestore = useFirestore();
    const { toast } = useToast();

    // 年份與月份分類篩選（預設顯示全部年份／月份，並於時間軸自動依年月分組）
    const [selectedYear, setSelectedYear] = useState<'all' | number>('all');
    const [selectedMonth, setSelectedMonth] = useState<'all' | number>('all');
    const [showAllEvents, setShowAllEvents] = useState(false);
    // 區域篩選：全部 / 台灣 / 亞洲 / 美國 (共用同一張行事曆)
    const [activeRegion, setActiveRegion] = useState<CardExhibitionRegion>(defaultRegion);
    const [taiwanSubArea, setTaiwanSubArea] = useState<TaiwanSubArea>('all');
    // 狀態篩選：預設僅顯示接下來的卡展（尚未開始＋進行中），過去已閉幕預設隱藏
    const [statusFilter, setStatusFilter] = useState<ExhibitionTimeStatus>('upcoming');
    // 關鍵字搜尋
    const [keyword, setKeyword] = useState<string>('');
    // 詳情彈窗
    const [activeModalEvent, setActiveModalEvent] = useState<UnifiedCalendarExhibitionEvent | null>(null);
    // 分享圖卡預覽彈窗（自動繪製第二張圖風格橫幅並壓印 P+Carder 玩卡人福袋 Logo）
    const [sharePreview, setSharePreview] = useState<{
        event: UnifiedCalendarExhibitionEvent;
        dataUrl: string | null;
        blob: Blob | null;
        isGenerating: boolean;
    } | null>(null);

    // 靜態卡展清單改為單次讀取 useRequest（內建快取，不再長駐 onSnapshot 消耗讀取）
    const exhQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'card_exhibitions'), orderBy('date', 'asc'));
    }, [firestore]);
    const { data: liveExhibitions, isLoading: isLoadingExhibitions } = useRequest<Exhibition[]>(exhQuery);

    const rawExhibitions = useMemo(() => {
        if (liveExhibitions && liveExhibitions.length > 0) {
            cachedExhibitionsList = liveExhibitions;
            return liveExhibitions;
        }
        if (liveExhibitions && liveExhibitions.length === 0 && !isLoadingExhibitions) {
            return liveExhibitions;
        }
        return cachedExhibitionsList;
    }, [liveExhibitions, isLoadingExhibitions]);

    // 整合資料：完全以 Firestore `card_exhibitions` 即時資料為準，確保與後台 100% 一致
    const allExhibitionEvents = useMemo(() => {
        const effectiveList = rawExhibitions;
        if (!effectiveList || effectiveList.length === 0) {
            return [];
        }

        const events: UnifiedCalendarExhibitionEvent[] = [];

        effectiveList.forEach((exh, idx) => {
            if (!exh.date?.seconds && !exh.date) return;
            const startDate = exh.date?.seconds ? new Date(exh.date.seconds * 1000) : new Date(exh.date as any);
            if (Number.isNaN(startDate.getTime())) return;

            const rawEndDate = exh.endDate?.seconds
                ? new Date(exh.endDate.seconds * 1000)
                : (exh.endDate ? new Date(exh.endDate as any) : startDate);
            const endDate = Number.isNaN(rawEndDate.getTime()) ? startDate : rawEndDate;

            const detectedRegion = detectGlobalRegion(exh);

            events.push({
                id: `exh_${exh.id || idx}`,
                title: exh.title || '卡片特展',
                startDate,
                endDate,
                timeStr: format(startDate, 'MM/dd') + (isSameDay(startDate, endDate) ? '' : ` ~ ${format(endDate, 'MM/dd')}`),
                openHours: exh.time ? String(exh.time).trim() : undefined,
                location: exh.location || '實體展覽館',
                region: detectedRegion,
                description: exh.description || '',
                imageUrl: exh.imageUrl,
                officialUrl: exh.officialUrl,
                rawExhibition: exh,
            });
        });

        return events.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
    }, [rawExhibitions]);

    // 支援 URL 深連結 `/exhibitions?event=<id>` 自動開啟對應卡展詳情
    useEffect(() => {
        if (typeof window === 'undefined' || allExhibitionEvents.length === 0) return;
        const params = new URLSearchParams(window.location.search);
        const targetEventId = params.get('event');
        if (!targetEventId) return;
        const found = allExhibitionEvents.find(
            (ev) => ev.id === targetEventId || ev.rawExhibition.id === targetEventId
        );
        if (found) setActiveModalEvent(found);
    }, [allExhibitionEvents]);

    const handleCopyAddress = useCallback((location: string) => {
        if (!location || !navigator.clipboard?.writeText) return;
        navigator.clipboard.writeText(location).then(() => {
            toast({ title: '已複製場館地址', description: location });
        }).catch(() => {});
    }, [toast]);

    // 區域統計數量（依目前展期狀態計算，確保膠囊數字與列表一致）
    const regionCounts = useMemo(() => {
        const statusMatched = allExhibitionEvents.filter((ev) => {
            if (statusFilter === 'all') return true;
            const st = getExhibitionTimeStatus(ev.startDate, ev.endDate);
            if (statusFilter === 'upcoming') return st === 'upcoming' || st === 'ongoing';
            return st === statusFilter;
        });
        return {
            all: statusMatched.length,
            taiwan: statusMatched.filter(ev => ev.region === 'taiwan').length,
            asia: statusMatched.filter(ev => ev.region === 'asia').length,
            usa: statusMatched.filter(ev => ev.region === 'usa').length,
        };
    }, [allExhibitionEvents, statusFilter]);

    // 狀態統計數量（依目前所選區域計算）
    const statusCounts = useMemo(() => {
        const regionFiltered = activeRegion === 'all'
            ? allExhibitionEvents
            : allExhibitionEvents.filter(ev => ev.region === activeRegion);

        let upcoming = 0;
        let ongoing = 0;
        let ended = 0;
        regionFiltered.forEach((ev) => {
            const st = getExhibitionTimeStatus(ev.startDate, ev.endDate);
            if (st === 'upcoming') upcoming += 1;
            else if (st === 'ongoing') ongoing += 1;
            else ended += 1;
        });

        return {
            all: regionFiltered.length,
            upcoming: upcoming + ongoing,
            ongoing,
            ended,
        };
    }, [allExhibitionEvents, activeRegion]);

    // 第一層篩選：根據區域、狀態與關鍵字
    const baseFilteredEvents = useMemo(() => {
        const list = allExhibitionEvents.filter(ev => {
            // 區域篩選
            if (activeRegion !== 'all' && ev.region !== activeRegion) return false;
            if (activeRegion === 'taiwan' && taiwanSubArea !== 'all') {
                if (detectTaiwanSubArea(ev.location) !== taiwanSubArea) return false;
            }

            // 狀態篩選（預設 upcoming 包含尚未開始與展期進行中，自動隱藏已閉幕）
            if (statusFilter !== 'all') {
                const st = getExhibitionTimeStatus(ev.startDate, ev.endDate);
                if (statusFilter === 'upcoming') {
                    if (st !== 'upcoming' && st !== 'ongoing') return false;
                } else if (st !== statusFilter) {
                    return false;
                }
            }

            // 關鍵字搜尋
            if (keyword.trim()) {
                const kw = keyword.trim().toLowerCase();
                const matchTitle = ev.title.toLowerCase().includes(kw);
                const matchLoc = ev.location.toLowerCase().includes(kw);
                const matchDesc = ev.description.toLowerCase().includes(kw);
                if (!matchTitle && !matchLoc && !matchDesc) return false;
            }

            return true;
        });

        if (statusFilter === 'ended') {
            return [...list].sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
        }
        return list;
    }, [allExhibitionEvents, activeRegion, taiwanSubArea, statusFilter, keyword]);

    // 依目前篩選結果動態整理可用年份與場次數
    const availableYears = useMemo(() => {
        const yearMap = new Map<number, number>();
        baseFilteredEvents.forEach((ev) => {
            const y = ev.startDate.getFullYear();
            yearMap.set(y, (yearMap.get(y) || 0) + 1);
        });
        return Array.from(yearMap.entries())
            .sort((a, b) => (statusFilter === 'ended' ? b[0] - a[0] : a[0] - b[0]))
            .map(([year, count]) => ({ year, count }));
    }, [baseFilteredEvents, statusFilter]);

    // 依目前所選年份動態整理可用月份（1-12 月）與場次數
    const availableMonths = useMemo(() => {
        const monthMap = new Map<number, number>();
        baseFilteredEvents.forEach((ev) => {
            if (selectedYear !== 'all' && ev.startDate.getFullYear() !== selectedYear) return;
            const m = ev.startDate.getMonth() + 1;
            monthMap.set(m, (monthMap.get(m) || 0) + 1);
        });
        return Array.from(monthMap.entries())
            .sort((a, b) => (statusFilter === 'ended' ? b[0] - a[0] : a[0] - b[0]))
            .map(([month, count]) => ({ month, count }));
    }, [baseFilteredEvents, selectedYear, statusFilter]);

    // 計算有效年份／月份（切換區域或狀態導致原選年月無資料時自動安全回退）
    const effectiveYear: 'all' | number = useMemo(() => {
        if (selectedYear === 'all') return 'all';
        return availableYears.some((y) => y.year === selectedYear) ? selectedYear : 'all';
    }, [selectedYear, availableYears]);

    const effectiveMonth: 'all' | number = useMemo(() => {
        if (selectedMonth === 'all') return 'all';
        return availableMonths.some((m) => m.month === selectedMonth) ? selectedMonth : 'all';
    }, [selectedMonth, availableMonths]);

    // 第二層篩選：套用年份與月份分類
    const filteredEvents = useMemo(() => {
        return baseFilteredEvents.filter((ev) => {
            if (effectiveYear !== 'all' && ev.startDate.getFullYear() !== effectiveYear) return false;
            if (effectiveMonth !== 'all' && ev.startDate.getMonth() + 1 !== effectiveMonth) return false;
            return true;
        });
    }, [baseFilteredEvents, effectiveYear, effectiveMonth]);

    // 切換篩選條件時自動收合回前 12 場，保持手機捲動輕快
    useEffect(() => {
        setShowAllEvents(false);
    }, [activeRegion, statusFilter, effectiveYear, effectiveMonth, keyword]);

    const INITIAL_VISIBLE_EVENTS = 12;
    const visibleEvents = useMemo(
        () => (showAllEvents ? filteredEvents : filteredEvents.slice(0, INITIAL_VISIBLE_EVENTS)),
        [filteredEvents, showAllEvents]
    );
    const hiddenEventCount = Math.max(0, filteredEvents.length - visibleEvents.length);

    // 依「年份 + 月份」自動分組，供時間軸顯示清晰年月標頭
    const groupedEvents = useMemo(() => {
        const groups: Array<{
            key: string;
            year: number;
            month: number;
            events: UnifiedCalendarExhibitionEvent[];
        }> = [];
        const groupMap = new Map<string, (typeof groups)[number]>();

        visibleEvents.forEach((ev) => {
            const year = ev.startDate.getFullYear();
            const month = ev.startDate.getMonth() + 1;
            const key = `${year}-${String(month).padStart(2, '0')}`;
            let group = groupMap.get(key);
            if (!group) {
                group = { key, year, month, events: [] };
                groupMap.set(key, group);
                groups.push(group);
            }
            group.events.push(ev);
        });

        return groups;
    }, [visibleEvents]);

    // 焦點專區: 台灣焦點卡展（日期最近且未結束）
    const spotlightTaiwanExhibition = useMemo(() => {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const twEvents = allExhibitionEvents.filter(ev => ev.region === 'taiwan');
        const upcoming = twEvents.filter(ev => {
            const end = new Date(ev.endDate);
            end.setHours(23, 59, 59, 999);
            return end >= todayStart;
        });

        if (upcoming.length > 0) return upcoming[0];
        return twEvents[0] || null;
    }, [allExhibitionEvents]);

    const hasActiveFilters =
        activeRegion !== 'all' ||
        taiwanSubArea !== 'all' ||
        statusFilter !== 'upcoming' ||
        effectiveYear !== 'all' ||
        effectiveMonth !== 'all' ||
        keyword.trim().length > 0;

    const handleResetFilters = useCallback(() => {
        setActiveRegion('all');
        setTaiwanSubArea('all');
        setStatusFilter('upcoming');
        setSelectedYear('all');
        setSelectedMonth('all');
        setKeyword('');
    }, []);

    // 倒數狀態計算
    const getCountdownStatus = (startDate: Date, endDate: Date) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);

        if (today >= start && today <= end) {
            return { text: '展期進行中', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
        }
        const days = differenceInCalendarDays(start, today);
        if (days === 0) {
            return { text: '今日開展', badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
        } else if (days === 1) {
            return { text: '明日開展', badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
        } else if (days > 1) {
            return { text: `倒數 ${days} 天`, badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' };
        } else {
            return { text: '已閉幕', badgeClass: 'bg-slate-700/50 text-slate-400 border-slate-700' };
        }
    };

    const buildShareText = useCallback((ev: UnifiedCalendarExhibitionEvent) => {
        const shareUrl = typeof window !== 'undefined'
            ? `${window.location.origin}${window.location.pathname}?event=${encodeURIComponent(ev.rawExhibition.id || ev.id)}`
            : '';
        return [
            `【卡展情報】${ev.title}`,
            `展期：${format(ev.startDate, 'yyyy/')}${ev.timeStr}${ev.openHours ? ` (${ev.openHours})` : ''}`,
            ev.location ? `地點：${ev.location}` : '',
            shareUrl ? `詳細展訊：${shareUrl}` : '',
        ].filter(Boolean).join('\n');
    }, []);

    const handleShareExhibition = async (ev: UnifiedCalendarExhibitionEvent) => {
        setSharePreview({ event: ev, dataUrl: null, blob: null, isGenerating: true });

        try {
            const { main, sub } = splitExhibitionTitle(ev.title);
            const cityLabel = extractCity(ev.location);
            const countdown = getCountdownStatus(ev.startDate, ev.endDate);
            const dateMeta = getExhibitionDateMeta(ev.startDate, ev.endDate);
            const dateDisplay = `${ev.timeStr} (${dateMeta.weekdayText} · ${dateMeta.durationDays}天)${ev.openHours ? ` · ${ev.openHours}` : ''}`;

            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const start = new Date(ev.startDate);
            start.setHours(0, 0, 0, 0);
            const end = new Date(ev.endDate);
            end.setHours(23, 59, 59, 999);
            const days = differenceInCalendarDays(start, today);
            const countdownTone: 'emerald' | 'rose' | 'amber' | 'cyan' | 'slate' =
                today >= start && today <= end
                    ? 'emerald'
                    : days === 0
                    ? 'rose'
                    : days === 1
                    ? 'amber'
                    : days > 1
                    ? 'cyan'
                    : 'slate';

            const { blob, dataUrl } = await generateExhibitionShareCard({
                mainTitle: main,
                subTitle: sub ?? undefined,
                cityLabel,
                yearText: `${format(ev.startDate, 'yyyy')} 年`,
                countdownText: countdown.text,
                countdownTone,
                dateDisplay,
                location: ev.location,
                imageUrl: ev.imageUrl?.trim() ? ev.imageUrl : buildCityPhotoUrl(ev),
                siteHost: typeof window !== 'undefined' ? window.location.host : 'pcarder.com',
            });

            setSharePreview({ event: ev, dataUrl, blob, isGenerating: false });
        } catch {
            setSharePreview(null);
            toast({
                variant: 'destructive',
                title: '產生分享圖失敗',
                description: '請稍後再試一次。',
            });
        }
    };

    const handleDownloadShareCard = useCallback(() => {
        if (!sharePreview?.dataUrl) return;
        const safeName = sharePreview.event.title.slice(0, 28).replace(/[\\/:*?"<>|]/g, '_');
        const link = document.createElement('a');
        link.href = sharePreview.dataUrl;
        link.download = `P+Carder_卡展_${safeName}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast({ title: '已儲存卡展分享圖！', description: '可直接發佈至 IG、LINE 群組或社群約展。' });
    }, [sharePreview, toast]);

    const handleNativeShareCard = useCallback(async () => {
        if (!sharePreview?.blob) return;
        const safeName = sharePreview.event.title.slice(0, 28).replace(/[\\/:*?"<>|]/g, '_');
        const file = new File([sharePreview.blob], `P+Carder_卡展_${safeName}.png`, { type: 'image/png' });
        const text = buildShareText(sharePreview.event);

        if (
            typeof navigator !== 'undefined' &&
            typeof navigator.share === 'function' &&
            typeof navigator.canShare === 'function' &&
            navigator.canShare({ files: [file] })
        ) {
            try {
                await navigator.share({
                    title: sharePreview.event.title,
                    text,
                    files: [file],
                });
                return;
            } catch {
                // 使用者取消時不報錯
                return;
            }
        }
        handleDownloadShareCard();
    }, [sharePreview, buildShareText, handleDownloadShareCard]);

    const handleCopyShareText = useCallback(() => {
        if (!sharePreview?.event) return;
        const text = buildShareText(sharePreview.event);
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(() => {
                toast({ title: '已複製卡展文字情報！', description: '可搭配分享圖一起貼到 LINE 或社群。' });
            }).catch(() => {});
        }
    }, [sharePreview, buildShareText, toast]);

    const isInitialLoading = rawExhibitions === null;
    const hasSpotlight = showSpotlight && (isInitialLoading || Boolean(spotlightTaiwanExhibition));

    const renderCityBackdrop = (city: string, compact = false) => (
        <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(253,230,138,0.16),transparent_62%),linear-gradient(145deg,#131d33_0%,#0a0f1c_58%,#060912_100%)] flex flex-col items-center justify-center select-none pointer-events-none"
        >
            <div className="absolute inset-0 bg-[linear-gradient(120deg,transparent_30%,rgba(253,230,138,0.05)_50%,transparent_70%)]" />
            <span
                className={cn(
                    "font-black tracking-[0.22em] text-[#FDE68A]/35 uppercase truncate max-w-[85%] text-center",
                    compact ? "text-[9px]" : "text-xs sm:text-sm"
                )}
            >
                {city}
            </span>
            {!compact && (
                <span className="mt-1 text-[9px] font-mono tracking-[0.26em] text-amber-200/20 uppercase">
                    CARD SHOW
                </span>
            )}
        </div>
    );

    return (
        <div className="w-full space-y-5 sm:space-y-7">

            {/* 獨立標題列（置於焦點卡展展櫃外部上方） */}
            {headerSlot && (
                <div>
                    {headerSlot}
                </div>
            )}

            {/* 台灣巡迴焦點 展示艙（單層精密曜石展櫃，去重疊雙框與角標） */}
            {hasSpotlight && (
                <div className="relative rounded-2xl border border-white/[0.1] border-t-amber-300/55 bg-[#0a0f1c]/[0.96] shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden">
                    {/* 頂部香檳金微高光線 */}
                    <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/85 to-transparent pointer-events-none z-20" />
                    <div className="absolute -top-16 right-8 w-64 h-40 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.09)_0%,transparent_72%)] pointer-events-none" />

                    <div className="relative z-10 p-3.5 sm:p-5 md:p-6">
                        {isInitialLoading ? (
                            <div className="animate-pulse">
                                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-6 items-center">
                                    <div className="md:col-span-5 aspect-[16/9] md:min-h-[210px] rounded-xl bg-white/[0.05]" />
                                    <div className="md:col-span-7 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <div className="h-4 w-32 rounded-full bg-white/[0.07]" />
                                            <div className="h-5 w-20 rounded-full bg-white/[0.06]" />
                                        </div>
                                        <div className="h-7 w-3/4 rounded bg-white/[0.08]" />
                                        <div className="h-4 w-1/2 rounded bg-white/[0.05]" />
                                        <div className="pt-3 border-t border-white/[0.06] space-y-2">
                                            <div className="h-3.5 w-2/3 rounded bg-white/[0.05]" />
                                            <div className="h-3.5 w-5/6 rounded bg-white/[0.05]" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            spotlightTaiwanExhibition && (() => {
                                const countdown = getCountdownStatus(spotlightTaiwanExhibition.startDate, spotlightTaiwanExhibition.endDate);
                                const dateMeta = getExhibitionDateMeta(spotlightTaiwanExhibition.startDate, spotlightTaiwanExhibition.endDate);
                                const hasCustomBanner = Boolean(spotlightTaiwanExhibition.imageUrl && spotlightTaiwanExhibition.imageUrl.trim());
                                const cityLabel = extractCity(spotlightTaiwanExhibition.location);

                                return (
                                    <div
                                        onClick={() => setActiveModalEvent(spotlightTaiwanExhibition)}
                                        className="w-full group relative cursor-pointer select-none"
                                    >
                                        <div className="relative z-10 flex flex-col md:grid md:grid-cols-12 md:items-stretch gap-4 sm:gap-6">
                                            {/* 左側：博物館級海報展台（完整呈現不裁切） */}
                                            <div className="md:col-span-5 relative aspect-[16/9] md:aspect-auto md:min-h-[220px] w-full rounded-xl overflow-hidden border border-white/[0.09] bg-[#060a14] shadow-[inset_0_2px_10px_rgba(0,0,0,0.8)] shrink-0">
                                                {hasCustomBanner ? (
                                                    <>
                                                        <div className="absolute inset-0 scale-115 blur-2xl opacity-35 brightness-75 pointer-events-none" aria-hidden="true">
                                                            <SafeImage
                                                                src={spotlightTaiwanExhibition.imageUrl}
                                                                alt=""
                                                                fill
                                                                sizes="(max-width: 768px) 100vw, 42vw"
                                                                className="object-cover"
                                                            />
                                                        </div>
                                                        <div className="absolute inset-0 bg-[#060a14]/35 pointer-events-none" aria-hidden="true" />
                                                        <div className="relative z-[1] w-full h-full p-2.5 sm:p-3">
                                                            <div className="relative w-full h-full">
                                                                <SafeImage
                                                                    src={spotlightTaiwanExhibition.imageUrl}
                                                                    alt={spotlightTaiwanExhibition.title}
                                                                    fill
                                                                    sizes="(max-width: 768px) 100vw, 42vw"
                                                                    className="object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,0.7)] transition-transform duration-300 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:scale-[1.03]"
                                                                    priority
                                                                />
                                                            </div>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <>
                                                        {renderCityBackdrop(cityLabel)}
                                                        <img
                                                            src={buildCityPhotoUrl(spotlightTaiwanExhibition)}
                                                            alt={`${cityLabel} 卡展城市印象`}
                                                            loading="eager"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                            }}
                                                            className="absolute inset-0 z-[1] w-full h-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105"
                                                        />
                                                        <div className="absolute inset-0 z-[2] bg-gradient-to-t from-[#060a14]/90 via-[#060a14]/25 to-black/25 pointer-events-none" />
                                                        <div className="absolute inset-x-3 bottom-2.5 z-10 flex items-end justify-between gap-2 pointer-events-none">
                                                            <span className="inline-block text-[10px] font-black tracking-[0.2em] text-[#FDE68A]/95 uppercase drop-shadow">
                                                                {cityLabel} · CARD SHOW
                                                            </span>
                                                            <span className="text-[10px] font-numbers font-bold text-slate-200/90 drop-shadow">
                                                                {dateMeta.weekdayText} · {dateMeta.durationDays} 天
                                                            </span>
                                                        </div>
                                                        <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
                                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0a0f1c]/90 border border-emerald-400/45 text-[10.5px] font-bold text-emerald-200 shadow">
                                                                <span>🇹🇼</span>
                                                                <span>台灣焦點</span>
                                                            </span>
                                                        </div>
                                                    </>
                                                )}
                                            </div>

                                            {/* 右側：精煉卡展資訊與層級分明的 CTA 操作列 */}
                                            <div className="md:col-span-7 flex flex-col justify-between gap-4 min-w-0">
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <div className="flex items-center gap-2">
                                                            <span className="w-[3px] h-4 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                                            <span className="text-xs font-bold text-[#FDE68A]">
                                                                {cityLabel} 焦點展訊
                                                            </span>
                                                            <span className="text-slate-600">·</span>
                                                            <span className="text-xs font-numbers font-bold text-slate-300">
                                                                {format(spotlightTaiwanExhibition.startDate, 'yyyy')} 年
                                                            </span>
                                                        </div>

                                                        <span className={cn("text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 font-numbers", countdown.badgeClass)}>
                                                            {countdown.text}
                                                        </span>
                                                    </div>

                                                    <div className="min-w-0">
                                                        {(() => {
                                                            const { main, sub } = splitExhibitionTitle(spotlightTaiwanExhibition.title);
                                                            return (
                                                                <>
                                                                    <h3 className="text-xl sm:text-2xl font-black font-headline text-white [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors line-clamp-2 leading-snug tracking-tight">
                                                                        {main}
                                                                    </h3>
                                                                    {sub && (
                                                                        <p className="text-xs sm:text-sm font-semibold text-amber-200/80 line-clamp-1 mt-1 leading-snug">
                                                                            {sub}
                                                                        </p>
                                                                    )}
                                                                </>
                                                            );
                                                        })()}
                                                    </div>

                                                    <div className="pt-3 border-t border-white/[0.07] space-y-2 text-xs text-slate-300">
                                                        <div className="flex items-center justify-between gap-3">
                                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                                <CalendarIcon className="w-3.5 h-3.5 text-amber-300/80" />
                                                                展期時間
                                                            </span>
                                                            <span className="font-numbers text-slate-100 font-semibold text-right">
                                                                {spotlightTaiwanExhibition.timeStr}
                                                                <span className="text-slate-400 font-normal ml-1.5">
                                                                    ({dateMeta.weekdayText} · {dateMeta.durationDays}天)
                                                                </span>
                                                                {spotlightTaiwanExhibition.openHours ? ` · ${spotlightTaiwanExhibition.openHours}` : ''}
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center justify-between gap-3">
                                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                                <MapPin className="w-3.5 h-3.5 text-amber-300/75" />
                                                                展覽地點
                                                            </span>
                                                            <span className="text-slate-200 truncate text-right">{spotlightTaiwanExhibition.location}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* 底部操作列：主 CTA（18K 香檳金）＋ 精密曜石副按鈕 */}
                                                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.07] flex-wrap">
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleShareExhibition(spotlightTaiwanExhibition);
                                                            }}
                                                            className="h-9 px-3.5 rounded-xl text-xs font-bold text-slate-200 bg-[#060a14] border border-white/[0.11] border-t-white/[0.18] shadow-[inset_0_2px_4px_rgba(0,0,0,0.75)] [@media(hover:hover)]:hover:border-amber-300/50 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.96] inline-flex items-center gap-1.5 transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] cursor-pointer"
                                                            title="產生卡展分享圖卡"
                                                        >
                                                            <Share2 className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                            <span>分享圖卡</span>
                                                        </button>

                                                        {spotlightTaiwanExhibition.officialUrl && (
                                                            <a
                                                                href={spotlightTaiwanExhibition.officialUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="h-9 px-3.5 rounded-xl text-xs font-bold text-slate-300 bg-[#060a14] border border-white/[0.1] border-t-white/[0.16] shadow-[inset_0_2px_4px_rgba(0,0,0,0.75)] [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-white active:scale-[0.96] inline-flex items-center gap-1.5 transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)]"
                                                            >
                                                                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                                                <span>官網</span>
                                                            </a>
                                                        )}
                                                    </div>

                                                    <span className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#DDA027] text-[#1a1103] text-xs font-black shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_18px_rgba(251,191,36,0.28)] [@media(hover:hover)]:group-hover:brightness-105 group-active:scale-[0.97] inline-flex items-center gap-1.5 transition-[transform,filter] duration-150 ease-[var(--ease-out)] ml-auto">
                                                        <span>查看展訊</span>
                                                        <ArrowRight className="w-3.5 h-3.5 stroke-[2.5] transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-x-0.5" />
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()
                        )}
                    </div>
                </div>
            )}

            {/* ========================================================================= */}
            {/* 區塊二（一體化）：凹槽曜石篩選控制台 × 整合行程時間軸                        */}
            {/* ========================================================================= */}
            <div className="relative rounded-2xl border border-white/[0.09] bg-[#0a0f1c]/[0.95] shadow-[0_24px_60px_rgba(0,0,0,0.72)] overflow-hidden">
                <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent pointer-events-none z-20" />

                {/* 2A. 內嵌核心控制列（全站統一精密凹槽軌道設計） */}
                <div className="relative z-10 bg-[#070b14]/80 border-b border-white/[0.07] p-3.5 sm:p-5 space-y-3">
                    {/* 第一排：區域凹槽切換（左） × 狀態凹槽切換（右） */}
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
                        <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 rounded-full bg-[#060a14] border border-white/[0.09] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.05)] p-1">
                            {(['all', 'taiwan', 'asia', 'usa'] as CardExhibitionRegion[]).map((regId) => {
                                const cfg = REGION_CONFIGS[regId];
                                const isSelected = activeRegion === regId;

                                return (
                                    <button
                                        key={regId}
                                        type="button"
                                        onClick={() => {
                                            setActiveRegion(regId);
                                            if (regId !== 'taiwan') setTaiwanSubArea('all');
                                        }}
                                        className={cn(
                                            "flex items-center justify-center gap-1 sm:gap-1.5 h-8 px-2 sm:px-3.5 rounded-full text-xs transition-[background-color,color,transform,box-shadow] duration-150 ease-[var(--ease-out)] active:scale-[0.96] cursor-pointer shrink-0 whitespace-nowrap",
                                            isSelected
                                                ? "bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#DDA027] text-[#1a1103] font-black shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_3px_12px_rgba(251,191,36,0.28)]"
                                                : "text-slate-300 font-semibold [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/[0.05]"
                                        )}
                                    >
                                        <span>{cfg.label}</span>
                                        <span className={cn(
                                            "text-[10px] font-numbers px-1.5 py-0.5 rounded-full leading-none",
                                            isSelected ? "bg-[#1a1103]/15 text-[#1a1103] font-black" : "bg-white/[0.06] text-slate-400"
                                        )}>
                                            {regionCounts[regId]}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* 展期狀態凹槽切換（與區域切換同高度同質感） */}
                        <div className="inline-flex items-center gap-1 rounded-full bg-[#060a14] border border-white/[0.09] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.05)] p-1 overflow-x-auto scrollbar-none w-full md:w-auto">
                            {([
                                { id: 'upcoming', label: '接下來', count: statusCounts.upcoming, dot: 'bg-amber-300' },
                                ...(statusCounts.ongoing > 0
                                    ? [{ id: 'ongoing' as const, label: '進行中', count: statusCounts.ongoing, dot: 'bg-emerald-400' }]
                                    : []),
                                { id: 'ended', label: '已閉幕', count: statusCounts.ended, dot: 'bg-slate-500' },
                            ] as const).map((tab) => {
                                const isActive = statusFilter === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setStatusFilter(tab.id)}
                                        className={cn(
                                            "flex-1 md:flex-none flex items-center justify-center gap-1.5 h-8 px-3 rounded-full text-xs transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96] cursor-pointer border shrink-0 whitespace-nowrap",
                                            isActive
                                                ? "bg-gradient-to-b from-amber-300/[0.2] via-amber-400/[0.09] to-[#0a0f1c] text-[#FDE68A] font-bold border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.4)]"
                                                : "bg-transparent text-slate-400 font-medium border-transparent [@media(hover:hover)]:hover:text-slate-200 [@media(hover:hover)]:hover:bg-white/[0.04]"
                                        )}
                                    >
                                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", tab.dot)} />
                                        <span>{tab.label}</span>
                                        <span className={cn(
                                            "text-[10.5px] font-numbers px-1.5 py-0.5 rounded-full leading-none",
                                            isActive ? "bg-amber-300/15 text-[#FDE68A]" : "text-slate-500"
                                        )}>
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* 台灣次級北／中／南／東快篩列 */}
                    {activeRegion === 'taiwan' && (
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5">
                            {([
                                { id: 'all', label: '全台灣' },
                                { id: 'north', label: '北部' },
                                { id: 'central', label: '中部' },
                                { id: 'south', label: '南部' },
                                { id: 'east', label: '東部' },
                            ] as const).map((sub) => {
                                const isActive = taiwanSubArea === sub.id;
                                return (
                                    <button
                                        key={sub.id}
                                        type="button"
                                        onClick={() => setTaiwanSubArea(sub.id)}
                                        className={cn(
                                            "h-7 px-3 rounded-full text-[11px] font-bold border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.95] cursor-pointer shrink-0",
                                            isActive
                                                ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-300"
                                                : "bg-[#060a14] border-white/[0.08] text-slate-400 [@media(hover:hover)]:hover:text-slate-200 [@media(hover:hover)]:hover:border-white/[0.16]"
                                        )}
                                    >
                                        {sub.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* 第二排：關鍵字搜尋（左） × 年份／月份下拉選單（右）— 統一 h-9 凹槽曜石輸入列 */}
                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 pt-2.5 border-t border-white/[0.06]">
                        <div className="relative w-full md:flex-1">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                                placeholder="搜尋卡展名稱、國家城市、場館地址..."
                                value={keyword}
                                onChange={(e) => setKeyword(e.target.value)}
                                className="bg-[#060a14] border-white/[0.09] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)] text-white pl-9 pr-8 h-9 rounded-xl text-xs placeholder:text-slate-500 focus-visible:ring-0 focus-visible:border-amber-300/50 w-full"
                            />
                            {keyword && (
                                <button
                                    type="button"
                                    aria-label="清除搜尋關鍵字"
                                    onClick={() => setKeyword('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 [@media(hover:hover)]:hover:text-white transition-colors cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        {baseFilteredEvents.length > 0 && (
                            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                                <Select
                                    value={effectiveYear === 'all' ? 'all' : String(effectiveYear)}
                                    onValueChange={(val) => {
                                        setSelectedYear(val === 'all' ? 'all' : Number(val));
                                        setSelectedMonth('all');
                                    }}
                                >
                                    <SelectTrigger
                                        className={cn(
                                            "h-9 w-full sm:w-[138px] rounded-xl bg-[#060a14] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)] border text-xs font-bold font-numbers focus:ring-0 focus:ring-offset-0 transition-colors",
                                            effectiveYear !== 'all'
                                                ? "border-amber-300/50 text-[#FDE68A]"
                                                : "border-white/[0.09] text-slate-200 [@media(hover:hover)]:hover:border-amber-300/35"
                                        )}
                                    >
                                        <SelectValue placeholder="全部年份" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-[#0a0f1c] border border-white/[0.11] border-t-2 border-t-amber-300/60 text-slate-200 rounded-xl shadow-[0_18px_48px_rgba(0,0,0,0.9)]">
                                        <SelectItem value="all" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">
                                            全部年份
                                        </SelectItem>
                                        {availableYears.map(({ year, count }) => (
                                            <SelectItem
                                                key={year}
                                                value={String(year)}
                                                className="text-xs font-bold font-numbers focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer"
                                            >
                                                {year} 年（{count} 場）
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>

                                <Select
                                    value={effectiveMonth === 'all' ? 'all' : String(effectiveMonth)}
                                    onValueChange={(val) => setSelectedMonth(val === 'all' ? 'all' : Number(val))}
                                >
                                    <SelectTrigger
                                        className={cn(
                                            "h-9 w-full sm:w-[138px] rounded-xl bg-[#060a14] shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)] border text-xs font-bold font-numbers focus:ring-0 focus:ring-offset-0 transition-colors",
                                            effectiveMonth !== 'all'
                                                ? "border-amber-300/50 text-[#FDE68A]"
                                                : "border-white/[0.09] text-slate-200 [@media(hover:hover)]:hover:border-amber-300/35"
                                        )}
                                    >
                                        <SelectValue placeholder="全部月份" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-[#0a0f1c] border border-white/[0.11] border-t-2 border-t-amber-300/60 text-slate-200 rounded-xl shadow-[0_18px_48px_rgba(0,0,0,0.9)] max-h-64">
                                        <SelectItem value="all" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">
                                            全部月份
                                        </SelectItem>
                                        {availableMonths.map(({ month, count }) => (
                                            <SelectItem
                                                key={month}
                                                value={String(month)}
                                                className="text-xs font-bold font-numbers focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer"
                                            >
                                                {month} 月（{count} 場）
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={handleResetFilters}
                                className="h-9 px-3 rounded-xl bg-amber-400/[0.09] [@media(hover:hover)]:hover:bg-amber-400/[0.16] border border-amber-300/40 text-xs font-bold text-[#FDE68A] active:scale-[0.96] inline-flex items-center justify-center gap-1.5 transition-[background-color,transform] duration-150 cursor-pointer shrink-0"
                                title="重設所有篩選條件"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>重設</span>
                            </button>
                        )}
                    </div>
                </div>

            {/* 2B. 行程時間軸清單（單層分月整合展列，去除重複卡片重框） */}
            <div className="relative z-10 p-3.5 sm:p-6 space-y-6">
                {groupedEvents.length > 0 ? (
                    groupedEvents.map((group) => (
                        <section key={group.key} className="space-y-2.5">
                            {/* 年份 × 月份分組標頭 */}
                            <div className="flex items-center justify-between gap-3 px-0.5">
                                <div className="flex items-center gap-2.5">
                                    <span className="w-[3px] h-4 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                    <h3 className="text-sm sm:text-[15px] font-black text-white tracking-wide font-numbers flex items-center gap-2">
                                        <span>{group.year} 年 {group.month} 月</span>
                                        <span className="text-[10.5px] font-numbers font-bold px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-300/30 text-[#FDE68A]">
                                            {group.events.length} 場
                                        </span>
                                    </h3>
                                </div>
                            </div>

                            <div className="rounded-xl bg-[#070b14]/90 border border-white/[0.08] divide-y divide-white/[0.06] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                                {group.events.map((ev) => {
                                    const reg = REGION_CONFIGS[ev.region] || REGION_CONFIGS.taiwan;
                                    const countdown = getCountdownStatus(ev.startDate, ev.endDate);
                                    const dateMeta = getExhibitionDateMeta(ev.startDate, ev.endDate);

                                    return (
                                        <div
                                            key={ev.id}
                                            onClick={() => setActiveModalEvent(ev)}
                                            className="group relative cursor-pointer p-3.5 sm:p-4 [@media(hover:hover)]:hover:bg-amber-300/[0.035] active:bg-amber-300/[0.06] transition-colors duration-150 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4"
                                        >
                                            <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                                                {/* 左側精密日期鍵帽 */}
                                                <div className="w-12 sm:w-15 rounded-xl bg-[#0a0f1c] border border-white/[0.1] border-t-amber-300/40 [@media(hover:hover)]:group-hover:border-amber-300/55 shadow-[inset_0_1px_0_rgba(253,230,138,0.12),0_4px_12px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col items-center justify-center shrink-0 transition-colors">
                                                    <span className="w-full text-center text-[9.5px] font-bold bg-amber-400/[0.12] text-[#FDE68A] py-0.5 leading-none tracking-tight">
                                                        {dateMeta.weekdayText}
                                                    </span>
                                                    <span className="text-base sm:text-xl font-black font-numbers text-white leading-tight py-1">
                                                        {format(ev.startDate, 'dd')}
                                                    </span>
                                                    {dateMeta.durationDays > 1 && (
                                                        <span className="w-full text-center text-[9px] font-numbers font-semibold text-slate-400 bg-white/[0.03] border-t border-white/[0.06] py-0.5 leading-none">
                                                            {dateMeta.durationDays} 天
                                                        </span>
                                                    )}
                                                </div>

                                                {/* 全裝置自適應縮圖 */}
                                                <div className="w-16 h-12 sm:w-24 sm:h-14 rounded-lg overflow-hidden bg-[#060a14] border border-white/[0.09] [@media(hover:hover)]:group-hover:border-amber-300/40 shrink-0 relative transition-colors">
                                                    {ev.imageUrl ? (
                                                        <>
                                                            <div className="absolute inset-0 scale-125 blur-md opacity-40 brightness-75 pointer-events-none" aria-hidden="true">
                                                                <SafeImage
                                                                    src={ev.imageUrl}
                                                                    alt=""
                                                                    fill
                                                                    sizes="(max-width: 640px) 64px, 96px"
                                                                    className="object-cover"
                                                                />
                                                            </div>
                                                            <div className="relative z-[1] w-full h-full p-0.5">
                                                                <div className="relative w-full h-full">
                                                                    <SafeImage
                                                                        src={ev.imageUrl}
                                                                        alt={ev.title}
                                                                        fill
                                                                        sizes="(max-width: 640px) 64px, 96px"
                                                                        className="object-contain [@media(hover:hover)]:group-hover:scale-105 transition-transform duration-300"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <>
                                                            {renderCityBackdrop(extractCity(ev.location), true)}
                                                            <img
                                                                src={buildCityPhotoUrl(ev)}
                                                                alt={`${extractCity(ev.location)} 城市風光`}
                                                                loading="lazy"
                                                                onError={(e) => {
                                                                    e.currentTarget.style.display = 'none';
                                                                }}
                                                                className="relative z-[1] w-full h-full object-cover [@media(hover:hover)]:group-hover:scale-105 transition-transform duration-300"
                                                            />
                                                        </>
                                                    )}
                                                </div>

                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                                                            <span className={cn("w-1.5 h-1.5 rounded-full", reg.dotClass)} />
                                                            {reg.label}
                                                        </span>
                                                        <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border font-numbers", countdown.badgeClass)}>
                                                            {countdown.text}
                                                        </span>
                                                        {dateMeta.durationDays > 1 && (
                                                            <span className="text-[11px] font-numbers text-slate-400 hidden sm:inline">
                                                                {ev.timeStr}
                                                            </span>
                                                        )}
                                                        {ev.officialUrl && (
                                                            <a
                                                                href={ev.officialUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold text-[#FDE68A]/90 bg-amber-400/[0.08] border border-amber-300/25 [@media(hover:hover)]:hover:border-amber-300/55 [@media(hover:hover)]:hover:bg-amber-400/[0.16] transition-colors"
                                                                title="前往官方網站"
                                                            >
                                                                <ExternalLink className="w-2.5 h-2.5" />
                                                                <span>官網</span>
                                                            </a>
                                                        )}
                                                    </div>

                                                    {(() => {
                                                        const { main, sub } = splitExhibitionTitle(ev.title);
                                                        return (
                                                            <div>
                                                                <h4 className="text-sm sm:text-[15px] font-bold text-white [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors line-clamp-1 leading-snug">
                                                                    {main}
                                                                </h4>
                                                                {sub && (
                                                                    <p className="text-xs font-medium text-amber-200/80 line-clamp-1 mt-0.5 leading-snug">
                                                                        {sub}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}

                                                    <div className="flex items-center gap-3 text-xs text-slate-400">
                                                        <span className="flex items-center gap-1.5 min-w-0 truncate">
                                                            <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                                            <span className="truncate">{ev.location}</span>
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 右側精密操作列 */}
                                            <div className="flex items-center justify-end gap-2 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-white/[0.06] shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleShareExhibition(ev);
                                                    }}
                                                    className="h-8 px-3 rounded-lg text-[11px] sm:text-xs font-bold text-slate-200 bg-[#0a0f1c] border border-white/[0.1] border-t-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] [@media(hover:hover)]:hover:border-amber-300/50 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.95] inline-flex items-center gap-1.5 transition-[border-color,color,transform] duration-150 cursor-pointer"
                                                    title="產生卡展分享圖卡"
                                                >
                                                    <Share2 className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                    <span>分享</span>
                                                </button>
                                                <span className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full bg-white/[0.03] border border-white/[0.08] text-slate-400 [@media(hover:hover)]:group-hover:border-amber-300/45 [@media(hover:hover)]:group-hover:text-[#FDE68A] [@media(hover:hover)]:group-hover:translate-x-0.5 transition-[border-color,color,transform] duration-150">
                                                    <ChevronRight className="w-4 h-4" />
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ))
                ) : (
                    <div className="p-10 rounded-xl bg-[#070b14] border border-white/[0.07] text-center space-y-3">
                        <h3 className="text-base font-bold text-slate-200">查無符合條件的卡展行程</h3>
                        <p className="text-xs text-slate-400">可嘗試切換至「全球」或清除關鍵字搜尋以檢視更多卡展。</p>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleResetFilters}
                            className="h-9 px-4 rounded-xl border-amber-300/45 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20 text-xs font-bold"
                        >
                            重設全部篩選
                        </Button>
                    </div>
                )}

                {!isInitialLoading && filteredEvents.length > INITIAL_VISIBLE_EVENTS && (
                    <div className="pt-1 flex justify-center">
                        <button
                            type="button"
                            onClick={() => setShowAllEvents((prev) => !prev)}
                            className="inline-flex items-center gap-2 h-10 px-6 rounded-full bg-[#060a14] border border-amber-300/35 border-t-amber-300/55 shadow-[inset_0_1px_0_rgba(253,230,138,0.18),0_6px_18px_rgba(0,0,0,0.5)] [@media(hover:hover)]:hover:border-amber-300/65 [@media(hover:hover)]:hover:bg-amber-400/[0.08] active:scale-[0.97] text-xs font-bold text-[#FDE68A] transition-[background-color,border-color,transform] duration-150 cursor-pointer font-numbers"
                        >
                            <span>
                                {showAllEvents
                                    ? '收合展訊清單（僅顯示最近 12 場）'
                                    : `展開其餘 ${hiddenEventCount} 場展訊（共 ${filteredEvents.length} 場）`}
                            </span>
                        </button>
                    </div>
                )}
            </div>
            </div>

            {/* ========================================================================= */}
            {/* 🌟 卡展展訊詳情彈窗 (暗黑曜石 × 香檳金統一風格)                            */}
            {/* ========================================================================= */}
            <Dialog open={activeModalEvent !== null} onOpenChange={(open) => { if (!open) setActiveModalEvent(null); }}>
                <DialogContent className="max-w-2xl w-[95vw] sm:w-[90vw] max-h-[90vh] bg-[#0a0f1c] text-white border border-amber-300/25 border-t-2 border-t-amber-300/65 p-0 rounded-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)] flex flex-col z-[100]">
                    {activeModalEvent && (() => {
                        const reg = REGION_CONFIGS[activeModalEvent.region] || REGION_CONFIGS.taiwan;
                        const countdown = getCountdownStatus(activeModalEvent.startDate, activeModalEvent.endDate);
                        const dateMeta = getExhibitionDateMeta(activeModalEvent.startDate, activeModalEvent.endDate);

                        return (
                            <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-white/10">
                                {/* 頂部微光香檳金線條 */}
                                <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" />

                                {/* 主視覺海報區（有官方海報時柔焦氛圍補邊＋完整呈現不切字；無官方圖時自動抓取對應城市風景照） */}
                                <div className="relative w-full h-52 sm:h-72 bg-[#070b14] border-b border-white/[0.08] overflow-hidden">
                                    {activeModalEvent.imageUrl ? (
                                        <>
                                            <div className="absolute inset-0 scale-115 blur-2xl opacity-40 brightness-75 pointer-events-none" aria-hidden="true">
                                                <SafeImage
                                                    src={activeModalEvent.imageUrl}
                                                    alt=""
                                                    fill
                                                    className="object-cover"
                                                />
                                            </div>
                                            <div className="absolute inset-0 bg-[#070b14]/35 pointer-events-none" aria-hidden="true" />
                                            <div className="relative z-[1] w-full h-full px-3 py-3 sm:px-5 sm:py-4">
                                                <div className="relative w-full h-full">
                                                    <SafeImage
                                                        src={activeModalEvent.imageUrl}
                                                        alt={activeModalEvent.title}
                                                        fill
                                                        className="object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.75)]"
                                                    />
                                                </div>
                                            </div>
                                            <div className="absolute inset-x-0 bottom-0 h-10 z-[2] bg-gradient-to-t from-[#0a0f1c] to-transparent pointer-events-none" />
                                        </>
                                    ) : (
                                        <>
                                            {renderCityBackdrop(extractCity(activeModalEvent.location))}
                                            <img
                                                src={buildCityPhotoUrl(activeModalEvent)}
                                                alt={`${extractCity(activeModalEvent.location)} 城市風光`}
                                                onError={(e) => {
                                                    e.currentTarget.style.display = 'none';
                                                }}
                                                className="relative z-[1] w-full h-full object-cover"
                                            />
                                            <div className="absolute inset-0 z-[2] bg-gradient-to-t from-[#0a0f1c] via-[#0a0f1c]/45 to-transparent" />
                                        </>
                                    )}
                                    <div className="absolute top-3 left-3.5 z-10 flex items-center gap-2">
                                        <Badge className={cn("font-bold text-xs px-2.5 py-0.5 rounded-full border backdrop-blur-md", reg.pillClass)}>
                                            {reg.flag} {reg.label}
                                        </Badge>
                                        <span className={cn("text-xs font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-md font-mono tabular-nums", countdown.badgeClass)}>
                                            {countdown.text}
                                        </span>
                                    </div>
                                </div>

                                <div className="p-5 sm:p-6 space-y-5">

                                    <DialogHeader className="p-0 text-left space-y-0">
                                        <div className="flex items-start gap-3">
                                            <span className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
                                            <DialogTitle className="text-lg sm:text-2xl font-black text-white tracking-tight leading-snug text-left">
                                                {(() => {
                                                    const { main, sub } = splitExhibitionTitle(activeModalEvent.title);
                                                    return (
                                                        <>
                                                            <span className="block">{main}</span>
                                                            {sub && (
                                                                <span className="block text-sm sm:text-base font-bold text-[#FDE68A]/90 mt-1">
                                                                    {sub}
                                                                </span>
                                                            )}
                                                        </>
                                                    );
                                                })()}
                                            </DialogTitle>
                                        </div>
                                    </DialogHeader>

                                    {/* 核心資訊整合槽（單層凹槽＋細分隔線） */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] rounded-xl bg-[#060a14] border border-white/[0.09] shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)] text-xs overflow-hidden">
                                        <div className="flex items-center gap-3 p-3.5 sm:p-4">
                                            <div className="w-9 h-9 rounded-xl bg-[#0a0f1c] border border-amber-300/30 flex items-center justify-center text-[#FDE68A] shrink-0">
                                                <CalendarIcon className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <span className="text-slate-400 block text-[11px]">活動展期（{dateMeta.weekdayText} · {dateMeta.durationDays} 天）</span>
                                                <span className="font-numbers text-[#FDE68A] font-bold text-sm">
                                                    {format(activeModalEvent.startDate, 'yyyy/')}{activeModalEvent.timeStr}
                                                </span>
                                                {activeModalEvent.openHours && (
                                                    <span className="text-[11px] text-slate-300 flex items-center gap-1 mt-0.5 font-numbers">
                                                        <Clock className="w-3 h-3 text-amber-300/80" />
                                                        {activeModalEvent.openHours}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => handleCopyAddress(activeModalEvent.location)}
                                            className="flex items-center gap-3 text-left p-3.5 sm:p-4 [@media(hover:hover)]:hover:bg-white/[0.03] transition-colors cursor-pointer group/addr"
                                            title="點擊一鍵複製地址"
                                        >
                                            <div className="w-9 h-9 rounded-xl bg-[#0a0f1c] border border-white/[0.1] flex items-center justify-center text-amber-200 shrink-0">
                                                <MapPin className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <span className="text-slate-400 flex items-center gap-1 text-[11px]">
                                                    展會地點
                                                    <Copy className="w-3 h-3 opacity-50 [@media(hover:hover)]:group-hover/addr:opacity-100 text-amber-300" />
                                                </span>
                                                <span className="text-slate-100 font-medium block truncate" title={activeModalEvent.location}>
                                                    {activeModalEvent.location}
                                                </span>
                                            </div>
                                        </button>
                                    </div>

                                    {/* 展覽簡介 */}
                                    {activeModalEvent.description && (
                                        <div className="space-y-2">
                                            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                                <Info className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                <span>展覽特色與亮點說明</span>
                                            </h4>
                                            <div className="p-4 rounded-xl bg-[#060a14] border border-white/[0.08] text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                                                {activeModalEvent.description}
                                            </div>
                                        </div>
                                    )}

                                    {/* 動作按鈕群：18K 拉絲香檳金主鈕 ＋ 精密曜石副鈕 */}
                                    <div className="flex items-center gap-2 pt-3 border-t border-white/[0.08] flex-wrap">
                                        <Button
                                            type="button"
                                            onClick={() => handleShareExhibition(activeModalEvent)}
                                            className="flex-1 min-w-[150px] bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#DDA027] hover:brightness-105 text-[#1a1103] font-black rounded-xl h-10 text-xs sm:text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_6px_18px_rgba(251,191,36,0.28)] active:scale-[0.97] cursor-pointer"
                                            title="產生卡展分享圖卡"
                                        >
                                            <Share2 className="w-4 h-4 mr-1.5" />
                                            <span>分享展訊圖卡</span>
                                        </Button>

                                        {activeModalEvent.officialUrl && (
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="border-white/[0.11] border-t-white/[0.18] bg-[#060a14] hover:bg-white/[0.06] hover:border-amber-300/45 text-slate-200 font-bold rounded-xl h-10 text-xs sm:text-sm px-3.5"
                                            >
                                                <a
                                                    href={activeModalEvent.officialUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <ExternalLink className="w-4 h-4 mr-1.5" />
                                                    <span>官網</span>
                                                </a>
                                            </Button>
                                        )}

                                        <DialogClose asChild>
                                            <Button
                                                variant="outline"
                                                className="border-white/[0.08] bg-[#060a14] hover:bg-white/[0.06] text-slate-400 hover:text-white font-bold rounded-xl h-10 text-xs sm:text-sm px-3.5 shrink-0"
                                            >
                                                關閉
                                            </Button>
                                        </DialogClose>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* ========================================================================= */}
            {/* 📸 卡展分享圖卡預覽與下載彈窗（含 P+Carder 玩卡人福袋官方 Logo）             */}
            {/* ========================================================================= */}
            <Dialog open={sharePreview !== null} onOpenChange={(open) => { if (!open) setSharePreview(null); }}>
                <DialogContent className="max-w-3xl w-[95vw] bg-[#0a0f1c] text-white border border-amber-300/30 border-t-2 border-t-amber-300/70 p-4 sm:p-6 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.92)] z-[110]">
                    <DialogHeader className="text-left space-y-1">
                        <div className="flex items-center gap-2.5">
                            <span className="w-[3px] h-6 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                            <DialogTitle className="text-base sm:text-lg font-black text-white">
                                卡展分享圖卡
                            </DialogTitle>
                        </div>
                    </DialogHeader>

                    <div className="mt-2 rounded-xl border border-white/[0.08] bg-[#050811] overflow-hidden flex items-center justify-center min-h-[160px] sm:min-h-[220px]">
                        {sharePreview?.isGenerating || !sharePreview?.dataUrl ? (
                            <div className="flex flex-col items-center gap-2.5 py-10 text-slate-300">
                                <Loader2 className="w-6 h-6 animate-spin text-[#FDE68A]" />
                                <span className="text-xs font-bold">正在產生高解析分享圖卡...</span>
                            </div>
                        ) : (
                            <img
                                src={sharePreview.dataUrl}
                                alt={sharePreview.event.title}
                                className="w-full h-auto block select-none"
                            />
                        )}
                    </div>

                    <div className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleCopyShareText}
                            disabled={sharePreview?.isGenerating}
                            className="h-10 px-4 rounded-xl border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-slate-200 cursor-pointer"
                        >
                            <Copy className="w-3.5 h-3.5 mr-1.5 text-[#FDE68A]" />
                            <span>複製展訊文字</span>
                        </Button>

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleDownloadShareCard}
                                disabled={sharePreview?.isGenerating || !sharePreview?.dataUrl}
                                className="flex-1 sm:flex-none h-10 px-4 rounded-xl border-amber-300/35 bg-amber-400/10 hover:bg-amber-400/20 text-xs font-bold text-[#FDE68A] cursor-pointer"
                            >
                                <Download className="w-3.5 h-3.5 mr-1.5" />
                                <span>下載圖片</span>
                            </Button>
                            <Button
                                type="button"
                                onClick={handleNativeShareCard}
                                disabled={sharePreview?.isGenerating || !sharePreview?.blob}
                                className="flex-1 sm:flex-none h-10 px-5 rounded-xl bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#DDA027] hover:brightness-105 text-[#1a1103] text-xs sm:text-sm font-black shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_6px_18px_rgba(251,191,36,0.28)] active:scale-[0.97] cursor-pointer"
                            >
                                <Share2 className="w-3.5 h-3.5 mr-1.5" />
                                <span>立即分享</span>
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

        </div>
    );
}
