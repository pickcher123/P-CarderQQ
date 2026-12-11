'use client';

/**
 * 客戶端圖片自動壓縮並轉為 WebP（支援透明背景）
 * - 預設最長邊 1200px、品質 0.85，可將 3~5MB 手機／掃描原圖壓縮至約 120~250KB（減少 70%~85% 體積）
 * - 自動跳過 SVG / GIF 或已小於 80KB 的 WebP，若瀏覽器不支援或解碼失敗則安全回傳原檔
 */
export async function compressImageToWebP(
  input: File | Blob,
  options?: { maxDim?: number; quality?: number }
): Promise<File | Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return input;
  }

  const mime = (input.type || '').toLowerCase();
  if (mime.includes('svg') || mime.includes('gif')) {
    return input;
  }
  if (mime === 'image/webp' && input.size <= 80 * 1024) {
    return input;
  }

  const maxDim = options?.maxDim ?? 1200;
  const quality = options?.quality ?? 0.85;

  try {
    const objectUrl = URL.createObjectURL(input);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('image decode failed'));
        el.src = objectUrl;
      });

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) return input;

      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return input;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const webpBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/webp', quality);
      });

      if (!webpBlob || webpBlob.size === 0) return input;
      // 若壓縮後反而比原檔大，保留原檔
      if (webpBlob.size >= input.size && scale === 1) return input;

      if (input instanceof File) {
        const baseName = input.name.replace(/\.[^/.]+$/, '') || 'image';
        return new File([webpBlob], `${baseName}.webp`, {
          type: 'image/webp',
          lastModified: Date.now(),
        });
      }
      return webpBlob;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return input;
  }
}
