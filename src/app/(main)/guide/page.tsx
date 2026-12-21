'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Package,
  Calendar,
  ShieldCheck,
  Library,
  ChevronDown,
  HelpCircle,
  MessageCircle,
  ArrowRight,
} from 'lucide-react';

interface FaqItem {
  q: string;
  a: string;
}

interface FaqCategory {
  id: string;
  label: string;
  icon: any;
  badge: string;
  items: FaqItem[];
}

const FAQ_CATEGORIES: FaqCategory[] = [
  {
    id: 'wish-pack',
    label: 'Wish Pack 許願自組卡包',
    icon: Sparkles,
    badge: '主打玩法',
    items: [
      {
        q: '什麼是 Wish Pack 許願福袋？跟一般抽卡有什麼不同？',
        a: 'Wish Pack 許願福袋讓您從平台高價實卡庫中自由挑選 1～10 張心儀的目標大卡（總價值上限 NT$150,000）裝入專屬卡包，並自由調整單抽金額（每 50 鑽一階）或整數目標機率。每一抽皆為獨立機率、24 小時隨時想抽就抽！',
      },
      {
        q: '初級・小資場、中級・經典場、高級・決戰場有什麼差別？',
        a: '• 初級・小資場：挑選 1 張 B 賞大獎搭配 C／D 賞，門檻親民（100 鑽起），每抽回饋 10% P+ 紅利。\n• 中級・經典場：自選 1～10 張 A 賞大獎搭配 B／C／D 賞，兼顧追夢與回血，每抽回饋 10% P+ 紅利。\n• 高級・決戰場：自由混搭 2～10 張 A／B 賞實卡，100% 必中自選實卡（無 D 賞），單張最高可自訂至 90%（合計 100%，單抽決勝，本場不另發 P+ 紅利）。',
      },
      {
        q: '定價模式與定率模式怎麼選？單卡機率怎麼計算？',
        a: '「定價模式」由您自訂單抽鑽石金額，系統即時算出各卡機率；「定率模式」則由您設定想要的目標總機率，系統自動反推精準鑽石報價。池內採「價值反比權重」，越稀有高價的卡片機率越低、越親民的卡片機率越高，所有機率 100% 公開透明。',
      },
      {
        q: '什麼是「免費鎖定保護」與「儲存／分享組合」？',
        a: '點開任一張卡片的放大鏡詳情即可使用「鎖定保護 10 分鐘」（每日享免費額度），鎖定期間他人無法抽走該卡，讓您安心衝刺。您也可以將喜愛的選卡組合自訂名稱儲存，或一鍵產生分享連結傳給朋友直接套用！',
      },
      {
        q: 'P+ 紅利點數有什麼功用？',
        a: '抽卡累積或每日轉盤獲得的 P+ 紅利點數全站通用。當您的 P+ 紅利達許願池任一張卡片的估值時，卡片左上角會出現綠色「可兌換」按鈕，點擊即可直接消耗 P+ 紅利免費帶走該卡片。',
      },
    ],
  },
  {
    id: 'god-pack',
    label: 'GodPack 一番賞',
    icon: Package,
    badge: '限量盲盒',
    items: [
      {
        q: 'GodPack 一番賞怎麼玩？',
        a: 'GodPack 為限量主題盲盒卡池，每一套皆有固定的總抽數與完整獎項清單（金包、黑金包、銀包、銅包、星光包等），並公開剩餘抽數與最後賞（LAST PRIZE），抽完最後一抽即可額外獲得最後賞大獎。',
      },
      {
        q: '開卡時可以體驗撕包與咪牌嗎？',
        a: '可以！無論是 Wish Pack 或 GodPack，開獎後皆可體驗撕開鋁箔封口、全方位滑動咪牌以及翻轉檢視卡片背面細節；連抽時也可點擊右上角「跳過」快速進入戰利品總結。',
      },
    ],
  },
  {
    id: 'fairness',
    label: '公開公平驗證（Provably Fair）',
    icon: ShieldCheck,
    badge: '100% 透明',
    items: [
      {
        q: '如何確認每一次抽卡都是絕對公平、無法後台操控？',
        a: 'P+Carder 採用「SHA-256 密碼學驗證 × Base 區塊鏈主網存證」雙重防偽：\n1. 抽前封存：開獎前公開伺服器種子的 SHA-256 雜湊，開獎時混入玩家瀏覽器種子（Client Seed）算出結果，抽後公開原始種子供獨立重算。\n2. 抽後上鏈：系統定時將開獎紀錄打包成 Merkle Root 永久寫入 Coinbase Base 正式主網，您隨時可在帳務紀錄一鍵跳轉 Basescan 查驗，連平台都無法竄改。',
      },
      {
        q: '如果多位玩家同時抽中同一張最後庫存卡片怎麼辦？',
        a: '所有抽卡與兌換皆在伺服器端以原子交易（Atomic Transaction）執行，嚴格依交易順序判定歸屬。若卡片剛好被他人搶先抽走或兌換，系統將自動攔截且絕不扣除您的鑽石或 P+ 紅利。',
      },
    ],
  },
  {
    id: 'collection-calendar',
    label: '收藏庫、買回寄送與卡展行事曆',
    icon: Calendar,
    badge: '營運服務',
    items: [
      {
        q: '抽到的卡片會存在哪裡？可以賣回平台或申請實體寄送嗎？',
        a: '所有抽中或兌換的卡片都會即時存入您的「個人專屬收藏庫」。您可自由選擇：\n1. 站內買回：將不需要的卡片即時賣回平台換取鑽石，繼續挑戰下一包。\n2. 實體寄送：勾選欲帶回家的卡片填寫收件資訊，平台將妥善包裝並安排出貨。',
      },
      {
        q: '卡展行事曆有什麼功能？',
        a: '「卡展行事曆」收錄台灣、亞洲與美國等全球最新球員卡與卡牌展會資訊，支援依地區、年份、月份與關鍵字快速篩選，並即時顯示開展倒數，讓藏家不錯過任何一場線下卡展盛會。',
      },
      {
        q: '儲值有贈送優惠嗎？VIP 每日專屬寶箱怎麼開？',
        a: '1. 儲值滿額加贈：單筆滿 5,000 元贈 2%、滿 10,000 元贈 4%、滿 30,000 元贈 6% 鑽石，另可疊加 VIP 階級與寶箱儲值加碼券。\n2. VIP 每日寶箱：近 5 天內累計儲值達標（NT$2,000 / 5,000 / 15,000）即可每日免費開啟白銀／黃金／傳奇寶箱，抽鑽石、P+ 紅利、24h 儲值加碼券與實體球員卡！',
      },
      {
        q: '每日幸運轉盤怎麼參加？',
        a: '只要登入 P+Carder 會員，每天（台灣時間 00:00 重置）皆可點擊頁首「轉盤/兌換」免費轉動一次幸運轉盤，有機會直接獲得鑽石或 P+ 紅利點數獎勵！',
      },
    ],
  },
];

