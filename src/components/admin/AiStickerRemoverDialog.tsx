'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Eraser,
  Crosshair,
  Eye,
  EyeOff,
  Check,
  Loader2,
  Trash2,
  Undo2,
  ShieldCheck,
  Zap,
  Layers,
  MousePointerClick,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  detectWhiteStickerBox,
  removeTopLeftLabelFromImage,
} from '@/lib/card-scanner-utils';
import {
  type StickerRegionBox,
  loadEditableCardImage,
  runAiPowerStickerRemoval,
} from '@/lib/ai-sticker-remover';

export interface AiStickerRemoverResult {
  dataUrl: string;
  blob: Blob;
  engine: 'ai' | 'local';
  model?: string;
}

interface AiStickerRemoverDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  imageSource: string | null;
  activeSide?: 'front' | 'back';
  hasBackSide?: boolean;
  onSwitchSide?: (side: 'front' | 'back') => void;
  hasOriginalBackup?: boolean;
  onRestoreOriginal?: () => void;
  onApply: (result: AiStickerRemoverResult) => Promise<void> | void;
}

export function AiStickerRemoverDialog({
  open,
  onOpenChange,
  title = 'AI 強力去除貼紙工作台',
  imageSource,
  activeSide,
  hasBackSide = false,
  onSwitchSide,
  hasOriginalBackup = false,
  onRestoreOriginal,
  onApply,
}: AiStickerRemoverDialogProps) {
  const { toast } = useToast();

  const [workingImageUrl, setWorkingImageUrl] = useState<string | null>(null);
  const [loadedImgEl, setLoadedImgEl] = useState<HTMLImageElement | null>(null);
  const [imageDims, setImageDims] = useState<{ width: number; height: number }>({ width: 500, height: 700 });
  const [isLoadingSource, setIsLoadingSource] = useState(false);

  const [boxes, setBoxes] = useState<StickerRegionBox[]>([]);
  const [draftBox, setDraftBox] = useState<{ startX: number; startY: number; currX: number; currY: number } | null>(null);

  const [lockOutsidePixels, setLockOutsidePixels] = useState(true);
  const [customNote, setCustomNote] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');

  const [resultPreview, setResultPreview] = useState<AiStickerRemoverResult | null>(null);
  const [showOriginalCompare, setShowOriginalCompare] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const imageBoxRef = useRef<HTMLDivElement | null>(null);

  // 開啟彈窗時載入無 CORS 汙染的可編輯圖片並自動偵測常見左上貼紙
  useEffect(() => {
    if (!open || !imageSource) {
      return;
    }
    let cancelled = false;
    setIsLoadingSource(true);
    setResultPreview(null);
    setShowOriginalCompare(false);
    setBoxes([]);
    setCustomNote('');

    (async () => {
      try {
        const img = await loadEditableCardImage(imageSource);
        if (cancelled) return;
        const w = img.naturalWidth || img.width || 500;
        const h = img.naturalHeight || img.height || 700;

        // 轉成乾淨的本地 data URL 確保畫布預覽與二次編輯零延遲
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) ctx.drawImage(img, 0, 0, w, h);
        const safeDataUrl = c.toDataURL('image/png');

        setLoadedImgEl(img);
        setImageDims({ width: w, height: h });
        setWorkingImageUrl(safeDataUrl);

        // 自動試探左上角是否有空白貼紙（若有則預先標出，若無則留空以便全圖 AI 自動偵測或手動框選）
        try {
          const detected = await detectWhiteStickerBox(img);
          if (!cancelled && detected.found && detected.width > 0 && detected.height > 0) {
            setBoxes([
              {
                id: `auto-${Date.now()}`,
                xPct: Math.round((detected.x / w) * 1000) / 10,
                yPct: Math.round((detected.y / h) * 1000) / 10,
                wPct: Math.round((detected.width / w) * 1000) / 10,
                hPct: Math.round((detected.height / h) * 1000) / 10,
              },
            ]);
          }
        } catch {
          // 略過自動探測錯誤
        }
      } catch (err: any) {
        if (!cancelled) {
          toast({
            variant: 'destructive',
            title: '載入卡片圖片失敗',
            description: err?.message || '無法讀取該圖片進行去貼紙修復。',
          });
        }
      } finally {
        if (!cancelled) setIsLoadingSource(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, imageSource, toast]);

  const getRelativePercent = (clientX: number, clientY: number) => {
    const el = imageBoxRef.current;
    if (!el) return { xPct: 0, yPct: 0 };
    const rect = el.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / Math.max(1, rect.height)) * 100));
    return { xPct, yPct };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isProcessing || resultPreview) return;
    if ((e.target as HTMLElement)?.closest('[data-sticker-delete-btn]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { xPct, yPct } = getRelativePercent(e.clientX, e.clientY);
    setDraftBox({ startX: xPct, startY: yPct, currX: xPct, currY: yPct });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftBox) return;
    const { xPct, yPct } = getRelativePercent(e.clientX, e.clientY);
    setDraftBox((prev) => (prev ? { ...prev, currX: xPct, currY: yPct } : null));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftBox) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    const xPct = Math.min(draftBox.startX, draftBox.currX);
    const yPct = Math.min(draftBox.startY, draftBox.currY);
    const wPct = Math.abs(draftBox.currX - draftBox.startX);
    const hPct = Math.abs(draftBox.currY - draftBox.startY);
    setDraftBox(null);

    if (wPct >= 1.5 && hPct >= 1.5) {
      setBoxes((prev) => [
        ...prev,
        {
          id: `box-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          xPct: Math.round(xPct * 10) / 10,
          yPct: Math.round(yPct * 10) / 10,
          wPct: Math.round(wPct * 10) / 10,
          hPct: Math.round(hPct * 10) / 10,
        },
      ]);
    }
  };

  const handleAutoDetectTopLeft = async () => {
    if (!loadedImgEl) return;
    const detected = await detectWhiteStickerBox(loadedImgEl);
    if (detected.found && detected.width > 0 && detected.height > 0) {
      const box: StickerRegionBox = {
        id: `auto-${Date.now()}`,
        xPct: Math.round((detected.x / imageDims.width) * 1000) / 10,
        yPct: Math.round((detected.y / imageDims.height) * 1000) / 10,
        wPct: Math.round((detected.width / imageDims.width) * 1000) / 10,
        hPct: Math.round((detected.height / imageDims.height) * 1000) / 10,
      };
      setBoxes([box]);
      setResultPreview(null);
      toast({ title: '🎯 已偵測到左上角白色貼紙！', description: '可直接點擊「AI 強力無痕去貼紙」執行修復。' });
    } else {
      toast({
        title: '左上角未偵測到典型白貼紙',
        description: '可直接在圖片上拖曳框選任意貼紙，或不畫框直接執行「AI 全圖自動去貼紙」。',
      });
    }
  };

  const handleRunAiPowerRemove = async (forceAutoWholeCard: boolean = false) => {
    if (!loadedImgEl && !workingImageUrl) return;
    setIsProcessing(true);
    const targetBoxes = forceAutoWholeCard ? [] : boxes;
    setProcessingLabel(
      targetBoxes.length > 0
        ? `AI 正在精準重建 ${targetBoxes.length} 處貼紙區域（非選區原圖 100% 鎖定保護）...`
        : 'AI 正在掃描整張卡片並強力去除外部貼紙與價標...'
    );

    try {
      const res = await runAiPowerStickerRemoval({
        imageSource: loadedImgEl || workingImageUrl!,
        boxes: targetBoxes,
        lockOutsidePixels,
        customNote: customNote.trim() || undefined,
      });

      setResultPreview({
        dataUrl: res.dataUrl,
        blob: res.blob,
        engine: 'ai',
        model: res.model,
      });
      setShowOriginalCompare(false);
      toast({
        title: '✨ AI 強力無痕去貼紙完成！',
        description: `使用模型 ${res.model}，可切換對比修復前後效果，滿意後點擊確認套用。`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'AI 強力去貼紙失敗',
        description: err?.message || '請稍後再試，或改用快速混色去貼紙。',
      });
    } finally {
      setIsProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleRunLocalFastRemove = async () => {
    if (!workingImageUrl) return;
    setIsProcessing(true);
    setProcessingLabel('正在以本地快速混色消除選取區...');
    try {
      let currentDataUrl = workingImageUrl;
      let latestBlob: Blob | null = null;

      if (boxes.length > 0) {
        for (const b of boxes) {
          const rect = {
            x: Math.round((b.xPct / 100) * imageDims.width),
            y: Math.round((b.yPct / 100) * imageDims.height),
            width: Math.max(8, Math.round((b.wPct / 100) * imageDims.width)),
            height: Math.max(8, Math.round((b.hPct / 100) * imageDims.height)),
          };
          const cleaned = await removeTopLeftLabelFromImage(currentDataUrl, rect);
          currentDataUrl = cleaned.dataUrl;
          latestBlob = cleaned.blob;
        }
      } else {
        const cleaned = await removeTopLeftLabelFromImage(currentDataUrl);
        currentDataUrl = cleaned.dataUrl;
        latestBlob = cleaned.blob;
      }

      if (!latestBlob) throw new Error('未能產生修復結果');
      setResultPreview({
        dataUrl: currentDataUrl,
        blob: latestBlob,
        engine: 'local',
      });
      setShowOriginalCompare(false);
      toast({ title: '⚡ 快速混色去貼紙完成', description: '若背景較複雜或有痕跡，建議改用「AI 強力無痕去貼紙」。' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: '快速消除失敗', description: err?.message || '請稍後再試' });
    } finally {
      setIsProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleContinueEditingFromResult = async () => {
    if (!resultPreview) return;
    try {
      const nextImg = await loadEditableCardImage(resultPreview.dataUrl);
      setLoadedImgEl(nextImg);
      setWorkingImageUrl(resultPreview.dataUrl);
      setImageDims({
        width: nextImg.naturalWidth || imageDims.width,
        height: nextImg.naturalHeight || imageDims.height,
      });
      setBoxes([]);
      setResultPreview(null);
      setShowOriginalCompare(false);
      toast({ title: '已鎖定上一輪修復結果', description: '現在可以繼續框選卡片上其他貼紙做二次修復！' });
    } catch {
      // ignore
    }
  };

  const handleConfirmApply = async () => {
    if (!resultPreview) return;
    setIsApplying(true);
    try {
      await onApply(resultPreview);
      onOpenChange(false);
    } finally {
      setIsApplying(false);
    }
  };

  const displayedSrc =
    resultPreview && !showOriginalCompare ? resultPreview.dataUrl : workingImageUrl;

  return (
    <Dialog open={open} onOpenChange={(v) => !isProcessing && !isApplying && onOpenChange(v)}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-hidden p-0 bg-[#0a0f1c] text-slate-100 border border-white/[0.1] border-t-amber-300/65 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col">
        {/* 頂部香檳金微光線 */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-300/75 to-transparent" />

        <DialogHeader className="px-6 pt-5 pb-4 border-b border-white/[0.08] shrink-0">
          <div className="flex items-start justify-between gap-4 pr-7">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-[3px] h-9 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <DialogTitle className="text-lg font-black text-white flex items-center gap-2 flex-wrap">
                  <Sparkles className="w-5 h-5 text-[#FDE68A]" />
                  <span>{title}</span>
                  {activeSide && (
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black border',
                        activeSide === 'back'
                          ? 'bg-cyan-400/15 border-cyan-300/40 text-cyan-200'
                          : 'bg-amber-400/15 border-amber-300/40 text-[#FDE68A]'
                      )}
                    >
                      {activeSide === 'back' ? '卡片背面' : '卡片正面'}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[10px] font-black">
                    Nano Banana AI 影像重建
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-400 mt-0.5">
                  在圖片上拖曳框選任意位置的價標、白貼紙、條碼貼紙或膠帶（可框多處），或直接留空讓 AI 全圖自動清除並完美還原卡殼紋理。
                </DialogDescription>
              </div>
            </div>

            {/* 正面 / 背面快速切換（有背面圖時顯示） */}
            {hasBackSide && onSwitchSide && activeSide && (
              <div className="inline-flex items-center p-1 rounded-xl bg-black/50 border border-white/[0.1] shrink-0">
                <button
                  type="button"
                  disabled={isProcessing || isApplying}
                  onClick={() => activeSide !== 'front' && onSwitchSide('front')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer disabled:opacity-50',
                    activeSide === 'front'
                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  )}
                >
                  正面
                </button>
                <button
                  type="button"
                  disabled={isProcessing || isApplying}
                  onClick={() => activeSide !== 'back' && onSwitchSide('back')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer disabled:opacity-50',
                    activeSide === 'back'
                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  )}
                >
                  背面
                </button>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 左側：互動畫布區 (7 欄) */}
            <div className="lg:col-span-7 flex flex-col items-center space-y-3">
              {/* 若已有修復結果，顯示前後對比切換列 */}
              {resultPreview && (
                <div className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/35">
                  <div className="text-xs">
                    <span className="font-black text-emerald-300 block">
                      {resultPreview.engine === 'ai' ? '✨ AI 強力無痕修復完成' : '⚡ 快速混色修復完成'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {resultPreview.model ? `模型：${resultPreview.model}` : '本地快速演算法'} · 可切換比對原圖
                    </span>
                  </div>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-black/50 border border-white/[0.1] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowOriginalCompare(false)}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-black cursor-pointer transition-all',
                        !showOriginalCompare
                          ? 'bg-gradient-to-r from-[#FDE68A] to-amber-300 text-[#120d02]'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      修復後
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOriginalCompare(true)}
                      className={cn(
                        'px-2.5 py-1 rounded-md font-black cursor-pointer transition-all',
                        showOriginalCompare
                          ? 'bg-rose-500 text-white'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      原始圖
                    </button>
                  </div>
                </div>
              )}

              <div className="w-full rounded-2xl bg-black/55 border border-white/[0.1] p-3 flex items-center justify-center min-h-[380px] max-h-[520px] relative overflow-hidden">
                {isLoadingSource ? (
                  <div className="flex flex-col items-center gap-2 text-slate-400 text-xs">
                    <Loader2 className="w-6 h-6 animate-spin text-[#FDE68A]" />
                    <span>正在載入高清原圖...</span>
                  </div>
                ) : displayedSrc ? (
                  <div
                    ref={imageBoxRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    className={cn(
                      'relative inline-block select-none touch-none',
                      !resultPreview && !isProcessing ? 'cursor-crosshair' : 'cursor-default'
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={displayedSrc}
                      alt="Sticker Edit Canvas"
                      draggable={false}
                      className="block max-w-full max-h-[470px] w-auto h-auto rounded-lg select-none pointer-events-none"
                    />

                    {/* 已框選的貼紙選區（非預覽狀態顯示） */}
                    {!resultPreview &&
                      boxes.map((box, idx) => (
                        <div
                          key={box.id}
                          className="absolute border-2 border-amber-300 bg-amber-300/20 rounded-xs shadow-[0_0_12px_rgba(253,230,138,0.45)]"
                          style={{
                            left: `${box.xPct}%`,
                            top: `${box.yPct}%`,
                            width: `${box.wPct}%`,
                            height: `${box.hPct}%`,
                          }}
                        >
                          <div className="absolute -top-5 left-0 flex items-center gap-1">
                            <span className="px-1.5 py-0.5 rounded bg-amber-300 text-[#120d02] text-[9px] font-black whitespace-nowrap tabular-nums">
                              貼紙 #{idx + 1}
                            </span>
                            <button
                              type="button"
                              data-sticker-delete-btn="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBoxes((prev) => prev.filter((x) => x.id !== box.id));
                              }}
                              className="w-4 h-4 rounded bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer"
                              title="刪除此選框"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                    {/* 正在拖曳中的草稿框 */}
                    {draftBox && (
                      <div
                        className="absolute border-2 border-dashed border-cyan-300 bg-cyan-300/20 pointer-events-none"
                        style={{
                          left: `${Math.min(draftBox.startX, draftBox.currX)}%`,
                          top: `${Math.min(draftBox.startY, draftBox.currY)}%`,
                          width: `${Math.abs(draftBox.currX - draftBox.startX)}%`,
                          height: `${Math.abs(draftBox.currY - draftBox.startY)}%`,
                        }}
                      />
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">沒有可編輯的圖片</span>
                )}

                {/* 處理中遮罩 */}
                {isProcessing && (
                  <div className="absolute inset-0 bg-[#0a0f1c]/80 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-300/45 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[#FDE68A]" />
                    </div>
                    <p className="text-sm font-black text-[#FDE68A]">正在強力無痕修復卡片...</p>
                    <p className="text-xs text-slate-300 max-w-xs leading-relaxed">{processingLabel}</p>
                  </div>
                )}
              </div>

              {!resultPreview && (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-1">
                  <span className="flex items-center gap-1.5">
                    <MousePointerClick className="w-3.5 h-3.5 text-amber-300" />
                    在圖片上按住左鍵拖曳，即可框選任意位置的貼紙（支援框選多處）
                  </span>
                  <span className="font-mono text-amber-200 tabular-nums">
                    已框選 {boxes.length} 處
                  </span>
                </div>
              )}
            </div>

            {/* 右側：控制面板 (5 欄) */}
            <div className="lg:col-span-5 space-y-4">
              {/* 選框工具 */}
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <Crosshair className="w-4 h-4 text-[#FDE68A]" />
                    貼紙範圍選取
                  </span>
                  {boxes.length > 0 && !resultPreview && (
                    <button
                      type="button"
                      onClick={() => setBoxes([])}
                      className="text-[11px] text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
                    >
                      清空全部選框
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isProcessing || Boolean(resultPreview) || !loadedImgEl}
                    onClick={handleAutoDetectTopLeft}
                    className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/[0.1] text-xs font-bold gap-1.5"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-amber-300" />
                    自動抓左上白貼紙
                  </Button>
                </div>

                <label className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.08] cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      鎖定非選區原圖像素（建議開啟）
                    </span>
                    <span className="text-[10px] text-slate-400 block leading-snug">
                      有框選貼紙時，僅將 AI 重繪區域羽化貼回原圖，100% 保護 PSA 證號、條碼與球星細節零失真。
                    </span>
                  </div>
                  <Switch checked={lockOutsidePixels} onCheckedChange={setLockOutsidePixels} />
                </label>

                <div className="space-y-1.5 pt-1">
                  <label className="text-[11px] font-bold text-slate-300 block">
                    補充說明（選填，特殊貼紙可指定）
                  </label>
                  <Input
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    disabled={isProcessing}
                    placeholder="例：移除黃色價標與上方殘膠，保留鑑定標籤"
                    className="h-9 rounded-xl bg-black/45 border-white/[0.12] text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* 執行按鈕區 */}
              <div className="p-4 rounded-xl bg-white/[0.03] border border-amber-300/30 space-y-2.5">
                <span className="text-xs font-black text-[#FDE68A] block">選擇修復引擎</span>

                <Button
                  type="button"
                  disabled={isProcessing || isLoadingSource || !workingImageUrl}
                  onClick={() => handleRunAiPowerRemove(false)}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shadow-md gap-2"
                >
                  {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>
                    {boxes.length > 0
                      ? `AI 強力無痕去貼紙（修復框選 ${boxes.length} 處）`
                      : 'AI 強力無痕去貼紙（全圖自動偵測移除）'}
                  </span>
                </Button>

                {boxes.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isProcessing || isLoadingSource || !workingImageUrl}
                    onClick={() => handleRunAiPowerRemove(true)}
                    className="w-full h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-amber-200 border border-amber-300/30 text-xs font-bold gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>忽略選框，直接 AI 全圖自動掃描去除</span>
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  disabled={isProcessing || isLoadingSource || !workingImageUrl}
                  onClick={handleRunLocalFastRemove}
                  className="w-full h-9 rounded-xl bg-black/40 hover:bg-white/[0.08] text-slate-300 border border-white/[0.1] text-xs font-bold gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5 text-cyan-300" />
                  <span>快速混色去貼紙（免費・適合純色邊框）</span>
                </Button>
              </div>

              {/* 若已產生結果，提供「繼續修下一處」與「重新框選」 */}
              {resultPreview && (
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/[0.08] flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleContinueEditingFromResult}
                    className="flex-1 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-slate-100 border border-white/[0.12] text-xs font-bold"
                  >
                    保留並續修下一處貼紙
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setResultPreview(null);
                      setShowOriginalCompare(false);
                    }}
                    className="h-8 px-3 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] text-xs font-bold"
                  >
                    重試 / 重新框選
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-3.5 border-t border-white/[0.08] bg-black/30 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div>
            {hasOriginalBackup && onRestoreOriginal && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isProcessing || isApplying}
                onClick={() => {
                  onRestoreOriginal();
                  onOpenChange(false);
                }}
                className="h-9 rounded-xl bg-transparent border-amber-300/40 text-amber-200 hover:bg-amber-400/10 text-xs font-bold gap-1.5"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>復原原始圖片（保留貼紙）</span>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isProcessing || isApplying}
              onClick={() => onOpenChange(false)}
              className="h-9 px-4 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] text-xs font-bold"
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!resultPreview || isProcessing || isApplying}
              onClick={handleConfirmApply}
              className="h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs gap-1.5 disabled:opacity-40"
            >
              {isApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>確認套用此修復圖片</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
