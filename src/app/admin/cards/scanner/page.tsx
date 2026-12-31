'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { invalidateAdminCardsCache, useAdminCardsDataset } from '@/lib/admin-cards-cache';
import { 
  ScanLine, 
  Sparkles, 
  RotateCw, 
  RotateCcw, 
  Crop, 
  UploadCloud, 
  Trash2, 
  Plus, 
  Layers, 
  Download, 
  CheckCircle2, 
  Loader2, 
  ArrowLeft, 
  Grid, 
  Sliders, 
  RefreshCw, 
  FileSpreadsheet, 
  Package, 
  ArrowRightLeft,
  Eye,
  EyeOff,
  Check,
  Tag,
  DollarSign,
  Maximize2,
  ZoomIn,
  Copy,
  Zap,
  Eraser,
  FileText,
  Crosshair,
  Undo2,
  Search,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  CheckSquare,
  HelpCircle,
  Info,
  Lock,
  Rocket,
  Wand2,
  PackageCheck
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useStorage, useCollection, useDoc, useMemoFirebase } from '@/firebase';
import { collection, addDoc, doc, setDoc, deleteDoc, arrayUnion, serverTimestamp, writeBatch, runTransaction, cancelAutoSyncCardsToWishPack } from '@/lib/audited-firestore';
import { getDocs } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { compressImageToWebP } from '@/lib/image-compress';
import { v4 as uuidv4 } from 'uuid';
import { cn, cleanFirestoreData } from '@/lib/utils';
import { 
  CropBox, 
  ScannedCardItem, 
  cropImageFromSource, 
  cropImageForAi,
  generateGridBoxes, 
  downloadCardsZip,
  compressImageForDetection,
  detectCardBoundariesLocally,
  sortCropBoxes,
  removeTopLeftLabelFromImage,
  detectWhiteStickerBox,
  detectStickerAtPoint,
  safeLoadImage,
  detectCardSkewAngle,
  trimCardWhiteMargins
} from '@/lib/card-scanner-utils';
import { InteractiveCropOverlay } from '@/components/admin/InteractiveCropOverlay';
import { BASKETBALL_PRESET_GROUPS, type PresetCardEntry, type PresetCardGroup } from '@/data/basketball-preset-cards';
import { FOOTBALL_PRESET_GROUPS } from '@/data/football-preset-cards';
import { BASEBALL_PRESET_GROUPS } from '@/data/baseball-preset-cards';
import { PresetCardGroupsDialog, type ManagedPresetCardGroup } from '@/components/admin/preset-card-groups-dialog';
import { adminFetch } from '@/lib/admin-audit';
import {
  computeNextSequentialInventoryCode,
  computeNextSequentialInventoryCodes,
  findInventoryCodeConflicts,
  formatInventoryConflictSummary,
  isAutoSequentialInventoryCode,
  normalizeInventoryCode,
  resolveInventoryPrefix,
} from '@/lib/inventory-code-guard';
import {
  type AiListingAnalyzeResponse,
  type AiListingCardInput,
  type AiListingCardSuggestion,
  type AiListingCommandCardPatch,
  type PostSaveShelfConfig,
  inferGradingCompany,
} from '@/lib/ai-listing-assistant';
import {
  AiListingAssistantBar,
  AiListingAssistantPanel,
  type ApplySuggestionOptions,
  type AutoPilotProgressState,
} from '@/components/admin/AiListingAssistantPanel';
import {
  AiStickerRemoverDialog,
  type AiStickerRemoverResult,
} from '@/components/admin/AiStickerRemoverDialog';
import { runAiPowerStickerRemoval } from '@/lib/ai-sticker-remover';

const CATEGORIES = ["籃球", "棒球", "足球", "美足", "Marvel", "Disney", "女孩卡", "女優", "TCG", "其他"];

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= items.length) break;
        await worker(items[idx], idx);
      }
    })
  );
}
const AREAS = [
  { id: 'all', name: '全部卡片庫存' },
  { id: 'draw', name: '抽卡區域' },
  { id: 'betting', name: '拼卡區域' },
  { id: 'lucky-bag', name: '福袋區域' },
  { id: 'group-break', name: '團拆區域' },
];

