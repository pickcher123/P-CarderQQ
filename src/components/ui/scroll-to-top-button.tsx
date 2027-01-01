'use client';

import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ScrollToTopButton({ threshold = 420 }: { threshold?: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > threshold);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);

  const scrollToTop = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="回到頂部"
      title="回到頂部"
      className={cn(
        'fixed right-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-amber-300/40 bg-[#0a0f1c]/90 backdrop-blur-xl text-[#FDE68A] shadow-[0_10px_28px_rgba(0,0,0,0.75)] transition-all duration-200 ease-out-expo active:scale-95 cursor-pointer',
        'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6',
        '[@media(hover:hover)]:hover:border-amber-300/75 [@media(hover:hover)]:hover:bg-[#131b30]',
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      )}
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  );
}
