'use client';

import React,{ useState,useMemo,useEffect,useRef } from 'react';
import { motion,AnimatePresence } from 'framer-motion';
import {
  Crown,Star,Shield,Lock,
  CheckCircle2,
  Zap,
  Gift,Percent,
  Sparkle,
  Truck
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DiamondIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import type { LevelBenefit } from '@/types/system';
import { getDailyFreeLockQuota,WISH_LOCK_COST_DIAMONDS } from '@/lib/wish-pack-math';
import {
  RankNoviceEmblem,
  RankAdeptEmblem,
  RankVeteranEmblem,
  RankMasterEmblem,
  RankHallOfFameEmblem,
  RankLegendaryEmblem,
  RankGodEmblem,
} from '@/components/rank-emblems';

export interface TierDetailInfo {
  level: string;
  enTitle: string;
  subtitle: string;
  threshold: number;
  rate: number;
  freeShipping?: boolean;
  freeLockQuota?: number;
  icon: React.ElementType;
  themeColor: string;
  glowColor: string;
  accentBg: string;
  borderColor: string;
  auraGradient: string;
  cardBgGradient: string;
  badgeText: string;
  motto: string;
  perks: {
    icon: React.ElementType;
    title: string;
    desc: string;
  }[];
}

export const TIER_DETAILS: TierDetailInfo[] = [
  {
    level: '新手收藏家',
    enTitle: 'NOVICE COLLECTOR',
    subtitle: '榮耀啟程 · 初入卡牌殿堂',
    threshold: 0,
    rate: 0,
    icon: RankNoviceEmblem,
    themeColor: 'text-slate-200',
    glowColor: 'rgba(148, 163, 184, 0.28)',
    accentBg: 'bg-white/[0.05]',
    borderColor: 'border-white/[0.14]',
    auraGradient: 'from-slate-500/20 via-slate-800/15 to-transparent',
    cardBgGradient: 'from-[#121828] via-[#0a0f1c] to-[#070b14]',
    badgeText: '初始階級',
    motto: '每一位傳奇大師，都始於最初拆開的第一包卡。',
    perks: [
      { icon: Zap, title: '全站卡池開放體驗', desc: '可自由暢玩「自選卡池」（以小搏大／直球對決）與「GodPack 一番賞」' },
      { icon: Gift, title: '每日 Bingo 免費抽鑽石', desc: '每晚 21:00 開獎直發鑽石，22:00 準時開放下一期免費搶 1 號' },
      { icon: Shield, title: '雲端收藏庫與快速買回', desc: '實體卡片安全入庫保存，隨時申請出貨或全賞別 9 折即時站內買回' },
    ]
  },
  {
    level: '進階收藏家',
    enTitle: 'ADEPT COLLECTOR',
    subtitle: '破曉之星 · 嶄露收藏鋒芒',
    threshold: 15000,
    rate: 1,
    icon: RankAdeptEmblem,
    themeColor: 'text-slate-100',
    glowColor: 'rgba(203, 213, 225, 0.34)',
    accentBg: 'bg-slate-200/10',
    borderColor: 'border-slate-300/35',
    auraGradient: 'from-slate-300/20 via-slate-700/15 to-transparent',
    cardBgGradient: 'from-[#141c2f] via-[#0b101e] to-[#070b14]',
    badgeText: '1% 紅利回饋',
    motto: '星芒初露，實力與敏銳眼光的最佳證明。',
    perks: [
      { icon: Percent, title: '1% 紅利點數回饋', desc: '全站消費每 100 鑽石額外累積 1 點 P+ 紅利，可全站兌換卡片' },
      { icon: Star, title: '進階收藏家專屬徽記', desc: '個人檔案與開獎紀錄顯示進階白銀榮耀身分標記' },
      { icon: Zap, title: '官方社群限定活動', desc: '定期參與社群專屬抽卡券、限時折扣與活動碼發送' },
    ]
  },
  {
    level: '資深收藏家',
    enTitle: 'VETERAN COLLECTOR',
    subtitle: '黃金先驅 · 縱橫展覽現場',
    threshold: 50000,
    rate: 1.5,
    icon: RankVeteranEmblem,
    themeColor: 'text-amber-300',
    glowColor: 'rgba(245, 158, 11, 0.38)',
    accentBg: 'bg-amber-400/10',
    borderColor: 'border-amber-300/40',
    auraGradient: 'from-amber-400/20 via-amber-900/15 to-transparent',
    cardBgGradient: 'from-[#181622] via-[#0c101d] to-[#070b14]',
    badgeText: '1.5% 紅利回饋',
    motto: '歷經百戰淬鍊，掌握實體卡市脈動的資深行家。',
    perks: [
      { icon: Percent, title: '1.5% 紅利點數回饋', desc: '全站消費紅利加速累積，兌換心儀 A／B 賞卡片更快速' },
      { icon: Lock, title: '自選卡池免費鎖卡 1 次／日', desc: '每日享 1 次免費鎖定心儀卡片 5 分鐘，期間他人無法抽走' },
      { icon: Gift, title: '實體出貨優先加固封箱', desc: '抽中稀有卡片享有防折角加固包裝與優先出貨通道' },
    ]
  },
  {
    level: '卡牌大師',
    enTitle: 'CARD MASTER',
    subtitle: '晶鑽匠人 · 頂尖對決者',
    threshold: 100000,
    rate: 2,
    icon: RankMasterEmblem,
    themeColor: 'text-[#FDE68A]',
    glowColor: 'rgba(253, 230, 138, 0.44)',
    accentBg: 'bg-amber-400/15',
    borderColor: 'border-amber-300/55',
    auraGradient: 'from-amber-300/25 via-amber-800/15 to-transparent',
    cardBgGradient: 'from-[#1b1822] via-[#0c101d] to-[#070b14]',
    badgeText: '2% 紅利回饋',
    motto: '卡牌如神兵利器，於瞬息萬變中洞悉全場勝機。',
    perks: [
      { icon: Percent, title: '2% 紅利點數回饋', desc: '每消費 100 鑽直接賺回 2 點 P+ 紅利，加速兌換高價卡片' },
      { icon: Lock, title: '自選卡池免費鎖卡 2 次／日', desc: '每日享 2 次免費鎖定心儀卡片 5 分鐘（省下 200 鑽／日）' },
      { icon: Sparkle, title: '大師專屬徽章與優先出貨', desc: '解鎖金鑽大師榮耀徽記，享實體出貨加固保護與優先處理' },
    ]
  },
  {
    level: '殿堂級玩家',
    enTitle: 'HALL OF FAME',
    subtitle: '熾金霸主 · 屹立榮耀殿堂',
    threshold: 500000,
    rate: 4,
    icon: RankHallOfFameEmblem,
    themeColor: 'text-[#FDE68A]',
    glowColor: 'rgba(244, 63, 94, 0.42)',
    accentBg: 'bg-rose-500/12',
    borderColor: 'border-rose-400/45',
    auraGradient: 'from-rose-500/20 via-amber-900/15 to-transparent',
    cardBgGradient: 'from-[#1d1220] via-[#0c101d] to-[#070b14]',
    badgeText: '4% 飆速回饋',
    motto: '登上殿堂王座，每一個名字都是展場傳頌的傳奇。',
    perks: [
      { icon: Percent, title: '4% 飆速紅利返點', desc: '高倍率消費回饋，大幅加速 P+ 紅利兌換稀有大獎' },
      { icon: Lock, title: '自選卡池免費鎖卡 3 次／日', desc: '每日享 3 次免費鎖定目標大獎 5 分鐘，衝刺不被人攔胡' },
      { icon: Shield, title: '一對一專屬 VIP 客服', desc: '享有專屬客服優先通道，快速處理出貨、收件與客製需求' },
    ]
  },
  {
    level: '傳奇收藏家',
    enTitle: 'LEGENDARY COLLECTOR',
    subtitle: '永恆星芒 · 曜金神話再臨',
    threshold: 1000000,
    rate: 5,
    icon: RankLegendaryEmblem,
    themeColor: 'text-[#FDE68A]',
    glowColor: 'rgba(251, 191, 36, 0.48)',
    accentBg: 'bg-amber-400/15',
    borderColor: 'border-amber-300/60',
    auraGradient: 'from-amber-400/25 via-amber-700/15 to-transparent',
    cardBgGradient: 'from-[#1d1720] via-[#0c101d] to-[#070b14]',
    badgeText: '5% 傳奇特權',
    motto: '星河倒映其身，手中卡藏皆是當世僅見的絕世珍品。',
    perks: [
      { icon: Percent, title: '5% 傳奇極速回饋', desc: '尊享高階消費紅利返點，P+ 點數累積兌換毫無上限' },
      { icon: Lock, title: '自選卡池免費鎖卡 4 次／日', desc: '每日享 4 次免費鎖定保護 5 分鐘，從容鎖定頂級高價卡' },
      { icon: Gift, title: '實體卡片加固硬殼保價', desc: '出貨享專人防折角加固硬殼保護與高規格物流防護' },
    ]
  },
  {
    level: 'P+卡神',
    enTitle: 'GOD OF CARDS',
    subtitle: '至高無上 · 全站天花板神話',
    threshold: 2000000,
    rate: 10,
    icon: RankGodEmblem,
    themeColor: 'text-[#FDE68A]',
    glowColor: 'rgba(253, 230, 138, 0.55)',
    accentBg: 'bg-amber-400/18',
    borderColor: 'border-amber-300/75',
    auraGradient: 'from-amber-300/30 via-cyan-500/12 to-transparent',
    cardBgGradient: 'from-[#151e2c] via-[#0c1120] to-[#070b14]',
    badgeText: '10% 終極神級回饋',
    motto: '眾神之巔，手握乾坤。卡界的規律與傳奇，由你譜寫。',
    perks: [
      { icon: Crown, title: '10% 頂級天花板返還', desc: '全站最高階消費回饋，每次開抽皆返還最高比例 P+ 紅利' },
      { icon: Lock, title: '自選卡池免費鎖卡 5 次／日', desc: '每日享 5 次免費鎖定保護 5 分鐘（全站最高每日保護額度）' },
      { icon: Gift, title: '專屬管家與年度尊榮禮遇', desc: '享一對一專人服務、限定活動優先通知與年度限量紀念禮' },
    ]
  }
];

interface InteractiveHonorAtlasProps {
  currentLevel: string;
  totalSpent: number;
  bonusPoints?: number;
  diamondBalance?: number;
  username?: string;
  levelBenefits?: LevelBenefit[];
}

export function InteractiveHonorAtlas({
  currentLevel,
  totalSpent,
  bonusPoints = 0,
  diamondBalance = 0,
  username = '收藏家',
  levelBenefits,
}: InteractiveHonorAtlasProps) {
  const { systemConfig } = useSystemConfig();
  const configuredBenefits = levelBenefits ?? systemConfig?.levelBenefits;

  // 動態合併後台 systemConfig/main.levelBenefits 設定（門檻、回饋率、免運特權）
  const effectiveTiers = useMemo<TierDetailInfo[]>(() => {
    return TIER_DETAILS.map((base) => {
      const override = configuredBenefits?.find((b) => b.level === base.level);
      const threshold =
        typeof override?.threshold === 'number' && Number.isFinite(override.threshold)
          ? override.threshold
          : base.threshold;
      const rate =
        typeof override?.cashbackRate === 'number' && Number.isFinite(override.cashbackRate)
          ? override.cashbackRate
          : base.rate;
      const freeShipping =
        typeof override?.freeShipping === 'boolean' ? override.freeShipping : false;
      const freeLockQuota = getDailyFreeLockQuota(base.level);

      const badgeText = rate > 0 ? `${rate}% 紅利回饋` : '初始階級';

      const updatedPerks = base.perks.map((perk, idx) => {
        if (idx === 0 && (perk.icon === Percent || base.level === 'P+卡神')) {
          return rate > 0
            ? {
                ...perk,
                title: `${rate}% 紅利點數回饋`,
                desc: `每消費 100 鑽直接賺回 ${rate} 點 P+ 紅利，可全站兌換卡片`,
              }
            : {
                ...perk,
                title: '常態消費累計升級',
                desc: '全站消費皆累計晉級門檻，邁向下一榮耀階級',
              };
        }
        if (base.level === '傳奇收藏家' && idx === 2) {
          return freeShipping
            ? { ...perk, title: '實體卡片免運加固保護', desc: '出貨享專屬免運優惠與專人加固硬殼保護盒' }
            : { ...perk, title: '實體卡片加固硬殼包裝', desc: '出貨享專人防折角與加固硬殼保護盒包裝' };
        }
        return perk;
      });

      // 若新手收藏家於後台開啟了回饋率，將第一項特權即時替換為回饋率說明
      if (base.level === '新手收藏家' && rate > 0 && updatedPerks[0]?.icon !== Percent) {
        updatedPerks[0] = {
          icon: Percent,
          title: `${rate}% 紅利點數回饋`,
          desc: `每消費 100 鑽直接賺回 ${rate} 點 P+ 紅利，可全站兌換卡片`,
        };
      }

      return {
        ...base,
        threshold,
        rate,
        freeShipping,
        freeLockQuota,
        badgeText,
        perks: updatedPerks,
      };
    });
  }, [configuredBenefits]);

  // 當前用戶所在的階級 index
  const userLevelIndex = useMemo(() => {
    const idx = effectiveTiers.findIndex(t => t.level === currentLevel);
    return idx >= 0 ? idx : 0;
  }, [effectiveTiers, currentLevel]);

  // 目前被點選檢視的階級（預設跟隨使用者真實階級，直到手動點選其他節點）
  const [selectedTierIndex, setSelectedTierIndex] = useState<number>(userLevelIndex);
  const hasManuallySelectedRef = useRef(false);
  const trackScrollRef = useRef<HTMLDivElement | null>(null);
  const tierNodeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hasInitialCenteredRef = useRef(false);

  useEffect(() => {
    if (!hasManuallySelectedRef.current) {
      setSelectedTierIndex(userLevelIndex);
    }
  }, [userLevelIndex]);

  // 手機／窄螢幕水平捲動時自動將選中（或目前）階級置於軌道中央（不觸發整頁垂直捲動）
  useEffect(() => {
    const container = trackScrollRef.current;
    const node = tierNodeRefs.current[selectedTierIndex];
    if (!container || !node) return;
    if (container.scrollWidth <= container.clientWidth + 4) return;

    const containerRect = container.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const nodeCenterInScroll =
      container.scrollLeft + (nodeRect.left - containerRect.left) + nodeRect.width / 2;
    const targetLeft = Math.max(0, nodeCenterInScroll - container.clientWidth / 2);

    container.scrollTo({
      left: targetLeft,
      behavior: hasInitialCenteredRef.current ? 'smooth' : 'auto',
    });
    hasInitialCenteredRef.current = true;
  }, [selectedTierIndex, effectiveTiers.length]);

  const handleSelectTier = (idx: number) => {
    hasManuallySelectedRef.current = true;
    setSelectedTierIndex(idx);
  };

  const effectiveSpent = totalSpent;

  // 當前聚焦的階級資料
  const activeTier = effectiveTiers[selectedTierIndex] || effectiveTiers[0];
  const ActiveIcon = activeTier.icon;

  // 下一階級目標
  const nextTier = userLevelIndex < effectiveTiers.length - 1 ? effectiveTiers[userLevelIndex + 1] : null;
  const currentTier = effectiveTiers[userLevelIndex] || effectiveTiers[0];
  
  // 計算到下一階級的進度百分比
  const nextTierProgress = useMemo(() => {
    if (!nextTier) return 100;
    const range = nextTier.threshold - currentTier.threshold;
    if (range <= 0) return 100;
    const currentProgress = Math.max(0, effectiveSpent - currentTier.threshold);
    return Math.min(100, Math.max(0, Math.round((currentProgress / range) * 100)));
  }, [nextTier, currentTier, effectiveSpent]);

  const diamondsToNext = useMemo(() => {
    if (!nextTier) return 0;
    return Math.max(0, nextTier.threshold - effectiveSpent);
  }, [nextTier, effectiveSpent]);

  // 觸發慶祝特效（按需動態載入 canvas-confetti，未點擊 0 JS）
  const triggerConfetti = (e?: React.MouseEvent) => {
    const rect = e?.currentTarget.getBoundingClientRect();
    const x = rect ? (rect.left + rect.width / 2) / window.innerWidth : 0.5;
    const y = rect ? (rect.top + rect.height / 2) / window.innerHeight : 0.5;

    import('canvas-confetti')
      .then(({ default: confetti }) => {
        confetti({
          particleCount: 50,
          spread: 70,
          origin: { x, y },
        });
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-6 select-none">
      {/* 🚀 主視覺區域：一體化無框 VIP 階級與星軌天梯 */}
      <div className="relative">
          {/* 極克制的頂部香檳微光（不設內層 overflow-hidden，避免在手機版裁出矩形光暈邊界） */}
          <div
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[320px] sm:w-[460px] h-44 rounded-full blur-[96px] opacity-20 transition-colors duration-500"
            style={{ backgroundColor: activeTier.glowColor }}
          />

          {/* 🌟 上半部：去框化整合式階級總覽（階級識別 ＋ 晉級進度 ＋ 三欄直觀權益條） */}
          <div className="relative z-10">
            <AnimatePresence mode="wait">
              {(() => {
                const isViewingCurrent = selectedTierIndex === userLevelIndex;
                const isViewingLocked = effectiveSpent < activeTier.threshold;
                const progressPct = isViewingCurrent
                  ? nextTierProgress
                  : Math.min(100, Math.round((effectiveSpent / (activeTier.threshold || 1)) * 100));

                return (
                  <motion.div
                    key={activeTier.level}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4 sm:space-y-5"
                  >
                    {/* 第一列：徽章與階級標題（左）＋ 晉級進度條（右） */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
                      {/* 左側：階級徽章 ＋ 名稱與狀態膠囊 */}
                      <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                        <div
                          className={cn(
                            "w-14 h-14 sm:w-[74px] sm:h-[74px] rounded-2xl flex items-center justify-center border-2 bg-[#0a0f1c] shrink-0 relative",
                            activeTier.borderColor
                          )}
                          style={{ boxShadow: `0 0 24px ${activeTier.glowColor}` }}
                        >
                          <div className="w-full h-full rounded-[14px] overflow-hidden">
                            <ActiveIcon className="w-full h-full object-cover scale-[1.06]" />
                          </div>
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
                            <h3 className={cn("text-xl sm:text-[28px] font-black font-headline tracking-wide leading-none", activeTier.themeColor)}>
                              {activeTier.level}
                            </h3>
                            {isViewingCurrent ? (
                              <Badge className="bg-amber-400/15 text-[#FDE68A] border-amber-300/40 text-[10px] sm:text-[10.5px] font-bold px-2 py-0.5">
                                目前階級
                              </Badge>
                            ) : isViewingLocked ? (
                              <Badge className="bg-white/[0.04] text-slate-400 border-white/[0.12] text-[10px] sm:text-[10.5px] font-semibold px-2 py-0.5">
                                未解鎖預覽
                              </Badge>
                            ) : (
                              <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-400/35 text-[10px] sm:text-[10.5px] font-bold px-2 py-0.5">
                                已達成
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11.5px] sm:text-xs text-slate-400 tracking-wide truncate">
                            {activeTier.subtitle}
                          </p>
                        </div>
                      </div>

                      {/* 右側：無框晉級距離與精密進度軌 */}
                      <div className="w-full lg:w-[340px] space-y-1.5 sm:space-y-2 shrink-0">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          {isViewingCurrent ? (
                            nextTier ? (
                              <>
                                <span className="text-slate-400 truncate">
                                  距離「<span className="text-slate-200 font-semibold">{nextTier.level}</span>」尚需
                                </span>
                                <span className="inline-flex items-center gap-1 text-cyan-300 font-black font-numbers whitespace-nowrap">
                                  <DiamondIcon className="w-3.5 h-3.5 shrink-0" />
                                  {diamondsToNext.toLocaleString()}
                                  <span className="text-[11px] font-semibold text-cyan-300/80">鑽石</span>
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-slate-400">晉級狀態</span>
                                <span className="inline-flex items-center gap-1 text-[#FDE68A] font-black whitespace-nowrap">
                                  <Crown className="w-3.5 h-3.5 text-[#FDE68A]" />
                                  已登頂至高神位
                                </span>
                              </>
                            )
                          ) : isViewingLocked ? (
                            <>
                              <span className="text-slate-400 truncate">距離此階級尚需</span>
                              <span className="inline-flex items-center gap-1 text-cyan-300 font-black font-numbers whitespace-nowrap">
                                <DiamondIcon className="w-3.5 h-3.5 shrink-0" />
                                {(activeTier.threshold - effectiveSpent).toLocaleString()}
                                <span className="text-[11px] font-semibold text-cyan-300/80">鑽石</span>
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-slate-400">解鎖門檻</span>
                              <span className="text-emerald-400 font-bold whitespace-nowrap">
                                {activeTier.threshold === 0 ? '初始即享' : `已突破 ${activeTier.threshold.toLocaleString()} 鑽`}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="w-full h-2 rounded-full bg-[#060a14] border border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-[#FDE68A] to-amber-300 shadow-[0_0_10px_rgba(253,230,138,0.45)] transition-[width] duration-500 ease-[var(--ease-out)]"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {isViewingCurrent && nextTier
                              ? `晉升「${nextTier.level}」進度`
                              : '階級達成率'}
                          </span>
                          <span className="font-numbers font-bold text-[#FDE68A]">
                            {progressPct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 第二列：三欄無框整合權益指標（手機與桌機皆維持緊湊三欄，不拉長高度） */}
                    <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-y border-white/[0.07] py-2.5 sm:py-3">
                      <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-1 px-1.5 sm:px-0 sm:pr-5 min-w-0">
                        <span className="text-[10.5px] sm:text-[11px] text-slate-400 inline-flex items-center gap-1 whitespace-nowrap">
                          <Percent className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#FDE68A]/80 shrink-0" />
                          <span>消費回饋</span>
                        </span>
                        <span className={cn("text-sm sm:text-base font-black font-numbers leading-tight whitespace-nowrap", activeTier.themeColor)}>
                          {activeTier.rate}% <span className="text-[10.5px] sm:text-xs font-semibold text-slate-300">紅利</span>
                        </span>
                      </div>

                      <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-1 px-1.5 sm:px-5 min-w-0">
                        <span className="text-[10.5px] sm:text-[11px] text-slate-400 inline-flex items-center gap-1 whitespace-nowrap">
                          <Truck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400/85 shrink-0" />
                          <span>出貨運費</span>
                        </span>
                        <span className={cn("text-sm sm:text-base font-black leading-tight whitespace-nowrap", activeTier.freeShipping ? "text-emerald-400" : "text-slate-300")}>
                          {activeTier.freeShipping ? '全站免運' : '一般運費'}
                        </span>
                      </div>

                      <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-1 px-1.5 sm:px-0 sm:pl-5 min-w-0">
                        <span className="text-[10.5px] sm:text-[11px] text-slate-400 inline-flex items-center gap-1 whitespace-nowrap">
                          <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#FDE68A]/80 shrink-0" />
                          <span>免費鎖卡</span>
                        </span>
                        <span className={cn("text-sm sm:text-base font-black font-numbers leading-tight whitespace-nowrap", (activeTier.freeLockQuota ?? 0) > 0 ? "text-[#FDE68A]" : "text-slate-300")}>
                          {(activeTier.freeLockQuota ?? 0) > 0 ? (
                            <>
                              每日 {activeTier.freeLockQuota} 次
                              <span className="hidden sm:inline text-xs font-semibold text-amber-200/80">（5 分鐘）</span>
                            </>
                          ) : (
                            `${WISH_LOCK_COST_DIAMONDS} 鑽／次`
                          )}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })()}
            </AnimatePresence>
          </div>

          {/* 🌟 下半部：無縫銜接的 7 階星軌天梯（手機自動置中當前等級，點擊任意階級即時切換上方詳情） */}
          <div className="relative z-10 pt-1 sm:pt-2">
            {/* 橫向光軌導航（保留足夠頂部空間避免「目前等級」標籤被 overflow-x 裁切） */}
            <div
              ref={trackScrollRef}
              className="overflow-x-auto pb-2 pt-8 sm:pt-9 -mx-2 px-3 sm:px-2 scrollbar-none"
            >
              <div className="min-w-[540px] sm:min-w-[720px] relative flex items-start justify-between">

                {/* 橫向精密凹槽能量軌道線（精準穿過徽章幾何中心） */}
                <div className="absolute top-[34px] sm:top-[41px] -translate-y-1/2 left-8 right-8 sm:left-9 sm:right-9 h-1.5 bg-[#060a14] border border-white/[0.06] rounded-full overflow-hidden shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]">
                  {/* 動態點亮軌跡 */}
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 via-[#FDE68A] to-amber-300 shadow-[0_0_12px_rgba(253,230,138,0.45)] transition-[width] duration-700 ease-[var(--ease-out)]"
                    style={{
                      width: `${(userLevelIndex / (effectiveTiers.length - 1)) * 100}%`
                    }}
                  />
                </div>

                {/* 7 個階級節點 */}
                {effectiveTiers.map((tier, idx) => {
                  const Icon = tier.icon;
                  const isCurrent = currentLevel === tier.level;
                  const isUnlocked = effectiveSpent >= tier.threshold;
                  const isSelected = selectedTierIndex === idx;

                  return (
                    <button
                      ref={(el) => {
                        tierNodeRefs.current[idx] = el;
                      }}
                      type="button"
                      key={tier.level}
                      onClick={() => {
                        handleSelectTier(idx);
                        if (isCurrent) triggerConfetti();
                      }}
                      aria-pressed={isSelected}
                      className={cn(
                        "relative flex flex-col items-center group cursor-pointer transition-transform duration-200 ease-[var(--ease-out)] p-1.5 rounded-2xl active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 shrink-0",
                        isSelected ? "scale-[1.04]" : "[@media(hover:hover)]:hover:-translate-y-0.5"
                      )}
                    >
                      {/* 當前定位標籤 */}
                      {isCurrent && (
                        <motion.div
                          initial={{ y: -5, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          className="absolute -top-6 sm:-top-7 flex flex-col items-center pointer-events-none"
                        >
                          <span className="text-[9px] sm:text-[9.5px] font-black font-numbers tracking-tight px-2 sm:px-2.5 py-0.5 rounded-full bg-gradient-to-b from-[#FFF6D1] via-[#FDE68A] to-[#DDA027] text-[#1a1103] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_2px_10px_rgba(253,230,138,0.45)] whitespace-nowrap">
                            目前等級
                          </span>
                          <span className="w-1.5 h-1.5 rotate-45 bg-[#DDA027] -mt-0.5" />
                        </motion.div>
                      )}

                      {/* 能量水晶節點本體 */}
                      <div
                        className={cn(
                          "w-14 h-14 sm:w-[70px] sm:h-[70px] rounded-2xl flex items-center justify-center transition-[transform,border-color,box-shadow,opacity,filter] duration-200 ease-[var(--ease-out)] relative border-2 bg-[#0a0f1c]",
                          isSelected
                            ? cn("ring-2 ring-amber-300/65 ring-offset-2 ring-offset-[#0a0f1c] shadow-2xl", tier.borderColor)
                            : isUnlocked
                              ? cn(tier.borderColor, "[@media(hover:hover)]:group-hover:shadow-[0_0_18px_rgba(253,230,138,0.28)]")
                              : "border-white/[0.12] opacity-55 grayscale [@media(hover:hover)]:group-hover:opacity-85 [@media(hover:hover)]:group-hover:grayscale-0"
                        )}
                        style={{
                          boxShadow: isSelected ? `0 0 22px ${tier.glowColor}` : undefined
                        }}
                      >
                        <div className="w-full h-full rounded-[14px] overflow-hidden">
                          <Icon className="w-full h-full object-cover scale-[1.06] transition-transform duration-200 [@media(hover:hover)]:group-hover:scale-[1.12]" />
                        </div>

                        {/* 解鎖或鎖定微型角標 */}
                        <div className="absolute -bottom-1 -right-1 sm:-bottom-1.5 sm:-right-1.5 z-10">
                          {isUnlocked ? (
                            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 bg-[#0a0f1c] rounded-full" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 bg-[#0a0f1c] rounded-full p-0.5" />
                          )}
                        </div>
                      </div>

                      {/* 節點下方標題與門檻 */}
                      <div className="mt-2 text-center space-y-0.5">
                        <span className={cn(
                          "text-[11px] sm:text-xs font-black block tracking-tight transition-colors whitespace-nowrap",
                          isSelected ? "text-[#FDE68A] font-headline" : isUnlocked ? tier.themeColor : "text-slate-500"
                        )}>
                          {tier.level}
                        </span>
                        <span className="inline-flex items-center justify-center gap-0.5 text-[10px] sm:text-[10.5px] font-numbers text-slate-400">
                          {tier.threshold === 0 ? (
                            '無門檻'
                          ) : (
                            <>
                              {(tier.threshold / 1000).toFixed(0)}k
                              <DiamondIcon className="w-2.5 h-2.5 shrink-0 opacity-85" />
                            </>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="sm:hidden text-[10.5px] text-slate-400/85 text-center mt-1">
              左右滑動查看全部 7 階 · 點擊徽章切換預覽權益
            </p>
            <p className="hidden sm:block text-[11px] text-slate-500 text-right mt-2">
              點擊任一階級徽章，即可於上方切換預覽該階級權益與門檻
            </p>
          </div>
        </div>
    </div>
  );
}
