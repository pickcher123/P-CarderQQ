'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Bot,
  Headphones,
  MessageSquare,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  Save,
  Plus,
  Trash2,
  Send,
  Truck,
  BookOpen,
  History,
  FlaskConical,
  Loader2,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import {
  DEFAULT_SUPPORT_CONFIG,
  SUPPORT_CATEGORY_META,
  SupportCategory,
  SupportFaqItem,
  SupportKnowledgeConfig,
} from '@/lib/ai-support-knowledge';
import type { SupportReplyResult } from '@/lib/ai-support-service';

interface SupportLogEntry {
  id: string;
  channel: string;
  intent: string;
  resolvedBy: string;
  needsHuman: boolean;
  humanResolved: boolean;
  userMessage: string;
  replyPreview: string;
  userId: string | null;
  userEmail: string | null;
  lineUserId: string | null;
  createdAtMs: number;
}

interface EnvStatus {
  lineChannelSecret: boolean;
  lineChannelAccessToken: boolean;
  lineOwnerId: boolean;
  rabiApiKey?: boolean;
  rabiDefaultModel?: string;
  geminiApiKey: boolean;
}

interface DashboardStats {
  totalCount: number;
  webCount: number;
  lineCount: number;
  pendingHumanCount: number;
  autoResolvedCount: number;
  autoResolveRate: number;
  intentBreakdown: Record<string, number>;
}

const WEEKDAYS = [
  { day: 1, label: '週一' },
  { day: 2, label: '週二' },
  { day: 3, label: '週三' },
  { day: 4, label: '週四' },
  { day: 5, label: '週五' },
  { day: 6, label: '週六' },
  { day: 0, label: '週日' },
];

const INTENT_LABELS: Record<string, string> = {
  shipping: '出貨日與運費',
  buyback: '買回機制',
  order_lookup: '查單引導',
  rules: '玩法規則',
  fairness: '公平與斷線',
  account: '點數與 VIP',
  pools: '即時卡池',
  human_handoff: '轉真人客服',
  general: '一般詢問',
};

const RESOLVED_BY_LABELS: Record<string, string> = {
  faq_direct: 'FAQ 秒答',
  order_lookup: '即時查單',
  pools_live: '即時卡池',
  rabi_ai: 'Rabi AI',
  gemini_ai: 'Gemini AI',
  rule_fallback: '規則匹配',
  human_handoff: '轉交真人',
};

const SANDBOX_PRESETS = [
  '請問這週什麼時候出貨？運費多少？',
  '卡片買回折數是幾折？可以換現金嗎？',
  '我想查詢我的出貨訂單進度',
  '許願卡包跟一番賞玩法差在哪？',
  '儲值刷卡失敗沒有入帳，請幫我轉真人客服',
];

