'use client';

import { useState } from 'react';
import {
  ArrowDown,
  Check,
  ChevronRight,
  Dices,
  Flame,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { WishCatalogCard, WishDifficulty, WishSportCategory } from '@/types/wish-pack';

export interface WishComboOption {
  id: string;
  name: string;
  tagline: string;
  cards: WishCatalogCard[];
  price: number;
  customProbs?: Record<string, number>;
  badgeText?: string;
}

interface WishComboSelectorProps {
  difficulty: WishDifficulty;
  sportFilter: WishSportCategory;
  sportFilters: { id: WishSportCategory; label: string }[];
  onChangeSport: (sport: WishSportCategory) => void;
  officialCombos: WishComboOption[];
  popularCombos: WishComboOption[];
  dailyRandomCombo: WishComboOption | null;
  todayLabel: string;
  activeComboId: string | null;
  availableCount?: number;
  loading: boolean;
  onSelectCombo: (combo: WishComboOption) => void;
  onRerollDailyRandom: () => void;
  onSelectCustom: () => void;
}

function formatCompactValue(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  return `$${Math.round(value).toLocaleString()}`;
}

/** 奢華曜石展台卡扇（純展示實體卡圖，含地面倒影光暈與柔順展扇互動） */
function CardFanShowcase({
  cards,
  size = 'md',
}: {
  cards: WishCatalogCard[];
  size?: 'md' | 'sm';
}) {
  const preview = cards.slice(0, 3);
  const extraCount = Math.max(0, cards.length - 3);
  const count = preview.length;

  const cardSizeCls =
    size === 'sm'
      ? 'h-[48px] w-[34px] md:h-[60px] md:w-[43px]'
      : count >= 3
      ? 'h-[62px] w-[44px] sm:h-[74px] sm:w-[53px] md:h-[92px] md:w-[66px] xl:h-[100px] xl:w-[72px]'
      : 'h-[66px] w-[47px] sm:h-[78px] sm:w-[56px] md:h-[96px] md:w-[69px] xl:h-[104px] xl:w-[74px]';

  const getFanStyle = (idx: number) => {
    if (count === 1) {
      return 'z-20 [@media(hover:hover)]:group-hover:-translate-y-1 [@media(hover:hover)]:group-hover:scale-[1.04]';
    }
    if (count === 2) {
      return idx === 0
        ? 'z-10 -rotate-[6deg] translate-x-2 [@media(hover:hover)]:group-hover:-rotate-[9.5deg] [@media(hover:hover)]:group-hover:translate-x-1 [@media(hover:hover)]:group-hover:-translate-y-0.5'
        : 'z-20 rotate-[6deg] -translate-x-2 [@media(hover:hover)]:group-hover:rotate-[9.5deg] [@media(hover:hover)]:group-hover:-translate-x-1 [@media(hover:hover)]:group-hover:-translate-y-1';
    }
    if (idx === 0) {
      return 'z-10 -rotate-[9deg] translate-x-3.5 md:translate-x-4 translate-y-0.5 [@media(hover:hover)]:group-hover:-rotate-[13deg] [@media(hover:hover)]:group-hover:translate-x-2';
    }
    if (idx === 1) {
      return 'z-30 -translate-y-0.5 scale-[1.04] [@media(hover:hover)]:group-hover:-translate-y-1.5 [@media(hover:hover)]:group-hover:scale-[1.07]';
    }
    return 'z-20 rotate-[9deg] -translate-x-3.5 md:-translate-x-4 translate-y-0.5 [@media(hover:hover)]:group-hover:rotate-[13deg] [@media(hover:hover)]:group-hover:-translate-x-2';
  };

  return (
    <div className="relative flex items-center justify-center">
      {/* 展台底部真實投影 */}
      <div
        className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 h-2.5 w-[82%] rounded-full bg-black/80 blur-sm"
        aria-hidden="true"
      />
      {preview.map((card, idx) => (
        <div
          key={card.id}
          className={`relative ${cardSizeCls} rounded-md md:rounded-lg overflow-hidden border border-white/25 bg-[#050811] shadow-[0_8px_18px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] shrink-0 ${getFanStyle(
            idx
          )}`}
        >
          {card.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.imageUrl}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full flex items-center justify-center text-[8px] md:text-[10px] font-bold text-amber-200/70">
              CARD
            </div>
          )}
          {/* 卡面頂部微光斜射 */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.04] to-white/[0.16]" />
        </div>
      ))}

      {extraCount > 0 && (
        <span className="absolute -bottom-1 -right-1 z-40 rounded-full border border-amber-300/50 bg-[#0a0f1c]/95 px-1 md:px-1.5 py-[1px] text-[8.5px] md:text-[10px] font-black text-[#FDE68A] tabular-nums shadow-md">
          +{extraCount}
        </span>
      )}
    </div>
  );
}

