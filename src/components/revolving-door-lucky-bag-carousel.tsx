'use client';

import React,{ useState,useEffect,useRef,useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion,useReducedMotion } from 'framer-motion';
import { ChevronLeft,ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LuckyBagRedPacketCard } from '@/components/lucky-bag-red-packet-card';
import type { LuckBagWithCount } from '@/app/(main)/lucky-bags/page';

interface RevolvingDoorLuckyBagCarouselProps {
  bags: LuckBagWithCount[];
  isLoading?: boolean;
  onSelectBag?: (bag: LuckBagWithCount) => void;
  onActiveIndexChange?: (index: number) => void;
  className?: string;
}

export function RevolvingDoorLuckyBagCarousel({
  bags,
  isLoading = false,
  onSelectBag,
  onActiveIndexChange,
  className,
}: RevolvingDoorLuckyBagCarouselProps) {
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  // 觸控與拖曳處理
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef<number>(0);
  const isDragging = useRef<boolean>(false);

  const total = bags.length;

  // 使用 ref 保存 onActiveIndexChange，避免依賴引發無窮循環或額外重繪
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  useEffect(() => {
    onActiveIndexChangeRef.current = onActiveIndexChange;
  }, [onActiveIndexChange]);

  // 當總數變更導致當前索引超出範圍時，自動校正
  useEffect(() => {
    if (total > 0 && currentIndex >= total) {
      setCurrentIndex(0);
    }
  }, [total, currentIndex]);

  // 在組件渲染完成後的 Effect 中安全通知父組件當前選中索引，避免 React "Cannot update a component while rendering a different component" 警告
  useEffect(() => {
    if (total > 0) {
      const safeIndex = Math.min(Math.max(0, currentIndex), total - 1);
      onActiveIndexChangeRef.current?.(safeIndex);
    }
  }, [currentIndex, total]);

  const handleNext = useCallback(() => {
    if (total === 0) return;
    setCurrentIndex((prev) => (prev + 1) % total);
  }, [total]);

  const handlePrev = useCallback(() => {
    if (total === 0) return;
    setCurrentIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  // 使用者未懸停時自動緩慢旋轉展示 (每 6 秒)
  useEffect(() => {
    if (isHovered || total <= 1 || shouldReduceMotion) return;
    const timer = setInterval(() => {
      handleNext();
    }, 6000);
    return () => clearInterval(timer);
  }, [isHovered, total, handleNext, shouldReduceMotion]);

  // 鍵盤左右鍵導航
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      handlePrev();
    } else if (e.key === 'ArrowRight') {
      handleNext();
    }
  };

  // 手機滑動手勢 - 靈敏度優化 (從 35px 降至 22px，大幅提升輕拂時的順暢度)
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchDeltaX.current = 0;
    isDragging.current = true;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!touchStartX.current) return;
    touchDeltaX.current = e.touches[0].clientX - touchStartX.current;
  };

  const onTouchEnd = () => {
    if (!isDragging.current) return;
    isDragging.current = false;
    if (touchDeltaX.current < -22) {
      handleNext();
    } else if (touchDeltaX.current > 22) {
      handlePrev();
    }
    touchStartX.current = null;
    touchDeltaX.current = 0;
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-4xl mx-auto py-8">
        <div className="h-[440px] sm:h-[500px] w-full flex items-center justify-center">
          <div className="w-[245px] h-[445px] sm:w-[285px] sm:h-[490px] rounded-[2rem] bg-[#0a0f1c]/90 border border-amber-300/25 animate-pulse flex flex-col items-center justify-between p-6 shadow-2xl">
            <div className="w-11 h-11 rounded-full border border-amber-300/35 bg-amber-400/15" />
            <div className="h-4 w-32 bg-white/[0.06] rounded-lg" />
            <div className="h-44 w-36 bg-white/[0.04] rounded-xl border border-white/[0.06]" />
            <div className="w-full space-y-2">
              <div className="h-2 w-full bg-white/[0.06] rounded-full" />
              <div className="h-9 w-full bg-amber-400/20 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (bags.length === 0) {
    return null;
  }

  // 計算 3D 旋轉門左右翼環形位移差
  const getOffset = (index: number) => {
    let diff = (index - currentIndex) % total;
    if (diff > total / 2) diff -= total;
    if (diff < -total / 2) diff += total;
    return diff;
  };

  const handleBagClick = (bag: LuckBagWithCount, index: number) => {
    const offset = getOffset(index);
    if (offset !== 0) {
      // 點擊兩翼紅包袋：旋轉至正中央
      setCurrentIndex(index);
      return;
    }

    // 點擊正中央紅包袋：進入福袋
    if (onSelectBag) {
      onSelectBag(bag);
      return;
    }

    router.push(`/lucky-bags/${bag.id}`);
  };

  return (
    <div className={cn("relative select-none w-full max-w-5xl mx-auto pt-0 pb-1 sm:py-3 -mt-3 sm:mt-0", className)}>
      {/* 3D 旋轉門福袋舞台視角區 */}
      <div
        className="relative w-full h-[435px] sm:h-[468px] md:h-[485px] flex items-center justify-center overflow-hidden perspective-[1200px] focus:outline-none touch-pan-y"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onKeyDown={handleKeyDown}
        tabIndex={0}
      >
        {/* 舞台極簡地坪光影：柔和香檳金背光 × 細緻地平光線（無生硬橢圓虛線環） */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-1 flex flex-col items-center justify-end"
        >
          {/* 卡片底部柔和地坪環境光暈 */}
          <div
            className="w-[340px] sm:w-[560px] h-16 sm:h-20"
            style={{
              background:
                'radial-gradient(ellipse at 50% 72%, rgba(253, 230, 138, 0.14) 0%, rgba(245, 158, 11, 0.04) 48%, transparent 75%)',
            }}
          />
          {/* 中心貼地接觸陰影 */}
          <div className=" -mt-6 w-[220px] sm:w-[270px] h-3 rounded-full bg-black/75 blur-md" />
          {/* 建築感細緻地平金線 */}
          <div className="relative mt-2 w-[82%] max-w-[680px] h-px bg-gradient-to-r from-transparent via-amber-300/30 to-transparent">
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/75 to-transparent" />
          </div>
        </div>

        {/* 左側旋轉切換箭頭 (僅多於 1 個時顯示) */}
        {total > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-2 sm:left-6 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#0a0f1c]/85 hover:bg-amber-400/20 border border-amber-300/35 hover:border-amber-300/75 text-[#FDE68A] flex items-center justify-center backdrop-blur-md shadow-lg transition-all duration-150 cursor-pointer active:scale-95"
            aria-label="上一個紅包福袋"
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        {/* 右側旋轉切換箭頭 (僅多於 1 個時顯示) */}
        {total > 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-2 sm:right-6 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#0a0f1c]/85 hover:bg-amber-400/20 border border-amber-300/35 hover:border-amber-300/75 text-[#FDE68A] flex items-center justify-center backdrop-blur-md shadow-lg transition-all duration-150 cursor-pointer active:scale-95"
            aria-label="下一個紅包福袋"
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        {/* 3D 旋轉門直立「紅包袋」群 (Vertical 3D Red Packets) */}
        <div className="relative w-full h-full flex items-center justify-center transform-style-3d pointer-events-auto">
          {bags.map((bag, index) => {
            const offset = getOffset(index);
            const isCenter = offset === 0;
            const absOffset = Math.abs(offset);

            // 只呈現視野前後兩翼
            if (absOffset > 2) return null;

            // 計算 3D 旋轉門視角數值 (Red Packet Dimensions)
            let rotateY = 0;
            let translateX = '0%';
            let translateZ = 0;
            let scale = 1;
            let opacity = 1;
            let zIndex = 20;

            if (offset === 0) {
              // 正中心展示位：正視玩家，帶金光外描邊
              rotateY = 0;
              translateX = '0%';
              translateZ = 70;
              scale = 1.05;
              opacity = 1;
              zIndex = 30;
            } else if (offset === 1) {
              // 右翼一號位
              rotateY = -28;
              translateX = '58%';
              translateZ = -45;
              scale = 0.82;
              opacity = 0.78;
              zIndex = 20;
            } else if (offset === -1) {
              // 左翼一號位
              rotateY = 28;
              translateX = '-58%';
              translateZ = -45;
              scale = 0.82;
              opacity = 0.78;
              zIndex = 20;
            } else if (offset === 2) {
              // 遠右翼二號位
              rotateY = -48;
              translateX = '102%';
              translateZ = -135;
              scale = 0.66;
              opacity = 0.35;
              zIndex = 10;
            } else if (offset === -2) {
              // 遠左翼二號位
              rotateY = 48;
              translateX = '-102%';
              translateZ = -135;
              scale = 0.66;
              opacity = 0.35;
              zIndex = 10;
            }

            return (
              <motion.div
                key={bag.id}
                className="absolute w-[240px] h-[395px] sm:w-[272px] sm:h-[425px] md:w-[288px] md:h-[442px] origin-center cursor-pointer select-none"
                style={{
                  zIndex,
                  willChange: 'transform, opacity',
                  transform: 'translateZ(0)',
                }}
                animate={shouldReduceMotion ? {
                  scale: isCenter ? 1.05 : 0.82,
                  opacity,
                } : {
                  rotateY,
                  x: translateX,
                  z: translateZ,
                  scale,
                  opacity,
                }}
                transition={shouldReduceMotion ? {
                  duration: 0.15,
                  ease: [0.23, 1, 0.32, 1],
                } : {
                  type: 'spring',
                  stiffness: 320,
                  damping: 28,
                  mass: 0.8,
                }}
                onClick={() => handleBagClick(bag, index)}
              >
                <LuckyBagRedPacketCard
                  bag={bag}
                  isCenter={isCenter}
                  priority={absOffset <= 1}
                  variant="carousel"
                />
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* 底部分頁指示圓點 (Dots) */}
      {total > 1 && (
        <div className="flex items-center justify-center gap-2 mt-2">
          {bags.map((bag, idx) => (
            <button
              key={bag.id}
              onClick={() => setCurrentIndex(idx)}
              className={cn(
                "h-2 rounded-full transition-[width,background-color] duration-200 ease-out-expo cursor-pointer",
                idx === currentIndex
                  ? "w-8 bg-gradient-to-r from-amber-400 to-yellow-300 shadow-[0_0_10px_rgba(250,204,21,0.8)]"
                  : "w-2 bg-slate-700 hover:bg-slate-500"
              )}
              aria-label={`切換至第 ${idx + 1} 個紅包福袋`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
