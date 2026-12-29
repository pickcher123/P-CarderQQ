'use client';

import { motion, useMotionValue, useSpring, useTransform, useReducedMotion } from 'framer-motion';
import { useMemo, useEffect, useState } from 'react';
import Image from 'next/image';

import { PLACEHOLDER_CARD_IMAGES } from '@/lib/placeholders';

const FALLBACK_IMAGES = PLACEHOLDER_CARD_IMAGES;

let cachedFloatingCardImages: string[] | null = null;

export function FloatingCardsBackground() {
  const [dbImages, setDbImages] = useState<string[]>(() => cachedFloatingCardImages || []);

  useEffect(() => {
    if (cachedFloatingCardImages && cachedFloatingCardImages.length > 0) return;
    let cancelled = false;
    fetch('/api/home/floating-cards')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const list = Array.isArray(json?.images)
          ? json.images.map((u: any) => String(u || '').trim()).filter(Boolean)
          : [];
        if (list.length > 0) {
          cachedFloatingCardImages = list;
          setDbImages(list);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const shouldReduceMotion = useReducedMotion();
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springX = useSpring(mouseX, { stiffness: 50, damping: 20 });
  const springY = useSpring(mouseY, { stiffness: 50, damping: 20 });

  useEffect(() => {
    // 觸控裝置或減少動態偏好跳過 mousemove 監聽以節省 CPU
    if (shouldReduceMotion || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) {
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      const { clientX, clientY } = e;
      const { innerWidth, innerHeight } = window;
      mouseX.set((clientX / innerWidth) - 0.5);
      mouseY.set((clientY / innerHeight) - 0.5);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [mouseX, mouseY, shouldReduceMotion]);

  // Create random positions and types for cards (Fisher-Yates 隨機洗牌高價卡)
  const cards = useMemo(() => {
    const validDbImages = (dbImages || [])
      .map((url) => String(url || '').trim())
      .filter((url) => url && !url.includes('picsum.photos'));

    const poolImages = validDbImages.length > 0 ? [...validDbImages] : [...FALLBACK_IMAGES];
    for (let i = poolImages.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [poolImages[i], poolImages[j]] = [poolImages[j], poolImages[i]];
    }

    const isMobile = typeof window !== 'undefined' ? window.innerWidth < 768 : false;
    const count = isMobile ? 3 : 5;
    
    return Array.from({ length: count }).map((_, i) => ({
      id: i,
      image: poolImages[i % poolImages.length],
      x: Math.random() * 90 + 5,
      y: Math.random() * 85 + 5,
      rotate: Math.random() * 50 - 25,
      scale: 0.35 + Math.random() * 0.45,
      delay: Math.random() * 4,
      duration: 16 + Math.random() * 10,
      floatRange: 25 + Math.random() * 35,
      depth: 0.6 + Math.random() * 1.6,
      opacity: 0.16 + Math.random() * 0.14,
    }));
  }, [dbImages]);

  return (
    <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none" style={{ perspective: '1000px' }}>
      {/* Background Gradients for subtle depth without obscuring bottom floor details */}
      <div className="absolute inset-0 bg-gradient-to-b from-primary/10 via-transparent to-transparent z-[1]" />
      
      {/* Floating Cards Container */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        {cards.map((card) => (
          <FloatingCard 
            key={card.id} 
            card={card} 
            springX={springX} 
            springY={springY}
            shouldReduceMotion={Boolean(shouldReduceMotion)}
          />
        ))}
      </div>

      {/* Decorative large circles for depth (純徑向漸層，零 blur 開銷) */}
      <div
        className="absolute top-1/4 -left-24 w-[520px] h-[520px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(251,191,36,0.12) 0%, transparent 68%)' }}
      />
      <div
        className="absolute bottom-1/4 -right-24 w-[460px] h-[460px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.09) 0%, transparent 68%)' }}
      />

      {/* Subtle bottom soft blend that doesn't abruptly cut the floor platform */}
      <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-slate-950/60 via-slate-950/20 to-transparent pointer-events-none z-[2]" />
    </div>
  );
}

function FloatingCard({ card, springX, springY, shouldReduceMotion }: { card: any, springX: any, springY: any, shouldReduceMotion: boolean }) {
  const [failed, setFailed] = useState(false);
  const moveX = useTransform(springX, (v: number) => v * 120 * card.depth);
  const moveY = useTransform(springY, (v: number) => v * 120 * card.depth);

  if (failed) return null;

  return (
    <motion.div
      className="absolute rounded-xl overflow-hidden border border-white/20 shadow-xl"
      style={{
        left: `${card.x}%`,
        top: `${card.y}%`,
        width: `${175 * card.scale}px`,
        aspectRatio: '2/3',
        opacity: card.opacity,
        x: shouldReduceMotion ? 0 : moveX,
        y: shouldReduceMotion ? 0 : moveY,
        willChange: shouldReduceMotion ? 'auto' : 'transform',
      }}
      initial={{ opacity: card.opacity, scale: card.scale, rotate: card.rotate }}
      animate={shouldReduceMotion ? {
        rotate: card.rotate,
      } : {
        rotate: [card.rotate - 5, card.rotate + 5, card.rotate - 5],
        translateY: [-card.floatRange, card.floatRange, -card.floatRange],
      }}
      transition={shouldReduceMotion ? {
        duration: 0.2,
        ease: [0.23, 1, 0.32, 1],
      } : {
        rotate: { duration: card.duration, repeat: Infinity, ease: "easeInOut" },
        translateY: { duration: card.duration, repeat: Infinity, ease: "easeInOut", delay: card.delay },
      }}
    >
      <Image
        src={card.image}
        alt=""
        fill
        unoptimized
        onError={() => setFailed(true)}
        className="object-cover h-full w-full brightness-110 contrast-105"
        sizes="160px"
        referrerPolicy="no-referrer"
      />
    </motion.div>
  );
}
