'use client';

import { useMemo } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion, useReducedMotion } from 'framer-motion';

interface CelebrationVFXProps {
  type: 'none' | 'rare' | 'legendary';
}

export function CelebrationVFX({ type }: CelebrationVFXProps) {
  const shouldReduceMotion = useReducedMotion();
  const isNone = type === 'none';
  const isLegendary = type === 'legendary';
  const colorClass = isLegendary ? 'text-amber-300' : 'text-cyan-400';
  const starCount = isLegendary ? 12 : 8;

  // Memoize particle bursts (GPU-friendly count for smooth 60fps on mobile)
  const stars = useMemo(() => {
    if (isNone) return [];
    return Array.from({ length: starCount }).map((_, i) => ({
      id: i,
      rotation: i * (360 / starCount) + (Math.random() * 12 - 6),
      translation: 80 + Math.random() * (isLegendary ? 320 : 200),
      delay: Math.random() * 0.3,
      size: isLegendary ? (i % 3 === 0 ? "w-5 h-5 sm:w-6 sm:h-6" : "w-3.5 h-3.5 sm:w-4 sm:h-4") : "w-3 h-3 sm:w-3.5 sm:h-3.5",
    }));
  }, [starCount, isLegendary, isNone]);

  // Floating ambient embers (lightweight count)
  const embers = useMemo(() => {
    if (!isLegendary) return [];
    return Array.from({ length: 6 }).map((_, i) => ({
      id: i,
      left: 12 + i * 15 + Math.random() * 6,
      size: 4 + (i % 3),
      duration: 2.2 + (i % 3) * 0.45,
      delay: i * 0.25,
    }));
  }, [isLegendary]);

  if (isNone) return null;

  return (
    <div className="absolute inset-0 pointer-events-none z-[100] overflow-hidden">
      {/* 1. 震撼瞬間金白強光全螢幕閃光 (Instant Full-Screen Flash) */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, isLegendary ? 0.9 : 0.55, 0] }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
        className={cn(
          "absolute inset-0 z-50",
          isLegendary ? "bg-gradient-to-b from-amber-100 via-yellow-200 to-amber-400/40" : "bg-cyan-100/70"
        )}
      />

      {/* 2. 全螢幕暗角聚光與黃金光暈氛圍（純徑向漸層取代全螢幕 inset box-shadow，大幅降低重繪負擔） */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
        className="absolute inset-0 z-10"
        style={{
          background: isLegendary
            ? 'radial-gradient(ellipse at center, transparent 42%, rgba(245,158,11,0.22) 78%, rgba(0,0,0,0.78) 100%)'
            : 'radial-gradient(ellipse at center, transparent 48%, rgba(6,182,212,0.18) 82%, rgba(0,0,0,0.55) 100%)',
        }}
      />

      {/* 3. 360 度旋轉傳奇天光射線（純 CSS 旋轉交由合成器執行緒，並限縮紋理尺寸避免舊手機顯存爆量） */}
      {isLegendary && (
        <div
          className={cn(
            "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[780px] sm:h-[780px] rounded-full pointer-events-none z-10 opacity-45 will-change-transform transform-gpu",
            !shouldReduceMotion && "animate-[spin_24s_linear_infinite]"
          )}
          style={{
            background: `conic-gradient(
              from 0deg,
              transparent 0deg,
              rgba(251, 191, 36, 0.42) 15deg,
              transparent 30deg,
              transparent 60deg,
              rgba(245, 158, 11, 0.35) 75deg,
              transparent 90deg,
              transparent 120deg,
              rgba(251, 191, 36, 0.42) 135deg,
              transparent 150deg,
              transparent 180deg,
              rgba(245, 158, 11, 0.35) 195deg,
              transparent 210deg,
              transparent 240deg,
              rgba(251, 191, 36, 0.42) 255deg,
              transparent 270deg,
              transparent 300deg,
              rgba(245, 158, 11, 0.35) 315deg,
              transparent 330deg,
              transparent 360deg
            )`,
            maskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
            WebkitMaskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
          }}
        />
      )}

      {/* 4. 核心同心圓衝擊波光波 (Expanding Radial Shockwave Aura) */}
      <motion.div 
        initial={{ scale: shouldReduceMotion ? 1 : 0.9, opacity: 0.7 }}
        animate={shouldReduceMotion ? { scale: 1, opacity: 0.55 } : { 
          scale: isLegendary ? [0.85, 1.35, 1.05] : [0.9, 1.1, 1],
          opacity: isLegendary ? [0.85, 0.5, 0.7] : [0.75, 0.4, 0.5] 
        }}
        transition={shouldReduceMotion ? { duration: 0.25 } : { duration: 1.5, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] rounded-full pointer-events-none z-15 will-change-transform"
        style={{ 
          background: isLegendary 
            ? 'radial-gradient(circle, rgba(245,158,11,0.65) 0%, rgba(251,191,36,0.3) 40%, transparent 75%)' 
            : 'radial-gradient(circle, rgba(6,182,212,0.45) 0%, transparent 70%)'
        }} 
      />

      {/* 6. 四面擴散流星金星炸裂粒子 (Star Bursts) */}
      {!shouldReduceMotion && stars.map((star) => (
        <div 
          key={star.id} 
          className={cn("absolute animate-firework z-30 pointer-events-none will-change-transform transform-gpu", colorClass)}
          style={{ 
            left: '50%', 
            top: '50%',
            transform: `rotate(${star.rotation}deg) translate(${star.translation}px)`,
            animationDelay: `${star.delay}s`,
            opacity: 0
          }}
        >
          <Star className={cn(star.size, "fill-current opacity-90")} />
        </div>
      ))}

      {/* 7. 傳奇專屬：向上飄散的金粉火花 (Floating Golden Embers) */}
      {isLegendary && !shouldReduceMotion && embers.map((ember) => (
        <motion.div
          key={ember.id}
          initial={{ 
            x: `${ember.left}vw`, 
            y: '105vh', 
            opacity: 0, 
            scale: 0.5 
          }}
          animate={{ 
            y: '-10vh', 
            opacity: [0, 0.9, 0.8, 0],
            scale: [0.5, 1.2, 0.8] 
          }}
          transition={{ 
            duration: ember.duration, 
            delay: ember.delay,
            repeat: Infinity,
            ease: "easeOut"
          }}
          className="absolute rounded-full bg-gradient-to-t from-amber-400 to-yellow-200 z-20 pointer-events-none will-change-transform transform-gpu"
          style={{
            width: ember.size,
            height: ember.size,
          }}
        />
      ))}
    </div>
  );
}
