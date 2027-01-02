'use client';

import { Button } from '@/components/ui/button';
import { Trophy, ChevronDown, Settings, ArrowRight, Crown, HelpCircle, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { calculateLuckBagEconomics } from '@/lib/lucky-bags';
import { LuckyBagIcon } from '@/components/icons';
import { useCollection,useFirestore,useMemoFirebase } from '@/firebase';
import { collection,query,getDocs,orderBy,getCountFromServer,where,documentId } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect,useState,useMemo } from 'react';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RevolvingDoorLuckyBagCarousel } from '@/components/revolving-door-lucky-bag-carousel';
import { LuckyBagRedPacketCard } from '@/components/lucky-bag-red-packet-card';
import type { LuckBagDrawResultEntry } from '@/lib/lucky-bags';

type LuckBagStatus = 'draft' | 'published' | '已開獎' | '已流團退款';

export interface CardData {
    id: string;
    name: string;
    imageUrl: string;
    imageHint: string;
    backImageUrl?: string;
    sellPrice?: number;
}

export interface LuckBag {
    id: string;
    name: string;
    totalParticipants: number;
    price: number;
    revealLottery?: boolean;
    imageUrl?: string;
    imageHint?: string;
    status?: LuckBagStatus;
    order?: number;
    currency?: 'diamond' | 'p-point';
    maxSpotsPerUser?: number;
    closerBonusP?: number;
    autoDrawOnFull?: boolean;
    drawSeedHash?: string;
    drawMethod?: 'auto' | 'live-wheel';
    winnerDetails?: Record<string, { spotNumber: number; username: string }>;
    liveDrawResults?: LuckBagDrawResultEntry[];
    liveDrawDraft?: Array<{ prizeKey: string; spotNumber: number }>;
    expiresAt?: any;
    prizes?: {
        first?: string;
        second?: string;
        third?: string;
    };
    otherPrizes?: { cardId: string; prizeId: string; type?: 'card' | 'points'; points?: number }[];
    winners?: {
      [key: string]: number;
    }
}

export interface LuckBagWithCount extends LuckBag {
    participantCount: number;
    prizeCards: {
        first?: CardData;
        second?: CardData;
        third?: CardData;
    };
    otherPrizesList: (CardData & { prizeId: string }) [];
    otherPointsList: { prizeId: string; points: number }[];
}

// 模組級記憶體快取：切換分頁回到福袋頁時 0ms 秒開，且只按需查詢福袋獎項卡片（不下載整個 allCards 集合）
let cachedLuckyBags: LuckBag[] = [];
let cachedParticipantCounts: Record<string, number> = {};
const cachedPrizeCardsMap = new Map<string, CardData>();

