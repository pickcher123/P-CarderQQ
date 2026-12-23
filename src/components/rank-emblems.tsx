'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export interface RankEmblemProps {
  className?: string;
}

export const RANK_EMBLEM_IMAGES = {
  '新手收藏家': '/ranks/rank_01_novice.jpg',
  '進階收藏家': '/ranks/rank_02_adept.jpg',
  '資深收藏家': '/ranks/rank_03_veteran.jpg',
  '卡牌大師': '/ranks/rank_04_master.jpg',
  '殿堂級玩家': '/ranks/rank_05_hall_of_fame.jpg',
  '傳奇收藏家': '/ranks/rank_06_legendary.jpg',
  'P+卡神': '/ranks/rank_07_god.jpg',
} as const;

interface SlabBadgeStyle {
  rankNumber: string;
  headerText: string;
  ariaLabel: string;
  ringA: string;
  ringMid: string;
  ringB: string;
  bgA: string;
  bgB: string;
  numStart: string;
  numEnd: string;
  accent: string;
  glow: string;
  isBlackLabel?: boolean;
}

const SLAB_BADGE_STYLES: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, SlabBadgeStyle> = {
  1: {
    rankNumber: '1',
    headerText: 'VIP',
    ariaLabel: 'VIP 1 新手收藏家',
    ringA: '#cbd5e1',
    ringMid: '#94a3b8',
    ringB: '#475569',
    bgA: '#1c2433',
    bgB: '#080c15',
    numStart: '#f8fafc',
    numEnd: '#cbd5e1',
    accent: '#cbd5e1',
    glow: 'rgba(148,163,184,0.22)',
  },
  2: {
    rankNumber: '2',
    headerText: 'VIP',
    ariaLabel: 'VIP 2 進階收藏家',
    ringA: '#ffffff',
    ringMid: '#e2e8f0',
    ringB: '#64748b',
    bgA: '#243044',
    bgB: '#0a0f1a',
    numStart: '#ffffff',
    numEnd: '#e2e8f0',
    accent: '#f1f5f9',
    glow: 'rgba(226,232,240,0.28)',
  },
  3: {
    rankNumber: '3',
    headerText: 'VIP',
    ariaLabel: 'VIP 3 資深收藏家',
    ringA: '#fde68a',
    ringMid: '#f59e0b',
    ringB: '#92400e',
    bgA: '#291a10',
    bgB: '#0b090d',
    numStart: '#fef3c7',
    numEnd: '#f59e0b',
    accent: '#fdba74',
    glow: 'rgba(245,158,11,0.28)',
  },
  4: {
    rankNumber: '4',
    headerText: 'VIP',
    ariaLabel: 'VIP 4 卡牌大師',
    ringA: '#FFFBEB',
    ringMid: '#FDE68A',
    ringB: '#B45309',
    bgA: '#2e230d',
    bgB: '#0a0a0f',
    numStart: '#FFFBEB',
    numEnd: '#FBBF24',
    accent: '#FDE68A',
    glow: 'rgba(253,230,138,0.34)',
  },
  5: {
    rankNumber: '5',
    headerText: 'VIP',
    ariaLabel: 'VIP 5 殿堂級玩家',
    ringA: '#FFE4E6',
    ringMid: '#FB7185',
    ringB: '#B45309',
    bgA: '#30101c',
    bgB: '#0c0810',
    numStart: '#FFF1F2',
    numEnd: '#FDA4AF',
    accent: '#FDA4AF',
    glow: 'rgba(244,63,94,0.32)',
  },
  6: {
    rankNumber: '6',
    headerText: 'VIP',
    ariaLabel: 'VIP 6 傳奇收藏家',
    ringA: '#FDE68A',
    ringMid: '#C084FC',
    ringB: '#6B21A8',
    bgA: '#241138',
    bgB: '#090813',
    numStart: '#FFFBEB',
    numEnd: '#E9D5FF',
    accent: '#E9D5FF',
    glow: 'rgba(168,85,247,0.34)',
  },
  7: {
    rankNumber: '10',
    headerText: 'BLACK',
    ariaLabel: 'BLACK 10 P+卡神',
    ringA: '#FFFBEB',
    ringMid: '#FDE68A',
    ringB: '#D97706',
    bgA: '#111520',
    bgB: '#030407',
    numStart: '#FFFBEB',
    numEnd: '#F59E0B',
    accent: '#FDE68A',
    glow: 'rgba(253,230,138,0.44)',
    isBlackLabel: true,
  },
};

