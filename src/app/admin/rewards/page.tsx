'use client';

import { useState, useEffect, useRef, ChangeEvent } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useDoc, useStorage } from '@/firebase';
import { collection, addDoc, updateDoc, doc, query, where, limit, deleteDoc, orderBy, setDoc } from '@/lib/audited-firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, CalendarCheck, Trophy, PlusCircle, Trash2, Edit } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { SafeImage } from '@/components/safe-image';
import type { DailyMission } from '@/types/missions';
import type { SystemConfig, LevelBenefit } from '@/types/system';
import { PPlusIcon } from '@/components/icons';
import { DEFAULT_BONUS_EVENT, isBonusEventActive, isBonusEventExpired, type BonusEventConfig } from '@/lib/bonus-event';
import { Flame, Sparkles } from 'lucide-react';

const DEFAULT_LEVELS: LevelBenefit[] = [
    { level: '新手收藏家', threshold: 0, freeShipping: false, depositBonus: 0, cashbackRate: 0 },
    { level: '進階收藏家', threshold: 15000, freeShipping: false, depositBonus: 0, cashbackRate: 1 },
    { level: '資深收藏家', threshold: 50000, freeShipping: false, depositBonus: 0, cashbackRate: 1.5 },
    { level: '卡牌大師', threshold: 100000, freeShipping: false, depositBonus: 0, cashbackRate: 2 },
    { level: '殿堂級玩家', threshold: 500000, freeShipping: false, depositBonus: 0, cashbackRate: 4 },
    { level: '傳奇收藏家', threshold: 1000000, freeShipping: false, depositBonus: 0, cashbackRate: 5 },
    { level: 'P+卡神', threshold: 2000000, freeShipping: false, depositBonus: 0, cashbackRate: 10 },
];

interface RedemptionItem {
    id: string;
    name: string;
    description: string;
    points: number;
    imageUrl: string;
    isActive: boolean;
    order: number;
}

const defaultItem: Omit<RedemptionItem, 'id'> = {
    name: '',
    description: '',
    points: 1000,
    imageUrl: '',
    isActive: true,
    order: 0,
};

