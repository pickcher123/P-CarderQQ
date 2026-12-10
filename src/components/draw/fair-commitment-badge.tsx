'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import { useUser } from '@/firebase';
import { fetchFairCommitment } from '@/lib/fair-client';
import { cn } from '@/lib/utils';

// 模組級快取：避免同一頁面有多張卡池卡片時重複呼叫 /api/fairness/commit
const commitmentCache = new Map<string, { hash: string; fetchedAt: number }>();
const inFlightRequests = new Map<string, Promise<string | null>>();
const CACHE_TTL_MS = 30_000;

async function getCachedCommitment(uid: string, getIdToken: () => Promise<string>): Promise<string | null> {
  const cached = commitmentCache.get(uid);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.hash;
  }
  const existing = inFlightRequests.get(uid);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const token = await getIdToken();
      const hash = await fetchFairCommitment(token);
      if (hash) {
        commitmentCache.set(uid, { hash, fetchedAt: Date.now() });
      }
      return hash;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(uid);
    }
  })();

  inFlightRequests.set(uid, promise);
  return promise;
}

export function FairCommitmentBadge({ className }: { className?: string }) {
  const { user } = useUser();
  const [hash, setHash] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!user?.uid) {
      setHash(null);
      return;
    }
    let cancelled = false;
    getCachedCommitment(user.uid, () => user.getIdToken()).then((res) => {
      if (!cancelled && res) setHash(res);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user || !hash) return null;

  const shortHash = `${hash.slice(0, 10)}...${hash.slice(-6)}`;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={cn(
        'mt-2 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/[0.08] text-[10px] text-slate-400',
        className
      )}
      title={`下一局開獎前鎖定的 SHA-256 伺服器承諾雜湊：${hash}`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="font-bold text-slate-300 shrink-0">下一局承諾雜湊</span>
        <code className="font-mono text-[#FDE68A]/90 truncate tabular-nums">
          {shortHash}
        </code>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/[0.05] hover:bg-amber-400/15 text-slate-300 hover:text-[#FDE68A] transition-colors cursor-pointer"
          title="複製完整 SHA-256 承諾雜湊"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? '已複製' : '複製'}</span>
        </button>
        <Link
          href="/fairness"
          className="text-slate-400 hover:text-[#FDE68A] underline underline-offset-2 transition-colors"
        >
          驗證
        </Link>
      </div>
    </div>
  );
}