function formatDateTime(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

export default function AdminAiSupportPage() {
  const { user } = useUser();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'overview' | 'knowledge' | 'logs' | 'sandbox'>('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [config, setConfig] = useState<SupportKnowledgeConfig>(DEFAULT_SUPPORT_CONFIG);
  const [nextShippingSummary, setNextShippingSummary] = useState('');
  const [envStatus, setEnvStatus] = useState<EnvStatus>({
    lineChannelSecret: false,
    lineChannelAccessToken: false,
    lineOwnerId: false,
    rabiApiKey: false,
    geminiApiKey: false,
  });
  const [stats, setStats] = useState<DashboardStats>({
    totalCount: 0,
    webCount: 0,
    lineCount: 0,
    pendingHumanCount: 0,
    autoResolvedCount: 0,
    autoResolveRate: 100,
    intentBreakdown: {},
  });
  const [logs, setLogs] = useState<SupportLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<'all' | 'pending_human' | 'web' | 'line'>('all');
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Sandbox state
  const [sandboxChannel, setSandboxChannel] = useState<'web' | 'line'>('web');
  const [sandboxSimulateMember, setSandboxSimulateMember] = useState(true);
  const [sandboxInput, setSandboxInput] = useState('');
  const [sandboxLoading, setSandboxLoading] = useState(false);
  const [sandboxResult, setSandboxResult] = useState<SupportReplyResult | null>(null);

  const webhookUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/api/line-webhook';
    return `${window.location.origin}/api/line-webhook`;
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/ai-support', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '載入 AI 客服中心資料失敗');
      }
      setConfig(data.config);
      setNextShippingSummary(data.nextShippingSummary || '');
      setEnvStatus(data.envStatus);
      setStats(data.stats);
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '載入失敗',
        description: err?.message || '請重新整理頁面再試',
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast, user]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSaveConfig = async () => {
    if (!user || isSaving) return;
    setIsSaving(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/ai-support', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'save_config', config }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '儲存設定失敗');
      }
      setConfig(data.config);
      if (data.nextShippingSummary) setNextShippingSummary(data.nextShippingSummary);
      toast({
        title: '設定已儲存並立即生效',
        description: '站內 AI 客服與 LINE@ 自動回覆已同步套用最新知識庫。',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '儲存失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!user || isSaving) return;
    if (!window.confirm('確定要還原為 P+Carder 預設標準知識庫與 FAQ？目前未備份的自訂項目將被覆蓋。')) {
      return;
    }
    setIsSaving(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/ai-support', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'reset_default' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || '還原失敗');
      setConfig(data.config);
      toast({ title: '已還原預設知識庫' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: '還原失敗', description: err?.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResolveLog = async (logId: string) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/ai-support', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'resolve_log', logId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || '更新失敗');
      setLogs((prev) =>
        prev.map((l) => (l.id === logId ? { ...l, humanResolved: true } : l))
      );
      setStats((prev) => ({
        ...prev,
        pendingHumanCount: Math.max(0, prev.pendingHumanCount - 1),
      }));
      toast({ title: '已標記為人工處理完成' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: '操作失敗', description: err?.message });
    }
  };

  const handleSandboxTest = async (customMessage?: string) => {
    const queryText = (customMessage ?? sandboxInput).trim();
    if (!user || !queryText || sandboxLoading) return;
    if (customMessage) setSandboxInput(customMessage);
    setSandboxLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/ai-support', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'test_reply',
          message: queryText,
          channel: sandboxChannel,
          simulateMember: sandboxSimulateMember,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || '測試失敗');
      setSandboxResult(data.result);
    } catch (err: any) {
      toast({ variant: 'destructive', title: '測試失敗', description: err?.message });
    } finally {
      setSandboxLoading(false);
    }
  };

  const toggleShippingDay = (day: number) => {
    setConfig((prev) => {
      const exists = prev.shippingDaysOfWeek.includes(day);
      const next = exists
        ? prev.shippingDaysOfWeek.filter((d) => d !== day)
        : [...prev.shippingDaysOfWeek, day].sort((a, b) => a - b);
      return {
        ...prev,
        shippingDaysOfWeek: next.length > 0 ? next : [day],
      };
    });
  };

  const updateFaqItem = (idx: number, patch: Partial<SupportFaqItem>) => {
    setConfig((prev) => {
      const next = [...prev.faqItems];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, faqItems: next };
    });
  };

  const addFaqItem = () => {
    setConfig((prev) => ({
      ...prev,
      faqItems: [
        {
          id: `faq-custom-${Date.now()}`,
          category: 'rules',
          title: '新 FAQ 條目',
          question: '請輸入常見問題標題',
          answer: '請輸入標準回覆內容...',
          keywords: ['關鍵字1', '關鍵字2'],
          actionLabel: '',
          actionHref: '',
          enabled: true,
          priority: 80,
        },
        ...prev.faqItems,
      ],
    }));
  };

  const removeFaqItem = (idx: number) => {
    setConfig((prev) => ({
      ...prev,
      faqItems: prev.faqItems.filter((_, i) => i !== idx),
    }));
  };

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (logFilter === 'pending_human') return l.needsHuman && !l.humanResolved;
      if (logFilter === 'web') return l.channel === 'web';
      if (logFilter === 'line') return l.channel === 'line';
      return true;
    });
  }, [logs, logFilter]);

  const handleCopyWebhook = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(webhookUrl).catch(() => {});
      setCopiedWebhook(true);
      toast({ title: '已複製 LINE Webhook URL', description: webhookUrl });
      setTimeout(() => setCopiedWebhook(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      {/* 部門標頭 */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight">
              AI 一線客服部門（LINE@ / 站內快捷 FAQ 機器人）
            </h1>
            <Badge
              variant="outline"
              className={cn(
                'font-bold',
                config.enabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              )}
            >
              {config.enabled ? '● 24H 運作中' : '● 已暫停'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            自動應答玩法規則、固定出貨日、買回機制與查單引導，異常或爭議工單自動轉交真人客服。
            {nextShippingSummary && (
              <span className="ml-2 font-semibold text-amber-700">📅 {nextShippingSummary}</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadDashboard()}
            disabled={isLoading}
          >
            <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', isLoading && 'animate-spin')} />
            重新整理
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetDefault}
            disabled={isSaving}
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            還原預設
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSaveConfig}
            disabled={isSaving}
            className="bg-slate-900 hover:bg-slate-800 text-white font-bold"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
            )}
            儲存並同步雙通路
          </Button>
        </div>
      </div>

      {/* KPI 數據卡 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>近期總諮詢量</span>
              <MessageSquare className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900 tabular-nums">
              {stats.totalCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              站內 {stats.webCount} 筆 ・ LINE@ {stats.lineCount} 筆
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>AI 一線自動解決率</span>
              <Sparkles className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-black text-emerald-700 tabular-nums">
              {stats.autoResolveRate}%
            </div>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              已自動處理 {stats.autoResolvedCount} 筆常見詢問
            </p>
          </CardContent>
        </Card>

        <Card className={cn('border-slate-200', stats.pendingHumanCount > 0 && 'border-rose-300 bg-rose-50/40')}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>待真人跟進工單</span>
              <Headphones className={cn('w-4 h-4', stats.pendingHumanCount > 0 ? 'text-rose-600' : 'text-slate-400')} />
            </div>
            <div
              className={cn(
                'mt-2 text-2xl font-black tabular-nums',
                stats.pendingHumanCount > 0 ? 'text-rose-700' : 'text-slate-900'
              )}
            >
              {stats.pendingHumanCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              同步寫入「站內信管理」收件匣
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>雙通道與 AI 引擎</span>
              <Bot className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge
                variant="outline"
                className={
                  envStatus.lineChannelSecret && envStatus.lineChannelAccessToken
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }
              >
                LINE@ {envStatus.lineChannelSecret && envStatus.lineChannelAccessToken ? '就緒' : '待設金鑰'}
              </Badge>
              <Badge
                variant="outline"
                className={
                  envStatus.rabiApiKey
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }
              >
                Rabi AI {envStatus.rabiApiKey ? '啟用' : '未設定'}
              </Badge>
              <Badge
                variant="outline"
                className={
                  envStatus.geminiApiKey
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }
              >
                Gemini {envStatus.geminiApiKey ? '啟用' : '備援待設'}
              </Badge>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {envStatus.rabiApiKey
                ? `Rabi (${envStatus.rabiDefaultModel || 'UNAI-DeepSeek-V4.1-Flash'}) 已就緒，無金鑰仍支援規則秒答`
                : '無 AI 金鑰仍支援 100% 規則秒答'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 分頁切換器 */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5">
        {[
          { id: 'overview', label: '營運總覽與 LINE@ 串接', icon: Bot },
          { id: 'knowledge', label: `知識庫與 FAQ (${config.faqItems.length})`, icon: BookOpen },
          {
            id: 'logs',
            label: `對話紀錄與轉人工${stats.pendingHumanCount > 0 ? ` (${stats.pendingHumanCount})` : ''}`,
            icon: History,
          },
          { id: 'sandbox', label: '即時回覆測試沙盒', icon: FlaskConical },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                isActive
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )}
            >
              <Icon className={cn('w-3.5 h-3.5', isActive ? 'text-amber-400' : 'text-slate-400')} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 總覽與 LINE@ 串接 */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-black">LINE@ Webhook 與環境就緒檢查</CardTitle>
              <CardDescription>
                將以下 Webhook URL 貼至 LINE Developers Console（Messaging API），即可啟用 24H 自動回覆與快捷選單。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">LINE Messaging API Webhook URL</Label>
                <div className="flex items-center gap-2">
                  <Input readOnly value={webhookUrl} className="font-mono text-xs bg-slate-50" />
                  <Button type="button" variant="outline" size="sm" onClick={handleCopyWebhook}>
                    {copiedWebhook ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
                <p className="text-[11px] text-slate-500">
                  同時相容舊路徑 <code className="bg-slate-100 px-1 rounded">/api/bot/webhook</code>，兩個端點共用同一套 AI 客服引擎。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { label: 'LINE_CHANNEL_SECRET', ok: envStatus.lineChannelSecret, required: true },
                  { label: 'LINE_CHANNEL_ACCESS_TOKEN', ok: envStatus.lineChannelAccessToken, required: true },
                  { label: 'RABI_API_KEY (UnieAI 語意引擎)', ok: Boolean(envStatus.rabiApiKey), required: false },
                  { label: 'GEMINI_API_KEY (Gemini 備援引擎)', ok: envStatus.geminiApiKey, required: false },
                  { label: 'LINE_OWNER_ID (轉人工推播)', ok: envStatus.lineOwnerId, required: false },
                ].map((env) => (
                  <div
                    key={env.label}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono font-bold text-slate-800 truncate">{env.label}</p>
                      <p className="text-[10px] text-slate-500">{env.required ? 'LINE@ 必填' : '選配增強'}</p>
                    </div>
                    {env.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-slate-900 text-slate-100 p-3.5 text-xs space-y-1.5">
                <p className="font-bold text-amber-300">LINE Official Account 啟用步驟：</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-300 text-[11.5px]">
                  <li>於 LINE Developers 開啟 Messaging API Channel，貼上上方 Webhook URL 並啟用 Use webhook。</li>
                  <li>於 LINE Official Account Manager → 回應設定，關閉「自動回應訊息」、開啟「Webhook」。</li>
                  <li>確認環境變數已配置金鑰，即可於右側「測試沙盒」或 LINE 對話測試「出貨日／買回／查單」。</li>
                </ol>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-black">常見諮詢意圖分佈</CardTitle>
              <CardDescription>追蹤玩家最常詢問的四大主題（規則、出貨日、買回、查單）佔比。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.keys(stats.intentBreakdown).length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  尚無對話紀錄，待玩家透過站內 AI 客服或 LINE@ 提問後將即時統計。
                </div>
              ) : (
                Object.entries(stats.intentBreakdown)
                  .sort((a, b) => b[1] - a[1])
                  .map(([intent, count]) => {
                    const pct = stats.totalCount > 0 ? Math.round((count / stats.totalCount) * 100) : 0;
                    return (
                      <div key={intent} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700">{INTENT_LABELS[intent] || intent}</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {count} 次 ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-slate-900"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: 知識庫與核心政策 */}
      {activeTab === 'knowledge' && (
        <div className="space-y-6">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-black">部門開關與核心營運事實</CardTitle>
              <CardDescription>
                以下設定會同時作為「站內快捷 FAQ」「LINE@ 自動回覆」與「Gemini AI 系統事實依據」，修改後點擊右上角儲存即同步生效。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5">
                  <div>
                    <Label className="text-xs font-bold text-slate-900">站內 AI 客服開關</Label>
                    <p className="text-[11px] text-slate-500">啟用全站右下角 AI 客服視窗</p>
                  </div>
                  <Switch
                    checked={config.enabled}
                    onCheckedChange={(v) => setConfig((p) => ({ ...p, enabled: v }))}
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5">
                  <div>
                    <Label className="text-xs font-bold text-slate-900">LINE@ 自動回覆</Label>
                    <p className="text-[11px] text-slate-500">啟用 LINE Webhook 24H 回覆</p>
                  </div>
                  <Switch
                    checked={config.lineAutoReplyEnabled}
                    onCheckedChange={(v) => setConfig((p) => ({ ...p, lineAutoReplyEnabled: v }))}
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5">
                  <div>
                    <Label className="text-xs font-bold text-slate-900">Gemini AI 語意回覆</Label>
                    <p className="text-[11px] text-slate-500">超出固定 FAQ 時交由 AI 理解回答</p>
                  </div>
                  <Switch
                    checked={config.useGeminiFallback}
                    onCheckedChange={(v) => setConfig((p) => ({ ...p, useGeminiFallback: v }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">部門顯示名稱</Label>
                  <Input
                    value={config.departmentName}
                    onChange={(e) => setConfig((p) => ({ ...p, departmentName: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">真人客服服務時段</Label>
                  <Input
                    value={config.serviceHours}
                    onChange={(e) => setConfig((p) => ({ ...p, serviceHours: e.target.value }))}
                  />
                </div>
              </div>

              {/* 固定出貨日排程 */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs font-bold flex items-center gap-1.5 text-slate-900">
                    <Truck className="w-4 h-4 text-amber-600" />
                    固定出貨日（系統自動推算下一次出貨日期）
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((w) => {
                      const active = config.shippingDaysOfWeek.includes(w.day);
                      return (
                        <button
                          key={w.day}
                          type="button"
                          onClick={() => toggleShippingDay(w.day)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                            active
                              ? 'bg-slate-900 text-amber-300 border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          )}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Input
                  value={config.shippingSchedule}
                  onChange={(e) => setConfig((p) => ({ ...p, shippingSchedule: e.target.value }))}
                  placeholder="固定出貨日說明文字"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">運費與免運政策</Label>
                  <Textarea
                    rows={2}
                    value={config.shippingFeeText}
                    onChange={(e) => setConfig((p) => ({ ...p, shippingFeeText: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">保管期限說明</Label>
                  <Textarea
                    rows={2}
                    value={config.custodyLimitText}
                    onChange={(e) => setConfig((p) => ({ ...p, custodyLimitText: e.target.value }))}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">買回機制核心規則</Label>
                <Textarea
                  rows={2}
                  value={config.buybackPolicyText}
                  onChange={(e) => setConfig((p) => ({ ...p, buybackPolicyText: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">開場歡迎詞（站內與 LINE@ 加好友）</Label>
                  <Textarea
                    rows={3}
                    value={config.welcomeMessage}
                    onChange={(e) => setConfig((p) => ({ ...p, welcomeMessage: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">轉真人客服引導詞</Label>
                  <Textarea
                    rows={3}
                    value={config.humanHandoffMessage}
                    onChange={(e) => setConfig((p) => ({ ...p, humanHandoffMessage: e.target.value }))}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* FAQ 清單管理 */}
          <Card className="border-slate-200">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle className="text-base font-black">結構化 FAQ 知識庫</CardTitle>
                <CardDescription>
                  管理規則、出貨日、買回機制、查單引導與常見問答。可自訂觸發關鍵字與行動跳轉連結。
                </CardDescription>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={addFaqItem}>
                <Plus className="w-4 h-4 mr-1" />
                新增 FAQ
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {config.faqItems.map((faq, idx) => (
                <div
                  key={faq.id}
                  className={cn(
                    'rounded-xl border p-4 space-y-3 transition-colors',
                    faq.enabled ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-70'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={faq.category}
                        onChange={(e) =>
                          updateFaqItem(idx, { category: e.target.value as SupportCategory })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700"
                      >
                        {Object.entries(SUPPORT_CATEGORY_META).map(([key, meta]) => (
                          <option key={key} value={key}>
                            {meta.emoji} {meta.label}
                          </option>
                        ))}
                      </select>
                      <Input
                        value={faq.title}
                        onChange={(e) => updateFaqItem(idx, { title: e.target.value })}
                        className="h-8 text-xs font-bold w-56"
                        placeholder="條目標題"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={faq.enabled}
                        onCheckedChange={(v) => updateFaqItem(idx, { enabled: v })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                        onClick={() => removeFaqItem(idx)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-slate-500">常見問題（Q）</Label>
                      <Input
                        value={faq.question}
                        onChange={(e) => updateFaqItem(idx, { question: e.target.value })}
                        className="text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-slate-500">觸發關鍵字（以逗號分隔）</Label>
                      <Input
                        value={faq.keywords.join(', ')}
                        onChange={(e) =>
                          updateFaqItem(idx, {
                            keywords: e.target.value
                              .split(/[,，]/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500">標準回答（A）</Label>
                    <Textarea
                      rows={3}
                      value={faq.answer}
                      onChange={(e) => updateFaqItem(idx, { answer: e.target.value })}
                      className="text-xs leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <Input
                      value={faq.actionLabel || ''}
                      onChange={(e) => updateFaqItem(idx, { actionLabel: e.target.value })}
                      placeholder="附帶按鈕文案（例：前往查看出貨紀錄）"
                      className="h-8 text-xs"
                    />
                    <Input
                      value={faq.actionHref || ''}
                      onChange={(e) => updateFaqItem(idx, { actionHref: e.target.value })}
                      placeholder="跳轉路徑（例：/profile?tab=shipping）"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: 對話紀錄與轉人工佇列 */}
      {activeTab === 'logs' && (
        <Card className="border-slate-200">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-black">AI 一線客服對話紀錄</CardTitle>
              <CardDescription>即時檢視站內與 LINE@ 問答品質，追蹤需要人工介入的工單。</CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: '全部' },
                { id: 'pending_human', label: '待人工跟進' },
                { id: 'web', label: '站內客服' },
                { id: 'line', label: 'LINE@' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLogFilter(f.id as any)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer',
                    logFilter === f.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">目前沒有符合篩選條件的對話紀錄。</div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className={cn(
                    'rounded-xl border p-3.5 space-y-2 text-xs',
                    log.needsHuman && !log.humanResolved
                      ? 'border-rose-300 bg-rose-50/40'
                      : 'border-slate-200 bg-white'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={
                          log.channel === 'line'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }
                      >
                        {log.channel === 'line' ? 'LINE@' : '站內客服'}
                      </Badge>
                      <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
                        {INTENT_LABELS[log.intent] || log.intent}
                      </Badge>
                      <Badge variant="outline" className="text-slate-600">
                        {RESOLVED_BY_LABELS[log.resolvedBy] || log.resolvedBy}
                      </Badge>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(log.createdAtMs)}
                      </span>
                      {log.userEmail && (
                        <span className="text-[11px] text-slate-500 font-mono">{log.userEmail}</span>
                      )}
                    </div>

                    {log.needsHuman && !log.humanResolved && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        onClick={() => void handleResolveLog(log.id)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                        標記已處理
                      </Button>
                    )}
                    {log.needsHuman && log.humanResolved && (
                      <span className="text-[11px] font-bold text-emerald-600">✓ 人工已處理</span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-slate-900">玩家：{log.userMessage}</p>
                    <p className="text-slate-600 whitespace-pre-wrap line-clamp-3">
                      回覆：{log.replyPreview}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: 即時測試沙盒 */}
      {activeTab === 'sandbox' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-black">AI 一線客服回覆測試沙盒</CardTitle>
              <CardDescription>
                測試不會寫入正式統計紀錄（Dry Run），可即時驗證出貨日計算、買回規則、查單引導與 Gemini AI 回應。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSandboxChannel('web')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer',
                      sandboxChannel === 'web'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200'
                    )}
                  >
                    模擬站內視窗
                  </button>
                  <button
                    type="button"
                    onClick={() => setSandboxChannel('line')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer',
                      sandboxChannel === 'line'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    )}
                  >
                    模擬 LINE@ 用戶
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sandboxSimulateMember}
                    onChange={(e) => setSandboxSimulateMember(e.target.checked)}
                  />
                  模擬已登入會員（測試即時查單）
                </label>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-600">一鍵測試常見情境</Label>
                <div className="flex flex-wrap gap-1.5">
                  {SANDBOX_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={sandboxLoading}
                      onClick={() => void handleSandboxTest(preset)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSandboxTest();
                }}
                className="flex items-center gap-2"
              >
                <Input
                  value={sandboxInput}
                  onChange={(e) => setSandboxInput(e.target.value)}
                  placeholder="輸入任何顧客提問..."
                  className="text-xs"
                />
                <Button
                  type="submit"
                  disabled={sandboxLoading || !sandboxInput.trim()}
                  className="bg-slate-900 hover:bg-slate-800 text-white shrink-0"
                >
                  {sandboxLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-black">即時預覽結果</CardTitle>
              <CardDescription>顯示意圖判定、回覆來源引擎與玩家端實際看到的內容。</CardDescription>
            </CardHeader>
            <CardContent>
              {!sandboxResult ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  點擊左側任一情境或輸入問題即可預覽 AI 回覆結果。
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="bg-slate-900 text-amber-300">
                      意圖：{INTENT_LABELS[sandboxResult.intent] || sandboxResult.intent}
                    </Badge>
                    <Badge variant="outline">
                      引擎：{RESOLVED_BY_LABELS[sandboxResult.resolvedBy] || sandboxResult.resolvedBy}
                    </Badge>
                    {sandboxResult.needsHuman && (
                      <Badge className="bg-rose-600 text-white">觸發轉真人提醒</Badge>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#0a0f1c] text-slate-100 border border-amber-300/35 p-4 text-xs leading-relaxed whitespace-pre-wrap">
                    {sandboxResult.reply}
                  </div>

                  {sandboxResult.actions && sandboxResult.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {sandboxResult.actions.map((act, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700"
                        >
                          {act.label}
                          <ExternalLink className="w-3 h-3 text-slate-400" />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
