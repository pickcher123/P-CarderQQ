'use client';

import { useState, useMemo, useEffect, useRef, ChangeEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useAuth, useStorage } from '@/firebase';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { compressImageToWebP } from '@/lib/image-compress';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch, serverTimestamp, arrayUnion, arrayRemove, getDoc } from '@/lib/audited-firestore';
import { getDocs } from 'firebase/firestore';
import {
  useAdminCardsDataset,
  useAdminCardCreatorLogs,
  patchAdminCardInCache,
  patchAdminCardsBatchInCache,
  addAdminCardToCache,
  removeAdminCardsFromCache,
  invalidateAdminCardsCache,
} from '@/lib/admin-cards-cache';
import { getActiveDrawPoolCardIds } from '@/lib/admin-inventory-utils';
import {
  computeNextSequentialInventoryCode,
  findDuplicateInMemory,
  findInventoryCodeConflicts,
  formatInventoryConflictSummary,
  isAutoSequentialInventoryCode,
  normalizeInventoryCode,
  resolveInventoryPrefix,
} from '@/lib/inventory-code-guard';
import { v4 as uuidv4 } from 'uuid';
import { format, isToday, isYesterday, subDays, isAfter, startOfDay } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { 
  Edit, Trash2, ArrowLeft, Search, Loader2, 
  UploadCloud, Files, X, Archive, Ban, Calendar, CalendarDays, 
  Clock, ArrowUpDown, ArrowUp, ArrowDown, Sparkles, LayoutList, LayoutGrid, RotateCcw, RotateCw, Filter,
  AlertTriangle, CheckSquare, UserCheck, History, RefreshCw, ChevronLeft, ChevronRight, Eraser
} from 'lucide-react';
import { CardHistoryDialog } from '@/components/admin/card-history-dialog';
import {
  AiStickerRemoverDialog,
  type AiStickerRemoverResult,
} from '@/components/admin/AiStickerRemoverDialog';
import { Skeleton } from '@/components/ui/skeleton';
import { SafeImage } from '@/components/safe-image';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { userLevels } from '@/components/member-level-crown';

interface CardData {
    id?: string;
    inventoryCode?: string;
    orientation?: 'portrait' | 'landscape';
    name: string;
    imageUrl: string;
    backImageUrl?: string;
    category: string;
    sellPrice?: number;
    source?: string;
    isSold?: boolean;
    isRecycled?: boolean;
    status?: string;
    buybackCount?: number;
    lastBuybackAt?: any;
    soldAt?: any;
    lastBuybackSource?: string;
    lastBuybackDiamonds?: number;
    dailyLimit?: number;
    minLevel?: string;
    agentId?: string;
    agentName?: string;
    consignmentPlan?: 'none' | 'standard_cycle' | 'flagship_rent' | null;
    consignmentAgreedValue?: number;
    consignmentPayoutRate?: number;
    consignmentRentCurrency?: 'cash' | 'diamonds';
    consignmentMonthlyRentRate?: number;
    consignmentStatus?: 'active' | 'shipped_pending_payout' | 'settled' | 'returned';
    consignmentRecycleCount?: number;
    consignmentRentMonths?: number;
    consignmentNote?: string;
    createdAt?: any;
    createdByUid?: string;
    createdByEmail?: string;
    createdByName?: string;
    createdByRole?: string;
    updatedByUid?: string;
    updatedByEmail?: string;
    updatedByName?: string;
}

function parseCardDate(createdAt: any): Date | null {
    if (!createdAt) return null;
    if (typeof createdAt === 'string') {
        const d = new Date(createdAt);
        return isNaN(d.getTime()) ? null : d;
    }
    if (typeof createdAt?.toDate === 'function') {
        return createdAt.toDate();
    }
    if (typeof createdAt?.seconds === 'number') {
        return new Date(createdAt.seconds * 1000);
    }
    if (createdAt instanceof Date && !isNaN(createdAt.getTime())) {
        return createdAt;
    }
    return null;
}

// 判斷卡片是否因舊版邏輯／移池操作在「玩家買回後」被誤鎖回 isSold: true
function shouldRestoreBuybackCard(c: CardData): boolean {
    if (c.isRecycled) return true;
    if (!c.isSold) return false;
    const buybackCount = Number(c.buybackCount || 0);
    if (buybackCount <= 0) return false;
    const buybackMs = parseCardDate(c.lastBuybackAt)?.getTime() || 0;
    const soldMs = parseCardDate(c.soldAt)?.getTime() || 0;
    // 若最後一次紀錄為買回（買回時間晚於或等於抽出時間，或無抽出時間戳），代表買回後尚未再售出，應回歸未售出庫存
    return buybackMs > 0 && (soldMs === 0 || buybackMs >= soldMs);
}

function formatCardDateBadge(createdAt: any) {
    const d = parseCardDate(createdAt);
    if (!d) return { label: '歷史舊卡', isNew: false, isYesterday: false, dateStr: '未記錄', timeStr: '' };
    
    const dateStr = format(d, 'yyyy-MM-dd');
    const timeStr = format(d, 'HH:mm');
    
    if (isToday(d)) {
        return { label: `今日 ${timeStr}`, isNew: true, isYesterday: false, dateStr, timeStr };
    }
    if (isYesterday(d)) {
        return { label: `昨日 ${timeStr}`, isNew: false, isYesterday: true, dateStr, timeStr };
    }
    return { label: format(d, 'yyyy-MM-dd HH:mm'), isNew: false, isYesterday: false, dateStr, timeStr };
}

const SPORT_CATEGORIES = ["全部", "籃球", "棒球", "足球", "美足", "Marvel", "Disney", "女孩卡", "女優", "TCG", "其他"];

const AREA_NAMES: Record<string, string> = {
    'draw': '一番賞卡池資產',
    'wish-pack': '自選卡池資產',
    'betting': '拼卡區域',
    'lucky-bag': '福袋區域',
    'group-break': '團拆區域',
    'all': '全部卡片資產庫',
};

