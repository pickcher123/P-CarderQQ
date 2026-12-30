'use client';

import { useState,useMemo,useRef,useEffect } from 'react';
import { ChevronLeft,ChevronRight,Crown,Loader2,Heart } from 'lucide-react';
import { SafeImage } from '@/components/safe-image';
import { DiamondIcon,PPlusIcon,SportCategoryIcon,resolveSportCategoryKey } from '@/components/icons';
import { getSafeRemaining,getSafeTotal,isPoolEndedOrSoldOut } from '@/lib/draw-utils';
import { cn } from '@/lib/utils';

interface DrawRevolvingStageProps {
  pools: any[];
  allCardsMap: Map<string, any>;
  getCategoryName?: (categoryId: string) => string | undefined;
  onOpenPool: (pool: any) => void;
  favoriteIds?: string[];
  onToggleFavorite?: (poolId: string) => void;
}

interface PackTheme {
  editionLabel: string;
  bodyGradient: string;
  foilTint: string;
  accentGlow: string;
  borderColor: string;
  crimpBg: string;
  crimpStroke: string;
  badgeText: string;
}

/** 依分類名稱或卡池名稱配對專屬系列卡包塗裝（統一暗黑曜石本體 × 克制香檳金／系列微光，襯托球卡本體） */
function resolvePackTheme(categoryName?: string, poolName?: string, isFeatured?: boolean): PackTheme {
  const key = `${categoryName || ''} ${poolName || ''}`.toLowerCase();

  if (key.includes('籃球') || key.includes('nba') || key.includes('basketball') || key.includes('bk-')) {
    return {
      editionLabel: 'BASKETBALL EDITION',
      bodyGradient: 'from-[#1d1914] via-[#0f1320] to-[#080b14]',
      foilTint: 'rgba(253, 230, 138, 0.22)',
      accentGlow: 'rgba(251, 191, 36, 0.28)',
      borderColor: 'border-amber-300/65',
      crimpBg: '#1c1710',
      crimpStroke: 'rgba(253, 230, 138, 0.42)',
      badgeText: 'NBA / 籃球',
    };
  }
  if (key.includes('棒球') || key.includes('mlb') || key.includes('baseball') || key.includes('bb-')) {
    return {
      editionLabel: 'BASEBALL EDITION',
      bodyGradient: 'from-[#111c30] via-[#0c1322] to-[#070b14]',
      foilTint: 'rgba(125, 211, 252, 0.20)',
      accentGlow: 'rgba(56, 189, 248, 0.24)',
      borderColor: 'border-sky-300/55',
      crimpBg: '#0e1829',
      crimpStroke: 'rgba(186, 230, 253, 0.36)',
      badgeText: 'MLB / 棒球',
    };
  }
  if (key.includes('足球') || key.includes('soccer') || key.includes('football') || key.includes('uefa') || key.includes('sc-')) {
    return {
      editionLabel: 'FOOTBALL EDITION',
      bodyGradient: 'from-[#0f2220] via-[#0b161b] to-[#070c12]',
      foilTint: 'rgba(110, 231, 183, 0.18)',
      accentGlow: 'rgba(52, 211, 153, 0.22)',
      borderColor: 'border-emerald-300/55',
      crimpBg: '#0d1d1b',
      crimpStroke: 'rgba(167, 243, 208, 0.36)',
      badgeText: '足球系列',
    };
  }
  if (key.includes('寶可夢') || key.includes('pokemon') || key.includes('ptcg') || key.includes('pk-')) {
    return {
      editionLabel: 'POKEMON EDITION',
      bodyGradient: 'from-[#1c142b] via-[#101020] to-[#080912]',
      foilTint: 'rgba(216, 180, 254, 0.20)',
      accentGlow: 'rgba(192, 132, 252, 0.24)',
      borderColor: 'border-violet-300/55',
      crimpBg: '#171124',
      crimpStroke: 'rgba(221, 214, 254, 0.36)',
      badgeText: '寶可夢系列',
    };
  }
  if (key.includes('女孩') || key.includes('啦啦') || key.includes('女優') || key.includes('idol')) {
    return {
      editionLabel: 'STARLIGHT EDITION',
      bodyGradient: 'from-[#241320] via-[#130e1c] to-[#080912]',
      foilTint: 'rgba(253, 164, 175, 0.20)',
      accentGlow: 'rgba(251, 113, 133, 0.22)',
      borderColor: 'border-rose-300/55',
      crimpBg: '#1e101b',
      crimpStroke: 'rgba(254, 205, 211, 0.36)',
      badgeText: '星光限定',
    };
  }
  return {
    editionLabel: isFeatured ? 'SIGNATURE GOLD' : 'COLLECTOR EDITION',
    bodyGradient: 'from-[#1a1814] via-[#0e121f] to-[#070a12]',
    foilTint: 'rgba(253, 230, 138, 0.18)',
    accentGlow: 'rgba(253, 230, 138, 0.26)',
    borderColor: 'border-amber-300/60',
    crimpBg: '#17140e',
    crimpStroke: 'rgba(253, 230, 138, 0.35)',
    badgeText: '典藏系列',
  };
}

