'use client';

import { useState, useEffect } from 'react';
import {
  Query,
  getDocs,
  DocumentData,
  FirestoreError,
  CollectionReference,
  getDoc,
  DocumentReference,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import {
  getFirestoreTargetCacheKey,
  getCachedFirestoreData,
  setCachedFirestoreData,
} from '@/firebase/firestore/query-cache';

const REQUEST_FRESH_TTL_MS = 3 * 60 * 1000;
const inFlightRequests = new Map<string, Promise<any>>();

/** Utility type to add an 'id' field to a given type T. */
type WithId<T> = T & { id: string };

export interface UseRequestResult<T> {
  data: T | null;
  isLoading: boolean;
  error: FirestoreError | Error | null;
  refetch: () => void;
  forceRefetch: () => void;
}

/**
 * Hook to perform a one-time fetch (getDoc or getDocs) instead of a real-time listener.
 * This is significantly more cost-effective for static data or dashboards that don't need real-time updates.
 */
export function useRequest<T = any>(
  memoizedTarget: CollectionReference<DocumentData> | Query<DocumentData> | DocumentReference<DocumentData> | null | undefined
): UseRequestResult<T> {
  const cacheKey = getFirestoreTargetCacheKey(memoizedTarget);
  const initialCached = cacheKey ? getCachedFirestoreData<T>(cacheKey) : null;

  const [data, setData] = useState<any>(() => initialCached?.data ?? null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(memoizedTarget) && !initialCached);
  const [error, setError] = useState<FirestoreError | Error | null>(null);
  const [tick, setTick] = useState(0);

  const refetch = () => setTick((t) => t + 1);

  useEffect(() => {
    if (!memoizedTarget) {
      setData(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    const cached = getCachedFirestoreData<T>(cacheKey);
    const isForced = tick > 0;

    if (cached && !isForced) {
      setData(cached.data);
      setIsLoading(false);
      setError(null);
      // 45 秒內直接命中快取，免網路往返
      if (Date.now() - cached.ts < REQUEST_FRESH_TTL_MS) {
        return;
      }
    } else if (!cached) {
      setIsLoading(true);
    }

    let isMounted = true;
    setError(null);

    const fetchData = async () => {
      try {
        const executeRead = async (): Promise<any> => {
          if (memoizedTarget.type === 'collection' || memoizedTarget.type === 'query') {
            const snapshot = await getDocs(memoizedTarget as Query<DocumentData>);
            return snapshot.docs.map((doc) => ({ ...(doc.data() as any), id: doc.id }));
          } else if (memoizedTarget.type === 'document') {
            const snapshot = await getDoc(memoizedTarget as DocumentReference<DocumentData>);
            return snapshot.exists() ? { ...(snapshot.data() as any), id: snapshot.id } : null;
          }
          return null;
        };

        let result: any;
        if (cacheKey && !isForced) {
          let promise = inFlightRequests.get(cacheKey);
          if (!promise) {
            promise = executeRead().finally(() => { inFlightRequests.delete(cacheKey); });
            inFlightRequests.set(cacheKey, promise);
          }
          result = await promise;
        } else {
          result = await executeRead();
        }

        setCachedFirestoreData(cacheKey, result);
        if (isMounted) {
          setData(result);
          setError(null);
        }
      } catch (fError: any) {
        console.error('Firestore useRequest Error:', fError.code, fError.message);
        if (isMounted) {
          if (fError.code === 'permission-denied') {
            const contextualError = new FirestorePermissionError({
              operation: memoizedTarget.type === 'document' ? 'get' : 'list',
              path: (memoizedTarget as any).path || 'query',
            });
            setError(contextualError);
            errorEmitter.emit('permission-error', contextualError);
          } else {
            setError(fError);
          }
          setData(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [memoizedTarget, tick]);

  if (memoizedTarget && !(memoizedTarget as any).__memo) {
    throw new Error(memoizedTarget + ' was not properly memoized using useMemoFirebase');
  }

  return { data, isLoading, error, refetch, forceRefetch: refetch };
}