export default function CardScannerProPage() {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { toast } = useToast();

  // 🌟 SOP 標準作業程序步驟狀態 (1 到 8)
  const [currentSopStep, setCurrentSopStep] = useState<number>(1);
  const [isBatchPriceChecking, setIsBatchPriceChecking] = useState<boolean>(false);
  const [isQcModalOpen, setIsQcModalOpen] = useState<boolean>(false);
  const [isPrivateConfirmOpen, setIsPrivateConfirmOpen] = useState<boolean>(false);
  const [privatePinInput, setPrivatePinInput] = useState<string>('');
  const [privatePinError, setPrivatePinError] = useState<string>('');

  const handleRequestPrivateVaultSave = () => {
    setPrivatePinInput('');
    setPrivatePinError('');
    setIsPrivateConfirmOpen(true);
  };

  const handleConfirmPrivateVaultSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (privatePinInput.trim() !== '2242') {
      setPrivatePinError('密碼錯誤，請重新輸入 4 位數私密密碼。');
      setPrivatePinInput('');
      return;
    }
    try {
      sessionStorage.setItem('pcarder_private_vault_unlocked_v1', 'true');
    } catch {}
    setIsPrivateConfirmOpen(false);
    setPrivatePinInput('');
    setPrivatePinError('');
    setCurrentSopStep(6);
    handleSaveAllToDatabase('private');
  };

  // 🌟 卡片高清放大檢視與貼紙消除前後對比狀態 (Lightbox Zoom)
  const [zoomCardIdx, setZoomCardIdx] = useState<number | null>(null);
  const [zoomShowOriginal, setZoomShowOriginal] = useState<boolean>(false);
  const [zoomSide, setZoomSide] = useState<'front' | 'back'>('front');

  // 正面狀態
  const [frontImageSrc, setFrontImageSrc] = useState<string | null>(null);
  const [frontBoxes, setFrontBoxes] = useState<CropBox[]>([]);
  const [selectedFrontBoxId, setSelectedFrontBoxId] = useState<string | null>(null);
  const frontImgRef = useRef<HTMLImageElement | null>(null);

  // 背面狀態 (不需文字，自動對應)
  const [backImageSrc, setBackImageSrc] = useState<string | null>(null);
  const [backBoxes, setBackBoxes] = useState<CropBox[]>([]);
  const [selectedBackBoxId, setSelectedBackBoxId] = useState<string | null>(null);
  const backImgRef = useRef<HTMLImageElement | null>(null);

  // 統合卡片列表 (正面資訊 + 背面對應)
  const [cards, setCards] = useState<ScannedCardItem[]>([]);
  const cardsRef = useRef<ScannedCardItem[]>([]);
  cardsRef.current = cards;
  const backBoxesRef = useRef<CropBox[]>([]);
  backBoxesRef.current = backBoxes;

  // ✨ AI 上架建檔助手狀態
  const [isAiAssistantOpen, setIsAiAssistantOpen] = useState<boolean>(false);
  const [aiAssistantTab, setAiAssistantTab] = useState<'suggestions' | 'command' | 'shelf'>('suggestions');
  const [isAiListingAnalyzing, setIsAiListingAnalyzing] = useState<boolean>(false);
  const [aiListingAnalysis, setAiListingAnalysis] = useState<AiListingAnalyzeResponse | null>(null);
  const [availableDrawPools, setAvailableDrawPools] = useState<AiListingAnalyzeResponse['availablePools']>([]);
  const [postSaveShelf, setPostSaveShelf] = useState<PostSaveShelfConfig>({
    mode: 'inventory_only',
    wishSharedTier: 'B',
    drawPoolRarityMode: 'ai_recommended',
  });
  const [autoPilot, setAutoPilot] = useState<AutoPilotProgressState>({
    active: false,
    stage: 'detect',
    label: '',
    detail: '',
  });

  // 批次套用分類/分區 + 總成本均攤 + 多組檔名自動配對佇列 + 上傳完成續掃彈窗
  const [batchApplyCategory, setBatchApplyCategory] = useState<string>('');
  const [batchApplyArea, setBatchApplyArea] = useState<string>('');
  const [batchTotalCostInput, setBatchTotalCostInput] = useState<string>('');
  const [scanQueue, setScanQueue] = useState<Array<{ key: string; label: string; groupNum?: number; frontFile?: File; backFile?: File }>>([]);
  const [scanQueueIndex, setScanQueueIndex] = useState<number>(0);
  const [saveCompleteInfo, setSaveCompleteInfo] = useState<{ count: number; isPrivateVault: boolean; shelfMessage?: string } | null>(null);

  // 載入可同步上架的抽卡池清單（供「入庫同步上架」設定使用）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await adminFetch('/api/admin/ai-listing-assistant');
        const json = await res.json().catch(() => ({}));
        if (!cancelled && json?.success && Array.isArray(json.availablePools)) {
          setAvailableDrawPools(json.availablePools);
        }
      } catch {
        // 忽略首次載入錯誤，待精算時會自動再帶回
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { allCards: existingAllCards } = useAdminCardsDataset(firestore);
  const [privateVaultCodes, setPrivateVaultCodes] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/admin/cards/used-codes')
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const list = Array.isArray(json?.privateCodes)
          ? json.privateCodes
          : Array.isArray(json?.codes)
          ? json.codes
          : [];
        const codes: string[] = [];
        list.forEach((raw: string) => {
          const c = normalizeInventoryCode(raw);
          if (c) codes.push(c);
        });
        setPrivateVaultCodes(codes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const existingInventoryCodes = useMemo(() => {
    const set = new Set<string>();
    (existingAllCards || []).forEach((c: any) => {
      const code = normalizeInventoryCode(c?.inventoryCode);
      if (code) set.add(code);
    });
    privateVaultCodes.forEach((code) => {
      if (code) set.add(code);
    });
    return set;
  }, [existingAllCards, privateVaultCodes]);

  const existingInventoryCodesRef = useRef<Set<string>>(existingInventoryCodes);
  existingInventoryCodesRef.current = existingInventoryCodes;

  // 依據新分類自動為單張卡片帶入下一個絕不重複的 4 碼流水號（BK0001 / SC0001 / BB0001 / AV0001 / TCG0001 / GL0001 / OT0001）
  // 若使用者已手動填寫非流水號客製碼（例如 1-1BO）且未衝突，則保留原碼不覆寫
  const resolveAutoInventoryCodeForCard = (
    list: ScannedCardItem[],
    targetCardId: string,
    nextCategory: string,
    currentCode?: string | null
  ): string => {
    const normCurrent = normalizeInventoryCode(currentCode);
    const targetPrefix = resolveInventoryPrefix(nextCategory);
    const dbCodes = existingInventoryCodesRef.current;

    const otherUsed = new Set<string>(dbCodes);
    list.forEach((item) => {
      if (item.id === targetCardId) return;
      const code = normalizeInventoryCode(item.inventoryCode);
      if (code) otherUsed.add(code);
    });

    if (normCurrent) {
      const isAuto = isAutoSequentialInventoryCode(normCurrent);
      const hasConflict = otherUsed.has(normCurrent);
      const prefixMatches = new RegExp(`^${targetPrefix}\\d{4,}$`).test(normCurrent);
      if (!hasConflict && (!isAuto || prefixMatches)) {
        return normCurrent;
      }
    }

    return computeNextSequentialInventoryCode(nextCategory, otherUsed);
  };

  // 同一批掃描卡片內是否有重複庫存碼
  const batchDuplicateInventoryCodes = useMemo(() => {
    const counts = new Map<string, number>();
    cards.forEach((c) => {
      const code = normalizeInventoryCode(c.inventoryCode);
      if (code) counts.set(code, (counts.get(code) || 0) + 1);
    });
    const dups = new Set<string>();
    counts.forEach((cnt, code) => {
      if (cnt > 1) dups.add(code);
    });
    return dups;
  }, [cards]);

  // 彙整目前畫面上所有重複的庫存碼（供 QC 彈窗直接阻擋入庫）
  const scannerDuplicateCodeList = useMemo(() => {
    const issues = new Set<string>();
    cards.forEach((c) => {
      const code = normalizeInventoryCode(c.inventoryCode);
      if (!code) return;
      if (existingInventoryCodes.has(code) || batchDuplicateInventoryCodes.has(code)) {
        issues.add(code);
      }
    });
    return Array.from(issues);
  }, [cards, existingInventoryCodes, batchDuplicateInventoryCodes]);

  const existingCertNumbers = useMemo(() => {
    const set = new Set<string>();
    (existingAllCards || []).forEach((c: any) => {
      const cert = String(c?.certNumber || '').trim().toUpperCase();
      if (cert) set.add(cert);
    });
    return set;
  }, [existingAllCards]);

  // 離開前防呆：畫布上有尚未入庫的掃描圖時提醒，避免誤按 F5 / 返回遺失進度
  useEffect(() => {
    const hasUnsavedWork = Boolean(frontImageSrc) && !saveCompleteInfo;
    if (!hasUnsavedWork) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [frontImageSrc, saveCompleteInfo]);

  const handleResetForNextScan = () => {
    setSaveCompleteInfo(null);
    setIsQcModalOpen(false);
    setFrontImageSrc(null);
    setBackImageSrc(null);
    setFrontBoxes([]);
    setBackBoxes([]);
    setCards([]);
    cardsRef.current = [];
    setAiListingAnalysis(null);
    setSelectedFrontBoxId(null);
    setSelectedBackBoxId(null);
    setCurrentSopStep(1);
    setBatchApplyCategory('');
    setBatchApplyArea('');
    toast({ title: '已清空畫布', description: '可直接上傳下一組掃描圖繼續作業。' });
  };

  const handleApplyBatchCategory = (cat: string) => {
    if (!cat || cards.length === 0) return;
    setBatchApplyCategory(cat);
    setCards((prev) => {
      const updatedCat = prev.map((c) => ({ ...c, category: cat }));
      const allocated = computeNextSequentialInventoryCodes(
        updatedCat.map((c) => ({
          id: c.id,
          category: c.category,
          inventoryCode: c.inventoryCode,
        })),
        existingInventoryCodesRef.current
      );
      const next = updatedCat.map((c) => ({
        ...c,
        inventoryCode: allocated.get(c.id) || c.inventoryCode,
      }));
      cardsRef.current = next;
      return next;
    });
    const prefix = resolveInventoryPrefix(cat);
    toast({
      title: `已批次套用分類「${cat}」`,
      description: `共更新 ${cards.length} 張卡片，並自動順編 ${prefix} 4 碼庫存流水號。`,
    });
  };

  const handleApplyBatchArea = (area: string) => {
    if (!area || cards.length === 0) return;
    setBatchApplyArea(area);
    setCards(prev => prev.map(c => ({ ...c, targetArea: area })));
    const areaLabel = AREAS.find(a => a.id === area)?.name || area;
    toast({ title: `已批次套用上架分區「${areaLabel}」`, description: `共更新 ${cards.length} 張卡片。` });
  };

  // 整批進貨總成本自動均攤至每張卡片
  const handleDistributeBatchCost = () => {
    const totalCost = Number(batchTotalCostInput);
    if (!Number.isFinite(totalCost) || totalCost <= 0 || cards.length === 0) {
      toast({ variant: 'destructive', title: '請輸入大於 0 的進貨總成本' });
      return;
    }
    const perCardCost = Math.round(totalCost / cards.length);
    setCards((prev) => prev.map((c) => ({ ...c, costPrice: perCardCost } as any)));
    toast({
      title: '已完成成本均攤',
      description: `總成本 NT$${totalCost.toLocaleString()} ÷ ${cards.length} 張 ＝ 每張 NT$${perCardCost.toLocaleString()}。`,
    });
  };

  // 單張卡片一鍵緊貼去白邊
  const handleTrimSingleCardWhiteMargins = async (idx: number) => {
    const card = cards[idx];
    if (!card || !frontImgRef.current) return;
    const trimmedBox = trimCardWhiteMargins(frontImgRef.current, card.frontCropBox);
    setFrontBoxes((prev) => prev.map((b) => (b.id === card.frontCropBox.id ? trimmedBox : b)));
    try {
      const cropped = await cropImageFromSource(frontImgRef.current, trimmedBox);
      setCards((prev) =>
        prev.map((c, i) =>
          i === idx
            ? { ...c, frontCropBox: trimmedBox, frontPreview: cropped.dataUrl, frontBlob: cropped.blob }
            : c
        )
      );
      toast({ title: `已緊貼卡片 #${idx + 1} 外框去白邊` });
    } catch {
      toast({ variant: 'destructive', title: '去白邊失敗' });
    }
  };

  // 單張卡片重傳替換正面圖片
  const handleReplaceSingleCardFront = (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      setCards((prev) =>
        prev.map((c, i) =>
          i === idx
            ? { ...c, frontPreview: dataUrl, frontBlob: file, hasRemovedSticker: false }
            : c
        )
      );
      toast({ title: `已替換卡片 #${idx + 1} 正面圖片` });
    };
    reader.readAsDataURL(file);
  };

  // 載入多組佇列中的指定組別（並自動比對預查卡組編號）
  const loadQueueItemAt = (queue: Array<{ key: string; label: string; groupNum?: number; frontFile?: File; backFile?: File }>, targetIdx: number) => {
    const item = queue[targetIdx];
    if (!item) return;
    setScanQueueIndex(targetIdx);
    setFrontBoxes([]);
    setBackBoxes([]);
    setCards([]);
    setCurrentSopStep(1);
    if (item.frontFile) {
      const reader = new FileReader();
      reader.onload = () => setFrontImageSrc(String(reader.result || ''));
      reader.readAsDataURL(item.frontFile);
    } else {
      setFrontImageSrc(null);
    }
    if (item.backFile) {
      const reader = new FileReader();
      reader.onload = () => setBackImageSrc(String(reader.result || ''));
      reader.readAsDataURL(item.backFile);
    } else {
      setBackImageSrc(null);
    }
    if (item.groupNum !== undefined) {
      const matchedPreset = allPresetGroups.find((g) => g.groupNumber === item.groupNum);
      if (matchedPreset) setSelectedPresetGroupId(matchedPreset.id);
    }
    toast({
      title: `已載入佇列第 ${targetIdx + 1}/${queue.length} 組：${item.label}`,
      description: `${item.frontFile ? '含正面' : '缺正面'} · ${item.backFile ? '含背面' : '單面模式'}`,
    });
  };

  // 一次選取多組正反面照片，依檔名數字自動配對成佇列
  const handleBatchQueueUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const groupsMap = new Map<string, { key: string; label: string; groupNum?: number; frontFile?: File; backFile?: File }>();
    files.forEach((file) => {
      const base = file.name.replace(/\.[^.]+$/, '');
      const numMatch = base.match(/\d+/);
      const groupNum = numMatch ? Number(numMatch[0]) : undefined;
      const isBack = /反|背|back|b$/i.test(base);
      const key = groupNum !== undefined ? `g_${groupNum}` : `f_${base.replace(/正|反|背|front|back/gi, '').trim() || base}`;
      const existing = groupsMap.get(key) || {
        key,
        label: groupNum !== undefined ? `第 ${groupNum} 組` : base,
        groupNum,
      };
      if (isBack) existing.backFile = file;
      else if (!existing.frontFile) existing.frontFile = file;
      else existing.backFile = file;
      groupsMap.set(key, existing);
    });

    const sortedQueue = Array.from(groupsMap.values()).sort((a, b) => {
      if (a.groupNum !== undefined && b.groupNum !== undefined) return a.groupNum - b.groupNum;
      return a.label.localeCompare(b.label, 'zh-Hant');
    });

    setScanQueue(sortedQueue);
    loadQueueItemAt(sortedQueue, 0);
  };

  // 📋 預查卡表組別快速帶入狀態（內建 47 組 + Firestore 自訂新增組別，支援新增與刪除）
  const [selectedPresetGroupId, setSelectedPresetGroupId] = useState<string>('');
  const [isPresetManagerOpen, setIsPresetManagerOpen] = useState<boolean>(false);

  const customPresetGroupsQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'presetCardGroups') : null),
    [firestore]
  );
  const { data: customPresetGroupDocs } = useCollection<PresetCardGroup & { createdAt?: any }>(customPresetGroupsQuery);

  const presetMetaRef = useMemoFirebase(
    () => (firestore ? doc(firestore, 'systemConfig', 'presetCardGroupsMeta') : null),
    [firestore]
  );
  const { data: presetMetaDoc } = useDoc<{ deletedIds?: string[] }>(presetMetaRef);

  const deletedBuiltinIds = useMemo(() => {
    return new Set<string>(Array.isArray(presetMetaDoc?.deletedIds) ? presetMetaDoc.deletedIds : []);
  }, [presetMetaDoc]);

  const allPresetGroups = useMemo<ManagedPresetCardGroup[]>(() => {
    const customList: ManagedPresetCardGroup[] = (customPresetGroupDocs || [])
      .filter((g) => g && g.id && Array.isArray(g.cards) && g.cards.length > 0)
      .sort((a, b) => {
        const ta = typeof a.createdAt?.seconds === 'number' ? a.createdAt.seconds : 0;
        const tb = typeof b.createdAt?.seconds === 'number' ? b.createdAt.seconds : 0;
        return tb - ta;
      })
      .map((g) => ({ ...g, isCustom: true }));

    const builtinList: ManagedPresetCardGroup[] = [...BASEBALL_PRESET_GROUPS, ...FOOTBALL_PRESET_GROUPS, ...BASKETBALL_PRESET_GROUPS]
      .filter((g) => !deletedBuiltinIds.has(g.id))
      .map((g) => ({ ...g, isCustom: false }));

    return [...customList, ...builtinList];
  }, [customPresetGroupDocs, deletedBuiltinIds]);

  const selectedPresetGroup = allPresetGroups.find((g) => g.id === selectedPresetGroupId) || null;

  const handleSaveNewPresetGroups = async (newGroups: PresetCardGroup[]) => {
    if (!firestore || newGroups.length === 0) return;
    try {
      await Promise.all(
        newGroups.map((group) => {
          const cleanPayload: Record<string, any> = {
            id: String(group.id || `custom-${Date.now()}`).trim(),
            groupNumber: Number.isFinite(Number(group.groupNumber)) ? Math.floor(Number(group.groupNumber)) : 1,
            label: String(group.label || '自訂卡組').trim() || '自訂卡組',
            category: String(group.category || '籃球').trim() || '籃球',
            cards: (group.cards || []).map((c, idx) => ({
              inventoryCode: String(c.inventoryCode || `${group.groupNumber || 1}-${idx + 1}`).trim(),
              position: String(c.position || '').trim(),
              positionIndex: Number.isInteger(Number(c.positionIndex)) ? Number(c.positionIndex) : idx + 1,
              name: String(c.name || '').trim(),
              clValueUsd: c.clValueUsd !== null && c.clValueUsd !== undefined && Number.isFinite(Number(c.clValueUsd)) ? Number(c.clValueUsd) : null,
              twdPrice: c.twdPrice !== null && c.twdPrice !== undefined && Number.isFinite(Number(c.twdPrice)) ? Math.round(Number(c.twdPrice)) : null,
              ...(c.note && String(c.note).trim() ? { note: String(c.note).trim() } : {}),
            })),
            createdAt: serverTimestamp(),
          };
          if (group.statusTag && String(group.statusTag).trim()) {
            cleanPayload.statusTag = String(group.statusTag).trim();
          }
          return setDoc(doc(firestore, 'presetCardGroups', cleanPayload.id), cleanPayload);
        })
      );
      if (newGroups[0]?.id) {
        setSelectedPresetGroupId(newGroups[0].id);
      }
      toast({
        title: '預查卡組新增成功',
        description: `已匯入 ${newGroups.length} 組預查卡表（共 ${newGroups.reduce((s, g) => s + g.cards.length, 0)} 張卡片）。`,
      });
    } catch (err: any) {
      console.error('儲存預查卡組失敗:', err);
      toast({
        variant: 'destructive',
        title: '新增失敗',
        description: err?.message || '寫入資料庫時發生錯誤，請稍後再試。',
      });
      throw err;
    }
  };

  const handleDeletePresetGroup = async (group: ManagedPresetCardGroup) => {
    if (!firestore) return;
    try {
      if (group.isCustom) {
        await deleteDoc(doc(firestore, 'presetCardGroups', group.id));
      } else {
        await setDoc(
          doc(firestore, 'systemConfig', 'presetCardGroupsMeta'),
          { deletedIds: arrayUnion(group.id), updatedAt: serverTimestamp() },
          { merge: true }
        );
      }
      if (selectedPresetGroupId === group.id) {
        setSelectedPresetGroupId('');
      }
      toast({
        title: '已刪除預查卡組',
        description: `已將「${group.label}」從預查選單中移除。`,
      });
    } catch (err: any) {
      console.error('刪除預查卡組失敗:', err);
      toast({
        variant: 'destructive',
        title: '刪除失敗',
        description: err?.message || '刪除時發生錯誤，請稍後再試。',
      });
    }
  };

  const handleBatchDeletePresetGroups = async (groups: ManagedPresetCardGroup[]) => {
    if (!firestore || groups.length === 0) return;
    try {
      const customGroups = groups.filter((g) => g.isCustom);
      const builtinIds = groups.filter((g) => !g.isCustom).map((g) => g.id);

      const tasks: Promise<any>[] = customGroups.map((g) =>
        deleteDoc(doc(firestore, 'presetCardGroups', g.id))
      );
      if (builtinIds.length > 0) {
        tasks.push(
          setDoc(
            doc(firestore, 'systemConfig', 'presetCardGroupsMeta'),
            { deletedIds: arrayUnion(...builtinIds), updatedAt: serverTimestamp() },
            { merge: true }
          )
        );
      }

      await Promise.all(tasks);

      const deletedIdSet = new Set(groups.map((g) => g.id));
      if (selectedPresetGroupId && deletedIdSet.has(selectedPresetGroupId)) {
        setSelectedPresetGroupId('');
      }
      toast({
        title: `已批次刪除 ${groups.length} 組預查卡表`,
        description: `共移除 ${groups.reduce((s, g) => s + g.cards.length, 0)} 張預查卡片紀錄。`,
      });
    } catch (err: any) {
      console.error('批次刪除預查卡組失敗:', err);
      toast({
        variant: 'destructive',
        title: '批次刪除失敗',
        description: err?.message || '刪除時發生錯誤，請稍後再試。',
      });
    }
  };

  const handleRestoreBuiltinPresetGroups = async () => {
    if (!firestore) return;
    try {
      await setDoc(
        doc(firestore, 'systemConfig', 'presetCardGroupsMeta'),
        { deletedIds: [], updatedAt: serverTimestamp() },
        { merge: true }
      );
      toast({
        title: '已還原內建卡組',
        description: '所有原本內建的預查卡組已重新顯示於選單中。',
      });
    } catch (err: any) {
      console.error('還原內建卡組失敗:', err);
      toast({
        variant: 'destructive',
        title: '還原失敗',
        description: err?.message || '請稍後再試。',
      });
    }
  };

  const buildCardPatchFromPreset = (entry: PresetCardEntry, category: string): Partial<ScannedCardItem> => {
    const cardNumMatch = entry.name.match(/#[A-Za-z0-9-]+/);
    const autoFeatures: string[] = [];
    if (/\bRC\b/i.test(entry.name)) autoFeatures.push('RC');
    if (/\b(Auto|Autographs?|Signatures?|Signings?|Ink)\b/i.test(entry.name)) autoFeatures.push('AUTO');
    if (/\b(Patch|Jersey|Relics?|Memorabilia|Swatches?|Materials?)\b/i.test(entry.name)) autoFeatures.push('PATCH');
    if (/\/\d+/.test(entry.name)) autoFeatures.push('Numbered');

    const priceRangeText =
      entry.twdPrice !== null && entry.clValueUsd !== null
        ? `NT$ ${entry.twdPrice.toLocaleString()} (CL $${entry.clValueUsd.toFixed(2)})`
        : entry.note?.includes('查無成交')
        ? '查無成交（請手動估價）'
        : '';

    return {
      inventoryCode: entry.inventoryCode,
      presetPosition: entry.position,
      presetNote: entry.note || '',
      name: entry.name,
      formattedTitle: entry.name,
      category: category || '籃球',
      ...(entry.twdPrice !== null && entry.twdPrice > 0 ? { sellPrice: entry.twdPrice } : {}),
      cardNumber: cardNumMatch ? cardNumMatch[0] : '',
      features: autoFeatures,
      priceRange: priceRangeText,
      priceRationale: entry.note || (entry.clValueUsd !== null ? `CardLadder 參考錨定價 (CL $${entry.clValueUsd.toFixed(2)} × 1.3 × 33)` : ''),
    };
  };

  // 單張卡片對應預查卡表項目
  const handleSelectPresetEntryForCard = (cardIdx: number, inventoryCode: string) => {
    if (!selectedPresetGroup) return;
    if (!inventoryCode) {
      setCards((prev) =>
        prev.map((c, i) =>
          i === cardIdx ? { ...c, inventoryCode: '', presetPosition: '', presetNote: '' } : c
        )
      );
      return;
    }
    const entry = selectedPresetGroup.cards.find((e) => e.inventoryCode === inventoryCode);
    if (!entry) return;
    const patch = buildCardPatchFromPreset(entry, selectedPresetGroup.category);
    setCards((prev) => prev.map((c, i) => (i === cardIdx ? { ...c, ...patch } : c)));
  };

  // 整組一鍵帶入（支援「依掃描位置對齊」或「依序 #1~#6」）
  const handleApplyPresetGroup = (mode: 'position' | 'sequential') => {
    if (!selectedPresetGroup) return;
    if (cards.length === 0) {
      toast({ variant: 'destructive', title: '尚未有裁切卡片', description: '請先上傳掃描圖並切出卡片框，再套用預查組別。' });
      return;
    }

    const groupCards = selectedPresetGroup.cards;
    // 新版預查表順序為由左而右：上排左(1)、上排中(2)、上排右(3)、下排左(4)、下排中(5)、下排右(6)
    // 掃描自動排序同為由左而右：上排左(0)、上排中(1)、上排右(2)、下排左(3)、下排中(4)、下排右(5)
    // 若為舊版由右而左（首張標註「上排右」）之預查卡表，則自動依排反轉對齊，確保新舊表皆 100% 精準
    let orderedEntries: PresetCardEntry[] = [...groupCards];
    if (mode === 'position') {
      const isLegacyRightToLeft = Boolean(groupCards[0]?.position?.includes('上排右'));
      if (isLegacyRightToLeft) {
        const topRow = groupCards.slice(0, 3).reverse(); // 左→中→右
        const bottomRow = groupCards.slice(3).reverse(); // 左→中→右
        orderedEntries = [...topRow, ...bottomRow];
      }
    }

    let appliedCount = 0;
    let missingPriceCount = 0;
    setCards((prev) =>
      prev.map((card, idx) => {
        const entry = orderedEntries[idx];
        if (!entry) return card;
        appliedCount++;
        if (entry.twdPrice === null || entry.twdPrice <= 0) missingPriceCount++;
        return {
          ...card,
          ...buildCardPatchFromPreset(entry, selectedPresetGroup.category),
        };
      })
    );

    setCurrentSopStep(5);
    toast({
      title: `✅ 已套用「${selectedPresetGroup.label}」共 ${appliedCount} 張卡片！`,
      description:
        missingPriceCount > 0
          ? `其中 ${missingPriceCount} 張標記查無成交／價格異常，請核對後手動調整售價（每張也可單獨下拉重選對應）。`
          : '已自動帶入庫存代碼、完整卡名與新台幣參考價，可直接核對或進入品管入庫！',
    });
  };

  // 處理進度
  const [isAiDetectingFront, setIsAiDetectingFront] = useState(false);
  const [isAiDetectingBack, setIsAiDetectingBack] = useState(false);
  const [isBatchAiRunning, setIsBatchAiRunning] = useState(false);
  const [isBatchSlabOcrRunning, setIsBatchSlabOcrRunning] = useState(false);
  const [isBatchRemovingStickers, setIsBatchRemovingStickers] = useState(false);
  const [isBatchRemovingBackStickers, setIsBatchRemovingBackStickers] = useState(false);
  const [isSavingToDb, setIsSavingToDb] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ current: number; total: number } | null>(null);

  // 全域設定與檢視偏好
  const [lockStandardRatio, setLockStandardRatio] = useState(true); // 鎖定 2.5:3.5 比例
  const [hideBoxBadges, setHideBoxBadges] = useState(false); // 隱藏裁切框左上角 #1 編號標籤以方便看清卡片

  // 🌟 互動式空白貼紙橡皮擦工作台狀態（支援正面 & 背面）
  const [eraserCardIdx, setEraserCardIdx] = useState<number | null>(null);
  const [eraserSide, setEraserSide] = useState<'front' | 'back'>('front');
  const [eraserBox, setEraserBox] = useState<{ x: number; y: number; width: number; height: number }>({ x: 0, y: 0, width: 60, height: 25 });
  const [eraserBaseImage, setEraserBaseImage] = useState<string | null>(null);
  const [eraserImageDims, setEraserImageDims] = useState<{ width: number; height: number }>({ width: 500, height: 700 });
  const [eraserCleanPreviewUrl, setEraserCleanPreviewUrl] = useState<string | null>(null);
  const [showCleanPreview, setShowCleanPreview] = useState<boolean>(false);
  const [isEraserProcessing, setIsEraserProcessing] = useState<boolean>(false);
  const [isDraggingFront, setIsDraggingFront] = useState<boolean>(false);
  const [isDraggingBack, setIsDraggingBack] = useState<boolean>(false);

  // 處理正面圖片載入（支援點擊選擇與拖曳放置）
  const processFrontFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast({ variant: 'destructive', title: '格式不支援', description: '請上傳 JPG、PNG 或 WebP 圖片檔案。' });
      return;
    }

    const url = URL.createObjectURL(file);
    setFrontImageSrc((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });
    // 預設一個標準框
    const initialBox: CropBox = {
      id: uuidv4(),
      x: 10,
      y: 8,
      width: 25,
      height: 40,
      rotation: 0,
    };
    setFrontBoxes([initialBox]);
    setSelectedFrontBoxId(initialBox.id);

    setCards([{
      id: uuidv4(),
      index: 1,
      frontCropBox: initialBox,
      name: '卡片 #1',
      category: '籃球',
      sellPrice: 100,
      grade: 'RAW',
      targetArea: 'all',
      slabLabelText: '',
      certNumber: '',
      subgrades: '',
      formattedTitle: '',
      hasRemovedSticker: false,
    }]);

    // 若背面圖也已就緒，自動前進至步驟 2 (AI 邊框對齊)；否則留在步驟 1 方便順手補上背面圖
    if (backImageSrc) {
      setCurrentSopStep(2);
      toast({
        title: '正反面掃描圖已全部就緒！',
        description: '步驟 1 完成！請點選「AI 偵測邊框」自動精準分割正反面卡片。',
      });
    } else {
      toast({
        title: '已載入正面掃描圖',
        description: '建議順手於右側上傳【背面】照片（卡號、限量編號更齊全，查價更準確），或直接點選「進入步驟 2」。',
      });
    }
  };

  const handleFrontImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processFrontFile(file);
  };

  // 處理背面圖片載入（支援點擊選擇與拖曳放置）
  const processBackFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast({ variant: 'destructive', title: '格式不支援', description: '請上傳 JPG、PNG 或 WebP 圖片檔案。' });
      return;
    }

    const url = URL.createObjectURL(file);
    setBackImageSrc((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return url;
    });

    // 預設將正面的框複製到背面
    if (frontBoxes.length > 0) {
      const cloned = frontBoxes.map((b) => ({ ...b, id: uuidv4() }));
      setBackBoxes(cloned);
      setSelectedBackBoxId(cloned[0]?.id || null);
    }

    // 若正面已上傳且仍在步驟 1，順暢前進至步驟 2 (AI 邊框對齊)
    if (frontImageSrc && currentSopStep === 1) {
      setCurrentSopStep(2);
      toast({
        title: '正反面掃描圖已就緒！',
        description: '步驟 1 完成！請點選「AI 偵測邊框」自動分割並同步正反面裁切框。',
      });
    } else {
      toast({
        title: '已載入背面掃描圖',
        description: frontImageSrc
          ? '正反面皆已載入，系統將自動整合正反面資訊進行 AI 辨識與精準查價！'
          : '背面已就緒！請再上傳【正面】掃描圖即可開始 AI 分割與雙面辨識。',
      });
    }
  };

  // 處理背面圖片上傳
  const handleBackImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processBackFile(file);
  };

  // 依最新正面裁切框即時重新裁切預覽圖（支援僅重裁單一變動框，不影響其他已完成去貼紙的卡片）
  const recropFrontPreviews = async (
    boxesToCrop: CropBox[],
    forceAll: boolean = true,
    onlyBoxId?: string
  ) => {
    if (!frontImgRef.current) return;
    const croppedMap = new Map<string, { preview: string; blob?: Blob }>();
    for (let i = 0; i < boxesToCrop.length; i++) {
      const box = boxesToCrop[i];
      if (onlyBoxId && box.id !== onlyBoxId) continue;
      try {
        const res = await cropImageFromSource(frontImgRef.current, box);
        croppedMap.set(box.id, { preview: res.dataUrl, blob: res.blob });
      } catch (e) {
        console.error('Front crop preview error:', e);
      }
    }
    setCards((prevCards) => {
      const nextCards = boxesToCrop.map((box, idx) => {
        const existing = prevCards.find((c) => c.frontCropBox.id === box.id) || prevCards[idx];
        const recropped = croppedMap.get(box.id);
        const keepCleaned = !recropped
          ? Boolean(existing?.hasRemovedSticker)
          : !forceAll && Boolean(existing?.hasRemovedSticker && existing?.frontPreview);
        return {
          id: existing?.id || uuidv4(),
          index: idx + 1,
          frontCropBox: box,
          frontPreview: keepCleaned ? existing?.frontPreview : recropped?.preview || existing?.frontPreview,
          frontBlob: keepCleaned ? existing?.frontBlob : recropped?.blob || existing?.frontBlob,
          backCropBox: existing?.backCropBox,
          backPreview: existing?.backPreview,
          backBlob: existing?.backBlob,
          inventoryCode: existing?.inventoryCode || '',
          presetPosition: existing?.presetPosition || '',
          presetNote: existing?.presetNote || '',
          name: existing?.name || `卡片 #${idx + 1}`,
          category: existing?.category || '籃球',
          sellPrice: existing?.sellPrice || 100,
          costPrice: existing?.costPrice,
          grade: existing?.grade || 'RAW',
          gradingCompany: existing?.gradingCompany || '',
          player: existing?.player || '',
          year: existing?.year,
          brand: existing?.brand || '',
          series: existing?.series || '',
          rarity: existing?.rarity || '',
          cardNumber: existing?.cardNumber || '',
          serialNumber: existing?.serialNumber || '',
          features: existing?.features || [],
          tags: existing?.tags || [],
          description: existing?.description || '',
          targetArea: existing?.targetArea || 'all',
          slabLabelText: existing?.slabLabelText || '',
          certNumber: existing?.certNumber || '',
          subgrades: existing?.subgrades || '',
          formattedTitle: existing?.formattedTitle || '',
          hasRemovedSticker: keepCleaned,
          originalFrontBlob: keepCleaned ? existing?.originalFrontBlob : undefined,
          originalFrontPreview: keepCleaned ? existing?.originalFrontPreview : undefined,
          hasRemovedBackSticker: existing?.hasRemovedBackSticker || false,
          originalBackBlob: existing?.originalBackBlob,
          originalBackPreview: existing?.originalBackPreview,
          priceRange: existing?.priceRange || '',
          priceRationale: existing?.priceRationale || '',
          recommendedChannel: existing?.recommendedChannel,
          recommendedTier: existing?.recommendedTier,
          recommendedPoolId: existing?.recommendedPoolId,
          recommendedPoolName: existing?.recommendedPoolName,
          aiCompletenessScore: existing?.aiCompletenessScore,
          aiPricingStatus: existing?.aiPricingStatus,
          aiPricingNote: existing?.aiPricingNote,
          aiListingApplied: existing?.aiListingApplied,
        };
      });
      cardsRef.current = nextCards;
      return nextCards;
    });
  };

  // 依最新背面裁切框即時重新裁切背面縮圖（支援 forceAll=false 保護已完成去貼紙的背面圖）
  const recropBackPreviews = async (boxesToCrop: CropBox[], forceAll: boolean = true) => {
    if (!backImgRef.current) return;
    const croppedResults: Array<{ preview: string; blob?: Blob }> = [];
    for (let i = 0; i < boxesToCrop.length; i++) {
      try {
        const res = await cropImageFromSource(backImgRef.current, boxesToCrop[i]);
        croppedResults.push({ preview: res.dataUrl, blob: res.blob });
      } catch (e) {
        console.error('Back crop preview error:', e);
        croppedResults.push({ preview: '' });
      }
    }
    setCards((prevCards) => {
      const nextCards = prevCards.map((card, idx) => {
        const keepCleanedBack = !forceAll && Boolean(card.hasRemovedBackSticker && card.backPreview);
        return {
          ...card,
          backCropBox: boxesToCrop[idx],
          backPreview: keepCleanedBack ? card.backPreview : croppedResults[idx]?.preview || undefined,
          backBlob: keepCleanedBack ? card.backBlob : croppedResults[idx]?.blob || undefined,
          hasRemovedBackSticker: keepCleanedBack,
          originalBackBlob: keepCleanedBack ? card.originalBackBlob : undefined,
          originalBackPreview: keepCleanedBack ? card.originalBackPreview : undefined,
        };
      });
      cardsRef.current = nextCards;
      return nextCards;
    });
  };

  // 新增手動裁切框
  const handleAddCropBox = async (isFront: boolean) => {
    const currentBoxes = isFront ? frontBoxes : backBoxes;
    const offset = (currentBoxes.length % 5) * 3;
    const newBox: CropBox = {
      id: uuidv4(),
      x: Math.min(68, 12 + offset),
      y: Math.min(55, 10 + offset),
      width: 26,
      height: 38,
      rotation: 0,
    };
    const nextBoxes = [...currentBoxes, newBox];
    if (isFront) {
      setFrontBoxes(nextBoxes);
      setSelectedFrontBoxId(newBox.id);
      await recropFrontPreviews(nextBoxes, false);
    } else {
      setBackBoxes(nextBoxes);
      setSelectedBackBoxId(newBox.id);
      await recropBackPreviews(nextBoxes);
    }
    toast({ title: `已新增${isFront ? '正面' : '背面'}裁切框 #${nextBoxes.length}`, description: '可直接拖曳框體與四邊角點微調大小與位置。' });
  };

  // 刪除指定裁切框
  const handleDeleteCropBox = async (isFront: boolean, boxId: string) => {
    const currentBoxes = isFront ? frontBoxes : backBoxes;
    if (currentBoxes.length <= 1) {
      toast({ variant: 'destructive', title: '至少需保留 1 個裁切框' });
      return;
    }
    const nextBoxes = currentBoxes.filter((b) => b.id !== boxId);
    if (isFront) {
      setFrontBoxes(nextBoxes);
      setSelectedFrontBoxId(nextBoxes[0]?.id || null);
      await recropFrontPreviews(nextBoxes, false);
    } else {
      setBackBoxes(nextBoxes);
      setSelectedBackBoxId(nextBoxes[0]?.id || null);
      await recropBackPreviews(nextBoxes);
    }
  };

  // 當正面框數量或位置變化時，同步 cards 結構（不覆蓋已生成的最新預覽）
  useEffect(() => {
    setCards((prevCards) => {
      return frontBoxes.map((box, idx) => {
        const existing = prevCards.find((c) => c.frontCropBox.id === box.id) || prevCards[idx];
        const backBox = backBoxes[idx];
        return {
          id: existing?.id || uuidv4(),
          index: idx + 1,
          frontCropBox: box,
          frontPreview: existing?.frontPreview,
          frontBlob: existing?.frontBlob,
          backCropBox: backBox,
          backPreview: existing?.backPreview,
          backBlob: existing?.backBlob,
          inventoryCode: existing?.inventoryCode || '',
          presetPosition: existing?.presetPosition || '',
          presetNote: existing?.presetNote || '',
          name: existing?.name || `卡片 #${idx + 1}`,
          category: existing?.category || '籃球',
          sellPrice: existing?.sellPrice || 100,
          grade: existing?.grade || 'RAW',
          rarity: existing?.rarity || '',
          cardNumber: existing?.cardNumber || '',
          features: existing?.features || [],
          description: existing?.description || '',
          targetArea: existing?.targetArea || 'all',
          slabLabelText: existing?.slabLabelText || '',
          certNumber: existing?.certNumber || '',
          subgrades: existing?.subgrades || '',
          formattedTitle: existing?.formattedTitle || '',
          hasRemovedSticker: existing?.hasRemovedSticker || false,
          originalFrontBlob: existing?.originalFrontBlob,
          originalFrontPreview: existing?.originalFrontPreview,
          hasRemovedBackSticker: existing?.hasRemovedBackSticker || false,
          originalBackBlob: existing?.originalBackBlob,
          originalBackPreview: existing?.originalBackPreview,
          priceRange: existing?.priceRange || '',
          priceRationale: existing?.priceRationale || '',
        };
      });
    });
  }, [frontBoxes, backBoxes]);

  // 即時預覽重新採樣
  const refreshPreviews = async () => {
    if (!frontImgRef.current && !backImgRef.current) return;
    if (frontImgRef.current && frontBoxes.length > 0) {
      await recropFrontPreviews(frontBoxes, false);
    }
    if (backImgRef.current && backBoxes.length > 0) {
      await recropBackPreviews(backBoxes, false);
    }
  };

  // 快速生成正面網格並立即為每張卡片精確重新裁切
  const applyFrontGrid = async (rows: number, cols: number) => {
    const boxes = generateGridBoxes(rows, cols);
    setFrontBoxes(boxes);
    setSelectedFrontBoxId(boxes[0]?.id || null);

    if (backImageSrc) {
      setBackBoxes(boxes.map(b => ({ ...b, id: uuidv4() })));
    }

    // 立即為每張卡片生成高清獨立預覽，杜絕殘留舊圖或全圖
    if (frontImgRef.current) {
      const freshCards: ScannedCardItem[] = [];
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        let preview = '';
        let blob: Blob | undefined;
        try {
          const crop = await cropImageFromSource(frontImgRef.current, box);
          preview = crop.dataUrl;
          blob = crop.blob;
        } catch (err) {
          console.error('Grid crop error:', err);
        }
        freshCards.push({
          id: uuidv4(),
          index: i + 1,
          frontCropBox: box,
          frontPreview: preview,
          frontBlob: blob,
          name: `卡片 #${i + 1}`,
          category: '籃球',
          sellPrice: 100,
          grade: 'RAW',
          targetArea: 'all',
          features: [],
          hasRemovedSticker: false,
        });
      }
      setCards(freshCards);
    }

    setCurrentSopStep(3);
    toast({ title: `已生成 ${rows}x${cols} 共 ${rows * cols} 張卡片裁切框` });
  };

  // 一鍵複製正面框到背面並立即重新裁切背面縮圖
  const copyFrontBoxesToBack = async () => {
    if (frontBoxes.length === 0) return;
    const cloned = frontBoxes.map(b => ({ ...b, id: uuidv4() }));
    setBackBoxes(cloned);
    setSelectedBackBoxId(cloned[0]?.id || null);
    await recropBackPreviews(cloned);
    toast({ title: '已將正面框同步至背面', description: '卡片編號與背面縮圖已自動一對一對應！' });
  };

  // 一鍵鏡像背面框（左右翻轉對調）並立即重新裁切背面縮圖
  const mirrorBackBoxes = async () => {
    if (backBoxes.length === 0) return;
    const mirrored = backBoxes.map(b => ({
      ...b,
      x: Math.round((100 - b.x - b.width) * 10) / 10,
    }));
    setBackBoxes(mirrored);
    await recropBackPreviews(mirrored);
    toast({ title: '已鏡像翻轉背面框', description: '解決正反面翻轉掃描時左右順序對調的問題！' });
  };

  // 🌟 AI 自動偵測邊界框（使用 Gemini 4 原生 box_2d 精準定位，不再被本地演算法誤覆蓋）
  const runAiDetection = async (isFront: boolean) => {
    const imgRef = isFront ? frontImgRef : backImgRef;
    if (!imgRef.current) return;

    if (isFront) setIsAiDetectingFront(true);
    else setIsAiDetectingBack(true);

    try {
      // 1. 壓縮至 1536px 高清 JPEG（兼顧多卡邊緣清晰度與網路傳輸穩定性）
      const base64 = compressImageForDetection(imgRef.current, 1536);

      let detectedBoxes: CropBox[] = [];
      let cloudErrorMsg = '';

      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 35000);
        let res: Response;
        try {
          res = await adminFetch('/api/admin/scan-cards', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: base64, mode: 'detect' }),
            signal: controller.signal,
          });
        } finally {
          window.clearTimeout(timeoutId);
        }

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          cloudErrorMsg = data?.error || `雲端 AI 偵測失敗 (HTTP ${res.status})`;
          console.error('Cloud AI detect error:', cloudErrorMsg);
        } else if (Array.isArray(data.boxes) && data.boxes.length > 0) {
          const rawCount = data.boxes.length;
          detectedBoxes = data.boxes
            .map((b: any) => {
              const x = Math.max(0, Math.min(99, Math.round((Number(b.xmin) / 10) * 10) / 10));
              const y = Math.max(0, Math.min(99, Math.round((Number(b.ymin) / 10) * 10) / 10));
              const right = Math.max(x + 4, Math.min(100, Math.round((Number(b.xmax) / 10) * 10) / 10));
              const bottom = Math.max(y + 4, Math.min(100, Math.round((Number(b.ymax) / 10) * 10) / 10));
              return {
                id: uuidv4(),
                x,
                y,
                width: Math.round((right - x) * 10) / 10,
                height: Math.round((bottom - y) * 10) / 10,
                rotation: 0,
              };
            })
            .filter((b: CropBox) => {
              if (b.width < 4 || b.height < 4) return false;
              // 多卡時排除誤框整張掃描底板的超大框；單卡時保留滿版近拍卡
              if (rawCount > 1 && b.width > 92 && b.height > 92) return false;
              return true;
            });
        }
      } catch (apiErr: any) {
        cloudErrorMsg = apiErr?.message || '網路連線異常';
        console.warn('Cloud AI detect request failed:', apiErr);
      }

      // 2. 僅在雲端 AI 失敗或完全未偵測到卡片時才啟用本地備援（絕不覆蓋有效的雲端 AI 結果！）
      let usedLocalFallback = false;
      if (detectedBoxes.length === 0) {
        detectedBoxes = detectCardBoundariesLocally(imgRef.current);
        usedLocalFallback = true;
      }

      // 3. 動態行分群排序（由上而下、同一排由左而右）＋ 自動偵測微幅歪斜並拉正回正常角度
      detectedBoxes = sortCropBoxes(detectedBoxes).map((box) => {
        if (!imgRef.current) return box;
        const deskewAngle = detectCardSkewAngle(imgRef.current, box);
        return deskewAngle !== 0 ? { ...box, rotation: deskewAngle } : box;
      });

      if (usedLocalFallback) {
        toast({
          variant: cloudErrorMsg ? 'destructive' : 'default',
          title: cloudErrorMsg ? '雲端 AI 偵測異常，已切換本地邊緣偵測' : '已啟用本地智慧邊緣偵測',
          description: cloudErrorMsg
            ? `${cloudErrorMsg}。已先為您框出 ${detectedBoxes.length} 張卡片，您可直接拖曳邊框微調。`
            : `已定位 ${detectedBoxes.length} 張卡片邊界，可直接拖曳邊框與角點微調。`,
        });
      } else {
        toast({
          title: `PRO AI 成功精準定位 ${detectedBoxes.length} 張卡片邊界`,
          description: '若需微調任一邊界，可直接拖曳畫布上的裁切框或四角控制點！',
        });
      }

      if (isFront) {
        setFrontBoxes(detectedBoxes);
        setSelectedFrontBoxId(detectedBoxes[0]?.id || null);

        // 立即生成每張卡片的真實高清裁切預覽
        await recropFrontPreviews(detectedBoxes, true);

        // SOP 流程前進至步驟 3 (正反面雙面 AI 辨識)
        setCurrentSopStep(3);
      } else {
        setBackBoxes(detectedBoxes);
        setSelectedBackBoxId(detectedBoxes[0]?.id || null);
        await recropBackPreviews(detectedBoxes);
        // 偵測背面完成後前進至步驟 3 (正反面雙面 AI 辨識)
        setCurrentSopStep(3);
      }

    } catch (e: any) {
      toast({ variant: 'destructive', title: '偵測錯誤', description: e.message || '偵測出錯' });
    } finally {
      if (isFront) setIsAiDetectingFront(false);
      else setIsAiDetectingBack(false);
    }
  };

  // 🌟 一鍵同時對正面與背面各自執行獨立 AI 邊框偵測（避免背面直接套用正面座標導致偏移跑版）
  const runDualAiDetection = async () => {
    const tasks: Promise<void>[] = [];
    if (frontImageSrc && frontImgRef.current) {
      tasks.push(runAiDetection(true));
    }
    if (backImageSrc && backImgRef.current) {
      tasks.push(runAiDetection(false));
    }
    if (tasks.length === 0) return;
    await Promise.all(tasks);
  };

  // 單張卡片 PRO 智慧辨識（若有背面圖會自動連同背面一起送給 AI 雙面聯判，精準抓出卡號與限量編號）
  const runSingleAiRecognize = async (index: number, overrideCard?: ScannedCardItem) => {
    const card = overrideCard || cardsRef.current[index];
    if (!card || !frontImgRef.current) return;

    setCards(prev => {
      const next = prev.map((c, i) => i === index ? { ...c, isAiRecognizing: true } : c);
      cardsRef.current = next;
      return next;
    });

    try {
      // 使用輕量高清 JPEG（<= 1280px）送給 AI，杜絕原始大尺寸 PNG 導致 413 傳輸失敗
      const aiDataUrl = await cropImageForAi(frontImgRef.current, card.frontCropBox, 1280);
      let backAiDataUrl: string | undefined;
      const targetBackBox = card.backCropBox || backBoxesRef.current[index];
      if (backImgRef.current && targetBackBox) {
        try {
          backAiDataUrl = await cropImageForAi(backImgRef.current, targetBackBox, 1280);
        } catch (backCropErr) {
          console.warn('Back crop for AI failed, continuing with front only:', backCropErr);
        }
      }

      const res = await adminFetch('/api/admin/scan-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: aiDataUrl,
          ...(backAiDataUrl ? { backImage: backAiDataUrl } : {}),
          mode: 'recognize',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `AI 辨識失敗 (HTTP ${res.status})`);

      let assignedCode = '';
      setCards(prev => {
        const next = prev.map((c, i) => {
          if (i !== index) return c;
          const newTitle = data.formattedTitle || data.name || c.name;
          const resolvedGrade = data.grade || c.grade;
          const resolvedYear = Number.isFinite(Number(data.year)) && Number(data.year) >= 1900 ? Math.round(Number(data.year)) : c.year;
          const resolvedCategory = data.category || c.category;
          const nextInventoryCode = resolveAutoInventoryCodeForCard(prev, c.id, resolvedCategory, c.inventoryCode);
          assignedCode = nextInventoryCode;
          return {
            ...c,
            isAiRecognizing: false,
            name: newTitle,
            player: data.name || c.player,
            year: resolvedYear,
            series: data.series || c.series,
            category: resolvedCategory,
            inventoryCode: nextInventoryCode,
            sellPrice: data.suggestedPrice || c.sellPrice,
            grade: resolvedGrade,
            gradingCompany: inferGradingCompany(resolvedGrade, data.slabLabelText || c.slabLabelText),
            rarity: data.features?.[0] || c.rarity,
            cardNumber: data.cardNumber || c.cardNumber,
            features: data.features || c.features,
            description: data.description || c.description,
            slabLabelText: data.slabLabelText || c.slabLabelText || '',
            certNumber: data.certNumber || c.certNumber || '',
            subgrades: data.subgrades || c.subgrades || '',
            formattedTitle: data.formattedTitle || c.formattedTitle || '',
          };
        });
        cardsRef.current = next;
        return next;
      });

      toast({ 
        title: `卡片 #${index + 1} ${backAiDataUrl ? '正反面雙圖' : '正面'}智慧辨識完成！`, 
        description: `${data.name} · ${data.grade}${assignedCode ? ` · 編號 ${assignedCode}` : ''}${data.cardNumber ? ` · ${data.cardNumber}` : ''}` 
      });
    } catch (e: any) {
      setCards(prev => {
        const next = prev.map((c, i) => i === index ? { ...c, isAiRecognizing: false } : c);
        cardsRef.current = next;
        return next;
      });
      toast({ variant: 'destructive', title: '辨識出錯', description: e.message });
    }
  };

  // 單張卡片專屬：PSA/BGS 標籤文字自動抓取 (OCR)
  const runSingleSlabOcr = async (index: number) => {
    const card = cards[index];
    if (!card || !frontImgRef.current) return;

    setCards(prev => prev.map((c, i) => i === index ? { ...c, isOcrRunning: true } : c));

    try {
      const aiDataUrl = await cropImageForAi(frontImgRef.current, card.frontCropBox, 1280);

      const res = await adminFetch('/api/admin/scan-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: aiDataUrl, mode: 'ocr_slab' }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `標籤辨識失敗 (HTTP ${res.status})`);

      setCards(prev => {
        const next = prev.map((c, i) => {
          if (i !== index) return c;
          const newSlabText = data.slabLabelText || c.slabLabelText || '';
          const newTitle = data.formattedTitle || newSlabText || c.name;
          const resolvedCategory = data.category || c.category;
          const nextInventoryCode = resolveAutoInventoryCodeForCard(prev, c.id, resolvedCategory, c.inventoryCode);
          return {
            ...c,
            isOcrRunning: false,
            slabLabelText: newSlabText,
            certNumber: data.certNumber || c.certNumber || '',
            subgrades: data.subgrades || c.subgrades || '',
            formattedTitle: data.formattedTitle || c.formattedTitle || '',
            grade: data.grade || c.grade,
            name: newTitle || c.name,
            category: resolvedCategory,
            inventoryCode: nextInventoryCode,
            cardNumber: data.cardNumber || c.cardNumber,
            sellPrice: (c.sellPrice === 100 && data.suggestedPrice) ? data.suggestedPrice : c.sellPrice,
          };
        });
        cardsRef.current = next;
        return next;
      });

      toast({ 
        title: `卡片 #${index + 1} PSA/BGS 標籤文字抓取成功！`, 
        description: data.slabLabelText ? `抓取: ${data.slabLabelText.slice(0, 36)}...` : (data.grade || '完成標籤提取') 
      });
    } catch (e: any) {
      setCards(prev => prev.map((c, i) => i === index ? { ...c, isOcrRunning: false } : c));
      toast({ variant: 'destructive', title: '標籤抓取失敗', description: e.message });
    }
  };

  // 一鍵自動抓取全體 PSA/BGS 標籤文字
  const runBatchSlabOcr = async () => {
    if (!frontImgRef.current || cards.length === 0) return;
    setIsBatchSlabOcrRunning(true);

    try {
      toast({ title: '開始抓取全體 PSA/BGS 標籤文字...', description: `共 ${cards.length} 張卡片將以 3 路併發加速解析鑑定標籤。` });

      await runWithConcurrency(cards, 3, async (_card, idx) => {
        await runSingleSlabOcr(idx);
      });

      toast({ title: '🎉 全體卡片 PSA/BGS 標籤文字抓取完畢！' });
    } finally {
      setIsBatchSlabOcrRunning(false);
    }
  };

  // 套用標籤文字或標準格式化品名為卡片名稱
  const applySlabTextToTitle = (index: number) => {
    const card = cards[index];
    if (!card) return;
    const targetText = card.formattedTitle || card.slabLabelText;
    if (!targetText) {
      toast({ variant: 'destructive', title: '尚無標籤文字', description: '請先點擊「抓取標籤」進行辨識。' });
      return;
    }
    setCards(prev => prev.map((c, i) => i === index ? { ...c, name: targetText } : c));
    toast({ title: '已將標籤文字套用為卡片品名！' });
  };

  // 複製標籤文字至剪貼簿
  const copySlabText = (index: number) => {
    const card = cards[index];
    if (!card?.slabLabelText) {
      toast({ variant: 'destructive', title: '尚無標籤文字可複製' });
      return;
    }
    navigator.clipboard.writeText(card.slabLabelText);
    toast({ title: '已複製標籤文字至剪貼簿！' });
  };

  // 復原單張卡片原圖 (保留貼紙標籤，支援正面 & 背面)
  const handleRestoreOriginalCard = (index: number, side: 'front' | 'back' = 'front') => {
    const card = cards[index];
    if (!card) return;

    if (side === 'back') {
      if (!card.hasRemovedBackSticker) return;
      if (card.originalBackBlob && card.originalBackPreview) {
        setCards((prev) => {
          const next = prev.map((c, i) =>
            i === index
              ? {
                  ...c,
                  backBlob: c.originalBackBlob,
                  backPreview: c.originalBackPreview,
                  hasRemovedBackSticker: false,
                }
              : c
          );
          cardsRef.current = next;
          return next;
        });
        toast({ title: `卡片 #${index + 1} 背面已復原原始圖片（保留貼紙標籤）` });
      }
      if (eraserCardIdx === index && eraserSide === 'back') {
        setEraserCardIdx(null);
      }
      return;
    }

    if (!card.hasRemovedSticker) return;

    if (card.originalFrontBlob && card.originalFrontPreview) {
      setCards((prev) => {
        const next = prev.map((c, i) =>
          i === index
            ? {
                ...c,
                frontBlob: c.originalFrontBlob,
                frontPreview: c.originalFrontPreview,
                hasRemovedSticker: false,
              }
            : c
        );
        cardsRef.current = next;
        return next;
      });
      toast({ title: `卡片 #${index + 1} 正面已復原原始圖片（保留貼紙標籤）` });
    }
    if (eraserCardIdx === index && eraserSide === 'front') {
      setEraserCardIdx(null);
    }
  };

  // 開啟貼紙微調與消除工作台（支援正面與背面）
  const openStickerEraser = async (index: number, side: 'front' | 'back' = 'front') => {
    const card = cards[index];
    if (!card) return;

    let baseImgUrl: string | undefined;
    if (side === 'back') {
      baseImgUrl = card.backPreview;
      if (!baseImgUrl && backImgRef.current && card.backCropBox) {
        const crop = await cropImageFromSource(backImgRef.current, card.backCropBox);
        baseImgUrl = crop.dataUrl;
        setCards((prev) => {
          const next = prev.map((c, i) =>
            i === index ? { ...c, backPreview: crop.dataUrl, backBlob: crop.blob } : c
          );
          cardsRef.current = next;
          return next;
        });
      }
      if (!baseImgUrl) {
        toast({ variant: 'destructive', title: '尚未生成背面卡片影像', description: '請先上傳背面照片並完成背面邊框對齊。' });
        return;
      }
    } else {
      baseImgUrl = card.frontPreview;
      if (!baseImgUrl && frontImgRef.current) {
        const crop = await cropImageFromSource(frontImgRef.current, card.frontCropBox);
        baseImgUrl = crop.dataUrl;
        setCards((prev) => {
          const next = prev.map((c, i) =>
            i === index ? { ...c, frontPreview: crop.dataUrl, frontBlob: crop.blob } : c
          );
          cardsRef.current = next;
          return next;
        });
      }
      if (!baseImgUrl) {
        toast({ variant: 'destructive', title: '尚未生成正面卡片影像' });
        return;
      }
    }

    setEraserSide(side);
    setEraserCardIdx(index);
    setEraserBaseImage(baseImgUrl);
    setShowCleanPreview(false);
    setEraserCleanPreviewUrl(null);

    // 取得圖片自然寬高並自動鎖定貼紙 (使用 safeLoadImage 杜絕 CORS 載入失敗)
    try {
      const img = await safeLoadImage(baseImgUrl);
      const w = img.naturalWidth || 500;
      const h = img.naturalHeight || 700;
      setEraserImageDims({ width: w, height: h });

      const detected = await detectWhiteStickerBox(img);
      setEraserBox({
        x: detected.x,
        y: detected.y,
        width: detected.width,
        height: detected.height,
      });
    } catch (e) {
      console.warn('Sticker detection fallback in modal:', e);
      setEraserBox({
        x: 15,
        y: 15,
        width: 80,
        height: 30,
      });
    }
  };

  // 在工作台圖片上點擊，自動連通捕捉貼紙邊界
  const handleEraserImageClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!eraserBaseImage) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickRatioX = (e.clientX - rect.left) / rect.width;
    const clickRatioY = (e.clientY - rect.top) / rect.height;

    const px = Math.round(clickRatioX * eraserImageDims.width);
    const py = Math.round(clickRatioY * eraserImageDims.height);

    try {
      const snapped = await detectStickerAtPoint(eraserBaseImage, px, py);
      setEraserBox({
        x: snapped.x,
        y: snapped.y,
        width: snapped.width,
        height: snapped.height,
      });
      setShowCleanPreview(false);
      setEraserCleanPreviewUrl(null);
      toast({ title: '🎯 已自動連通捕捉貼紙邊界！' });
    } catch (err) {
      console.warn('Click snap error:', err);
    }
  };

  // 預覽消除效果切換
  const handleToggleEraserPreview = async (enable: boolean) => {
    if (!enable) {
      setShowCleanPreview(false);
      return;
    }
    if (!eraserBaseImage) return;

    try {
      setIsEraserProcessing(true);
      const cleaned = await removeTopLeftLabelFromImage(eraserBaseImage, eraserBox);
      setEraserCleanPreviewUrl(cleaned.dataUrl);
      setShowCleanPreview(true);
    } catch (e: any) {
      toast({ variant: 'destructive', title: '預覽生成失敗', description: e.message });
    } finally {
      setIsEraserProcessing(false);
    }
  };

  // 確認套用消除結果
  const handleApplyEraserClean = async () => {
    if (eraserCardIdx === null || !eraserBaseImage) return;
    setIsEraserProcessing(true);

    try {
      const card = cards[eraserCardIdx];
      const backupBlob = card.originalFrontBlob || card.frontBlob;
      const backupPreview = card.originalFrontPreview || card.frontPreview || eraserBaseImage;

      const cleaned = await removeTopLeftLabelFromImage(eraserBaseImage, eraserBox);

      setCards(prev => prev.map((c, i) => i === eraserCardIdx ? {
        ...c,
        frontBlob: cleaned.blob,
        frontPreview: cleaned.dataUrl,
        originalFrontBlob: backupBlob,
        originalFrontPreview: backupPreview,
        hasRemovedSticker: true,
        isRemovingSticker: false,
      } : c));

      toast({
        title: `🎉 卡片 #${eraserCardIdx + 1} 左上空白貼紙已成功消除！`,
        description: `已平滑修復選取範圍 (${eraserBox.width}x${eraserBox.height}px)。`,
      });

      setEraserCardIdx(null);
    } catch (e: any) {
      toast({ variant: 'destructive', title: '消除失敗', description: e.message });
    } finally {
      setIsEraserProcessing(false);
    }
  };

  // 單張卡片：一鍵快速去除左上角白色空白貼紙 (或復原)
  const handleRemoveSticker = async (index: number) => {
    const card = cards[index];
    if (!card) return;

    // 若已經去除過標籤，再次點擊為「復原原始圖片」
    if (card.hasRemovedSticker) {
      handleRestoreOriginalCard(index);
      return;
    }

    // 開始執行去除
    setCards(prev => prev.map((c, i) => i === index ? { ...c, isRemovingSticker: true } : c));

    try {
      let sourceDataUrl = card.frontPreview;
      if (!sourceDataUrl && frontImgRef.current) {
        const crop = await cropImageFromSource(frontImgRef.current, card.frontCropBox);
        sourceDataUrl = crop.dataUrl;
      }

      if (!sourceDataUrl) throw new Error('尚未生成正面預覽圖');

      const backupBlob = card.frontBlob;
      const backupPreview = card.frontPreview || sourceDataUrl;

      // 呼叫智慧無痕修復演算法 (具備全自動連通與標準位置備援)
      const cleaned = await removeTopLeftLabelFromImage(sourceDataUrl);

      setCards(prev => prev.map((c, i) => i === index ? {
        ...c,
        frontBlob: cleaned.blob,
        frontPreview: cleaned.optimizedDataUrl || cleaned.dataUrl,
        originalFrontBlob: backupBlob,
        originalFrontPreview: backupPreview,
        hasRemovedSticker: true,
        isRemovingSticker: false,
      } : c));

      toast({ 
        title: `🎉 卡片 #${index + 1} 左上空白貼紙已成功去除！`, 
        description: '已無痕修復外殼與卡面邊界，若需自訂選框可點擊「🎯」調整。' 
      });
    } catch (e: any) {
      setCards(prev => prev.map((c, i) => i === index ? { ...c, isRemovingSticker: false } : c));
      toast({ variant: 'destructive', title: '去除標籤出錯', description: e.message });
      openStickerEraser(index);
    }
  };

  // 批次去除全體卡片左上角白色標籤貼紙
  const handleBatchRemoveStickers = async () => {
    if (cards.length === 0) return;
    setIsBatchRemovingStickers(true);
    toast({ title: '開始全體掃描去除左上角白色貼紙標籤...' });
    let count = 0;
    const removedIndices: number[] = [];

    try {
      const updatedCards = [...cards];

      for (let i = 0; i < updatedCards.length; i++) {
        const card = updatedCards[i];
        if (card.hasRemovedSticker) continue;

        let sourceDataUrl = card.frontPreview;
        let sourceBlob = card.frontBlob;
        if (!sourceDataUrl && frontImgRef.current && card.frontCropBox) {
          const crop = await cropImageFromSource(frontImgRef.current, card.frontCropBox);
          sourceDataUrl = crop.dataUrl;
          sourceBlob = crop.blob;
        }
        if (!sourceDataUrl) continue;

        // 僅對檢測出含有白色貼紙標籤的卡片進行處理 (避免破壞乾淨無貼紙的 PSA 卡)
        const detected = await detectWhiteStickerBox(sourceDataUrl);
        if (detected && detected.found) {
          const backupBlob = sourceBlob;
          const backupPreview = sourceDataUrl;
          const cleaned = await removeTopLeftLabelFromImage(sourceDataUrl, detected);

          updatedCards[i] = {
            ...card,
            frontBlob: cleaned.blob,
            frontPreview: cleaned.optimizedDataUrl || cleaned.dataUrl,
            originalFrontBlob: backupBlob,
            originalFrontPreview: backupPreview,
            hasRemovedSticker: true,
          };
          count++;
          removedIndices.push(i + 1);
        }
      }

      setCards(updatedCards);

      if (count > 0) {
        toast({ 
          title: `🎉 成功為 ${count} 張卡片清除左上角空白標籤貼紙！`, 
          description: `已處理卡片：#${removedIndices.join(', #')}。未貼標籤的乾淨評級卡已自動完整保留原貌。`
        });
      } else {
        toast({ 
          title: '已檢查全體卡片：未偵測到需要去除的空白貼紙', 
          description: '若卡片上有特殊標籤，可點選卡片縮圖旁的「去掉貼紙」或「🎯 調整」手動圈選清除。'
        });
      }

      // 步驟 4 完成後，引導至步驟 5 (上傳背面照片)
      setCurrentSopStep(5);
    } catch (e: any) {
      toast({ variant: 'destructive', title: '批次處理失敗', description: e.message });
    } finally {
      setIsBatchRemovingStickers(false);
    }
  };

  // ✨ 批次 AI 強力無痕去除全體卡片貼紙（Nano Banana 影像重建，2 路併發，支援正面或背面）
  const handleBatchAiPowerRemoveStickers = async (side: 'front' | 'back' = 'front') => {
    const targetCards = cardsRef.current;
    if (targetCards.length === 0) return;
    const isBack = side === 'back';
    const sideLabel = isBack ? '背面' : '正面';

    if (isBack) {
      const hasAnyBack = targetCards.some((c) => Boolean(c.backPreview || (backImgRef.current && c.backCropBox)));
      if (!hasAnyBack) {
        toast({
          variant: 'destructive',
          title: '尚未載入卡片背面影像',
          description: '請先上傳背面照片並對齊背面邊框，再執行批次背面去貼紙。',
        });
        return;
      }
      setIsBatchRemovingBackStickers(true);
    } else {
      setIsBatchRemovingStickers(true);
    }

    toast({
      title: `✨ 開始批次 AI 強力無痕去除${sideLabel}貼紙...`,
      description: `正在以 Nano Banana 影像模型處理 ${targetCards.length} 張卡片${sideLabel}，會完整保留原圖備份供隨時復原。`,
    });

    let successCount = 0;
    try {
      await runWithConcurrency(targetCards, 2, async (card, idx) => {
        let sourceDataUrl = isBack ? card.backPreview : card.frontPreview;
        let sourceBlob = isBack ? card.backBlob : card.frontBlob;
        if (!sourceDataUrl) {
          if (isBack && backImgRef.current && card.backCropBox) {
            const crop = await cropImageFromSource(backImgRef.current, card.backCropBox);
            sourceDataUrl = crop.dataUrl;
            sourceBlob = crop.blob;
          } else if (!isBack && frontImgRef.current && card.frontCropBox) {
            const crop = await cropImageFromSource(frontImgRef.current, card.frontCropBox);
            sourceDataUrl = crop.dataUrl;
            sourceBlob = crop.blob;
          }
        }
        if (!sourceDataUrl) return;

        setCards((prev) =>
          prev.map((c, i) =>
            i === idx ? (isBack ? { ...c, isRemovingBackSticker: true } : { ...c, isRemovingSticker: true }) : c
          )
        );

        try {
          const backupBlob = isBack
            ? card.originalBackBlob || sourceBlob
            : card.originalFrontBlob || sourceBlob;
          const backupPreview = isBack
            ? card.originalBackPreview || sourceDataUrl
            : card.originalFrontPreview || sourceDataUrl;
          const aiRes = await runAiPowerStickerRemoval({
            imageSource: sourceDataUrl,
            boxes: [],
            lockOutsidePixels: false,
          });
          successCount++;
          setCards((prev) => {
            const next = prev.map((c, i) =>
              i === idx
                ? isBack
                  ? {
                      ...c,
                      backBlob: aiRes.blob,
                      backPreview: aiRes.dataUrl,
                      originalBackBlob: backupBlob,
                      originalBackPreview: backupPreview,
                      hasRemovedBackSticker: true,
                      isRemovingBackSticker: false,
                    }
                  : {
                      ...c,
                      frontBlob: aiRes.blob,
                      frontPreview: aiRes.dataUrl,
                      originalFrontBlob: backupBlob,
                      originalFrontPreview: backupPreview,
                      hasRemovedSticker: true,
                      isRemovingSticker: false,
                    }
                : c
            );
            cardsRef.current = next;
            return next;
          });
        } catch (err: any) {
          console.warn(`Card #${idx + 1} (${sideLabel}) AI sticker remove failed:`, err);
          setCards((prev) =>
            prev.map((c, i) =>
              i === idx ? (isBack ? { ...c, isRemovingBackSticker: false } : { ...c, isRemovingSticker: false }) : c
            )
          );
        }
      });

      if (successCount > 0) {
        toast({
          title: `🎉 批次${sideLabel} AI 強力去貼紙完成（共 ${successCount} 張）！`,
          description: '點擊任一卡片縮圖可放大對比「修復前 / 修復後」，不滿意可隨時一鍵復原原圖。',
        });
      } else {
        toast({
          variant: 'destructive',
          title: `批次${sideLabel} AI 去貼紙未完成`,
          description: '請點選單張卡片的去貼紙按鈕進行精準框選修復。',
        });
      }
    } finally {
      if (isBack) {
        setIsBatchRemovingBackStickers(false);
      } else {
        setIsBatchRemovingStickers(false);
      }
    }
  };

  // 套用新版「AI 強力去除貼紙工作台」修復結果至指定掃描卡片（支援正面 & 背面）
  const handleApplyAiStickerWorkbench = (result: AiStickerRemoverResult) => {
    if (eraserCardIdx === null) return;
    const targetIdx = eraserCardIdx;
    const isBack = eraserSide === 'back';
    setCards((prev) => {
      const next = prev.map((c, i) => {
        if (i !== targetIdx) return c;
        if (isBack) {
          const backupBlob = c.originalBackBlob || c.backBlob;
          const backupPreview = c.originalBackPreview || c.backPreview || eraserBaseImage || undefined;
          return {
            ...c,
            backBlob: result.blob,
            backPreview: result.dataUrl,
            originalBackBlob: backupBlob,
            originalBackPreview: backupPreview,
            hasRemovedBackSticker: true,
            isRemovingBackSticker: false,
          };
        }
        const backupBlob = c.originalFrontBlob || c.frontBlob;
        const backupPreview = c.originalFrontPreview || c.frontPreview || eraserBaseImage || undefined;
        return {
          ...c,
          frontBlob: result.blob,
          frontPreview: result.dataUrl,
          originalFrontBlob: backupBlob,
          originalFrontPreview: backupPreview,
          hasRemovedSticker: true,
          isRemovingSticker: false,
        };
      });
      cardsRef.current = next;
      return next;
    });
    toast({
      title: `✨ 卡片 #${targetIdx + 1} ${isBack ? '背面' : '正面'}已套用${result.engine === 'ai' ? ' AI 強力無痕' : '快速混色'}去貼紙！`,
      description: '已保留原圖備份，放大檢視即可對比修復前後，隨時可復原。',
    });
  };

  // 一鍵 PRO 智慧辨識全部正面卡片
  const runBatchAiRecognize = async (sourceCards?: ScannedCardItem[]) => {
    const targetCards = sourceCards || cardsRef.current;
    if (!frontImgRef.current || targetCards.length === 0) return;
    setIsBatchAiRunning(true);

    try {
      toast({ title: '開始批次 PRO 智慧辨識...', description: `共 ${targetCards.length} 張卡片將以 3 路併發進行 AI 視覺解析。` });

      await runWithConcurrency(targetCards, 3, async (cardItem, idx) => {
        await runSingleAiRecognize(idx, cardItem);
      });

      toast({ title: '🎉 全部卡片 PRO 智慧辨識完畢！', description: '已結合正反面資訊完成辨識，接下來可直接聯網查詢精準市場卡價。' });
      // 步驟 3 完成後，引導至步驟 4 (聯網查詢卡價)
      setCurrentSopStep(4);
    } finally {
      setIsBatchAiRunning(false);
    }
  };

  // 🌟 SOP 步驟 4：查詢市場卡價行情 (整合正反面卡號、限量、評級標籤，聯網比對 eBay / 130point / 台灣市場行情)
  const handleBatchPriceCheck = async (options?: { openQcAfter?: boolean; sourceCards?: ScannedCardItem[] }) => {
    const targetCards = options?.sourceCards || cardsRef.current;
    if (targetCards.length === 0) return;
    setIsBatchPriceChecking(true);

    try {
      toast({
        title: '正在聯網查詢市場卡價行情...',
        description: `依據正反面完整品名、卡號、限量與評級等級，比對全體 ${targetCards.length} 張卡片的近期成交估價。`,
      });

      const payloadCards = targetCards.map(c => ({
        id: c.id,
        name: c.name,
        formattedTitle: c.formattedTitle || '',
        category: c.category,
        grade: c.grade || 'RAW',
        cardNumber: c.cardNumber || '',
        certNumber: c.certNumber || '',
        subgrades: c.subgrades || '',
        rarity: c.rarity || '',
        features: c.features || [],
        slabLabelText: c.slabLabelText || '',
        description: c.description || '',
        hasBackImage: Boolean(c.backPreview),
        currentPrice: c.sellPrice,
      }));

      const res = await adminFetch('/api/admin/scan-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'price_estimate', cardList: payloadCards }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `市場行情查詢失敗 (HTTP ${res.status})`);
      const estimates: Array<{ id: string; suggestedPrice: number; priceRange: string; rationale: string }> = data.estimates || [];

      if (estimates.length === 0) {
        throw new Error('AI 未回傳有效估價資料，請確認卡片品名與評級後重試');
      }

      setCards(prev => {
        const next = prev.map(card => {
          const est = estimates.find(e => e.id === card.id);
          if (est) {
            return {
              ...card,
              sellPrice: est.suggestedPrice || card.sellPrice,
              priceRange: est.priceRange || '',
              priceRationale: est.rationale || '',
            };
          }
          return card;
        });
        cardsRef.current = next;
        return next;
      });

      // 步驟 4 完成後，前進至步驟 5 (品管核對)
      setCurrentSopStep(5);
      if (options?.openQcAfter !== false) {
        setIsQcModalOpen(true);
      }

      toast({
        title: data.usedLiveSearch ? '🎉 即時聯網卡價查詢完畢！' : '🎉 AI 卡價行情估算完畢！',
        description: `已更新 ${estimates.length} 張卡片建議售價與行情依據。`,
      });
    } catch (e: any) {
      toast({ variant: 'destructive', title: '卡價行情查詢失敗', description: e.message });
    } finally {
      setIsBatchPriceChecking(false);
    }
  };

  // ✨ AI 上架建檔助手：將目前掃描清單序列化為 API 輸入
  const buildListingAssistantInputs = (sourceCards: ScannedCardItem[]): AiListingCardInput[] =>
    sourceCards.map((c) => ({
      id: c.id,
      index: c.index,
      name: c.name,
      formattedTitle: c.formattedTitle,
      category: c.category,
      sellPrice: Number(c.sellPrice || 0),
      costPrice: Number(c.costPrice || 0) || undefined,
      grade: c.grade,
      gradingCompany: c.gradingCompany,
      player: c.player,
      year: c.year,
      brand: c.brand,
      series: c.series,
      cardNumber: c.cardNumber,
      serialNumber: c.serialNumber,
      certNumber: c.certNumber,
      subgrades: c.subgrades,
      slabLabelText: c.slabLabelText,
      features: c.features,
      tags: c.tags,
      description: c.description,
      inventoryCode: c.inventoryCode,
      priceRange: c.priceRange,
      priceRationale: c.priceRationale,
      hasBackImage: Boolean(c.backPreview),
      hasRemovedSticker: Boolean(c.hasRemovedSticker),
    }));

  // ✨ AI 上架建檔助手：執行整批建檔精算（標準化品名、文案、搜尋標籤、續編庫存碼、定價健檢、上架推薦）
  const runAiListingAnalyze = async (options?: { openPanelAfter?: boolean; sourceCards?: ScannedCardItem[] }) => {
    const targetCards = options?.sourceCards || cardsRef.current;
    if (targetCards.length === 0) {
      toast({ variant: 'destructive', title: '尚無掃描卡片', description: '請先上傳卡片圖片並切分出裁切框。' });
      return null;
    }
    setIsAiListingAnalyzing(true);
    try {
      const res = await adminFetch('/api/admin/ai-listing-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'analyze',
          cards: buildListingAssistantInputs(targetCards),
          extraExistingCodes: Array.from(existingInventoryCodes),
        }),
      });
      const json: AiListingAnalyzeResponse = await res.json().catch(() => ({} as any));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `AI 上架建檔精算失敗 (HTTP ${res.status})`);
      }

      setAiListingAnalysis(json);
      if (Array.isArray(json.availablePools)) {
        setAvailableDrawPools(json.availablePools);
      }

      // 同步將完整度評分、定價健檢與推薦去向標記回每張卡片草稿（不強制覆蓋原品名/售價，由管理員點擊套用）
      const sugById = new Map(json.suggestions.map((s) => [s.id, s]));
      setCards((prev) => {
        const next = prev.map((card) => {
          const s = sugById.get(card.id);
          if (!s) return card;
          return {
            ...card,
            recommendedChannel: s.recommendedChannel,
            recommendedTier: s.recommendedTier,
            recommendedPoolId: s.recommendedPoolId,
            recommendedPoolName: s.recommendedPoolName,
            aiCompletenessScore: s.completenessScore,
            aiPricingStatus: s.pricingStatus,
            aiPricingNote: s.pricingNote,
          };
        });
        cardsRef.current = next;
        return next;
      });

      if (options?.openPanelAfter !== false) {
        setAiAssistantTab('suggestions');
        setIsAiAssistantOpen(true);
      }

      toast({
        title: `✨ AI 上架建檔精算完成（平均完整度 ${json.summary.averageCompleteness} 分）`,
        description: `已完成 ${json.suggestions.length} 張卡片的標準化品名、文案、搜尋標籤、庫存續編碼與上架推薦！`,
      });
      return json;
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'AI 上架建檔精算失敗', description: e?.message || '請稍後再試' });
      return null;
    } finally {
      setIsAiListingAnalyzing(false);
    }
  };

  // 套用單張 AI 建檔建議
  const applyListingSuggestionToCard = (
    card: ScannedCardItem,
    sug: AiListingCardSuggestion,
    opts: ApplySuggestionOptions
  ): ScannedCardItem => ({
    ...card,
    ...(opts.applyTitle && sug.standardizedTitle
      ? { name: sug.standardizedTitle, formattedTitle: sug.standardizedTitle }
      : {}),
    ...(opts.applyCategory && sug.category ? { category: sug.category } : {}),
    ...(opts.applyPrice && sug.suggestedPrice > 0 ? { sellPrice: sug.suggestedPrice } : {}),
    ...(opts.applyInventoryCode && sug.suggestedInventoryCode
      ? { inventoryCode: sug.suggestedInventoryCode }
      : {}),
    ...(opts.applyStructuredMeta
      ? {
          player: sug.player || card.player,
          year: sug.year ?? card.year,
          brand: sug.brand || card.brand,
          series: sug.series || card.series,
          gradingCompany: sug.gradingCompany || card.gradingCompany,
          grade: sug.grade || card.grade,
          cardNumber: sug.cardNumber || card.cardNumber,
          serialNumber: sug.serialNumber || card.serialNumber,
          features: sug.features.length > 0 ? sug.features : card.features,
        }
      : {}),
    ...(opts.applyMarketingCopyAndTags
      ? {
          description: sug.marketingCopy || card.description,
          tags: sug.tags.length > 0 ? sug.tags : card.tags,
        }
      : {}),
    recommendedChannel: sug.recommendedChannel,
    recommendedTier: sug.recommendedTier,
    recommendedPoolId: sug.recommendedPoolId,
    recommendedPoolName: sug.recommendedPoolName,
    aiCompletenessScore: sug.completenessScore,
    aiPricingStatus: sug.pricingStatus,
    aiPricingNote: sug.pricingNote,
    aiListingApplied: true,
  });

  const handleApplyAllAiSuggestions = (opts: ApplySuggestionOptions) => {
    if (!aiListingAnalysis?.suggestions?.length) return;
    const sugById = new Map(aiListingAnalysis.suggestions.map((s) => [s.id, s]));
    setCards((prev) => {
      const next = prev.map((card) => {
        const sug = sugById.get(card.id);
        return sug ? applyListingSuggestionToCard(card, sug, opts) : card;
      });
      cardsRef.current = next;
      return next;
    });
    setCurrentSopStep(5);
    toast({
      title: `✅ 已一鍵套用 ${aiListingAnalysis.suggestions.length} 張 AI 建檔建議！`,
      description: '已寫入標準化欄位與賣點文案，可設定同步上架或直接進入 QC 品管入庫。',
    });
  };

  const handleApplySingleAiSuggestion = (sug: AiListingCardSuggestion, opts: ApplySuggestionOptions) => {
    setCards((prev) => {
      const next = prev.map((card) => (card.id === sug.id ? applyListingSuggestionToCard(card, sug, opts) : card));
      cardsRef.current = next;
      return next;
    });
    toast({ title: '已套用單張 AI 建檔建議', description: sug.standardizedTitle });
  };

  // ✨ AI 自然語言指令批次精修
  const handleRunAiListingCommand = async (instruction: string) => {
    try {
      const res = await adminFetch('/api/admin/ai-listing-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'command',
          instruction,
          cards: buildListingAssistantInputs(cardsRef.current),
          extraExistingCodes: Array.from(existingInventoryCodes),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `AI 指令解析失敗 (HTTP ${res.status})`);
      }
      return {
        summary: String(json.summary || ''),
        patches: Array.isArray(json.patches) ? json.patches : [],
        model: json.model,
      };
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'AI 指令執行失敗', description: e?.message || '請稍後再試' });
      return null;
    }
  };

  const handleApplyAiCommandPatches = (patches: AiListingCommandCardPatch[]) => {
    if (patches.length === 0) return;
    const patchById = new Map(patches.map((p) => [p.id, p]));
    setCards((prev) => {
      const next = prev.map((card) => {
        const p = patchById.get(card.id);
        if (!p) return card;
        return {
          ...card,
          ...p.fields,
          aiListingApplied: true,
        };
      });
      cardsRef.current = next;
      return next;
    });
    toast({
      title: `✨ 已套用 AI 指令變更（${patches.length} 張卡片）`,
      description: '所有欄位已同步更新至掃描草稿。',
    });
  };

  // 🚀 一鍵 AI 全自動建檔流水線（邊框偵測 → 雙面辨識 → 聯網查價 → AI 上架建檔精算）
  const handleRunAutoPilot = async () => {
    if (!frontImageSrc || !frontImgRef.current) {
      toast({ variant: 'destructive', title: '請先上傳正面掃描圖', description: '上傳卡片正面圖後即可啟動一鍵 AI 全自動建檔。' });
      return;
    }

    try {
      // Stage 1: AI 正反面邊框偵測
      setAutoPilot({
        active: true,
        stage: 'detect',
        label: '步驟 1/4：AI 偵測邊框中...',
        detail: backImageSrc ? '正在同步偵測正面與背面卡片外框並校正歪斜' : '正在偵測正面卡片外框並校正歪斜',
      });
      await runDualAiDetection();
      await new Promise((r) => setTimeout(r, 150));

      const afterDetectCards = cardsRef.current;
      if (afterDetectCards.length === 0) {
        throw new Error('未能偵測到有效卡片框，請先手動新增或調整裁切框。');
      }

      // Stage 2: 正反面 PRO 智慧辨識
      setAutoPilot({
        active: true,
        stage: 'recognize',
        label: `步驟 2/4：AI 智慧辨識 (${afterDetectCards.length} 張)...`,
        detail: backImageSrc ? '正反面雙圖聯判球星、卡號、限量編號與 PSA/BGS 標籤' : '辨識球星、系列、卡號與評級標籤',
      });
      await runBatchAiRecognize(afterDetectCards);

      // Stage 3: 聯網查詢市場卡價
      setAutoPilot({
        active: true,
        stage: 'price',
        label: '步驟 3/4：聯網查詢市場卡價...',
        detail: '比對 eBay / 130point 近期成交行情與新台幣建議售價',
      });
      await handleBatchPriceCheck({ openQcAfter: false, sourceCards: cardsRef.current });

      // Stage 4: AI 上架建檔精算
      setAutoPilot({
        active: true,
        stage: 'listing',
        label: '步驟 4/4：AI 上架建檔精算...',
        detail: '正在產生標準化品名、賣點文案、雙語標籤、不重複庫存碼與上架推薦',
      });
      await runAiListingAnalyze({ openPanelAfter: true, sourceCards: cardsRef.current });

      setAutoPilot({
        active: false,
        stage: 'done',
        label: '全自動建檔完成',
        detail: '',
      });
    } catch (e: any) {
      setAutoPilot({ active: false, stage: 'detect', label: '', detail: '' });
      toast({ variant: 'destructive', title: '全自動建檔中斷', description: e?.message || '請檢查圖片後重試' });
    }
  };

  // 單張卡片獨立查價
  const runSinglePriceCheck = async (index: number) => {
    const card = cards[index];
    if (!card) return;
    setCards(prev => prev.map((c, i) => i === index ? { ...c, isPriceChecking: true } : c));
    try {
      const res = await adminFetch('/api/admin/scan-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'price_estimate',
          cardList: [{
            id: card.id,
            name: card.name,
            formattedTitle: card.formattedTitle || '',
            category: card.category,
            grade: card.grade || 'RAW',
            cardNumber: card.cardNumber || '',
            certNumber: card.certNumber || '',
            subgrades: card.subgrades || '',
            rarity: card.rarity || '',
            features: card.features || [],
            slabLabelText: card.slabLabelText || '',
            description: card.description || '',
            hasBackImage: Boolean(card.backPreview),
            currentPrice: card.sellPrice,
          }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `查價失敗 (HTTP ${res.status})`);
      }
      const est = data.estimates?.[0];
      if (est) {
        setCards(prev => prev.map((c, i) => i === index ? {
          ...c,
          sellPrice: est.suggestedPrice || c.sellPrice,
          priceRange: est.priceRange,
          priceRationale: est.rationale,
          isPriceChecking: false,
        } : c));
        toast({
          title: `卡片 #${index + 1} ${data.usedLiveSearch ? '即時聯網' : 'AI'}卡價已更新！`,
          description: `建議售價：${est.suggestedPrice.toLocaleString()} 點（${est.priceRange}）`,
        });
        return;
      }
      throw new Error('未取得該卡片估價結果');
    } catch (err: any) {
      toast({ variant: 'destructive', title: `卡片 #${index + 1} 查價失敗`, description: err?.message || '請稍後再試' });
    }
    setCards(prev => prev.map((c, i) => i === index ? { ...c, isPriceChecking: false } : c));
  };

  // 旋轉控制 (正面或背面選取框，並即時更新對應預覽圖)
  const handleRotate = (isFront: boolean, deltaAngle: number) => {
    if (isFront) {
      const next = frontBoxes.map(b => b.id === selectedFrontBoxId ? { ...b, rotation: (b.rotation + deltaAngle) % 360 } : b);
      setFrontBoxes(next);
      recropFrontPreviews(next, true, selectedFrontBoxId || undefined);
    } else {
      const next = backBoxes.map(b => b.id === selectedBackBoxId ? { ...b, rotation: (b.rotation + deltaAngle) % 360 } : b);
      setBackBoxes(next);
      recropBackPreviews(next);
    }
  };

  // 儲存並匯入卡片庫（支援寫入一般卡片庫 `allCards` 或個人隔離私密卡庫 `privateVaultCards`）
  const handleSaveAllToDatabase = async (destination: 'public' | 'private' = 'public') => {
    if (!firestore || cards.length === 0) return;
    if (!frontImgRef.current) {
      toast({
        variant: 'destructive',
        title: '正面掃描圖尚未就緒',
        description: '請返回第一步確認正面大圖已載入完成後再入庫。',
      });
      return;
    }
    const isPrivateVault = destination === 'private';
    const storageFolder = isPrivateVault ? 'private-vault' : 'cards';
    const targetCollection = isPrivateVault ? 'privateVaultCards' : 'allCards';
    setIsSavingToDb(true);
    setSaveProgress({ current: 0, total: cards.length });

    try {
      // 0. 庫存編號防呆：強制阻擋「同批重複」與「資料庫（主卡庫／私密卡庫）已存在重複」
      const codeConflicts = await findInventoryCodeConflicts(
        firestore,
        cards.map((c) => ({
          code: c.inventoryCode,
          label: `#${c.index} ${c.name || '未命名卡片'}`,
        })),
        { knownAllCards: existingAllCards || [] }
      );
      if (codeConflicts.length > 0) {
        toast({
          variant: 'destructive',
          title: '庫存編號重複，已阻擋入庫！',
          description: formatInventoryConflictSummary(codeConflicts),
        });
        setIsSavingToDb(false);
        setSaveProgress(null);
        setIsQcModalOpen(true);
        return;
      }
      let uploadedCount = 0;
      let usedFallbackStorage = false;
      const preparedPayloads: Array<Record<string, any>> = new Array(cards.length);

      await runWithConcurrency(cards, 4, async (card, i) => {
        // 1. 高清正面圖處理（若已去標籤，優先使用已修復之圖片）
        let frontUrl = '';

        if (card.frontBlob && storage) {
          try {
            const frontStorageRef = ref(storage, `${storageFolder}/scanned_${uuidv4()}_front.jpg`);
            await uploadBytes(frontStorageRef, await compressImageToWebP(card.frontBlob));
            frontUrl = await getDownloadURL(frontStorageRef);
          } catch (storageErr: any) {
            console.warn('Firebase Storage upload fallback:', storageErr);
            usedFallbackStorage = true;
          }
        }

        // 🌟 若已去標籤或已有預覽圖，Storage 失敗時直接採用已修復之正面圖
        if (!frontUrl && card.hasRemovedSticker && card.frontPreview) {
          frontUrl = card.frontPreview;
        }

        // 備援裁切（僅限尚未產生預覽且未去標籤的卡片）
        if (!frontUrl && frontImgRef.current) {
          const frontResult = await cropImageFromSource(frontImgRef.current, card.frontCropBox);
          if (storage) {
            try {
              const frontStorageRef = ref(storage, `${storageFolder}/scanned_${uuidv4()}_front.jpg`);
              await uploadBytes(frontStorageRef, await compressImageToWebP(frontResult.blob));
              frontUrl = await getDownloadURL(frontStorageRef);
            } catch (storageErr: any) {
              usedFallbackStorage = true;
            }
          }
          if (!frontUrl) {
            frontUrl = frontResult.optimizedDataUrl || frontResult.dataUrl;
          }
        }

        if (!frontUrl && card.frontPreview) {
          frontUrl = card.frontPreview;
        }

        // 壓縮檢查：若為 Data URL 且體積較大，即時縮小以保證不超過 Firestore 1MB 上限
        if (frontUrl && frontUrl.startsWith('data:image/') && frontUrl.length > 500000) {
          try {
            const imgEl = await safeLoadImage(frontUrl);
            const compCanvas = document.createElement('canvas');
            const compW = Math.min(720, imgEl.naturalWidth || 720);
            const compH = Math.round((compW / (imgEl.naturalWidth || 1)) * (imgEl.naturalHeight || 1));
            compCanvas.width = compW;
            compCanvas.height = compH;
            const compCtx = compCanvas.getContext('2d');
            if (compCtx) {
              compCtx.drawImage(imgEl, 0, 0, compW, compH);
              frontUrl = compCanvas.toDataURL('image/jpeg', 0.82);
            }
          } catch (compErr) {
            console.warn('Compress fallback error:', compErr);
          }
        }

        // 2. 高清背面圖處理（若已執行背面 AI 去貼紙，優先使用修復後之 backBlob / backPreview）
        let backUrl: string | undefined = undefined;
        if (card.backBlob && storage) {
          try {
            const backStorageRef = ref(storage, `${storageFolder}/scanned_${uuidv4()}_back.jpg`);
            await uploadBytes(backStorageRef, await compressImageToWebP(card.backBlob));
            backUrl = await getDownloadURL(backStorageRef);
          } catch (storageErr) {
            console.warn('Back Firebase Storage upload fallback:', storageErr);
            usedFallbackStorage = true;
          }
        }

        if (!backUrl && card.hasRemovedBackSticker && card.backPreview) {
          backUrl = card.backPreview;
        }

        if (!backUrl && backImgRef.current && card.backCropBox) {
          try {
            const backResult = await cropImageFromSource(backImgRef.current, card.backCropBox);
            if (storage) {
              try {
                const backStorageRef = ref(storage, `${storageFolder}/scanned_${uuidv4()}_back.jpg`);
                await uploadBytes(backStorageRef, await compressImageToWebP(backResult.blob));
                backUrl = await getDownloadURL(backStorageRef);
              } catch (storageErr) {
                usedFallbackStorage = true;
              }
            }
            if (!backUrl) {
              backUrl = backResult.optimizedDataUrl || backResult.dataUrl;
            }
          } catch (be) {
            console.warn('Back crop failed, skipped:', be);
          }
        }

        if (!backUrl && card.backPreview) {
          backUrl = card.backPreview;
        }

        if (backUrl && backUrl.startsWith('data:image/') && backUrl.length > 500000) {
          try {
            const imgEl = await safeLoadImage(backUrl);
            const compCanvas = document.createElement('canvas');
            const compW = Math.min(720, imgEl.naturalWidth || 720);
            const compH = Math.round((compW / (imgEl.naturalWidth || 1)) * (imgEl.naturalHeight || 1));
            compCanvas.width = compW;
            compCanvas.height = compH;
            const compCtx = compCanvas.getContext('2d');
            if (compCtx) {
              compCtx.drawImage(imgEl, 0, 0, compW, compH);
              backUrl = compCanvas.toDataURL('image/jpeg', 0.82);
            }
          } catch (compErr) {
            console.warn('Back compress fallback error:', compErr);
          }
        }

        preparedPayloads[i] = {
          inventoryCode: normalizeInventoryCode(card.inventoryCode) || null,
          name: card.name,
          title: card.name,
          player: card.player || null,
          year: Number.isFinite(Number(card.year)) && Number(card.year) >= 1900 ? Math.round(Number(card.year)) : null,
          brand: card.brand || null,
          series: card.series || null,
          category: card.category,
          sellPrice: Number.isFinite(Number(card.sellPrice)) && Number(card.sellPrice) >= 0 ? Number(card.sellPrice) : 0,
          costPrice: Number.isFinite(Number((card as any).costPrice)) && Number((card as any).costPrice) > 0 ? Number((card as any).costPrice) : 0,
          grade: card.grade || 'RAW',
          gradingCompany: card.gradingCompany || inferGradingCompany(card.grade, card.slabLabelText),
          rarity: card.rarity || '',
          cardNumber: card.cardNumber || '',
          serialNumber: card.serialNumber || null,
          features: card.features || [],
          tags: Array.isArray(card.tags) ? card.tags : [],
          slabLabelText: card.slabLabelText || null,
          certNumber: card.certNumber || null,
          subgrades: card.subgrades || null,
          hasRemovedSticker: card.hasRemovedSticker || false,
          hasRemovedBackSticker: card.hasRemovedBackSticker || false,
          imageUrl: frontUrl,
          backImageUrl: backUrl || null,
          source: isPrivateVault ? 'private-vault' : (card.targetArea || 'all'),
          ...(isPrivateVault ? { isPrivateVault: true } : {}),
          description: card.description || '',
          createdAt: serverTimestamp(),
          isRecycled: false,
        };

        uploadedCount++;
        setSaveProgress({ current: uploadedCount, total: cards.length });
      });

      // 3. 使用 writeBatch 批次寫入 Firestore（每 400 筆一個 batch），同時記錄新建 docId 供後續同步上架
      const CHUNK_SIZE = 400;
      const createdEntries: Array<{ docId: string; card: ScannedCardItem }> = [];
      for (let start = 0; start < preparedPayloads.length; start += CHUNK_SIZE) {
        const chunk = preparedPayloads.slice(start, start + CHUNK_SIZE);
        const batch = writeBatch(firestore);
        chunk.forEach((payload, offset) => {
          const newRef = doc(collection(firestore, targetCollection));
          batch.set(newRef, payload);
          createdEntries.push({ docId: newRef.id, card: cards[start + offset] });
        });
        await batch.commit();
      }

      const savedCount = preparedPayloads.length;
      let shelfMessage = '';

      // 4. 若管理員在「AI 上架建檔助手」設定了入庫同步上架，先取消背景自動同步（杜絕雙重寫入重複卡片），再依指定模式同步
      if (!isPrivateVault && createdEntries.length > 0 && postSaveShelf.mode !== 'inventory_only') {
        const createdIds = createdEntries.map((e) => e.docId);
        cancelAutoSyncCardsToWishPack(createdIds);
        try {
          if (
            postSaveShelf.mode === 'wish_pack_auto' ||
            postSaveShelf.mode === 'wish_pack_catalog' ||
            postSaveShelf.mode === 'wish_pack_shared'
          ) {
            const dest =
              postSaveShelf.mode === 'wish_pack_auto'
                ? 'auto'
                : postSaveShelf.mode === 'wish_pack_shared'
                  ? 'shared'
                  : 'catalog';
            const wishRes = await adminFetch('/api/admin/wish-pack', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                target: 'import_from_all_cards',
                cardIds: createdIds,
                dest,
                rewardTier: postSaveShelf.wishSharedTier || 'B',
              }),
            });
            const wishJson = await wishRes.json().catch(() => ({}));
            if (wishRes.ok && wishJson?.success) {
              shelfMessage = `並已同步上架 ${wishJson.importedCount ?? createdIds.length} 張至「許願卡包」（${
                dest === 'auto' ? '自動分流 A/B/C/D 賞' : dest === 'catalog' ? 'A 賞目錄' : `共用池 ${postSaveShelf.wishSharedTier || 'B'} 賞`
              }）！`;
            } else {
              shelfMessage = `（卡片已入庫，但許願卡包同步失敗：${wishJson?.error || '請至許願卡包手動匯入'}）`;
            }
          } else if (postSaveShelf.mode === 'draw_pool' && postSaveShelf.targetPoolId) {
            const poolRef = doc(firestore, 'cardPools', postSaveShelf.targetPoolId);
            await runTransaction(firestore, async (tx) => {
              const pSnap = await tx.get(poolRef);
              if (!pSnap.exists()) throw new Error('找不到指定的目標抽卡池');
              const pData = pSnap.data() || {};
              const existingPoolCards = Array.isArray(pData.cards) ? [...pData.cards] : [];
              const existingRarities = { ...(pData.cardRarities || {}) };
              let added = 0;

              createdEntries.forEach(({ docId, card }) => {
                if (existingPoolCards.some((x: any) => x?.cardId === docId)) return;
                existingPoolCards.push({ cardId: docId, quantity: 1 });
                let resolvedRarity: 'legendary' | 'rare' | 'common' = 'common';
                if (postSaveShelf.drawPoolRarityMode && postSaveShelf.drawPoolRarityMode !== 'ai_recommended') {
                  resolvedRarity = postSaveShelf.drawPoolRarityMode;
                } else if (card.recommendedTier === 'legendary' || card.recommendedTier === 'A' || Number(card.sellPrice) >= 8000) {
                  resolvedRarity = 'legendary';
                } else if (card.recommendedTier === 'rare' || card.recommendedTier === 'B' || Number(card.sellPrice) >= 2500) {
                  resolvedRarity = 'rare';
                }
                existingRarities[docId] = resolvedRarity;
                added += 1;
              });

              tx.update(
                poolRef,
                cleanFirestoreData({
                  cards: existingPoolCards,
                  cardRarities: existingRarities,
                  totalPacks: Number(pData.totalPacks || 0) + added,
                  remainingPacks: Number(pData.remainingPacks || 0) + added,
                })
              );
            });
            shelfMessage = `並已同步上架 ${createdEntries.length} 張至抽卡池「${postSaveShelf.targetPoolName || postSaveShelf.targetPoolId}」！`;
          }
        } catch (shelfErr: any) {
          console.warn('Post-save shelf sync error:', shelfErr);
          shelfMessage = `（卡片已安全入庫，但同步上架發生錯誤：${shelfErr?.message || '請稍後手動分配'}）`;
        }
      }

      toast({
        title: isPrivateVault ? '🔒 已加入私人卡庫！' : '🎉 批次匯入成功！',
        description: isPrivateVault
          ? `已將 ${savedCount} 張卡片安全收錄至「私密卡庫（個人收藏）」，完全與前台及後台玩法隔離。`
          : shelfMessage
            ? `已成功匯入 ${savedCount} 張卡片至資產庫，${shelfMessage}`
            : usedFallbackStorage
              ? `已成功將 ${savedCount} 張球員卡以高清直存模式安全匯入卡片資產庫！`
              : `已成功將 ${savedCount} 張球員卡無損匯入卡片資產庫。`,
      });

      if (!isPrivateVault) {
        invalidateAdminCardsCache();
      }
      setIsQcModalOpen(false);
      setSaveCompleteInfo({ count: savedCount, isPrivateVault, shelfMessage });
    } catch (e: any) {
      toast({ variant: 'destructive', title: '匯入失敗', description: e.message });
    } finally {
      setIsSavingToDb(false);
      setSaveProgress(null);
    }
  };

  // 批次下載 ZIP
  const handleDownloadZip = async () => {
    if (!frontImgRef.current || cards.length === 0) return;
    toast({ title: '正在打包高清裁切圖檔...' });

    // 先確保 Blob 都已採樣
    await refreshPreviews();
    await downloadCardsZip(cards, `CardScanner_Export_${Date.now()}.zip`);
    toast({ title: 'ZIP 下載已啟動！' });
  };

  const activeFrontBox = frontBoxes.find(b => b.id === selectedFrontBoxId);
  const activeBackBox = backBoxes.find(b => b.id === selectedBackBoxId);

  const shelfSummaryLabel = useMemo(() => {
    switch (postSaveShelf.mode) {
      case 'wish_pack_auto':
        return '自選卡池（自動分流）';
      case 'wish_pack_catalog':
        return '自選卡池 A 賞';
      case 'wish_pack_shared':
        return `自選保底池 ${postSaveShelf.wishSharedTier || 'B'} 賞`;
      case 'draw_pool':
        return `一番賞「${postSaveShelf.targetPoolName || '未選擇'}」`;
      default:
        return '僅入庫至卡片總管';
    }
  }, [postSaveShelf]);

  const autoPilotStages: Array<{ key: AutoPilotProgressState['stage']; label: string }> = [
    { key: 'detect', label: '1.邊框偵測' },
    { key: 'recognize', label: '2.AI 辨識' },
    { key: 'price', label: '3.聯網查價' },
    { key: 'listing', label: '4.上架精算' },
  ];
  const currentAutoStageIdx = autoPilotStages.findIndex((s) => s.key === autoPilot.stage);

  return (
    <div className="space-y-5 pb-20 text-slate-900">
      
      {/* 🌟 統一精簡指揮台（整合 6 步 SOP ＋ AI 全自動建檔 ＋ 入庫去向，告別雙重黑框與重複按鈕） */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4 text-slate-900">
        {/* 第一列：標題 ＋ 一鍵 AI 主操作 ＋ 入庫去向 */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin/cards"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
              title="返回卡片總管"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                  <ScanLine className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>AI 上架建檔</span>
                </h1>
                <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full tabular-nums">
                  {cards.length} 張卡片
                </span>
                {aiListingAnalysis?.summary && (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full tabular-nums">
                    完整度 {aiListingAnalysis.summary.averageCompleteness} 分 · NT${aiListingAnalysis.summary.totalEstimatedValue.toLocaleString()}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                上傳掃描圖後可點「一鍵 AI 全自動建檔」，或依下方步驟逐項微調入庫。
              </p>
            </div>
          </div>

          {/* 右側統一操作鈕 */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setAiAssistantTab('shelf');
                setIsAiAssistantOpen(true);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              title="設定一鍵入庫後的同步上架目標"
            >
              <PackageCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="max-w-[160px] truncate">{shelfSummaryLabel}</span>
            </button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={cards.length === 0}
              onClick={() => {
                setAiAssistantTab('suggestions');
                setIsAiAssistantOpen(true);
              }}
              className="h-9 px-3 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs gap-1.5 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5 text-amber-600" />
              <span>AI 精修助手</span>
              {aiListingAnalysis && (aiListingAnalysis.summary.errorCount > 0 || aiListingAnalysis.summary.warningCount > 0) && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black tabular-nums">
                  {aiListingAnalysis.summary.errorCount + aiListingAnalysis.summary.warningCount}
                </span>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={!frontImageSrc || autoPilot.active || isAiListingAnalyzing}
              onClick={handleRunAutoPilot}
              className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs gap-1.5 disabled:opacity-45 cursor-pointer"
              title="自動執行：邊框偵測 → AI 辨識 → 聯網查價 → 建檔精算"
            >
              {autoPilot.active ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
              ) : (
                <Rocket className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>{autoPilot.active ? autoPilot.label : '一鍵 AI 全自動建檔'}</span>
            </Button>
          </div>
        </div>

        {/* 第二列：精簡橫向 6 步進度條（單排膠囊，不佔多餘高度） */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70">
          {[
            { num: 1, title: '1.上傳圖', isDone: Boolean(frontImageSrc) && currentSopStep > 1 },
            { num: 2, title: '2.邊框對齊', isDone: frontBoxes.length > 0 && Boolean(frontImageSrc) && currentSopStep > 2 },
            { num: 3, title: '3.AI 辨識', isDone: cards.some(c => c.name && !c.name.startsWith('卡片 #')) && currentSopStep > 3 },
            { num: 4, title: '4.聯網查價', isDone: (cards.some(c => Boolean(c.priceRange)) || currentSopStep > 4) && currentSopStep > 4 },
            { num: 5, title: '5.品管核對', isDone: currentSopStep > 5 },
            { num: 6, title: '6.一鍵入庫', isDone: isSavingToDb },
          ].map((item) => {
            const isCurrent = currentSopStep === item.num;
            const isLockedByUpload = item.num > 1 && !frontImageSrc;
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => {
                  if (isLockedByUpload) {
                    toast({
                      variant: 'destructive',
                      title: '請先上傳正面掃描圖',
                      description: '請先上傳【正面】掃描圖即可進入下一步（背面圖可選填）。',
                    });
                    return;
                  }
                  setCurrentSopStep(item.num);
                }}
                className={cn(
                  'h-8 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap',
                  isLockedByUpload
                    ? 'text-slate-400 opacity-60 cursor-not-allowed'
                    : isCurrent
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 cursor-pointer'
                    : item.isDone
                    ? 'text-emerald-700 hover:bg-white/70 cursor-pointer'
                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 cursor-pointer'
                )}
              >
                {item.isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : isCurrent ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                ) : null}
                <span className="truncate">{item.title}</span>
              </button>
            );
          })}
        </div>

        {/* 第三列：當前步驟聚焦操作列（只放此步驟需要的按鈕） */}
        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-slate-900 text-amber-400 font-mono font-black text-xs flex items-center justify-center shrink-0 tabular-nums">
              {currentSopStep}
            </span>
            <p className="text-xs font-semibold text-slate-700 truncate">
              {currentSopStep === 1 && (frontImageSrc
                ? (backImageSrc ? '正面與背面皆已就緒，可點「一鍵 AI 全自動建檔」或進入步驟 2 調整邊框。' : '正面圖已就緒（背面選填），可直接「一鍵 AI 全自動建檔」或進入步驟 2。')
                : '請在下方拖曳或點擊上傳正面掃描圖（背面選填，補上背面卡號辨識更準）。')}
              {currentSopStep === 2 && '執行 AI 邊框偵測自動切分卡片，並可微調或鏡像翻轉背面裁切框。'}
              {currentSopStep === 3 && 'AI 同步判讀正反面球星、年份、系列、卡號、限量編號與 PSA/BGS 標籤。'}
              {currentSopStep === 4 && '聯網比對 eBay / 130point 近期成交行情，自動填入建議售價。'}
              {currentSopStep === 5 && '開啟品管清單核對品名、庫存編號與售價，確認無誤後即可入庫。'}
              {currentSopStep === 6 && `確認無誤後一鍵入庫（目標：${shelfSummaryLabel}）。`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {currentSopStep === 1 && (
              <>
                <label className="cursor-pointer">
                  <Input type="file" accept="image/*" multiple onChange={handleBatchQueueUpload} className="hidden" />
                  <div className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-xs transition-colors">
                    <Layers className="w-3.5 h-3.5 text-slate-500" />
                    <span>批次多組匯入</span>
                  </div>
                </label>
                {scanQueue.length > 1 && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold tabular-nums">
                    <span>佇列 {scanQueueIndex + 1}/{scanQueue.length}</span>
                    <button
                      type="button"
                      disabled={scanQueueIndex + 1 >= scanQueue.length}
                      onClick={() => loadQueueItemAt(scanQueue, scanQueueIndex + 1)}
                      className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                    >
                      下一組 →
                    </button>
                  </div>
                )}
                {frontImageSrc && (
                  <Button
                    size="sm"
                    onClick={() => setCurrentSopStep(2)}
                    className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold gap-1 cursor-pointer"
                  >
                    <span>下一步：AI 邊框</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                )}
              </>
            )}

            {currentSopStep === 2 && (
              <>
                <Button
                  size="sm"
                  onClick={runDualAiDetection}
                  disabled={isAiDetectingFront || isAiDetectingBack || !frontImageSrc}
                  className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 cursor-pointer"
                >
                  {(isAiDetectingFront || isAiDetectingBack) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>AI 偵測邊框</span>
                </Button>
                {backImageSrc && (
                  <>
                    <Button size="sm" variant="outline" onClick={copyFrontBoxesToBack} className="h-8 px-2.5 rounded-lg text-xs font-semibold border-slate-200 bg-white gap-1 cursor-pointer">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
                      <span>同步背面</span>
                    </Button>
                    <Button size="sm" variant="outline" onClick={mirrorBackBoxes} className="h-8 px-2.5 rounded-lg text-xs font-semibold border-slate-200 bg-white gap-1 cursor-pointer">
                      <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                      <span>鏡像翻轉</span>
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setHideBoxBadges(!hideBoxBadges)}
                  className="h-8 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
                >
                  {hideBoxBadges ? <EyeOff className="w-3.5 h-3.5 mr-1" /> : <Eye className="w-3.5 h-3.5 mr-1" />}
                  <span>{hideBoxBadges ? '顯示編號' : '隱藏編號'}</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setCurrentSopStep(3)} className="h-8 px-3 rounded-lg border-slate-200 bg-white text-xs font-bold gap-1 cursor-pointer">
                  <span>下一步：AI 辨識</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </>
            )}

            {currentSopStep === 3 && (
              <>
                <Button
                  size="sm"
                  onClick={() => runBatchAiRecognize()}
                  disabled={isBatchAiRunning || cards.length === 0}
                  className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 cursor-pointer"
                >
                  {isBatchAiRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{backImageSrc ? '雙面 AI 辨識全部' : 'AI 辨識全部'}</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={runBatchSlabOcr}
                  disabled={isBatchSlabOcrRunning || cards.length === 0}
                  className="h-8 px-2.5 rounded-lg border-slate-200 bg-white text-slate-700 text-xs font-semibold gap-1 cursor-pointer"
                >
                  {isBatchSlabOcrRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5 text-slate-500" />}
                  <span>抓鑑定標籤</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setCurrentSopStep(4)} className="h-8 px-3 rounded-lg border-slate-200 bg-white text-xs font-bold gap-1 cursor-pointer">
                  <span>下一步：查價</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </>
            )}

            {currentSopStep === 4 && (
              <>
                <Button
                  size="sm"
                  onClick={() => handleBatchPriceCheck()}
                  disabled={isBatchPriceChecking || cards.length === 0}
                  className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 cursor-pointer"
                >
                  {isBatchPriceChecking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>聯網查詢全體卡價</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCurrentSopStep(5);
                    setIsQcModalOpen(true);
                  }}
                  className="h-8 px-3 rounded-lg border-slate-200 bg-white text-xs font-bold gap-1 cursor-pointer"
                >
                  <span>下一步：品管核對</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </>
            )}

            {currentSopStep === 5 && (
              <>
                <Button
                  size="sm"
                  onClick={() => setIsQcModalOpen(true)}
                  className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>開啟品管核對 (QC)</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setCurrentSopStep(6)} className="h-8 px-3 rounded-lg border-slate-200 bg-white text-xs font-bold gap-1 cursor-pointer">
                  <span>前往一鍵入庫</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </>
            )}

            {currentSopStep === 6 && (
              <>
                <Button
                  size="sm"
                  onClick={() => handleSaveAllToDatabase('public')}
                  disabled={isSavingToDb || cards.length === 0}
                  className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 cursor-pointer"
                >
                  {isSavingToDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>確認一鍵入庫</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDownloadZip}
                  disabled={cards.length === 0 || !frontImageSrc}
                  className="h-8 px-3 rounded-lg font-semibold text-xs border-slate-200 bg-white text-slate-700 gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>備份 ZIP</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRequestPrivateVaultSave}
                  disabled={isSavingToDb || cards.length === 0}
                  className="h-8 px-3 rounded-lg border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs gap-1 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-700" />
                  <span>私人卡庫</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* 一鍵全自動建檔即時進度（僅執行中顯示） */}
        {autoPilot.active && (
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-950 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                {autoPilot.label}
              </span>
              <span className="text-[11px] text-amber-800">{autoPilot.detail}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {autoPilotStages.map((st, idx) => {
                const isDone = autoPilot.stage === 'done' || idx < currentAutoStageIdx;
                const isCurr = idx === currentAutoStageIdx && autoPilot.stage !== 'done';
                return (
                  <div
                    key={st.key}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between',
                      isDone
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : isCurr
                        ? 'bg-white border-amber-300 text-amber-900'
                        : 'bg-white/60 border-slate-200 text-slate-400'
                    )}
                  >
                    <span className="truncate">{st.label}</span>
                    {isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : isCurr ? (
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 🚀 上傳引導舞台（尚未上傳正面圖時，左右並排正面＋背面，一屏俐落完成上傳）   */}
      {/* ========================================================================= */}
      {!frontImageSrc ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFront(true);
            }}
            onDragLeave={() => setIsDraggingFront(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFront(false);
              const droppedFile = e.dataTransfer.files?.[0];
              if (droppedFile) processFrontFile(droppedFile);
            }}
            className={cn(
              "flex flex-col items-center justify-center py-12 px-6 rounded-2xl border-2 border-dashed bg-white cursor-pointer transition-all group",
              isDraggingFront
                ? "bg-amber-50 border-amber-400 ring-4 ring-amber-200/50"
                : "border-slate-300 hover:border-amber-400 hover:bg-amber-50/20"
            )}
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <UploadCloud className="w-6 h-6 text-amber-600" />
            </div>
            <div className="flex items-center gap-1.5 mb-1">
              <Badge className="bg-amber-500 text-white font-bold text-[10px] px-2 py-0.5 rounded-full">必填</Badge>
              <p className="text-sm sm:text-base font-bold text-slate-900">
                {isDraggingFront ? '放開滑鼠立即上傳正面' : '點擊或拖曳上傳「正面」掃描圖'}
              </p>
            </div>
            <p className="text-xs text-slate-500 text-center max-w-xs">
              支援單卡、2×3、3×3 合拍與 PSA / BGS 鑑定殼原圖
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-slate-900 group-hover:bg-slate-800 text-white font-semibold text-xs transition-colors">
              <UploadCloud className="w-3.5 h-3.5 text-amber-400" />
              選擇正面圖片
            </span>
            <Input type="file" accept="image/*" onChange={handleFrontImageUpload} className="hidden" />
          </label>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingBack(true);
            }}
            onDragLeave={() => setIsDraggingBack(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingBack(false);
              const droppedFile = e.dataTransfer.files?.[0];
              if (droppedFile) processBackFile(droppedFile);
            }}
            className={cn(
              "flex flex-col items-center justify-center py-12 px-6 rounded-2xl border-2 border-dashed bg-white cursor-pointer transition-all group",
              backImageSrc
                ? "border-emerald-300 bg-emerald-50/30"
                : isDraggingBack
                ? "bg-sky-50 border-sky-400 ring-4 ring-sky-200/50"
                : "border-slate-200 hover:border-slate-400 hover:bg-slate-50/60"
            )}
          >
            <div className={cn(
              "w-12 h-12 rounded-2xl border flex items-center justify-center mb-3 group-hover:scale-105 transition-transform",
              backImageSrc ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200"
            )}>
              {backImageSrc ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              ) : (
                <UploadCloud className="w-6 h-6 text-slate-500" />
              )}
            </div>
            <div className="flex items-center gap-1.5 mb-1">
              <Badge variant="outline" className="text-[10px] font-bold text-slate-600 border-slate-300 bg-slate-50 rounded-full">
                {backImageSrc ? '已就緒' : '選填 · 建議'}
              </Badge>
              <p className="text-sm sm:text-base font-bold text-slate-900">
                {backImageSrc ? '背面掃描圖已上傳（點此更換）' : '點擊或拖曳上傳「背面」掃描圖'}
              </p>
            </div>
            <p className="text-xs text-slate-500 text-center max-w-xs">
              附上背面可同時辨識卡號與限量編號，查價更精準
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 h-8 px-4 rounded-lg bg-white border border-slate-200 group-hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors">
              <UploadCloud className="w-3.5 h-3.5" />
              {backImageSrc ? '更換背面圖片' : '選擇背面圖片'}
            </span>
            <Input type="file" accept="image/*" onChange={handleBackImageUpload} className="hidden" />
          </label>
        </div>
      ) : (
      /* ========================================================================= */
      /* 🚀 上方工作區塊：【正面編輯區 (Front Side)】（上傳後自動展開）            */
      /* ========================================================================= */
      <Card className="border-slate-200/90 shadow-xs bg-white rounded-2xl overflow-hidden">
        <CardHeader className="bg-slate-50/80 border-b border-slate-100 py-3.5 px-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center font-black text-xs shrink-0">
                正
              </div>
              <div>
                <CardTitle className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>正面編輯工作台</span>
                  <span className="text-xs font-mono font-semibold text-slate-500 tabular-nums">
                    {frontBoxes.length} 框 · {cards.filter(c => Boolean(c.frontPreview)).length} 張就緒
                  </span>
                </CardTitle>
              </div>
            </div>

            <label className="cursor-pointer">
              <Input type="file" accept="image/*" onChange={handleFrontImageUpload} className="hidden" />
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 transition-colors">
                <UploadCloud className="w-3.5 h-3.5" />
                更換正面圖
              </span>
            </label>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              
              {/* 正面大圖畫布可視區 (7 欄) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 p-2 flex items-center justify-center min-h-[360px] max-h-[550px]">
                  <div className="relative inline-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      ref={frontImgRef}
                      src={frontImageSrc}
                      alt="Front Source"
                      className="block max-w-full max-h-[520px] w-auto h-auto select-none pointer-events-none"
                      onLoad={refreshPreviews}
                    />

                    {/* 可拖曳與八向縮放裁切框疊加層（與圖片像素 1:1 貼合） */}
                    <InteractiveCropOverlay
                      boxes={frontBoxes}
                      selectedBoxId={selectedFrontBoxId}
                      onSelectBox={setSelectedFrontBoxId}
                      onChangeBoxes={setFrontBoxes}
                      onCommitBoxes={(committed, changedBoxId) => recropFrontPreviews(committed, true, changedBoxId)}
                      onDeleteBox={(id) => handleDeleteCropBox(true, id)}
                      hideBoxBadges={hideBoxBadges}
                      variant="front"
                    />
                  </div>
                </div>

                {/* 正面裁切微調與框體管理控制工具列 */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => runAiDetection(true)}
                        disabled={isAiDetectingFront}
                        className="h-8 px-2.5 font-bold border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
                      >
                        {isAiDetectingFront ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-600" />}
                        AI 重新偵測
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAddCropBox(true)}
                        className="h-8 px-2.5 font-bold bg-white"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        新增裁切框
                      </Button>
                      {activeFrontBox && frontBoxes.length > 1 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDeleteCropBox(true, activeFrontBox.id)}
                          className="h-8 px-2.5 font-bold text-rose-600 border-rose-200 hover:bg-rose-50 bg-white"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                          刪除框 #{frontBoxes.findIndex(b => b.id === selectedFrontBoxId) + 1}
                        </Button>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      可直接拖曳框體移動，或拉動四周圓點微調裁切邊界
                    </span>
                  </div>

                  {activeFrontBox && (
                    <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-600">
                          卡片 #{frontBoxes.findIndex(b => b.id === selectedFrontBoxId) + 1} 旋轉:
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRotate(true, -90)}
                          className="h-7 px-2 font-bold bg-white"
                        >
                          <RotateCcw className="w-3 h-3 mr-1" />
                          -90°
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRotate(true, 90)}
                          className="h-7 px-2 font-bold bg-white"
                        >
                          <RotateCw className="w-3 h-3 mr-1" />
                          +90°
                        </Button>
                        {activeFrontBox.rotation !== 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              const next = frontBoxes.map(b => b.id === selectedFrontBoxId ? { ...b, rotation: 0 } : b);
                              setFrontBoxes(next);
                              recropFrontPreviews(next, true, selectedFrontBoxId || undefined);
                            }}
                            className="h-7 px-2 text-[11px] text-slate-500 hover:text-slate-900"
                          >
                            歸零
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto">
                        <span className="text-slate-500 text-[11px] font-mono">
                          微調角度 ({activeFrontBox.rotation}°):
                        </span>
                        <Slider
                          min={-45}
                          max={45}
                          step={1}
                          value={[Math.max(-45, Math.min(45, activeFrontBox.rotation))]}
                          onValueChange={([val]) => {
                            setFrontBoxes(prev => prev.map(b => b.id === selectedFrontBoxId ? { ...b, rotation: val } : b));
                          }}
                          onValueCommit={([val]) => {
                            const next = frontBoxes.map(b => b.id === selectedFrontBoxId ? { ...b, rotation: val } : b);
                            recropFrontPreviews(next, true, selectedFrontBoxId || undefined);
                          }}
                          className="w-32"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 正面資訊編輯清單 (5 欄) */}
              <div className="lg:col-span-5 space-y-3">
                {/* 📋 預查卡表組別快速帶入面板（支援新增 / AI 解析表格 / 刪除組別） */}
                <div className="p-3 rounded-2xl bg-gradient-to-br from-amber-50/90 via-white to-indigo-50/60 border border-amber-300/80 shadow-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
                      <span>預查卡表組別帶入（免 AI 查價）</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] font-mono font-bold border-amber-300 bg-amber-100/70 text-amber-900 tabular-nums">
                        共 {allPresetGroups.length} 組
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setIsPresetManagerOpen(true)}
                        className="h-6 px-2 rounded-lg text-[10px] font-black bg-white hover:bg-amber-100/80 border-amber-300 text-amber-900 gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>新增 / 管理組別</span>
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Select
                      value={selectedPresetGroupId || '__none__'}
                      onValueChange={(val) => setSelectedPresetGroupId(val === '__none__' ? '' : val)}
                    >
                      <SelectTrigger className="h-8 text-xs font-bold bg-white border-slate-300 rounded-xl flex-1">
                        <SelectValue placeholder="選擇組別（例如：籃球正反10、籃球正反13...）" />
                      </SelectTrigger>
                      <SelectContent className="light max-h-72 bg-white text-slate-900 border-slate-200 shadow-xl">
                        <SelectItem value="__none__" className="text-xs text-slate-500">
                          — 不使用預查組別（手動或 AI 辨識）—
                        </SelectItem>
                        {allPresetGroups.map((g) => {
                          const importedCount = g.cards.filter((c) => {
                            const code = String(c.inventoryCode || '').trim().toUpperCase();
                            return Boolean(code) && existingInventoryCodes.has(code);
                          }).length;
                          const isImported = g.cards.length > 0 && importedCount >= Math.ceil(g.cards.length * 0.5);
                          return (
                            <SelectItem key={g.id} value={g.id} className="text-xs font-medium">
                              {isImported ? '✅ [已入庫] ' : ''}{g.isCustom ? '★ ' : ''}{g.label}（{g.cards.length} 張 · {g.cards[0]?.inventoryCode} ~ {g.cards[g.cards.length - 1]?.inventoryCode}）
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  {selectedPresetGroup && (
                    <div className="space-y-2 pt-1 border-t border-amber-200/70">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleApplyPresetGroup('position')}
                          className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] gap-1 shadow-2xs"
                          title="自動依掃描位置對齊（上排左1→左邊框、上排中2→中間框、上排右3→右邊框；自動相容舊表）"
                        >
                          <Zap className="w-3 h-3" />
                          <span>依掃描位置一鍵帶入</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleApplyPresetGroup('sequential')}
                          className="h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 border-slate-300 text-slate-700 font-bold text-[11px]"
                          title="照組別內 1→6 順序依序帶入卡片 #1~#6"
                        >
                          依序帶入 #1~#{selectedPresetGroup.cards.length}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (typeof window !== 'undefined' && !window.confirm(`確定要刪除預查卡組「${selectedPresetGroup.label}」嗎？`)) return;
                            handleDeletePresetGroup(selectedPresetGroup);
                          }}
                          className="h-7 px-2 rounded-lg bg-white hover:bg-rose-50 border-rose-200 text-rose-600 hover:text-rose-700 font-bold text-[11px] gap-1 ml-auto"
                          title="刪除此預查卡組"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>刪除此組</span>
                        </Button>
                      </div>
                      <p className="text-[10px] text-slate-600 leading-snug">
                        已選 <strong className="text-slate-900">{selectedPresetGroup.label}</strong>：可直接一鍵套用，或在下方每張卡片用下拉選單一張一張手動對上去。
                      </p>
                    </div>
                  )}
                </div>

                <PresetCardGroupsDialog
                  open={isPresetManagerOpen}
                  onOpenChange={setIsPresetManagerOpen}
                  allGroups={allPresetGroups}
                  deletedBuiltinCount={deletedBuiltinIds.size}
                  onSaveNewGroups={handleSaveNewPresetGroups}
                  onDeleteGroup={handleDeletePresetGroup}
                  onBatchDeleteGroups={handleBatchDeletePresetGroups}
                  onRestoreBuiltinGroups={handleRestoreBuiltinPresetGroups}
                />

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black text-slate-700">已辨識卡片列表 ({cards.length} 張)</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBatchRemovingStickers || cards.length === 0}
                      onClick={() => handleBatchAiPowerRemoveStickers('front')}
                      className="h-7 px-2.5 text-[11px] font-black rounded-lg bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] border border-amber-300/50 gap-1 shadow-2xs"
                      title="以 Nano Banana AI 影像模型批次自動清除全部掃描卡片正面的外貼價標與白色貼紙"
                    >
                      {isBatchRemovingStickers ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eraser className="w-3 h-3 text-[#FDE68A]" />}
                      <span>{isBatchRemovingStickers ? '正面去貼紙中...' : '批次正面去貼紙'}</span>
                    </Button>
                    {cards.some((c) => Boolean(c.backPreview || (backImageSrc && c.backCropBox))) && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBatchRemovingBackStickers || cards.length === 0}
                        onClick={() => handleBatchAiPowerRemoveStickers('back')}
                        className="h-7 px-2.5 text-[11px] font-black rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-200 border border-cyan-400/45 gap-1 shadow-2xs"
                        title="以 Nano Banana AI 影像模型批次自動清除全部掃描卡片背面的外貼價標、條碼與白色貼紙"
                      >
                        {isBatchRemovingBackStickers ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eraser className="w-3 h-3 text-cyan-300" />}
                        <span>{isBatchRemovingBackStickers ? '背面去貼紙中...' : '批次背面去貼紙'}</span>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={refreshPreviews}
                      className="h-7 px-2 text-xs text-slate-500 hover:text-slate-800 gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>更新預覽</span>
                    </Button>
                  </div>
                </div>

                {/* 整批套用分類 / 分區工具列 */}
                {cards.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-600 shrink-0">整批套用：</span>
                    <Select value={batchApplyCategory} onValueChange={handleApplyBatchCategory}>
                      <SelectTrigger className="h-7 w-[110px] text-[11px] bg-white border-slate-200 rounded-lg">
                        <SelectValue placeholder="全批改分類" />
                      </SelectTrigger>
                      <SelectContent className="light bg-white text-slate-900 border-slate-200">
                        {CATEGORIES.map((cat) => (
                          <SelectItem key={cat} value={cat} className="text-xs">{cat}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={batchApplyArea} onValueChange={handleApplyBatchArea}>
                      <SelectTrigger className="h-7 w-[140px] text-[11px] bg-white border-slate-200 rounded-lg">
                        <SelectValue placeholder="全批改上架分區" />
                      </SelectTrigger>
                      <SelectContent className="light bg-white text-slate-900 border-slate-200">
                        {AREAS.map((area) => (
                          <SelectItem key={area.id} value={area.id} className="text-xs">{area.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-1 ml-auto">
                      <Input
                        type="number"
                        value={batchTotalCostInput}
                        onChange={(e) => setBatchTotalCostInput(e.target.value)}
                        placeholder="整批總成本"
                        className="h-7 w-24 text-[11px] font-mono bg-white border-slate-200 rounded-lg px-2"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleDistributeBatchCost}
                        className="h-7 px-2 text-[11px] font-bold bg-white border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg"
                      >
                        均攤成本
                      </Button>
                    </div>
                  </div>
                )}

                <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                  {cards.map((card, idx) => (
                    <div
                      key={card.id}
                      onClick={() => setSelectedFrontBoxId(card.frontCropBox.id)}
                      className={`p-4 rounded-2xl border transition-all ${
                        card.frontCropBox.id === selectedFrontBoxId
                          ? 'border-amber-400 bg-amber-50/40 shadow-md ring-1 ring-amber-300/60'
                          : 'border-slate-200/90 bg-white hover:border-slate-300 shadow-xs'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        {/* 裁切縮圖與去標籤控制 */}
                        <div className="flex flex-col items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setZoomCardIdx(idx);
                              setZoomSide('front');
                              setZoomShowOriginal(false);
                            }}
                            className="w-20 h-28 rounded-xl bg-slate-900/5 border border-slate-200 overflow-hidden flex items-center justify-center relative group cursor-pointer hover:border-amber-400 hover:shadow-md transition-all text-left p-0.5"
                            title="點擊放大檢視卡片大圖與貼紙消除效果"
                          >
                            {card.frontPreview ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={card.frontPreview} alt="Front Crop" className="w-full h-full object-contain rounded-lg" />
                            ) : (
                              <Crop className="w-5 h-5 text-slate-400" />
                            )}
                            <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[10px] font-bold">
                              <ZoomIn className="w-4 h-4 text-white drop-shadow mb-0.5" />
                              <span>點擊放大</span>
                            </div>
                          </button>
                          <div className="flex flex-col items-center gap-1 w-20">
                            <button
                              type="button"
                              disabled={card.isRemovingSticker}
                              onClick={(e) => {
                                e.stopPropagation();
                                openStickerEraser(idx, 'front');
                              }}
                              className={cn(
                                'w-full px-1.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-all flex items-center justify-center gap-1',
                                card.hasRemovedSticker
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                                  : 'bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] border-amber-300/60 shadow-2xs'
                              )}
                              title="開啟 AI 強力去除正面貼紙工作台（支援任意位置框選或全圖自動無痕消除）"
                            >
                              {card.isRemovingSticker ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              ) : (
                                <Eraser className="w-2.5 h-2.5 shrink-0" />
                              )}
                              <span>{card.hasRemovedSticker ? '正已去貼' : '正面去貼紙'}</span>
                            </button>
                            {Boolean(card.backPreview || (backImageSrc && card.backCropBox)) && (
                              <button
                                type="button"
                                disabled={card.isRemovingBackSticker}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStickerEraser(idx, 'back');
                                }}
                                className={cn(
                                  'w-full px-1.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-all flex items-center justify-center gap-1',
                                  card.hasRemovedBackSticker
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                                    : 'bg-slate-900 hover:bg-slate-800 text-cyan-200 border-cyan-400/50 shadow-2xs'
                                )}
                                title="開啟 AI 強力去除背面貼紙工作台（支援任意位置框選或全圖自動無痕消除）"
                              >
                                {card.isRemovingBackSticker ? (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                ) : (
                                  <Eraser className="w-2.5 h-2.5 shrink-0" />
                                )}
                                <span>{card.hasRemovedBackSticker ? '背已去貼' : '背面去貼紙'}</span>
                              </button>
                            )}
                            <div className="flex items-center gap-1 w-full">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTrimSingleCardWhiteMargins(idx);
                                }}
                                className="flex-1 px-1 py-0.5 rounded bg-slate-100 hover:bg-amber-100 text-[9.5px] font-bold text-slate-700 border border-slate-200 cursor-pointer text-center"
                                title="自動緊貼外框去白邊"
                              >
                                去白邊
                              </button>
                              <label
                                onClick={(e) => e.stopPropagation()}
                                className="flex-1 px-1 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-[9.5px] font-bold text-slate-700 border border-slate-200 cursor-pointer text-center"
                                title="單獨重傳替換此卡正面圖片"
                              >
                                重傳
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => handleReplaceSingleCardFront(idx, e)}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>
                        </div>

                        {/* 卡片屬性輸入 */}
                        <div className="flex-1 space-y-2.5 min-w-0">
                          <div className="flex items-center justify-between gap-1.5 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-900 text-[#FDE68A] text-[10px] font-black font-mono tabular-nums">
                                #{card.index}
                              </span>
                              {/* 庫存代碼輸入框（方便現場實體卡對應，如 10-1BK） */}
                              {(() => {
                                const normCode = normalizeInventoryCode(card.inventoryCode);
                                const isDbDup = Boolean(normCode) && existingInventoryCodes.has(normCode);
                                const isBatchDup = Boolean(normCode) && batchDuplicateInventoryCodes.has(normCode);
                                const hasDup = isDbDup || isBatchDup;
                                return (
                                  <div
                                    className={cn(
                                      'flex items-center gap-1 rounded-lg px-1.5 py-0.5 border',
                                      hasDup
                                        ? 'bg-rose-50 border-rose-400'
                                        : 'bg-slate-100 border-slate-300'
                                    )}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <span className={cn('text-[9px] font-black shrink-0', hasDup ? 'text-rose-600' : 'text-slate-500')}>
                                      庫存碼
                                    </span>
                                    <input
                                      type="text"
                                      value={card.inventoryCode || ''}
                                      onChange={(e) => {
                                        const val = e.target.value.toUpperCase();
                                        setCards(prev => prev.map((c, i) => i === idx ? { ...c, inventoryCode: val } : c));
                                      }}
                                      placeholder="如 10-1BK"
                                      className={cn(
                                        'w-20 bg-transparent text-[10px] font-mono font-black placeholder:text-slate-400 focus:outline-none',
                                        hasDup ? 'text-rose-700' : 'text-indigo-800'
                                      )}
                                    />
                                    {hasDup && (
                                      <span className="px-1 py-0.2 rounded bg-rose-600 text-white text-[9px] font-black shrink-0">
                                        {isDbDup ? '已重複' : '同批重複'}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                            {/* 🌟 僅在「步驟 3：PRO 智慧辨識」時突顯單卡辨識按鈕 */}
                            {currentSopStep === 3 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  runSingleAiRecognize(idx);
                                }}
                                disabled={card.isAiRecognizing}
                                className="h-6 px-2.5 text-[10px] font-black bg-gradient-to-r from-[#FDE68A] to-amber-300 text-[#120d02] border-amber-300 hover:brightness-105 shadow-2xs rounded-full"
                              >
                                {card.isAiRecognizing ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Sparkles className="w-3 h-3 mr-1" />}
                                PRO 辨識
                              </Button>
                            )}
                          </div>

                          {/* 若已選擇預查組別，提供單張獨立下拉對應選單 */}
                          {selectedPresetGroup && (
                            <div onClick={(e) => e.stopPropagation()}>
                              <select
                                value={
                                  selectedPresetGroup.cards.some((e) => e.inventoryCode === card.inventoryCode)
                                    ? card.inventoryCode
                                    : ''
                                }
                                onChange={(e) => handleSelectPresetEntryForCard(idx, e.target.value)}
                                className="w-full h-7 px-2 rounded-lg border border-amber-300 bg-amber-50/70 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400/50 cursor-pointer"
                              >
                                <option value="">📋 從「{selectedPresetGroup.label}」選一張對應...</option>
                                {selectedPresetGroup.cards.map((entry) => {
                                  const usedByOther = cards.some(
                                    (c, otherIdx) => otherIdx !== idx && c.inventoryCode === entry.inventoryCode
                                  );
                                  const priceLabel =
                                    entry.twdPrice !== null && entry.twdPrice > 0
                                      ? `NT$${entry.twdPrice.toLocaleString()}`
                                      : '待估價';
                                  return (
                                    <option key={entry.inventoryCode} value={entry.inventoryCode}>
                                      {usedByOther ? '✓(已用) ' : ''}
                                      {entry.inventoryCode}｜{entry.position}｜{priceLabel}｜{entry.name.slice(0, 38)}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          )}

                          {/* 若預查表有特殊提醒附註（如查無成交／超低限量／價格異常），直接高亮提示 */}
                          {card.presetNote && (
                            <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300/80 text-[10px] font-bold text-amber-900 flex items-start gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span className="leading-snug">{card.presetNote}</span>
                            </div>
                          )}

                          {/* 雙行完整品名輸入框，避免長系列名稱被截斷 */}
                          <textarea
                            rows={2}
                            placeholder="球員 / 完整系列品名"
                            value={card.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCards(prev => prev.map((c, i) => i === idx ? { ...c, name: val } : c));
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 leading-snug resize-none focus:outline-none focus:ring-2 focus:ring-amber-400/50 focus:border-amber-400 transition-all"
                          />

                          {/* 🌟 PSA / BGS 評級標籤文字專區 */}
                          <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-black text-slate-700 flex items-center gap-1">
                                <Tag className="w-3 h-3 text-amber-600" />
                                評級標籤文字 (PSA/BGS OCR)
                              </span>
                              {/* 僅在步驟 3 或已擷取標籤時顯示輔助操作按鈕 */}
                              {(currentSopStep === 3 || Boolean(card.slabLabelText)) && (
                                <div className="flex items-center gap-1">
                                  {currentSopStep === 3 && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        runSingleSlabOcr(idx);
                                      }}
                                      disabled={card.isOcrRunning}
                                      className="h-5 px-1.5 text-[9px] font-bold text-indigo-700 hover:bg-indigo-100/70"
                                      title="抓取 PSA/BGS 標籤文字"
                                    >
                                      {card.isOcrRunning ? <Loader2 className="w-2.5 h-2.5 animate-spin mr-0.5" /> : <FileText className="w-2.5 h-2.5 mr-0.5" />}
                                      抓取
                                    </Button>
                                  )}
                                  {card.slabLabelText && (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          applySlabTextToTitle(idx);
                                        }}
                                        className="h-5 px-1.5 text-[9px] font-bold text-amber-800 hover:bg-amber-100/70"
                                        title="套用標籤為上方卡片品名"
                                      >
                                        <Zap className="w-2.5 h-2.5 mr-0.5 text-amber-600" />
                                        套用
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          copySlabText(idx);
                                        }}
                                        className="h-5 px-1.5 text-[9px] font-bold text-slate-600 hover:bg-slate-200"
                                        title="複製標籤文字"
                                      >
                                        <Copy className="w-2.5 h-2.5" />
                                      </Button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            <Input
                              placeholder="PSA/BGS 標籤文字 (由步驟 3 PRO 智慧辨識自動帶入)"
                              value={card.slabLabelText || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCards(prev => prev.map((c, i) => i === idx ? { ...c, slabLabelText: val } : c));
                              }}
                              className="h-6 text-[10px] font-mono bg-white border-indigo-200/80 text-indigo-950 placeholder:text-slate-400"
                            />

                            {(card.certNumber || card.subgrades) && (
                              <div className="flex items-center justify-between text-[9px] text-indigo-800 font-mono pt-0.5">
                                {card.certNumber && <span>證號: <span className="font-bold">{card.certNumber}</span></span>}
                                {card.subgrades && <span className="truncate max-w-[140px] text-slate-500">{card.subgrades}</span>}
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <Select
                              value={card.category}
                              onValueChange={(val) => {
                                setCards(prev => {
                                  const next = prev.map((c, i) => {
                                    if (i !== idx) return c;
                                    const nextCode = resolveAutoInventoryCodeForCard(prev, c.id, val, c.inventoryCode);
                                    return { ...c, category: val, inventoryCode: nextCode };
                                  });
                                  cardsRef.current = next;
                                  return next;
                                });
                              }}
                            >
                              <SelectTrigger className="h-7 text-[11px] font-bold">
                                <SelectValue placeholder="分類" />
                              </SelectTrigger>
                              <SelectContent className="light bg-white text-slate-900 border-slate-200 shadow-xl">
                                {CATEGORIES.map(c => <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>)}
                              </SelectContent>
                            </Select>

                            <Input
                              type="number"
                              placeholder="售價點數"
                              value={card.sellPrice}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setCards(prev => prev.map((c, i) => i === idx ? { ...c, sellPrice: val } : c));
                              }}
                              className="h-7 text-[11px] font-mono font-bold"
                            />
                          </div>

                          {/* 評級等級與一鍵快捷標籤（取代原冗餘入庫專區選單） */}
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <Input
                                placeholder="評級 (如 PSA 10, RAW)"
                                value={card.grade || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setCards(prev => prev.map((c, i) => i === idx ? { ...c, grade: val } : c));
                                }}
                                className="h-7 text-[11px] font-bold text-slate-900 bg-white"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                {['PSA 10', 'PSA 9', 'BGS 9.5', 'RAW'].map(quickGrade => (
                                  <button
                                    key={quickGrade}
                                    type="button"
                                    onClick={() => {
                                      setCards(prev => prev.map((c, i) => i === idx ? { ...c, grade: quickGrade } : c));
                                    }}
                                    className={cn(
                                      "px-1.5 py-0.5 rounded text-[9px] font-black transition-all cursor-pointer border",
                                      card.grade === quickGrade
                                        ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                                        : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300"
                                    )}
                                  >
                                    {quickGrade}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* 🌟 市場卡價參考行情（隨時可單張 AI 聯網查價，並顯示行情依據） */}
                          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-2.5 py-1.5 text-emerald-950 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <div className="flex items-center gap-1 overflow-hidden">
                                <DollarSign className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span className="font-bold shrink-0">市場行情:</span>
                                <span className="font-mono text-emerald-800 font-bold truncate tabular-nums">
                                  {card.priceRange || '尚未查詢行情'}
                                </span>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  runSinglePriceCheck(idx);
                                }}
                                disabled={card.isPriceChecking}
                                className="h-5 px-2 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100/80 shrink-0 rounded-md"
                                title="依品名與評級即時聯網查詢市場行情"
                              >
                                {card.isPriceChecking ? <Loader2 className="w-2.5 h-2.5 animate-spin mr-1" /> : <Search className="w-2.5 h-2.5 mr-1" />}
                                {card.isPriceChecking ? '查詢中...' : 'AI 查價'}
                              </Button>
                            </div>
                            {card.priceRationale && (
                              <p className="text-[10px] text-emerald-900/80 leading-relaxed line-clamp-2">
                                {card.priceRationale}
                              </p>
                            )}
                          </div>

                          {/* ✨ AI 上架建檔摘要標籤（若有賣點文案、搜尋標籤或 AI 推薦去向） */}
                          {(card.aiListingApplied || card.recommendedChannel || (card.tags && card.tags.length > 0) || card.description) && (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setAiAssistantTab('suggestions');
                                setIsAiAssistantOpen(true);
                              }}
                              className="rounded-lg bg-slate-900 text-slate-100 border border-amber-300/35 px-2.5 py-1.5 space-y-1 cursor-pointer hover:border-amber-300/70 transition-colors"
                              title="點擊開啟 AI 上架建檔助手工作台檢視或精修"
                            >
                              <div className="flex items-center justify-between gap-1.5 flex-wrap text-[10px]">
                                <span className="font-black text-[#FDE68A] flex items-center gap-1">
                                  <Sparkles className="w-3 h-3 shrink-0" />
                                  {card.aiListingApplied ? 'AI 建檔已套用' : 'AI 建檔建議'}
                                  {typeof card.aiCompletenessScore === 'number' && (
                                    <span className="font-mono tabular-nums text-emerald-300">
                                      · {card.aiCompletenessScore}%
                                    </span>
                                  )}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {card.recommendedChannel && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-300/35 text-amber-200 text-[9px] font-bold">
                                      {card.recommendedChannel === 'wish_pack_a'
                                        ? '推：自選 A 賞'
                                        : card.recommendedChannel === 'wish_pack_shared'
                                          ? `推：自選 ${card.recommendedTier || '保底'} 賞`
                                          : card.recommendedChannel === 'draw_pool'
                                            ? `推：${card.recommendedPoolName || '一番賞池'}`
                                            : '推：卡片總管'}
                                    </span>
                                  )}
                                  {card.tags && card.tags.length > 0 && (
                                    <span className="text-[9px] text-cyan-300 font-bold tabular-nums">
                                      {card.tags.length} 標籤
                                    </span>
                                  )}
                                </div>
                              </div>
                              {card.description && (
                                <p className="text-[10px] text-slate-300 leading-snug line-clamp-2">
                                  {card.description}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
        </CardContent>
      </Card>
      )}


      {/* ========================================================================= */}
      {/* 🚀 下方工作區塊：【對應卡片背面 (Back Side)】（上傳正面圖後才顯示）        */}
      {/* ========================================================================= */}
      {frontImageSrc && (!backImageSrc ? (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingBack(true);
          }}
          onDragLeave={() => setIsDraggingBack(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingBack(false);
            const droppedFile = e.dataTransfer.files?.[0];
            if (droppedFile) processBackFile(droppedFile);
          }}
          className={cn(
            "flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 rounded-2xl border-2 border-dashed bg-white cursor-pointer transition-all",
            isDraggingBack
              ? "bg-sky-50 border-sky-400 ring-2 ring-sky-200"
              : "border-slate-200 hover:border-slate-400 hover:bg-slate-50/70"
          )}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <UploadCloud className="w-4 h-4 text-slate-600" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                補上傳卡片「背面」掃描圖 <span className="text-xs font-medium text-slate-400">（選填）</span>
              </p>
              <p className="text-xs text-slate-500">
                拖曳或點擊上傳，背面會一對一綁定上方卡片，辨識卡號與限量編號更準確。
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-slate-900 text-white font-semibold text-xs shrink-0 self-start sm:self-auto">
            <UploadCloud className="w-3.5 h-3.5 text-amber-400" />
            選擇背面圖片
          </span>
          <Input type="file" accept="image/*" onChange={handleBackImageUpload} className="hidden" />
        </label>
      ) : (
      <Card className="border-slate-200/90 shadow-xs bg-white rounded-2xl overflow-hidden">
        <CardHeader className="bg-slate-50/80 border-b border-slate-100 py-3.5 px-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-slate-700 text-white flex items-center justify-center font-black text-xs shrink-0">
                背
              </div>
              <CardTitle className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <span>對應卡片背面工作台</span>
                <span className="text-xs font-mono font-semibold text-slate-500 tabular-nums">
                  {backBoxes.length} 個裁切框 · 自動對齊正面
                </span>
              </CardTitle>
            </div>

            <label className="cursor-pointer">
              <Input type="file" accept="image/*" onChange={handleBackImageUpload} className="hidden" />
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 transition-colors">
                <UploadCloud className="w-3.5 h-3.5" />
                更換背面圖
              </span>
            </label>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              
              {/* 背面大圖畫布可視區 (7 欄) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 p-2 flex items-center justify-center min-h-[360px] max-h-[550px]">
                  <div className="relative inline-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      ref={backImgRef}
                      src={backImageSrc}
                      alt="Back Source"
                      className="block max-w-full max-h-[520px] w-auto h-auto select-none pointer-events-none"
                      onLoad={refreshPreviews}
                    />

                    {/* 可拖曳與八向縮放裁切框疊加層（與圖片像素 1:1 貼合） */}
                    <InteractiveCropOverlay
                      boxes={backBoxes}
                      selectedBoxId={selectedBackBoxId}
                      onSelectBox={setSelectedBackBoxId}
                      onChangeBoxes={setBackBoxes}
                      onCommitBoxes={(committed) => recropBackPreviews(committed)}
                      onDeleteBox={(id) => handleDeleteCropBox(false, id)}
                      hideBoxBadges={hideBoxBadges}
                      variant="back"
                      badgeSuffix=" (背面)"
                    />
                  </div>
                </div>

                {/* 背面裁切微調與旋轉控制列 */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => runAiDetection(false)}
                        disabled={isAiDetectingBack}
                        className="h-8 px-2.5 font-bold border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900"
                      >
                        {isAiDetectingBack ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1 text-cyan-600" />}
                        AI 偵測背面
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAddCropBox(false)}
                        className="h-8 px-2.5 font-bold bg-white"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        新增背面框
                      </Button>
                      {activeBackBox && backBoxes.length > 1 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDeleteCropBox(false, activeBackBox.id)}
                          className="h-8 px-2.5 font-bold text-rose-600 border-rose-200 hover:bg-rose-50 bg-white"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                          刪除框 #{backBoxes.findIndex(b => b.id === selectedBackBoxId) + 1}
                        </Button>
                      )}
                    </div>
                  </div>

                  {activeBackBox && (
                    <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-600">
                          背面卡片 #{backBoxes.findIndex(b => b.id === selectedBackBoxId) + 1} 旋轉:
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRotate(false, -90)}
                          className="h-7 px-2 font-bold bg-white"
                        >
                          <RotateCcw className="w-3 h-3 mr-1" />
                          -90°
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRotate(false, 90)}
                          className="h-7 px-2 font-bold bg-white"
                        >
                          <RotateCw className="w-3 h-3 mr-1" />
                          +90°
                        </Button>
                        {activeBackBox.rotation !== 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              const next = backBoxes.map(b => b.id === selectedBackBoxId ? { ...b, rotation: 0 } : b);
                              setBackBoxes(next);
                              recropBackPreviews(next);
                            }}
                            className="h-7 px-2 text-[11px] text-slate-500 hover:text-slate-900"
                          >
                            歸零
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto">
                        <span className="text-slate-500 text-[11px] font-mono">
                          角度 ({activeBackBox.rotation}°):
                        </span>
                        <Slider
                          min={-45}
                          max={45}
                          step={1}
                          value={[Math.max(-45, Math.min(45, activeBackBox.rotation))]}
                          onValueChange={([val]) => {
                            setBackBoxes(prev => prev.map(b => b.id === selectedBackBoxId ? { ...b, rotation: val } : b));
                          }}
                          onValueCommit={([val]) => {
                            const next = backBoxes.map(b => b.id === selectedBackBoxId ? { ...b, rotation: val } : b);
                            recropBackPreviews(next);
                          }}
                          className="w-32"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 背面與正面對齊並排檢視清單 (5 欄) */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black text-slate-700">正反面對照檢視（支援背面去貼紙）</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBatchRemovingBackStickers || cards.length === 0}
                      onClick={() => handleBatchAiPowerRemoveStickers('back')}
                      className="h-7 px-2.5 text-[11px] font-black rounded-lg bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] border border-amber-300/50 gap-1 shadow-2xs"
                      title="以 Nano Banana AI 影像模型批次自動清除全部卡片背面的貼紙與價標"
                    >
                      {isBatchRemovingBackStickers ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eraser className="w-3 h-3 text-[#FDE68A]" />}
                      <span>{isBatchRemovingBackStickers ? '背面去貼紙中...' : '批次背面 AI 去貼紙'}</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                  {cards.map((card, idx) => (
                    <div
                      key={`back-${card.id}`}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* 正面縮圖 */}
                        <button
                          type="button"
                          onClick={() => {
                            setZoomCardIdx(idx);
                            setZoomSide('front');
                            setZoomShowOriginal(false);
                          }}
                          className="w-12 h-16 rounded-md bg-white border border-slate-200 shrink-0 overflow-hidden flex items-center justify-center hover:border-amber-400 transition-colors cursor-pointer"
                          title="點擊放大檢視正面"
                        >
                          {card.frontPreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={card.frontPreview} alt="Front" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-[10px] text-slate-400">正</span>
                          )}
                        </button>

                        {/* 箭頭 */}
                        <ArrowRightLeft className="w-4 h-4 text-slate-400 shrink-0" />

                        {/* 背面縮圖 */}
                        <button
                          type="button"
                          onClick={() => {
                            setZoomCardIdx(idx);
                            setZoomSide('back');
                            setZoomShowOriginal(false);
                          }}
                          className="w-12 h-16 rounded-md bg-cyan-950/20 border border-cyan-400/40 shrink-0 overflow-hidden flex items-center justify-center relative group hover:border-amber-400 transition-colors cursor-pointer"
                          title="點擊放大檢視背面與去貼紙前後對比"
                        >
                          {card.backPreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={card.backPreview} alt="Back" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-[10px] text-cyan-600 font-bold">背</span>
                          )}
                          <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <ZoomIn className="w-3.5 h-3.5 text-white" />
                          </div>
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-black text-slate-900 truncate">#{card.index} {card.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {card.category} · {card.grade} · {card.sellPrice} P
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={card.isRemovingBackSticker}
                          onClick={() => openStickerEraser(idx, 'back')}
                          className={cn(
                            'px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-all flex items-center gap-1 whitespace-nowrap',
                            card.hasRemovedBackSticker
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                              : 'bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] border-amber-300/60 shadow-2xs'
                          )}
                          title="開啟 AI 強力去除背面貼紙工作台"
                        >
                          {card.isRemovingBackSticker ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Eraser className="w-3 h-3 shrink-0" />
                          )}
                          <span>{card.hasRemovedBackSticker ? '背已去貼' : '背面去貼紙'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
        </CardContent>
      </Card>
      ))}

      {/* ✨ AI 強力去除貼紙工作台彈窗（支援正面 & 背面切換、Nano Banana 影像重建 + 多框任意位置遮罩 + 原圖鎖定 + 快速混色） */}
      <AiStickerRemoverDialog
        open={eraserCardIdx !== null}
        onOpenChange={(open) => {
          if (!open) setEraserCardIdx(null);
        }}
        title={`AI 強力去除貼紙工作台 - 卡片 #${eraserCardIdx !== null ? eraserCardIdx + 1 : ''}`}
        activeSide={eraserSide}
        hasBackSide={Boolean(
          eraserCardIdx !== null &&
            (cards[eraserCardIdx]?.backPreview || (backImageSrc && cards[eraserCardIdx]?.backCropBox))
        )}
        onSwitchSide={(nextSide) => {
          if (eraserCardIdx !== null) {
            openStickerEraser(eraserCardIdx, nextSide);
          }
        }}
        imageSource={
          eraserCardIdx !== null
            ? eraserSide === 'back'
              ? cards[eraserCardIdx]?.backPreview || eraserBaseImage
              : cards[eraserCardIdx]?.frontPreview || eraserBaseImage
            : null
        }
        hasOriginalBackup={Boolean(
          eraserCardIdx !== null &&
            (eraserSide === 'back'
              ? cards[eraserCardIdx]?.hasRemovedBackSticker && cards[eraserCardIdx]?.originalBackPreview
              : cards[eraserCardIdx]?.hasRemovedSticker && cards[eraserCardIdx]?.originalFrontPreview)
        )}
        onRestoreOriginal={() => {
          if (eraserCardIdx !== null) handleRestoreOriginalCard(eraserCardIdx, eraserSide);
        }}
        onApply={handleApplyAiStickerWorkbench}
      />

      {/* ========================================================================= */}
      {/* 🌟 步驟 7 專用：【入庫前再次詢問檢查與品質防呆確認對話框 (QC Modal)】       */}
      {/* ========================================================================= */}
      <Dialog open={isQcModalOpen} onOpenChange={setIsQcModalOpen}>
        <DialogContent className="light max-w-4xl max-h-[90vh] overflow-y-auto bg-white text-slate-900 border-slate-200 p-6">
          <DialogHeader className="border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-xs font-black">
                步驟 5 · 品管核對
              </Badge>
              <span className="text-xs text-slate-500 font-mono">QUALITY CHECKLIST</span>
            </div>
            <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <span>入庫前再次詢問品管檢查 (Quality Check)</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              請助理逐項核對即將匯入卡片庫的卡片資訊，確認品名、售價、評級等級與貼紙清除狀態無誤。
            </DialogDescription>
          </DialogHeader>

          {/* 品質指標摘要儀表板 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <span className="text-[10px] text-slate-500 font-bold block mb-1">總待入庫卡數</span>
              <span className="text-2xl font-black text-slate-900 font-mono">{cards.length}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">張收藏卡</span>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
              <span className="text-[10px] text-emerald-700 font-bold block mb-1">正面裁切狀態</span>
              <span className="text-2xl font-black text-emerald-800 font-mono">
                {cards.filter(c => Boolean(c.frontPreview)).length} / {cards.length}
              </span>
              <span className="text-[10px] text-emerald-600 block mt-0.5">全部已就緒</span>
            </div>

            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-center">
              <span className="text-[10px] text-indigo-700 font-bold block mb-1">背面圖片狀態</span>
              <span className="text-xl font-black text-indigo-900 font-mono">
                {backImageSrc ? `${cards.filter(c => Boolean(c.backPreview)).length} 張已對齊` : '單面卡模式'}
              </span>
              <span className="text-[10px] text-indigo-600 block mt-0.5">
                {backImageSrc ? '正反面已聯動' : '無背面照片'}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-center">
              <span className="text-[10px] text-rose-700 font-bold block mb-1">空白貼紙消除</span>
              <span className="text-2xl font-black text-rose-800 font-mono">
                {cards.filter(c => c.hasRemovedSticker).length}
              </span>
              <span className="text-[10px] text-rose-600 block mt-0.5">張已無痕修復</span>
            </div>
          </div>

          {/* 警告提醒區塊（若有卡片價格異常或未命名前端警告） */}
          {cards.some(c => c.sellPrice <= 0 || c.name.startsWith('卡片 #')) && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 mb-3">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-black">助理核對提醒：</p>
                <p className="text-amber-800/90 text-[11px] mt-0.5">
                  部分卡片品名為預設編號或售價未變更，請確認是否已執行「步驟 3：AI 辨識」與「步驟 4：聯網查價」。
                </p>
              </div>
            </div>
          )}

          {/* 卡片清單總核對表格 */}
          <div className="border border-slate-200 rounded-xl overflow-hidden max-h-[340px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-800 sticky top-0 z-10 font-black text-xs border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">卡片外觀 (正/反縮圖)</th>
                  <th className="py-2.5 px-3">球員 / 卡片品名</th>
                  <th className="py-2.5 px-3">評級等級</th>
                  <th className="py-2.5 px-3">分類</th>
                  <th className="py-2.5 px-3">建議售價 / 行情</th>
                  <th className="py-2.5 px-3">貼紙修復檢視</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {cards.map((card, i) => (
                  <tr key={`qc-${card.id}`} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2 px-3 font-mono font-bold text-amber-600 text-xs">#{i + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        {/* 正面縮圖（點擊放大） */}
                        <button
                          type="button"
                          onClick={() => {
                            setZoomCardIdx(i);
                            setZoomSide('front');
                            setZoomShowOriginal(false);
                          }}
                          className="w-14 h-20 rounded-lg bg-slate-100 border-2 border-slate-300 overflow-hidden shrink-0 relative group cursor-pointer hover:border-amber-500 hover:shadow-md transition-all shadow-2xs"
                          title="點擊放大檢視正面與貼紙消除效果"
                        >
                          {card.frontPreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={card.frontPreview} alt="Front" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-[10px] text-slate-400">正</span>
                          )}
                          <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[10px] font-black">
                            <ZoomIn className="w-4 h-4 text-white drop-shadow mb-0.5" />
                            <span>放大</span>
                          </div>
                          {card.hasRemovedSticker && (
                            <div className="absolute top-0.5 left-0.5 bg-emerald-600 text-white rounded px-1 text-[8px] font-black shadow">
                              無痕
                            </div>
                          )}
                        </button>

                        {/* 背面縮圖（點擊放大） */}
                        {card.backPreview && (
                          <button
                            type="button"
                            onClick={() => {
                              setZoomCardIdx(i);
                              setZoomSide('back');
                              setZoomShowOriginal(false);
                            }}
                            className="w-14 h-20 rounded-lg bg-cyan-950/20 border-2 border-cyan-400/50 overflow-hidden shrink-0 relative group cursor-pointer hover:border-cyan-500 hover:shadow-md transition-all shadow-2xs"
                            title="點擊放大檢視背面"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={card.backPreview} alt="Back" className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[10px] font-black">
                              <ZoomIn className="w-4 h-4 text-white drop-shadow mb-0.5" />
                              <span>放大</span>
                            </div>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 max-w-[260px]">
                      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                        <Input
                          value={card.inventoryCode || ''}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setCards(prev => prev.map(c => c.id === card.id ? { ...c, inventoryCode: val } : c));
                          }}
                          placeholder="庫存碼"
                          className={cn(
                            'h-6 w-24 text-[10px] font-mono rounded px-1.5',
                            Boolean(normalizeInventoryCode(card.inventoryCode)) &&
                              (existingInventoryCodes.has(normalizeInventoryCode(card.inventoryCode)) ||
                                batchDuplicateInventoryCodes.has(normalizeInventoryCode(card.inventoryCode)))
                              ? 'bg-rose-50 border-rose-500 text-rose-800 font-black'
                              : 'bg-white border-slate-200'
                          )}
                        />
                        {Boolean(normalizeInventoryCode(card.inventoryCode)) &&
                          existingInventoryCodes.has(normalizeInventoryCode(card.inventoryCode)) && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-black shrink-0">
                              庫存碼重複（不可入庫）
                            </span>
                          )}
                        {Boolean(normalizeInventoryCode(card.inventoryCode)) &&
                          batchDuplicateInventoryCodes.has(normalizeInventoryCode(card.inventoryCode)) && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black shrink-0">
                              同批重複（不可入庫）
                            </span>
                          )}
                        {Boolean(card.certNumber?.trim()) && existingCertNumbers.has(card.certNumber!.trim().toUpperCase()) && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-black shrink-0">認證碼重複</span>
                        )}
                      </div>
                      <Input
                        value={card.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCards(prev => prev.map(c => c.id === card.id ? { ...c, name: val } : c));
                        }}
                        placeholder="輸入卡片名稱"
                        className="h-7 text-xs font-bold bg-white border-slate-200 rounded px-2"
                      />
                      {card.slabLabelText && (
                        <span className="text-[10px] text-slate-500 block truncate font-mono mt-0.5" title={card.slabLabelText}>
                          {card.slabLabelText}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      {/* 🌟 紅圈 1 修復：超清晰高對比深色評級文字標籤，100% 清晰可見 */}
                      <span className={cn(
                        "inline-flex items-center px-2.5 py-1 rounded-md font-mono text-xs font-black shadow-2xs tracking-tight border",
                        card.grade?.includes('10')
                          ? "bg-amber-400 text-slate-950 border-amber-500 font-black shadow-amber-400/20"
                          : card.grade?.includes('9.5') || card.grade?.includes('9')
                          ? "bg-emerald-600 text-white border-emerald-700 font-black"
                          : card.grade?.startsWith('PSA') || card.grade?.startsWith('BGS')
                          ? "bg-slate-900 text-white border-slate-800 font-black"
                          : "bg-slate-200 text-slate-900 border-slate-300 font-bold"
                      )}>
                        {card.grade || 'RAW'}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <Select
                        value={card.category || '其他'}
                        onValueChange={(val) => {
                          setCards(prev => {
                            const next = prev.map((c) => {
                              if (c.id !== card.id) return c;
                              const nextCode = resolveAutoInventoryCodeForCard(prev, c.id, val, c.inventoryCode);
                              return { ...c, category: val, inventoryCode: nextCode };
                            });
                            cardsRef.current = next;
                            return next;
                          });
                        }}
                      >
                        <SelectTrigger className="h-7 w-20 text-[11px] bg-white border-slate-200 rounded px-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="light bg-white text-slate-900 border-slate-200">
                          {CATEGORIES.map((cat) => (
                            <SelectItem key={cat} value={cat} className="text-xs">{cat}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="py-2 px-3">
                      <Input
                        type="number"
                        value={card.sellPrice ?? 0}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setCards(prev => prev.map(c => c.id === card.id ? { ...c, sellPrice: Number.isFinite(val) ? val : 0 } : c));
                        }}
                        className="h-7 w-24 text-right font-black font-mono text-emerald-700 text-xs bg-white border-slate-200 rounded px-2"
                      />
                      {card.priceRange && (
                        <span className="text-[10px] text-slate-500 block font-mono font-medium mt-0.5">
                          {card.priceRange}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      {card.hasRemovedSticker ? (
                        <button
                          type="button"
                          onClick={() => {
                            setZoomCardIdx(i);
                            setZoomSide('front');
                            setZoomShowOriginal(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black shadow-xs cursor-pointer transition-colors"
                          title="點擊放大對比消除貼紙效果"
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-200" />
                          <span>已去貼紙 (點擊放大)</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-medium">原貌乾淨</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {scannerDuplicateCodeList.length > 0 && (
            <div className="mt-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>
                偵測到重複的庫存編號（{scannerDuplicateCodeList.join('、')}），請先修正上方紅色欄位後才能執行入庫！
              </span>
            </div>
          )}

          {/* ✨ 入庫同步上架提示條 */}
          <div className="mt-2 px-3.5 py-2.5 rounded-xl bg-[#0a0f1c] border border-amber-300/40 text-slate-100 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FDE68A] shrink-0" />
              <span>
                <strong className="text-[#FDE68A]">入庫後同步上架：</strong>
                {postSaveShelf.mode === 'inventory_only' && '僅入庫至卡片總管 (allCards)'}
                {postSaveShelf.mode === 'wish_pack_auto' && '入庫並自動分流上架至「自選卡池」（≥8,000 A 賞，其餘 B/C/D 保底共用池）'}
                {postSaveShelf.mode === 'wish_pack_catalog' && '入庫並全部上架至「自選卡池 A 賞目錄」'}
                {postSaveShelf.mode === 'wish_pack_shared' && `入庫並全部上架至「自選保底共用池 ${postSaveShelf.wishSharedTier || 'B'} 賞」`}
                {postSaveShelf.mode === 'draw_pool' && `入庫並同步加入一番賞卡池「${postSaveShelf.targetPoolName || '尚未選擇'}」`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsQcModalOpen(false);
                setAiAssistantTab('shelf');
                setIsAiAssistantOpen(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/45 text-[#FDE68A] text-[11px] font-bold cursor-pointer"
            >
              修改上架設定
            </button>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200 pt-4 mt-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => {
                  setIsQcModalOpen(false);
                  handleRequestPrivateVaultSave();
                }}
                disabled={isSavingToDb || cards.length === 0 || scannerDuplicateCodeList.length > 0}
                className="h-10 px-4 rounded-xl bg-[#0a0f1c] hover:bg-slate-800 text-[#FDE68A] font-black text-xs shadow-md gap-1.5 border border-amber-300/50 transition-all cursor-pointer disabled:opacity-50"
                title="與一般入庫分開，需再次確認並輸入密碼"
              >
                <Lock className="w-3.5 h-3.5 text-[#FDE68A]" />
                <span>加入私人卡庫（需密碼）</span>
              </Button>
            </div>

            <div className="flex items-center gap-2">
              {/* 🌟 紅圈 2 修復：高對比清晰白底深灰字按鈕，絕不變黑磚 */}
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsQcModalOpen(false)}
                className="h-10 px-6 rounded-xl text-xs font-black bg-white hover:bg-slate-100 text-slate-900 border-2 border-slate-300 hover:border-slate-400 shadow-xs cursor-pointer"
              >
                返回修改
              </Button>

              <Button
                type="button"
                onClick={() => {
                  setIsQcModalOpen(false);
                  setCurrentSopStep(6);
                  handleSaveAllToDatabase('public');
                }}
                disabled={isSavingToDb || cards.length === 0 || scannerDuplicateCodeList.length > 0}
                className="h-10 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md gap-2 border border-emerald-500 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSavingToDb ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <CheckCircle2 className="w-4 h-4 text-emerald-200" />}
                <span>確認無誤，執行一鍵入庫！</span>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 🔒 加入私人卡庫防呆二次確認 + 密碼驗證視窗 */}
      <Dialog open={isPrivateConfirmOpen} onOpenChange={(open) => { if (!open) setIsPrivateConfirmOpen(false); }}>
        <DialogContent className="max-w-sm bg-[#0a0f1c] text-white border border-white/10 border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
          <DialogHeader className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-300/40 flex items-center justify-center">
              <Lock className="w-5 h-5 text-[#FDE68A]" />
            </div>
            <DialogTitle className="text-lg font-black text-white text-center">
              確認加入私人卡庫？
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-300 text-center leading-relaxed">
              即將把這 <strong className="text-[#FDE68A] tabular-nums">{cards.length} 張卡片</strong> 存入個人私密卡庫（完全隔離，不會進入一般資產庫或任何前台玩法）。請輸入私密密碼再次確認：
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmPrivateVaultSave} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Input
                type="password"
                inputMode="numeric"
                autoFocus
                value={privatePinInput}
                onChange={(e) => {
                  setPrivatePinInput(e.target.value);
                  if (privatePinError) setPrivatePinError('');
                }}
                placeholder="請輸入私密密碼..."
                className="h-11 rounded-xl bg-black/40 border-white/15 focus-visible:ring-amber-300/60 text-center text-lg font-mono tracking-[0.4em] text-white"
              />
              {privatePinError && (
                <p className="text-xs font-bold text-rose-400 text-center">{privatePinError}</p>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsPrivateConfirmOpen(false)}
                className="flex-1 h-10 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] text-xs font-bold"
              >
                取消返回
              </Button>
              <Button
                type="submit"
                disabled={isSavingToDb}
                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs"
              >
                確認加入私人卡庫
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 🌟 卡片高清放大檢視器與貼紙消除前後對比視窗 (Card Zoom & Inspection Modal) */}
      {/* ========================================================================= */}
      <Dialog open={zoomCardIdx !== null} onOpenChange={(open) => { if (!open) setZoomCardIdx(null); }}>
        <DialogContent className="light max-w-2xl bg-white text-slate-900 border-slate-200 p-5 overflow-hidden">
          {zoomCardIdx !== null && cards[zoomCardIdx] && (() => {
            const zCard = cards[zoomCardIdx];
            const isZoomBack = zoomSide === 'back';
            const hasStickerRemoved = isZoomBack
              ? Boolean(zCard.hasRemovedBackSticker)
              : Boolean(zCard.hasRemovedSticker);
            const originalSidePreview = isZoomBack
              ? zCard.originalBackPreview
              : zCard.originalFrontPreview;
            const currentImg = isZoomBack
              ? (zoomShowOriginal && zCard.originalBackPreview ? zCard.originalBackPreview : zCard.backPreview)
              : (zoomShowOriginal && zCard.originalFrontPreview ? zCard.originalFrontPreview : zCard.frontPreview);

            return (
              <div className="space-y-4">
                <DialogHeader className="border-b border-slate-100 pb-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 text-xs">
                        #{zCard.index}
                      </span>
                      <DialogTitle className="text-base font-black text-slate-900 truncate max-w-[340px]">
                        {zCard.name}
                      </DialogTitle>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* 正面 / 背面 切換 */}
                      {zCard.backPreview && (
                        <div className="flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setZoomSide('front');
                              setZoomShowOriginal(false);
                            }}
                            className={`px-2.5 py-1 rounded-md font-bold transition-all ${zoomSide === 'front' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500 hover:text-slate-900'}`}
                          >
                            正面
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setZoomSide('back');
                              setZoomShowOriginal(false);
                            }}
                            className={`px-2.5 py-1 rounded-md font-bold transition-all ${zoomSide === 'back' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-500 hover:text-slate-900'}`}
                          >
                            背面
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 貼紙消除前後對比按鈕 (正反面皆支援) */}
                  {hasStickerRemoved && originalSidePreview && (
                    <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 rounded-xl p-2.5 mt-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div>
                          <span className="font-black text-emerald-950 block">
                            {isZoomBack ? '背面貼紙消除檢視' : '正面貼紙消除檢視'}
                          </span>
                          <span className="text-[10px] text-emerald-700">可切換檢視「消除後無痕圖」與「原始含貼紙圖」進行比對</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-emerald-200 text-xs shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setZoomShowOriginal(false)}
                          className={`px-2.5 py-1 rounded-md font-black text-[11px] transition-all ${!zoomShowOriginal ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                          ✨ 消除後 (無痕修復)
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomShowOriginal(true)}
                          className={`px-2.5 py-1 rounded-md font-black text-[11px] transition-all ${zoomShowOriginal ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                          📷 消除前 (原始貼紙)
                        </button>
                      </div>
                    </div>
                  )}
                </DialogHeader>

                {/* 大圖展示畫布 */}
                <div className="relative bg-slate-950 rounded-2xl p-3 flex items-center justify-center min-h-[380px] max-h-[540px] overflow-hidden border border-slate-800">
                  {currentImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentImg}
                      alt="Zoomed Card"
                      className="max-h-[500px] w-auto object-contain rounded-lg shadow-2xl select-none"
                    />
                  ) : (
                    <span className="text-slate-400 text-xs">無預覽圖片</span>
                  )}

                  {/* 貼紙消除區域提示標籤 */}
                  {hasStickerRemoved && !zoomShowOriginal && (
                    <div className="absolute top-5 left-5 px-2.5 py-1 rounded-lg bg-emerald-600/90 text-white text-[11px] font-black shadow-lg backdrop-blur-xs flex items-center gap-1.5 border border-emerald-400/40">
                      <Check className="w-3.5 h-3.5" />
                      <span>{isZoomBack ? '背面貼紙已無痕修復' : '正面貼紙已無痕修復'}</span>
                    </div>
                  )}
                  {hasStickerRemoved && zoomShowOriginal && (
                    <div className="absolute top-5 left-5 px-2.5 py-1 rounded-lg bg-rose-600/90 text-white text-[11px] font-black shadow-lg backdrop-blur-xs flex items-center gap-1.5 border border-rose-400/40">
                      <Eraser className="w-3.5 h-3.5" />
                      <span>{isZoomBack ? '顯示背面原始含貼紙狀態' : '顯示正面原始含貼紙狀態'}</span>
                    </div>
                  )}
                </div>

                {/* 底部資訊與微調按鈕 */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-300">
                      {zCard.grade || 'RAW'}
                    </span>
                    <span className="font-bold text-emerald-700 font-mono">
                      {zCard.sellPrice} P
                    </span>
                    {zCard.certNumber && (
                      <span className="text-[11px] text-slate-400 font-mono">
                        證號: {zCard.certNumber}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const targetIdx = zoomCardIdx;
                        const targetSide = zoomSide;
                        setZoomCardIdx(null);
                        openStickerEraser(targetIdx, targetSide);
                      }}
                      className="h-8 px-3 rounded-xl border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-900 text-xs font-bold gap-1 shadow-2xs"
                    >
                      <Crosshair className="w-3.5 h-3.5 text-indigo-600" />
                      <span>{isZoomBack ? '微調背面貼紙消除' : '微調正面貼紙消除'}</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setZoomCardIdx(null)}
                      className="h-8 px-4 rounded-xl text-xs font-bold border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                    >
                      關閉放大檢視
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* 送出上傳時的全螢幕防誤關進度條遮罩 */}
      {isSavingToDb && (
        <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0a0f1c] border border-amber-300/45 shadow-[0_24px_64px_rgba(0,0,0,0.9)] p-6 space-y-5 text-white">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center shrink-0">
                <Loader2 className="w-6 h-6 text-[#FDE68A] animate-spin" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black text-white">正在上傳並寫入卡片資料庫...</h3>
                <p className="text-xs text-amber-200/80 mt-0.5">
                  {saveProgress && saveProgress.current >= saveProgress.total
                    ? '圖片上傳完成，正在批次寫入資料庫...'
                    : `正在上傳高清卡片圖片（${saveProgress?.current ?? 0} / ${saveProgress?.total ?? cards.length} 張）`}
                </p>
              </div>
            </div>

            {(() => {
              const total = Math.max(1, saveProgress?.total ?? cards.length);
              const current = Math.min(total, saveProgress?.current ?? 0);
              const pct = Math.min(99, Math.round((current / total) * 100));
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono font-black tabular-nums">
                    <span className="text-slate-300">上傳進度</span>
                    <span className="text-[#FDE68A] text-base">{pct}%</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-white/[0.08] overflow-hidden border border-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500 transition-all duration-300"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/35 text-xs text-rose-200 font-bold text-center">
              ⚠️ 卡片上傳入庫中，請勿關閉分頁、返回上一頁或重新整理
            </div>
          </div>
        </div>
      )}

      {/* 上傳完成彈窗：可選擇清空畫布繼續掃描下一組，或前往卡片總管 */}
      <Dialog open={!!saveCompleteInfo} onOpenChange={(open) => { if (!open) setSaveCompleteInfo(null); }}>
        <DialogContent className="light max-w-md bg-white text-slate-900 border-slate-200 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700 font-black">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              {saveCompleteInfo?.isPrivateVault ? '私密卡庫入庫完成！' : '批次上傳入庫完成！'}
            </DialogTitle>
            <DialogDescription className="text-slate-600 text-xs pt-1 space-y-1.5">
              <span className="block">
                已成功寫入 <strong className="text-slate-900">{saveCompleteInfo?.count || 0}</strong> 張卡片至資料庫。
              </span>
              {saveCompleteInfo?.shelfMessage && (
                <span className="block p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                  {saveCompleteInfo.shelfMessage}
                </span>
              )}
              <span className="block">請問接下來要？</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              onClick={handleResetForNextScan}
              className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black"
            >
              清空畫布，繼續掃描下一組
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const target = saveCompleteInfo?.isPrivateVault ? '/admin/cards/private' : '/admin/cards';
                setSaveCompleteInfo(null);
                router.push(target);
              }}
              className="flex-1 rounded-xl border-slate-300 text-slate-700 font-bold"
            >
              {saveCompleteInfo?.isPrivateVault ? '前往私密卡庫' : '前往卡片總管'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ✨ AI 上架建檔助手完整工作台（建檔健檢與建議 / AI 指令精修 / 入庫同步上架設定） */}
      <AiListingAssistantPanel
        open={isAiAssistantOpen}
        onOpenChange={setIsAiAssistantOpen}
        activeTab={aiAssistantTab}
        onTabChange={setAiAssistantTab}
        cards={cards}
        analysis={aiListingAnalysis}
        availablePools={availableDrawPools}
        isAnalyzing={isAiListingAnalyzing}
        onRunAnalyze={async () => {
          await runAiListingAnalyze({ openPanelAfter: false });
        }}
        onApplyAllSuggestions={handleApplyAllAiSuggestions}
        onApplySingleSuggestion={handleApplySingleAiSuggestion}
        onRunCommand={handleRunAiListingCommand}
        onApplyCommandPatches={handleApplyAiCommandPatches}
        postSaveShelf={postSaveShelf}
        onChangePostSaveShelf={setPostSaveShelf}
        onProceedToQc={() => {
          setCurrentSopStep(5);
          setIsQcModalOpen(true);
        }}
      />

    </div>
  );
}
