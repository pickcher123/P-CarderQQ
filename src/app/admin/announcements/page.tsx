'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useUser, useFirestore, useRequest, useMemoFirebase } from '@/firebase';
import { collection, query, limit } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Mail,
  Send,
  Inbox,
  Users,
  UserCheck,
  Search,
  Trash2,
  Reply,
  Loader2,
  Clock,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { format } from 'date-fns';

interface AdminSiteMessage {
  id: string;
  direction: 'admin_to_user' | 'user_to_admin';
  recipientId: string;
  recipientName: string;
  senderId: string;
  senderName: string;
  senderEmail?: string;
  subject: string;
  content: string;
  category: string;
  isRead: boolean;
  createdAtMs: number;
}

interface SimpleUser {
  id: string;
  username?: string;
  email?: string;
  realName?: string;
}

const QUICK_TEMPLATES = [
  {
    label: '💬 客服回覆',
    category: '客服回覆',
    subject: '【P+Carder 客服回覆】關於您的詢問',
    content: '親愛的會員您好：\n\n感謝您的來信！針對您詢問的問題，我們已為您處理完成。\n若還有任何需要協助的地方，歡迎隨時透過站內信與我們聯繫！',
  },
  {
    label: '📦 出貨通知',
    category: '系統通知',
    subject: '【P+Carder 出貨通知】您的藏品已安排出貨',
    content: '親愛的會員您好：\n\n您申請的實體卡片已安排於本週固定出貨日（週一／週四）寄出，請留意超商簡訊或物流通知！',
  },
  {
    label: '🎉 活動好康',
    category: '活動好康',
    subject: '【P+Carder 專屬通知】開幕限定活動進行中！',
    content: '親愛的會員您好：\n\n最新限定卡池已正式開放，歡迎登入查看並使用您的免費抽卡券與紅利回饋！',
  },
];

