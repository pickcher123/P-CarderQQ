'use client';

import { SafeImage } from '@/components/safe-image';
import { cn } from '@/lib/utils';
import { useState, useRef, useEffect } from 'react';
import { RotateCw, Gem, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import { useAutoMatteImage } from '@/hooks/use-auto-matte-image';

type Rarity = 'common' | 'rare' | 'legendary';

type CardItemProps = {
  name: string;
  imageUrl?: string;
  backImageUrl?: string;
  imageHint?: string;
  rarity?: Rarity;
  isFlippable?: boolean;
  onFlip?: () => void;
  priority?: boolean;
  serialNumber?: string;
  className?: string;
  enableAutoMatte?: boolean;
};

const rarityStyles = {
  common: {
    glow: 'border-white/20 shadow-[0_4px_25px_rgba(255,255,255,0.06)] ring-1 ring-white/10',
    text: 'text-slate-200'
  },
  rare: {
    glow: 'border-sky-400/40 shadow-[0_8px_30px_rgba(56,189,248,0.25)] ring-1 ring-sky-400/25',
    text: 'text-sky-300'
  },
  legendary: {
    glow: 'border-amber-400/50 shadow-[0_8px_35px_rgba(245,158,11,0.3)] ring-1 ring-amber-400/30',
    text: 'text-amber-300'
  },
};

export function CardItem({
  name,
  imageUrl,
  backImageUrl,
  imageHint,
  rarity,
  isFlippable = true,
  onFlip,
  priority = false,
  serialNumber,
  className,
  enableAutoMatte
}: CardItemProps) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [isZoomActive, setIsZoomActive] = useState(false);
  const [zoomPos, setZoomPos] = useState<{ x: number; y: number } | null>(null);
  const [imgError, setImgError] = useState(false);
  const [backImgError, setBackImgError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setImgError(false);
    setIsZoomActive(false);
    setZoomPos(null);
  }, [imageUrl]);

  useEffect(() => {
    setBackImgError(false);
  }, [backImageUrl]);

  const fallbackUrl = PLACEHOLDER_CARD_IMAGE;
  const isFrontValid = Boolean(imageUrl && typeof imageUrl === 'string' && imageUrl.trim() !== '');
  const isBackValid = Boolean(backImageUrl && typeof backImageUrl === 'string' && backImageUrl.trim() !== '');

  const shouldAutoMatte = enableAutoMatte ?? isFlippable;

  // 縮圖清單模式（isFlippable=false）不透過 image-proxy 執行 Canvas 逐像素去背，大幅降低主執行緒卡頓與重複下載
  const mattedImageUrl = useAutoMatteImage(shouldAutoMatte && isFrontValid ? imageUrl : undefined, {
    darkThreshold: 45,
    trimInset: 2,
    feather: true,
  });
  const mattedBackImageUrl = useAutoMatteImage(shouldAutoMatte && isFlippable && isBackValid ? backImageUrl : undefined, {
    darkThreshold: 45,
    trimInset: 2,
    feather: true,
  });

  const currentImageUrl = (imgError || !isFrontValid) ? fallbackUrl : (mattedImageUrl || imageUrl!.trim());
  const currentBackImageUrl = (backImgError || !isBackValid) ? fallbackUrl : (mattedBackImageUrl || backImageUrl!.trim());

  const handleToggleZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isZoomActive) {
      setIsZoomActive(false);
      setZoomPos(null);
    } else {
      setIsZoomActive(true);
      setZoomPos({ x: 50, y: 50 });
    }
  };

  const handleCardClick = (e: React.MouseEvent) => {
    if (isFlippable) {
      e.stopPropagation();
      // 放大檢視中點擊卡面先關閉放大鏡，避免誤翻面
      if (isZoomActive) {
        setIsZoomActive(false);
        setZoomPos(null);
        return;
      }
      const newFlippedState = !isFlipped;
      setIsFlipped(newFlippedState);
      setIsZoomActive(false);
      setZoomPos(null); // Reset zoom when flipping
      if (onFlip) {
        onFlip();
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isFlippable) return; // 收藏庫的一般卡片不可翻轉，所以直接返回
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    e.currentTarget.style.setProperty('--mouse-x', `${x}px`);
    e.currentTarget.style.setProperty('--mouse-y', `${y}px`);

    // 僅在點擊右上角放大鏡啟用放大模式後才跟隨游標移動局部放大
    if (isZoomActive) {
      const zoomX = Math.max(0, Math.min(100, (x / rect.width) * 100));
      const zoomY = Math.max(0, Math.min(100, (y / rect.height) * 100));
      setZoomPos({ x: zoomX, y: zoomY });
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isFlippable || !isZoomActive || e.touches.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const touch = e.touches[0];
    const zoomX = Math.max(0, Math.min(100, ((touch.clientX - rect.left) / rect.width) * 100));
    const zoomY = Math.max(0, Math.min(100, ((touch.clientY - rect.top) / rect.height) * 100));
    setZoomPos({ x: zoomX, y: zoomY });
  };

  const handleMouseLeave = () => {
    if (!isFlippable) return;
    if (isZoomActive) {
      setZoomPos({ x: 50, y: 50 });
    }
  };

  const styles = rarity ? (rarityStyles[rarity] || rarityStyles.common) : rarityStyles.common;

  return (
    <div
      className={cn(
        "group w-full aspect-[2.5/3.5] [perspective:1200px] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.02]",
        className
      )}
      onClick={handleCardClick}
      ref={containerRef}
    >
      <div
        className={cn(
          "relative w-full h-full rounded-xl transition-transform duration-[450ms] ease-[cubic-bezier(0.23,1,0.32,1)] [transform-style:preserve-3d] bg-transparent",
          isFlippable && "cursor-pointer",
          isFlipped ? '[transform:rotateY(180deg)_scale(1)]' : '[transform:rotateY(0deg)_scale(1)]'
        )}
      >
        {/* Card Front */}
         <div 
          className={cn(
            'absolute w-full h-full [backface-visibility:hidden] rounded-xl overflow-hidden border transition-[border-color] duration-200 bg-transparent',
            isZoomActive && 'touch-none',
            styles.glow,
          )}
          onMouseMove={handleMouseMove}
          onTouchMove={handleTouchMove}
          onMouseLeave={handleMouseLeave}
        >
          {/* 🌟 典藏級微透光卡面背景 (消除生硬灰底，保留純淨微光與邊框) */}
          <div className="absolute inset-0 rounded-xl bg-slate-950/40 backdrop-blur-[2px] border border-white/10 shadow-[0_0_15px_rgba(255,255,255,0.05)] pointer-events-none" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_25%,rgba(245,158,11,0.1),transparent_70%)] pointer-events-none rounded-xl" />

          <div className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl">
            <SafeImage
                src={currentImageUrl}
                fallbackSrc={fallbackUrl}
                alt={name || '卡片'}
                fill
                sizes="(max-width: 640px) 40vw, (max-width: 1024px) 25vw, 15vw"
                className={cn(
                    "object-contain p-1 rounded-xl transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] relative z-10 drop-shadow-[0_4px_12px_rgba(0,0,0,0.35)]",
                    (isZoomActive && zoomPos && !isFlipped) ? "opacity-0" : "opacity-100"
                )}
                data-ai-hint={imageHint || name}
                priority={priority}
                onError={() => setImgError(true)}
            />
            
          {/* Magnifying Glass Icon (Hover only for non-flippable thumbnails) */}
          {!isFlippable && (
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20 pointer-events-none">
                 <div className="p-2 rounded-full bg-slate-900/70 backdrop-blur-md border border-white/20 shadow-lg">
                     <Search className="w-5 h-5 text-white" />
                 </div>
              </div>
          )}

          {/* Magnifying Glass Interaction Overlay (點擊右上角放大鏡才啟動放大) */}
          {isZoomActive && zoomPos && isFlippable && !isFlipped && (
                <div 
                    className="absolute inset-0 z-20 cursor-zoom-out"
                    style={{
                        backgroundImage: `url(${currentImageUrl})`,
                        backgroundPosition: `${zoomPos.x}% ${zoomPos.y}%`,
                        backgroundSize: '250%',
                        backgroundRepeat: 'no-repeat'
                    }}
                />
            )}
          </div>
          
          <div className="absolute inset-0 bg-gradient-to-t from-white/5 via-transparent to-transparent pointer-events-none z-10" />
          
          {isFlippable && (
            <div className="absolute top-2 left-2 opacity-0 group-hover:opacity-100 transition-opacity z-20 pointer-events-none">
                <div className="p-1.5 rounded-full bg-slate-900/80 border border-white/20 shadow-sm">
                    <RotateCw className="w-3 h-3 text-white animate-spin-slow" />
                </div>
            </div>
          )}

          {/* 右上角放大鏡切換按鈕（點一下放大、再點一下還原） */}
          {isFlippable && !isFlipped && (
            <button
              type="button"
              onClick={handleToggleZoom}
              title={isZoomActive ? '關閉放大鏡' : '點擊放大檢視卡片'}
              aria-label={isZoomActive ? '關閉放大鏡' : '開啟放大鏡'}
              className={cn(
                "absolute top-2 right-2 z-30 w-8 h-8 rounded-full flex items-center justify-center border shadow-md transition-all cursor-pointer active:scale-95",
                isZoomActive
                  ? "bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] border-amber-200"
                  : "bg-[#0a0f1c]/85 hover:bg-[#0a0f1c] text-slate-200 hover:text-[#FDE68A] border-white/20 hover:border-amber-300/60"
              )}
            >
              {isZoomActive ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
            </button>
          )}

          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] [transform:translateZ(1px)] pointer-events-none z-10">
             <div className="absolute inset-[-150%] rounded-full [background:radial-gradient(circle_at_var(--mouse-x)_var(--mouse-y),rgba(255,255,255,0.12),transparent_40%)]" 
                style={ { '--mouse-x': '0px', '--mouse-y': '0px' } as React.CSSProperties }
             />
          </div>
        </div>

        {/* Card Back：僅在可翻轉大圖模式才掛載背面 DOM 與圖片請求，避免縮圖列表浪費雙倍流量 */}
        {isFlippable && (
        <div 
          className={cn(
            "absolute w-full h-full [backface-visibility:hidden] [transform:rotateY(180deg)] rounded-xl overflow-hidden border border-white/15 bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 backdrop-blur-md",
            isZoomActive && "touch-none"
          )}
          onMouseMove={handleMouseMove}
          onTouchMove={handleTouchMove}
          onMouseLeave={handleMouseLeave}
        >
           {isBackValid ? (
             <div className="w-full h-full relative flex items-center justify-center">
                <SafeImage
                    src={currentBackImageUrl}
                    fallbackSrc={fallbackUrl}
                    alt={`${name || '卡片'} back`}
                    fill
                    className={cn(
                      "object-contain p-1 rounded-xl transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                      (isZoomActive && zoomPos && isFlipped) ? "opacity-0" : "opacity-100"
                    )}
                    sizes="(max-width: 640px) 40vw, (max-width: 1024px) 25vw, 15vw"
                    onError={() => setBackImgError(true)}
                />
                
                {/* Magnifying Glass Overlay (Back，點擊右上角放大鏡才啟動) */}
                {isZoomActive && zoomPos && isFlipped && (
                    <div 
                        className="absolute inset-0 z-10 cursor-zoom-out"
                        style={{
                            backgroundImage: `url(${currentBackImageUrl})`,
                            backgroundPosition: `${zoomPos.x}% ${zoomPos.y}%`,
                            backgroundSize: '250%',
                            backgroundRepeat: 'no-repeat'
                        }}
                    />
                )}

                {/* 背面右上角放大鏡切換按鈕 */}
                {isFlipped && (
                  <button
                    type="button"
                    onClick={handleToggleZoom}
                    title={isZoomActive ? '關閉放大鏡' : '點擊放大檢視背卡'}
                    aria-label={isZoomActive ? '關閉放大鏡' : '開啟放大鏡'}
                    className={cn(
                      "absolute top-2 right-2 z-30 w-8 h-8 rounded-full flex items-center justify-center border shadow-md transition-all cursor-pointer active:scale-95",
                      isZoomActive
                        ? "bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] border-amber-200"
                        : "bg-[#0a0f1c]/85 hover:bg-[#0a0f1c] text-slate-200 hover:text-[#FDE68A] border-white/20 hover:border-amber-300/60"
                    )}
                  >
                    {isZoomActive ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                  </button>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-2 left-0 right-0 text-center">
                    <p className="text-[7px] font-black uppercase tracking-[0.3em] text-white/30 italic">P+ Authentic Back</p>
                </div>
             </div>
           ) : (
             <div className="w-full h-full flex flex-col items-center justify-center p-4 relative rounded-xl bg-slate-900">
                <div className="absolute inset-0 opacity-5 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)', backgroundSize: '16px 16px' }} />
                <div className="relative flex flex-col items-center z-10">
                    <div className="p-3 rounded-full bg-primary/10 border border-primary/20 mb-2 shadow-[0_0_20px_rgba(6,182,212,0.2)]">
                        <Gem className="w-6 h-6 text-primary opacity-80" />
                    </div>
                    <span className="font-headline text-[10px] font-black text-primary tracking-[0.2em] opacity-60 italic mb-2">P+ CARDER</span>
                    <p className="text-xs font-black text-white px-4 text-center line-clamp-2">{name}</p>
                    <div className="mt-4 text-[8px] text-muted-foreground uppercase tracking-[0.4em] font-code opacity-40">Verified Digital Asset</div>
                </div>

             </div>
           )}
        </div>
        )}
      </div>
    </div>
  );
}