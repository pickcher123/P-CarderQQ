'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useUser } from '@/firebase';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Mail, Send, Inbox, PenSquare, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

export interface SiteMessageItem {
  id: string;
  direction: 'admin_to_user' | 'user_to_admin';
  recipientId: string;
  recipientName?: string;
  senderId: string;
  senderName: string;
  subject: string;
  content: string;
  category: string;
  isRead: boolean;
  createdAtMs: number;
}

interface SiteAnnouncementsContextValue {
  unreadCount: number;
  openCenterModal: () => void;
}

const SiteAnnouncementsContext = createContext<SiteAnnouncementsContextValue>({
  unreadCount: 0,
  openCenterModal: () => {},
});

export function useSiteAnnouncements() {
  return useContext(SiteAnnouncementsContext);
}

// 保留匯出名稱相容 layout.tsx
export function SiteAnnouncementBanner() {
  return null;
}

export function SiteAnnouncementProvider({ children }: { children: React.ReactNode }) {
  const { user } = useUser();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'inbox' | 'compose'>('inbox');
  const [messages, setMessages] = useState<SiteMessageItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);

  const fetchMessages = useCallback(async () => {
    if (!user) {
      setMessages([]);
      return;
    }
    setIsLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/site-messages', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.messages)) {
        setMessages(data.messages);
      }
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  const inboxMessages = useMemo(
    () => messages.filter((m) => m.direction === 'admin_to_user'),
    [messages]
  );
  const sentMessages = useMemo(
    () => messages.filter((m) => m.direction === 'user_to_admin'),
    [messages]
  );

  const unreadCount = useMemo(
    () => inboxMessages.filter((m) => !m.isRead).length,
    [inboxMessages]
  );

  const handleOpenMessage = async (msg: SiteMessageItem) => {
    setExpandedId((prev) => (prev === msg.id ? null : msg.id));
    if (!msg.isRead && user) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, isRead: true } : m)));
      try {
        const token = await user.getIdToken();
        await fetch('/api/site-messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: 'mark_read', messageId: msg.id }),
        });
      } catch {
        // ignore
      }
    }
  };

  const handleSendToAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast({ variant: 'destructive', title: '請先登入會員', description: '登入後即可發送站內信給客服團隊。' });
      return;
    }
    if (!subject.trim() || !content.trim()) {
      toast({ variant: 'destructive', title: '請填寫完整內容', description: '請輸入信件主旨與訊息內容。' });
      return;
    }
    setIsSending(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/site-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'user_send', subject: subject.trim(), content: content.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || '發送失敗');
      }
      toast({ title: '站內信已送出！', description: '客服團隊收到後會盡快透過站內信回覆您。' });
      setSubject('');
      setContent('');
      await fetchMessages();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '發送失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsSending(false);
    }
  };

  const openCenterModal = useCallback(() => {
    setIsOpen(true);
    fetchMessages();
  }, [fetchMessages]);

  return (
    <SiteAnnouncementsContext.Provider value={{ unreadCount, openCenterModal }}>
      {children}

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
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

            {/* 分頁切換器 */}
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
            {!user ? (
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
                      onClick={() => handleOpenMessage(msg)}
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
                <form onSubmit={handleSendToAdmin} className="space-y-3">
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
    </SiteAnnouncementsContext.Provider>
  );
}
