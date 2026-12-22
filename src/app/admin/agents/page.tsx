'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useCollection, useFirestore, useMemoFirebase, useUser, useRequest } from '@/firebase';
import { collection, query, where, orderBy, Timestamp, addDoc, doc, deleteDoc, updateDoc, limit } from '@/lib/audited-firestore';
import { isSuperAdminEmail } from '@/hooks/use-is-admin';
import { format, startOfMonth, endOfMonth, getYear, getMonth } from 'date-fns';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { UserPlus, Trash2, Briefcase, Handshake, Loader2, DollarSign, Users } from 'lucide-react';

const EmbeddedConsignmentTab = dynamic(() => import('../consignment/page'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> 正在載入寄售管理與電子合約中心...
    </div>
  ),
});

interface AgentDoc {
  id: string;
  name: string;
  contact?: string;
  defaultConsignmentRate?: number; // 預設寄售實領比例（0.01~1.0，例如 0.9 = 90%）
  contractStatus?: string;
  latestContractNo?: string;
  createdAt?: any;
}

interface DrawLog {
  id: string;
  poolId: string;
  agentId?: string;
  drawnAt?: any;
  cost?: number;
  count?: number;
  userId?: string;
}

const years = Array.from({ length: 5 }, (_, i) => getYear(new Date()) - i);
const months = Array.from({ length: 12 }, (_, i) => ({ value: i, label: `${i + 1}月` }));

