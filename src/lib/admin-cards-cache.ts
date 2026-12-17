'use client';

import { useState, useEffect, useCallback } from 'react';
import { Firestore, collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

export interface AdminPoolLite {
  id: string;
  name?: string;
  cards?: { cardId: string; quantity?: number }[];
  kujiTickets?: { cardId?: string; isDrawn?: boolean }[];
  lastPrizeCardId?: string;
  lastPrizeClaimed?: boolean;
  remainingPacks?: number;
  totalPacks?: number;
  [key: string]: any;
}

export interface AdminBettingItemLite {
  id: string;
  allCardIds?: string[];
  soldCardIds?: string[];
  [key: string]: any;
}

export interface AdminLuckBagLite {
  id: string;
  name?: string;
  status?: string;
  prizes?: { first?: string; second?: string; third?: string; [key: string]: any };
  otherPrizes?: { cardId: string; [key: string]: any }[];
  [key: string]: any;
}

export interface AdminCardsDataset {
  allCards: any[];
  cardPools: AdminPoolLite[];
  bettingItems: AdminBettingItemLite[];
  luckBags: AdminLuckBagLite[];
  fetchedAt: number;
}

interface CacheState {
  data: AdminCardsDataset | null;
  promise: Promise<AdminCardsDataset> | null;
  activityLogs: any[] | null;
  activityLogsPromise: Promise<any[]> | null;
  activityLogsFetchedAt: number;
}

// 60 秒內跨頁（/admin/cards <-> /admin/cards/area/*）直接命中記憶體快取，0ms 秒開
const CACHE_TTL_MS = 60 * 1000;
const ACTIVITY_LOGS_TTL_MS = 5 * 60 * 1000;

const cache: CacheState = {
  data: null,
  promise: null,
  activityLogs: null,
  activityLogsPromise: null,
  activityLogsFetchedAt: 0,
};

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

async function fetchDataset(firestore: Firestore): Promise<AdminCardsDataset> {
  // 優先走後端輕量 API（不下載 Base64 大圖，圖片走快取代理懶載入，速度提升 20x+）
  try {
    const currentUser = getAuth().currentUser;
    if (currentUser) {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/cards-lite', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.allCards)) {
          const dataset: AdminCardsDataset = {
            allCards: json.allCards,
            cardPools: json.cardPools || [],
            bettingItems: json.bettingItems || [],
            luckBags: json.luckBags || [],
            fetchedAt: Date.now(),
          };
          cache.data = dataset;
          cache.promise = null;
          notifyListeners();
          return dataset;
        }
      }
    }
  } catch {
    // 失敗時自動降級回原本 Client SDK 查詢
  }

  const [cardsSnap, poolsSnap, bettingSnap, bagsSnap] = await Promise.all([
    getDocs(collection(firestore, 'allCards')),
    getDocs(collection(firestore, 'cardPools')),
    getDocs(collection(firestore, 'betting-items')),
    getDocs(collection(firestore, 'luckBags')),
  ]);

  const dataset: AdminCardsDataset = {
    allCards: cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    cardPools: poolsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    bettingItems: bettingSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    luckBags: bagsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    fetchedAt: Date.now(),
  };

  cache.data = dataset;
  cache.promise = null;
  notifyListeners();
  return dataset;
}

export function invalidateAdminCardsCache() {
  if (cache.data) {
    cache.data = { ...cache.data, fetchedAt: 0 };
  }
}

export function patchAdminCardInCache(cardId: string, patch: Record<string, any>) {
  if (!cache.data) return;
  cache.data = {
    ...cache.data,
    allCards: cache.data.allCards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)),
  };
  notifyListeners();
}

export function patchAdminCardsBatchInCache(updates: Array<{ id: string; patch: Record<string, any> }>) {
  if (!cache.data || updates.length === 0) return;
  const patchMap = new Map<string, Record<string, any>>();
  for (const u of updates) {
    patchMap.set(u.id, { ...(patchMap.get(u.id) || {}), ...u.patch });
  }
  cache.data = {
    ...cache.data,
    allCards: cache.data.allCards.map((c) => {
      const p = patchMap.get(c.id);
      return p ? { ...c, ...p } : c;
    }),
  };
  notifyListeners();
}

export function addAdminCardToCache(card: Record<string, any>) {
  if (!cache.data) return;
  cache.data = {
    ...cache.data,
    allCards: [card, ...cache.data.allCards],
  };
  notifyListeners();
}

export function removeAdminCardsFromCache(cardIds: string[]) {
  if (!cache.data || cardIds.length === 0) return;
  const idSet = new Set(cardIds);
  cache.data = {
    ...cache.data,
    allCards: cache.data.allCards.filter((c) => !idSet.has(c.id)),
  };
  notifyListeners();
}

/**
 * 後台卡片總管與各區域共用之高效資料快取 Hook
 * - 以單次平行 getDocs 取代 4~5 條全表即時 onSnapshot 監聽
 * - 跨頁切換（/admin/cards <-> /admin/cards/area/*）0ms 秒開
 * - 支援手動重新整理與樂觀本地更新
 */
export function useAdminCardsDataset(firestore: Firestore | null) {
  const [, setVersion] = useState(0);
  const [isLoading, setIsLoading] = useState<boolean>(() => !cache.data);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);

  const load = useCallback(
    async (force = false) => {
      if (!firestore) return;
      const isFresh = cache.data && Date.now() - cache.data.fetchedAt < CACHE_TTL_MS;
      if (!force && isFresh) {
        setIsLoading(false);
        return;
      }

      if (!cache.data) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }

      try {
        if (!cache.promise || force) {
          cache.promise = fetchDataset(firestore);
        }
        await cache.promise;
      } catch (err) {
        console.error('[useAdminCardsDataset] Failed to fetch cards dataset:', err);
        cache.promise = null;
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [firestore]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const forceRefetch = useCallback(() => {
    return load(true);
  }, [load]);

  return {
    allCards: cache.data?.allCards ?? null,
    cardPools: cache.data?.cardPools ?? null,
    bettingItems: cache.data?.bettingItems ?? null,
    luckBags: cache.data?.luckBags ?? null,
    isLoading: isLoading && !cache.data,
    isRefreshing,
    forceRefetch,
  };
}

/**
 * 僅在存在缺少 createdByName 的早期舊卡時才單次載入最近 200 筆操作日誌，避免長駐 onSnapshot 拖慢頁面
 */
export function useAdminCardCreatorLogs(firestore: Firestore | null, enabled: boolean) {
  const [logs, setLogs] = useState<any[] | null>(() => cache.activityLogs);

  useEffect(() => {
    if (!firestore || !enabled) return;
    const isFresh = cache.activityLogs && Date.now() - cache.activityLogsFetchedAt < ACTIVITY_LOGS_TTL_MS;
    if (isFresh) {
      setLogs(cache.activityLogs);
      return;
    }

    let cancelled = false;
    const run = async () => {
      try {
        if (!cache.activityLogsPromise) {
          cache.activityLogsPromise = getDocs(
            query(collection(firestore, 'activityLogs'), orderBy('createdAt', 'desc'), limit(200))
          ).then((snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            cache.activityLogs = list;
            cache.activityLogsFetchedAt = Date.now();
            cache.activityLogsPromise = null;
            return list;
          });
        }
        const result = await cache.activityLogsPromise;
        if (!cancelled) setLogs(result);
      } catch {
        cache.activityLogsPromise = null;
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [firestore, enabled]);

  return logs;
}
