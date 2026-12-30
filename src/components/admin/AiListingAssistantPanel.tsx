'use client';

import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Wand2,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  Loader2,
  Send,
  Layers,
  Tag,
  Hash,
  DollarSign,
  FileText,
  ArrowRight,
  Rocket,
  Check,
  X,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  PackageCheck,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { ScannedCardItem } from '@/lib/card-scanner-utils';
import {
  type AiListingAnalyzeResponse,
  type AiListingCardSuggestion,
  type AiListingCommandCardPatch,
  type PostSaveShelfConfig,
  CHANNEL_META,
  PRICING_STATUS_META,
} from '@/lib/ai-listing-assistant';

export interface AutoPilotProgressState {
  active: boolean;
  stage: 'detect' | 'recognize' | 'price' | 'listing' | 'done';
  label: string;
  detail: string;
}

export interface ApplySuggestionOptions {
  applyTitle: boolean;
  applyStructuredMeta: boolean;
  applyMarketingCopyAndTags: boolean;
  applyInventoryCode: boolean;
  applyPrice: boolean;
  applyCategory: boolean;
}

interface AiListingAssistantBarProps {
  hasFrontImage: boolean;
  cardCount: number;
  isAnalyzing: boolean;
  autoPilot: AutoPilotProgressState;
  analysis: AiListingAnalyzeResponse | null;
  postSaveShelf: PostSaveShelfConfig;
  onRunAutoPilot: () => void;
  onRunAnalyzeOnly: () => void;
  onOpenPanel: (initialTab?: 'suggestions' | 'command' | 'shelf') => void;
}

