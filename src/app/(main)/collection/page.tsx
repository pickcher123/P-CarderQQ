'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useSystemConfig } from '@/components/providers/system-config-provider';
import { useCardTemplatesByIds } from '@/lib/pool-cards-cache';
import { CardItem } from '@/components/card-item';
import { PLACEHOLDER_CARD_IMAGE } from '@/lib/placeholders';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import * as VisuallyHiddenPrimitive from "@radix-ui/react-visually-hidden";
import { 
  Ship, RefreshCw, Gem, Loader2, CheckSquare, Square, Shield, LayoutGrid, 
  Users, Users2, MapPin, SearchCode, X, Sparkles, ChevronRight, Package, 
  Library, Hash, Info, AlertTriangle, RotateCcw, Filter, ArrowUpDown, 
  RotateCw, ArrowLeft, Search, Check, Flame, SlidersHorizontal, Layers, Eye,
  Coins, Truck, ShieldCheck, HelpCircle, Crown, Award, Grid3X3, Grid2X2, CheckCheck, Gift, ExternalLink, Store
} from 'lucide-react';
import { useCollection, useUser, useFirestore, useMemoFirebase, useDoc } from '@/firebase';
import { getBonusMultiplier, isBonusEventActive } from '@/lib/bonus-event';
import { userLevels } from '@/components/member-level-crown';
import type { SystemConfig } from '@/types/system';
import { collection, doc, writeBatch, serverTimestamp, getDoc, increment, updateDoc, getDocs, arrayRemove, query, where } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import type { UserProfile } from '@/types/user-profile';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { PPlusIcon, CrossedCardsIcon, DiamondIcon } from '@/components/icons';
import { RefinedPoints } from '@/components/ui/refined-points';
import { motion, AnimatePresence } from 'framer-motion';
import { ClaimWonPrizeDialog, type WonPrizeClaim } from '@/components/prize-wheel-dialog';
import { SafeImage } from '@/components/safe-image';

type Rarity = 'common' | 'rare' | 'legendary';
type ShippingMethod = '7-11' | '郵寄' | '面交自取';

interface UserCard {
    id: string;
    cardId: string;
    isFoil: boolean;
    userId: string;
    category: string;
    rarity: Rarity;
    source?: string;
    breakTitle?: string;
    teamName?: string;
    serialNumber?: string;
    name?: string;
    cardName?: string;
    imageUrl?: string;
    backImageUrl?: string;
    sellPrice?: number;
    isPoints?: boolean;
    points?: number;
    poolId?: string;
    poolName?: string;
    ticketNumber?: number;
    tierCode?: string;
    isHybridBlindSpMode?: boolean;
}

interface AllCards {
    id: string;
    name: string;
    imageUrl: string;
    backImageUrl?: string;
    imageHint: string;
    sellPrice?: number;
    isSold?: boolean;
    category?: string;
    teamName?: string;
}

type MergedCard = UserCard & AllCards & { serialNumber: string; _isRealCard?: boolean };

const SHIPPING_FEE = 60;
const PICKUP_ADDRESS = "台北市中山區林森北路50號3樓之4";

// 依 UID 隔離的模組級記憶體快取：切換分頁回到收藏庫時 0ms 秒開，不需等整座 allCards 下載
const cachedUserCardsByUid = new Map<string, UserCard[]>();
const cachedWonPrizesByUid = new Map<string, WonPrizeClaim[]>();

