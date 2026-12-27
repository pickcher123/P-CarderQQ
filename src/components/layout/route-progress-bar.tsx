'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';

/**
 * 頂部極細香檳金路由轉場光束：
 * - 點擊站內連結或瀏覽器前進／後退時 0ms 立即啟動
 * - 漸進減速推進，避免卡頓與死等（含 8 秒自動安全回收）
 * - 純 GPU scaleX + opacity 合成層，零重排
 */
export function RouteProgressBar() {
  const pathname = usePathname();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isVisibleRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const startProgress = useCallback(() => {
    clearTimers();
    isVisibleRef.current = true;
    setVisible(true);
    setProgress(22);

    timerRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        // 漸進減速（asymptotic crawl），視覺更自然
        const remaining = 92 - prev;
        const step = Math.max(0.8, remaining * 0.16);
        return Math.min(90, prev + step);
      });
    }, 110);

    // 若導覽被取消或逾時，8 秒後自動優雅淡出
    safetyTimerRef.current = setTimeout(() => {
      clearTimers();
      isVisibleRef.current = false;
      setVisible(false);
      setProgress(0);
    }, 8000);
  }, [clearTimers]);

  // 路徑切換完成時，順滑推進至 100% 並淡出
  useEffect(() => {
    clearTimers();
    if (isVisibleRef.current) {
      setProgress(100);
      hideTimerRef.current = setTimeout(() => {
        isVisibleRef.current = false;
        setVisible(false);
        setProgress(0);
      }, 240);
    }
  }, [pathname, clearTimers]);

  // 監聽全站內部連結點擊與瀏覽器返回／前進
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (
        !href ||
        !href.startsWith('/') ||
        href.startsWith('//') ||
        anchor.target === '_blank' ||
        anchor.hasAttribute('download')
      ) {
        return;
      }

      const nextPath = href.split('?')[0].split('#')[0];
      if (nextPath === pathname) return;

      startProgress();
    };

    const handlePopState = () => {
      startProgress();
    };

    document.addEventListener('click', handleClick, true);
    window.addEventListener('popstate', handlePopState);
    return () => {
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener('popstate', handlePopState);
      clearTimers();
    };
  }, [pathname, startProgress, clearTimers]);

  if (!visible && progress === 0) return null;

  const scale = Math.max(0, Math.min(1, progress / 100));
  const isCompleting = progress === 100;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[100] h-[2px] pointer-events-none overflow-visible"
    >
      {/* 主光束（純 GPU transform + opacity） */}
      <div
        className="relative h-full w-full origin-left bg-gradient-to-r from-amber-500/70 via-[#FDE68A] to-[#FFFBEB] transition-[transform,opacity] duration-200 ease-out-expo will-change-transform"
        style={{
          transform: `scaleX(${scale})`,
          opacity: isCompleting ? 0 : 1,
        }}
      >
        {/* 前端微光暈點 */}
        <span className="absolute right-0 top-1/2 -translate-y-1/2 w-10 h-[3px] rounded-full bg-[#FFFBEB] shadow-[0_0_12px_2px_rgba(253,230,138,0.85)]" />
      </div>
      {/* 下方極淡香檳光霧（克制擴散，不刺眼） */}
      <div
        className="h-[6px] w-full origin-left bg-gradient-to-b from-amber-300/20 to-transparent transition-[transform,opacity] duration-200 ease-out-expo will-change-transform"
        style={{
          transform: `scaleX(${scale})`,
          opacity: isCompleting ? 0 : 0.85,
        }}
      />
    </div>
  );
}
