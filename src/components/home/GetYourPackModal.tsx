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
    badge: '大獎自己挑',
    title: '自選卡池',
    enTitle: 'CUSTOM POOL',
    tagline: '自選心儀大獎 · 自訂機率與預算',
    href: '/wish-pack',
    icon: 'wish',
  },
  'god-pack': {
    id: 'god-pack',
    badge: '限量一番賞',
    title: '一番賞池',
    enTitle: 'GOD PACK',
    tagline: '限量神包拼大獎 · 明池配率開抽',
    href: '/draw?mode=god-pack',
    icon: 'god',
  },
};

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

// 實體球卡鋁箔包壓紋質感（極細縱向壓痕）
const FOIL_CRIMP_STYLE: React.CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(90deg, rgba(253,230,138,0.22) 0px, rgba(253,230,138,0.22) 1px, rgba(10,15,28,0.55) 1px, rgba(10,15,28,0.55) 4px)',
};

// 卡包表面極細對角幾何暗紋
const PACK_PATTERN_STYLE: React.CSSProperties = {
  backgroundImage:
    'radial-gradient(circle at 50% 42%, rgba(253,230,138,0.12) 0%, transparent 58%), repeating-linear-gradient(135deg, rgba(255,255,255,0.022) 0px, rgba(255,255,255,0.022) 1px, transparent 1px, transparent 10px)',
};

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

  // 每次開啟彈窗重新洗牌並預載兩個目的地頁面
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
    }, 440);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-[540px] p-0 overflow-hidden bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.9)] text-slate-100">
        {/* 頂部克制香檳柔光 */}
        <div
          className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-80 h-32 bg-amber-400/12 blur-3xl"
          aria-hidden="true"
        />

        {/* 精簡置中標題區（去框化、讓焦點集中在雙卡包） */}
        <DialogHeader className="relative z-10 px-6 pt-6 pb-2 text-center space-y-1.5">
          <div className="inline-flex items-center justify-center gap-1.5 mx-auto px-2.5 py-0.5 rounded-full bg-amber-400/[0.08] border border-amber-300/30">
            <Sparkles className="w-3 h-3 text-[#FDE68A]" />
            <span className="text-[10px] font-bold tracking-[0.2em] text-[#FDE68A] uppercase">
              MYSTERY PACK · 二選一
            </span>
          </div>
          <DialogTitle className="text-lg sm:text-xl font-black tracking-wide text-white text-center">
            選擇你的神秘卡包
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400 text-center">
            {phase === 'idle' && '兩包隨機封存「自選卡池」與「一番賞池」，點選一包立即打開'}
            {phase === 'tearing' && '正在打開密封卡包，揭曉你的戰場...'}
            {phase === 'revealed' && pickedDest && `已開啟【${pickedDest.title}】，即將自動帶你前往！`}
          </DialogDescription>
        </DialogHeader>

        {/* 雙卡包實體箔包舞台 */}
        <div className="relative z-10 px-4 sm:px-7 pt-3 pb-4">
          <div className="grid grid-cols-2 gap-3.5 sm:gap-6">
            {([0, 1] as const).map((idx) => {
              const dest = DESTINATIONS[slots[idx]];
              const isPicked = pickedIndex === idx;
              const isOther = pickedIndex !== null && pickedIndex !== idx;
              const isTearing = isPicked && phase === 'tearing';
              const isRevealed = phase === 'revealed';
              const IconComp = dest.icon === 'wish' ? Sparkles : Package;
              const tiltHoverClass =
                idx === 0
                  ? '[@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1.5 [@media(hover:hover)_and_(pointer:fine)]:hover:-rotate-[1.2deg]'
                  : '[@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1.5 [@media(hover:hover)_and_(pointer:fine)]:hover:rotate-[1.2deg]';

              return (
                <motion.button
                  key={idx}
                  type="button"
                  disabled={phase !== 'idle'}
                  onClick={() => handlePickPack(idx)}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
                  animate={
                    isPicked
                      ? {
                          opacity: 1,
                          y: isTearing ? -8 : -4,
                          scale: isTearing ? 1.04 : 1.02,
                        }
                      : isOther
                      ? {
                          opacity: isRevealed ? 0.36 : 0.22,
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
                    duration: isTearing ? 0.3 : 0.28,
                    delay: phase === 'idle' ? idx * 0.06 : 0,
                    ease: EASE_OUT,
                  }}
                  className={cn(
                    'group relative w-full text-left focus:outline-none select-none transition-transform duration-200 ease-out-expo',
                    phase === 'idle'
                      ? cn('cursor-pointer active:scale-[0.97]', tiltHoverClass)
                      : 'cursor-default'
                  )}
                >
                  {/* 懸停／選中底部微光投影 */}
                  <div
                    className={cn(
                      'pointer-events-none absolute -inset-x-2 -bottom-2 h-6 rounded-full blur-xl transition-opacity duration-200',
                      isPicked
                        ? 'bg-amber-400/30 opacity-100'
                        : 'bg-amber-400/20 opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100'
                    )}
                    aria-hidden="true"
                  />

                  {/* 實體鋁箔卡包本體 */}
                  <div
                    className={cn(
                      'relative aspect-[3/4.35] w-full rounded-2xl overflow-hidden border transition-[border-color,box-shadow] duration-200',
                      isPicked
                        ? 'border-amber-300/75 bg-gradient-to-b from-[#1a2236] via-[#0e1526] to-[#080c16] shadow-[0_18px_44px_rgba(251,191,36,0.22),inset_0_1px_0_rgba(253,230,138,0.35)]'
                        : 'border-white/[0.14] bg-gradient-to-b from-[#161f33] via-[#0d1424] to-[#080c16] shadow-[0_12px_30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-300/60 [@media(hover:hover)_and_(pointer:fine)]:group-hover:shadow-[0_18px_40px_rgba(251,191,36,0.16),inset_0_1px_0_rgba(253,230,138,0.28)]'
                    )}
                  >
                    {/* 頂部實體壓紋箔封條（打開時向上掀飛） */}
                    <motion.div
                      animate={
                        isTearing || (isPicked && isRevealed)
                          ? { y: -36, rotate: idx === 0 ? -10 : 10, opacity: 0 }
                          : { y: 0, rotate: 0, opacity: 1 }
                      }
                      transition={{ duration: 0.36, ease: EASE_OUT }}
                      className="relative z-20 h-7 sm:h-8 w-full bg-gradient-to-b from-[#3d3017] via-[#261e10] to-[#1a150b] border-b border-dashed border-amber-300/40 flex items-center justify-center overflow-hidden"
                    >
                      {/* 壓紋細節層 */}
                      <div className="absolute inset-0 opacity-70" style={FOIL_CRIMP_STYLE} />
                      {/* 左右微缺口（模擬易撕口） */}
                      <span className="absolute left-0 bottom-0 w-1.5 h-1.5 bg-[#0a0f1c] rounded-tr-full" />
                      <span className="absolute right-0 bottom-0 w-1.5 h-1.5 bg-[#0a0f1c] rounded-tl-full" />
                      <span className="relative z-10 px-2.5 py-0.5 rounded-full bg-[#0a0f1c]/75 border border-amber-300/30 text-[9px] font-black tracking-[0.26em] text-[#FDE68A]">
                        SEALED
                      </span>
                    </motion.div>

                    {/* 打開瞬間的頂部金光裂縫與脈衝 */}
                    <AnimatePresence>
                      {isTearing && (
                        <motion.div
                          initial={{ opacity: 0, scaleY: 0.4 }}
                          animate={{ opacity: [0, 1, 0.3], scaleY: [0.4, 1.1, 1] }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.42, ease: EASE_OUT }}
                          style={{ transformOrigin: 'top' }}
                          className="pointer-events-none absolute inset-0 z-30 bg-gradient-to-b from-[#FFF3C4]/65 via-amber-300/20 to-transparent"
                        />
                      )}
                    </AnimatePresence>

                    {/* 卡包內部精緻內容層 */}
                    <div
                      className="relative z-10 h-[calc(100%-2.75rem)] sm:h-[calc(100%-3rem)]"
                      style={PACK_PATTERN_STYLE}
                    >
                      {/* 內框裝飾邊線（收藏卡包感） */}
                      <div
                        className={cn(
                          'pointer-events-none absolute inset-2.5 sm:inset-3 rounded-xl border transition-colors duration-200',
                          isPicked
                            ? 'border-amber-300/35'
                            : 'border-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-300/30'
                        )}
                        aria-hidden="true"
                      >
                        {/* 四角香檳金微角標 */}
                        <span className="absolute -top-px -left-px w-2.5 h-2.5 border-t-2 border-l-2 border-amber-300/60 rounded-tl-[4px]" />
                        <span className="absolute -top-px -right-px w-2.5 h-2.5 border-t-2 border-r-2 border-amber-300/60 rounded-tr-[4px]" />
                        <span className="absolute -bottom-px -left-px w-2.5 h-2.5 border-b-2 border-l-2 border-amber-300/60 rounded-bl-[4px]" />
                        <span className="absolute -bottom-px -right-px w-2.5 h-2.5 border-b-2 border-r-2 border-amber-300/60 rounded-br-[4px]" />
                      </div>

                      {/* 桌機懸停斜向金屬流光掃過 */}
                      {phase === 'idle' && (
                        <div
                          className="pointer-events-none absolute inset-0 -translate-x-full [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-full transition-transform duration-700 ease-out bg-gradient-to-r from-transparent via-[#FDE68A]/[0.14] to-transparent skew-x-[-18deg]"
                          aria-hidden="true"
                        />
                      )}

                      <AnimatePresence mode="wait">
                        {!isRevealed ? (
                          <motion.div
                            key="sealed"
                            initial={false}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={{ duration: 0.16, ease: EASE_OUT }}
                            className="relative z-10 flex flex-col items-center justify-between h-full px-4 py-5 sm:py-6 text-center"
                          >
                            {/* 頂部品牌與編號 */}
                            <div className="space-y-0.5">
                              <div className="font-brand text-[11px] sm:text-xs font-black tracking-[0.26em] bg-gradient-to-r from-amber-100 via-[#FDE68A] to-amber-300 bg-clip-text text-transparent">
                                P+CARDER
                              </div>
                              <div className="text-[10px] font-semibold tracking-[0.18em] text-slate-400 tabular-nums">
                                PACK NO.0{idx + 1}
                              </div>
                            </div>

                            {/* 中央典藏箔印菱形徽章 */}
                            <div className="relative flex items-center justify-center my-1">
                              {/* 柔和放射光 */}
                              <div className="absolute w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-amber-400/12 blur-xl [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-amber-300/22 transition-colors duration-200" />
                              {/* 外圈細菱形 */}
                              <div className="relative w-16 h-16 sm:w-[74px] sm:h-[74px] rotate-45 rounded-xl border border-amber-300/35 bg-gradient-to-br from-amber-300/[0.12] via-[#0e1526]/90 to-[#0a0f1c] [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-300/75 shadow-[inset_0_1px_0_rgba(253,230,138,0.3),0_8px_20px_rgba(0,0,0,0.45)] flex items-center justify-center transition-colors duration-200">
                                {/* 內圈細框 */}
                                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg border border-amber-200/20 flex items-center justify-center">
                                  <span className="-rotate-45 font-brand font-black text-2xl sm:text-3xl bg-gradient-to-b from-[#FFF9E6] via-[#FDE68A] to-amber-500 bg-clip-text text-transparent drop-shadow-[0_2px_10px_rgba(251,191,36,0.35)]">
                                    ?
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* 底部操作膠囊 */}
                            <div className="w-full flex flex-col items-center gap-1.5">
                              <span className="text-[9px] tracking-[0.22em] text-slate-500 uppercase">
                                HOBBY EDITION
                              </span>
                              <div className="inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-amber-300/30 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-gradient-to-r [@media(hover:hover)_and_(pointer:fine)]:group-hover:from-[#FDE68A] [@media(hover:hover)_and_(pointer:fine)]:group-hover:to-amber-400 [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-amber-200 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-[#120d02] text-[11px] sm:text-xs font-extrabold text-[#FDE68A] transition-colors duration-200">
                                <span>{isTearing ? '打開中...' : '點此打開'}</span>
                              </div>
                            </div>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="revealed"
                            initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.94 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ duration: 0.3, ease: EASE_OUT }}
                            className="relative z-10 flex flex-col items-center justify-between h-full px-4 py-5 sm:py-6 text-center"
                          >
                            {/* 角落勾選標記 */}
                            {isPicked && (
                              <span className="absolute top-4 right-4 w-5 h-5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] flex items-center justify-center shadow-sm">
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

                            <div className="flex flex-col items-center gap-2.5 my-1">
                              <div
                                className={cn(
                                  'w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center border',
                                  isPicked
                                    ? 'bg-gradient-to-b from-amber-300/22 to-amber-500/10 border-amber-300/55 text-[#FDE68A] shadow-[0_8px_24px_rgba(251,191,36,0.22)]'
                                    : 'bg-white/[0.04] border-white/[0.1] text-slate-400'
                                )}
                              >
                                <IconComp className="w-6 h-6 sm:w-7 sm:h-7" />
                              </div>
                              <div>
                                <div className="text-[10px] font-bold tracking-[0.22em] text-amber-200/75 uppercase">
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
                    </div>

                    {/* 底部實體鋁箔壓紋條 */}
                    <div
                      className="pointer-events-none relative z-20 h-4 w-full bg-gradient-to-t from-[#362a14] via-[#221b0f] to-[#16120b] border-t border-amber-300/25 overflow-hidden"
                      aria-hidden="true"
                    >
                      <div className="absolute inset-0 opacity-65" style={FOIL_CRIMP_STYLE} />
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* 底部直達列（去框輕量化，焦點留在卡包） */}
        <div className="relative z-10 px-5 sm:px-7 pb-5 pt-1">
          {phase === 'revealed' && pickedDest ? (
            <div className="space-y-2.5">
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
            <div className="flex items-center justify-center gap-2 pt-2 border-t border-white/[0.07] text-[11px] text-slate-400">
              <span className="text-slate-500">想直接選池？</span>
              <button
                type="button"
                onClick={() => navigateNow(DESTINATIONS['wish-pack'].href)}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold text-slate-300 hover:text-[#FDE68A] hover:bg-amber-400/[0.1] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-[#FDE68A]" />
                <span>自選卡池</span>
              </button>
              <span className="text-slate-700">·</span>
              <button
                type="button"
                onClick={() => navigateNow(DESTINATIONS['god-pack'].href)}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold text-slate-300 hover:text-[#FDE68A] hover:bg-amber-400/[0.1] transition-colors cursor-pointer"
              >
                <Package className="w-3 h-3 text-[#FDE68A]" />
                <span>一番賞池</span>
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
