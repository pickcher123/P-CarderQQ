'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, HelpCircle } from 'lucide-react';
import type { WishDifficulty } from '@/types/wish-pack';

interface WishDifficultySelectorProps {
  onSelect: (difficulty: WishDifficulty) => void;
  onOpenIntro?: () => void;
}

/** 專屬訂製金屬浮雕級別徽章（暗黑曜石 × 冰鉑／香檳金／黑金紅寶） */
function TierEmblem({ difficulty }: { difficulty: WishDifficulty }) {
  if (difficulty === 'beginner') {
    // 初級・小資場：冰鉑八角切面鑽石卡徽章
    return (
      <svg
        viewBox="0 0 56 56"
        className="h-12 w-12 sm:h-[52px] sm:w-[52px] shrink-0 transition-transform duration-300 group-hover:scale-105 drop-shadow-[0_6px_14px_rgba(6,182,212,0.28)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="wp-beg-frame" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ECFEFF" />
            <stop offset="35%" stopColor="#67E8F9" />
            <stop offset="70%" stopColor="#0891B2" />
            <stop offset="100%" stopColor="#164E63" />
          </linearGradient>
          <linearGradient id="wp-beg-bg" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#17304A" />
            <stop offset="55%" stopColor="#0B1628" />
            <stop offset="100%" stopColor="#060B15" />
          </linearGradient>
          <linearGradient id="wp-beg-gem-top" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="#A5F3FC" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
          <linearGradient id="wp-beg-gem-bot" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0369A1" />
          </linearGradient>
          <linearGradient id="wp-beg-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
            <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* 外層八角切面金屬外框 */}
        <polygon
          points="17,3 39,3 53,17 53,39 39,53 17,53 3,39 3,17"
          fill="url(#wp-beg-bg)"
          stroke="url(#wp-beg-frame)"
          strokeWidth="1.75"
        />
        {/* 內嵌微雕細線 */}
        <polygon
          points="18.6,6.8 37.4,6.8 49.2,18.6 49.2,37.4 37.4,49.2 18.6,49.2 6.8,37.4 6.8,18.6"
          fill="none"
          stroke="#A5F3FC"
          strokeOpacity="0.22"
          strokeWidth="0.9"
        />
        {/* 斜向玻璃光澤 */}
        <polygon
          points="17,3 39,3 53,17 53,24 3,36 3,17"
          fill="url(#wp-beg-sheen)"
        />
        {/* 中央精切寶石菱晶（立體多切面） */}
        <polygon points="28,12 40,25 28,25" fill="url(#wp-beg-gem-top)" />
        <polygon points="28,12 16,25 28,25" fill="#CFFAFE" />
        <polygon points="16,25 28,44 28,25" fill="#22D3EE" />
        <polygon points="40,25 28,44 28,25" fill="url(#wp-beg-gem-bot)" />
        {/* 內層菱形核心高光 */}
        <polygon
          points="28,17.5 34.2,25 28,36.5 21.8,25"
          fill="#FFFFFF"
          fillOpacity="0.24"
          stroke="#ECFEFF"
          strokeOpacity="0.7"
          strokeWidth="0.7"
        />
        {/* 四角微光刻點 */}
        <circle cx="28" cy="9.5" r="1" fill="#A5F3FC" fillOpacity="0.8" />
        <circle cx="28" cy="46.5" r="1" fill="#67E8F9" fillOpacity="0.55" />
      </svg>
    );
  }

  if (difficulty === 'intermediate') {
    // 中級・經典場：香檳金皇家盾牌 × 鑑定卡王冠徽章
    return (
      <svg
        viewBox="0 0 56 56"
        className="h-12 w-12 sm:h-[52px] sm:w-[52px] shrink-0 transition-transform duration-300 group-hover:scale-105 drop-shadow-[0_6px_16px_rgba(245,158,11,0.38)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="wp-mid-frame" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="32%" stopColor="#FDE68A" />
            <stop offset="68%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <linearGradient id="wp-mid-bg" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#2B2110" />
            <stop offset="52%" stopColor="#121118" />
            <stop offset="100%" stopColor="#070910" />
          </linearGradient>
          <linearGradient id="wp-mid-gold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="38%" stopColor="#FDE68A" />
            <stop offset="78%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="wp-mid-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#FEF3C7" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* 皇家徽章盾牌外框 */}
        <path
          d="M28 3 L49 10.5 L49 27.5 C49 40 39.5 48.2 28 53 C16.5 48.2 7 40 7 27.5 L7 10.5 Z"
          fill="url(#wp-mid-bg)"
          stroke="url(#wp-mid-frame)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* 內嵌精雕金線盾框 */}
        <path
          d="M28 7.2 L45 13.3 L45 27.2 C45 37.5 37.4 44.4 28 48.6 C18.6 44.4 11 37.5 11 27.2 L11 13.3 Z"
          fill="none"
          stroke="#FDE68A"
          strokeOpacity="0.28"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        {/* 頂部鏡面斜光 */}
        <path
          d="M28 3 L49 10.5 L49 21 L7 31 L7 10.5 Z"
          fill="url(#wp-mid-sheen)"
        />
        {/* 精雕三尖皇家金冠 */}
        <path
          d="M16.5 33.5 L14.5 20.5 L22.2 25.8 L28 15.5 L33.8 25.8 L41.5 20.5 L39.5 33.5 Z"
          fill="url(#wp-mid-gold)"
          stroke="#FFFBEB"
          strokeOpacity="0.65"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        {/* 王冠立體陰影切面 */}
        <path
          d="M28 15.5 L33.8 25.8 L41.5 20.5 L39.5 33.5 L28 33.5 Z"
          fill="#92400E"
          fillOpacity="0.22"
        />
        {/* 冠頂三顆鑲嵌金珠 */}
        <circle cx="28" cy="14" r="1.8" fill="#FFFBEB" />
        <circle cx="14.5" cy="19.2" r="1.4" fill="#FDE68A" />
        <circle cx="41.5" cy="19.2" r="1.4" fill="#FDE68A" />
        {/* 底座燙金橫條與中央小鑽 */}
        <rect
          x="17"
          y="36"
          width="22"
          height="3.4"
          rx="1.7"
          fill="url(#wp-mid-gold)"
        />
        <polygon points="28,25.2 30.6,28.5 28,31.8 25.4,28.5" fill="#1C1408" stroke="#FFFBEB" strokeWidth="0.6" />
      </svg>
    );
  }

  // 高級・決戰場：黑金紅寶 1/1 殿堂六角王牌徽章
  return (
    <svg
      viewBox="0 0 56 56"
      className="h-12 w-12 sm:h-[52px] sm:w-[52px] shrink-0 transition-transform duration-300 group-hover:scale-105 drop-shadow-[0_6px_16px_rgba(244,63,94,0.36)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wp-adv-frame" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF3C7" />
          <stop offset="30%" stopColor="#FB7185" />
          <stop offset="68%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id="wp-adv-bg" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#321120" />
          <stop offset="55%" stopColor="#140D1B" />
          <stop offset="100%" stopColor="#070811" />
        </linearGradient>
        <linearGradient id="wp-adv-ruby" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE4E6" />
          <stop offset="35%" stopColor="#FB7185" />
          <stop offset="72%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id="wp-adv-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="50%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="wp-adv-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE4E6" stopOpacity="0.24" />
          <stop offset="50%" stopColor="#FFE4E6" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* 精雕六角殿堂金屬外框 */}
      <polygon
        points="28,2.5 50,15.2 50,40.8 28,53.5 6,40.8 6,15.2"
        fill="url(#wp-adv-bg)"
        stroke="url(#wp-adv-frame)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* 內層香檳金微雕六角線 */}
      <polygon
        points="28,6.8 46.2,17.3 46.2,38.7 28,49.2 9.8,38.7 9.8,17.3"
        fill="none"
        stroke="#FDE68A"
        strokeOpacity="0.28"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {/* 頂部鏡面斜光 */}
      <polygon
        points="28,2.5 50,15.2 50,23 6,33 6,15.2"
        fill="url(#wp-adv-sheen)"
      />
      {/* 雙層重疊鑑定卡王牌剪影（背卡香檳金邊 + 主卡紅寶石黑金芯） */}
      <rect
        x="21.5"
        y="12.5"
        width="17.5"
        height="24.5"
        rx="2.6"
        transform="rotate(9 30 25)"
        fill="#1E1019"
        stroke="url(#wp-adv-gold)"
        strokeWidth="1.2"
      />
      <rect
        x="17"
        y="15"
        width="18.5"
        height="26"
        rx="2.6"
        transform="rotate(-7 26 28)"
        fill="#120912"
        stroke="url(#wp-adv-ruby)"
        strokeWidth="1.45"
      />
      {/* 主卡頂部金標橫條（鑑定卡標籤意象） */}
      <rect
        x="19.6"
        y="17.5"
        width="13.2"
        height="2.8"
        rx="1"
        transform="rotate(-7 26 28)"
        fill="url(#wp-adv-gold)"
      />
      {/* 主卡中央紅寶石精切四芒鑽石 */}
      <path
        d="M26.5 22.5 L29.2 27.2 L33.8 29.3 L29.2 31.4 L26.5 36.1 L23.8 31.4 L19.2 29.3 L23.8 27.2 Z"
        fill="url(#wp-adv-ruby)"
        stroke="#FFFBEB"
        strokeOpacity="0.8"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />
      <circle cx="26.5" cy="29.3" r="1.4" fill="#FFFBEB" />
    </svg>
  );
}