interface CardPalette {
  surface: string;
  hoverSurface: string;
  topLine: string;
  stageBg: string;
  stageSpotlight: string;
  horizonLine: string;
  numberBadge: string;
  pillBadge: string;
}

const OFFICIAL_PALETTES: CardPalette[] = [
  // 01 冰鉑曜石（親民入門）
  {
    surface:
      'border-cyan-300/25 bg-gradient-to-br from-[#0e233a]/72 via-[#0a1426]/65 to-[#070b15]/70',
    hoverSurface:
      '[@media(hover:hover)]:hover:border-cyan-300/60 [@media(hover:hover)]:hover:from-[#122e4a]/80',
    topLine: 'via-cyan-300/75',
    stageBg: 'border-cyan-300/[0.12] bg-[#06111e]/55',
    stageSpotlight: 'radial-gradient(ellipse at 50% 58%, rgba(56,189,248,0.2) 0%, transparent 68%)',
    horizonLine: 'via-cyan-300/40',
    numberBadge:
      'bg-gradient-to-r from-cyan-100 via-cyan-300 to-sky-400 text-[#061722] shadow-[0_2px_8px_rgba(34,211,238,0.3)]',
    pillBadge: 'border-cyan-300/35 bg-cyan-400/[0.1] text-cyan-200',
  },
  // 02 皇家香檳金（平衡主力）
  {
    surface:
      'border-amber-300/35 bg-gradient-to-br from-[#281e0c]/75 via-[#13131e]/68 to-[#080c16]/72',
    hoverSurface:
      '[@media(hover:hover)]:hover:border-amber-300/70 [@media(hover:hover)]:hover:from-[#36270e]/82',
    topLine: 'via-[#FDE68A]/90',
    stageBg: 'border-amber-300/[0.15] bg-[#100d07]/55',
    stageSpotlight: 'radial-gradient(ellipse at 50% 58%, rgba(251,191,36,0.24) 0%, transparent 68%)',
    horizonLine: 'via-amber-300/45',
    numberBadge:
      'bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-[0_2px_10px_rgba(251,191,36,0.35)]',
    pillBadge: 'border-amber-300/40 bg-amber-400/[0.12] text-[#FDE68A]',
  },
  // 03 黑金紅寶（殿堂神卡）
  {
    surface:
      'border-rose-400/35 bg-gradient-to-br from-[#2f111f]/76 via-[#16101e]/68 to-[#090a15]/72',
    hoverSurface:
      '[@media(hover:hover)]:hover:border-rose-300/70 [@media(hover:hover)]:hover:from-[#3e1628]/82',
    topLine: 'via-rose-400/85',
    stageBg: 'border-rose-400/[0.14] bg-[#14080e]/55',
    stageSpotlight: 'radial-gradient(ellipse at 50% 58%, rgba(244,63,94,0.22) 0%, transparent 68%)',
    horizonLine: 'via-rose-400/45',
    numberBadge:
      'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-rose-400 text-[#1c060c] shadow-[0_2px_10px_rgba(244,63,94,0.32)]',
    pillBadge: 'border-rose-400/40 bg-rose-500/[0.12] text-rose-200',
  },
];

