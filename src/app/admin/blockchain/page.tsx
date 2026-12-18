'use client';

import { useState, useEffect, useCallback } from 'react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import {
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Wallet,
  Blocks,
  Loader2,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { format } from 'date-fns';

interface AnchorStatusData {
  wallet: {
    configured: boolean;
    chain: string;
    chainLabel: string;
    address: string | null;
    balanceEth: string | null;
    addressUrl: string | null;
  };
  pendingCount: number;
  anchoredRecentCount: number;
  batches: Array<{
    id: string;
    chain: string;
    chainLabel: string;
    txHash: string;
    explorerUrl: string;
    merkleRoot: string;
    count: number;
    anchoredAt: string;
  }>;
}

export default function AdminBlockchainAnchorPage() {
  const { user } = useUser();
  const { toast } = useToast();
  const [data, setData] = useState<AnchorStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [anchoring, setAnchoring] = useState(false);

  const fetchStatus = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/blockchain-anchor', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json?.success) {
        setData(json);
      } else {
        toast({
          variant: 'destructive',
          title: '讀取失敗',
          description: json?.error || '無法取得區塊鏈存證狀態',
        });
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '讀取失敗',
        description: err?.message || '網路錯誤',
      });
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleRunAnchor = async () => {
    if (!user || anchoring) return;
    setAnchoring(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/blockchain-anchor', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        toast({
          variant: 'destructive',
          title: '上鏈失敗',
          description: json?.error || '請確認私鑰與 Gas 餘額',
        });
        return;
      }
      if (!json.anchored) {
        toast({
          title: '無待處理紀錄',
          description: json.message || '目前沒有新的開獎紀錄需要上鏈。',
        });
      } else {
        toast({
          title: '批次上鏈成功！',
          description: `已將 ${json.count} 筆開獎紀錄寫入 ${json.chainLabel}（批次 ${json.batchId}）`,
        });
      }
      await fetchStatus();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '上鏈失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setAnchoring(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <Blocks className="w-6 h-6 text-indigo-600" />
            <span>Base 區塊鏈公鏈存證管理</span>
          </h1>
          <p className="text-xs font-bold text-slate-500 mt-1">
            將抽卡開獎的 SHA-256 紀錄打包為 Merkle Root 寫入 Base 公鏈，提供全網公開不可竄改的時間戳存證。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={fetchStatus}
            disabled={loading}
            className="rounded-xl font-bold text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>重新整理</span>
          </Button>
          <Button
            type="button"
            onClick={handleRunAnchor}
            disabled={anchoring || !data?.wallet?.configured || (data?.pendingCount || 0) === 0}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs gap-1.5"
          >
            {anchoring ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>立即批次上鏈（{data?.pendingCount ?? 0} 筆）</span>
          </Button>
        </div>
      </div>

      {/* 狀態概覽卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>目前公鏈環境</span>
              <Badge variant={data?.wallet?.chain === 'base' ? 'default' : 'secondary'}>
                {data?.wallet?.chainLabel || 'Base Sepolia 測試網'}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-sm font-black text-slate-900">
              {data?.wallet?.configured ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" /> 上鏈錢包已連線
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-600">
                  <AlertTriangle className="w-4 h-4" /> 尚未設定錢包私鑰
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              切換主網只需設 <code className="bg-slate-100 px-1 rounded">NEXT_PUBLIC_ANCHOR_CHAIN=base</code>
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-indigo-600" />
              <span>上鏈錢包與 Gas 餘額</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {data?.wallet?.configured && data.wallet.address ? (
              <>
                <div className="text-xl font-black font-mono text-slate-900 tabular-nums">
                  {data.wallet.balanceEth ?? '-'} ETH
                </div>
                <a
                  href={data.wallet.addressUrl || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-mono text-indigo-600 hover:underline inline-flex items-center gap-1 break-all"
                >
                  <span>{data.wallet.address.slice(0, 10)}...{data.wallet.address.slice(-8)}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                請於環境變數填入 <code className="bg-slate-100 px-1 rounded">ANCHOR_WALLET_PRIVATE_KEY</code>
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-slate-500 uppercase">待上鏈開獎紀錄</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-black font-mono text-indigo-600 tabular-nums">
              {data?.pendingCount ?? 0} 筆
            </div>
            <p className="text-[11px] text-slate-500">
              最近 200 筆開獎中，已有 {data?.anchoredRecentCount ?? 0} 筆完成公鏈存證
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 尚未設定私鑰時的快速啟用指引 */}
      {data && !data.wallet.configured && (
        <Card className="rounded-2xl border-amber-200 bg-amber-50/70">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-black text-amber-900">第一階段：Base Sepolia 測試網 3 步驟快速啟用（免費）</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-amber-900/90 space-y-1.5 font-medium">
            <p>1. 用 MetaMask 建立一個全新空錢包，複製其私鑰並寫入專案的 <code className="bg-white/80 px-1.5 py-0.5 rounded font-mono">.env.local</code>：<code className="bg-white/80 px-1.5 py-0.5 rounded font-mono">ANCHOR_WALLET_PRIVATE_KEY=0x你的私鑰</code></p>
            <p>2. 前往 Coinbase / Alchemy Base Sepolia 水龍頭免費領取一點測試 ETH 到該錢包地址。</p>
            <p>3. 重啟伺服器後，點擊右上角「立即批次上鏈」，即可在 <code className="bg-white/80 px-1.5 py-0.5 rounded font-mono">sepolia.basescan.org</code> 看到永久存證！</p>
          </CardContent>
        </Card>
      )}

      {/* 歷史上鏈批次表格 */}
      <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/60">
          <CardTitle className="text-base font-black">歷史公鏈存證批次</CardTitle>
          <CardDescription className="text-xs font-bold text-slate-500">
            每次上鏈皆會將該批次所有開獎的 Merkle Root 永久寫入 Base 公鏈，玩家可於交易紀錄中獨立驗證。
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="pl-6 text-[10px] font-black uppercase">批次編號 / 網路</TableHead>
                <TableHead className="text-[10px] font-black uppercase">存證筆數</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Merkle Root</TableHead>
                <TableHead className="text-[10px] font-black uppercase">上鏈時間</TableHead>
                <TableHead className="text-right pr-6 text-[10px] font-black uppercase">公鏈瀏覽器</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.batches && data.batches.length > 0 ? (
                data.batches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="pl-6 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs">{b.id}</span>
                        <Badge variant="outline" className="text-[10px]">{b.chainLabel}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="font-black text-slate-800 tabular-nums">{b.count} 筆</TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-600 max-w-[220px] truncate" title={b.merkleRoot}>
                      {b.merkleRoot}
                    </TableCell>
                    <TableCell className="text-xs text-slate-500 tabular-nums">
                      {b.anchoredAt ? format(new Date(b.anchoredAt), 'yyyy/MM/dd HH:mm') : '-'}
                    </TableCell>
                    <TableCell className="text-right pr-6">
                      <a
                        href={b.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2.5 py-1 text-xs font-bold transition"
                      >
                        <span>Basescan</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-10 text-slate-400 font-bold text-sm">
                    尚無公鏈存證批次紀錄
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
