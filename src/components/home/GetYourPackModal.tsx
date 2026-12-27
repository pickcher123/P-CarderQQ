'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Sparkles, Package, ArrowRight, Check } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type PackDestinationId = 'wish-pack' | 'god-pack';

interface PackDestination {
  id: PackDestinationId;
  badge: string;
  title: string;
  enTitle: string;
  tagline: string;
  href: string;
  icon: 'wish' | 'god';
}

const DESTINATIONS: Record<PackDestinationId, PackDestination> = {
  'wish-pack': {
    id: 'wish-pack',
    badge: '自選許願池',
    title: '許願卡包',
    enTitle: 'WISH PACK',
    tagline: '自選心儀大獎 · 自訂機率與預算',
    href: '/wish-pack',
    icon: 'wish',
  },
  'god-pack': {
    id: 'god-pack',
    badge: '限量一番賞',
    title: '一番賞池',
    enTitle: 'GOD PACK',
    tagline: '限量神包拼大獎 · 公開透明開抽',
    href: '/draw?mode=god-pack',
    icon: 'god',
  },
};

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

interface GetYourPackModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GetYourPackModal({ open, onOpenChange }: GetYourPackModalProps) {
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();

  const [slots, setSlots] = useState<[PackDestinationId, PackDestinationId]>([
    'wish-pack',
    'god-pack',
  ]);
  const [phase, setPhase] = useState<'idle' | 'tearing' | 'revealed'>('idle');
  const [pickedIndex, setPickedIndex] = useState<0 | 1 | null>(null);

  const tearTimerRef = useRef<number | null>(null);
  const navTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (tearTimerRef.current !== null) {
      window.clearTimeout(tearTimerRef.current);
      tearTimerRef.current = null;
    }
    if (navTimerRef.current !== null) {
      window.clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
  };

  // 每次開啟彈窗時重新隨機洗牌並預載兩個目的地頁面
  useEffect(() => {
    if (open) {
      clearTimers();
      const shuffled: [PackDestinationId, PackDestinationId] =
        Math.random() < 0.5 ? ['wish-pack', 'god-pack'] : ['god-pack', 'wish-pack'];
      setSlots(shuffled);
      setPhase('idle');
      setPickedIndex(null);
      router.prefetch('/wish-pack');
      router.prefetch('/draw?mode=god-pack');
    } else {
      clearTimers();
    }
    return () => clearTimers();
  }, [open, router]);

  const pickedDest = pickedIndex !== null ? DESTINATIONS[slots[pickedIndex]] : null;

  const navigateNow = (href: string) => {
    clearTimers();
    onOpenChange(false);
    router.push(href);
  };

