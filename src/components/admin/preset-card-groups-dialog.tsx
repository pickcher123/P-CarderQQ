'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  FileSpreadsheet,
  Sparkles,
  Zap,
  Trash2,
  Upload,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Search,
  Plus,
} from 'lucide-react';
import { adminFetch } from '@/lib/admin-audit';
import type { PresetCardEntry, PresetCardGroup } from '@/data/basketball-preset-cards';

export interface ManagedPresetCardGroup extends PresetCardGroup {
  isCustom?: boolean;
}

interface PresetCardGroupsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allGroups: ManagedPresetCardGroup[];
  deletedBuiltinCount: number;
  onSaveNewGroups: (groups: PresetCardGroup[]) => Promise<void>;
  onDeleteGroup: (group: ManagedPresetCardGroup) => Promise<void>;
  onBatchDeleteGroups?: (groups: ManagedPresetCardGroup[]) => Promise<void>;
  onRestoreBuiltinGroups: () => Promise<void>;
}

const DEFAULT_POSITIONS = [
  '上排左（1）',
  '上排中（2）',
  '上排右（3）',
  '下排左（4）',
  '下排中（5）',
  '下排右（6）',
];

const CATEGORIES = ['籃球', '棒球', '足球', '美足', 'Marvel', 'Disney', '女孩卡', '女優', 'TCG', '其他'];

