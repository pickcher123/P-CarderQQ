'use client';

import { useMemo, useEffect, useState } from 'react';
import { useUser, useFirestore } from '@/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { useUserProfile } from '@/components/providers/user-profile-provider';

export const SUPER_ADMIN_EMAILS = [
  'pickcher123@gmail.com',
];

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const cleanEmail = email.toLowerCase().trim();
  return SUPER_ADMIN_EMAILS.some(adminEmail => adminEmail.toLowerCase().trim() === cleanEmail);
}

// 模組級快取：每個登入帳號只做一次 admins/* 單次讀取，避免跨頁重複開 2 條即時 onSnapshot
interface CachedAdminCheck {
  hasAdminDoc: boolean;
  isAdminByCollection: boolean;
}
const adminCheckCache = new Map<string, CachedAdminCheck>();
const adminCheckInflight = new Map<string, Promise<CachedAdminCheck>>();

function isDocMarkedAdmin(data: any, uid: string): boolean {
  if (!data) return false;
  const role = String(data.role || '').toLowerCase().trim();
  return role === 'admin' || role === 'superadmin' || data.isAdmin === true || data.uid === uid;
}

export function useIsAdmin() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const { userProfile, isProfileLoading } = useUserProfile();

  const cleanEmail = user?.email?.toLowerCase().trim() || '';
  const cacheKey = user?.uid ? `${user.uid}|${cleanEmail}` : '';

  const isSuperAdmin = useMemo(() => isSuperAdminEmail(user?.email), [user?.email]);

  const isProfileAdmin = useMemo(() => {
    const role = userProfile?.role?.toLowerCase()?.trim();
    return (
      role === 'admin' ||
      role === 'superadmin' ||
      userProfile?.isAdmin === true ||
      (userProfile as any)?.is_admin === true
    );
  }, [userProfile]);

  const [adminCheck, setAdminCheck] = useState<CachedAdminCheck | null>(() =>
    cacheKey ? (adminCheckCache.get(cacheKey) ?? null) : null
  );
  const [isCheckingAdmins, setIsCheckingAdmins] = useState(false);

  // 僅在非超級管理員且尚未確認為 admin 時，進行單次快取 getDoc 查詢（零常駐監聽）
  useEffect(() => {
    if (!firestore || !user?.uid || isSuperAdmin) {
      setAdminCheck(null);
      setIsCheckingAdmins(false);
      return;
    }

    const cached = adminCheckCache.get(cacheKey);
    if (cached) {
      setAdminCheck(cached);
      setIsCheckingAdmins(false);
      return;
    }

    let cancelled = false;
    setIsCheckingAdmins(true);

    let promise = adminCheckInflight.get(cacheKey);
    if (!promise) {
      promise = (async () => {
        try {
          const [uidSnap, emailSnap] = await Promise.all([
            getDoc(doc(firestore, 'admins', user.uid)).catch(() => null),
            cleanEmail ? getDoc(doc(firestore, 'admins', cleanEmail)).catch(() => null) : Promise.resolve(null),
          ]);
          const uidData = uidSnap?.exists() ? uidSnap.data() : null;
          const emailData = emailSnap?.exists() ? emailSnap.data() : null;
          const result: CachedAdminCheck = {
            hasAdminDoc: Boolean(uidSnap?.exists()),
            isAdminByCollection:
              isDocMarkedAdmin(uidData, user.uid) ||
              Boolean(emailData && (String(emailData.role || '').toLowerCase() === 'admin' || emailData.isAdmin === true || emailSnap?.id)),
          };
          adminCheckCache.set(cacheKey, result);
          return result;
        } catch {
          return { hasAdminDoc: false, isAdminByCollection: false };
        } finally {
          adminCheckInflight.delete(cacheKey);
        }
      })();
      adminCheckInflight.set(cacheKey, promise);
    }

    promise.then((res) => {
      if (!cancelled) {
        setAdminCheck(res);
        setIsCheckingAdmins(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [firestore, user?.uid, cleanEmail, cacheKey, isSuperAdmin]);

  const isAdmin = Boolean(isSuperAdmin || isProfileAdmin || adminCheck?.isAdminByCollection);

  // 當被指派的管理員登入時，背景同步確保 users/{uid} 與 admins/{uid} 皆具備完整管理員標記
  useEffect(() => {
    if (!firestore || !user || !isAdmin || !adminCheck) return;

    const needsUserSync = userProfile && (userProfile.role !== 'admin' || !userProfile.isAdmin);
    const needsAdminDocSync = !adminCheck.hasAdminDoc;

    if (needsUserSync || needsAdminDocSync) {
      try {
        setDoc(
          doc(firestore, 'users', user.uid),
          { role: 'admin', isAdmin: true, updatedAt: serverTimestamp() },
          { merge: true }
        ).catch(() => {});

        setDoc(
          doc(firestore, 'admins', user.uid),
          { uid: user.uid, email: cleanEmail, role: 'admin', isAdmin: true, updatedAt: serverTimestamp() },
          { merge: true }
        ).catch(() => {});

        adminCheckCache.set(cacheKey, { hasAdminDoc: true, isAdminByCollection: true });
      } catch {
        // 忽略背景同步錯誤
      }
    }
  }, [firestore, user, isAdmin, userProfile, adminCheck, cleanEmail, cacheKey]);

  const isLoading =
    isUserLoading ||
    (!isSuperAdmin && !isAdmin && (isProfileLoading || isCheckingAdmins));

  return {
    user,
    userProfile,
    isAdmin,
    isSuperAdmin,
    isLoading,
  };
}
