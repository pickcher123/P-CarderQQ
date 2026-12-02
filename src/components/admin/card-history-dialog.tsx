'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { format } from 'date-fns';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useFirestore } from '@/firebase';
import { SafeImage } from '@/components/safe-image';
import { cn } from '@/lib/utils';
import {
  History,
  Loader2,
  Edit3,
  Trophy,
  RotateCcw,
  PlusCircle,
  RefreshCw,
  Gem,
  User as UserIcon,
  ShieldCheck,
} from 'lucide-react';

export interface CardHistoryRecord {
  id: string;
  category: 'admin' | 'won' | 'recycle';
  badgeLabel: string;
  title: string;
  details: string;
  actor: string;
  timestampMs: number;
  diamonds?: number;
}

interface CardHistoryDialogProps {
  card: any | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function toSafeMillis(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw > 1e12 ? raw : raw * 1000;
  if (typeof raw?.toMillis === 'function') return raw.toMillis();
  if (typeof raw?.toDate === 'function') return raw.toDate().getTime();
  if (typeof raw?.seconds === 'number' && Number.isFinite(raw.seconds)) return raw.seconds * 1000;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function CardHistoryDialog({ card, open, onOpenChange }: CardHistoryDialogProps) {
  const firestore = useFirestore();
  const [records, setRecords] = useState<CardHistoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [filter, setFilter] = useState<'all' | 'admin' | 'won' | 'recycle'>('all');

  useEffect(() => {
    if (!open || !card?.id || !firestore) return;
    let cancelled = false;
    setIsLoading(true);
    setFilter('all');

    const loadHistory = async () => {
      try {
        const [historySnap, auditSnap] = await Promise.all([
          getDocs(query(collection(firestore, 'allCards', card.id, 'history'), limit(200))).catch(() => null),
          getDocs(query(collection(firestore, 'activityLogs'), where('targetId', '==', card.id), limit(100))).catch(() => null),
        ]);

        // 收集需要反查名稱的 UID（舊資料可能只有 soldBy / lastBuybackBy 的 UID）
        const uidsToLookup = new Set<string>();
        if (card.soldBy && !card.soldByName) uidsToLookup.add(String(card.soldBy));
        if (card.lastBuybackBy && !card.lastBuybackByName) uidsToLookup.add(String(card.lastBuybackBy));

        const uidNameMap = new Map<string, string>();
        if (uidsToLookup.size > 0) {
          await Promise.all(
            Array.from(uidsToLookup).map(async (uid) => {
              try {
                const uSnap = await getDoc(doc(firestore, 'users', uid));
                if (uSnap.exists()) {
                  const uData = uSnap.data() as any;
                  uidNameMap.set(uid, String(uData?.username || uData?.displayName || uid.slice(0, 8)));
                }
              } catch {
                // ignore
              }
            })
          );
        }

        const list: CardHistoryRecord[] = [];
        let hasExplicitWon = false;
        let hasExplicitRecycle = false;

        // 1. 卡片專屬 history 子集合（最精準的新制履歷）
        if (historySnap) {
          historySnap.docs.forEach((d) => {
            const data = d.data() as any;
            const ts = toSafeMillis(data.createdAt);
            const t = String(data.type || '');
            if (t === 'player_won') {
              hasExplicitWon = true;
              const srcLabel =
                data.source === 'betting'
                  ? '拼卡轉盤中獎'
                  : data.source === 'direct-buy'
                    ? '直接購買獲得'
                    : '卡池抽中';
              list.push({
                id: `hist-${d.id}`,
                category: 'won',
                badgeLabel: srcLabel,
                title: `玩家抽中／獲得`,
                details: data.details || `玩家 ${data.actorName || '會員'} 獲得此卡片`,
                actor: data.actorName || data.actorId || '會員',
                timestampMs: ts,
              });
            } else if (t === 'player_recycle') {
              hasExplicitRecycle = true;
              list.push({
                id: `hist-${d.id}`,
                category: 'recycle',
                badgeLabel: '玩家賣回',
                title: '玩家賣回轉點',
                details: data.details || `玩家 ${data.actorName || '會員'} 賣回此卡片`,
                actor: data.actorName || data.actorId || '會員',
                timestampMs: ts,
                diamonds: typeof data.diamonds === 'number' ? data.diamonds : undefined,
              });
            } else {
              list.push({
                id: `hist-${d.id}`,
                category: 'admin',
                badgeLabel: t === 'admin_status' ? '狀態切換' : '管理員修改',
                title: data.title || '管理員異動卡片資料',
                details: data.details || '已更新卡片設定',
                actor: data.actorName || data.actorEmail || '管理員',
                timestampMs: ts,
              });
            }
          });
        }

        // 2. 系統既有稽核日誌（回溯舊有的管理員修改紀錄）
        if (auditSnap) {
          auditSnap.docs.forEach((d) => {
            const data = d.data() as any;
            const ts = toSafeMillis(data.timestamp || data.createdAt);
            const action = String(data.action || '');
            // 若 3 秒內已有對應的 history 管理員紀錄則去重
            const isDuplicate = list.some(
              (item) => item.category === 'admin' && Math.abs(item.timestampMs - ts) < 3000
            );
            if (isDuplicate) return;

            list.push({
              id: `audit-${d.id}`,
              category: 'admin',
              badgeLabel: action.includes('create') ? '管理員建立' : '管理員修改',
              title: data.description || data.summary || `後台操作（${action || 'update'}）`,
              details:
                typeof data.details === 'string'
                  ? data.details
                  : data.changedFields
                    ? `變更欄位：${Array.isArray(data.changedFields) ? data.changedFields.join('、') : String(data.changedFields)}`
                    : '管理員於後台更新此卡片資料',
              actor: data.adminName || data.adminEmail || '管理員',
              timestampMs: ts,
            });
          });
        }

        // 3. 回溯主檔既有快照（讓啟用履歷前就抽中／賣回／上傳的舊卡也有紀錄可看）
        const createdMs = toSafeMillis(card.createdAt);
        if (createdMs > 0) {
          list.push({
            id: `snapshot-created-${card.id}`,
            category: 'admin',
            badgeLabel: '初始入庫',
            title: '卡片建立入庫',
            details: `卡片首次建立並上傳至系統（庫存編號：${card.inventoryCode || '未編號'}）`,
            actor: card.uploadedBy || '管理員',
            timestampMs: createdMs,
          });
        }

        const soldMs = toSafeMillis(card.soldAt);
        if (!hasExplicitWon && (soldMs > 0 || card.soldBy)) {
          const winnerName = card.soldByName || (card.soldBy ? uidNameMap.get(String(card.soldBy)) || String(card.soldBy).slice(0, 10) : '會員');
          const viaLabel =
            card.soldVia === 'betting'
              ? '拼卡轉盤中獎'
              : card.soldVia === 'direct-buy'
                ? '直接購買獲得'
                : '卡池抽中';
          list.push({
            id: `snapshot-sold-${card.id}`,
            category: 'won',
            badgeLabel: viaLabel,
            title: '玩家抽中／獲得（最近紀錄）',
            details: `玩家 ${winnerName} 透過「${viaLabel}」獲得此卡片${card.soldFromPoolId ? `（卡池 ID：${card.soldFromPoolId}）` : ''}`,
            actor: winnerName,
            timestampMs: soldMs,
          });
        }

        const buybackMs = toSafeMillis(card.lastBuybackAt);
        if (!hasExplicitRecycle && (buybackMs > 0 || Number(card.buybackCount || 0) > 0)) {
          const sellerName =
            card.lastBuybackByName ||
            (card.lastBuybackBy ? uidNameMap.get(String(card.lastBuybackBy)) || String(card.lastBuybackBy).slice(0, 10) : '會員');
          const buybackDiamonds = Number(card.lastBuybackDiamonds || 0);
          list.push({
            id: `snapshot-buyback-${card.id}`,
            category: 'recycle',
            badgeLabel: `玩家賣回（累計 ${Number(card.buybackCount || 1)} 次）`,
            title: '玩家賣回轉點（最近紀錄）',
            details: `玩家 ${sellerName} 將此卡片賣回給平台${buybackDiamonds > 0 ? `，回收獲得 ${buybackDiamonds.toLocaleString()} 鑽石` : ''}`,
            actor: sellerName,
            timestampMs: buybackMs,
            diamonds: buybackDiamonds > 0 ? buybackDiamonds : undefined,
          });
        }

        list.sort((a, b) => b.timestampMs - a.timestampMs);

        if (!cancelled) {
          setRecords(list);
        }
      } catch (err) {
        console.error('Failed to load card history:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [open, card, firestore]);

  const counts = useMemo(() => {
    return {
      all: records.length,
      admin: records.filter((r) => r.category === 'admin').length,
      won: records.filter((r) => r.category === 'won').length,
      recycle: records.filter((r) => r.category === 'recycle').length,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (filter === 'all') return records;
    return records.filter((r) => r.category === filter);
  }, [records, filter]);

  if (!card) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="light w-[95vw] max-w-2xl h-[86vh] max-h-[86vh] flex flex-col p-0 overflow-hidden bg-white border-none shadow-2xl text-slate-900 rounded-2xl">
        {/* Header */}
        <DialogHeader className="p-5 sm:p-6 pb-4 bg-slate-50 border-b border-slate-200 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg font-black text-slate-900">
            <History className="w-5 h-5 text-amber-600" />
            <span>卡片完整履歷紀錄</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            追蹤管理員修改、玩家抽中獲得與玩家賣回轉點的完整歷史軌跡
          </DialogDescription>

          {/* 卡片摘要卡 */}
          <div className="mt-3 p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-3.5 text-left">
            <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
              {card.imageUrl && (
                <SafeImage src={card.imageUrl} alt={card.name || 'card'} fill className="object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                {card.inventoryCode && (
                  <Badge variant="outline" className="text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border-indigo-200">
                    {card.inventoryCode}
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[10px] font-bold',
                    card.isSold
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  )}
                >
                  {card.isSold ? '已抽出' : '在庫可調用'}
                </Badge>
                {Number(card.buybackCount || 0) > 0 && (
                  <Badge variant="outline" className="text-[10px] font-bold bg-amber-50 text-amber-800 border-amber-200 tabular-nums">
                    累計賣回 ×{card.buybackCount}
                  </Badge>
                )}
              </div>
              <p className="text-sm font-black text-slate-900 truncate">{card.name}</p>
              <p className="text-[11px] font-bold text-slate-500 flex items-center gap-2 tabular-nums">
                <span className="inline-flex items-center gap-1 text-slate-800">
                  價值 {Number(card.sellPrice || 0).toLocaleString()} <Gem className="w-3 h-3 text-cyan-600" />
                </span>
                <span>·</span>
                <span className="font-mono text-slate-400">ID: {card.id}</span>
              </p>
            </div>
          </div>

          {/* 篩選膠囊 */}
          <div className="mt-3 flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: `全部 (${counts.all})` },
              { id: 'admin', label: `管理員異動 (${counts.admin})` },
              { id: 'won', label: `玩家抽出 (${counts.won})` },
              { id: 'recycle', label: `賣回紀錄 (${counts.recycle})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as any)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-bold transition-colors border cursor-pointer tabular-nums',
                  filter === tab.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </DialogHeader>

        {/* Scrollable Timeline */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
              <span className="text-xs font-bold">正在載入卡片歷史紀錄...</span>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <History className="w-10 h-10 mx-auto opacity-25" />
              <p className="text-sm font-bold text-slate-500">此分類目前尚無紀錄</p>
              <p className="text-xs">後續管理員編輯、玩家抽中或賣回轉點都會自動記錄於此。</p>
            </div>
          ) : (
            <div className="relative pl-6 space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
              {filteredRecords.map((rec) => {
                const isWon = rec.category === 'won';
                const isRecycle = rec.category === 'recycle';
                const Icon = isWon ? Trophy : isRecycle ? RotateCcw : rec.badgeLabel === '初始入庫' ? PlusCircle : rec.badgeLabel === '狀態切換' ? RefreshCw : Edit3;

                return (
                  <div key={rec.id} className="relative">
                    <div
                      className={cn(
                        'absolute -left-6 top-1 w-6 h-6 rounded-full border-2 border-white shadow-xs flex items-center justify-center',
                        isWon
                          ? 'bg-emerald-500 text-white'
                          : isRecycle
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-700 text-white'
                      )}
                    >
                      <Icon className="w-3 h-3" />
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 hover:bg-white transition-colors">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-black px-2 py-0.5',
                              isWon
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : isRecycle
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                            )}
                          >
                            {rec.badgeLabel}
                          </Badge>
                          <span className="text-xs font-black text-slate-900">{rec.title}</span>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-slate-400 tabular-nums">
                          {rec.timestampMs > 0 ? format(new Date(rec.timestampMs), 'yyyy-MM-dd HH:mm:ss') : '時間未記錄'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed">{rec.details}</p>

                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 font-bold">
                          {rec.category === 'admin' ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                          ) : (
                            <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>操作人：{rec.actor}</span>
                        </span>
                        {typeof rec.diamonds === 'number' && rec.diamonds > 0 && (
                          <span className="inline-flex items-center gap-1 font-code font-black text-amber-700 tabular-nums">
                            +{rec.diamonds.toLocaleString()} <Gem className="w-3 h-3 text-cyan-600" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 shrink-0 flex justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-10 px-6 rounded-xl font-bold bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            關閉紀錄
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
