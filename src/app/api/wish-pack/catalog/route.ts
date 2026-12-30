import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { getTaiwanDateString } from '@/lib/daily-wheel';
import { computeDisplayCardValue, computeStandardBuybackDiamonds, getDailyFreeLockQuota, normalizeWishPackRtp } from '@/lib/wish-pack-math';
import { getServerCache, setServerCache } from '@/lib/server-cache';
import { fetchActiveDrawPoolCardIds, fetchLiveAllCardsMap, mapAllCardSport } from '@/lib/wish-pack-sync';
import {
  normalizeWishOtherSubCategory,
  type WishCatalogCard,
  type WishDifficulty,
  type WishSharedPoolItem,
  type WishUserEnergyState,
} from '@/types/wish-pack';

interface PopularWishComboRecord {
  difficulty: WishDifficulty;
  cardIds: string[];
  singlePrice: number;
  totalDraws: number;
}

const POPULAR_COMBOS_CACHE_KEY = 'wish_popular_combos_v1';
const POPULAR_COMBOS_TTL_MS = 3 * 60 * 1000;

async function fetchPopularWishCombos(db: FirebaseFirestore.Firestore): Promise<PopularWishComboRecord[]> {
  const cached = getServerCache<PopularWishComboRecord[]>(POPULAR_COMBOS_CACHE_KEY);
  if (cached) return cached.value;

  try {
    const snap = await db
      .collection('wish_draws')
      .orderBy('createdAt', 'desc')
      .limit(150)
      .select('difficulty', 'selectedCardIds', 'singlePrice', 'drawCount')
      .get();

    const buckets = new Map<
      string,
      { difficulty: WishDifficulty; cardIds: string[]; totalDraws: number; latestPrice: number }
    >();

    snap.docs.forEach((d) => {
      const data = d.data() || {};
      const diff: WishDifficulty =
        data.difficulty === 'beginner' || data.difficulty === 'advanced'
          ? data.difficulty
          : 'intermediate';
      const rawIds = Array.isArray(data.selectedCardIds)
        ? Array.from(new Set(data.selectedCardIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
        : [];
      if (rawIds.length === 0) return;
      const key = `${diff}::${[...rawIds].sort().join(',')}`;
      const draws = Math.max(1, Number(data.drawCount || 1));
      const price = Math.max(100, Math.round(Number(data.singlePrice || 0)));
      const prev = buckets.get(key);
      if (prev) {
        prev.totalDraws += draws;
      } else {
        buckets.set(key, {
          difficulty: diff,
          cardIds: rawIds,
          totalDraws: draws,
          latestPrice: price,
        });
      }
    });

    const result = Array.from(buckets.values())
      .sort((a, b) => b.totalDraws - a.totalDraws)
      .slice(0, 36)
      .map((item) => ({
        difficulty: item.difficulty,
        cardIds: item.cardIds,
        singlePrice: item.latestPrice,
        totalDraws: item.totalDraws,
      }));

    setServerCache(POPULAR_COMBOS_CACHE_KEY, result, POPULAR_COMBOS_TTL_MS);
    return result;
  } catch {
    return [];
  }
}

export const dynamic = 'force-dynamic';

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function sanitizeCatalogImageUrl(
  raw: unknown,
  col: 'wish_catalog' | 'wish_shared_pools',
  docId: string,
  side: 'front' | 'back',
  sourceCardId?: string
): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) {
    if (sourceCardId) {
      return `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sourceCardId)}&side=${side}`;
    }
    return '';
  }
  if (s.startsWith('data:') && s.length > 16384) {
    if (sourceCardId) {
      return `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sourceCardId)}&side=${side}`;
    }
    return `/api/wish-pack/card-image?col=${col}&id=${encodeURIComponent(docId)}&side=${side}`;
  }
  return s;
}