function parseNumericCell(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.replace(/NT\$|\$|,|元|USD/gi, '').trim();
  if (!cleaned || /^-+$|^N\/?A$|^查無/i.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function splitTableLine(line: string): string[] {
  const trimmed = line.trim();
  // Markdown 表格：| col1 | col2 | ... |
  if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
    return trimmed
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());
  }
  // Tab 分隔（Excel / Google Sheets 直接複製）
  if (trimmed.includes('\t')) {
    return trimmed.split('\t').map((cell) => cell.trim());
  }
  // CSV（簡易支援雙引號欄位）
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '"') {
      if (inQuotes && trimmed[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function detectCategoryFromCodeOrLabel(text: string, fallback: string): string {
  if (/籃球|BK\b/i.test(text)) return '籃球';
  if (/棒球|BB\b|MLB/i.test(text)) return '棒球';
  if (/足球|SC\b|SOCCER/i.test(text)) return '足球';
  if (/女孩/i.test(text)) return '女孩卡';
  if (/女優/i.test(text)) return '女優';
  if (/寶可夢|PKM\b|PTCG|TCG|海賊王|遊戲王/i.test(text)) return 'TCG';
  return fallback;
}

/**
 * 純前端快速表格解析器：
 * 支援之前相同的 5~6 欄卡價表格式（ID / 位置 / 名稱資訊 / USD / 台幣 / 附註）
 * 支援單組或多組標題列（例如「籃球正反10（僅5張）」）或依代碼前綴自動分組。
 */
function quickParsePresetTable(rawText: string, defaultCategory: string): PresetCardGroup[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const groupsMap = new Map<string, PresetCardGroup>();
  let currentGroupTitle = '';

  for (const line of lines) {
    // 略過 Markdown 分隔線 |---|---|
    if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(line)) continue;

    let cols = splitTableLine(line);
    while (cols.length > 3 && cols[0] === '') {
      cols = cols.slice(1);
    }
    const nonEmptyCols = cols.filter((c) => c.length > 0);
    if (nonEmptyCols.length === 0) continue;

    // 判斷是否為表頭列
    const joinedLower = nonEmptyCols.join(' ').toLowerCase();
    if (
      (joinedLower.includes('名稱') || joinedLower.includes('卡片')) &&
      (joinedLower.includes('位置') || joinedLower.includes('id') || joinedLower.includes('代碼') || joinedLower.includes('usd') || joinedLower.includes('台幣') || joinedLower.includes('價格'))
    ) {
      continue;
    }

    // 判斷是否為組別標題列（只有 1 欄，或第 2 欄之後全空）
    if (nonEmptyCols.length === 1) {
      currentGroupTitle = nonEmptyCols[0].replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').trim();
      continue;
    }

    // 嘗試解析為卡片資料列
    // 常見格式 A (6欄): [庫存代碼, 位置, 名稱, USD, 台幣, 附註]
    // 常見格式 B (5欄): [庫存代碼, 位置, 名稱, USD, 台幣] 或 [庫存代碼, 名稱, USD, 台幣, 附註]
    // 常見格式 C (3~4欄): [庫存代碼, 名稱, 台幣, 附註?]
    let inventoryCode = cols[0] || '';
    let position = '';
    let name = '';
    let clValueUsd: number | null = null;
    let twdPrice: number | null = null;
    let note = '';

    const col1LooksLikePosition = /上排|下排|左|中|右|（[1-6]）|\([1-6]\)|^[1-6]$/.test(cols[1] || '');

    if (cols.length >= 4 && col1LooksLikePosition) {
      position = cols[1] || '';
      name = cols[2] || '';
      const num3 = parseNumericCell(cols[3]);
      const num4 = parseNumericCell(cols[4]);
      if (cols.length >= 5 && num3 !== null && num4 !== null) {
        clValueUsd = num3;
        twdPrice = Math.round(num4);
        note = cols.slice(5).join(' ').trim();
      } else if (cols.length >= 5 && (cols[3]?.includes('$') || (num3 !== null && num3 < 500 && num4 === null && cols[4]?.includes('查無')))) {
        clValueUsd = num3;
        twdPrice = num3 !== null ? Math.round(num3 * 1.3 * 33) : null;
        note = cols.slice(4).join(' ').trim();
      } else if (num3 !== null && num4 === null && cols.length === 4) {
        // 只有一欄價格，視為台幣
        twdPrice = Math.round(num3);
      } else {
        clValueUsd = num3;
        twdPrice = num4 !== null ? Math.round(num4) : (num3 !== null ? Math.round(num3 * 1.3 * 33) : null);
        note = cols.slice(5).join(' ').trim();
      }
    } else if (cols.length >= 3) {
      name = cols[1] || '';
      const num2 = parseNumericCell(cols[2]);
      const num3 = parseNumericCell(cols[3]);
      if (num2 !== null && num3 !== null) {
        clValueUsd = num2;
        twdPrice = Math.round(num3);
        note = cols.slice(4).join(' ').trim();
      } else if (num2 !== null) {
        twdPrice = Math.round(num2);
        note = cols.slice(3).join(' ').trim();
      } else {
        note = cols.slice(2).join(' ').trim();
      }
    } else {
      continue;
    }

    if (!name.trim()) continue;

    // 決定所屬組別
    let groupKey = currentGroupTitle;
    if (!groupKey) {
      const codePrefixMatch = inventoryCode.match(/^(\d+)-\d+([A-Za-z]+)?/);
      if (codePrefixMatch) {
        const gNum = codePrefixMatch[1];
        const suffix = (codePrefixMatch[2] || '').toUpperCase();
        const catPrefix =
          suffix === 'BK' ? '籃球正反' :
          suffix === 'BB' ? '棒球正反' :
          suffix === 'SC' ? '足球正反' :
          suffix === 'PKM' ? '寶可夢' :
          `${defaultCategory}正反`;
        groupKey = `${catPrefix}${gNum}`;
      } else {
        groupKey = `${defaultCategory}自訂卡組`;
      }
    }

    if (!groupsMap.has(groupKey)) {
      const numMatch = groupKey.match(/(\d+)/);
      const groupNumber = numMatch ? parseInt(numMatch[1], 10) : groupsMap.size + 1;
      const category = detectCategoryFromCodeOrLabel(`${groupKey} ${inventoryCode}`, defaultCategory);
      groupsMap.set(groupKey, {
        id: `custom-${Date.now()}-${groupsMap.size}-${Math.random().toString(36).slice(2, 6)}`,
        groupNumber,
        label: groupKey,
        category,
        cards: [],
      });
    }

    const group = groupsMap.get(groupKey)!;
    const posNumMatch = position.match(/[（(](\d+)[）)]/) || inventoryCode.match(/-(\d+)/);
    const positionIndex = posNumMatch ? Math.max(1, Math.min(12, parseInt(posNumMatch[1], 10))) : group.cards.length + 1;

    const entry: PresetCardEntry = {
      inventoryCode: inventoryCode || `${group.groupNumber}-${positionIndex}`,
      position: position || DEFAULT_POSITIONS[(positionIndex - 1) % DEFAULT_POSITIONS.length],
      positionIndex,
      name: name.trim(),
      clValueUsd,
      twdPrice,
      ...(note ? { note } : {}),
    };
    group.cards.push(entry);
  }

  return Array.from(groupsMap.values()).filter((g) => g.cards.length > 0);
}

export function PresetCardGroupsDialog({
  open,
  onOpenChange,
  allGroups,
  deletedBuiltinCount,
  onSaveNewGroups,
  onDeleteGroup,
  onBatchDeleteGroups,
  onRestoreBuiltinGroups,
}: PresetCardGroupsDialogProps) {
  const [activeTab, setActiveTab] = useState<'import' | 'manage'>('import');
  const [defaultCategory, setDefaultCategory] = useState<string>('籃球');
  const [rawText, setRawText] = useState<string>('');
  const [parsedGroups, setParsedGroups] = useState<PresetCardGroup[]>([]);
  const [parseError, setParseError] = useState<string>('');
  const [isAiParsing, setIsAiParsing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [isBatchDeleting, setIsBatchDeleting] = useState<boolean>(false);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [manageCategoryFilter, setManageCategoryFilter] = useState<string>('all');
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const manageCategories = useMemo(() => {
    const counts = new Map<string, number>();
    allGroups.forEach((g) => {
      const cat = g.category || '其他';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([category, count]) => ({ category, count }));
  }, [allGroups]);

  const filteredExistingGroups = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return allGroups.filter((g) => {
      if (manageCategoryFilter !== 'all' && (g.category || '其他') !== manageCategoryFilter) {
        return false;
      }
      if (!kw) return true;
      return (
        (g.label || '').toLowerCase().includes(kw) ||
        (g.category || '').toLowerCase().includes(kw) ||
        (g.cards || []).some(
          (c) =>
            (c.inventoryCode || '').toLowerCase().includes(kw) ||
            (c.name || '').toLowerCase().includes(kw)
        )
      );
    });
  }, [allGroups, searchKeyword, manageCategoryFilter]);

  const selectedFilteredGroups = useMemo(
    () => filteredExistingGroups.filter((g) => selectedGroupIds.has(g.id)),
    [filteredExistingGroups, selectedGroupIds]
  );

  const isAllFilteredSelected =
    filteredExistingGroups.length > 0 &&
    selectedFilteredGroups.length === filteredExistingGroups.length;

  const toggleSelectGroup = (id: string) => {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      setSelectedGroupIds((prev) => {
        const next = new Set(prev);
        filteredExistingGroups.forEach((g) => next.delete(g.id));
        return next;
      });
    } else {
      setSelectedGroupIds((prev) => {
        const next = new Set(prev);
        filteredExistingGroups.forEach((g) => next.add(g.id));
        return next;
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result.replace(/^\uFEFF/, '') : '';
      setRawText(content);
      setParseError('');
      setParsedGroups([]);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleQuickParse = () => {
    setParseError('');
    if (!rawText.trim()) {
      setParseError('請先貼上表格文字或上傳 CSV/TSV 檔案。');
      return;
    }
    const groups = quickParsePresetTable(rawText, defaultCategory);
    if (groups.length === 0) {
      setParseError('快速規則無法辨識此格式，建議改按右側「AI 智慧解析表格」讓 AI 自動整理！');
      return;
    }
    setParsedGroups(groups);
  };

  const handleAiParse = async () => {
    setParseError('');
    if (!rawText.trim()) {
      setParseError('請先貼上表格文字或上傳 CSV/TSV 檔案。');
      return;
    }
    setIsAiParsing(true);
    try {
      const res = await adminFetch('/api/admin/parse-preset-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText, defaultCategory }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !Array.isArray(data.groups)) {
        throw new Error(data.error || 'AI 解析失敗，請確認格式後重試。');
      }
      setParsedGroups(data.groups);
    } catch (err: any) {
      setParseError(err?.message || 'AI 解析發生錯誤。');
    } finally {
      setIsAiParsing(false);
    }
  };

  const handleUpdateParsedGroupLabel = (idx: number, newLabel: string) => {
    setParsedGroups((prev) =>
      prev.map((g, i) => (i === idx ? { ...g, label: newLabel } : g))
    );
  };

  const handleUpdateParsedGroupCategory = (idx: number, newCategory: string) => {
    setParsedGroups((prev) =>
      prev.map((g, i) => (i === idx ? { ...g, category: newCategory } : g))
    );
  };

  const handleRemoveParsedGroup = (idx: number) => {
    setParsedGroups((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmSave = async () => {
    if (parsedGroups.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      await onSaveNewGroups(parsedGroups);
      setRawText('');
      setParsedGroups([]);
      setParseError('');
      setActiveTab('manage');
    } catch {
      // 錯誤訊息由父層 onSaveNewGroups 處理並透過 toast 顯示
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = async (group: ManagedPresetCardGroup) => {
    if (deletingGroupId) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`確定要刪除預查卡組「${group.label}」（共 ${group.cards.length} 張）嗎？`)
    ) {
      return;
    }
    setDeletingGroupId(group.id);
    try {
      await onDeleteGroup(group);
      setSelectedGroupIds((prev) => {
        const next = new Set(prev);
        next.delete(group.id);
        return next;
      });
    } finally {
      setDeletingGroupId(null);
    }
  };

  const handleBatchDeleteClick = async () => {
    if (isBatchDeleting || selectedFilteredGroups.length === 0) return;
    const totalCards = selectedFilteredGroups.reduce((sum, g) => sum + g.cards.length, 0);
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `確定要批次刪除已勾選的 ${selectedFilteredGroups.length} 組預查卡表（共 ${totalCards} 張卡片）嗎？`
      )
    ) {
      return;
    }
    setIsBatchDeleting(true);
    try {
      if (onBatchDeleteGroups) {
        await onBatchDeleteGroups(selectedFilteredGroups);
      } else {
        for (const g of selectedFilteredGroups) {
          await onDeleteGroup(g);
        }
      }
      setSelectedGroupIds((prev) => {
        const next = new Set(prev);
        selectedFilteredGroups.forEach((g) => next.delete(g.id));
        return next;
      });
    } finally {
      setIsBatchDeleting(false);
    }
  };

  const handleRestoreClick = async () => {
    if (isRestoring) return;
    setIsRestoring(true);
    try {
      await onRestoreBuiltinGroups();
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-4xl max-h-[88vh] flex flex-col p-0 overflow-hidden bg-white text-slate-900 rounded-2xl">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg font-black text-slate-900">
            <FileSpreadsheet className="w-5 h-5 text-amber-600" />
            <span>預查卡表組別管理（新增 / AI 解析 / 刪除）</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            直接貼上與之前相同格式的 Excel / Google Sheets / Markdown 卡價表，可用「快速解析」或「AI 智慧解析」批次匯入新卡組，也能隨時刪除已掃完的舊組別。
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as 'import' | 'manage')}
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="px-6 pt-3 shrink-0">
            <TabsList className="grid grid-cols-2 w-full max-w-md bg-slate-100 rounded-xl p-1">
              <TabsTrigger value="import" className="rounded-lg text-xs font-bold gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                <span>新增 / 匯入卡組表格</span>
              </TabsTrigger>
              <TabsTrigger value="manage" className="rounded-lg text-xs font-bold gap-1.5">
                <Trash2 className="w-3.5 h-3.5" />
                <span>管理現有卡組 ({allGroups.length})</span>
              </TabsTrigger>
            </TabsList>
          </div>

          {/* 分頁 1：新增 / 匯入卡組 */}
          <TabsContent value="import" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700">預設運動分類：</span>
                <Select value={defaultCategory} onValueChange={setDefaultCategory}>
                  <SelectTrigger className="h-8 w-28 text-xs font-bold bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c} className="text-xs font-bold">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.md"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 text-xs font-bold gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>上傳 CSV / TSV / TXT 表格</span>
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`直接從 Excel / Google Sheets / 表格複製貼上即可（支援單組或多組）...\n\n範例：\n足球正反3\n3-1SC\t上排左（1）\t2023-24 Topps Chrome Lamine Yamal RC #64\t45.5\t1952\t\n3-2SC\t上排中（2）\t2022-23 Panini Prizm Erling Haaland Silver\t80\t3432\t【成交過舊】`}
                className="min-h-[150px] font-mono text-xs bg-slate-50 border-slate-300 rounded-xl"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleQuickParse}
                  disabled={isAiParsing || !rawText.trim()}
                  className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-300" />
                  <span>快速規則解析（免等）</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAiParse}
                  disabled={isAiParsing || !rawText.trim()}
                  className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black gap-1.5"
                >
                  {isAiParsing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{isAiParsing ? 'AI 正在解析表格...' : 'AI 智慧解析表格'}</span>
                </Button>
                {rawText && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRawText('');
                      setParsedGroups([]);
                      setParseError('');
                    }}
                    className="h-8 text-xs text-slate-500"
                  >
                    清空
                  </Button>
                )}
              </div>
              {parseError && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {parseError}
                </p>
              )}
            </div>

            {/* 解析結果預覽 */}
            {parsedGroups.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-sm font-black text-slate-900">
                      解析完成：共 {parsedGroups.length} 組（{parsedGroups.reduce((sum, g) => sum + g.cards.length, 0)} 張卡片）
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleConfirmSave}
                    disabled={isSaving}
                    className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
                  >
                    {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{isSaving ? '儲存中...' : '確認儲存並加入選單'}</span>
                  </Button>
                </div>

                <div className="space-y-3">
                  {parsedGroups.map((group, gIdx) => (
                    <div
                      key={group.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden"
                    >
                      <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <Input
                            value={group.label}
                            onChange={(e) => handleUpdateParsedGroupLabel(gIdx, e.target.value)}
                            className="h-7 text-xs font-black max-w-[240px]"
                          />
                          <Select
                            value={group.category}
                            onValueChange={(val) => handleUpdateParsedGroupCategory(gIdx, val)}
                          >
                            <SelectTrigger className="h-7 w-24 text-[11px] font-bold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {CATEGORIES.map((c) => (
                                <SelectItem key={c} value={c} className="text-xs">
                                  {c}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Badge variant="secondary" className="text-[10px] font-mono">
                            {group.cards.length} 張
                          </Badge>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRemoveParsedGroup(gIdx)}
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                          移除此組
                        </Button>
                      </div>

                      <div className="divide-y divide-slate-200/70">
                        {group.cards.map((card, cIdx) => (
                          <div
                            key={`${group.id}-${cIdx}`}
                            className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded shrink-0">
                                {card.inventoryCode}
                              </span>
                              <span className="text-slate-500 shrink-0">{card.position}</span>
                              <span className="font-medium text-slate-800 truncate" title={card.name}>
                                {card.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-mono">
                              {card.clValueUsd !== null && (
                                <span className="text-slate-400">${card.clValueUsd.toFixed(2)}</span>
                              )}
                              <span className="font-bold text-amber-700">
                                {card.twdPrice !== null ? `NT$ ${card.twdPrice.toLocaleString()}` : '待估價'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* 分頁 2：管理 / 批次刪除現有卡組 */}
          <TabsContent value="manage" className="flex-1 overflow-y-auto px-6 py-4 space-y-3 mt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="搜尋組別名稱、代碼或球員..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {selectedFilteredGroups.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleBatchDeleteClick}
                    disabled={isBatchDeleting}
                    className="h-8 text-xs font-bold gap-1.5 bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {isBatchDeleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span className="tabular-nums">批次刪除 ({selectedFilteredGroups.length} 組)</span>
                  </Button>
                )}
                {deletedBuiltinCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleRestoreClick}
                    disabled={isRestoring}
                    className="h-8 text-xs font-bold gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
                  >
                    {isRestoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    <span>還原已刪除的內建組別 ({deletedBuiltinCount})</span>
                  </Button>
                )}
              </div>
            </div>

            {/* 分類快速篩選 ＋ 全選切換列 */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setManageCategoryFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer tabular-nums ${
                    manageCategoryFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  全部 ({allGroups.length})
                </button>
                {manageCategories.map(({ category, count }) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setManageCategoryFilter(category)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer tabular-nums ${
                      manageCategoryFilter === category
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {category} ({count})
                  </button>
                ))}
              </div>

              {filteredExistingGroups.length > 0 && (
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isAllFilteredSelected}
                    onChange={handleToggleSelectAllFiltered}
                    className="w-4 h-4 rounded border-slate-300 accent-rose-600 cursor-pointer"
                  />
                  <span className="tabular-nums">
                    {isAllFilteredSelected
                      ? `取消全選 (${filteredExistingGroups.length})`
                      : `全選目前顯示 (${filteredExistingGroups.length})`}
                  </span>
                </label>
              )}
            </div>

            {filteredExistingGroups.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 font-bold">
                找不到符合條件的預查卡組。
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                {filteredExistingGroups.map((group) => {
                  const isChecked = selectedGroupIds.has(group.id);
                  return (
                    <div
                      key={group.id}
                      onClick={() => toggleSelectGroup(group.id)}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isChecked ? 'bg-rose-50/70 hover:bg-rose-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectGroup(group.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`選取 ${group.label}`}
                          className="w-4 h-4 rounded border-slate-300 accent-rose-600 shrink-0 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-slate-900">{group.label}</span>
                            <Badge
                              variant="outline"
                              className={
                                group.isCustom
                                  ? 'text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 font-bold'
                                  : 'text-[10px] bg-slate-100 text-slate-600 border-slate-200 font-bold'
                              }
                            >
                              {group.isCustom ? '自訂新增' : '內建'}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {group.category}
                            </Badge>
                            <span className="text-[11px] font-mono text-slate-500">
                              {group.cards.length} 張（{group.cards[0]?.inventoryCode} ~ {group.cards[group.cards.length - 1]?.inventoryCode}）
                            </span>
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deletingGroupId === group.id || isBatchDeleting}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteClick(group);
                        }}
                        className="h-7 px-2.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 shrink-0"
                      >
                        {deletingGroupId === group.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                        )}
                        <span>刪除</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