export default function AgentsAdminPage() {
  const firestore = useFirestore();
  const { user: authUser } = useUser();
  const { toast } = useToast();
  const isSuperAdmin = isSuperAdminEmail(authUser?.email);

  const [activeMainTab, setActiveMainTab] = useState<'consignment' | 'agents'>('consignment');
  const [currentYear, setCurrentYear] = useState(getYear(new Date()).toString());
  const [currentMonth, setCurrentMonth] = useState(getMonth(new Date()).toString());

  // 新增業務彈窗
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentContact, setNewAgentContact] = useState('');
  const [newAgentRatePct, setNewAgentRatePct] = useState('90');
  const [isSavingAgent, setIsSavingAgent] = useState(false);

  const agentsQuery = useMemoFirebase(
    () => (firestore ? query(collection(firestore, 'agents')) : null),
    [firestore]
  );
  const { data: agents, isLoading: isLoadingAgents } = useCollection<AgentDoc>(agentsQuery);

  // 僅在切到「業務名單與業績」分頁時才查詢所選月份的抽卡 Log（使用單欄位 drawnAt 索引，精準不截斷）
  const drawLogsQuery = useMemoFirebase(() => {
    if (!firestore || activeMainTab !== 'agents') return null;
    const selectedDate = new Date(parseInt(currentYear, 10), parseInt(currentMonth, 10));
    const monthStart = startOfMonth(selectedDate);
    const monthEnd = endOfMonth(selectedDate);
    return query(
      collection(firestore, 'drawnCardLogs'),
      where('drawnAt', '>=', Timestamp.fromDate(monthStart)),
      where('drawnAt', '<=', Timestamp.fromDate(monthEnd)),
      orderBy('drawnAt', 'desc'),
      limit(3000)
    );
  }, [firestore, activeMainTab, currentYear, currentMonth]);
  const { data: drawLogs, isLoading: isLoadingLogs } = useRequest<DrawLog[]>(drawLogsQuery);

  const agentStats = useMemo(() => {
    const selectedDate = new Date(parseInt(currentYear, 10), parseInt(currentMonth, 10));
    const monthStart = startOfMonth(selectedDate);
    const monthEnd = endOfMonth(selectedDate);

    const map = new Map<string, { sales: number; draws: number; players: Set<string> }>();
    (agents || []).forEach((a) => {
      map.set(a.id, { sales: 0, draws: 0, players: new Set() });
    });

    (drawLogs || []).forEach((log) => {
      if (!log.agentId || !map.has(log.agentId)) return;
      const raw = log.drawnAt;
      if (!raw) return;
      const d =
        typeof raw?.toDate === 'function'
          ? raw.toDate()
          : typeof raw?.seconds === 'number'
          ? new Date(raw.seconds * 1000)
          : new Date(raw);
      if (Number.isNaN(d.getTime()) || d < monthStart || d > monthEnd) return;
      const entry = map.get(log.agentId)!;
      entry.sales += Number(log.cost || 0);
      entry.draws += Number(log.count || 1);
      if (log.userId) entry.players.add(log.userId);
    });

    return map;
  }, [agents, drawLogs, currentYear, currentMonth]);

  const handleAddAgent = async () => {
    if (!firestore || !newAgentName.trim()) {
      toast({ variant: 'destructive', title: '請輸入業務名稱' });
      return;
    }
    setIsSavingAgent(true);
    try {
      const parsedPct = Math.min(100, Math.max(1, Number(newAgentRatePct) || 90));
      await addDoc(collection(firestore, 'agents'), {
        name: newAgentName.trim(),
        contact: newAgentContact.trim(),
        defaultConsignmentRate: Math.round(parsedPct * 100) / 10000,
        createdAt: new Date().toISOString(),
      });
      setNewAgentName('');
      setNewAgentContact('');
      setNewAgentRatePct('90');
      setIsAddOpen(false);
      toast({ title: '已新增業務', description: `業務「${newAgentName.trim()}」（預設寄售 ${parsedPct}%）已建立。` });
    } catch (e: any) {
      toast({ variant: 'destructive', title: '新增失敗', description: e?.message || '請稍後再試' });
    } finally {
      setIsSavingAgent(false);
    }
  };

  const handleUpdateAgentRate = async (agent: AgentDoc) => {
    if (!firestore) return;
    const curPct = Math.round(((agent.defaultConsignmentRate ?? 0.9) * 100) * 10) / 10;
    const raw = window.prompt(`設定「${agent.name}」的預設寄售實領比例（%），範圍 1～100：\n（之後每張卡仍可單獨覆寫）`, String(curPct));
    if (raw === null) return;
    const pct = Number(raw);
    if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
      toast({ variant: 'destructive', title: '比例格式錯誤', description: '請輸入 1 到 100 之間的數字。' });
      return;
    }
    try {
      await updateDoc(doc(firestore, 'agents', agent.id), {
        defaultConsignmentRate: Math.round(pct * 100) / 10000,
      });
      toast({ title: '已更新預設寄售比例', description: `「${agent.name}」預設寄售比例已更新為 ${pct}%` });
    } catch (e: any) {
      toast({ variant: 'destructive', title: '更新失敗', description: e?.message || '請稍後再試' });
    }
  };

  const handleDeleteAgent = async (agent: AgentDoc) => {
    if (!firestore || !isSuperAdmin) return;
    if (!window.confirm(`確定要刪除業務「${agent.name}」嗎？此動作無法復原。`)) return;
    try {
      await deleteDoc(doc(firestore, 'agents', agent.id));
      toast({ title: '已刪除業務' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: '刪除失敗', description: e?.message || '請稍後再試' });
    }
  };

  return (
    <div className="space-y-5">
      <Tabs
        value={activeMainTab}
        onValueChange={(v) => setActiveMainTab(v as 'consignment' | 'agents')}
        className="space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 flex items-center gap-2">
              <Briefcase className="h-6 w-6 text-amber-600" />
              業務專區
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              集中管理合作寄售分潤、平板電子合約、業務名單與月度推廣業績。
            </p>
          </div>

          <TabsList className="bg-slate-100 p-1 rounded-xl h-11 w-fit flex gap-1">
            <TabsTrigger value="consignment" className="rounded-lg px-5 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
              <Handshake className="h-3.5 w-3.5 text-amber-600" />
              <span>寄售管理與電子合約</span>
            </TabsTrigger>
            <TabsTrigger value="agents" className="rounded-lg px-5 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
              <Users className="h-3.5 w-3.5 text-slate-600" />
              <span>業務名單與業績 ({agents?.length ?? 0})</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 分頁 1：寄售管理與平板電子合約 */}
        <TabsContent value="consignment" className="mt-0">
          <div className="-mx-2 sm:mx-0 rounded-2xl overflow-hidden">
            <EmbeddedConsignmentTab />
          </div>
        </TabsContent>

        {/* 分頁 2：業務名單與月度抽卡業績 */}
        <TabsContent value="agents" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Select value={currentYear} onValueChange={setCurrentYear}>
                <SelectTrigger className="w-[110px] bg-white border-slate-200 font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map((y) => (
                    <SelectItem key={y} value={y.toString()} className="font-bold">
                      {y}年
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={currentMonth} onValueChange={setCurrentMonth}>
                <SelectTrigger className="w-[100px] bg-white border-slate-200 font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {months.map((m) => (
                    <SelectItem key={m.value} value={m.value.toString()} className="font-bold">
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
              <DialogTrigger asChild>
                <Button className="bg-slate-900 text-white font-bold rounded-xl cursor-pointer">
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  新增業務
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md bg-white text-slate-900 rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="font-black">新增業務 / 合作夥伴</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-600">業務／卡商名稱 *</Label>
                    <Input
                      value={newAgentName}
                      onChange={(e) => setNewAgentName(e.target.value)}
                      placeholder="例如：阿明卡店 / 小陳"
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-600">聯絡電話 / LINE（選填）</Label>
                    <Input
                      value={newAgentContact}
                      onChange={(e) => setNewAgentContact(e.target.value)}
                      placeholder="方便對帳聯絡"
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-600">預設寄售實領比例（%，每張卡日後仍可單獨調整）</Label>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      step={0.5}
                      value={newAgentRatePct}
                      onChange={(e) => setNewAgentRatePct(e.target.value)}
                      placeholder="例如：90、85、80"
                      className="h-11 rounded-xl font-mono font-bold"
                    />
                  </div>
                  <Button
                    onClick={handleAddAgent}
                    disabled={isSavingAgent}
                    className="w-full h-11 rounded-xl bg-slate-900 text-white font-bold cursor-pointer"
                  >
                    {isSavingAgent ? <Loader2 className="h-4 w-4 animate-spin" /> : '確認新增'}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <Card className="border-slate-200 shadow-sm bg-white rounded-2xl overflow-hidden">
            <CardHeader className="border-b border-slate-100">
              <CardTitle className="text-base font-black flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-emerald-600" />
                業務名單與當月卡池業績（{currentYear}年{Number(currentMonth) + 1}月）
              </CardTitle>
              <CardDescription className="text-xs">
                寄售 90% 貨款與電子合約請切換至上方「寄售管理與電子合約」分頁操作。
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="pl-6 font-bold">業務名稱</TableHead>
                    <TableHead className="font-bold">聯絡方式</TableHead>
                    <TableHead className="font-bold">預設寄售 %</TableHead>
                    <TableHead className="font-bold">電子合約狀態</TableHead>
                    <TableHead className="text-right font-bold">當月抽數</TableHead>
                    <TableHead className="text-right font-bold">活躍玩家</TableHead>
                    <TableHead className="text-right font-bold">當月抽卡業績</TableHead>
                    <TableHead className="text-right pr-6 font-bold">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingAgents || isLoadingLogs ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={8} className="p-4">
                          <Skeleton className="h-8 w-full rounded-lg" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : !agents || agents.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-12 text-center text-xs text-slate-400">
                        尚未建立任何業務，請點擊右上角「新增業務」。
                      </TableCell>
                    </TableRow>
                  ) : (
                    agents.map((agent) => {
                      const st = agentStats.get(agent.id) || { sales: 0, draws: 0, players: new Set() };
                      return (
                        <TableRow key={agent.id} className="hover:bg-slate-50/70">
                          <TableCell className="pl-6 font-bold text-slate-900">👤 {agent.name}</TableCell>
                          <TableCell className="text-xs text-slate-500">{agent.contact || '—'}</TableCell>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => handleUpdateAgentRate(agent)}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 text-xs font-mono font-black text-amber-800 cursor-pointer transition tabular-nums"
                              title="點擊修改此業務的預設寄售實領比例"
                            >
                              {Math.round(((agent.defaultConsignmentRate ?? 0.9) * 100) * 10) / 10}% ✎
                            </button>
                          </TableCell>
                          <TableCell>
                            {agent.contractStatus === 'signed' ? (
                              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                                ✅ 已簽署 ({agent.latestContractNo || '電子約'})
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-slate-400 text-[10px]">
                                尚未簽約
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold tabular-nums">
                            {st.draws.toLocaleString()}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {st.players.size}
                          </TableCell>
                          <TableCell className="text-right font-mono font-black text-emerald-700 tabular-nums">
                            {st.sales.toLocaleString()} 💎
                          </TableCell>
                          <TableCell className="text-right pr-6">
                            {isSuperAdmin && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteAgent(agent)}
                                className="h-8 w-8 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
