'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  documentId,
  getDocs,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';

export interface PoolCardTemplate {
  id: string;
  name: string;
  imageUrl: string;
  imageHint: string;
  backImageUrl?: string;
  isSold?: boolean;
  [key: string]: any;
}

// 跨頁面共享的模組級卡片快取：在 /draw、/draw/open、/bet、/lucky-bags 間切換時直接命中記憶體，不重複抓整座 allCards
const sharedCardsCache = new Map<string, PoolCardTemplate>();
const fetchedCardIds = new Set<string>();
const settledCardIds = new Set<string>();
const inFlightCardIds = new Set<string>();

/**
 * 查詢指定的 cardId 是否已經完成抓取嘗試（無論成功找到、文件已被刪除或該批次錯誤），
 * 避免元件因遺失卡片而永久停留在載入狀態。
 */
export function isCardIdSettled(id: string): boolean {
  return settledCardIds.has(id);
}

/**
 * 收集卡池陣列實際會顯示到的所有 cardId（去重，並將 A 賞／最大賞／最後賞排在最前面優先載入）
 */
function collectPoolCardIds(pools: any[] | null | undefined): string[] {
  if (!pools || pools.length === 0) return [];
  const priorityIds = new Set<string>();
  const restIds = new Set<string>();

  for (const pool of pools) {
    if (!pool) continue;
    if (pool.lastPrizeCardId) priorityIds.add(pool.lastPrizeCardId);
    if (Array.isArray(pool.cards)) {
      pool.cards.forEach((c: any, idx: number) => {
        if (!c?.cardId) return;
        if (c.tierCode === 'A' || idx === 0) {
          priorityIds.add(c.cardId);
        } else if (!priorityIds.has(c.cardId)) {
          restIds.add(c.cardId);
        }
      });
    }
    if (Array.isArray(pool.kujiTickets)) {
      for (const t of pool.kujiTickets) {
        if (t?.cardId && !priorityIds.has(t.cardId)) restIds.add(t.cardId);
      }
    }
    if (pool.cardRarities && typeof pool.cardRarities === 'object') {
      for (const id of Object.keys(pool.cardRarities)) {
        if (id && !priorityIds.has(id)) restIds.add(id);
      }
    }
  }

  return [...Array.from(priorityIds), ...Array.from(restIds)];
}

/**
 * 按需批次載入指定 cardIds 的卡片模板（附帶載入狀態），
 * 取代原本下載整座 allCards 資料庫集合，並跨頁面快取。
 */
const cacheListeners = new Set<() => void>();
const notifyCacheListeners = () => {
  cacheListeners.forEach((listener) => listener());
};

