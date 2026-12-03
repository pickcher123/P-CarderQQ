'use client';

import type {
  CollectionReference,
  DocumentData,
  DocumentReference,
  Query,
} from 'firebase/firestore';

interface CacheEntry {
  data: any;
  ts: number;
}

const MAX_CACHE_ENTRIES = 120;
const queryCache = new Map<string, CacheEntry>();

/**
 * 從 Firestore Query / CollectionReference / DocumentReference 產出穩定的快取鍵
 * 支援一般集合、子集合、collectionGroup、where/orderBy/limit 組合與單筆文件
 */
export function getFirestoreTargetCacheKey(
  target:
    | CollectionReference<DocumentData>
    | Query<DocumentData>
    | DocumentReference<DocumentData>
    | null
    | undefined
): string | null {
  if (!target) return null;

  try {
    if (target.type === 'document') {
      return `doc:${(target as DocumentReference).path}`;
    }

    const internalQ = (target as any)?._query;
    if (internalQ) {
      // Firebase JS SDK v10/v11 內建 canonicalId / path + filters + explicitOrderBy + limit
      if (typeof internalQ.canonicalId === 'function') {
        return `q:${internalQ.canonicalId()}`;
      }
      const pathStr =
        typeof internalQ.path?.canonicalString === 'function'
          ? internalQ.path.canonicalString()
          : String(internalQ.path || (target as any).path || '');
      const cg = internalQ.collectionGroup ? `cg:${internalQ.collectionGroup}` : '';
      const filters = Array.isArray(internalQ.filters)
        ? internalQ.filters
            .map((f: any) => `${f?.field?.canonicalString?.() || ''}:${f?.op || ''}:${JSON.stringify(f?.value ?? '')}`)
            .join('|')
        : '';
      const orders = Array.isArray(internalQ.explicitOrderBy)
        ? internalQ.explicitOrderBy
            .map((o: any) => `${o?.field?.canonicalString?.() || ''}:${o?.dir || ''}`)
            .join('|')
        : '';
      const lim = internalQ.limit ?? '';
      return `q:${cg}:${pathStr}?f=${filters}&o=${orders}&l=${lim}`;
    }

    if (target.type === 'collection') {
      return `col:${(target as CollectionReference).path}`;
    }
  } catch {
    return null;
  }

  return null;
}

export function getCachedFirestoreData<T = any>(key: string | null): CacheEntry & { data: T } | null {
  if (!key) return null;
  const entry = queryCache.get(key);
  if (!entry) return null;
  // LRU refresh
  queryCache.delete(key);
  queryCache.set(key, entry);
  return entry as CacheEntry & { data: T };
}

export function setCachedFirestoreData(key: string | null, data: any): void {
  if (!key) return;
  if (queryCache.has(key)) {
    queryCache.delete(key);
  } else if (queryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey) queryCache.delete(oldestKey);
  }
  queryCache.set(key, { data, ts: Date.now() });
}

export function clearFirestoreQueryCache(): void {
  queryCache.clear();
}