export default function GuideFaqPage() {
  const [activeCategory, setActiveCategory] = useState<string>('wish-pack');
  const [openIndex, setOpenIndex] = useState<string>('wish-pack-0');

  const currentCat =
    FAQ_CATEGORIES.find((c) => c.id === activeCategory) || FAQ_CATEGORIES[0];

  return (
    <div className="min-h-screen text-slate-100 pb-24">
      <div className="mx-auto max-w-4xl px-4 pt-6 sm:pt-10 space-y-6">
        {/* 置中標題區 */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-1 text-[11px] font-bold tracking-wider text-[#FDE68A]">
            <HelpCircle className="h-3.5 w-3.5" />
            <span>P+CARDER HELP CENTER</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black font-headline tracking-wide text-white">
            常見問題與{' '}
            <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
              玩法教學
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
            快速了解 Wish Pack 許願自組卡包、GodPack 一番賞、SHA-256 公開公平驗證、收藏庫與全球卡展行事曆
          </p>
        </div>

        {/* 分類切換列 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {FAQ_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = cat.id === activeCategory;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id);
                  setOpenIndex(`${cat.id}-0`);
                }}
                className={`flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-amber-300/60 bg-gradient-to-b from-amber-400/[0.14] to-white/[0.03] shadow-lg'
                    : 'border-white/[0.08] bg-[#0a0f1c]/90 hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
                      active
                        ? 'border-amber-300/50 bg-amber-400/20 text-[#FDE68A]'
                        : 'border-white/10 bg-white/[0.04] text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                    {cat.badge}
                  </span>
                </div>
                <div
                  className={`text-xs sm:text-sm font-bold leading-snug ${
                    active ? 'text-[#FDE68A]' : 'text-slate-200'
                  }`}
                >
                  {cat.label}
                </div>
              </button>
            );
          })}
        </div>

        {/* 手風琴 QA 清單 */}
        <div className="rounded-2xl border border-white/[0.08] border-t-amber-300/60 bg-[#0a0f1c]/95 p-4 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.8)] space-y-3">
          <div className="flex items-center gap-2.5 pb-2 border-b border-white/[0.08]">
            <div className="h-5 w-[3px] rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700" />
            <h2 className="text-base sm:text-lg font-black text-white">{currentCat.label}</h2>
          </div>

          <div className="space-y-2.5">
            {currentCat.items.map((item, idx) => {
              const key = `${currentCat.id}-${idx}`;
              const isOpen = openIndex === key;
              return (
                <div
                  key={key}
                  className={`rounded-xl border transition ${
                    isOpen
                      ? 'border-amber-300/45 bg-amber-400/[0.06]'
                      : 'border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? '' : key)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-bold text-white leading-snug">
                      <span className="text-[#FDE68A] mr-2 tabular-nums">
                        Q{idx + 1}.
                      </span>
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-amber-300 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-white/[0.06] px-4 py-3.5 text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 底部快捷入口與客服 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            href="/wish-pack"
            className="flex items-center justify-between rounded-2xl border border-amber-300/40 bg-gradient-to-r from-amber-400/[0.12] to-[#0a0f1c] p-4 hover:border-amber-300/70 transition"
          >
            <div>
              <div className="text-sm font-black text-[#FDE68A]">立即體驗 Wish Pack</div>
              <div className="text-xs text-slate-400 mt-0.5">自選心儀大獎，打造您的專屬許願卡包</div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#FDE68A] shrink-0" />
          </Link>

          <a
            href="https://line.me/R/ti/p/@288qqsyq"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-2xl border border-white/[0.1] bg-[#0a0f1c] p-4 hover:border-emerald-400/50 transition"
          >
            <div>
              <div className="text-sm font-black text-white flex items-center gap-1.5">
                <MessageCircle className="h-4 w-4 text-emerald-400" />
                仍有疑問？聯繫官方 LINE 客服
              </div>
              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">LINE ID：@288qqsyq（每日 11:00 - 18:00 上班回覆）</div>
            </div>
            <ArrowRight className="h-5 w-5 text-slate-400 shrink-0" />
          </a>
        </div>
      </div>
    </div>
  );
}