export function AiListingAssistantBar({
  hasFrontImage,
  cardCount,
  isAnalyzing,
  autoPilot,
  analysis,
  postSaveShelf,
  onRunAutoPilot,
  onRunAnalyzeOnly,
  onOpenPanel,
}: AiListingAssistantBarProps) {
  const shelfLabel = useMemo(() => {
    switch (postSaveShelf.mode) {
      case 'wish_pack_auto':
        return '入庫同步：自選卡池（自動分流 A/B/C/D 賞）';
      case 'wish_pack_catalog':
        return '入庫同步：自選卡池 A 賞目錄';
      case 'wish_pack_shared':
        return `入庫同步：自選保底共用池 ${postSaveShelf.wishSharedTier || 'B'} 賞`;
      case 'draw_pool':
        return `入庫同步：一番賞卡池「${postSaveShelf.targetPoolName || '已選卡池'}」`;
      default:
        return '入庫去向：卡片總管（一般資產庫）';
    }
  }, [postSaveShelf]);

  const stages: Array<{ key: AutoPilotProgressState['stage']; label: string }> = [
    { key: 'detect', label: '1.邊框偵測' },
    { key: 'recognize', label: '2.雙面辨識' },
    { key: 'price', label: '3.聯網查價' },
    { key: 'listing', label: '4.上架精算' },
  ];
  const currentStageIdx = stages.findIndex((s) => s.key === autoPilot.stage);

  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#0a0f1c] border border-white/[0.1] border-t-amber-300/65 shadow-[0_20px_50px_rgba(0,0,0,0.45)] text-slate-100">
      {/* 頂部香檳金光線與克制光暈 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-300/75 to-transparent" />
      <div className="pointer-events-none absolute -top-16 right-12 h-32 w-64 rounded-full bg-amber-400/10 blur-2xl" />

      <div className="relative p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* 左側標題與狀態 */}
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-[3px] h-11 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-black tracking-tight text-white">
                  <Wand2 className="w-4 h-4 text-[#FDE68A]" />
                  AI 上架建檔助手
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[10px] font-black tracking-wide">
                  結合掃描器 · 全流程建檔
                </span>
                {analysis?.summary && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-bold tabular-nums">
                    建檔完整度 {analysis.summary.averageCompleteness} 分 · 估值 NT${analysis.summary.totalEstimatedValue.toLocaleString()}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                自動補齊標準化品名、年份品牌、賣點文案、雙語搜尋標籤、不撞碼庫存續編、定價健檢，並支援自然語言批次精修與入庫同步上架。
              </p>
            </div>
          </div>

          {/* 右側主要操作鈕 */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              disabled={!hasFrontImage || autoPilot.active || isAnalyzing}
              onClick={onRunAutoPilot}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shadow-md gap-1.5 disabled:opacity-45"
              title="一次自動執行：邊框偵測 → 雙面 AI 辨識 → 聯網市場查價 → AI 上架建檔精算"
            >
              {autoPilot.active ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Rocket className="w-3.5 h-3.5" />
              )}
              <span>{autoPilot.active ? autoPilot.label : '一鍵 AI 全自動建檔'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={cardCount === 0 || autoPilot.active || isAnalyzing}
              onClick={onRunAnalyzeOnly}
              className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-amber-200 border border-amber-300/35 font-bold text-xs gap-1.5 disabled:opacity-40"
              title="針對目前卡片清單直接產生標準化品名、文案、庫存碼與上架推薦"
            >
              {isAnalyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
              )}
              <span>{analysis ? '重新 AI 建檔精算' : 'AI 建檔精算'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={cardCount === 0}
              onClick={() => onOpenPanel('suggestions')}
              className="h-9 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-100 border border-white/[0.12] font-bold text-xs gap-1.5 disabled:opacity-40"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300" />
              <span>開啟建檔助手工作台</span>
            </Button>
          </div>
        </div>

        {/* 底部快捷資訊列：目前同步上架目標 + AI 指令捷徑 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08] text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenPanel('shelf')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-slate-200 font-semibold transition-colors cursor-pointer"
            >
              <PackageCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{shelfLabel}</span>
              <span className="text-amber-300 font-bold ml-0.5">設定</span>
            </button>

            {cardCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenPanel('command')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-amber-400/10 border border-white/[0.1] hover:border-amber-300/35 text-slate-300 hover:text-amber-200 font-semibold transition-colors cursor-pointer"
              >
                <Wand2 className="w-3 h-3 text-amber-300" />
                <span>用白話指令批次調整（加價 / 改文案 / 自動編號）</span>
              </button>
            )}
          </div>

          {analysis && (analysis.summary.errorCount > 0 || analysis.summary.warningCount > 0) && (
            <button
              type="button"
              onClick={() => onOpenPanel('suggestions')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/35 text-rose-300 font-bold tabular-nums cursor-pointer hover:bg-rose-500/20"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                偵測到 {analysis.summary.errorCount} 項阻擋錯誤、{analysis.summary.warningCount} 項提醒
              </span>
            </button>
          )}
        </div>

        {/* 一鍵全自動建檔進度條 */}
        {autoPilot.active && (
          <div className="p-3 rounded-xl bg-black/40 border border-amber-300/30 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#FDE68A] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {autoPilot.label}
              </span>
              <span className="text-[11px] text-slate-400">{autoPilot.detail}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {stages.map((st, idx) => {
                const isDone = autoPilot.stage === 'done' || idx < currentStageIdx;
                const isCurr = idx === currentStageIdx && autoPilot.stage !== 'done';
                return (
                  <div
                    key={st.key}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between transition-all',
                      isDone
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                        : isCurr
                          ? 'bg-amber-400/15 border-amber-300/55 text-[#FDE68A]'
                          : 'bg-white/[0.02] border-white/[0.08] text-slate-500'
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
    </div>
  );
}

interface AiListingAssistantPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: 'suggestions' | 'command' | 'shelf';
  onTabChange: (tab: 'suggestions' | 'command' | 'shelf') => void;
  cards: ScannedCardItem[];
  analysis: AiListingAnalyzeResponse | null;
  availablePools: AiListingAnalyzeResponse['availablePools'];
  isAnalyzing: boolean;
  onRunAnalyze: () => Promise<void>;
  onApplyAllSuggestions: (options: ApplySuggestionOptions) => void;
  onApplySingleSuggestion: (suggestion: AiListingCardSuggestion, options: ApplySuggestionOptions) => void;
  onRunCommand: (instruction: string) => Promise<{
    summary: string;
    patches: AiListingCommandCardPatch[];
    model?: string;
  } | null>;
  onApplyCommandPatches: (patches: AiListingCommandCardPatch[]) => void;
  postSaveShelf: PostSaveShelfConfig;
  onChangePostSaveShelf: (config: PostSaveShelfConfig) => void;
  onProceedToQc: () => void;
}

const QUICK_COMMANDS: Array<{ label: string; prompt: string }> = [
  {
    label: '自動續編不重複庫存碼',
    prompt: '請為所有尚未編碼或與資料庫重複的卡片，套用系統建議的絕不重複庫存續編碼（suggestedInventoryCode）。',
  },
  {
    label: '寫高轉換賣點文案 + 雙語標籤',
    prompt: '請為每一張卡片撰寫 35~60 字吸引玩家的繁體中文展示賣點文案（description），並補齊 5~8 個中英文雙語搜尋關鍵字（tags）。',
  },
  {
    label: '售價取整至漂亮尾數',
    prompt: '請將所有卡片的 sellPrice 調整為整齊好記的尾數（1000 以下四捨五入到十位數，1000 以上四捨五入到百位數），不大幅改變原本估價。',
  },
  {
    label: '補齊年份 / 品牌 / 系列 / 機構',
    prompt: '請依據卡名與評級標籤，幫每一張卡片精準拆解並補齊 player、year、brand、series、gradingCompany 與 serialNumber。',
  },
  {
    label: '高價卡強化大獎亮點',
    prompt: '針對售價 5000 以上或 PSA 10 的卡片，強化 description 為高規格大獎展示語氣，並推薦適合的上架管道與賞別。',
  },
];

export function AiListingAssistantPanel({
  open,
  onOpenChange,
  activeTab,
  onTabChange,
  cards,
  analysis,
  availablePools,
  isAnalyzing,
  onRunAnalyze,
  onApplyAllSuggestions,
  onApplySingleSuggestion,
  onRunCommand,
  onApplyCommandPatches,
  postSaveShelf,
  onChangePostSaveShelf,
  onProceedToQc,
}: AiListingAssistantPanelProps) {
  const [applyOpts, setApplyOpts] = useState<ApplySuggestionOptions>({
    applyTitle: true,
    applyStructuredMeta: true,
    applyMarketingCopyAndTags: true,
    applyInventoryCode: true,
    applyPrice: false, // 預設不覆蓋已查價/手動售價，由管理員勾選決定
    applyCategory: true,
  });

  const [commandInput, setCommandInput] = useState('');
  const [isRunningCommand, setIsRunningCommand] = useState(false);
  const [commandPreview, setCommandPreview] = useState<{
    summary: string;
    patches: AiListingCommandCardPatch[];
    model?: string;
  } | null>(null);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const handleSubmitCommand = async (customPrompt?: string) => {
    const text = (customPrompt ?? commandInput).trim();
    if (!text) return;
    if (customPrompt) setCommandInput(customPrompt);
    setIsRunningCommand(true);
    setCommandPreview(null);
    try {
      const res = await onRunCommand(text);
      if (res) setCommandPreview(res);
    } finally {
      setIsRunningCommand(false);
    }
  };

  const renderFieldDiffLabel = (field: string): string => {
    const labels: Record<string, string> = {
      name: '品名',
      category: '分類',
      sellPrice: '售價',
      costPrice: '成本',
      grade: '評級',
      gradingCompany: '機構',
      player: '球員',
      year: '年份',
      brand: '品牌',
      series: '系列',
      cardNumber: '卡號',
      serialNumber: '限量',
      inventoryCode: '庫存碼',
      features: '特徵',
      tags: '搜尋標籤',
      description: '賣點文案',
      recommendedChannel: '推薦去向',
      recommendedTier: '推薦賞別',
    };
    return labels[field] || field;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-hidden p-0 bg-[#0a0f1c] text-slate-100 border border-white/[0.1] border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col">
        {/* 頂部香檳金微光線 */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-300/75 to-transparent" />

        {/* Header */}
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-white/[0.08] shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
              <div>
                <DialogTitle className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
                  <Wand2 className="w-5 h-5 text-[#FDE68A]" />
                  <span>AI 上架建檔助手工作台</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.1] text-xs font-mono text-amber-200 tabular-nums">
                    {cards.length} 張待建檔
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-400 mt-0.5">
                  結合掃描器正反面辨識與即時庫存資料，一站完成標準化建檔、文案標籤、定價健檢與入庫同步上架。
                </DialogDescription>
              </div>
            </div>

            {/* Recessed Tabs */}
            <div className="inline-flex items-center p-1 rounded-xl bg-black/40 border border-white/[0.08] self-start sm:self-auto">
              {[
                { id: 'suggestions' as const, label: '建檔健檢與建議' },
                { id: 'command' as const, label: 'AI 指令精修' },
                { id: 'shelf' as const, label: '入庫同步上架' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onTabChange(t.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                    activeTab === t.id
                      ? 'bg-gradient-to-r from-amber-400/20 to-amber-300/10 text-[#FDE68A] border border-amber-300/40 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100 border border-transparent'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* ==================== TAB 1: 建檔健檢與建議 ==================== */}
          {activeTab === 'suggestions' && (
            <>
              {!analysis ? (
                <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-8 text-center space-y-4">
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center">
                    <Sparkles className="w-7 h-7 text-[#FDE68A]" />
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h3 className="text-base font-black text-white">尚未執行 AI 上架建檔精算</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      點擊下方按鈕，AI 將分析目前 {cards.length} 張掃描卡片，並結合資料庫現有庫存碼與活躍抽卡池，產出標準化品名、賣點文案、搜尋標籤、不重複庫存碼與上架分流建議。
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={isAnalyzing || cards.length === 0}
                    onClick={onRunAnalyze}
                    className="h-10 px-6 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-2"
                  >
                    {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{isAnalyzing ? 'AI 正在分析整批卡片...' : '立即啟動 AI 建檔精算'}</span>
                  </Button>
                </div>
              ) : (
                <>
                  {/* KPI 儀表板 */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <span className="text-[11px] text-slate-400 font-semibold block">整批建議總估值</span>
                      <span className="text-xl font-black text-[#FDE68A] tabular-nums mt-1 block">
                        NT$ {analysis.summary.totalEstimatedValue.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        共 {analysis.suggestions.length} 張卡片
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <span className="text-[11px] text-slate-400 font-semibold block">平均建檔完整度</span>
                      <span
                        className={cn(
                          'text-xl font-black tabular-nums mt-1 block',
                          analysis.summary.averageCompleteness >= 85
                            ? 'text-emerald-400'
                            : analysis.summary.averageCompleteness >= 65
                              ? 'text-amber-300'
                              : 'text-rose-400'
                        )}
                      >
                        {analysis.summary.averageCompleteness} / 100
                      </span>
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        錯誤 {analysis.summary.errorCount} · 提醒 {analysis.summary.warningCount}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <span className="text-[11px] text-slate-400 font-semibold block">許願卡包分流建議</span>
                      <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                        <span className="text-lg font-black text-[#FDE68A]">
                          A賞 {analysis.summary.channelBreakdown.wishPackA}
                        </span>
                        <span className="text-xs text-cyan-300 font-bold">
                          共用池 {analysis.summary.channelBreakdown.wishPackShared}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500">依價值區間自動評估</span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                      <span className="text-[11px] text-slate-400 font-semibold block">抽卡池 / 待分配</span>
                      <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                        <span className="text-lg font-black text-emerald-400">
                          抽卡池 {analysis.summary.channelBreakdown.drawPool}
                        </span>
                        <span className="text-xs text-slate-400 font-bold">
                          待分配 {analysis.summary.channelBreakdown.inventoryOnly}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500">模型：{analysis.model}</span>
                    </div>
                  </div>

                  {/* AI 營運總評 */}
                  {analysis.summary.overallAdvice && (
                    <div className="p-3.5 rounded-xl bg-gradient-to-r from-amber-400/[0.1] to-transparent border border-amber-300/35 flex items-start gap-3">
                      <Sparkles className="w-4 h-4 text-[#FDE68A] shrink-0 mt-0.5" />
                      <div className="text-xs text-slate-200 leading-relaxed">
                        <span className="font-black text-[#FDE68A] mr-1.5">AI 上架策略建議：</span>
                        {analysis.summary.overallAdvice}
                      </div>
                    </div>
                  )}

                  {/* 套用欄位控制與一鍵套用列 */}
                  <div className="p-4 rounded-xl bg-black/40 border border-white/[0.08] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="text-xs font-black text-white">勾選要一鍵套用的 AI 建檔欄位：</span>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isAnalyzing}
                          onClick={onRunAnalyze}
                          className="h-8 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/[0.1] text-xs font-bold gap-1.5"
                        >
                          <RefreshCw className={cn('w-3.5 h-3.5', isAnalyzing && 'animate-spin')} />
                          <span>重新精算</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onApplyAllSuggestions(applyOpts)}
                          className="h-8 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>一鍵套用全部 {analysis.suggestions.length} 張建議</span>
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
                      {[
                        { key: 'applyTitle' as const, label: '標準化品名' },
                        { key: 'applyStructuredMeta' as const, label: '球員/年份/品牌/系列/限量/機構' },
                        { key: 'applyMarketingCopyAndTags' as const, label: '賣點文案與雙語搜尋標籤' },
                        { key: 'applyInventoryCode' as const, label: '自動續編不重複庫存碼' },
                        { key: 'applyCategory' as const, label: '運動分類' },
                        { key: 'applyPrice' as const, label: '覆蓋為 AI 建議售價' },
                      ].map((opt) => (
                        <label key={opt.key} className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <Switch
                            checked={applyOpts[opt.key]}
                            onCheckedChange={(checked) =>
                              setApplyOpts((prev) => ({ ...prev, [opt.key]: checked }))
                            }
                          />
                          <span className={applyOpts[opt.key] ? 'text-amber-200 font-bold' : 'text-slate-400'}>
                            {opt.label}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* 逐張卡片建議清單 */}
                  <div className="space-y-3">
                    {analysis.suggestions.map((sug, idx) => {
                      const orig = cardById.get(sug.id);
                      const chMeta = CHANNEL_META[sug.recommendedChannel] || CHANNEL_META.inventory_only;
                      const pMeta = PRICING_STATUS_META[sug.pricingStatus] || PRICING_STATUS_META.ok;

                      return (
                        <div
                          key={sug.id}
                          className={cn(
                            'p-4 rounded-xl border transition-all space-y-3',
                            orig?.aiListingApplied
                              ? 'bg-gradient-to-r from-amber-400/[0.08] to-white/[0.02] border-amber-300/45'
                              : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.05]'
                          )}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start gap-3.5">
                            {/* 縮圖 */}
                            <div className="w-14 h-20 rounded-lg bg-black/50 border border-white/[0.1] overflow-hidden shrink-0 flex items-center justify-center">
                              {orig?.frontPreview ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={orig.frontPreview}
                                  alt={sug.standardizedTitle}
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <span className="text-xs font-mono text-slate-500">#{idx + 1}</span>
                              )}
                            </div>

                            {/* 主要內容 */}
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex items-start justify-between gap-2 flex-wrap">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                    <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-[#FDE68A] text-[10px] font-black font-mono tabular-nums">
                                      #{orig?.index ?? idx + 1}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-black/50 border border-white/[0.1] text-slate-200 text-[10px] font-mono font-bold">
                                      建議碼 {sug.suggestedInventoryCode || '—'}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-200 text-[10px] font-bold">
                                      {sug.category} · {sug.grade}
                                    </span>
                                    <span
                                      className={cn(
                                        'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                        pMeta.tone === 'emerald'
                                          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                          : pMeta.tone === 'amber'
                                            ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                                            : pMeta.tone === 'rose'
                                              ? 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                                              : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
                                      )}
                                    >
                                      {pMeta.label}
                                    </span>
                                    <span
                                      className={cn(
                                        'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                        chMeta.tone === 'gold'
                                          ? 'bg-amber-400/15 border-amber-300/45 text-[#FDE68A]'
                                          : chMeta.tone === 'cyan'
                                            ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
                                            : chMeta.tone === 'emerald'
                                              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                              : 'bg-white/[0.05] border-white/[0.1] text-slate-300'
                                      )}
                                    >
                                      {chMeta.shortLabel}
                                      {sug.recommendedTier ? ` · ${sug.recommendedTier}` : ''}
                                      {sug.recommendedPoolName ? ` (${sug.recommendedPoolName})` : ''}
                                    </span>
                                    {orig?.aiListingApplied && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-black">
                                        <Check className="w-3 h-3" /> 已套用
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-sm font-black text-white leading-snug">
                                    {sug.standardizedTitle}
                                  </p>
                                  {orig && orig.name !== sug.standardizedTitle && (
                                    <p className="text-[11px] text-slate-500 line-through truncate mt-0.5">
                                      原品名：{orig.name}
                                    </p>
                                  )}
                                </div>

                                {/* 單卡定價與套用鈕 */}
                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="text-right tabular-nums">
                                    <div className="text-sm font-black text-[#FDE68A]">
                                      NT$ {sug.suggestedPrice.toLocaleString()}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      完整度 {sug.completenessScore}%
                                    </div>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => onApplySingleSuggestion(sug, applyOpts)}
                                    className="h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-amber-400/20 text-amber-200 border border-amber-300/35 text-xs font-bold"
                                  >
                                    套用此卡
                                  </Button>
                                </div>
                              </div>

                              {/* 結構化欄位摘要 */}
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
                                {sug.player && <span>球員：<strong className="text-white">{sug.player}</strong></span>}
                                {sug.year && <span>年份：<strong className="text-white tabular-nums">{sug.year}</strong></span>}
                                {sug.brand && <span>品牌：<strong className="text-white">{sug.brand}</strong></span>}
                                {sug.series && <span>系列：<strong className="text-white">{sug.series}</strong></span>}
                                {sug.cardNumber && <span>卡號：<strong className="text-white font-mono">{sug.cardNumber}</strong></span>}
                                {sug.serialNumber && (
                                  <span className="text-amber-300 font-bold">限量：{sug.serialNumber}</span>
                                )}
                              </div>

                              {/* 賣點文案與定價/上架建議 */}
                              {sug.marketingCopy && (
                                <div className="p-2.5 rounded-lg bg-black/35 border border-white/[0.06] text-xs text-slate-200 leading-relaxed">
                                  <span className="text-[10px] font-bold text-amber-300 mr-1.5">[展示文案]</span>
                                  {sug.marketingCopy}
                                </div>
                              )}

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                                <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.06] text-slate-300">
                                  <span className="text-emerald-400 font-bold mr-1">定價健檢：</span>
                                  {sug.pricingNote}
                                </div>
                                <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.06] text-slate-300">
                                  <span className="text-amber-300 font-bold mr-1">上架建議：</span>
                                  {sug.recommendationReason}
                                </div>
                              </div>

                              {/* 雙語搜尋標籤 */}
                              {sug.tags.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Tag className="w-3 h-3 text-slate-500" />
                                  {sug.tags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] text-slate-300"
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* 健檢問題列表 */}
                              {sug.issues.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {sug.issues.map((iss, iIdx) => (
                                    <span
                                      key={iIdx}
                                      className={cn(
                                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border',
                                        iss.severity === 'error'
                                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                                          : iss.severity === 'warning'
                                            ? 'bg-amber-400/15 border-amber-300/35 text-amber-200'
                                            : 'bg-white/[0.04] border-white/[0.08] text-slate-400'
                                      )}
                                    >
                                      {iss.severity === 'error' ? (
                                        <AlertCircle className="w-3 h-3 shrink-0" />
                                      ) : iss.severity === 'warning' ? (
                                        <AlertTriangle className="w-3 h-3 shrink-0" />
                                      ) : (
                                        <Info className="w-3 h-3 shrink-0" />
                                      )}
                                      <span>{iss.message}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}

          {/* ==================== TAB 2: AI 指令精修 ==================== */}
          {activeTab === 'command' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <Wand2 className="w-4 h-4 text-[#FDE68A]" />
                    自然語言批次建檔指令（先預覽差異再套用）
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">作用範圍：目前 {cards.length} 張卡片</span>
                </div>

                {/* 常用一鍵指令 */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_COMMANDS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      disabled={isRunningCommand}
                      onClick={() => handleSubmitCommand(q.prompt)}
                      className="px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-amber-400/15 border border-white/[0.1] hover:border-amber-300/45 text-[11px] font-bold text-slate-200 hover:text-[#FDE68A] transition-colors cursor-pointer disabled:opacity-45"
                    >
                      ✨ {q.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <Textarea
                    rows={2}
                    value={commandInput}
                    onChange={(e) => setCommandInput(e.target.value)}
                    placeholder="例：把所有 PSA 10 售價加 10% 取整到百位數，並幫每張卡重寫熱血大獎文案、自動補上不重複庫存碼..."
                    className="flex-1 rounded-xl bg-black/45 border-white/[0.12] text-sm text-white placeholder:text-slate-500 focus-visible:ring-amber-300/50 resize-none"
                  />
                  <Button
                    type="button"
                    disabled={isRunningCommand || !commandInput.trim()}
                    onClick={() => handleSubmitCommand()}
                    className="sm:self-end h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 shrink-0"
                  >
                    {isRunningCommand ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>產生修改預覽</span>
                  </Button>
                </div>
              </div>

              {/* 指令差異預覽 */}
              {commandPreview && (
                <div className="p-4 rounded-xl bg-gradient-to-b from-amber-400/[0.08] to-white/[0.02] border border-amber-300/45 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                    <div>
                      <p className="text-xs font-black text-[#FDE68A]">AI 變更預覽（尚未套用）</p>
                      <p className="text-xs text-slate-200 mt-0.5">{commandPreview.summary}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setCommandPreview(null)}
                        className="h-8 px-3 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] text-xs"
                      >
                        放棄預覽
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={commandPreview.patches.length === 0}
                        onClick={() => {
                          onApplyCommandPatches(commandPreview.patches);
                          setCommandPreview(null);
                        }}
                        className="h-8 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>確認套用 {commandPreview.patches.length} 張變更</span>
                      </Button>
                    </div>
                  </div>

                  {commandPreview.patches.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">沒有需要調整的欄位。</p>
                  ) : (
                    <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                      {commandPreview.patches.map((patch) => {
                        const orig = cardById.get(patch.id);
                        return (
                          <div
                            key={patch.id}
                            className="p-3 rounded-xl bg-black/40 border border-white/[0.08] space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white truncate">
                                #{orig?.index ?? '?'} {orig?.name || patch.id}
                              </span>
                              <span className="text-[11px] text-amber-300 shrink-0">{patch.reason}</span>
                            </div>
                            <div className="space-y-1">
                              {Object.entries(patch.fields).map(([key, newVal]) => {
                                const oldVal = orig ? (orig as any)[key] : undefined;
                                const formatVal = (v: any) =>
                                  Array.isArray(v)
                                    ? v.join(', ')
                                    : v === undefined || v === null || v === ''
                                      ? '（空）'
                                      : String(v);
                                return (
                                  <div
                                    key={key}
                                    className="flex flex-wrap items-baseline gap-1.5 text-[11px] bg-white/[0.02] px-2.5 py-1 rounded-lg"
                                  >
                                    <span className="font-bold text-slate-400 shrink-0">
                                      {renderFieldDiffLabel(key)}：
                                    </span>
                                    <span className="text-slate-500 line-through break-all">
                                      {formatVal(oldVal)}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-amber-300 shrink-0" />
                                    <span className="text-emerald-300 font-bold break-all">
                                      {formatVal(newVal)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: 入庫同步上架設定 ==================== */}
          {activeTab === 'shelf' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <PackageCheck className="w-4 h-4 text-[#FDE68A]" />
                    設定「一鍵入庫」後的自動同步上架行為
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    在完成掃描與 QC 品管核對後，系統寫入卡片總管 (`allCards`) 的同時，可自動幫您把這批新卡直接上架至指定玩法，免去跨頁手動挑選。
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                  {[
                    {
                      mode: 'inventory_only' as const,
                      title: '僅入庫至卡片總管（預設）',
                      desc: '先安全寫入全站資產庫 (allCards)，後續再手動分配至各玩法。',
                    },
                    {
                      mode: 'wish_pack_auto' as const,
                      title: '入庫並自動分流至「自選卡池」',
                      desc: '依單卡價值自動分流：≥8,000 入 A 賞目錄，其餘自動歸入 B/C/D 保底共用池。',
                    },
                    {
                      mode: 'wish_pack_catalog' as const,
                      title: '入庫並全部上架至「自選 A 賞目錄」',
                      desc: '適合高單價精選批次，直接加入自選卡池 A 賞大獎池。',
                    },
                    {
                      mode: 'wish_pack_shared' as const,
                      title: '入庫並指定上架「自選保底共用池」',
                      desc: '統一匯入自選卡池保底共用池並可指定固定賞別（B / C / D 賞）。',
                    },
                    {
                      mode: 'draw_pool' as const,
                      title: '入庫並同步加入指定「一番賞卡池」',
                      desc: '透過交易安全寫入所選一番賞卡池的卡片與賞別設定（自動避開已結束卡池）。',
                    },
                  ].map((opt) => {
                    const selected = postSaveShelf.mode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() =>
                          onChangePostSaveShelf({
                            ...postSaveShelf,
                            mode: opt.mode,
                            wishSharedTier: postSaveShelf.wishSharedTier || 'B',
                            drawPoolRarityMode: postSaveShelf.drawPoolRarityMode || 'ai_recommended',
                          })
                        }
                        className={cn(
                          'text-left p-3.5 rounded-xl border transition-all relative cursor-pointer',
                          selected
                            ? 'bg-gradient-to-br from-amber-400/[0.12] to-transparent border-amber-300/60'
                            : 'bg-black/30 border-white/[0.08] hover:bg-white/[0.05]'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn('text-xs font-black', selected ? 'text-[#FDE68A]' : 'text-white')}>
                            {opt.title}
                          </span>
                          {selected && (
                            <span className="w-5 h-5 rounded-full bg-amber-300 text-[#120d02] flex items-center justify-center shrink-0">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {/* 許願共用池細項 */}
                {postSaveShelf.mode === 'wish_pack_shared' && (
                  <div className="p-3.5 rounded-xl bg-black/40 border border-amber-300/30 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-bold text-amber-200">指定許願共用池賞別：</span>
                    <div className="flex items-center gap-2">
                      {(['B', 'C', 'D'] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => onChangePostSaveShelf({ ...postSaveShelf, wishSharedTier: tier })}
                          className={cn(
                            'px-3.5 py-1.5 rounded-lg text-xs font-black border cursor-pointer',
                            (postSaveShelf.wishSharedTier || 'B') === tier
                              ? 'bg-amber-300 text-[#120d02] border-amber-200'
                              : 'bg-white/[0.04] text-slate-300 border-white/[0.1]'
                          )}
                        >
                          {tier} 賞
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 抽卡池細項 */}
                {postSaveShelf.mode === 'draw_pool' && (
                  <div className="p-3.5 rounded-xl bg-black/40 border border-amber-300/30 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-amber-200 block">選擇目標抽卡池</label>
                        <Select
                          value={postSaveShelf.targetPoolId || '__none__'}
                          onValueChange={(val) => {
                            const pool = availablePools.find((p) => p.id === val);
                            onChangePostSaveShelf({
                              ...postSaveShelf,
                              targetPoolId: val === '__none__' ? undefined : val,
                              targetPoolName: pool?.name,
                            });
                          }}
                        >
                          <SelectTrigger className="h-9 bg-white/[0.06] border-white/[0.15] text-white text-xs rounded-xl">
                            <SelectValue placeholder="請選擇要同步加入的抽卡池..." />
                          </SelectTrigger>
                          <SelectContent className="bg-[#0f172a] text-white border-white/[0.15]">
                            <SelectItem value="__none__" className="text-xs text-slate-400">
                              — 請選擇抽卡池 —
                            </SelectItem>
                            {availablePools
                              .filter((p) => !p.isHybridBlindSpMode)
                              .map((p) => (
                                <SelectItem key={p.id} value={p.id} className="text-xs">
                                  {p.isActive ? '🟢 ' : '📝 '}
                                  {p.name}（單抽 {p.price.toLocaleString()} · 剩 {p.remainingPacks}/{p.totalPacks}）
                                  {p.enablePickNumber ? ' [選號池]' : ''}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-amber-200 block">賞別配置方式</label>
                        <Select
                          value={postSaveShelf.drawPoolRarityMode || 'ai_recommended'}
                          onValueChange={(val: any) =>
                            onChangePostSaveShelf({ ...postSaveShelf, drawPoolRarityMode: val })
                          }
                        >
                          <SelectTrigger className="h-9 bg-white/[0.06] border-white/[0.15] text-white text-xs rounded-xl">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-[#0f172a] text-white border-white/[0.15]">
                            <SelectItem value="ai_recommended" className="text-xs">
                              ✨ 依 AI / 價值自動分級（A / B / C 賞）
                            </SelectItem>
                            <SelectItem value="legendary" className="text-xs">
                              全部設為 A 賞（legendary）
                            </SelectItem>
                            <SelectItem value="rare" className="text-xs">
                              全部設為 B 賞（rare）
                            </SelectItem>
                            <SelectItem value="common" className="text-xs">
                              全部設為 C 賞（common）
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {postSaveShelf.targetPoolId &&
                      availablePools.find((p) => p.id === postSaveShelf.targetPoolId)?.enablePickNumber && (
                        <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          提醒：此卡池為一番賞選號模式，卡片入池後請前往該卡池詳情頁重新「產生一番賞安全籤位」。
                        </p>
                      )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-black/30 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-400">
            所有 AI 變更均只修改掃描草稿，確認無誤後可進入 QC 品管視窗一鍵入庫。
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="h-9 px-4 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] text-xs font-bold"
            >
              回到掃描畫布
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={cards.length === 0}
              onClick={() => {
                onOpenChange(false);
                onProceedToQc();
              }}
              className="h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>前往 QC 品管並入庫</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