function SlabRankEmblem({
  rank,
  className,
}: {
  rank: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const t = SLAB_BADGE_STYLES[rank];
  const ringId = `slab-ring-${rank}-${uid}`;
  const bgId = `slab-bg-${rank}-${uid}`;
  const numId = `slab-num-${rank}-${uid}`;
  const sheenId = `slab-sheen-${rank}-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={t.ariaLabel}
      style={{ filter: `drop-shadow(0 3px 10px ${t.glow})` }}
      className={cn('shrink-0 select-none', className)}
    >
      <defs>
        <linearGradient id={ringId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t.ringA} />
          <stop offset="52%" stopColor={t.ringMid} />
          <stop offset="100%" stopColor={t.ringB} />
        </linearGradient>
        <linearGradient id={bgId} x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t.bgA} />
          <stop offset="100%" stopColor={t.bgB} />
        </linearGradient>
        <linearGradient id={numId} x1="32" y1="22" x2="32" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={t.numStart} />
          <stop offset="100%" stopColor={t.numEnd} />
        </linearGradient>
        <linearGradient id={sheenId} x1="10" y1="6" x2="48" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="48%" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* 鑑定評級盒金屬外框 */}
      <rect
        x="7"
        y="4"
        width="50"
        height="56"
        rx="9"
        fill={`url(#${bgId})`}
        stroke={`url(#${ringId})`}
        strokeWidth="2.4"
      />

      {/* 壓克力透明殼斜向微反光 */}
      <rect x="8.5" y="5.5" width="47" height="53" rx="7.5" fill={`url(#${sheenId})`} />

      {/* 內部評級框線 */}
      <rect
        x="11"
        y="8"
        width="42"
        height="48"
        rx="5.5"
        stroke={t.ringA}
        strokeOpacity={t.isBlackLabel ? '0.45' : '0.26'}
        strokeWidth="0.9"
      />

      {/* 頂部評級金屬色條（最高階致敬 BGS Black Label 黑底金字） */}
      {t.isBlackLabel ? (
        <>
          <rect
            x="11"
            y="8"
            width="42"
            height="12"
            rx="4"
            fill="#05060a"
            stroke={`url(#${ringId})`}
            strokeWidth="0.9"
          />
          <text
            x="32"
            y="14.5"
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="7.8"
            fontWeight="900"
            letterSpacing="1.3"
            fill="#FDE68A"
          >
            {t.headerText}
          </text>
        </>
      ) : (
        <>
          <rect x="11" y="8" width="42" height="12" rx="4" fill={`url(#${ringId})`} fillOpacity="0.92" />
          <text
            x="32"
            y="14.4"
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="8.5"
            fontWeight="900"
            letterSpacing="1.4"
            fill="#090b10"
          >
            {t.headerText}
          </text>
        </>
      )}

      {/* 中央精雕襯線數字（使用等高對齊數字 lining-nums，確保 1~6 與 10 上下完全同高置中） */}
      <text
        x="32"
        y="43.4"
        textAnchor="middle"
        fontFamily="'Times New Roman', 'Cambria', 'Noto Serif TC', serif"
        fontSize={t.isBlackLabel ? '23.5' : '26'}
        fontWeight="700"
        letterSpacing={t.isBlackLabel ? '-0.8' : '0'}
        style={{ fontVariantNumeric: 'lining-nums tabular-nums' }}
        fill={`url(#${numId})`}
      >
        {t.rankNumber}
      </text>

      {/* 底部極細裝飾金線 */}
      <line
        x1="21"
        y1="50.2"
        x2="43"
        y2="50.2"
        stroke={t.accent}
        strokeOpacity="0.58"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 1. 新手收藏家 (VIP 1) */
export function RankNoviceEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={1} className={className} />;
}

/** 2. 進階收藏家 (VIP 2) */
export function RankAdeptEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={2} className={className} />;
}

/** 3. 資深收藏家 (VIP 3) */
export function RankVeteranEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={3} className={className} />;
}

/** 4. 卡牌大師 (VIP 4) */
export function RankMasterEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={4} className={className} />;
}

/** 5. 殿堂級玩家 (VIP 5) */
export function RankHallOfFameEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={5} className={className} />;
}

/** 6. 傳奇收藏家 (VIP 6) */
export function RankLegendaryEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={6} className={className} />;
}

/** 7. P+卡神 (BLACK 10) */
export function RankGodEmblem({ className }: RankEmblemProps) {
  return <SlabRankEmblem rank={7} className={className} />;
}