const POPULAR_PALETTES: CardPalette[] = [
  // 01 熔金琥珀（熱度冠軍）
  {
    surface:
      'border-amber-400/35 bg-gradient-to-br from-[#2d1a0a]/76 via-[#16121b]/68 to-[#090b15]/72',
    hoverSurface:
      '[@media(hover:hover)]:hover:border-amber-300/70 [@media(hover:hover)]:hover:from-[#3c220c]/82',
    topLine: 'via-amber-400/85',
    stageBg: 'border-amber-400/[0.14] bg-[#130d06]/55',
    stageSpotlight: 'radial-gradient(ellipse at 50% 58%, rgba(245,158,11,0.22) 0%, transparent 68%)',
    horizonLine: 'via-amber-400/40',
    numberBadge: 'border border-amber-300/50 bg-amber-400/20 text-[#FDE68A]',
    pillBadge: 'border-amber-300/40 bg-amber-400/[0.12] text-[#FDE68A]',
  },
  // 02 祖母綠曜石（爆擊黑馬）
  {
    surface:
      'border-emerald-400/30 bg-gradient-to-br from-[#0b2720]/74 via-[#0c1620]/68 to-[#070c15]/72',
    hoverSurface:
      '[@media(hover:hover)]:hover:border-emerald-300/65 [@media(hover:hover)]:hover:from-[#0e342a]/82',
    topLine: 'via-emerald-400/80',
    stageBg: 'border-emerald-400/[0.13] bg-[#061410]/55',
    stageSpotlight: 'radial-gradient(ellipse at 50% 58%, rgba(16,185,129,0.2) 0%, transparent 68%)',
    horizonLine: 'via-emerald-400/40',
    numberBadge: 'border border-emerald-300/45 bg-emerald-400/15 text-emerald-200',
    pillBadge: 'border-emerald-400/35 bg-emerald-500/[0.1] text-emerald-200',
  },
  // 03 深邃藍寶曜石（藏家回購）
  {
    surface:
      'border-indigo-300/30 bg-gradient-to-br from-[#161e3c]/76 via-[#0f1428]/68 to-[#080c16]/72',
    hoverSurface:
      '[@media(hover:hover)]:hover:border-indigo-300/65 [@media(hover:hover)]:hover:from-[#1d284f]/82',
    topLine: 'via-indigo-300/80',
    stageBg: 'border-indigo-300/[0.13] bg-[#090d1e]/55',
    stageSpotlight: 'radial-gradient(ellipse at 50% 58%, rgba(129,140,248,0.2) 0%, transparent 68%)',
    horizonLine: 'via-indigo-300/40',
    numberBadge: 'border border-indigo-300/45 bg-indigo-400/15 text-indigo-200',
    pillBadge: 'border-indigo-300/35 bg-indigo-400/[0.1] text-indigo-200',
  },
];