export default function RewardsAdminPage() {
  const firestore = useFirestore();
  const storage = useStorage();
  const { toast } = useToast();

  const [isProcessing, setIsProcessing] = useState(false);
  const [checkInPoints, setCheckInPoints] = useState<number>(10);
  const [isCheckInActive, setIsCheckInActive] = useState<boolean>(true);
  const [checkInId, setCheckInId] = useState<string | null>(null);
  const [levelBenefits, setLevelBenefits] = useState<LevelBenefit[]>(DEFAULT_LEVELS);

  const [isRedeemDialogOpen, setIsRedeemDialogOpen] = useState(false);
  const [currentRedeem, setCurrentRedeem] = useState<Partial<RedemptionItem>>({ name: '', points: 1000, isActive: true });
  const [isRedeemEditMode, setIsRedeemEditMode] = useState(false);
  const [redeemFile, setRedeemFile] = useState<File | null>(null);
  const [redeemPreview, setRedeemPreview] = useState<string | null>(null);
  const [redeemProgress, setRedeemUploadProgress] = useState<number | null>(null);

  const missionsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'dailyMissions'), where('type', '==', 'login'), limit(1)) : null, [firestore]);
  const { data: missions } = useCollection<DailyMission>(missionsQuery);
  
  const systemConfigRef = useMemoFirebase(() => firestore ? doc(firestore, 'systemConfig', 'main') : null, [firestore]);
  const { data: systemConfig } = useDoc<SystemConfig>(systemConfigRef);
  
  const redemptionsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'redemptionItems'), orderBy('order', 'asc')) : null, [firestore]);
  const { data: redemptionItems, isLoading: isLoadingRedemptions } = useCollection<RedemptionItem>(redemptionsQuery);

  useEffect(() => { if (missions?.[0]) { setCheckInPoints(missions[0].rewardPoints); setIsCheckInActive(missions[0].isActive); setCheckInId(missions[0].id); } }, [missions]);
  useEffect(() => { if (systemConfig) setLevelBenefits(DEFAULT_LEVELS.map(def => ({ ...def, ...(systemConfig.levelBenefits?.find(b => b.level === def.level) || {}) }))); }, [systemConfig]);

  // 🔥 紅利加倍活動設定
  const [bonusEvent, setBonusEvent] = useState<BonusEventConfig>(DEFAULT_BONUS_EVENT);
  const autoClosedExpiredRef = useRef(false);

  useEffect(() => {
    const event = systemConfig?.bonusEvent;
    if (event) {
      const merged: BonusEventConfig = {
        ...DEFAULT_BONUS_EVENT,
        ...event,
        targets: {
          ...DEFAULT_BONUS_EVENT.targets,
          ...(event.targets || {})
        }
      };

      if (merged.isActive !== false && isBonusEventExpired(merged)) {
        const closedEvent: BonusEventConfig = { ...merged, isActive: false };
        setBonusEvent(closedEvent);
        if (!autoClosedExpiredRef.current && systemConfigRef) {
          autoClosedExpiredRef.current = true;
          setDoc(systemConfigRef, { bonusEvent: closedEvent }, { merge: true }).catch(() => {});
          toast({
            title: '⏰ 紅利加倍活動已到期',
            description: '活動結束日期已過，系統已自動關閉活動總開關。'
          });
        }
      } else {
        setBonusEvent(merged);
      }
    }
  }, [systemConfig, systemConfigRef, toast]);

  const handleSaveBonusEvent = async () => {
    if (!firestore || !systemConfigRef) return;
    setIsProcessing(true);
    try {
      const expired = isBonusEventExpired(bonusEvent);
      const payload: BonusEventConfig =
        bonusEvent.isActive && expired
          ? { ...bonusEvent, isActive: false }
          : bonusEvent;

      if (payload !== bonusEvent) {
        setBonusEvent(payload);
      }

      await setDoc(systemConfigRef, { bonusEvent: payload }, { merge: true });
      if (bonusEvent.isActive && expired) {
        toast({
          title: '⏰ 活動結束日期已過期',
          description: '已儲存設定並自動關閉活動總開關。'
        });
      } else {
        toast({ title: '🔥 紅利加倍活動設定已儲存', description: '前台加倍倍率與活動橫幅已即時更新生效！' });
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: '儲存失敗', description: e.message || '請稍後再試' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveCheckIn = async () => {
    if (!firestore) return;
    setIsProcessing(true);
    try {
      if (checkInId) await updateDoc(doc(firestore, 'dailyMissions', checkInId), { rewardPoints: Number(checkInPoints), isActive: isCheckInActive });
      else await addDoc(collection(firestore, 'dailyMissions'), { type: 'login', title: '每日簽到', rewardPoints: Number(checkInPoints), isActive: isCheckInActive });
      toast({ title: '已儲存' });
    } catch (e) {
      console.error(e);
      toast({ variant: 'destructive' });
    } finally { setIsProcessing(false); }
  };

  const handleRedeemAddNew = () => {
    setCurrentRedeem({ ...defaultItem, order: (redemptionItems?.length || 0) + 1 });
    setRedeemPreview(null);
    setRedeemFile(null);
    setIsRedeemEditMode(false);
    setIsRedeemDialogOpen(true);
  };

  const handleRedeemEdit = (item: RedemptionItem) => {
    setCurrentRedeem(item);
    setRedeemFile(null);
    setRedeemPreview(item.imageUrl);
    setIsRedeemEditMode(true);
    setIsRedeemDialogOpen(true);
  };

  const handleRedeemFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setRedeemFile(file);
      setRedeemPreview(prev => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
    }
  };

  const handleSaveRedemption = async () => {
    if (!firestore || !currentRedeem.name) return;
    setIsProcessing(true);
    try {
        let finalUrl = currentRedeem.imageUrl || '';
        if (redeemFile && storage) {
            setRedeemUploadProgress(0);
            const fileRef = ref(storage, `P-Carder/redemptions/${uuidv4()}`);
            const uploadTask = uploadBytesResumable(fileRef, redeemFile);
            finalUrl = await new Promise((resolve, reject) => {
                uploadTask.on('state_changed', (s) => setRedeemUploadProgress((s.bytesTransferred / s.totalBytes) * 100), reject, () => getDownloadURL(uploadTask.snapshot.ref).then(resolve).catch(reject));
            });
        }
        const { id: _ignoredId, ...redeemRest } = currentRedeem;
        const data = { ...redeemRest, imageUrl: finalUrl, points: Math.max(0, Number(currentRedeem.points || 0)), order: Number(currentRedeem.order || 0) };
        if (isRedeemEditMode && currentRedeem.id) await updateDoc(doc(firestore, 'redemptionItems', currentRedeem.id), data);
        else await addDoc(collection(firestore, 'redemptionItems'), data);
        setRedeemFile(null);
        setIsRedeemDialogOpen(false); setRedeemUploadProgress(null);
        toast({ title: '成功' });
    } catch (e) {
        console.error(e);
        toast({ variant: "destructive", title: "儲存失敗", description: "請稍後再試。" });
    } finally { setIsProcessing(false); }
  };

  return (
    <div className="space-y-8 text-slate-900">
      <h1 className="text-3xl font-black tracking-tight">會員回饋管理</h1>

      <Tabs defaultValue="checkin" className="space-y-6">
        <TabsList className="bg-slate-100 p-1 rounded-xl h-12 w-fit">
            <TabsTrigger value="checkin" className="rounded-lg px-6 font-bold text-xs">簽到設定</TabsTrigger>
            <TabsTrigger value="bonusEvent" className="rounded-lg px-6 font-bold text-xs flex items-center gap-1.5 text-amber-600 data-[state=active]:text-amber-700">
                <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>🔥 紅利加倍活動</span>
            </TabsTrigger>
            <TabsTrigger value="levels" className="rounded-lg px-6 font-bold text-xs">等級權益</TabsTrigger>
            <TabsTrigger value="redemptions" className="rounded-lg px-6 font-bold text-xs">紅利兌換</TabsTrigger>
        </TabsList>

        <TabsContent value="checkin">
            <Card className="border-slate-200 shadow-sm max-w-md bg-white">
                <CardHeader><CardTitle className="text-lg flex items-center gap-2 text-slate-900"><CalendarCheck className="h-5 w-5 text-slate-400" /> 簽到獎勵</CardTitle></CardHeader>
                <CardContent className="space-y-6">
                    <div className="space-y-2">
                        <Label className="text-xs font-bold text-slate-500">每日獲得點數 (P)</Label>
                        <div className="relative">
                            <PPlusIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4" />
                            <Input type="number" value={checkInPoints} onChange={e => setCheckInPoints(Number(e.target.value))} className="h-12 pl-10 border-slate-200 font-bold bg-white text-slate-900" />
                        </div>
                        {isBonusEventActive(bonusEvent) && (bonusEvent?.targets?.checkIn ?? true) && (
                            <p className="text-xs text-amber-600 font-medium bg-amber-50 border border-amber-200/60 rounded-lg p-2.5">
                                🔥 <strong>紅利加倍活動生效中</strong>：前台實際發放 <span className="font-bold font-mono text-amber-700">{Math.round(checkInPoints * (bonusEvent.multiplier || 1))}</span> 點（含 {bonusEvent.multiplier || 1}X 加倍）
                            </p>
                        )}
                    </div>
                    <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100"><Label className="font-bold">功能啟用</Label><Switch checked={isCheckInActive} onCheckedChange={setIsCheckInActive} /></div>
                    <Button onClick={handleSaveCheckIn} className="w-full h-12 rounded-xl bg-slate-900 text-white font-bold" disabled={isProcessing}>{isProcessing ? <Loader2 className="animate-spin h-4 w-4"/> : '儲存設定'}</Button>
                </CardContent>
            </Card>
        </TabsContent>

        <TabsContent value="bonusEvent">
            <Card className="border-slate-200 shadow-sm max-w-2xl bg-white">
                <CardHeader>
                    <CardTitle className="text-lg flex items-center justify-between text-slate-900">
                        <span className="flex items-center gap-2">
                            <Flame className="h-5 w-5 text-amber-500 fill-amber-500" /> 
                            <span>紅利加倍活動設定</span>
                        </span>
                        <div className="flex items-center gap-2">
                            {isBonusEventExpired(bonusEvent) && (
                                <span className="text-[11px] font-bold text-rose-500 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                                    已到期自動關閉
                                </span>
                            )}
                            <span className="text-xs font-bold text-slate-500">活動總開關</span>
                            <Switch 
                                checked={bonusEvent.isActive} 
                                onCheckedChange={(v) => setBonusEvent(prev => ({ ...prev, isActive: v }))} 
                            />
                        </div>
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                    {/* 活動加倍倍率 */}
                    <div className="space-y-2">
                        <Label className="text-xs font-bold text-slate-500">加倍倍率 (例如：1.5 代表 1.5X，2 代表 2X 雙倍，3 代表 3X)</Label>
                        <div className="flex items-center gap-3">
                            <Input 
                                type="number" 
                                min={1} 
                                max={10} 
                                step="0.1"
                                value={bonusEvent.multiplier} 
                                onChange={e => setBonusEvent(prev => ({ ...prev, multiplier: Math.max(1, Number(e.target.value)) }))} 
                                className="h-12 w-32 border-slate-200 font-bold bg-white text-slate-900 text-center text-lg" 
                            />
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {[1.5, 2, 3, 5].map(m => (
                                    <Button
                                        key={m}
                                        type="button"
                                        size="sm"
                                        variant={bonusEvent.multiplier === m ? 'default' : 'outline'}
                                        onClick={() => setBonusEvent(prev => ({ ...prev, multiplier: m }))}
                                        className="h-9 px-3 rounded-lg font-black text-xs"
                                    >
                                        {m}X 加倍
                                    </Button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* 活動文案 */}
                    <div className="space-y-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-500">活動主標題 (前台橫幅展示)</Label>
                            <Input 
                                value={bonusEvent.title} 
                                onChange={e => setBonusEvent(prev => ({ ...prev, title: e.target.value }))} 
                                className="h-11 border-slate-200 font-bold bg-white text-slate-900" 
                                placeholder="例如：🔥 全站紅利 2X 狂歡狂飆週"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-500">活動副標說明</Label>
                            <Textarea 
                                value={bonusEvent.subtitle} 
                                onChange={e => setBonusEvent(prev => ({ ...prev, subtitle: e.target.value }))} 
                                className="border-slate-200 font-medium bg-white text-slate-900 text-xs min-h-[60px]" 
                                placeholder="例如：每日簽到紅利 2 倍、儲值回饋 2 倍、卡片回收享雙倍 P+ 點數！"
                            />
                        </div>
                    </div>

                    {/* 起訖日期 */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-500">活動開始日期 (YYYY-MM-DD)</Label>
                            <Input 
                                type="date"
                                value={bonusEvent.startDate || ''} 
                                onChange={e => setBonusEvent(prev => ({ ...prev, startDate: e.target.value }))} 
                                className="h-11 border-slate-200 font-mono font-bold bg-white text-slate-900 text-xs" 
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-500">活動結束日期 (YYYY-MM-DD)</Label>
                            <Input 
                                type="date"
                                value={bonusEvent.endDate || ''} 
                                onChange={e => setBonusEvent(prev => ({ ...prev, endDate: e.target.value }))} 
                                className="h-11 border-slate-200 font-mono font-bold bg-white text-slate-900 text-xs" 
                            />
                        </div>
                    </div>

                    {/* 加倍適用的項目開關 */}
                    <div className="space-y-2.5">
                        <Label className="text-xs font-bold text-slate-500">加倍項目配置</Label>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                <span className="font-bold text-slate-700">每日簽到加倍</span>
                                <Switch 
                                    checked={bonusEvent.targets?.checkIn ?? true} 
                                    onCheckedChange={v => setBonusEvent(prev => ({ ...prev, targets: { ...prev.targets, checkIn: v } }))} 
                                />
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                <span className="font-bold text-slate-700">儲值贈點加倍</span>
                                <Switch 
                                    checked={bonusEvent.targets?.purchase ?? true} 
                                    onCheckedChange={v => setBonusEvent(prev => ({ ...prev, targets: { ...prev.targets, purchase: v } }))} 
                                />
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                <span className="font-bold text-slate-700">卡片回收熔煉加倍</span>
                                <Switch 
                                    checked={bonusEvent.targets?.recycling ?? true} 
                                    onCheckedChange={v => setBonusEvent(prev => ({ ...prev, targets: { ...prev.targets, recycling: v } }))} 
                                />
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                <span className="font-bold text-slate-700">抽卡紅利賞加倍</span>
                                <Switch 
                                    checked={bonusEvent.targets?.drawBonus ?? true} 
                                    onCheckedChange={v => setBonusEvent(prev => ({ ...prev, targets: { ...prev.targets, drawBonus: v } }))} 
                                />
                            </div>
                        </div>
                    </div>

                    <Button 
                        onClick={handleSaveBonusEvent} 
                        className="w-full h-12 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold text-sm shadow-md" 
                        disabled={isProcessing}
                    >
                        {isProcessing ? <Loader2 className="animate-spin h-4 w-4 mr-2"/> : <Flame className="w-4 h-4 mr-2 fill-white" />}
                        儲存並即時發布紅利加倍活動
                    </Button>
                </CardContent>
            </Card>
        </TabsContent>

        <TabsContent value="levels">
            <Card className="border-slate-200 shadow-sm bg-white">
                <CardHeader className="flex flex-row justify-between items-center"><CardTitle className="text-lg flex items-center gap-2"><Trophy className="h-5 w-5 text-slate-400" /> 等級權益矩陣</CardTitle><Button onClick={async () => {
                    if (!systemConfigRef) return;
                    const sanitized = levelBenefits.map(lb => ({
                        ...lb,
                        threshold: Math.max(0, Number.isFinite(Number(lb.threshold)) ? Number(lb.threshold) : 0),
                        cashbackRate: Math.max(0, Number.isFinite(Number(lb.cashbackRate)) ? Number(lb.cashbackRate) : 0),
                        depositBonus: Math.max(0, Number.isFinite(Number(lb.depositBonus)) ? Number(lb.depositBonus) : 0),
                        freeShipping: Boolean(lb.freeShipping),
                    }));
                    setIsProcessing(true);
                    try {
                        await setDoc(systemConfigRef, { levelBenefits: sanitized }, { merge: true });
                        setLevelBenefits(sanitized);
                        toast({ title: '已更新', description: '會員等級權益已同步至前後台。' });
                    } catch (e) {
                        console.error(e);
                        toast({ variant: 'destructive', title: '更新失敗', description: '請稍後再試。' });
                    } finally {
                        setIsProcessing(false);
                    }
                }} disabled={isProcessing} className="bg-slate-900 text-white font-bold h-10 px-6">確認更新</Button></CardHeader>
                <CardContent className="p-0">
                    <Table>
                        <TableHeader className="bg-slate-50"><TableRow><TableHead className="pl-8">等級名稱</TableHead><TableHead>門檻 (💎)</TableHead><TableHead>免運</TableHead><TableHead>回饋 (%)</TableHead><TableHead className="pr-8">儲值加碼 (%)</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {levelBenefits.map((lb, i) => (
                                <TableRow key={lb.level} className="border-slate-100">
                                    <TableCell className="pl-8 font-bold text-slate-900">{lb.level}</TableCell>
                                    <TableCell className="font-code font-bold tabular-nums">{lb.threshold.toLocaleString()}</TableCell>
                                    <TableCell><Switch checked={lb.freeShipping} onCheckedChange={v => setLevelBenefits(prev => prev.map((item, idx) => idx === i ? { ...item, freeShipping: v } : item))} /></TableCell>
                                    <TableCell><Input type="number" min={0} step="0.1" value={lb.cashbackRate} onChange={e => { const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)); setLevelBenefits(prev => prev.map((item, idx) => idx === i ? { ...item, cashbackRate: Number.isFinite(val) ? val : 0 } : item)); }} className="h-8 w-20 bg-slate-50 border-slate-200 font-bold tabular-nums" /></TableCell>
                                    <TableCell className="pr-8"><Input type="number" min={0} step="0.5" value={lb.depositBonus ?? 0} onChange={e => { const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)); setLevelBenefits(prev => prev.map((item, idx) => idx === i ? { ...item, depositBonus: Number.isFinite(val) ? val : 0 } : item)); }} className="h-8 w-20 bg-slate-50 border-slate-200 font-bold tabular-nums" /></TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </TabsContent>

        <TabsContent value="redemptions">
            <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold">商品列表</h3><Button onClick={handleRedeemAddNew} className="bg-slate-900 text-white font-bold h-10"><PlusCircle className="mr-2 h-4 w-4"/> 新增商品</Button></div>
            <Card className="border-slate-200 shadow-sm bg-white overflow-hidden rounded-2xl">
                <Table>
                    <TableHeader className="bg-slate-50"><TableRow><TableHead className="pl-8">圖片</TableHead><TableHead>名稱</TableHead><TableHead>點數</TableHead><TableHead>啟用</TableHead><TableHead className="text-right pr-8">操作</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {isLoadingRedemptions ? Array.from({length: 3}).map((_, i) => <TableRow key={i}><TableCell colSpan={5} className="p-6"><Skeleton className="h-10 w-full rounded-xl"/></TableCell></TableRow>) : 
                        redemptionItems?.map(item => (
                            <TableRow key={item.id} className="border-slate-100 hover:bg-slate-50">
                                <TableCell className="pl-8"><div className="relative h-12 w-12 rounded border bg-slate-100 overflow-hidden"><SafeImage src={item.imageUrl} alt="p" fill className="object-cover" /></div></TableCell>
                                <TableCell className="font-bold text-slate-900">{item.name}</TableCell>
                                <TableCell className="font-code font-bold text-amber-600">
                                    <div className="flex items-center gap-1.5">
                                        <PPlusIcon className="w-3.5 h-3.5" />
                                        {(item.points ?? 0).toLocaleString()} P
                                    </div>
                                </TableCell>
                                <TableCell><Switch checked={item.isActive} onCheckedChange={() => updateDoc(doc(firestore!, 'redemptionItems', item.id), { isActive: !item.isActive })} /></TableCell>
                                <TableCell className="text-right pr-8 space-x-1">
                                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleRedeemEdit(item)}><Edit className="h-4 w-4" /></Button>
                                    <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-500" onClick={async () => {
                                        if (!firestore || !window.confirm(`確定要刪除兌換商品「${item.name}」嗎？`)) return;
                                        try {
                                            await deleteDoc(doc(firestore, 'redemptionItems', item.id));
                                            toast({ title: '已刪除商品' });
                                        } catch (e) {
                                            console.error(e);
                                            toast({ variant: 'destructive', title: '刪除失敗' });
                                        }
                                    }}><Trash2 className="h-4 w-4" /></Button>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={isRedeemDialogOpen} onOpenChange={setIsRedeemDialogOpen}>
            <DialogContent className="light sm:max-w-md bg-white border-none shadow-2xl p-8 rounded-2xl text-slate-900">
                <DialogHeader><DialogTitle className="font-bold"> {isRedeemEditMode ? '編輯商品' : '新增商品'} </DialogTitle></DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="space-y-2">
                        <Label className="text-xs font-bold text-slate-500">商品名稱</Label>
                        <Input value={currentRedeem.name} onChange={e => setCurrentRedeem({...currentRedeem, name: e.target.value})} className="border-slate-200 h-12 bg-white text-slate-900 font-bold" />
                    </div>
                    <div className="space-y-2">
                        <Label className="text-xs font-bold text-slate-500">描述</Label>
                        <Textarea value={currentRedeem.description} onChange={e => setCurrentRedeem({...currentRedeem, description: e.target.value})} className="border-slate-200 bg-white text-slate-900 font-medium" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label className="text-xs font-bold text-slate-500">點數</Label>
                            <Input type="number" value={currentRedeem.points} onChange={e => setCurrentRedeem({...currentRedeem, points: Number(e.target.value)})} className="border-slate-200 h-12 bg-white text-slate-900 font-bold" />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-xs font-bold text-slate-500">排序</Label>
                            <Input type="number" value={currentRedeem.order} onChange={e => setCurrentRedeem({...currentRedeem, order: Number(e.target.value)})} className="border-slate-200 h-12 bg-white text-slate-900 font-bold" />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label className="text-xs font-bold text-slate-500">商品圖片</Label>
                        <Input type="file" accept="image/*" onChange={handleRedeemFileChange} className="text-xs border-slate-200 bg-white" />
                        {redeemPreview && <div className="mt-2 relative aspect-square w-24 border rounded-lg bg-slate-50 overflow-hidden"><SafeImage src={redeemPreview} alt="pv" fill className="object-contain" /></div>}
                        {redeemProgress !== null && <Progress value={redeemProgress} className="h-1 mt-2" />}
                    </div>
                </div>
                <DialogFooter><Button onClick={handleSaveRedemption} disabled={isProcessing} className="w-full h-12 rounded-xl bg-slate-900 text-white font-bold">{isProcessing ? <Loader2 className="animate-spin h-4 w-4"/> : '儲存商品'}</Button></DialogFooter>
            </DialogContent>
        </Dialog>
    </div>
  );
}
