'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Package,
  Calendar,
  ShieldCheck,
  ChevronDown,
  HelpCircle,
  MessageCircle,
  ArrowRight,
  Search,
  X,
  ChevronsUpDown,
  Clock,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface FaqItem {
  id: string;
  q: string;
  a: string;
}

interface FaqCategory {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ElementType;
  badge: string;
  items: FaqItem[];
}

const FAQ_CATEGORIES: FaqCategory[] = [
  {
    id: 'wish-pack',
    label: '許願池（Wish Pack）',
    shortLabel: '許願池玩法',
    icon: Sparkles,
    badge: '創新主打',
    items: [
      {
        id: 'wish-1',
        q: '什麼是許願池？跟傳統抽卡有什麼不同？',
        a: '許願池讓您直接從平台實體卡庫中自由挑選 1～10 張心儀的目標卡片裝入專屬卡包，並自訂單抽鑽石金額（每 50 鑽一階）或整數目標機率。\n每一抽皆為獨立機率計算、24 小時隨時想抽就抽，不再受限於固定卡池內容。',
      },
      {
        id: 'wish-2',
        q: '初級・小資場、中級・經典場、高級・決戰場有什麼差別？',
        a: '• 初級・小資場：自選 1～10 張 B+C 賞卡片（總值上限 NT$50,000），目標機率最高可調 50%，搭配 D 賞實體保底，每抽回饋 10% P+ 紅利。\n• 中級・經典場：自選 1～10 張 A 賞大獎（總值上限 NT$150,000），搭配 B／C／D 全賞副獎，兼顧追夢與回血，每抽回饋 10% P+ 紅利。\n• 高級・決戰場：自由混搭 2～10 張 A+B 賞實卡（總值上限 NT$300,000），全池皆為自選實卡（無 D 賞），單張最高可配比至 90%（合計 100%，僅限單抽，本場不另發 P+ 紅利）。',
      },
      {
        id: 'wish-3',
        q: '定價模式與定率模式怎麼選？單卡機率怎麼計算？',
        a: '「定價模式」由您自訂單抽鑽石金額，系統即時算出各卡機率；「定率模式」則由您直接輸入想要的目標總機率，系統自動反推精準鑽石報價。\n池內採「價值反比權重」：越稀有高價的卡片機率越低、越親民的卡片機率越高，所有單卡與賞別機率 100% 公開透明。',
      },
      {
        id: 'wish-4',
        q: '什麼是「免費鎖卡保護」與「儲存／分享組合」？',
        a: '點開卡片放大鏡詳情即可使用「鎖定保護 5 分鐘」（VIP 會員每日享免費鎖卡額度），鎖定期間他人無法抽走該卡，讓您安心衝刺。\n您也可以將喜愛的選卡組合自訂名稱儲存，或一鍵產生分享連結傳給好友直接套用。',
      },
      {
        id: 'wish-5',
        q: 'P+ 紅利點數有什麼功用？為什麼說 1:1 紅利保底？',
        a: '透過抽卡回饋與 VIP 返點累積的 P+ 紅利點數全站通用，1 點 P+ 紅利即等值 NT$1 兌換額度。\n當您的 P+ 紅利達到許願池任一張卡片的參考市值時，卡片左上角會出現「可兌換」標誌，點擊即可消耗 P+ 紅利免費直接帶走實體卡片！',
      },
    ],
  },
  {
    id: 'god-pack',
    label: 'GodPack 一番賞',
    shortLabel: 'GodPack 一番賞',
    icon: Package,
    badge: '限量盲盒',
    items: [
      {
        id: 'god-1',
        q: 'GodPack 一番賞怎麼玩？',
        a: 'GodPack 一番賞為限量主題盲盒卡池，每一套皆公開固定總抽數、剩餘抽數與完整賞單（金包、黑金包、銀包、銅包、星光包等）。\n抽完該池最後一抽即可額外獲得最後賞（LAST PRIZE）大獎，每抽同樣享有 P+ 紅利回饋。',
      },
      {
        id: 'god-2',
        q: '開卡時可以體驗撕包與咪牌嗎？',
        a: '可以！無論是許願池或 GodPack 一番賞，開獎後皆可體驗撕開鋁箔封口、全方位滑動咪牌以及翻轉檢視卡片背面細節；連抽時也可點擊右上角「跳過」快速檢視完整戰利品總結。',
      },
    ],
  },
  {
    id: 'fairness',
    label: 'SHA-256 公平驗證 × 公鏈存證',
    shortLabel: '公平驗證',
    icon: ShieldCheck,
    badge: '100% 透明',
    items: [
      {
        id: 'fair-1',
        q: '如何確認每一次抽卡都是絕對公平、無法後台操控？',
        a: 'P+Carder 採用「SHA-256 密碼學驗證 × Base 區塊鏈主網存證」雙重防偽機制：\n1. 抽前封存：開獎前即鎖定伺服器種子的 SHA-256 雜湊，開獎時混入玩家端種子（Client Seed）運算結果，抽後公開原始種子供獨立驗算。\n2. 抽後上鏈：系統定時將開獎紀錄打包成 Merkle Root 永久寫入 Coinbase Base 正式主網，隨時可在「會員中心 → 帳務紀錄」一鍵跳轉 Basescan 查驗，連平台都無法竄改。',
      },
      {
        id: 'fair-2',
        q: '如果多位玩家同時抽中同一張最後庫存卡片怎麼辦？',
        a: '所有抽卡與兌換皆在伺服器端以原子交易（Atomic Transaction）執行，嚴格依交易先後判定歸屬。\n若卡片剛好被他人搶先抽走或兌換，系統將自動攔截且絕不扣除您的鑽石或 P+ 紅利。',
      },
    ],
  },
  {
    id: 'collection-calendar',
    label: '收藏庫、每日抽獎與營運服務',
    shortLabel: '卡庫與服務',
    icon: Calendar,
    badge: '會員服務',
    items: [
      {
        id: 'svc-1',
        q: '抽到的卡片會存在哪裡？可以買回或申請實體寄送嗎？',
        a: '所有抽中或兌換的卡片都會即時存入您的「我的卡庫（收藏庫）」，您可隨時自由選擇：\n1. 站內買回：將不需要的卡片即時賣回平台換取鑽石（全站統一享檯面價 90% 高額買回），繼續挑戰下一包。\n2. 實體寄送：勾選欲帶回家的卡片並填寫收件資訊，平台將妥善加固包裝並安排出貨。',
      },
      {
        id: 'svc-2',
        q: '「每日抽獎」的每日 Bingo 免費抽鑽石怎麼參加？',
        a: '登入會員並完成真實姓名與手機號碼設定後，即可點擊頁首「每日抽獎」→「每日 Bingo」免費參加：\n• 每晚 22:00（開獎後 1 小時）準時開放下一期搶號，一路開放至隔晚 20:55 截單，每人每期限免費選 1 號。\n• 每晚 21:00 系統採密碼學亂數準時開獎，不管參與人數多少每個號碼機率固定，中獎鑽石將自動匯入您的帳戶！',
      },
      {
        id: 'svc-3',
        q: '儲值有贈送優惠嗎？「每日抽獎」裡的 VIP 寶箱怎麼解鎖？',
        a: '1. 儲值滿額加贈：單筆滿額即享最高 6% 鑽石加贈，另可疊加 VIP 階級權益與寶箱儲值加碼券。\n2. VIP 每日專屬寶箱：近 5 天內累計儲值達標（NT$2,000 / 5,000 / 15,000）且符合對應 VIP 等級，即可每日點擊頁首「每日抽獎」→「VIP 寶箱」免費開啟白銀／黃金／傳奇寶箱，抽鑽石、儲值加碼券與實體球員卡！',
      },
      {
        id: 'svc-4',
        q: '卡展行事曆有什麼功能？',
        a: '「卡展行事曆」收錄台灣、亞洲與美國等全球最新球員卡展會情報，支援依地區、年份、月份與關鍵字快速篩選，並提供一鍵加入 Google / Apple 日曆、地圖導航與約展分享。',
      },
    ],
  },
];