export default function CollectionPage() {
  const router = useRouter();
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [convertingOverlay, setConvertingOverlay] = useState<{ count: number; label: string } | null>(null);
  const [previewCard, setPreviewCard] = useState<MergedCard | null>(null);
  const [isReportOpen, setIsReportOpen] = useState(false);
  
  // View mode & Rarity Filter
  const [viewMode, setViewMode] = useState<'grid' | 'compact'>('grid');
  const [filterRarity, setFilterRarity] = useState<'all' | 'legendary' | 'rare' | 'common'>('all');

  // Random Player Card Bulk Management States
  const [randomSellQty, setRandomSellQty] = useState<number>(1);
  const [randomSellTier, setRandomSellTier] = useState<'all' | number>('all');
  const [randomShipQty, setRandomShipQty] = useState<number>(1);
  const [isRandomCardsExpanded, setIsRandomCardsExpanded] = useState<boolean>(false);
  const [isRandomSellDialogOpen, setIsRandomSellDialogOpen] = useState<boolean>(false);
  const [isQuickSellDialogOpen, setIsQuickSellDialogOpen] = useState<boolean>(false);
  const [isShippingDialogOpen, setIsShippingDialogOpen] = useState<boolean>(false);
  const hasPrefilledShippingRef = useRef<boolean>(false);

  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>('7-11');
  const [shippingName, setShippingName] = useState('');
  const [shippingPhone, setShippingPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingStoreId, setShippingStoreId] = useState('');
  const [shippingStoreName, setShippingStoreName] = useState('');
  const [storeSuggestions, setStoreSuggestions] = useState<Array<{ storeId: string; storeName: string; rawName: string; address: string }>>([]);
  const [isSearchingStore, setIsSearchingStore] = useState(false);
  const [verifiedStoreAddress, setVerifiedStoreAddress] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'standard' | 'prizes' | 'break' | 'random'>('all');
  const [sortOption, setSortOption] = useState<'price_desc' | 'price_asc' | 'unsold' | 'latest'>('latest');
  const [visibleStandardCount, setVisibleStandardCount] = useState<number>(36);
  const [visibleBreakCount, setVisibleBreakCount] = useState<number>(24);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    setVisibleStandardCount(36);
    setVisibleBreakCount(24);
  }, [activeTab, filterCategory, filterRarity, debouncedSearchQuery, sortOption]);

  const userProfileRef = useMemoFirebase(() => {
    if (!firestore || !user?.uid) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user?.uid]);
  const { data: userProfile } = useDoc<UserProfile>(userProfileRef);

  const { systemConfig } = useSystemConfig();
  const bonusMultiplier = useMemo(() => {
    return getBonusMultiplier(systemConfig?.bonusEvent, 'recycling');
  }, [systemConfig]);
  const isBonusActive = useMemo(() => {
    return isBonusEventActive(systemConfig?.bonusEvent);
  }, [systemConfig]);

  useEffect(() => {
    if (userProfile && !hasPrefilledShippingRef.current) {
      hasPrefilledShippingRef.current = true;
      setShippingName(userProfile.realName || userProfile.username || '');
      setShippingPhone(userProfile.phone || '');
      const savedAddr = userProfile.address || '';
      setShippingAddress(savedAddr);
      // 若個人檔案曾留存 7-11 店號或門市資訊，自動帶入對應欄位
      const storeIdMatch = savedAddr.match(/\b(\d{6})\b/);
      if (storeIdMatch) {
        setShippingStoreId(storeIdMatch[1]);
        const cleanedName = savedAddr
          .replace(/7-?11/gi, '')
          .replace(/\(?\s*店號[:：\s]*\d{6}\s*\)?/g, '')
          .replace(storeIdMatch[1], '')
          .trim();
        if (cleanedName) setShippingStoreName(cleanedName);
      } else if (/7-?11|門市/.test(savedAddr)) {
        setShippingStoreName(savedAddr.replace(/7-?11/gi, '').trim());
      }
    }
  }, [userProfile]);

  const { data: liveUserCards, isLoading: isLoadingUserCardsRaw, forceRefetch } = useCollection<UserCard>(
    useMemoFirebase(() => (firestore && user?.uid) ? collection(firestore, 'users', user.uid, 'userCards') : null, [firestore, user?.uid])
  );

  const userCards = useMemo(() => {
    if (!user?.uid) return null;
    if (liveUserCards) {
      cachedUserCardsByUid.set(user.uid, liveUserCards);
      return liveUserCards;
    }
    return cachedUserCardsByUid.get(user.uid) ?? null;
  }, [liveUserCards, user?.uid]);

  const isLoadingUserCards = isLoadingUserCardsRaw && userCards === null;

  // 只針對玩家實際擁有的 cardId 按需批次載入模板（每批 30 筆，與首頁/抽卡頁共用快取），不再下載整座 allCards 資料庫
  const ownedCardIds = useMemo(() => {
    if (!userCards) return [];
    return userCards
      .map(c => c.cardId)
      .filter((id): id is string => Boolean(id && !id.startsWith('random-player-')));
  }, [userCards]);

  const cardMap = useCardTemplatesByIds(firestore, ownedCardIds);

  // 讀取會員尚未兌換的命運轉盤實體獎品卡
  const wonPrizesQuery = useMemoFirebase(() => {
    if (!firestore || !user?.uid) return null;
    return query(collection(firestore, 'users', user.uid, 'wonPrizes'), where('status', '==', 'unclaimed'));
  }, [firestore, user?.uid]);
  const { data: liveWonPrizes, isLoading: isLoadingWonPrizesRaw, forceRefetch: refetchWonPrizes } = useCollection<WonPrizeClaim>(wonPrizesQuery);

  const rawWonPrizes = useMemo(() => {
    if (!user?.uid) return null;
    if (liveWonPrizes) {
      cachedWonPrizesByUid.set(user.uid, liveWonPrizes);
      return liveWonPrizes;
    }
    return cachedWonPrizesByUid.get(user.uid) ?? null;
  }, [liveWonPrizes, user?.uid]);

  const isLoadingWonPrizes = isLoadingWonPrizesRaw && rawWonPrizes === null;
  const isLoadingCards = false;

  const allUnclaimedWonPrizes = useMemo(() => {
    if (!rawWonPrizes) return [];
    return rawWonPrizes.filter(p => p.status !== 'claimed');
  }, [rawWonPrizes]);

  const filteredWonPrizes = useMemo(() => {
    if (activeTab !== 'all' && activeTab !== 'prizes') return [];
    if (filterCategory) return [];
    let list = [...allUnclaimedWonPrizes];
    if (debouncedSearchQuery.trim()) {
      const q = debouncedSearchQuery.toLowerCase().trim();
      list = list.filter(p =>
        p.itemName?.toLowerCase().includes(q) ||
        `#${p.winningSpot}`.includes(q)
      );
    }
    if (sortOption === 'price_desc') {
      list.sort((a, b) => (b.pointsValue || 0) - (a.pointsValue || 0));
    } else if (sortOption === 'price_asc') {
      list.sort((a, b) => (a.pointsValue || 0) - (b.pointsValue || 0));
    } else {
      list.sort((a, b) => (b.wonAt?.seconds || 0) - (a.wonAt?.seconds || 0));
    }
    return list;
  }, [allUnclaimedWonPrizes, activeTab, filterCategory, debouncedSearchQuery, sortOption]);
  
  const mergedCards: MergedCard[] = useMemo(() => {
    if (!userCards) return [];
    return userCards
      .filter(userCard => !(userCard as any).isRecycled && !(userCard as any).redeemedAsPoints && (userCard as any).status !== 'recycled')
      .map(userCard => {
      const isExplicitRandomId = Boolean(userCard.cardId?.startsWith('random-player-'));
      const cardDetails = !isExplicitRandomId && userCard.cardId ? cardMap.get(userCard.cardId) : undefined;

      if (cardDetails) {
        const cleanUserCat = userCard.category && !['all', '抽賞', 'normal', 'general', '紅利'].includes(userCard.category)
          ? userCard.category
          : '';
        const resolvedCategory = (cardDetails.category && !['all', '抽賞'].includes(cardDetails.category))
          ? cardDetails.category
          : (cleanUserCat || '一般');

        return {
          ...userCard,
          ...cardDetails,
          id: userCard.id,
          cardId: userCard.cardId,
          userId: userCard.userId,
          rarity: userCard.rarity || (cardDetails as any).rarity || 'common',
          isFoil: Boolean(userCard.isFoil || userCard.rarity === 'legendary'),
          source: userCard.source,
          breakTitle: userCard.breakTitle,
          teamName: userCard.teamName || cardDetails.teamName,
          name: cardDetails.name || userCard.name || userCard.cardName || '典藏球員卡',
          imageUrl: cardDetails.imageUrl || userCard.imageUrl || PLACEHOLDER_CARD_IMAGE,
          backImageUrl: cardDetails.backImageUrl || userCard.backImageUrl,
          imageHint: cardDetails.imageHint || cardDetails.name || '典藏球員卡',
          sellPrice: cardDetails.sellPrice ?? userCard.sellPrice ?? 10,
          category: resolvedCategory,
          serialNumber: userCard.serialNumber || '0000',
          _isRealCard: true,
        } as MergedCard;
      }

      if (
        isExplicitRandomId ||
        userCard.isPoints ||
        userCard.category === '紅利' ||
        userCard.name?.includes('隨機球員') ||
        userCard.name?.includes('普/特')
      ) {
        return {
          ...userCard,
          name: userCard.name || '隨機球員 普/特 卡',
          imageUrl: PLACEHOLDER_CARD_IMAGE,
          imageHint: '幸運獲獎',
          category: '抽賞',
          isSold: false,
          sellPrice: userCard.points || 50,
          serialNumber: userCard.serialNumber || '0000',
          _isRealCard: false,
        } as MergedCard;
      }

      // 若管理員曾刪除/異動主檔卡片，仍以快照欄位保底呈現，確保玩家抽中的大獎永遠不會從收藏庫消失
      if (userCard.cardId) {
        const fallbackCategory = userCard.category && !['all', '抽賞', 'normal', 'general', '紅利'].includes(userCard.category)
          ? userCard.category
          : '一般';
        return {
          ...userCard,
          name: userCard.name || userCard.cardName || '典藏球員卡',
          imageUrl: userCard.imageUrl || PLACEHOLDER_CARD_IMAGE,
          backImageUrl: userCard.backImageUrl,
          imageHint: userCard.name || '典藏球員卡',
          category: fallbackCategory,
          isSold: false,
          sellPrice: userCard.sellPrice ?? 10,
          serialNumber: userCard.serialNumber || '0000',
          _isRealCard: true,
        } as MergedCard;
      }

      return null;
    }).filter((c): c is MergedCard => c !== null);
  }, [userCards, cardMap]);

  // Categories list
  const allCategories = useMemo(() => {
    const cats = new Set<string>();
    mergedCards.forEach(c => {
      if (c.category && c.category !== 'all') cats.add(c.category);
    });
    return Array.from(cats);
  }, [mergedCards]);

  // Collector Tier Calculation
  const collectorTier = useMemo(() => {
    const count = mergedCards.length;
    if (count >= 50) return { level: 4, name: '傳奇卡神', title: 'Mythic Titan', color: 'from-amber-400 via-yellow-200 to-amber-500 text-amber-300', bgGlow: 'bg-amber-500/15 border-amber-400/40 text-amber-300' };
    if (count >= 20) return { level: 3, name: '名人堂名家', title: 'Hall of Fame', color: 'from-purple-400 via-pink-300 to-purple-500 text-purple-300', bgGlow: 'bg-purple-500/15 border-purple-400/40 text-purple-300' };
    if (count >= 5) return { level: 2, name: '資深藏家', title: 'Pro Collector', color: 'from-cyan-400 via-sky-300 to-blue-500 text-cyan-300', bgGlow: 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300' };
    return { level: 1, name: '新秀鑑賞家', title: 'Rookie Collector', color: 'from-emerald-400 via-teal-300 to-emerald-500 text-emerald-300', bgGlow: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300' };
  }, [mergedCards.length]);

  const isRandomPlayerCard = (card: MergedCard) => {
    if (card._isRealCard) return false;
    return Boolean(
      card.cardId?.startsWith('random-player-') ||
      card.isPoints ||
      card.name?.includes('隨機球員') ||
      card.name?.includes('普/特')
    );
  };

  // Filter & Search Logic
  const filteredMergedCards = useMemo(() => {
    return mergedCards.filter(card => {
      // Tab filter
      if (activeTab === 'standard' && (card.source === 'group-break' || isRandomPlayerCard(card))) return false;
      if (activeTab === 'break' && card.source !== 'group-break') return false;
      if (activeTab === 'random' && !isRandomPlayerCard(card)) return false;

      // Rarity filter
      if (filterRarity !== 'all' && card.rarity !== filterRarity) return false;

      // Category filter
      if (filterCategory && card.category !== filterCategory) return false;

      // Search filter
      if (debouncedSearchQuery.trim()) {
        const query = debouncedSearchQuery.toLowerCase().trim();
        const matchName = card.name?.toLowerCase().includes(query);
        const matchCategory = card.category?.toLowerCase().includes(query);
        const matchTeam = card.teamName?.toLowerCase().includes(query);
        const matchSerial = card.serialNumber?.toLowerCase().includes(query);
        if (!matchName && !matchCategory && !matchTeam && !matchSerial) return false;
      }

      return true;
    });
  }, [mergedCards, activeTab, filterCategory, filterRarity, debouncedSearchQuery]);

  const memberLevelInfo = useMemo(() => {
    const levelName = userProfile?.userLevel || '新手收藏家';
    const base = userLevels.find(l => l.level === levelName) || userLevels[0];
    const configured = systemConfig?.levelBenefits?.find(b => b.level === levelName);
    const rebateRate =
      typeof configured?.cashbackRate === 'number' && Number.isFinite(configured.cashbackRate)
        ? configured.cashbackRate
        : base.rebateRate;
    return { ...base, rebateRate };
  }, [userProfile?.userLevel, systemConfig?.levelBenefits]);

  // 統一計算單張卡片買回／變現估值（依模式與賞別區分）
  const calculateCardBuyback = useCallback((
    card: Pick<MergedCard, 'name' | 'sellPrice' | 'source' | 'tierCode' | 'isHybridBlindSpMode' | 'isPoints' | 'cardId'>
  ) => {
    if (card.source === 'group-break') {
      return { diamonds: 0, pPoints: 0, rebateRatePct: 0 };
    }
    if (Boolean(card.isPoints) && Number((card as any).points || 0) > 50) {
      return { diamonds: Math.round(Number((card as any).points)), pPoints: 0, rebateRatePct: 0 };
    }
    if (isRandomPlayerCard(card as MergedCard) || card.name?.includes('隨機球員')) {
      const rawPoints = Number((card as any).points || 0);
      if (Number.isFinite(rawPoints) && rawPoints > 0 && rawPoints < 50) {
        return { diamonds: Math.round(rawPoints), pPoints: 0, rebateRatePct: 0 };
      }
      return { diamonds: 40, pPoints: 0, rebateRatePct: 0 };
    }

    const basePrice = card.sellPrice || 10;
    const rebateRatePct = memberLevelInfo.rebateRate || 0;
    const mult = bonusMultiplier || 1;
    const isGodPack = Boolean(card.isHybridBlindSpMode || card.tierCode);
    const isBetting = card.source === 'betting' || card.source === 'bet' || card.source === 'direct-buy';

    if (isGodPack) {
      const isTierCD = card.tierCode === 'C' || card.tierCode === 'D';
      const rate = isTierCD ? 0.9 : 0.8;
      const diamonds = Math.round(basePrice * rate);
      const pPoints = Math.round(basePrice * (rebateRatePct / 100) * mult);
      return {
        diamonds,
        pPoints,
        rebateRatePct,
      };
    }

    if (isBetting) {
      return {
        diamonds: Math.round(basePrice * 0.9),
        pPoints: 0,
        rebateRatePct: 0,
      };
    }

    return {
      diamonds: Math.round(basePrice * 0.8),
      pPoints: 0,
      rebateRatePct: 0,
    };
  }, [memberLevelInfo.rebateRate, bonusMultiplier]);

  // Sort Logic (依實際顯示之買回鑽石價值或最新加入時間排序)
  const sortedMergedCards = useMemo(() => {
    const list = [...filteredMergedCards];
    if (sortOption === 'price_desc') {
      list.sort((a, b) => calculateCardBuyback(b).diamonds - calculateCardBuyback(a).diamonds);
    } else if (sortOption === 'price_asc') {
      list.sort((a, b) => calculateCardBuyback(a).diamonds - calculateCardBuyback(b).diamonds);
    } else if (sortOption === 'unsold') {
      list.sort((a, b) => (a.isSold ? 1 : -1) - (b.isSold ? 1 : -1));
    } else if (sortOption === 'latest') {
      const getTimeSec = (c: any) =>
        Number(c?.createdAt?.seconds ?? c?.acquiredAt?.seconds ?? 0);
      list.sort((a, b) => getTimeSec(b) - getTimeSec(a));
    }
    return list;
  }, [filteredMergedCards, sortOption, calculateCardBuyback]);

  // 當卡片清單變動或切換篩選條件時，自動移除已不存在或已被篩掉隱藏的選取 ID，避免誤賣／誤出貨
  useEffect(() => {
    const visibleIdSet = new Set(filteredMergedCards.map((c) => c.id));
    setSelectedCardIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visibleIdSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [filteredMergedCards]);

  const randomPlayerCards = useMemo(() => {
    return mergedCards.filter(isRandomPlayerCard);
  }, [mergedCards]);

  const randomTotalDiamonds = useMemo(() => {
    return randomPlayerCards.reduce((sum, c) => sum + calculateCardBuyback(c).diamonds, 0);
  }, [randomPlayerCards, calculateCardBuyback]);

  // 依買回鑽石面額分組（例如 40 鑽、10 鑽）
  const randomBuybackBreakdown = useMemo(() => {
    const map = new Map<number, MergedCard[]>();
    for (const c of randomPlayerCards) {
      const val = calculateCardBuyback(c).diamonds;
      const list = map.get(val);
      if (list) list.push(c);
      else map.set(val, [c]);
    }
    return Array.from(map.entries())
      .map(([diamonds, cards]) => ({ diamonds, count: cards.length, cards }))
      .sort((a, b) => b.diamonds - a.diamonds);
  }, [randomPlayerCards, calculateCardBuyback]);

  const activeRandomSellCards = useMemo(() => {
    if (randomSellTier === 'all') return randomPlayerCards;
    return randomPlayerCards.filter((c) => calculateCardBuyback(c).diamonds === randomSellTier);
  }, [randomPlayerCards, randomSellTier, calculateCardBuyback]);

  const randomSellPreviewDiamonds = useMemo(() => {
    return activeRandomSellCards
      .slice(0, Math.max(0, randomSellQty))
      .reduce((sum, c) => sum + calculateCardBuyback(c).diamonds, 0);
  }, [activeRandomSellCards, randomSellQty, calculateCardBuyback]);

  // Keep randomSellQty and randomShipQty within bounds
  useEffect(() => {
    if (randomPlayerCards.length > 0) {
      setRandomSellQty(prev => Math.min(Math.max(1, prev), randomPlayerCards.length));
      setRandomShipQty(prev => Math.min(Math.max(1, prev), randomPlayerCards.length));
    }
  }, [randomPlayerCards.length]);

  const standardCards = useMemo(() => sortedMergedCards.filter(c => c.source !== 'group-break'), [sortedMergedCards]);
  const uniqueStandardCards = useMemo(() => sortedMergedCards.filter(c => c.source !== 'group-break' && !isRandomPlayerCard(c)), [sortedMergedCards]);
  const groupBreakCards = useMemo(() => sortedMergedCards.filter(c => c.source === 'group-break'), [sortedMergedCards]);

  // Total Portfolio Valuation (與實際買回規則完全同步)
  const portfolioStats = useMemo(() => {
    let totalEstimatedDiamonds = 0;
    let totalEstimatedPPoints = 0;

    mergedCards.forEach(card => {
      if (card.source === 'group-break') return;
      const val = calculateCardBuyback(card);
      totalEstimatedDiamonds += val.diamonds;
      totalEstimatedPPoints += val.pPoints;
    });

    return {
      totalCards: mergedCards.length + allUnclaimedWonPrizes.length,
      standardCount: mergedCards.filter(c => c.source !== 'group-break').length,
      uniqueCount: mergedCards.filter(c => c.source !== 'group-break' && !isRandomPlayerCard(c)).length,
      prizeCount: allUnclaimedWonPrizes.length,
      breakCount: mergedCards.filter(c => c.source === 'group-break').length,
      randomCount: randomPlayerCards.length,
      totalDiamonds: Math.round(totalEstimatedDiamonds),
      totalPPoints: Math.round(totalEstimatedPPoints)
    };
  }, [mergedCards, randomPlayerCards, allUnclaimedWonPrizes, calculateCardBuyback]);

  const handleSelectRandomCards = () => {
    const randomCardIds = randomPlayerCards.map(c => c.id);
    const allRandomSelected = randomCardIds.length > 0 && randomCardIds.every(id => selectedCardIds.has(id));
    
    setSelectedCardIds(prev => {
      const next = new Set(prev);
      if (allRandomSelected) {
        randomCardIds.forEach(id => next.delete(id));
      } else {
        randomCardIds.forEach(id => next.add(id));
      }
      return next;
    });
  };

  const handleQuickSellRandomCount = async (count: number) => {
    const targetPool = activeRandomSellCards;
    if (isProcessing || count <= 0 || !user || targetPool.length === 0) return;
    const actualCount = Math.min(count, targetPool.length);
    setIsProcessing(true);
    setConvertingOverlay({
      count: actualCount,
      label: randomSellTier === 'all' ? '普／特卡快速買回' : `普／特卡 (${randomSellTier} 鑽) 買回`,
    });
    try {
      const idToken = await user.getIdToken();
      let totalSold = 0;
      let totalDiamonds = 0;
      const allSoldIds: string[] = [];

      if (randomSellTier !== 'all') {
        const targetIds = targetPool.slice(0, actualCount).map((c) => c.id);
        for (let i = 0; i < targetIds.length; i += 50) {
          const chunkIds = targetIds.slice(i, i + 50);
          const res = await fetch('/api/collection/recycle', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${idToken}`,
            },
            body: JSON.stringify({ mode: 'selected', userCardIds: chunkIds }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) {
            throw new Error(data.error || '處理請求時發生錯誤。');
          }
          totalSold += Number(data.count || 0);
          totalDiamonds += Number(data.diamonds || 0);
          if (Array.isArray(data.soldUserCardIds)) {
            allSoldIds.push(...data.soldUserCardIds);
          }
        }
      } else {
        let remaining = actualCount;
        while (remaining > 0) {
          const batchCount = Math.min(remaining, 100);
          const res = await fetch('/api/collection/recycle', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${idToken}`,
            },
            body: JSON.stringify({ mode: 'random_count', count: batchCount }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) {
            throw new Error(data.error || '處理請求時發生錯誤。');
          }
          const soldNow = Number(data.count || 0);
          totalSold += soldNow;
          totalDiamonds += Number(data.diamonds || 0);
          if (Array.isArray(data.soldUserCardIds)) {
            allSoldIds.push(...data.soldUserCardIds);
          }
          remaining -= batchCount;
          if (soldNow < batchCount) break;
        }
      }

      toast({
        title: "普特卡轉點成功！",
        description: `已成功將 ${totalSold} 張普特卡買回，獲得 +${totalDiamonds.toLocaleString()} 鑽石！`,
      });
      if (user?.uid) cachedUserCardsByUid.delete(user.uid);
      setIsRandomSellDialogOpen(false);
      setSelectedCardIds(prev => {
        const next = new Set(prev);
        allSoldIds.forEach((id: string) => next.delete(id));
        return next;
      });
      if (forceRefetch) forceRefetch();
    } catch (e: any) {
      console.error(e);
      toast({ variant: "destructive", title: "轉點失敗", description: e?.message || "處理請求時發生錯誤。" });
    } finally {
      setIsProcessing(false);
      setConvertingOverlay(null);
    }
  };

  const handleSelectRandomForShipping = (count: number) => {
    if (count <= 0 || randomPlayerCards.length === 0) return;
    const actualCount = Math.min(count, randomPlayerCards.length);
    const cardsToShip = randomPlayerCards.slice(0, actualCount);
    setSelectedCardIds(new Set(cardsToShip.map(c => c.id)));
    toast({ 
      title: `已選取 ${actualCount} 張普特卡`, 
      description: "請點擊右下方浮動按鈕【申請出貨】填寫物流資料寄送。" 
    });
  };

  const hasFreeShipping = useMemo(() => {
      if (!userProfile || !systemConfig?.levelBenefits) return false;
      const benefit = systemConfig.levelBenefits.find(b => b.level === userProfile.userLevel);
      return benefit?.freeShipping || false;
  }, [userProfile, systemConfig]);

  const handleSelectCard = (userCardId: string, isSelected: boolean) => {
    setSelectedCardIds(prev => {
      const newSet = new Set(prev);
      if (isSelected) newSet.add(userCardId);
      else newSet.delete(userCardId);
      return newSet;
    });
  };

  const handleSelectAllVisible = () => {
    if (sortedMergedCards.every(c => selectedCardIds.has(c.id))) {
      // Deselect all visible
      setSelectedCardIds(prev => {
        const next = new Set(prev);
        sortedMergedCards.forEach(c => next.delete(c.id));
        return next;
      });
    } else {
      // Select all visible
      setSelectedCardIds(prev => {
        const next = new Set(prev);
        sortedMergedCards.forEach(c => next.add(c.id));
        return next;
      });
    }
  };

  const handleClearSelection = () => {
    setSelectedCardIds(new Set());
  };

  const conversionValues = useMemo(() => {
    const cardsToSell = mergedCards.filter(c => selectedCardIds.has(c.id) && c.source !== 'group-break');
    const ineligibleCount = mergedCards.filter(c => selectedCardIds.has(c.id) && c.source === 'group-break').length;
    let diamonds = 0;
    let pPoints = 0;
    const rebateRatePct = memberLevelInfo.rebateRate || 0;
    
    cardsToSell.forEach(card => {
        const val = calculateCardBuyback(card);
        diamonds += val.diamonds;
        pPoints += val.pPoints;
    });

    return {
        diamonds: Math.round(diamonds),
        pPoints: Math.round(pPoints),
        eligibleCount: cardsToSell.length,
        ineligibleCount,
        isBonusActive: isBonusActive && (bonusMultiplier > 1),
        bonusMultiplier,
        rebateRatePct,
    };
  }, [mergedCards, selectedCardIds, bonusMultiplier, isBonusActive, memberLevelInfo.rebateRate, calculateCardBuyback]);

  const handleQuickSell = async () => {
    if (isProcessing || selectedCardIds.size === 0 || !user) return;
    const cardsToSell = mergedCards.filter(c => selectedCardIds.has(c.id) && c.source !== 'group-break');
    if (cardsToSell.length === 0) {
        toast({ variant: "destructive", title: "轉點失敗", description: "所選項目均為團拆限定，無法進行轉點。" });
        return;
    }
    setIsProcessing(true);
    setConvertingOverlay({ count: cardsToSell.length, label: '卡片資產轉點結算' });
    const succeededIds: string[] = [];
    let totalDiamonds = 0;
    let totalPPoints = 0;
    try {
      const idToken = await user.getIdToken();
      const allIds = cardsToSell.map(c => c.id);

      for (let i = 0; i < allIds.length; i += 50) {
        const chunkIds = allIds.slice(i, i + 50);
        const res = await fetch('/api/collection/recycle', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            mode: 'selected',
            userCardIds: chunkIds,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          throw new Error(data.error || '處理請求時發生錯誤。');
        }
        succeededIds.push(...chunkIds);
        totalDiamonds += Number(data.diamonds || 0);
        totalPPoints += Number(data.pPoints || 0);
      }

      if (user?.uid) cachedUserCardsByUid.delete(user.uid);
      toast({ title: "快速轉點成功！", description: `已將卡片資產轉換為 ${totalDiamonds.toLocaleString()} 💎 與 ${totalPPoints.toLocaleString()} P點。` });
      setIsQuickSellDialogOpen(false);
      setSelectedCardIds(new Set());
      if (forceRefetch) forceRefetch();
    } catch (e: any) {
      console.error(e);
      if (succeededIds.length > 0) {
        if (user?.uid) cachedUserCardsByUid.delete(user.uid);
        setSelectedCardIds(prev => {
          const next = new Set(prev);
          succeededIds.forEach(id => next.delete(id));
          return next;
        });
        if (forceRefetch) forceRefetch();
        toast({
          variant: "destructive",
          title: `部分轉點完成（已入帳 ${succeededIds.length} 張）`,
          description: `已入帳 ${totalDiamonds.toLocaleString()} 💎、${totalPPoints.toLocaleString()} P點，剩餘批次失敗：${e?.message || "請稍後重試。"}`,
        });
      } else {
        toast({ variant: "destructive", title: "轉點失敗", description: e?.message || "處理請求時發生錯誤。" });
      }
    } finally {
      setIsProcessing(false);
      setConvertingOverlay(null);
    }
  };

  const handleLookup711Store = async (rawQuery?: string, silent = false) => {
    const q = (rawQuery ?? (shippingStoreName.trim() || shippingStoreId.trim())).trim();
    if (!q || q.length < 2) {
      if (!silent) {
        toast({ variant: 'destructive', title: '請先輸入門市名稱或 6 碼店號', description: '例如輸入「長津」或「960096」再點查詢。' });
      }
      return null;
    }

    setIsSearchingStore(true);
    try {
      const res = await fetch(`/api/logistics/711-store?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('lookup failed');
      const data = await res.json();
      const stores: Array<{ storeId: string; storeName: string; rawName: string; address: string }> = data.stores || [];

      if (stores.length === 0) {
        setStoreSuggestions([]);
        setVerifiedStoreAddress(null);
        if (!silent) {
          toast({ variant: 'destructive', title: '查無此 7-11 門市', description: '請確認門市名稱是否正確，或點右上角開啟官方地圖查詢。' });
        }
        return null;
      }

      const cleanedTarget = q.replace(/7-?11|門市$|店$/gi, '').trim();
      const exactMatch = stores.find(s => s.rawName === cleanedTarget || s.storeId === cleanedTarget);

      if (stores.length === 1 || exactMatch) {
        const picked = exactMatch || stores[0];
        setShippingStoreId(picked.storeId);
        setShippingStoreName(picked.storeName);
        setVerifiedStoreAddress(picked.address);
        setStoreSuggestions([]);
        if (!silent) {
          toast({ title: '已自動帶入 7-11 門市店號', description: `${picked.storeName}（店號 ${picked.storeId}）` });
        }
        return picked;
      }

      setStoreSuggestions(stores);
      setVerifiedStoreAddress(null);
      return null;
    } catch {
      if (!silent) {
        toast({ variant: 'destructive', title: '自動查詢失敗', description: '暫時無法連線至 7-11 門市資料庫，請改用官方地圖查詢。' });
      }
      return null;
    } finally {
      setIsSearchingStore(false);
    }
  };

  const handleShipping = async () => {
    if (isProcessing) return;
    let cleanStoreId = shippingStoreId.replace(/\D/g, '').trim();
    let cleanStoreName = shippingStoreName.trim();

    if (shippingMethod === '7-11') {
      if (!cleanStoreId && !cleanStoreName) {
        toast({ variant: 'destructive', title: '請填寫 7-11 門市資訊', description: '請輸入門市名稱或 6 碼門市店號。' });
        return;
      }
      if (cleanStoreId && cleanStoreId.length !== 6) {
        toast({ variant: 'destructive', title: '門市店號格式錯誤', description: '7-11 門市店號應為 6 碼數字（例如：960096）。' });
        return;
      }
    }

    const cardsToShip = mergedCards.filter(c => selectedCardIds.has(c.id));
    if (cardsToShip.length === 0 || !user || !firestore || !shippingName.trim() || !shippingPhone.trim()) {
        toast({ variant: 'destructive', title: '錯誤', description: '所有收件資訊與出貨卡片皆為必填。'});
        return;
    }
    if (cardsToShip.length > 400) {
        toast({ variant: 'destructive', title: '超過單筆出貨上限', description: '單筆運單最多可寄送 400 張卡片，請分批申請出貨。' });
        return;
    }

    const fee = (shippingMethod === '面交自取' || hasFreeShipping) ? 0 : SHIPPING_FEE;
    if (fee > 0 && (userProfile?.points ?? 0) < fee) {
        toast({ variant: 'destructive', title: '鑽石餘額不足', description: `出貨手續費需要 ${fee} 鑽石，目前僅有 ${(userProfile?.points ?? 0).toLocaleString()} 鑽石。` });
        return;
    }

    setIsProcessing(true);
    try {
      // 若客人只輸入門市名稱忘了填店號（或只輸入店號未填名稱），送出前自動向 7-11 官方資料庫補抓一次
      if (shippingMethod === '7-11' && ((!cleanStoreId && cleanStoreName) || (cleanStoreId && !cleanStoreName))) {
        const autoMatched = await handleLookup711Store(cleanStoreId || cleanStoreName, true);
        if (autoMatched) {
          cleanStoreId = autoMatched.storeId;
          cleanStoreName = autoMatched.storeName;
        }
      }

      const finalAddress =
        shippingMethod === '面交自取'
          ? `${PICKUP_ADDRESS} (自取)`
          : shippingMethod === '7-11'
            ? cleanStoreId && cleanStoreName
              ? `7-11 ${cleanStoreName} (店號 ${cleanStoreId})`
              : cleanStoreId
                ? `7-11 店號 ${cleanStoreId}`
                : `7-11 ${cleanStoreName}`
            : shippingAddress.trim();

      if (!finalAddress) {
        toast({ variant: 'destructive', title: '錯誤', description: '所有收件資訊皆為必填。'});
        return;
      }

      const idToken = await user.getIdToken();
      const res = await fetch('/api/shipping/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          userCardIds: cardsToShip.map(c => c.id),
          name: shippingName.trim(),
          phone: shippingPhone.trim(),
          address: finalAddress,
          shippingMethod,
          ...(shippingMethod === '7-11' ? { storeId: cleanStoreId || null, storeName: cleanStoreName || null } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ variant: "destructive", title: "出貨失敗", description: data?.error || "權限不足或發生內部錯誤。" });
        return;
      }

      if (user?.uid) cachedUserCardsByUid.delete(user.uid);
      toast({ title: "出貨請求已提交！", description: "我們將盡快為您備貨出貨，請至會員中心追蹤物流進度。" });
      setIsShippingDialogOpen(false);
      setSelectedCardIds(new Set());
      if (forceRefetch) forceRefetch();
    } catch (e: any) {
      console.error(e);
      toast({ variant: "destructive", title: "出貨失敗", description: e?.message || "權限不足或發生內部錯誤。" });
    } finally { setIsProcessing(false); }
  };

  if (!isUserLoading && !user) return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center space-y-5 animate-fade-in-up">
      <div className="w-16 h-16 rounded-2xl bg-amber-400/10 border border-amber-300/35 flex items-center justify-center shadow-[0_0_32px_rgba(253,230,138,0.12)]">
        <Crown className="w-7 h-7 text-[#FDE68A]" />
      </div>
      <div className="space-y-2 max-w-sm">
        <h2 className="text-xl sm:text-2xl font-bold font-headline text-white tracking-tight">請先登入以開啟典藏庫</h2>
        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
          登入後即可隨時檢視您的珍稀卡牌、數位資產、申請實體出貨與快速轉點。
        </p>
      </div>
      <Button asChild className="h-10 px-6 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-sm">
        <Link href="/login">前往會員登入</Link>
      </Button>
    </div>
  );

  if (isUserLoading) return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 animate-fade-in-up">
        <Loader2 className="w-10 h-10 animate-spin text-[#FDE68A]" />
        <p className="text-xs font-bold text-slate-400 tracking-wider">正在載入專屬數位收藏庫...</p>
    </div>
  );

  const isAllVisibleSelected = sortedMergedCards.length > 0 && sortedMergedCards.every(c => selectedCardIds.has(c.id));

  const addressLabel = 
    shippingMethod === '7-11' ? '7-11 門市名稱或店號' : 
    shippingMethod === '郵寄' ? '收件地址' : '自取提貨門市';

  return (
    <TooltipProvider>
      <div className="min-h-screen text-white pb-36">
        <div className="container px-3.5 sm:px-6 py-4 sm:py-6 max-w-7xl mx-auto">
          
          {/* === UNIFIED PRIVATE COLLECTOR VAULT CABINET === */}
          <div className="relative rounded-2xl border border-amber-300/25 bg-gradient-to-b from-[#0f1628] via-[#0a0f1c] to-[#070b14] shadow-[0_28px_80px_rgba(0,0,0,0.82)] overflow-hidden">
            {/* 頂部與底部香檳金光線邊條 */}
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FDE68A]/90 to-transparent pointer-events-none z-20" />
            <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-amber-300/30 to-transparent pointer-events-none z-20" />
            {/* 整體內嵌金框與四角精雕角標 */}
            <div className="absolute inset-[6px] rounded-[13px] border border-amber-300/[0.06] pointer-events-none z-20" />
            <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-amber-300/50 rounded-tl-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-amber-300/50 rounded-tr-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-amber-300/35 rounded-bl-[4px] pointer-events-none z-20" aria-hidden="true" />
            <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-amber-300/35 rounded-br-[4px] pointer-events-none z-20" aria-hidden="true" />

            {/* 1. TOP VAULT HEADER & STATS（手機版緊湊壓縮一半高度） */}
            <div className="relative p-3 sm:p-7 border-b border-amber-300/15 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-6 overflow-hidden">
              {/* 柔和香檳金聚光燈光暈（克制不刺眼） */}
              <div className="absolute -top-24 -left-16 w-96 h-56 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.14)_0%,transparent_70%)] pointer-events-none" />
              <div className="absolute -bottom-24 right-8 w-80 h-48 bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.08)_0%,transparent_72%)] pointer-events-none" />
              {/* 背景浮雕微光紋理 */}
              <div className="absolute right-6 top-1/2 -translate-y-1/2 pointer-events-none select-none hidden xl:block opacity-[0.035]">
                <Crown className="w-40 h-40 text-[#FDE68A]" strokeWidth={1} />
              </div>

              {/* 左側：尊榮藏家徽章與標題 */}
              <div className="relative z-10 flex items-center gap-2.5 sm:gap-5 text-left">
                <div className="relative shrink-0">
                  <div className="absolute -inset-1 rounded-2xl bg-gradient-to-br from-amber-300/30 via-amber-500/10 to-transparent blur-md pointer-events-none" />
                  <div className="relative w-8 h-8 sm:w-14 sm:h-14 rounded-lg sm:rounded-xl bg-gradient-to-br from-amber-300/[0.16] via-[#12192c] to-black/80 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(253,230,138,0.35),0_8px_20px_rgba(0,0,0,0.55)] flex items-center justify-center">
                    <Crown className="w-4 h-4 sm:w-7 sm:h-7 text-[#FDE68A] drop-shadow-[0_0_10px_rgba(253,230,138,0.45)]" strokeWidth={1.75} />
                  </div>
                </div>

                <div className="min-w-0">
                  <h1 className="font-headline text-base sm:text-[32px] font-black tracking-wide leading-tight flex items-center gap-1.5 sm:gap-2">
                    <span className="text-white">我的卡牌</span>
                    <span className="bg-gradient-to-b from-[#FFFBEB] via-[#FDE68A] to-[#D97706] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(253,230,138,0.2)]">
                      典藏庫
                    </span>
                  </h1>
                </div>
              </div>

              {/* 右側：3 欄尊貴資產銘牌儀表 */}
              <div className="relative z-10 grid grid-cols-3 divide-x divide-amber-200/[0.09] rounded-xl bg-black/45 backdrop-blur-xl border border-amber-300/20 shadow-[inset_0_1px_0_rgba(253,230,138,0.12),0_12px_32px_rgba(0,0,0,0.5)] py-2 sm:py-3.5 px-1 sm:px-3 lg:min-w-[480px] shrink-0">
                {/* 持有藏品 */}
                <div className="px-1.5 sm:px-4 text-center sm:text-left flex flex-col justify-between">
                  <div className="text-[10px] sm:text-[11px] text-slate-300 font-semibold flex items-center justify-center sm:justify-start gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-white/[0.05] border border-white/[0.1] hidden sm:inline-flex items-center justify-center shrink-0">
                      <Layers className="w-3 h-3 text-[#FDE68A]" />
                    </span>
                    <span>持有藏品</span>
                  </div>
                  <div className="font-code text-base sm:text-2xl font-black text-white mt-0.5 sm:mt-1.5 tabular-nums tracking-tight leading-none">
                    {(isLoadingUserCards || isLoadingWonPrizes) ? '--' : portfolioStats.totalCards.toLocaleString()}
                  </div>
                  <div className="hidden sm:block text-[10px] text-slate-400 mt-1.5 truncate">
                    {portfolioStats.prizeCount > 0
                      ? `${portfolioStats.uniqueCount}張卡 · ${portfolioStats.prizeCount}兌換`
                      : `${portfolioStats.uniqueCount} 張卡片`}
                  </div>
                </div>

                {/* 預估鑽石 */}
                <div className="px-1.5 sm:px-4 text-center sm:text-left flex flex-col justify-between">
                  <div className="text-[10px] sm:text-[11px] text-cyan-200 font-semibold flex items-center justify-center sm:justify-start gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-cyan-400/10 border border-cyan-300/25 hidden sm:inline-flex items-center justify-center shrink-0">
                      <DiamondIcon className="w-3 h-3" />
                    </span>
                    <span>預估鑽石</span>
                  </div>
                  <div className="mt-0.5 sm:mt-1.5 leading-none flex items-center justify-center sm:justify-start">
                    {isLoadingUserCards ? (
                      <span className="font-code text-base sm:text-2xl font-black text-cyan-300 tabular-nums">--</span>
                    ) : (
                      <RefinedPoints
                        value={portfolioStats.totalDiamonds}
                        currency="diamond"
                        size="base"
                        animate
                        variant="luxury"
                      />
                    )}
                  </div>
                  <div className="hidden sm:block text-[10px] text-slate-400 mt-1.5">即刻變現回估</div>
                </div>

                {/* 紅利點數 */}
                <div className="px-1.5 sm:px-4 text-center sm:text-left flex flex-col justify-between">
                  <div className="text-[10px] sm:text-[11px] text-[#FDE68A] font-semibold flex items-center justify-center sm:justify-start gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-amber-400/10 border border-amber-300/30 hidden sm:inline-flex items-center justify-center shrink-0">
                      <PPlusIcon className="w-3 h-3" />
                    </span>
                    <span>紅利點數</span>
                  </div>
                  <div className="mt-0.5 sm:mt-1.5 leading-none flex items-center justify-center sm:justify-start">
                    {isLoadingUserCards ? (
                      <span className="font-code text-base sm:text-2xl font-black text-amber-300 tabular-nums">--</span>
                    ) : (
                      <RefinedPoints
                        value={portfolioStats.totalPPoints}
                        currency="pplus"
                        size="base"
                        animate
                        variant="luxury"
                      />
                    )}
                  </div>
                  <div className="hidden sm:block text-[10px] mt-1.5">
                    {isBonusActive && bonusMultiplier > 1 ? (
                      <span className="text-[#FDE68A] font-bold">{bonusMultiplier}X 加倍收益</span>
                    ) : (
                      <span className="text-slate-400">紅利回饋累積</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. INTEGRATED VAULT CONTROL BAR */}
            <div className="relative z-10 bg-black/35 border-b border-white/[0.07] px-3 sm:px-7 py-2 sm:py-3.5 space-y-2 sm:space-y-2.5">
              {/* Top Row: Search, Sort, View Mode & Select All */}
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap w-full">
                {/* Search Bar */}
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-amber-200/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜尋卡名、球隊、#編號..."
                    className="h-9 pl-9 pr-7 bg-white/[0.03] border-white/[0.09] rounded-xl text-xs text-white placeholder:text-slate-500 focus:border-amber-300/50 focus-visible:ring-0"
                  />
                  {searchQuery && (
                    <button 
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Sort Dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-9 px-3 rounded-xl bg-white/[0.03] border-white/[0.09] hover:bg-white/[0.07] hover:border-amber-300/35 text-slate-200 text-xs font-bold gap-1.5 shrink-0 cursor-pointer">
                      <ArrowUpDown className="w-3.5 h-3.5 text-[#FDE68A]" />
                      <span className="hidden sm:inline text-slate-400 font-medium">排序：</span>
                      <span>
                        {sortOption === 'price_desc' ? '價值 高→低' :
                         sortOption === 'price_asc' ? '價值 低→高' :
                         sortOption === 'unsold' ? '在庫優先' : '最新加入'}
                      </span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="bg-[#0a0f1c]/95 backdrop-blur-2xl border border-white/[0.1] border-t-amber-300/50 text-slate-200 text-xs rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.85)]">
                    <DropdownMenuItem onClick={() => setSortOption('latest')} className="cursor-pointer font-bold focus:bg-amber-400/15 focus:text-[#FDE68A]">
                      最新加入
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSortOption('price_desc')} className="cursor-pointer font-bold focus:bg-amber-400/15 focus:text-[#FDE68A]">
                      價值由高到低
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSortOption('price_asc')} className="cursor-pointer font-bold focus:bg-amber-400/15 focus:text-[#FDE68A]">
                      價值由低到高
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSortOption('unsold')} className="cursor-pointer font-bold focus:bg-amber-400/15 focus:text-[#FDE68A]">
                      在庫優先
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Category Pills & Bulk Selection Row */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                {allCategories.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => setFilterCategory(null)}
                      className={cn(
                        "px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer border",
                        !filterCategory
                          ? "bg-amber-400/15 text-[#FDE68A] border-amber-300/40"
                          : "bg-transparent text-slate-400 hover:text-white border-transparent hover:bg-white/[0.04]"
                      )}
                    >
                      全部分類
                    </button>

                    {allCategories.map(cat => (
                      <button
                        key={cat}
                        onClick={() => setFilterCategory(filterCategory === cat ? null : cat)}
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer border",
                          filterCategory === cat 
                            ? "bg-amber-400/15 text-[#FDE68A] border-amber-300/40" 
                            : "bg-transparent text-slate-400 hover:text-white border-transparent hover:bg-white/[0.04]"
                        )}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                ) : <div />}

                {/* Bulk Selection Actions */}
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  {selectedCardIds.size > 0 && (
                    <span className="text-xs text-[#FDE68A] font-bold font-code tabular-nums">
                      已選 {selectedCardIds.size} 張
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleSelectAllVisible}
                    disabled={sortedMergedCards.length === 0}
                    className="h-8 px-2.5 rounded-xl text-[11px] font-bold text-slate-300 hover:text-[#FDE68A] bg-white/[0.03] hover:bg-amber-400/10 border border-white/[0.09] hover:border-amber-300/35 gap-1.5 transition-all cursor-pointer disabled:opacity-45"
                  >
                    <CheckSquare className="w-3.5 h-3.5 text-[#FDE68A]" />
                    <span className="tabular-nums">{isAllVisibleSelected ? '取消全選' : `全選可見 (${sortedMergedCards.length})`}</span>
                  </Button>
                </div>
              </div>
            </div>

            {/* 3. VAULT DISPLAY CHAMBER (CARDS GALLERY & EMPTY STATE) */}
            <div className="relative z-10 p-4 sm:p-7 min-h-[380px] sm:min-h-[430px] bg-[radial-gradient(ellipse_75%_45%_at_50%_0%,rgba(253,230,138,0.035),transparent_70%)] space-y-8">

            {/* 0. Prize Wheel Redemption Cards (命運轉盤實體獎品兌換卡) */}
            {filteredWonPrizes.length > 0 && (activeTab === 'all' || activeTab === 'prizes') && (
              <motion.section
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-[3px] h-5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                    <h2 className="text-base sm:text-lg font-bold font-headline text-white tracking-wide flex items-center gap-2">
                      <span>實體獎品兌換卡</span>
                      <span className="text-xs font-code font-semibold text-emerald-300 tabular-nums">
                        {filteredWonPrizes.length} 張
                      </span>
                    </h2>
                  </div>
                  <div className="h-px flex-1 mx-4 bg-white/[0.08] hidden sm:block" />
                </div>

                <div className={cn(
                  "gap-1.5 sm:gap-4",
                  viewMode === 'grid' 
                    ? "grid grid-cols-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-6" 
                    : "grid grid-cols-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10"
                )}>
                  {filteredWonPrizes.map((claim, index) => (
                    <ClaimWonPrizeDialog
                      key={claim.id}
                      claim={claim}
                      onClaimed={() => {
                        if (user?.uid) cachedWonPrizesByUid.delete(user.uid);
                        if (refetchWonPrizes) refetchWonPrizes();
                      }}
                    >
                      <button
                        type="button"
                        className={cn(
                          "text-left group relative flex flex-col rounded-xl overflow-hidden cursor-pointer transition-[border-color,transform] duration-200 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                          viewMode === 'grid' ? "p-2 sm:p-2.5" : "p-1.5",
                          "bg-[#0a0f1c]/95 border border-emerald-400/35 hover:border-emerald-300/75 hover:-translate-y-0.5 shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
                        )}
                      >
                        {viewMode === 'grid' && (
                          <div className="flex items-center justify-center pb-1.5 opacity-75 group-hover:opacity-100 transition-opacity w-full">
                            <span className="text-[8.5px] font-mono tracking-widest text-emerald-300 uppercase whitespace-nowrap">
                              PRIZE CARD · #{claim.winningSpot}
                            </span>
                          </div>
                        )}

                        {/* Card Image Wrapper */}
                        <div className="relative w-full aspect-[2.5/3.5] rounded-xl overflow-hidden bg-slate-950 shadow-inner">
                          <SafeImage
                            src={claim.itemImageUrl}
                            alt={claim.itemName}
                            fill
                            priority={index < 6}
                            className="object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />

                          {/* Corner Ticket Number */}
                          <span className="absolute top-1.5 right-1.5 z-10 text-[9px] font-mono font-bold text-emerald-200 bg-black/70 px-1.5 py-0.5 rounded-md tabular-nums">
                            #{claim.winningSpot}
                          </span>

                          {/* Bottom Card Stamp */}
                          <div className="absolute inset-x-2 bottom-2 z-10 flex items-center justify-between text-[10px] font-bold text-emerald-200 pointer-events-none">
                            <span>免運兌換券</span>
                            <span className="font-mono tabular-nums text-amber-300">
                              {(claim.pointsValue || 0).toLocaleString()} P+
                            </span>
                          </div>

                          {/* Hover Action Hint */}
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none z-20">
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 text-[10px] font-black flex items-center gap-1 shadow-xl whitespace-nowrap">
                              <Truck className="w-3 h-3" /> 點擊填寫收件
                            </span>
                          </div>
                        </div>

                        {/* Card Info & Redeem Action */}
                        <div className={cn("mt-1.5 space-y-1.5 w-full", viewMode === 'compact' && "mt-1 space-y-1")}>
                          <h4
                            className={cn(
                              "font-bold text-white group-hover:text-emerald-300 transition-colors leading-tight truncate",
                              viewMode === 'grid' ? "text-xs" : "text-[10px]"
                            )}
                            title={claim.itemName}
                          >
                            {claim.itemName}
                          </h4>

                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="truncate">命運轉盤 · 免運</span>
                            <span className="font-mono font-bold text-emerald-300 tabular-nums shrink-0">
                              待領取
                            </span>
                          </div>

                          <div className={cn(
                            "w-full rounded-lg bg-gradient-to-r from-emerald-400 to-teal-300 text-slate-950 font-black flex items-center justify-center gap-1 transition-transform group-active:scale-[0.97] whitespace-nowrap",
                            viewMode === 'grid' ? "h-8 text-[11px] px-2" : "h-6 text-[9px] px-1.5"
                          )}>
                            <Truck className="w-3 h-3 shrink-0" />
                            <span>立即兌換</span>
                          </div>
                        </div>
                      </button>
                    </ClaimWonPrizeDialog>
                  ))}
                </div>
              </motion.section>
            )}

            {/* 1. Standard Collection Section (一般卡片 / 個人精選卡片藏品) */}
            {uniqueStandardCards.length > 0 && (activeTab === 'all' || activeTab === 'standard') && (
              <motion.section
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-[3px] h-5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shrink-0" aria-hidden="true" />
                    <h2 className="text-base sm:text-lg font-bold font-headline text-white tracking-wide flex items-center gap-2">
                      <span>個人評級卡磚藏品</span>
                      <span className="text-xs font-code font-semibold text-[#FDE68A] tabular-nums">
                        {uniqueStandardCards.length} 張
                      </span>
                    </h2>
                  </div>
                  <div className="h-px flex-1 mx-4 bg-gradient-to-r from-amber-300/20 to-transparent hidden sm:block" />
                </div>

                {/* Card Gallery: Adaptive Grid / Compact Mode */}
                <div className={cn(
                  "gap-1.5 sm:gap-4",
                  viewMode === 'grid' 
                    ? "grid grid-cols-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-6" 
                    : "grid grid-cols-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10"
                )}>
                  {uniqueStandardCards.slice(0, visibleStandardCount).map((card, index) => {
                    const isSelected = selectedCardIds.has(card.id);
                    const isLegendary = card.rarity === 'legendary';
                    const isRare = card.rarity === 'rare';

                    return (
                      <div
                        key={card.id}
                        onClick={() => {
                          // 多選狀態下點整張卡即可快速切換勾選，無需精準瞄準左上角小方框
                          if (selectedCardIds.size > 0) {
                            handleSelectCard(card.id, !isSelected);
                          } else {
                            setPreviewCard(card);
                          }
                        }}
                        className={cn(
                          "group relative flex flex-col rounded-lg sm:rounded-xl overflow-hidden cursor-pointer transition-[border-color,transform,background-color] duration-200 select-none",
                          viewMode === 'grid' ? "p-1 sm:p-2.5" : "p-1 sm:p-1.5",
                          "bg-[#0a0f1c]/95 border shadow-[0_6px_18px_rgba(0,0,0,0.45)]",
                          isSelected 
                            ? "border-amber-300/75 ring-1 ring-amber-300/45 bg-amber-400/[0.08]" 
                            : "border-white/[0.08] hover:border-amber-300/45 sm:hover:-translate-y-0.5"
                        )}
                      >
                        {/* Card Image Wrapper */}
                        <div className="relative w-full aspect-[2.5/3.5] rounded-md sm:rounded-xl overflow-hidden bg-black/60 shadow-inner">
                          <CardItem 
                            name={card.name} 
                            imageUrl={card.imageUrl} 
                            backImageUrl={card.backImageUrl}
                            imageHint={card.imageHint} 
                            isFlippable={false} 
                            priority={index < 12} 
                          />

                          {/* Quick Selection Checkbox on Upper-Left */}
                          <div 
                            className="absolute top-1 left-1 sm:top-1.5 sm:left-1.5 z-30" 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectCard(card.id, !isSelected);
                            }}
                          >
                            <div className={cn(
                              "rounded-md sm:rounded-lg border transition-colors flex items-center justify-center cursor-pointer",
                              viewMode === 'grid' ? "w-4 h-4 sm:w-6 sm:h-6" : "w-4 h-4 sm:w-5 sm:h-5",
                              isSelected 
                                ? "bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 border-amber-300 text-[#120d02] shadow-[0_0_12px_rgba(253,230,138,0.45)]" 
                                : "bg-[#0a0f1c]/85 border-white/35 hover:border-white/80 text-transparent"
                            )}>
                              <Check className={cn("stroke-[3]", viewMode === 'grid' ? "w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" : "w-2.5 h-2.5 sm:w-3 sm:h-3")} />
                            </div>
                          </div>

                          {/* Card Serial Number Badge */}
                          {card.serialNumber && card.serialNumber !== '0000' && (
                            <div className="hidden sm:block absolute top-1.5 right-1.5 z-20">
                              <span className="bg-[#0a0f1c]/90 text-[#FDE68A] border border-amber-300/35 font-mono text-[8.5px] sm:text-[9px] px-1.5 py-0.2 rounded-md shadow-md font-bold tabular-nums">
                                #{card.serialNumber}
                              </span>
                            </div>
                          )}

                          {/* Hover Action Hint */}
                          <div className="hidden sm:flex absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center pointer-events-none z-20">
                            <div className="px-2.5 py-1 rounded-full bg-[#0a0f1c]/95 border border-amber-300/45 text-[10px] font-black text-[#FDE68A] flex items-center gap-1 shadow-xl">
                              <Eye className="w-3 h-3 text-[#FDE68A]" /> {selectedCardIds.size > 0 ? (isSelected ? '取消勾選' : '點擊勾選') : '3D 鑑賞'}
                            </div>
                          </div>
                        </div>

                        {/* Card Info Footer（手機 4 欄極簡顯示回收鑽石數，平板／桌機顯示完整資訊） */}
                        <div className={cn("mt-1 sm:mt-1.5 space-y-0.5", viewMode === 'compact' && "mt-1")}>
                          <h4 
                            className={cn(
                              "hidden sm:block font-bold text-white group-hover:text-cyan-300 transition-colors leading-tight truncate",
                              viewMode === 'grid' ? "text-xs min-h-[1.25rem]" : "text-[10px]"
                            )} 
                            title={card.name}
                          >
                            {card.name}
                          </h4>
                          
                          <div className="flex items-center justify-center sm:justify-between pt-0.5 text-[10px] sm:text-[11px]">
                            <span className="hidden sm:inline text-slate-400 text-[9.5px] truncate max-w-[65px]">
                              {card.category || '一般'}
                            </span>
                            <div className="flex items-center gap-0.5 sm:gap-1 font-code font-black text-cyan-400 tabular-nums">
                              <Gem className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
                              <span>{calculateCardBuyback(card).diamonds.toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {uniqueStandardCards.length > visibleStandardCount && (
                  <div className="flex items-center justify-center gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVisibleStandardCount((prev) => prev + 36)}
                      className="h-9 px-5 rounded-xl bg-white/[0.04] hover:bg-amber-400/15 border border-amber-300/35 text-[#FDE68A] font-bold text-xs tabular-nums"
                    >
                      載入更多（剩餘 {uniqueStandardCards.length - visibleStandardCount} 張）
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setVisibleStandardCount(uniqueStandardCards.length)}
                      className="h-9 px-4 rounded-xl text-slate-400 hover:text-white text-xs font-bold"
                    >
                      顯示全部
                    </Button>
                  </div>
                )}
              </motion.section>
            )}

            {/* 2. RANDOM PLAYER CARDS TEXT VAULT (普特卡 典藏金庫專區) */}
            {randomPlayerCards.length > 0 && (activeTab === 'all' || activeTab === 'random') && (
              <motion.section
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="space-y-4"
              >
                {/* Clean Section Divider if there are also standard cards */}
                {uniqueStandardCards.length > 0 && activeTab === 'all' && (
                  <div className="relative py-2 flex items-center justify-center">
                    <div className="w-full h-px bg-gradient-to-r from-transparent via-amber-500/30 to-transparent" />
                    <div className="absolute px-3 py-0.5 bg-[#0a0e1a] text-[10px] font-black text-amber-400 uppercase tracking-widest border border-amber-500/30 rounded-full flex items-center gap-1.5 shadow-md">
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>普特卡儲備專區 ({randomPlayerCards.length} 張)</span>
                    </div>
                  </div>
                )}

                <div className="relative rounded-2xl sm:rounded-3xl p-4 sm:p-6 bg-gradient-to-b from-amber-950/40 via-slate-900/95 to-[#0c101d] border border-amber-500/35 shadow-[0_15px_45px_rgba(245,158,11,0.18)] overflow-hidden space-y-4">
                  {/* Ambient Glow */}
                  <div className="absolute -top-10 -right-10 w-56 h-56 bg-amber-500/12 blur-3xl pointer-events-none" />
                  
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Left: Card Stack Visual & Live Stats */}
                    <div className="flex items-center gap-3.5 sm:gap-4">
                      {/* Realistic 3D Card Stack Illusion */}
                      <div className="relative w-14 h-20 sm:w-16 sm:h-22 shrink-0 select-none">
                        {/* Background Stack Shadow Layers */}
                        <div className="absolute inset-0 translate-x-1.5 -translate-y-1 rounded-xl bg-amber-900/40 border border-amber-500/30" />
                        <div className="absolute inset-0 translate-x-0.5 -translate-y-0.5 rounded-xl bg-slate-900 border border-amber-500/40" />

                        {/* Top Front Card */}
                        <div className="relative w-full h-full rounded-xl overflow-hidden bg-gradient-to-br from-slate-900 via-slate-950 to-amber-950/90 border-2 border-amber-500/60 shadow-[0_0_20px_rgba(245,158,11,0.35)] flex flex-col items-center justify-between p-1.5">
                          <div className="w-full flex justify-between items-center relative z-10">
                            <span className="text-[7.5px] font-black text-amber-400 bg-amber-500/25 px-1 py-0.2 rounded">P+</span>
                            <span className="text-[7.5px] font-bold text-amber-300 font-code">普/特</span>
                          </div>
                          {/* Center Logo */}
                          <div className="relative z-10 flex flex-col items-center justify-center my-auto">
                            <PPlusIcon className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.7)]" />
                          </div>
                          <div className="w-full flex justify-center relative z-10">
                            <span className="text-[6.5px] font-black text-amber-300/90 tracking-wider uppercase font-headline">P+ CARDER</span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
                            隨機球員 普/特 卡專區
                          </h3>
                          <span className="font-code font-black text-amber-400 bg-amber-500/20 px-2.5 py-0.5 rounded-lg border border-amber-500/40 text-sm sm:text-base">
                            x {randomPlayerCards.length} 張
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-code pt-0.5 flex-wrap">
                          <span className="text-cyan-400 font-bold flex items-center gap-1 tabular-nums">
                            <Gem className="w-3.5 h-3.5" /> 預估總值 {randomTotalDiamonds.toLocaleString()} 鑽石
                          </span>
                          {randomBuybackBreakdown.map((tier) => (
                            <span
                              key={tier.diamonds}
                              className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-[11px] font-bold text-slate-200 tabular-nums"
                            >
                              {tier.diamonds} 鑽 × {tier.count} 張
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right: Quick Action Controls */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      {/* Quick Sell Dialog Trigger */}
                      <AlertDialog open={isRandomSellDialogOpen} onOpenChange={setIsRandomSellDialogOpen}>
                        <AlertDialogTrigger asChild>
                          <Button 
                            className="h-10 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs gap-1.5 shadow-lg shadow-amber-500/20 active:scale-95 transition-all cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>批次轉點變現</span>
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="w-[94vw] max-w-md bg-slate-950 border border-amber-500/35 rounded-2xl p-5 sm:p-6 text-white space-y-4">
                          <AlertDialogHeader className="space-y-1 text-left">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-black uppercase w-fit">
                              <RefreshCw className="w-3 h-3 animate-spin-slow" />
                              <span>普特卡批量變現</span>
                            </div>
                            <AlertDialogTitle className="text-lg sm:text-xl font-black text-white">
                              選擇要轉點的普特卡數量
                            </AlertDialogTitle>
                            <AlertDialogDescription className="text-xs text-slate-400">
                              目前持有總計 {randomPlayerCards.length} 張普特卡。可自訂轉換數量，點數即刻入帳。
                            </AlertDialogDescription>
                          </AlertDialogHeader>

                          <div className="space-y-3.5 p-4 rounded-xl bg-slate-900/90 border border-white/10">
                            {randomBuybackBreakdown.length > 1 && (
                              <div className="space-y-1.5">
                                <span className="text-[11px] font-bold text-slate-400 block">選擇買回面額：</span>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRandomSellTier('all');
                                      setRandomSellQty(randomPlayerCards.length);
                                    }}
                                    className={cn(
                                      'px-2.5 py-1 rounded-lg text-[11px] font-bold font-code border transition-all cursor-pointer tabular-nums',
                                      randomSellTier === 'all'
                                        ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                                        : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                                    )}
                                  >
                                    全部 ({randomPlayerCards.length} 張)
                                  </button>
                                  {randomBuybackBreakdown.map((tier) => (
                                    <button
                                      key={tier.diamonds}
                                      type="button"
                                      onClick={() => {
                                        setRandomSellTier(tier.diamonds);
                                        setRandomSellQty(tier.count);
                                      }}
                                      className={cn(
                                        'px-2.5 py-1 rounded-lg text-[11px] font-bold font-code border transition-all cursor-pointer tabular-nums',
                                        randomSellTier === tier.diamonds
                                          ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                                          : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                                      )}
                                    >
                                      {tier.diamonds} 鑽 ({tier.count} 張)
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                              <span>欲轉點數量：</span>
                              <span className="text-amber-400 font-code font-black text-base tabular-nums">{Math.min(randomSellQty, activeRandomSellCards.length)} / {activeRandomSellCards.length} 張</span>
                            </div>

                            {/* Stepper Input */}
                            <div className="flex items-center gap-2">
                              <Button 
                                variant="outline" 
                                size="sm"
                                onClick={() => setRandomSellQty(q => Math.max(1, q - 1))}
                                className="h-9 w-9 rounded-lg bg-slate-800 border-white/10 text-white font-bold cursor-pointer"
                              >
                                -1
                              </Button>
                              <Input 
                                type="number" 
                                min={1} 
                                max={randomPlayerCards.length} 
                                value={randomSellQty} 
                                onChange={(e) => {
                                  const val = parseInt(e.target.value) || 1;
                                  setRandomSellQty(Math.min(Math.max(1, val), randomPlayerCards.length));
                                }}
                                className="h-9 text-center font-code font-black text-sm bg-slate-950 border-white/20 text-white rounded-lg"
                              />
                              <Button 
                                variant="outline" 
                                size="sm"
                                onClick={() => setRandomSellQty(q => Math.min(randomPlayerCards.length, q + 1))}
                                className="h-9 w-9 rounded-lg bg-slate-800 border-white/10 text-white font-bold cursor-pointer"
                              >
                                +1
                              </Button>
                            </div>

                            {/* Percentage Quick Select Buttons */}
                            <div className="grid grid-cols-4 gap-1.5 pt-1">
                              {[
                                { label: '25%', qty: Math.max(1, Math.round(randomPlayerCards.length * 0.25)) },
                                { label: '50%', qty: Math.max(1, Math.round(randomPlayerCards.length * 0.5)) },
                                { label: '75%', qty: Math.max(1, Math.round(randomPlayerCards.length * 0.75)) },
                                { label: `全部 (${randomPlayerCards.length})`, qty: randomPlayerCards.length }
                              ].map((item, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setRandomSellQty(Math.min(item.qty, randomPlayerCards.length))}
                                  className={cn(
                                    "py-1.5 rounded-lg text-xs font-bold font-code transition-all border cursor-pointer",
                                    randomSellQty === Math.min(item.qty, randomPlayerCards.length)
                                      ? "bg-amber-500/25 border-amber-400 text-amber-300 font-black shadow-sm"
                                      : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                                  )}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>

                            {/* Reward Preview */}
                            <div className="pt-2 border-t border-white/10 text-center">
                              <div className="p-2.5 rounded-lg bg-cyan-950/40 border border-cyan-500/30">
                                <span className="text-[10px] text-slate-400 block font-bold">預計獲得鑽石</span>
                                <span className="text-cyan-400 font-code font-black text-sm sm:text-base tabular-nums">+{randomSellPreviewDiamonds.toLocaleString()} 💎</span>
                              </div>
                            </div>
                          </div>

                          <AlertDialogFooter className="flex flex-row items-center justify-end gap-2 w-full">
                            <AlertDialogCancel className="flex-1 h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border-white/10 font-bold text-xs cursor-pointer">
                              取消
                            </AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleQuickSellRandomCount(randomSellQty)}
                              disabled={isProcessing || randomSellQty <= 0}
                              className="flex-1 h-10 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 cursor-pointer"
                            >
                              {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : `確認轉點 ${randomSellQty} 張`}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>

                      {/* Quick Ship Action */}
                      <div className="flex items-center gap-1.5">
                        <Input 
                          type="number" 
                          min={1} 
                          max={randomPlayerCards.length} 
                          value={randomShipQty} 
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 1;
                            setRandomShipQty(Math.min(Math.max(1, val), randomPlayerCards.length));
                          }}
                          className="w-16 h-10 text-center font-code font-black text-xs bg-slate-900 border-white/20 text-white rounded-xl"
                          title="出貨張數"
                        />
                        <Button 
                          onClick={() => handleSelectRandomForShipping(randomShipQty)}
                          variant="outline"
                          className="h-10 px-3.5 rounded-xl border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-900/50 text-cyan-300 font-black text-xs gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                        >
                          <Ship className="w-3.5 h-3.5 text-cyan-400" />
                          <span>選取出貨 ({randomShipQty}張)</span>
                        </Button>
                      </div>

                      {/* Toggle Detailed View */}
                      <Button 
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsRandomCardsExpanded(!isRandomCardsExpanded)}
                        className="h-10 px-2.5 rounded-xl text-slate-400 hover:text-white bg-white/5 border border-white/10 text-xs font-bold gap-1 cursor-pointer"
                        title="展開或收起每張卡片"
                      >
                        <Layers className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isRandomCardsExpanded ? '收起序號清單' : '展開單張序號'}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Expanded Individual Random Cards Grid */}
                  {isRandomCardsExpanded && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="pt-3 border-t border-white/10 grid grid-cols-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-1.5 sm:gap-2.5"
                    >
                      {randomPlayerCards.map((card, idx) => {
                        const isSelected = selectedCardIds.has(card.id);
                        return (
                          <div 
                            key={card.id}
                            onClick={() => handleSelectCard(card.id, !isSelected)}
                            className={cn(
                              "p-2 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-all select-none",
                              isSelected 
                                ? "bg-amber-500/20 border-amber-400 text-white shadow-md shadow-amber-500/20 scale-[1.02]" 
                                : "bg-slate-900/80 border-white/10 text-slate-300 hover:bg-slate-800"
                            )}
                          >
                            <div className="w-full aspect-[2.5/3.5] rounded-lg overflow-hidden relative bg-gradient-to-br from-slate-900 via-slate-950 to-amber-950/80 border border-amber-500/40 flex flex-col items-center justify-between p-1.5 shadow-inner">
                              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.15),transparent_70%)] pointer-events-none" />
                              <div className="absolute top-1 left-1 z-20">
                                <div className={cn(
                                  "w-4 h-4 rounded border flex items-center justify-center text-[10px]",
                                  isSelected ? "bg-amber-400 text-slate-950 border-amber-400 font-black" : "bg-black/60 border-white/30 text-transparent"
                                )}>
                                  ✓
                                </div>
                              </div>
                              <div className="absolute top-1 right-1 z-10">
                                <span className="text-[7px] font-black text-amber-400/90 bg-amber-500/20 px-1 rounded font-code">普/特</span>
                              </div>

                              {/* Centered Logo */}
                              <div className="my-auto relative z-10 flex flex-col items-center justify-center py-2">
                                <PPlusIcon className="w-6 h-6 text-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                                <span className="text-[7px] font-black text-amber-300/90 font-headline tracking-tighter mt-0.5">P+ CARD</span>
                              </div>

                              <div className="w-full flex justify-between items-center relative z-10 text-[7px] font-mono text-slate-400 border-t border-white/10 pt-0.5">
                                <span>卡號</span>
                                <span className="text-amber-300 font-bold">#{card.serialNumber}</span>
                              </div>
                            </div>
                            <span className="text-[10px] font-bold truncate max-w-full text-center">#{idx + 1} 普特卡</span>
                          </div>
                        );
                      })}
                    </motion.div>
                  )}
                </div>
              </motion.section>
            )}

            {/* Group Break Collection Section */}
            {groupBreakCards.length > 0 && (
              <motion.section
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.1 }}
                className="space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-400 shadow-[0_0_15px_rgba(249,115,22,0.2)]">
                      <Users2 className="w-4 h-4" />
                    </div>
                    <h2 className="text-base sm:text-lg font-black font-headline text-white tracking-wide flex items-center gap-2">
                      <span>團拆精選專區</span>
                      <span className="text-[10px] font-code font-black text-orange-300 bg-orange-500/15 px-2 py-0.5 rounded-full border border-orange-500/30">
                        {groupBreakCards.length} 張
                      </span>
                    </h2>
                  </div>
                  <div className="h-px flex-1 mx-4 bg-gradient-to-r from-orange-500/20 to-transparent hidden sm:block" />
                </div>

                <div className={cn(
                  "gap-1.5 sm:gap-4",
                  viewMode === 'grid' 
                    ? "grid grid-cols-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-6" 
                    : "grid grid-cols-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10"
                )}>
                  {groupBreakCards.slice(0, visibleBreakCount).map((card, index) => {
                    const isSelected = selectedCardIds.has(card.id);
                    return (
                      <motion.div
                        key={card.id}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: Math.min(index * 0.015, 0.25) }}
                        onClick={() => setPreviewCard(card)}
                        className={cn(
                          "group relative flex flex-col rounded-2xl overflow-hidden cursor-pointer transition-all duration-300 select-none",
                          viewMode === 'grid' ? "p-2 sm:p-2.5" : "p-1.5",
                          "bg-gradient-to-b from-[#1c140e]/95 via-[#120d09]/95 to-[#0a0705]/95 border backdrop-blur-md shadow-xl",
                          isSelected 
                            ? "border-orange-400 ring-2 ring-orange-400/80 shadow-[0_0_25px_rgba(249,115,22,0.45)] bg-orange-950/40 scale-[1.02]" 
                            : "border-orange-500/30 hover:border-orange-400/70 hover:shadow-[0_0_20px_rgba(249,115,22,0.3)] hover:-translate-y-0.5"
                        )}
                      >
                        {/* Header accent for Grid */}
                        {viewMode === 'grid' && (
                          <div className="flex items-center justify-between px-1 pb-1.5 opacity-70 group-hover:opacity-100 transition-opacity">
                            <div className="w-1.5 h-1.5 rounded-full bg-orange-400/80 shadow-sm" />
                            <span className="text-[7.5px] font-mono tracking-widest text-orange-300/80 uppercase">
                              GROUP BREAK SLAB
                            </span>
                            <div className="w-1.5 h-1.5 rounded-full bg-orange-400/80 shadow-sm" />
                          </div>
                        )}

                        {/* Card Image Wrapper */}
                        <div className="relative w-full aspect-[2.5/3.5] rounded-xl overflow-hidden bg-black/60 shadow-inner">
                          <CardItem 
                            name={card.name} 
                            imageUrl={card.imageUrl} 
                            backImageUrl={card.backImageUrl}
                            imageHint={card.imageHint} 
                            serialNumber={card.serialNumber} 
                            isFlippable={false} 
                            rarity={card.rarity} 
                            priority={index < 12} 
                          />

                          {/* Quick Selection Checkbox on Upper-Left */}
                          <div 
                            className="absolute top-1.5 left-1.5 z-30" 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectCard(card.id, !isSelected);
                            }}
                          >
                            <div className={cn(
                              "rounded-lg border transition-all flex items-center justify-center backdrop-blur-md cursor-pointer",
                              viewMode === 'grid' ? "w-6 h-6" : "w-5 h-5",
                              isSelected 
                                ? "bg-orange-500 border-orange-500 text-slate-950 shadow-[0_0_12px_rgba(249,115,22,0.9)]" 
                                : "bg-black/65 border-white/35 hover:border-white/80 text-transparent"
                            )}>
                              <Check className={cn("stroke-[3]", viewMode === 'grid' ? "w-3.5 h-3.5" : "w-3 h-3")} />
                            </div>
                          </div>

                          {/* BREAK BADGE */}
                          <div className="absolute top-1.5 right-1.5 z-20">
                            <Badge className="bg-orange-500 text-slate-950 text-[8.5px] font-black px-1.5 py-0.2 shadow-md border-none">
                              BREAK
                            </Badge>
                          </div>

                          {/* Hover Action Hint */}
                          <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none z-20">
                            <div className="px-2.5 py-1 rounded-full bg-slate-900/90 border border-orange-400/40 text-[10px] font-black text-orange-300 flex items-center gap-1 shadow-xl">
                              <Eye className="w-3 h-3 text-orange-400" /> 3D 鑑賞
                            </div>
                          </div>
                        </div>

                        {/* Card Info Footer */}
                        <div className={cn("mt-1.5 space-y-0.5", viewMode === 'compact' && "mt-1")}>
                          <h4 
                            className={cn(
                              "font-bold text-white group-hover:text-orange-300 transition-colors leading-tight truncate",
                              viewMode === 'grid' ? "text-xs" : "text-[10px]"
                            )}
                          >
                            {card.name}
                          </h4>
                          
                          <div className="flex items-center justify-between pt-0.5 text-[10px]">
                            <span className="text-orange-400/90 font-bold truncate max-w-[70px]">
                              {card.teamName || card.breakTitle || '團拆球星卡'}
                            </span>
                            <span className="text-[9px] text-slate-400 font-mono">
                              #{card.serialNumber || '0000'}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
                {groupBreakCards.length > visibleBreakCount && (
                  <div className="flex items-center justify-center gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVisibleBreakCount((prev) => prev + 24)}
                      className="h-9 px-5 rounded-xl bg-white/[0.04] hover:bg-amber-400/15 border border-amber-300/35 text-[#FDE68A] font-bold text-xs tabular-nums"
                    >
                      載入更多團拆卡（剩餘 {groupBreakCards.length - visibleBreakCount} 張）
                    </Button>
                  </div>
                )}
              </motion.section>
            )}

            {/* Skeletons Loading State */}
            {(isLoadingUserCards || isLoadingCards || isLoadingWonPrizes) && (
              <div className="grid grid-cols-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-1.5 sm:gap-4">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="aspect-[2.5/4] rounded-2xl bg-slate-900/60 border border-white/5 p-2 space-y-2 animate-pulse">
                    <Skeleton className="w-full h-4/5 rounded-xl bg-white/5" />
                    <Skeleton className="w-3/4 h-3 rounded bg-white/5" />
                    <Skeleton className="w-1/2 h-3 rounded bg-white/5" />
                  </div>
                ))}
              </div>
            )}

            {/* Empty Collection State (Unified Vault Pedestal) */}
            {!isLoadingUserCards && !isLoadingCards && !isLoadingWonPrizes && mergedCards.length === 0 && allUnclaimedWonPrizes.length === 0 && (
              <motion.div 
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="text-center py-16 sm:py-24 px-4 relative flex flex-col items-center justify-center"
              >
                {/* 柔光展台聚光 */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-56 bg-[radial-gradient(ellipse_at_center,rgba(253,230,138,0.08)_0%,transparent_70%)] pointer-events-none" />

                <div className="relative mb-6">
                  <div className="absolute -inset-2 rounded-3xl bg-amber-400/10 blur-xl pointer-events-none" />
                  <div className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-300/[0.14] via-[#12192c] to-black/80 border border-amber-300/35 shadow-[inset_0_1px_0_rgba(253,230,138,0.3),0_12px_32px_rgba(0,0,0,0.6)] flex items-center justify-center">
                    <Library className="w-9 h-9 text-[#FDE68A] drop-shadow-[0_0_12px_rgba(253,230,138,0.4)]" strokeWidth={1.6} />
                  </div>
                </div>

                <div className="flex items-center gap-3 mb-2.5">
                  <span className="w-8 h-px bg-gradient-to-r from-transparent to-amber-300/45" />
                  <span className="text-[10px] font-mono font-bold tracking-[0.26em] text-amber-200/75 uppercase">
                    VAULT STANDBY
                  </span>
                  <span className="w-8 h-px bg-gradient-to-l from-transparent to-amber-300/45" />
                </div>

                <h3 className="text-xl sm:text-2xl font-black font-headline text-white tracking-wide mb-2">
                  典藏庫目前尚無藏品
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 font-medium max-w-md mx-auto mb-7 leading-relaxed">
                  立即前往【God Pack 抽卡】或【自選拼卡】，將您的首張限量評級球星卡納入專屬收藏庫！
                </p>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button asChild className="h-11 px-6 rounded-xl font-black text-xs bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] shadow-[0_10px_28px_rgba(245,158,11,0.28)] transition-[filter,transform] active:scale-[0.98]">
                    <Link href="/draw">
                      前往抽卡專區 <ChevronRight className="w-4 h-4 ml-1" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="h-11 px-6 rounded-xl font-bold text-xs bg-white/[0.04] border-amber-300/25 hover:bg-amber-400/10 hover:border-amber-300/50 text-amber-100">
                    <Link href="/bet">
                      前往拼卡專區
                    </Link>
                  </Button>
                </div>
              </motion.div>
            )}

            {/* Filtered Empty Results */}
            {!isLoadingUserCards && !isLoadingCards && !isLoadingWonPrizes && (mergedCards.length > 0 || allUnclaimedWonPrizes.length > 0) && sortedMergedCards.length === 0 && filteredWonPrizes.length === 0 && (
              <div className="text-center py-16 px-4 rounded-2xl bg-black/25 border border-white/[0.06] space-y-3">
                <SearchCode className="w-10 h-10 text-amber-200/50 mx-auto" />
                <p className="text-sm font-bold text-slate-200">查無符合條件的藏品</p>
                <p className="text-xs text-slate-400">請嘗試更換篩選分類或清除搜尋關鍵字</p>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => { setSearchQuery(''); setFilterCategory(null); setActiveTab('all'); }}
                  className="rounded-xl text-xs font-bold border-amber-300/30 bg-amber-400/10 hover:bg-amber-400/20 text-[#FDE68A]"
                >
                  清除所有篩選
                </Button>
              </div>
            )}
            </div>

            {/* 4. 典藏保管須知（低調收合於底部，點擊展開） */}
            <div className="relative z-10 px-5 sm:px-7 py-3 border-t border-white/[0.05] bg-black/20">
              <details className="group">
                <summary className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-300 transition-colors cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
                  <Info className="w-3 h-3 shrink-0 opacity-75" />
                  <span>典藏庫保管須知</span>
                </summary>
                <p className="mt-2 text-[11px] text-slate-400/90 leading-relaxed max-w-2xl">
                  本平台提供自藏品入庫日起最長六個月（180 天）之 24H 恆溫防潮無償保管服務，請於期限內申請實體寄送或轉點買回。逾六個月未申請領取或處理者，本公司不負後續保管及相關責任。
                </p>
              </details>
            </div>
          </div>

          {/* === FLOATING SELECTION & BATCH ACTION DOCK === */}
          <AnimatePresence>
            {selectedCardIds.size > 0 && (
              <motion.div 
                initial={{ y: 80, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 80, opacity: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 25 }}
                className="fixed bottom-[calc(82px+env(safe-area-inset-bottom))] sm:bottom-6 inset-x-0 mx-auto z-[60] w-[calc(100%-20px)] sm:w-[92vw] max-w-4xl pointer-events-none"
              >
                <div className="relative pointer-events-auto bg-[#0a0f1c]/95 backdrop-blur-2xl border border-amber-300/40 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-[0_24px_64px_rgba(0,0,0,0.92)] flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-4 overflow-hidden">
                  
                  {/* Top Champagne Gold Accent Line */}
                  <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-amber-300/75 to-transparent pointer-events-none" />

                  {/* Left / Top Selected Info */}
                  <div className="flex items-center justify-between sm:justify-start gap-2.5 w-full sm:w-auto">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-400/15 border border-amber-300/45 flex items-center justify-center text-[#FDE68A] font-code font-black text-sm sm:text-base shrink-0 shadow-inner tabular-nums">
                        {selectedCardIds.size}
                      </div>

                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs sm:text-sm font-black text-white whitespace-nowrap">已選取卡片</span>
                          {conversionValues.ineligibleCount > 0 && (
                            <Badge className="bg-amber-400/15 text-[#FDE68A] border border-amber-300/35 text-[9px] px-1.5 py-0 whitespace-nowrap">
                              含 {conversionValues.ineligibleCount} 張團拆(僅出貨)
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-2 sm:gap-3 text-[11px] font-code tabular-nums">
                          <span className="text-white flex items-center gap-1 font-bold whitespace-nowrap">
                            <Gem className="w-3 h-3 text-cyan-300" /> +{conversionValues.diamonds.toLocaleString()} 鑽
                          </span>
                          <span className="text-[#FDE68A] flex items-center gap-1 font-bold whitespace-nowrap">
                            <PPlusIcon className="w-3 h-3" /> +{conversionValues.pPoints.toLocaleString()} P點
                            {conversionValues.isBonusActive && (
                              <span className="px-1.5 py-0.2 rounded bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 text-[9px] font-black animate-pulse shadow-sm">
                                🔥 {conversionValues.bonusMultiplier}X 加倍
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Mobile Cancel Button in Top Row */}
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleClearSelection}
                      className="h-8 px-2.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 text-xs font-bold gap-1 sm:hidden shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>取消</span>
                    </Button>
                  </div>

                  {/* Right / Bottom Actions */}
                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    
                    {/* Desktop Clear selection */}
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleClearSelection}
                      className="h-10 px-3 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 text-xs font-bold gap-1 hidden sm:inline-flex"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>取消</span>
                    </Button>

                    {/* Quick Sell Modal */}
                    <AlertDialog open={isQuickSellDialogOpen} onOpenChange={(open) => { if (!isProcessing) setIsQuickSellDialogOpen(open); }}>
                      <AlertDialogTrigger asChild>
                        <Button 
                          variant="outline" 
                          disabled={conversionValues.eligibleCount === 0}
                          className="h-10 flex-1 sm:flex-initial px-3 sm:px-4 rounded-xl border-white/[0.15] bg-white/[0.04] hover:bg-white/[0.09] hover:border-amber-300/45 text-white text-xs font-black gap-1 sm:gap-1.5 transition-all shadow-sm active:scale-95 disabled:opacity-50 justify-center whitespace-nowrap tabular-nums"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                          <span>快速轉點 ({conversionValues.eligibleCount})</span>
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="w-[94vw] max-w-md bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl p-4 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-white flex flex-col gap-3 max-h-[85vh] overflow-y-auto">
                        <AlertDialogHeader className="space-y-1.5 text-left">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[#FDE68A] text-[10px] font-black uppercase w-fit">
                            <RefreshCw className="w-3 h-3 animate-spin-slow" />
                            <span>ASSET RECYCLE • 資產變現轉點</span>
                          </div>
                          <AlertDialogTitle className="text-lg sm:text-xl font-black text-white tracking-tight">
                            確認將 {conversionValues.eligibleCount} 張卡片轉換為點數？
                          </AlertDialogTitle>
                          <AlertDialogDescription className="text-xs text-slate-400 leading-relaxed">
                            轉點完成後，卡片將從您的收藏庫扣除並回收，點數與鑽石將立即入帳。此操作無法撤回。
                          </AlertDialogDescription>
                        </AlertDialogHeader>

                        <div className="flex flex-row gap-2.5 my-2 w-full">
                          <div className="flex-1 p-3 rounded-xl bg-white/[0.03] border border-white/[0.1] flex flex-col items-center justify-center text-center min-w-0">
                            <span className="text-[10px] font-bold text-slate-300 uppercase whitespace-nowrap">預計獲得鑽石</span>
                            <span className="font-code text-lg sm:text-2xl font-black text-white mt-1 flex items-center gap-1 truncate tabular-nums">
                              +{conversionValues.diamonds.toLocaleString()} <Gem className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300 shrink-0" />
                            </span>
                          </div>

                          <div className="flex-1 p-3 rounded-xl bg-white/[0.03] border border-amber-300/30 flex flex-col items-center justify-center text-center min-w-0">
                            <span className="text-[10px] font-bold text-amber-200 uppercase whitespace-nowrap">預計獲得紅利 P點</span>
                            <span className="font-code text-lg sm:text-2xl font-black text-[#FDE68A] mt-1 flex items-center gap-1 truncate tabular-nums">
                              +{conversionValues.pPoints.toLocaleString()} <PPlusIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                            </span>
                          </div>
                        </div>

                        {conversionValues.ineligibleCount > 0 && (
                          <div className="p-2.5 rounded-xl bg-amber-400/10 border border-amber-300/25 text-amber-200 text-xs font-medium flex items-center gap-2">
                            <Info className="w-4 h-4 shrink-0 text-[#FDE68A]" />
                            <span className="leading-snug">所選之 {conversionValues.ineligibleCount} 張團拆卡片不支援轉點，將自動予以保留。</span>
                          </div>
                        )}

                        <AlertDialogFooter className="mt-3 flex flex-row items-center justify-end gap-2 w-full">
                          <AlertDialogCancel className="flex-1 sm:flex-initial h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border-white/[0.1] font-bold text-xs">
                            取消
                          </AlertDialogCancel>
                          <AlertDialogAction
                            onClick={(e) => {
                              e.preventDefault();
                              handleQuickSell();
                            }}
                            disabled={isProcessing}
                            className="flex-1 sm:flex-initial h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shadow-lg whitespace-nowrap"
                          >
                            {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : '確認立即變現轉點'}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>

                    {/* Batch Shipping Modal */}
                    <AlertDialog open={isShippingDialogOpen} onOpenChange={(open) => { if (!isProcessing) setIsShippingDialogOpen(open); }}>
                      <AlertDialogTrigger asChild>
                        <Button 
                          className="h-10 flex-1 sm:flex-initial px-3.5 sm:px-5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-xs font-black gap-1 sm:gap-1.5 transition-all shadow-lg active:scale-95 justify-center whitespace-nowrap tabular-nums"
                        >
                          <Ship className="w-3.5 h-3.5 shrink-0" />
                          <span>申請出貨 ({selectedCardIds.size})</span>
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="w-[95vw] max-w-xl bg-[#0a0f1c] border border-white/[0.1] border-t-2 border-t-amber-300/65 rounded-2xl p-0 overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-white max-h-[88vh] flex flex-col">
                        
                        <div className="p-4 sm:p-6 pb-3 border-b border-white/[0.08] bg-black/35 flex-shrink-0 flex flex-col gap-1">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/35 text-[#FDE68A] text-[10px] font-black uppercase w-fit">
                            <Ship className="w-3 h-3 text-[#FDE68A]" />
                            <span>SHIPPING LOGISTICS • 實體卡牌出貨</span>
                          </div>
                          <AlertDialogTitle className="text-lg sm:text-xl font-black text-white tracking-tight">
                            申請寄送 {selectedCardIds.size} 張實體卡牌
                          </AlertDialogTitle>
                          <AlertDialogDescription className="text-xs text-slate-400">
                            請選擇物流方式並填妥收件人資料，專人將於審核後進行防護包裝與寄出。
                          </AlertDialogDescription>
                          <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 border border-amber-300/35 text-[11px] font-bold text-[#FDE68A] w-fit">
                            <Truck className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" />
                            <span>出貨提醒：固定每週一、週四統一出貨</span>
                          </div>
                        </div>

                        <div className="p-4 sm:p-6 space-y-3.5 overflow-y-auto flex-1 flex flex-col">
                          {/* Shipping Methods */}
                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-300">配送方式選擇</Label>
                            <RadioGroup 
                              value={shippingMethod} 
                              onValueChange={(val: ShippingMethod) => setShippingMethod(val)} 
                              className="flex flex-row gap-2 w-full"
                            >
                              <div 
                                onClick={() => setShippingMethod('7-11')}
                                className={cn(
                                  "flex-1 p-2 sm:p-3 rounded-xl border flex flex-col items-center justify-center text-center cursor-pointer transition-all gap-0.5 sm:gap-1 min-w-0",
                                  shippingMethod === '7-11' ? "bg-amber-400/[0.12] border-amber-300/60 text-white" : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.06]"
                                )}
                              >
                                <Package className={cn("w-4 h-4 sm:w-5 sm:h-5", shippingMethod === '7-11' ? "text-[#FDE68A]" : "text-slate-400")} />
                                <span className="text-[11px] sm:text-xs font-black text-white mt-0.5 whitespace-nowrap">7-11 超商</span>
                                <span className="text-[9px] sm:text-[10px] font-bold text-[#FDE68A] font-code whitespace-nowrap tabular-nums">
                                  {hasFreeShipping ? '免運特權' : `${SHIPPING_FEE} 點`}
                                </span>
                              </div>

                              <div 
                                onClick={() => setShippingMethod('郵寄')}
                                className={cn(
                                  "flex-1 p-2 sm:p-3 rounded-xl border flex flex-col items-center justify-center text-center cursor-pointer transition-all gap-0.5 sm:gap-1 min-w-0",
                                  shippingMethod === '郵寄' ? "bg-amber-400/[0.12] border-amber-300/60 text-white" : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.06]"
                                )}
                              >
                                <Truck className={cn("w-4 h-4 sm:w-5 sm:h-5", shippingMethod === '郵寄' ? "text-[#FDE68A]" : "text-slate-400")} />
                                <span className="text-[11px] sm:text-xs font-black text-white mt-0.5 whitespace-nowrap">掛號郵寄</span>
                                <span className="text-[9px] sm:text-[10px] font-bold text-[#FDE68A] font-code whitespace-nowrap tabular-nums">
                                  {hasFreeShipping ? '免運特權' : `${SHIPPING_FEE} 點`}
                                </span>
                              </div>

                              <div 
                                onClick={() => setShippingMethod('面交自取')}
                                className={cn(
                                  "flex-1 p-2 sm:p-3 rounded-xl border flex flex-col items-center justify-center text-center cursor-pointer transition-all gap-0.5 sm:gap-1 min-w-0",
                                  shippingMethod === '面交自取' ? "bg-amber-400/[0.12] border-amber-300/60 text-white" : "bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.06]"
                                )}
                              >
                                <MapPin className={cn("w-4 h-4 sm:w-5 sm:h-5", shippingMethod === '面交自取' ? "text-[#FDE68A]" : "text-slate-400")} />
                                <span className="text-[11px] sm:text-xs font-black text-white mt-0.5 whitespace-nowrap">門市自取</span>
                                <span className="text-[9px] sm:text-[10px] font-bold text-emerald-400 whitespace-nowrap">免手續費</span>
                              </div>
                            </RadioGroup>
                          </div>

                          {/* Inputs */}
                          <div className="flex flex-col sm:flex-row gap-2.5 w-full">
                            <div className="flex-1 space-y-1">
                              <Label className="text-xs font-bold text-slate-300">收件人姓名 *</Label>
                              <Input 
                                value={shippingName} 
                                onChange={(e) => setShippingName(e.target.value)} 
                                placeholder="請輸入收件人真實姓名"
                                className="h-9 sm:h-10 bg-slate-900 border-white/10 rounded-xl text-xs text-white"
                              />
                            </div>

                            <div className="flex-1 space-y-1">
                              <Label className="text-xs font-bold text-slate-300">聯絡電話 *</Label>
                              <Input 
                                value={shippingPhone} 
                                onChange={(e) => setShippingPhone(e.target.value)} 
                                placeholder="例如：0912345678"
                                className="h-9 sm:h-10 bg-slate-900 border-white/10 rounded-xl text-xs text-white"
                              />
                            </div>
                          </div>

                          <div className="space-y-2 w-full">
                            {shippingMethod === '7-11' ? (
                              <>
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                                    <Store className="w-3.5 h-3.5 text-[#FDE68A]" />
                                    <span>7-11 取貨門市資訊 *</span>
                                  </Label>
                                  <a
                                    href="https://emap.pcsc.com.tw/emap.aspx"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-300/10 hover:bg-amber-300/20 border border-amber-300/35 text-[11px] font-bold text-[#FDE68A] transition-colors"
                                  >
                                    <span>查詢門市店號</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <div className="space-y-1">
                                    <Label className="text-[11px] font-semibold text-slate-400">門市名稱（輸入後自動查店號）</Label>
                                    <div className="flex gap-1.5">
                                      <Input
                                        value={shippingStoreName}
                                        onChange={(e) => {
                                          setShippingStoreName(e.target.value);
                                          setVerifiedStoreAddress(null);
                                        }}
                                        onBlur={() => {
                                          if (shippingStoreName.trim().length >= 2 && !shippingStoreId.trim()) {
                                            handleLookup711Store(shippingStoreName.trim(), true);
                                          }
                                        }}
                                        placeholder="例如：長津門市"
                                        className="h-9 sm:h-10 bg-slate-900 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white"
                                      />
                                      <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => handleLookup711Store(shippingStoreName.trim() || shippingStoreId.trim(), false)}
                                        disabled={isSearchingStore}
                                        className="h-9 sm:h-10 px-3 rounded-xl bg-amber-300/10 hover:bg-amber-300/20 border-amber-300/35 text-[#FDE68A] text-[11px] font-bold shrink-0 gap-1"
                                        title="自動查詢 7-11 官方店號"
                                      >
                                        {isSearchingStore ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                                        <span>查店號</span>
                                      </Button>
                                    </div>
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-[11px] font-semibold text-slate-400">6 碼門市店號（自動帶入或手填）</Label>
                                    <Input
                                      value={shippingStoreId}
                                      onChange={(e) => {
                                        const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                                        setShippingStoreId(digits);
                                        if (digits.length === 6 && !shippingStoreName.trim()) {
                                          handleLookup711Store(digits, true);
                                        }
                                      }}
                                      inputMode="numeric"
                                      maxLength={6}
                                      placeholder="例如：960096"
                                      className="h-9 sm:h-10 bg-slate-900 border-white/10 focus:border-amber-300/50 rounded-xl text-xs text-white font-mono tabular-nums"
                                    />
                                  </div>
                                </div>
                                {verifiedStoreAddress && (
                                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-[11px] text-emerald-300">
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">已自動驗證官方門市：{shippingStoreName}（店號 {shippingStoreId}）· {verifiedStoreAddress}</span>
                                  </div>
                                )}
                                {storeSuggestions.length > 0 && (
                                  <div className="rounded-xl bg-[#0a0f1c] border border-amber-300/35 p-2 space-y-1 max-h-40 overflow-y-auto">
                                    <p className="text-[10px] font-bold text-[#FDE68A] px-1">找到 {storeSuggestions.length} 間相符門市，請點選：</p>
                                    {storeSuggestions.map((s) => (
                                      <button
                                        key={s.storeId}
                                        type="button"
                                        onClick={() => {
                                          setShippingStoreId(s.storeId);
                                          setShippingStoreName(s.storeName);
                                          setVerifiedStoreAddress(s.address);
                                          setStoreSuggestions([]);
                                        }}
                                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-2"
                                      >
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                                            <span>{s.storeName}</span>
                                            <span className="font-mono tabular-nums text-[10px] text-[#FDE68A] bg-amber-300/10 px-1.5 py-0.5 rounded">
                                              {s.storeId}
                                            </span>
                                          </div>
                                          <p className="text-[10px] text-slate-400 truncate">{s.address}</p>
                                        </div>
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      </button>
                                    ))}
                                  </div>
                                )}
                                <p className="text-[10.5px] text-slate-400 leading-relaxed">
                                  ※ 輸入門市名稱後將自動向 7-11 官方資料庫抓出 6 碼店號；也可點擊「查詢門市店號」開啟官方地圖確認。
                                </p>
                              </>
                            ) : shippingMethod === '面交自取' ? (
                              <>
                                <Label className="text-xs font-bold text-slate-300">{addressLabel} *</Label>
                                <div className="p-3 bg-white/[0.03] rounded-xl border border-amber-300/30 text-xs text-slate-200 space-y-1">
                                  <p className="font-bold flex items-center gap-1.5 text-[#FDE68A]">
                                    <MapPin className="w-4 h-4 text-[#FDE68A] shrink-0" />
                                    <span>{PICKUP_ADDRESS}</span>
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    ※ 面交自取請於下單後聯繫官方 LINE 客服預約取件時段。
                                  </p>
                                </div>
                              </>
                            ) : (
                              <>
                                <Label className="text-xs font-bold text-slate-300">{addressLabel} *</Label>
                                <Input 
                                  value={shippingAddress} 
                                  onChange={(e) => setShippingAddress(e.target.value)} 
                                  placeholder="例如：台北市信義區信義路五段7號"
                                  className="h-9 sm:h-10 bg-slate-900 border-white/10 rounded-xl text-xs text-white"
                                />
                              </>
                            )}
                          </div>

                          {/* Notice */}
                          <div className="p-2.5 sm:p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200/90 space-y-1">
                            <div className="flex items-center gap-1.5 font-bold text-amber-400">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>保險與開箱須知</span>
                            </div>
                            <p className="leading-relaxed text-slate-300 text-[10.5px] sm:text-[11px]">
                              卡牌出貨前均經過嚴格品檢並附保護套。收到包裹後請務必【全程開箱錄影】以維護售後權益。
                            </p>
                          </div>
                        </div>

                        <div className="p-3.5 sm:p-4 border-t border-white/[0.08] bg-black/40 flex flex-row items-center justify-end gap-2.5 flex-shrink-0">
                          <AlertDialogCancel className="flex-1 sm:flex-initial h-10 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border-white/[0.1] text-xs font-bold">
                            取消
                          </AlertDialogCancel>
                          <AlertDialogAction
                            onClick={(e) => {
                              e.preventDefault();
                              handleShipping();
                            }}
                            disabled={isProcessing}
                            className="flex-1 sm:flex-initial h-10 px-5 sm:px-6 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] font-black text-xs shadow-lg whitespace-nowrap"
                          >
                            {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : '確認並提交出貨單'}
                          </AlertDialogAction>
                        </div>
                      </AlertDialogContent>
                    </AlertDialog>

                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* === 3D SHOWROOM PREVIEW DIALOG (全息卡磚鑑賞展廳) === */}
          <Dialog open={!!previewCard} onOpenChange={(open) => !open && setPreviewCard(null)}>
            <DialogContent className="max-w-[min(94vw,400px)] bg-[#0a0f1c]/95 backdrop-blur-3xl border border-white/[0.1] border-t-2 border-t-amber-300/65 shadow-[0_24px_64px_rgba(0,0,0,0.9)] p-5 sm:p-6 overflow-hidden flex flex-col items-center justify-center gap-4 rounded-2xl text-white">
              <DialogTitle><VisuallyHiddenPrimitive.Root>Card Showroom</VisuallyHiddenPrimitive.Root></DialogTitle>
              {previewCard && (
                <div className="w-full flex flex-col items-center gap-4">
                  {/* Spotlight Cone Background */}
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-44 bg-amber-400/10 blur-2xl pointer-events-none" />

                  {/* Card Title & Badges */}
                  <div className="flex flex-col items-center text-center gap-1.5 relative z-10">
                    <div className="flex items-center gap-1.5 flex-wrap justify-center">
                      {previewCard.category && (
                        <span className="bg-white/[0.05] text-[#FDE68A] border border-amber-300/35 text-[10px] px-2 py-0.5 rounded-full font-bold">
                          {previewCard.category}
                        </span>
                      )}

                      {previewCard.serialNumber && previewCard.serialNumber !== '0000' && (
                        <span className="bg-white/[0.05] text-slate-200 border border-white/[0.12] text-[10px] font-mono font-bold px-2 py-0.5 rounded-full tabular-nums">
                          #{previewCard.serialNumber}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base sm:text-xl font-black font-headline tracking-tight text-white uppercase max-w-xs text-center leading-snug drop-shadow-md">
                      {previewCard.name}
                    </h2>
                  </div>

                  {/* 3D Flip Card Container */}
                  <div className="w-full max-w-[210px] aspect-[2.5/3.5] perspective-1000 my-1 relative z-10">
                    <motion.div 
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="relative w-full h-full group"
                    >
                      <div className="absolute -inset-4 bg-amber-400/15 blur-xl opacity-75 group-hover:opacity-100 transition-opacity pointer-events-none" />
                      <CardItem 
                        name={previewCard.name} 
                        imageUrl={previewCard.imageUrl} 
                        backImageUrl={previewCard.backImageUrl}
                        imageHint={previewCard.imageHint} 
                        rarity={previewCard.rarity} 
                        isFlippable={true}
                        priority={true}
                      />
                    </motion.div>
                  </div>

                  {/* Valuation & Inspection Buttons */}
                  {(() => {
                    const buyback = calculateCardBuyback(previewCard);
                    return (
                      <div className="flex flex-col items-center gap-2.5 w-full pt-1 relative z-10">
                        <div className="w-full bg-white/[0.03] border border-white/[0.1] px-4 py-2.5 rounded-xl text-xs font-code font-black text-white shadow-md space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-400 font-sans text-xs flex items-center gap-1.5">
                              <Gem className="w-3.5 h-3.5 text-cyan-300" />
                              變現估值:
                            </span>
                            <span className="text-cyan-300 text-sm font-bold tabular-nums">
                              {buyback.diamonds.toLocaleString()} 鑽石
                            </span>
                          </div>
                          {previewCard.source !== 'group-break' && (buyback.rebateRatePct > 0 || buyback.pPoints > 0) && (
                            <div className="flex items-center justify-between text-[11px] font-sans font-bold text-slate-400 pt-1 border-t border-white/[0.06]">
                              <span>會員回饋 ({buyback.rebateRatePct}%)</span>
                              <span className="text-[#FDE68A] font-mono tabular-nums">
                                +{buyback.pPoints.toLocaleString()} P+
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 w-full pt-0.5">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              const currentlySelected = selectedCardIds.has(previewCard.id);
                              handleSelectCard(previewCard.id, !currentlySelected);
                              setPreviewCard(null);
                            }}
                            className="flex-1 h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.14] hover:border-amber-300/45 text-white text-xs font-bold gap-1.5 cursor-pointer"
                          >
                            <CheckSquare className="w-3.5 h-3.5 text-[#FDE68A]" />
                            <span>{selectedCardIds.has(previewCard.id) ? '取消勾選' : '加入選取清單'}</span>
                          </Button>
                          {previewCard.source !== 'group-break' && (
                            <Button
                              type="button"
                              onClick={() => {
                                setSelectedCardIds(new Set([previewCard.id]));
                                setPreviewCard(null);
                                setIsQuickSellDialogOpen(true);
                              }}
                              className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#FDE68A] via-amber-300 to-amber-400 hover:brightness-105 text-[#120d02] text-xs font-black gap-1.5 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>單張快速轉點</span>
                            </Button>
                          )}
                        </div>

                        <p className="text-[10.5px] font-bold text-slate-400 flex items-center gap-1.5">
                          <RotateCw className="w-3.5 h-3.5 text-cyan-300 animate-spin-slow" /> 
                          點擊卡片即可 3D 翻轉觀看背卡
                        </p>
                      </div>
                    );
                  })()}
                </div>
              )}
            </DialogContent>
          </Dialog>

          {/* 正在轉換點數中：全螢幕防誤觸讀取遮罩 */}
          {convertingOverlay && (
            <div
              role="status"
              aria-live="assertive"
              className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
            >
              <div className="relative w-full max-w-xs sm:max-w-sm rounded-2xl bg-[#0a0f1c]/95 border border-amber-300/40 border-t-2 border-t-amber-300/75 p-6 sm:p-7 text-center shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden">
                <div className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-52 h-24 rounded-full bg-amber-400/15 blur-2xl" />

                {/* 雙層旋轉香檳金光環 ＋ 鑽石核心 */}
                <div className="relative w-20 h-20 mx-auto mb-5 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-2 border-amber-300/20 border-t-[#FDE68A] border-r-amber-400/70 animate-spin" />
                  <div className="absolute inset-2 rounded-full border border-dashed border-amber-300/35 animate-spin [animation-duration:6s] [animation-direction:reverse]" />
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400/20 to-[#0a0f1c] border border-amber-300/45 flex items-center justify-center shadow-[0_0_20px_rgba(253,230,138,0.2)]">
                    <Gem className="w-5 h-5 text-cyan-300 animate-pulse" />
                  </div>
                </div>

                <span className="inline-block text-[10px] font-mono font-black tracking-[0.22em] text-[#FDE68A]/85 uppercase mb-1">
                  ✦ {convertingOverlay.label} ✦
                </span>
                <h3 className="text-lg font-black text-white tracking-wide">
                  正在轉換點數中...
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 tabular-nums">
                  正在安全結算 <strong className="text-[#FDE68A] font-black">{convertingOverlay.count}</strong> 張卡片資產
                </p>

                {/* 警示提示：防止玩家誤以為當機重整 */}
                <div className="mt-4 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] font-bold text-amber-200/90 leading-snug">
                  請勿重新整理或關閉頁面，點數即將自動入帳
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </TooltipProvider>
  );
}
