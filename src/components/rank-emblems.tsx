'use client';

import React from 'react';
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

function LuxuryRankEmblemImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt={alt}
      loading="eager"
      decoding="async"
      draggable={false}
      className={cn(
        'shrink-0 object-cover select-none rounded-[inherit]',
        className
      )}
    />
  );
}

/**
 * 1. 新手收藏家 (NOVICE COLLECTOR) — 鍛鋼鈦金盾徽
 */
export function RankNoviceEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['新手收藏家']}
      alt="新手收藏家 階級徽章"
      className={className}
    />
  );
}

/**
 * 2. 進階收藏家 (ADEPT COLLECTOR) — 鉑銀八角星芒勳章
 */
export function RankAdeptEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['進階收藏家']}
      alt="進階收藏家 階級徽章"
      className={className}
    />
  );
}

/**
 * 3. 資深收藏家 (VETERAN COLLECTOR) — 古銅鎏金桂冠紋章
 */
export function RankVeteranEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['資深收藏家']}
      alt="資深收藏家 階級徽章"
      className={className}
    />
  );
}

/**
 * 4. 卡牌大師 (CARD MASTER) — 香檳金曜石六角鑽徽
 */
export function RankMasterEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['卡牌大師']}
      alt="卡牌大師 階級徽章"
      className={className}
    />
  );
}

/**
 * 5. 殿堂級玩家 (HALL OF FAME) — 玫瑰金緋紅寶石冠軍聖盃
 */
export function RankHallOfFameEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['殿堂級玩家']}
      alt="殿堂級玩家 階級徽章"
      className={className}
    />
  );
}

/**
 * 6. 傳奇收藏家 (LEGENDARY COLLECTOR) — 黑金紫晶星軌羽翼
 */
export function RankLegendaryEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['傳奇收藏家']}
      alt="傳奇收藏家 階級徽章"
      className={className}
    />
  );
}

/**
 * 7. P+卡神 (SUPREME CARD GOD) — 帝王香檳金冰鑽神冕
 */
export function RankGodEmblem({ className }: RankEmblemProps) {
  return (
    <LuxuryRankEmblemImage
      src={RANK_EMBLEM_IMAGES['P+卡神']}
      alt="P+卡神 階級徽章"
      className={className}
    />
  );
}
