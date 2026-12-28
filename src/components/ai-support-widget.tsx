'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import {
  Sparkles,
  X,
  Send,
  Package,
  Coins,
  Search,
  BookOpen,
  ShieldCheck,
  Headphones,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  Truck,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import type {
  ShippingOrderSummary,
  SupportActionLink,
  SupportQuickReply,
} from '@/lib/ai-support-service';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  intent?: string;
  resolvedBy?: string;
  needsHuman?: boolean;
  actions?: SupportActionLink[];
  orders?: ShippingOrderSummary[];
}

interface AiSupportWidgetProps {
  open: boolean;
  onClose: () => void;
  supportLineUrl: string;
}

const QUICK_TOPIC_CHIPS = [
  { id: 'shipping', label: '出貨日與運費', message: '請問固定出貨日與運費怎麼算？', icon: Truck },
  { id: 'buyback', label: '買回機制', message: '卡片買回折數與回饋怎麼計算？', icon: Coins },
  { id: 'order_lookup', label: '查單引導', message: '我要查詢我的出貨訂單進度', icon: Search },
  { id: 'rules', label: '玩法規則', message: '請介紹 P+Carder 玩法與許願卡包規則', icon: BookOpen },
  { id: 'fairness', label: '公平與斷線', message: '抽卡斷線怎麼辦？怎麼驗證公平性？', icon: ShieldCheck },
] as const;

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function AiSupportWidget({ open, onClose, supportLineUrl }: AiSupportWidgetProps) {
  const { user } = useUser();
  const { toast } = useToast();

  const [departmentName, setDepartmentName] = useState('P+Carder AI 一線客服');
  const [serviceHours, setServiceHours] = useState('每日 11:00–18:00');
  const [nextShippingSummary, setNextShippingSummary] = useState('每週一、週四固定出貨');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copiedTracking, setCopiedTracking] = useState<string | null>(null);
  const [showEscalateForm, setShowEscalateForm] = useState(false);
  const [escalateIssue, setEscalateIssue] = useState('');
  const [escalateOrderRef, setEscalateOrderRef] = useState('');
  const [escalateContact, setEscalateContact] = useState('');
  const [isEscalating, setIsEscalating] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedMetaRef = useRef(false);

  // 初始化載入客服設定與歡迎詞
  useEffect(() => {
    if (!open || hasLoadedMetaRef.current) return;
    hasLoadedMetaRef.current = true;

    fetch('/api/support/chat', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success) {
          if (data.departmentName) setDepartmentName(data.departmentName);
          if (data.serviceHours) setServiceHours(data.serviceHours);
          if (data.nextShippingSummary) setNextShippingSummary(data.nextShippingSummary);
          setMessages((prev) =>
            prev.length > 0
              ? prev
              : [
                  {
                    id: 'welcome-init',
                    role: 'assistant',
                    content:
                      data.welcomeMessage ||
                      '您好！歡迎來到 P+Carder AI 一線客服 ✨\n我可以 24H 即時為您解答玩法規則、出貨日、買回機制與查單引導。',
                    timestamp: nowTimeLabel(),
                    actions: [
                      { label: '前往我的出貨紀錄', href: '/profile?tab=shipping' },
                      { label: '查看新手玩法指南', href: '/guide' },
                    ],
                  },
                ]
          );
        }
      })
      .catch(() => {
        setMessages((prev) =>
          prev.length > 0
            ? prev
            : [
                {
                  id: 'welcome-fallback',
                  role: 'assistant',
                  content:
                    '您好！歡迎來到 P+Carder AI 一線客服 ✨\n請點選下方快捷主題，或直接輸入「出貨日、買回、查單、玩法規則」！',
                  timestamp: nowTimeLabel(),
                },
              ]
        );
      });
  }, [open]);

  // 自動捲動至最新訊息
  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending, showEscalateForm, open]);

  // 按 ESC 關閉視窗
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isSending) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: nowTimeLabel(),
      };

      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setIsSending(true);
      setShowEscalateForm(false);

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (user) {
          const token = await user.getIdToken().catch(() => '');
          if (token) headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch('/api/support/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'chat',
            message: text,
            history: historyPayload,
          }),
        });

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || 'AI 客服暫時忙碌中，請稍後再試');
        }

        if (data.nextShippingSummary) {
          setNextShippingSummary(data.nextShippingSummary);
        }

        const botMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: String(data.reply || ''),
          timestamp: nowTimeLabel(),
          intent: data.intent,
          resolvedBy: data.resolvedBy,
          needsHuman: Boolean(data.needsHuman),
          actions: Array.isArray(data.actions) ? data.actions : undefined,
          orders: Array.isArray(data.orders) ? data.orders : undefined,
        };

        setMessages((prev) => [...prev, botMsg]);
        if (data.needsHuman) {
          setEscalateIssue(text);
        }
      } catch (err: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `${err?.message || '網路連線異常'}。您也可以直接點擊下方前往官方 LINE@ 聯繫專員！`,
            timestamp: nowTimeLabel(),
            needsHuman: true,
            actions: [{ label: '開啟官方 LINE@ 客服', href: supportLineUrl, external: true }],
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [isSending, messages, supportLineUrl, user]
  );

  const handleCopyTracking = (tracking: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(tracking).catch(() => {});
      setCopiedTracking(tracking);
      toast({ title: '已複製物流單號', description: tracking });
      setTimeout(() => setCopiedTracking(null), 1800);
    }
  };

  const handleEscalateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escalateIssue.trim() || isEscalating) return;
    setIsEscalating(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) {
        const token = await user.getIdToken().catch(() => '');
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'escalate',
          message: escalateIssue.trim(),
          orderRef: escalateOrderRef.trim(),
          contact: escalateContact.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '轉交失敗，請改由官方 LINE@ 聯繫');
      }

      toast({
        title: '已轉交真人客服團隊',
        description: '客服人員將於服務時段優先透過站內信回覆您。',
      });

      setShowEscalateForm(false);
      setEscalateIssue('');
      setEscalateOrderRef('');
      setEscalateContact('');
      setMessages((prev) => [
        ...prev,
        {
          id: `esc-${Date.now()}`,
          role: 'assistant',
          content: `✅ ${data.message}`,
          timestamp: nowTimeLabel(),
          actions: [{ label: '前往官方 LINE@ 即時聯繫', href: supportLineUrl, external: true }],
        },
      ]);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '送出失敗',
        description: err?.message || '請稍後再試或直接前往官方 LINE@',
      });
    } finally {
      setIsEscalating(false);
    }
  };

  const handleResetChat = () => {
    setShowEscalateForm(false);
    setMessages((prev) => (prev.length > 0 ? [prev[0]] : []));
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="P+Carder AI 一線客服"
      className={cn(
        'fixed z-50 flex flex-col overflow-hidden rounded-2xl',
        'bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/35 shadow-[0_24px_64px_rgba(0,0,0,0.85)]',
        'right-3 left-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] h-[min(74dvh,580px)]',
        'sm:left-auto sm:right-5 md:right-7 md:bottom-20 sm:w-[400px] sm:h-[min(78dvh,620px)]',
        'animate-in fade-in-0 slide-in-from-bottom-3 duration-200'
      )}
    >
      {/* 頂部香檳金微光邊條 */}
      <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-300/70 to-transparent shrink-0" />

      {/* Header */}
      <div className="relative px-4 py-3 border-b border-white/[0.08] bg-black/40 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
          <div className="w-8 h-8 rounded-xl bg-white/[0.04] border border-amber-300/35 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#FDE68A]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-black text-white truncate">{departmentName}</h2>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[9.5px] font-bold text-emerald-400 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                24H
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 truncate tabular-nums">
              {nextShippingSummary}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleResetChat}
            title="重置對話"
            className="w-7 h-7 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉 AI 客服視窗"
            className="w-7 h-7 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 快捷主題列 */}
      <div className="px-3 py-2 border-b border-white/[0.08] bg-white/[0.02] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {QUICK_TOPIC_CHIPS.map((chip) => {
          const Icon = chip.icon;
          return (
            <button
              key={chip.id}
              type="button"
              disabled={isSending}
              onClick={() => sendMessage(chip.message)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-amber-400/[0.12] border border-white/[0.08] hover:border-amber-300/45 text-[11px] font-bold text-slate-200 hover:text-[#FDE68A] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Icon className="w-3 h-3 text-amber-300 shrink-0" />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      {/* 對話訊息捲動區 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-3 overscroll-contain">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={cn('flex flex-col gap-1.5', isUser ? 'items-end' : 'items-start')}
            >
              <div
                className={cn(
                  'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed whitespace-pre-wrap break-words',
                  isUser
                    ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-semibold rounded-br-md shadow-[0_6px_18px_rgba(251,191,36,0.18)]'
                    : 'bg-white/[0.04] border border-white/[0.09] text-slate-100 rounded-bl-md'
                )}
              >
                {msg.content}
              </div>

              {/* 已登入會員即時查單卡片 */}
              {!isUser && Array.isArray(msg.orders) && msg.orders.length > 0 && (
                <div className="w-full max-w-[94%] space-y-1.5">
                  {msg.orders.slice(0, 3).map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl bg-black/40 border border-amber-300/25 p-2.5 text-[11.5px] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#FDE68A] tabular-nums flex items-center gap-1">
                          <Package className="w-3.5 h-3.5 text-amber-300" />
                          #{order.shortId}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                            order.status === 'shipped'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-400/35'
                              : order.status === 'cancelled'
                                ? 'bg-rose-500/15 text-rose-400 border-rose-400/35'
                                : 'bg-amber-400/15 text-[#FDE68A] border-amber-300/35'
                          )}
                        >
                          {order.statusLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                        <span>
                          {order.shippingMethod} · {order.cardCount} 張卡片
                        </span>
                        <span>{order.createdAtText}</span>
                      </div>
                      {order.trackingNumber && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                          <span className="font-mono text-[11px] text-slate-200 tabular-nums truncate">
                            單號：{order.trackingNumber}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyTracking(order.trackingNumber!)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-bold text-slate-200 cursor-pointer"
                            >
                              {copiedTracking === order.trackingNumber ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3 text-amber-300" />
                              )}
                              複製
                            </button>
                            {order.trackingUrl && (
                              <a
                                href={order.trackingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-[10px] font-bold text-[#FDE68A]"
                              >
                                查貨態
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* 行動引導按鈕 */}
              {!isUser && (msg.actions?.length || msg.needsHuman) && (
                <div className="flex flex-wrap items-center gap-1.5 max-w-[94%]">
                  {msg.actions?.map((act, idx) =>
                    act.external ? (
                      <a
                        key={`${msg.id}-act-${idx}`}
                        href={act.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-amber-400/[0.12] border border-amber-300/30 text-[11px] font-bold text-[#FDE68A] transition-colors"
                      >
                        <span>{act.label}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <Link
                        key={`${msg.id}-act-${idx}`}
                        href={act.href}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-amber-400/[0.12] border border-amber-300/30 text-[11px] font-bold text-[#FDE68A] transition-colors"
                      >
                        <span>{act.label}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    )
                  )}

                  {msg.needsHuman && (
                    <button
                      type="button"
                      onClick={() => setShowEscalateForm(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[11px] font-black cursor-pointer"
                    >
                      <Headphones className="w-3 h-3" />
                      <span>填寫工單轉交真人客服</span>
                    </button>
                  )}
                </div>
              )}

              <span className="text-[9.5px] text-slate-500 px-1 tabular-nums">{msg.timestamp}</span>
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-start">
            <div className="rounded-2xl rounded-bl-md bg-white/[0.04] border border-white/[0.09] px-3.5 py-2.5 text-xs text-slate-300 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 text-[#FDE68A] animate-spin" />
              <span>AI 客服查詢中...</span>
            </div>
          </div>
        )}

        {/* 轉真人客服工單表單 */}
        {showEscalateForm && (
          <form
            onSubmit={handleEscalateSubmit}
            className="rounded-xl bg-black/50 border border-amber-300/40 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-[#FDE68A] flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5" />
                轉交真人客服工單
              </span>
              <button
                type="button"
                onClick={() => setShowEscalateForm(false)}
                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
              >
                取消
              </button>
            </div>
            <textarea
              required
              rows={3}
              value={escalateIssue}
              onChange={(e) => setEscalateIssue(e.target.value)}
              placeholder="請簡述您遇到的狀況（例如儲值異常、訂單疑問、卡況問題）..."
              className="w-full rounded-xl bg-white/[0.04] border border-white/[0.1] px-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-300/60 resize-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={escalateOrderRef}
                onChange={(e) => setEscalateOrderRef(e.target.value)}
                placeholder="運單／交易單號（選填）"
                className="rounded-xl bg-white/[0.04] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-300/60"
              />
              <input
                type="text"
                value={escalateContact}
                onChange={(e) => setEscalateContact(e.target.value)}
                placeholder={user ? '已自動帶入會員帳號' : 'Email 或 LINE 名稱'}
                className="rounded-xl bg-white/[0.04] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-300/60"
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-slate-400">{serviceHours}</span>
              <button
                type="submit"
                disabled={isEscalating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {isEscalating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3 h-3" />}
                <span>送出給真人</span>
              </button>
            </div>
          </form>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Footer 輸入列 */}
      <div className="p-3 border-t border-white/[0.08] bg-black/45 space-y-2 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={500}
            placeholder="輸入問題（如：這週哪天出貨？買回幾折？查單）"
            className="flex-1 min-w-0 rounded-xl bg-white/[0.05] border border-white/[0.1] focus:border-amber-300/60 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="送出訊息"
            className="w-9 h-9 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 transition-opacity"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
        <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
          <span>
            {user ? '已登入・支援即時個人查單' : '訪客模式・登入後可即時查個人訂單'}
          </span>
          <button
            type="button"
            onClick={() => setShowEscalateForm((prev) => !prev)}
            className="text-amber-300/90 hover:text-[#FDE68A] font-bold cursor-pointer"
          >
            轉真人客服
          </button>
        </div>
      </div>
    </div>
  );
}
