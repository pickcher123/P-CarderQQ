'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { 
    format, 
    startOfMonth, 
    endOfMonth, 
    startOfWeek, 
    endOfWeek, 
    eachDayOfInterval, 
    isSameMonth, 
    isSameDay, 
    addMonths, 
    subMonths,
    addDays,
    isToday,
    differenceInCalendarDays
} from 'date-fns';
import { 
    Calendar as CalendarIcon, 
    ChevronLeft, 
    ChevronRight, 
    Tag, 
    MapPin, 
    Clock, 
    ExternalLink, 
    Navigation, 
    Sparkles, 
    Search, 
    Layers,
    Share2,
    CalendarCheck,
    CalendarPlus,
    ArrowRight,
    Globe,
    CheckCircle2,
    Ticket,
    Info,
    CalendarDays
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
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
    Exhibition, 
    ExhibitionGlobalRegion, 
    detectGlobalRegion, 
    extractCity 
} from '@/components/next-exhibition-card';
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

export interface RegionConfig {
    id: CardExhibitionRegion;
    label: string;
    flag: string;
    shortName: string;
    badgeClass: string;
    dotClass: string;
    borderClass: string;
    textClass: string;
    bgClass: string;
    gradientClass: string;
}

export const REGION_CONFIGS: Record<CardExhibitionRegion, RegionConfig> = {
    all: {
        id: 'all',
        label: '全部區域',
        flag: '🌐',
        shortName: '全區',
        badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
        dotClass: 'bg-cyan-400',
        borderClass: 'border-cyan-500/40',
        textClass: 'text-cyan-400',
        bgClass: 'bg-cyan-950/40',
        gradientClass: 'from-cyan-500 to-blue-500',
    },
    taiwan: {
        id: 'taiwan',
        label: '台灣卡展',
        flag: '🇹🇼',
        shortName: '台灣',
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        dotClass: 'bg-emerald-400',
        borderClass: 'border-emerald-500/40',
        textClass: 'text-emerald-400',
        bgClass: 'bg-emerald-950/40',
        gradientClass: 'from-emerald-500 to-teal-500',
    },
    asia: {
        id: 'asia',
        label: '亞洲卡展',
        flag: '🌏',
        shortName: '亞洲',
        badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        dotClass: 'bg-indigo-400',
        borderClass: 'border-indigo-500/40',
        textClass: 'text-indigo-400',
        bgClass: 'bg-indigo-950/40',
        gradientClass: 'from-indigo-500 to-purple-500',
    },
    usa: {
        id: 'usa',
        label: '美國卡展',
        flag: '🇺🇸',
        shortName: '美國',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        dotClass: 'bg-amber-400',
        borderClass: 'border-amber-500/40',
        textClass: 'text-amber-400',
        bgClass: 'bg-amber-950/40',
        gradientClass: 'from-amber-500 to-orange-500',
    },
};

