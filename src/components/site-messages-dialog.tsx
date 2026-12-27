'use client';

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { Mail, Send, Inbox, PenSquare, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import type { SiteMessageItem } from './site-announcements';

interface SiteMessagesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isLoggedIn: boolean;
  isLoading: boolean;
  unreadCount: number;
  inboxMessages: SiteMessageItem[];
  sentMessages: SiteMessageItem[];
  onOpenMessage: (msg: SiteMessageItem) => void;
  onSendMessage: (subject: string, content: string) => Promise<boolean>;
}

export function SiteMessagesDialog({
  open,
  onOpenChange,
  isLoggedIn,
  isLoading,
  unreadCount,
  inboxMessages,
  sentMessages,
  onOpenMessage,
  onSendMessage,
}: SiteMessagesDialogProps) {
  const [activeTab, setActiveTab] = useState<'inbox' | 'compose'>('inbox');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    try {
      const ok = await onSendMessage(subject, content);
      if (ok) {
        setSubject('');
        setContent('');
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[94vw] max-w-xl max-h-[86dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl bg-[#0a0f1c] border border-amber-300/30 border-t-2 border-t-amber-300/65 text-slate-100 shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
        <DialogHeader className="p-4 sm:p-5 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-amber-300/35 flex items-center justify-center">
              <Mail className="w-4 h-4 text-[#FDE68A]" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <span>站內信箱</span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[#FDE68A] text-[10px] font-black tabular-nums">
                    {unreadCount} 則未讀
                  </span>
                )}
              </DialogTitle>
              <DialogDescription className="text-[11px] text-slate-400">
                接收官方專屬通知，或直接寫信聯繫客服團隊
              </DialogDescription>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 mt-3 rounded-xl bg-black/40 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={cn(
                'h-9 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                activeTab === 'inbox'
                  ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                  : 'text-slate-400 hover:text-white'
              )}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>收件匣 ({inboxMessages.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('compose')}
              className={cn(
                'h-9 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                activeTab === 'compose'
                  ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                  : 'text-slate-400 hover:text-white'
              )}
            >
              <PenSquare className="w-3.5 h-3.5" />
              <span>寫信給客服</span>
            </button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 custom-scrollbar">
          {!isLoggedIn ? (
            <div className="py-12 text-center text-xs text-slate-400">
              請先登入會員即可查看個人站內信與聯繫客服。
            </div>
          ) : activeTab === 'inbox' ? (
            isLoading && inboxMessages.length === 0 ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#FDE68A]" />
                <span>載入站內信中...</span>
              </div>
            ) : inboxMessages.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Inbox className="w-9 h-9 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">目前還沒有收到站內信</p>
              </div>
            ) : (
              inboxMessages.map((msg) => {
                const isExpanded = expandedId === msg.id;
                return (
                  <div
                    key={msg.id}
                    onClick={() => {
                      setExpandedId((prev) => (prev === msg.id ? null : msg.id));
                      onOpenMessage(msg);
                    }}
                    className={cn(
                      'rounded-xl border p-3.5 transition-all cursor-pointer',
                      !msg.isRead
                        ? 'bg-amber-400/[0.08] border-amber-300/45'
                        : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.05]'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {!msg.isRead && <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />}
                        <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[#FDE68A] text-[10px] font-bold shrink-0">
                          {msg.category}
                        </span>
                        <span className="text-sm font-black text-white truncate">{msg.subject}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono tabular-nums shrink-0 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {format(new Date(msg.createdAtMs), 'MM/dd HH:mm')}
                      </span>
                    </div>
                    <p className={cn('mt-2 text-xs text-slate-300 leading-relaxed whitespace-pre-wrap', !isExpanded && 'line-clamp-2')}>
                      {msg.content}
                    </p>
                  </div>
                );
              })
            )
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">信件主旨</label>
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="例如：詢問出貨進度、儲值問題、卡池建議..."
                    className="h-10 rounded-xl bg-black/40 border-white/[0.12] text-white text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">訊息內容</label>
                  <Textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="請輸入您想反映的問題或建議，客服團隊會透過站內信回覆您..."
                    className="min-h-[120px] rounded-xl bg-black/40 border-white/[0.12] text-white text-xs leading-relaxed"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={isSending || !subject.trim() || !content.trim()}
                  className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs gap-1.5 cursor-pointer"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>送出站內信給客服</span>
                </Button>
              </form>

              {sentMessages.length > 0 && (
                <div className="pt-3 border-t border-white/[0.08] space-y-2">
                  <div className="text-[11px] font-bold text-slate-400">我寄出的站內信 ({sentMessages.length})</div>
                  {sentMessages.map((m) => (
                    <div key={m.id} className="rounded-xl bg-white/[0.02] border border-white/[0.07] p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-200 truncate">{m.subject}</span>
                        <span className="text-[10px] text-emerald-400 flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          {format(new Date(m.createdAtMs), 'MM/dd HH:mm')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 whitespace-pre-wrap line-clamp-2">{m.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
