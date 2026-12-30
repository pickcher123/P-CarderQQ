'use client';
import { useState, useMemo, useEffect } from 'react';
import { useCollection, useRequest, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, doc, updateDoc, setDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp, increment, where, limit, getDocs } from '@/lib/audited-firestore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import type { UserProfile } from '@/types/user-profile';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Loader2, User as UserIcon, Gem, MapPin, Search, UserCheck, Briefcase, Mail, Ticket, Send, Sparkles, Clock, LogIn, ShieldCheck, FileText, ArrowUpDown, ArrowUp, ArrowDown, Filter, RotateCcw } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MemberLevelCrown, userLevels } from '@/components/member-level-crown';
import { cn, toSafeDate } from '@/lib/utils';
import { extractMemberCode, extractMemberNumber, formatMemberCode, formatMemberHash } from '@/lib/member-number';
import { Card, CardContent } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { PPlusIcon } from '@/components/icons';
import { EventTicketDispatchDialog, EventTicketDispatchLogs } from '@/components/admin/event-ticket-manager';

const PERMISSION_ITEMS = [
    { id: 'reports', label: '營業報表', category: '數據與財務' },
    { id: 'orders', label: '交易與轉點紀錄', category: '數據與財務' },
    { id: 'deposits', label: '儲值管理', category: '數據與財務' },
    { id: 'agents', label: '業務專區與寄售', category: '數據與財務' },
    { id: 'cards', label: '上傳與卡片總管', category: '遊戲與卡池' },
    { id: 'card-pools', label: '抽卡與許願卡包', category: '遊戲與卡池' },
    { id: 'users', label: '會員資訊', category: '會員與行銷' },
    { id: 'rewards', label: '會員回饋（轉盤／優惠券）', category: '會員與行銷' },
    { id: 'news', label: '消息管理', category: '會員與行銷' },
    { id: 'announcements', label: '站內信箱', category: '會員與行銷' },
    { id: 'ai-support', label: 'AI 客服中心', category: '會員與行銷' },
    { id: 'marketing-emails', label: '行銷郵件', category: '會員與行銷' },
    { id: 'card-exhibitions', label: '卡展行事曆', category: '會員與行銷' },
    { id: 'shipping', label: '出貨管理', category: '會員與行銷' },
    { id: 'login-logs', label: '登入紀錄', category: '系統與安全' },
    { id: 'alerts', label: '異常預警', category: '系統與安全' },
    { id: 'activity-logs', label: '操作日誌', category: '系統與安全' },
];

import { isSuperAdminEmail } from '@/hooks/use-is-admin';

function translateDetails(details?: string): string {
    if (typeof details !== 'string' || !details) return '-';
    return details;
}

interface Transaction {
    id: string;
    userId: string;
    transactionDate: any;
    amount: number;
    currency?: 'diamond' | 'p-point' | 'free-ticket';
    transactionType: string;
    details?: string;
}

interface ShippingOrder {
    id: string;
    userId: string;
    cardCount: number;
    shippingMethod: string;
    status: string;
    trackingNumber?: string;
    createdAt: any;
}

