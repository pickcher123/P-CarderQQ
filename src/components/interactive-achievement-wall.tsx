'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import {
  Trophy,
  Crown,
  Sparkles,
  Lock,
  CheckCircle2,
  Search,
  Flame,
  Target,
  Award,
  Layers,
  ArrowUpRight,
  Pin,
  BookmarkCheck,
  Gift,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { PPlusIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { AchievementRarity } from '@/lib/achievements-catalog';

export type { AchievementRarity };

export interface InteractiveAchievement {
  id: string;
  title: string;
  category: string;
  icon: React.ElementType;
  unlocked: boolean;
  condition: string;
  current: number;
  target: number;
  unit: string;
  points: number; // AP (成就積分)
  rewardPPoints: number; // 實際可領取的 P+ 紅利點數
  rarity: AchievementRarity;
  flavorText: string;
  actionLink?: string;
  actionText?: string;
}

interface InteractiveAchievementWallProps {
  achievements: InteractiveAchievement[];
  username?: string;
  claimedIds?: string[];
  initialShowcaseIds?: string[];
  onClaim?: (achievementId: string) => Promise<boolean>;
  onClaimAll?: () => Promise<boolean>;
  onUpdateShowcase?: (ids: string[]) => Promise<void> | void;
}

const RARITY_STYLES: Record<
  AchievementRarity,
  {
    label: string;
    border: string;
    accentBg: string;
    text: string;
    badgeBg: string;
  }
> = {
  common: {
    label: '普通',
    border: 'border-white/[0.12]',
    accentBg: 'bg-white/[0.04]',
    text: 'text-slate-200',
    badgeBg: 'bg-white/[0.05] text-slate-300 border-white/[0.12]',
  },
  rare: {
    label: '稀有',
    border: 'border-cyan-300/30',
    accentBg: 'bg-cyan-400/[0.08]',
    text: 'text-cyan-200',
    badgeBg: 'bg-cyan-400/[0.1] text-cyan-200 border-cyan-300/30',
  },
  epic: {
    label: '史詩',
    border: 'border-amber-300/40',
    accentBg: 'bg-amber-400/[0.08]',
    text: 'text-amber-200',
    badgeBg: 'bg-amber-400/[0.12] text-amber-200 border-amber-300/35',
  },
  legendary: {
    label: '傳奇',
    border: 'border-amber-300/65',
    accentBg: 'bg-amber-400/[0.14]',
    text: 'text-[#FDE68A]',
    badgeBg: 'bg-amber-400/[0.18] text-[#FDE68A] border-amber-300/50',
  },
};

export function InteractiveAchievementWall({
  achievements,
  username = '收藏家',
  claimedIds = [],
  initialShowcaseIds,
  onClaim,
  onClaimAll,
  onUpdateShowcase,
}: InteractiveAchievementWallProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');
  const [statusFilter, setStatusFilter] = useState<'all' | 'claimable' | 'unlocked' | 'near' | 'locked'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewLayout, setViewLayout] = useState<'grid' | 'detailed'>('grid');
  const [inspectedAchievement, setInspectedAchievement] = useState<InteractiveAchievement | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [isClaimingAll, setIsClaimingAll] = useState(false);

  const claimedSet = useMemo(() => new Set(claimedIds), [claimedIds]);

  // 個人代表勳章展示槽 (最多釘選 3 個，同步 Firestore 與 localStorage)
  const [showcaseIds, setShowcaseIds] = useState<string[]>(() => {
    if (Array.isArray(initialShowcaseIds) && initialShowcaseIds.length > 0) {
      return initialShowcaseIds.slice(0, 3);
    }
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('honor_showcase_badges');
        if (saved) return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return achievements.filter((a) => a.unlocked).slice(0, 3).map((a) => a.id);
  });

  useEffect(() => {
    if (Array.isArray(initialShowcaseIds) && initialShowcaseIds.length > 0) {
      setShowcaseIds(initialShowcaseIds.slice(0, 3));
    }
  }, [initialShowcaseIds]);

  const toggleShowcase = (id: string) => {
    setShowcaseIds((prev) => {
      let next: string[];
      if (prev.includes(id)) {
        next = prev.filter((x) => x !== id);
      } else if (prev.length >= 3) {
        next = [prev[1], prev[2], id];
      } else {
        next = [...prev, id];
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('honor_showcase_badges', JSON.stringify(next));
      }
      if (onUpdateShowcase) {
        Promise.resolve(onUpdateShowcase(next)).catch(() => {});
      }
      return next;
    });
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    achievements.forEach((a) => set.add(a.category));
    return ['全部', ...Array.from(set)];
  }, [achievements]);

  const totalCount = achievements.length;
  const unlockedCount = useMemo(() => achievements.filter((a) => a.unlocked).length, [achievements]);
  const progressPercent = Math.round((unlockedCount / (totalCount || 1)) * 100);

  const claimableAchievements = useMemo(
    () => achievements.filter((a) => a.unlocked && !claimedSet.has(a.id)),
    [achievements, claimedSet]
  );
  const totalClaimablePPoints = useMemo(
    () => claimableAchievements.reduce((sum, a) => sum + (a.rewardPPoints || 0), 0),
    [claimableAchievements]
  );

  const totalPossibleAP = useMemo(() => achievements.reduce((acc, a) => acc + (a.points || 10), 0), [achievements]);
  const userCurrentAP = useMemo(
    () => achievements.filter((a) => a.unlocked).reduce((acc, a) => acc + (a.points || 10), 0),
    [achievements]
  );

  const honorRank = useMemo(() => {
    if (userCurrentAP >= 700) return { title: '萬神殿傳奇', color: 'text-[#FDE68A]' };
    if (userCurrentAP >= 400) return { title: '殿堂宗師', color: 'text-amber-300' };
    if (userCurrentAP >= 200) return { title: '璀璨先鋒', color: 'text-amber-200' };
    if (userCurrentAP >= 60) return { title: '白銀探索者', color: 'text-slate-200' };
    return { title: '初心者', color: 'text-slate-400' };
  }, [userCurrentAP]);

  const nearAchievements = useMemo(() => {
    return achievements
      .filter((a) => !a.unlocked && a.target > 0)
      .map((a) => ({ ...a, ratio: Math.min(0.99, a.current / a.target) }))
      .sort((a, b) => b.ratio - a.ratio)
      .slice(0, 2);
  }, [achievements]);

  const filteredAchievements = useMemo(() => {
    const list = achievements.filter((item) => {
      if (selectedCategory !== '全部' && item.category !== selectedCategory) return false;
      const isClaimed = claimedSet.has(item.id);
      if (statusFilter === 'claimable' && (!item.unlocked || isClaimed)) return false;
      if (statusFilter === 'unlocked' && !item.unlocked) return false;
      if (statusFilter === 'locked' && item.unlocked) return false;
      if (statusFilter === 'near') {
        const ratio = item.target > 0 ? item.current / item.target : 0;
        if (item.unlocked || ratio < 0.25) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        if (
          !item.title.toLowerCase().includes(q) &&
          !item.condition.toLowerCase().includes(q) &&
          !item.category.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    // 排序優先權：可領取 > 已解鎖已領取 > 進度高到低
    return [...list].sort((a, b) => {
      const aClaimable = a.unlocked && !claimedSet.has(a.id) ? 2 : a.unlocked ? 1 : 0;
      const bClaimable = b.unlocked && !claimedSet.has(b.id) ? 2 : b.unlocked ? 1 : 0;
      if (aClaimable !== bClaimable) return bClaimable - aClaimable;
      const aRatio = a.target > 0 ? a.current / a.target : 0;
      const bRatio = b.target > 0 ? b.current / b.target : 0;
      return bRatio - aRatio;
    });
  }, [achievements, selectedCategory, statusFilter, searchQuery, claimedSet]);

  const fireGoldConfetti = () => {
    confetti({
      particleCount: 50,
      spread: 65,
      origin: { y: 0.6 },
      colors: ['#FDE68A', '#F59E0B', '#FFFBEB', '#38BDF8'],
    });
  };

  const handleClaimSingle = async (e: React.MouseEvent, item: InteractiveAchievement) => {
    e.stopPropagation();
    if (!onClaim || claimingId || isClaimingAll) return;
    setClaimingId(item.id);
    try {
      const ok = await onClaim(item.id);
      if (ok) fireGoldConfetti();
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimAllClick = async () => {
    if (!onClaimAll || isClaimingAll || claimableAchievements.length === 0) return;
    setIsClaimingAll(true);
    try {
      const ok = await onClaimAll();
      if (ok) fireGoldConfetti();
    } finally {
      setIsClaimingAll(false);
    }
  };

  return (
    <div className="space-y-5 select-none">
      {/* 1. 成就殿堂總覽儀表板（暗黑曜石 × 香檳金） */}
      <div className="relative rounded-2xl p-5 sm:p-6 bg-[#0a0f1c] border border-white/[0.08] border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden">
        <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-[26rem] h-32 bg-amber-400/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 space-y-5">
          {/* 上半部：標題、解鎖總進度、AP 積分與一鍵領獎 */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div className="flex items-start gap-3">
              <div className="w-[3px] h-11 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono font-bold tracking-[0.22em] text-amber-200/75 uppercase">
                    HALL OF ACHIEVEMENTS
                  </span>
                  <span className={cn('text-xs font-bold px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08]', honorRank.color)}>
                    {honorRank.title}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-black font-headline text-white">
                  {username} 的榮譽殿堂
                </h3>
                <p className="text-xs text-slate-400">
                  達成各項許願開包與收藏里程碑，領取專屬 <span className="text-[#FDE68A] font-semibold">P+ 紅利點數</span> 與成就積分
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* 進度與 AP 數值膠囊 */}
              <div className="flex items-center gap-4 px-4 py-2.5 rounded-xl bg-black/40 border border-white/[0.08]">
                <div>
                  <span className="text-[10px] text-slate-400 block">達成率</span>
                  <span className="text-base sm:text-lg font-black font-mono tabular-nums text-white">
                    {unlockedCount}
                    <span className="text-xs text-slate-500 font-normal">/{totalCount}</span>
                    <span className="ml-1.5 text-xs text-[#FDE68A]">({progressPercent}%)</span>
                  </span>
                </div>
                <div className="w-px h-7 bg-white/[0.08]" />
                <div>
                  <span className="text-[10px] text-slate-400 block">成就積分</span>
                  <span className="text-base sm:text-lg font-black font-mono tabular-nums text-[#FDE68A]">
                    {userCurrentAP.toLocaleString()}
                    <span className="text-[11px] text-slate-500 font-normal"> / {totalPossibleAP} AP</span>
                  </span>
                </div>
              </div>

              {/* 一鍵領取全部獎勵按鈕 */}
              {claimableAchievements.length > 0 && onClaimAll && (
                <Button
                  onClick={handleClaimAllClick}
                  disabled={isClaimingAll}
                  className="h-11 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs sm:text-sm shadow-lg shadow-amber-500/15 cursor-pointer tabular-nums"
                >
                  {isClaimingAll ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Gift className="w-4 h-4 mr-1.5" />
                  )}
                  <span>
                    一鍵領取 {claimableAchievements.length} 項 (+{totalClaimablePPoints.toLocaleString()} P+)
                  </span>
                </Button>
              )}
            </div>
          </div>

          {/* 總進度條 */}
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-black/50 border border-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-300 to-[#FDE68A] transition-all duration-700"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* 下半部：個人代表勳章展示槽 (3格) + 衝刺焦點 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* 代表勳章展示槽 */}
            <div className="lg:col-span-5 rounded-xl p-4 bg-white/[0.03] border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-[#FDE68A]" />
                  代表勳章展示槽
                </span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {showcaseIds.filter((id) => achievements.some((a) => a.id === id && a.unlocked)).length}/3
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {[0, 1, 2].map((slotIdx) => {
                  const badgeId = showcaseIds[slotIdx];
                  const badge = achievements.find((a) => a.id === badgeId && a.unlocked);
                  if (!badge) {
                    return (
                      <div
                        key={slotIdx}
                        className="h-20 rounded-xl border border-dashed border-white/[0.1] bg-black/30 flex flex-col items-center justify-center gap-1 text-slate-600"
                      >
                        <Award className="w-4 h-4 opacity-40" />
                        <span className="text-[10px]">點擊釘選</span>
                      </div>
                    );
                  }
                  const BIcon = badge.icon;
                  const style = RARITY_STYLES[badge.rarity];
                  return (
                    <button
                      key={badge.id}
                      type="button"
                      onClick={() => setInspectedAchievement(badge)}
                      className={cn(
                        'h-20 rounded-xl border p-2 flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer bg-white/[0.03] hover:bg-white/[0.06]',
                        style.border
                      )}
                    >
                      <BIcon className={cn('w-5 h-5', style.text)} />
                      <span className="text-[11px] font-bold text-slate-100 truncate max-w-full">
                        {badge.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 衝刺焦點（最接近解鎖） */}
            <div className="lg:col-span-7 rounded-xl p-4 bg-white/[0.03] border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-[#FDE68A]" />
                  即將達成焦點
                </span>
                <span className="text-[11px] text-slate-400">再加把勁即可領取 P+ 紅利</span>
              </div>
              {nearAchievements.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {nearAchievements.map((near) => {
                    const NIcon = near.icon;
                    const pct = Math.min(99, Math.round((near.current / Math.max(1, near.target)) * 100));
                    return (
                      <div
                        key={near.id}
                        className="rounded-xl p-3 bg-black/40 border border-white/[0.08] flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                              <NIcon className="w-4 h-4 text-[#FDE68A]" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{near.title}</p>
                              <p className="text-[10px] text-slate-400 truncate">{near.condition}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-[#FDE68A] bg-amber-400/10 border border-amber-300/30 px-1.5 py-0.5 rounded-full shrink-0 tabular-nums">
                            +{near.rewardPPoints} P+
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                            <span className="text-slate-400">
                              {near.current.toLocaleString()} / {near.target.toLocaleString()} {near.unit}
                            </span>
                            <span className="text-amber-200 font-bold">{pct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-[#FDE68A]"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                        {near.actionLink && (
                          <Link
                            href={near.actionLink}
                            className="inline-flex items-center justify-end gap-1 text-[11px] font-semibold text-amber-200 hover:text-[#FDE68A] transition-colors"
                          >
                            <span>{near.actionText || '前往達成'}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="h-20 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-center text-xs text-emerald-400 font-semibold gap-2">
                  <Crown className="w-4 h-4 text-[#FDE68A]" />
                  <span>恭喜！您已解鎖全站所有榮譽成就！</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. 篩選控制列 */}
      <div className="rounded-2xl p-4 bg-[#0a0f1c] border border-white/[0.08] space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* 狀態篩選 */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/[0.08]">
            {[
              { id: 'all', label: '全部', count: totalCount },
              { id: 'claimable', label: '可領取', count: claimableAchievements.length },
              { id: 'unlocked', label: '已解鎖', count: unlockedCount },
              { id: 'near', label: '即將達成', count: null },
              { id: 'locked', label: '未解鎖', count: totalCount - unlockedCount },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id as any)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 tabular-nums',
                    active
                      ? 'bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span
                      className={cn(
                        'text-[10px] font-mono px-1.5 py-0.2 rounded-full',
                        active
                          ? 'bg-[#120d02]/15 text-[#120d02]'
                          : tab.id === 'claimable' && tab.count > 0
                            ? 'bg-amber-400/20 text-[#FDE68A]'
                            : 'bg-white/[0.06] text-slate-400'
                      )}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 搜尋與檢視切換 */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 md:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋成就名稱或條件..."
                className="h-9 pl-8 rounded-xl bg-black/40 border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus-visible:ring-amber-300/40"
              />
            </div>
            <div className="flex items-center p-1 rounded-xl bg-black/40 border border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => setViewLayout('grid')}
                className={cn(
                  'p-1.5 rounded-lg transition-colors cursor-pointer',
                  viewLayout === 'grid' ? 'bg-amber-400/20 text-[#FDE68A]' : 'text-slate-400 hover:text-white'
                )}
                title="格狀檢視"
              >
                <Layers className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('detailed')}
                className={cn(
                  'p-1.5 rounded-lg transition-colors cursor-pointer',
                  viewLayout === 'detailed' ? 'bg-amber-400/20 text-[#FDE68A]' : 'text-slate-400 hover:text-white'
                )}
                title="條列檢視"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* 分類標籤 */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer',
                  active
                    ? 'bg-amber-400/[0.14] border-amber-300/50 text-[#FDE68A]'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06]'
                )}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. 成就卡片列表 */}
      {filteredAchievements.length === 0 ? (
        <div className="rounded-2xl p-12 bg-[#0a0f1c] border border-white/[0.08] text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-300">目前篩選條件下沒有符合的成就</p>
          <p className="text-xs text-slate-500">可嘗試切換其他分類或清除搜尋關鍵字</p>
        </div>
      ) : (
        <div
          className={cn(
            viewLayout === 'grid'
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
              : 'flex flex-col gap-3'
          )}
        >
          {filteredAchievements.map((item) => {
            const Icon = item.icon;
            const style = RARITY_STYLES[item.rarity];
            const isClaimed = claimedSet.has(item.id);
            const isClaimable = item.unlocked && !isClaimed;
            const isPinned = showcaseIds.includes(item.id);
            const pct = Math.min(100, Math.round((item.current / Math.max(1, item.target)) * 100));

            return (
              <div
                key={item.id}
                onClick={() => setInspectedAchievement(item)}
                className={cn(
                  'relative rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between gap-3.5 overflow-hidden',
                  isClaimable
                    ? 'bg-gradient-to-b from-amber-400/[0.12] via-[#0a0f1c] to-[#0a0f1c] border-amber-300/60 shadow-[0_12px_32px_rgba(245,158,11,0.12)]'
                    : item.unlocked
                      ? cn('bg-[#0a0f1c] hover:bg-white/[0.04]', style.border)
                      : 'bg-[#0a0f1c]/80 border-white/[0.07] hover:border-white/[0.14]'
                )}
              >
                {isClaimable && (
                  <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent pointer-events-none" />
                )}

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-11 h-11 rounded-xl border flex items-center justify-center shrink-0',
                        item.unlocked
                          ? cn(style.accentBg, style.border)
                          : 'bg-black/40 border-white/[0.08] opacity-60'
                      )}
                    >
                      {item.unlocked ? (
                        <Icon className={cn('w-5 h-5', style.text)} />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className={cn('text-sm font-bold truncate', item.unlocked ? 'text-white' : 'text-slate-300')}>
                          {item.title}
                        </h4>
                        <span className={cn('text-[10px] font-bold px-1.5 py-0.2 rounded-full border', style.badgeBg)}>
                          {style.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-1">{item.condition}</p>
                    </div>
                  </div>

                  {/* 釘選或狀態角標 */}
                  {item.unlocked && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleShowcase(item.id);
                      }}
                      className={cn(
                        'p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer',
                        isPinned
                          ? 'bg-amber-400/15 border-amber-300/45 text-[#FDE68A]'
                          : 'bg-white/[0.03] border-white/[0.08] text-slate-500 hover:text-slate-200'
                      )}
                      title={isPinned ? '取消釘選代表勳章' : '釘選至代表勳章槽'}
                    >
                      {isPinned ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>

                {/* 進度條 */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-slate-400">
                      {Math.min(item.current, item.target).toLocaleString()} / {item.target.toLocaleString()} {item.unit}
                    </span>
                    <span className={item.unlocked ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                      {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-black/50 border border-white/[0.05] overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        item.unlocked
                          ? 'bg-gradient-to-r from-amber-400 to-[#FDE68A]'
                          : 'bg-slate-600'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* 底部：獎勵資訊 + 領取／前往按鈕 */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/[0.1] border border-amber-300/30 text-[#FDE68A] font-bold">
                      <PPlusIcon className="w-3 h-3" />+{item.rewardPPoints.toLocaleString()}
                    </span>
                    <span className="text-slate-400">+{item.points} AP</span>
                  </div>

                  {isClaimable && onClaim ? (
                    <Button
                      size="sm"
                      disabled={claimingId === item.id || isClaimingAll}
                      onClick={(e) => handleClaimSingle(e, item)}
                      className="h-8 px-3 rounded-lg bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs cursor-pointer"
                    >
                      {claimingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <>
                          <Gift className="w-3.5 h-3.5 mr-1" />
                          領取獎勵
                        </>
                      )}
                    </Button>
                  ) : isClaimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      已領取
                    </span>
                  ) : item.actionLink ? (
                    <Link
                      href={item.actionLink}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-[#FDE68A] transition-colors"
                    >
                      <span>{item.actionText || '前往達成'}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. 成就詳情彈窗 */}
      <Dialog open={!!inspectedAchievement} onOpenChange={(open) => !open && setInspectedAchievement(null)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-md max-h-[88dvh] flex flex-col gap-0 p-0 overflow-hidden rounded-2xl bg-[#0a0f1c] border border-amber-300/35 border-t-2 border-t-amber-300/70 text-white shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
          {inspectedAchievement && (() => {
            const Icon = inspectedAchievement.icon;
            const style = RARITY_STYLES[inspectedAchievement.rarity];
            const isClaimed = claimedSet.has(inspectedAchievement.id);
            const isClaimable = inspectedAchievement.unlocked && !isClaimed;
            const pct = Math.min(100, Math.round((inspectedAchievement.current / Math.max(1, inspectedAchievement.target)) * 100));

            return (
              <>
                <DialogHeader className="p-5 border-b border-white/[0.08] bg-black/40 shrink-0">
                  <div className="flex items-center gap-3">
                    <div className={cn('w-12 h-12 rounded-xl border flex items-center justify-center shrink-0', style.accentBg, style.border)}>
                      <Icon className={cn('w-6 h-6', style.text)} />
                    </div>
                    <div className="min-w-0 text-left">
                      <div className="flex items-center gap-2">
                        <DialogTitle className="text-lg font-black text-white truncate">
                          {inspectedAchievement.title}
                        </DialogTitle>
                        <Badge variant="outline" className={cn('text-[10px] font-bold', style.badgeBg)}>
                          {style.label}
                        </Badge>
                      </div>
                      <DialogDescription className="text-xs text-slate-400 mt-0.5">
                        {inspectedAchievement.category} · {inspectedAchievement.condition}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="p-5 space-y-4 overflow-y-auto">
                  <p className="text-sm text-slate-300 italic leading-relaxed bg-white/[0.03] border border-white/[0.08] rounded-xl p-3.5">
                    「{inspectedAchievement.flavorText}」
                  </p>

                  <div className="rounded-xl p-4 bg-black/40 border border-white/[0.08] space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-400">達成進度</span>
                      <span className="text-white font-bold">
                        {Math.min(inspectedAchievement.current, inspectedAchievement.target).toLocaleString()} / {inspectedAchievement.target.toLocaleString()} {inspectedAchievement.unit} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-[#FDE68A]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs">
                      <span className="text-slate-400">解鎖獎勵</span>
                      <span className="font-mono font-black text-[#FDE68A] tabular-nums">
                        +{inspectedAchievement.rewardPPoints.toLocaleString()} P+ 紅利 · +{inspectedAchievement.points} AP
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 border-t border-white/[0.08] bg-black/40 flex items-center justify-end gap-2 shrink-0">
                  {isClaimable && onClaim ? (
                    <Button
                      disabled={claimingId === inspectedAchievement.id || isClaimingAll}
                      onClick={(e) => handleClaimSingle(e, inspectedAchievement)}
                      className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs sm:text-sm cursor-pointer"
                    >
                      {claimingId === inspectedAchievement.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <Gift className="w-4 h-4 mr-1.5" />
                          領取 +{inspectedAchievement.rewardPPoints.toLocaleString()} P+ 紅利
                        </>
                      )}
                    </Button>
                  ) : isClaimed ? (
                    <span className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-400 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      已領取此項成就獎勵
                    </span>
                  ) : inspectedAchievement.actionLink ? (
                    <Button
                      asChild
                      className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 text-[#120d02] font-black text-xs sm:text-sm"
                    >
                      <Link href={inspectedAchievement.actionLink}>
                        <span>{inspectedAchievement.actionText || '前往達成'}</span>
                        <ArrowUpRight className="w-4 h-4 ml-1" />
                      </Link>
                    </Button>
                  ) : null}

                  <Button
                    variant="outline"
                    onClick={() => setInspectedAchievement(null)}
                    className="h-10 px-4 rounded-xl border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    關閉
                  </Button>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
