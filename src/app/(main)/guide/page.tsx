'use client';
import Image from "next/image";

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { 
  Sparkles, 
  HelpCircle, 
  ShieldCheck, 
  Package, 
  Layers, 
  Truck, 
  RefreshCw, 
  Coins, 
  CheckCircle2, 
  ArrowRight,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gift,
  AlertTriangle,
  Lock,
  Wallet,
  Clock,
  Award,
  Zap,
  Check,
  ExternalLink,
  MessageCircle,
  FileText
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { PPlusIcon, DiamondIcon } from '@/components/icons';
import { GUIDE_STEPS, CORE_PILLARS, FAQ_LIST } from '@/data/guide-data';

const FAQ_TAG_THEMES: Record<string, { badge: string; border: string; glow: string; text: string }> = {
  '玩法介紹': { badge: 'bg-amber-400/15 text-[#FDE68A] border-amber-300/35', border: 'border-amber-300/40', glow: 'from-amber-300/30', text: 'text-[#FDE68A]' },
  '點數體系': { badge: 'bg-amber-400/15 text-amber-200 border-amber-300/30', border: 'border-amber-300/35', glow: 'from-amber-300/25', text: 'text-amber-200' },
  '卡片處理': { badge: 'bg-white/[0.06] text-amber-200 border-white/[0.12]', border: 'border-white/[0.12]', glow: 'from-amber-300/20', text: 'text-amber-200' },
  '出貨與運費': { badge: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30', border: 'border-emerald-400/30', glow: 'from-emerald-400/20', text: 'text-emerald-300' },
  '資金保障': { badge: 'bg-white/[0.06] text-slate-200 border-white/[0.12]', border: 'border-white/[0.12]', glow: 'from-amber-300/20', text: 'text-slate-200' },
  '斷線保護': { badge: 'bg-white/[0.06] text-slate-200 border-white/[0.12]', border: 'border-white/[0.12]', glow: 'from-amber-300/20', text: 'text-slate-200' },
  '新客須知': { badge: 'bg-amber-400/15 text-[#FDE68A] border-amber-300/30', border: 'border-amber-300/35', glow: 'from-amber-300/25', text: 'text-[#FDE68A]' },
  '公平保證': { badge: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30', border: 'border-emerald-400/35', glow: 'from-emerald-400/25', text: 'text-emerald-300' },
};

export default function BeginnerGuidePage() {
  const [faqSearch, setFaqSearch] = useState('');
  const [activeFaqCategory, setActiveFaqCategory] = useState<string>('all');
  const [openFaqKey, setOpenFaqKey] = useState<string | null>(FAQ_LIST?.[0]?.q || null);

  const filteredFaqs = (FAQ_LIST || []).filter(item => {
    const matchesSearch = !faqSearch.trim() || 
      item.q.toLowerCase().includes(faqSearch.toLowerCase()) || 
      item.a.toLowerCase().includes(faqSearch.toLowerCase()) ||
      item.tag.toLowerCase().includes(faqSearch.toLowerCase());
    
    const matchesCategory = activeFaqCategory === 'all' || item.tag === activeFaqCategory;
    return matchesSearch && matchesCategory;
  });

  const categories = ['all', '玩法介紹', '點數體系', '卡片處理', '出貨與運費', '資金保障', '斷線保護', '新客須知', '公平保證'];

  const handleCategorySelect = (cat: string) => {
    setActiveFaqCategory(cat);
    const nextList = (FAQ_LIST || []).filter(item => {
      const matchesSearch = !faqSearch.trim() || 
        item.q.toLowerCase().includes(faqSearch.toLowerCase()) || 
        item.a.toLowerCase().includes(faqSearch.toLowerCase()) ||
        item.tag.toLowerCase().includes(faqSearch.toLowerCase());
      const matchesCategory = cat === 'all' || item.tag === cat;
      return matchesSearch && matchesCategory;
    });
    setOpenFaqKey(nextList[0]?.q || null);
  };

  return (
    <div className="min-h-screen text-slate-100 pb-28 pt-4 sm:pt-8 relative overflow-hidden">
      {/* 頂部香檳金微光 */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-5xl h-[360px] bg-amber-400/10 blur-[140px] pointer-events-none" />

      <div className="container max-w-6xl mx-auto px-4 sm:px-6 relative z-10 space-y-10 sm:space-y-16">
        
        {/* ================= HERO BANNER ================= */}
        <div className="text-center space-y-4 pt-4 sm:pt-8 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-300/30 text-[11px] font-bold text-[#FDE68A]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>P+CARDER 玩法與公平百科</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black font-headline tracking-tight text-white">
            新手玩法指南與常見問題
          </h1>

          <p className="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
            一篇掌握五色一番賞、拼卡對戰、即時剩餘包數機率、買回轉點規則與公開公平驗證機制。
          </p>

          {/* 快速捷徑列 */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <a 
              href="#flow-example" 
              className="px-3.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] hover:border-amber-300/45 text-xs font-bold text-slate-300 hover:text-[#FDE68A] transition-all"
            >
              6 步完整流程
            </a>
            <a 
              href="#core-questions" 
              className="px-3.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] hover:border-amber-300/45 text-xs font-bold text-slate-300 hover:text-[#FDE68A] transition-all"
            >
              實體卡與收藏庫
            </a>
            <a 
              href="#fairness-section" 
              className="px-3.5 py-1.5 rounded-full bg-emerald-400/10 border border-emerald-400/30 hover:border-emerald-400/60 text-xs font-bold text-emerald-300 hover:text-emerald-200 transition-all"
            >
              公開公平驗證
            </a>
            <a 
              href="#faq-section" 
              className="px-3.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] hover:border-amber-300/45 text-xs font-bold text-slate-300 hover:text-[#FDE68A] transition-all"
            >
              常見問題字卡
            </a>
          </div>
        </div>

        {/* ================= 視覺化新手四步圖解指南 ================= */}
        <section className="rounded-2xl overflow-hidden border border-white/[0.08] border-t-2 border-t-amber-300/65 bg-[#0a0f1c] shadow-[0_24px_64px_rgba(0,0,0,0.85)] relative">
          {/* 頂部克制暖金微光 */}
          <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-[32rem] h-28 bg-amber-400/10 blur-3xl pointer-events-none" />

          <div className="p-4 sm:p-6 lg:p-7 relative z-10">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
              {[
                {
                  num: '01',
                  title: '挑選開盒',
                  desc: '挑選五色一番賞或主題卡池，即時線上撕包開獎',
                  image: '/images/guide/step-1-open.jpg',
                },
                {
                  num: '02',
                  title: '數位存庫',
                  desc: '抽中卡牌自動入庫，隨時盤點珍稀藏品與市值',
                  image: '/images/guide/step-2-vault.jpg',
                },
                {
                  num: '03',
                  title: '現貨保護',
                  desc: '實體現貨 24H 恆溫防潮金庫保存，附防刮保護殼',
                  image: '/images/guide/step-3-protect.jpg',
                },
                {
                  num: '04',
                  title: '安心寄送／轉點',
                  desc: '支援 7-11／郵寄出貨，或一鍵轉換鑽石繼續抽',
                  image: '/images/guide/step-4-deliver.jpg',
                },
              ].map((item, idx) => (
                <div
                  key={item.num}
                  className="group relative rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] hover:border-amber-300/45 transition-all duration-300 overflow-hidden flex flex-col"
                >
                  {/* 步驟編號角標 */}
                  <div className="flex items-center justify-between gap-1.5 px-3 pt-3 pb-2 border-b border-white/[0.06] bg-black/30">
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-mono tabular-nums text-[10px] sm:text-[11px] font-black tracking-wider whitespace-nowrap shrink-0">
                      STEP {item.num}
                    </span>
                    <span className="text-[11px] sm:text-sm font-bold text-white tracking-tight truncate">
                      {item.title}
                    </span>
                  </div>

                  {/* 3D 質感主視覺 */}
                  <div className="relative aspect-square w-full bg-[#070b14] overflow-hidden">
                    <Image
                      src={item.image}
                      alt={`${item.num} ${item.title}`}
                      fill
                      sizes="(max-width: 1024px) 50vw, 25vw"
                      className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                      priority={idx < 2}
                    />
                    <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0a0f1c] to-transparent pointer-events-none" />
                  </div>

                  {/* 精簡說明 */}
                  <div className="px-3.5 py-3 flex-1 flex items-center">
                    <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 bg-black/40 border-t border-white/[0.08] flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs sm:text-sm font-bold text-[#FDE68A]">
              核心流程：1. 挑選五色一番賞 / 卡池 · 2. 存入數位收藏庫 · 3. 24H 恆溫防潮保護 · 4. 7-11 / 宅配出貨或一鍵轉點
            </span>
            <span className="text-xs text-slate-400 hidden sm:inline">實體現貨在庫 · 恆溫防潮保存</span>
          </div>
        </section>

        {/* ================= SECTION 1: 完整流程範例 ================= */}
        <section id="flow-example" className="scroll-mt-20 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-xl sm:text-3xl font-bold font-headline text-white tracking-tight">
                實際開箱完整流程
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                註冊 · 了解點數 · 挑選卡池 · 開獎 · 收藏庫 · 寄送或轉點
              </p>
            </div>
          </div>

          {/* 6 大步驟卡片 */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {(GUIDE_STEPS || []).map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.step}
                  className="relative rounded-2xl p-5 bg-[#0a0f1c] border border-white/[0.08] hover:border-amber-300/45 shadow-[0_16px_40px_rgba(0,0,0,0.6)] transition-all group flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold font-code px-2.5 py-0.5 rounded-full bg-amber-400/10 text-[#FDE68A] border border-amber-300/35 tabular-nums">
                        {step.step}
                      </span>
                      <span className="text-xs font-medium text-slate-400">{step.tag}</span>
                    </div>

                    <div className="flex items-center gap-3 mb-3">
                      <div className={cn("w-10 h-10 rounded-xl bg-gradient-to-br flex items-center justify-center text-[#120d02] shadow-md shrink-0", step.color)}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="text-base sm:text-lg font-bold font-headline text-white group-hover:text-[#FDE68A] transition-colors">
                        {step.title}
                      </h3>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 流程總結提示框 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0a0f1c] border border-amber-300/35 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FDE68A] to-amber-400 text-[#120d02] flex items-center justify-center shrink-0 font-black shadow-md">
                ✦
              </div>
              <div className="text-xs sm:text-sm">
                <span className="text-[#FDE68A] font-black block">卡友至上原則：不喜歡的卡片絕對不浪費！</span>
                <span className="text-slate-300">球員普／特卡固定 40 鑽買回，其他卡片享「8 折回收＋會員階級回饋 % 數 P 點」即時入帳！</span>
              </div>
            </div>

            <Button asChild className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shadow-md shrink-0">
              <Link href="/draw">
                <span>前往卡池親自體驗</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
              </Link>
            </Button>
          </div>
        </section>

        {/* ================= SECTION 2: 三大核心重點直接解答 ================= */}
        <section id="core-questions" className="scroll-mt-20 space-y-6">
          <div className="border-b border-white/10 pb-4">
            <h2 className="text-xl sm:text-3xl font-bold font-headline text-white tracking-tight">
              三大核心機制說明
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              實體卡片歸屬、數位收藏庫保存與點數雙軌運用
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {CORE_PILLARS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={idx}
                  className={cn(
                    "p-6 rounded-3xl bg-gradient-to-b border flex flex-col justify-between space-y-4 shadow-xl relative overflow-hidden",
                    item.bg,
                    item.border
                  )}
                >
                  {/* 背景微光 */}
                  <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full blur-2xl pointer-events-none" />

                  <div className="relative z-10 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className={cn("p-2.5 rounded-xl bg-white/10 border border-white/10 shrink-0", item.accent)}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/10 border border-white/10 inline-block mb-1", item.accent)}>
                          {item.badge}
                        </span>
                        <h3 className="text-lg font-bold font-headline text-white">{item.title}</h3>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed pt-1">
                      {item.content}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================= SECTION 2.5: 公開驗證演算法專區 ================= */}
        <section id="fairness-section" className="scroll-mt-20 space-y-6">
          <div className="border-b border-white/10 pb-4">
            <h2 className="text-xl sm:text-3xl font-bold font-headline text-white tracking-tight">
              公開公平驗證機制（Provably Fair）
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              採用標準 SHA-256 與 HMAC 密碼學驗證，開獎後任何人皆可獨立驗算結果
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-emerald-950/40 via-slate-900/90 to-slate-950 border border-emerald-500/30 relative overflow-hidden space-y-6">
            <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 relative z-10">
              <div className="p-4 rounded-2xl bg-black/40 border border-white/5 space-y-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                  1
                </div>
                <div className="font-bold text-white text-sm">抽前預先封存 (Commitment)</div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  每局開始前，系統先產生隨機種子並用 SHA-256 雜湊鎖定公開。開獎後種子必須與雜湊 100% 一致，絕不可能事後偷換。
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-black/40 border border-white/5 space-y-2">
                <div className="w-7 h-7 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold text-xs">
                  2
                </div>
                <div className="font-bold text-white text-sm">玩家種子共同決定 (Entropy)</div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  運算公式混入您自訂的 Client Seed。在伺服器不知道您種子的情況下，平台在數學上完全無法預測或操控勝負！
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-black/40 border border-white/5 space-y-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs">
                  3
                </div>
                <div className="font-bold text-white text-sm">公開公式隨時核驗 (Verification)</div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  抽完後原始種子完全解密。您可以隨時在我們的「線上驗證器」或貼到 Python/Node.js 終端機重現開獎判定。
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 relative z-10">
              <div className="text-xs text-slate-300">
                想深入了解數學公式、體驗在線計算機，或複製開源離線驗證代碼？
              </div>
              <Button
                asChild
                className="w-full sm:w-auto bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs px-5 py-2.5 shadow-lg shadow-emerald-950/50 gap-2 shrink-0"
              >
                <Link href="/fairness">
                  <ShieldCheck className="w-4 h-4" />
                  <span>進入公開公平驗證中心 (Live Verifier)</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* ================= SECTION 3: 一體化常見問題中心 ================= */}
        <section id="faq-section" className="scroll-mt-20">
          <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden">
            {/* 頂部與底部香檳金光線邊條 + 內嵌金框角標 */}
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
            <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
            <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
            <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

            {/* 1. 標題艙 */}
            <div className="relative p-5 sm:p-7 border-b border-amber-300/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden">
              <div className="absolute -top-16 -left-10 w-72 h-36 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.12)_0%,transparent_70%)] pointer-events-none" />
              <div className="relative z-10 flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/40 shadow-[inset_0_1px_0_rgba(253,230,138,0.3)] flex items-center justify-center shrink-0">
                  <HelpCircle className="w-5 h-5 text-[#FDE68A]" />
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono font-bold tracking-[0.22em] text-amber-200/70 uppercase block">
                    FAQ & SUPPORT CENTER
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black font-headline tracking-wide flex items-center gap-1.5">
                    <span className="text-white">常見</span>
                    <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">問題解答</span>
                  </h2>
                </div>
              </div>

              <div className="relative z-10 flex items-center gap-2 self-start sm:self-auto">
                <span className="text-xs font-mono font-bold text-[#FDE68A] px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/35 tabular-nums">
                  共 {filteredFaqs.length} 則解答
                </span>
              </div>
            </div>

            {/* 2. 內嵌搜尋與分類控制列 */}
            <div className="relative z-10 bg-black/35 border-b border-white/[0.07] px-4 sm:px-7 py-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative w-full sm:w-72 shrink-0">
                  <Search className="w-3.5 h-3.5 text-amber-200/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={faqSearch}
                    onChange={(e) => setFaqSearch(e.target.value)}
                    placeholder="搜尋點數、運費、寄送、買回..."
                    className="w-full h-9 pl-9 pr-4 text-xs rounded-xl bg-white/[0.03] border border-white/[0.09] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-300/50 transition-colors"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto w-full pb-0.5 sm:pb-0 scrollbar-none">
                  {categories.map((cat) => {
                    const isActive = activeFaqCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleCategorySelect(cat)}
                        className={cn(
                          "px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer border shrink-0",
                          isActive
                            ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-amber-200 shadow-sm"
                            : "bg-white/[0.03] text-slate-400 hover:text-white border-white/[0.08] hover:border-amber-300/35"
                        )}
                      >
                        {cat === 'all' ? '全部問題' : cat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 3. 一體化摺疊問答清單 */}
            <div className="relative z-10 bg-[radial-gradient(ellipse_75%_35%_at_50%_0%,rgba(253,230,138,0.03),transparent_70%)]">
              {filteredFaqs.length === 0 ? (
                <div className="p-12 text-center space-y-2.5">
                  <HelpCircle className="w-9 h-9 text-amber-300/40 mx-auto" />
                  <p className="text-sm font-bold text-slate-300">找不到相關問題</p>
                  <p className="text-xs text-slate-500">請嘗試搜尋其他關鍵字或點選上方分類切換。</p>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.07]">
                  {filteredFaqs.map((faq, idx) => {
                    const isOpen = openFaqKey === faq.q;
                    const theme = FAQ_TAG_THEMES[faq.tag] || {
                      badge: 'bg-white/[0.06] text-slate-300 border-white/[0.1]',
                      border: 'border-white/[0.1]',
                      glow: 'from-amber-300/20',
                      text: 'text-slate-300'
                    };

                    return (
                      <div
                        key={faq.q}
                        className={cn(
                          "transition-colors",
                          isOpen ? "bg-amber-400/[0.04]" : "hover:bg-white/[0.02]"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqKey(isOpen ? null : faq.q)}
                          className="w-full px-4 sm:px-7 py-4 sm:py-4.5 flex items-center justify-between gap-3 text-left cursor-pointer group"
                          aria-expanded={isOpen}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className={cn(
                              "w-7 h-7 rounded-lg font-mono text-[11px] font-black flex items-center justify-center shrink-0 border transition-colors tabular-nums",
                              isOpen
                                ? "bg-amber-400/20 text-[#FDE68A] border-amber-300/45"
                                : "bg-white/[0.04] text-slate-400 border-white/[0.08] group-hover:text-white"
                            )}>
                              Q{idx + 1}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0", theme.badge)}>
                                  {faq.tag}
                                </span>
                                <h3 className={cn(
                                  "text-sm sm:text-base font-bold leading-snug transition-colors",
                                  isOpen ? "text-[#FDE68A]" : "text-white group-hover:text-amber-200"
                                )}>
                                  {faq.q}
                                </h3>
                              </div>
                            </div>
                          </div>

                          <ChevronDown
                            className={cn(
                              "w-4 h-4 shrink-0 transition-transform duration-200",
                              isOpen ? "rotate-180 text-[#FDE68A]" : "text-slate-500 group-hover:text-slate-300"
                            )}
                          />
                        </button>

                        {isOpen && (
                          <div className="px-4 sm:px-7 pb-5 pl-14 sm:pl-[68px] animate-in fade-in duration-200">
                            <div className="p-3.5 sm:p-4 rounded-xl bg-black/40 border border-amber-300/15 text-xs sm:text-sm text-slate-300 leading-relaxed">
                              <p className="whitespace-pre-line">{faq.a}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ================= BOTTOM CTA BANNER ================= */}
        <section className="p-6 sm:p-10 rounded-2xl bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] border border-amber-300/25 text-center space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)] relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/85 to-transparent pointer-events-none" />
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-80 h-24 bg-amber-400/10 blur-2xl pointer-events-none" />
          
          <div className="max-w-2xl mx-auto space-y-2 relative z-10">
            <h3 className="text-xl sm:text-3xl font-black font-headline text-white">
              準備好開啟您的第一包正版球員卡了嗎？
            </h3>
            <p className="text-xs sm:text-sm text-slate-400">
              全站卡池均具備開獎防衝撞保護，支援五色一番賞即時剩餘包數與機率公開，立即展開收藏之旅！
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2 relative z-10">
            <Button asChild size="lg" className="h-12 px-7 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black shadow-lg hover:brightness-105 active:scale-95 transition-all">
              <Link href="/draw">
                <Sparkles className="w-4 h-4 mr-2 fill-[#120d02]" />
                立即前往卡池大廳
              </Link>
            </Button>

            <Button asChild variant="outline" size="lg" className="h-12 px-6 rounded-xl border-white/[0.12] bg-white/[0.03] text-white hover:bg-white/[0.06] font-bold transition-all">
              <Link href="/collection">
                <Layers className="w-4 h-4 mr-2 text-[#FDE68A]" />
                預先參觀我的收藏庫
              </Link>
            </Button>
          </div>
        </section>

      </div>
    </div>
  );
}
