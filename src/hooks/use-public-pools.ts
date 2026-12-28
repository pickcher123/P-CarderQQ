'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { CardPool } from '@/types/draw';

const poolsListCache = new Map<string, any[]>();

export interface UsePublicPoolsOptions {
  categoryId?: string;
  limit?: number;
  enabled?: boolean;
  /** 定時背景輪詢毫秒數（預設 0 不輪詢；抽卡大廳可設 15000 以同步剩餘包數與鎖定狀態） */
  pollMs?: number;
}

export function usePublicPools<T = CardPool>(options: UsePublicPoolsOptions = {}) {
  const { categoryId, limit, enabled = true, pollMs = 0 } = options;
  const cacheKey = `${categoryId || 'all'}::${limit || 0}`;

  const [data, setData] = useState<T[] | null>(() => (poolsListCache.get(cacheKey) as T[]) ?? null);
  const [isLoading, setIsLoading] = useState<boolean>(() => enabled && !poolsListCache.has(cacheKey));
  const [error, setError] = useState<Error | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchPools = useCallback(
    async (silent = false) => {
      if (!enabled) return;
      if (!silent && !poolsListCache.has(cacheKey)) {
        setIsLoading(true);
      }
      try {
        const params = new URLSearchParams();
        if (categoryId) params.set('categoryId', categoryId);
        if (limit && limit > 0) params.set('limit', String(limit));
        const qs = params.toString();
        const res = await fetch(`/api/draw/pools${qs ? `?${qs}` : ''}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();
        const pools: T[] = Array.isArray(json?.pools) ? (json.pools as T[]) : [];
        poolsListCache.set(cacheKey, pools);
        if (mountedRef.current) {
          setData(pools);
          setError(null);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (mountedRef.current) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setIsLoading(false);
        }
      }
    },
    [enabled, categoryId, limit, cacheKey]
  );

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    const cached = poolsListCache.get(cacheKey);
    if (cached) {
      setData(cached);
      setIsLoading(false);
    }
    fetchPools(Boolean(cached));
  }, [enabled, cacheKey, fetchPools]);

  useEffect(() => {
    if (!enabled || !pollMs || pollMs < 3000) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchPools(true);
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [enabled, pollMs, fetchPools]);

  const refresh = useCallback(() => fetchPools(true), [fetchPools]);

  return { data, isLoading, error, refresh };
}
