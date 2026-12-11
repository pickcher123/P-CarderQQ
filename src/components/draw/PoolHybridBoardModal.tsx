'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BlindBoxVisual } from '@/components/draw/BlindBoxVisual';
import { HYBRID_TIER_META } from '@/lib/hybrid-pool-preset';
import type { HybridTierCode } from '@/types/draw';

export interface PoolHybridBoardModalProps {
  open: boolean;
  onClose: () => void;
  poolName: string;
  poolPrice: number;
  poolCurrency?: string;
  remainingPacks: number;
  totalPacks: number;
  hybridStats: {
    counts: Record<'A' | 'SP' | 'B' | 'C' | 'D', number>;
    doubleHitRatePct: number;
  };
  isLoadingBoardLogs: boolean;
  hybridBoardLogs: any[];
}

export function PoolHybridBoardModal({
  open,
  onClose,
  poolName,
  poolPrice,
  poolCurrency,
  remainingPacks,
  totalPacks,
  hybridStats,
  isLoadingBoardLogs,
  hybridBoardLogs,
}: PoolHybridBoardModalProps) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 h-[100dvh] w-screen z-[105] bg-black/90 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative max-w-3xl w-full bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl p-4 sm:p-6 max-h-[85dvh] overflow-y-auto shadow-[0_24px_64px_rgba(0,0,0,0.9)] text-slate-100 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-[3px] h-7 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                {poolName} · 即時看盤數據分析
              </h2>
              <p className="text-[11px] text-slate-400">
                即時依剩餘抽數動態重算各色卡包抽中機率與公開開獎紀錄
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="rounded-full text-slate-400 hover:text-white hover:bg-white/10 h-8 w-8"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* 4 個核心即時分析指標 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">剩餘抽數</div>
            <div className="text-base font-black text-white font-mono tabular-nums mt-0.5">
              {remainingPacks} <span className="text-xs text-slate-400 font-normal">/ {totalPacks}</span>
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-amber-300/35 p-3">
            <div className="text-[11px] text-slate-400">翻倍大獎率 (A+SP+B)</div>
            <div className="text-base font-black text-[#FDE68A] font-mono tabular-nums mt-0.5">
              {hybridStats.doubleHitRatePct.toFixed(2)}%
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">頂級大獎率 (A+SP)</div>
            <div className="text-base font-black text-emerald-400 font-mono tabular-nums mt-0.5">
              {remainingPacks > 0
                ? (((hybridStats.counts.A + hybridStats.counts.SP) / remainingPacks) * 100).toFixed(2)
                : '0.00'}
              %
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3">
            <div className="text-[11px] text-slate-400">包尾全包成本</div>
            <div className="text-base font-black text-cyan-300 font-mono tabular-nums mt-0.5">
              {(remainingPacks * (poolPrice || 0)).toLocaleString()}{' '}
              <span className="text-[11px]">{poolCurrency === 'p-point' ? 'P' : '💎'}</span>
            </div>
          </div>
        </div>

        {/* 五色卡包即時抽中機率分佈 */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-black text-white">
            <span>五色卡包即時機率分佈</span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              有效剩餘總包數：{remainingPacks} 包
            </span>
          </div>
          <div className="space-y-2">
            {(['A', 'SP', 'B', 'C', 'D'] as const).map((t) => {
              const meta = HYBRID_TIER_META[t];
              const count = hybridStats.counts[t];
              const prob = remainingPacks > 0 ? (count / remainingPacks) * 100 : 0;
              return (
                <div
                  key={t}
                  className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <BlindBoxVisual tier={t} size="xs" />
                      <div>
                        <div className="text-xs font-black text-white">{meta.label}</div>
                        <div className="text-[10px] text-slate-400">
                          {t === 'A' || t === 'B'
                            ? '明池盲開（抽中後從該賞別隨機開出其一）'
                            : t === 'SP'
                              ? '隱藏黑金包（抽中可實體寄送或 80% 點數回收）'
                              : t === 'C'
                                ? '標準化回血卡包'
                                : '標準化保底卡包'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-sm font-black text-[#FDE68A]">{prob.toFixed(2)}%</div>
                      <div className="text-[10px] text-slate-400">剩餘 {count} 包</div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 transition-all duration-500"
                      style={{ width: `${Math.min(100, prob)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 公開開獎紀錄（防作弊證明） */}
        <div className="space-y-2">
          <div className="text-xs font-black text-white">公開開獎紀錄（最近 20 筆）</div>
          <div className="rounded-xl border border-white/[0.08] bg-black/40 max-h-52 overflow-y-auto divide-y divide-white/[0.06]">
            {isLoadingBoardLogs ? (
              <div className="p-4 text-center text-xs text-slate-400">載入紀錄中...</div>
            ) : hybridBoardLogs.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">目前尚無開獎紀錄，快來搶頭香！</div>
            ) : (
              hybridBoardLogs.slice(0, 20).map((log: any) => (
                <div key={log.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300 tabular-nums">
                      #{log.pullNumber}
                    </span>
                    <span className="font-mono text-slate-300">{log.maskedUsername}</span>
                    <Badge className="text-[10px] bg-amber-400/15 text-[#FDE68A] border-amber-300/35">
                      {HYBRID_TIER_META[log.tierCode as HybridTierCode]?.label || log.tierCode}
                    </Badge>
                  </div>
                  <span className="text-[11px] text-slate-300 truncate max-w-[180px]">
                    {log.prizeName}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
