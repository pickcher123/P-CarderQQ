'use client';

import { useState, useMemo, memo } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useStorage } from '@/firebase';
import { ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { collection, addDoc, deleteDoc, updateDoc, doc, Timestamp, orderBy, query, writeBatch } from '@/lib/audited-firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { format, isSameMonth, isAfter, isBefore, startOfDay, endOfDay } from 'date-fns';
import { zhTW } from 'date-fns/locale';
import { 
    Trash2, 
    Plus, 
    Sparkles, 
    Loader2, 
    Calendar, 
    MapPin, 
    Clock, 
    CheckCircle2, 
    RefreshCw, 
    ExternalLink,
    Search,
    Filter,
    Layers,
    List,
    LayoutGrid,
    CalendarDays,
    AlertCircle,
    ArrowUpDown,
    Check,
    X,
    CalendarRange,
    Flame,
    Tag,
    Timer,
    Copy,
    Upload,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { adminFetch } from '@/lib/admin-audit';

interface ExtractedExhibition {
    title: string;
    startDate: string;
    endDate?: string;
    time?: string;
    location: string;
    description?: string;
    imageUrl?: string;
    selected?: boolean;
}

type DateFilterType = 'all' | 'ongoing' | 'upcoming' | 'this_month' | 'ended';
type RegionFilterType = 'all' | 'taiwan' | 'asia' | 'usa';
type SortOrderType = 'date_asc' | 'date_desc' | 'created_desc';

function parseExhDate(val: any): Date | null {
    if (!val) return null;
    if (typeof val?.toDate === 'function') return val.toDate();
    if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000);
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
}

function getExhibitionStatus(exh: any): { 
    status: 'ongoing' | 'upcoming' | 'ended'; 
    label: string; 
    color: string;
    daysDiff?: number;
} {
    const now = new Date();
    const today = startOfDay(now);
    
    let startDate: Date;
    if (exh.date?.seconds) {
        startDate = new Date(exh.date.seconds * 1000);
    } else if (exh.date) {
        startDate = new Date(exh.date);
    } else {
        startDate = new Date();
    }
    const start = startOfDay(startDate);

    let endDate: Date;
    if (exh.endDate?.seconds) {
        endDate = new Date(exh.endDate.seconds * 1000);
    } else if (exh.endDate) {
        endDate = new Date(exh.endDate);
    } else {
        endDate = start;
    }
    const end = endOfDay(endDate);

    if (now > end) {
        return { status: 'ended', label: '已結束', color: 'bg-slate-100 text-slate-500 border-slate-200' };
    } else if (now >= start && now <= end) {
        return { status: 'ongoing', label: '🔥 進行中', color: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' };
    } else {
        const diffTime = start.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const badgeLabel = diffDays <= 7 ? `即將開展 (倒數 ${diffDays} 天)` : `預告 (倒數 ${diffDays} 天)`;
        return { 
            status: 'upcoming', 
            label: badgeLabel, 
            color: diffDays <= 7 ? 'bg-amber-500/10 text-amber-600 border-amber-500/30' : 'bg-cyan-500/10 text-cyan-600 border-cyan-500/30',
            daysDiff: diffDays
        };
    }
}

function detectExhibitionRegion(locationStr?: string, regionField?: string): 'taiwan' | 'asia' | 'usa' {
    if (regionField === 'taiwan' || regionField === 'asia' || regionField === 'usa') {
        return regionField;
    }
    if (!locationStr) return 'taiwan';
    const loc = locationStr.toLowerCase();
    if (/usa|united states|chicago|dallas|california|burbank|national sports|nscc|convention center, us|orlando|houston|las vegas|new york|america|美國/.test(loc)) {
        return 'usa';
    }
    if (/japan|tokyo|osaka|korea|seoul|hong kong|hkcec|coex|big sight|shanghai|beijing|shenzhen|guangzhou|hangzhou|chengdu|macau|singapore|bangkok|manila|asia|china|日本|東京|大阪|首爾|韓國|香港|澳門|深圳|上海|北京|廣州|杭州|成都|中國|內地|新加坡|泰國|馬來西亞|亞洲/.test(loc)) {
        return 'asia';
    }
    return 'taiwan';
}

interface ExhibitionItemCardProps {
    exh: any;
    onUpdate: (id: string, updatedData: any) => Promise<void> | void;
    onRequestDelete: (exh: any) => void;
    onToast: (opts: any) => void;
}

const ExhibitionItemCard = memo(function ExhibitionItemCard({
    exh,
    onUpdate,
    onRequestDelete,
    onToast,
}: ExhibitionItemCardProps) {
    const storage = useStorage();
    const [isEditing, setIsEditing] = useState(false);
    const [isUploadingEditImg, setIsUploadingEditImg] = useState(false);
    const [editTitle, setEditTitle] = useState(exh.title || '');
    const [editLocation, setEditLocation] = useState(exh.location || '');
    const [editTime, setEditTime] = useState(exh.time || '');
    const [editDescription, setEditDescription] = useState(exh.description || '');
    const [editImageUrl, setEditImageUrl] = useState(exh.imageUrl || '');
    const [editOfficialUrl, setEditOfficialUrl] = useState(exh.officialUrl || '');
    const parsedStart = parseExhDate(exh.date);
    const parsedEnd = parseExhDate(exh.endDate);
    const [editStartDate, setEditStartDate] = useState(parsedStart ? format(parsedStart, 'yyyy-MM-dd') : '');
    const [editEndDate, setEditEndDate] = useState(parsedEnd ? format(parsedEnd, 'yyyy-MM-dd') : '');
    const [editRegion, setEditRegion] = useState<'taiwan' | 'asia' | 'usa'>(exh.region || detectExhibitionRegion(exh.location));

    const statusInfo = getExhibitionStatus(exh);
    const region = detectExhibitionRegion(exh.location, exh.region);
    const regionInfo = region === 'taiwan'
        ? { flag: '🇹🇼 台灣展區', class: 'border-emerald-200 bg-emerald-50 text-emerald-700' }
        : region === 'asia'
        ? { flag: '🌏 亞洲展區', class: 'border-indigo-200 bg-indigo-50 text-indigo-700' }
        : { flag: '🇺🇸 美國展區', class: 'border-amber-200 bg-amber-50 text-amber-700' };

    if (isEditing) {
        return (
            <Card className="p-5 space-y-4 border-2 border-indigo-500/40 bg-slate-900/90 text-white shadow-xl rounded-2xl">
                <div className="flex items-center justify-between pb-2 border-b border-slate-700">
                    <span className="font-black text-sm text-indigo-300">編輯卡展資料</span>
                    <Badge variant="outline" className="text-[10px] text-slate-400">ID: {exh.id.slice(0, 6)}</Badge>
                </div>
                <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-300">展覽標題 *</Label>
                    <Input 
                        value={editTitle} 
                        onChange={(e) => setEditTitle(e.target.value)} 
                        placeholder="展覽標題" 
                        className="bg-slate-800 border-slate-700 text-white font-bold"
                    />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">展覽區域 *</Label>
                        <Select value={editRegion} onValueChange={(val: 'taiwan' | 'asia' | 'usa') => setEditRegion(val)}>
                            <SelectTrigger className="bg-slate-800 border-slate-700 text-white text-xs h-9">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-slate-900 text-white border-slate-700">
                                <SelectItem value="taiwan">🇹🇼 台灣展區</SelectItem>
                                <SelectItem value="asia">🌏 亞洲展區</SelectItem>
                                <SelectItem value="usa">🇺🇸 美國展區</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">開始日期 *</Label>
                        <Input 
                            type="date" 
                            value={editStartDate} 
                            onChange={(e) => setEditStartDate(e.target.value)} 
                            className="bg-slate-800 border-slate-700 text-white text-xs"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">結束日期</Label>
                        <Input 
                            type="date" 
                            value={editEndDate} 
                            onChange={(e) => setEditEndDate(e.target.value)} 
                            className="bg-slate-800 border-slate-700 text-white text-xs"
                        />
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">地點</Label>
                        <Input 
                            value={editLocation} 
                            onChange={(e) => setEditLocation(e.target.value)} 
                            placeholder="展覽館與地址" 
                            className="bg-slate-800 border-slate-700 text-white text-xs"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">時間</Label>
                        <Input 
                            value={editTime} 
                            onChange={(e) => setEditTime(e.target.value)} 
                            placeholder="例如：10:00 - 18:00" 
                            className="bg-slate-800 border-slate-700 text-white text-xs"
                        />
                    </div>
                </div>
                <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-300">活動描述說明</Label>
                    <Textarea 
                        value={editDescription} 
                        onChange={(e) => setEditDescription(e.target.value)} 
                        placeholder="輸入展覽亮點與資訊" 
                        className="bg-slate-800 border-slate-700 text-white text-xs"
                        rows={3}
                    />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">宣傳橫向圖片（貼上網址或直接上傳）</Label>
                        <div className="flex items-center gap-1.5">
                            <Input 
                                value={editImageUrl} 
                                onChange={(e) => setEditImageUrl(e.target.value)} 
                                placeholder="https://... 官方宣傳橫圖網址" 
                                className="bg-slate-800 border-slate-700 text-white text-xs font-mono flex-1"
                            />
                            <label className="inline-flex items-center gap-1 h-9 px-2.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold cursor-pointer shrink-0">
                                {isUploadingEditImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                <span>上傳</span>
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={isUploadingEditImg || !storage}
                                    onChange={async (e) => {
                                        const file = e.target.files?.[0];
                                        if (!file || !storage) return;
                                        setIsUploadingEditImg(true);
                                        try {
                                            const ext = file.name.split('.').pop() || 'jpg';
                                            const path = `P-Carder/exhibitions/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                                            const sRef = storageRef(storage, path);
                                            const task = uploadBytesResumable(sRef, file);
                                            const url = await new Promise<string>((resolve, reject) => {
                                                task.on('state_changed', undefined, reject, () => getDownloadURL(task.snapshot.ref).then(resolve));
                                            });
                                            setEditImageUrl(url);
                                            onToast({ title: '✅ 宣傳圖上傳成功', description: '請點選下方「儲存變更」套用至前台。' });
                                        } catch (err: any) {
                                            onToast({ variant: 'destructive', title: '上傳失敗', description: err?.message || '請改貼圖片網址或重試' });
                                        } finally {
                                            setIsUploadingEditImg(false);
                                            e.target.value = '';
                                        }
                                    }}
                                />
                            </label>
                        </div>
                        {editImageUrl.trim() && (
                            <div className="mt-1.5 relative aspect-[16/9] w-full max-w-[240px] rounded-lg overflow-hidden border border-slate-700 bg-black/40">
                                <img src={editImageUrl.trim()} alt="宣傳圖預覽" className="w-full h-full object-cover" />
                            </div>
                        )}
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-slate-300">官方網站 / 活動頁 (URL)</Label>
                        <Input 
                            value={editOfficialUrl} 
                            onChange={(e) => setEditOfficialUrl(e.target.value)} 
                            placeholder="https://..." 
                            className="bg-slate-800 border-slate-700 text-white text-xs font-mono"
                        />
                    </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-slate-700">
                    <Button 
                        className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
                        onClick={() => { 
                            if (!editTitle.trim() || !editStartDate) {
                                onToast({ variant: 'destructive', title: '標題與開始日期為必填' });
                                return;
                            }
                            onUpdate(exh.id, { 
                                title: editTitle.trim(), 
                                region: editRegion,
                                location: editLocation.trim(),
                                time: editTime.trim(),
                                description: editDescription.trim(), 
                                imageUrl: editImageUrl.trim(), 
                                officialUrl: editOfficialUrl.trim(),
                                date: Timestamp.fromDate(new Date(`${editStartDate}T00:00:00`)),
                                endDate: editEndDate
                                    ? Timestamp.fromDate(new Date(`${editEndDate}T00:00:00`))
                                    : Timestamp.fromDate(new Date(`${editStartDate}T00:00:00`)),
                            }); 
                            setIsEditing(false); 
                        }}
                    >
                        儲存變更
                    </Button>
                    <Button variant="outline" className="border-slate-700 text-slate-300 hover:bg-slate-800" onClick={() => setIsEditing(false)}>
                        取消
                    </Button>
                </div>
            </Card>
        );
    }

    const startDateStr = parsedStart ? format(parsedStart, 'yyyy/MM/dd (E)', { locale: zhTW }) : '';
    const endDateStr = parsedEnd ? format(parsedEnd, 'yyyy/MM/dd (E)', { locale: zhTW }) : '';
    const isMultiDay = Boolean(parsedEnd && parsedStart && format(parsedStart, 'yyyyMMdd') !== format(parsedEnd, 'yyyyMMdd'));

    return (
        <Card className={cn(
            "p-5 flex flex-col justify-between gap-4 rounded-2xl border transition-all duration-200 hover:shadow-md bg-white",
            statusInfo.status === 'ongoing' ? "border-emerald-300 ring-1 ring-emerald-200/60 bg-emerald-50/20" : 
            statusInfo.status === 'ended' ? "border-slate-200 opacity-70 bg-slate-50/40" : "border-slate-200 shadow-sm"
        )}>
            <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant="outline" className={cn("text-[11px] font-black border px-2.5 py-0.5 rounded-full shadow-xs", statusInfo.color)}>
                            {statusInfo.label}
                        </Badge>
                        <Badge variant="outline" className={cn("text-[10px] font-bold border", regionInfo.class)}>
                            {regionInfo.flag}
                        </Badge>
                        {exh.source === 'AI-Extracted' && (
                            <Badge variant="outline" className="text-[10px] font-bold border-indigo-200 bg-indigo-50 text-indigo-700">
                                🤖 AI 檢索
                            </Badge>
                        )}
                    </div>

                    <div className="flex gap-1.5 shrink-0">
                        <Button size="sm" variant="outline" className="h-8 text-xs font-bold text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100" onClick={() => setIsEditing(true)}>
                            編輯
                        </Button>
                        <Button 
                            size="sm" 
                            variant="outline" 
                            className="h-8 w-8 p-0 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors" 
                            onClick={() => onRequestDelete(exh)}
                            title="刪除卡展"
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                    </div>
                </div>

                <h3 className="font-black text-base text-slate-900 tracking-tight leading-snug line-clamp-2">
                    {exh.title}
                </h3>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 font-mono">
                        <Calendar className="w-4 h-4 text-cyan-600 shrink-0" />
                        <span>{startDateStr}</span>
                        {isMultiDay && (
                            <>
                                <span className="text-slate-400">至</span>
                                <span>{endDateStr}</span>
                            </>
                        )}
                    </div>
                    {exh.time && (
                        <div className="flex items-center gap-2 text-xs text-slate-600 font-mono">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{exh.time}</span>
                        </div>
                    )}
                    {exh.location && (
                        <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
                            <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span className="line-clamp-1">{exh.location}</span>
                        </div>
                    )}
                </div>

                {exh.description && (
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {exh.description}
                    </p>
                )}

                {(exh.imageUrl || exh.officialUrl) && (
                    <div className="flex items-center gap-3 text-[11px] font-mono pt-1 flex-wrap">
                        {exh.imageUrl && (
                            <a href={exh.imageUrl} target="_blank" rel="noreferrer" className="text-cyan-600 hover:underline inline-flex items-center gap-1">
                                <ExternalLink className="w-3 h-3 shrink-0" /> 宣傳圖檔
                            </a>
                        )}
                        {exh.officialUrl && (
                            <a href={exh.officialUrl} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline inline-flex items-center gap-1">
                                <ExternalLink className="w-3 h-3 shrink-0" /> 官方網站
                            </a>
                        )}
                    </div>
                )}
            </div>
        </Card>
    );
});

export default function CardExhibitionsAdmin() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { toast } = useToast();
    const [isUploadingAddImg, setIsUploadingAddImg] = useState(false);
    const [title, setTitle] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [time, setTime] = useState('');
    const [location, setLocation] = useState('');
    const [description, setDescription] = useState('');
    const [imageUrl, setImageUrl] = useState('');
    const [officialUrl, setOfficialUrl] = useState('');
    const [region, setRegion] = useState<'taiwan' | 'asia' | 'usa'>('taiwan');

    // 篩選與分類狀態
    const [dateFilter, setDateFilter] = useState<DateFilterType>('all');
    const [regionFilter, setRegionFilter] = useState<RegionFilterType>('all');
    const [monthFilter, setMonthFilter] = useState<string>('all');
    const [sortOrder, setSortOrder] = useState<SortOrderType>('date_asc');
    const [searchKeyword, setSearchKeyword] = useState('');
    const [viewMode, setViewMode] = useState<'grouped' | 'grid'>('grouped');
    const [isAddFormExpanded, setIsAddFormExpanded] = useState(false);

    // AI Fetch states
    const [aiSearchRegion, setAiSearchRegion] = useState<'all' | 'taiwan' | 'asia' | 'usa'>('all');
    const [isAiFetching, setIsAiFetching] = useState(false);
    const [isAiDialogOpen, setIsAiDialogOpen] = useState(false);
    const [aiFetchMeta, setAiFetchMeta] = useState<{
        source?: 'ai-search' | 'ai-knowledge' | 'fallback' | 'ai';
        modelUsed?: string;
        warning?: string;
    } | null>(null);
    const [aiExtractedList, setAiExtractedList] = useState<ExtractedExhibition[]>([]);
    const [isImporting, setIsImporting] = useState(false);

    // 定時自動抓取 (Cron) 狀態
    const [isCronModalOpen, setIsCronModalOpen] = useState(false);
    const [isCronSyncing, setIsCronSyncing] = useState(false);
    const [copiedUrl, setCopiedUrl] = useState(false);

    // 手動觸發後端定時抓取同步
    const handleTriggerCronSync = async () => {
        setIsCronSyncing(true);
        try {
            const res = await adminFetch('/api/cron/sync-exhibitions', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                toast({
                    title: '定時抓取同步完成！',
                    description: `已自動搜尋並匯入 ${data.result?.addedCount ?? 0} 場最新卡展（自動去重跳過 ${data.result?.skippedCount ?? 0} 場已存在項目）。`,
                });
            } else {
                throw new Error(data.error || '排程端點回應異常');
            }
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: '同步觸發失敗',
                description: err.message || '無法連線至排程端點，請確認後端狀態。',
            });
        } finally {
            setIsCronSyncing(false);
        }
    };

    // 刪除確認 Modal 狀態
    const [deletingExhibition, setDeletingExhibition] = useState<{ id: string; title: string; dateStr?: string; location?: string } | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showBatchDeleteModal, setShowBatchDeleteModal] = useState(false);
    const [isBatchDeleting, setIsBatchDeleting] = useState(false);

    const q = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'card_exhibitions'), orderBy('date', 'asc'));
    }, [firestore]);
    const { data: rawExhibitions, isLoading } = useCollection<any>(q);

    // 取得所有資料中的年月份列表（供下拉選單快速篩選）
    const availableMonths = useMemo(() => {
        if (!rawExhibitions) return [];
        const monthSet = new Set<string>();
        rawExhibitions.forEach(exh => {
            if (exh.date?.seconds) {
                const d = new Date(exh.date.seconds * 1000);
                monthSet.add(format(d, 'yyyy-MM'));
            }
        });
        return Array.from(monthSet).sort();
    }, [rawExhibitions]);

    // 統計指標
    const stats = useMemo(() => {
        if (!rawExhibitions) return { total: 0, ongoing: 0, upcoming: 0, ended: 0, thisMonth: 0 };
        const now = new Date();
        let ongoing = 0;
        let upcoming = 0;
        let ended = 0;
        let thisMonth = 0;

        rawExhibitions.forEach(exh => {
            const { status } = getExhibitionStatus(exh);
            if (status === 'ongoing') ongoing++;
            if (status === 'upcoming') upcoming++;
            if (status === 'ended') ended++;

            if (exh.date?.seconds) {
                const d = new Date(exh.date.seconds * 1000);
                if (isSameMonth(d, now)) {
                    thisMonth++;
                }
            }
        });

        return {
            total: rawExhibitions.length,
            ongoing,
            upcoming,
            ended,
            thisMonth
        };
    }, [rawExhibitions]);

    // 經篩選與排序後的展覽列表
    const filteredExhibitions = useMemo(() => {
        if (!rawExhibitions) return [];
        const now = new Date();

        return rawExhibitions.filter(exh => {
            const { status } = getExhibitionStatus(exh);
            
            // 1. 日期分類篩選
            if (dateFilter === 'ongoing' && status !== 'ongoing') return false;
            if (dateFilter === 'upcoming' && status !== 'upcoming') return false;
            if (dateFilter === 'ended' && status !== 'ended') return false;
            if (dateFilter === 'this_month') {
                if (!exh.date?.seconds) return false;
                const d = new Date(exh.date.seconds * 1000);
                if (!isSameMonth(d, now)) return false;
            }

            // 2. 年月份特定篩選
            if (monthFilter !== 'all') {
                if (!exh.date?.seconds) return false;
                const d = new Date(exh.date.seconds * 1000);
                if (format(d, 'yyyy-MM') !== monthFilter) return false;
            }

            // 3. 地區篩選
            if (regionFilter !== 'all') {
                const reg = detectExhibitionRegion(exh.location, exh.region);
                if (reg !== regionFilter) return false;
            }

            // 4. 關鍵字搜尋
            if (searchKeyword.trim()) {
                const kw = searchKeyword.toLowerCase();
                const titleMatch = (exh.title || '').toLowerCase().includes(kw);
                const locMatch = (exh.location || '').toLowerCase().includes(kw);
                const descMatch = (exh.description || '').toLowerCase().includes(kw);
                if (!titleMatch && !locMatch && !descMatch) return false;
            }

            return true;
        }).sort((a, b) => {
            const aTime = a.date?.seconds ? a.date.seconds * 1000 : 0;
            const bTime = b.date?.seconds ? b.date.seconds * 1000 : 0;

            if (sortOrder === 'date_asc') return aTime - bTime;
            if (sortOrder === 'date_desc') return bTime - aTime;
            if (sortOrder === 'created_desc') {
                const aCreated = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : aTime;
                const bCreated = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : bTime;
                return bCreated - aCreated;
            }
            return 0;
        });
    }, [rawExhibitions, dateFilter, regionFilter, monthFilter, sortOrder, searchKeyword]);

    // 按月份分組資料
    const groupedByMonth = useMemo(() => {
        const groups: Record<string, any[]> = {};
        filteredExhibitions.forEach(exh => {
            let monthKey = '未定日期';
            if (exh.date?.seconds) {
                const d = new Date(exh.date.seconds * 1000);
                monthKey = format(d, 'yyyy 年 MM 月');
            }
            if (!groups[monthKey]) {
                groups[monthKey] = [];
            }
            groups[monthKey].push(exh);
        });
        return groups;
    }, [filteredExhibitions]);

    // Call AI fetch endpoint
    const handleFetchFromAi = async (targetRegion: 'all' | 'taiwan' | 'asia' | 'usa' = aiSearchRegion) => {
        setIsAiFetching(true);
        try {
            const res = await adminFetch('/api/admin/fetch-exhibitions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ region: targetRegion }),
            });
            const data = await res.json();
            if (!data.success) {
                throw new Error(data.error || 'AI 抓取卡展失敗');
            }

            const existingKeys = new Set(
                (rawExhibitions || []).map((ex: any) => {
                    const d = ex.date?.seconds ? format(new Date(ex.date.seconds * 1000), 'yyyy-MM-dd') : '';
                    return `${String(ex.title || '').trim().toLowerCase()}__${d}`;
                })
            );

            const items: ExtractedExhibition[] = (data.exhibitions || []).map((item: any) => {
                const key = `${String(item.title || '').trim().toLowerCase()}__${item.startDate || ''}`;
                const isDup = existingKeys.has(key);
                return {
                    ...item,
                    selected: !isDup,
                };
            });

            setAiFetchMeta({
                source: data.source,
                modelUsed: data.modelUsed,
                warning: data.warning,
            });

            if (items.length === 0) {
                toast({
                    title: '未找到近期公開卡展',
                    description: 'AI 暫時未檢索到近期即將舉辦的公開卡展，建議稍後再試或手動新增。',
                });
            } else {
                setAiExtractedList(items);
                setIsAiDialogOpen(true);
                if (data.source === 'fallback') {
                    toast({
                        title: '已切換至精選備援資料庫',
                        description: data.warning || 'AI 聯網檢索暫時失敗，已載入備援清單。',
                    });
                } else if (data.warning) {
                    toast({
                        title: 'AI 提取完成',
                        description: data.warning,
                    });
                } else {
                    toast({
                        title: 'AI 即時聯網提取成功',
                        description: `透過 Google 搜尋即時找到 ${items.length} 場即將舉辦的卡展情報！`,
                    });
                }
            }
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'AI 檢索失敗',
                description: error.message || '無法連線至 AI 聯網檢索服務',
            });
        } finally {
            setIsAiFetching(false);
        }
    };

    // Batch import AI extracted items into Firestore
    const handleBatchImportAiExhibitions = async () => {
        if (!firestore) return;
        const selectedItems = aiExtractedList.filter(item => item.selected);
        if (selectedItems.length === 0) {
            toast({ variant: 'destructive', title: '請至少選擇一場卡展' });
            return;
        }

        setIsImporting(true);
        try {
            const batch = writeBatch(firestore);
            const exhibitionsCol = collection(firestore, 'card_exhibitions');

            for (const item of selectedItems) {
                const newDocRef = doc(exhibitionsCol);
                const parsedStart = item.startDate ? new Date(`${item.startDate}T00:00:00`) : new Date();
                const sDate = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;
                const parsedEnd = item.endDate ? new Date(`${item.endDate}T00:00:00`) : sDate;
                const eDate = Number.isNaN(parsedEnd.getTime()) || parsedEnd < sDate ? sDate : parsedEnd;
                const reg = (item as any).region || detectExhibitionRegion(item.location);

                batch.set(newDocRef, {
                    title: item.title || '球員卡展',
                    region: reg,
                    date: Timestamp.fromDate(sDate),
                    endDate: Timestamp.fromDate(eDate),
                    time: item.time || '',
                    location: item.location || '台灣',
                    description: item.description || '',
                    imageUrl: item.imageUrl || '',
                    officialUrl: (item as any).officialUrl || (item as any).sourceUrl || '',
                    createdAt: Timestamp.now(),
                    source: 'AI-Extracted',
                });
            }

            await batch.commit();
            toast({
                title: '🎉 匯入成功',
                description: `已將 ${selectedItems.length} 場卡展情報同步至卡展行事曆！`,
            });
            setIsAiDialogOpen(false);
            setAiExtractedList([]);
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: '匯入失敗',
                description: error.message || '寫入資料庫時發生錯誤',
            });
        } finally {
            setIsImporting(false);
        }
    };

    const handleAdd = async () => {
        if (!firestore || !title.trim() || !startDate) {
            toast({ variant: 'destructive', title: '請填寫必要欄位', description: '展覽標題與開始日期為必填。' });
            return;
        }
        try {
            await addDoc(collection(firestore, 'card_exhibitions'), {
                title: title.trim(),
                region,
                date: Timestamp.fromDate(new Date(`${startDate}T00:00:00`)),
                endDate: endDate
                    ? Timestamp.fromDate(new Date(`${endDate}T00:00:00`))
                    : Timestamp.fromDate(new Date(`${startDate}T00:00:00`)),
                time: time.trim(),
                location: location.trim(),
                description: description.trim(),
                imageUrl: imageUrl.trim(),
                officialUrl: officialUrl.trim(),
                createdAt: Timestamp.now(),
            });
            toast({ title: '新增成功', description: '卡展已新增至行事曆' });
            setTitle('');
            setStartDate('');
            setEndDate('');
            setTime('');
            setLocation('');
            setDescription('');
            setImageUrl('');
            setOfficialUrl('');
            setRegion('taiwan');
            setIsAddFormExpanded(false);
        } catch (e) {
            toast({ variant: 'destructive', title: '錯誤', description: '新增失敗' });
        }
    };

    const handleUpdate = async (id: string, updatedData: any) => {
        if (!firestore) return;
        try {
            await updateDoc(doc(firestore, 'card_exhibitions', id), updatedData);
            toast({ title: '成功', description: '卡展資料已更新' });
        } catch (e) {
            toast({ variant: 'destructive', title: '錯誤', description: '更新失敗' });
        }
    };

    // 觸發單筆刪除確認視窗
    const handleRequestDelete = (exh: any) => {
        const d = parseExhDate(exh.date);
        const startStr = d ? format(d, 'yyyy/MM/dd', { locale: zhTW }) : '';
        setDeletingExhibition({
            id: exh.id,
            title: exh.title || '未命名卡展',
            dateStr: startStr,
            location: exh.location || ''
        });
    };

    // 執行單筆刪除
    const handleConfirmDelete = async () => {
        if (!firestore || !deletingExhibition) return;
        setIsDeleting(true);
        try {
            await deleteDoc(doc(firestore, 'card_exhibitions', deletingExhibition.id));
            toast({
                title: '🎉 卡展已成功刪除',
                description: `「${deletingExhibition.title}」已自資料庫與前台行事曆同步移除。`
            });
            setDeletingExhibition(null);
        } catch (error: any) {
            console.error('Delete exhibition error:', error);
            toast({
                variant: 'destructive',
                title: '刪除失敗',
                description: error.message || '寫入資料庫時發生錯誤，請確認管理員權限'
            });
        } finally {
            setIsDeleting(false);
        }
    };

    // 觸發批次清理過期歷史展覽確認視窗
    const handleRequestBatchDeleteEnded = () => {
        if (!rawExhibitions) return;
        const endedItems = rawExhibitions.filter(exh => getExhibitionStatus(exh).status === 'ended');
        if (endedItems.length === 0) {
            toast({ title: '無歷史展覽', description: '目前沒有已結束的歷史展覽需要清理。' });
            return;
        }
        setShowBatchDeleteModal(true);
    };

    // 執行批次清理已結束展覽
    const handleConfirmBatchDeleteEnded = async () => {
        if (!firestore || !rawExhibitions) return;
        const endedItems = rawExhibitions.filter(exh => getExhibitionStatus(exh).status === 'ended');
        if (endedItems.length === 0) {
            setShowBatchDeleteModal(false);
            return;
        }

        setIsBatchDeleting(true);
        try {
            const CHUNK_SIZE = 450;
            for (let i = 0; i < endedItems.length; i += CHUNK_SIZE) {
                const chunk = endedItems.slice(i, i + CHUNK_SIZE);
                const batch = writeBatch(firestore);
                chunk.forEach(item => {
                    batch.delete(doc(firestore, 'card_exhibitions', item.id));
                });
                await batch.commit();
            }
            toast({
                title: '清理完成',
                description: `已成功批次刪除 ${endedItems.length} 場過期歷史卡展。`
            });
            setShowBatchDeleteModal(false);
        } catch (err: any) {
            console.error('Batch delete error:', err);
            toast({
                variant: 'destructive',
                title: '批次刪除失敗',
                description: err.message || '寫入資料庫時發生錯誤'
            });
        } finally {
            setIsBatchDeleting(false);
        }
    };

    return (
        <div className="space-y-8 p-8 max-w-7xl mx-auto text-slate-900">
            {/* 頁面頂部 Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-3">
                        卡展管理行事曆
                        <span className="text-xs font-semibold px-2.5 py-1 bg-cyan-500/10 text-cyan-700 border border-cyan-500/20 rounded-full">
                            全台情報資料庫
                        </span>
                        {isLoading && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
                    </h1>
                    <p className="text-xs text-slate-500 font-bold mt-1">
                        依日期分類、月份歸檔與地區篩選管理全台卡展，亦可使用 AI 智慧聯網抓取最新展訊。
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {/* 定時排程抓取按鈕 */}
                    <Dialog open={isCronModalOpen} onOpenChange={setIsCronModalOpen}>
                        <DialogTrigger asChild>
                            <Button
                                variant="outline"
                                className="rounded-xl font-black border-slate-300 hover:border-slate-400 bg-white text-slate-800 shadow-sm text-xs h-10 px-4 flex items-center gap-2 transition-all hover:bg-slate-50"
                            >
                                <Timer className="w-4 h-4 text-cyan-600" />
                                <span>定時抓取設定</span>
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="light w-[95vw] md:max-w-xl rounded-3xl bg-white shadow-2xl border-none p-0 overflow-hidden text-slate-900">
                            <DialogHeader className="p-6 border-b border-slate-100 bg-slate-50">
                                <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
                                    <Timer className="w-5 h-5 text-cyan-600" /> 卡展行事曆定時自動抓取設定
                                </DialogTitle>
                                <p className="text-xs text-slate-500 font-bold mt-1">
                                    自動化檢索全台球員卡展、球卡市集與收藏交流會情報，自動去重寫入資料庫
                                </p>
                            </DialogHeader>

                            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-sm">
                                {/* 狀態提示卡 */}
                                <div className="p-4 rounded-2xl bg-cyan-50/70 border border-cyan-200/80 flex items-start gap-3">
                                    <CheckCircle2 className="w-5 h-5 text-cyan-600 shrink-0 mt-0.5" />
                                    <div className="space-y-1">
                                        <h4 className="font-black text-cyan-950 text-sm">卡展定時排程端點已就緒</h4>
                                        <p className="text-xs text-cyan-800 leading-relaxed">
                                            系統已部署自動化 API，每次定時執行會聯網搜尋全台最新卡展場次、日期與地點，比對展覽名稱自動過濾防重複，直接更新至卡展資料庫。
                                        </p>
                                    </div>
                                </div>

                                {/* 立即手動測試按鈕 */}
                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                                    <div>
                                        <div className="font-black text-slate-900 text-xs">即時測試同步</div>
                                        <div className="text-[11px] text-slate-500 font-medium">現在立刻呼叫後端執行一次抓取並儲存至 Firestore</div>
                                    </div>
                                    <Button
                                        onClick={handleTriggerCronSync}
                                        disabled={isCronSyncing}
                                        className="h-9 px-4 rounded-xl font-black bg-cyan-600 hover:bg-cyan-700 text-white shrink-0 text-xs flex items-center gap-1.5 shadow-sm"
                                    >
                                        {isCronSyncing ? (
                                            <>
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                <span>同步中...</span>
                                            </>
                                        ) : (
                                            <>
                                                <RefreshCw className="w-3.5 h-3.5" />
                                                <span>立即抓取</span>
                                            </>
                                        )}
                                    </Button>
                                </div>

                                {/* Webhook 排程網址 */}
                                <div className="space-y-2">
                                    <Label className="text-xs font-black text-slate-700">專屬卡展排程 Webhook URL (GET 或 POST 均可)</Label>
                                    <div className="flex items-center gap-2">
                                        <Input
                                            readOnly
                                            value={typeof window !== 'undefined' ? `${window.location.origin}/api/cron/sync-exhibitions` : '/api/cron/sync-exhibitions'}
                                            className="h-10 text-xs font-mono bg-slate-100/80 border-slate-200 font-bold select-all"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => {
                                                const url = typeof window !== 'undefined' ? `${window.location.origin}/api/cron/sync-exhibitions` : '/api/cron/sync-exhibitions';
                                                navigator.clipboard.writeText(url);
                                                setCopiedUrl(true);
                                                setTimeout(() => setCopiedUrl(false), 2000);
                                                toast({ title: '已複製卡展排程網址！' });
                                            }}
                                            className="h-10 px-3.5 rounded-xl border-slate-300 font-black text-xs shrink-0"
                                        >
                                            {copiedUrl ? <Check className="w-3.5 h-3.5 text-cyan-600 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                                            {copiedUrl ? '已複製' : '複製網址'}
                                        </Button>
                                    </div>
                                    <p className="text-[11px] text-slate-500 font-medium">
                                        另外也有全站整合端點：<code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-mono">/api/cron/sync-all</code>（可一次同步賽事預測與卡展行事曆）。
                                    </p>
                                </div>

                                {/* 推薦排程設定方法 */}
                                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                                    <h4 className="text-xs font-black text-slate-800">如何設定「定時自動抓取」？（完全免費、3分鐘設定）</h4>
                                    <div className="space-y-2 text-xs text-slate-600 leading-relaxed font-medium">
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                                            <div className="font-black text-slate-900 flex items-center gap-1.5">
                                                <span className="w-4 h-4 rounded-full bg-slate-900 text-white flex items-center justify-center text-[10px]">1</span>
                                                使用免費定時服務（推薦 cron-job.org 或 EasyCron）
                                            </div>
                                            <p className="text-[11px] text-slate-500 pl-5">
                                                註冊免費帳號，新增一個 Cron Job，將上方複製的 Webhook URL 貼入，頻率設定為<strong>「每天早上 08:00」</strong>或<strong>「每週」</strong>一次即可。
                                            </p>
                                        </div>

                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                                            <div className="font-black text-slate-900 flex items-center gap-1.5">
                                                <span className="w-4 h-4 rounded-full bg-slate-900 text-white flex items-center justify-center text-[10px]">2</span>
                                                使用 Google Cloud Platform (Cloud Scheduler)
                                            </div>
                                            <p className="text-[11px] text-slate-500 pl-5">
                                                若您的專案部署於 GCP / Cloud Run，可直接在 Cloud Scheduler 建立 HTTP 工作，設定頻率例如每天一次，定期觸發此端點。
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </DialogContent>
                    </Dialog>

                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1 shadow-xs">
                        <Select
                            value={aiSearchRegion}
                            onValueChange={(val: 'all' | 'taiwan' | 'asia' | 'usa') => setAiSearchRegion(val)}
                        >
                            <SelectTrigger className="h-8 border-0 bg-transparent text-xs font-bold text-slate-700 w-[125px] focus:ring-0">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">🌍 全球 (台/亞/美)</SelectItem>
                                <SelectItem value="taiwan">🇹🇼 台灣展區</SelectItem>
                                <SelectItem value="asia">🌏 亞洲展區</SelectItem>
                                <SelectItem value="usa">🇺🇸 美國展區</SelectItem>
                            </SelectContent>
                        </Select>
                        <Button 
                            onClick={() => handleFetchFromAi(aiSearchRegion)} 
                            disabled={isAiFetching}
                            className="rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black shadow-xs transition-all duration-200 active:scale-95 text-xs h-8 px-3.5"
                        >
                            {isAiFetching ? (
                                <>
                                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                    檢索中...
                                </>
                            ) : (
                                <>
                                    <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                                    AI 搜尋卡展
                                </>
                            )}
                        </Button>
                    </div>

                    <Button 
                        onClick={() => setIsAddFormExpanded(!isAddFormExpanded)}
                        className="rounded-xl font-black bg-slate-900 text-white hover:bg-slate-800 shadow-sm text-xs h-10 px-4 flex items-center gap-1.5"
                    >
                        <Plus className="w-4 h-4" />
                        {isAddFormExpanded ? '收合表單' : '手動新增卡展'}
                    </Button>
                </div>
            </div>

            {/* 統計指標膠囊看板 */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div 
                    onClick={() => setDateFilter('all')}
                    className={cn(
                        "p-4 rounded-2xl border transition-all cursor-pointer bg-white shadow-xs",
                        dateFilter === 'all' ? "ring-2 ring-slate-900 border-slate-900" : "border-slate-200 hover:bg-slate-50"
                    )}
                >
                    <div className="text-xs text-slate-500 font-bold flex items-center justify-between">
                        <span>全部展覽</span>
                        <CalendarDays className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="text-2xl font-black text-slate-900 mt-1">{stats.total} <span className="text-xs font-normal text-slate-400">場</span></div>
                </div>

                <div 
                    onClick={() => setDateFilter('ongoing')}
                    className={cn(
                        "p-4 rounded-2xl border transition-all cursor-pointer bg-white shadow-xs",
                        dateFilter === 'ongoing' ? "ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/30" : "border-slate-200 hover:bg-slate-50"
                    )}
                >
                    <div className="text-xs text-emerald-600 font-bold flex items-center justify-between">
                        <span>🔥 進行中</span>
                        <Flame className="w-4 h-4 text-emerald-500" />
                    </div>
                    <div className="text-2xl font-black text-emerald-600 mt-1">{stats.ongoing} <span className="text-xs font-normal text-emerald-400">場</span></div>
                </div>

                <div 
                    onClick={() => setDateFilter('upcoming')}
                    className={cn(
                        "p-4 rounded-2xl border transition-all cursor-pointer bg-white shadow-xs",
                        dateFilter === 'upcoming' ? "ring-2 ring-cyan-500 border-cyan-500 bg-cyan-50/30" : "border-slate-200 hover:bg-slate-50"
                    )}
                >
                    <div className="text-xs text-cyan-600 font-bold flex items-center justify-between">
                        <span>🚀 即將開展</span>
                        <Clock className="w-4 h-4 text-cyan-500" />
                    </div>
                    <div className="text-2xl font-black text-cyan-600 mt-1">{stats.upcoming} <span className="text-xs font-normal text-cyan-400">場</span></div>
                </div>

                <div 
                    onClick={() => setDateFilter('this_month')}
                    className={cn(
                        "p-4 rounded-2xl border transition-all cursor-pointer bg-white shadow-xs",
                        dateFilter === 'this_month' ? "ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/30" : "border-slate-200 hover:bg-slate-50"
                    )}
                >
                    <div className="text-xs text-indigo-600 font-bold flex items-center justify-between">
                        <span>📅 本月展覽</span>
                        <Calendar className="w-4 h-4 text-indigo-500" />
                    </div>
                    <div className="text-2xl font-black text-indigo-600 mt-1">{stats.thisMonth} <span className="text-xs font-normal text-indigo-400">場</span></div>
                </div>

                <div 
                    onClick={() => setDateFilter('ended')}
                    className={cn(
                        "p-4 rounded-2xl border transition-all cursor-pointer bg-white shadow-xs col-span-2 sm:col-span-1",
                        dateFilter === 'ended' ? "ring-2 ring-slate-400 border-slate-400 bg-slate-100" : "border-slate-200 hover:bg-slate-50"
                    )}
                >
                    <div className="text-xs text-slate-500 font-bold flex items-center justify-between">
                        <span>⚪ 已結束歷史</span>
                        <CheckCircle2 className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="text-2xl font-black text-slate-500 mt-1">{stats.ended} <span className="text-xs font-normal text-slate-400">場</span></div>
                </div>
            </div>

            {/* AI Extracted Review Dialog（防止誤觸背景或 ESC 關閉遺失檢索結果，僅允許手動按關閉／匯入） */}
            <Dialog open={isAiDialogOpen} onOpenChange={setIsAiDialogOpen}>
                <DialogContent
                    onPointerDownOutside={(e) => e.preventDefault()}
                    onInteractOutside={(e) => e.preventDefault()}
                    onEscapeKeyDown={(e) => e.preventDefault()}
                    className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#0a0f1c] text-white border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
                >
                    <DialogHeader className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2 pr-6">
                            <DialogTitle className="text-lg sm:text-xl font-black flex items-center gap-2 text-[#FDE68A]">
                                <Sparkles className="h-5 w-5 text-amber-300 shrink-0" />
                                AI 聯網檢索：{aiSearchRegion === 'taiwan' ? '台灣' : aiSearchRegion === 'asia' ? '亞洲' : aiSearchRegion === 'usa' ? '美國' : '全球 (台灣／亞洲／美國)'}球員卡展情報 ({aiExtractedList.length} 場)
                            </DialogTitle>
                            {aiFetchMeta?.source === 'ai-search' ? (
                                <Badge className="rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/40 text-[10px] font-black">
                                    ● Google 即時聯網{aiFetchMeta.modelUsed ? ` · ${aiFetchMeta.modelUsed}` : ''}
                                </Badge>
                            ) : aiFetchMeta?.source === 'ai-knowledge' ? (
                                <Badge className="rounded-full bg-amber-400/15 text-[#FDE68A] border border-amber-300/40 text-[10px] font-black">
                                    ● AI 知識庫整理{aiFetchMeta.modelUsed ? ` · ${aiFetchMeta.modelUsed}` : ''}
                                </Badge>
                            ) : aiFetchMeta?.source === 'fallback' ? (
                                <Badge className="rounded-full bg-rose-500/15 text-rose-300 border border-rose-400/40 text-[10px] font-black">
                                    ● 精選備援資料
                                </Badge>
                            ) : null}
                        </div>
                        <DialogDescription className="text-slate-400 text-xs leading-relaxed">
                            {aiFetchMeta?.warning
                                ? aiFetchMeta.warning
                                : '以下為 Gemini 聯網搜尋並解析之最新即將舉辦卡展（已自動過濾過期場次與重複項目）。勾選欲匯入之活動即可同步發布至前台卡展行事曆。'}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 my-3">
                        {aiExtractedList.map((item, idx) => (
                            <div 
                                key={idx}
                                onClick={() => {
                                    setAiExtractedList(prev => prev.map((it, i) => i === idx ? { ...it, selected: !it.selected } : it));
                                }}
                                className={cn(
                                    "p-4 rounded-xl border transition-all cursor-pointer select-none",
                                    item.selected 
                                        ? "bg-amber-400/[0.08] border-amber-300/45 shadow-md" 
                                        : "bg-white/[0.02] border-white/[0.08] opacity-60 hover:opacity-85"
                                )}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <div className={cn(
                                            "mt-1 h-5 w-5 rounded border flex items-center justify-center transition-colors shrink-0",
                                            item.selected ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 border-amber-300 text-[#120d02] font-bold" : "border-slate-600 bg-slate-800"
                                        )}>
                                            {item.selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                                        </div>
                                        <div className="space-y-1.5">
                                            <h4 className="font-bold text-base text-white">{item.title}</h4>
                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                                                <span className="flex items-center gap-1 text-[#FDE68A] font-mono tabular-nums">
                                                    <Calendar className="h-3.5 w-3.5" />
                                                    {item.startDate} {item.endDate && item.endDate !== item.startDate ? `~ ${item.endDate}` : ''}
                                                </span>
                                                {item.time && (
                                                    <span className="flex items-center gap-1 text-slate-400 font-mono tabular-nums">
                                                        <Clock className="h-3.5 w-3.5" />
                                                        {item.time}
                                                    </span>
                                                )}
                                                <span className="flex items-center gap-1 text-cyan-300 font-medium">
                                                    <MapPin className="h-3.5 w-3.5" />
                                                    {item.location}
                                                </span>
                                            </div>
                                            {item.description && (
                                                <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed pt-1">
                                                    {item.description}
                                                </p>
                                            )}
                                            {(item as any).sourceUrl && (
                                                <a
                                                    href={(item as any).sourceUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="inline-flex items-center gap-1 text-[11px] text-amber-300/90 hover:text-amber-200 underline pt-0.5"
                                                >
                                                    查看來源網頁 ↗
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    <DialogFooter className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-white/[0.08]">
                        <div className="flex items-center gap-2 text-xs text-slate-400 mr-auto tabular-nums">
                            已選取 <strong className="text-[#FDE68A] font-black">{aiExtractedList.filter(i => i.selected).length}</strong> / {aiExtractedList.length} 場卡展
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={isAiFetching}
                            onClick={() => handleFetchFromAi(aiSearchRegion)}
                            className="rounded-xl border-white/[0.12] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] hover:text-white text-xs font-bold"
                        >
                            {isAiFetching ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5 text-[#FDE68A]" />}
                            重新聯網抓取
                        </Button>
                        <Button 
                            variant="ghost" 
                            onClick={() => setIsAiDialogOpen(false)}
                            className="text-slate-400 hover:text-white"
                        >
                            取消
                        </Button>
                        <Button 
                            onClick={handleBatchImportAiExhibitions}
                            disabled={isImporting || aiExtractedList.filter(i => i.selected).length === 0}
                            className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] hover:brightness-105 font-black"
                        >
                            {isImporting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    正在同步寫入行事曆...
                                </>
                            ) : (
                                <>
                                    <Plus className="mr-1.5 h-4 w-4" />
                                    一鍵同步匯入至行事曆
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 手動新增卡展折疊表單 */}
            {isAddFormExpanded && (
                <Card className="border-slate-200 shadow-md bg-white rounded-3xl overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200">
                    <CardHeader className="bg-slate-50/60 border-b border-slate-100 flex flex-row items-center justify-between py-4">
                        <div>
                            <CardTitle className="text-base font-black text-slate-900 flex items-center gap-2">
                                <Plus className="w-4 h-4 text-cyan-600" /> 手動新增卡展情報
                            </CardTitle>
                            <CardDescription className="text-xs text-slate-500 font-bold">填寫展覽資訊，發布後立即同步呈現於前台卡展行事曆。</CardDescription>
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => setIsAddFormExpanded(false)} className="h-8 w-8 p-0 text-slate-400 hover:text-slate-600">
                            <X className="w-4 h-4" />
                        </Button>
                    </CardHeader>
                    <CardContent className="p-6 space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="md:col-span-2 space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">展覽標題 *</Label>
                                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：2026 CARDNEX 台北收藏卡展" className="h-10 rounded-xl" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">展覽區域 (台灣 / 亞洲 / 美國) *</Label>
                                <Select value={region} onValueChange={(val: 'taiwan' | 'asia' | 'usa') => setRegion(val)}>
                                    <SelectTrigger className="h-10 rounded-xl bg-white border-slate-200 text-xs font-bold text-slate-800">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="bg-white">
                                        <SelectItem value="taiwan">🇹🇼 台灣展區 (台北/台中/高雄等)</SelectItem>
                                        <SelectItem value="asia">🌏 亞洲展區 (東京/首爾/香港等)</SelectItem>
                                        <SelectItem value="usa">🇺🇸 美國展區 (NSCC/Burbank/Dallas等)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">開始日期 *</Label>
                                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-10 rounded-xl" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">結束日期 (單日展覽可不填)</Label>
                                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-10 rounded-xl" />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">地點</Label>
                                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="例：龍山文創基地 (台北市萬華區西園路一段145號)" className="h-10 rounded-xl" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">時間</Label>
                                <Input value={time} onChange={(e) => setTime(e.target.value)} placeholder="例：11:00 - 17:00" className="h-10 rounded-xl" />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs font-black text-slate-700">活動描述說明</Label>
                            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="輸入展覽特色、入場資格、特惠或備註說明..." className="rounded-xl" rows={3} />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">宣傳橫向圖片（貼上網址或直接上傳）</Label>
                                <div className="flex items-center gap-1.5">
                                    <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://... 官方宣傳橫圖網址" className="h-10 rounded-xl flex-1" />
                                    <label className="inline-flex items-center gap-1 h-10 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shrink-0">
                                        {isUploadingAddImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                        <span>上傳</span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            disabled={isUploadingAddImg || !storage}
                                            onChange={async (e) => {
                                                const file = e.target.files?.[0];
                                                if (!file || !storage) return;
                                                setIsUploadingAddImg(true);
                                                try {
                                                    const ext = file.name.split('.').pop() || 'jpg';
                                                    const path = `P-Carder/exhibitions/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                                                    const sRef = storageRef(storage, path);
                                                    const task = uploadBytesResumable(sRef, file);
                                                    const url = await new Promise<string>((resolve, reject) => {
                                                        task.on('state_changed', undefined, reject, () => getDownloadURL(task.snapshot.ref).then(resolve));
                                                    });
                                                    setImageUrl(url);
                                                    toast({ title: '✅ 宣傳圖上傳成功' });
                                                } catch (err: any) {
                                                    toast({ variant: 'destructive', title: '上傳失敗', description: err?.message || '請改貼圖片網址或重試' });
                                                } finally {
                                                    setIsUploadingAddImg(false);
                                                    e.target.value = '';
                                                }
                                            }}
                                        />
                                    </label>
                                </div>
                                {imageUrl.trim() && (
                                    <div className="mt-1.5 relative aspect-[16/9] w-full max-w-[240px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                                        <img src={imageUrl.trim()} alt="宣傳圖預覽" className="w-full h-full object-cover" />
                                    </div>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-slate-700">官方網站 / 活動頁 (URL)</Label>
                                <Input value={officialUrl} onChange={(e) => setOfficialUrl(e.target.value)} placeholder="https://..." className="h-10 rounded-xl" />
                            </div>
                        </div>
                        <div className="flex gap-2 pt-2">
                            <Button onClick={handleAdd} className="bg-slate-900 hover:bg-slate-800 text-white font-black rounded-xl px-5 h-10">
                                <Plus className="mr-1.5 h-4 w-4" /> 確認建立並發布
                            </Button>
                            <Button variant="outline" onClick={() => setIsAddFormExpanded(false)} className="rounded-xl h-10">
                                取消
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* 日期分類與多維度篩選控制列 */}
            <Card className="border-slate-200 shadow-sm rounded-3xl bg-white p-5 space-y-4">
                {/* 第一排：日期分類快速標籤 */}
                <div className="flex items-center justify-between gap-3 flex-wrap border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                        <button
                            type="button"
                            onClick={() => setDateFilter('all')}
                            className={cn(
                                "px-3.5 py-1.5 rounded-xl text-xs font-black transition-all border whitespace-nowrap",
                                dateFilter === 'all'
                                    ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                        >
                            全部展期 ({stats.total})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDateFilter('ongoing')}
                            className={cn(
                                "px-3.5 py-1.5 rounded-xl text-xs font-black transition-all border flex items-center gap-1 whitespace-nowrap",
                                dateFilter === 'ongoing'
                                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                        >
                            <Flame className="w-3.5 h-3.5 text-emerald-400" />
                            進行中 ({stats.ongoing})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDateFilter('upcoming')}
                            className={cn(
                                "px-3.5 py-1.5 rounded-xl text-xs font-black transition-all border flex items-center gap-1 whitespace-nowrap",
                                dateFilter === 'upcoming'
                                    ? "bg-cyan-600 text-white border-cyan-600 shadow-xs"
                                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                        >
                            <Clock className="w-3.5 h-3.5 text-cyan-400" />
                            即將開展 ({stats.upcoming})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDateFilter('this_month')}
                            className={cn(
                                "px-3.5 py-1.5 rounded-xl text-xs font-black transition-all border flex items-center gap-1 whitespace-nowrap",
                                dateFilter === 'this_month'
                                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                        >
                            <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                            本月展訊 ({stats.thisMonth})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDateFilter('ended')}
                            className={cn(
                                "px-3.5 py-1.5 rounded-xl text-xs font-black transition-all border flex items-center gap-1 whitespace-nowrap",
                                dateFilter === 'ended'
                                    ? "bg-slate-600 text-white border-slate-600 shadow-xs"
                                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                        >
                            已結束歷史 ({stats.ended})
                        </button>
                    </div>

                    {/* 檢視模式切換 */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                        <Button 
                            variant="ghost" 
                            size="sm"
                            onClick={() => setViewMode('grouped')}
                            className={cn(
                                "h-7 px-2.5 text-xs font-bold rounded-lg transition-all",
                                viewMode === 'grouped' ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                            )}
                        >
                            <Layers className="w-3.5 h-3.5 mr-1" /> 按月份歸檔
                        </Button>
                        <Button 
                            variant="ghost" 
                            size="sm"
                            onClick={() => setViewMode('grid')}
                            className={cn(
                                "h-7 px-2.5 text-xs font-bold rounded-lg transition-all",
                                viewMode === 'grid' ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                            )}
                        >
                            <LayoutGrid className="w-3.5 h-3.5 mr-1" /> 緊湊網格
                        </Button>
                    </div>
                </div>

                {/* 第二排：搜尋、月份下拉、地區下拉、排序 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {/* 關鍵字搜尋 */}
                    <div className="relative">
                        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <Input 
                            value={searchKeyword}
                            onChange={(e) => setSearchKeyword(e.target.value)}
                            placeholder="搜尋展覽標題或地點..."
                            className="pl-9 h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold"
                        />
                        {searchKeyword && (
                            <button onClick={() => setSearchKeyword('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* 月份選單 */}
                    <Select value={monthFilter} onValueChange={setMonthFilter}>
                        <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-700">
                            <CalendarRange className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                            <SelectValue placeholder="指定年月份" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value="all">📅 全部年月份</SelectItem>
                            {availableMonths.map(m => (
                                <SelectItem key={m} value={m}>
                                    {m.replace('-', ' 年 ')} 月
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* 地區選單 */}
                    <Select value={regionFilter} onValueChange={(val: RegionFilterType) => setRegionFilter(val)}>
                        <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-700">
                            <MapPin className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                            <SelectValue placeholder="地區篩選" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value="all">🌐 全球所有區域</SelectItem>
                            <SelectItem value="taiwan">🇹🇼 台灣展區</SelectItem>
                            <SelectItem value="asia">🌏 亞洲展區 (日韓港新等)</SelectItem>
                            <SelectItem value="usa">🇺🇸 美國展區 (NSCC/Burbank等)</SelectItem>
                        </SelectContent>
                    </Select>

                    {/* 排序方式 */}
                    <Select value={sortOrder} onValueChange={(val: SortOrderType) => setSortOrder(val)}>
                        <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-700">
                            <ArrowUpDown className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                            <SelectValue placeholder="排序方式" />
                        </SelectTrigger>
                        <SelectContent className="bg-white">
                            <SelectItem value="date_asc">開展日期：由近到遠 ⏳</SelectItem>
                            <SelectItem value="date_desc">開展日期：由遠到近 📅</SelectItem>
                            <SelectItem value="created_desc">最新建立時間 🆕</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {/* 篩選結果總覽與重設 */}
                <div className="flex items-center justify-between text-xs text-slate-500 pt-1 font-bold">
                    <div>
                        顯示篩選結果：<strong className="text-slate-900">{filteredExhibitions.length}</strong> 場卡展
                        {(dateFilter !== 'all' || regionFilter !== 'all' || monthFilter !== 'all' || searchKeyword) && (
                            <span className="text-cyan-600 ml-2">（已套用自訂篩選條件）</span>
                        )}
                    </div>

                    <div className="flex items-center gap-3">
                        {stats.ended > 0 && dateFilter === 'ended' && (
                            <button 
                                onClick={handleRequestBatchDeleteEnded}
                                className="text-red-500 hover:text-red-600 font-bold hover:underline flex items-center gap-1"
                            >
                                <Trash2 className="w-3 h-3" /> 一鍵清空過期歷史展覽
                            </button>
                        )}
                        {(dateFilter !== 'all' || regionFilter !== 'all' || monthFilter !== 'all' || searchKeyword) && (
                            <button 
                                onClick={() => {
                                    setDateFilter('all');
                                    setRegionFilter('all');
                                    setMonthFilter('all');
                                    setSearchKeyword('');
                                }} 
                                className="text-slate-400 hover:text-slate-700 font-bold hover:underline"
                            >
                                重設全部篩選
                            </button>
                        )}
                    </div>
                </div>
            </Card>

            {/* 展覽清單展示區 */}
            {filteredExhibitions.length === 0 ? (
                <Card className="border-dashed border-2 border-slate-200 bg-white p-12 text-center rounded-3xl">
                    <CalendarDays className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <h3 className="font-black text-slate-700 text-base">未找到符合條件的卡展情報</h3>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        您可以嘗試清除篩選條件，或使用「AI 一鍵提取全台卡展」抓取最新展訊。
                    </p>
                    <div className="mt-4 flex justify-center gap-2">
                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => {
                                setDateFilter('all');
                                setRegionFilter('all');
                                setMonthFilter('all');
                                setSearchKeyword('');
                            }}
                            className="rounded-xl text-xs font-bold"
                        >
                            清除所有篩選
                        </Button>
                    </div>
                </Card>
            ) : viewMode === 'grouped' ? (
                // 按月份分組檢視
                <div className="space-y-6">
                    {Object.entries(groupedByMonth).map(([monthKey, list]) => (
                        <div key={monthKey} className="space-y-3">
                            <div className="flex items-center gap-2 px-1">
                                <div className="h-6 w-1.5 rounded-full bg-cyan-600" />
                                <h2 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                                    <span>{monthKey}</span>
                                    <Badge variant="outline" className="text-xs font-bold border-slate-200 bg-white text-slate-600">
                                        {list.length} 場展覽
                                    </Badge>
                                </h2>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {list.map(exh => (
                                    <ExhibitionItemCard
                                        key={exh.id}
                                        exh={exh}
                                        onUpdate={handleUpdate}
                                        onRequestDelete={handleRequestDelete}
                                        onToast={toast}
                                    />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                // 緊湊網格檢視
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredExhibitions.map((exh) => (
                        <ExhibitionItemCard
                            key={exh.id}
                            exh={exh}
                            onUpdate={handleUpdate}
                            onRequestDelete={handleRequestDelete}
                            onToast={toast}
                        />
                    ))}
                </div>
            )}

            {/* 單筆刪除確認 Modal */}
            <Dialog open={!!deletingExhibition} onOpenChange={(open) => { if (!open && !isDeleting) setDeletingExhibition(null); }}>
                <DialogContent className="max-w-md bg-white border-slate-200 text-slate-900 rounded-3xl p-6 shadow-2xl">
                    <DialogHeader className="space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center text-red-600 mb-1">
                            <Trash2 className="w-6 h-6" />
                        </div>
                        <DialogTitle className="text-lg font-black text-slate-900">
                            確定要刪除此卡展嗎？
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-500 font-medium leading-relaxed">
                            此操作將從資料庫永久移除該場活動情報，並自前台卡展行事曆同步下架。此動作無法復原。
                        </DialogDescription>
                    </DialogHeader>

                    {deletingExhibition && (
                        <div className="my-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
                            <div className="font-black text-sm text-slate-900 line-clamp-2">
                                {deletingExhibition.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-bold">
                                {deletingExhibition.dateStr && (
                                    <span className="flex items-center gap-1 font-mono text-cyan-700">
                                        <Calendar className="w-3.5 h-3.5" />
                                        {deletingExhibition.dateStr}
                                    </span>
                                )}
                                {deletingExhibition.location && (
                                    <span className="flex items-center gap-1 text-slate-600">
                                        <MapPin className="w-3.5 h-3.5 text-amber-500" />
                                        {deletingExhibition.location}
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex flex-row items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDeletingExhibition(null)}
                            disabled={isDeleting}
                            className="rounded-xl h-10 px-4 text-xs font-bold border-slate-200 text-slate-700 hover:bg-slate-50"
                        >
                            取消
                        </Button>
                        <Button
                            type="button"
                            onClick={handleConfirmDelete}
                            disabled={isDeleting}
                            className="rounded-xl h-10 px-5 text-xs font-black bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-500/20"
                        >
                            {isDeleting ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                    正在刪除...
                                </>
                            ) : (
                                <>
                                    <Trash2 className="w-4 h-4 mr-1.5" />
                                    確認刪除
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 批次清理已結束展覽確認 Modal */}
            <Dialog open={showBatchDeleteModal} onOpenChange={(open) => { if (!open && !isBatchDeleting) setShowBatchDeleteModal(false); }}>
                <DialogContent className="max-w-md bg-white border-slate-200 text-slate-900 rounded-3xl p-6 shadow-2xl">
                    <DialogHeader className="space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 mb-1">
                            <AlertCircle className="w-6 h-6" />
                        </div>
                        <DialogTitle className="text-lg font-black text-slate-900">
                            確定要批次清空已結束的歷史卡展嗎？
                        </DialogTitle>
                        <DialogDescription className="text-xs text-slate-500 font-medium leading-relaxed">
                            系統偵測到目前共有 <strong className="text-red-600 font-black">{stats.ended} 場</strong> 已過期結束的歷史展覽。確認後將一次性從資料庫中清除。
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="flex flex-row items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setShowBatchDeleteModal(false)}
                            disabled={isBatchDeleting}
                            className="rounded-xl h-10 px-4 text-xs font-bold border-slate-200 text-slate-700 hover:bg-slate-50"
                        >
                            取消
                        </Button>
                        <Button
                            type="button"
                            onClick={handleConfirmBatchDeleteEnded}
                            disabled={isBatchDeleting}
                            className="rounded-xl h-10 px-5 text-xs font-black bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-500/20"
                        >
                            {isBatchDeleting ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                    正在批次清理...
                                </>
                            ) : (
                                <>
                                    <Trash2 className="w-4 h-4 mr-1.5" />
                                    確認批次清空 ({stats.ended} 場)
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
