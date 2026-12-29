'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useFirestore } from '@/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { ArrowRight, ChevronDown, Share2, Sparkles, Ticket, UserCheck, X } from 'lucide-react';
import { SafeImage } from '@/components/safe-image';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { getTaiwanDateString } from '@/lib/daily-wheel';
import {
  DEFAULT_NEWS_HERO_BANNER,
  type NewsHeroBannerConfig,
} from '@/lib/news-hero-banner-config';

interface LiveKobePoolData {
  poolId: string;
  poolName: string;
  price: number;
  totalPacks: number;
  remainingPacks: number;
  cardImageUrl: string;
  cardName: string;
}

export function OpeningKobeDmBanner({
  className,
  onNavigate,
  onSelectPool,
  compactOnMobile = false,
  initialConfig,
}: {
  className?: string;
  onNavigate?: () => void;
  onSelectPool?: (poolId: string) => void;
  compactOnMobile?: boolean;
  initialConfig?: NewsHeroBannerConfig | null;
} = {}) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [liveData, setLiveData] = useState<LiveKobePoolData | null>(null);
  const [heroConfig, setHeroConfig] = useState<NewsHeroBannerConfig>(initialConfig || DEFAULT_NEWS_HERO_BANNER);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const handleShareDm = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pcarder.com';
    const eventUrl = `${origin}/draw`;
    const shareText = `🔥 P+CARDER 開幕慶｜1 抽 ${liveData?.price || 99} 元・限量 ${(liveData?.totalPacks || 2000).toLocaleString()} 抽拼 Kobe 親筆簽名！\n新手註冊填基本資料、加入官方社群、推薦好友通通送免費抽卡券，免費抽好幾次！\n\n🌐 官網連結：${origin}\n🎯 活動連結：${eventUrl}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: 'P+CARDER 開幕慶・Kobe 親筆簽名', text: shareText, url: eventUrl });
        return;
      }
    } catch {
      // 取消原生分享時退回剪貼簿
    }
    try {
      await navigator.clipboard.writeText(shareText);
      toast({ title: '已複製開幕慶分享文案與連結！', description: '已附帶官網與活動連結，可直接貼上分享。' });
    } catch {
      toast({ variant: 'destructive', title: '複製失敗', description: '請手動複製網址分享。' });
    }
  };

  useEffect(() => {
    if (!firestore) return;
    let cancelled = false;

    const loadKobePool = async () => {
      try {
        let cfg: NewsHeroBannerConfig;
        if (initialConfig) {
          cfg = initialConfig;
        } else {
          const cfgSnap = await getDoc(doc(firestore, 'systemConfig', 'newsHeroBanner')).catch(() => null);
          cfg = cfgSnap && cfgSnap.exists()
            ? { ...DEFAULT_NEWS_HERO_BANNER, ...(cfgSnap.data() as Partial<NewsHeroBannerConfig>) }
            : DEFAULT_NEWS_HERO_BANNER;
        }
        if (!cancelled) setHeroConfig(cfg);
        if (!cfg.enabled) return;

        let targetPool: any = null;
        if (cfg.poolId) {
          const pRes = await fetch(`/api/draw/pools?poolId=${encodeURIComponent(cfg.poolId)}`).catch(() => null);
          const pJson = pRes && pRes.ok ? await pRes.json().catch(() => null) : null;
          if (pJson?.success && pJson.pool) {
            targetPool = pJson.pool;
          }
        }
        if (!targetPool) {
          const poolsRes = await fetch('/api/draw/pools').catch(() => null);
          const poolsJson = poolsRes && poolsRes.ok ? await poolsRes.json().catch(() => null) : null;
          const pools: any[] = Array.isArray(poolsJson?.pools) ? poolsJson.pools : [];
          targetPool =
            pools.find((p) => String(p.name || '').toLowerCase().includes('kobe open 01')) ||
            pools.find((p) => String(p.name || '').toLowerCase().includes('kobe'));
        }

        if (!targetPool || cancelled) return;

        // 優先從卡池中找出 A 賞 / 最高價的 Kobe 卡片主檔圖片（透過脫敏 API 讀取，不直接查 allCards）
        const rawPoolImg = String(targetPool.imageUrl || '');
        let cardImageUrl = rawPoolImg.includes('picsum.photos') ? '' : rawPoolImg;
        let cardName = '2009 Panini Prestige Kobe Bryant 親筆簽名球衣卡';

        const poolCards: any[] = Array.isArray(targetPool.cards) ? targetPool.cards : [];
        const sortedCandidates = [...poolCards].sort((a, b) => {
          const aIsA = (targetPool.cardTiers?.[a?.cardId] || a?.tierCode) === 'A' ? 1 : 0;
          const bIsA = (targetPool.cardTiers?.[b?.cardId] || b?.tierCode) === 'A' ? 1 : 0;
          if (aIsA !== bIsA) return bIsA - aIsA;
          return Number(b?.unitCost || 0) - Number(a?.unitCost || 0);
        });

        const candidateIds = sortedCandidates
          .slice(0, 5)
          .map((entry) => String(entry?.cardId || entry?.id || '').trim())
          .filter(Boolean);

        if (candidateIds.length > 0) {
          try {
            const cardsRes = await fetch('/api/draw/pool-cards', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ cardIds: candidateIds }),
            });
            const cardsJson = cardsRes.ok ? await cardsRes.json().catch(() => null) : null;
            const cardsList: any[] = Array.isArray(cardsJson?.cards) ? cardsJson.cards : [];
            const cardMap = new Map(cardsList.map((c) => [String(c.id), c]));
            for (const cid of candidateIds) {
              const cardData = cardMap.get(cid);
              if (cardData?.imageUrl && !String(cardData.imageUrl).includes('picsum.photos')) {
                cardImageUrl = String(cardData.imageUrl);
                if (cardData.name) cardName = String(cardData.name);
                break;
              }
            }
          } catch {
            // 讀取失敗時保留預設卡面
          }
        }

        if (!cancelled) {
          setLiveData({
            poolId: targetPool.id,
            poolName: String(targetPool.name || 'P+BK-Kobe Open 01'),
            price: Number(targetPool.price || 99),
            totalPacks: Number(targetPool.totalPacks || 2000),
            remainingPacks: Number(targetPool.remainingPacks ?? targetPool.totalPacks ?? 2000),
            cardImageUrl,
            cardName,
          });
        }
      } catch {
        // 靜默降級，維持預設版面顯示
      }
    };

    loadKobePool();
    return () => {
      cancelled = true;
    };
  }, [firestore]);

  if (!heroConfig.enabled) return null;

  const poolName = liveData?.poolName || 'P+BK-Kobe Open 01';
  const price = liveData?.price || 99;
  const totalPacks = liveData?.totalPacks || 2000;
  const remainingPacks = liveData?.remainingPacks ?? totalPacks;
  const cardImageUrl = heroConfig.cardImageUrl || liveData?.cardImageUrl || '';
  const cardName = heroConfig.cardName || liveData?.cardName || 'Kobe Bryant PSA 認證親筆簽名球衣卡';
  const badgeText = heroConfig.badgeText || 'GRAND OPENING 開幕慶';
  const cardBadgeText = heroConfig.cardBadgeText || 'A賞大獎';
  const ctaLabel = heroConfig.ctaLabel || '立即前往開抽';
  const targetPoolId = heroConfig.poolId || liveData?.poolId || '';
  const ctaHref = targetPoolId ? `/draw?poolId=${encodeURIComponent(targetPoolId)}` : '/draw';

  return (
    <div className={cn("relative mx-4 sm:mx-7 mt-5 mb-2", className)}>
      {/* 手機版精簡橫幅條（僅在 compactOnMobile 開啟時顯示，點擊可展開完整活動內容） */}
      {compactOnMobile && (
        <div className="sm:hidden">
          <button
            type="button"
            onClick={() => setMobileExpanded((prev) => !prev)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-amber-300/40 bg-gradient-to-r from-[#131c33] via-[#0a0f1c] to-[#0d1528] shadow-[0_8px_24px_rgba(0,0,0,0.6)] flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[10px] font-black shrink-0">
                <Sparkles className="w-3 h-3" />
                {badgeText.length > 10 ? '開幕慶' : badgeText}
              </span>
              <span className="text-xs font-black text-white truncate">
                {heroConfig.title || `1 抽 ${price} 元・拼 Kobe 親筆簽名`}
              </span>
            </div>
            <ChevronDown
              className={cn(
                'w-4 h-4 text-[#FDE68A] shrink-0 transition-transform duration-200',
                mobileExpanded && 'rotate-180'
              )}
            />
          </button>
        </div>
      )}

      {/* 完整活動橫幅（電腦版常駐；手機版於 compactOnMobile 時點開才展開） */}
      <div
        className={cn(
          'relative rounded-2xl border border-amber-300/40 bg-gradient-to-br from-[#11192e] via-[#0a0f1c] to-[#070b14] shadow-[0_20px_56px_rgba(0,0,0,0.75)] overflow-hidden',
          compactOnMobile && (mobileExpanded ? 'mt-2 block' : 'hidden sm:block')
        )}
      >
      {/* 頂部香檳金光線邊條 */}
      <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />
      <div className="absolute -top-24 right-1/4 w-72 h-48 bg-amber-400/10 blur-3xl pointer-events-none" />

      <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* 左側：活動主視覺文案與免費抽攻略 */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[11px] font-black tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              {badgeText}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-amber-300/30 text-[#FDE68A] text-[11px] font-bold font-mono tabular-nums">
              {poolName}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-black/40 border border-white/10 text-slate-300 text-[11px] font-bold tabular-nums">
              剩餘 {remainingPacks.toLocaleString()} / {totalPacks.toLocaleString()} 抽
            </span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight text-white">
              {heroConfig.title ? (
                heroConfig.title
              ) : (
                <>
                  <span className="text-white">1 抽 </span>
                  <span className="text-[#FDE68A] tabular-nums">{price} 元</span>
                  <span className="text-white">・限量 </span>
                  <span className="text-[#FDE68A] tabular-nums">{totalPacks.toLocaleString()} 抽</span>
                  <span className="text-white"> 拼 Kobe 親筆簽名</span>
                </>
              )}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {heroConfig.description}
            </p>
          </div>

          {/* 活動重點條列清單（可於後台自由增刪與編輯） */}
          {Array.isArray(heroConfig.bullets) && heroConfig.bullets.length > 0 && (
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 sm:p-4 space-y-2.5">
              {heroConfig.bulletTitle && (
                <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-[#FDE68A]">
                  <span className="w-[3px] h-4 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                  <Ticket className="w-4 h-4" />
                  {heroConfig.bulletTitle}
                </div>
              )}
              <ul className="space-y-2 text-xs sm:text-sm text-slate-200">
                {heroConfig.bullets.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    <span>
                      {item.title && <strong className="text-white">{item.title}</strong>}
                      {item.title && item.desc ? '：' : ''}
                      {item.desc}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 行動按鈕列 */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {onSelectPool && targetPoolId ? (
              <button
                type="button"
                onClick={() => {
                  onSelectPool(targetPoolId);
                  onNavigate?.();
                }}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                {ctaLabel}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <Link
                href={ctaHref}
                onClick={onNavigate}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/20"
              >
                {ctaLabel}
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
            <Link
              href="/profile"
              onClick={onNavigate}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.12] hover:border-amber-300/45 text-slate-200 hover:text-[#FDE68A] font-bold text-xs sm:text-sm transition-all"
            >
              <UserCheck className="w-4 h-4 text-[#FDE68A]" />
              填寫基本資料領券
            </Link>
            <button
              type="button"
              onClick={handleShareDm}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-white/[0.04] hover:bg-amber-400/15 border border-white/[0.12] hover:border-amber-300/45 text-slate-200 hover:text-[#FDE68A] font-bold text-xs sm:text-sm transition-all cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#FDE68A]" />
              分享活動
            </button>
          </div>
        </div>

        {/* 右側：直接讀取後台卡片主檔圖片（object-contain 自適應，不裁切不跑版） */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="relative w-full max-w-[340px] aspect-[4/3] rounded-2xl bg-black/50 border border-amber-300/35 p-3 flex items-center justify-center shadow-[0_16px_40px_rgba(0,0,0,0.75)] overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
            {cardImageUrl ? (
              <SafeImage
                src={cardImageUrl}
                alt={cardName}
                fill
                className="object-contain p-3 drop-shadow-[0_10px_24px_rgba(0,0,0,0.85)]"
                sizes="(max-width: 1024px) 90vw, 340px"
              />
            ) : (
              <div className="text-center space-y-1.5 z-10 px-4">
                <div className="text-xs font-black tracking-widest text-[#FDE68A] uppercase">P+CARDER GRAND OPENING</div>
                <div className="text-sm font-bold text-white">{cardName}</div>
              </div>
            )}
            <span className="absolute bottom-2.5 right-2.5 z-10 px-2.5 py-0.5 rounded-full bg-[#0a0f1c]/90 border border-amber-300/45 text-[#FDE68A] text-[10px] font-black tracking-wider">
              {cardBadgeText}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-slate-400 text-center line-clamp-1 max-w-[340px]">
            {cardName}
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}

const POPUP_DISMISSED_KEY = 'pcarder_news_hero_popup_dismissed_date';

/**
 * 進站高質感活動橫幅跳窗：讀取後台 systemConfig/newsHeroBanner，
 * 每日（台灣時間）預設自動彈出一次，可勾選「今日不再顯示」關閉。
 */
export function NewsHeroPopupModal() {
  const firestore = useFirestore();
  const [open, setOpen] = useState(false);
  const [dismissToday, setDismissToday] = useState(true);
  const [popupConfig, setPopupConfig] = useState<NewsHeroBannerConfig | null>(null);

  useEffect(() => {
    if (!firestore || typeof window === 'undefined') return;
    let active = true;
    const todayStr = getTaiwanDateString();
    try {
      if (window.sessionStorage.getItem('pcarder_entry_popup_shown') === '1') {
        return;
      }
      if (window.localStorage.getItem(POPUP_DISMISSED_KEY) === todayStr) {
        return;
      }
    } catch {
      // ignore
    }

    let popupTimer: number | null = null;
    (async () => {
      try {
        const snap = await getDoc(doc(firestore, 'systemConfig', 'newsHeroBanner')).catch(() => null);
        if (!active) return;
        const cfg: NewsHeroBannerConfig =
          snap && snap.exists()
            ? { ...DEFAULT_NEWS_HERO_BANNER, ...(snap.data() as Partial<NewsHeroBannerConfig>) }
            : DEFAULT_NEWS_HERO_BANNER;
        setPopupConfig(cfg);
        if (cfg.enabled && cfg.showPopup !== false) {
          popupTimer = window.setTimeout(() => {
            if (!active) return;
            try {
              if (window.sessionStorage.getItem('pcarder_entry_popup_shown') === '1') return;
              window.sessionStorage.setItem('pcarder_entry_popup_shown', '1');
            } catch {
              // ignore
            }
            setOpen(true);
          }, 500);
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      active = false;
      if (popupTimer !== null) window.clearTimeout(popupTimer);
    };
  }, [firestore]);

  const handleClose = () => {
    if (dismissToday && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(POPUP_DISMISSED_KEY, getTaiwanDateString());
      } catch {
        // ignore
      }
    }
    setOpen(false);
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) handleClose(); }}>
      <DialogContent className="w-[calc(100vw-20px)] sm:w-[94vw] max-w-4xl max-h-[90vh] overflow-y-auto p-0 border-0 bg-transparent shadow-none [&>button]:hidden">
        <DialogTitle className="sr-only">官方精選活動公告</DialogTitle>
        <DialogDescription className="sr-only">P+CARDER 最新主打活動橫幅</DialogDescription>
        <div className="relative">
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉活動彈窗"
            className="absolute top-3 right-3 z-30 w-8 h-8 rounded-full bg-black/70 hover:bg-black/90 border border-amber-300/40 text-slate-200 hover:text-[#FDE68A] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <OpeningKobeDmBanner className="mx-0 mt-0 mb-0" onNavigate={handleClose} initialConfig={popupConfig} />

          <div className="mt-2.5 flex items-center justify-between px-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dismissToday}
                onChange={(e) => setDismissToday(e.target.checked)}
                className="rounded border-white/25 bg-black/50 accent-amber-400"
              />
              <span>今日不再自動顯示</span>
            </label>
            <button
              type="button"
              onClick={handleClose}
              className="text-xs font-bold text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              先逛逛網站
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
