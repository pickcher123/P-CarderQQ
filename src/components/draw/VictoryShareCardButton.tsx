'use client';

import React, { useState } from 'react';
import { Camera, Check, Loader2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { renderVictoryShareCardBlob, type VictoryShareCardOptions } from '@/lib/victory-share-card';
import { useToast } from '@/hooks/use-toast';

interface VictoryShareCardButtonProps {
  options: VictoryShareCardOptions;
  className?: string;
  label?: string;
}

export function VictoryShareCardButton({
  options,
  className,
  label = '儲存炫耀戰績圖',
}: VictoryShareCardButtonProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const handleGenerate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await renderVictoryShareCardBlob(options);
      const safeFile = `P+Carder_戰績卡_${Date.now()}.png`;
      const file = new File([blob], safeFile, { type: 'image/png' });

      // 行動端支援 Web Share API 圖片分享時，直接喚起 IG 限動／LINE 系統分享選單
      const canNativeShare =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof (navigator as any).canShare === 'function' &&
        (navigator as any).canShare({ files: [file] });

      if (canNativeShare) {
        try {
          await navigator.share({
            files: [file],
            title: `我在 P+Carder 爆中【${options.cardName}】！`,
            text: options.inviteCode
              ? `我在 P+Carder 抽中 ${options.cardName}！用我的推薦碼 ${options.inviteCode} 一起開抽`
              : `我在 P+Carder 抽中 ${options.cardName}！`,
          });
          setDone(true);
          window.setTimeout(() => setDone(false), 2500);
          return;
        } catch (shareErr: any) {
          // 若使用者取消原生分享，不強迫下載；若是裝置不支援再降級下載
          if (shareErr?.name === 'AbortError') return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFile;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);

      setDone(true);
      toast({
        title: '📸 9:16 炫耀戰績圖已儲存！',
        description: '直接發到 IG 限動或 LINE 群組曬卡吧！',
      });
      window.setTimeout(() => setDone(false), 2500);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: '產生戰績圖失敗',
        description: err?.message || '請稍後再試',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy}
      onClick={handleGenerate}
      className={cn(
        'h-9 px-3 rounded-xl border border-amber-300/45 bg-amber-400/[0.12] hover:bg-amber-400/[0.22] text-[#FDE68A] hover:text-amber-100 font-black text-xs gap-1.5 cursor-pointer transition-all',
        className
      )}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : done ? (
        <Check className="w-3.5 h-3.5 text-emerald-400" />
      ) : (
        <Camera className="w-3.5 h-3.5 text-[#FDE68A]" />
      )}
      <span>{busy ? '生成 9:16 戰績圖中...' : done ? '已存戰績圖' : label}</span>
      {!busy && !done && <Share2 className="w-3 h-3 opacity-75" />}
    </Button>
  );
}