function UserDetailsDialog({ user }: { user: UserProfile }) {
    const firestore = useFirestore();
    const [isOpen, setIsOpen] = useState(false);
    const [newTag, setNewTag] = useState('');
    const { toast } = useToast();

    const handleAddTag = async () => {
        if (!firestore || !newTag.trim()) return;
        try {
            const userRef = doc(firestore, 'users', user.id);
            const currentTags = user.tags || [];
            await updateDoc(userRef, { tags: [...currentTags, newTag.trim()] });
            setNewTag('');
            toast({ title: '標籤已新增' });
        } catch (error) {
            toast({ variant: 'destructive', title: '新增失敗' });
        }
    }

    const txQuery = useMemoFirebase(() => {
        if (!firestore || !isOpen) return null;
        return query(collection(firestore, 'transactions'), where('userId', '==', user.id), limit(500));
    }, [firestore, user.id, isOpen]);
    
    // Optimization: Transactions are historical data. 
    // Using useRequest (one-time fetch) instead of useCollection (real-time listener)
    // saves significant reads as admins browse through many user records.
    const { data: rawTransactions, isLoading: isLoadingTx } = useRequest<Transaction[]>(txQuery);

    const sortedTransactions = useMemo(() => {
        if (!rawTransactions) return [];
        return [...rawTransactions].sort((a, b) => {
            const timeA = toSafeDate(a.transactionDate || (a as any).createdAt)?.getTime() || 0;
            const timeB = toSafeDate(b.transactionDate || (b as any).createdAt)?.getTime() || 0;
            return timeB - timeA;
        });
    }, [rawTransactions]);

    // 統計該會員累計儲值與累計消費
    const financialSummary = useMemo(() => {
        const txs = rawTransactions || [];
        let totalDeposit = 0;
        let depositCount = 0;
        let txDiamondSpent = 0;

        for (const tx of txs) {
            const type = String((tx as any).transactionType || '');
            const section = String((tx as any).section || '');
            const status = String((tx as any).status || '').toLowerCase();
            const amt = Number(tx.amount || 0);

            if (type === 'Deposit' || section === 'deposit') {
                if (status !== 'pending' && status !== 'failed' && status !== 'cancelled' && amt > 0) {
                    totalDeposit += amt;
                    depositCount += 1;
                }
            } else if (amt < 0 && tx.currency !== 'p-point' && tx.currency !== 'free-ticket') {
                if (section !== 'shipping') {
                    txDiamondSpent += Math.abs(amt);
                }
            }
        }

        const totalSpent = Math.max(Number(user.totalSpent || 0), txDiamondSpent);
        return { totalDeposit, depositCount, totalSpent };
    }, [rawTransactions, user.totalSpent]);

    const shippingQuery = useMemoFirebase(() => {
        if (!firestore || !isOpen) return null;
        return query(collection(firestore, 'shippingOrders'), where('userId', '==', user.id));
    }, [firestore, user.id, isOpen]);
    const { data: rawOrders, isLoading: isLoadingShipping } = useRequest<ShippingOrder[]>(shippingQuery);

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <div className="flex items-center gap-3 cursor-pointer group hover:bg-slate-50 p-2 rounded-xl transition-all">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center shrink-0 border border-slate-200">
                        <UserIcon className="w-5 h-5 text-slate-400 group-hover:text-slate-900" />
                    </div>
                    <div className="overflow-hidden">
                        <p className="font-bold text-slate-900 truncate max-w-[120px] md:max-w-full">{user.username}</p>
                        <p className="text-[10px] text-slate-500 font-medium truncate">{user.email}</p>
                    </div>
                </div>
            </DialogTrigger>
            <DialogContent className="light w-[95vw] md:max-w-4xl h-[90vh] max-h-[90vh] flex flex-col p-0 overflow-hidden bg-white border-none shadow-2xl text-slate-900">
                <DialogTitle className="sr-only">會員詳細資料</DialogTitle>
                <DialogHeader className="p-4 md:p-6 pb-3 md:pb-4 bg-slate-50 border-b border-slate-100 shrink-0">
                    <DialogTitle className="flex items-center gap-3 text-lg md:text-xl font-black text-slate-900">
                        <UserIcon className="text-slate-400 h-5 w-5" /> 會員詳細資料
                    </DialogTitle>
                </DialogHeader>

                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <Tabs defaultValue="overview" className="flex-1 min-h-0 flex flex-col overflow-hidden">
                        <div className="px-4 md:px-8 pt-4 shrink-0">
                            <TabsList className="bg-slate-100 min-h-[44px] w-full grid grid-cols-3 rounded-lg p-1">
                                <TabsTrigger value="overview" className="font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm">帳戶概覽</TabsTrigger>
                                <TabsTrigger value="transactions" className="font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm">
                                    交易紀錄{!isLoadingTx && sortedTransactions.length > 0 ? ` (${sortedTransactions.length})` : ''}
                                </TabsTrigger>
                                <TabsTrigger value="shipping" className="font-bold data-[state=active]:bg-white data-[state=active]:shadow-sm">
                                    物流訂單{!isLoadingShipping && rawOrders && rawOrders.length > 0 ? ` (${rawOrders.length})` : ''}
                                </TabsTrigger>
                            </TabsList>
                        </div>

                        <TabsContent value="overview" className="flex-1 min-h-0 mt-0 overflow-y-auto overscroll-contain focus-visible:outline-none">
                                <div className="p-4 md:p-8 space-y-6 text-slate-900">
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        <Card className="p-6 text-center rounded-2xl border-slate-200 bg-white shadow-sm flex flex-col items-center">
                                            <MemberLevelCrown level={user.userLevel} size="sm" showLabel />
                                            <h3 className="mt-4 font-black text-lg text-slate-900 break-all">{user.username}</h3>
                                            <Badge variant="outline" className="mt-2 text-[10px] uppercase font-black text-slate-600 border-slate-300">{user.role}</Badge>
                                            <div className="mt-6 w-full space-y-3 text-xs">
                                                <div className="flex justify-between border-b border-slate-100 pb-2">
                                                    <span className="text-slate-500 font-black uppercase text-[9px]">永久會員編號</span>
                                                    <span className="font-mono tabular-nums font-black text-amber-700">
                                                        {extractMemberCode(user) || '待同步'}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between border-b border-slate-100 pb-2">
                                                    <span className="text-slate-500 font-black uppercase text-[9px]">註冊日期</span>
                                                    <span className="font-code font-bold text-slate-700">{toSafeDate(user.createdAt) ? format(toSafeDate(user.createdAt)!, 'yyyy-MM-dd') : '-'}</span>
                                                </div>
                                                <div className="flex justify-between border-b border-slate-100 pb-2">
                                                    <span className="text-slate-500 font-black uppercase text-[9px]">最近登入</span>
                                                    <span className="font-code font-bold text-slate-700">
                                                        {toSafeDate((user as any).lastLoginAt)
                                                            ? format(toSafeDate((user as any).lastLoginAt)!, 'yyyy-MM-dd HH:mm')
                                                            : toSafeDate((user as any).lastLoginTime)
                                                                ? format(toSafeDate((user as any).lastLoginTime)!, 'yyyy-MM-dd HH:mm')
                                                                : (typeof (user as any).lastLoginTime === 'string'
                                                                    ? (user as any).lastLoginTime.slice(0, 16).replace('T', ' ')
                                                                    : '無紀錄')}
                                                    </span>
                                                </div>
                                                <div className="text-left"><p className="text-slate-500 text-[9px] font-black uppercase mb-1">UID</p><p className="font-mono text-[10px] font-bold break-all bg-slate-50 p-2 rounded border border-slate-100">{user.id}</p></div>
                                                <Link href={`/admin/login-logs?search=${encodeURIComponent(user.id)}`} className="w-full block">
                                                    <Button variant="outline" size="sm" className="w-full h-7 text-xs font-bold gap-1 border-cyan-200 text-cyan-700 hover:bg-cyan-50">
                                                        <LogIn className="w-3 h-3" />
                                                        <span>查看玩家登入軌跡</span>
                                                    </Button>
                                                </Link>
                                                <div className="text-left">
                                                    <p className="text-slate-500 text-[9px] font-black uppercase mb-1">用戶標籤</p>
                                                    <div className="flex flex-wrap gap-1 mb-2">
                                                        {(user.tags || []).map(tag => (
                                                            <Badge key={tag} className="text-[10px] bg-sky-100 text-sky-800 flex items-center gap-1">{tag}</Badge>
                                                        ))}
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <Input placeholder="新增標籤" className="h-6 text-[10px]" value={newTag} onChange={e => setNewTag(e.target.value)} />
                                                        <Button size="sm" className="h-6 text-[10px]" onClick={handleAddTag}>新增</Button>
                                                    </div>
                                                </div>
                                            </div>
                                        </Card>

                                        <div className="md:col-span-2 space-y-4">
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm text-center">
                                                    <p className="text-[10px] font-black uppercase text-slate-500 mb-1">鑽石資產</p>
                                                    <p className="text-xl font-black font-code flex items-center justify-center gap-1.5 text-cyan-700">
                                                        {user.points?.toLocaleString() || 0} <Gem className="w-4 h-4 text-cyan-600" />
                                                    </p>
                                                </div>
                                                <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm text-center">
                                                    <p className="text-[10px] font-black uppercase text-slate-500 mb-1">紅利 P 點</p>
                                                    <p className="text-xl font-black font-code text-amber-700 flex items-center justify-center gap-1.5">
                                                        {user.bonusPoints?.toLocaleString() || 0} <PPlusIcon className="w-4 h-4" />
                                                    </p>
                                                </div>
                                                <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 shadow-sm text-center">
                                                    <p className="text-[10px] font-black uppercase text-emerald-800 mb-1">免費抽卡券</p>
                                                    <p className="text-xl font-black font-code text-emerald-700 flex items-center justify-center gap-1.5 tabular-nums">
                                                        {user.freeDrawTickets || 0} <Ticket className="w-4 h-4 text-emerald-600" />
                                                    </p>
                                                </div>
                                            </div>

                                            {/* 累計儲值與累計消費統計 */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/60 shadow-sm flex items-center justify-between gap-3">
                                                    <div>
                                                        <p className="text-[10px] font-black text-amber-800 mb-0.5">累計儲值金額</p>
                                                        <p className="text-xl font-black font-code text-amber-900 tabular-nums">
                                                            {isLoadingTx ? '...' : `NT$ ${financialSummary.totalDeposit.toLocaleString()}`}
                                                        </p>
                                                    </div>
                                                    <span className="text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full tabular-nums shrink-0">
                                                        {isLoadingTx ? '計算中' : `共 ${financialSummary.depositCount} 筆`}
                                                    </span>
                                                </div>
                                                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 shadow-sm flex items-center justify-between gap-3">
                                                    <div>
                                                        <p className="text-[10px] font-black text-slate-600 mb-0.5">累計消費總額</p>
                                                        <p className="text-xl font-black font-code text-slate-900 flex items-center gap-1.5 tabular-nums">
                                                            {isLoadingTx ? '...' : financialSummary.totalSpent.toLocaleString()}
                                                            <Gem className="w-4 h-4 text-cyan-600" />
                                                        </p>
                                                    </div>
                                                    <span className="text-[11px] font-bold text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-full shrink-0">
                                                        VIP 累計
                                                    </span>
                                                </div>
                                            </div>

                                            <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden text-slate-900">
                                                <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                                                    <MapPin className="w-4 h-4 text-slate-500" />
                                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-600">配送資訊</span>
                                                </div>
                                                <CardContent className="p-6 space-y-4">
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                        <div className="space-y-1"><p className="text-slate-500 text-[9px] uppercase font-black">收件姓名</p><p className="font-black text-slate-900">{user.realName || '未填寫'}</p></div>
                                                        <div className="space-y-1"><p className="text-slate-500 text-[9px] uppercase font-black">聯絡電話</p><p className="font-bold font-code text-slate-900">{user.phone || '未填寫'}</p></div>
                                                    </div>
                                                    <div className="space-y-1 pt-4 border-t border-slate-100 items-start flex flex-col"><p className="text-slate-500 text-[9px] uppercase font-black">預設配送地址</p><p className="font-bold text-sm leading-relaxed text-slate-800 text-left">{user.address || '未設定'}</p></div>
                                                </CardContent>
                                            </Card>
                                        </div>
                                    </div>
                                </div>
                        </TabsContent>

                        <TabsContent value="transactions" className="flex-1 min-h-0 mt-0 overflow-y-auto overscroll-contain focus-visible:outline-none">
                                <div className="p-4 md:p-8">
                                    <div className="rounded-xl border border-slate-200 bg-white shadow-inner overflow-hidden">
                                        <div className="overflow-x-auto">
                                            <Table className="min-w-[500px]">
                                                <TableHeader className="bg-slate-50 sticky top-0 z-10">
                                                    <TableRow className="border-b-slate-200">
                                                        <TableHead className="text-[10px] font-black text-slate-900 uppercase tracking-widest pl-6">交易詳情</TableHead>
                                                        <TableHead className="text-[10px] font-black text-slate-900 uppercase tracking-widest">變動</TableHead>
                                                        <TableHead className="text-right text-[10px] font-black text-slate-900 uppercase tracking-widest pr-6">日期時間</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {isLoadingTx ? (
                                                        <TableRow><TableCell colSpan={3} className="text-center py-20"><Loader2 className="animate-spin mx-auto h-6 w-6 text-slate-300"/></TableCell></TableRow>
                                                    ) : sortedTransactions.length === 0 ? (
                                                        <TableRow><TableCell colSpan={3} className="text-center py-16 text-xs font-bold text-slate-400">尚無交易紀錄</TableCell></TableRow>
                                                    ) : (
                                                        sortedTransactions.map(tx => (
                                                            <TableRow key={tx.id} className="hover:bg-slate-50 border-b-slate-100">
                                                                <TableCell className="text-xs font-bold text-slate-700 pl-6">{translateDetails(tx.details)}</TableCell>
                                                                <TableCell className={cn("font-code font-black text-sm tabular-nums", Number(tx.amount || 0) > 0 ? "text-emerald-700" : "text-slate-900")}>
                                                                    {Number(tx.amount || 0) > 0 ? '+' : ''}{Number(tx.amount || 0).toLocaleString()}
                                                                    {tx.currency === 'free-ticket' ? '🎟️張' : tx.currency === 'p-point' ? 'P' : '💎'}
                                                                </TableCell>
                                                                <TableCell className="text-[10px] text-slate-500 font-bold text-right pr-6 tabular-nums">
                                                                    {toSafeDate(tx.transactionDate || (tx as any).createdAt) ? format(toSafeDate(tx.transactionDate || (tx as any).createdAt)!, 'yyyy-MM-dd HH:mm') : '-'}
                                                                </TableCell>
                                                            </TableRow>
                                                        ))
                                                    )}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    </div>
                                </div>
                        </TabsContent>

                        <TabsContent value="shipping" className="flex-1 min-h-0 mt-0 overflow-y-auto overscroll-contain focus-visible:outline-none">
                                <div className="p-4 md:p-8">
                                    <div className="rounded-xl border border-slate-200 bg-white shadow-inner overflow-hidden">
                                        <div className="overflow-x-auto">
                                            <Table className="min-w-[500px]">
                                                <TableHeader className="bg-slate-50 sticky top-0 z-10">
                                                    <TableRow className="border-b-slate-200">
                                                        <TableHead className="text-[10px] font-black text-slate-900 uppercase tracking-widest pl-6">日期</TableHead>
                                                        <TableHead className="text-[10px] font-black text-slate-900 uppercase tracking-widest">數量</TableHead>
                                                        <TableHead className="text-[10px] font-black text-slate-900 uppercase tracking-widest">狀態</TableHead>
                                                        <TableHead className="text-right text-[10px] font-black text-slate-900 uppercase tracking-widest pr-6">單號</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {isLoadingShipping ? (
                                                        <TableRow><TableCell colSpan={4} className="text-center py-20"><Loader2 className="animate-spin mx-auto h-6 w-6 text-slate-300"/></TableCell></TableRow>
                                                    ) : (
                                                        rawOrders?.map(order => (
                                                            <TableRow key={order.id} className="hover:bg-slate-50 border-b-slate-100">
                                                                <TableCell className="text-[10px] font-code text-slate-600 font-bold pl-6">{toSafeDate(order.createdAt) ? format(toSafeDate(order.createdAt)!, 'MM-dd') : '-'}</TableCell>
                                                                <TableCell className="text-xs font-black text-slate-900">{order.cardCount} 張</TableCell>
                                                                <TableCell><Badge variant="secondary" className="text-[9px] h-5 uppercase font-black bg-slate-900 text-white border-none">{order.status}</Badge></TableCell>
                                                                <TableCell className="text-[10px] text-right font-mono text-cyan-700 font-black pr-6">{order.trackingNumber || '--'}</TableCell>
                                                            </TableRow>
                                                        ))
                                                    )}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    </div>
                                </div>
                        </TabsContent>
                    </Tabs>
                </div>
                <div className="p-4 md:p-6 border-t border-slate-100 bg-slate-50 shrink-0">
                    <Button variant="outline" onClick={() => setIsOpen(false)} className="w-full h-12 rounded-xl font-black bg-white border-slate-200 text-slate-700 hover:bg-slate-100 transition-all">關閉詳細資料</Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}

function ToggleRoleDialog({ user, onUpdate }: { user: UserProfile, onUpdate: () => void }) {
    const [isProcessing, setIsProcessing] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();

    const handleToggle = async () => {
        if (!firestore) return;
        setIsProcessing(true);
        const newRole = user.role === 'admin' ? 'user' : 'admin';
        try {
            const batch = writeBatch(firestore);
            const userDocRef = doc(firestore, 'users', user.id);
            const adminDocRef = doc(firestore, 'admins', user.id);

            const cleanEmail = user.email ? user.email.toLowerCase().trim() : '';
            const adminEmailDocRef = cleanEmail ? doc(firestore, 'admins', cleanEmail) : null;

            if (newRole === 'admin') {
                const fullPermissions = (user.permissions && user.permissions.length > 0)
                    ? user.permissions
                    : PERMISSION_ITEMS.map(p => p.id);

                batch.set(userDocRef, { 
                    role: 'admin',
                    isAdmin: true,
                    permissions: fullPermissions,
                    updatedAt: serverTimestamp()
                }, { merge: true });

                batch.set(adminDocRef, {
                    uid: user.id,
                    email: cleanEmail,
                    username: user.username || '',
                    role: 'admin',
                    isAdmin: true,
                    updatedAt: serverTimestamp()
                }, { merge: true });

                if (adminEmailDocRef) {
                    batch.set(adminEmailDocRef, {
                        uid: user.id,
                        email: cleanEmail,
                        username: user.username || '',
                        role: 'admin',
                        isAdmin: true,
                        updatedAt: serverTimestamp()
                    }, { merge: true });
                }
            } else {
                batch.set(userDocRef, { 
                    role: 'user',
                    isAdmin: false,
                    updatedAt: serverTimestamp()
                }, { merge: true });
                batch.delete(adminDocRef);
                if (adminEmailDocRef) {
                    batch.delete(adminEmailDocRef);
                }
            }

            await batch.commit();
            toast({ title: newRole === 'admin' ? '已成功設為管理員並開通全部模組' : '已將角色切換為一般會員' });
            onUpdate();
        } catch (error) {
            console.error(error);
            toast({ variant: 'destructive', title: '變更失敗' });
        } finally { setIsProcessing(false); }
    };

    return (
        <AlertDialog>
            <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-slate-200 text-slate-700 hover:bg-slate-50 transition-all">
                    變更角色
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="light rounded-3xl border-none shadow-2xl bg-white text-slate-900">
                <AlertDialogHeader>
                    <AlertDialogTitle className="text-xl font-black text-slate-900 tracking-tight">系統角色權限變更</AlertDialogTitle>
                    <AlertDialogDescription className="font-bold text-slate-600">
                        確定要將 「{user.username}」 從 {user.role} 變更為 {user.role === 'admin' ? '一般會員' : '管理員'} 嗎？<br/>這將影響該帳戶對後台功能的存取能力。
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="gap-3">
                    <AlertDialogCancel className="rounded-xl font-bold">取消</AlertDialogCancel>
                    <AlertDialogAction onClick={handleToggle} disabled={isProcessing} className="rounded-xl bg-slate-900 text-white font-black px-8">
                        {isProcessing ? <Loader2 className="animate-spin h-4 w-4" /> : '確認執行變更'}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

function AssignAgentDialog({ user, onUpdate }: { user: UserProfile, onUpdate: () => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const [selectedAgentId, setSelectedAgentId] = useState(user.agentId || 'none');
    const [isProcessing, setIsProcessing] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();

    // 僅在開啟指派視窗時單次快取讀取業務清單，避免列表每列各自掛載 onSnapshot
    const agentsQuery = useMemoFirebase(() => (firestore && isOpen ? query(collection(firestore, 'agents')) : null), [firestore, isOpen]);
    const { data: agents } = useRequest<{ id: string; name: string }[]>(agentsQuery);

    const handleConfirm = async () => {
        if (!firestore) return;
        setIsProcessing(true);
        try {
            if (selectedAgentId === 'none') {
                await updateDoc(doc(firestore, 'users', user.id), {
                    agentId: null,
                    agentName: null
                });
                toast({ title: '已取消業務指定' });
            } else {
                const targetAgent = agents?.find(a => a.id === selectedAgentId);
                await updateDoc(doc(firestore, 'users', user.id), {
                    agentId: selectedAgentId,
                    agentName: targetAgent?.name || '未知業務'
                });
                toast({ title: `已成功指定業務：${targetAgent?.name || selectedAgentId}` });
            }
            onUpdate();
            setIsOpen(false);
        } catch (error) {
            console.error(error);
            toast({ variant: 'destructive', title: '指定失敗' });
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button variant="outline" size="sm" className={cn("h-8 text-[10px] rounded-lg font-black bg-white border-slate-200 hover:bg-slate-50 transition-all flex items-center gap-1", user.agentName ? "text-sky-700 border-sky-200 bg-sky-50/50" : "text-slate-700")}>
                    <Briefcase className="w-3 h-3 text-sky-600" />
                    {user.agentName ? `業務: ${user.agentName}` : '指定業務'}
                </Button>
            </DialogTrigger>
            <DialogContent className="light w-[95vw] md:max-w-md rounded-3xl bg-white shadow-2xl border-none p-0 flex flex-col overflow-hidden text-slate-900">
                <DialogTitle className="sr-only">指定業務帳號</DialogTitle>
                <DialogHeader className="p-6 text-center border-b border-slate-100 bg-slate-50">
                    <DialogTitle className="text-lg font-black text-slate-900 tracking-tight">指定業務身份 / 綁定代理</DialogTitle>
                    <p className="text-xs text-slate-500 font-bold mt-1">將用戶 「{user.username}」 指定綁定至特定業務，該業務可查看專屬數據報表與績效。</p>
                </DialogHeader>
                <div className="p-6 space-y-4">
                    <div className="space-y-2">
                        <Label className="text-xs font-black text-slate-700">選擇業務名稱</Label>
                        <Select value={selectedAgentId} onValueChange={setSelectedAgentId}>
                            <SelectTrigger className="h-12 rounded-xl bg-white border-slate-200 font-bold">
                                <SelectValue placeholder="選擇業務..." />
                            </SelectTrigger>
                            <SelectContent className="bg-white">
                                <SelectItem value="none" className="font-bold text-slate-500">🚫 無業務 (不綁定)</SelectItem>
                                {agents?.map(agent => (
                                    <SelectItem key={agent.id} value={agent.id} className="font-bold text-slate-900">
                                        💼 {agent.name} (ID: {agent.id})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                <DialogFooter className="p-6 border-t border-slate-100 bg-slate-50 gap-2">
                    <Button variant="outline" onClick={() => setIsOpen(false)} className="rounded-xl font-bold border-slate-200">取消</Button>
                    <Button onClick={handleConfirm} disabled={isProcessing} className="rounded-xl bg-slate-900 text-white font-black px-6 hover:bg-slate-800">
                        {isProcessing ? <Loader2 className="animate-spin h-4 w-4" /> : '確認指定業務'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function ModifyPermissionsDialog({ user, onUpdate }: { user: UserProfile, onUpdate: () => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const [permissions, setPermissions] = useState<string[]>(Array.isArray(user.permissions) ? user.permissions : PERMISSION_ITEMS.map(p => p.id));
    const [isProcessing, setIsProcessing] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();

    const handleOpenChange = (open: boolean) => {
        setIsOpen(open);
        if (open) {
            setPermissions(Array.isArray(user.permissions) ? user.permissions : PERMISSION_ITEMS.map(p => p.id));
        }
    };

    const handleConfirm = async () => {
        if(!firestore) return;
        setIsProcessing(true);
        try {
            const batch = writeBatch(firestore);
            const userDocRef = doc(firestore, 'users', user.id);
            const adminDocRef = doc(firestore, 'admins', user.id);

            const cleanEmail = user.email ? user.email.toLowerCase().trim() : '';
            const adminEmailDocRef = cleanEmail ? doc(firestore, 'admins', cleanEmail) : null;

            // 1. 寫入 users/{user.id}
            batch.set(userDocRef, { 
                permissions,
                role: 'admin',
                isAdmin: true,
                updatedAt: serverTimestamp()
            }, { merge: true });

            // 2. 寫入 admins/{user.id}（包含 permissions 欄位）
            batch.set(adminDocRef, {
                uid: user.id,
                email: cleanEmail,
                username: user.username || '',
                role: 'admin',
                isAdmin: true,
                permissions,
                updatedAt: serverTimestamp()
            }, { merge: true });

            // 3. 寫入 admins/{cleanEmail}（包含 permissions 欄位）
            if (adminEmailDocRef) {
                batch.set(adminEmailDocRef, {
                    uid: user.id,
                    email: cleanEmail,
                    username: user.username || '',
                    role: 'admin',
                    isAdmin: true,
                    permissions,
                    updatedAt: serverTimestamp()
                }, { merge: true });
            }

            await batch.commit();
            toast({ 
                title: '✅ 模組權限已更新並全面生效',
                description: `已成功將「${user.username}」的授權模組設定為 ${permissions.length} 項！`
            });
            onUpdate();
            setIsOpen(false);
        } catch (error) {
            console.error(error);
            toast({ variant: 'destructive', title: '設定失敗' });
        } finally { setIsProcessing(false); }
    }

    const handleSelectAll = () => {
        setPermissions(PERMISSION_ITEMS.map(p => p.id));
    };

    const handleClearAll = () => {
        setPermissions([]);
    };

    // 按分類整理
    const categories = Array.from(new Set(PERMISSION_ITEMS.map(p => p.category)));

    const currentCount = Array.isArray(user.permissions) ? user.permissions.length : PERMISSION_ITEMS.length;

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-slate-200 text-slate-700 hover:border-slate-300">
                    模組授權 ({currentCount}/{PERMISSION_ITEMS.length})
                </Button>
            </DialogTrigger>
            <DialogContent className="light w-[95vw] md:max-w-2xl max-h-[90vh] rounded-3xl bg-white shadow-2xl border-none text-slate-900 p-0 flex flex-col overflow-hidden">
                <DialogTitle className="sr-only">管理模組授權</DialogTitle>
                <DialogHeader className="p-6 border-b border-slate-100 flex flex-row items-center justify-between shrink-0">
                    <div>
                        <DialogTitle className="text-xl font-black text-slate-900">管理模組授權 - {user.username}</DialogTitle>
                        <p className="text-xs text-slate-500 font-bold mt-1">獨立開關各後台功能模組的讀取與操作權限。</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                        <Button type="button" variant="outline" size="sm" onClick={handleSelectAll} className="h-8 text-[10px] font-bold rounded-lg border-slate-200">全選</Button>
                        <Button type="button" variant="outline" size="sm" onClick={handleClearAll} className="h-8 text-[10px] font-bold rounded-lg border-slate-200 text-red-600 hover:text-red-700">全不選</Button>
                    </div>
                </DialogHeader>
                <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6 overscroll-contain">
                    {categories.map(cat => {
                        const catItems = PERMISSION_ITEMS.filter(p => p.category === cat);
                        return (
                            <div key={cat} className="space-y-3">
                                <h4 className="text-xs font-black text-slate-500 uppercase tracking-widest pl-1">{cat}</h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                    {catItems.map(item => {
                                        const isChecked = permissions.includes(item.id);
                                        return (
                                            <div 
                                                key={item.id} 
                                                onClick={() => setPermissions(prev => prev.includes(item.id) ? prev.filter(p => p !== item.id) : [...prev, item.id])}
                                                className={cn(
                                                    "flex items-center space-x-2.5 p-3 border rounded-2xl transition-all cursor-pointer group shadow-sm select-none",
                                                    isChecked 
                                                        ? "bg-slate-900 border-slate-900 text-white shadow-md" 
                                                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800 hover:border-slate-300"
                                                )}
                                            >
                                                <Checkbox 
                                                    id={`p-${item.id}`} 
                                                    checked={isChecked} 
                                                    onCheckedChange={(c) => setPermissions(prev => c ? [...prev, item.id] : prev.filter(p => p !== item.id))} 
                                                    className={cn(
                                                        isChecked && "border-white data-[state=checked]:bg-white data-[state=checked]:text-slate-900"
                                                    )}
                                                />
                                                <Label htmlFor={`p-${item.id}`} className={cn("text-xs cursor-pointer font-bold", isChecked ? "text-white" : "text-slate-800 group-hover:text-slate-950")}>
                                                    {item.label}
                                                </Label>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
                <DialogFooter className="p-6 border-t border-slate-100 bg-slate-50 shrink-0">
                    <Button onClick={handleConfirm} disabled={isProcessing} className="w-full rounded-2xl h-14 font-black bg-slate-900 text-white shadow-xl hover:bg-slate-800 text-base">{isProcessing ? <Loader2 className="animate-spin"/> : '儲存授權設定'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function ModifyPointsDialog({ user, onUpdate }: { user: UserProfile, onUpdate: () => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const [pointsInput, setPointsInput] = useState('');
    const [currency, setCurrency] = useState<'diamond' | 'p-point' | 'free-ticket'>('diamond');
    const [isProcessing, setIsProcessing] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();

    const parsedPoints = parseInt(pointsInput.trim(), 10);
    const isValidDelta = Number.isInteger(parsedPoints) && parsedPoints !== 0;

    const handleConfirm = async () => {
        if (!firestore || !isValidDelta) return;
        setIsProcessing(true);
        try {
            const userRef = doc(firestore, 'users', user.id);
            const field = currency === 'free-ticket' ? 'freeDrawTickets' : (currency === 'diamond' ? 'points' : 'bonusPoints');
            const label = currency === 'free-ticket' ? '免費抽卡券' : (currency === 'diamond' ? '鑽石' : 'P點');

            const { actualDelta, nextVal } = await runTransaction(firestore, async (tx) => {
                const snap = await tx.get(userRef);
                if (!snap.exists()) {
                    throw new Error('找不到此會員資料。');
                }
                const currentVal = Number(snap.data()?.[field] || 0);
                const computedNext = Math.max(0, currentVal + parsedPoints);
                const appliedDelta = computedNext - currentVal;

                tx.update(userRef, { [field]: computedNext });
                tx.set(doc(collection(firestore, 'transactions')), {
                    userId: user.id,
                    transactionType: 'Deposit',
                    amount: appliedDelta,
                    currency,
                    section: 'admin',
                    details: `管理員手動調整 (${label} ${appliedDelta >= 0 ? `+${appliedDelta}` : appliedDelta}，調整後餘額: ${computedNext})`,
                    transactionDate: serverTimestamp(),
                });
                return { actualDelta: appliedDelta, nextVal: computedNext };
            });

            toast({
                title: '資產已更新',
                description: `${label} ${actualDelta >= 0 ? `+${actualDelta}` : actualDelta}（目前餘額：${nextVal.toLocaleString()}）`,
            });
            onUpdate(); setIsOpen(false); setPointsInput('');
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: '調整失敗', description: e?.message || '請稍後再試' });
        } finally { setIsProcessing(false); }
    };
    
    return (
        <Dialog open={isOpen} onOpenChange={(open) => { setIsOpen(open); if (!open) setPointsInput(''); }}>
            <DialogTrigger asChild><Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-slate-200 text-slate-700">資產修正</Button></DialogTrigger>
            <DialogContent className="light w-[95vw] md:max-w-md max-h-[90vh] rounded-3xl bg-white shadow-2xl border-none p-0 flex flex-col overflow-hidden text-slate-900">
                <DialogTitle className="sr-only">資產手動修正</DialogTitle>
                <DialogHeader className="p-6 md:p-8 pb-3 md:pb-4 text-center border-b border-slate-50">
                    <DialogTitle className="text-lg md:text-xl font-black text-slate-900 uppercase tracking-widest italic">資產手動修正協議</DialogTitle>
                </DialogHeader>
                <div className="flex-1 overflow-hidden">
                    <ScrollArea className="h-full p-6 md:p-8">
                        <div className="space-y-6 md:space-y-8">
                            <RadioGroup value={currency} onValueChange={(v: any) => setCurrency(v)} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div onClick={() => setCurrency('diamond')} className={cn("flex flex-col items-center gap-2 p-3.5 border-2 rounded-2xl cursor-pointer transition-all", currency === 'diamond' ? 'border-cyan-600 bg-cyan-50 shadow-md' : 'border-slate-100 bg-slate-50 opacity-60 hover:opacity-90')}>
                                    <RadioGroupItem value="diamond" id="dia" className="sr-only"/><Gem className="h-5 w-5 text-cyan-600"/><Label htmlFor="dia" className={cn("cursor-pointer font-black text-[10px] uppercase text-center", currency === 'diamond' ? "text-slate-900" : "text-slate-400")}>鑽石 💎</Label>
                                </div>
                                <div onClick={() => setCurrency('p-point')} className={cn("flex flex-col items-center gap-2 p-3.5 border-2 rounded-2xl cursor-pointer transition-all", currency === 'p-point' ? 'border-amber-600 bg-amber-50 shadow-md' : 'border-slate-100 bg-slate-50 opacity-60 hover:opacity-90')}>
                                    <RadioGroupItem value="p-point" id="pt" className="sr-only"/><PPlusIcon className="h-5 w-5"/><Label htmlFor="pt" className={cn("cursor-pointer font-black text-[10px] uppercase text-center", currency === 'p-point' ? "text-slate-900" : "text-slate-400")}>紅利 P點</Label>
                                </div>
                                <div onClick={() => setCurrency('free-ticket')} className={cn("flex flex-col items-center gap-2 p-3.5 border-2 rounded-2xl cursor-pointer transition-all", currency === 'free-ticket' ? 'border-emerald-600 bg-emerald-50 shadow-md' : 'border-slate-100 bg-slate-50 opacity-60 hover:opacity-90')}>
                                    <RadioGroupItem value="free-ticket" id="ft" className="sr-only"/><Ticket className="h-5 w-5 text-emerald-600"/><Label htmlFor="ft" className={cn("cursor-pointer font-black text-[10px] uppercase text-center", currency === 'free-ticket' ? "text-slate-900" : "text-slate-400")}>免費抽卡券 🎟️</Label>
                                </div>
                            </RadioGroup>
                            <div className="space-y-3">
                                <Label className="text-[9px] md:text-[10px] font-black uppercase text-slate-500 tracking-widest block text-center">調整數量 (正數增加，負數扣除；扣至 0 為下限)</Label>
                                <Input
                                    type="text"
                                    inputMode="numeric"
                                    value={pointsInput}
                                    onChange={(e) => {
                                        const v = e.target.value;
                                        if (/^-?\d*$/.test(v)) setPointsInput(v);
                                    }}
                                    className="h-14 md:h-16 rounded-2xl text-2xl md:text-3xl font-black text-center border-slate-200 bg-white text-slate-900 tabular-nums"
                                    placeholder="0"
                                />
                            </div>
                        </div>
                    </ScrollArea>
                </div>
                <DialogFooter className="p-6 md:p-8 border-t border-slate-50">
                    <Button onClick={handleConfirm} disabled={isProcessing || !isValidDelta} className="w-full rounded-2xl h-14 font-black bg-slate-900 text-white shadow-xl hover:bg-slate-800 transition-all text-lg">{isProcessing ? <Loader2 className="animate-spin h-5 w-5"/> : '確認執行資產變動'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function GrantFreeTicketDialog({ user, onUpdate }: { user: UserProfile, onUpdate: () => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const [ticketCount, setTicketCount] = useState<number>(1);
    const [reason, setReason] = useState<string>('新春/節慶活動贈送');
    const [customReason, setCustomReason] = useState<string>('');
    const [isProcessing, setIsProcessing] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();

    const quickReasons = [
        '新春/節慶活動贈送',
        'VIP會員專屬福利',
        '系統維護/延遲補償',
        '直播抽獎/社群互動獎勵',
        '首充/滿額回饋',
        '客訴協調補償',
        '手動自訂原因'
    ];

    const currentTickets = user.freeDrawTickets || 0;
    const finalReason = reason === '手動自訂原因' ? (customReason.trim() || '管理員手動贈送') : reason;

    const handleConfirm = async () => {
        if (!firestore || ticketCount === 0) return;
        setIsProcessing(true);
        try {
            const userRef = doc(firestore, 'users', user.id);
            const updatedTotal = await runTransaction(firestore, async (tx) => {
                const snap = await tx.get(userRef);
                const liveTickets = Number(snap.data()?.freeDrawTickets || 0);
                const nextTotal = Math.max(0, liveTickets + ticketCount);
                tx.update(userRef, { freeDrawTickets: nextTotal });
                tx.set(doc(collection(firestore, 'transactions')), {
                    userId: user.id,
                    transactionType: 'GrantFreeTicket',
                    amount: nextTotal - liveTickets,
                    currency: 'free-ticket',
                    section: 'admin',
                    details: `管理員派發免費券: ${finalReason} (${ticketCount > 0 ? `+${ticketCount}` : ticketCount}張，現有: ${nextTotal}張)`,
                    transactionDate: serverTimestamp(),
                });
                return nextTotal;
            });

            toast({ 
                title: ticketCount > 0 ? '免費抽卡券已發放！🎟️' : '免費抽卡券已調整', 
                description: `已為會員「${user.username}」${ticketCount > 0 ? `發放 ${ticketCount} 張` : `扣除 ${Math.abs(ticketCount)} 張`}免費抽卡券（現持有: ${updatedTotal} 張）` 
            });
            onUpdate();
            setIsOpen(false);
            setTicketCount(1);
        } catch (e) {
            console.error(e);
            toast({ variant: 'destructive', title: '派發失敗', description: '請確認權限與網路連線後重試' });
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button 
                    variant="outline" 
                    size="sm" 
                    className="h-8 text-[10px] rounded-lg font-black bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 shadow-sm flex items-center gap-1 transition-all"
                >
                    <Ticket className="w-3 h-3 text-emerald-600" />
                    <span>贈免費券</span>
                </Button>
            </DialogTrigger>
            <DialogContent className="light w-[95vw] md:max-w-md max-h-[92vh] rounded-3xl bg-white shadow-2xl border-none p-0 flex flex-col overflow-hidden text-slate-900">
                <DialogTitle className="sr-only">派發活動免費抽卡券</DialogTitle>
                <DialogHeader className="p-6 md:p-8 pb-3 md:pb-4 text-center border-b border-emerald-100 bg-gradient-to-b from-emerald-50/80 to-white">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 border border-emerald-300 mx-auto flex items-center justify-center text-2xl shadow-inner mb-2">
                        🎟️
                    </div>
                    <DialogTitle className="text-lg md:text-xl font-black text-slate-900 tracking-tight">
                        發放活動免費抽卡券
                    </DialogTitle>
                    <p className="text-xs text-slate-500 font-bold mt-0.5">
                        目標會員：<span className="text-emerald-700 font-black">{user.username}</span> ({user.email})
                    </p>
                </DialogHeader>

                <div className="flex-1 overflow-hidden">
                    <ScrollArea className="h-full p-6 md:p-8">
                        <div className="space-y-6">
                            {/* 目前持有張數狀態 */}
                            <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200 flex items-center justify-between shadow-sm">
                                <div className="flex items-center gap-2.5">
                                    <Ticket className="w-6 h-6 text-emerald-600 shrink-0" />
                                    <div>
                                        <p className="text-xs font-black text-slate-800">目前持有票券</p>
                                        <p className="text-[10px] text-emerald-700 font-bold">可用於支援免費券抽卡之卡池</p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="text-2xl font-black font-code text-emerald-700">{currentTickets}</span>
                                    <span className="text-xs font-bold text-slate-500 ml-1">張</span>
                                </div>
                            </div>

                            {/* 快捷增減按鈕 */}
                            <div className="space-y-2">
                                <Label className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                                    快捷選擇發放張數
                                </Label>
                                <div className="grid grid-cols-6 gap-1.5">
                                    {[1, 2, 3, 5, 10, -1].map((val) => (
                                        <Button
                                            key={val}
                                            type="button"
                                            variant={ticketCount === val ? "default" : "outline"}
                                            size="sm"
                                            onClick={() => setTicketCount(val)}
                                            className={cn(
                                                "h-9 font-black text-xs rounded-xl transition-all",
                                                ticketCount === val 
                                                    ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-md" 
                                                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                                            )}
                                        >
                                            {val > 0 ? `+${val}` : val}
                                        </Button>
                                    ))}
                                </div>
                            </div>

                            {/* 自訂數量輸入框 */}
                            <div className="space-y-2">
                                <Label className="text-[10px] font-black uppercase text-slate-500 tracking-wider block text-center">
                                    調整張數 (輸入正數發放，負數扣除)
                                </Label>
                                <div className="relative max-w-[200px] mx-auto">
                                    <Input
                                        type="number"
                                        value={ticketCount || ''}
                                        onChange={(e) => setTicketCount(parseInt(e.target.value) || 0)}
                                        className="h-14 rounded-2xl text-2xl font-black text-center border-2 border-emerald-300 bg-white text-slate-900 focus-visible:ring-emerald-500 shadow-inner"
                                        placeholder="1"
                                    />
                                </div>
                                <p className="text-[11px] text-center text-slate-500 font-bold">
                                    調整後預計持有：
                                    <span className="font-black text-emerald-700 ml-1">
                                        {Math.max(0, currentTickets + ticketCount)} 張
                                    </span>
                                </p>
                            </div>

                            {/* 發放原因選單 */}
                            <div className="space-y-2">
                                <Label className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                                    發放原因 / 活動備註
                                </Label>
                                <Select value={reason} onValueChange={setReason}>
                                    <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200 font-bold text-xs">
                                        <SelectValue placeholder="選擇發放原因..." />
                                    </SelectTrigger>
                                    <SelectContent className="bg-white">
                                        {quickReasons.map(r => (
                                            <SelectItem key={r} value={r} className="font-bold text-xs">
                                                {r}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>

                                {reason === '手動自訂原因' && (
                                    <Input
                                        placeholder="請輸入自訂派發原因..."
                                        value={customReason}
                                        onChange={(e) => setCustomReason(e.target.value)}
                                        className="h-10 rounded-xl bg-white border-slate-200 font-bold text-xs mt-2"
                                    />
                                )}
                            </div>
                        </div>
                    </ScrollArea>
                </div>

                <DialogFooter className="p-6 md:p-8 border-t border-slate-100 bg-slate-50">
                    <Button 
                        onClick={handleConfirm} 
                        disabled={isProcessing || ticketCount === 0} 
                        className="w-full rounded-2xl h-12 sm:h-14 font-black bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xl hover:from-emerald-500 hover:to-teal-500 transition-all text-sm sm:text-base cursor-pointer"
                    >
                        {isProcessing ? (
                            <><Loader2 className="animate-spin mr-2 h-5 w-5" /> 處理中...</>
                        ) : (
                            <><Ticket className="mr-2 h-5 w-5" /> 確認發放 {ticketCount > 0 ? `+${ticketCount}` : ticketCount} 張免費券</>
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function BatchGrantFreeTicketsDialog({ onComplete }: { onComplete: () => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const [targetScope, setTargetScope] = useState<'all' | 'level' | 'tag' | 'users_only'>('all');
    const [selectedLevel, setSelectedLevel] = useState<string>('all');
    const [selectedTag, setSelectedTag] = useState<string>('');
    const [ticketCount, setTicketCount] = useState<number>(1);
    const [reason, setReason] = useState<string>('全服活動福利');
    const [isProcessing, setIsProcessing] = useState(false);
    const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);

    const firestore = useFirestore();
    const { toast } = useToast();

    const usersQuery = useMemoFirebase(() => {
        if (!firestore || !isOpen) return null;
        return query(collection(firestore, 'users'), limit(2000));
    }, [firestore, isOpen]);
    const { data: allUsers } = useRequest<UserProfile[]>(usersQuery);

    const targetUsers = useMemo(() => {
        if (!allUsers) return [];
        return allUsers.filter(u => {
            if (targetScope === 'users_only') return u.role !== 'admin';
            if (targetScope === 'level') {
                if (selectedLevel === 'all') return true;
                return u.userLevel === selectedLevel;
            }
            if (targetScope === 'tag') {
                if (!selectedTag.trim()) return true;
                return u.tags?.includes(selectedTag.trim());
            }
            return true;
        });
    }, [allUsers, targetScope, selectedLevel, selectedTag]);

    const handleBatchGrant = async () => {
        if (!firestore || targetUsers.length === 0 || ticketCount <= 0) return;
        setIsProcessing(true);
        setProgress({ current: 0, total: targetUsers.length });

        try {
            const chunkSize = 200;
            let processed = 0;

            for (let i = 0; i < targetUsers.length; i += chunkSize) {
                const chunk = targetUsers.slice(i, i + chunkSize);
                const batch = writeBatch(firestore);

                for (const u of chunk) {
                    const userRef = doc(firestore, 'users', u.id);
                    batch.update(userRef, { freeDrawTickets: increment(ticketCount) });

                    batch.set(doc(collection(firestore, 'transactions')), {
                        userId: u.id,
                        transactionType: 'BatchGrantFreeTicket',
                        amount: ticketCount,
                        currency: 'free-ticket',
                        section: 'admin',
                        details: `【全體/批次派發】免費抽卡券: ${reason} (+${ticketCount}張)`,
                        transactionDate: serverTimestamp()
                    });
                }

                await batch.commit();
                processed += chunk.length;
                setProgress({ current: processed, total: targetUsers.length });
            }

            toast({
                title: '批次派發成功！🎉',
                description: `已成功為 ${targetUsers.length} 位會員每人發送 ${ticketCount} 張免費抽卡券（共派發 ${targetUsers.length * ticketCount} 張）`
            });
            onComplete();
            setIsOpen(false);
            setProgress(null);
        } catch (error) {
            console.error(error);
            toast({ variant: 'destructive', title: '批次發放失敗', description: '部分會員可能未完成更新，請檢查紀錄' });
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button 
                    className="h-11 sm:h-12 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500 text-white font-black shadow-lg shadow-emerald-700/20 flex items-center gap-2 cursor-pointer transition-all active:scale-95 text-xs sm:text-sm"
                >
                    <Ticket className="w-4 h-4 text-amber-300" />
                    <span>🎟️ 批次 / 全站派發免費券</span>
                </Button>
            </DialogTrigger>
            <DialogContent className="light w-[95vw] md:max-w-lg max-h-[92vh] rounded-3xl bg-white shadow-2xl border-none p-0 flex flex-col overflow-hidden text-slate-900">
                <DialogTitle className="sr-only">批次派發免費抽卡券</DialogTitle>
                <DialogHeader className="p-6 text-center border-b border-emerald-100 bg-gradient-to-b from-emerald-50 to-white">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 border border-emerald-300 mx-auto flex items-center justify-center text-2xl shadow-inner mb-2">
                        🎁
                    </div>
                    <DialogTitle className="text-xl font-black text-slate-900 tracking-tight">
                        全站 / 批次派發活動免費券
                    </DialogTitle>
                    <p className="text-xs text-slate-500 font-bold mt-1">
                        一鍵向全體會員或指定等級/群組發送活動免費抽卡券
                    </p>
                </DialogHeader>

                <div className="flex-1 overflow-hidden">
                    <ScrollArea className="h-full p-6 space-y-5">
                        {/* 發送對象範圍 */}
                        <div className="space-y-2">
                            <Label className="text-xs font-black text-slate-700">1. 選擇發送對象範圍</Label>
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    type="button"
                                    variant={targetScope === 'all' ? "default" : "outline"}
                                    onClick={() => setTargetScope('all')}
                                    className={cn("h-10 text-xs font-bold rounded-xl", targetScope === 'all' ? "bg-emerald-700 text-white" : "border-slate-200 text-slate-700")}
                                >
                                    🌟 全體會員 ({allUsers?.length || 0}人)
                                </Button>
                                <Button
                                    type="button"
                                    variant={targetScope === 'users_only' ? "default" : "outline"}
                                    onClick={() => setTargetScope('users_only')}
                                    className={cn("h-10 text-xs font-bold rounded-xl", targetScope === 'users_only' ? "bg-emerald-700 text-white" : "border-slate-200 text-slate-700")}
                                >
                                    👤 僅一般玩家 (排除管理員)
                                </Button>
                                <Button
                                    type="button"
                                    variant={targetScope === 'level' ? "default" : "outline"}
                                    onClick={() => setTargetScope('level')}
                                    className={cn("h-10 text-xs font-bold rounded-xl", targetScope === 'level' ? "bg-emerald-700 text-white" : "border-slate-200 text-slate-700")}
                                >
                                    👑 依會員等級指定
                                </Button>
                                <Button
                                    type="button"
                                    variant={targetScope === 'tag' ? "default" : "outline"}
                                    onClick={() => setTargetScope('tag')}
                                    className={cn("h-10 text-xs font-bold rounded-xl", targetScope === 'tag' ? "bg-emerald-700 text-white" : "border-slate-200 text-slate-700")}
                                >
                                    🏷️ 依會員標籤指定
                                </Button>
                            </div>

                            {targetScope === 'level' && (
                                <div className="pt-2">
                                    <Select value={selectedLevel} onValueChange={setSelectedLevel}>
                                        <SelectTrigger className="h-10 rounded-xl bg-white border-slate-200 font-bold text-xs">
                                            <SelectValue placeholder="選擇目標等級..." />
                                        </SelectTrigger>
                                        <SelectContent className="bg-white">
                                            <SelectItem value="all">全部等級</SelectItem>
                                            <SelectItem value="新手收藏家">新手收藏家</SelectItem>
                                            <SelectItem value="進階收藏家">進階收藏家</SelectItem>
                                            <SelectItem value="資深收藏家">資深收藏家</SelectItem>
                                            <SelectItem value="卡牌大師">卡牌大師</SelectItem>
                                            <SelectItem value="殿堂級玩家">殿堂級玩家</SelectItem>
                                            <SelectItem value="傳奇收藏家">傳奇收藏家</SelectItem>
                                            <SelectItem value="P+卡神">P+卡神</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}

                            {targetScope === 'tag' && (
                                <div className="pt-2">
                                    <Input
                                        placeholder="輸入標籤名稱 (如: VIP, 大戶)..."
                                        value={selectedTag}
                                        onChange={e => setSelectedTag(e.target.value)}
                                        className="h-10 rounded-xl bg-white border-slate-200 font-bold text-xs"
                                    />
                                </div>
                            )}
                        </div>

                        {/* 每人派發張數 */}
                        <div className="space-y-2 pt-2">
                            <Label className="text-xs font-black text-slate-700">2. 每人派發張數</Label>
                            <div className="grid grid-cols-5 gap-1.5 mb-2">
                                {[1, 2, 3, 5, 10].map(cnt => (
                                    <Button
                                        key={cnt}
                                        type="button"
                                        variant={ticketCount === cnt ? "default" : "outline"}
                                        size="sm"
                                        onClick={() => setTicketCount(cnt)}
                                        className={cn("h-9 font-black text-xs rounded-xl", ticketCount === cnt ? "bg-emerald-600 text-white" : "border-slate-200 text-slate-700")}
                                    >
                                        {cnt} 張
                                    </Button>
                                ))}
                            </div>
                            <Input
                                type="number"
                                min={1}
                                max={100}
                                value={ticketCount || ''}
                                onChange={e => setTicketCount(Math.max(1, parseInt(e.target.value) || 1))}
                                className="h-11 rounded-xl text-center font-black text-base border-slate-200 bg-white"
                                placeholder="輸入張數..."
                            />
                        </div>

                        {/* 派發原因/活動名稱 */}
                        <div className="space-y-2 pt-2">
                            <Label className="text-xs font-black text-slate-700">3. 派發活動名稱 / 理由備註</Label>
                            <Input
                                value={reason}
                                onChange={e => setReason(e.target.value)}
                                placeholder="例：全服維護補償、春節狂歡贈禮..."
                                className="h-11 rounded-xl bg-white border-slate-200 font-bold text-xs"
                            />
                        </div>

                        {/* 即時預覽摘要卡片 */}
                        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-900 to-slate-900 text-white shadow-md space-y-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-300 font-bold">預計符合發放人數：</span>
                                <span className="font-mono font-black text-emerald-300 text-sm">{targetUsers.length} 位會員</span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-300 font-bold">每人發放：</span>
                                <span className="font-mono font-black text-amber-300 text-sm">{ticketCount} 張免費券</span>
                            </div>
                            <div className="border-t border-slate-700/80 pt-2 flex items-center justify-between text-xs">
                                <span className="text-slate-200 font-black">總計將發送免費券：</span>
                                <span className="font-mono font-black text-emerald-400 text-base">{targetUsers.length * ticketCount} 張</span>
                            </div>
                        </div>

                        {/* 進度條 */}
                        {progress && (
                            <div className="space-y-1.5 pt-2">
                                <div className="flex justify-between text-xs font-bold text-slate-600">
                                    <span>派發進度</span>
                                    <span>{progress.current} / {progress.total} 位</span>
                                </div>
                                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                                    <div 
                                        className="h-full bg-emerald-500 transition-all duration-300"
                                        style={{ width: `${(progress.current / (progress.total || 1)) * 100}%` }}
                                    />
                                </div>
                            </div>
                        )}
                    </ScrollArea>
                </div>

                <DialogFooter className="p-6 border-t border-slate-100 bg-slate-50">
                    <Button 
                        onClick={handleBatchGrant} 
                        disabled={isProcessing || targetUsers.length === 0 || ticketCount <= 0} 
                        className="w-full rounded-2xl h-12 sm:h-14 font-black bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500 text-white shadow-xl transition-all text-sm sm:text-base cursor-pointer"
                    >
                        {isProcessing ? (
                            <><Loader2 className="animate-spin mr-2 h-5 w-5" /> 正在批量發送中...</>
                        ) : (
                            <><Send className="mr-2 h-5 w-5" /> 確認執行批量派發 ({targetUsers.length} 人)</>
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function QuickGrantAdminDialog({ onUpdate }: { onUpdate: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [targetEmail, setTargetEmail] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const firestore = useFirestore();
  const { toast } = useToast();

  const handleGrant = async () => {
    if (!firestore || !targetEmail.trim()) return;
    const cleanEmail = targetEmail.trim().toLowerCase();
    setIsProcessing(true);
    try {
      const allModuleIds = PERMISSION_ITEMS.map(p => p.id);
      
      // 1. 查找是否已存在該 email 之 user 文件
      const q = query(collection(firestore, 'users'), where('email', '==', cleanEmail));
      const qSnap = await getDocs(q);
      
      const batch = writeBatch(firestore);
      let matchedUid = '';

      if (!qSnap.empty) {
        const uDoc = qSnap.docs[0];
        matchedUid = uDoc.id;
        batch.set(doc(firestore, 'users', matchedUid), {
          role: 'admin',
          isAdmin: true,
          permissions: allModuleIds,
          updatedAt: serverTimestamp()
        }, { merge: true });
        
        batch.set(doc(firestore, 'admins', matchedUid), {
          uid: matchedUid,
          email: cleanEmail,
          role: 'admin',
          isAdmin: true,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }

      // 2. 一併登記以 cleanEmail 為鍵之 admins 文件
      batch.set(doc(firestore, 'admins', cleanEmail), {
        email: cleanEmail,
        uid: matchedUid || cleanEmail,
        role: 'admin',
        isAdmin: true,
        updatedAt: serverTimestamp()
      }, { merge: true });

      await batch.commit();

      toast({
        title: '✅ 管理員授權成功',
        description: `已成功將「${cleanEmail}」設定為管理員並賦予全模組權限！`
      });
      setTargetEmail('');
      setIsOpen(false);
      onUpdate();
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '授權失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button className="h-11 sm:h-12 px-4 rounded-2xl font-black bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:to-indigo-500 text-white shadow-md flex items-center gap-2 cursor-pointer">
          <UserCheck className="w-4 h-4" />
          <span>指定新管理員 (依信箱)</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="light sm:max-w-md bg-white rounded-3xl p-6 text-slate-900 shadow-2xl border-none">
        <DialogHeader>
          <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500" />
            快速指定管理員
          </DialogTitle>
          <p className="text-xs text-slate-500 font-bold mt-1">
            輸入欲授權的 Google / 註冊信箱，系統將自動賦予全部 25 個後台管理模組權限與通行證。
          </p>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-black text-slate-700">管理員登入信箱 (Email)</Label>
            <Input
              placeholder="例: admin@example.com"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              className="h-11 rounded-xl border-slate-200 font-bold"
            />
          </div>
          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs font-medium space-y-1">
            <p className="font-bold">💡 權限開通說明：</p>
            <p>• 無論該帳號是否已在系統註冊，確認後皆會立即納入管理員清冊。</p>
            <p>• 該使用者登入後，無論手機或電腦皆能立即看到「管理後台」進入選項！</p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => setIsOpen(false)} className="rounded-xl font-bold border-slate-200">
            取消
          </Button>
          <Button 
            onClick={handleGrant} 
            disabled={isProcessing || !targetEmail.trim()} 
            className="rounded-xl font-black bg-slate-900 text-white hover:bg-slate-800"
          >
            {isProcessing ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <ShieldCheck className="w-4 h-4 text-amber-400 mr-1.5" />}
            確認授權為管理員
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function UsersAdminPage() {
  const firestore = useFirestore();
  const { user: currentUser } = useUser();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [isEventDispatchOpen, setIsEventDispatchOpen] = useState(false);
  const [isEventLogsOpen, setIsEventLogsOpen] = useState(false);
  const isSuperAdmin = isSuperAdminEmail(currentUser?.email);
  const [isSyncingAdmins, setIsSyncingAdmins] = useState(false);
  const [isSyncingMemberNos, setIsSyncingMemberNos] = useState(false);

  // 支援從其他後台頁面帶入 ?search=UID 或 ?q=關鍵字 深連結自動定位會員
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const initialSearch = params.get('search') || params.get('q');
    if (initialSearch) {
      setSearchTerm(initialSearch);
    }
  }, []);

  const handleSyncAllAdmins = async () => {
    if (!firestore) return;
    setIsSyncingAdmins(true);
    try {
      let count = 0;
      const allModuleIds = PERMISSION_ITEMS.map(p => p.id);
      let batch = writeBatch(firestore);
      let opsInBatch = 0;
      const flushBatchIfNeeded = async () => {
        if (opsInBatch >= 450) {
          await batch.commit();
          batch = writeBatch(firestore);
          opsInBatch = 0;
        }
      };

      // 全庫掃描：不受分頁 50 筆限制
      const [usersSnap, adminsSnap] = await Promise.all([
        getDocs(collection(firestore, 'users')),
        getDocs(collection(firestore, 'admins'))
      ]);
      
      const adminEmailsFromAdminsCol = new Set<string>();
      adminsSnap.forEach(d => {
        const data = d.data();
        if (data.email) adminEmailsFromAdminsCol.add(data.email.toLowerCase().trim());
        if (d.id.includes('@')) adminEmailsFromAdminsCol.add(d.id.toLowerCase().trim());
      });

      // 1. 先處理 admins 集合中的所有紀錄，確保全部擁有小寫 email 鍵值與完整 admin 標記（保留既有自訂模組權限）
      for (const d of adminsSnap.docs) {
        const data = d.data();
        const emailFromData = (data.email || (d.id.includes('@') ? d.id : '')).toLowerCase().trim();
        const customPermissions = Array.isArray(data.permissions) ? data.permissions : allModuleIds;
        if (emailFromData) {
          adminEmailsFromAdminsCol.add(emailFromData);
          batch.set(doc(firestore, 'admins', emailFromData), {
            email: emailFromData,
            uid: data.uid || (d.id.includes('@') ? '' : d.id),
            role: 'admin',
            isAdmin: true,
            permissions: customPermissions,
            updatedAt: serverTimestamp()
          }, { merge: true });
          opsInBatch++;
          await flushBatchIfNeeded();
        }
      }

      // 2. 遍歷全站使用者，凡符合信箱或 UID 或標記為管理員者，同步管理員身分並保留自訂權限
      for (const uDoc of usersSnap.docs) {
        const u = uDoc.data();
        const cleanEmail = u.email?.toLowerCase()?.trim() || '';
        const matchingAdminDoc = adminsSnap.docs.find(ad => ad.id === uDoc.id || ad.id.toLowerCase() === cleanEmail || ad.data()?.email?.toLowerCase()?.trim() === cleanEmail);
        const isAdm = 
          u.role?.toLowerCase() === 'admin' || 
          u.role?.toLowerCase() === 'superadmin' || 
          u.isAdmin === true || 
          isSuperAdminEmail(u.email) ||
          (cleanEmail && adminEmailsFromAdminsCol.has(cleanEmail)) ||
          Boolean(matchingAdminDoc);

        if (isAdm) {
          const userDocRef = doc(firestore, 'users', uDoc.id);
          const adminDocRef = doc(firestore, 'admins', uDoc.id);
          
          // 保留管理員已特別設定的授權，不強制重置
          const effectiveUserPermissions = Array.isArray(u.permissions) 
            ? u.permissions 
            : (matchingAdminDoc && Array.isArray(matchingAdminDoc.data()?.permissions) ? matchingAdminDoc.data().permissions : allModuleIds);

          batch.set(userDocRef, {
            role: 'admin',
            isAdmin: true,
            permissions: effectiveUserPermissions,
            updatedAt: serverTimestamp()
          }, { merge: true });
          opsInBatch++;

          batch.set(adminDocRef, {
            uid: uDoc.id,
            email: cleanEmail,
            username: u.username || '',
            role: 'admin',
            isAdmin: true,
            permissions: effectiveUserPermissions,
            updatedAt: serverTimestamp()
          }, { merge: true });
          opsInBatch++;

          if (cleanEmail) {
            batch.set(doc(firestore, 'admins', cleanEmail), {
              uid: uDoc.id,
              email: cleanEmail,
              username: u.username || '',
              role: 'admin',
              isAdmin: true,
              permissions: effectiveUserPermissions,
              updatedAt: serverTimestamp()
            }, { merge: true });
            opsInBatch++;
          }

          count++;
          await flushBatchIfNeeded();
        }
      }

      if (opsInBatch > 0) {
        await batch.commit();
      }
      toast({
        title: '✅ 全體管理員權限已修復同步',
        description: `已為全系統 ${count} 位管理員補齊全部 ${PERMISSION_ITEMS.length} 個後台模組授權並同步至安全清冊！`
      });
      forceRefetch?.();
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: '同步失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsSyncingAdmins(false);
    }
  };

  const usersQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'users'), limit(2000)) : null, [firestore]);
  const { data: users, isLoading, forceRefetch } = useRequest<UserProfile[]>(usersQuery);

  const poolsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'cardPools'), limit(200)) : null, [firestore]);
  const { data: allPools } = useRequest<any[]>(poolsQuery);

  const eventPoolOptions = useMemo(() => {
    if (!allPools) return [];
    return allPools.map(p => ({
      id: p.id,
      name: p.name,
      isEventPool: p.isEventPool,
      exclusiveTicketOnly: p.exclusiveTicketOnly,
      eventTicketName: p.eventTicketName,
    }));
  }, [allPools]);
  
  type SortKey = 'memberNo' | 'name' | 'level' | 'points' | 'bonusPoints' | 'tickets' | 'role';
  const [sortKey, setSortKey] = useState<SortKey>('memberNo');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [roleFilter, setRoleFilter] = useState<'all' | 'user' | 'admin' | 'hasAgent'>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');

  const handleHeaderSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const handleSyncMemberNumbers = async () => {
    if (!currentUser || isSyncingMemberNos) return;
    setIsSyncingMemberNos(true);
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/admin/users/sync-member-numbers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '同步會員編號失敗');
      }
      toast({
        title: '✅ 永久會員編號已同步完成',
        description: `共掃描 ${data.totalUsers} 位會員，本次新配發 ${data.newlyAssigned} 位、格式標準化 ${data.normalizedFormat} 位，目前最新編號至 ${formatMemberCode(data.lastMemberNumber) || '-'}。`,
      });
      forceRefetch?.();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '同步會員編號失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setIsSyncingMemberNos(false);
    }
  };

  // 優先使用資料庫永久編號 (memberNumber)；僅對尚未補寫的舊會員做暫時估算
  const { memberNumberMap, unassignedMemberCount } = useMemo(() => {
    const map = new Map<string, { num: number; code: string; persisted: boolean }>();
    if (!users) return { memberNumberMap: map, unassignedMemberCount: 0 };

    let maxPersisted = 0;
    const unassigned: UserProfile[] = [];

    for (const u of users) {
      const persistedNum = extractMemberNumber(u);
      if (persistedNum) {
        if (persistedNum > maxPersisted) maxPersisted = persistedNum;
        map.set(u.id, {
          num: persistedNum,
          code: formatMemberCode(persistedNum),
          persisted: true,
        });
      } else {
        unassigned.push(u);
      }
    }

    unassigned.sort((a, b) => {
      const timeA = toSafeDate(a.createdAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const timeB = toSafeDate(b.createdAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    });

    let cursor = maxPersisted;
    for (const u of unassigned) {
      cursor += 1;
      map.set(u.id, {
        num: cursor,
        code: formatMemberCode(cursor),
        persisted: false,
      });
    }

    return { memberNumberMap: map, unassignedMemberCount: unassigned.length };
  }, [users]);

  const getLevelRank = (level?: string) => {
    const idx = userLevels.findIndex(l => l.level === (level || '新手收藏家'));
    return idx >= 0 ? idx : 0;
  };

  const filteredUsers = useMemo(() => {
    if (!users) return [];
    const q = searchTerm.trim().toLowerCase();
    const numericQ = q.replace(/^(?:pc-|#)/, '').replace(/^0+(?=\d)/, '');

    const result = users.filter(u => {
      if (roleFilter === 'admin' && u.role !== 'admin') return false;
      if (roleFilter === 'user' && u.role === 'admin') return false;
      if (roleFilter === 'hasAgent' && !u.agentName) return false;
      if (levelFilter !== 'all' && (u.userLevel || '新手收藏家') !== levelFilter) return false;

      if (!q) return true;
      const memberInfo = memberNumberMap.get(u.id);
      const memberNo = memberInfo?.num;
      const formattedHash = memberNo ? formatMemberHash(memberNo).toLowerCase() : '';
      const formattedCode = memberInfo?.code ? memberInfo.code.toLowerCase() : '';
      return (
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        (u.agentName && u.agentName.toLowerCase().includes(q)) ||
        formattedHash.includes(q) ||
        formattedCode.includes(q) ||
        (memberNo !== undefined && numericQ.length > 0 && String(memberNo) === numericQ)
      );
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return result.sort((a, b) => {
      switch (sortKey) {
        case 'memberNo': {
          const numA = memberNumberMap.get(a.id)?.num ?? 0;
          const numB = memberNumberMap.get(b.id)?.num ?? 0;
          return (numA - numB) * dir;
        }
        case 'name': {
          const nameA = (a.username || a.email || '').toLowerCase();
          const nameB = (b.username || b.email || '').toLowerCase();
          return nameA.localeCompare(nameB, 'zh-Hant') * dir;
        }
        case 'level': {
          const rankDiff = getLevelRank(a.userLevel) - getLevelRank(b.userLevel);
          if (rankDiff !== 0) return rankDiff * dir;
          return ((a.points || 0) - (b.points || 0)) * dir;
        }
        case 'points':
          return ((a.points || 0) - (b.points || 0)) * dir;
        case 'bonusPoints':
          return ((a.bonusPoints || 0) - (b.bonusPoints || 0)) * dir;
        case 'tickets': {
          const tA = (a.freeDrawTickets || 0) + Object.values(a.eventPoolTickets || {}).reduce((s, v) => s + v, 0);
          const tB = (b.freeDrawTickets || 0) + Object.values(b.eventPoolTickets || {}).reduce((s, v) => s + v, 0);
          return (tA - tB) * dir;
        }
        case 'role': {
          const roleScore = (u: UserProfile) => (u.role === 'admin' ? 2 : u.agentName ? 1 : 0);
          const diff = roleScore(a) - roleScore(b);
          if (diff !== 0) return diff * dir;
          return (a.agentName || '').localeCompare(b.agentName || '', 'zh-Hant') * dir;
        }
        default:
          return 0;
      }
    });
  }, [users, searchTerm, roleFilter, levelFilter, sortKey, sortDir, memberNumberMap]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-70" />;
    return sortDir === 'asc'
      ? <ArrowUp className="w-3 h-3 text-amber-600" />
      : <ArrowDown className="w-3 h-3 text-amber-600" />;
  };

  const hasActiveFilters = roleFilter !== 'all' || levelFilter !== 'all' || sortKey !== 'memberNo' || sortDir !== 'desc' || Boolean(searchTerm.trim());

  return (
    <div className="space-y-6">
      {/* 頁面頂部標題與搜尋列 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div className="shrink-0">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight whitespace-nowrap">會員管理</h1>
            <Badge variant="secondary" className="font-bold text-xs bg-slate-100 text-slate-700 border-slate-200">
              共 {users?.length || 0} 位
            </Badge>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 font-bold whitespace-nowrap">
            查閱並管理全站會員資料、帳戶資產與活動抽卡券發放。
          </p>
        </div>

        {/* 搜尋框在右上角 */}
        <div className="relative w-full sm:w-80 lg:w-96 shrink-0">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input 
            placeholder="搜尋編號(PC-0001 / #0001)、名稱、Email、業務或 UID..." 
            className="pl-12 h-11 sm:h-12 bg-white border-slate-200 rounded-2xl shadow-xs font-bold text-slate-900 placeholder:text-slate-400" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
          />
        </div>
      </div>

      {/* 快捷操作功能列：支援 flex-wrap 自然換行，絕不擠壓標題 */}
      <div className="flex flex-wrap items-center gap-2.5 p-3.5 bg-slate-100/80 border border-slate-200 rounded-2xl">
        <div className="flex items-center gap-1.5 text-xs font-black text-slate-500 uppercase tracking-wider mr-1 shrink-0">
          <span>快捷操作</span>
          <span>:</span>
        </div>
        <Button
          onClick={() => setIsEventDispatchOpen(true)}
          className="h-10 sm:h-11 px-3.5 rounded-xl font-black bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 shadow-xs flex items-center gap-1.5 text-xs shrink-0"
        >
          <Ticket className="w-4 h-4" />
          <span>派發活動專屬券</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => setIsEventLogsOpen(true)}
          className="h-10 sm:h-11 px-3.5 rounded-xl font-bold border-purple-200 text-purple-900 bg-white hover:bg-purple-50 flex items-center gap-1.5 text-xs shrink-0"
        >
          <Clock className="w-4 h-4 text-purple-600" />
          <span>專屬券派發紀錄</span>
        </Button>
        <BatchGrantFreeTicketsDialog onComplete={() => forceRefetch?.()} />
        <Button
          type="button"
          variant="outline"
          disabled={isSyncingMemberNos}
          onClick={handleSyncMemberNumbers}
          className={cn(
            "h-10 sm:h-11 px-3.5 rounded-xl font-bold flex items-center gap-1.5 text-xs shrink-0",
            unassignedMemberCount > 0
              ? "border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
              : "border-slate-200 text-slate-700 bg-white hover:bg-slate-50"
          )}
          title="為尚未配發永久編號的會員依註冊順序一次補齊，已配號會員完全不變動"
        >
          {isSyncingMemberNos ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          )}
          <span>
            {unassignedMemberCount > 0
              ? `補齊永久編號 (${unassignedMemberCount})`
              : '檢查／同步永久編號'}
          </span>
        </Button>
      </div>

      {/* 篩選與排序列 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-500">
            <Filter className="w-3.5 h-3.5" />
            <span>篩選與排序</span>
          </div>
          <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as any)}>
            <SelectTrigger className="h-9 w-[125px] rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-800">
              <SelectValue placeholder="角色篩選" />
            </SelectTrigger>
            <SelectContent className="light rounded-xl">
              <SelectItem value="all" className="text-xs font-bold">全部角色</SelectItem>
              <SelectItem value="user" className="text-xs font-bold">一般會員</SelectItem>
              <SelectItem value="admin" className="text-xs font-bold">系統管理員</SelectItem>
              <SelectItem value="hasAgent" className="text-xs font-bold">已綁定業務</SelectItem>
            </SelectContent>
          </Select>
          <Select value={levelFilter} onValueChange={setLevelFilter}>
            <SelectTrigger className="h-9 w-[135px] rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-800">
              <SelectValue placeholder="等級篩選" />
            </SelectTrigger>
            <SelectContent className="light rounded-xl">
              <SelectItem value="all" className="text-xs font-bold">全部等級</SelectItem>
              {userLevels.map(l => (
                <SelectItem key={l.level} value={l.level} className="text-xs font-bold">
                  {l.level}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={`${sortKey}:${sortDir}`}
            onValueChange={(v) => {
              const [k, d] = v.split(':') as [SortKey, 'asc' | 'desc'];
              setSortKey(k);
              setSortDir(d);
            }}
          >
            <SelectTrigger className="h-9 w-[175px] rounded-xl bg-slate-50 border-slate-200 text-xs font-bold text-slate-800">
              <SelectValue placeholder="排序方式" />
            </SelectTrigger>
            <SelectContent className="light rounded-xl">
              <SelectItem value="memberNo:desc" className="text-xs font-bold">最新註冊（編號由大到小）</SelectItem>
              <SelectItem value="memberNo:asc" className="text-xs font-bold">最早註冊（#0001 起）</SelectItem>
              <SelectItem value="points:desc" className="text-xs font-bold">鑽石餘額：由高到低</SelectItem>
              <SelectItem value="points:asc" className="text-xs font-bold">鑽石餘額：由低到高</SelectItem>
              <SelectItem value="bonusPoints:desc" className="text-xs font-bold">P 點餘額：由高到低</SelectItem>
              <SelectItem value="tickets:desc" className="text-xs font-bold">抽卡券數：由多到少</SelectItem>
              <SelectItem value="level:desc" className="text-xs font-bold">等級稱號：由高到低</SelectItem>
              <SelectItem value="level:asc" className="text-xs font-bold">等級稱號：由低到高</SelectItem>
              <SelectItem value="role:desc" className="text-xs font-bold">系統角色：管理員優先</SelectItem>
              <SelectItem value="name:asc" className="text-xs font-bold">會員名稱：A → Z</SelectItem>
            </SelectContent>
          </Select>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchTerm('');
                setRoleFilter('all');
                setLevelFilter('all');
                setSortKey('memberNo');
                setSortDir('desc');
              }}
              className="h-9 px-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-900 gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重設</span>
            </Button>
          )}
        </div>
        <div className="text-xs font-bold text-slate-500 tabular-nums">
          顯示 <span className="text-slate-900 font-black">{filteredUsers.length}</span> / {users?.length || 0} 位會員
        </div>
      </div>

      <Card className="border-slate-200/90 shadow-xs overflow-hidden rounded-2xl bg-white">
        <div className="overflow-x-auto custom-scrollbar">
            <Table className="w-full min-w-[880px]">
            <TableHeader className="bg-slate-50">
                <TableRow className="border-b-slate-200">
                    <TableHead className="pl-4 pr-2 text-[11px] font-bold text-slate-600 py-3.5 whitespace-nowrap w-[108px]">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('memberNo')}
                          className="inline-flex items-center gap-1 hover:text-amber-700 transition-colors cursor-pointer select-none"
                          title="按會員編號／註冊日期排序"
                        >
                          <span>會員編號</span>
                          {renderSortIcon('memberNo')}
                        </button>
                    </TableHead>
                    <TableHead className="px-3 text-[11px] font-bold text-slate-600 py-3.5 min-w-[190px]">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('name')}
                          className="inline-flex items-center gap-1 hover:text-amber-700 transition-colors cursor-pointer select-none"
                          title="按會員名稱排序"
                        >
                          <span>會員資訊</span>
                          {renderSortIcon('name')}
                        </button>
                    </TableHead>
                    <TableHead className="px-3 text-[11px] font-bold text-slate-600 whitespace-nowrap w-[132px]">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('level')}
                            className="inline-flex items-center gap-0.5 hover:text-amber-700 transition-colors cursor-pointer select-none"
                            title="按會員等級高低排序"
                          >
                            <span>等級</span>
                            {renderSortIcon('level')}
                          </button>
                          <span className="text-slate-300">/</span>
                          <button
                            type="button"
                            onClick={() => handleHeaderSort('role')}
                            className="inline-flex items-center gap-0.5 hover:text-amber-700 transition-colors cursor-pointer select-none"
                            title="按系統角色排序"
                          >
                            <span>角色</span>
                            {renderSortIcon('role')}
                          </button>
                        </div>
                    </TableHead>
                    <TableHead className="px-3 text-[11px] font-bold text-slate-600 whitespace-nowrap w-[145px]">
                        <button
                          type="button"
                          onClick={() => handleHeaderSort('points')}
                          className="inline-flex items-center gap-1 hover:text-amber-700 transition-colors cursor-pointer select-none"
                          title="按鑽石餘額排序"
                        >
                          <span>帳戶資產</span>
                          {renderSortIcon('points')}
                        </button>
                    </TableHead>
                    <TableHead className="text-right pl-3 pr-4 text-[11px] font-bold text-slate-600 whitespace-nowrap">管理操作</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {isLoading ? Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={5} className="p-5"><Skeleton className="h-12 w-full rounded-xl" /></TableCell></TableRow>
                )) : filteredUsers.length > 0 ? filteredUsers.map((user) => {
                    const memberInfo = memberNumberMap.get(user.id);
                    const memberNo = memberInfo?.num;
                    const memberCode = memberInfo?.code || formatMemberCode(memberNo);
                    const isPersistedNo = Boolean(memberInfo?.persisted);
                    const joinedDate = toSafeDate(user.createdAt);
                    return (
                    <TableRow key={user.id} className={cn("hover:bg-slate-50/80 transition-colors border-b-slate-100", isSuperAdminEmail(user.email) && "bg-blue-50/40")}>
                    <TableCell className="pl-4 pr-2 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                            <span
                              className={cn(
                                "inline-flex items-center justify-center w-fit px-2 py-0.5 rounded-lg border font-mono tabular-nums text-xs font-black",
                                isPersistedNo
                                  ? "bg-amber-50 border-amber-200 text-amber-900"
                                  : "bg-slate-100 border-dashed border-slate-300 text-slate-600"
                              )}
                              title={isPersistedNo ? `永久固定會員編號 (${formatMemberHash(memberNo)})` : '尚未寫入資料庫，點擊上方「補齊永久編號」即可固定'}
                            >
                                {memberCode || formatMemberHash(memberNo)}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                {joinedDate ? format(joinedDate, 'yyyy/MM/dd') : '-'}
                            </span>
                        </div>
                    </TableCell>
                    <TableCell className="px-3 py-3.5 max-w-[240px]"><UserDetailsDialog user={user} /></TableCell>
                    <TableCell className="px-3 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        <Badge variant="outline" className="font-bold text-[10px] border-slate-200 text-slate-700 h-5 px-2 bg-white whitespace-nowrap inline-flex items-center justify-center shrink-0">
                          {user.userLevel || '新手收藏家'}
                        </Badge>
                        <div className="flex items-center gap-1 flex-wrap">
                          <Badge variant={user.role === 'admin' ? 'destructive' : 'secondary'} className={cn("text-[9px] uppercase font-black h-5 px-1.5 border-none", user.role === 'admin' ? "bg-red-600 text-white" : "bg-slate-100 text-slate-600")}>{user.role}</Badge>
                          {user.agentName && (
                            <Badge variant="outline" className="text-[9px] font-bold h-5 px-1.5 bg-sky-50 text-sky-700 border-sky-200 inline-flex items-center gap-0.5">
                              <Briefcase className="w-2.5 h-2.5 text-sky-600" />
                              {user.agentName}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-3.5 font-code whitespace-nowrap">
                        <div className="flex flex-col gap-0.5 tabular-nums">
                            <span className="flex items-center gap-1.5 text-sm font-black text-slate-900">{user.points?.toLocaleString() || 0} <Gem className="w-3.5 h-3.5 text-cyan-600" /></span>
                            <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700">{user.bonusPoints?.toLocaleString() || 0} <PPlusIcon className="w-3.5 h-3.5" /></span>
                            <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                {user.freeDrawTickets || 0} <Ticket className="w-3 h-3 text-emerald-600" />
                                <span className="text-[10px] text-emerald-600/80 font-semibold">免費券</span>
                            </span>
                            {user.eventPoolTickets && Object.values(user.eventPoolTickets).some(v => v > 0) && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 w-fit">
                                    活動券 {Object.values(user.eventPoolTickets).reduce((a, b) => a + b, 0)}
                                </span>
                            )}
                        </div>
                    </TableCell>
                    <TableCell className="text-right pl-2 pr-4 py-3.5">
                      <div className="flex justify-end gap-1.5 flex-wrap items-center max-w-[360px] ml-auto">
                        {isSuperAdmin && !isSuperAdminEmail(user.email) && (
                            <>
                                <ToggleRoleDialog user={user} onUpdate={() => forceRefetch?.()} />
                                {user.role === 'admin' && <ModifyPermissionsDialog user={user} onUpdate={() => forceRefetch?.()} />}
                                <AssignAgentDialog user={user} onUpdate={() => forceRefetch?.()} />
                            </>
                        )}
                        <GrantFreeTicketDialog user={user} onUpdate={() => forceRefetch?.()} />
                        <Link href={`/admin/marketing-emails?targetUser=${user.id}`}>
                            <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-indigo-200 text-indigo-600 hover:bg-indigo-50 hover:border-indigo-300 shadow-2xs flex items-center gap-1 cursor-pointer">
                                <Mail className="w-3 h-3" />
                                寄信
                            </Button>
                        </Link>
                        {(user.role === 'admin' || isSuperAdminEmail(user.email)) && (
                            <Link href={`/admin/activity-logs?admin=${encodeURIComponent(user.email || user.id)}`}>
                                <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 shadow-2xs flex items-center gap-1 cursor-pointer" title="查看此管理員的所有後台操作紀錄">
                                    <FileText className="w-3 h-3 text-amber-600" />
                                    操作紀錄
                                </Button>
                            </Link>
                        )}
                        <Link href={`/admin/login-logs?search=${encodeURIComponent(user.id)}`}>
                            <Button variant="outline" size="sm" className="h-8 text-[10px] rounded-lg font-black bg-white border-cyan-200 text-cyan-600 hover:bg-cyan-50 hover:border-cyan-300 shadow-2xs flex items-center gap-1 cursor-pointer" title="查看該玩家登入歷史紀錄">
                                <LogIn className="w-3 h-3" />
                                登入紀錄
                            </Button>
                        </Link>
                        <ModifyPointsDialog user={user} onUpdate={() => forceRefetch?.()} />
                      </div>
                    </TableCell>
                    </TableRow>
                    );
                }) : (
                    <TableRow>
                        <TableCell colSpan={5} className="py-20 text-center text-slate-400 font-bold text-sm">
                            查無符合條件的會員
                        </TableCell>
                    </TableRow>
                )}
            </TableBody>
            </Table>
        </div>
      </Card>

      {/* 🎟️ 派發活動專屬抽卡券 Dialog */}
      <EventTicketDispatchDialog
          open={isEventDispatchOpen}
          onOpenChange={setIsEventDispatchOpen}
          allPools={eventPoolOptions}
          onSuccess={() => forceRefetch?.()}
      />

      {/* 📋 全站活動專屬券派發紀錄 Dialog */}
      <Dialog open={isEventLogsOpen} onOpenChange={setIsEventLogsOpen}>
          <DialogContent className="max-w-4xl bg-slate-50 border-slate-200 p-6 rounded-3xl shadow-2xl max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                  <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
                      <Ticket className="w-5 h-5 text-amber-500" />
                      全站活動專屬抽卡券派發與稽核紀錄
                  </DialogTitle>
              </DialogHeader>
              <div className="pt-2">
                  <EventTicketDispatchLogs title="全站活動抽卡券派發與稽核記錄" />
              </div>
          </DialogContent>
      </Dialog>
    </div>
  );
}
