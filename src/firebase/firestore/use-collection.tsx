'use client';

import { useState, useEffect } from 'react';
import {
  Query,
  onSnapshot,
  DocumentData,
  FirestoreError,
  QuerySnapshot,
  CollectionReference,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import {
  getFirestoreTargetCacheKey,
  getCachedFirestoreData,
  setCachedFirestoreData,
} from '@/firebase/firestore/query-cache';

/** Utility type to add an 'id' field to a given type T. */
export type WithId<T> = T & { id: string };

/**
 * Interface for the return value of the useCollection hook.
 * @template T Type of the document data.
 */
export interface UseCollectionResult<T> {
  data: WithId<T>[] | null; // Document data with ID, or null.
  isLoading: boolean;       // True if loading.
  error: FirestoreError | Error | null; // Error object, or null.
  forceRefetch?: () => void;
}

/* Internal implementation of Query:
  https://github.com/firebase/firebase-js-sdk/blob/c5f08a9bc5da0d2b0207802c972d53724ccef055/packages/firestore/src/lite-api/reference.ts#L143
*/
export interface InternalQuery extends Query<DocumentData> {
  _query: {
    path: {
      canonicalString(): string;
      toString(): string;
    }
  }
}

/**
 * React hook to subscribe to a Firestore collection or query in real-time.
 */
export function useCollection<T = any>(
    memoizedTargetRefOrQuery: ((CollectionReference<DocumentData> | Query<DocumentData>) & {__memo?: boolean})  | null | undefined,
): UseCollectionResult<T> {
  type ResultItemType = WithId<T>;
  type StateDataType = ResultItemType[] | null;

  const cacheKey = getFirestoreTargetCacheKey(memoizedTargetRefOrQuery);
  const initialCached = cacheKey ? getCachedFirestoreData<ResultItemType[]>(cacheKey) : null;

  const [data, setData] = useState<StateDataType>(() => initialCached?.data ?? null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(memoizedTargetRefOrQuery) && !initialCached);
  const [error, setError] = useState<FirestoreError | Error | null>(null);
  const [tick, setTick] = useState(0);

  const forceRefetch = () => setTick(t => t + 1);

  useEffect(() => {
    if (!memoizedTargetRefOrQuery) {
      setData(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    const cached = getCachedFirestoreData<ResultItemType[]>(cacheKey);
    if (cached) {
      // 命中記憶體快取：0ms 立即顯示，同時背景掛載 onSnapshot 無縫同步最新資料
      setData(cached.data);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    setError(null);

    const unsubscribe = onSnapshot(
      memoizedTargetRefOrQuery,
      (snapshot: QuerySnapshot<DocumentData>) => {
        const results: ResultItemType[] = [];
        for (const doc of snapshot.docs) {
          results.push({ ...(doc.data() as T), id: doc.id });
        }
        setCachedFirestoreData(cacheKey, results);
        setData(results);
        setError(null);
        setIsLoading(false);
      },
      (fError: FirestoreError) => {
        console.error("Firestore useCollection Error:", fError.code, fError.message);
        
        // 只有在權限被拒絕時才拋出權限錯誤對象，否則顯示原始錯誤以便診斷（例如：缺少索引）
        if (fError.code === 'permission-denied') {
            const path: string =
              memoizedTargetRefOrQuery.type === 'collection'
                ? (memoizedTargetRefOrQuery as CollectionReference).path
                : (memoizedTargetRefOrQuery as unknown as InternalQuery)._query.path.canonicalString()

            const contextualError = new FirestorePermissionError({
              operation: 'list',
              path,
            })

            setError(contextualError)
            errorEmitter.emit('permission-error', contextualError);
        } else {
            // 其他錯誤（如 FAILED_PRECONDITION 缺少索引）直接拋出原始訊息
            setError(fError);
        }
        
        setData(null)
        setIsLoading(false)
      }
    );

    return () => unsubscribe();
  }, [memoizedTargetRefOrQuery, tick]); 

  return { data, isLoading, error, forceRefetch };
}