export default function AdminSiteMessagesPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'compose' | 'inbox' | 'sent'>('compose');
  const [messages, setMessages] = useState<AdminSiteMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const hasAutoSelectedTabRef = useRef(false);

  // Compose state
  const [targetType, setTargetType] = useState<'selected' | 'all'>('selected');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [category, setCategory] = useState('客服回覆');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);

  const usersQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'users'), limit(1000)) : null),
    [firestore]
  );
  const { data: allUsers } = useRequest<SimpleUser[]>(usersQuery);

  const fetchMessages = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/site-messages?scope=admin', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.messages)) {
        setMessages(data.messages);
        // 初次載入時若有玩家未讀來信，自動切換至收件匣，避免漏回客服訊息
        if (!hasAutoSelectedTabRef.current) {
          hasAutoSelectedTabRef.current = true;
          const hasUnread = data.messages.some(
            (m: AdminSiteMessage) => m.direction === 'user_to_admin' && !m.isRead
          );
          if (hasUnread) {
            setActiveTab('inbox');
          }
        }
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

  const filteredUsers = useMemo(() => {
    const list = allUsers || [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return list.slice(0, 40);
    return list
      .filter(
        (u) =>
          (u.username || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.realName || '').toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [allUsers, userSearch]);

  const memberInbox = useMemo(
    () => messages.filter((m) => m.direction === 'user_to_admin'),
    [messages]
  );
  const sentList = useMemo(
    () => messages.filter((m) => m.direction === 'admin_to_user'),
    [messages]
  );
  const unreadInboxCount = useMemo(
    () => memberInbox.filter((m) => !m.isRead).length,
    [memberInbox]
  );

  const toggleUser = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!subject.trim() || !content.trim()) {
      toast({ variant: 'destructive', title: '請填寫主旨與內容' });
      return;
    }
    if (targetType === 'selected' && selectedUserIds.length === 0) {
      toast({ variant: 'destructive', title: '請至少選擇一位收件會員' });
      return;
    }

    setIsSending(true);
    try {
      const token = await user.getIdToken();
      const recipients = selectedUserIds.map((uid) => {
        const u = (allUsers || []).find((x) => x.id === uid);
        return { uid, name: u?.username || u?.realName || u?.email || uid };
      });

      const res = await fetch('/api/site-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'admin_send',
          targetType,
          recipients,
          category,
          subject: subject.trim(),
          content: content.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || '發送失敗');
      }
      toast({ title: '站內信已發送！', description: data.message });
      setSubject('');
      setContent('');
      setSelectedUserIds([]);
      await fetchMessages();
    } catch (err: any) {
      toast({ variant: 'destructive', title: '發送失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsSending(false);
    }
  };

  const handleQuickReply = async (msg: AdminSiteMessage) => {
    setTargetType('selected');
    setSelectedUserIds([msg.senderId]);
    setCategory('客服回覆');
    setSubject(`Re: ${msg.subject}`);
    setContent(`親愛的 ${msg.senderName} 您好：\n\n感謝您的來信！針對您提到的「${msg.subject}」，回覆如下：\n\n`);
    setActiveTab('compose');

    if (!msg.isRead && user) {
      try {
        const token = await user.getIdToken();
        await fetch('/api/site-messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: 'mark_read', messageId: msg.id }),
        });
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, isRead: true } : m)));
      } catch {
        // ignore
      }
    }
  };

  const handleDelete = async (id: string) => {
    if (!user || !window.confirm('確定要刪除此則站內信紀錄嗎？')) return;
    try {
      const token = await user.getIdToken();
      await fetch('/api/site-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'delete', messageId: id }),
      });
      setMessages((prev) => prev.filter((m) => m.id !== id));
      toast({ title: '已刪除站內信' });
    } catch {
      toast({ variant: 'destructive', title: '刪除失敗' });
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 flex items-center gap-2.5">
            <Mail className="w-7 h-7 text-amber-500" />
            站內信管理中心
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            支援單一／多位會員指定發信、全體推播，以及接收並一鍵回覆會員站內來信。
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchMessages} disabled={isLoading} className="gap-1.5 rounded-xl">
          <RefreshCw className={cn('w-4 h-4', isLoading && 'animate-spin')} />
          重新整理
        </Button>
      </div>

      {/* 分頁列 */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={activeTab === 'compose' ? 'default' : 'outline'}
          onClick={() => setActiveTab('compose')}
          className="rounded-xl font-bold gap-1.5"
        >
          <Send className="w-4 h-4" />
          發送站內信
        </Button>
        <Button
          type="button"
          variant={activeTab === 'inbox' ? 'default' : 'outline'}
          onClick={() => setActiveTab('inbox')}
          className="rounded-xl font-bold gap-1.5"
        >
          <Inbox className="w-4 h-4" />
          會員來信收件匣 ({memberInbox.length})
          {unreadInboxCount > 0 && (
            <Badge className="ml-1 bg-rose-500 text-white border-none text-[10px] px-1.5">
              {unreadInboxCount} 未讀
            </Badge>
          )}
        </Button>
        <Button
          type="button"
          variant={activeTab === 'sent' ? 'default' : 'outline'}
          onClick={() => setActiveTab('sent')}
          className="rounded-xl font-bold gap-1.5"
        >
          <CheckCircle2 className="w-4 h-4" />
          已發送紀錄 ({sentList.length})
        </Button>
      </div>

      {activeTab === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 左側：選擇收件會員 */}
          <Card className="lg:col-span-5 rounded-2xl border-slate-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-black flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-500" />
                1. 選擇收件對象
              </CardTitle>
              <CardDescription className="text-xs">可發送給單一／多位指定會員，或全體會員</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={targetType === 'selected' ? 'default' : 'outline'}
                  onClick={() => setTargetType('selected')}
                  className="rounded-xl font-bold text-xs gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  指定會員 ({selectedUserIds.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={targetType === 'all' ? 'default' : 'outline'}
                  onClick={() => setTargetType('all')}
                  className="rounded-xl font-bold text-xs gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  全體會員
                </Button>
              </div>

              {targetType === 'selected' ? (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="搜尋會員名稱、Email、UID..."
                      className="pl-9 h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div className="max-h-[320px] overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {filteredUsers.map((u) => {
                      const checked = selectedUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={cn(
                            'flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors',
                            checked ? 'bg-amber-50' : 'hover:bg-slate-50'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUser(u.id)}
                              className="rounded border-slate-300"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {u.username || u.realName || '未命名會員'}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">{u.email || u.id}</div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                  將發送一則全體站內信，所有會員開啟站內信箱時皆會收到並顯示未讀紅點。
                </div>
              )}
            </CardContent>
          </Card>

          {/* 右側：編輯站內信內容 */}
          <Card className="lg:col-span-7 rounded-2xl border-slate-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-black flex items-center gap-2">
                <Send className="w-4 h-4 text-amber-500" />
                2. 編輯站內信內容
              </CardTitle>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCategory(tpl.category);
                      setSubject(tpl.subject);
                      setContent(tpl.content);
                    }}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold"
                  >
                    {tpl.label}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSend} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-600">訊息分類</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                    >
                      <option value="客服回覆">客服回覆</option>
                      <option value="系統通知">系統通知</option>
                      <option value="活動好康">活動好康</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-bold text-slate-600">信件主旨 *</label>
                    <Input
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="輸入站內信主旨..."
                      className="h-10 rounded-xl text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600">信件內容 *</label>
                  <Textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="輸入要發送給會員的站內信內容..."
                    className="min-h-[200px] rounded-xl text-sm leading-relaxed"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isSending}
                  className="w-full h-11 rounded-xl font-black text-sm gap-2 bg-slate-900 hover:bg-slate-800 text-white"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {targetType === 'all'
                    ? '確認發送全體會員站內信'
                    : `確認發送給 ${selectedUserIds.length} 位指定會員`}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'inbox' && (
        <Card className="rounded-2xl border-slate-200">
          <CardHeader>
            <CardTitle className="text-base font-black">會員來信收件匣</CardTitle>
            <CardDescription className="text-xs">點擊「一鍵回覆」即可自動帶入該會員並回覆站內信</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {memberInbox.length === 0 ? (
              <p className="text-center py-10 text-xs text-slate-400">目前沒有會員來信</p>
            ) : (
              memberInbox.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'p-4 rounded-xl border flex flex-col sm:flex-row sm:items-start justify-between gap-3',
                    !msg.isRead ? 'bg-amber-50/70 border-amber-300' : 'bg-white border-slate-200'
                  )}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!msg.isRead && <Badge className="bg-rose-500 text-white border-none text-[10px]">未讀</Badge>}
                      <span className="font-black text-sm text-slate-900">{msg.subject}</span>
                      <span className="text-xs text-slate-500">
                        來自：<strong>{msg.senderName}</strong> {msg.senderEmail ? `(${msg.senderEmail})` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 pt-1">
                      <Clock className="w-3 h-3" />
                      {format(new Date(msg.createdAtMs), 'yyyy-MM-dd HH:mm')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button size="sm" onClick={() => handleQuickReply(msg)} className="rounded-lg text-xs font-bold gap-1">
                      <Reply className="w-3.5 h-3.5" />
                      一鍵回覆
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => handleDelete(msg.id)} className="h-8 w-8 text-slate-400 hover:text-rose-600">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'sent' && (
        <Card className="rounded-2xl border-slate-200">
          <CardHeader>
            <CardTitle className="text-base font-black">已發送站內信紀錄</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {sentList.length === 0 ? (
              <p className="text-center py-10 text-xs text-slate-400">尚無發送紀錄</p>
            ) : (
              sentList.map((msg) => (
                <div key={msg.id} className="p-4 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">{msg.category}</Badge>
                      <span className="font-black text-sm text-slate-900">{msg.subject}</span>
                      <span className="text-xs text-amber-700 font-bold">
                        收件人：{msg.recipientId === 'ALL' ? '全體會員' : msg.recipientName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 whitespace-pre-wrap">{msg.content}</p>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {format(new Date(msg.createdAtMs), 'yyyy-MM-dd HH:mm')}
                    </div>
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => handleDelete(msg.id)} className="h-8 w-8 text-slate-400 hover:text-rose-600 shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
