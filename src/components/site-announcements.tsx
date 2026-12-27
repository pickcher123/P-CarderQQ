'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';

const SiteMessagesDialog = dynamic(
  () => import('./site-messages-dialog').then((m) => m.SiteMessagesDialog),
  { ssr: false }
);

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

export function SiteAnnouncementProvider({ children }: { children: React.ReactNode }) {
  const { user } = useUser();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<SiteMessageItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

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

  const handleOpenMessage = useCallback(async (msg: SiteMessageItem) => {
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
  }, [user]);

  const handleSendToAdmin = useCallback(async (subject: string, content: string): Promise<boolean> => {
    if (!user) {
      toast({ variant: 'destructive', title: '請先登入會員', description: '登入後即可發送站內信給客服團隊。' });
      return false;
    }
    if (!subject.trim() || !content.trim()) {
      toast({ variant: 'destructive', title: '請填寫完整內容', description: '請輸入信件主旨與訊息內容。' });
      return false;
    }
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
      await fetchMessages();
      return true;
    } catch (err: any) {
      toast({ variant: 'destructive', title: '發送失敗', description: err?.message || '請稍後再試' });
      return false;
    }
  }, [user, toast, fetchMessages]);

  const openCenterModal = useCallback(() => {
    setIsOpen(true);
    fetchMessages();
  }, [fetchMessages]);

  return (
    <SiteAnnouncementsContext.Provider value={{ unreadCount, openCenterModal }}>
      {children}
      {isOpen && (
        <SiteMessagesDialog
          open={isOpen}
          onOpenChange={setIsOpen}
          isLoggedIn={Boolean(user)}
          isLoading={isLoading}
          unreadCount={unreadCount}
          inboxMessages={inboxMessages}
          sentMessages={sentMessages}
          onOpenMessage={handleOpenMessage}
          onSendMessage={handleSendToAdmin}
        />
      )}
    </SiteAnnouncementsContext.Provider>
  );
}