/** 找出卡池中最具代表性的「最大獎卡片」圖片與名稱（嚴格排除未開出的隱藏 SP 卡，防止劇透） */
function resolveTopPrizeCard(pool: any, allCardsMap: Map<string, any>): {
  imageUrl: string;
  cardName: string;
  price: number;
} {
  const entries = Array.isArray(pool?.cards) ? pool.cards : [];
  let bestCard: { imageUrl: string; cardName: string; price: number } | null = null;
  const isHiddenSpEntry = (entry: any) => {
    const tier = pool?.cardTiers?.[entry?.cardId] || entry?.tierCode;
    if (tier !== 'SP') return false;
    const qty = Number(entry?.quantity ?? 0);
    return !pool?.spRevealed || qty > 0;
  };

  for (const entry of entries) {
    if (isHiddenSpEntry(entry)) continue;
    const qty = Number(entry?.quantity ?? 0);
    if (qty <= 0) continue;
    const cardDoc = entry?.cardId ? allCardsMap.get(entry.cardId) : null;
    const img = String(cardDoc?.imageUrl || entry?.imageUrl || '').trim();
    if (!img) continue;
    const price = Number(cardDoc?.sellPrice ?? entry?.sellPrice ?? 0);
    const name = String(cardDoc?.name || entry?.name || '');
    if (!bestCard || price > bestCard.price) {
      bestCard = { imageUrl: img, cardName: name, price };
    }
  }

  if (!bestCard) {
    for (const entry of entries) {
      if (isHiddenSpEntry(entry)) continue;
      const cardDoc = entry?.cardId ? allCardsMap.get(entry.cardId) : null;
      const img = String(cardDoc?.imageUrl || entry?.imageUrl || '').trim();
      if (!img) continue;
      const price = Number(cardDoc?.sellPrice ?? entry?.sellPrice ?? 0);
      const name = String(cardDoc?.name || entry?.name || '');
      if (!bestCard || price > bestCard.price) {
        bestCard = { imageUrl: img, cardName: name, price };
      }
    }
  }

  if (bestCard) return bestCard;

  const rawPoolImg = String(pool?.imageUrl || '').trim();
  const safePoolImg = rawPoolImg && !rawPoolImg.includes('picsum.photos') ? rawPoolImg : '';

  return {
    imageUrl: safePoolImg,
    cardName: String(pool?.name || '精選大獎'),
    price: 0,
  };
}