export function WishDifficultySelector({ onSelect, onOpenIntro }: WishDifficultySelectorProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeSlide, setActiveSlide] = useState(1);

  // 手機版一進入即預設將「中級・經典場」置中（左右微露初級與高級）
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof window === 'undefined' || window.innerWidth >= 768) return;
    const middleCard = el.children[1] as HTMLElement | undefined;
    if (!middleCard) return;
    const targetLeft = middleCard.offsetLeft - (el.clientWidth - middleCard.clientWidth) / 2;
    el.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
    setActiveSlide(1);
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) return;
    const ratio = el.scrollLeft / maxScroll;
    setActiveSlide(ratio < 0.33 ? 0 : ratio < 0.72 ? 1 : 2);
  };

  const scrollToSlide = (idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const target = el.children[idx] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    setActiveSlide(idx);
  };

  const tiers: {
    id: WishDifficulty;
    levelTag: string;
    title: string;
    capLabel: string;
    capCls: string;
    badge: string;
    badgeCls: string;
    borderCls: string;
    embossCls: string;
    surfaceCls: string;
    topLineCls: string;
    bulletDotCls: string;
    rules: { lead: string; highlight: string; tail?: string }[];
    ctaLabel: string;
    ctaCls: string;
  }[] = [
    {
      id: 'beginner',
      levelTag: 'LV.1 BEGINNER',
      title: '初級・小資場',
      capLabel: '上限 NT$50,000',
      capCls: 'border-cyan-300/30 bg-cyan-400/[0.08] text-cyan-200',
      badge: '小資首選',
      badgeCls: 'border-cyan-300/40 bg-cyan-400/15 text-cyan-200',
      borderCls: 'border-cyan-300/25 hover:border-cyan-300/60',
      surfaceCls: 'bg-gradient-to-b from-[#132036] via-[#0c1426] to-[#080d18]',
      embossCls:
        'shadow-[inset_0_1.5px_0_rgba(165,243,252,0.32),inset_0_-2px_6px_rgba(0,0,0,0.65),0_6px_0_#0b2232,0_18px_36px_rgba(0,0,0,0.85)] hover:shadow-[inset_0_1.5px_0_rgba(165,243,252,0.5),inset_0_-2px_6px_rgba(0,0,0,0.65),0_8px_0_#10334a,0_24px_44px_rgba(0,0,0,0.92)] active:shadow-[inset_0_2px_8px_rgba(0,0,0,0.7),0_1px_0_#0b2232,0_6px_14px_rgba(0,0,0,0.8)]',
      topLineCls: 'via-cyan-300/80',
      bulletDotCls: 'bg-cyan-300',
      rules: [
        { lead: '自選 ', highlight: '1～10 張 B＋C 賞', tail: '（搭 D 賞）' },
        { lead: '機率最高 ', highlight: '50%' },
        { lead: '回饋 ', highlight: '10% P+ 紅利' },
      ],
      ctaLabel: '進入初級場',
      ctaCls:
        'border border-cyan-300/35 bg-gradient-to-b from-white/[0.12] to-white/[0.04] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_3px_0_rgba(0,0,0,0.5)] group-hover:border-cyan-300/70 group-hover:from-cyan-200 group-hover:to-cyan-400 group-hover:text-[#08131a]',
    },
    {
      id: 'intermediate',
      levelTag: 'LV.2 CLASSIC',
      title: '中級・經典場',
      capLabel: '上限 NT$150,000',
      capCls: 'border-amber-300/35 bg-amber-400/[0.10] text-[#FDE68A]',
      badge: '人氣推薦',
      badgeCls: 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_2px_6px_rgba(0,0,0,0.4)]',
      borderCls: 'border-amber-300/55 hover:border-amber-300/90',
      surfaceCls: 'bg-gradient-to-b from-[#1d1c29] via-[#101627] to-[#080d18]',
      embossCls:
        'shadow-[inset_0_1.5px_0_rgba(253,230,138,0.55),inset_0_-2px_6px_rgba(0,0,0,0.65),0_6px_0_#5c4310,0_20px_42px_rgba(0,0,0,0.88)] hover:shadow-[inset_0_2px_0_rgba(254,243,199,0.75),inset_0_-2px_6px_rgba(0,0,0,0.65),0_8px_0_#785715,0_26px_50px_rgba(0,0,0,0.95)] active:shadow-[inset_0_2px_8px_rgba(0,0,0,0.75),0_1px_0_#5c4310,0_6px_14px_rgba(0,0,0,0.85)]',
      topLineCls: 'via-[#FDE68A]',
      bulletDotCls: 'bg-[#FDE68A]',
      rules: [
        { lead: '自選 ', highlight: '1～10 張 A 賞', tail: '（搭 B/C/D 賞）' },
        { lead: '機率最高 ', highlight: '25%' },
        { lead: '回饋 ', highlight: '10% P+ 紅利' },
      ],
      ctaLabel: '進入中級場',
      ctaCls:
        'bg-gradient-to-b from-[#FEF3C7] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_3px_0_#92630c,0_6px_14px_rgba(245,158,11,0.35)]',
    },
    {
      id: 'advanced',
      levelTag: 'LV.3 HIGH ROLLER',
      title: '高級・決戰場',
      capLabel: '上限 NT$300,000',
      capCls: 'border-rose-400/35 bg-rose-500/[0.12] text-rose-200',
      badge: '高階對決',
      badgeCls: 'bg-gradient-to-r from-amber-400 to-rose-500 text-white border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_6px_rgba(0,0,0,0.4)]',
      borderCls: 'border-rose-400/40 hover:border-rose-400/80',
      surfaceCls: 'bg-gradient-to-b from-[#231424] via-[#121224] to-[#080d18]',
      embossCls:
        'shadow-[inset_0_1.5px_0_rgba(253,164,175,0.38),inset_0_-2px_6px_rgba(0,0,0,0.65),0_6px_0_#4c1624,0_18px_36px_rgba(0,0,0,0.85)] hover:shadow-[inset_0_1.5px_0_rgba(253,164,175,0.58),inset_0_-2px_6px_rgba(0,0,0,0.65),0_8px_0_#6b1d32,0_24px_44px_rgba(0,0,0,0.92)] active:shadow-[inset_0_2px_8px_rgba(0,0,0,0.7),0_1px_0_#4c1624,0_6px_14px_rgba(0,0,0,0.8)]',
      topLineCls: 'via-rose-400/85',
      bulletDotCls: 'bg-rose-400',
      rules: [
        { lead: '混搭 ', highlight: '2～10 張 A＋B 賞', tail: '（無 D 賞）' },
        { lead: '單張自由配比 ', highlight: '1%～90%' },
        { lead: '', highlight: '全池自選實卡', tail: '・僅限單抽' },
      ],
      ctaLabel: '挑戰高級場',
      ctaCls:
        'border border-rose-400/45 bg-gradient-to-b from-rose-500/25 to-rose-600/10 text-rose-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_3px_0_rgba(0,0,0,0.5)] group-hover:from-amber-400 group-hover:to-rose-500 group-hover:text-white group-hover:border-transparent',
    },
  ];

  return (
    <div className="min-h-[calc(100dvh-160px)] md:min-h-[calc(100vh-150px)] flex flex-col justify-center pt-12 pb-6 sm:py-10 px-0 sm:px-4 max-w-6xl mx-auto">
      {/* 頂部置中標題 */}
      <div className="relative flex flex-col items-center text-center mb-7 sm:mb-10 gap-1.5 px-4">
        <p className="text-[11px] font-bold tracking-[0.26em] uppercase text-amber-300/80">
          WISH PACK · SELECT DIFFICULTY
        </p>
        <h1 className="text-2xl sm:text-4xl font-black font-headline tracking-wide text-white">
          選擇您的
          <span className="ml-1.5 bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent">
            許願難度
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          <span className="md:hidden">左右滑動切換難度・</span>依預算與刺激度自由挑選戰場
        </p>
        {onOpenIntro && (
          <button
            type="button"
            onClick={onOpenIntro}
            className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:text-[#FDE68A] px-3 py-1 text-[11px] font-semibold text-slate-300 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span>新手教學與玩法介紹</span>
          </button>
        )}
      </div>

      {/* 三張難度選擇卡片：手機版橫向左右滑動（snap-x），電腦版三欄並排 */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex md:grid md:grid-cols-3 gap-3.5 sm:gap-5 overflow-x-auto md:overflow-visible snap-x snap-mandatory px-[11vw] md:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tiers.map((tier) => (
          <button
            key={tier.id}
            type="button"
            onClick={() => onSelect(tier.id)}
            className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border ${tier.surfaceCls} backdrop-blur-2xl p-5 sm:p-6 text-left transition-all duration-200 ease-out hover:-translate-y-1.5 active:translate-y-[4px] cursor-pointer min-h-[240px] sm:min-h-[268px] w-[80vw] max-w-[310px] md:w-auto md:max-w-none shrink-0 snap-center mb-2 ${tier.borderCls} ${tier.embossCls}`}
          >
            {/* 頂部立體斜切光線邊條 */}
            <div
              className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent ${tier.topLineCls} to-transparent`}
            />
            {/* 內嵌浮雕微凹框線 */}
            <div className="pointer-events-none absolute inset-[6px] rounded-[12px] border border-white/[0.045]" />
            {/* 頂部柔和反光斜坡（金屬立體感） */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/[0.05] to-transparent" />

            <div className="relative z-10 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <TierEmblem difficulty={tier.id} />
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black ${tier.badgeCls}`}
                >
                  {tier.badge}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-black font-headline text-white">
                  {tier.title}
                </h2>
                <div
                  className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-black tracking-wide tabular-nums whitespace-nowrap ${tier.capCls}`}
                >
                  {tier.capLabel}
                </div>
              </div>

              {/* 條列式特色與規則 */}
              <ul className="space-y-1.5 pt-1 text-[11.5px] sm:text-xs text-slate-300 leading-snug">
                {tier.rules.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${tier.bulletDotCls}`}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {rule.lead}
                      <strong className="font-bold text-white">{rule.highlight}</strong>
                      {rule.tail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative z-10 mt-5 pt-3.5 border-t border-white/[0.08] flex items-center justify-between">
              <span className="text-xs font-black text-slate-200 group-hover:text-[#FDE68A] transition-colors">
                {tier.ctaLabel}
              </span>
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-200 group-hover:translate-x-1 ${tier.ctaCls}`}
              >
                <ArrowRight className="h-4 w-4 stroke-[2.5]" />
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* 手機版滑動指示圓點 */}
      <div className="flex md:hidden items-center justify-center gap-2 mt-4">
        {tiers.map((tier, idx) => (
          <button
            key={tier.id}
            type="button"
            onClick={() => scrollToSlide(idx)}
            aria-label={`切換至 ${tier.title}`}
            className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
              activeSlide === idx
                ? 'w-7 bg-gradient-to-r from-[#FDE68A] to-amber-400'
                : 'w-2 bg-white/25 hover:bg-white/40'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