function renderFormattedAnswer(text: string) {
  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        const isBullet = trimmed.startsWith('• ');
        const numberedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);

        if (isBullet) {
          const content = trimmed.slice(2);
          const colonIdx = content.indexOf('：');
          return (
            <div key={i} className="flex items-start gap-2.5 text-xs sm:text-[13.5px] leading-relaxed text-slate-300">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" />
              <p className="min-w-0">
                {colonIdx > 0 ? (
                  <>
                    <strong className="text-[#FDE68A] font-bold">{content.slice(0, colonIdx + 1)}</strong>
                    <span>{content.slice(colonIdx + 1)}</span>
                  </>
                ) : (
                  content
                )}
              </p>
            </div>
          );
        }

        if (numberedMatch) {
          const [, num, content] = numberedMatch;
          const colonIdx = content.indexOf('：');
          return (
            <div key={i} className="flex items-start gap-2.5 text-xs sm:text-[13.5px] leading-relaxed text-slate-300">
              <span className="mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-400/15 border border-amber-300/35 text-[10.5px] font-mono font-black text-[#FDE68A] shrink-0 tabular-nums">
                {num}
              </span>
              <p className="min-w-0">
                {colonIdx > 0 ? (
                  <>
                    <strong className="text-white font-bold">{content.slice(0, colonIdx + 1)}</strong>
                    <span>{content.slice(colonIdx + 1)}</span>
                  </>
                ) : (
                  content
                )}
              </p>
            </div>
          );
        }

        return (
          <p key={i} className="text-xs sm:text-[13.5px] leading-relaxed text-slate-300">
            {trimmed}
          </p>
        );
      })}
    </div>
  );
}