/** 實體鋁箔卡包頂部／底部鋸齒封口 SVG */
function FoilZigzagEdge({ position, fill }: { position: 'top' | 'bottom'; fill: string }) {
  const teeth = 28;
  const width = 280;
  const step = width / teeth;
  const points: string[] = [];
  if (position === 'top') {
    points.push(`0,6`);
    for (let i = 0; i < teeth; i++) {
      const x1 = i * step + step / 2;
      const x2 = (i + 1) * step;
      points.push(`${x1.toFixed(1)},0 ${x2.toFixed(1)},6`);
    }
    points.push(`${width},6 0,6`);
  } else {
    points.push(`0,0`);
    for (let i = 0; i < teeth; i++) {
      const x1 = i * step + step / 2;
      const x2 = (i + 1) * step;
      points.push(`${x1.toFixed(1)},6 ${x2.toFixed(1)},0`);
    }
    points.push(`${width},0 0,0`);
  }

  return (
    <svg
      viewBox={`0 0 ${width} 6`}
      preserveAspectRatio="none"
      className="w-full h-[6px] block shrink-0"
      aria-hidden="true"
    >
      <polygon points={points.join(' ')} fill={fill} />
    </svg>
  );
}

export function DrawRevolvingStage({
  pools,
  allCardsMap,
  getCategoryName,
  onOpenPool,
  favoriteIds = [],
  onToggleFavorite,
}: DrawRevolvingStageProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const safeIndex = pools.length > 0 ? ((activeIndex % pools.length) + pools.length) % pools.length : 0;
  const activePool = pools[safeIndex] || null;

  useEffect(() => {
    if (activeIndex >= pools.length) {
      setActiveIndex(0);
    }
  }, [pools.length, activeIndex]);

  const handlePrev = () => {
    if (pools.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + pools.length) % pools.length);
  };

  const handleNext = () => {
    if (pools.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % pools.length);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === 'ArrowRight') handleNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pools.length]);

  const poolPrizeMap = useMemo(() => {
    const map = new Map<string, { imageUrl: string; cardName: string; price: number }>();
    pools.forEach((p) => {
      map.set(p.id, resolveTopPrizeCard(p, allCardsMap));
    });
    return map;
  }, [pools, allCardsMap]);

  if (!activePool) return null;

  const activeCategoryName = getCategoryName?.(activePool.categoryId);
  const activeTheme = resolvePackTheme(activeCategoryName, activePool.name, activePool.isFeatured);
  const activeSportKey = resolveSportCategoryKey(`${activeCategoryName || ''} ${activePool.name || ''}`);
  const activePrize = poolPrizeMap.get(activePool.id);
  const activeRemaining = getSafeRemaining(activePool);
  const activeTotal = getSafeTotal(activePool);
  const activeRemainPct = Math.max(0, Math.min(100, Math.round((activeRemaining / Math.max(1, activeTotal)) * 100)));

  const getRelativeOffset = (idx: number): number => {
    const n = pools.length;
    if (n <= 1) return 0;
    let diff = idx - safeIndex;
    if (diff > n / 2) diff -= n;
    if (diff < -n / 2) diff += n;
    return diff;
  };

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* 焦點卡池主題舞台標題（保留充裕留白，避免壓迫下方卡包） */}
      <div
        key={activePool.id}
        onClick={() => onOpenPool(activePool)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenPool(activePool);
          }
        }}
        className="relative z-30 w-full max-w-2xl px-4 pt-0.5 pb-2 sm:pb-2.5 flex flex-col items-center text-center cursor-pointer group animate-in fade-in duration-300"
      >
        {/* 頂部細緻系列標籤 */}
        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#0a0f1c]/90 border border-white/[0.1] mb-1">
          <SportCategoryIcon category={activeSportKey} className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[10.5px] sm:text-[11px] font-bold tracking-wider text-slate-200">
            {activeTheme.badgeText}
          </span>
        </div>

        {/* 卡池主標題（高對比實色香檳金 + 兩側細金線裝飾） */}
        <div className="flex items-center justify-center gap-3 sm:gap-4 w-full">
          <span className="hidden sm:block h-px w-10 md:w-14 bg-gradient-to-r from-transparent to-amber-300/45 shrink-0" aria-hidden="true" />
          <h2 className="text-xl sm:text-[26px] font-black tracking-[-0.02em] leading-tight text-[#FDE68A] drop-shadow-[0_2px_16px_rgba(253,230,138,0.2)] [@media(hover:hover)]:group-hover:brightness-110 transition-[filter] duration-150 line-clamp-1">
            {activePool.name}
          </h2>
          <span className="hidden sm:block h-px w-10 md:w-14 bg-gradient-to-l from-transparent to-amber-300/45 shrink-0" aria-hidden="true" />
        </div>
      </div>

      {/* 3D 旋轉門舞台（精準收斂高度，桌機 1280×800 首屏完整容納不超出一屏） */}
      <div
        className="relative w-full max-w-[920px] h-[320px] sm:h-[420px] flex items-center justify-center overflow-x-clip overflow-y-visible"
        style={{ perspective: '1300px' }}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          const delta = endX - touchStartXRef.current;
          touchStartXRef.current = null;
          if (delta > 38) handlePrev();
          else if (delta < -38) handleNext();
        }}
      >
        {/* 舞台環境光暈 */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] sm:w-[420px] sm:h-[420px] rounded-full bg-[radial-gradient(circle,rgba(253,230,138,0.11)_0%,rgba(245,158,11,0.03)_48%,transparent_72%)] blur-2xl pointer-events-none" />
        {/* 展台底部柔光投影 */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[72%] max-w-xl h-px bg-gradient-to-r from-transparent via-amber-300/30 to-transparent pointer-events-none" />
        <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-[170px] sm:w-[230px] h-5 rounded-full bg-black/75 blur-md pointer-events-none" />

        {/* 左右切換箭頭（精工曜石圓鍵，帶頂部斜面高光與按壓回饋） */}
        {pools.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="上一個卡池"
              className="absolute left-3 sm:left-4 z-40 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-gradient-to-b from-[#172138] to-[#0a0f1c] border border-white/[0.12] border-t-white/[0.22] [@media(hover:hover)]:hover:border-amber-300/70 text-slate-200 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.92] flex items-center justify-center transition-[border-color,color,transform,box-shadow] duration-150 ease-[var(--ease-out)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_10px_28px_rgba(0,0,0,0.75)]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="下一個卡池"
              className="absolute right-3 sm:right-4 z-40 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-gradient-to-b from-[#172138] to-[#0a0f1c] border border-white/[0.12] border-t-white/[0.22] [@media(hover:hover)]:hover:border-amber-300/70 text-slate-200 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.92] flex items-center justify-center transition-[border-color,color,transform,box-shadow] duration-150 ease-[var(--ease-out)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_10px_28px_rgba(0,0,0,0.75)]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* 旋轉門實體鋁箔卡包列（外層羽化淡出、內層維持完整 3D 透視，與星空背景無縫融合零邊界感） */}
        <div className="relative w-full h-full [mask-image:linear-gradient(to_right,transparent_0%,black_14%,black_86%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_14%,black_86%,transparent_100%)]">
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{ perspective: '1300px', transformStyle: 'preserve-3d' }}
        >
          {pools.map((pool, idx) => {
            const offset = getRelativeOffset(idx);
            const absOffset = Math.abs(offset);
            if (absOffset > 2 || (absOffset === 2 && pools.length < 5)) return null;

            const isCenter = offset === 0;
            const prize = poolPrizeMap.get(pool.id);
            const catName = getCategoryName?.(pool.categoryId);
            const theme = resolvePackTheme(catName, pool.name, pool.isFeatured);
            const poolRemaining = getSafeRemaining(pool);
            const poolTotal = getSafeTotal(pool);
            const poolIsEnded = isPoolEndedOrSoldOut(pool);
            const poolEndedLabel =
              Boolean((pool as any).endedEarly) || String((pool as any).status || '').toLowerCase() === 'ended'
                ? '已結束'
                : '已完售';
            const poolRemainPct = poolIsEnded
              ? 0
              : Math.max(0, Math.min(100, Math.round((poolRemaining / Math.max(1, poolTotal)) * 100)));
            const poolLowStock = !poolIsEnded && poolRemainPct <= 20;
            const poolIsPPoint = pool.currency === 'p-point';
            const poolIsBoth = pool.currency === 'both';

            const translateX =
              offset === 0
                ? '0%'
                : offset === -1
                ? '-92%'
                : offset === 1
                ? '92%'
                : offset === -2
                ? '-164%'
                : '164%';
            const scale = offset === 0 ? 1 : absOffset === 1 ? 0.77 : 0.58;
            const rotateY = offset === 0 ? 0 : offset < 0 ? 26 : -26;
            const opacity = offset === 0 ? 1 : absOffset === 1 ? 0.68 : 0.28;
            const zIndex = offset === 0 ? 30 : absOffset === 1 ? 20 : 10;

            return (
              <div
                key={pool.id}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isCenter) onOpenPool(pool);
                    else setActiveIndex(idx);
                  }
                }}
                onClick={() => {
                  if (isCenter) {
                    onOpenPool(pool);
                  } else {
                    setActiveIndex(idx);
                  }
                }}
                style={{
                  transform: `translate3d(${translateX}, 0, 0) scale(${scale}) rotateY(${rotateY}deg)`,
                  opacity,
                  zIndex,
                }}
                className={cn(
                  'absolute transition-[transform,opacity] duration-300 ease-out-expo will-change-transform cursor-pointer focus:outline-none group',
                  isCenter ? 'w-[192px] sm:w-[248px]' : 'w-[180px] sm:w-[234px] brightness-[0.78] [@media(hover:hover)]:hover:brightness-95'
                )}
              >
                {/* 焦點／精選卡包背後柔和光暈（往外擴散 -inset-6/-inset-8，讓卡包四週透出淡淡金光） */}
                {(isCenter || pool.isFeatured) && (
                  <div
                    className={cn(
                      'absolute -inset-6 sm:-inset-8 rounded-[36px] blur-2xl transition-opacity pointer-events-none',
                      pool.isFeatured
                        ? 'opacity-90 animate-pulse'
                        : 'hidden sm:block opacity-70 group-hover:opacity-95'
                    )}
                    style={{
                      background: pool.isFeatured
                        ? 'radial-gradient(circle, rgba(253, 230, 138, 0.50) 0%, rgba(245, 158, 11, 0.24) 48%, transparent 75%)'
                        : `radial-gradient(circle, ${theme.accentGlow} 0%, transparent 70%)`,
                    }}
                  />
                )}

                {/* 實體鋁箔卡包本體（頂部鋸齒 + 金屬壓封 + 枕頭立體膨脹 + 底部鋸齒） */}
                <div
                  className={cn(
                    'relative flex flex-col transition-transform duration-300 shadow-2xl scale-[0.84] sm:scale-100 origin-center',
                    isCenter && 'sm:group-hover:-translate-y-1.5 sm:group-hover:scale-[1.02]',
                    pool.isFeatured
                      ? '[filter:drop-shadow(0_0_26px_rgba(253,230,138,0.42))_drop-shadow(0_16px_28px_rgba(0,0,0,0.8))]'
                      : isCenter
                        ? 'sm:[filter:drop-shadow(0_20px_30px_rgba(0,0,0,0.85))]'
                        : 'sm:[filter:drop-shadow(0_12px_18px_rgba(0,0,0,0.7))]'
                  )}
                >
                  {/* 1. 頂部鋸齒鋁箔邊 */}
                  <FoilZigzagEdge position="top" fill={theme.crimpBg} />

                  {/* 2. 頂部金屬熱壓封口帶 */}
                  <div
                    className="relative h-3.5 w-full flex items-center justify-center overflow-hidden border-x border-amber-300/25"
                    style={{
                      backgroundColor: theme.crimpBg,
                      backgroundImage: `linear-gradient(180deg, rgba(255,255,255,0.14) 0%, transparent 45%, rgba(0,0,0,0.55) 100%), repeating-linear-gradient(90deg, ${theme.crimpStroke} 0px, ${theme.crimpStroke} 1.5px, transparent 1.5px, transparent 5px)`,
                    }}
                  >
                    <div className="absolute inset-x-0 bottom-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent" />
                  </div>

                  {/* 3. 卡包鼓脹主體（含雙側撕口 + 3D 鋁箔光澤） */}
                  <div
                    className={cn(
                      'relative overflow-hidden border-x bg-gradient-to-b',
                      theme.bodyGradient,
                      pool.isFeatured
                        ? 'border-amber-300 ring-1 ring-amber-300/75 animate-champagne-breathe shadow-[0_0_26px_rgba(253,230,138,0.38),inset_0_0_24px_rgba(253,230,138,0.22)]'
                        : isCenter
                          ? theme.borderColor
                          : 'border-white/15'
                    )}
                  >
                    {/* 左／右側真實撕開缺口 (Tear Notch) */}
                    <span
                      className="absolute top-3 -left-[5px] w-2.5 h-2.5 rotate-45 bg-[#0a0f1c] border-r border-t border-amber-300/45 z-30 pointer-events-none"
                      aria-hidden="true"
                    />
                    <span
                      className="absolute top-3 -right-[5px] w-2.5 h-2.5 rotate-45 bg-[#0a0f1c] border-l border-b border-amber-300/45 z-30 pointer-events-none"
                      aria-hidden="true"
                    />

                    {/* 3D 枕頭立體膨脹陰影 + 鋁箔雙側金屬反光條 */}
                    <div
                      className="absolute inset-0 pointer-events-none z-20"
                      style={{
                        background:
                          'linear-gradient(90deg, rgba(0,0,0,0.58) 0%, rgba(255,255,255,0.11) 11%, rgba(255,255,255,0.02) 26%, transparent 50%, rgba(255,255,255,0.02) 74%, rgba(255,255,255,0.12) 89%, rgba(0,0,0,0.60) 100%)',
                      }}
                    />
                    {/* 頂部與底部膨脹弧光 */}
                    <div
                      className="absolute inset-0 pointer-events-none z-20"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(253,230,138,0.12) 0%, transparent 14%, transparent 86%, rgba(0,0,0,0.55) 100%)',
                      }}
                    />
                    {/* 全息斜向掃光（滑鼠移上更亮） */}
                    <div
                      className={cn(
                        'absolute -inset-full bg-gradient-to-tr from-transparent via-amber-200/[0.12] to-transparent rotate-12 transition-transform duration-700 pointer-events-none z-20',
                        isCenter ? 'translate-x-0 group-hover:translate-x-12' : '-translate-x-10 opacity-40'
                      )}
                    />

                    {/* 精選卡包專屬：低調奢華香檳金斜向流光掃過（每 3.8 秒輕掃一次） */}
                    {pool.isFeatured && (
                      <div className="absolute inset-0 overflow-hidden pointer-events-none z-20">
                        <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-[#FEF3C7]/35 to-transparent animate-foil-sweep" />
                      </div>
                    )}

                    {/* 卡包頂部燙金品牌頭標（焦點卡包顯示系列印記，側邊卡包顯示卡池名稱方便辨識） */}
                    <div className="relative z-10 px-2.5 pt-2 pb-1.5 flex items-center justify-between gap-1.5">
                      <div className="flex flex-col items-start min-w-0">
                        <span className="text-[9.5px] font-black tracking-[0.18em] bg-gradient-to-r from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent leading-none">
                          P+ CARDER
                        </span>
                        <span
                          className={cn(
                            'mt-0.5 truncate max-w-full',
                            isCenter
                              ? 'text-[8.5px] font-mono font-bold tracking-[0.14em] text-amber-200/75 uppercase'
                              : 'text-[9.5px] font-black tracking-wide text-white'
                          )}
                          title={pool.name}
                        >
                          {isCenter ? theme.editionLabel : pool.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          title={theme.badgeText}
                          className="w-6 h-6 rounded-full bg-black/45 border border-amber-300/30 flex items-center justify-center shrink-0"
                        >
                          <SportCategoryIcon
                            category={resolveSportCategoryKey(`${getCategoryName?.(pool.categoryId) || ''} ${pool.name || ''}`)}
                            className="w-3.5 h-3.5"
                          />
                        </span>
                        {onToggleFavorite && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(pool.id);
                            }}
                            aria-label={favoriteIds.includes(pool.id) ? '取消追蹤此卡池' : '追蹤此卡池'}
                            title={favoriteIds.includes(pool.id) ? '已追蹤（點擊取消）' : '追蹤此卡池'}
                            className={cn(
                              'w-6 h-6 rounded-full flex items-center justify-center border transition-all active:scale-90 cursor-pointer relative z-30',
                              favoriteIds.includes(pool.id)
                                ? 'bg-rose-500/20 border-rose-400/60 text-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.35)]'
                                : 'bg-black/45 border-white/15 text-slate-300 hover:text-rose-300 hover:border-rose-400/45'
                            )}
                          >
                            <Heart
                              className={cn(
                                'w-3 h-3 transition-transform',
                                favoriteIds.includes(pool.id) && 'fill-rose-400 scale-110'
                              )}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 中央「大獎卡片透明展示窗」— 內含自適應氛圍模糊底圖，橫卡/直卡皆無死黑空洞 */}
                    <div className="relative z-10 px-2.5 pb-2">
                      <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden border border-amber-300/40 bg-[#050811] shadow-[inset_0_2px_18px_rgba(0,0,0,0.85),0_6px_20px_rgba(0,0,0,0.6)]">
                        {/* 底層：大獎卡自身放大模糊作為環境氛圍光（僅桌機焦點卡啟用，確保手機旋轉門 60fps 順滑） */}
                        {isCenter && prize?.imageUrl && (
                          <div className="hidden sm:block absolute inset-0 scale-125 blur-xl opacity-45 saturate-150 pointer-events-none">
                            <SafeImage
                              src={prize.imageUrl}
                              alt=""
                              fill
                              className="object-cover"
                              sizes="240px"
                            />
                          </div>
                        )}
                        {/* 氛圍漸層壓暗，讓前景卡片更跳出 */}
                        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/65 pointer-events-none" />

                        {/* 前景：清晰銳利的大獎實體卡片本體（載入中顯示 Loading... 絕不顯示充數佔位圖） */}
                        {prize?.imageUrl ? (
                          <div className="relative w-full h-full p-2 flex items-center justify-center">
                            <div className="relative w-full h-full sm:drop-shadow-[0_10px_22px_rgba(0,0,0,0.9)]">
                              <SafeImage
                                src={prize.imageUrl}
                                alt={prize.cardName || pool.name}
                                fill
                                className="object-contain transition-transform duration-300 sm:group-hover:scale-[1.04]"
                                sizes="(max-width: 640px) 210px, 250px"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#0a0f1c] text-[#FDE68A]/80">
                            <Loader2 className="w-6 h-6 animate-spin text-amber-300/80" />
                            <span className="text-[11px] font-bold tracking-widest uppercase text-slate-400">
                              Loading...
                            </span>
                          </div>
                        )}

                        {/* 透明窗內細緻反光邊框 */}
                        <div className="absolute inset-0 rounded-xl ring-1 ring-inset ring-white/15 pointer-events-none" />

                        {/* 已完售／已結束專屬印章 */}
                        {poolIsEnded && (
                          <div className="absolute top-2 right-2 z-20 pointer-events-none">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-950/95 border border-rose-400/60 text-rose-200 text-[10px] font-black tracking-wider shadow-[0_4px_14px_rgba(0,0,0,0.85)]">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                              {poolEndedLabel}
                            </span>
                          </div>
                        )}

                        {/* 底部壓印最大賞角標 */}
                        <div className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-between gap-1 pointer-events-none">
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-black/80 border border-amber-300/55 text-[#FDE68A] text-[8.5px] font-black shadow whitespace-nowrap shrink-0">
                            <Crown className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                            最大賞
                          </span>
                          {prize && prize.price > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-black/80 border border-white/15 text-[8.5px] font-black text-white tabular-nums whitespace-nowrap shrink-0">
                              NT${prize.price.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 卡包底部：單抽金額（左，修正雙幣別斜線與數字重疊）＋ 剩餘抽數與進度條（右） */}
                    <div className="relative z-10 px-2.5 sm:px-3 pb-3 sm:pb-3.5 pt-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 shrink-0">
                        {poolIsPPoint ? (
                          <PPlusIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FDE68A] shrink-0" />
                        ) : (
                          <DiamondIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300 shrink-0" />
                        )}
                        <span className="text-sm sm:text-xl font-black text-[#FDE68A] font-numbers tracking-tight leading-none">
                          {Number(pool.price || 0).toLocaleString()}
                        </span>
                        <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 self-end leading-none pb-[1px]">
                          /抽
                        </span>
                        {poolIsBoth && (
                          <span
                            title="亦支援 P+ 紅利 1:1 折抵"
                            className="hidden sm:inline-flex items-center rounded bg-amber-400/15 border border-amber-300/35 px-1 py-0 text-[8.5px] font-black text-[#FDE68A] leading-tight"
                          >
                            +P
                          </span>
                        )}
                      </div>

                      {poolIsEnded ? (
                        <div className="flex flex-col items-end min-w-0 flex-1 max-w-[118px] sm:max-w-[138px]">
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/50 bg-rose-950/85 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-black text-rose-200 whitespace-nowrap">
                            {poolEndedLabel} · 看得主
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-end min-w-0 flex-1 max-w-[100px] sm:max-w-[126px]">
                          <div className="flex items-center gap-0.5 sm:gap-1 text-[9px] sm:text-[11px] font-bold text-slate-200 font-numbers whitespace-nowrap">
                            <span className="text-slate-400">剩</span>
                            <span className={cn('font-black', poolLowStock ? 'text-rose-400' : 'text-white')}>
                              {poolRemaining.toLocaleString()}
                            </span>
                            <span className="text-slate-500">/</span>
                            <span className="text-slate-300">{poolTotal.toLocaleString()}</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden mt-1">
                            <div
                              className={cn(
                                'h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out)]',
                                poolLowStock
                                  ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                                  : 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-500'
                              )}
                              style={{ width: `${Math.max(4, poolRemainPct)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4. 底部金屬熱壓封口帶 */}
                  <div
                    className="relative h-3 w-full overflow-hidden border-x border-amber-300/20"
                    style={{
                      backgroundColor: theme.crimpBg,
                      backgroundImage: `linear-gradient(0deg, rgba(255,255,255,0.10) 0%, transparent 45%, rgba(0,0,0,0.6) 100%), repeating-linear-gradient(90deg, ${theme.crimpStroke} 0px, ${theme.crimpStroke} 1.5px, transparent 1.5px, transparent 5px)`,
                    }}
                  >
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FDE68A]/50 to-transparent" />
                  </div>

                  {/* 5. 底部鋸齒鋁箔邊 */}
                  <FoilZigzagEdge position="bottom" fill={theme.crimpBg} />
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </div>

      {/* 輪播指示點＋卡池計數 */}
      {pools.length > 1 && (
        <div className="flex items-center justify-center gap-2 mt-2 pb-1">
          <div className="flex items-center gap-1.5">
            {pools.slice(0, 15).map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActiveIndex(i)}
                aria-label={`切換至第 ${i + 1} 個卡池`}
                className={cn(
                  'h-1.5 rounded-full transition-[width,background-color] duration-200 ease-[var(--ease-out)] cursor-pointer',
                  i === safeIndex ? 'w-6 bg-[#FDE68A]' : 'w-1.5 bg-white/20 [@media(hover:hover)]:hover:bg-white/45'
                )}
              />
            ))}
          </div>
          <span className="text-[10.5px] text-slate-500 font-numbers font-bold ml-1">
            {safeIndex + 1} / {pools.length}
          </span>
        </div>
      )}
    </div>
  );
}