export async function GET(req: Request) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒，請稍後再試。' },
        { status: 503 }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminAuth = getAdminAuth();
    let currentUid: string | null = null;
    if (idToken && adminAuth) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        currentUid = decoded.uid;
      } catch {
        // ignore invalid token
      }
    }

    const nowMsForReserve = Date.now();
    const [catalogSnap, sharedSnap, rtpSnap, popularCombos, activeDrawPoolCardIds] = await Promise.all([
      db
        .collection('wish_catalog')
        .where('isActive', '==', true)
        .select(
          'sourceCardId',
          'title',
          'sport',
          'value',
          'stock',
          'buybackDiamonds',
          'isActive',
          'reservedUntil',
          'reservedByUid',
          'createdAt',
          'updatedAt'
        )
        .get(),
      db
        .collection('wish_shared_pools')
        .where('isActive', '==', true)
        .select(
          'sourceCardId',
          'priceTier',
          'rewardTier',
          'sport',
          'title',
          'value',
          'buybackDiamonds',
          'stock',
          'isActive',
          'isPoints',
          'points',
          'reservedUntil',
          'reservedByUid',
          'createdAt',
          'updatedAt'
        )
        .get(),
      db.collection('systemConfig').doc('wishPackRtp').get().catch(() => null),
      fetchPopularWishCombos(db),
      fetchActiveDrawPoolCardIds(db),
    ]);
    const rtpConfig = normalizeWishPackRtp(rtpSnap?.exists ? (rtpSnap.data() as any) : null);

    // 批次即時連動卡片總管 (allCards)：改名、改價、改圖、售出狀態皆以 allCards 為唯一真相來源
    const allSourceIds: string[] = [];
    catalogSnap.docs.forEach((doc) => {
      const sid = String((doc.data() as any)?.sourceCardId || '').trim();
      if (sid) allSourceIds.push(sid);
    });
    sharedSnap.docs.forEach((doc) => {
      const sid = String((doc.data() as any)?.sourceCardId || '').trim();
      if (sid) allSourceIds.push(sid);
    });
    const liveAllCardsMap = await fetchLiveAllCardsMap(db, allSourceIds);

    const seenSourceCardIds = new Set<string>();
    const catalog: WishCatalogCard[] = catalogSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const sourceCardId = String(d.sourceCardId || '').trim();
        const live = sourceCardId ? liveAllCardsMap.get(sourceCardId) : undefined;
        const resIso = toIso(d.reservedUntil);
        const resMs = resIso ? new Date(resIso).getTime() : null;
        const isActivelyReserved = Boolean(resMs && resMs > nowMsForReserve && d.reservedByUid);

        const rawCostValue = live ? live.value : Number(d.value || 0);
        const displayValue = computeDisplayCardValue(rawCostValue);
        const rawDocStock = d.stock === undefined || d.stock === null ? 1 : Number(d.stock);
        const resolvedStock = live ? (live.isSold || !live.exists ? 0 : Math.max(0, rawDocStock)) : Math.max(0, rawDocStock);

        const resolvedSport = (live && live.exists ? live.sport : mapAllCardSport(d.sport, 'other')) as WishCatalogCard['sport'];
        const resolvedSubCategory =
          resolvedSport === 'other'
            ? live && live.exists
              ? live.subCategory || 'misc'
              : normalizeWishOtherSubCategory(`${d.sport || ''} ${d.title || ''}`, 'misc')
            : undefined;

        return {
          id: doc.id,
          sourceCardId,
          title: live && live.exists ? live.title : String(d.title || '未命名卡片'),
          sport: resolvedSport,
          ...(resolvedSubCategory ? { subCategory: resolvedSubCategory } : {}),
          imageUrl: sourceCardId
            ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sourceCardId)}&side=front`
            : `/api/wish-pack/card-image?col=wish_catalog&id=${encodeURIComponent(doc.id)}&side=front`,
          backImageUrl: sourceCardId
            ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sourceCardId)}&side=back`
            : undefined,
          value: displayValue,
          stock: resolvedStock,
          buybackDiamonds: computeStandardBuybackDiamonds(rawCostValue, 'A'),
          isActive: Boolean(d.isActive),
          reservedUntil: isActivelyReserved ? resIso : null,
          reservedByMe: Boolean(isActivelyReserved && currentUid && d.reservedByUid === currentUid),
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .filter((c) => {
        if (c.stock < 1 || c.value <= 0) return false;
        // 排除已上架於活躍一番賞卡池中的卡片，防止同一張卡出現在兩個抽獎池
        if (activeDrawPoolCardIds.has(c.id)) return false;
        if (c.sourceCardId && activeDrawPoolCardIds.has(c.sourceCardId)) return false;
        // 依 sourceCardId 嚴格去重，確保同一張實體卡絕不在前台重複出現
        if (c.sourceCardId) {
          if (seenSourceCardIds.has(c.sourceCardId)) return false;
          seenSourceCardIds.add(c.sourceCardId);
        }
        return true;
      })
      .sort((a, b) => b.value - a.value);

    const tierOrder: Record<string, number> = { B: 0, C: 1, D: 2 };
    const sharedPools: WishSharedPoolItem[] = sharedSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const sourceCardId = String(d.sourceCardId || '').trim();
        const live = sourceCardId ? liveAllCardsMap.get(sourceCardId) : undefined;
        const rawCostValue = live ? live.value : Number(d.value || 0);
        const isPointsItem = Boolean(d.isPoints);
        const displayValue = isPointsItem ? rawCostValue : computeDisplayCardValue(rawCostValue);
        const resolvedStock = live ? (live.isSold || !live.exists ? 0 : Number(d.stock ?? 1)) : Number(d.stock ?? -1);
        const resIso = toIso(d.reservedUntil);
        const isActivelyReserved = Boolean(resIso && new Date(resIso).getTime() > Date.now());

        const resolvedSport = (live && live.exists ? live.sport : mapAllCardSport(d.sport, 'other')) as WishSharedPoolItem['sport'];
        const resolvedSubCategory =
          resolvedSport === 'other'
            ? live && live.exists
              ? live.subCategory || 'misc'
              : normalizeWishOtherSubCategory(`${d.sport || ''} ${d.title || ''}`, 'misc')
            : undefined;

        return {
          id: doc.id,
          sourceCardId,
          priceTier: (['light', 'mid', 'high'].includes(d.priceTier) ? d.priceTier : 'mid') as WishSharedPoolItem['priceTier'],
          rewardTier: (['B', 'C', 'D'].includes(d.rewardTier) ? d.rewardTier : 'D') as WishSharedPoolItem['rewardTier'],
          sport: resolvedSport,
          ...(resolvedSubCategory ? { subCategory: resolvedSubCategory } : {}),
          title: live && live.exists ? live.title : String(d.title || '未命名獎項'),
          imageUrl: sourceCardId
            ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sourceCardId)}&side=front`
            : `/api/wish-pack/card-image?col=wish_shared_pools&id=${encodeURIComponent(doc.id)}&side=front`,
          backImageUrl: sourceCardId
            ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sourceCardId)}&side=back`
            : undefined,
          value: displayValue,
          buybackDiamonds: isPointsItem ? rawCostValue : computeStandardBuybackDiamonds(rawCostValue, d.rewardTier),
          stock: resolvedStock,
          isActive: Boolean(d.isActive),
          isPoints: Boolean(d.isPoints),
          points: Number(d.points || 0),
          reservedUntil: isActivelyReserved ? resIso : null,
          reservedByMe: Boolean(isActivelyReserved && currentUid && d.reservedByUid === currentUid),
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .filter((s) => {
        if (s.stock !== -1 && s.stock < 1) return false;
        if (!s.isPoints) {
          if (activeDrawPoolCardIds.has(s.id)) return false;
          if (s.sourceCardId && activeDrawPoolCardIds.has(s.sourceCardId)) return false;
          if (s.sourceCardId) {
            if (seenSourceCardIds.has(s.sourceCardId)) return false;
            seenSourceCardIds.add(s.sourceCardId);
          }
        }
        return true;
      })
      .sort((a, b) => {
        const td = (tierOrder[a.rewardTier] ?? 9) - (tierOrder[b.rewardTier] ?? 9);
        return td !== 0 ? td : b.value - a.value;
      });

    // 若請求附帶登入 Token，順便回傳會員的餘額、等級與每日鎖卡免費額度
    let userState: WishUserEnergyState | null = null;
    let userPoints: number | null = null;
    let userBonusPoints: number | null = null;
    let userLockQuota: {
      userLevel: string;
      dailyFreeQuota: number;
      freeRemainingToday: number;
    } | null = null;

    if (currentUid) {
      try {
        const userSnap = await db.collection('users').doc(currentUid).get();
        if (userSnap.exists) {
          const u = userSnap.data() || {};
          const nowMs = Date.now();
          const expIso = toIso(u.wishEnergyExpiresAt);
          const expMs = expIso ? new Date(expIso).getTime() : null;
          const rawEnergy = Number(u.wishEnergy || 0);
          const isExpired = Boolean(rawEnergy > 0 && expMs !== null && expMs < nowMs);
          const effectiveEnergy = isExpired ? 0 : Math.max(0, rawEnergy);
          const daysRemaining =
            effectiveEnergy > 0 && expMs !== null
              ? Math.max(0, Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000)))
              : null;

          const userLevel = String(u.userLevel || '新手收藏家');
          const dailyFreeQuota = getDailyFreeLockQuota(userLevel);
          const todayStr = getTaiwanDateString();
          const usedToday = u.wishLockFreeDate === todayStr ? Number(u.wishLockFreeUsedToday || 0) : 0;

          userPoints = Number(u.points || 0);
          userBonusPoints = Number(u.bonusPoints || 0);
          userLockQuota = {
            userLevel,
            dailyFreeQuota,
            freeRemainingToday: Math.max(0, dailyFreeQuota - usedToday),
          };
          userState = {
            wishEnergy: effectiveEnergy,
            wishEnergyExpiresAt: effectiveEnergy > 0 ? expIso : null,
            isExpired,
            daysRemaining,
            wishSavedCardIds: Array.isArray(u.wishSavedCardIds)
              ? u.wishSavedCardIds.filter((id: any) => typeof id === 'string')
              : [],
          };
        }
      } catch {
        // Token 過期或無效時不阻擋卡庫瀏覽，僅回傳未登入狀態
      }
    }

    return NextResponse.json({
      success: true,
      catalog,
      sharedPools,
      popularCombos,
      rtpConfig,
      userState,
      userPoints,
      userBonusPoints,
      userLockQuota,
    });
  } catch (err: any) {
    console.error('[GET /api/wish-pack/catalog] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '讀取許願卡庫失敗' },
      { status: 500 }
    );
  }
}
