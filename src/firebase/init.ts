import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { firebaseConfig } from './config';

let cachedFirestoreInstance: Firestore | null = null;

function getOrInitFirestore(firebaseApp: FirebaseApp): Firestore {
  if (cachedFirestoreInstance) return cachedFirestoreInstance;
  const dbId = (firebaseConfig as any)?.firestoreDatabaseId;

  // 瀏覽器端啟用 IndexedDB 持久本地快取 + 多分頁協調，重整網頁後仍可 <50ms 秒讀已快取資料
  if (typeof window !== 'undefined') {
    try {
      cachedFirestoreInstance = dbId
        ? initializeFirestore(
            firebaseApp,
            { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) },
            dbId
          )
        : initializeFirestore(firebaseApp, {
            localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
          });
      return cachedFirestoreInstance;
    } catch {
      // HMR 或先前已初始化時安全降級回 getFirestore
    }
  }

  cachedFirestoreInstance = dbId ? getFirestore(firebaseApp, dbId) : getFirestore(firebaseApp);
  return cachedFirestoreInstance;
}

// IMPORTANT: DO NOT MODIFY THIS FUNCTION
export function initializeFirebase() {
  if (!getApps().length) {
    // Force initialization using our config object to ensure consistency
    // and avoid App Hosting auto-initialization conflicts.
    const firebaseApp = initializeApp(firebaseConfig);
    return getSdks(firebaseApp);
  }

  // If already initialized, return the SDKs with the already initialized App
  return getSdks(getApp());
}

export function getSdks(firebaseApp: FirebaseApp) {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: getOrInitFirestore(firebaseApp),
    // Explicitly pass the storage bucket to ensure it's always initialized correctly
    storage: getStorage(firebaseApp, firebaseConfig.storageBucket)
  };
}
