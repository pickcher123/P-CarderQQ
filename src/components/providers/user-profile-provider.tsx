'use client';

import React, { createContext, useContext, useMemo } from 'react';
import { doc } from 'firebase/firestore';
import { useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import type { UserProfile } from '@/types/user-profile';

interface UserProfileContextValue {
  userProfile: UserProfile | null;
  isProfileLoading: boolean;
  profileError: Error | null;
}

const UserProfileContext = createContext<UserProfileContextValue>({
  userProfile: null,
  isProfileLoading: false,
  profileError: null,
});

/**
 * 全站唯一共享的 `users/{uid}` 即時訂閱 Provider。
 * 取代原本在 Layout、Header、FloatingLineButton、useIsAdmin 及各分頁各自開啟的重複 onSnapshot 監聽。
 */
export function UserProfileProvider({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();

  const userProfileRef = useMemoFirebase(() => {
    if (!firestore || !user?.uid) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user?.uid]);

  const { data: userProfile, isLoading, error } = useDoc<UserProfile>(userProfileRef);

  const value = useMemo<UserProfileContextValue>(
    () => ({
      userProfile: user?.uid ? (userProfile ?? null) : null,
      isProfileLoading: isUserLoading || (Boolean(user?.uid) && isLoading),
      profileError: error ?? null,
    }),
    [user?.uid, userProfile, isUserLoading, isLoading, error]
  );

  return (
    <UserProfileContext.Provider value={value}>
      {children}
    </UserProfileContext.Provider>
  );
}

export function useUserProfile(): UserProfileContextValue {
  return useContext(UserProfileContext);
}
