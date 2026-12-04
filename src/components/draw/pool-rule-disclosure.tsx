import React from 'react';
import { Info } from 'lucide-react';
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

/**
 * 卡池「會影響中獎權重的規則」揭露（SP 解鎖門檻、一番賞指定 SP 號碼換籤）。
 * 僅在該卡池實際適用時顯示。
 */
export function PoolRuleDisclosure({ pool, className }: PoolRuleDisclosureProps) {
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
        'rounded-xl bg-amber-400/[0.06] border border-amber-300/30 px-3 py-2.5 text-[11px] leading-relaxed text-slate-300 space-y-1.5',
        className
      )}
    >
      <div className="flex items-center gap-1.5 font-black text-[#FDE68A] text-xs">
        <Info className="w-3.5 h-3.5 shrink-0" />
        <span>中獎規則揭露：SP 解鎖門檻</span>
      </div>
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
  );
}
