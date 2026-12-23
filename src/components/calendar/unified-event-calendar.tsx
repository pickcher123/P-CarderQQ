'use client';

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { 
    format, 
    isSameDay, 
    addDays,
    differenceInCalendarDays
} from 'date-fns';
import { 
    Calendar as CalendarIcon, 
    ChevronRight,
    MapPin, 
    ExternalLink, 
    Navigation, 
    Search, 
    Share2,
    CalendarPlus,
    ArrowRight,
    Info,
    X,
    Download,
    Clock,
    Copy,
} from 'lucide-react';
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
    Exhibition, 
    ExhibitionGlobalRegion, 
    detectGlobalRegion, 
    extractCity,
    detectTaiwanSubArea,
    type TaiwanSubArea,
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

    // 下載 Apple Calendar / Outlook 相容的 .ics 行事曆檔
    const downloadIcsFile = useCallback((ev: UnifiedCalendarExhibitionEvent) => {
        const startStr = format(ev.startDate, 'yyyyMMdd');
        const endStr = format(addDays(ev.endDate, 1), 'yyyyMMdd');
        const stamp = format(new Date(), "yyyyMMdd'T'HHmmss'Z'");
        const escapeIcs = (s: string) =>
            s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
        const descParts = [
            ev.openHours ? `開放時間：${ev.openHours}` : '',
            ev.description?.trim(),
            ev.officialUrl ? `官方網站：${ev.officialUrl}` : '',
            '來源：P+Carder 玩卡人 卡展行事曆',
        ].filter(Boolean);
        const icsLines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//P+Carder//Card Exhibitions//ZH',
            'BEGIN:VEVENT',
            `UID:${ev.id}@pcarder`,
            `DTSTAMP:${stamp}`,
            `DTSTART;VALUE=DATE:${startStr}`,
            `DTEND;VALUE=DATE:${endStr}`,
            `SUMMARY:${escapeIcs(ev.title)}`,
            `LOCATION:${escapeIcs(ev.location || '')}`,
            `DESCRIPTION:${escapeIcs(descParts.join('\n\n'))}`,
            'END:VEVENT',
            'END:VCALENDAR',
        ].join('\r\n');

        const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${ev.title.slice(0, 32).replace(/[\\/:*?"<>|]/g, '_')}.ics`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast({ title: '已下載行事曆檔案 (.ics)', description: '點擊檔案即可加入 Apple 日曆或 Outlook。' });
    }, [toast]);

    const handleCopyAddress = useCallback((location: string) => {
        if (!location || !navigator.clipboard?.writeText) return;
        navigator.clipboard.writeText(location).then(() => {
            toast({ title: '已複製場館地址', description: location });
        }).catch(() => {});
    }, [toast]);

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

    const handleShareExhibition = async (ev: UnifiedCalendarExhibitionEvent) => {
        const shareUrl = typeof window !== 'undefined'
            ? `${window.location.origin}${window.location.pathname}?event=${encodeURIComponent(ev.rawExhibition.id || ev.id)}`
            : '';
        const mapUrl = ev.location
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location)}`
            : '';
        const text = [
            `【卡展情報】${ev.title}`,
            `展期：${format(ev.startDate, 'yyyy/')}${ev.timeStr}${ev.openHours ? ` (${ev.openHours})` : ''}`,
            ev.location ? `地點：${ev.location}` : '',
            mapUrl ? `地圖：${mapUrl}` : '',
            shareUrl ? `詳細展訊：${shareUrl}` : '',
        ].filter(Boolean).join('\n');

        // 手機優先喚起系統原生分享面板（可直接轉傳 LINE / IG）
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: ev.title, text, url: shareUrl || undefined });
                return;
            } catch {
                // 使用者取消或不支援時退回剪貼簿複製
            }
        }

        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(() => {
                toast({
                    title: '已複製卡展約展情報！',
                    description: '可直接貼到 LINE 群組或社群約卡友一起跑展。',
                });
            }).catch(() => {
                toast({ variant: 'destructive', title: '複製失敗', description: '請手動選取展覽資訊分享。' });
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
                    <div className="relative z-10 bg-black/25 p-2.5 sm:p-5">
                            {isInitialLoading ? (
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-4">
                                    {[0, 1].map((idx) => (
                                        <div
                                            key={idx}
                                            className="rounded-xl bg-[#0e1526]/80 border border-white/[0.08] p-3 sm:p-5 min-h-[140px] sm:min-h-[220px] flex flex-col justify-between animate-pulse"
                                        >
                                            <div className="space-y-2.5">
                                                <div className="flex items-center justify-between">
                                                    <div className="h-5 w-24 rounded-full bg-white/[0.07]" />
                                                    <div className="h-5 w-14 rounded-full bg-white/[0.06]" />
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl bg-white/[0.06] shrink-0" />
                                                    <div className="space-y-2 flex-1">
                                                        <div className="h-4 w-3/4 rounded bg-white/[0.08]" />
                                                        <div className="h-3.5 w-1/2 rounded bg-white/[0.05]" />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                            <div className="grid grid-cols-1 gap-2.5 sm:gap-4">
                    
                    {/* 卡片 1: 台灣焦點卡展（左側橫向宣傳圖 × 右側展訊資訊） */}
                    {spotlightTaiwanExhibition && (() => {
                        const countdown = getCountdownStatus(spotlightTaiwanExhibition.startDate, spotlightTaiwanExhibition.endDate);
                        const hasCustomBanner = Boolean(spotlightTaiwanExhibition.imageUrl && spotlightTaiwanExhibition.imageUrl.trim());
                        const cityLabel = extractCity(spotlightTaiwanExhibition.location);

                        return (
                            <div 
                                onClick={() => setActiveModalEvent(spotlightTaiwanExhibition)}
                                className="w-full group relative cursor-pointer overflow-hidden rounded-xl bg-gradient-to-br from-[#131e33]/95 via-[#0e1526]/95 to-[#0a0f1c]/95 border border-emerald-400/25 border-t-2 border-t-emerald-400/75 hover:border-emerald-300/55 hover:-translate-y-0.5 p-3 sm:p-4 md:p-5 transition-[border-color,transform] duration-200 select-none shadow-[inset_0_1px_0_rgba(52,211,153,0.12),0_10px_28px_rgba(0,0,0,0.45)]"
                            >
                                <div className="absolute -top-12 -right-10 w-44 h-44 bg-emerald-400/12 rounded-full blur-3xl pointer-events-none" />

                                <div className="relative z-10 flex flex-col md:grid md:grid-cols-12 md:items-stretch gap-3.5 sm:gap-5">
                                    {/* 左側：卡展橫向宣傳圖區（有官方圖顯示官方圖；未設定時自動抓取對應城市風景照） */}
                                    <div className="md:col-span-5 relative aspect-[16/9] md:aspect-auto md:min-h-[210px] w-full rounded-xl overflow-hidden border border-white/[0.1] bg-[#070b14] shrink-0">
                                        {hasCustomBanner ? (
                                            <>
                                                <SafeImage
                                                    src={spotlightTaiwanExhibition.imageUrl}
                                                    alt={spotlightTaiwanExhibition.title}
                                                    fill
                                                    sizes="(max-width: 768px) 100vw, 42vw"
                                                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                                                    priority
                                                />
                                                <div className="absolute inset-0 bg-gradient-to-t from-[#070b14]/75 via-transparent to-black/25 pointer-events-none" />
                                            </>
                                        ) : (
                                            <>
                                                <img
                                                    src={buildCityPhotoUrl(spotlightTaiwanExhibition)}
                                                    alt={`${cityLabel} 卡展城市印象`}
                                                    loading="eager"
                                                    onError={(e) => {
                                                        e.currentTarget.style.display = 'none';
                                                    }}
                                                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                                />
                                                <div className="absolute inset-0 bg-gradient-to-t from-[#070b14]/88 via-[#070b14]/25 to-black/25 pointer-events-none" />
                                                <div className="absolute inset-x-3 bottom-3 z-10 flex items-end justify-between gap-2 pointer-events-none">
                                                    <div className="space-y-0.5 min-w-0">
                                                        <span className="inline-block text-[9.5px] font-black tracking-[0.2em] text-[#FDE68A]/95 uppercase drop-shadow">
                                                            {cityLabel} · CARD SHOW
                                                        </span>
                                                        <div className="text-xs sm:text-sm font-black text-white truncate drop-shadow">
                                                            {spotlightTaiwanExhibition.timeStr}
                                                        </div>
                                                    </div>
                                                </div>
                                            </>
                                        )}

                                        {/* 左上焦點徽章 */}
                                        <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0a0f1c]/85 backdrop-blur-md border border-emerald-400/45 text-[10.5px] font-bold text-emerald-200 shadow">
                                                <span>🇹🇼</span>
                                                <span>台灣焦點</span>
                                            </span>
                                            {hasCustomBanner && (
                                                <span className="px-2 py-0.5 rounded-full bg-[#0a0f1c]/80 backdrop-blur-md border border-white/15 text-[10.5px] font-bold text-slate-200">
                                                    {cityLabel}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* 右側：完整卡展資訊與快捷入口 */}
                                    <div className="md:col-span-7 flex flex-col justify-between gap-3 min-w-0">
                                        <div className="space-y-2.5 sm:space-y-3">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-xs font-bold text-emerald-200">
                                                        {cityLabel} 焦點展訊
                                                    </span>
                                                    <span className="text-slate-600">·</span>
                                                    <span className="text-xs font-mono font-bold text-slate-300 tabular-nums">
                                                        {format(spotlightTaiwanExhibition.startDate, 'yyyy')} 年
                                                    </span>
                                                </div>

                                                <span className={cn("text-[10.5px] sm:text-xs font-bold px-2.5 py-0.5 rounded-full border shrink-0 font-code tabular-nums", countdown.badgeClass)}>
                                                    {countdown.text}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-3">
                                                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-white/[0.05] border border-emerald-400/35 overflow-hidden flex flex-col items-center justify-center shrink-0">
                                                    <span className="w-full text-center text-[9px] sm:text-[10px] font-black bg-emerald-400/25 text-emerald-200 py-0.5 leading-none">
                                                        {format(spotlightTaiwanExhibition.startDate, 'M月')}
                                                    </span>
                                                    <span className="text-base sm:text-xl font-black font-mono text-white tabular-nums leading-tight mt-0.5">
                                                        {format(spotlightTaiwanExhibition.startDate, 'dd')}
                                                    </span>
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    {(() => {
                                                        const { main, sub } = splitExhibitionTitle(spotlightTaiwanExhibition.title);
                                                        return (
                                                            <>
                                                                <h3 className="text-base sm:text-xl font-black font-headline text-white group-hover:text-emerald-200 transition-colors line-clamp-2 leading-snug">
                                                                    {main}
                                                                </h3>
                                                                {sub && (
                                                                    <p className="text-xs sm:text-sm font-bold text-emerald-200/85 line-clamp-1 mt-0.5 leading-snug">
                                                                        {sub}
                                                                    </p>
                                                                )}
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5 text-xs text-slate-300">
                                                <div className="flex items-center justify-between gap-3">
                                                    <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                        <CalendarIcon className="w-3.5 h-3.5 text-emerald-400/80" />
                                                        展期時間
                                                    </span>
                                                    <span className="font-code text-slate-100 font-semibold tabular-nums">
                                                        {spotlightTaiwanExhibition.timeStr}
                                                        {spotlightTaiwanExhibition.openHours ? ` (${spotlightTaiwanExhibition.openHours})` : ''}
                                                    </span>
                                                </div>

                                                <div className="flex items-center justify-between gap-3">
                                                    <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                                        展覽地點
                                                    </span>
                                                    <span className="text-slate-200 truncate text-right">{spotlightTaiwanExhibition.location}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                                            <span className="text-[11px] sm:text-xs text-slate-500">
                                                點擊查看場館與地圖資訊
                                            </span>
                                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 group-hover:text-emerald-200 group-hover:translate-x-0.5 transition-transform">
                                                <span>查看展訊</span>
                                                <ArrowRight className="w-3.5 h-3.5" />
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}

                    {/* 僅保留台灣焦點卡展 */}
                    {false && spotlightInternationalExhibition && (() => {
                        const countdown = getCountdownStatus(spotlightInternationalExhibition.startDate, spotlightInternationalExhibition.endDate);
                        const isUsa = spotlightInternationalExhibition.region === 'usa';
                        const reg = isUsa ? REGION_CONFIGS.usa : REGION_CONFIGS.asia;

                        return (
                            <div 
                                onClick={() => setActiveModalEvent(spotlightInternationalExhibition)}
                                className={cn(
                                    "min-w-[85%] sm:min-w-[75%] lg:min-w-0 snap-start group relative cursor-pointer overflow-hidden rounded-xl bg-gradient-to-br from-[#161d32]/95 via-[#0e1526]/95 to-[#0a0f1c]/95 border border-t-2 hover:-translate-y-0.5 p-3 sm:p-5 transition-[border-color,transform] duration-200 flex flex-col justify-between gap-2 sm:gap-3.5 select-none shadow-[inset_0_1px_0_rgba(253,230,138,0.1),0_10px_28px_rgba(0,0,0,0.45)]",
                                    isUsa
                                        ? "border-amber-300/25 border-t-amber-300/75 hover:border-amber-300/55"
                                        : "border-cyan-300/25 border-t-cyan-300/75 hover:border-cyan-300/55"
                                )}
                            >
                                <div className={cn(
                                    "absolute -top-12 -right-10 w-44 h-44 rounded-full blur-3xl pointer-events-none",
                                    isUsa ? "bg-amber-400/14" : "bg-cyan-400/12"
                                )} />
                                <div className="relative z-10 space-y-2 sm:space-y-3">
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
                                        <div className="min-w-0 flex-1">
                                            {(() => {
                                                const { main, sub } = splitExhibitionTitle(spotlightInternationalExhibition.title);
                                                return (
                                                    <>
                                                        <h3 className={cn("text-sm sm:text-lg font-black font-headline text-white transition-colors line-clamp-1 sm:line-clamp-2 leading-snug", isUsa ? "group-hover:text-[#FDE68A]" : "group-hover:text-cyan-200")}>
                                                            {main}
                                                        </h3>
                                                        {sub && (
                                                            <p className={cn("text-xs sm:text-sm font-bold line-clamp-1 mt-0.5 leading-snug", isUsa ? "text-amber-200/85" : "text-cyan-200/85")}>
                                                                {sub}
                                                            </p>
                                                        )}
                                                    </>
                                                );
                                            })()}
                                        </div>
                                    </div>

                                    <div className="sm:hidden flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] text-[11px] text-slate-300">
                                        <span className="font-code tabular-nums text-[#FDE68A] font-bold shrink-0">{spotlightInternationalExhibition.timeStr}</span>
                                        <span className="truncate text-slate-400">{spotlightInternationalExhibition.location}</span>
                                    </div>

                                    <div className="hidden sm:block pt-3 border-t border-white/[0.08] space-y-1.5 text-xs text-slate-300">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                <CalendarIcon className={cn("w-3.5 h-3.5", isUsa ? "text-amber-400/80" : "text-cyan-300/80")} />
                                                展期時間
                                            </span>
                                            <span className="font-code text-slate-100 font-semibold tabular-nums">{spotlightInternationalExhibition.timeStr}</span>
                                        </div>

                                        <div className="flex items-center justify-between gap-3">
                                            <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                                                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                                展覽地點
                                            </span>
                                            <span className="text-slate-200 truncate text-right">{spotlightInternationalExhibition.location}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="hidden sm:flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                                    <span className="text-xs text-slate-500">
                                        點擊查看完整展訊與官網
                                    </span>
                                    <span className={cn("inline-flex items-center gap-1 text-xs font-semibold group-hover:translate-x-0.5 transition-transform", isUsa ? "text-[#FDE68A] group-hover:text-amber-200" : "text-cyan-300 group-hover:text-cyan-200")}>
                                        <span>查看展訊</span>
                                        <ArrowRight className="w-3.5 h-3.5" />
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
            {/* 區塊二（一體化）：篩選控制台 × 行程時間軸                                  */}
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

                {/* 2A. 內嵌核心控制列（濃縮兩排：第一排區域×狀態、第二排搜尋×年月下拉） */}
                <div className="relative z-10 bg-black/35 border-b border-amber-300/15 p-3.5 sm:p-5 space-y-3">
                    {/* 第一排：區域切換（左） × 狀態切換（右） */}
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
                        <div className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 sm:flex-wrap">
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
                                            "flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border shrink-0 whitespace-nowrap",
                                            isSelected
                                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200 shadow-[0_4px_14px_rgba(253,230,138,0.28)]"
                                                : "bg-white/[0.04] text-slate-200 hover:text-white border-white/[0.08] hover:border-amber-300/35 hover:bg-white/[0.08]"
                                        )}
                                    >
                                        <span>{cfg.label}</span>
                                        <span className={cn(
                                            "text-[10px] font-mono tabular-nums px-1 py-0 rounded-full",
                                            isSelected ? "bg-[#120d02]/15 text-[#120d02]" : "bg-white/[0.06] text-slate-400"
                                        )}>
                                            {regionCounts[regId]}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* 精簡展期狀態切換：預設「接下來」，歷史紀錄收在「已閉幕」 */}
                        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/[0.08] overflow-x-auto scrollbar-none w-full md:w-auto">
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
                                            "flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer border shrink-0",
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
                    </div>

                    {/* 台灣次級北／中／南／東快篩列 */}
                    {activeRegion === 'taiwan' && (
                        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1">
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
                                            "px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer shrink-0",
                                            isActive
                                                ? "bg-emerald-400/20 border-emerald-300/50 text-emerald-200"
                                                : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200"
                                        )}
                                    >
                                        {sub.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* 第二排：關鍵字搜尋（左） × 年份／月份下拉選單（右） */}
                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 pt-2 border-t border-white/[0.08]">
                        <div className="relative w-full md:flex-1">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                                placeholder="搜尋卡展名稱、國家城市、場館地址..."
                                value={keyword}
                                onChange={(e) => setKeyword(e.target.value)}
                                className="bg-black/35 border-white/[0.08] text-white pl-8 pr-8 h-8 sm:h-9 rounded-xl text-xs placeholder:text-slate-500 placeholder:text-[11px] focus-visible:ring-amber-300/30 focus-visible:border-amber-300/40 w-full"
                            />
                            {keyword && (
                                <button
                                    type="button"
                                    aria-label="清除搜尋關鍵字"
                                    onClick={() => setKeyword('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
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
                                            "h-9 w-full sm:w-[140px] rounded-xl bg-white/[0.03] border text-xs font-bold tabular-nums focus:ring-0 focus:ring-offset-0 transition-colors",
                                            effectiveYear !== 'all'
                                                ? "border-amber-300/50 text-[#FDE68A] bg-amber-400/[0.08]"
                                                : "border-white/[0.1] text-slate-200 hover:border-amber-300/35"
                                        )}
                                    >
                                        <SelectValue placeholder="全部年份" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-[#0a0f1c] border border-white/[0.1] border-t-amber-300/50 text-slate-200 rounded-xl shadow-[0_18px_48px_rgba(0,0,0,0.88)]">
                                        <SelectItem value="all" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">
                                            全部年份
                                        </SelectItem>
                                        {availableYears.map(({ year, count }) => (
                                            <SelectItem
                                                key={year}
                                                value={String(year)}
                                                className="text-xs font-bold tabular-nums focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer"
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
                                            "h-9 w-full sm:w-[140px] rounded-xl bg-white/[0.03] border text-xs font-bold tabular-nums focus:ring-0 focus:ring-offset-0 transition-colors",
                                            effectiveMonth !== 'all'
                                                ? "border-amber-300/50 text-[#FDE68A] bg-amber-400/[0.08]"
                                                : "border-white/[0.1] text-slate-200 hover:border-amber-300/35"
                                        )}
                                    >
                                        <SelectValue placeholder="全部月份" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-[#0a0f1c] border border-white/[0.1] border-t-amber-300/50 text-slate-200 rounded-xl shadow-[0_18px_48px_rgba(0,0,0,0.88)] max-h-64">
                                        <SelectItem value="all" className="text-xs font-bold focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer">
                                            全部月份
                                        </SelectItem>
                                        {availableMonths.map(({ month, count }) => (
                                            <SelectItem
                                                key={month}
                                                value={String(month)}
                                                className="text-xs font-bold tabular-nums focus:bg-amber-400/15 focus:text-[#FDE68A] cursor-pointer"
                                            >
                                                {month} 月（{count} 場）
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
                    </div>
                </div>

            {/* 2B. 行程時間軸清單 (依年份與月份自動分組) */}
            <div className="relative z-10 p-3 sm:p-6 space-y-6">
                {groupedEvents.length > 0 ? (
                    groupedEvents.map((group) => (
                        <section key={group.key} className="space-y-2.5 sm:space-y-3">
                            {/* 年份 × 月份分組標頭 */}
                            <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/[0.08]">
                                <div className="flex items-center gap-2.5">
                                    <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
                                    <h3 className="text-sm sm:text-base font-black text-white tracking-wide tabular-nums flex items-center gap-2">
                                        <span>{group.year} 年 {group.month} 月</span>
                                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/30 text-[#FDE68A] tabular-nums">
                                            {group.events.length} 場
                                        </span>
                                    </h3>
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                {group.events.map((ev) => {
                                    const reg = REGION_CONFIGS[ev.region] || REGION_CONFIGS.taiwan;
                                    const countdown = getCountdownStatus(ev.startDate, ev.endDate);
                                    const dateMeta = getExhibitionDateMeta(ev.startDate, ev.endDate);

                                    return (
                                        <div
                                            key={ev.id}
                                            onClick={() => setActiveModalEvent(ev)}
                                            className="group relative cursor-pointer overflow-hidden rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-amber-300/45 hover:bg-white/[0.05] p-3.5 sm:p-4 transition-colors flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4"
                                        >
                                            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                                                {/* 左側迷你日期方塊（一目了然星期幾與展期天數） */}
                                                <div className="w-14 sm:w-16 rounded-xl bg-black/45 border border-amber-300/25 group-hover:border-amber-300/50 overflow-hidden flex flex-col items-center justify-center shrink-0 transition-colors">
                                                    <span className="w-full text-center text-[10px] font-bold bg-amber-400/15 text-[#FDE68A] py-0.5 leading-none tracking-tight">
                                                        {dateMeta.weekdayText}
                                                    </span>
                                                    <span className="text-lg sm:text-xl font-black font-mono text-white tabular-nums leading-tight py-1">
                                                        {format(ev.startDate, 'dd')}
                                                    </span>
                                                    {dateMeta.durationDays > 1 && (
                                                        <span className="w-full text-center text-[9.5px] font-mono font-semibold text-slate-400 bg-white/[0.03] border-t border-white/[0.06] py-0.5 leading-none tabular-nums">
                                                            {dateMeta.durationDays} 天
                                                        </span>
                                                    )}
                                                </div>

                                                {/* 桌機橫向縮圖（有官方圖顯示官方圖；無圖自動抓對應城市照） */}
                                                <div className="w-24 h-14 rounded-lg overflow-hidden bg-black/50 border border-white/[0.1] shrink-0 relative hidden sm:block">
                                                    {ev.imageUrl ? (
                                                        <SafeImage
                                                            src={ev.imageUrl}
                                                            alt={ev.title}
                                                            fill
                                                            className="object-cover group-hover:scale-105 transition-transform"
                                                        />
                                                    ) : (
                                                        <img
                                                            src={buildCityPhotoUrl(ev)}
                                                            alt={`${extractCity(ev.location)} 城市風光`}
                                                            loading="lazy"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                            }}
                                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                                        />
                                                    )}
                                                </div>

                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200">
                                                            <span className={cn("w-1.5 h-1.5 rounded-full", reg.dotClass)} />
                                                            {reg.label}
                                                        </span>
                                                        <span className={cn("text-[10px] font-medium px-2 py-0.5 rounded-full border font-mono tabular-nums", countdown.badgeClass)}>
                                                            {countdown.text}
                                                        </span>
                                                        {dateMeta.durationDays > 1 && (
                                                            <span className="text-[11px] font-mono text-slate-400 tabular-nums hidden sm:inline">
                                                                {ev.timeStr}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {(() => {
                                                        const { main, sub } = splitExhibitionTitle(ev.title);
                                                        return (
                                                            <div>
                                                                <h4 className="text-sm sm:text-base font-bold text-white group-hover:text-[#FDE68A] transition-colors line-clamp-1 leading-snug">
                                                                    {main}
                                                                </h4>
                                                                {sub && (
                                                                    <p className="text-xs font-semibold text-amber-200/80 line-clamp-1 mt-0.5 leading-snug">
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

                                            {/* 右側精簡快捷操作（手機版精簡為緊湊按鈕，完整功能放詳情彈窗） */}
                                            <div className="flex items-center justify-end gap-1.5 sm:gap-2 border-t sm:border-t-0 pt-2 sm:pt-0 border-white/[0.06] shrink-0">
                                                <a
                                                    href={buildGoogleCalendarUrl(ev)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-[#FDE68A] bg-amber-400/[0.08] border border-amber-300/30 hover:bg-amber-400/[0.16] hover:border-amber-300/55 flex items-center gap-1 transition-colors"
                                                    title="加入 Google 日曆提醒"
                                                >
                                                    <CalendarPlus className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                    <span>日曆</span>
                                                </a>
                                                {ev.location && (
                                                    <a
                                                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location)}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] border border-white/[0.08] hover:border-white/[0.2] flex items-center gap-1 transition-colors"
                                                        title="開啟 Google 地圖導航"
                                                    >
                                                        <Navigation className="w-3.5 h-3.5 text-slate-300" />
                                                        <span className="hidden sm:inline">導航</span>
                                                    </a>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleShareExhibition(ev);
                                                    }}
                                                    className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-medium text-slate-300 hover:text-[#FDE68A] bg-white/[0.04] border border-white/[0.08] hover:border-amber-300/35 flex items-center gap-1 transition-colors cursor-pointer"
                                                    title="分享卡展情報"
                                                >
                                                    <Share2 className="w-3.5 h-3.5" />
                                                    <span className="hidden sm:inline">分享</span>
                                                </button>
                                                <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-[#FDE68A] group-hover:translate-x-0.5 transition-all hidden sm:block ml-0.5" />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ))
                ) : (
                    <div className="p-10 rounded-xl bg-black/25 border border-white/[0.06] text-center space-y-3">
                        <h3 className="text-base font-bold text-slate-300">查無符合條件的卡展行程</h3>
                        <p className="text-xs text-slate-500">可嘗試切換至「全部區域」或清除關鍵字搜尋以檢視更多卡展。</p>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                                setActiveRegion('all');
                                setTaiwanSubArea('all');
                                setStatusFilter('upcoming');
                                setSelectedYear('all');
                                setSelectedMonth('all');
                                setKeyword('');
                            }}
                            className="rounded-xl border-amber-300/40 bg-amber-400/10 text-[#FDE68A] hover:bg-amber-400/20 text-xs font-bold"
                        >
                            重設全部篩選
                        </Button>
                    </div>
                )}

                {!isInitialLoading && filteredEvents.length > INITIAL_VISIBLE_EVENTS && (
                    <div className="pt-2 flex justify-center">
                        <button
                            type="button"
                            onClick={() => setShowAllEvents((prev) => !prev)}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-amber-400/[0.12] border border-amber-300/35 hover:border-amber-300/60 text-xs font-bold text-[#FDE68A] transition-all cursor-pointer tabular-nums"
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

                                {/* 主視覺海報區（無官方圖時自動抓取對應城市風景照） */}
                                <div className="relative w-full h-44 sm:h-60 bg-black/60 border-b border-white/[0.08] overflow-hidden">
                                    {activeModalEvent.imageUrl ? (
                                        <SafeImage
                                            src={activeModalEvent.imageUrl}
                                            alt={activeModalEvent.title}
                                            fill
                                            className="object-cover"
                                        />
                                    ) : (
                                        <img
                                            src={buildCityPhotoUrl(activeModalEvent)}
                                            alt={`${extractCity(activeModalEvent.location)} 城市風光`}
                                            onError={(e) => {
                                                e.currentTarget.style.display = 'none';
                                            }}
                                            className="w-full h-full object-cover"
                                        />
                                    )}
                                    <div className="absolute inset-0 bg-gradient-to-t from-[#0a0f1c] via-[#0a0f1c]/45 to-transparent" />
                                    <div className="absolute top-3.5 left-4 flex items-center gap-2">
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

                                    {/* 核心資訊方塊 */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs">
                                        <div className="flex items-center gap-3">
                                            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-amber-300/30 flex items-center justify-center text-[#FDE68A] shrink-0">
                                                <CalendarIcon className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <span className="text-slate-400 block text-[11px]">活動展期（{dateMeta.weekdayText} · {dateMeta.durationDays} 天）</span>
                                                <span className="font-mono text-[#FDE68A] font-bold text-sm tabular-nums">
                                                    {format(activeModalEvent.startDate, 'yyyy/')}{activeModalEvent.timeStr}
                                                </span>
                                                {activeModalEvent.openHours && (
                                                    <span className="text-[11px] text-slate-300 flex items-center gap-1 mt-0.5 font-mono">
                                                        <Clock className="w-3 h-3 text-amber-300/80" />
                                                        {activeModalEvent.openHours}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => handleCopyAddress(activeModalEvent.location)}
                                            className="flex items-center gap-3 text-left rounded-lg hover:bg-white/[0.04] p-1 -m-1 transition-colors cursor-pointer group/addr"
                                            title="點擊一鍵複製地址"
                                        >
                                            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.1] flex items-center justify-center text-amber-200 shrink-0">
                                                <MapPin className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <span className="text-slate-400 flex items-center gap-1 text-[11px]">
                                                    展會地點
                                                    <Copy className="w-3 h-3 opacity-50 group-hover/addr:opacity-100 text-amber-300" />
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
                                            <div className="p-4 rounded-xl bg-black/40 border border-white/[0.08] text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                                                {activeModalEvent.description}
                                            </div>
                                        </div>
                                    )}

                                    {/* 動作按鈕群 */}
                                    <div className="flex items-center gap-2 pt-3 border-t border-white/[0.08] flex-wrap">
                                        <Button
                                            asChild
                                            className="flex-1 min-w-[140px] bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black rounded-xl h-10 text-xs sm:text-sm"
                                        >
                                            <a
                                                href={buildGoogleCalendarUrl(activeModalEvent)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <CalendarPlus className="w-4 h-4 mr-1.5" />
                                                <span>Google 日曆</span>
                                            </a>
                                        </Button>

                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => downloadIcsFile(activeModalEvent)}
                                            className="border-amber-300/35 bg-white/[0.04] hover:bg-amber-400/10 text-amber-200 hover:text-[#FDE68A] font-bold rounded-xl h-10 text-xs sm:text-sm px-3.5"
                                            title="下載 .ics 檔案加入 Apple 日曆或 Outlook"
                                        >
                                            <Download className="w-4 h-4 mr-1.5" />
                                            <span>Apple / .ics</span>
                                        </Button>

                                        {activeModalEvent.location && (
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="flex-1 min-w-[125px] border-amber-300/35 bg-white/[0.04] hover:bg-amber-400/10 text-amber-200 hover:text-[#FDE68A] font-bold rounded-xl h-10 text-xs sm:text-sm"
                                            >
                                                <a 
                                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeModalEvent.location)}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <Navigation className="w-4 h-4 mr-1.5" />
                                                    <span>地圖導航</span>
                                                    <ExternalLink className="w-3.5 h-3.5 ml-1 opacity-75" />
                                                </a>
                                            </Button>
                                        )}

                                        {activeModalEvent.officialUrl && (
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 font-bold rounded-xl h-10 text-xs sm:text-sm px-3.5"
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

                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => handleShareExhibition(activeModalEvent)}
                                            className="border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 font-bold rounded-xl h-10 text-xs sm:text-sm px-3.5 shrink-0"
                                            title="複製展訊分享給卡友"
                                        >
                                            <Share2 className="w-4 h-4 mr-1" />
                                            <span>分享</span>
                                        </Button>

                                        <DialogClose asChild>
                                            <Button
                                                variant="outline"
                                                className="border-white/[0.08] bg-black/40 hover:bg-white/[0.06] text-slate-400 hover:text-white font-bold rounded-xl h-10 text-xs sm:text-sm px-3.5 shrink-0"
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