export default function GuideFaqPage() {
  const [activeCategory, setActiveCategory] = useState<string>('wish-pack');
  const [openIds, setOpenIds] = useState<string[]>(['wish-1']);
  const [keyword, setKeyword] = useState<string>('');

  const trimmedKeyword = keyword.trim().toLowerCase();
  const isSearching = trimmedKeyword.length > 0;

  const currentCat =
    FAQ_CATEGORIES.find((c) => c.id === activeCategory) || FAQ_CATEGORIES[0];

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const results: Array<{ category: FaqCategory; item: FaqItem }> = [];
    for (const cat of FAQ_CATEGORIES) {
      for (const item of cat.items) {
        if (
          item.q.toLowerCase().includes(trimmedKeyword) ||
          item.a.toLowerCase().includes(trimmedKeyword) ||
          cat.label.toLowerCase().includes(trimmedKeyword)
        ) {
          results.push({ category: cat, item });
        }
      }
    }
    return results;
  }, [isSearching, trimmedKeyword]);

  const displayedItems = isSearching
    ? searchResults
    : currentCat.items.map((item) => ({ category: currentCat, item }));

  const allDisplayedOpen =
    displayedItems.length > 0 && displayedItems.every(({ item }) => openIds.includes(item.id));

  const toggleItem = (id: string) => {
    setOpenIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleToggleAll = () => {
    const ids = displayedItems.map(({ item }) => item.id);
    if (allDisplayedOpen) {
      setOpenIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setOpenIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  return (
    <div className="min-h-screen text-slate-100 pb-24 relative">
      {/* 頂部克制香檳金微光 */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-[300px] bg-amber-400/[0.045] blur-[110px] pointer-events-none" />

      <div className="relative z-10 mx-auto max-w-4xl px-3.5 sm:px-6 pt-6 sm:pt-10 space-y-5 sm:space-y-6">
        {/* 1. 置中標題與快速搜尋列 */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/[0.08] px-3 py-1 text-[10.5px] font-black tracking-[0.2em] text-[#FDE68A]">
            <HelpCircle className="h-3.5 w-3.5" />
            <span>P+CARDER HELP CENTER</span>
          </div>

          <div className="flex items-center justify-center gap-3 sm:gap-5">
            <span className="hidden sm:block h-px w-14 bg-gradient-to-r from-transparent to-amber-300/50" />
            <h1 className="text-[28px] sm:text-4xl font-black font-headline tracking-wide text-white leading-tight">
              常見問題與{' '}
              <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(253,230,138,0.2)]">
                玩法教學
              </span>
            </h1>
            <span className="hidden sm:block h-px w-14 bg-gradient-to-l from-transparent to-amber-300/50" />
          </div>

          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
            一次掌握許願池、GodPack 一番賞、SHA-256 × Base 公鏈驗證、每日 Bingo 與實體寄送服務
          </p>

          {/* 即時跨分類關鍵字搜尋框 */}
          <div className="max-w-lg mx-auto pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-amber-300/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜尋問題關鍵字，例如：許願池、保底、每日 Bingo、公鏈、出貨..."
                className="w-full h-11 rounded-xl bg-[#0a0f1c]/90 border border-white/[0.1] focus:border-amber-300/55 pl-10 pr-10 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => setKeyword('')}
                  aria-label="清除搜尋"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 2. 四大分類切換卡片（搜尋模式下點選會自動清除搜尋並切換分類） */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {FAQ_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = !isSearching && cat.id === activeCategory;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setKeyword('');
                  setActiveCategory(cat.id);
                  setOpenIds([cat.items[0].id]);
                }}
                className={cn(
                  'group relative overflow-hidden flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 sm:p-4 text-left transition-all duration-200 cursor-pointer',
                  active
                    ? 'border-amber-300/60 bg-gradient-to-b from-amber-400/[0.13] via-[#0f1628] to-[#0a0f1c] shadow-[0_12px_32px_rgba(251,191,36,0.12)]'
                    : 'border-white/[0.08] bg-[#0a0f1c]/90 hover:border-amber-300/30 hover:bg-white/[0.04]'
                )}
              >
                {/* 頂部香檳金光條 */}
                <div
                  className={cn(
                    'absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent transition-opacity',
                    active ? 'opacity-90' : 'opacity-0 group-hover:opacity-40'
                  )}
                />

                <div className="flex w-full items-center justify-between gap-2">
                  <div
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-xl border transition-colors shrink-0',
                      active
                        ? 'border-amber-300/55 bg-amber-400/20 text-[#FDE68A] shadow-[0_0_16px_rgba(253,230,138,0.18)]'
                        : 'border-white/[0.1] bg-white/[0.04] text-slate-300 group-hover:border-amber-300/35 group-hover:text-amber-200'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-bold border',
                      active
                        ? 'bg-amber-400/15 border-amber-300/40 text-[#FDE68A]'
                        : 'bg-white/[0.04] border-white/[0.08] text-slate-400'
                    )}
                  >
                    {cat.badge}
                  </span>
                </div>

                <div className="space-y-0.5">
                  <div
                    className={cn(
                      'text-xs sm:text-sm font-black leading-snug transition-colors',
                      active ? 'text-[#FDE68A]' : 'text-slate-100 group-hover:text-white'
                    )}
                  >
                    {cat.shortLabel}
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                    共 {cat.items.length} 題詳解
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 3. 手風琴 QA 精品展櫃（暗黑曜石 × 香檳金角標） */}
        <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_24px_64px_rgba(0,0,0,0.82)] overflow-hidden">
          {/* 頂部與底部香檳金光線邊條 + 四角金框角標 */}
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
          <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/25 to-transparent pointer-events-none z-20" />
          <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/45 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/45 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/30 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
          <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/30 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

          {/* 展櫃標頭列 */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-black/35 border-b border-amber-300/15">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-6 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-lg font-black text-white truncate">
                  {isSearching ? `搜尋「${keyword.trim()}」的相關問題` : currentCat.label}
                </h2>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                  {isSearching
                    ? `跨分類共找到 ${displayedItems.length} 筆結果`
                    : `共 ${currentCat.items.length} 個常見問題`}
                </p>
              </div>
            </div>

            {displayedItems.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-amber-400/12 border border-white/[0.09] hover:border-amber-300/40 text-[11px] font-bold text-slate-300 hover:text-[#FDE68A] transition-colors cursor-pointer shrink-0"
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
                <span>{allDisplayedOpen ? '全部收合' : '全部展開'}</span>
              </button>
            )}
          </div>

          {/* QA 條目列表 */}
          <div className="relative z-10 p-3.5 sm:p-6 space-y-2.5 sm:space-y-3">
            {displayedItems.length === 0 ? (
              <div className="py-12 text-center space-y-3 rounded-xl bg-black/30 border border-white/[0.06]">
                <HelpCircle className="w-8 h-8 text-slate-600 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-200">找不到符合「{keyword.trim()}」的問題</p>
                  <p className="text-xs text-slate-500">可嘗試其他關鍵字，或直接點擊下方聯繫官方 LINE 客服為您解答。</p>
                </div>
                <button
                  type="button"
                  onClick={() => setKeyword('')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/10 hover:bg-amber-400/20 px-4 py-1.5 text-xs font-bold text-[#FDE68A] transition cursor-pointer"
                >
                  清除搜尋關鍵字
                </button>
              </div>
            ) : (
              displayedItems.map(({ category, item }, idx) => {
                const isOpen = openIds.includes(item.id) || (isSearching && displayedItems.length <= 3);
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'relative overflow-hidden rounded-xl border transition-all duration-200',
                      isOpen
                        ? 'border-amber-300/45 bg-gradient-to-b from-amber-400/[0.08] via-white/[0.02] to-black/30 shadow-[0_8px_24px_rgba(0,0,0,0.35)]'
                        : 'border-white/[0.08] bg-white/[0.025] hover:border-amber-300/30 hover:bg-white/[0.045]'
                    )}
                  >
                    {/* 展開時左側香檳金細光條 */}
                    {isOpen && (
                      <div className="absolute inset-y-2.5 left-0 w-[2.5px] rounded-r-full bg-gradient-to-b from-[#FDE68A] via-amber-400 to-amber-600 pointer-events-none" />
                    )}

                    <button
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 text-left cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <span
                          className={cn(
                            'inline-flex h-6 min-w-[28px] items-center justify-center rounded-lg border text-[11px] font-mono font-black tabular-nums shrink-0 mt-0.5 sm:mt-0 transition-colors',
                            isOpen
                              ? 'bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] border-transparent'
                              : 'bg-amber-400/10 border-amber-300/30 text-[#FDE68A]'
                          )}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 space-y-1">
                          {isSearching && (
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.1] text-amber-200/90">
                              {category.shortLabel}
                            </span>
                          )}
                          <div
                            className={cn(
                              'text-xs sm:text-[15px] font-bold leading-snug transition-colors',
                              isOpen ? 'text-[#FFFBEB]' : 'text-slate-100'
                            )}
                          >
                            {item.q}
                          </div>
                        </div>
                      </div>

                      <div
                        className={cn(
                          'flex h-7 w-7 items-center justify-center rounded-lg border shrink-0 transition-all duration-200',
                          isOpen
                            ? 'border-amber-300/45 bg-amber-400/15 text-[#FDE68A]'
                            : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
                        )}
                      >
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 transition-transform duration-200',
                            isOpen && 'rotate-180'
                          )}
                        />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="mx-3.5 sm:mx-5 mb-3.5 sm:mb-4 rounded-xl bg-black/40 border border-white/[0.06] px-4 py-3.5">
                        {renderFormattedAnswer(item.a)}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 4. 底部快捷行動與 LINE 客服卡片 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <Link
            href="/wish-pack"
            className="group relative overflow-hidden flex items-center justify-between gap-3 rounded-2xl border border-amber-300/35 bg-gradient-to-br from-amber-400/[0.12] via-[#0f1628] to-[#0a0f1c] p-4 sm:p-5 hover:border-amber-300/65 hover:-translate-y-0.5 transition-all shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
          >
            <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/80 to-transparent pointer-events-none" />
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#FDE68A] via-amber-300 to-amber-500 text-[#120d02] shadow-[0_6px_18px_rgba(251,191,36,0.3)] shrink-0">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-black text-[#FDE68A]">立即體驗許願池</div>
                <div className="text-xs text-slate-400 mt-0.5 truncate">
                  自選心儀大獎，自由配置單抽金額與機率
                </div>
              </div>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400/15 border border-amber-300/40 text-[#FDE68A] group-hover:translate-x-0.5 transition-transform shrink-0">
              <ArrowRight className="h-4 w-4" />
            </div>
          </Link>

          <a
            href="https://line.me/R/ti/p/@288qqsyq"
            target="_blank"
            rel="noopener noreferrer"
            className="group relative overflow-hidden flex items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-gradient-to-br from-[#10182a] via-[#0a0f1c] to-[#070b14] p-4 sm:p-5 hover:border-emerald-400/50 hover:-translate-y-0.5 transition-all shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
          >
            <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent pointer-events-none" />
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 shrink-0">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-black text-white group-hover:text-emerald-300 transition-colors">
                  聯繫官方 LINE 客服
                </div>
                <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5 tabular-nums truncate">
                  <span>@288qqsyq</span>
                  <span className="text-slate-600">·</span>
                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>每日 11:00 - 18:00</span>
                </div>
              </div>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.04] border border-white/[0.1] text-slate-300 group-hover:border-emerald-400/45 group-hover:text-emerald-300 group-hover:translate-x-0.5 transition-all shrink-0">
              <ArrowRight className="h-4 w-4" />
            </div>
          </a>
        </div>
      </div>
    </div>
  );
}
