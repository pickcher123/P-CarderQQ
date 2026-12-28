'use client';

import { useState, useEffect, useMemo } from 'react';

const announcementsCache = new Map<number, any[]>();

export function useAnnouncementData<T>(limitCount: number = 50, filterFn?: (_data: T[]) => T[]) {
  const safeLimit = Math.min(50, Math.max(1, Number(limitCount || 30)));
  const [rawData, setRawData] = useState<T[]>(() => (announcementsCache.get(safeLimit) as T[]) || []);
  const [isLoading, setIsLoading] = useState<boolean>(() => !announcementsCache.has(safeLimit));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async (silent = false) => {
      if (!silent && !announcementsCache.has(safeLimit)) {
        setIsLoading(true);
      }
      try {
        const res = await fetch(`/api/home/announcements?limit=${safeLimit}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const items = Array.isArray(json?.announcements) ? (json.announcements as T[]) : [];
        announcementsCache.set(safeLimit, items);
        if (!cancelled) {
          setRawData(items);
          setError(null);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setIsLoading(false);
        }
      }
    };

    load(announcementsCache.has(safeLimit));

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      load(true);
    }, 30000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [safeLimit]);

  const processedData = useMemo(() => {
    if (!rawData) return [];
    return filterFn ? filterFn(rawData) : rawData;
  }, [rawData, filterFn]);

  return { data: processedData, isLoading, error };
}
