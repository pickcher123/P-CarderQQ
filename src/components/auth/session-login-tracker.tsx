'use client';

import { useEffect, useRef } from 'react';
import { useUser } from '@/firebase/provider';

const RESUME_INTERVAL_MS = 30 * 60 * 1000; // 30 分鐘以上無互動再次回來時，記為一次真實回訪登入

/**
 * 全站「自動保持登入」真實回訪偵測器：
 * 解決玩家因 Firebase 記住登入狀態（關閉網頁重開／隔天開啟手機瀏覽器）未經過 /login 頁，
 * 導致後台「登入紀錄」漏記真實回訪的問題。
 *
 * 觸發條件：
 * 1. 新開啟瀏覽器分頁／重開網頁（sessionStorage 尚未報到過）
 * 2. 手機／電腦分頁背景放置超過 30 分鐘後再次切換回前台（visibilitychange -> visible）
 * （搭配後端 30 分鐘去重防洗版，重新整理 F5 不會產生垃圾紀錄）
 */
export function SessionLoginTracker() {
  const { user, isUserLoading } = useUser();
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (isUserLoading || !user || typeof window === 'undefined') return;

    const uid = user.uid;
    const sessionKey = `pcarder_session_logged_${uid}`;
    const lastPingKey = `pcarder_last_session_ping_${uid}`;

    const reportReturningSession = async (reason: 'new_session' | 'visibility_resume') => {
      if (inFlightRef.current) return;
      const pathname = window.location.pathname || '/';
      // 登入頁與管理後台已有專屬紀錄機制，避免重複報到
      if (pathname.startsWith('/login') || pathname.startsWith('/admin')) return;

      const now = Date.now();
      let lastPing = 0;
      try {
        lastPing = Number(window.localStorage.getItem(lastPingKey) || 0);
      } catch {
        // ignore storage errors
      }

      if (reason === 'visibility_resume' && now - lastPing < RESUME_INTERVAL_MS) {
        return;
      }
      if (reason === 'new_session') {
        try {
          if (window.sessionStorage.getItem(sessionKey) && now - lastPing < RESUME_INTERVAL_MS) {
            return;
          }
        } catch {
          // ignore
        }
      }

      inFlightRef.current = true;
      try {
        const token = await user.getIdToken();
        if (!token) return;
        const res = await fetch('/api/auth/record-login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            persist: true,
            loginMethod: 'auto-session',
            routePath: pathname,
          }),
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok) {
          try {
            window.sessionStorage.setItem(sessionKey, '1');
            window.localStorage.setItem(lastPingKey, String(now));
          } catch {
            // ignore
          }
        }
      } catch {
        // 靜默失敗不影響使用者體驗
      } finally {
        inFlightRef.current = false;
      }
    };

    // 延遲 1.5 秒執行，確保剛從 /login 跳轉過來時讓手動登入優先完成並由後端自動去重
    const timer = window.setTimeout(() => {
      reportReturningSession('new_session');
    }, 1500);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        reportReturningSession('visibility_resume');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, isUserLoading]);

  return null;
}
