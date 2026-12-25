/**
 * 輕量伺服器端記憶體快取（TTL + 上限保護 + 前綴失效）
 */

interface ServerCacheEntry<T = any> {
  value: T;
  expiresAt: number;
  cachedAt: number;
}

const MAX_SERVER_CACHE_ENTRIES = 120;

const globalForCache = globalThis as unknown as {
  __pcarderAdminServerCache?: Map<string, ServerCacheEntry>;
};

const store: Map<string, ServerCacheEntry> =
  globalForCache.__pcarderAdminServerCache ??
  (globalForCache.__pcarderAdminServerCache = new Map<string, ServerCacheEntry>());

export function getServerCache<T = any>(key: string): { value: T; cachedAt: number } | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  store.delete(key);
  store.set(key, entry);
  return { value: entry.value as T, cachedAt: entry.cachedAt };
}

export function setServerCache<T = any>(key: string, value: T, ttlMs: number): void {
  if (store.has(key)) {
    store.delete(key);
  } else if (store.size >= MAX_SERVER_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  const now = Date.now();
  store.set(key, {
    value,
    cachedAt: now,
    expiresAt: now + Math.max(1000, ttlMs),
  });
}

export function invalidateServerCache(key: string): void {
  store.delete(key);
}

export function invalidateServerCacheByPrefix(prefix: string): void {
  if (!prefix) return;
  for (const key of Array.from(store.keys())) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
