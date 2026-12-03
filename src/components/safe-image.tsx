'use client';

import { useState, useEffect, useRef } from 'react';
import Image, { ImageProps } from 'next/image';
import { cn } from '@/lib/utils';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';

interface SafeImageProps extends Omit<ImageProps, 'src'> {
  src?: any;
  fallbackSrc?: string;
  showSkeleton?: boolean;
}

function isValidSrc(source: unknown): boolean {
  if (!source) return false;
  if (typeof source === 'string') {
    return source.trim().length > 0;
  }
  if (typeof source === 'object' && 'src' in (source as Record<string, unknown>)) {
    const s = (source as Record<string, unknown>).src;
    return typeof s === 'string' && s.trim().length > 0;
  }
  return false;
}

const OPTIMIZED_REMOTE_HOSTS = new Set([
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'lh3.googleusercontent.com',
  'a.espncdn.com',
  'images.unsplash.com',
  'picsum.photos',
  'i.ytimg.com',
  'img.youtube.com',
  'p-carder.com',
  'card-platform.app',
]);

function isConfiguredRemoteHost(source: string): boolean {
  if (!source.startsWith('http://') && !source.startsWith('https://')) {
    return true;
  }
  try {
    const parsed = new URL(source);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return OPTIMIZED_REMOTE_HOSTS.has(host) || host.endsWith('.p-carder.com');
  } catch {
    return false;
  }
}

function getGuaranteedFallback(fallback?: string): string {
  if (typeof fallback === 'string' && fallback.trim().length > 0) {
    return fallback.trim();
  }
  return PLACEHOLDER_CARD_IMAGE;
}

export function SafeImage({
  src,
  fallbackSrc = PLACEHOLDER_CARD_IMAGE,
  alt,
  className,
  priority = false,
  showSkeleton = true,
  onError,
  onLoad,
  ...props
}: SafeImageProps) {
  const safeFallback = getGuaranteedFallback(fallbackSrc);
  const initialValid = isValidSrc(src);
  const initialSrc = initialValid ? (typeof src === 'string' ? src.trim() : src) : safeFallback;

  const [imgSrc, setImgSrc] = useState(initialSrc);
  const [hasError, setHasError] = useState(!initialValid);
  const [isLoaded, setIsLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (isValidSrc(src)) {
      const nextSrc = typeof src === 'string' ? src.trim() : src;
      setImgSrc(nextSrc);
      setHasError(false);
      // 若瀏覽器已快取該圖片，立即顯示避免閃爍骨架屏
      if (imgRef.current?.complete && imgRef.current?.naturalWidth > 0) {
        setIsLoaded(true);
      } else {
        setIsLoaded(false);
      }
    } else {
      setImgSrc(safeFallback);
      setHasError(true);
      setIsLoaded(true);
    }
  }, [src, safeFallback]);

  const effectiveSrc = hasError || !isValidSrc(imgSrc) ? safeFallback : imgSrc;

  // Next.js triggers ReactDOM.preload for priority images.
  // Preload should only be active for actual web URLs or local paths, never for data URIs or empty strings.
  const isPreloadable = typeof effectiveSrc === 'string'
    ? (effectiveSrc.startsWith('http://') || effectiveSrc.startsWith('https://') || effectiveSrc.startsWith('/'))
    : Boolean(typeof effectiveSrc === 'object' && (effectiveSrc as Record<string, unknown>)?.src);

  const safePriority = Boolean(priority && isPreloadable);

  const shouldUnoptimize =
    props.unoptimized ??
    (typeof effectiveSrc === 'string' &&
      (effectiveSrc.startsWith('/api/') ||
        effectiveSrc.startsWith('data:') ||
        !isConfiguredRemoteHost(effectiveSrc)));

  return (
    <>
      {/* 載入中骨架屏佔位微光 */}
      {showSkeleton && !isLoaded && (
        <div 
          className={cn(
            "absolute inset-0 bg-slate-800/30 backdrop-blur-sm animate-pulse pointer-events-none rounded-inherit z-0",
            props.fill ? "w-full h-full" : ""
          )} 
        />
      )}

      <Image
        {...props}
        ref={imgRef}
        unoptimized={shouldUnoptimize}
        src={effectiveSrc}
        alt={alt || 'Card Image'}
        referrerPolicy="no-referrer"
        loading={safePriority ? undefined : (props.loading ?? 'lazy')}
        decoding="async"
        className={cn(
          "transition-opacity duration-300 ease-out",
          isLoaded ? "opacity-100" : "opacity-0",
          className
        )}
        priority={safePriority}
        onLoad={(e) => {
          setIsLoaded(true);
          onLoad?.(e);
        }}
        onError={(e) => {
          if (!hasError) {
            setHasError(true);
            setImgSrc(safeFallback);
          }
          setIsLoaded(true);
          onError?.(e);
        }}
      />
    </>
  );
}
