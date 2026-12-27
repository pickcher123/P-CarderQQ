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

/** 無內框曜石光學卡扇（大圖主視覺、柔順懸浮展扇、真實投影） */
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
      ? 'h-[50px] w-[36px] md:h-[60px] md:w-[43px]'
      : count >= 3
      ? 'h-[72px] w-[52px] sm:h-[82px] sm:w-[59px] lg:h-[106px] lg:w-[76px] xl:h-[114px] xl:w-[82px]'
      : 'h-[76px] w-[55px] sm:h-[86px] sm:w-[62px] lg:h-[112px] lg:w-[80px] xl:h-[120px] xl:w-[86px]';

  const getFanStyle = (idx: number) => {
    if (count === 1) {
      return 'z-20 [@media(hover:hover)]:group-hover:-translate-y-1.5 [@media(hover:hover)]:group-hover:scale-[1.04]';
    }
    if (count === 2) {
      return idx === 0
        ? 'z-10 -rotate-[6deg] translate-x-2 [@media(hover:hover)]:group-hover:-rotate-[10deg] [@media(hover:hover)]:group-hover:translate-x-1 [@media(hover:hover)]:group-hover:-translate-y-1'
        : 'z-20 rotate-[6deg] -translate-x-2 [@media(hover:hover)]:group-hover:rotate-[10deg] [@media(hover:hover)]:group-hover:-translate-x-1 [@media(hover:hover)]:group-hover:-translate-y-1.5';
    }
    if (idx === 0) {
      return 'z-10 -rotate-[9deg] translate-x-3.5 lg:translate-x-4 translate-y-1 [@media(hover:hover)]:group-hover:-rotate-[13deg] [@media(hover:hover)]:group-hover:translate-x-2';
    }
    if (idx === 1) {
      return 'z-30 -translate-y-0.5 scale-[1.04] [@media(hover:hover)]:group-hover:-translate-y-2 [@media(hover:hover)]:group-hover:scale-[1.07]';
    }
    return 'z-20 rotate-[9deg] -translate-x-3.5 lg:-translate-x-4 translate-y-1 [@media(hover:hover)]:group-hover:rotate-[13deg] [@media(hover:hover)]:group-hover:-translate-x-2';
  };

  return (
    <div className="relative flex items-center justify-center">
      {/* 展台底部真實投影 */}
      <div
        className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 h-3 w-[84%] rounded-full bg-black/85 blur-md"
        aria-hidden="true"
      />
      {preview.map((card, idx) => (
        <div
          key={card.id}
          className={`relative ${cardSizeCls} rounded-lg overflow-hidden border border-white/25 bg-[#050811] shadow-[0_12px_24px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-out-expo shrink-0 ${getFanStyle(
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
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.04] to-white/[0.18]" />
        </div>
      ))}

      {extraCount > 0 && (
        <span className="absolute -bottom-1 -right-1 z-40 rounded-full border border-amber-300/50 bg-[#0a0f1c]/95 px-1.5 py-[1px] text-[9px] md:text-[10px] font-black text-[#FDE68A] tabular-nums shadow-md">
          +{extraCount}
        </span>
      )}
    </div>
  );
}

/** 統一暗黑曜石 × 香檳金克制光影系統（不混雜多種飽和色塊） */
function getCardAccent(accent: 'gold' | 'popular', index: number) {
  if (accent === 'gold' && index === 0) {
    return {
      topLine: 'via-cyan-300/55',
      spotlight: 'radial-gradient(ellipse at 50% 52%, rgba(56,189,248,0.14) 0%, transparent 66%)',
      pill: 'border-cyan-300/30 bg-cyan-400/[0.08] text-cyan-200',
    };
  }
  return {
    topLine: 'via-[#FDE68A]/70',
    spotlight: 'radial-gradient(ellipse at 50% 52%, rgba(251,191,36,0.14) 0%, transparent 66%)',
    pill: 'border-amber-300/35 bg-amber-400/[0.1] text-[#FDE68A]',
  };
}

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
  const tone = getCardAccent(accent, index);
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
      className={`group relative w-full h-full text-left rounded-2xl border p-3 lg:px-4 lg:py-3.5 backdrop-blur-xl transition-[transform,border-color,background-color,box-shadow] duration-200 ease-out-expo active:scale-[0.985] cursor-pointer overflow-hidden flex flex-col justify-between ${
        isActive
          ? 'border-amber-300/75 bg-gradient-to-b from-amber-400/[0.15] via-[#101627]/88 to-[#090d18]/92 shadow-[inset_0_1px_0_rgba(255,251,235,0.3),0_14px_34px_rgba(245,158,11,0.18)]'
          : 'border-white/[0.09] bg-[#0a0f1c]/75 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:bg-[#0e1526]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_rgba(0,0,0,0.48)] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-[inset_0_1px_0_rgba(253,230,138,0.16),0_18px_36px_rgba(0,0,0,0.65)]'
      }`}
    >
      {/* 頂部細微光線邊條 */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${
          isActive ? 'via-[#FDE68A]' : tone.topLine
        } to-transparent opacity-65 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-200`}
      />

      {/* 頂部：簡潔組合名 ＋ 單一核心標籤（去除多餘 01/02 序號） */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <h3 className="text-xs sm:text-[13px] lg:text-sm font-black tracking-tight text-white truncate [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors">
          {combo.name}
        </h3>
        {isActive ? (
          <span className="inline-flex items-center gap-0.5 shrink-0 rounded-full bg-gradient-to-r from-[#FDE68A] to-amber-400 px-2 py-0.5 text-[9.5px] lg:text-[10px] font-black text-[#120d02]">
            <Check className="h-2.5 w-2.5 lg:h-3 lg:w-3 stroke-[3]" />
            <span className="hidden sm:inline">已套用</span>
          </span>
        ) : (
          (mobilePillText || desktopPillText) && (
            <span
              className={`inline-flex items-center shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] lg:text-[10px] font-bold whitespace-nowrap tabular-nums ${tone.pill}`}
            >
              <span className="lg:hidden">{mobilePillText}</span>
              <span className="hidden lg:inline">{desktopPillText}</span>
            </span>
          )
        )}
      </div>

      {/* 中央無框光學展台（移除框中框，卡片更大更聚焦） */}
      <div className="relative flex-1 flex items-center justify-center py-3 lg:py-4 min-h-[104px] sm:min-h-[114px] lg:min-h-[136px]">
        <div
          className="pointer-events-none absolute inset-0 opacity-75 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-200"
          style={{ background: tone.spotlight }}
        />
        <CardFanShowcase cards={combo.cards} size="md" />
      </div>

      {/* 底部：價格＋最高大獎價值（清楚對比，不遮卡片）＋統一風格選擇按鈕 */}
      <div className="relative z-10 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
        <div className="min-w-0 flex flex-col">
          <div className="flex items-baseline gap-1 font-mono tabular-nums whitespace-nowrap">
            <span className="text-sm lg:text-lg font-black text-[#FDE68A] leading-none">
              {combo.price.toLocaleString()}
            </span>
            <span className="text-[9.5px] lg:text-[11px] font-bold text-cyan-300">💎/抽</span>
          </div>
          {maxCardValue > 0 && (
            <span className="hidden sm:inline-block mt-0.5 text-[10px] font-medium text-slate-400 tabular-nums whitespace-nowrap">
              最高 <span className="text-slate-200 font-mono font-semibold">{formatCompactValue(maxCardValue)}</span>
            </span>
          )}
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-0.5 rounded-full px-2.5 lg:px-3 py-1 text-[10.5px] lg:text-[11px] font-black transition-[background-color,border-color,color,transform] duration-150 ${
            isActive
              ? 'bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-[0_4px_12px_rgba(251,191,36,0.28)]'
              : 'border border-white/[0.12] bg-white/[0.04] text-slate-200 [@media(hover:hover)]:group-hover:border-amber-300/60 [@media(hover:hover)]:group-hover:bg-gradient-to-r [@media(hover:hover)]:group-hover:from-[#FFF3C4] [@media(hover:hover)]:group-hover:via-[#FDE68A] [@media(hover:hover)]:group-hover:to-amber-400 [@media(hover:hover)]:group-hover:text-[#120d02]'
          }`}
        >
          <span>{isActive ? '已選擇' : '選擇'}</span>
          <ChevronRight className="h-3 w-3 lg:h-3.5 lg:w-3.5 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-x-0.5" />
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
  const dailyAdvProb =
    dailyRandomCombo &&
    difficulty === 'advanced' &&
    dailyRandomCombo.customProbs &&
    dailyRandomCombo.cards.length === 2
      ? `${dailyRandomCombo.customProbs[dailyRandomCombo.cards[0].id] ?? 50}% / ${
          dailyRandomCombo.customProbs[dailyRandomCombo.cards[1].id] ?? 50
        }%`
      : null;

  return (
    <section className="mx-auto max-w-7xl px-2.5 sm:px-4 pt-1.5 md:pt-2 pb-4 md:pb-5">
      <div className="relative space-y-3 md:space-y-3.5">
        {/* 頂部標題列 + 曜石深槽運動分類切換器 */}
        <div className="relative flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-[3px] h-5 sm:h-6 rounded-full bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-amber-600 shrink-0 shadow-[0_0_10px_rgba(253,230,138,0.45)]" />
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
                  className={`shrink-0 rounded-full px-2.5 py-1 md:px-3 md:py-1 text-[11px] md:text-xs font-bold transition-[background-color,color,box-shadow,transform] duration-150 ease-out-expo active:scale-[0.96] cursor-pointer ${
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
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4">
            {[1, 2, 3].map((col) => (
              <div key={col} className="grid grid-cols-2 lg:grid-cols-1 gap-2.5 lg:gap-3.5">
                <div className="h-40 lg:h-52 rounded-2xl border border-white/[0.08] bg-white/[0.03] animate-pulse" />
                <div className="h-40 lg:h-52 rounded-2xl border border-white/[0.08] bg-white/[0.03] animate-pulse" />
              </div>
            ))}
          </div>
        ) : (
          /* 電腦版三直行對稱呈現（官方推薦｜玩家熱門｜隨機與自由組包）；手機維持兩欄＋單欄橫條 */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 lg:gap-4 lg:items-stretch">
            {/* 直行 1：官方推薦組合 */}
            {officialCombos.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2 px-0.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#FDE68A] shrink-0" />
                  <h3 className="text-xs md:text-sm font-black tracking-wide text-[#FDE68A] shrink-0">
                    官方推薦
                  </h3>
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-amber-300/25 via-white/[0.05] to-transparent" />
                </div>
                <div className="flex-1 grid grid-cols-2 lg:grid-cols-1 lg:grid-rows-2 gap-2.5 lg:gap-3.5">
                  {officialCombos.slice(0, 2).map((combo, idx) => (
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

            {/* 直行 2：玩家熱門組合 */}
            {popularCombos.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2 px-0.5">
                  <Flame className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                  <h3 className="text-xs md:text-sm font-black tracking-wide text-slate-100 shrink-0">
                    玩家熱門
                  </h3>
                  <div className="h-[1px] flex-1 bg-gradient-to-r from-white/[0.12] via-white/[0.05] to-transparent" />
                </div>
                <div className="flex-1 grid grid-cols-2 lg:grid-cols-1 lg:grid-rows-2 gap-2.5 lg:gap-3.5">
                  {popularCombos.slice(0, 2).map((combo, idx) => (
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

            {/* 直行 3：隨機與自由組包 */}
            <div className="flex flex-col gap-2.5">
              <div className="hidden lg:flex items-center gap-2 px-0.5">
                <Dices className="h-3.5 w-3.5 text-[#FDE68A] shrink-0" />
                <h3 className="text-sm font-black tracking-wide text-slate-100 shrink-0">
                  隨機與自選
                </h3>
                <div className="h-[1px] flex-1 bg-gradient-to-r from-white/[0.12] via-white/[0.05] to-transparent" />
              </div>

              <div className="flex-1 grid grid-cols-1 lg:grid-rows-2 gap-2.5 lg:gap-3.5">
                {/* 上卡：今日隨機組合（與左中兩欄完全統一卡片語彙，無框中框） */}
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
                    className={`group relative w-full h-full rounded-2xl border p-3 lg:px-4 lg:py-3.5 backdrop-blur-xl transition-[transform,border-color,background-color,box-shadow] duration-200 ease-out-expo active:scale-[0.985] cursor-pointer flex flex-row lg:flex-col items-center lg:items-stretch justify-between gap-2.5 lg:gap-0 overflow-hidden ${
                      activeComboId === dailyRandomCombo.id
                        ? 'border-amber-300/75 bg-gradient-to-b from-amber-400/[0.15] via-[#101627]/88 to-[#090d18]/92 shadow-[inset_0_1px_0_rgba(255,251,235,0.3),0_14px_34px_rgba(245,158,11,0.18)]'
                        : 'border-white/[0.09] bg-[#0a0f1c]/75 [@media(hover:hover)]:hover:border-amber-300/45 [@media(hover:hover)]:hover:bg-[#0e1526]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_rgba(0,0,0,0.48)] [@media(hover:hover)]:hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent opacity-70" />

                    {/* 電腦版頂部標題列 */}
                    <div className="hidden lg:flex relative z-10 items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="text-sm font-black tracking-tight text-white truncate [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors">
                          今日隨機組合
                        </h3>
                        <span className="text-[10px] font-mono font-bold text-slate-400 tabular-nums shrink-0">
                          {todayLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRerollClick}
                        className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-bold text-slate-200 [@media(hover:hover)]:hover:border-amber-300/55 [@media(hover:hover)]:hover:text-[#FDE68A] active:scale-[0.95] transition cursor-pointer shrink-0"
                        title="換一組隨機組合"
                      >
                        <RefreshCw
                          className={`h-2.5 w-2.5 transition-transform duration-200 ${
                            rerollSpinning ? 'rotate-180' : ''
                          }`}
                        />
                        <span>換一組</span>
                      </button>
                    </div>

                    {/* 電腦版無框光學展台 */}
                    <div
                      key={dailyRandomCombo.id}
                      className="hidden lg:flex relative flex-1 items-center justify-center py-4 min-h-[136px]"
                    >
                      <div
                        className="pointer-events-none absolute inset-0 opacity-75 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-200"
                        style={{ background: 'radial-gradient(ellipse at 50% 52%, rgba(251,191,36,0.14) 0%, transparent 66%)' }}
                      />
                      <CardFanShowcase cards={dailyRandomCombo.cards} size="md" />
                    </div>

                    {/* 電腦版底部價格與統一風格選擇鈕 */}
                    <div className="hidden lg:flex relative z-10 pt-2 border-t border-white/[0.06] items-center justify-between gap-2">
                      <div className="min-w-0 flex flex-col">
                        <div className="flex items-baseline gap-1 font-mono tabular-nums whitespace-nowrap">
                          <span className="text-lg font-black text-[#FDE68A] leading-none">
                            {dailyRandomCombo.price.toLocaleString()}
                          </span>
                          <span className="text-[11px] font-bold text-cyan-300">💎/抽</span>
                        </div>
                        <span className="mt-0.5 text-[10px] font-medium text-slate-400 tabular-nums whitespace-nowrap">
                          {dailyAdvProb ? (
                            <>機率 <span className="text-amber-200 font-mono font-semibold">{dailyAdvProb}</span></>
                          ) : dailyMaxVal > 0 ? (
                            <>最高 <span className="text-slate-200 font-mono font-semibold">{formatCompactValue(dailyMaxVal)}</span></>
                          ) : null}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-0.5 rounded-full px-3 py-1 text-[11px] font-black transition-[background-color,border-color,color,transform] duration-150 ${
                          activeComboId === dailyRandomCombo.id
                            ? 'bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] shadow-[0_4px_12px_rgba(251,191,36,0.28)]'
                            : 'border border-white/[0.12] bg-white/[0.04] text-slate-200 [@media(hover:hover)]:group-hover:border-amber-300/60 [@media(hover:hover)]:group-hover:bg-gradient-to-r [@media(hover:hover)]:group-hover:from-[#FFF3C4] [@media(hover:hover)]:group-hover:via-[#FDE68A] [@media(hover:hover)]:group-hover:to-amber-400 [@media(hover:hover)]:group-hover:text-[#120d02]'
                        }`}
                      >
                        <span>{activeComboId === dailyRandomCombo.id ? '已選擇' : '選擇'}</span>
                        <ChevronRight className="h-3.5 w-3.5 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-x-0.5" />
                      </span>
                    </div>

                    {/* 手機／平板端精簡橫條 */}
                    <div className="flex lg:hidden items-center gap-2.5 min-w-0">
                      <div key={`m-${dailyRandomCombo.id}`} className="shrink-0 py-0.5 px-1">
                        <CardFanShowcase cards={dailyRandomCombo.cards} size="sm" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <span className="inline-flex items-center gap-1 text-xs font-black text-white whitespace-nowrap">
                          <Dices className="h-3.5 w-3.5 text-[#FDE68A] shrink-0" />
                          <span>今日隨機組合</span>
                        </span>
                        <div className="flex items-baseline gap-1 font-mono tabular-nums whitespace-nowrap">
                          <span className="text-sm font-black text-[#FDE68A]">
                            {dailyRandomCombo.price.toLocaleString()}
                          </span>
                          <span className="text-[10px] font-bold text-cyan-300">💎/抽</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleRerollClick}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold text-slate-200 active:scale-[0.96] transition cursor-pointer whitespace-nowrap"
                        title="換一組隨機組合"
                      >
                        <RefreshCw
                          className={`h-3 w-3 transition-transform duration-200 ${
                            rerollSpinning ? 'rotate-180' : ''
                          }`}
                        />
                        <span>換</span>
                      </button>
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/45 bg-amber-400/15 px-3 py-1.5 text-[11px] font-black text-[#FDE68A] whitespace-nowrap">
                        <span>選擇</span>
                        <ChevronRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                )}

                {/* 下卡：自己來好了（克制虛線曜石自訂槽，不搶主推組合視覺焦點） */}
                <button
                  type="button"
                  onClick={onSelectCustom}
                  className={`group relative w-full h-full rounded-2xl border border-dashed border-white/[0.16] bg-white/[0.02] [@media(hover:hover)]:hover:border-amber-300/55 [@media(hover:hover)]:hover:bg-amber-400/[0.05] [@media(hover:hover)]:hover:-translate-y-0.5 active:scale-[0.985] backdrop-blur-md px-3.5 py-3 lg:px-5 lg:py-5 transition-[transform,border-color,background-color] duration-200 ease-out-expo cursor-pointer flex flex-row lg:flex-col items-center justify-between lg:justify-center gap-3 lg:gap-4 text-left lg:text-center overflow-hidden ${
                    !dailyRandomCombo ? 'lg:row-span-2' : ''
                  }`}
                >
                  <div className="flex items-center lg:flex-col gap-3 lg:gap-2.5 min-w-0">
                    <div className="flex h-10 w-10 lg:h-12 lg:w-12 items-center justify-center rounded-xl lg:rounded-2xl border border-white/[0.12] bg-white/[0.04] text-[#FDE68A] shrink-0 [@media(hover:hover)]:group-hover:border-amber-300/55 [@media(hover:hover)]:group-hover:bg-amber-400/12 [@media(hover:hover)]:group-hover:scale-105 transition-[transform,border-color,background-color] duration-200">
                      <SlidersHorizontal className="h-4.5 w-4.5 lg:h-5 lg:w-5" />
                    </div>
                    <div className="min-w-0 space-y-0.5 lg:space-y-1">
                      <h3 className="text-sm lg:text-base font-black text-white [@media(hover:hover)]:group-hover:text-[#FDE68A] transition-colors truncate">
                        自己來好了
                      </h3>
                      <p className="text-[11px] lg:text-xs text-slate-400 truncate tabular-nums">
                        {typeof availableCount === 'number' && availableCount > 0
                          ? `${availableCount} 張現貨自由搭配`
                          : '自選卡片・自訂勝率'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full border border-amber-300/45 bg-amber-400/[0.1] [@media(hover:hover)]:group-hover:bg-gradient-to-r [@media(hover:hover)]:group-hover:from-[#FFF3C4] [@media(hover:hover)]:group-hover:via-[#FDE68A] [@media(hover:hover)]:group-hover:to-amber-400 [@media(hover:hover)]:group-hover:text-[#120d02] [@media(hover:hover)]:group-hover:border-transparent px-4 lg:px-6 py-1.5 lg:py-2 text-xs font-black text-[#FDE68A] transition-[background-color,color,border-color] duration-150 whitespace-nowrap">
                    <span>自由挑卡</span>
                    <ArrowDown className="h-3.5 w-3.5 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-y-0.5" />
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