// 精選備援資料庫：涵蓋 台灣、亞洲、美國 三大區域真實重大卡展
const PRESET_FALLBACK_EXHIBITIONS: Exhibition[] = (() => {
    const currentYear = new Date().getFullYear();
    const nextMonth = new Date().getMonth() + 2;
    const m1 = nextMonth > 12 ? 1 : nextMonth;
    const m2 = (m1 % 12) + 1;
    const m3 = (m2 % 12) + 1;
    const pad = (n: number) => n.toString().padStart(2, '0');

    const toSec = (dateStr: string) => Math.floor(new Date(dateStr).getTime() / 1000);

    return [
        // 🇹🇼 台灣卡展
        {
            id: 'fb-tw-1',
            title: `${currentYear} 台灣大台北國際球員卡交易博覽會 (Taipei Card Show)`,
            date: { seconds: toSec(`${currentYear}-${pad(m1)}-15T10:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m1)}-16T18:00:00`) },
            time: '10:00 - 18:00',
            location: '台北市南港展覽館 2 館 (台北市南港區經貿二路 2 號)',
            region: 'taiwan',
            description: '全台規模最盛大之球卡博覽會！集結超過 100+ 知名卡店與個人賣家，現場特設 PSA / BGS 快速送評鑑定專區、球星簽名見面會、大額罕見卡交易鑑價及百人盲盒開拆秀。',
            imageUrl: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1200&q=80',
            officialUrl: 'https://example.com/tcce',
        },
        {
            id: 'fb-tw-2',
            title: `${currentYear} 松菸收藏卡交流市集與鑑定收件會`,
            date: { seconds: toSec(`${currentYear}-${pad(m2)}-08T11:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m2)}-09T19:00:00`) },
            time: '11:00 - 19:00',
            location: '台北市松山文創園區 4 號倉庫 (台北市信義區光復南路 133 號)',
            region: 'taiwan',
            description: '結合 NBA、MLB、中華職棒 CPBL 與寶可夢 TCG 稀有卡展售！現場提供卡友免費交換桌、限定卡磚周邊與封膜開箱直播，是卡迷不可錯過的聚會。',
            imageUrl: 'https://images.unsplash.com/photo-1587280501635-68a0e82cd5ff?auto=format&fit=crop&w=1200&q=80',
        },
        {
            id: 'fb-tw-3',
            title: `${currentYear} 台中中台灣卡牌收藏博覽會 (Taichung Card Expo)`,
            date: { seconds: toSec(`${currentYear}-${pad(m2)}-22T10:30:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m2)}-23T17:30:00`) },
            time: '10:30 - 17:30',
            location: '台中世貿中心 2 館 (台中市西屯區天保街 60 號)',
            region: 'taiwan',
            description: '中部最大卡牌盛會！匯聚全台各大頂級卡商與藏家，現場舉行高階卡牌拍賣會、一元起標競標賽及球星新人卡評級講座。',
            imageUrl: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?auto=format&fit=crop&w=1200&q=80',
        },
        {
            id: 'fb-tw-4',
            title: `${currentYear} 高雄港都球員卡交流節與拆卡同樂會`,
            date: { seconds: toSec(`${currentYear}-${pad(m3)}-12T11:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m3)}-13T18:00:00`) },
            time: '11:00 - 18:00',
            location: '高雄駁二藝術特區 B6 倉庫 (高雄市鹽埕區大勇路 1 號)',
            region: 'taiwan',
            description: '南台灣卡友年度熱門活動！設有中華職棒啦啦隊卡專區、NBA 頂級金折卡展區與現場即時拆卡抽籤活動，熱鬧非凡。',
            imageUrl: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=1200&q=80',
        },

        // 🌏 亞洲卡展
        {
            id: 'fb-asia-1',
            title: `${currentYear} 日本東京國際卡牌收藏博覽會 (Tokyo Card Show)`,
            date: { seconds: toSec(`${currentYear}-${pad(m1)}-28T10:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m1)}-30T18:30:00`) },
            time: '10:00 - 18:30',
            location: '日本東京都江東區有明 Tokyo Big Sight (國際展示場)',
            region: 'asia',
            description: '亞洲指標性年度卡牌嘉年華！聚焦大谷翔平 MLB/日職稀世神卡、BBM/EPOCH 日本棒球珍藏卡及國際鑑定權威展位，吸引全亞洲上千卡友跨國參與。',
            imageUrl: 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1200&q=80',
            officialUrl: 'https://example.com/tokyo-card-show',
        },
        {
            id: 'fb-asia-2',
            title: `${currentYear} 香港大灣區國際體育球員卡展 (Hong Kong Card Expo)`,
            date: { seconds: toSec(`${currentYear}-${pad(m2)}-18T10:30:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m2)}-20T19:00:00`) },
            time: '10:30 - 19:00',
            location: '香港會議展覽中心 HKCEC (香港灣仔博覽道 1 號)',
            region: 'asia',
            description: '串聯港澳星馬之亞洲球卡重磅盛會！特設頂級現代籃球折射卡、足球天王簽名卡專門鑑定區，現場多組知名頻道聯合進行全球同步連線拆卡。',
            imageUrl: 'https://images.unsplash.com/photo-1506970845246-18f21d533b20?auto=format&fit=crop&w=1200&q=80',
        },
        {
            id: 'fb-asia-3',
            title: `${currentYear} 韓國首爾體育收藏卡展 (Seoul Sports Card Show)`,
            date: { seconds: toSec(`${currentYear}-${pad(m3)}-05T10:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m3)}-06T18:00:00`) },
            time: '10:00 - 18:00',
            location: '韓國首爾江南區 COEX 會展中心 (COEX Hall B)',
            region: 'asia',
            description: '韓國最大規模球員卡交流展會！展示孫興慜、李政厚等頂尖旅美球星新人親簽卡，特設海外代評免運專案與知名卡牌藏家主題座談。',
            imageUrl: 'https://images.unsplash.com/photo-1538485399081-7191377e8241?auto=format&fit=crop&w=1200&q=80',
        },

        // 🇺🇸 美國卡展
        {
            id: 'fb-usa-1',
            title: `The ${currentYear - 1979}th National Sports Collectors Convention (NSCC 全美最大國家卡展)`,
            date: { seconds: toSec(`${currentYear}-${pad(m2)}-29T09:30:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m3)}-02T18:00:00`) },
            time: '09:30 - 18:00',
            location: 'Donald E. Stephens Convention Center, Rosemont / Chicago, IL',
            region: 'usa',
            description: '全球球卡界最至高無上之年度國家卡展！超過 600 家經銷商、近千位名人堂球星親自到場簽名，涵蓋 Vintage 百年骨董卡至現代百萬美元頂級折射卡。',
            imageUrl: 'https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1200&q=80',
            officialUrl: 'https://nsccshow.com',
        },
        {
            id: 'fb-usa-2',
            title: `Burbank Card Show ${currentYear} (加州伯班克頂級體育卡展)`,
            date: { seconds: toSec(`${currentYear}-${pad(m1)}-20T10:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m1)}-22T19:00:00`) },
            time: '10:00 - 19:00',
            location: 'Anaheim Convention Center, Anaheim / Burbank, California',
            region: 'usa',
            description: '西海岸公認最具潮流與影響力的卡友博覽會！PSA / BGS / CGC 現場收件即刻鑑定、破億身價卡牌當面成交，也是多位頂尖體育明星出沒之焦點。',
            imageUrl: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=1200&q=80',
        },
        {
            id: 'fb-usa-3',
            title: `Dallas Card Show (德州達拉斯超級卡牌展)`,
            date: { seconds: toSec(`${currentYear}-${pad(m3)}-20T10:00:00`) },
            endDate: { seconds: toSec(`${currentYear}-${pad(m3)}-23T18:00:00`) },
            time: '10:00 - 18:00',
            location: 'Watters Creek Convention Center, Allen / Dallas, Texas',
            region: 'usa',
            description: '美國南部最大的常態性超大型卡展！全美知名拆卡頻道、交易商及百萬粉絲 YouTuber 齊聚，提供龐大現金交易桌與專屬封膜開盒區。',
            imageUrl: 'https://images.unsplash.com/photo-1563089145-599997674d42?auto=format&fit=crop&w=1200&q=80',
        },
    ];
})();

// 官方精選補錄卡展（若 Firestore 尚未建立同名活動，自動合併顯示於卡展行事曆）
const CURATED_OFFICIAL_EXHIBITIONS: Exhibition[] = [
    {
        id: 'cscs-2027-01-shenzhen',
        title: '2027 中國超級卡秀 (CSCS) — 深圳場',
        date: { seconds: Math.floor(new Date('2027-01-08T10:00:00+08:00').getTime() / 1000) },
        endDate: { seconds: Math.floor(new Date('2027-01-10T18:00:00+08:00').getTime() / 1000) },
        time: '10:00 - 18:00',
        location: '深圳維納斯皇家酒店（深圳國際會展中心）· 廣東省深圳市寶安區沙井路 118 號',
        region: 'asia',
        description:
            '由 CardVillage 卡村主辦之 2027 中國超級卡秀 (China Super Card Show) 深圳首站！集結 400+ 展商桌位、週六 Trade Night 藏家交流之夜，並有 Goldin Auctions、PSA / BGS 官方合作夥伴與 101 鑑定團進駐現場收件。',
        imageUrl: 'https://images.unsplash.com/photo-1506970845246-18f21d533b20?auto=format&fit=crop&w=1200&q=80',
        officialUrl: 'https://www.instagram.com/p/DfYm1xSRm5c/',
    },
];

export interface UnifiedCalendarExhibitionEvent {
    id: string;
    title: string;
    startDate: Date;
    endDate: Date;
    timeStr: string;
    location: string;
    region: ExhibitionGlobalRegion;
    description: string;
    imageUrl?: string;
    officialUrl?: string;
    rawExhibition: Exhibition;
}

interface UnifiedEventCalendarProps {
    hideHeader?: boolean;
    initialMode?: 'grid' | 'agenda';
    defaultRegion?: CardExhibitionRegion;
    showSpotlight?: boolean;
    headerSlot?: React.ReactNode;
}

// 模組級記憶體快取：跨頁轉場回卡展行事曆時 0ms 秒開，徹底消除先閃空狀態再跳回畫面的抖動
let cachedExhibitionsList: Exhibition[] | null = null;

// 統一以台灣時區 (UTC+8) 取得今日日期，避免 SSR (UTC) 與用戶端 (UTC+8) 在凌晨 00:00–08:00 跨日造成 Hydration Mismatch
function getTaiwanTodayDate(): Date {
    const tw = new Date(Date.now() + 8 * 60 * 60 * 1000);
    return new Date(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate());
}