export default function LuckyBagsPage() {
    const firestore = useFirestore();
    const router = useRouter();
    const [participantCounts, setParticipantCounts] = useState<Record<string, number>>(() => ({ ...cachedParticipantCounts }));
    const [prizeCardsVersion, setPrizeCardsVersion] = useState(0);
    const [showAllCompleted, setShowAllCompleted] = useState(false);
    const [activeCarouselIndex, setActiveCarouselIndex] = useState(0);
    const [viewMode, setViewMode] = useState<'carousel' | 'list'>('carousel');
    const [isGuideOpen, setIsGuideOpen] = useState(false);

    const { systemConfig } = useSystemConfig();

    const luckBagsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'luckBags'), orderBy('order', 'asc'));
    }, [firestore]);

    const { data: liveLuckyBags, isLoading: isLoadingBags } = useCollection<LuckBag>(luckBagsQuery);

    const allLuckyBags = useMemo(() => {
        if (liveLuckyBags && liveLuckyBags.length > 0) {
            cachedLuckyBags = liveLuckyBags;
            return liveLuckyBags;
        }
        return liveLuckyBags ?? (cachedLuckyBags.length > 0 ? cachedLuckyBags : null);
    }, [liveLuckyBags]);

    // 只按需查詢福袋實際用到的獎項卡片（每批 30 張），取代原本下載整個 allCards 資料庫集合
    useEffect(() => {
        if (!allLuckyBags || !firestore) return;
        const neededIds = new Set<string>();
        for (const bag of allLuckyBags) {
            if (bag.prizes?.first) neededIds.add(bag.prizes.first);
            if (bag.prizes?.second) neededIds.add(bag.prizes.second);
            if (bag.prizes?.third) neededIds.add(bag.prizes.third);
            bag.otherPrizes?.forEach((p) => {
                if (p.type !== 'points' && p.cardId) neededIds.add(p.cardId);
            });
        }

        const missingIds = Array.from(neededIds).filter((id) => !cachedPrizeCardsMap.has(id));
        if (missingIds.length === 0) return;

        let cancelled = false;
        const chunks: string[][] = [];
        for (let i = 0; i < missingIds.length; i += 30) {
            chunks.push(missingIds.slice(i, i + 30));
        }

        Promise.all(
            chunks.map(async (chunk) => {
                const snap = await getDocs(
                    query(collection(firestore, 'allCards'), where(documentId(), 'in', chunk))
                );
                snap.forEach((d) => {
                    cachedPrizeCardsMap.set(d.id, { id: d.id, ...(d.data() as Omit<CardData, 'id'>) });
                });
            })
        ).then(() => {
            if (!cancelled) {
                setPrizeCardsVersion((v) => v + 1);
            }
        }).catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [allLuckyBags, firestore]);

    // 僅針對「進行中（非草稿／非流團／非已開獎）」的福袋並行查詢參與格數，已開獎福袋直接使用 totalParticipants，大幅加快載入速度
    useEffect(() => {
        if (!allLuckyBags || !firestore) return;
        const activeBags = allLuckyBags.filter(
            b => b.status !== '已開獎' && b.status !== '已流團退款' && b.status !== 'draft'
        );
        if (activeBags.length === 0) return;

        let cancelled = false;
        Promise.all(
            activeBags.map(async (bag) => {
                try {
                    const purchasesColRef = collection(firestore, 'luckBags', bag.id, 'luckBagPurchases');
                    const countSnapshot = await getCountFromServer(query(purchasesColRef));
                    return [bag.id, countSnapshot.data().count] as const;
                } catch {
                    return [bag.id, 0] as const;
                }
            })
        ).then((entries) => {
            if (cancelled) return;
            setParticipantCounts((prev) => {
                const next = { ...prev };
                for (const [id, count] of entries) {
                    next[id] = count;
                }
                cachedParticipantCounts = next;
                return next;
            });
        });

        return () => {
            cancelled = true;
        };
    }, [allLuckyBags, firestore]);

    // 即時組合福袋資料，不阻塞等待所有子集合查詢
    const luckyBagsWithData = useMemo<LuckBagWithCount[]>(() => {
        void prizeCardsVersion;
        if (!allLuckyBags) return [];

        return allLuckyBags.map((bag) => {
            const participantCount =
                bag.status === '已開獎'
                    ? (bag.totalParticipants || 0)
                    : Math.max(participantCounts[bag.id] ?? 0, Number((bag as any).participantCount || 0));

            const prizeCards = {
                first: bag.prizes?.first ? cachedPrizeCardsMap.get(bag.prizes.first) : undefined,
                second: bag.prizes?.second ? cachedPrizeCardsMap.get(bag.prizes.second) : undefined,
                third: bag.prizes?.third ? cachedPrizeCardsMap.get(bag.prizes.third) : undefined,
            };

            const otherPrizesList = (bag.otherPrizes || [])
                .filter(p => p.type !== 'points')
                .map(p => {
                    const card = cachedPrizeCardsMap.get(p.cardId);
                    return card ? { ...card, prizeId: p.prizeId } : null;
                })
                .filter((c): c is CardData & { prizeId: string } => !!c);

            const otherPointsList = (bag.otherPrizes || [])
                .filter(p => p.type === 'points')
                .map(p => ({ prizeId: p.prizeId, points: p.points || 0 }));

            return {
                ...bag,
                participantCount,
                prizeCards,
                otherPrizesList,
                otherPointsList,
            };
        });
    }, [allLuckyBags, participantCounts, prizeCardsVersion]);

    // 預載進行中福袋的頭獎卡圖片至瀏覽器快取，旋轉切換不卡頓
    useEffect(() => {
        if (typeof window === 'undefined' || luckyBagsWithData.length === 0) return;
        luckyBagsWithData.forEach((bag) => {
            if (bag.status !== '已開獎' && bag.prizeCards?.first?.imageUrl) {
                const img = new window.Image();
                img.decoding = 'async';
                img.src = bag.prizeCards.first.imageUrl;
            }
        });
    }, [luckyBagsWithData]);

    const { inProgressBags, completedBags } = useMemo(() => {
        const inProgress = luckyBagsWithData.filter(
            bag => bag.status !== '已開獎' && bag.status !== '已流團退款' && bag.status !== 'draft'
        );
        const completed = luckyBagsWithData.filter(bag => bag.status === '已開獎');
        return { inProgressBags: inProgress, completedBags: completed };
    }, [luckyBagsWithData]);

    const finalIsLoading = isLoadingBags && luckyBagsWithData.length === 0;

    if (!finalIsLoading && systemConfig?.featureFlags?.isLuckyBagEnabled === false) {
      return (
        <div className="container py-32 flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6 animate-fade-in-up">
          <div className="p-8 rounded-full bg-[#0a0f1c]/90 border border-amber-300/30 shadow-[0_0_40px_rgba(251,191,36,0.12)]">
            <Settings className="w-16 h-16 text-[#FDE68A]" />
          </div>
          <div className="space-y-2">
            <h2 className="text-3xl font-black font-headline tracking-widest text-white">維護中</h2>
            <p className="text-slate-400 text-sm max-w-md mx-auto leading-relaxed">
              幸運福袋目前暫停開放，我們正在進行優化與補貨作業，請稍後再試。
            </p>
          </div>
          <Button asChild variant="outline" className="h-11 px-8 rounded-xl border-amber-300/40 text-[#FDE68A] hover:bg-amber-400/15 font-bold">
            <Link href="/">返回大廳</Link>
          </Button>
        </div>
      );
    }

    // 當前旋轉門聚焦的福袋 + 期望值試算
    const currentActiveBag = inProgressBags[activeCarouselIndex] || inProgressBags[0];
    const activeBagEconomics = useMemo(() => {
        if (!currentActiveBag) return null;
        const vals: number[] = [];
        if (currentActiveBag.prizeCards?.first?.sellPrice) vals.push(Number(currentActiveBag.prizeCards.first.sellPrice));
        if (currentActiveBag.prizeCards?.second?.sellPrice) vals.push(Number(currentActiveBag.prizeCards.second.sellPrice));
        if (currentActiveBag.prizeCards?.third?.sellPrice) vals.push(Number(currentActiveBag.prizeCards.third.sellPrice));
        currentActiveBag.otherPrizesList?.forEach((c) => vals.push(Number(c.sellPrice || 0)));
        currentActiveBag.otherPointsList?.forEach((p) => vals.push(Number(p.points || 0)));
        return calculateLuckBagEconomics(currentActiveBag.totalParticipants, currentActiveBag.price, vals);
    }, [currentActiveBag]);

    return (
      <div className="min-h-screen relative overflow-hidden pb-24 text-white">
          {/* 暗黑曜石 × 香檳金環境光 */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[420px] bg-gradient-to-b from-amber-400/10 via-amber-600/5 to-transparent blur-[140px] pointer-events-none -z-10" />

          <div className="container px-3 sm:px-6 pt-3 sm:pt-5 pb-12 sm:pb-20 max-w-6xl mx-auto space-y-3 sm:space-y-4">
              {/* 頂部對齊 GodPack 一番賞池：置中標題＋切換列 × 右上角玩法說明 */}
              <div className="relative flex flex-col items-center justify-center gap-2.5 pt-1">
                  {/* 右上角玩法說明 */}
                  <button
                      type="button"
                      onClick={() => setIsGuideOpen(true)}
                      aria-label="玩法說明"
                      className="sm:absolute sm:right-0 sm:top-1 inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#0a0f1c]/90 hover:border-amber-300/45 hover:text-[#FDE68A] px-3 sm:px-3.5 py-1.5 text-xs font-bold text-slate-300 transition cursor-pointer self-end sm:self-auto"
                  >
                      <HelpCircle className="w-3.5 h-3.5 text-[#FDE68A]" />
                      <span className="hidden sm:inline">玩法說明</span>
                  </button>

                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                      滿團 <span className="text-[#FDE68A]">福袋</span>
                  </h1>

                  {/* 展示模式切換（有進行中福袋才顯示，精簡置中） */}
                  {inProgressBags.length > 0 && (
                      <div className="inline-flex items-center rounded-full border border-white/[0.1] bg-[#0a0f1c]/90 p-1 text-xs shadow-inner">
                          <button
                              type="button"
                              onClick={() => setViewMode('carousel')}
                              className={`px-4 py-1 rounded-full font-bold transition cursor-pointer ${
                                  viewMode === 'carousel'
                                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                                      : 'text-slate-400 hover:text-white'
                              }`}
                          >
                              展示台
                          </button>
                          <button
                              type="button"
                              onClick={() => setViewMode('list')}
                              className={`px-4 py-1 rounded-full font-bold transition cursor-pointer ${
                                  viewMode === 'list'
                                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                                      : 'text-slate-400 hover:text-white'
                              }`}
                          >
                              列表總覽
                          </button>
                      </div>
                  )}
              </div>

              {/* === 內容區塊 === */}
              <div className="space-y-8 sm:space-y-10">
                  {/* 正在募集中的福袋 (3D 旋轉門舞台) */}
                  <section className="space-y-2 sm:space-y-3">
                      {/* 聚焦卡池純淨置中標題（雙金線夾飾） */}
                      {viewMode === 'carousel' && currentActiveBag && (
                          <div className="flex items-center justify-center gap-3 w-full max-w-xl mx-auto pt-1">
                              <span className="hidden sm:block flex-1 h-px bg-gradient-to-r from-transparent to-amber-300/50" />
                              <h2 className="text-lg sm:text-2xl font-black tracking-wide text-[#FDE68A] truncate max-w-[80vw]">
                                  {currentActiveBag.name}
                              </h2>
                              <span className="hidden sm:block flex-1 h-px bg-gradient-to-l from-transparent to-amber-300/50" />
                          </div>
                      )}

                      {/* 內容展台 */}
                      {finalIsLoading ? (
                          <div className="h-[380px] sm:h-[460px] w-full flex items-center justify-center">
                              <Skeleton className="w-[220px] h-[340px] sm:w-[250px] sm:h-[400px] rounded-[2rem] bg-[#0a0f1c] border border-white/[0.08]" />
                          </div>
                      ) : inProgressBags.length > 0 ? (
                          <>
                              {viewMode === 'carousel' ? (
                                  <div className="space-y-4">
                                      {/* 3D 旋轉門本體 */}
                                      <RevolvingDoorLuckyBagCarousel
                                          bags={inProgressBags}
                                          onActiveIndexChange={setActiveCarouselIndex}
                                          onSelectBag={(bag) => router.push(`/lucky-bags/${bag.id}`)}
                                      />

                                      {/* 當前選中福袋的獎項速覽＋快速進入列 */}
                                      {currentActiveBag && (
                                          <div className="max-w-3xl mx-auto rounded-2xl bg-[#0a0f1c]/95 border border-white/[0.1] border-t-amber-300/65 p-3.5 sm:p-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
                                              <div className="flex items-center gap-3 w-full sm:w-auto min-w-0">
                                                  <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center shrink-0">
                                                      <Crown className="w-5 h-5 text-[#FDE68A]" />
                                                  </div>
                                                  <div className="min-w-0 flex-1">
                                                      <div className="flex flex-wrap items-center gap-2 text-xs font-numbers tabular-nums">
                                                          <span className="font-black text-white">
                                                              剩 {Math.max(0, currentActiveBag.totalParticipants - currentActiveBag.participantCount)} / {currentActiveBag.totalParticipants} 格滿團
                                                          </span>
                                                          {activeBagEconomics && activeBagEconomics.totalPrizeValue > 0 && (
                                                              <span className="rounded-full bg-emerald-500/10 border border-emerald-400/30 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300">
                                                                  EV {activeBagEconomics.evPerSlot} 鑽（{activeBagEconomics.rtpPct}%）
                                                              </span>
                                                          )}
                                                          {Number(currentActiveBag.closerBonusP || 0) > 0 && (
                                                              <span className="rounded-full bg-amber-400/10 border border-amber-300/30 px-2 py-0.5 text-[10.5px] font-bold text-[#FDE68A]">
                                                                  關門 +{currentActiveBag.closerBonusP} P+
                                                              </span>
                                                          )}
                                                      </div>
                                                      <p className="text-[11px] text-slate-400 truncate mt-1">
                                                          頭獎：{currentActiveBag.prizeCards?.first?.name || '頂級精選卡'}
                                                          {currentActiveBag.prizeCards?.second ? ` · 二獎：${currentActiveBag.prizeCards.second.name}` : ''}
                                                          {(currentActiveBag.otherPointsList?.length || 0) > 0 ? ` · 保底 ${currentActiveBag.otherPointsList[0].points} 鑽` : ''}
                                                      </p>
                                                  </div>
                                              </div>

                                              <Link
                                                  href={`/lucky-bags/${currentActiveBag.id}`}
                                                  className="w-full sm:w-auto shrink-0 flex items-center justify-center gap-2 font-black text-xs sm:text-sm text-[#120d02] bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-6 py-2.5 rounded-xl shadow-[0_4px_20px_rgba(251,191,36,0.28)] hover:brightness-105 active:scale-95 transition-all"
                                              >
                                                  <span>查看全卡表 · 立即選位</span>
                                                  <ArrowRight className="w-4 h-4" />
                                              </Link>
                                          </div>
                                      )}
                                  </div>
                              ) : (
                                  /* 清單模式：橫式列表 */
                                  <div className="grid grid-cols-1 gap-4 sm:gap-6">
                                      {inProgressBags.map((bag, index) => (
                                          <LuckyBagRedPacketCard
                                              key={bag.id}
                                              bag={bag}
                                              priority={index < 3}
                                              variant="standard"
                                          />
                                      ))}
                                  </div>
                              )}

                          </>
                      ) : (
                          <div className="py-16 text-center rounded-2xl bg-[#0a0f1c] border border-dashed border-white/[0.1] p-8">
                              <LuckyBagIcon className="h-12 w-12 mx-auto mb-3 text-[#FDE68A]/50" />
                              <h3 className="text-base font-bold text-white mb-1">目前尚無進行中的滿團福袋</h3>
                              <p className="text-xs text-slate-400">新福袋即將上線，敬請期待官方消息公告</p>
                          </div>
                      )}
                  </section>

                  {/* 歷史精彩回顧（已開獎） */}
                  {completedBags.length > 0 && (
                      <section className="space-y-4 sm:space-y-6 pt-6 border-t border-white/[0.08]">
                          <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 sm:gap-2.5">
                                  <div className="p-1.5 sm:p-2 rounded-xl bg-white/[0.04] border border-white/[0.1] text-[#FDE68A]">
                                      <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-[#FDE68A]" />
                                  </div>
                                  <h2 className="text-base sm:text-xl font-black tracking-wide text-white">
                                      歷史已開獎回顧
                                  </h2>
                              </div>
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:gap-6">
                              {completedBags.slice(0, showAllCompleted ? undefined : 3).map((bag) => (
                                  <LuckyBagRedPacketCard
                                      key={bag.id}
                                      bag={bag}
                                      variant="standard"
                                  />
                              ))}
                          </div>
                          
                          {!showAllCompleted && completedBags.length > 3 && (
                              <div className="mt-8 flex justify-center">
                                  <Button 
                                      variant="outline" 
                                      onClick={() => setShowAllCompleted(true)}
                                      className="rounded-xl px-8 h-11 border-white/[0.12] bg-white/[0.03] hover:bg-white/[0.06] hover:border-amber-300/40 text-slate-200 font-bold text-xs"
                                  >
                                      <ChevronDown className="mr-2 h-4 w-4 text-[#FDE68A]" /> 查看更多已開獎福袋 ({completedBags.length - 3})
                                  </Button>
                              </div>
                          )}
                      </section>
                  )}
              </div>
          </div>

          {/* 滿團福袋玩法說明彈窗 */}
          <Dialog open={isGuideOpen} onOpenChange={setIsGuideOpen}>
              <DialogContent className="sm:max-w-lg bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 text-slate-100 rounded-2xl p-6 shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
                  <DialogHeader>
                      <DialogTitle className="flex items-center gap-2 text-lg font-black text-white">
                          <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
                          <span>滿團福袋玩法說明</span>
                      </DialogTitle>
                      <DialogDescription className="text-xs text-slate-400">
                          透明小團、全卡表公開、湊滿即開獎。
                      </DialogDescription>
                  </DialogHeader>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-2">
                      {[
                          { step: '1', title: '挑選心儀號碼格位', desc: '池內所有大獎與保底清單完全公開，自由挑號或電腦隨機選位。' },
                          { step: '2', title: '湊滿 100% 立即開獎', desc: '最後一格認購完成瞬間，系統以 SHA-256 密碼學洗牌派獎並自動入庫。' },
                          { step: '3', title: '未滿團自動全額退鑽', desc: '若超過募集期限仍未滿團，系統自動將已扣鑽石全額退還帳戶。' },
                      ].map((g) => (
                          <div key={g.step} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-1.5">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#FDE68A] text-xs font-black text-[#120d02]">
                                  {g.step}
                              </span>
                              <p className="text-xs font-black text-white">{g.title}</p>
                              <p className="text-[11px] text-slate-400 leading-relaxed">{g.desc}</p>
                          </div>
                      ))}
                  </div>
                  <div className="flex items-center justify-between pt-2 text-[11px] text-emerald-400">
                      <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" />
                          <span>每團皆具可驗證 SHA-256 開獎雜湊紀錄</span>
                      </span>
                      <Button
                          type="button"
                          onClick={() => setIsGuideOpen(false)}
                          className="h-9 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs"
                      >
                          我知道了
                      </Button>
                  </div>
              </DialogContent>
          </Dialog>
      </div>
    );
}
