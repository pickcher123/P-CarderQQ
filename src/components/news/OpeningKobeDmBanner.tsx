'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useFirestore } from '@/firebase';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { ArrowRight, Share2, Sparkles, Ticket, UserCheck } from 'lucide-react';
import { SafeImage } from '@/components/safe-image';
import { useToast } from '@/hooks/use-toast';

interface LiveKobePoolData {
  poolId: string;
  poolName: string;
  price: number;
  totalPacks: number;
  remainingPacks: number;
  cardImageUrl: string;
  cardName: string;
}

export function OpeningKobeDmBanner() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [liveData, setLiveData] = useState<LiveKobePoolData | null>(null);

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
        const poolsSnap = await getDocs(
          query(collection(firestore, 'cardPools'), where('isActive', '==', true))
        );
        const pools = poolsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
        const targetPool =
          pools.find((p) => String(p.name || '').toLowerCase().includes('kobe open 01')) ||
          pools.find((p) => String(p.name || '').toLowerCase().includes('kobe'));

        if (!targetPool || cancelled) return;

        // 優先從卡池中找出 A 賞 / 最高價的 Kobe 卡片主檔圖片（支援 cardId 與 id 兩種欄位，並排除 picsum 預設佔位圖）
        const rawPoolImg = String(targetPool.imageUrl || '');
        let cardImageUrl = rawPoolImg.includes('picsum.photos') ? '' : rawPoolImg;
        let cardName = '2009 Panini Prestige Kobe Bryant 親筆簽名球衣卡';

        const poolCards: any[] = Array.isArray(targetPool.cards) ? targetPool.cards : [];
        const sortedCandidates = [...poolCards].sort((a, b) => {
          const aIsA = a?.tierCode === 'A' ? 1 : 0;
          const bIsA = b?.tierCode === 'A' ? 1 : 0;
          if (aIsA !== bIsA) return bIsA - aIsA;
          return Number(b?.unitCost || 0) - Number(a?.unitCost || 0);
        });

        for (const entry of sortedCandidates.slice(0, 5)) {
          const cid = String(entry?.cardId || entry?.id || '').trim();
          if (!cid) continue;
          try {
            const cardSnap = await getDoc(doc(firestore, 'allCards', cid));
            if (cardSnap.exists()) {
              const cardData = cardSnap.data() as any;
              if (cardData.imageUrl && !String(cardData.imageUrl).includes('picsum.photos')) {
                cardImageUrl = String(cardData.imageUrl);
                if (cardData.name) cardName = String(cardData.name);
                break;
              }
            }
          } catch {
            // 單張讀取失敗則繼續檢查下一張候選卡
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

  const poolName = liveData?.poolName || 'P+BK-Kobe Open 01';
  const price = liveData?.price || 99;
  const totalPacks = liveData?.totalPacks || 2000;
  const remainingPacks = liveData?.remainingPacks ?? totalPacks;
  const cardImageUrl = liveData?.cardImageUrl || '';
  const cardName = liveData?.cardName || 'Kobe Bryant PSA 認證親筆簽名球衣卡';

  return (
    <div className="relative mx-4 sm:mx-7 mt-5 mb-2 rounded-2xl border border-amber-300/40 bg-gradient-to-br from-[#11192e] via-[#0a0f1c] to-[#070b14] shadow-[0_20px_56px_rgba(0,0,0,0.75)] overflow-hidden">
      {/* 頂部香檳金光線邊條 */}
      <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none" />
      <div className="absolute -top-24 right-1/4 w-72 h-48 bg-amber-400/10 blur-3xl pointer-events-none" />

      <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* 左側：活動主視覺文案與免費抽攻略 */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] text-[11px] font-black tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              GRAND OPENING 開幕慶
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-amber-300/30 text-[#FDE68A] text-[11px] font-bold font-mono tabular-nums">
              {poolName}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-black/40 border border-white/10 text-slate-300 text-[11px] font-bold tabular-nums">
              剩餘 {remainingPacks.toLocaleString()} / {totalPacks.toLocaleString()} 抽
            </span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
              <span className="text-white">1 抽 </span>
              <span className="text-[#FDE68A] tabular-nums">{price} 元</span>
              <span className="text-white">・限量 </span>
              <span className="text-[#FDE68A] tabular-nums">{totalPacks.toLocaleString()} 抽</span>
              <span className="text-white"> 拼 Kobe 親筆簽名</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              開幕限定傳奇卡池火熱開抽！完成以下三大任務，直接領取多張免費抽卡券，<strong className="text-[#FDE68A]">免費抽好幾次 Kobe 親筆簽名</strong>！
            </p>
          </div>

          {/* 三大免費抽條件清單 */}
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-[#FDE68A]">
              <span className="w-[3px] h-4 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
              <Ticket className="w-4 h-4" />
              三大免費領券管道（每張皆可免費抽 Kobe 簽名）
            </div>
            <ul className="space-y-2 text-xs sm:text-sm text-slate-200">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">1</span>
                <span>
                  <strong className="text-white">新手註冊直接送</strong>：註冊後至個人中心填寫一次基本資料即可領取
                  <span className="text-slate-400 text-[11px] ml-1">（每個電話號碼限領乙次）</span>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">2</span>
                <span>
                  <strong className="text-white">加入官方社群也送</strong>：點擊首頁社群入口加入卡友群，免費券立即入帳
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">3</span>
                <span>
                  <strong className="text-white">推薦好友也送</strong>：輸入好友推薦碼註冊或邀請好友加入，免費抽卡券再加碼
                </span>
              </li>
            </ul>
          </div>

          {/* 行動按鈕列 */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              href="/draw"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/20"
            >
              立即前往開抽 Kobe 簽名
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/profile"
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
              A 賞・金包大獎
            </span>
          </div>
          <p className="mt-2 text-[11px] text-slate-400 text-center line-clamp-1 max-w-[340px]">
            {cardName}
          </p>
        </div>
      </div>
    </div>
  );
}
