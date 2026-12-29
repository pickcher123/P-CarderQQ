'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  Trophy,
  Sparkles,
  Flame,
  Target,
  Clock,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Gem,
  ArrowRight,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { SafeImage } from '@/components/safe-image';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type {
  HomeWishBigWin,
  HomeGodPackBigWin,
  WishPreviewTarget,
} from '@/app/api/home/big-wins/route';

function formatRelativeTime(tsMs: number, nowMs: number | null): string {
  if (!tsMs || !nowMs) return '近期';
  const diffSec = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
  if (diffSec < 60) return '剛剛';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分鐘前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小時前`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)} 天前`;
  return '近期';
}

function HorizontalCardTrack({
  resetKey,
  children,
}: {
  resetKey: string;
  children: React.ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncEdges = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 8);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (el) el.scrollTo({ left: 0 });
    const frame = requestAnimationFrame(syncEdges);
    window.addEventListener('resize', syncEdges);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', syncEdges);
    };
  }, [resetKey, syncEdges]);

  const scrollByStep = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <div className="relative group/track">
      {canPrev && (
        <button
          type="button"
          onClick={() => scrollByStep(-1)}
          aria-label="向左滑動"
          className="hidden md:flex absolute -left-3 lg:-left-5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-amber-300/40 bg-[#0a0f1c]/95 text-[#FDE68A] shadow-[0_10px_28px_rgba(0,0,0,0.85)] backdrop-blur-md [@media(hover:hover)]:hover:border-amber-300 [@media(hover:hover)]:hover:bg-amber-400/20 active:scale-[0.94] transition-[transform,border-color,background-color] duration-150 cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      <div
        ref={trackRef}
        onScroll={syncEdges}
        className="flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 scrollbar-none scroll-smooth"
      >
        {children}
      </div>

      {canNext && (
        <button
          type="button"
          onClick={() => scrollByStep(1)}
          aria-label="向右滑動"
          className="hidden md:flex absolute -right-3 lg:-right-5 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-amber-300/40 bg-[#0a0f1c]/95 text-[#FDE68A] shadow-[0_10px_28px_rgba(0,0,0,0.85)] backdrop-blur-md [@media(hover:hover)]:hover:border-amber-300 [@media(hover:hover)]:hover:bg-amber-400/20 active:scale-[0.94] transition-[transform,border-color,background-color] duration-150 cursor-pointer"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

export function HomeBigWinsShowcase() {
  const [activeTab, setActiveTab] = useState<'wish' | 'godpack'>('wish');
  const [loading, setLoading] = useState(true);
  const [wishPackWins, setWishPackWins] = useState<HomeWishBigWin[]>([]);
  const [godPackWins, setGodPackWins] = useState<HomeGodPackBigWin[]>([]);
  const [previewTargets, setPreviewTargets] = useState<WishPreviewTarget[]>([]);
  const [selectedWish, setSelectedWish] = useState<HomeWishBigWin | null>(null);
  const [selectedGodPack, setSelectedGodPack] = useState<HomeGodPackBigWin | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    let active = true;
    fetch('/api/home/big-wins')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const w = Array.isArray(data.wishPackWins) ? data.wishPackWins : [];
        const g = Array.isArray(data.godPackWins) ? data.godPackWins : [];
        const p = Array.isArray(data.previewTargets) ? data.previewTargets : [];
        setWishPackWins(w);
        setGodPackWins(g);
        setPreviewTargets(p);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasWishWins = wishPackWins.length > 0;
  const hasGodPackWins = godPackWins.length > 0;

  return (
    <section className="relative py-10 sm:py-16 border-t border-white/[0.06] overflow-hidden">
      {/* 克制的頂部香檳金環境光暈 */}
      <div
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[540px] h-40 bg-amber-400/[0.07] blur-3xl rounded-full"
        aria-hidden="true"
      />

      <div className="container relative z-10 px-3 sm:px-4 max-w-6xl mx-auto">
        {/* 區塊標題列（呼應首頁其餘區塊置中風格） */}
        <div className="flex flex-col items-center justify-center text-center gap-4 pb-5 mb-6 sm:mb-8">
          <h2 className="text-3xl sm:text-5xl font-black font-headline tracking-tight text-white leading-none">
            實戰<span className="text-[#FDE68A]">大獎榮耀榜</span>
          </h2>

          {/* 雙分頁切換器（曜石深槽 × 香檳金高亮） */}
          <div className="mt-2 inline-flex items-center rounded-full bg-black/50 p-1 border border-white/[0.1] shadow-inner">
            <button
              type="button"
              onClick={() => setActiveTab('wish')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-4 sm:px-5 py-1.5 text-xs sm:text-sm font-bold transition-[background-color,color,box-shadow,transform] duration-150 ease-out-expo active:scale-[0.97] cursor-pointer',
                activeTab === 'wish'
                  ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_16px_rgba(251,191,36,0.28)]'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>自選卡池爆擊榜</span>
              {hasWishWins && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none',
                    activeTab === 'wish' ? 'bg-black/15 text-[#120d02]' : 'bg-white/10 text-amber-200'
                  )}
                >
                  {wishPackWins.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('godpack')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-4 sm:px-5 py-1.5 text-xs sm:text-sm font-bold transition-[background-color,color,box-shadow,transform] duration-150 ease-out-expo active:scale-[0.97] cursor-pointer',
                activeTab === 'godpack'
                  ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_4px_16px_rgba(251,191,36,0.28)]'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span>GodPack 大獎牆</span>
              {hasGodPackWins && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none',
                    activeTab === 'godpack' ? 'bg-black/15 text-[#120d02]' : 'bg-white/10 text-amber-200'
                  )}
                >
                  {godPackWins.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* 載入骨架 */}
        {loading ? (
          <div className="flex gap-3 sm:gap-4 overflow-hidden">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="w-[244px] sm:w-[260px] lg:w-[272px] shrink-0 rounded-2xl border border-white/[0.08] bg-[#0a0f1c]/90 p-3 space-y-3"
              >
                <div className="flex justify-between gap-2">
                  <Skeleton className="h-5 w-20 rounded-full bg-white/10" />
                  <Skeleton className="h-5 w-16 rounded-full bg-amber-400/20" />
                </div>
                <Skeleton className="aspect-[4/5] w-full rounded-xl bg-white/[0.06]" />
                <Skeleton className="h-4 w-3/4 bg-white/10" />
                <Skeleton className="h-3 w-1/2 bg-white/[0.06]" />
              </div>
            ))}
          </div>
        ) : activeTab === 'wish' ? (
          /* ================= 許願池爆擊戰績分頁（單排左右滑動） ================= */
          hasWishWins ? (
            <HorizontalCardTrack resetKey={`wish-${wishPackWins.length}`}>
              {wishPackWins.map((item) => {
                const isUltraHit = item.multiplier >= 15 || item.hitProbPct <= 5;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedWish(item)}
                    className={cn(
                      'group relative flex flex-col text-left w-[244px] sm:w-[260px] lg:w-[272px] shrink-0 snap-start rounded-2xl border bg-[#0a0f1c]/65 backdrop-blur-md p-3 transition-[transform,border-color,box-shadow] duration-200 ease-out-expo active:scale-[0.985] [@media(hover:hover)]:hover:-translate-y-0.5 cursor-pointer overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_14px_38px_rgba(0,0,0,0.5)]',
                      isUltraHit
                        ? 'border-amber-300/45 [@media(hover:hover)]:hover:border-amber-300/80'
                        : 'border-white/[0.1] [@media(hover:hover)]:hover:border-amber-300/45'
                    )}
                  >
                    {/* 頂部香檳金微光邊條 */}
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/75 to-transparent pointer-events-none" />

                    {/* 核心雙戰報標籤：命中機率 % × 價值倍數 */}
                    <div className="flex items-center justify-between gap-1.5 mb-2.5">
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] tabular-nums">
                        <Target className="w-3 h-3 text-amber-300 shrink-0" />
                        {item.hitProbPct}% 命中
                      </span>

                      <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-0.5 text-[11px] font-black text-[#120d02] tabular-nums shadow-[0_2px_10px_rgba(251,191,36,0.3)]">
                        <Flame className="w-3 h-3 fill-[#120d02] stroke-[#120d02] shrink-0" />
                        {item.multiplier}x 價值倍數
                      </span>
                    </div>

                    {/* 卡片實照區 */}
                    <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden border border-white/[0.08] bg-black/50 p-2 mb-2.5 flex items-center justify-center">
                      {item.prizeImageUrl ? (
                        <SafeImage
                          src={item.prizeImageUrl}
                          alt={item.prize}
                          fill
                          sizes="(max-width: 768px) 240px, 280px"
                          className="object-contain p-1.5 transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <Sparkles className="w-8 h-8 text-amber-300/30" />
                      )}

                      {/* 左上賞別標籤 */}
                      <span className="absolute top-1.5 left-1.5 rounded-md bg-[#0a0f1c]/85 border border-amber-300/40 px-1.5 py-0.5 text-[10px] font-black text-[#FDE68A] backdrop-blur-sm">
                        {item.tierCode} 賞 · {item.difficultyLabel}
                      </span>

                      {/* 右下市價標籤 */}
                      <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/80 border border-white/15 px-2 py-0.5 text-[11px] font-black text-white tabular-nums backdrop-blur-sm">
                        NT${item.cardValue.toLocaleString()}
                      </span>
                    </div>

                    {/* 卡名 */}
                    <div className="text-xs font-bold text-slate-100 line-clamp-2 min-h-[2rem] leading-snug mb-2">
                      {item.prize}
                    </div>

                    {/* 底部：中獎玩家 + 投入成本 vs 獲得市價 */}
                    <div className="mt-auto pt-2 border-t border-white/[0.08] space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-amber-200 truncate max-w-[120px]">
                          {item.username}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-400 tabular-nums shrink-0">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTime(item.timestampMs, nowMs)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between rounded-lg bg-white/[0.03] border border-white/[0.06] px-2 py-1 text-[11px] tabular-nums">
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Gem className="w-3 h-3 text-cyan-300 shrink-0" />
                          <span className="font-bold text-white">
                            {item.singlePrice.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400">鑽抽中</span>
                        </span>
                        <span className="font-black text-[#FDE68A]">
                          +{item.multiplier}x
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </HorizontalCardTrack>
          ) : (
            /* 尚無真實許願大獎紀錄時：誠實呈現「首殺席位挑戰預覽」，使用真實在庫卡，不造假中獎人 */
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-300/25 bg-gradient-to-r from-amber-400/[0.08] via-[#0a0f1c] to-amber-400/[0.05] px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#FDE68A]">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>首位自選卡池爆擊王席位虛位以待！以下為目前在庫熱門神卡的爆擊倍率試算：</span>
                </div>
                <Link
                  href="/wish-pack"
                  className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3.5 py-1.5 text-xs font-black text-[#120d02] hover:brightness-105 transition shrink-0"
                >
                  <span>成為首位上榜藏家</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {previewTargets.length > 0 && (
                <HorizontalCardTrack resetKey={`preview-${previewTargets.length}`}>
                  {previewTargets.map((card) => (
                    <Link
                      key={card.id}
                      href="/wish-pack"
                      className="group relative flex flex-col w-[244px] sm:w-[260px] lg:w-[272px] shrink-0 snap-start rounded-2xl border border-white/[0.1] hover:border-amber-300/55 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] p-3 transition-all duration-200 overflow-hidden shadow-[0_14px_38px_rgba(0,0,0,0.55)]"
                    >
                      <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />
                      <div className="flex items-center justify-between gap-1.5 mb-2.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10.5px] font-bold text-slate-200 tabular-nums">
                          <Target className="w-3 h-3 text-amber-300" />
                          可自訂 {card.sampleProbPct}% 起
                        </span>
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2 py-0.5 text-[10.5px] font-black text-[#120d02] tabular-nums">
                          <Flame className="w-3 h-3 fill-[#120d02]" />
                          挑戰 {card.maxMultiplier}x
                        </span>
                      </div>

                      <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden border border-white/[0.08] bg-black/50 p-2 mb-2.5">
                        <SafeImage
                          src={card.imageUrl}
                          alt={card.title}
                          fill
                          sizes="(max-width: 768px) 230px, 260px"
                          className="object-contain p-1.5 transition-transform duration-300 group-hover:scale-105"
                        />
                        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/80 border border-white/15 px-2 py-0.5 text-[11px] font-black text-white tabular-nums">
                          NT${card.value.toLocaleString()}
                        </span>
                      </div>

                      <div className="text-xs font-bold text-slate-100 line-clamp-2 min-h-[2rem] leading-snug mb-2">
                        {card.title}
                      </div>

                      <div className="mt-auto pt-2 border-t border-white/[0.08] flex items-center justify-between text-[11px] tabular-nums">
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Gem className="w-3 h-3 text-cyan-300" />
                          約 {card.minSamplePrice.toLocaleString()} 鑽起
                        </span>
                        <span className="font-bold text-[#FDE68A] group-hover:translate-x-0.5 transition-transform">
                          去許願 →
                        </span>
                      </div>
                    </Link>
                  ))}
                </HorizontalCardTrack>
              )}
            </div>
          )
        ) : (
          /* ================= GodPack 一番賞大獎牆分頁（單排左右滑動） ================= */
          hasGodPackWins ? (
            <div className="space-y-3">
              {godPackWins.some((g) => g.isSealed) && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                  <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                  <span>為避免劇透影響抽卡樂趣，進行中卡池開出的大獎將以「神秘大獎」封印，卡池完售後自動解封真實卡面</span>
                </div>
              )}
              <HorizontalCardTrack resetKey={`godpack-${godPackWins.length}`}>
                {godPackWins.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedGodPack(item)}
                    className={cn(
                      'group relative flex flex-col text-left w-[244px] sm:w-[260px] lg:w-[272px] shrink-0 snap-start rounded-2xl border bg-[#0a0f1c]/65 backdrop-blur-md p-3 transition-[transform,border-color,box-shadow] duration-200 ease-out-expo active:scale-[0.985] [@media(hover:hover)]:hover:-translate-y-0.5 cursor-pointer overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_14px_38px_rgba(0,0,0,0.5)]',
                      item.isSealed
                        ? 'border-amber-300/40 [@media(hover:hover)]:hover:border-amber-300/75'
                        : 'border-white/[0.1] [@media(hover:hover)]:hover:border-amber-300/55'
                    )}
                  >
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/65 to-transparent pointer-events-none" />

                    <div className="flex items-center justify-between gap-1.5 mb-2.5">
                      {item.isSealed ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/45 bg-amber-400/15 px-2.5 py-0.5 text-[10.5px] font-black text-[#FDE68A]">
                          <Lock className="w-3 h-3 text-amber-300" />
                          神秘大獎・封印中
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-black text-emerald-300">
                          <Trophy className="w-3 h-3 text-emerald-300" />
                          完售解封大獎
                        </span>
                      )}
                      {!item.isSealed && item.multiplier && item.multiplier >= 1.5 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2 py-0.5 text-[10.5px] font-black text-[#120d02] tabular-nums">
                          {item.multiplier}x
                        </span>
                      )}
                    </div>

                    {item.isSealed ? (
                      /* 進行中卡池：香檳金神秘金包封印視覺（零劇透） */
                      <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden border border-amber-300/35 bg-gradient-to-b from-[#1d160a] via-[#100d0b] to-[#070910] p-3 mb-2.5 flex flex-col items-center justify-center text-center">
                        {/* 金屬光暈與斜向掃光 */}
                        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(253,230,138,0.22)_0%,transparent_68%)]" />
                        <div
                          className="pointer-events-none absolute inset-x-0 top-0 h-2.5 opacity-60"
                          style={{
                            backgroundImage:
                              'repeating-linear-gradient(90deg, rgba(253,230,138,0.45) 0px, rgba(253,230,138,0.45) 1.5px, transparent 1.5px, transparent 5px)',
                          }}
                        />
                        <div
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-2.5 opacity-50"
                          style={{
                            backgroundImage:
                              'repeating-linear-gradient(90deg, rgba(253,230,138,0.4) 0px, rgba(253,230,138,0.4) 1.5px, transparent 1.5px, transparent 5px)',
                          }}
                        />

                        <div className="relative z-10 w-16 h-16 rounded-2xl border border-amber-300/55 bg-gradient-to-b from-amber-300/20 to-amber-500/5 flex items-center justify-center shadow-[0_0_28px_rgba(251,191,36,0.25)] mb-3 group-hover:scale-105 transition-transform duration-300">
                          <Lock className="w-7 h-7 text-[#FDE68A]" />
                        </div>

                        <div className="relative z-10 space-y-1">
                          <div className="text-[10px] font-black tracking-[0.2em] text-amber-200/80 uppercase">
                            GOLD PACK SEALED
                          </div>
                          <div className="text-sm font-black bg-gradient-to-r from-[#FFFBEB] via-[#FDE68A] to-amber-400 bg-clip-text text-transparent">
                            神秘大獎已開出
                          </div>
                          <div className="text-[10.5px] text-slate-400 px-2">
                            卡池完售後自動公開卡面
                          </div>
                        </div>

                        {typeof item.remainingPacks === 'number' && item.remainingPacks > 0 && (
                          <span className="relative z-10 mt-3 rounded-full bg-black/70 border border-amber-300/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums">
                            本池剩餘 {item.remainingPacks.toLocaleString()} 抽
                          </span>
                        )}
                      </div>
                    ) : (
                      /* 已完售卡池：自動解封真實大獎卡面 */
                      <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden border border-white/[0.08] bg-black/50 p-2 mb-2.5 flex items-center justify-center">
                        {item.prizeImageUrl ? (
                          <SafeImage
                            src={item.prizeImageUrl}
                            alt={item.prize}
                            fill
                            sizes="(max-width: 768px) 230px, 260px"
                            className="object-contain p-1.5 transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <Trophy className="w-8 h-8 text-amber-300/30" />
                        )}
                        {item.cardValue && item.cardValue > 0 && (
                          <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/80 border border-white/15 px-2 py-0.5 text-[11px] font-black text-white tabular-nums">
                            NT${item.cardValue.toLocaleString()}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="text-xs font-bold text-slate-100 line-clamp-2 min-h-[2rem] leading-snug mb-2">
                      {item.isSealed ? `【${item.poolName}】神秘大獎` : item.prize}
                    </div>

                    <div className="mt-auto pt-2 border-t border-white/[0.08] space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-amber-200 truncate max-w-[115px]">
                          {item.username}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-400 tabular-nums shrink-0">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTime(item.timestampMs, nowMs)}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 truncate">
                        {item.isSealed ? `${item.action} · 完售解封` : item.poolName}
                      </div>
                    </div>
                  </button>
                ))}
              </HorizontalCardTrack>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f1c]/90 p-8 text-center space-y-3">
              <Trophy className="w-8 h-8 text-amber-300/60 mx-auto" />
              <div className="text-sm font-bold text-white">尚無 GodPack 大獎開獎紀錄</div>
              <p className="text-xs text-slate-400">
                開幕慶 99 元抽 Kobe、Messi 親筆簽名火熱開抽中，快來搶下首張殿堂大獎！
              </p>
              <Link
                href="/draw?mode=god-pack"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-5 py-2 text-xs font-black text-[#120d02] hover:brightness-105 transition"
              >
                <span>前往 GodPack 一番賞</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )
        )}

        {/* 底部行動導引 */}
        <div className="mt-6 sm:mt-8 flex items-center justify-center">
          <Link
            href={activeTab === 'wish' ? '/wish-pack' : '/draw?mode=god-pack'}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] hover:bg-amber-400/[0.12] border border-white/[0.12] hover:border-amber-300/50 px-5 py-2 text-xs sm:text-sm font-bold text-[#FDE68A] transition-colors"
          >
            <span>
              {activeTab === 'wish' ? '前往自選卡池・自訂機率拚爆擊' : '前往 GodPack 一番賞試手氣'}
            </span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* 許願池爆擊戰報詳情彈窗 */}
      <Dialog open={!!selectedWish} onOpenChange={(open) => !open && setSelectedWish(null)}>
        <DialogContent className="max-w-md bg-[#0a0f1c] border border-amber-300/35 rounded-2xl p-0 overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
          {selectedWish && (
            <>
              <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
              <div className="p-5 space-y-4">
                <DialogHeader className="text-left space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A] tabular-nums">
                      <Target className="w-3 h-3" />
                      {selectedWish.hitProbPct}% 命中
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2.5 py-0.5 text-[11px] font-black text-[#120d02] tabular-nums">
                      <Flame className="w-3 h-3 fill-[#120d02]" />
                      {selectedWish.multiplier}x 價值倍數
                    </span>
                  </div>
                  <DialogTitle className="text-base font-black text-white leading-snug pt-1">
                    {selectedWish.prize}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-400">
                    藏家 <span className="text-amber-200 font-bold">{selectedWish.username}</span> 於 自選卡池・{selectedWish.difficultyLabel} 開出
                  </DialogDescription>
                </DialogHeader>

                <div className="relative aspect-[4/5] max-h-[260px] mx-auto w-full rounded-xl bg-black/50 border border-white/[0.08] p-2">
                  {selectedWish.prizeImageUrl ? (
                    <SafeImage
                      src={selectedWish.prizeImageUrl}
                      alt={selectedWish.prize}
                      fill
                      sizes="320px"
                      className="object-contain p-2"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Sparkles className="w-10 h-10 text-amber-300/30" />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                    <div className="text-[10px] text-slate-400">單抽成本</div>
                    <div className="mt-0.5 text-sm font-black text-white flex items-center justify-center gap-1">
                      <Gem className="w-3.5 h-3.5 text-cyan-300" />
                      {selectedWish.singlePrice.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-300/30 bg-amber-400/[0.08] p-2.5">
                    <div className="text-[10px] text-amber-200/80">命中機率</div>
                    <div className="mt-0.5 text-sm font-black text-[#FDE68A]">
                      {selectedWish.hitProbPct}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-300/30 bg-amber-400/[0.08] p-2.5">
                    <div className="text-[10px] text-amber-200/80">卡片價值</div>
                    <div className="mt-0.5 text-sm font-black text-[#FDE68A]">
                      NT${selectedWish.cardValue.toLocaleString()}
                    </div>
                  </div>
                </div>

                {selectedWish.fairnessHash && (
                  <Link
                    href="/fairness"
                    className="flex items-center justify-between rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] px-3 py-2 text-[11px] text-emerald-300 hover:bg-emerald-500/[0.12] transition"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate font-mono">
                        SHA-256: {selectedWish.fairnessHash.slice(0, 18)}...
                      </span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 ml-2" />
                  </Link>
                )}

                <Link
                  href="/wish-pack"
                  onClick={() => setSelectedWish(null)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-3 text-sm font-black text-[#120d02] shadow-[0_6px_20px_rgba(251,191,36,0.3)] hover:brightness-105 transition"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>我也要來自選卡池試手氣</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* GodPack 大獎詳情彈窗 */}
      <Dialog open={!!selectedGodPack} onOpenChange={(open) => !open && setSelectedGodPack(null)}>
        <DialogContent className="max-w-md bg-[#0a0f1c] border border-amber-300/35 rounded-2xl p-0 overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
          {selectedGodPack && (
            <>
              <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent" />
              <div className="p-5 space-y-4">
                <DialogHeader className="text-left space-y-1">
                  <div className="flex items-center gap-2">
                    {selectedGodPack.isSealed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-300/45 px-2.5 py-0.5 text-[11px] font-black text-[#FDE68A]">
                        <Lock className="w-3 h-3" />
                        神秘大獎・封印防劇透
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-black text-emerald-300">
                        <Trophy className="w-3 h-3" />
                        完售解封・GodPack 大獎
                      </span>
                    )}
                    {!selectedGodPack.isSealed && selectedGodPack.multiplier && selectedGodPack.multiplier >= 1.5 && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2.5 py-0.5 text-[11px] font-black text-[#120d02] tabular-nums">
                        {selectedGodPack.multiplier}x 價值倍數
                      </span>
                    )}
                  </div>
                  <DialogTitle className="text-base font-black text-white leading-snug pt-1">
                    {selectedGodPack.isSealed
                      ? `【${selectedGodPack.poolName}】神秘大獎`
                      : selectedGodPack.prize}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-400">
                    藏家 <span className="text-amber-200 font-bold">{selectedGodPack.username}</span> 於「{selectedGodPack.poolName}」{selectedGodPack.action}
                  </DialogDescription>
                </DialogHeader>

                {selectedGodPack.isSealed ? (
                  <div className="rounded-xl border border-amber-300/35 bg-gradient-to-b from-[#1d160a] via-[#100d0b] to-[#070910] p-6 text-center space-y-3">
                    <div className="w-16 h-16 mx-auto rounded-2xl border border-amber-300/55 bg-amber-400/15 flex items-center justify-center shadow-[0_0_28px_rgba(251,191,36,0.25)]">
                      <Lock className="w-7 h-7 text-[#FDE68A]" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-sm font-black text-[#FDE68A]">卡池熱抽中・卡面已自動封印</div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        為確保所有玩家享有完整盲盒抽卡樂趣，進行中卡池不提前公開具體獎項內容。待本池全數抽完後，系統將自動解封大獎實照與公開驗證！
                      </p>
                    </div>
                    {typeof selectedGodPack.remainingPacks === 'number' && selectedGodPack.remainingPacks > 0 && (
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-black/60 border border-amber-300/35 px-3 py-1 text-xs font-bold text-amber-200 tabular-nums">
                        目前剩餘 {selectedGodPack.remainingPacks.toLocaleString()} 抽
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="relative aspect-[4/5] max-h-[260px] mx-auto w-full rounded-xl bg-black/50 border border-white/[0.08] p-2">
                    {selectedGodPack.prizeImageUrl ? (
                      <SafeImage
                        src={selectedGodPack.prizeImageUrl}
                        alt={selectedGodPack.prize}
                        fill
                        sizes="320px"
                        className="object-contain p-2"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Trophy className="w-10 h-10 text-amber-300/30" />
                      </div>
                    )}
                  </div>
                )}

                <Link
                  href={
                    selectedGodPack.isSealed && selectedGodPack.poolId
                      ? `/draw?poolId=${encodeURIComponent(selectedGodPack.poolId)}`
                      : '/draw?mode=god-pack'
                  }
                  onClick={() => setSelectedGodPack(null)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 py-3 text-sm font-black text-[#120d02] shadow-[0_6px_20px_rgba(251,191,36,0.3)] hover:brightness-105 transition"
                >
                  <Trophy className="w-4 h-4" />
                  <span>{selectedGodPack.isSealed ? '前往此卡池搶尾盤' : '前往 GodPack 一番賞'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
