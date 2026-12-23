'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useFirestore, useMemoFirebase, useDoc } from '@/firebase';
import { doc, setDoc } from '@/lib/audited-firestore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Trophy, RefreshCw, Ticket } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { SystemConfig, LevelBenefit } from '@/types/system';

const DEFAULT_LEVELS: LevelBenefit[] = [
  { level: '新手收藏家', threshold: 0, freeShipping: false, depositBonus: 0, cashbackRate: 0 },
  { level: '進階收藏家', threshold: 15000, freeShipping: false, depositBonus: 0, cashbackRate: 1 },
  { level: '資深收藏家', threshold: 50000, freeShipping: false, depositBonus: 0, cashbackRate: 1.5 },
  { level: '卡牌大師', threshold: 100000, freeShipping: false, depositBonus: 0, cashbackRate: 2 },
  { level: '殿堂級玩家', threshold: 500000, freeShipping: false, depositBonus: 0, cashbackRate: 4 },
  { level: '傳奇收藏家', threshold: 1000000, freeShipping: false, depositBonus: 0, cashbackRate: 5 },
  { level: 'P+卡神', threshold: 2000000, freeShipping: false, depositBonus: 0, cashbackRate: 10 },
];

const EmbeddedDailyBingoTab = dynamic(() => import('../daily-bingo/page'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> 正在載入每日 Bingo 設定...
    </div>
  ),
});

const EmbeddedCouponsTab = dynamic(() => import('../coupons/page'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> 正在載入優惠券管理...
    </div>
  ),
});

export default function RewardsAdminPage() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isProcessing, setIsProcessing] = useState(false);
  const [levelBenefits, setLevelBenefits] = useState<LevelBenefit[]>(DEFAULT_LEVELS);

  const systemConfigRef = useMemoFirebase(
    () => (firestore ? doc(firestore, 'systemConfig', 'main') : null),
    [firestore]
  );
  const { data: systemConfig } = useDoc<SystemConfig>(systemConfigRef);

  useEffect(() => {
    if (systemConfig) {
      setLevelBenefits(
        DEFAULT_LEVELS.map((def) => ({
          ...def,
          ...(systemConfig.levelBenefits?.find((b) => b.level === def.level) || {}),
        }))
      );
    }
  }, [systemConfig]);

  return (
    <div className="space-y-6 text-slate-900">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">會員回饋管理</h1>
        <p className="text-xs text-slate-500 mt-1">
          整合會員等級權益、每日 Bingo 獎項設定與優惠券發放管理。
        </p>
      </div>

      <Tabs defaultValue="levels" className="space-y-6">
        <TabsList className="bg-slate-100 p-1 rounded-xl h-11 w-fit flex flex-wrap gap-1">
          <TabsTrigger value="levels" className="rounded-lg px-5 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>等級權益</span>
          </TabsTrigger>
          <TabsTrigger value="dailyWheel" className="rounded-lg px-5 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
            <span>每日 Bingo</span>
          </TabsTrigger>
          <TabsTrigger value="coupons" className="rounded-lg px-5 font-bold text-xs flex items-center gap-1.5 cursor-pointer">
            <Ticket className="w-3.5 h-3.5 text-sky-600" />
            <span>優惠券管理</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="levels">
          <Card className="border-slate-200 shadow-sm bg-white overflow-hidden">
            <CardHeader className="flex flex-row justify-between items-center">
              <CardTitle className="text-lg flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-500" /> 等級權益矩陣
              </CardTitle>
              <Button
                onClick={async () => {
                  if (!systemConfigRef) return;
                  const sanitized = levelBenefits.map((lb) => ({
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
                }}
                disabled={isProcessing}
                className="bg-slate-900 text-white font-bold h-10 px-6 cursor-pointer"
              >
                {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : '確認更新'}
              </Button>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="pl-8">等級名稱</TableHead>
                    <TableHead>門檻 (💎)</TableHead>
                    <TableHead>免運</TableHead>
                    <TableHead>回饋 (%)</TableHead>
                    <TableHead className="pr-8">儲值加碼 (%)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {levelBenefits.map((lb, i) => (
                    <TableRow key={lb.level} className="border-slate-100">
                      <TableCell className="pl-8 font-bold text-slate-900">{lb.level}</TableCell>
                      <TableCell className="font-code font-bold tabular-nums">{lb.threshold.toLocaleString()}</TableCell>
                      <TableCell>
                        <Switch
                          checked={lb.freeShipping}
                          onCheckedChange={(v) =>
                            setLevelBenefits((prev) =>
                              prev.map((item, idx) => (idx === i ? { ...item, freeShipping: v } : item))
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={0}
                          step="0.1"
                          value={lb.cashbackRate}
                          onChange={(e) => {
                            const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                            setLevelBenefits((prev) =>
                              prev.map((item, idx) =>
                                idx === i ? { ...item, cashbackRate: Number.isFinite(val) ? val : 0 } : item
                              )
                            );
                          }}
                          className="h-8 w-20 bg-slate-50 border-slate-200 font-bold tabular-nums"
                        />
                      </TableCell>
                      <TableCell className="pr-8">
                        <Input
                          type="number"
                          min={0}
                          step="0.5"
                          value={lb.depositBonus ?? 0}
                          onChange={(e) => {
                            const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                            setLevelBenefits((prev) =>
                              prev.map((item, idx) =>
                                idx === i ? { ...item, depositBonus: Number.isFinite(val) ? val : 0 } : item
                              )
                            );
                          }}
                          className="h-8 w-20 bg-slate-50 border-slate-200 font-bold tabular-nums"
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="dailyWheel">
          <EmbeddedDailyBingoTab />
        </TabsContent>

        <TabsContent value="coupons">
          <EmbeddedCouponsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