function ComboOptionCard({
  index,
  combo,
  isActive,
  accent,
  difficulty,
  onSelect,
}: {
  index: number;
  combo: WishComboOption;
  isActive: boolean;
  accent: 'gold' | 'popular';
  difficulty: WishDifficulty;
  onSelect: () => void;
}) {
  const numberLabel = String(index + 1).padStart(2, '0');
  const palette =
    accent === 'gold'
      ? OFFICIAL_PALETTES[index % OFFICIAL_PALETTES.length]
      : POPULAR_PALETTES[index % POPULAR_PALETTES.length];
  const maxCardValue = combo.cards.reduce((m, c) => Math.max(m, Number(c.value || 0)), 0);
  const advProbBadge =
    difficulty === 'advanced' && combo.customProbs && combo.cards.length === 2
      ? `${combo.customProbs[combo.cards[0].id] ?? 50}/${combo.customProbs[combo.cards[1].id] ?? 50}`
      : null;
  const advProbBadgeDesktop =
    difficulty === 'advanced' && combo.customProbs && combo.cards.length === 2
      ? `${combo.customProbs[combo.cards[0].id] ?? 50}% / ${combo.customProbs[combo.cards[1].id] ?? 50}%`
      : null;
  const mobilePillText = advProbBadge || combo.badgeText;
  const desktopPillText = advProbBadgeDesktop || combo.badgeText;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative w-full text-left rounded-xl md:rounded-2xl border p-1.5 sm:p-2 md:px-3 md:py-2.5 backdrop-blur-md transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] cursor-pointer overflow-hidden flex flex-col justify-between ${
        isActive
          ? 'border-amber-300/80 bg-gradient-to-br from-amber-400/[0.22] via-[#13182b]/80 to-[#080d18]/80 shadow-[inset_0_1px_0_rgba(253,230,138,0.35),0_12px_30px_rgba(251,191,36,0.22)]'
          : `${palette.surface} ${palette.hoverSurface} shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_24px_rgba(0,0,0,0.48)] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_16px_34px_rgba(0,0,0,0.68)]`
      }`}
    >
      {/* 頂部細緻分級光線邊條 */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${
          isActive ? 'via-[#FDE68A]' : palette.topLine
        } to-transparent opacity-80 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-200`}
      />

      {/* 頂部標題列 */}
      <div className="flex items-center justify-between gap-1 md:gap-2 mb-1.5 md:mb-2">
        <div className="flex items-center gap-1 md:gap-1.5 min-w-0">
          <span
            className={`hidden md:inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[10px] font-black font-mono tabular-nums shrink-0 ${palette.numberBadge}`}
          >
            {numberLabel}
          </span>
          <h3 className="text-[10.5px] sm:text-xs md:text-sm font-black tracking-tight text-white truncate [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors w-full text-center md:text-left">
            {combo.name}
          </h3>
        </div>
        {isActive ? (
          <span className="hidden md:inline-flex items-center gap-0.5 shrink-0 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2 py-0.5 text-[10px] font-black text-[#120d02]">
            <Check className="h-3 w-3 stroke-[3]" />
            <span>已套用</span>
          </span>
        ) : (
          desktopPillText && (
            <span
              className={`hidden md:inline-flex items-center gap-1 shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap tabular-nums ${palette.pillBadge}`}
            >
              {desktopPillText}
            </span>
          )
        )}
      </div>

      {/* 中央奢華光學展台（對應各卡片專屬金屬底色光暈＋純卡圖） */}
      <div
        className={`relative rounded-lg md:rounded-xl border ${palette.stageBg} pt-2 pb-3 px-1 md:pt-2.5 md:pb-3.5 md:px-2 flex items-center justify-center min-h-[84px] sm:min-h-[98px] md:min-h-[116px] xl:min-h-[124px] overflow-hidden`}
      >
        {/* 手機版右上角微型徽章／勾選 */}
        {isActive ? (
          <span className="md:hidden absolute top-1 right-1 z-40 inline-flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 text-[#120d02] shadow">
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          </span>
        ) : (
          mobilePillText && (
            <span
              className={`md:hidden absolute top-1 right-1 z-40 rounded-full border px-1.5 py-[1px] text-[8.5px] font-bold leading-tight tabular-nums backdrop-blur-md ${palette.pillBadge}`}
            >
              {mobilePillText}
            </span>
          )
        )}

        {/* 對應色系柔和背光聚光燈 */}
        <div
          className="pointer-events-none absolute inset-0 opacity-75 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-200"
          style={{ background: palette.stageSpotlight }}
        />

        {/* 展台水平微光地平線 */}
        <div
          className={`pointer-events-none absolute inset-x-4 bottom-2 h-[1px] bg-gradient-to-r from-transparent ${palette.horizonLine} to-transparent`}
          aria-hidden="true"
        />

        <CardFanShowcase cards={combo.cards} size="md" />

        {/* 最大賞價值微標 */}
        {maxCardValue > 0 && (
          <span className="hidden sm:inline-flex items-center gap-0.5 absolute bottom-1 right-1.5 z-40 rounded-full border border-white/[0.12] bg-[#060a14]/90 px-1.5 py-[1px] text-[9.5px] font-bold text-slate-300 tabular-nums backdrop-blur-md">
            <span className="text-amber-300/85">最高</span>
            <span className="text-white font-mono">{formatCompactValue(maxCardValue)}</span>
          </span>
        )}
      </div>

      {/* 底部單抽價格與直覺行動膠囊 */}
      <div className="mt-1.5 md:mt-2 flex items-center justify-center md:justify-between gap-1 md:gap-2">
        <div className="flex items-baseline gap-0.5 md:gap-1 font-mono tabular-nums whitespace-nowrap">
          <span className="text-xs sm:text-sm md:text-lg font-black text-[#FDE68A] drop-shadow-[0_1px_8px_rgba(253,230,138,0.2)]">
            {combo.price.toLocaleString()}
          </span>
          <span className="text-[9px] md:text-[11px] font-bold text-cyan-300">💎/抽</span>
        </div>
        <span
          className={`hidden md:inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[11px] font-black transition-[background-color,border-color,color,transform] duration-150 ${
            isActive
              ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_3px_10px_rgba(251,191,36,0.28)]'
              : 'border border-white/10 bg-white/[0.04] text-slate-200 [@media(hover:hover)]:group-hover:border-amber-300/60 [@media(hover:hover)]:group-hover:bg-gradient-to-r [@media(hover:hover)]:group-hover:from-[#FDE68A] [@media(hover:hover)]:group-hover:via-amber-300 [@media(hover:hover)]:group-hover:to-amber-400 [@media(hover:hover)]:group-hover:text-[#120d02]'
          }`}
        >
          <span>{isActive ? '已選擇' : '選擇'}</span>
          <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-x-0.5" />
        </span>
      </div>
    </button>
  );
}

