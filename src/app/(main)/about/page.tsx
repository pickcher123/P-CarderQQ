'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { 
  History, 
  Building2, 
  ShieldCheck, 
  ChevronRight, 
  ChevronLeft,
  Sparkles, 
  Heart, 
  Scale, 
  Truck, 
  Award, 
  MessageCircle, 
  CheckCircle2,
  Zap,
  Copy,
  Check,
  FileText
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { SafeImage } from '@/components/safe-image';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

export default function AboutPage() {
  const { toast } = useToast();
  const originImageUrl = '/images/about-founder-anime.jpg';

  const [activeTab, setActiveTab] = useState(0);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [isCopiedLine, setIsCopiedLine] = useState(false);
  const [isCopiedEmail, setIsCopiedEmail] = useState(false);

  const selectTab = useCallback((nextIdx: number) => {
    setSlideDir(nextIdx >= activeTab ? 1 : -1);
    setActiveTab(nextIdx);
  }, [activeTab]);

  // Swipe / Drag handling
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef<number>(0);
  const isDragging = useRef<boolean>(false);

  const copyToClipboard = (text: string, type: 'line' | 'email') => {
    navigator.clipboard.writeText(text);
    if (type === 'line') {
      setIsCopiedLine(true);
      setTimeout(() => setIsCopiedLine(false), 2000);
      toast({ title: '已複製 LINE ID', description: text });
    } else {
      setIsCopiedEmail(true);
      setTimeout(() => setIsCopiedEmail(false), 2000);
      toast({ title: '已複製客服信箱', description: text });
    }
  };

  const cards = [
    {
      id: 'origin',
      tag: '01 品牌起源',
      title: '把中間抽成還給玩家，打造能長久玩下去的收藏舞台',
      icon: Heart,
      accentColor: 'text-[#FDE68A]',
      badgeBg: 'bg-amber-400/15 border-amber-300/35 text-[#FDE68A]',
    },
    {
      id: 'features',
      tag: '02 核心特色',
      title: '4 大核心優勢 · 打造極致玩卡信任體系',
      icon: ShieldCheck,
      accentColor: 'text-[#FDE68A]',
      badgeBg: 'bg-amber-400/15 border-amber-300/35 text-[#FDE68A]',
    },
    {
      id: 'vision',
      tag: '03 品牌願景',
      title: '抽卡，從來不只是抽卡而已',
      icon: Sparkles,
      accentColor: 'text-[#FDE68A]',
      badgeBg: 'bg-amber-400/15 border-amber-300/35 text-[#FDE68A]',
    },
    {
      id: 'company',
      tag: '04 營運與客服',
      title: '云希國際合法立案 · 官方專屬客服即時服務',
      icon: Building2,
      accentColor: 'text-emerald-400',
      badgeBg: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300',
    },
    {
      id: 'terms',
      tag: '05 權益保障',
      title: '消保透明承諾 · 藏家消費與實體寄送權益',
      icon: Scale,
      accentColor: 'text-[#FDE68A]',
      badgeBg: 'bg-amber-400/15 border-amber-300/35 text-[#FDE68A]',
    },
  ];

  const coreFeatures = [
    {
      icon: ShieldCheck,
      title: "SHA-256 公平驗證 × Base 公鏈存證",
      desc: "每筆開獎皆採 Provably Fair 密碼學先承諾、後公開機制，並定時打包 Merkle Root 寫入 Base 主網公鏈存證，隨時可至 Basescan 獨立查驗。",
      color: "text-[#FDE68A] bg-amber-400/10 border-amber-300/30"
    },
    {
      icon: Award,
      title: "100% 實體現貨在庫",
      desc: "嚴選全球官方授權球員卡與珍稀評級卡，全站卡片皆實體入庫存放於 24H 恆溫防潮環境。",
      color: "text-[#FDE68A] bg-amber-400/10 border-amber-300/30"
    },
    {
      icon: Truck,
      title: "實體寄送與檯面價 90% 即時買回",
      desc: "支援防震宅配到府；不留的卡片全站統一享檯面價 90% 即時買回換鑽石，免等待快速週轉。",
      color: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30"
    },
    {
      icon: Zap,
      title: "Wish Pack 自選許願 × 多元會員生態",
      desc: "主打自選目標卡的許願池（初級小資／中級經典／高級決戰場）、GodPack 一番賞、VIP 每日專屬寶箱、每日 Bingo 搶號與卡展行事曆。",
      color: "text-[#FDE68A] bg-amber-400/10 border-amber-300/30"
    }
  ];

  const totalCards = cards.length;

  const handleNext = useCallback(() => {
    setSlideDir(1);
    setActiveTab((prev) => (prev + 1) % totalCards);
  }, [totalCards]);

  const handlePrev = useCallback(() => {
    setSlideDir(-1);
    setActiveTab((prev) => (prev - 1 + totalCards) % totalCards);
  }, [totalCards]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev]);

  // Touch Swipe handlers
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchDeltaX.current = 0;
    isDragging.current = true;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!touchStartX.current) return;
    touchDeltaX.current = e.touches[0].clientX - touchStartX.current;
  };

  const onTouchEnd = () => {
    if (!isDragging.current) return;
    isDragging.current = false;
    if (touchDeltaX.current < -40) {
      handleNext();
    } else if (touchDeltaX.current > 40) {
      handlePrev();
    }
    touchStartX.current = null;
    touchDeltaX.current = 0;
  };

  return (
    <div className="container max-w-5xl py-6 md:py-10 space-y-6 relative overflow-hidden select-none">
      {/* 背景香檳金微光效果 */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[560px] h-[260px] bg-amber-400/10 blur-[130px] pointer-events-none rounded-full" />

      {/* 頂部 Hero 簡短標題 */}
      <div className="text-center relative z-10 max-w-2xl mx-auto">
        <h1 className="font-headline text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-white">
          關於 <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">P+CARDER</span>
        </h1>
      </div>

      {/* 字卡輪播容器 (Horizontal Slide Cards Container) */}
      <div 
        className="relative z-10 min-h-[380px] sm:min-h-[420px] md:min-h-[450px] flex items-center justify-center"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {/* 左側橫移按鈕 */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-0 sm:-left-2 z-30 p-2 sm:p-2.5 rounded-full bg-[#0a0f1c]/90 hover:bg-[#0a0f1c] border border-white/[0.12] hover:border-amber-300/50 text-[#FDE68A] hover:text-white transition-all shadow-xl hover:scale-105 active:scale-95 cursor-pointer backdrop-blur-md"
          aria-label="上一個字卡"
        >
          <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
        </button>

        {/* 右側橫移按鈕 */}
        <button
          type="button"
          onClick={handleNext}
          className="absolute right-0 sm:-right-2 z-30 p-2 sm:p-2.5 rounded-full bg-[#0a0f1c]/90 hover:bg-[#0a0f1c] border border-white/[0.12] hover:border-amber-300/50 text-[#FDE68A] hover:text-white transition-all shadow-xl hover:scale-105 active:scale-95 cursor-pointer backdrop-blur-md"
          aria-label="下一個字卡"
        >
          <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
        </button>

        {/* 動畫切換內容卡片（純 CSS 動畫，免拉入 framer-motion） */}
        <div className="w-full max-w-4xl px-2 sm:px-6">
          <div
            key={activeTab}
            className={cn(
              "w-full rounded-2xl bg-[#0a0f1c]/95 border border-white/[0.08] border-t-2 border-t-amber-300/65 p-5 sm:p-7 md:p-8 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl relative overflow-hidden animate-in fade-in-0 duration-200",
              slideDir > 0 ? "slide-in-from-right-4" : "slide-in-from-left-4"
            )}
          >
              {/* 頂部柔和香檳金光暈 */}
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-16 bg-amber-400/10 blur-2xl pointer-events-none" />

              {/* 卡片頂部編號欄 */}
              <div className="flex items-center gap-2 pb-4 border-b border-white/[0.08] mb-4 relative z-10">
                <span className={cn("text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border shadow-sm", cards[activeTab].badgeBg)}>
                  {cards[activeTab].tag}
                </span>
                <span className="text-[11px] text-slate-400 font-medium tabular-nums">
                  {activeTab + 1} / {totalCards}
                </span>
              </div>

              {/* 字卡 1：品牌起源 */}
              {activeTab === 0 && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  <div className="md:col-span-7 space-y-3">
                    <h2 className="text-xl sm:text-2xl font-black font-headline text-white leading-snug">
                      把中間抽成還給玩家，打造能長久玩下去的收藏舞台
                    </h2>
                    <div className="space-y-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed font-normal">
                      <p>
                        在創立 P+CARDER 之前，我們已深耕線上與線下球卡一番賞及福袋經營超過兩年。過去長期透過第三方平台營運，眼看著每一筆消費與創新玩法都被層層抽成，這些龐大的隱形成本最終只會壓縮到玩家的體驗與回饋。
                      </p>
                      <p>
                        因此我們決定親自打造專屬網站——把原本被抽走的中間費用，實實在在地回饋給每一位支持我們的藏家。我們希望這裡是能讓大家安心、長長久久玩下去的樂園，既有機會收穫實質回報，更能親手抽中那張夢寐以求的心愛卡片。
                      </p>
                    </div>
                  </div>
                  <div className="md:col-span-5 flex justify-center">
                    <div className="relative aspect-[16/10] sm:aspect-[4/3] w-full rounded-2xl overflow-hidden border border-white/15 shadow-xl bg-slate-900 group">
                      {originImageUrl && (
                        <SafeImage 
                          src={originImageUrl} 
                          alt="P+CARDER Origin" 
                          fill
                          sizes="(max-width: 768px) 100vw, 42vw"
                          className="object-cover transition-transform duration-700 group-hover:scale-105"
                          priority
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-70" />
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 p-2 rounded-xl bg-slate-950/80 backdrop-blur-md border border-white/10 text-[11px] text-slate-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="font-bold text-white truncate">兩年線上線下卡展實戰經驗 · 正版實品嚴選</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 字卡 2：核心特色 */}
              {activeTab === 1 && (
                <div className="space-y-4">
                  <h2 className="text-xl sm:text-2xl font-black font-headline text-white">
                    4 大核心特色 · 全台唯一數位收藏標準
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {coreFeatures.map((feat, idx) => (
                      <div 
                        key={idx}
                        className="p-3.5 rounded-2xl bg-white/[0.03] backdrop-blur-md border border-white/[0.08] space-y-1.5 hover:border-amber-300/40 transition-all duration-300 group"
                      >
                        <div className="flex items-center gap-2">
                          <div className={`p-2 rounded-xl border ${feat.color} shrink-0`}>
                            <feat.icon className="w-4 h-4" />
                          </div>
                          <h3 className="font-bold text-white text-sm">{feat.title}</h3>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed pl-1">{feat.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 字卡 3：品牌願景 */}
              {activeTab === 2 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-xl sm:text-2xl font-black font-headline text-white flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-[#FDE68A] shrink-0" />
                      <span>抽卡，從來不只是抽卡而已</span>
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      P+CARDER 致力於重新定義台灣球卡線上收藏體驗——以公開可驗證的技術建立信任，以創新玩法把選擇權還給玩家，串聯線上開包與全台線下卡展，打造讓每位藏家都能長久安心投入的球卡主場。
                    </p>
                  </div>

                  {/* 三大願景支柱 */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        label: '公開信任',
                        title: '每抽可查驗',
                        desc: 'SHA-256 先承諾後開獎並寫入 Base 公鏈存證，徹底告別黑箱疑慮。',
                      },
                      {
                        label: '價值回歸',
                        title: '把主導權還給玩家',
                        desc: '許願卡包自選目標與勝率、90% 即時買回與紅利保底，每一抽都看得到價值。',
                      },
                      {
                        label: '生態串聯',
                        title: '線上到線下卡展',
                        desc: '整合全台卡展行事曆、實體寄售流通與藏家社群，讓熱愛從螢幕延伸到現場。',
                      },
                    ].map((pillar) => (
                      <div
                        key={pillar.label}
                        className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1"
                      >
                        <span className="inline-block text-[10px] font-black tracking-wider text-[#FDE68A] uppercase">
                          {pillar.label}
                        </span>
                        <h3 className="text-sm font-bold text-white">{pillar.title}</h3>
                        <p className="text-[11.5px] text-slate-400 leading-relaxed">{pillar.desc}</p>
                      </div>
                    ))}
                  </div>

                  {/* 核心承諾宣言 */}
                  <div className="relative pl-4 pr-4 py-3.5 rounded-xl bg-gradient-to-r from-amber-400/[0.1] via-amber-400/[0.03] to-transparent border border-amber-300/30">
                    <span
                      className="absolute left-0 top-3 bottom-3 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700"
                      aria-hidden="true"
                    />
                    <p className="text-[#FDE68A] font-black text-sm sm:text-base tracking-wide">
                      「讓收藏回歸熱愛，讓每一抽都透明、有感、充滿真實價值。」
                    </p>
                    <p className="text-[11.5px] text-slate-400 mt-1 leading-relaxed">
                      無論你是追求頂級評級簽名的資深藏家，還是剛拆開人生第一包球卡的新朋友，這裡永遠為你保留最好的位置。
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 justify-between items-center pt-1">
                    <p className="text-xs text-slate-400">
                      與 P+CARDER 一起，開啟更透明、更有溫度的球卡收藏新時代。
                    </p>
                    <Button variant="outline" size="sm" asChild className="rounded-xl border-amber-300/35 hover:bg-amber-400/15 text-[#FDE68A] text-xs shrink-0">
                      <Link href="/changelog">
                        <History className="mr-1.5 h-3.5 w-3.5" /> 查看系統進化日誌
                      </Link>
                    </Button>
                  </div>
                </div>
              )}

              {/* 字卡 4：營運與客服 */}
              {activeTab === 3 && (
                <div className="space-y-4">
                  <h2 className="text-xl sm:text-2xl font-black font-headline text-white flex items-center gap-2">
                    <Building2 className="text-emerald-400 h-5 w-5" />
                    營運公司與官方客服管道
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* 公司主體 */}
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
                      <div className="flex justify-between items-center text-xs pb-1.5 border-b border-white/[0.07]">
                        <span className="text-slate-400">營運公司</span>
                        <span className="font-bold text-white">云希國際股份有限公司</span>
                      </div>
                      <div className="flex justify-between items-center text-xs pb-1.5 border-b border-white/[0.07]">
                        <span className="text-slate-400">統一編號</span>
                        <span className="font-mono text-[#FDE68A] font-black tabular-nums">90301251</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-400">立案狀態</span>
                        <span className="text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> 經濟部合法立案
                        </span>
                      </div>
                    </div>

                    {/* 客服管道 */}
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
                      <div className="flex justify-between items-center text-xs pb-1.5 border-b border-white/[0.07]">
                        <span className="text-slate-400">官方 LINE@</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-emerald-400">@288qqsyq</span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard('@288qqsyq', 'line')}
                            className="p-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white transition-colors cursor-pointer"
                            title="複製"
                          >
                            {isCopiedLine ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          </button>
                          <a
                            href="https://line.me/R/ti/p/@288qqsyq"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 font-bold transition-colors"
                          >
                            加入
                          </a>
                        </div>
                      </div>
                      <div className="flex justify-between items-center text-xs pb-1.5 border-b border-white/[0.07]">
                        <span className="text-slate-400">客服信箱</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-slate-200 text-[11px] truncate max-w-[140px]">pickcher1234@gmail.com</span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard('pickcher1234@gmail.com', 'email')}
                            className="p-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white transition-colors cursor-pointer"
                            title="複製"
                          >
                            {isCopiedEmail ? <Check className="w-3 h-3 text-[#FDE68A]" /> : <Copy className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-400">客服時間</span>
                        <span className="font-semibold text-[#FDE68A] tabular-nums">每日 11:00 - 18:00 上班回覆</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 bg-white/[0.03] rounded-xl border border-amber-300/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-slate-300">
                    <span>任何疑問或實體卡配送進度？歡迎透過官方 LINE@ 聯繫（每日 11:00 - 18:00 上班回覆）。</span>
                    <Button size="sm" asChild className="rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs h-8 shrink-0">
                      <a href="https://line.me/R/ti/p/@288qqsyq" target="_blank" rel="noopener noreferrer">
                        <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                        聯繫 LINE 客服
                      </a>
                    </Button>
                  </div>
                </div>
              )}

              {/* 字卡 5：權益保障與條款 */}
              {activeTab === 4 && (
                <div className="space-y-4">
                  <h2 className="text-xl sm:text-2xl font-black font-headline text-white flex items-center gap-2">
                    <ShieldCheck className="text-[#FDE68A] h-5 w-5" />
                    藏家權益保障與消費規範
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1 text-xs">
                      <span className="font-bold text-[#FDE68A]">【數位內容退換說明】</span>
                      <p className="text-slate-400 leading-relaxed">
                        依據消保法第19條合理例外情事，本平台提供之數位線上抽卡與遊戲服務一經執行即完成，不適用七日鑑賞期無條件解約。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1 text-xs">
                      <span className="font-bold text-emerald-400">【實體商品瑕疵處理】</span>
                      <p className="text-slate-400 leading-relaxed">
                        兌換寄送之實體卡若有重大瑕疵，請於收到包裹7日內保留完整開箱錄影，並透過官方 LINE@ 聯繫團隊辦理換貨或補償。
                      </p>
                    </div>
                  </div>

                  <div className="pt-1">
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="outline" className="w-full rounded-xl border-amber-300/35 bg-white/[0.03] hover:bg-amber-400/15 hover:border-amber-300/60 text-[#FDE68A] text-xs font-bold flex items-center justify-center group h-10 cursor-pointer">
                          <FileText className="h-4 w-4 mr-2 text-[#FDE68A]" /> 查看完整服務與隱私規範 <ChevronRight className="h-3.5 w-3.5 ml-1 group-hover:translate-x-1 transition-transform" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-3xl max-h-[86dvh] flex flex-col bg-[#0a0f1c] backdrop-blur-2xl border border-amber-300/25 border-t-2 border-t-amber-300/65 rounded-2xl text-slate-200 shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
                        <DialogHeader className="shrink-0">
                          <DialogTitle className="text-xl sm:text-2xl font-black font-headline text-[#FDE68A] flex items-center gap-2.5">
                            <Scale className="h-6 w-6 text-[#FDE68A]" /> P+CARDER 服務條款與使用者規範
                          </DialogTitle>
                          <DialogDescription className="text-slate-400 text-xs">
                            請詳細閱讀以下平台服務規範，以保障您的會員權益。
                          </DialogDescription>
                        </DialogHeader>
                        <div className="flex-1 min-h-0 overflow-y-auto pr-2 mt-2">
                          <div className="space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed pb-4">
                            <section className="space-y-2 bg-white/[0.03] p-4 rounded-xl border border-white/[0.08]">
                              <h4 className="font-bold text-white text-base flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-[#FDE68A]" /> 1. 數位內容與線上抽卡服務
                              </h4>
                              <p className="text-slate-400">
                                本平台提供之線上抽卡、自選許願卡包（Wish Pack）及賞項兌換等服務，屬於「非以有形媒介提供之數位內容」或「一經提供即為完成之線上服務」。依據《消費者保護法》第19條及《通訊交易解除權合理例外情事適用準則》第2條第5款規定，點數一經扣除並完成遊戲，服務即告完成，不適用七日鑑賞期無條件退貨。
                              </p>
                            </section>

                            <section className="space-y-2 bg-white/[0.03] p-4 rounded-xl border border-white/[0.08]">
                              <h4 className="font-bold text-white text-base flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-emerald-400" /> 2. 實體卡片商品與品質定義
                              </h4>
                              <p className="text-slate-400">
                                平台所發放之實體卡片均為官方正版授權商品或珍稀評級卡。卡片市場價格隨時間與行情波動，品質定義如下：
                              </p>
                              <ul className="list-disc list-inside ml-2 space-y-1 text-slate-400">
                                <li><strong className="text-white">重大瑕疵：</strong> 卡面嚴重破裂、大面積缺角、明顯摺痕。</li>
                                <li><strong className="text-white">非瑕疵範圍：</strong> 製程微小刮痕 (Surface Scratches)、印刷輕微偏位 (Centering)、正版評級卡盒微痕。</li>
                              </ul>
                            </section>

                            <section className="space-y-2 bg-white/[0.03] p-4 rounded-xl border border-white/[0.08]">
                              <h4 className="font-bold text-white text-base flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-amber-400" /> 3. 售後服務與開箱憑證
                              </h4>
                              <p className="text-slate-400">
                                若收到之實體商品有重大瑕疵或寄錯狀況，請於收到包裹後「7日內」聯繫官方 LINE@ 客服，並附上完整未剪輯之開箱錄影影片作為憑證。經團隊核實後，將安排換貨或點數補助。
                              </p>
                            </section>

                            <section className="space-y-2 bg-white/[0.03] p-4 rounded-xl border border-white/[0.08]">
                              <h4 className="font-bold text-white text-base flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-cyan-300" /> 4. 鑽石、紅利 P+ 點與帳號安全
                              </h4>
                              <p className="text-slate-400">
                                平台鑽石與紅利 P+ 點僅限於本平台內部抽賞、自選許願與兌換使用，不可私下轉讓或要求兌換等值現金。若發現利用系統漏洞、惡意刷點或不正當軟體操作，本平台有權終止服務並回收相關異常資產。
                              </p>
                            </section>

                            <p className="pt-2 text-[#FDE68A] font-bold italic text-center text-xs">
                              條款版本：2026年12月18日 最新修訂
                            </p>
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
              )}
          </div>
        </div>
      </div>

      {/* 底部圓點指示器 */}
      <div className="flex items-center justify-center gap-1.5 pt-1">
        {cards.map((_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => selectTab(idx)}
            className={cn(
              "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
              idx === activeTab
                ? "w-6 bg-gradient-to-r from-[#FDE68A] to-amber-400"
                : "w-1.5 bg-white/15 hover:bg-white/35"
            )}
            aria-label={`切換至第 ${idx + 1} 個字卡`}
          />
        ))}
      </div>
    </div>
  );
}
