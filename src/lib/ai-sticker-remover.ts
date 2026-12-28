import { adminFetch } from '@/lib/admin-audit';
import { safeLoadImage } from '@/lib/card-scanner-utils';

export interface StickerRegionBox {
  id: string;
  /** 歸一化百分比座標 (0 ~ 100) */
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

/**
 * 將任意圖片來源（data URL / blob URL / 同源代理 / 外部 Storage URL）轉成瀏覽器可讀取的 Canvas HTMLImageElement
 * 外部 URL 會自動經由同源 `/api/image-proxy` 避免 Canvas Tainted CORS 錯誤
 */
export async function loadEditableCardImage(src: string): Promise<HTMLImageElement> {
  const trimmed = String(src || '').trim();
  if (!trimmed) throw new Error('圖片來源為空');

  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    try {
      const res = await fetch(trimmed);
      if (res.ok) {
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        try {
          const img = await safeLoadImage(objUrl);
          return img;
        } finally {
          // 延遲釋放確保已繪製完成
          setTimeout(() => URL.revokeObjectURL(objUrl), 10000);
        }
      }
    } catch {
      // fall through
    }
    return safeLoadImage(trimmed);
  }

  // 外部 https 圖片經由同源 proxy 載入，確保 Canvas toDataURL 不會觸發 CORS SecurityError
  const proxiedUrl = `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  try {
    const res = await fetch(proxiedUrl);
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const img = await safeLoadImage(objUrl);
      setTimeout(() => URL.revokeObjectURL(objUrl), 10000);
      return img;
    }
  } catch {
    // fallback direct
  }
  return safeLoadImage(trimmed);
}

/**
 * 將來源圖縮放至適合 AI 影像編輯的清晰 PNG（預設最大邊 1440px）並回傳精確尺寸
 */
export function prepareImagePayloadForAi(
  img: HTMLImageElement,
  maxDimension: number = 1440
): { dataUrl: string; width: number; height: number } {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 1120;
  let w = natW;
  let h = natH;
  if (w > maxDimension || h > maxDimension) {
    const scale = maxDimension / Math.max(w, h);
    w = Math.max(64, Math.round(w * scale));
    h = Math.max(64, Math.round(h * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 初始化失敗');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: w,
    height: h,
  };
}

/**
 * 產生與輸入圖完全同尺寸的二值 PNG 遮罩（黑底 = 保護原圖，白塊 = 貼紙移除與 AI 重繪區）
 */
export function buildStickerMaskPng(
  width: number,
  height: number,
  boxes: StickerRegionBox[],
  expandPx: number = 6
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Mask Canvas 初始化失敗');

  // 黑色背景 = 保留原圖
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  // 白色區塊 = 允許 AI 重繪移除貼紙
  ctx.fillStyle = '#ffffff';
  for (const box of boxes) {
    const x = Math.max(0, Math.floor((box.xPct / 100) * width) - expandPx);
    const y = Math.max(0, Math.floor((box.yPct / 100) * height) - expandPx);
    const right = Math.min(width, Math.ceil(((box.xPct + box.wPct) / 100) * width) + expandPx);
    const bottom = Math.min(height, Math.ceil(((box.yPct + box.hPct) / 100) * height) + expandPx);
    ctx.fillRect(x, y, Math.max(1, right - x), Math.max(1, bottom - y));
  }

  return canvas.toDataURL('image/png');
}

/**
 * 精準原圖像素保護合成：
 * 將 AI 重繪圖中「僅限選取框內（含柔邊羽化）」的區域無縫貼回原始高解析度圖片，
 * 確保選取框外的球星臉部、PSA/BGS 標籤文字、證號與條碼 100% 原封不動零失真！
 */
export async function compositeAiEditOntoOriginal(
  originalImg: HTMLImageElement,
  aiDataUrl: string,
  boxes: StickerRegionBox[],
  featherPx: number = 6
): Promise<{ dataUrl: string; blob: Blob }> {
  const aiImg = await safeLoadImage(aiDataUrl);
  const w = originalImg.naturalWidth || originalImg.width || aiImg.naturalWidth || 800;
  const h = originalImg.naturalHeight || originalImg.height || aiImg.naturalHeight || 1120;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Composite Canvas 初始化失敗');

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  // 1. 先鋪上 100% 原始高清圖
  outCtx.drawImage(originalImg, 0, 0, w, h);

  if (boxes.length > 0) {
    // 2. 建立帶有平滑羽化邊緣的 AI 補丁圖層
    const patchCanvas = document.createElement('canvas');
    patchCanvas.width = w;
    patchCanvas.height = h;
    const patchCtx = patchCanvas.getContext('2d');

    const alphaMaskCanvas = document.createElement('canvas');
    alphaMaskCanvas.width = w;
    alphaMaskCanvas.height = h;
    const maskCtx = alphaMaskCanvas.getContext('2d');

    if (patchCtx && maskCtx) {
      patchCtx.imageSmoothingEnabled = true;
      patchCtx.imageSmoothingQuality = 'high';
      patchCtx.drawImage(aiImg, 0, 0, w, h);

      // 繪製羽化遮罩（白不透明區域採用 AI 修復，四周柔邊無縫融合）
      maskCtx.clearRect(0, 0, w, h);
      const blurRadius = Math.max(2, Math.min(12, Math.round(featherPx)));
      maskCtx.filter = `blur(${blurRadius}px)`;
      maskCtx.fillStyle = '#ffffff';

      const pad = Math.max(4, Math.round(Math.min(w, h) * 0.006));
      for (const box of boxes) {
        const bx = Math.max(0, (box.xPct / 100) * w - pad);
        const by = Math.max(0, (box.yPct / 100) * h - pad);
        const bw = Math.min(w - bx, (box.wPct / 100) * w + pad * 2);
        const bh = Math.min(h - by, (box.hPct / 100) * h + pad * 2);
        maskCtx.fillRect(bx, by, Math.max(1, bw), Math.max(1, bh));
      }
      maskCtx.filter = 'none';

      patchCtx.globalCompositeOperation = 'destination-in';
      patchCtx.drawImage(alphaMaskCanvas, 0, 0);
      patchCtx.globalCompositeOperation = 'source-over';

      outCtx.drawImage(patchCanvas, 0, 0);
    }
  } else {
    // 全圖自動模式：直接採用 AI 修復圖
    outCtx.drawImage(aiImg, 0, 0, w, h);
  }

  const dataUrl = outCanvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('產出修復圖檔失敗'))),
      'image/png',
      0.95
    );
  });

  return { dataUrl, blob };
}

/**
 * 呼叫後端 `/api/admin/remove-sticker` 執行 AI 強力去貼紙
 */
export async function runAiPowerStickerRemoval(params: {
  imageSource: HTMLImageElement | string;
  boxes?: StickerRegionBox[];
  lockOutsidePixels?: boolean;
  customNote?: string;
}): Promise<{ dataUrl: string; blob: Blob; model: string; mode: 'masked' | 'auto' }> {
  const img =
    typeof params.imageSource === 'string'
      ? await loadEditableCardImage(params.imageSource)
      : params.imageSource;

  const { dataUrl: preparedBase, width, height } = prepareImagePayloadForAi(img, 1440);
  const validBoxes = (params.boxes || []).filter((b) => b.wPct >= 1 && b.hPct >= 1);
  const mode: 'masked' | 'auto' = validBoxes.length > 0 ? 'masked' : 'auto';
  const maskPng = mode === 'masked' ? buildStickerMaskPng(width, height, validBoxes, 6) : undefined;

  const res = await adminFetch('/api/admin/remove-sticker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: preparedBase,
      ...(maskPng ? { mask: maskPng } : {}),
      mode,
      boxHints: validBoxes.map((b) => ({
        xPct: b.xPct,
        yPct: b.yPct,
        wPct: b.wPct,
        hPct: b.hPct,
      })),
      customNote: params.customNote || '',
      width,
      height,
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.success || !json?.imageUrl) {
    throw new Error(json?.error || `AI 強力去貼紙失敗 (HTTP ${res.status})`);
  }

  const shouldComposite = mode === 'masked' && params.lockOutsidePixels !== false;
  const finalResult = await compositeAiEditOntoOriginal(
    img,
    json.imageUrl,
    shouldComposite ? validBoxes : [],
    6
  );

  return {
    dataUrl: finalResult.dataUrl,
    blob: finalResult.blob,
    model: String(json.model || 'gemini-nano-banana'),
    mode,
  };
}