  const handlePickPack = (index: 0 | 1) => {
    if (phase !== 'idle') return;
    const dest = DESTINATIONS[slots[index]];
    setPickedIndex(index);

    if (shouldReduceMotion) {
      setPhase('revealed');
      navTimerRef.current = window.setTimeout(() => {
        navigateNow(dest.href);
      }, 850);
      return;
    }

    setPhase('tearing');
    tearTimerRef.current = window.setTimeout(() => {
      setPhase('revealed');
      navTimerRef.current = window.setTimeout(() => {
        navigateNow(dest.href);
      }, 1150);
    }, 420);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-[540px] p-0 overflow-hidden bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-slate-100">
        {/* 頂部克制香檳金柔光 */}
        <div
          className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-72 h-24 bg-amber-400/12 blur-2xl"
          aria-hidden="true"
        />

        {/* 標題列 */}
        <DialogHeader className="relative z-10 px-5 sm:px-6 pt-5 pb-3 text-left border-b border-white/[0.08]">
          <div className="flex items-center gap-3 pr-7">
            <span className="w-[3px] h-8 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
            <div>
              <DialogTitle className="text-base sm:text-lg font-black tracking-wide text-white flex items-center gap-2">
                <span>選擇你的神秘卡包</span>
                <span className="text-[10px] font-bold tracking-widest uppercase px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-300/35 text-[#FDE68A]">
                  二選一
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400 mt-0.5">
                {phase === 'idle' && '隨機藏有「許願卡包」與「一番賞池」，點選一包立即打開前往'}
                {phase === 'tearing' && '正在打開神秘卡包，揭曉今日戰場...'}
                {phase === 'revealed' && pickedDest && `已開啟【${pickedDest.title}】，即將自動帶您前往！`}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* 雙卡包選擇舞台 */}
        <div className="relative z-10 px-4 sm:px-6 pt-5 pb-4">
          <div className="grid grid-cols-2 gap-3 sm:gap-5">
            {([0, 1] as const).map((idx) => {
              const dest = DESTINATIONS[slots[idx]];
              const isPicked = pickedIndex === idx;
              const isOther = pickedIndex !== null && pickedIndex !== idx;
              const isTearing = isPicked && phase === 'tearing';
              const isRevealed = phase === 'revealed';
              const IconComp = dest.icon === 'wish' ? Sparkles : Package;

              return (
                <motion.button
                  key={idx}
                  type="button"
                  disabled={phase !== 'idle'}
                  onClick={() => handlePickPack(idx)}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.96 }}
                  animate={
                    isPicked
                      ? {
                          opacity: 1,
                          y: isTearing ? -6 : -3,
                          scale: isTearing ? 1.04 : 1.02,
                        }
                      : isOther
                      ? {
                          opacity: isRevealed ? 0.42 : 0.25,
                          y: 4,
                          scale: 0.94,
                        }
                      : {
                          opacity: 1,
                          y: 0,
                          scale: 1,
                        }
                  }
                  transition={{
                    duration: isTearing ? 0.32 : 0.28,
                    delay: phase === 'idle' ? idx * 0.06 : 0,
                    ease: EASE_OUT,
                  }}
                  className={cn(
                    'group relative w-full text-left focus:outline-none select-none',
                    phase === 'idle' ? 'cursor-pointer active:scale-[0.97]' : 'cursor-default'
                  )}
                >
                  {/* 卡包本體容器 */}
                  <div
                    className={cn(
                      'relative aspect-[3/4.2] w-full rounded-xl overflow-hidden border transition-[border-color,background-color,box-shadow] duration-200',
                      isPicked
                        ? 'border-amber-300/75 bg-gradient-to-b from-amber-400/[0.14] via-[#111829] to-[#0a0f1c] shadow-[0_14px_38px_rgba(251,191,36,0.22)]'
                        : 'border-white/[0.12] bg-gradient-to-b from-[#151d30] via-[#0e1525] to-[#080c17] [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-300/55 [@media(hover:hover)_and_(pointer:fine)]:group-hover:shadow-[0_12px_32px_rgba(251,191,36,0.14)]'
                    )}
                  >
                    {/* 頂部銀箔鋸齒封條（撕開時往上掀飛） */}
                    <motion.div
                      animate={
                        isTearing || (isPicked && isRevealed)
                          ? { y: -32, rotate: idx === 0 ? -9 : 9, opacity: 0 }
                          : { y: 0, rotate: 0, opacity: 1 }
                      }
                      transition={{ duration: 0.36, ease: EASE_OUT }}
                      className="relative z-20 h-6 sm:h-7 w-full bg-gradient-to-r from-[#2c2210] via-[#6e5525] to-[#2c2210] border-b border-amber-300/45 flex items-center justify-between px-2.5"
                    >
                      <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />
                      <span className="mx-2 text-[9px] font-black tracking-[0.22em] text-[#FDE68A]/90">
                        SEALED
                      </span>
                      <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />
                    </motion.div>

                    {/* 撕開瞬間的香檳金光脈衝 */}
                    <AnimatePresence>
                      {isTearing && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: [0, 0.95, 0.35], scale: [0.92, 1.05, 1.02] }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.4, ease: EASE_OUT }}
                          className="pointer-events-none absolute inset-0 z-30 bg-gradient-to-b from-[#FDE68A]/55 via-amber-300/20 to-transparent"
                        />
                      )}
                    </AnimatePresence>

                    {/* 封閉神秘狀態 vs 揭曉結果狀態 */}
                    <AnimatePresence mode="wait">
                      {!isRevealed ? (
                        <motion.div
                          key="sealed"
                          initial={false}
                          exit={{ opacity: 0, scale: 0.96 }}
                          transition={{ duration: 0.16, ease: EASE_OUT }}
                          className="relative z-10 flex flex-col items-center justify-between h-[calc(100%-1.5rem)] sm:h-[calc(100%-1.75rem)] px-3 py-4 sm:py-5 text-center"
                        >
                          {/* 桌機懸停斜向金屬掃光 */}
                          <div
                            className="pointer-events-none absolute inset-0 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-tr from-transparent via-amber-200/[0.08] to-transparent"
                            aria-hidden="true"
                          />

                          <div className="space-y-1">
                            <div className="text-[10px] font-bold tracking-[0.24em] text-amber-200/80 uppercase">
                              P+CARDER
                            </div>
                            <div className="text-[11px] font-semibold text-slate-400 tabular-nums">
                              MYSTERY PACK 0{idx + 1}
                            </div>
                          </div>

                          {/* 中央立體神秘徽章 */}
                          <div className="relative flex items-center justify-center my-1">
                            <div className="absolute w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-amber-400/10 blur-xl [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-amber-300/20 transition-colors duration-200" />
                            <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/[0.04] border border-amber-300/35 [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-300/70 flex items-center justify-center shadow-[inset_0_1px_0_rgba(253,230,138,0.2)] transition-colors duration-200">
                              <span className="font-brand font-black text-2xl sm:text-3xl bg-gradient-to-b from-[#FFF7D6] via-[#FDE68A] to-amber-500 bg-clip-text text-transparent">
                                ?
                              </span>
                            </div>
                          </div>

                          {/* 底部引導標籤 */}
                          <div className="w-full space-y-1.5">
                            <div className="inline-flex items-center justify-center gap-1 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.1] [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-amber-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-200 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-[#120d02] text-[11px] sm:text-xs font-bold text-[#FDE68A] transition-colors duration-200">
                              <span>{isTearing ? '打開中...' : '點此打開'}</span>
                            </div>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="revealed"
                          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.28, ease: EASE_OUT }}
                          className="relative z-10 flex flex-col items-center justify-between h-[calc(100%-1.5rem)] sm:h-[calc(100%-1.75rem)] px-3 py-4 sm:py-5 text-center"
                        >
                          {/* 角落已選勾選標記 */}
                          {isPicked && (
                            <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] flex items-center justify-center shadow-sm">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          )}

                          <span
                            className={cn(
                              'text-[10px] font-bold tracking-wider px-2.5 py-0.5 rounded-full border',
                              isPicked
                                ? 'bg-amber-400/15 border-amber-300/45 text-[#FDE68A]'
                                : 'bg-white/[0.04] border-white/[0.1] text-slate-400'
                            )}
                          >
                            {isPicked ? dest.badge : `另一包：${dest.badge}`}
                          </span>

                          <div className="flex flex-col items-center gap-2 my-1">
                            <div
                              className={cn(
                                'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center border',
                                isPicked
                                  ? 'bg-gradient-to-b from-amber-300/20 to-amber-500/10 border-amber-300/50 text-[#FDE68A]'
                                  : 'bg-white/[0.04] border-white/[0.1] text-slate-400'
                              )}
                            >
                              <IconComp className="w-6 h-6 sm:w-7 sm:h-7" />
                            </div>
                            <div>
                              <div className="text-[10px] font-bold tracking-[0.2em] text-amber-200/75 uppercase">
                                {dest.enTitle}
                              </div>
                              <div className="text-base sm:text-lg font-black text-white mt-0.5">
                                {dest.title}
                              </div>
                            </div>
                          </div>

                          <p className="text-[11px] text-slate-300/90 leading-snug line-clamp-2">
                            {dest.tagline}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* 底部銀箔壓紋裝飾條 */}
                    <div
                      className="pointer-events-none absolute bottom-0 inset-x-0 h-2 bg-gradient-to-r from-[#261e0e] via-[#59441e] to-[#261e0e] border-t border-amber-300/25 opacity-80"
                      aria-hidden="true"
                    />
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* 底部狀態列 / 自動前往進度與直接前往按鈕 */}
        <div className="relative z-10 px-4 sm:px-6 pb-5 pt-1">
          {phase === 'revealed' && pickedDest ? (
            <div className="space-y-2.5">
              {/* 進度條 */}
              <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: shouldReduceMotion ? 0.8 : 1.1, ease: 'linear' }}
                  style={{ transformOrigin: 'left' }}
                  className="h-full w-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400"
                />
              </div>
              <button
                type="button"
                onClick={() => navigateNow(pickedDest.href)}
                className="w-full h-11 rounded-xl font-black text-sm tracking-wide bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] hover:brightness-105 active:scale-[0.98] transition-[filter,transform] duration-150 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>立即進入 {pickedDest.title}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-[11px] text-slate-400">
              <span className="text-[10.5px] text-slate-400 pl-1 hidden sm:inline">或直接前往：</span>
              <div className="flex items-center justify-center gap-2 flex-1 sm:flex-initial">
                <button
                  type="button"
                  onClick={() => navigateNow(DESTINATIONS['wish-pack'].href)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:text-[#FDE68A] hover:bg-amber-400/[0.12] border border-transparent hover:border-amber-300/35 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" />
                  <span>許願卡包</span>
                </button>
                <span className="text-slate-600">｜</span>
                <button
                  type="button"
                  onClick={() => navigateNow(DESTINATIONS['god-pack'].href)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:text-[#FDE68A] hover:bg-amber-400/[0.12] border border-transparent hover:border-amber-300/35 transition-colors cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5 text-[#FDE68A]" />
                  <span>一番賞池</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
