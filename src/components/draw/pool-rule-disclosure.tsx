'use client';

import React, { useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PoolRuleDisclosureProps {
  pool: {
    cardTiers?: Record<string, string> | null;
    spUnlockProgressPct?: number | null;
    isHybridBlindSpMode?: boolean | null;
    enablePickNumber?: boolean | null;
    kujiTickets?: unknown[] | null;
  } | null | undefined;
  className?: string;
}

export function PoolRuleDisclosure({ pool, className }: PoolRuleDisclosureProps) {
  const [expanded, setExpanded] = useState(false);

  if (!pool) return null;
  const hasSp = Boolean(
    pool.isHybridBlindSpMode || Object.values(pool.cardTiers || {}).some((t) => t === 'SP')
  );
  if (!hasSp) return null;

  const raw = pool.spUnlockProgressPct;
  const threshold =
    typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(50, raw)) : 20;
  if (threshold <= 0) return null;

  const isKuji = Boolean(pool.enablePickNumber || (pool.kujiTickets && pool.kujiTickets.length > 0));

  return (
    <div
      className={cn(
        'rounded-xl bg-amber-400/[0.06] border border-amber-300/25 px-3 py-2 text-[11px] leading-relaxed text-slate-300',
        className
      )}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
      >
        <span className="flex items-center gap-1.5 font-bold text-[#FDE68A] text-[11.5px] min-w-0">
          <Info className="w-3.5 h-3.5 shrink-0 text-amber-300" />
          <span className="truncate">
            SP 規則：全池進度達 <strong className="font-mono tabular-nums">{threshold}%</strong> 後解封
          </span>
        </span>
        <span className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-slate-400 group-hover:text-amber-200 shrink-0 transition-colors">
          <span>{expanded ? '收合' : '詳情'}</span>
          <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-150', expanded && 'rotate-180')} />
        </span>
      </button>

      {expanded && (
        <div className="mt-2 pt-2 border-t border-amber-300/15 space-y-1.5 text-[11px] text-slate-300">
          <p>
            本卡池全池已抽進度未達 <strong className="text-[#FDE68A] font-mono tabular-nums">{threshold}%</strong>{' '}
            前，<strong className="text-white">SP 大獎不會被抽出</strong>
            （若池內僅剩 SP 則不受此限）。進度達標後，SP 與其他獎項一起依剩餘數量抽出。
          </p>
          {isKuji && (
            <p>
              一番賞：若您指定的號碼是 SP，而進度尚未達標，系統會先把該號碼與另一張非 SP 籤互換內容再開出，
              因此<strong className="text-white">達標前指定號碼的實際獎項可能與原本不同</strong>；
              達標後指定號碼即為原本的獎項。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