function BulkUploadDialog({ area, onComplete }: { area: string, onComplete: (count: number) => void }) {
    const firestore = useFirestore();
    const storage = useStorage();
    const { toast } = useToast();
    const [isOpen, setIsOpen] = useState(false);
    const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
    const [bulkCategory, setBulkCategory] = useState<string>('其他');
    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [currentFileIndex, setCurrentFileIndex] = useState(0);

    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const filesArray = Array.from(e.target.files);
            setSelectedFiles(prev => [...prev, ...filesArray]);
        }
    };

    const removeFile = (index: number) => {
        setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    };

    const startBulkUpload = async () => {
        if (!firestore || !storage || selectedFiles.length === 0) return;
        setIsUploading(true);
        setUploadProgress(0);
        let successCount = 0;
        const uploadTimestamp = new Date().toISOString();

        // 預先讀取主卡庫＋私密卡庫既有編號，確保批量上傳依序順編 4 碼流水號且絕不撞碼
        const usedCodes = new Set<string>();
        try {
            const [allSnap, privSnap] = await Promise.all([
                getDocs(collection(firestore, 'allCards')),
                getDocs(collection(firestore, 'privateVaultCards')).catch(() => null),
            ]);
            allSnap.forEach((d) => {
                const c = normalizeInventoryCode((d.data() as any)?.inventoryCode);
                if (c) usedCodes.add(c);
            });
            privSnap?.forEach((d) => {
                const c = normalizeInventoryCode((d.data() as any)?.inventoryCode);
                if (c) usedCodes.add(c);
            });
        } catch {
            // ignore
        }

        for (let i = 0; i < selectedFiles.length; i++) {
            setCurrentFileIndex(i + 1);
            const file = selectedFiles[i];
            try {
                let imageUrl = '';
                if (storage) {
                    try {
                        const fileExtension = file.name.split('.').pop();
                        const fileName = `P-Carder/cards/bulk-${uuidv4()}.${fileExtension}`;
                        const storageRef = ref(storage, fileName);
                        const optimizedFile = await compressImageToWebP(file);
          const uploadTask = uploadBytesResumable(storageRef, optimizedFile);
                        imageUrl = await new Promise<string>((resolve, reject) => {
                            uploadTask.on('state_changed', null, reject, () => {
                                getDownloadURL(uploadTask.snapshot.ref).then(resolve).catch(reject);
                            });
                        });
                    } catch (storageErr) {
                        console.warn('Storage bulk upload failed, falling back to dataUrl:', storageErr);
                    }
                }
                if (!imageUrl) {
                    imageUrl = await new Promise<string>((resolve) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result as string);
                        reader.onerror = () => resolve('');
                        reader.readAsDataURL(file);
                    });
                }
                const cardName = file.name.replace(/\.[^/.]+$/, "");
                const nextCode = computeNextSequentialInventoryCode(bulkCategory, usedCodes);
                usedCodes.add(nextCode);
                const cardData: any = { 
                    name: cardName, 
                    imageUrl, 
                    category: bulkCategory || '其他', 
                    inventoryCode: nextCode,
                    sellPrice: 10, 
                    isSold: area === 'group-break',
                    createdAt: uploadTimestamp
                };
                if (area === 'group-break') cardData.source = 'group-break';
                await addDoc(collection(firestore, 'allCards'), cardData);
                successCount++;
                setUploadProgress(((i + 1) / selectedFiles.length) * 100);
            } catch (error) { console.error(`Failed to upload ${file.name}:`, error); }
        }
        toast({ title: "批量上傳完成", description: `成功上傳 ${successCount} 張卡片並自動編配 ${resolveInventoryPrefix(bulkCategory)} 4 碼庫存流水號！` });
        setIsUploading(false);
        setSelectedFiles([]);
        setIsOpen(false);
        onComplete(successCount);
    };

    return (
        <>
            <Button variant="outline" onClick={() => setIsOpen(true)} className="h-10 border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50">
                <UploadCloud className="mr-2 h-4 w-4" /> 批量上傳
            </Button>
            <Dialog open={isOpen} onOpenChange={(val) => !isUploading && setIsOpen(val)}>
                <DialogContent className="light sm:max-w-xl bg-white text-slate-900 border-none shadow-2xl rounded-3xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 font-black text-xl">
                            <Files className="h-5 w-5 text-slate-400" /> 批量卡片上傳協議
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-6 py-4">
                        {!isUploading ? (
                            <div className="space-y-4">
                                <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 text-center hover:bg-slate-50 transition-all relative group cursor-pointer">
                                    <input type="file" multiple accept="image/*" onChange={handleFileChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                                    <UploadCloud className="h-12 w-12 text-slate-300 mx-auto mb-4 group-hover:scale-110 transition-transform" />
                                    <p className="text-sm font-black text-slate-600">點擊或拖放圖片至此區域</p>
                                    <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-widest">Supported: JPG, PNG, WEBP</p>
                                </div>
                                <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                                    <div className="text-xs font-bold text-slate-700">
                                        此批卡片種類（自動順編 <span className="font-mono text-indigo-600">{resolveInventoryPrefix(bulkCategory)}0001+</span>）
                                    </div>
                                    <Select value={bulkCategory} onValueChange={setBulkCategory}>
                                        <SelectTrigger className="h-8 w-32 bg-white border-slate-200 text-xs font-bold text-slate-900">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="z-[200] rounded-xl bg-white text-slate-900 border-slate-200 shadow-xl">
                                            {SPORT_CATEGORIES.filter(c => c !== '全部').map(c => (
                                                <SelectItem key={c} value={c} className="text-xs font-bold cursor-pointer">
                                                    {c}（{resolveInventoryPrefix(c)}）
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="p-3 bg-emerald-50 border border-emerald-200/60 rounded-xl flex items-center gap-2 text-xs text-emerald-800 font-bold">
                                    <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <span>系統將自動為此批上傳卡片帶入不重複 4 碼庫存編號與今日日期標籤。</span>
                                </div>
                                {selectedFiles.length > 0 && (
                                    <ScrollArea className="h-40 border rounded-2xl bg-slate-50 p-3 shadow-inner">
                                        <div className="space-y-1.5">
                                            {selectedFiles.map((file, idx) => (
                                                <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-100 text-xs shadow-sm">
                                                    <span className="truncate flex-1 mr-4 font-bold text-slate-700">{file.name}</span>
                                                    <button onClick={() => removeFile(idx)} className="text-slate-400 hover:text-red-500 transition-colors"><X className="h-4 w-4" /></button>
                                                </div>
                                            ))}
                                        </div>
                                    </ScrollArea>
                                )}
                            </div>
                        ) : (
                            <div className="py-10 text-center space-y-6">
                                <Loader2 className="h-12 w-12 animate-spin text-slate-900 mx-auto" />
                                <div className="space-y-2">
                                    <p className="font-black text-slate-900">正在處理第 {currentFileIndex} 張 / 共 {selectedFiles.length} 張</p>
                                    <Progress value={uploadProgress} className="h-2 w-64 mx-auto bg-slate-100" indicatorClassName="bg-slate-900" />
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter className="gap-3">
                        <Button variant="ghost" onClick={() => setIsOpen(false)} disabled={isUploading} className="font-bold">取消操作</Button>
                        <Button onClick={startBulkUpload} disabled={isUploading || selectedFiles.length === 0} className="px-10 font-black bg-slate-900 text-white rounded-xl shadow-xl hover:bg-slate-800">
                            {isUploading ? "系統上傳中..." : "確認開始上傳"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

export default function CardAreaManagementPage() {
  const params = useParams();
  const area = params.area as string;
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const auth = useAuth();
  const { toast } = useToast();

  const [historyCard, setHistoryCard] = useState<CardData | null>(null);
  const [isCardDialogOpen, setIsCardDialogOpen] = useState(false);
  const [currentCard, setCurrentCard] = useState<Partial<CardData>>({ 
    name: '', 
    category: '其他', 
    sellPrice: 10, 
    isSold: false, 
    dailyLimit: 0, 
    minLevel: '新手收藏家' 
  });
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSavingCard, setIsSavingCard] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [selectedBackFile, setSelectedBackFile] = useState<File | null>(null);
  const [backPreviewUrl, setBackPreviewUrl] = useState<string | null>(null);
  const [backUploadProgress, setBackUploadProgress] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [sportFilter, setSportFilter] = useState('全部');
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'assigned' | 'idle'>('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [creatorFilter, setCreatorFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date-desc');
  const [isGroupedByDate, setIsGroupedByDate] = useState(false);
  const [activeTab, setActiveTab] = useState('active');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchTerm(searchTerm), 150);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchTerm, sportFilter, assignmentFilter, creatorFilter, dateFilter, sortBy, activeTab, pageSize]);

  // 批量選取與移除相關狀態
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const selectedCardIdSet = useMemo(() => new Set(selectedCardIds), [selectedCardIds]);
  const [isBatchDeleteDialogOpen, setIsBatchDeleteDialogOpen] = useState(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);
  const [batchDeleteProgress, setBatchDeleteProgress] = useState(0);

  const {
    allCards,
    cardPools,
    bettingItems,
    luckBags,
    isLoading: isLoadingCards,
    isRefreshing,
    forceRefetch,
  } = useAdminCardsDataset(firestore);

  const hasLegacyCardsWithoutCreator = useMemo(() => {
    if (!allCards || allCards.length === 0) return false;
    return allCards.some((c: CardData) => !c.createdByName && !c.createdByEmail);
  }, [allCards]);

  const recentActivityLogs = useAdminCardCreatorLogs(firestore, hasLegacyCardsWithoutCreator);

  // 從操作日誌回溯早期尚未直接寫入 createdByName 欄位的卡片新增者
  const cardCreatorFallbackMap = useMemo(() => {
    const map = new Map<string, { name: string; email: string; role: string }>();
    if (!recentActivityLogs) return map;

    for (const log of recentActivityLogs) {
      if (log.targetCollection !== 'allCards') continue;
      const name = log.userName || (log.userEmail ? String(log.userEmail).split('@')[0] : '');
      const email = log.userEmail || '';
      const role = log.adminRoleLabel || '管理員';
      if (!name && !email) continue;

      if (log.operationType === 'create' && log.targetId && !map.has(log.targetId)) {
        map.set(log.targetId, { name: name || email, email, role });
      } else if (
        (log.operationType === 'batch' || ( Array.isArray(log.riskTags) && log.riskTags.includes('card_pool_create') )) &&
        Array.isArray(log.changes)
      ) {
        for (const c of log.changes) {
          if (typeof c?.field === 'string' && c.field.includes('.')) {
            const cardId = c.field.split('.')[0];
            if (cardId && !map.has(cardId)) {
              map.set(cardId, { name: name || email, email, role });
            }
          }
        }
      }
    }
    return map;
  }, [recentActivityLogs]);

  const resolveCardCreator = useMemo(() => {
    return (card?: Partial<CardData> | null): { key: string; name: string; email: string; role: string } | null => {
      if (!card) return null;
      if (card.createdByName || card.createdByEmail) {
        const email = (card.createdByEmail || '').trim();
        const name = (card.createdByName || (email ? email.split('@')[0] : '') || '管理員').trim();
        const key = (email || card.createdByUid || name).toLowerCase();
        return {
          key,
          name,
          email,
          role: card.createdByRole || '管理員',
        };
      }
      if (card.id && cardCreatorFallbackMap.has(card.id)) {
        const fb = cardCreatorFallbackMap.get(card.id)!;
        const key = (fb.email || fb.name).toLowerCase();
        return {
          key,
          name: fb.name,
          email: fb.email,
          role: fb.role,
        };
      }
      return null;
    };
  }, [cardCreatorFallbackMap]);

  const cardAssignmentMap = useMemo(() => {
    const map = new Map<string, { type: string, name: string }>();
    
    cardPools?.forEach((p: any) => {
        p.cards?.forEach((c: any) => {
            if (c?.cardId && (c.quantity ?? 0) > 0) {
                map.set(c.cardId, { type: 'cardPool', name: p.name || '卡池' });
            }
        });
        p.kujiTickets?.forEach((t: any) => {
            if (t?.cardId && !t.isDrawn) {
                map.set(t.cardId, { type: 'cardPool', name: p.name || '卡池' });
            }
        });
        const isLastPrizeClaimed = Boolean(p.lastPrizeClaimed || (p.remainingPacks !== undefined && p.remainingPacks <= 0 && (p.totalPacks ?? 0) > 0));
        if (p.lastPrizeCardId && !isLastPrizeClaimed) {
            map.set(p.lastPrizeCardId, { type: 'cardPool', name: (p.name || '卡池') + ' (最後賞)' });
        }
    });

    bettingItems?.forEach((item: any) => {
        const soldSet = new Set<string>(Array.isArray(item.soldCardIds) ? item.soldCardIds : []);
        item.allCardIds?.forEach((id: string) => {
            if (!soldSet.has(id)) {
                map.set(id, { type: 'betting', name: item.id || '競猜' });
            }
        });
    });

    luckBags?.forEach((bag: any) => {
        if (bag.status === '已開獎') return;
        if (bag.prizes?.first) map.set(bag.prizes.first, { type: 'luckyBag', name: bag.name || '福袋' });
        if (bag.prizes?.second) map.set(bag.prizes.second, { type: 'luckyBag', name: bag.name || '福袋' });
        if (bag.prizes?.third) map.set(bag.prizes.third, { type: 'luckyBag', name: bag.name || '福袋' });
        bag.otherPrizes?.forEach((p: any) => {
            if (p.cardId) map.set(p.cardId, { type: 'luckyBag', name: bag.name || '福袋' });
        });
    });

    return map;
  }, [cardPools, bettingItems, luckBags]);

  // 該區域全部原始卡片
  const drawnInPoolsIds = useMemo(() => {
    const set = new Set<string>();
    cardPools?.forEach((p: any) => {
      p.cards?.forEach((c: any) => {
        if (c?.cardId && (c.quantity ?? 0) <= 0) {
          set.add(c.cardId);
        }
      });
      p.kujiTickets?.forEach((t: any) => {
        if (t?.cardId && t.isDrawn) {
          set.add(t.cardId);
        }
      });
      if (p.lastPrizeCardId && (p.lastPrizeClaimed || (p.remainingPacks !== undefined && p.remainingPacks <= 0 && (p.totalPacks ?? 0) > 0))) {
        set.add(p.lastPrizeCardId);
      }
    });
    return set;
  }, [cardPools]);

  const hasSyncedDrawnRef = useRef(false);
  const hasMigratedRecycledRef = useRef(false);

  // 將舊版 isRecycled 或「已買回但仍卡在已售出」的卡片，自動回歸為未售出在庫並保留已買回次數紀錄
  useEffect(() => {
    if (!firestore || !allCards || allCards.length === 0 || hasMigratedRecycledRef.current) return;
    const toRestore = allCards.filter(c => c.id && shouldRestoreBuybackCard(c));
    hasMigratedRecycledRef.current = true;
    if (toRestore.length === 0) return;

    Promise.allSettled(
      toRestore.map(c =>
        updateDoc(doc(firestore, 'allCards', c.id!), {
          isSold: false,
          isRecycled: false,
          status: 'available',
          buybackCount: Math.max(1, Number(c.buybackCount || 0)),
        })
      )
    )
      .then(() => {
        patchAdminCardsBatchInCache(
          toRestore.map((c) => ({
            id: c.id!,
            patch: {
              isSold: false,
              isRecycled: false,
              status: 'available',
              buybackCount: Math.max(1, Number(c.buybackCount || 0)),
            },
          }))
        );
      })
      .catch(() => {});
  }, [firestore, allCards]);

  useEffect(() => {
    if (!firestore || !allCards || allCards.length === 0 || drawnInPoolsIds.size === 0 || hasSyncedDrawnRef.current) return;
    // 若卡片曾被買回釋放（status === 'available' 或 buybackCount > 0 或 isRecycled），不可被舊卡池紀錄覆寫回已抽出
    const toSync = allCards.filter(c => c.id && drawnInPoolsIds.has(c.id) && !c.isSold && !c.isRecycled && c.status !== 'available' && !(c.buybackCount && c.buybackCount > 0));
    hasSyncedDrawnRef.current = true;
    if (toSync.length === 0) return;

    Promise.allSettled(
      toSync.map(c =>
        updateDoc(doc(firestore, 'allCards', c.id!), {
          isSold: true,
          status: 'sold',
          soldVia: 'draw',
        })
      )
    )
      .then(() => {
        patchAdminCardsBatchInCache(
          toSync.map((c) => ({
            id: c.id!,
            patch: { isSold: true, status: 'sold', soldVia: 'draw' },
          }))
        );
      })
      .catch(() => {});
  }, [firestore, allCards, drawnInPoolsIds]);

  const [wishPackSourceIds, setWishPackSourceIds] = useState<Set<string> | null>(null);

  useEffect(() => {
    if (area !== 'wish-pack') return;
    const u = auth?.currentUser;
    if (!u) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await u.getIdToken();
        const res = await fetch('/api/admin/wish-pack', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (cancelled || !json?.success) return;
        const ids = new Set<string>();
        (Array.isArray(json.catalog) ? json.catalog : []).forEach((c: any) => {
          if (c?.sourceCardId && c.isActive && Number(c.stock || 0) > 0 && !c.occupiedByDrawPool) {
            ids.add(String(c.sourceCardId));
          }
        });
        (Array.isArray(json.sharedPools) ? json.sharedPools : []).forEach((s: any) => {
          if (
            s?.sourceCardId &&
            s.isActive &&
            !s.isPoints &&
            !s.occupiedByDrawPool &&
            (Number(s.stock ?? 0) === -1 || Number(s.stock || 0) > 0)
          ) {
            ids.add(String(s.sourceCardId));
          }
        });
        setWishPackSourceIds(ids);
      } catch {
        if (!cancelled) setWishPackSourceIds(new Set());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [area, auth]);

  const areaRawCards = useMemo(() => {
    if (!allCards) return [];
    let cards = allCards.map(c => {
      if (shouldRestoreBuybackCard(c)) {
        return {
          ...c,
          isSold: false,
          isRecycled: false,
          status: 'available',
          buybackCount: Math.max(1, Number(c.buybackCount || 0)),
        };
      }
      if (c.id && drawnInPoolsIds.has(c.id) && !c.isSold && c.status !== 'available' && !(c.buybackCount && c.buybackCount > 0)) {
        return { ...c, isSold: true };
      }
      return c;
    });
    const allCardIdSet = new Set(allCards.map(c => c.id));

    if (area === 'draw') {
        const activeDrawIds = getActiveDrawPoolCardIds(cardPools);
        cards = cards.filter(c => c.id && activeDrawIds.has(c.id));
    } else if (area === 'betting') {
        const ids = new Set<string>();
        bettingItems?.forEach(i => i.allCardIds?.forEach(id => {
            if (allCardIdSet.has(id)) ids.add(id);
        }));
        cards = cards.filter(c => ids.has(c.id!));
    } else if (area === 'lucky-bag') {
        const ids = new Set<string>();
        luckBags?.forEach(b => {
            if(b.prizes?.first && allCardIdSet.has(b.prizes.first)) ids.add(b.prizes.first);
            if(b.prizes?.second && allCardIdSet.has(b.prizes.second)) ids.add(b.prizes.second);
            if(b.prizes?.third && allCardIdSet.has(b.prizes.third)) ids.add(b.prizes.third);
            b.otherPrizes?.forEach(p => {
                if (allCardIdSet.has(p.cardId)) ids.add(p.cardId);
            });
        });
        cards = cards.filter(c => ids.has(c.id!));
    } else if (area === 'group-break') {
        cards = cards.filter(c => c.source === 'group-break');
    } else if (area === 'wish-pack') {
        if (wishPackSourceIds) {
            const activeDrawIds = getActiveDrawPoolCardIds(cardPools);
            cards = cards.filter(c => c.id && wishPackSourceIds.has(c.id) && !activeDrawIds.has(c.id));
        } else {
            cards = [];
        }
    }
    return cards;
  }, [allCards, area, cardPools, bettingItems, luckBags, drawnInPoolsIds, wishPackSourceIds]);

  // 區域庫存售出與未售出總價值統計
  const areaStatusCounts = useMemo(() => {
    let active = 0;
    let sold = 0;
    let activeValue = 0;
    areaRawCards.forEach(c => {
      if (c.isSold) {
        sold++;
      } else {
        active++;
        const price = Number(c.sellPrice || 0);
        if (Number.isFinite(price) && price > 0) {
          activeValue += price;
        }
      }
    });
    return { all: areaRawCards.length, active, sold, activeValue };
  }, [areaRawCards]);

  // 新增管理員統計（供下拉篩選器顯示每位管理員新增幾張卡）
  const creatorStats = useMemo(() => {
    const map = new Map<string, { key: string; name: string; email: string; count: number }>();
    let unrecordedCount = 0;

    areaRawCards.forEach((c) => {
      const info = resolveCardCreator(c);
      if (!info) {
        unrecordedCount += 1;
        return;
      }
      const existing = map.get(info.key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(info.key, {
          key: info.key,
          name: info.name,
          email: info.email,
          count: 1,
        });
      }
    });

    return {
      creators: Array.from(map.values()).sort((a, b) => b.count - a.count),
      unrecordedCount,
    };
  }, [areaRawCards, resolveCardCreator]);

  // 依「當前分區」計算日期統計，避免進入子分區時數字與實際卡片數不符
  const dateStats = useMemo(() => {
    let today = 0;
    let yesterday = 0;
    let last7Days = 0;
    let unrecorded = 0;
    const dateMap = new Map<string, number>();
    const sevenDaysAgo = subDays(startOfDay(new Date()), 6);

    areaRawCards.forEach(c => {
        const d = parseCardDate(c.createdAt);
        if (!d) {
            unrecorded++;
        } else {
            const dateStr = format(d, 'yyyy-MM-dd');
            dateMap.set(dateStr, (dateMap.get(dateStr) || 0) + 1);
            if (isToday(d)) today++;
            if (isYesterday(d)) yesterday++;
            if (isAfter(d, sevenDaysAgo)) last7Days++;
        }
    });

    const dateGroups = Array.from(dateMap.entries())
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => b.date.localeCompare(a.date));

    return { today, yesterday, last7Days, unrecorded, dateGroups };
  }, [areaRawCards]);

  // 異常盤點快篩與單筆刪除/放大預覽/行內改價/批次派發狀態
  const [auditFilter, setAuditFilter] = useState<'all' | 'no-code' | 'no-back' | 'low-price' | 'high-price' | 'duplicate' | 'stale-30d'>('all');
  const [cardToDelete, setCardToDelete] = useState<CardData | null>(null);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);
  const [lightboxCard, setLightboxCard] = useState<CardData | null>(null);
  const [lightboxSide, setLightboxSide] = useState<'front' | 'back'>('front');
  const [inlinePriceEdit, setInlinePriceEdit] = useState<{ id: string; value: string } | null>(null);
  const [isBatchUpdating, setIsBatchUpdating] = useState(false);
  const [batchCategory, setBatchCategory] = useState<string>('籃球');
  const [batchPriceInput, setBatchPriceInput] = useState<string>('');
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [dispatchTargetType, setDispatchTargetType] = useState<'pool' | 'betting'>('pool');
  const [dispatchTargetId, setDispatchTargetId] = useState<string>('');
  const [isDispatching, setIsDispatching] = useState(false);
  const [agentsList, setAgentsList] = useState<{ id: string; name: string; defaultConsignmentRate: number }[]>([]);

  useEffect(() => {
    if (!firestore) return;
    getDocs(collection(firestore, 'agents'))
      .then((snap) => {
        const list = snap.docs
          .map((d) => {
            const raw = (d.data() as any) || {};
            const r = Number(raw.defaultConsignmentRate);
            const rate = Number.isFinite(r) && r > 0 && r <= 1 ? r : Number.isFinite(r) && r > 1 && r <= 100 ? r / 100 : 0.9;
            return {
              id: d.id,
              name: String(raw.name || d.id),
              defaultConsignmentRate: rate,
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        setAgentsList(list);
      })
      .catch(() => {});
  }, [firestore]);

  // 計算重複庫存碼 / 重複認證碼的卡片 ID 集合（盤點防超賣健檢）
  const duplicateCardIdSet = useMemo(() => {
    const codeCounts = new Map<string, string[]>();
    const certCounts = new Map<string, string[]>();
    (areaRawCards || []).forEach((c) => {
      if (!c.id) return;
      const code = String(c.inventoryCode || '').trim().toUpperCase();
      if (code) {
        const arr = codeCounts.get(code) || [];
        arr.push(c.id);
        codeCounts.set(code, arr);
      }
      const cert = String((c as any).certNumber || '').trim().toUpperCase();
      if (cert) {
        const arr = certCounts.get(cert) || [];
        arr.push(c.id);
        certCounts.set(cert, arr);
      }
    });
    const dupIds = new Set<string>();
    codeCounts.forEach((ids) => { if (ids.length > 1) ids.forEach((id) => dupIds.add(id)); });
    certCounts.forEach((ids) => { if (ids.length > 1) ids.forEach((id) => dupIds.add(id)); });
    return dupIds;
  }, [areaRawCards]);

  // 批次直接派發勾選卡片至指定卡池或拼卡分類
  const handleDispatchSelectedCards = async () => {
    if (!firestore || selectedCardIds.length === 0 || !dispatchTargetId || isDispatching) return;
    const selectedCardsList = areaRawCards.filter((c) => c.id && selectedCardIdSet.has(c.id));
    if (selectedCardsList.length === 0) return;

    if (dispatchTargetType === 'betting') {
      const underPriced = selectedCardsList.filter((c) => Number(c.sellPrice || 0) < 300);
      if (underPriced.length > 0) {
        toast({
          variant: 'destructive',
          title: '⚠️ 拼卡專區卡片不可低於 300 鑽',
          description: `勾選的卡片中有 ${underPriced.length} 張低於 300 鑽，請先調價後再派發至拼卡專區。`,
        });
        return;
      }
    }

    setIsDispatching(true);
    try {
      if (dispatchTargetType === 'betting') {
        const betRef = doc(firestore, 'betting-items', dispatchTargetId);
        const snap = await getDoc(betRef);
        const batch = writeBatch(firestore);
        if (snap.exists()) {
          batch.update(betRef, {
            allCardIds: arrayUnion(...selectedCardIds),
            soldCardIds: arrayRemove(...selectedCardIds),
          });
        } else {
          batch.set(betRef, { allCardIds: selectedCardIds, soldCardIds: [] });
        }
        selectedCardIds.forEach((cid) => {
          batch.update(doc(firestore, 'allCards', cid), { isSold: false, status: 'available', bettingSpinCount: 0 });
        });
        await batch.commit();
        // 同步將派發至拼卡的卡片從許願池下架，嚴防一卡多賣
        if (auth?.currentUser) {
          const token = await auth.currentUser.getIdToken();
          await fetch('/api/admin/wish-pack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ target: 'delist_assigned_cards', cardIds: selectedCardIds }),
          }).catch(() => {});
        }
        invalidateAdminCardsCache();
        toast({ title: '派發至拼卡成功', description: `已將 ${selectedCardIds.length} 張卡片加入拼卡分類「${dispatchTargetId}」，並同步從許願池下架。` });
      } else {
        const poolRef = doc(firestore, 'cardPools', dispatchTargetId);
        const poolSnap = await getDoc(poolRef);
        if (!poolSnap.exists()) throw new Error('找不到目標卡池');
        const poolData = poolSnap.data() as any;
        if (poolData.enablePickNumber || (Array.isArray(poolData.kujiTickets) && poolData.kujiTickets.length > 0)) {
          throw new Error('此卡池為「一番賞挑號池」，無法直接批次追加卡片（以免破壞既有籤表與最後賞），請改至『抽卡管理』編輯重建籤表。');
        }
        const existingCards: any[] = Array.isArray(poolData.cards) ? [...poolData.cards] : [];
        const existingIds = new Set(existingCards.map((c: any) => c.cardId));
        let addedCount = 0;
        const addedCardIds: string[] = [];
        selectedCardsList.forEach((card) => {
          if (!card.id || existingIds.has(card.id)) return;
          existingCards.push({
            cardId: card.id,
            name: card.name,
            imageUrl: card.imageUrl || '',
            sellPrice: Number(card.sellPrice || 0),
            quantity: 1,
            rarity: 'common',
          });
          addedCardIds.push(card.id);
          addedCount++;
        });
        const nextRemaining = Number(poolData.remainingPacks || 0) + addedCount;
        const nextTotal = Number(poolData.totalPacks || 0) + addedCount;
        await updateDoc(poolRef, {
          cards: existingCards,
          remainingPacks: nextRemaining,
          totalPacks: nextTotal,
        });
        // 同步將派發至卡池的卡片從許願池下架，嚴防一卡多賣
        if (addedCardIds.length > 0 && auth?.currentUser) {
          const token = await auth.currentUser.getIdToken();
          await fetch('/api/admin/wish-pack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ target: 'delist_assigned_cards', cardIds: addedCardIds }),
          }).catch(() => {});
        }
        invalidateAdminCardsCache();
        toast({ title: '派發至卡池成功', description: `已將 ${addedCount} 張新卡片加入卡池「${poolData.name || dispatchTargetId}」，並同步從許願池下架。` });
      }
      setIsDispatchModalOpen(false);
      setSelectedCardIds([]);
      await forceRefetch();
    } catch (e: any) {
      toast({ variant: 'destructive', title: '派發失敗', description: e?.message || '請稍後再試' });
    } finally {
      setIsDispatching(false);
    }
  };

  // 一鍵匯出目前篩選結果為 CSV 盤點表（UTF-8 BOM，Excel 直接開啟不亂碼）
  const handleExportFilteredCsv = () => {
    if (filteredCards.length === 0) {
      toast({ variant: 'destructive', title: '目前沒有可匯出的卡片' });
      return;
    }
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = ['庫存碼', '卡片名稱', '分類', '等級', '售價(鑽)', '成本價', '狀態', '分配位置', '建立日期'];
    const rows = filteredCards.map((c) => {
      const d = parseCardDate(c.createdAt);
      const assigned = c.id ? cardAssignmentMap.get(c.id)?.name || '閒置' : '閒置';
      return [
        c.inventoryCode || '',
        c.name || '',
        c.category || '',
        (c as any).grade || 'RAW',
        Number(c.sellPrice || 0),
        Number((c as any).costPrice || 0),
        c.isSold ? '已售出/抽出' : '在庫中',
        assigned,
        d ? format(d, 'yyyy-MM-dd') : '',
      ].map(escapeCell).join(',');
    });
    const csvContent = '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cards_${area}_${format(new Date(), 'yyyyMMdd_HHmm')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast({ title: '已匯出 CSV 盤點表', description: `共匯出 ${filteredCards.length} 筆卡片資料。` });
  };

  const handleSaveInlinePrice = async (card: CardData, rawVal: string) => {
    setInlinePriceEdit(null);
    if (!firestore || !card.id) return;
    const nextPrice = Math.max(0, Math.round(Number(rawVal)));
    if (!Number.isFinite(nextPrice) || nextPrice === Number(card.sellPrice || 0)) return;
    try {
      await updateDoc(doc(firestore, 'allCards', card.id), { sellPrice: nextPrice });
      patchAdminCardInCache(card.id, { sellPrice: nextPrice });
      toast({ title: '售價已更新', description: `「${card.name}」調整為 ${nextPrice.toLocaleString()} 💎` });
    } catch {
      toast({ variant: 'destructive', title: '更新售價失敗' });
    }
  };

  const handleBatchPatchSelected = async (patch: Record<string, any>, label: string) => {
    if (!firestore || selectedCardIds.length === 0 || isBatchUpdating) return;
    setIsBatchUpdating(true);
    try {
      for (let i = 0; i < selectedCardIds.length; i += 400) {
        const chunk = selectedCardIds.slice(i, i + 400);
        const batch = writeBatch(firestore);
        for (const id of chunk) {
          batch.update(doc(firestore, 'allCards', id), patch);
        }
        await batch.commit();
      }
      patchAdminCardsBatchInCache(selectedCardIds.map((id) => ({ id, patch })));
      toast({ title: '批次更新完成', description: `已對 ${selectedCardIds.length} 張卡片套用「${label}」。` });
    } catch (e: any) {
      console.error(e);
      toast({ variant: 'destructive', title: '批次更新失敗', description: e?.message || '請稍後再試' });
    } finally {
      setIsBatchUpdating(false);
    }
  };

  const filteredCards = useMemo(() => {
    let cards = [...areaRawCards];
    
    // 售出狀態分頁篩選
    if (activeTab === 'active') {
        cards = cards.filter(c => !c.isSold);
    } else if (activeTab === 'sold') {
        cards = cards.filter(c => c.isSold);
    }
    // activeTab === 'all' 則保留全部卡片！

    // Search keyword（支援搜尋卡片名稱、庫存代碼、新增人員姓名或信箱，已套用 150ms 防抖）
    if (debouncedSearchTerm.trim()) {
        const kw = debouncedSearchTerm.trim().toLowerCase();
        cards = cards.filter(c => {
            if ((c.name || '').toLowerCase().includes(kw)) return true;
            if (c.inventoryCode && c.inventoryCode.toLowerCase().includes(kw)) return true;
            const creator = resolveCardCreator(c);
            if (creator && (creator.name.toLowerCase().includes(kw) || creator.email.toLowerCase().includes(kw))) {
                return true;
            }
            return false;
        });
    }
    
    // Category filter
    if (sportFilter !== '全部') cards = cards.filter(c => c.category === sportFilter);

    // 盤點異常快篩
    if (auditFilter === 'no-code') {
      cards = cards.filter(c => !c.inventoryCode || !String(c.inventoryCode).trim());
    } else if (auditFilter === 'no-back') {
      cards = cards.filter(c => !c.backImageUrl);
    } else if (auditFilter === 'low-price') {
      cards = cards.filter(c => Number(c.sellPrice || 0) <= 100);
    } else if (auditFilter === 'high-price') {
      cards = cards.filter(c => Number(c.sellPrice || 0) >= 5000);
    } else if (auditFilter === 'duplicate') {
      cards = cards.filter(c => Boolean(c.id) && duplicateCardIdSet.has(c.id!));
    } else if (auditFilter === 'stale-30d') {
      const cutoff = subDays(startOfDay(new Date()), 30);
      cards = cards.filter(c => {
        if (c.isSold) return false;
        const d = parseCardDate(c.createdAt);
        return d ? d < cutoff : false;
      });
    }

    // Assignment filter (已分配至卡池/福袋 vs 閒置中)
    if (assignmentFilter === 'assigned') {
        cards = cards.filter(c => cardAssignmentMap.has(c.id!));
    } else if (assignmentFilter === 'idle') {
        cards = cards.filter(c => !cardAssignmentMap.has(c.id!));
    }

    // Creator filter
    if (creatorFilter === 'unrecorded') {
        cards = cards.filter(c => !resolveCardCreator(c));
    } else if (creatorFilter !== 'all') {
        cards = cards.filter(c => resolveCardCreator(c)?.key === creatorFilter);
    }
    
    // Date filter
    if (dateFilter === 'today') {
        cards = cards.filter(c => {
            const d = parseCardDate(c.createdAt);
            return d ? isToday(d) : false;
        });
    } else if (dateFilter === 'yesterday') {
        cards = cards.filter(c => {
            const d = parseCardDate(c.createdAt);
            return d ? isYesterday(d) : false;
        });
    } else if (dateFilter === '7days') {
        const sevenDaysAgo = subDays(startOfDay(new Date()), 6);
        cards = cards.filter(c => {
            const d = parseCardDate(c.createdAt);
            return d ? isAfter(d, sevenDaysAgo) : false;
        });
    } else if (dateFilter === '30days') {
        const thirtyDaysAgo = subDays(startOfDay(new Date()), 29);
        cards = cards.filter(c => {
            const d = parseCardDate(c.createdAt);
            return d ? isAfter(d, thirtyDaysAgo) : false;
        });
    } else if (dateFilter === 'unrecorded') {
        cards = cards.filter(c => !parseCardDate(c.createdAt));
    } else if (dateFilter !== 'all') {
        // Specific date like '2026-08-27'
        cards = cards.filter(c => {
            const d = parseCardDate(c.createdAt);
            return d ? format(d, 'yyyy-MM-dd') === dateFilter : false;
        });
    }
    
    // Sorting
    return cards.sort((a, b) => {
        if (sortBy === 'date-desc') {
            const da = parseCardDate(a.createdAt)?.getTime() || 0;
            const db = parseCardDate(b.createdAt)?.getTime() || 0;
            if (da !== db) return db - da; // Newest first
            return (a.name || '').localeCompare(b.name || '');
        }
        if (sortBy === 'date-asc') {
            const da = parseCardDate(a.createdAt)?.getTime() || Infinity;
            const db = parseCardDate(b.createdAt)?.getTime() || Infinity;
            if (da !== db) return da - db; // Oldest first
            return (a.name || '').localeCompare(b.name || '');
        }
        if (sortBy === 'inventory-asc') {
            const codeA = a.inventoryCode?.trim() || '';
            const codeB = b.inventoryCode?.trim() || '';
            if (Boolean(codeA) !== Boolean(codeB)) return codeA ? -1 : 1;
            const cmp = codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
            return cmp !== 0 ? cmp : (a.name || '').localeCompare(b.name || '', 'zh-Hant');
        }
        if (sortBy === 'inventory-desc') {
            const codeA = a.inventoryCode?.trim() || '';
            const codeB = b.inventoryCode?.trim() || '';
            if (Boolean(codeA) !== Boolean(codeB)) return codeA ? -1 : 1;
            const cmp = codeB.localeCompare(codeA, undefined, { numeric: true, sensitivity: 'base' });
            return cmp !== 0 ? cmp : (a.name || '').localeCompare(b.name || '', 'zh-Hant');
        }
        if (sortBy === 'name-asc') {
            return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
        }
        if (sortBy === 'name-desc') {
            return (b.name || '').localeCompare(a.name || '', 'zh-Hant');
        }
        if (sortBy === 'category-asc') {
            const catDiff = (a.category || '').localeCompare(b.category || '', 'zh-Hant');
            return catDiff !== 0 ? catDiff : (b.sellPrice || 0) - (a.sellPrice || 0);
        }
        if (sortBy === 'category-desc') {
            const catDiff = (b.category || '').localeCompare(a.category || '', 'zh-Hant');
            return catDiff !== 0 ? catDiff : (b.sellPrice || 0) - (a.sellPrice || 0);
        }
        if (sortBy === 'assigned-desc') {
            const aName = cardAssignmentMap.get(a.id!)?.name || '';
            const bName = cardAssignmentMap.get(b.id!)?.name || '';
            if (Boolean(aName) !== Boolean(bName)) return aName ? -1 : 1;
            return aName.localeCompare(bName, 'zh-Hant');
        }
        if (sortBy === 'assigned-asc') {
            const aName = cardAssignmentMap.get(a.id!)?.name || '';
            const bName = cardAssignmentMap.get(b.id!)?.name || '';
            if (Boolean(aName) !== Boolean(bName)) return aName ? 1 : -1;
            return aName.localeCompare(bName, 'zh-Hant');
        }
        if (sortBy === 'status-asc') {
            const rank = (c: CardData) => (c.isSold ? 1 : 0);
            return rank(a) - rank(b);
        }
        if (sortBy === 'status-desc') {
            const rank = (c: CardData) => (c.isSold ? 1 : 0);
            return rank(b) - rank(a);
        }
        if (sortBy === 'price-desc') {
            return (b.sellPrice || 0) - (a.sellPrice || 0);
        }
        if (sortBy === 'price-asc') {
            return (a.sellPrice || 0) - (b.sellPrice || 0);
        }
        return 0;
    });
  }, [areaRawCards, resolveCardCreator, debouncedSearchTerm, sportFilter, assignmentFilter, creatorFilter, dateFilter, auditFilter, duplicateCardIdSet, sortBy, activeTab, cardAssignmentMap]);

  // 分頁切片（預設每頁 50 張，避免 300~1000+ 張同時掛載 DOM 與圖檔造成卡頓）
  const totalPages = Math.max(1, Math.ceil(filteredCards.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedCards = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredCards.slice(start, start + pageSize);
  }, [filteredCards, safeCurrentPage, pageSize]);

  // 統計各運動分類的卡片數量（供分類快捷膠囊顯示）
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { 全部: areaRawCards.length };
    SPORT_CATEGORIES.forEach(cat => { if (cat !== '全部') counts[cat] = 0; });
    areaRawCards.forEach(c => {
      const cat = c.category || '其他';
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [areaRawCards]);

  const toggleColumnSort = (ascKey: string, descKey: string, defaultToDesc = true) => {
    if (sortBy === descKey) setSortBy(ascKey);
    else if (sortBy === ascKey) setSortBy(descKey);
    else setSortBy(defaultToDesc ? descKey : ascKey);
  };

  const renderHeaderSortIcon = (ascKey: string, descKey: string) => {
    if (sortBy === ascKey) return <ArrowUp className="w-3 h-3 text-amber-600 shrink-0" />;
    if (sortBy === descKey) return <ArrowDown className="w-3 h-3 text-amber-600 shrink-0" />;
    return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-65 shrink-0" />;
  };

  // Grouped cards when date grouping mode is enabled (套用當前分頁切片保持流暢)
  const groupedCards = useMemo(() => {
    if (!isGroupedByDate) return [];
    
    const groupsMap = new Map<string, { title: string, date: string, isToday: boolean, isYesterday: boolean, cards: CardData[] }>();
    
    paginatedCards.forEach(card => {
        const d = parseCardDate(card.createdAt);
        let key = 'unrecorded';
        let title = '📦 歷史舊卡 / 未記錄日期';
        let date = '9999-99-99';
        let isTodayDate = false;
        let isYesterdayDate = false;

        if (d) {
            date = format(d, 'yyyy-MM-dd');
            key = date;
            if (isToday(d)) {
                title = `✨ 今日上傳 (${date})`;
                isTodayDate = true;
            } else if (isYesterday(d)) {
                title = `⏳ 昨日上傳 (${date})`;
                isYesterdayDate = true;
            } else {
                title = `📅 ${date}`;
            }
        }

        if (!groupsMap.has(key)) {
            groupsMap.set(key, { title, date, isToday: isTodayDate, isYesterday: isYesterdayDate, cards: [] });
        }
        groupsMap.get(key)!.cards.push(card);
    });

    return Array.from(groupsMap.values()).sort((a, b) => {
        if (a.date === '9999-99-99') return 1;
        if (b.date === '9999-99-99') return -1;
        return b.date.localeCompare(a.date);
    });
  }, [paginatedCards, isGroupedByDate]);

  const [isRotatingFront, setIsRotatingFront] = useState(false);
  const [isRotatingBack, setIsRotatingBack] = useState(false);

  // ✨ AI 強力去除貼紙工作台目標（支援編輯視窗內正／反面，或從卡片清單直接一鍵修圖覆蓋正／反面）
  const [stickerRemoverTarget, setStickerRemoverTarget] = useState<
    | { mode: 'edit-dialog'; side: 'front' | 'back'; src: string; title: string }
    | { mode: 'direct-card'; side: 'front' | 'back'; card: CardData; src: string; title: string }
    | null
  >(null);

  const handleApplyStickerRemoval = async (result: AiStickerRemoverResult) => {
    if (!stickerRemoverTarget) return;

    if (stickerRemoverTarget.mode === 'edit-dialog') {
      const side = stickerRemoverTarget.side;
      const file = new File([result.blob], `${side}-sticker-cleaned-${Date.now()}.png`, {
        type: result.blob.type || 'image/png',
      });
      const objectUrl = URL.createObjectURL(file);
      if (side === 'front') {
        setSelectedFile(file);
        setPreviewUrl((prev) => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return objectUrl;
        });
      } else {
        setSelectedBackFile(file);
        setBackPreviewUrl((prev) => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return objectUrl;
        });
      }
      toast({
        title: `✨ ${side === 'front' ? '正面' : '背面'}已完成 AI 強力去貼紙！`,
        description: '按下「儲存資產並同步資料庫」即可更新至全站。',
      });
      return;
    }

    // 直接對卡片總管既有卡片執行去貼紙並寫回 Firebase Storage + Firestore（支援正面與背面）
    const targetCard = stickerRemoverTarget.card;
    const targetSide = stickerRemoverTarget.side;
    if (!firestore || !targetCard.id) return;
    try {
      let uploadedUrl = '';
      if (storage) {
        try {
          const optimized = await compressImageToWebP(result.blob);
          const fileName = `P-Carder/cards/sticker-clean-${targetSide}-${uuidv4()}.webp`;
          const storageRefObj = ref(storage, fileName);
          const task = uploadBytesResumable(storageRefObj, optimized);
          uploadedUrl = await new Promise<string>((resolve, reject) => {
            task.on('state_changed', null, reject, () => {
              getDownloadURL(task.snapshot.ref).then(resolve).catch(reject);
            });
          });
        } catch (storageErr) {
          console.warn('Sticker clean storage upload fallback:', storageErr);
        }
      }
      if (!uploadedUrl) {
        uploadedUrl = result.dataUrl;
      }

      if (targetSide === 'back') {
        await updateDoc(doc(firestore, 'allCards', targetCard.id), {
          backImageUrl: uploadedUrl,
          hasRemovedBackSticker: true,
          updatedAt: serverTimestamp(),
        });
        patchAdminCardInCache(targetCard.id, { backImageUrl: uploadedUrl });
      } else {
        await updateDoc(doc(firestore, 'allCards', targetCard.id), {
          imageUrl: uploadedUrl,
          hasRemovedSticker: true,
          updatedAt: serverTimestamp(),
        });
        patchAdminCardInCache(targetCard.id, { imageUrl: uploadedUrl });
      }
      invalidateAdminCardsCache();
      toast({
        title: `🎉 ${targetSide === 'back' ? '背面' : '正面'} AI 強力去貼紙已直接覆蓋更新！`,
        description: `卡片「${targetCard.name}」的${targetSide === 'back' ? '背面' : '正面'}已更新為無貼紙版本。`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '儲存去貼紙圖片失敗',
        description: err?.message || '請稍後再試',
      });
      throw err;
    }
  };

  const rotateImageToFile = async (
    sourceUrl: string,
    deltaDeg: 90 | -90,
    fileName: string
  ): Promise<{ file: File; objectUrl: string; orientation: 'portrait' | 'landscape' }> => {
    const loadSrc =
      sourceUrl.startsWith('blob:') || sourceUrl.startsWith('data:') || sourceUrl.startsWith('/')
        ? sourceUrl
        : `/api/image-proxy?url=${encodeURIComponent(sourceUrl)}`;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('圖片載入失敗，無法旋轉'));
      el.src = loadSrc;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('無法讀取圖片尺寸');

    // ±90° 旋轉後寬高互換
    const canvas = document.createElement('canvas');
    canvas.width = h;
    canvas.height = w;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('瀏覽器不支援畫布旋轉');

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((deltaDeg * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('輸出旋轉圖片失敗'))),
        'image/jpeg',
        0.92
      );
    });

    const file = new File([blob], fileName, { type: 'image/jpeg' });
    const objectUrl = URL.createObjectURL(blob);
    const orientation: 'portrait' | 'landscape' = canvas.width > canvas.height ? 'landscape' : 'portrait';
    return { file, objectUrl, orientation };
  };

  const handleRotateEditImage = async (side: 'front' | 'back', deltaDeg: 90 | -90) => {
    const src = side === 'front' ? (previewUrl || currentCard.imageUrl) : (backPreviewUrl || currentCard.backImageUrl);
    if (!src) return;
    if (side === 'front') setIsRotatingFront(true);
    else setIsRotatingBack(true);

    try {
      const { file, objectUrl, orientation } = await rotateImageToFile(
        src,
        deltaDeg,
        `${side}-rotated-${Date.now()}.jpg`
      );
      if (side === 'front') {
        setSelectedFile(file);
        setPreviewUrl(prev => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return objectUrl;
        });
        setCurrentCard((prev) => ({ ...prev, orientation }));
      } else {
        setSelectedBackFile(file);
        setBackPreviewUrl(prev => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return objectUrl;
        });
      }
      toast({
        title: `${side === 'front' ? '正面' : '背面'}圖片已${deltaDeg > 0 ? '右轉' : '左轉'} 90°`,
        description:
          side === 'front'
            ? `已自動辨識為【${orientation === 'landscape' ? '橫向卡' : '直式卡'}】，按下「儲存資產」即同步更新全站。`
            : '按下「儲存資產」即同步更新至資料庫。',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '圖片旋轉失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      if (side === 'front') setIsRotatingFront(false);
      else setIsRotatingBack(false);
    }
  };

  const [privateVaultCodes, setPrivateVaultCodes] = useState<string[]>([]);

  useEffect(() => {
    if (!firestore) return;
    let cancelled = false;
    getDocs(collection(firestore, 'privateVaultCards'))
      .then((snap) => {
        if (cancelled) return;
        const codes: string[] = [];
        snap.forEach((d) => {
          const c = normalizeInventoryCode((d.data() as any)?.inventoryCode);
          if (c) codes.push(c);
        });
        setPrivateVaultCodes(codes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [firestore]);

  const allUsedInventoryCodes = useMemo(() => {
    const set = new Set<string>();
    (allCards || []).forEach((c) => {
      if (isEditMode && currentCard.id && c.id === currentCard.id) return;
      const code = normalizeInventoryCode(c.inventoryCode);
      if (code) set.add(code);
    });
    privateVaultCodes.forEach((code) => {
      if (code) set.add(code);
    });
    return set;
  }, [allCards, privateVaultCodes, isEditMode, currentCard.id]);

  const computeAutoCodeForCategory = (category: string, currentCode?: string | null, force = false) => {
    const normCurrent = normalizeInventoryCode(currentCode);
    const targetPrefix = resolveInventoryPrefix(category);
    if (!force && normCurrent) {
      const isAuto = isAutoSequentialInventoryCode(normCurrent);
      const hasConflict = allUsedInventoryCodes.has(normCurrent);
      const prefixMatches = new RegExp(`^${targetPrefix}\\d{4,}$`).test(normCurrent);
      if (!hasConflict && (!isAuto || prefixMatches)) {
        return normCurrent;
      }
    }
    return computeNextSequentialInventoryCode(category, allUsedInventoryCodes);
  };

  const currentCardCodeConflict = useMemo(
    () => findDuplicateInMemory(currentCard.inventoryCode, allCards, isEditMode ? currentCard.id : undefined),
    [currentCard.inventoryCode, allCards, isEditMode, currentCard.id]
  );

  const handleSaveCard = async () => {
    if (!firestore || isSavingCard) return;
    if (!currentCard.name?.trim()) {
      toast({ variant: "destructive", title: "請輸入卡片名稱", description: "卡片名稱不可為空白。" });
      return;
    }
    const normalizedCode = normalizeInventoryCode(currentCard.inventoryCode);
    setIsSavingCard(true);
    try {
        if (normalizedCode) {
          const conflicts = await findInventoryCodeConflicts(
            firestore,
            [
              {
                code: normalizedCode,
                excludeDocId: isEditMode ? currentCard.id : undefined,
                excludeCollection: 'allCards',
                label: currentCard.name,
              },
            ],
            { knownAllCards: allCards || [] }
          );
          if (conflicts.length > 0) {
            toast({
              variant: "destructive",
              title: "庫存編號重複，無法儲存",
              description: formatInventoryConflictSummary(conflicts),
            });
            setIsSavingCard(false);
            return;
          }
        }
        let imageUrl = currentCard.imageUrl || '';
        let backImageUrl = currentCard.backImageUrl || '';
        if (selectedFile) {
            if (storage) {
                try {
                    const storageRef = ref(storage, `P-Carder/cards/${uuidv4()}`);
                    const optimizedFront = await compressImageToWebP(selectedFile);
          const uploadTask = uploadBytesResumable(storageRef, optimizedFront);
                    imageUrl = await new Promise((resolve, reject) => {
                        uploadTask.on('state_changed', (s) => setUploadProgress((s.bytesTransferred / s.totalBytes) * 100), reject, () => getDownloadURL(uploadTask.snapshot.ref).then(resolve).catch(reject));
                    });
                } catch (storageErr) {
                    console.warn('Storage save card failed, falling back to dataUrl:', storageErr);
                }
            }
            if (!imageUrl || imageUrl === currentCard.imageUrl) {
                imageUrl = await new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result as string);
                    reader.onerror = () => resolve(currentCard.imageUrl || '');
                    reader.readAsDataURL(selectedFile);
                });
            }
        }
        if (selectedBackFile) {
            if (storage) {
                try {
                    const backStorageRef = ref(storage, `P-Carder/cards/${uuidv4()}-back`);
                    const optimizedBack = await compressImageToWebP(selectedBackFile);
          const backUploadTask = uploadBytesResumable(backStorageRef, optimizedBack);
                    backImageUrl = await new Promise((resolve, reject) => {
                        backUploadTask.on('state_changed', (s) => setBackUploadProgress((s.bytesTransferred / s.totalBytes) * 100), reject, () => getDownloadURL(backUploadTask.snapshot.ref).then(resolve).catch(reject));
                    });
                } catch (storageErr) {
                    console.warn('Storage save back card failed, falling back to dataUrl:', storageErr);
                }
            }
            if (!backImageUrl || backImageUrl === currentCard.backImageUrl) {
                backImageUrl = await new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result as string);
                    reader.onerror = () => resolve(currentCard.backImageUrl || '');
                    reader.readAsDataURL(selectedBackFile);
                });
            }
        }
        
        const nowIso = new Date().toISOString();
        const isProxyImg = (u?: string) => typeof u === 'string' && u.trim().startsWith('/api/wish-pack/card-image');
        const shouldSaveFrontImage = !isEditMode || Boolean(selectedFile) || (Boolean(imageUrl) && !isProxyImg(imageUrl));
        const shouldSaveBackImage = !isEditMode || Boolean(selectedBackFile) || (!isProxyImg(backImageUrl) && backImageUrl !== undefined);

        const cardData: any = { 
            inventoryCode: normalizedCode || null,
            orientation: currentCard.orientation || 'portrait',
            name: currentCard.name, 
            category: currentCard.category, 
            sellPrice: currentCard.sellPrice || 0, 
            ...(shouldSaveFrontImage ? { imageUrl } : {}),
            ...(shouldSaveBackImage ? { backImageUrl } : {}),
            isSold: currentCard.isSold || false, 
            isRecycled: currentCard.isRecycled || false,
            dailyLimit: Number(currentCard.dailyLimit || 0), 
            minLevel: currentCard.minLevel || '新手收藏家',
            agentId: currentCard.agentId || null,
            agentName: currentCard.agentName || null,
            consignmentPlan:
                currentCard.consignmentPlan === 'standard_cycle' || currentCard.consignmentPlan === 'flagship_rent'
                    ? currentCard.consignmentPlan
                    : null,
            consignmentRentCurrency:
                currentCard.consignmentPlan === 'flagship_rent'
                    ? (currentCard.consignmentRentCurrency === 'diamonds' ? 'diamonds' : 'cash')
                    : null,
            consignmentMonthlyRentRate:
                currentCard.consignmentPlan === 'flagship_rent'
                    ? (() => {
                          const r = Number(currentCard.consignmentMonthlyRentRate);
                          if (Number.isFinite(r) && r >= 0 && r <= 1) return Math.round(r * 10000) / 10000;
                          if (Number.isFinite(r) && r > 1 && r <= 100) return Math.round(r * 100) / 10000;
                          return currentCard.consignmentRentCurrency === 'diamonds' ? 0.02 : 0.015;
                      })()
                    : null,
            ...(currentCard.consignmentPlan === 'standard_cycle' || currentCard.consignmentPlan === 'flagship_rent'
                ? {
                      consignmentAgreedValue:
                          Number(currentCard.consignmentAgreedValue) > 0
                              ? Math.round(Number(currentCard.consignmentAgreedValue))
                              : Math.round(Number(currentCard.sellPrice || 0)),
                      consignmentPayoutRate: (() => {
                          const r = Number(currentCard.consignmentPayoutRate);
                          if (Number.isFinite(r) && r > 0 && r <= 1) return Math.round(r * 10000) / 10000;
                          if (Number.isFinite(r) && r > 1 && r <= 100) return Math.round(r * 100) / 10000;
                          const matchedAgent = agentsList.find((a) => a.id === currentCard.agentId);
                          return matchedAgent?.defaultConsignmentRate ?? 0.9;
                      })(),
                      consignmentStatus: currentCard.consignmentStatus || 'active',
                      consignmentNote: currentCard.consignmentNote?.trim() || '',
                  }
                : {
                      consignmentAgreedValue: null,
                      consignmentPayoutRate: null,
                      consignmentStatus: null,
                      consignmentNote: null,
                  }),
            ...(!isEditMode ? { createdAt: currentCard.createdAt || nowIso } : {}),
        };
        
        if (!isEditMode && area === 'group-break') { cardData.source = 'group-break'; cardData.isSold = true; }
        
        if (isEditMode && currentCard.id) {
            const prevCard = allCards?.find((c) => c.id === currentCard.id);
            await updateDoc(doc(firestore, 'allCards', currentCard.id), cardData);

            // 寫入卡片專屬異動履歷（列出實際變更欄位）
            const diffs: string[] = [];
            if (prevCard) {
                if ((prevCard.name || '') !== (cardData.name || '')) diffs.push(`名稱：「${prevCard.name}」→「${cardData.name}」`);
                if (Number(prevCard.sellPrice || 0) !== Number(cardData.sellPrice || 0)) diffs.push(`價值：${prevCard.sellPrice || 0} → ${cardData.sellPrice || 0} 鑽`);
                if ((prevCard.inventoryCode || '') !== (cardData.inventoryCode || '')) diffs.push(`庫存編號：${prevCard.inventoryCode || '未編號'} → ${cardData.inventoryCode || '未編號'}`);
                if ((prevCard.category || '') !== (cardData.category || '')) diffs.push(`分類：${prevCard.category} → ${cardData.category}`);
                if (Boolean(prevCard.isSold) !== Boolean(cardData.isSold)) diffs.push(`狀態：${prevCard.isSold ? '已抽出' : '在庫'} → ${cardData.isSold ? '已抽出' : '在庫'}`);
                if ((prevCard.imageUrl || '') !== (cardData.imageUrl || '') || (prevCard.backImageUrl || '') !== (cardData.backImageUrl || '')) diffs.push('更新卡片圖檔');
            }
            const adminLabel = auth?.currentUser?.displayName || auth?.currentUser?.email || '管理員';
            addDoc(collection(firestore, 'allCards', currentCard.id, 'history'), {
                type: 'admin_edit',
                title: '管理員編輯卡片資料',
                actorName: adminLabel,
                actorEmail: auth?.currentUser?.email || '',
                details: diffs.length > 0 ? diffs.join('；') : '管理員更新卡片設定',
                createdAt: serverTimestamp(),
            }).catch(() => {});

            patchAdminCardInCache(currentCard.id, cardData);
            toast({ title: "卡片已更新", description: `「${currentCard.name}」已儲存。` });
        } else {
            cardData.createdAt = nowIso;
            const createdRef = await addDoc(collection(firestore, 'allCards'), cardData);
            addAdminCardToCache({ id: createdRef.id, ...cardData });
            const adminLabel = auth?.currentUser?.displayName || auth?.currentUser?.email || '管理員';
            addDoc(collection(firestore, 'allCards', createdRef.id, 'history'), {
                type: 'admin_edit',
                title: '管理員建立新卡片',
                actorName: adminLabel,
                actorEmail: auth?.currentUser?.email || '',
                details: `建立卡片「${cardData.name}」（價值 ${Number(cardData.sellPrice || 0).toLocaleString()} 鑽，編號：${cardData.inventoryCode || '未編號'}）`,
                createdAt: serverTimestamp(),
            }).catch(() => {});
            toast({ title: "卡片已建立", description: `新卡片「${currentCard.name}」已上傳至系統。` });
        }

        setIsCardDialogOpen(false); 
        setUploadProgress(null); 
        setBackUploadProgress(null); 
        setSelectedFile(null); 
        setSelectedBackFile(null);
    } catch (e) { 
        console.error(e);
        toast({ variant: "destructive", title: "儲存失敗", description: "請檢查網絡連線或圖片上傳。" }); 
    } finally {
        setIsSavingCard(false);
    }
  };

  const handleToggleSold = async (card: CardData) => {
    if (!firestore || !card.id) return;
    try { 
        const newSold = !card.isSold;
        const updateData: any = {
            isSold: newSold,
            status: newSold ? 'sold' : 'available',
            ...(newSold ? { soldAt: serverTimestamp() } : {}),
        };
        if (!newSold) updateData.isRecycled = false;
        await updateDoc(doc(firestore, 'allCards', card.id), updateData);
        patchAdminCardInCache(card.id, {
            ...updateData,
            ...(newSold ? { soldAt: { seconds: Math.floor(Date.now() / 1000) } } : {}),
        });
        const adminLabel = auth?.currentUser?.displayName || auth?.currentUser?.email || '管理員';
        addDoc(collection(firestore, 'allCards', card.id, 'history'), {
            type: 'admin_status',
            title: '管理員切換庫存狀態',
            actorName: adminLabel,
            actorEmail: auth?.currentUser?.email || '',
            details: `手動將庫存狀態從「${card.isSold ? '已抽出' : '在庫可調用'}」切換為「${newSold ? '已抽出' : '在庫可調用'}」`,
            createdAt: serverTimestamp(),
        }).catch(() => {});
        toast({ title: '狀態已更新' }); 
    } catch (e) { console.error(e); toast({ variant: 'destructive' }); }
  };

  const handleDeleteCard = async (card: CardData) => {
    if (!firestore || !card.id || !storage) return;
    
    if (cardAssignmentMap.has(card.id)) {
        toast({ 
            variant: "destructive", 
            title: "無法刪除", 
            description: `此卡片目前已分配至「${cardAssignmentMap.get(card.id)?.name}」，請先從該處移除後再行刪除。` 
        });
        return;
    }

    try {
        if (card.imageUrl && card.imageUrl.includes('firebasestorage.googleapis.com')) {
            try { await deleteObject(ref(storage, card.imageUrl)); } catch (err) { console.error(err); }
        }
        if (card.backImageUrl && card.backImageUrl.includes('firebasestorage.googleapis.com')) {
            try { await deleteObject(ref(storage, card.backImageUrl)); } catch (err) { console.error(err); }
        }
        await deleteDoc(doc(firestore, 'allCards', card.id));
        // 同步清理該卡片在許願池（wish_catalog / wish_shared_pools）的殘留項目
        if (auth?.currentUser) {
          const token = await auth.currentUser.getIdToken();
          fetch('/api/admin/wish-pack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ target: 'delist_assigned_cards', cardIds: [card.id] }),
          }).catch(() => {});
        }
        removeAdminCardsFromCache([card.id]);
        setSelectedCardIds(prev => prev.filter(id => id !== card.id));
        toast({ title: "已自 Firebase 後台刪除卡片" });
    } catch (e) { toast({ variant: "destructive", title: "刪除失敗" }); }
  };

  // --- 批量選取與移除邏輯 ---
  const toggleSelectCard = (id: string) => {
    setSelectedCardIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredCards.map(c => c.id!).filter(Boolean);
    setSelectedCardIds(allFilteredIds);
  };

  const handleClearSelection = () => {
    setSelectedCardIds([]);
  };

  const handleToggleGroup = (cards: CardData[]) => {
    const groupIds = cards.map(c => c.id!).filter(Boolean);
    const allSelected = groupIds.length > 0 && groupIds.every(id => selectedCardIds.includes(id));
    if (allSelected) {
      setSelectedCardIds(prev => prev.filter(id => !groupIds.includes(id)));
    } else {
      setSelectedCardIds(prev => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  const selectedCardsList = useMemo(() => {
    if (!allCards) return [];
    const idSet = new Set(selectedCardIds);
    return allCards.filter(c => c.id && idSet.has(c.id));
  }, [allCards, selectedCardIds]);

  const assignedSelectedCards = useMemo(() => {
    return selectedCardsList.filter(c => cardAssignmentMap.has(c.id!));
  }, [selectedCardsList, cardAssignmentMap]);

  const deletableSelectedCards = useMemo(() => {
    return selectedCardsList.filter(c => !cardAssignmentMap.has(c.id!));
  }, [selectedCardsList, cardAssignmentMap]);

  const handleExecuteBatchDelete = async () => {
    if (!firestore || deletableSelectedCards.length === 0) return;
    setIsBatchDeleting(true);
    setBatchDeleteProgress(0);

    try {
      const total = deletableSelectedCards.length;

      // 1. 同步從 Firebase Storage 受控併發刪除雲端圖片檔案（每批 10 張卡片加速清理）
      const STORAGE_CONCURRENCY = 10;
      for (let i = 0; i < deletableSelectedCards.length; i += STORAGE_CONCURRENCY) {
        const chunk = deletableSelectedCards.slice(i, i + STORAGE_CONCURRENCY);
        if (storage) {
          const deleteTasks: Promise<unknown>[] = [];
          for (const card of chunk) {
            if (card.imageUrl && card.imageUrl.includes('firebasestorage.googleapis.com')) {
              deleteTasks.push(deleteObject(ref(storage, card.imageUrl)).catch(() => {}));
            }
            if (card.backImageUrl && card.backImageUrl.includes('firebasestorage.googleapis.com')) {
              deleteTasks.push(deleteObject(ref(storage, card.backImageUrl)).catch(() => {}));
            }
          }
          if (deleteTasks.length > 0) {
            await Promise.allSettled(deleteTasks);
          }
        }
        setBatchDeleteProgress(Math.round((Math.min(i + chunk.length, total) / total) * 50));
      }

      // 2. 批次從 Firestore 刪除 (分批 400 筆為一個 batch 避免超過 500 筆上限)
      const BATCH_SIZE = 400;
      for (let i = 0; i < deletableSelectedCards.length; i += BATCH_SIZE) {
        const chunk = deletableSelectedCards.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(firestore);
        chunk.forEach(card => {
          batch.delete(doc(firestore, 'allCards', card.id!));
        });
        await batch.commit();
        setBatchDeleteProgress(50 + Math.round(((i + chunk.length) / total) * 50));
      }

      toast({
        title: "批量移除成功",
        description: `已成功自 Firebase 資料庫與雲端存儲永久移除 ${deletableSelectedCards.length} 張卡片！${assignedSelectedCards.length > 0 ? ` (已保護並保留 ${assignedSelectedCards.length} 張使用中的卡片)` : ''}`
      });

      removeAdminCardsFromCache(deletableSelectedCards.map(c => c.id!).filter(Boolean));
      setSelectedCardIds([]);
      setIsBatchDeleteDialogOpen(false);
    } catch (err: any) {
      console.error('Batch delete failed:', err);
      toast({
        variant: "destructive",
        title: "批量移除失敗",
        description: err?.message || "請檢查權限或網絡連線。"
      });
    } finally {
      setIsBatchDeleting(false);
      setBatchDeleteProgress(0);
    }
  };

  return (
    <div className="space-y-8 text-slate-900">
        {/* Header section */}
        <div className="flex flex-col xl:flex-row justify-between xl:items-center gap-4">
            <div>
                <button onClick={() => router.push('/admin/cards')} className="flex items-center gap-2 mb-2 text-slate-500 hover:text-slate-900 transition-colors text-sm font-black uppercase tracking-widest">
                    <ArrowLeft className="h-4 w-4" /> 返回區域選擇
                </button>
                <div className="flex items-center gap-3">
                    <h1 className="text-3xl font-black tracking-tight">
                        {AREA_NAMES[area] || '區域管理'}
                    </h1>
                    <Badge className="bg-slate-900 text-white font-code px-3 text-xs">{filteredCards.length} ITEMS</Badge>
                </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-3">
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => forceRefetch()}
                    disabled={isRefreshing}
                    className="h-10 rounded-xl border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50"
                >
                    <RefreshCw className={cn("mr-2 h-4 w-4", isRefreshing && "animate-spin")} />
                    {isRefreshing ? '同步中...' : '重新整理'}
                </Button>
                {selectedCardIds.length > 0 && (
                    <Button 
                        onClick={() => setIsBatchDeleteDialogOpen(true)}
                        className="h-10 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-600/30 flex items-center gap-1.5 animate-pulse"
                    >
                        <Trash2 className="h-4 w-4" />
                        <span>批量移除 ({selectedCardIds.length})</span>
                    </Button>
                )}
            </div>
        </div>

        {/* 批量操作工具條 (當有選取卡片時顯著浮現) */}
        {selectedCardIds.length > 0 && (
            <div className="sticky top-4 z-40 p-3 sm:p-4 rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-800 flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center text-xs shadow-md">
                        {selectedCardIds.length}
                    </div>
                    <div>
                        <p className="font-black text-sm">已勾選 {selectedCardIds.length} 張卡片資產</p>
                        <p className="text-[11px] text-slate-400">
                            其中 {deletableSelectedCards.length} 張可安全移除{assignedSelectedCards.length > 0 ? `，${assignedSelectedCards.length} 張已分配使用中（將自動保護排除）` : ''}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Select value={batchCategory} onValueChange={setBatchCategory}>
                        <SelectTrigger className="h-8 w-[96px] bg-slate-800 border-slate-700 text-xs font-bold text-white rounded-lg">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="light bg-white text-slate-900 border-slate-200">
                            {['籃球', '棒球', '足球', '美足', 'Marvel', 'Disney', '女孩卡', '女優', 'TCG', '其他'].map((c: string) => (
                                <SelectItem key={c} value={c} className="text-xs font-bold">{c}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button
                        size="sm"
                        disabled={isBatchUpdating}
                        onClick={() => handleBatchPatchSelected({ category: batchCategory }, `分類改為 ${batchCategory}`)}
                        className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300"
                    >
                        套用分類
                    </Button>
                    <div className="flex items-center gap-1">
                        <Input
                            type="number"
                            min={0}
                            placeholder="批次價"
                            value={batchPriceInput}
                            onChange={(e) => setBatchPriceInput(e.target.value)}
                            className="h-8 w-20 bg-slate-800 border-slate-700 text-xs font-mono text-white rounded-lg"
                        />
                        <Button
                            size="sm"
                            disabled={isBatchUpdating || !batchPriceInput.trim()}
                            onClick={() => {
                                const p = Math.max(0, Math.round(Number(batchPriceInput)));
                                if (!Number.isFinite(p)) return;
                                handleBatchPatchSelected({ sellPrice: p }, `售價改為 ${p.toLocaleString()} 💎`);
                                setBatchPriceInput('');
                            }}
                            className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-cyan-300"
                        >
                            改價
                        </Button>
                    </div>
                    <Button
                        size="sm"
                        disabled={isBatchUpdating}
                        onClick={() => {
                            setDispatchTargetType('pool');
                            setDispatchTargetId(cardPools?.[0]?.id || '');
                            setIsDispatchModalOpen(true);
                        }}
                        className="h-8 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black"
                    >
                        派發至卡池/拼卡
                    </Button>
                    <Button
                        size="sm"
                        disabled={isBatchUpdating}
                        onClick={() => handleBatchPatchSelected({ isSold: false, status: 'available' }, '設為在庫中')}
                        className="h-8 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-bold text-white"
                    >
                        設在庫
                    </Button>
                    <Button
                        size="sm"
                        disabled={isBatchUpdating}
                        onClick={() => handleBatchPatchSelected({ isSold: true, status: 'sold' }, '設為已抽出')}
                        className="h-8 px-2.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-xs font-bold text-white"
                    >
                        設已抽出
                    </Button>
                    <Button 
                        size="sm" 
                        variant="ghost" 
                        onClick={handleSelectAllFiltered}
                        className="text-xs text-slate-300 hover:text-white hover:bg-slate-800 h-8"
                    >
                        全選當前篩選 ({filteredCards.length})
                    </Button>
                    <Button 
                        size="sm" 
                        variant="ghost" 
                        onClick={handleClearSelection}
                        className="text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-800 h-8"
                    >
                        清空選取
                    </Button>
                    <Button 
                        size="sm" 
                        onClick={() => setIsBatchDeleteDialogOpen(true)}
                        className="h-8 px-3.5 rounded-lg font-black bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30 flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>批量移除 ({selectedCardIds.length})</span>
                    </Button>
                </div>
            </div>
        )}

        {/* Filter Toolbar */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
                {/* Search & Selectors */}
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
                    <div className="relative w-full sm:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input 
                            placeholder="搜尋卡片名稱或新增人員..." 
                            className="pl-10 h-10 bg-slate-50 border-slate-200 rounded-xl shadow-inner font-bold text-slate-900 text-xs" 
                            value={searchTerm} 
                            onChange={(e) => setSearchTerm(e.target.value)} 
                        />
                    </div>

                    <Select value={sportFilter} onValueChange={setSportFilter}>
                        <SelectTrigger className="w-[120px] h-10 bg-slate-50 border-slate-200 rounded-xl font-bold text-slate-700 text-xs">
                            <SelectValue placeholder="所有分類" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                            {SPORT_CATEGORIES.map(c => <SelectItem key={c} value={c} className="font-bold text-xs">{c}</SelectItem>)}
                        </SelectContent>
                    </Select>

                    {/* Date filter dropdown */}
                    <Select value={dateFilter} onValueChange={setDateFilter}>
                        <SelectTrigger className={cn(
                            "w-[170px] h-10 border rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors",
                            dateFilter !== 'all' 
                                ? "bg-emerald-50 border-emerald-300 text-emerald-800 shadow-sm" 
                                : "bg-slate-50 border-slate-200 text-slate-700"
                        )}>
                            <CalendarDays className={cn("w-3.5 h-3.5", dateFilter !== 'all' ? "text-emerald-600" : "text-slate-400")} />
                            <SelectValue placeholder="📅 日期篩選" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl max-h-72">
                            <SelectItem value="all" className="font-bold text-xs">全部上傳日期 ({allCards?.length || 0})</SelectItem>
                            <SelectItem value="today" className="font-bold text-xs text-emerald-700">✨ 今日上傳 ({dateStats.today})</SelectItem>
                            <SelectItem value="yesterday" className="font-bold text-xs text-blue-700">⏳ 昨日上傳 ({dateStats.yesterday})</SelectItem>
                            <SelectItem value="7days" className="font-bold text-xs">📅 最近 7 天 ({dateStats.last7Days})</SelectItem>
                            <SelectItem value="30days" className="font-bold text-xs">📅 最近 30 天</SelectItem>
                            
                            {dateStats.dateGroups.length > 0 && (
                                <div className="border-t border-slate-100 my-1 px-2 py-1 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    依具體上傳日期
                                </div>
                            )}
                            {dateStats.dateGroups.map(g => (
                                <SelectItem key={g.date} value={g.date} className="font-bold text-xs pl-4">
                                    {g.date} ({g.count} 張)
                                </SelectItem>
                            ))}

                            <div className="border-t border-slate-100 my-1" />
                            <SelectItem value="unrecorded" className="font-bold text-xs text-slate-500">📦 歷史舊卡 / 未標記日期 ({dateStats.unrecorded})</SelectItem>
                        </SelectContent>
                    </Select>

                    {/* Creator filter dropdown */}
                    <Select value={creatorFilter} onValueChange={setCreatorFilter}>
                        <SelectTrigger className={cn(
                            "w-[175px] h-10 border rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors",
                            creatorFilter !== 'all'
                                ? "bg-indigo-50 border-indigo-300 text-indigo-800 shadow-sm"
                                : "bg-slate-50 border-slate-200 text-slate-700"
                        )}>
                            <UserCheck className={cn("w-3.5 h-3.5 shrink-0", creatorFilter !== 'all' ? "text-indigo-600" : "text-slate-400")} />
                            <SelectValue placeholder="新增人員篩選" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl max-h-72">
                            <SelectItem value="all" className="font-bold text-xs">
                                全部新增人員 ({areaRawCards.length})
                            </SelectItem>
                            {creatorStats.creators.map((creator) => (
                                <SelectItem key={creator.key} value={creator.key} className="font-bold text-xs">
                                    {creator.name} ({creator.count} 張)
                                </SelectItem>
                            ))}
                            {creatorStats.unrecordedCount > 0 && (
                                <SelectItem value="unrecorded" className="font-bold text-xs text-slate-500">
                                    早期舊卡 / 未標記人員 ({creatorStats.unrecordedCount})
                                </SelectItem>
                            )}
                        </SelectContent>
                    </Select>

                    {/* Assignment filter dropdown */}
                    <Select value={assignmentFilter} onValueChange={(v) => setAssignmentFilter(v as any)}>
                        <SelectTrigger className={cn(
                            "w-[140px] h-10 border rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors",
                            assignmentFilter !== 'all'
                                ? "bg-amber-50 border-amber-300 text-amber-800 shadow-sm"
                                : "bg-slate-50 border-slate-200 text-slate-700"
                        )}>
                            <SelectValue placeholder="分配狀態" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                            <SelectItem value="all" className="font-bold text-xs">全部位置</SelectItem>
                            <SelectItem value="idle" className="font-bold text-xs">📦 閒置未分配</SelectItem>
                            <SelectItem value="assigned" className="font-bold text-xs">🎯 已分配至卡池／福袋</SelectItem>
                        </SelectContent>
                    </Select>

                    {/* Sorting selector */}
                    <Select value={sortBy} onValueChange={setSortBy}>
                        <SelectTrigger className="w-[175px] h-10 bg-slate-50 border-slate-200 rounded-xl font-bold text-slate-700 text-xs flex items-center gap-1.5">
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                            <SelectValue placeholder="排序方式" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                            <SelectItem value="date-desc" className="font-bold text-xs">⚡ 最新上傳優先</SelectItem>
                            <SelectItem value="date-asc" className="font-bold text-xs">⏱️ 最早上傳優先</SelectItem>
                            <SelectItem value="price-desc" className="font-bold text-xs">💎 價值：高至低</SelectItem>
                            <SelectItem value="price-asc" className="font-bold text-xs">💎 價值：低至高</SelectItem>
                            <SelectItem value="category-asc" className="font-bold text-xs">🏷️ 運動分類排序</SelectItem>
                            <SelectItem value="assigned-desc" className="font-bold text-xs">🎯 已分配優先</SelectItem>
                            <SelectItem value="assigned-asc" className="font-bold text-xs">📦 閒置中優先</SelectItem>
                            <SelectItem value="name-asc" className="font-bold text-xs">🔤 卡片名稱 (A → Z)</SelectItem>
                            <SelectItem value="name-desc" className="font-bold text-xs">🔤 卡片名稱 (Z → A)</SelectItem>
                            <SelectItem value="inventory-asc" className="font-bold text-xs">🔢 庫存編號 (小 → 大)</SelectItem>
                            <SelectItem value="inventory-desc" className="font-bold text-xs">🔢 庫存編號 (大 → 小)</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {/* View toggle (Group by date vs standard list) */}
                <div className="flex items-center gap-2">
                    <Button 
                        variant={isGroupedByDate ? "default" : "outline"} 
                        size="sm"
                        onClick={() => setIsGroupedByDate(!isGroupedByDate)}
                        className={cn(
                            "h-10 rounded-xl font-black text-xs transition-all",
                            isGroupedByDate 
                                ? "bg-slate-900 text-white shadow-md" 
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        )}
                    >
                        {isGroupedByDate ? <LayoutGrid className="mr-1.5 h-4 w-4 text-emerald-400" /> : <LayoutList className="mr-1.5 h-4 w-4" />}
                        {isGroupedByDate ? "日期分組中" : "依日期分組"}
                    </Button>
                </div>
            </div>

            {/* 運動分類快捷膠囊列 */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
                <span className="text-[11px] font-black uppercase text-slate-400 mr-1">
                    分類篩選：
                </span>
                {SPORT_CATEGORIES.map((cat) => (
                    <button
                        key={cat}
                        type="button"
                        onClick={() => setSportFilter(cat)}
                        className={cn(
                            "px-2.5 py-1 rounded-lg font-bold transition-all text-xs tabular-nums",
                            sportFilter === cat
                                ? "bg-slate-900 text-white shadow-sm"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        )}
                    >
                        {cat} ({categoryCounts[cat] || 0})
                    </button>
                ))}
            </div>

            {/* Quick date filter chips */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-[11px] font-black uppercase text-slate-400 mr-1 flex items-center gap-1">
                    <Filter className="w-3 h-3" /> 日期快捷：
                </span>
                <button 
                    onClick={() => setDateFilter('all')}
                    className={cn(
                        "px-2.5 py-1 rounded-lg font-bold transition-all text-xs",
                        dateFilter === 'all' 
                            ? "bg-slate-900 text-white shadow-sm" 
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                >
                    全部 ({areaRawCards.length})
                </button>
                <div className="h-4 w-px bg-slate-200 mx-0.5 hidden sm:block" />
                {[
                  { id: 'no-code', label: '未填編號' },
                  { id: 'no-back', label: '缺背面圖' },
                  { id: 'low-price', label: '價格 ≤ 100' },
                  { id: 'high-price', label: '高價 ≥ 5,000' },
                  { id: 'duplicate', label: `重複編號 (${duplicateCardIdSet.size})` },
                  { id: 'stale-30d', label: '滯銷 ≥ 30 天' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAuditFilter((prev) => (prev === f.id ? 'all' : (f.id as any)))}
                    className={cn(
                      'px-2.5 py-1 rounded-lg font-bold transition-all text-xs cursor-pointer',
                      auditFilter === f.id
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200/70'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleExportFilteredCsv}
                  className="px-2.5 py-1 rounded-lg font-bold transition-all text-xs cursor-pointer bg-slate-900 hover:bg-slate-800 text-amber-300 ml-auto"
                >
                  匯出 CSV ({filteredCards.length})
                </button>
                <button 
                    onClick={() => setDateFilter('today')}
                    className={cn(
                        "px-2.5 py-1 rounded-lg font-bold transition-all text-xs flex items-center gap-1",
                        dateFilter === 'today' 
                            ? "bg-emerald-600 text-white shadow-sm" 
                            : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/50"
                    )}
                >
                    <Sparkles className="w-3 h-3" /> 今日上傳 ({dateStats.today})
                </button>
                <button 
                    onClick={() => setDateFilter('yesterday')}
                    className={cn(
                        "px-2.5 py-1 rounded-lg font-bold transition-all text-xs flex items-center gap-1",
                        dateFilter === 'yesterday' 
                            ? "bg-blue-600 text-white shadow-sm" 
                            : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/50"
                    )}
                >
                    <Clock className="w-3 h-3" /> 昨日上傳 ({dateStats.yesterday})
                </button>
                <button 
                    onClick={() => setDateFilter('7days')}
                    className={cn(
                        "px-2.5 py-1 rounded-lg font-bold transition-all text-xs",
                        dateFilter === '7days' 
                            ? "bg-purple-600 text-white shadow-sm" 
                            : "bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200/50"
                    )}
                >
                    最近7天 ({dateStats.last7Days})
                </button>

                {(dateFilter !== 'all' || creatorFilter !== 'all' || sportFilter !== '全部' || assignmentFilter !== 'all' || Boolean(searchTerm.trim())) && (
                    <button 
                        onClick={() => { setDateFilter('all'); setCreatorFilter('all'); setSearchTerm(''); setSportFilter('全部'); setAssignmentFilter('all'); }}
                        className="ml-auto text-[11px] font-bold text-slate-400 hover:text-slate-700 flex items-center gap-1 underline"
                    >
                        <RotateCcw className="w-3 h-3" /> 重設所有篩選
                    </button>
                )}
            </div>
        </div>

        {/* Tabs for inventory status + Unsold total value */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <TabsList className="bg-slate-200/50 p-1 rounded-2xl h-12 w-fit border border-slate-200 shadow-inner flex flex-wrap gap-1">
                    <TabsTrigger value="active" className="rounded-xl px-5 sm:px-6 font-black text-xs data-[state=active]:bg-white data-[state=active]:shadow-md flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        未售出 (在庫)
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-emerald-50 text-emerald-700 font-code font-bold">
                            {areaStatusCounts.active}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="sold" className="rounded-xl px-5 sm:px-6 font-black text-xs data-[state=active]:bg-white data-[state=active]:shadow-md flex items-center gap-1.5">
                        已售出 / 已抽出
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-slate-100 text-slate-700 font-code font-bold">
                            {areaStatusCounts.sold}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="all" className="rounded-xl px-5 sm:px-6 font-black text-xs data-[state=active]:bg-white data-[state=active]:shadow-md flex items-center gap-1.5">
                        全部資產
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-slate-900 text-white font-code font-bold">
                            {areaStatusCounts.all}
                        </Badge>
                    </TabsTrigger>
                </TabsList>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-slate-900 text-white border border-amber-300/40 shadow-sm">
                        <span className="text-[11px] font-bold text-amber-200">未售出總價值</span>
                        <span className="text-base sm:text-lg font-black font-code text-amber-300 tabular-nums">
                            NT$ {areaStatusCounts.activeValue.toLocaleString()}
                        </span>
                        <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                            ({areaStatusCounts.active.toLocaleString()} 張)
                        </span>
                    </div>
                    {(dateFilter !== 'all' || creatorFilter !== 'all' || sportFilter !== '全部' || assignmentFilter !== 'all' || Boolean(searchTerm.trim())) && (() => {
                        const filteredUnsoldValue = filteredCards.reduce((sum, c) => {
                            if (c.isSold) return sum;
                            const p = Number(c.sellPrice || 0);
                            return sum + (Number.isFinite(p) && p > 0 ? p : 0);
                        }, 0);
                        const filteredUnsoldCount = filteredCards.filter(c => !c.isSold).length;
                        return (
                            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                                <span className="text-[11px] font-bold text-emerald-700">篩選未售出</span>
                                <span className="text-sm font-black font-code tabular-nums">
                                    NT$ {filteredUnsoldValue.toLocaleString()}
                                </span>
                                <span className="text-[11px] font-bold text-emerald-700/80 tabular-nums">
                                    ({filteredUnsoldCount} 張)
                                </span>
                            </div>
                        );
                    })()}
                </div>
            </div>

            {/* GROUPED BY DATE VIEW */}
            {isGroupedByDate ? (
                <div className="space-y-6">
                    {isLoadingCards ? (
                        Array.from({length: 3}).map((_, i) => <Skeleton key={i} className="h-36 w-full rounded-3xl" />)
                    ) : groupedCards.length === 0 ? (
                        <div className="bg-white border border-slate-200 rounded-3xl p-16 text-center text-slate-400 font-bold">
                            <Archive className="h-10 w-10 opacity-20 mx-auto mb-3" />
                            目前此條件下沒有卡片資產
                        </div>
                    ) : (
                        groupedCards.map((group) => (
                            <div key={group.date} className="bg-white border border-slate-200/90 rounded-3xl overflow-hidden shadow-sm">
                                {/* Group header banner */}
                                <div className={cn(
                                    "px-6 py-3.5 flex items-center justify-between border-b",
                                    group.isToday 
                                        ? "bg-emerald-50/80 border-emerald-200/60" 
                                        : (group.isYesterday ? "bg-blue-50/70 border-blue-200/50" : "bg-slate-50 border-slate-200")
                                )}>
                                    <div className="flex items-center gap-3">
                                        <div className={cn(
                                            "p-1.5 rounded-lg",
                                            group.isToday ? "bg-emerald-500 text-white" : (group.isYesterday ? "bg-blue-500 text-white" : "bg-slate-200 text-slate-700")
                                        )}>
                                            <Calendar className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                                                {group.title}
                                                {group.isToday && (
                                                    <span className="px-2 py-0.5 bg-emerald-600 text-white text-[10px] rounded-full font-black uppercase tracking-wider animate-pulse">
                                                        NEW 今日
                                                    </span>
                                                )}
                                            </h3>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button 
                                            size="sm" 
                                            variant="ghost" 
                                            onClick={() => handleToggleGroup(group.cards)}
                                            className="h-7 px-2.5 text-[11px] font-bold text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg border border-slate-200/60 shadow-2xs"
                                        >
                                            {group.cards.length > 0 && group.cards.every(c => selectedCardIds.includes(c.id!)) ? "取消此日全選" : `全選此日 (${group.cards.length})`}
                                        </Button>
                                        <Badge variant="secondary" className="font-code font-bold bg-white text-slate-800 border border-slate-200 shadow-sm">
                                            {group.cards.length} 張卡片
                                        </Badge>
                                    </div>
                                </div>

                                {/* Group cards grid */}
                                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
                                    {group.cards.map((card) => {
                                        const dateBadge = formatCardDateBadge(card.createdAt);
                                        const creator = resolveCardCreator(card);
                                        const isCardSelected = selectedCardIdSet.has(card.id!);
                                        return (
                                            <div 
                                                key={card.id}
                                                className={cn(
                                                    "group relative rounded-2xl p-3 transition-all hover:shadow-lg flex flex-col justify-between cursor-pointer",
                                                    isCardSelected 
                                                        ? "bg-slate-100/90 border-2 border-slate-900 shadow-md ring-2 ring-slate-900/10" 
                                                        : "bg-slate-50/60 hover:bg-white border border-slate-200/80 hover:border-slate-400"
                                                )}
                                                onClick={() => toggleSelectCard(card.id!)}
                                            >
                                                <div className="space-y-2">
                                                    <div className="aspect-[2.5/3.5] relative rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shadow-sm">
                                                        <SafeImage src={card.imageUrl} alt={card.name} fill sizes="(max-width: 640px) 45vw, 180px" className="object-contain p-1 group-hover:scale-105 transition-transform" />
                                                        <div className="absolute top-1.5 left-1.5">
                                                            <Badge className="bg-slate-900/90 text-white text-[9px] font-black border-none px-1.5 py-0 h-4">
                                                                {card.category}
                                                            </Badge>
                                                        </div>
                                                        <div 
                                                            className="absolute top-1.5 right-1.5 z-10" 
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <Checkbox 
                                                                checked={isCardSelected}
                                                                onCheckedChange={() => toggleSelectCard(card.id!)}
                                                                className="bg-white/95 border-slate-400 data-[state=checked]:bg-slate-900 data-[state=checked]:border-slate-900 shadow-md"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <div className="flex flex-wrap items-center gap-1 mb-1">
                                                            {card.inventoryCode && (
                                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[10px] font-black">
                                                                    {card.inventoryCode}
                                                                </span>
                                                            )}
                                                            {(card.buybackCount ?? 0) > 0 && (
                                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9px] font-black tabular-nums">
                                                                    已買回 ×{card.buybackCount}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="font-black text-xs text-slate-900 truncate" title={card.name}>{card.name}</p>
                                                        <div className="flex items-center justify-between mt-1 text-[11px]">
                                                            <span className="font-code font-bold text-slate-700">{card.sellPrice?.toLocaleString()} 💎</span>
                                                            <span className="text-[10px] text-slate-400 font-bold">{dateBadge.timeStr || dateBadge.dateStr}</span>
                                                        </div>
                                                        <div
                                                            className="mt-1 text-[10px] text-slate-500 font-semibold truncate"
                                                            title={creator ? `新增管理員：${creator.name}${creator.email ? ` (${creator.email})` : ''}` : '早期舊卡（未標記新增人員）'}
                                                        >
                                                            {creator ? `新增：${creator.name}` : '新增：早期舊卡'}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="pt-2.5 mt-2 border-t border-slate-200/60 flex items-center justify-between">
                                                    <div className="flex items-center gap-1.5">
                                                        <Switch 
                                                            checked={card.isSold} 
                                                            onCheckedChange={() => handleToggleSold(card)} 
                                                            className="scale-75 origin-left"
                                                        />
                                                        <span className={cn(
                                                            "text-[9px] font-black uppercase",
                                                            card.isSold ? "text-rose-600" : "text-emerald-600"
                                                        )}>
                                                            {card.isSold ? "售出" : "在庫"}
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center">
                                                        <Button 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            className="h-7 w-7 rounded-lg hover:bg-slate-200" 
                                                            onClick={() => { 
                                                                setCurrentCard(card); 
                                                                setPreviewUrl(card.imageUrl); 
                                                                setBackPreviewUrl(card.backImageUrl || null); 
                                                                setIsEditMode(true); 
                                                                setIsCardDialogOpen(true); 
                                                            }}
                                                        >
                                                            <Edit className="h-3.5 w-3.5 text-slate-600" />
                                                        </Button>
                                                        <Button 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            title="卡片紀錄"
                                                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50" 
                                                            onClick={() => setHistoryCard(card)}
                                                        >
                                                            <History className="h-3.5 w-3.5" />
                                                        </Button>
                                                        <Button 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" 
                                                            onClick={() => handleDeleteCard(card)}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            ) : (
                /* STANDARD TABLE VIEW */
                <div className="bg-white border border-slate-200 rounded-[2rem] overflow-hidden shadow-md">
                    <ScrollArea className="w-full">
                        <Table className="min-w-[1050px]">
                            <TableHeader className="bg-slate-50 border-b-slate-200">
                                <TableRow>
                                    <TableHead className="w-14 pl-6 py-5 text-center">
                                        <Checkbox 
                                            checked={filteredCards.length > 0 && filteredCards.every(c => selectedCardIds.includes(c.id!))}
                                            onCheckedChange={(checked) => {
                                                if (checked) {
                                                    handleSelectAllFiltered();
                                                } else {
                                                    handleClearSelection();
                                                }
                                            }}
                                            aria-label="全選所有篩選卡片"
                                            className="bg-white border-slate-300 data-[state=checked]:bg-slate-900 data-[state=checked]:border-slate-900"
                                        />
                                    </TableHead>
                                    <TableHead className="w-[120px] text-slate-900 font-black uppercase text-[10px] tracking-widest py-5">
                                        <button type="button" onClick={() => toggleColumnSort('inventory-asc', 'inventory-desc', false)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>庫存編號</span>
                                            {renderHeaderSortIcon('inventory-asc', 'inventory-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest py-5">
                                        <button type="button" onClick={() => toggleColumnSort('name-asc', 'name-desc', false)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>名稱資訊</span>
                                            {renderHeaderSortIcon('name-asc', 'name-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest text-center">
                                        <button type="button" onClick={() => toggleColumnSort('assigned-asc', 'assigned-desc', true)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>分配位置</span>
                                            {renderHeaderSortIcon('assigned-asc', 'assigned-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">
                                        <button type="button" onClick={() => toggleColumnSort('category-asc', 'category-desc', false)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>運動分類</span>
                                            {renderHeaderSortIcon('category-asc', 'category-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest text-center">視覺預覽</TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">
                                        <button type="button" onClick={() => toggleColumnSort('date-asc', 'date-desc', true)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>上傳日期 / 新增人員</span>
                                            {renderHeaderSortIcon('date-asc', 'date-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">
                                        <button type="button" onClick={() => toggleColumnSort('status-asc', 'status-desc', false)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>庫存狀態</span>
                                            {renderHeaderSortIcon('status-asc', 'status-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">
                                        <button type="button" onClick={() => toggleColumnSort('price-asc', 'price-desc', true)} className="inline-flex items-center gap-1 hover:text-amber-700 cursor-pointer select-none">
                                            <span>卡片價值</span>
                                            {renderHeaderSortIcon('price-asc', 'price-desc')}
                                        </button>
                                    </TableHead>
                                    <TableHead className="text-right pr-8 text-slate-900 font-black uppercase text-[10px] tracking-widest">操作</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoadingCards ? Array.from({length: 5}).map((_, i) => (
                                    <TableRow key={i}>
                                        <TableCell colSpan={10} className="p-6"><Skeleton className="h-12 w-full rounded-2xl" /></TableCell>
                                    </TableRow>
                                )) : 
                                paginatedCards.map((card) => {
                                    const dateBadge = formatCardDateBadge(card.createdAt);
                                    const creator = resolveCardCreator(card);
                                    const isRowSelected = selectedCardIdSet.has(card.id!);
                                    return (
                                        <TableRow 
                                            key={card.id} 
                                            className={cn(
                                                "transition-colors border-b-slate-100 group cursor-pointer",
                                                isRowSelected ? "bg-slate-100/90 font-medium hover:bg-slate-200/70" : "hover:bg-slate-50"
                                            )}
                                            onClick={() => toggleSelectCard(card.id!)}
                                        >
                                            <TableCell className="w-14 pl-6 text-center" onClick={(e) => e.stopPropagation()}>
                                                <Checkbox 
                                                    checked={isRowSelected}
                                                    onCheckedChange={() => toggleSelectCard(card.id!)}
                                                    className="bg-white border-slate-300 data-[state=checked]:bg-slate-900 data-[state=checked]:border-slate-900"
                                                />
                                            </TableCell>
                                            <TableCell className="w-[120px] py-4">
                                                {card.inventoryCode ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-xs font-black tabular-nums whitespace-nowrap">
                                                        {card.inventoryCode}
                                                    </span>
                                                ) : (
                                                    <span className="text-xs font-medium text-slate-300 select-none">未編號</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="font-black text-slate-900 py-4 max-w-[240px]" title={card.name}>
                                                <div className="truncate">{card.name}</div>
                                            </TableCell>
                                            <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                                                {cardAssignmentMap.has(card.id!) ? (
                                                    <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-amber-200 text-[10px] font-black uppercase">
                                                        {cardAssignmentMap.get(card.id!)?.name}
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="outline" className="text-slate-400 border-slate-200 text-[10px] font-black uppercase">閒置中</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline" className="text-[10px] font-black border-slate-300 text-slate-700 bg-white px-3 h-6 uppercase">{card.category}</Badge>
                                            </TableCell>
                                            <TableCell onClick={(e) => e.stopPropagation()}>
                                                <div className="flex justify-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setLightboxCard(card);
                                                            setLightboxSide('front');
                                                        }}
                                                        title="點擊放大檢視正反面"
                                                        className="relative w-10 h-14 rounded-lg border-2 border-white bg-slate-100 overflow-hidden shadow-md group-hover:scale-110 transition-all cursor-zoom-in"
                                                    >
                                                        <SafeImage src={card.imageUrl} alt={card.name} fill sizes="48px" className="object-contain p-0.5" />
                                                    </button>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col space-y-0.5">
                                                    <span className={cn(
                                                        "text-xs font-bold font-code tabular-nums",
                                                        dateBadge.isNew ? "text-emerald-600 font-black" : (dateBadge.isYesterday ? "text-blue-600 font-black" : "text-slate-700")
                                                    )}>
                                                        {dateBadge.label}
                                                    </span>
                                                    {dateBadge.timeStr && (
                                                        <span className="text-[10px] text-slate-400 font-bold tabular-nums">{dateBadge.dateStr}</span>
                                                    )}
                                                    {creator ? (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setCreatorFilter(creatorFilter === creator.key ? 'all' : creator.key);
                                                            }}
                                                            title={`點擊篩選「${creator.name}」新增的所有卡片${creator.email ? ` (${creator.email})` : ''}`}
                                                            className="text-left text-[11px] font-bold text-indigo-700 hover:underline truncate max-w-[165px] cursor-pointer"
                                                        >
                                                            新增：{creator.name}
                                                        </button>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400 font-medium">
                                                            新增：早期未標記
                                                        </span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell onClick={(e) => e.stopPropagation()}>
                                                <div className="flex flex-col gap-1">
                                                    <div className="flex items-center space-x-3">
                                                        <Switch checked={card.isSold} onCheckedChange={() => handleToggleSold(card)} />
                                                        <Label className={cn("text-[10px] font-black uppercase tracking-tighter", 
                                                            card.isSold ? "text-rose-600" : "text-emerald-600"
                                                        )}>
                                                            {card.isSold ? "已抽出" : "在庫中"}
                                                        </Label>
                                                    </div>
                                                    {(card.buybackCount ?? 0) > 0 && (
                                                        <span
                                                            className="inline-flex items-center w-fit px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-black tabular-nums"
                                                            title={(() => {
                                                                const d = parseCardDate(card.lastBuybackAt);
                                                                return d ? `最近買回：${format(d, 'yyyy-MM-dd HH:mm')}` : '曾被玩家買回並釋放回庫存';
                                                            })()}
                                                        >
                                                            已買回 ×{card.buybackCount}
                                                        </span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="font-code font-black text-slate-900 text-lg" onClick={(e) => e.stopPropagation()}>
                                                {inlinePriceEdit && inlinePriceEdit.id === card.id ? (
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        autoFocus
                                                        value={inlinePriceEdit.value}
                                                        onChange={(e) => setInlinePriceEdit({ id: card.id!, value: e.target.value })}
                                                        onBlur={() => handleSaveInlinePrice(card, inlinePriceEdit.value)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') handleSaveInlinePrice(card, inlinePriceEdit.value);
                                                            if (e.key === 'Escape') setInlinePriceEdit(null);
                                                        }}
                                                        className="h-8 w-24 font-code font-black text-sm bg-white border-amber-400"
                                                    />
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setInlinePriceEdit({ id: card.id!, value: String(card.sellPrice ?? 0) })}
                                                        title="點擊行內快速修改售價"
                                                        className="hover:text-amber-600 transition-colors cursor-pointer text-left tabular-nums"
                                                    >
                                                        {card.sellPrice?.toLocaleString()} <span className="text-[10px] font-normal text-slate-400">💎</span>
                                                    </button>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right pr-8 space-x-1" onClick={(e) => e.stopPropagation()}>
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="h-9 w-9 rounded-xl text-amber-600 hover:text-amber-700 hover:bg-amber-50" 
                                                    onClick={() => {
                                                        if (!card.imageUrl && !card.backImageUrl) return;
                                                        const initialSide: 'front' | 'back' = card.imageUrl ? 'front' : 'back';
                                                        const initialSrc = initialSide === 'front' ? card.imageUrl! : card.backImageUrl!;
                                                        setStickerRemoverTarget({
                                                            mode: 'direct-card',
                                                            side: initialSide,
                                                            card,
                                                            src: initialSrc,
                                                            title: `AI 強力去除貼紙 — ${card.name}`,
                                                        });
                                                    }}
                                                    title="AI 強力去除貼紙（支援正／背面切換，直接覆蓋更新圖片）"
                                                >
                                                    <Eraser className="h-4 w-4" />
                                                </Button>
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="h-9 w-9 rounded-xl hover:bg-slate-100" 
                                                    onClick={() => { 
                                                        setSelectedFile(null);
                                                        setSelectedBackFile(null);
                                                        setUploadProgress(null);
                                                        setBackUploadProgress(null);
                                                        setCurrentCard(card); 
                                                        setPreviewUrl(card.imageUrl); 
                                                        setBackPreviewUrl(card.backImageUrl || null); 
                                                        setIsEditMode(true); 
                                                        setIsCardDialogOpen(true); 
                                                    }} 
                                                >
                                                    <Edit className="h-4 w-4 text-slate-600" />
                                                </Button>
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="h-9 w-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50" 
                                                    onClick={() => setCardToDelete(card)}
                                                    title="刪除卡片"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="h-9 w-9 rounded-xl text-slate-500 hover:text-amber-600 hover:bg-amber-50" 
                                                    onClick={() => setHistoryCard(card)}
                                                    title="查看卡片紀錄"
                                                >
                                                    <History className="h-4 w-4" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                                {!isLoadingCards && filteredCards.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={10} className="h-40 text-center text-slate-400 font-bold italic">
                                            <div className="flex flex-col items-center gap-3">
                                                <Archive className="h-8 w-8 opacity-20" />
                                                目前此條件下沒有卡片資產
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </ScrollArea>
                </div>
            )}

            {/* 高效能分頁控制列 */}
            {!isLoadingCards && filteredCards.length > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-3 text-xs font-bold text-slate-600 tabular-nums">
                        <span>
                            顯示第 {((safeCurrentPage - 1) * pageSize + 1).toLocaleString()}–{Math.min(safeCurrentPage * pageSize, filteredCards.length).toLocaleString()} 張，共 {filteredCards.length.toLocaleString()} 張
                        </span>
                        <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                            <SelectTrigger className="h-8 w-[112px] bg-slate-50 border-slate-200 rounded-lg text-xs font-bold">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                                <SelectItem value="30" className="text-xs font-bold">每頁 30 張</SelectItem>
                                <SelectItem value="50" className="text-xs font-bold">每頁 50 張</SelectItem>
                                <SelectItem value="100" className="text-xs font-bold">每頁 100 張</SelectItem>
                                <SelectItem value="200" className="text-xs font-bold">每頁 200 張</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={safeCurrentPage <= 1}
                            onClick={() => {
                                setCurrentPage((p) => Math.max(1, p - 1));
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="h-8 px-3 rounded-lg text-xs font-bold border-slate-200"
                        >
                            <ChevronLeft className="w-3.5 h-3.5 mr-1" /> 上一頁
                        </Button>
                        <span className="px-3 text-xs font-black text-slate-800 font-code tabular-nums">
                            {safeCurrentPage} / {totalPages}
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={safeCurrentPage >= totalPages}
                            onClick={() => {
                                setCurrentPage((p) => Math.min(totalPages, p + 1));
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="h-8 px-3 rounded-lg text-xs font-bold border-slate-200"
                        >
                            下一頁 <ChevronRight className="w-3.5 h-3.5 ml-1" />
                        </Button>
                    </div>
                </div>
            )}
        </Tabs>

        {/* 卡片完整履歷紀錄彈窗 */}
        <CardHistoryDialog
            card={historyCard}
            open={Boolean(historyCard)}
            onOpenChange={(open) => {
                if (!open) setHistoryCard(null);
            }}
        />

        {/* Edit / Create Dialog */}
        <Dialog
            open={isCardDialogOpen}
            onOpenChange={(open) => {
                setIsCardDialogOpen(open);
                if (!open) {
                    setSelectedFile(null);
                    setSelectedBackFile(null);
                    setUploadProgress(null);
                    setBackUploadProgress(null);
                }
            }}
        >
            <DialogContent className="light sm:max-w-xl bg-white border-none shadow-2xl p-6 sm:p-8 rounded-[2.5rem] text-slate-900 overflow-hidden flex flex-col max-h-[90dvh]">
                <DialogHeader className="mb-3 space-y-2 shrink-0 pr-10">
                    <DialogTitle className="text-2xl font-black tracking-tight flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span>{isEditMode ? '修改資產數據' : '建立新資產草稿'}</span>
                            {isEditMode && currentCard.createdAt && (
                                <Badge variant="outline" className="text-xs font-code font-bold text-slate-500 bg-slate-50">
                                    {formatCardDateBadge(currentCard.createdAt).label}
                                </Badge>
                            )}
                        </div>
                        <Button
                            type="button"
                            onClick={handleSaveCard}
                            disabled={isSavingCard || !currentCard.name || Boolean(currentCardCodeConflict)}
                            size="sm"
                            className="h-9 px-4 rounded-xl font-black bg-slate-900 text-white hover:bg-slate-800 shadow-md shrink-0 disabled:opacity-50"
                        >
                            {isSavingCard ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />儲存中...</> : '保存'}
                        </Button>
                    </DialogTitle>
                    {isEditMode && (() => {
                        const dialogCreator = resolveCardCreator(currentCard);
                        return (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 font-semibold pt-1">
                                <span>
                                    新增人員：{dialogCreator ? `${dialogCreator.name}${dialogCreator.email ? ` (${dialogCreator.email})` : ''}` : '早期未標記人員'}
                                </span>
                                {currentCard.updatedByName && (
                                    <>
                                        <span aria-hidden="true">·</span>
                                        <span>最後修改：{currentCard.updatedByName}</span>
                                    </>
                                )}
                            </div>
                        );
                    })()}
                </DialogHeader>
                <div className="flex-1 min-h-0 overflow-y-auto pr-2">
                    <div className="grid gap-6 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="space-y-2 sm:col-span-2">
                                <Label className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">卡片名稱</Label>
                                <Input value={currentCard.name} onChange={e => setCurrentCard({...currentCard, name: e.target.value})} className="h-14 border-slate-200 rounded-2xl font-bold text-lg bg-white" placeholder="輸入完整卡片名稱" />
                            </div>
                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className={cn("text-[10px] font-black uppercase tracking-[0.2em]", currentCardCodeConflict ? "text-rose-600" : "text-indigo-600")}>
                                    庫存代碼 (ID)
                                  </Label>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCurrentCard((prev) => ({
                                        ...prev,
                                        inventoryCode: computeAutoCodeForCategory(prev.category || '其他', prev.inventoryCode, true),
                                      }))
                                    }
                                    className="text-[10.5px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                                  >
                                    自動取號 ({resolveInventoryPrefix(currentCard.category || '其他')}4碼)
                                  </button>
                                </div>
                                <Input
                                  value={currentCard.inventoryCode || ''}
                                  onChange={e => setCurrentCard({...currentCard, inventoryCode: e.target.value.toUpperCase()})}
                                  className={cn(
                                    "h-14 rounded-2xl font-mono font-black text-base",
                                    currentCardCodeConflict
                                      ? "border-2 border-rose-500 text-rose-900 bg-rose-50/70 focus-visible:ring-rose-500"
                                      : "border-indigo-200 text-indigo-900 bg-indigo-50/40"
                                  )}
                                  placeholder="例如 BK0001"
                                />
                                {currentCardCodeConflict && (
                                  <p className="text-[11px] font-bold text-rose-600 leading-snug">
                                    ⚠️ 編號「{currentCardCodeConflict.code}」已被「{currentCardCodeConflict.name}」使用，不可重複！
                                  </p>
                                )}
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <Label className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">運動分類</Label>
                                <Select
                                    value={currentCard.category || '其他'}
                                    onValueChange={(v) =>
                                      setCurrentCard((prev) => ({
                                        ...prev,
                                        category: v,
                                        inventoryCode: computeAutoCodeForCategory(v, prev.inventoryCode),
                                      }))
                                    }
                                >
                                    <SelectTrigger className="h-12 border-slate-200 rounded-xl font-bold bg-white text-slate-900">
                                        <SelectValue placeholder="選擇運動分類" />
                                    </SelectTrigger>
                                    <SelectContent className="z-[200] pointer-events-auto rounded-xl bg-white text-slate-900 border-slate-200 shadow-xl">
                                        {SPORT_CATEGORIES.filter(c => c !== '全部').map(c => (
                                            <SelectItem key={c} value={c} className="font-bold cursor-pointer focus:bg-slate-100 focus:text-slate-900">
                                                {c}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">卡片價值 (💎)</Label>
                                <Input type="number" value={currentCard.sellPrice} onChange={e => setCurrentCard(prev => ({...prev, sellPrice: Number(e.target.value)}))} className="h-12 border-slate-200 rounded-xl font-code font-black text-xl bg-white" />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-emerald-700 tracking-[0.2em]">綁定業務（選填・卡片售出自動計入該業務業績）</Label>
                            <Select
                                value={currentCard.agentId || '__none__'}
                                onValueChange={(v) => {
                                    if (v === '__none__') {
                                        setCurrentCard((prev) => ({ ...prev, agentId: '', agentName: '' }));
                                    } else {
                                        const found = agentsList.find((a) => a.id === v);
                                        setCurrentCard((prev) => ({
                                            ...prev,
                                            agentId: v,
                                            agentName: found?.name || '',
                                            ...(prev.consignmentPlan === 'standard_cycle' || prev.consignmentPlan === 'flagship_rent'
                                                ? { consignmentPayoutRate: prev.consignmentPayoutRate || found?.defaultConsignmentRate || 0.9 }
                                                : {}),
                                        }));
                                    }
                                }}
                            >
                                <SelectTrigger className="h-12 border-slate-200 rounded-xl font-bold bg-white text-slate-900">
                                    <SelectValue placeholder="未綁定業務（全站一般庫存）" />
                                </SelectTrigger>
                                <SelectContent className="z-[200] pointer-events-auto rounded-xl bg-white text-slate-900 border-slate-200 shadow-xl">
                                    <SelectItem value="__none__" className="font-bold cursor-pointer focus:bg-slate-100 focus:text-slate-900">
                                        未綁定業務（全站一般庫存）
                                    </SelectItem>
                                    {agentsList.map((a) => (
                                        <SelectItem key={a.id} value={a.id} className="font-bold cursor-pointer focus:bg-slate-100 focus:text-slate-900">
                                            👤 {a.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2.5 rounded-2xl border border-amber-200/90 bg-amber-50/50 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                                <Label className="text-[10px] font-black uppercase text-amber-800 tracking-[0.18em]">
                                    合作寄售分潤方案（自動綁定上方業務對帳）
                                </Label>
                                {(currentCard.consignmentPlan === 'standard_cycle' || currentCard.consignmentPlan === 'flagship_rent') && (() => {
                                    const matchedAgent = agentsList.find((a) => a.id === currentCard.agentId);
                                    const effRate =
                                        Number(currentCard.consignmentPayoutRate) > 0 && Number(currentCard.consignmentPayoutRate) <= 1
                                            ? Number(currentCard.consignmentPayoutRate)
                                            : matchedAgent?.defaultConsignmentRate ?? 0.9;
                                    const effPct = Math.round(effRate * 1000) / 10;
                                    return (
                                        <span className="text-[10px] font-black text-amber-700 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full tabular-nums">
                                            成交實領 {effPct}%：NT${Math.round(Number(currentCard.consignmentAgreedValue || currentCard.sellPrice || 0) * effRate).toLocaleString()}
                                        </span>
                                    );
                                })()}
                            </div>
                            <Select
                                value={currentCard.consignmentPlan || 'none'}
                                onValueChange={(v) => {
                                    if (v === 'none') {
                                        setCurrentCard((prev) => ({
                                            ...prev,
                                            consignmentPlan: null,
                                            consignmentAgreedValue: undefined,
                                            consignmentPayoutRate: undefined,
                                            consignmentStatus: undefined,
                                        }));
                                    } else {
                                        const matchedAgent = agentsList.find((a) => a.id === currentCard.agentId);
                                        setCurrentCard((prev) => ({
                                            ...prev,
                                            consignmentPlan: v as 'standard_cycle' | 'flagship_rent',
                                            consignmentAgreedValue: prev.consignmentAgreedValue || prev.sellPrice || 0,
                                            consignmentPayoutRate: prev.consignmentPayoutRate || matchedAgent?.defaultConsignmentRate || 0.9,
                                            consignmentRentCurrency: prev.consignmentRentCurrency || 'cash',
                                            consignmentStatus: prev.consignmentStatus || 'active',
                                        }));
                                    }
                                }}
                            >
                                <SelectTrigger className="h-11 border-amber-200 rounded-xl font-bold bg-white text-slate-900">
                                    <SelectValue placeholder="自營庫存（非寄售）" />
                                </SelectTrigger>
                                <SelectContent className="z-[200] pointer-events-auto rounded-xl bg-white text-slate-900 border-slate-200 shadow-xl">
                                    <SelectItem value="none" className="font-bold cursor-pointer focus:bg-slate-100 focus:text-slate-900">
                                        自營庫存（非寄售）
                                    </SelectItem>
                                    <SelectItem value="standard_cycle" className="font-bold cursor-pointer focus:bg-amber-50 focus:text-slate-900">
                                        方案 A｜標準循環寄售（出貨 90% ＋ A賞8,000+回池+2%・封頂10%）
                                    </SelectItem>
                                    <SelectItem value="flagship_rent" className="font-bold cursor-pointer focus:bg-amber-50 focus:text-slate-900">
                                        方案 B｜招牌神卡邀請制（出貨 90% ＋ 封頂 3 月租）
                                    </SelectItem>
                                </SelectContent>
                            </Select>

                            {(currentCard.consignmentPlan === 'standard_cycle' || currentCard.consignmentPlan === 'flagship_rent') && (
                                <div className="space-y-2 pt-0.5">
                                    {!currentCard.agentId && (
                                        <p className="text-[11px] font-bold text-rose-600">
                                            ⚠️ 請在上方「綁定業務」選擇對應業務，寄售中心將自動把此卡歸入該業務對帳！
                                        </p>
                                    )}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <div className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded-xl px-3 py-2">
                                            <div className="min-w-0">
                                                <div className="text-[11px] font-black text-slate-800">鎖定約定基準價 (NT$)</div>
                                                <div className="text-[10px] text-slate-500">日後調整上方售價不影響底價</div>
                                            </div>
                                            <Input
                                                type="number"
                                                value={currentCard.consignmentAgreedValue ?? currentCard.sellPrice ?? 0}
                                                onChange={(e) => setCurrentCard((prev) => ({ ...prev, consignmentAgreedValue: Number(e.target.value) }))}
                                                className="w-24 h-9 border-amber-200 rounded-lg font-code font-black text-right text-sm text-amber-900 bg-amber-50/40"
                                            />
                                        </div>
                                        <div className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded-xl px-3 py-2">
                                            <div className="min-w-0">
                                                <div className="text-[11px] font-black text-slate-800">單卡寄售實領 (%)</div>
                                                <div className="text-[10px] text-slate-500">依業務合約單獨調整（1~100%）</div>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <Input
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    step={0.5}
                                                    value={Math.round(((currentCard.consignmentPayoutRate ?? 0.9) * 100) * 10) / 10}
                                                    onChange={(e) => {
                                                        const pct = Number(e.target.value);
                                                        if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
                                                            setCurrentCard((prev) => ({
                                                                ...prev,
                                                                consignmentPayoutRate: Math.round(pct * 100) / 10000,
                                                            }));
                                                        }
                                                    }}
                                                    className="w-20 h-9 border-amber-200 rounded-lg font-code font-black text-right text-sm text-amber-900 bg-amber-50/40"
                                                />
                                                <span className="text-xs font-black text-amber-800">%</span>
                                            </div>
                                        </div>
                                    </div>
                                    {currentCard.consignmentPlan === 'flagship_rent' && (() => {
                                        const rentCur = currentCard.consignmentRentCurrency || 'cash';
                                        const effRentRate =
                                            typeof currentCard.consignmentMonthlyRentRate === 'number' && Number.isFinite(currentCard.consignmentMonthlyRentRate)
                                                ? currentCard.consignmentMonthlyRentRate
                                                : rentCur === 'diamonds'
                                                ? 0.02
                                                : 0.015;
                                        const effRentPct = Math.round(effRentRate * 10000) / 100;
                                        const baseVal = Number(currentCard.consignmentAgreedValue || currentCard.sellPrice || 0);
                                        const monthlyAmt = Math.round(baseVal * effRentRate);
                                        return (
                                            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="font-bold text-slate-600 text-[11px]">招牌月租：</span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setCurrentCard((prev) => ({
                                                                ...prev,
                                                                consignmentRentCurrency: 'cash',
                                                                consignmentMonthlyRentRate:
                                                                    prev.consignmentRentCurrency === 'cash' && prev.consignmentMonthlyRentRate !== undefined
                                                                        ? prev.consignmentMonthlyRentRate
                                                                        : 0.015,
                                                            }))
                                                        }
                                                        className={cn(
                                                            "px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition",
                                                            rentCur === 'cash'
                                                                ? "bg-amber-600 text-white border-amber-600"
                                                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                                        )}
                                                    >
                                                        現金
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setCurrentCard((prev) => ({
                                                                ...prev,
                                                                consignmentRentCurrency: 'diamonds',
                                                                consignmentMonthlyRentRate:
                                                                    prev.consignmentRentCurrency === 'diamonds' && prev.consignmentMonthlyRentRate !== undefined
                                                                        ? prev.consignmentMonthlyRentRate
                                                                        : 0.02,
                                                            }))
                                                        }
                                                        className={cn(
                                                            "px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition",
                                                            rentCur === 'diamonds'
                                                                ? "bg-cyan-600 text-white border-cyan-600"
                                                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                                        )}
                                                    >
                                                        站內鑽石
                                                    </button>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        max={100}
                                                        step={0.1}
                                                        value={effRentPct}
                                                        onChange={(e) => {
                                                            const pct = Number(e.target.value);
                                                            if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
                                                                setCurrentCard((prev) => ({
                                                                    ...prev,
                                                                    consignmentMonthlyRentRate: Math.round(pct * 100) / 10000,
                                                                }));
                                                            }
                                                        }}
                                                        className="w-20 h-8 border-amber-200 rounded-lg font-code font-black text-right text-xs text-amber-900 bg-amber-50/40"
                                                    />
                                                    <span className="text-[11px] font-black text-amber-800 whitespace-nowrap tabular-nums">
                                                        %/月（{rentCur === 'diamonds' ? `${monthlyAmt.toLocaleString()} 鑽` : `NT$${monthlyAmt.toLocaleString()}`}）
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                    {currentCard.consignmentPlan === 'standard_cycle' && (
                                        <p className="text-[11px] font-semibold text-amber-800/90 tabular-nums">
                                            {Number(currentCard.consignmentAgreedValue || currentCard.sellPrice || 0) >= 8000
                                                ? `✨ 符合 A 賞循環分紅：每次抽卡買回自動 +NT$${Math.round(Number(currentCard.consignmentAgreedValue || currentCard.sellPrice || 0) * 0.02).toLocaleString()}（上限 NT$${Math.round(Number(currentCard.consignmentAgreedValue || currentCard.sellPrice || 0) * 0.1).toLocaleString()}）`
                                                : '📌 未滿 NT$8,000（B 賞以下）：採純寄售 90% 成交實領'}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5">
                                <div className="space-y-0.5">
                                    <span className="text-xs font-black text-slate-800 block">卡片顯示方向（橫向卡切換）</span>
                                    <span className="text-[11px] text-slate-500">點擊下方「左轉 / 右轉 90°」即可將直拍橫卡真正轉正並自動設為橫向展示</span>
                                </div>
                                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setCurrentCard((prev) => ({ ...prev, orientation: 'portrait' }))}
                                        className={cn(
                                            "px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer",
                                            (currentCard.orientation || 'portrait') === 'portrait'
                                                ? "bg-slate-900 text-white shadow-xs"
                                                : "text-slate-500 hover:text-slate-800"
                                        )}
                                    >
                                        直式卡
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCurrentCard((prev) => ({ ...prev, orientation: 'landscape' }))}
                                        className={cn(
                                            "px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer",
                                            currentCard.orientation === 'landscape'
                                                ? "bg-amber-500 text-slate-950 shadow-xs"
                                                : "text-slate-500 hover:text-slate-800"
                                        )}
                                    >
                                        橫向卡
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">正面圖片 (必填)</Label>
                                    <Input type="file" accept="image/*" onChange={e => { if(e.target.files?.[0]) { setSelectedFile(e.target.files[0]); setPreviewUrl(URL.createObjectURL(e.target.files[0])); } }} className="text-xs border-slate-200 rounded-xl h-10 file:font-black bg-white" />
                                    {previewUrl && (
                                        <div className="space-y-2 mt-3">
                                            <div className={cn(
                                                "relative rounded-2xl border-2 border-slate-100 bg-slate-50 overflow-hidden shadow-md mx-auto transition-all",
                                                currentCard.orientation === 'landscape' ? "aspect-[3.5/2.5] w-full" : "aspect-[2.5/3.5] w-full"
                                            )}>
                                                <SafeImage src={previewUrl} alt="p" fill className="object-contain p-2" />
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isRotatingFront}
                                                    onClick={() => handleRotateEditImage('front', -90)}
                                                    className="h-9 rounded-xl border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100"
                                                >
                                                    {isRotatingFront ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1" />}
                                                    左轉 90°
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isRotatingFront}
                                                    onClick={() => handleRotateEditImage('front', 90)}
                                                    className="h-9 rounded-xl border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100"
                                                >
                                                    {isRotatingFront ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCw className="w-3.5 h-3.5 mr-1" />}
                                                    右轉 90°
                                                </Button>
                                            </div>
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() =>
                                                    setStickerRemoverTarget({
                                                        mode: 'edit-dialog',
                                                        side: 'front',
                                                        src: previewUrl,
                                                        title: `正面 AI 強力去除貼紙 — ${currentCard.name || '編輯中卡片'}`,
                                                    })
                                                }
                                                className="w-full h-9 rounded-xl bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] border border-amber-300/50 text-xs font-black gap-1.5 shadow-sm"
                                            >
                                                <Eraser className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                AI 強力去除正面貼紙
                                            </Button>
                                        </div>
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">背面圖片 (選填)</Label>
                                    <Input type="file" accept="image/*" onChange={e => { if(e.target.files?.[0]) { setSelectedBackFile(e.target.files[0]); setBackPreviewUrl(URL.createObjectURL(e.target.files[0])); } }} className="text-xs border-slate-200 rounded-xl h-10 file:font-black bg-white" />
                                    {backPreviewUrl && (
                                        <div className="space-y-2 mt-3">
                                            <div className={cn(
                                                "relative rounded-2xl border-2 border-slate-100 bg-slate-50 overflow-hidden shadow-md mx-auto transition-all",
                                                currentCard.orientation === 'landscape' ? "aspect-[3.5/2.5] w-full" : "aspect-[2.5/3.5] w-full"
                                            )}>
                                                <SafeImage src={backPreviewUrl} alt="p" fill className="object-contain p-2" />
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isRotatingBack}
                                                    onClick={() => handleRotateEditImage('back', -90)}
                                                    className="h-9 rounded-xl border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100"
                                                >
                                                    {isRotatingBack ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1" />}
                                                    左轉 90°
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isRotatingBack}
                                                    onClick={() => handleRotateEditImage('back', 90)}
                                                    className="h-9 rounded-xl border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100"
                                                >
                                                    {isRotatingBack ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCw className="w-3.5 h-3.5 mr-1" />}
                                                    右轉 90°
                                                </Button>
                                            </div>
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() =>
                                                    setStickerRemoverTarget({
                                                        mode: 'edit-dialog',
                                                        side: 'back',
                                                        src: backPreviewUrl,
                                                        title: `背面 AI 強力去除貼紙 — ${currentCard.name || '編輯中卡片'}`,
                                                    })
                                                }
                                                className="w-full h-9 rounded-xl bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] border border-amber-300/50 text-xs font-black gap-1.5 shadow-sm"
                                            >
                                                <Eraser className="w-3.5 h-3.5 text-[#FDE68A]" />
                                                AI 強力去除背面貼紙
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <DialogFooter className="mt-4 pt-3 border-t border-slate-100 shrink-0">
                    <Button onClick={handleSaveCard} disabled={isSavingCard || !currentCard.name || Boolean(currentCardCodeConflict)} className="w-full h-12 rounded-2xl font-black bg-slate-900 text-white text-base shadow-xl hover:bg-slate-800 transition-all disabled:opacity-50">
                        {isSavingCard ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />儲存中...</> : '儲存資產並同步資料庫'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

        {/* 批量移除確認彈窗 (Batch Delete Dialog) */}
        <Dialog open={isBatchDeleteDialogOpen} onOpenChange={(val) => !isBatchDeleting && setIsBatchDeleteDialogOpen(val)}>
            <DialogContent className="light w-[calc(100vw-2rem)] sm:max-w-xl bg-white text-slate-900 border-none shadow-2xl rounded-3xl p-5 sm:p-8 overflow-hidden">
                <DialogHeader className="space-y-2 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-1">
                        <Trash2 className="w-6 h-6" />
                    </div>
                    <DialogTitle className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                        確認批量移除卡片資產？
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500 font-medium leading-relaxed">
                        此操作將同時從管理後台、<strong className="text-rose-600 font-bold">Firebase Firestore 資料庫</strong> 以及 <strong className="text-rose-600 font-bold">Firebase Storage 雲端儲存空間</strong> 徹底永久移除，資料刪除後無法復原。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2 min-w-0 w-full">
                    {/* 數據統計摘要 */}
                    <div className="grid grid-cols-2 gap-3 w-full">
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 min-w-0">
                            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">已選取總數</span>
                            <div className="text-2xl font-black text-slate-900 font-code tabular-nums mt-0.5">
                                {selectedCardIds.length} <span className="text-xs text-slate-500 font-normal">張</span>
                            </div>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 min-w-0">
                            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">可安全移除</span>
                            <div className="text-2xl font-black text-emerald-800 font-code tabular-nums mt-0.5">
                                {deletableSelectedCards.length} <span className="text-xs text-emerald-600 font-normal">張</span>
                            </div>
                        </div>
                    </div>

                    {/* 安全保護警告 (若選取的卡片中已有被卡池引用的) */}
                    {assignedSelectedCards.length > 0 && (
                        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 min-w-0">
                            <div className="flex items-center gap-2 text-amber-800 font-black text-xs">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>安全防護機制：已自動排除 {assignedSelectedCards.length} 張正在使用中的卡片</span>
                            </div>
                            <p className="text-[11px] text-amber-700 leading-relaxed font-medium">
                                以下卡片目前已配置於線上營運中的卡池或活動，為避免玩家抽卡發生錯誤，系統已保護並自動略過：
                            </p>
                            <div className="max-h-24 overflow-y-auto overflow-x-hidden rounded-xl bg-white/80 p-2 border border-amber-200/60 text-xs space-y-1">
                                {assignedSelectedCards.map(c => (
                                    <div key={c.id} className="flex items-center justify-between gap-2 text-[11px] py-0.5 min-w-0">
                                        <span className="font-bold text-slate-800 truncate flex-1 min-w-0">{c.name}</span>
                                        <Badge variant="outline" className="text-[9px] border-amber-300 text-amber-800 bg-amber-100 shrink-0">
                                            {cardAssignmentMap.get(c.id!)?.name}
                                        </Badge>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 即將刪除清單預覽 */}
                    {deletableSelectedCards.length > 0 ? (
                        <div className="space-y-1.5 min-w-0">
                            <div className="text-[11px] font-black uppercase text-slate-400 tracking-wider">
                                即將自 Firebase 永久移除之卡片清單 ({deletableSelectedCards.length} 張)：
                            </div>
                            <div className="max-h-48 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                                {deletableSelectedCards.map(c => (
                                    <div key={c.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-slate-100 text-xs shadow-2xs min-w-0">
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <div className="relative w-7 h-9 rounded border border-slate-200 bg-slate-100 overflow-hidden shrink-0">
                                                <SafeImage src={c.imageUrl} alt={c.name} fill className="object-contain p-0.5" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                {c.inventoryCode && (
                                                    <span className="inline-block px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[9.5px] font-black mr-1.5">
                                                        {c.inventoryCode}
                                                    </span>
                                                )}
                                                <span className="font-bold text-slate-800 block truncate" title={c.name}>{c.name}</span>
                                            </div>
                                        </div>
                                        <Badge variant="secondary" className="text-[10px] font-code shrink-0">
                                            {c.category}
                                        </Badge>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 font-bold">
                            所勾選的卡片全數已在線上卡池使用中，無可直接刪除之卡片。若需刪除請先至對應卡池解除配置。
                        </div>
                    )}

                    {/* 刪除中進度 */}
                    {isBatchDeleting && (
                        <div className="space-y-3 pt-2 text-center">
                            <div className="flex items-center justify-center gap-2 font-black text-sm text-slate-900">
                                <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
                                <span>正在同步清除 Firebase 資料庫與雲端圖片... ({batchDeleteProgress}%)</span>
                            </div>
                            <Progress value={batchDeleteProgress} className="h-2.5 bg-slate-100" indicatorClassName="bg-rose-600 transition-all" />
                        </div>
                    )}
                </div>

                <DialogFooter className="gap-2 sm:gap-3 pt-2">
                    <Button 
                        variant="outline" 
                        onClick={() => setIsBatchDeleteDialogOpen(false)} 
                        disabled={isBatchDeleting}
                        className="font-bold border-slate-200 rounded-xl"
                    >
                        取消
                    </Button>
                    <Button 
                        onClick={handleExecuteBatchDelete} 
                        disabled={isBatchDeleting || deletableSelectedCards.length === 0}
                        className="px-6 font-black bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-lg shadow-rose-600/25 flex items-center gap-1.5 transition-all"
                    >
                        {isBatchDeleting ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>正在從 Firebase 刪除中...</span>
                            </>
                        ) : (
                            <>
                                <Trash2 className="w-4 h-4" />
                                <span>確認從 Firebase 永久移除 ({deletableSelectedCards.length} 張)</span>
                            </>
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
        {/* 單筆刪除二次確認 Dialog */}
        <Dialog open={Boolean(cardToDelete)} onOpenChange={(open) => { if (!open && !isDeletingSingle) setCardToDelete(null); }}>
            <DialogContent className="light max-w-md bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl">
                {cardToDelete && (
                    <>
                        <DialogHeader>
                            <DialogTitle className="text-base font-black text-rose-600">確認永久刪除此卡片？</DialogTitle>
                            <DialogDescription className="text-xs text-slate-500">
                                刪除後將一併移除 Firebase 圖片與主卡庫紀錄，此操作無法復原。
                            </DialogDescription>
                        </DialogHeader>
                        <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-slate-200 shrink-0">
                                <SafeImage src={cardToDelete.imageUrl} alt={cardToDelete.name} fill className="object-contain p-0.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-black text-slate-900 line-clamp-2">{cardToDelete.name}</p>
                                <p className="text-xs font-code font-bold text-amber-700 mt-1 tabular-nums">
                                    售價：{Number(cardToDelete.sellPrice || 0).toLocaleString()} 💎
                                </p>
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" disabled={isDeletingSingle} onClick={() => setCardToDelete(null)} className="rounded-xl bg-white border-slate-300 text-slate-700">
                                取消
                            </Button>
                            <Button
                                disabled={isDeletingSingle}
                                onClick={async () => {
                                    setIsDeletingSingle(true);
                                    try {
                                        await handleDeleteCard(cardToDelete);
                                        setCardToDelete(null);
                                    } finally {
                                        setIsDeletingSingle(false);
                                    }
                                }}
                                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black"
                            >
                                {isDeletingSingle ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Trash2 className="w-4 h-4 mr-1" />}
                                確認永久刪除
                            </Button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>

        {/* 縮圖點擊放大檢視正反面 Lightbox */}
        <Dialog open={Boolean(lightboxCard)} onOpenChange={(open) => { if (!open) setLightboxCard(null); }}>
            <DialogContent className="max-w-lg bg-[#0a0f1c] text-white border border-white/15 rounded-2xl">
                {lightboxCard && (
                    <>
                        <DialogHeader>
                            <DialogTitle className="text-sm font-black text-white pr-6">{lightboxCard.name}</DialogTitle>
                            <DialogDescription className="text-xs text-slate-400 tabular-nums">
                                售價：{Number(lightboxCard.sellPrice || 0).toLocaleString()} 💎
                                {lightboxCard.inventoryCode ? ` · 代碼：${lightboxCard.inventoryCode}` : ''}
                            </DialogDescription>
                        </DialogHeader>
                        <div className="relative aspect-[3/4] max-h-[60vh] mx-auto w-full bg-black/50 rounded-xl overflow-hidden border border-white/10">
                            <SafeImage
                                src={(lightboxSide === 'back' && lightboxCard.backImageUrl ? lightboxCard.backImageUrl : lightboxCard.imageUrl) || '/placeholder.png'}
                                alt={lightboxCard.name}
                                fill
                                className="object-contain p-2"
                            />
                        </div>
                        {lightboxCard.backImageUrl && (
                            <div className="flex justify-center">
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setLightboxSide((s) => (s === 'front' ? 'back' : 'front'))}
                                    className="rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
                                >
                                    切換檢視{lightboxSide === 'front' ? '背面' : '正面'}
                                </Button>
                            </div>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>

        {/* 批次派發至卡池／拼卡分類彈窗 */}
        <Dialog open={isDispatchModalOpen} onOpenChange={(open) => { if (!isDispatching) setIsDispatchModalOpen(open); }}>
          <DialogContent className="light max-w-md bg-white text-slate-900 border-slate-200 rounded-2xl">
            <DialogHeader>
              <DialogTitle className="font-black text-slate-900">批次派發 {selectedCardIds.length} 張卡片</DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                直接將已勾選的卡片加入指定卡池或拼卡分類（拼卡專區會自動檢查 300 鑽最低售價）。
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={dispatchTargetType === 'pool' ? 'default' : 'outline'}
                  onClick={() => {
                    setDispatchTargetType('pool');
                    setDispatchTargetId(cardPools?.[0]?.id || '');
                  }}
                  className="rounded-xl text-xs font-bold"
                >
                  派發至卡池
                </Button>
                <Button
                  type="button"
                  variant={dispatchTargetType === 'betting' ? 'default' : 'outline'}
                  onClick={() => {
                    setDispatchTargetType('betting');
                    setDispatchTargetId(bettingItems?.[0]?.id || '');
                  }}
                  className="rounded-xl text-xs font-bold"
                >
                  派發至拼卡專區
                </Button>
              </div>
              <Select value={dispatchTargetId} onValueChange={setDispatchTargetId}>
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs font-bold">
                  <SelectValue placeholder={dispatchTargetType === 'pool' ? '選擇目標卡池' : '選擇目標拼卡分類'} />
                </SelectTrigger>
                <SelectContent className="light bg-white text-slate-900 border-slate-200 max-h-64">
                  {dispatchTargetType === 'pool'
                    ? (cardPools || []).map((p: any) => (
                        <SelectItem key={p.id} value={p.id} className="text-xs font-bold">
                          {p.name || p.id}
                        </SelectItem>
                      ))
                    : (bettingItems || []).map((b: any) => (
                        <SelectItem key={b.id} value={b.id} className="text-xs font-bold">
                          {b.id}
                        </SelectItem>
                      ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setIsDispatchModalOpen(false)} disabled={isDispatching} className="rounded-xl">
                取消
              </Button>
              <Button
                onClick={handleDispatchSelectedCards}
                disabled={isDispatching || !dispatchTargetId}
                className="rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black"
              >
                {isDispatching ? '派發中...' : '確認派發'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ✨ AI 強力去除貼紙工作台（卡片總管舊卡直接覆蓋 / 編輯彈窗正反面皆可用，並可於視窗內一鍵切換正背面） */}
        <AiStickerRemoverDialog
          open={Boolean(stickerRemoverTarget)}
          onOpenChange={(open) => {
            if (!open) setStickerRemoverTarget(null);
          }}
          title={stickerRemoverTarget?.title || 'AI 強力去除貼紙工作台'}
          imageSource={stickerRemoverTarget?.src || null}
          activeSide={stickerRemoverTarget?.side}
          hasBackSide={
            stickerRemoverTarget?.mode === 'direct-card'
              ? Boolean(stickerRemoverTarget.card.backImageUrl && stickerRemoverTarget.card.imageUrl)
              : stickerRemoverTarget?.mode === 'edit-dialog'
                ? Boolean(previewUrl && backPreviewUrl)
                : false
          }
          onSwitchSide={(nextSide) => {
            setStickerRemoverTarget((prev) => {
              if (!prev) return null;
              if (prev.mode === 'direct-card') {
                const nextSrc = nextSide === 'back' ? prev.card.backImageUrl : prev.card.imageUrl;
                if (!nextSrc) return prev;
                return {
                  ...prev,
                  side: nextSide,
                  src: nextSrc,
                };
              }
              const nextSrc = nextSide === 'back' ? backPreviewUrl : previewUrl;
              if (!nextSrc) return prev;
              return {
                ...prev,
                side: nextSide,
                src: nextSrc,
                title: nextSide === 'back' ? 'AI 強力去除背面貼紙' : 'AI 強力去除正面貼紙',
              };
            });
          }}
          onApply={handleApplyStickerRemoval}
        />
    </div>
  );
}