export function WishComboSelector({
  difficulty,
  sportFilter,
  sportFilters,
  onChangeSport,
  officialCombos,
  popularCombos,
  dailyRandomCombo,
  todayLabel,
  activeComboId,
  availableCount,
  loading,
  onSelectCombo,
  onRerollDailyRandom,
  onSelectCustom,
}: WishComboSelectorProps) {
  const [rerollSpinning, setRerollSpinning] = useState(false);

  const handleRerollClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRerollSpinning(true);
    onRerollDailyRandom();
    window.setTimeout(() => setRerollSpinning(false), 260);
  };

  const dailyMaxVal = dailyRandomCombo
    ? dailyRandomCombo.cards.reduce((m, c) => Math.max(m, Number(c.value || 0)), 0)
    : 0;

  return (
    <section className="mx-auto max-w-7xl px-2.5 sm:px-4 pt-1.5 md:pt-2 pb-4 md:pb-5">
      {/* 無外框沉浸式排版：背景星空與流星直接穿透融合 */}
      <div className="relative space-y-2.5 md:space-y-3">
        {/* 極簡單排標題列 + 曜石深槽運動分類切換器 */}
        <div className="relative flex items-center justify-between gap-2 pb-2 md:pb-2.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <span className="w-[3px] h-5 sm:h-6 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600 shrink-0 shadow-[0_0_10px_rgba(253,230,138,0.5)]" />
            <h2 className="text-sm sm:text-base md:text-lg font-black tracking-wide text-white whitespace-nowrap">
              選擇組合
            </h2>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 rounded-full border border-white/[0.08] bg-black/50 p-0.5 overflow-x-auto no-scrollbar shadow-[inset_0_1px_3px_rgba(0,0,0,0.75)]">
            {sportFilters.map((sp) => {
              const active = sportFilter === sp.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => onChangeSport(sp.id)}
                  className={`shrink-0 rounded-full px-2.5 py-1 md:px-3 md:py-1 text-[11px] md:text-xs font-bold transition-[background-color,color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.96] cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] shadow-[0_2px_10px_rgba(251,191,36,0.32)]'
                      : 'text-slate-300 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/[0.05]'
                  }`}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 md:gap-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-32 md:h-44 rounded-xl md:rounded-2xl border border-white/[0.08] bg-white/[0.03] animate-pulse"
                />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5 md:gap-3">
              {[4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-32 md:h-44 rounded-xl md:rounded-2xl border border-white/[0.08] bg-white/[0.03] animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* 1. 官方推薦組合 */}
            {officialCombos.length > 0 && (
              <div className="space-y-1.5 md:space-y-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-5 w-5 md:h-6 md:w-6 items-center justify-center rounded-md border border-amber-300/35 bg-gradient-to-b from-amber-300/20 to-amber-500/5 text-[#FDE68A] shrink-0">
                    <Sparkles className="h-3 w-3 md:h-3.5 md:w-3.5" />
                  </div>
                  <h3 className="text-xs md:text-sm font-black tracking-wide text-[#FDE68A] shrink-0">
                    官方推薦組合
                  </h3>
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-amber-300/25 via-white/[0.06] to-transparent" />
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 md:gap-3">
                  {officialCombos.slice(0, 3).map((combo, idx) => (
                    <ComboOptionCard
                      key={combo.id}
                      index={idx}
                      combo={combo}
                      isActive={activeComboId === combo.id}
                      accent="gold"
                      difficulty={difficulty}
                      onSelect={() => onSelectCombo(combo)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 2. 玩家熱門組合 */}
            {popularCombos.length > 0 && (
              <div className="space-y-1.5 md:space-y-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-5 w-5 md:h-6 md:w-6 items-center justify-center rounded-md border border-white/15 bg-white/[0.05] text-amber-300 shrink-0">
                    <Flame className="h-3 w-3 md:h-3.5 md:w-3.5" />
                  </div>
                  <h3 className="text-xs md:text-sm font-black tracking-wide text-slate-100 shrink-0">
                    玩家熱門組合
                  </h3>
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-white/[0.12] via-white/[0.05] to-transparent" />
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 md:gap-3">
                  {popularCombos.slice(0, 3).map((combo, idx) => (
                    <ComboOptionCard
                      key={combo.id}
                      index={idx}
                      combo={combo}
                      isActive={activeComboId === combo.id}
                      accent="popular"
                      difficulty={difficulty}
                      onSelect={() => onSelectCombo(combo)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 3. 今日隨機組合 + 4. 自己來好了 */}
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5 md:gap-3 pt-0.5">
              {/* 今日隨機組合 */}
              {dailyRandomCombo && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectCombo(dailyRandomCombo)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCombo(dailyRandomCombo);
                    }
                  }}
                  className={`group relative rounded-xl md:rounded-2xl border p-2.5 md:px-4 md:py-2.5 backdrop-blur-md transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-3 overflow-hidden ${
                    activeComboId === dailyRandomCombo.id
                      ? 'border-amber-300/80 bg-gradient-to-r from-[#36260c]/85 via-[#181622]/78 to-[#0a0e19]/75 shadow-[inset_0_1px_0_rgba(253,230,138,0.32),0_12px_32px_rgba(251,191,36,0.2)]'
                      : 'border-amber-300/40 bg-gradient-to-r from-[#2c1f0b]/78 via-[#14141f]/70 to-[#090d17]/70 shadow-[inset_0_1px_0_rgba(253,230,138,0.18),0_10px_24px_rgba(0,0,0,0.48)] [@media(hover:hover)]:hover:border-amber-300/70 [@media(hover:hover)]:hover:from-[#38270d]/85 [@media(hover:hover)]:hover:-translate-y-0.5'
                  }`}
                >
                  {/* 手機版頂列 */}
                  <div className="flex md:hidden items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-black text-[#FDE68A] truncate">
                      <Dices className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">今日隨機</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleRerollClick}
                      className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-black/55 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-200 active:scale-[0.95] shrink-0 cursor-pointer"
                      title="換一組"
                    >
                      <RefreshCw
                        className={`h-2.5 w-2.5 transition-transform duration-200 ${
                          rerollSpinning ? 'rotate-180' : ''
                        }`}
                      />
                      <span>換</span>
                    </button>
                  </div>

                  {/* 卡片與金額 */}
                  <div className="flex items-center gap-2 md:gap-3 min-w-0">
                    <div
                      key={dailyRandomCombo.id}
                      className="rounded-lg border border-white/[0.08] bg-black/50 px-2 py-1 md:px-2.5 md:py-1 shrink-0 transition-transform duration-200"
                    >
                      <CardFanShowcase cards={dailyRandomCombo.cards} size="sm" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="hidden md:flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-sm font-black text-[#FDE68A]">
                          <Dices className="h-3.5 w-3.5 shrink-0" />
                          <span>今日隨機組合</span>
                        </span>
                        <span className="rounded-full border border-amber-300/30 bg-black/45 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200 tabular-nums">
                          {todayLabel}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-1.5 flex-wrap font-mono tabular-nums">
                        <span className="whitespace-nowrap">
                          <span className="text-sm md:text-lg font-black text-white">
                            {dailyRandomCombo.price.toLocaleString()}
                          </span>
                          <span className="ml-0.5 text-[9.5px] md:text-[11px] font-bold text-cyan-300">
                            💎/抽
                          </span>
                        </span>
                        {dailyMaxVal > 0 && (
                          <span className="hidden lg:inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400">
                            <span>·</span>
                            <span className="text-amber-300/80">最高</span>
                            <span className="text-slate-200">{formatCompactValue(dailyMaxVal)}</span>
                          </span>
                        )}
                      </div>
                      <span className="md:hidden inline-flex items-center gap-0.5 text-[9.5px] font-bold text-amber-200/90">
                        <span>點此套用</span>
                        <ArrowDown className="h-2.5 w-2.5" />
                      </span>
                    </div>
                  </div>

                  {/* 桌機版右側並排操作 */}
                  <div className="hidden md:flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRerollClick}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 [@media(hover:hover)]:hover:border-amber-300/55 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.96] transition-[border-color,color,transform] duration-150 cursor-pointer"
                      title="換一組隨機組合"
                    >
                      <RefreshCw
                        className={`h-3 w-3 transition-transform duration-200 ${
                          rerollSpinning ? 'rotate-180' : ''
                        }`}
                      />
                      <span>換一組</span>
                    </button>
                    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-3 py-1.5 text-[11px] font-black text-[#120d02] shadow-[0_4px_14px_rgba(251,191,36,0.28)]">
                      <span>選擇</span>
                      <ArrowDown className="h-3 w-3 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-y-0.5" />
                    </span>
                  </div>
                </div>
              )}

              {/* 自己來好了 */}
              <button
                type="button"
                onClick={onSelectCustom}
                className={`group relative rounded-xl md:rounded-2xl border border-slate-300/20 bg-gradient-to-r from-[#182238]/76 via-[#0f1628]/70 to-[#080c16]/72 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_24px_rgba(0,0,0,0.48)] [@media(hover:hover)]:hover:border-amber-300/55 [@media(hover:hover)]:hover:from-[#1f2c46]/82 [@media(hover:hover)]:hover:-translate-y-0.5 active:scale-[0.985] p-2.5 md:px-4 md:py-2.5 transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-3 text-left ${
                  !dailyRandomCombo ? 'col-span-2' : ''
                }`}
              >
                <div className="flex items-center gap-2 md:gap-3 min-w-0">
                  <div className="flex h-8 w-8 md:h-11 md:w-11 items-center justify-center rounded-lg md:rounded-xl border border-white/12 bg-black/50 text-[#FDE68A] shrink-0 [@media(hover:hover)]:group-hover:border-amber-300/50 transition-colors">
                    <SlidersHorizontal className="h-4 w-4 md:h-5 md:w-5" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-xs md:text-base font-black text-white [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors truncate">
                      自己來好了
                    </h3>
                    <p className="text-[9.5px] md:text-xs text-slate-400 truncate tabular-nums">
                      {typeof availableCount === 'number' && availableCount > 0
                        ? `自由挑卡・${availableCount} 張現貨可選`
                        : '自由挑卡・自訂金額'}
                    </p>
                  </div>
                </div>
                <span className="w-full md:w-auto shrink-0 inline-flex items-center justify-center gap-1 md:gap-1.5 rounded-lg md:rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 px-2.5 py-1.5 md:px-3.5 md:py-2 text-[11px] md:text-xs font-black text-[#120d02] shadow-[0_4px_14px_rgba(251,191,36,0.26)] [@media(hover:hover)]:group-hover:brightness-105 transition">
                  <span>自由挑卡</span>
                  <ArrowDown className="h-3 w-3 md:h-3.5 md:w-3.5 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-y-0.5" />
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