export function UnifiedEventCalendar({ 
    hideHeader = false,
    initialMode = 'grid',
    defaultRegion = 'all',
    showSpotlight = true,
    headerSlot,
}: UnifiedEventCalendarProps) {
    const firestore = useFirestore();
    const { toast } = useToast();

    // 檢視切換：月曆矩陣模式 (grid) 或 時間軸清單 (agenda)
    const [viewMode, setViewMode] = useState<'grid' | 'agenda'>(initialMode);
    // 當前瀏覽的月份
    const [currentMonth, setCurrentMonth] = useState<Date>(() => getTaiwanTodayDate());
    // 選中的特定日期
    const [selectedDate, setSelectedDate] = useState<Date>(() => getTaiwanTodayDate());
    // 區域篩選：全部 / 台灣 / 亞洲 / 美國 (共用同一張行事曆)
    const [activeRegion, setActiveRegion] = useState<CardExhibitionRegion>(defaultRegion);
    // 狀態篩選：全部 / 尚未開始 / 展期進行中 / 已閉幕
    const [statusFilter, setStatusFilter] = useState<ExhibitionTimeStatus>('all');
    // 關鍵字搜尋
    const [keyword, setKeyword] = useState<string>('');
    // 詳情彈窗
    const [activeModalEvent, setActiveModalEvent] = useState<UnifiedCalendarExhibitionEvent | null>(null);

    // 取得 Firestore 中的卡展資料 (集合名稱 card_exhibitions)
    const exhQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'card_exhibitions'), orderBy('date', 'asc'));
    }, [firestore]);
    const { data: liveExhibitions, isLoading: isLoadingExhibitions } = useCollection<Exhibition>(exhQuery);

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

    // 整合資料：優先使用即時資料與記憶體快取，僅於首次冷載入完成且資料庫無資料時才套用精選備援資料
    const allExhibitionEvents = useMemo(() => {
        const effectiveList = rawExhibitions;
        if (!effectiveList) {
            return [];
        }
        const baseList: Exhibition[] = effectiveList.length > 0
            ? effectiveList
            : PRESET_FALLBACK_EXHIBITIONS;

        // 合併官方精選補錄卡展（若資料庫已有同 ID 或同標題則以資料庫為準，避免重複）
        const existingKeys = new Set(
            baseList.flatMap((e) => [e.id, (e.title || '').trim().toLowerCase()].filter(Boolean))
        );
        const sourceList: Exhibition[] = [
            ...baseList,
            ...CURATED_OFFICIAL_EXHIBITIONS.filter(
                (c) => !existingKeys.has(c.id) && !existingKeys.has(c.title.trim().toLowerCase())
            ),
        ];

        const events: UnifiedCalendarExhibitionEvent[] = [];

        sourceList.forEach((exh) => {
            if (!exh.date?.seconds && !exh.date) return;
            const startDate = exh.date?.seconds ? new Date(exh.date.seconds * 1000) : new Date(exh.date as any);
            if (Number.isNaN(startDate.getTime())) return;

            const rawEndDate = exh.endDate?.seconds
                ? new Date(exh.endDate.seconds * 1000)
                : (exh.endDate ? new Date(exh.endDate as any) : startDate);
            const endDate = Number.isNaN(rawEndDate.getTime()) ? startDate : rawEndDate;

            const detectedRegion = detectGlobalRegion(exh);

            events.push({
                id: `exh_${exh.id || Math.random().toString()}`,
                title: exh.title || '卡片特展',
                startDate,
                endDate,
                timeStr: format(startDate, 'MM/dd') + (isSameDay(startDate, endDate) ? '' : ` ~ ${format(endDate, 'MM/dd')}`),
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

    // 產生「一鍵加入 Google 日曆」連結（全天活動結束日為 exclusive，故 endDate + 1 天）
    const buildGoogleCalendarUrl = useCallback((ev: UnifiedCalendarExhibitionEvent) => {
        const startStr = format(ev.startDate, 'yyyyMMdd');
        const endStr = format(addDays(ev.endDate, 1), 'yyyyMMdd');
        const detailsParts = [
            ev.description?.trim(),
            ev.officialUrl ? `官方網站：${ev.officialUrl}` : '',
            '來源：P+Carder 玩卡人 卡展行事曆',
        ].filter(Boolean);
        const params = new URLSearchParams({
            action: 'TEMPLATE',
            text: ev.title,
            dates: `${startStr}/${endStr}`,
            location: ev.location || '',
            details: detailsParts.join('\n\n'),
        });
        return `https://calendar.google.com/calendar/render?${params.toString()}`;
    }, []);

    // 區域統計數量
    const regionCounts = useMemo(() => {
        return {
            all: allExhibitionEvents.length,
            taiwan: allExhibitionEvents.filter(ev => ev.region === 'taiwan').length,
            asia: allExhibitionEvents.filter(ev => ev.region === 'asia').length,
            usa: allExhibitionEvents.filter(ev => ev.region === 'usa').length,
        };
    }, [allExhibitionEvents]);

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
            upcoming,
            ongoing,
            ended,
        };
    }, [allExhibitionEvents, activeRegion]);

    // 根據區域、狀態與關鍵字篩選
    const filteredEvents = useMemo(() => {
        const list = allExhibitionEvents.filter(ev => {
            // 區域篩選
            if (activeRegion !== 'all' && ev.region !== activeRegion) return false;

            // 狀態篩選（已閉幕 / 尚未開始 / 展期進行中）
            if (statusFilter !== 'all') {
                const st = getExhibitionTimeStatus(ev.startDate, ev.endDate);
                if (st !== statusFilter) return false;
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
    }, [allExhibitionEvents, activeRegion, statusFilter, keyword]);

    // 月曆計算邏輯 (Month Matrix)
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 0 }); // 週日開始
    const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
    const daysMatrix = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

    // 檢查某一天是否有卡展
    const getEventsForDay = useCallback((day: Date) => {
        return filteredEvents.filter(ev => {
            const start = new Date(ev.startDate);
            start.setHours(0, 0, 0, 0);
            const end = new Date(ev.endDate);
            end.setHours(23, 59, 59, 999);
            return day >= start && day <= end;
        });
    }, [filteredEvents]);

    // 當前選中日期的卡展列表
    const selectedDayEvents = useMemo(() => {
        return getEventsForDay(selectedDate);
    }, [selectedDate, getEventsForDay]);

    // 切換月份
    const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
    const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
    const goToToday = () => {
        const today = new Date();
        setCurrentMonth(today);
        setSelectedDate(today);
    };

    // 焦點專區 1: 台灣焦點卡展（日期最近且未結束）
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

    // 焦點專區 2: 國際重量級展會（亞洲 / 美國近期盛大卡展）
    const spotlightInternationalExhibition = useMemo(() => {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const intlEvents = allExhibitionEvents.filter(ev => ev.region === 'asia' || ev.region === 'usa');
        const upcoming = intlEvents.filter(ev => {
            const end = new Date(ev.endDate);
            end.setHours(23, 59, 59, 999);
            return end >= todayStart;
        });

        if (upcoming.length > 0) return upcoming[0];
        return intlEvents[0] || null;
    }, [allExhibitionEvents]);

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

    const handleShareExhibition = (ev: UnifiedCalendarExhibitionEvent) => {
        const text = `【${ev.title}】\n展期：${ev.timeStr}\n地點：${ev.location}\n詳情：${typeof window !== 'undefined' ? window.location.href : ''}`;
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text);
            toast({
                title: '已複製卡展展訊！',
                description: '您可以直接貼上至 LINE 或社群分享給卡友。',
            });
        }
    };

    const isInitialLoading = rawExhibitions === null;
    const hasSpotlight = showSpotlight && (isInitialLoading || Boolean(spotlightTaiwanExhibition || spotlightInternationalExhibition));

    return (
        <div className="w-full space-y-5 sm:space-y-7">

            {/* 獨立標題列（置於焦點卡展展櫃外部上方） */}
            {headerSlot && (
                <div>
                    {headerSlot}
                </div>
            )}

            {/* 台灣巡迴焦點 × 國際大展 展示艙 */}
            {hasSpotlight && (
                <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden">
                    {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                    <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                    <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                    <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                    <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                    {/* 台灣焦點 × 國際大展 內嵌展示艙 */}
                    <div className="relative z-10 bg-black/25 p-3.5 sm:p-5">
                            {isInitialLoading ? (
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
                                    {[0, 1].map((idx) => (
                                        <div
                                            key={idx}
                                            className="rounded-xl bg-[#0e1526]/80 border border-white/[0.08] p-3.5 sm:p-5 min-h-[212px] sm:min-h-[246px] flex flex-col justify-between animate-pulse"
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <div className="h-5 w-28 rounded-full bg-white/[0.07]" />
                                                    <div className="h-5 w-16 rounded-full bg-white/[0.06]" />
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-white/[0.06] shrink-0" />
                                                    <div className="space-y-2 flex-1">
                                                        <div className="h-4 w-3/4 rounded bg-white/[0.08]" />
                                                        <div className="h-3.5 w-1/2 rounded bg-white/[0.05]" />
                                                    </div>
                                                </div>
                                                <div className="pt-3 border-t border-white/[0.06] space-y-2">
                                                    <div className="h-3 w-full rounded bg-white/[0.05]" />
                                                    <div className="h-3 w-4/5 rounded bg-white/[0.05]" />
                                                </div>
                                            </div>
                                            <div className="pt-3 border-t border-white/[0.05] flex justify-between">
                                                <div className="h-3 w-28 rounded bg-white/[0.04]" />
                                                <div className="h-3 w-16 rounded bg-white/[0.05]" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
                    
                    {/* 卡片 1: 台灣焦點卡展 */}
                    {spotlightTaiwanExhibition && (() => {
                        const countdown = getCountdownStatus(spotlightTaiwanExhibition.startDate, spotlightTaiwanExhibition.endDate);

                        return (
                            <div 
                                onClick={() => setActiveModalEvent(spotlightTaiwanExhibition)}
                                className="group relative cursor-pointer overflow-hidden rounded-xl bg-gradient-to-br from-[#131e33]/95 via-[#0e1526]/95 to-[#0a0f1c]/95 border border-emerald-400/25 border-t-2 border-t-emerald-400/75 hover:border-emerald-300/55 hover:-translate-y-0.5 p-3.5 sm:p-5 transition-[border-color,transform] duration-200 flex flex-col justify-between gap-2.5 sm:gap-4 select-none shadow-[inset_0_1px_0_rgba(52,211,153,0.12),0_10px_28px_rgba(0,0,0,0.45)]"
                            >
                                <div className="absolute -top-12 -right-10 w-44 h-44 bg-emerald-400/12 rounded-full blur-3xl pointer-events-none" />
                                <div className="relative z-10 space-y-2.5 sm:space-y-3.5">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="flex items-center gap-1.5 sm:gap-2">
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 rounded-full bg-emerald-400/15 border border-emerald-400/35 text-[10.5px] sm:text-xs font-bold text-emerald-200">
                                                <span>🇹🇼</span>
                                                <span>台灣焦點展會</span>
                                            </span>
                                            <span className="text-[11px] sm:text-xs text-slate-200 font-semibold">
                                                {extractCity(spotlightTaiwanExhibition.location)}
                                            </span>
                                        </div>

                                        <span className={cn("text-[10px] sm:text-[11px] font-bold px-2 py-0.5 sm:px-2.5 rounded-full border shrink-0 font-code tabular-nums", countdown.badgeClass)}>
                                            {countdown.text}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2.5 sm:gap-3.5">
                                        <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-white/[0.05] border border-emerald-400/35 overflow-hidden flex flex-col items-center justify-center shrink-0">
                                            <span className="w-full text-center text-[9px] sm:text-[10px] font-black bg-emerald-400/25 text-emerald-200 py-0.5 leading-none">
                                                {format(spotlightTaiwanExhibition.startDate, 'M月')}
                                            </span>
                                            <span className="text-base sm:text-xl font-black font-mono text-white tabular-nums leading-tight mt-0.5">
                                                {format(spotlightTaiwanExhibition.startDate, 'dd')}
                                            </span>
                                        </div>
                                        <h3 className="text-sm sm:text-xl font-black font-headline text-white group-hover:text-emerald-200 transition-colors line-clamp-2 leading-snug">
                                        {spotlightTaiwanExhibition.title}
                                        </h3>
                                    </div>

                                    <div className="pt-2 sm:pt-3.5 border-t border-white/[0.08] space-y-1 sm:space-y-2 text-[11px] sm:text-xs text-slate-300">
                                        <div className="flex items-center justify-between gap-2 sm:gap-3">
                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                <CalendarIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400/80" />
                                                展期時間
                                            </span>
                                            <span className="font-code text-slate-100 font-semibold tabular-nums">{spotlightTaiwanExhibition.timeStr}</span>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 sm:gap-3">
                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400" />
                                                展覽地點
                                            </span>
                                            <span className="text-slate-200 truncate text-right">{spotlightTaiwanExhibition.location}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-2 sm:pt-3 border-t border-white/[0.06]">
                                    <span className="text-[10.5px] sm:text-xs text-slate-500">
                                        點擊查看場館與地圖資訊
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-emerald-300 group-hover:text-emerald-200 group-hover:translate-x-0.5 transition-transform">
                                        <span>查看展訊</span>
                                        <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                    </span>
                                </div>
                            </div>
                        );
                    })()}

                    {/* 卡片 2: 國際重量級展會 (亞洲 / 美國) */}
                    {spotlightInternationalExhibition && (() => {
                        const countdown = getCountdownStatus(spotlightInternationalExhibition.startDate, spotlightInternationalExhibition.endDate);
                        const isUsa = spotlightInternationalExhibition.region === 'usa';
                        const reg = isUsa ? REGION_CONFIGS.usa : REGION_CONFIGS.asia;

                        return (
                            <div 
                                onClick={() => setActiveModalEvent(spotlightInternationalExhibition)}
                                className={cn(
                                    "group relative cursor-pointer overflow-hidden rounded-xl bg-gradient-to-br from-[#161d32]/95 via-[#0e1526]/95 to-[#0a0f1c]/95 border border-t-2 hover:-translate-y-0.5 p-3.5 sm:p-5 transition-[border-color,transform] duration-200 flex flex-col justify-between gap-2.5 sm:gap-4 select-none shadow-[inset_0_1px_0_rgba(253,230,138,0.1),0_10px_28px_rgba(0,0,0,0.45)]",
                                    isUsa
                                        ? "border-amber-300/25 border-t-amber-300/75 hover:border-amber-300/55"
                                        : "border-cyan-300/25 border-t-cyan-300/75 hover:border-cyan-300/55"
                                )}
                            >
                                <div className={cn(
                                    "absolute -top-12 -right-10 w-44 h-44 rounded-full blur-3xl pointer-events-none",
                                    isUsa ? "bg-amber-400/14" : "bg-cyan-400/12"
                                )} />
                                <div className="relative z-10 space-y-2.5 sm:space-y-3.5">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="flex items-center gap-1.5 sm:gap-2">
                                            <span className={cn(
                                                "inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 rounded-full border text-[10.5px] sm:text-xs font-bold",
                                                isUsa
                                                    ? "bg-amber-400/15 border-amber-300/40 text-[#FDE68A]"
                                                    : "bg-cyan-400/15 border-cyan-300/40 text-cyan-200"
                                            )}>
                                                <span>{reg.flag}</span>
                                                <span>{reg.label}</span>
                                            </span>
                                            <span className="text-[11px] sm:text-xs text-slate-200 font-semibold">
                                                {extractCity(spotlightInternationalExhibition.location)}
                                            </span>
                                        </div>

                                        <span className={cn("text-[10px] sm:text-[11px] font-bold px-2 py-0.5 sm:px-2.5 rounded-full border shrink-0 font-code tabular-nums", countdown.badgeClass)}>
                                            {countdown.text}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2.5 sm:gap-3.5">
                                        <div className={cn(
                                            "w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-white/[0.05] border overflow-hidden flex flex-col items-center justify-center shrink-0",
                                            isUsa ? "border-amber-300/40" : "border-cyan-300/40"
                                        )}>
                                            <span className={cn(
                                                "w-full text-center text-[9px] sm:text-[10px] font-black py-0.5 leading-none",
                                                isUsa ? "bg-amber-400/25 text-[#FDE68A]" : "bg-cyan-400/25 text-cyan-200"
                                            )}>
                                                {format(spotlightInternationalExhibition.startDate, 'M月')}
                                            </span>
                                            <span className="text-base sm:text-xl font-black font-mono text-white tabular-nums leading-tight mt-0.5">
                                                {format(spotlightInternationalExhibition.startDate, 'dd')}
                                            </span>
                                        </div>
                                        <h3 className={cn("text-sm sm:text-xl font-black font-headline text-white transition-colors line-clamp-2 leading-snug", isUsa ? "group-hover:text-[#FDE68A]" : "group-hover:text-cyan-200")}>
                                            {spotlightInternationalExhibition.title}
                                        </h3>
                                    </div>

                                    <div className="pt-2 sm:pt-3.5 border-t border-white/[0.08] space-y-1 sm:space-y-2 text-[11px] sm:text-xs text-slate-300">
                                        <div className="flex items-center justify-between gap-2 sm:gap-3">
                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                <CalendarIcon className={cn("w-3 h-3 sm:w-3.5 sm:h-3.5", isUsa ? "text-amber-400/80" : "text-indigo-400/80")} />
                                                展期時間
                                            </span>
                                            <span className="font-code text-slate-100 font-semibold tabular-nums">{spotlightInternationalExhibition.timeStr}</span>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 sm:gap-3">
                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400" />
                                                展覽地點
                                            </span>
                                            <span className="text-slate-200 truncate text-right">{spotlightInternationalExhibition.location}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-2 sm:pt-3 border-t border-white/[0.06]">
                                    <span className="text-[10.5px] sm:text-xs text-slate-500">
                                        點擊查看完整展訊與官網
                                    </span>
                                    <span className={cn("inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold group-hover:translate-x-0.5 transition-transform", isUsa ? "text-amber-300 group-hover:text-amber-200" : "text-indigo-300 group-hover:text-indigo-200")}>
                                        <span>查看展訊</span>
                                        <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                    </span>
                                </div>
                            </div>
                        );
                    })()}

                            </div>
                            )}
                        </div>
                </div>
            )}

            {/* ========================================================================= */}
            {/* 區塊二（一體化）：篩選控制台 × 月曆網格 / 行程時間軸                       */}
            {/* ========================================================================= */}
            <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden">
                {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
                <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
                <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
                <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

                {/* 2A. 內嵌核心控制列：區域篩選 × 搜尋 × 檢視模式切換 */}
                <div className="relative z-10 bg-black/35 border-b border-amber-300/15 p-3.5 sm:p-5 space-y-3.5">
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none flex-wrap">
                        {(['all', 'taiwan', 'asia', 'usa'] as CardExhibitionRegion[]).map((regId) => {
                            const cfg = REGION_CONFIGS[regId];
                            const isSelected = activeRegion === regId;
                            const count = regionCounts[regId];

                            return (
                                <button
                                    key={regId}
                                    type="button"
                                    onClick={() => setActiveRegion(regId)}
                                    className={cn(
                                        "flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border shrink-0",
                                        isSelected
                                            ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200 shadow-[0_4px_14px_rgba(253,230,138,0.28)]"
                                            : "bg-white/[0.04] text-slate-200 hover:text-white border-white/[0.08] hover:border-amber-300/35 hover:bg-white/[0.08]"
                                    )}
                                >
                                    <span className="text-sm leading-none" aria-hidden="true">{cfg.flag}</span>
                                    <span>{cfg.label}</span>
                                    <span className={cn(
                                        "text-[11px] font-mono font-black tabular-nums px-1.5 py-0.2 rounded-full",
                                        isSelected ? "bg-[#120d02]/15 text-[#120d02]" : "bg-white/[0.06] text-slate-300"
                                    )}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* 右側：月曆模式 (grid) vs 時間軸清單 (agenda) */}
                    <div className="flex items-center bg-black/40 p-1 rounded-xl border border-white/[0.1] shrink-0 self-start md:self-auto">
                        <button
                            type="button"
                            onClick={() => setViewMode('grid')}
                            className={cn(
                                "flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                                viewMode === 'grid'
                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm"
                                    : "text-slate-300 hover:text-white"
                            )}
                        >
                            <CalendarIcon className="w-3.5 h-3.5" />
                            <span>月曆網格</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('agenda')}
                            className={cn(
                                "flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                                viewMode === 'agenda'
                                    ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-sm"
                                    : "text-slate-300 hover:text-white"
                            )}
                        >
                            <Layers className="w-3.5 h-3.5" />
                            <span>行程時間軸</span>
                        </button>
                    </div>
                </div>

                {/* 第二列：關鍵字搜尋、狀態分類（尚未開始 / 已閉幕）與回到本月 */}
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
                    <div className="relative w-full lg:flex-1 lg:max-w-sm">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <Input
                            placeholder="搜尋卡展名稱、國家城市、場館地址..."
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                            className="bg-black/35 border-white/[0.08] text-white pl-9 pr-4 h-9 rounded-xl text-xs placeholder:text-slate-500 focus-visible:ring-amber-300/30 focus-visible:border-amber-300/40 w-full"
                        />
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
                        {/* 展期狀態分類篩選 */}
                        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/[0.08] overflow-x-auto scrollbar-none">
                            {([
                                { id: 'all', label: '全部狀態', count: statusCounts.all, dot: 'bg-slate-400' },
                                { id: 'upcoming', label: '尚未開始', count: statusCounts.upcoming, dot: 'bg-amber-300' },
                                ...(statusCounts.ongoing > 0
                                    ? [{ id: 'ongoing' as const, label: '展期進行中', count: statusCounts.ongoing, dot: 'bg-emerald-400' }]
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
                                            "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer border shrink-0",
                                            isActive
                                                ? "bg-white/[0.1] text-[#FDE68A] border-amber-300/35"
                                                : "bg-transparent text-slate-400 hover:text-slate-200 border-transparent hover:bg-white/[0.04]"
                                        )}
                                    >
                                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", tab.dot)} />
                                        <span>{tab.label}</span>
                                        <span className={cn(
                                            "text-[11px] font-mono tabular-nums px-1.5 py-0.2 rounded",
                                            isActive ? "bg-amber-300/15 text-[#FDE68A]" : "text-slate-500"
                                        )}>
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <Button
                            variant="outline"
                            size="sm"
                            onClick={goToToday}
                            className="border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 hover:text-white font-medium rounded-xl text-xs h-9 px-3 gap-1.5 cursor-pointer shrink-0"
                        >
                            <CalendarCheck className="w-3.5 h-3.5 text-amber-300" />
                            <span>回到本月</span>
                        </Button>
                    </div>
                </div>
            </div>

            {/* 2B. 檢視模式 1: 月曆矩陣 (Month Grid Matrix) */}
            {viewMode === 'grid' && (
                <div className="relative z-10">
                    {/* 整合式月曆抬頭 + 7 日月曆矩陣 */}
                    <div className="p-3.5 sm:p-6 space-y-4">
                        {/* 月曆導覽抬頭 */}
                        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/[0.08]">
                            <div>
                                <h2 className="text-lg sm:text-2xl font-black text-white font-headline tracking-tight flex items-center gap-2">
                                    <span>{format(currentMonth, 'yyyy 年 MM 月')}</span>
                                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[#FDE68A] tabular-nums">
                                        {filteredEvents.length} 場展訊
                                    </span>
                                </h2>
                                <p className="text-xs text-slate-300 mt-0.5">
                                    金色亮框日期代表當日有卡展，點擊即可查看詳細展訊
                                </p>
                            </div>

                            <div className="flex items-center gap-1.5">
                                <Button
                                    variant="outline"
                                    size="icon"
                                    onClick={prevMonth}
                                    className="h-8 w-8 rounded-lg border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white"
                                    title="上個月"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </Button>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    onClick={nextMonth}
                                    className="h-8 w-8 rounded-lg border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white"
                                    title="下個月"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>

                        {/* 星期抬頭 (週日 ~ 週六) */}
                        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
                            {['日', '一', '二', '三', '四', '五', '六'].map((dayName, idx) => (
                                <div 
                                    key={dayName} 
                                    className={cn(
                                        "py-1.5 text-xs font-semibold tracking-wider",
                                        idx === 0 || idx === 6 ? "text-amber-300/90" : "text-slate-400"
                                    )}
                                >
                                    週{dayName}
                                </div>
                            ))}
                        </div>

                        {/* 日期格子 (Days Grid) */}
                        <div className="grid grid-cols-7 gap-1 sm:gap-2">
                            {daysMatrix.map((day) => {
                                const isCurMonth = isSameMonth(day, currentMonth);
                                const isCurrentDay = isToday(day);
                                const isSelected = isSameDay(day, selectedDate);
                                const dayEvents = getEventsForDay(day);

                                return (
                                    <div
                                        key={day.toISOString()}
                                        onClick={() => setSelectedDate(day)}
                                        className={cn(
                                            "min-h-[75px] sm:min-h-[104px] p-1.5 sm:p-2 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col justify-between group relative select-none",
                                            isCurMonth
                                                ? (dayEvents.length > 0 ? "bg-amber-400/[0.07]" : "bg-white/[0.03]")
                                                : "bg-transparent opacity-30",
                                            isSelected 
                                                ? "border-amber-300/80 bg-amber-400/[0.15] shadow-[0_0_16px_rgba(253,230,138,0.16)]" 
                                                : dayEvents.length > 0 && isCurMonth
                                                ? "border-amber-300/35 hover:border-amber-300/65 hover:bg-amber-400/[0.12]"
                                                : "border-white/[0.08] hover:border-white/[0.2] hover:bg-white/[0.06]",
                                            isCurrentDay && !isSelected && "ring-1 ring-amber-300/50 border-amber-300/50"
                                        )}
                                    >
                                        {/* 日期數字與當日徽章 */}
                                        <div className="flex items-center justify-between w-full">
                                            <span className={cn(
                                                "text-xs sm:text-sm font-mono font-bold px-1.5 py-0.5 rounded-md tabular-nums",
                                                isCurrentDay 
                                                    ? "bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] font-black shadow-sm" 
                                                    : (isSelected ? "text-[#FDE68A]" : (dayEvents.length > 0 ? "text-white" : "text-slate-300 group-hover:text-white"))
                                            )}>
                                                {format(day, 'd')}
                                            </span>

                                            {dayEvents.length > 0 && (
                                                <span className="text-[10px] font-mono font-black tabular-nums text-[#FDE68A] bg-amber-400/20 border border-amber-300/35 px-1.5 rounded-full">
                                                    {dayEvents.length}
                                                </span>
                                            )}
                                        </div>

                                        {/* 當日卡展簡籤清單 */}
                                        <div className="space-y-1 w-full my-1 overflow-hidden">
                                            {dayEvents.slice(0, 2).map((ev) => {
                                                const reg = REGION_CONFIGS[ev.region] || REGION_CONFIGS.taiwan;
                                                return (
                                                    <div
                                                        key={ev.id}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveModalEvent(ev);
                                                        }}
                                                        className={cn(
                                                            "px-1.5 py-0.5 rounded-md text-[10px] font-bold truncate border flex items-center gap-1 transition-colors",
                                                            ev.region === 'taiwan'
                                                                ? "bg-emerald-400/15 border-emerald-400/35 text-emerald-100 hover:bg-emerald-400/25"
                                                                : ev.region === 'usa'
                                                                ? "bg-amber-400/15 border-amber-300/35 text-amber-100 hover:bg-amber-400/25"
                                                                : "bg-cyan-400/15 border-cyan-400/35 text-cyan-100 hover:bg-cyan-400/25"
                                                        )}
                                                        title={`${reg.label} · ${ev.title} (${ev.location})`}
                                                    >
                                                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", reg.dotClass)} />
                                                        <span className="truncate">{ev.title}</span>
                                                    </div>
                                                );
                                            })}
                                            {dayEvents.length > 2 && (
                                                <span className="text-[9px] text-slate-400 font-mono block text-center">
                                                    +{dayEvents.length - 2} 更多
                                                </span>
                                            )}
                                        </div>

                                        <div className="h-0.5 w-full rounded-full overflow-hidden bg-white/[0.04]">
                                            {dayEvents.length > 0 && (
                                                <div 
                                                    className="h-full rounded-full bg-amber-400/70"
                                                    style={{ width: `${Math.min(100, dayEvents.length * 40)}%` }}
                                                />
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* 下方聯動：選中日期的卡展詳情面板（整合於月曆底部） */}
                    <div className="border-t border-white/[0.08] bg-black/25 p-4 sm:p-6 space-y-4">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-white font-headline flex items-center gap-2">
                                    <span>{format(selectedDate, 'yyyy 年 MM 月 dd 日')}</span>
                                    <span className="text-xs px-2 py-0.5 rounded bg-white/[0.06] text-slate-300 font-sans font-medium">
                                        {['週日', '週一', '週二', '週三', '週四', '週五', '週六'][selectedDate.getDay()]}
                                    </span>
                                </h3>
                                <span className="text-xs text-slate-400">
                                    當日排定 {selectedDayEvents.length} 場實體卡展活動
                                </span>
                            </div>
                        </div>

                        {selectedDayEvents.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 pt-1">
                                {selectedDayEvents.map(ev => {
                                    const reg = REGION_CONFIGS[ev.region] || REGION_CONFIGS.taiwan;
                                    return (
                                        <div
                                            key={ev.id}
                                            onClick={() => setActiveModalEvent(ev)}
                                            className="group relative cursor-pointer overflow-hidden rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-white/[0.2] p-4 transition-colors flex flex-col justify-between gap-3"
                                        >
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between gap-1.5">
                                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200">
                                                        <span className={cn("w-1.5 h-1.5 rounded-full", reg.dotClass)} />
                                                        {reg.label}
                                                    </span>
                                                    <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                                                        <Clock className="w-3 h-3 text-slate-400" />
                                                        {ev.timeStr}
                                                    </span>
                                                </div>

                                                <h4 className="text-sm font-bold text-white group-hover:text-amber-200 transition-colors line-clamp-2">
                                                    {ev.title}
                                                </h4>

                                                <p className="text-xs text-slate-400 flex items-center gap-1.5 truncate">
                                                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                    <span className="truncate">{ev.location}</span>
                                                </p>
                                            </div>

                                            <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-end text-xs">
                                                <span className="text-amber-300 font-medium flex items-center gap-1 group-hover:translate-x-0.5 transition-transform text-xs">
                                                    <span>展訊詳情</span>
                                                    <ArrowRight className="w-3.5 h-3.5" />
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="p-8 rounded-xl bg-white/[0.02] border border-white/[0.06] text-center space-y-1.5">
                                <p className="text-sm text-slate-300 font-medium">當日無排定卡展行程</p>
                                <p className="text-xs text-slate-500">可點選上方切換至其他日期，或切換地區篩選瀏覽全月份展覽。</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* 2B. 檢視模式 2: 時間軸清單 (Agenda Timeline View) */}
            {viewMode === 'agenda' && (
                <div className="relative z-10 p-3.5 sm:p-6 space-y-3">
                    {filteredEvents.length > 0 ? (
                        <div className="space-y-3">
                            {filteredEvents.map((ev) => {
                                const reg = REGION_CONFIGS[ev.region] || REGION_CONFIGS.taiwan;
                                const countdown = getCountdownStatus(ev.startDate, ev.endDate);

                                return (
                                    <div
                                        key={ev.id}
                                        onClick={() => setActiveModalEvent(ev)}
                                        className="group relative cursor-pointer overflow-hidden rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-amber-300/40 hover:bg-white/[0.05] p-4 sm:p-5 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                                    >
                                        <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
                                            {/* 海報縮圖 */}
                                            {ev.imageUrl && (
                                                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-slate-900 border border-white/[0.08] shrink-0 relative hidden sm:block">
                                                    <SafeImage
                                                        src={ev.imageUrl}
                                                        alt={ev.title}
                                                        fill
                                                        className="object-cover group-hover:scale-105 transition-transform"
                                                    />
                                                </div>
                                            )}

                                            <div className="space-y-1.5 min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200">
                                                        <span className={cn("w-1.5 h-1.5 rounded-full", reg.dotClass)} />
                                                        {reg.label}
                                                    </span>
                                                    <span className={cn("text-[10px] font-medium px-2 py-0.5 rounded border font-mono", countdown.badgeClass)}>
                                                        {countdown.text}
                                                    </span>
                                                </div>

                                                <h3 className="text-sm sm:text-base font-bold text-white group-hover:text-amber-200 transition-colors line-clamp-1">
                                                    {ev.title}
                                                </h3>

                                                <div className="flex items-center gap-4 text-xs text-slate-400 flex-wrap">
                                                    <span className="flex items-center gap-1.5 font-mono text-slate-300">
                                                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
                                                        {ev.timeStr}
                                                    </span>
                                                    <span className="flex items-center gap-1.5 truncate">
                                                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                        <span className="truncate">{ev.location}</span>
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 w-full md:w-auto justify-end border-t md:border-t-0 pt-2.5 md:pt-0 border-white/[0.06] flex-wrap">
                                            <a
                                                href={buildGoogleCalendarUrl(ev)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={(e) => e.stopPropagation()}
                                                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#FDE68A] bg-amber-400/[0.08] border border-amber-300/30 hover:bg-amber-400/[0.16] hover:border-amber-300/55 flex items-center gap-1.5 transition-colors"
                                                title="加入 Google 日曆提醒"
                                            >
                                                <CalendarPlus className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                <span>加入日曆</span>
                                            </a>
                                            {ev.location && (
                                                <a
                                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location)}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] border border-white/[0.08] hover:border-white/[0.2] flex items-center gap-1.5 transition-colors"
                                                >
                                                    <Navigation className="w-3.5 h-3.5 text-slate-300" />
                                                    <span>導航</span>
                                                </a>
                                            )}
                                            <Button
                                                size="sm"
                                                className="bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/[0.12] font-medium rounded-lg text-xs h-8 px-3.5"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setActiveModalEvent(ev);
                                                }}
                                            >
                                                <span>展訊詳情</span>
                                                <ArrowRight className="w-3.5 h-3.5 ml-1" />
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="p-12 rounded-xl bg-black/25 border border-white/[0.06] text-center space-y-2">
                            <h3 className="text-base font-bold text-slate-300">查無符合條件的卡展行程</h3>
                            <p className="text-xs text-slate-500">可嘗試切換至「全部區域」或清除關鍵字搜尋以檢視更多卡展。</p>
                        </div>
                    )}
                </div>
            )}
            </div>

            {/* ========================================================================= */}
            {/* 🌟 卡展展訊詳情彈窗 (Exhibition Detail Modal)                              */}
            {/* ========================================================================= */}
            <Dialog open={activeModalEvent !== null} onOpenChange={(open) => { if (!open) setActiveModalEvent(null); }}>
                <DialogContent className="max-w-2xl w-[95vw] sm:w-[90vw] max-h-[90vh] bg-slate-950 text-white border-slate-800 p-0 rounded-3xl overflow-hidden shadow-2xl flex flex-col z-[100]">
                    {activeModalEvent && (() => {
                        const reg = REGION_CONFIGS[activeModalEvent.region] || REGION_CONFIGS.taiwan;
                        const countdown = getCountdownStatus(activeModalEvent.startDate, activeModalEvent.endDate);

                        return (
                            <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-800">
                                {/* 頂部彩色橫條 */}
                                <div className={cn("h-2 w-full bg-gradient-to-r", reg.gradientClass)} />

                                {/* 主視覺海報區 */}
                                {activeModalEvent.imageUrl && (
                                    <div className="relative w-full h-48 sm:h-64 bg-slate-900 border-b border-slate-800">
                                        <SafeImage
                                            src={activeModalEvent.imageUrl}
                                            alt={activeModalEvent.title}
                                            fill
                                            className="object-cover"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                                        <div className="absolute top-4 left-4 flex items-center gap-2">
                                            <Badge className={cn("text-slate-950 font-black text-xs px-2.5 py-1 border-0 shadow-lg bg-gradient-to-r", reg.gradientClass)}>
                                                {reg.flag} {reg.label}
                                            </Badge>
                                            <span className={cn("text-xs font-black px-2.5 py-1 rounded-full border shadow-lg", countdown.badgeClass)}>
                                                {countdown.text}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                <div className="p-5 sm:p-7 space-y-5">
                                    {!activeModalEvent.imageUrl && (
                                        <div className="flex items-center gap-2">
                                            <Badge className={cn("text-slate-950 font-black text-xs px-2.5 py-1 border-0 shadow-lg bg-gradient-to-r", reg.gradientClass)}>
                                                {reg.flag} {reg.label}
                                            </Badge>
                                            <span className={cn("text-xs font-black px-2.5 py-1 rounded-full border shadow-lg", countdown.badgeClass)}>
                                                {countdown.text}
                                            </span>
                                        </div>
                                    )}

                                    <div>
                                        <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug">
                                            {activeModalEvent.title}
                                        </h2>
                                    </div>

                                    {/* 核心資訊方塊 */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs">
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                                                <CalendarIcon className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <span className="text-slate-400 block text-[11px]">活動展期</span>
                                                <span className="font-mono text-cyan-200 font-bold text-sm">{activeModalEvent.timeStr}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2.5">
                                            <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                                                <MapPin className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <span className="text-slate-400 block text-[11px]">展會地點</span>
                                                <span className="text-white font-medium block truncate" title={activeModalEvent.location}>
                                                    {activeModalEvent.location}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* 展覽簡介 */}
                                    {activeModalEvent.description && (
                                        <div className="space-y-2">
                                            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                                <Info className="w-3.5 h-3.5 text-cyan-400" />
                                                <span>展覽特色與亮點說明</span>
                                            </h4>
                                            <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800/80 text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                                                {activeModalEvent.description}
                                            </div>
                                        </div>
                                    )}

                                    {/* 動作按鈕群 */}
                                    <div className="flex items-center gap-2.5 pt-3 border-t border-white/[0.08] flex-wrap">
                                        <Button
                                            asChild
                                            className="flex-1 min-w-[140px] bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black rounded-xl h-11 text-xs sm:text-sm shadow-lg shadow-amber-500/15"
                                        >
                                            <a
                                                href={buildGoogleCalendarUrl(activeModalEvent)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <CalendarPlus className="w-4 h-4 mr-1.5" />
                                                <span>加入 Google 日曆</span>
                                            </a>
                                        </Button>

                                        {activeModalEvent.location && (
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="flex-1 min-w-[130px] border-amber-300/35 bg-white/[0.04] hover:bg-amber-400/10 text-amber-200 hover:text-[#FDE68A] font-bold rounded-xl h-11 text-xs sm:text-sm"
                                            >
                                                <a 
                                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeModalEvent.location)}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <Navigation className="w-4 h-4 mr-1.5" />
                                                    <span>Google 地圖導航</span>
                                                    <ExternalLink className="w-3.5 h-3.5 ml-1 opacity-75" />
                                                </a>
                                            </Button>
                                        )}

                                        {activeModalEvent.officialUrl && (
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 font-bold rounded-xl h-11 text-xs sm:text-sm px-4"
                                            >
                                                <a
                                                    href={activeModalEvent.officialUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <ExternalLink className="w-4 h-4 mr-1.5" />
                                                    <span>官方展訊網站</span>
                                                </a>
                                            </Button>
                                        )}

                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => handleShareExhibition(activeModalEvent)}
                                            className="border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 font-bold rounded-xl h-11 text-xs sm:text-sm px-3.5 shrink-0"
                                            title="複製展訊分享給卡友"
                                        >
                                            <Share2 className="w-4 h-4 mr-1" />
                                            <span>分享</span>
                                        </Button>

                                        <DialogClose asChild>
                                            <Button
                                                variant="outline"
                                                className="border-slate-800 bg-slate-950 hover:bg-slate-900 text-slate-400 hover:text-white font-bold rounded-xl h-11 text-xs sm:text-sm px-4 shrink-0"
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

        </div>
    );
}