export function useCardTemplatesByIdsWithState(
  firestore: Firestore | null,
  cardIds: string[] | null | undefined
): { cardsMap: Map<string, PoolCardTemplate>; isLoading: boolean } {
  const [version, setVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const cardIdsKey = useMemo(() => {
    if (!cardIds || cardIds.length === 0) return '';
    // 保留呼叫端傳入的優先順序（A 賞／最大賞排前），僅去重不重排字母
    const unique = Array.from(new Set(cardIds.filter(Boolean)));
    return unique.join(',');
  }, [cardIds]);

  useEffect(() => {
    if (!firestore || !cardIdsKey) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const allIds = cardIdsKey.split(',').filter(Boolean);

    const onCacheUpdate = () => {
      if (cancelled) return;
      setVersion((v) => v + 1);
      setIsLoading(allIds.some((id) => inFlightCardIds.has(id)));
    };
    cacheListeners.add(onCacheUpdate);

    const missingIds = allIds.filter(
      (id) => !fetchedCardIds.has(id) && !inFlightCardIds.has(id)
    );
    if (missingIds.length === 0) {
      setIsLoading(allIds.some((id) => inFlightCardIds.has(id)));
      return () => {
        cancelled = true;
        cacheListeners.delete(onCacheUpdate);
      };
    }

    setIsLoading(true);
    missingIds.forEach((id) => inFlightCardIds.add(id));

    // 優先走輕量後端 API（fieldMask 不下載 Base64，圖片走快取代理），單批可載入 120 張；僅在 503 時降級前端 SDK
    const chunks: string[][] = [];
    for (let i = 0; i < missingIds.length; i += 120) {
      chunks.push(missingIds.slice(i, i + 120));
    }

    const fetchChunkViaClientSdk = async (ids: string[]) => {
      const subChunks: string[][] = [];
      for (let i = 0; i < ids.length; i += 30) {
        subChunks.push(ids.slice(i, i + 30));
      }
      await Promise.all(
        subChunks.map(async (sub) => {
          const snap = await getDocs(
            query(collection(firestore, 'allCards'), where(documentId(), 'in', sub))
          );
          snap.forEach((d) => {
            const data = d.data() as Record<string, any>;
            sharedCardsCache.set(d.id, {
              ...data,
              id: d.id,
              name: data.name ?? '',
              imageUrl: data.imageUrl ?? '',
              imageHint: data.imageHint ?? '',
            });
          });
        })
      );
    };

    Promise.all(
      chunks.map(async (chunk) => {
        try {
          const res = await fetch('/api/draw/pool-cards', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cardIds: chunk }),
          });
          if (res.ok) {
            const json = await res.json();
            if (json?.success && Array.isArray(json.cards)) {
              for (const card of json.cards) {
                if (card?.id) {
                  sharedCardsCache.set(card.id, {
                    ...card,
                    id: card.id,
                    name: card.name ?? '',
                    imageUrl: card.imageUrl ?? '',
                    imageHint: card.imageHint ?? '',
                  });
                }
              }
            } else {
              await fetchChunkViaClientSdk(chunk);
            }
          } else {
            await fetchChunkViaClientSdk(chunk);
          }
          chunk.forEach((id) => {
            fetchedCardIds.add(id);
            settledCardIds.add(id);
            inFlightCardIds.delete(id);
          });
          // 每完成一批立即通知 UI 更新（第一批 A 賞卡秒出，不必等後面 B/C/D 賞批次）
          notifyCacheListeners();
        } catch {
          try {
            await fetchChunkViaClientSdk(chunk);
            chunk.forEach((id) => {
              fetchedCardIds.add(id);
              settledCardIds.add(id);
              inFlightCardIds.delete(id);
            });
          } catch {
            // 單批失敗不影響其他批次，仍標記為已結案避免 UI 永久轉圈
            chunk.forEach((id) => {
              settledCardIds.add(id);
              inFlightCardIds.delete(id);
            });
          }
          notifyCacheListeners();
        }
      })
    )
      .finally(() => {
        missingIds.forEach((id) => inFlightCardIds.delete(id));
        notifyCacheListeners();
      });

    return () => {
      cancelled = true;
      cacheListeners.delete(onCacheUpdate);
    };
  }, [firestore, cardIdsKey]);

  const cardsMap = useMemo(() => {
    void version;
    return new Map(sharedCardsCache);
  }, [version]);

  return { cardsMap, isLoading };
}

/**
 * 按需批次載入指定 cardIds 的卡片模板（每次最多 30 筆 documentId IN 查詢），
 * 取代原本下載整座 allCards 資料庫集合，並跨頁面快取。
 */
export function useCardTemplatesByIds(
  firestore: Firestore | null,
  cardIds: string[] | null | undefined
): Map<string, PoolCardTemplate> {
  return useCardTemplatesByIdsWithState(firestore, cardIds).cardsMap;
}

/**
 * 按需批次載入卡池實際使用的卡片模板（每次最多 30 筆 documentId IN 查詢），
 * 取代原本下載整座 allCards 資料庫集合，並跨頁面快取。
 */
export function usePoolCardsMap(
  firestore: Firestore | null,
  pools: any[] | null | undefined
): Map<string, PoolCardTemplate> {
  const cardIds = useMemo(() => collectPoolCardIds(pools), [pools]);
  return useCardTemplatesByIds(firestore, cardIds);
}
