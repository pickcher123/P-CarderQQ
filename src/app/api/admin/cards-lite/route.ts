import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { getServerCache, setServerCache } from '@/lib/server-cache';

export const dynamic = 'force-dynamic';
const CARDS_LITE_CACHE_KEY = 'admin:cards-lite:v2';
const CARDS_LITE_CACHE_TTL_MS = 2 * 60 * 1000;

function serializeTs(val: any): any {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  return val;
}

/**
 * 後台卡片總管極速讀取 API：
 * 使用 Admin SDK `.select()` 排除 Base64 imageUrl / backImageUrl，
 * 圖片改走 24 小時快取代理 `/api/wish-pack/card-image?col=allCards&id=...`，
 * 傳輸量從 ~100MB 降為 ~200KB，讓後台卡片總管秒開。
 */
export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const url = new URL(req.url);
    if (url.searchParams.get('refresh') !== '1') {
      const cached = getServerCache<any>(CARDS_LITE_CACHE_KEY);
      if (cached) return NextResponse.json({ ...cached.value, fromCache: true });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    // 僅讀取目前啟用中的 allCards 與 cardPools；拼卡(betting-items)與福袋(luckBags)暫不掃描以降低資料庫負擔
    const [cardsSnap, poolsSnap] = await Promise.all([
      db
        .collection('allCards')
        .select(
          'name',
          'title',
          'player',
          'year',
          'brand',
          'series',
          'grade',
          'gradingCompany',
          'certNumber',
          'inventoryCode',
          'source',
          'orientation',
          'isRecycled',
          'dailyLimit',
          'minLevel',
          'createdByUid',
          'createdByEmail',
          'createdByName',
          'createdByRole',
          'category',
          'sport',
          'area',
          'sellPrice',
          'price',
          'value',
          'costPrice',
          'agentId',
          'agentName',
          'consignmentPlan',
          'consignmentAgreedValue',
          'consignmentPayoutRate',
          'consignmentRentCurrency',
          'consignmentMonthlyRentRate',
          'consignmentStatus',
          'consignmentRecycleCount',
          'consignmentRentMonths',
          'consignmentNote',
          'buybackCount',
          'marketValue',
          'rarity',
          'isSold',
          'status',
          'soldVia',
          'soldByName',
          'soldAt',
          'isPrivate',
          'tags',
          'notes',
          'serialNumber',
          'createdAt',
          'updatedAt'
        )
        .get(),
      db
        .collection('cardPools')
        .select('name', 'cards', 'kujiTickets', 'lastPrizeCardId', 'lastPrizeClaimed', 'remainingPacks', 'totalPacks', 'status', 'isActive', 'expiresAt')
        .get(),
    ]);

    const allCards = cardsSnap.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        id: doc.id,
        ...d,
        createdAt: serializeTs(d.createdAt),
        updatedAt: serializeTs(d.updatedAt),
        soldAt: serializeTs(d.soldAt),
        imageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(doc.id)}&side=front`,
        backImageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(doc.id)}&side=back`,
      };
    });

    const cardPools = poolsSnap.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        id: doc.id,
        ...d,
        expiresAt: serializeTs(d.expiresAt),
      };
    });

    const payload = { success: true, allCards, cardPools, bettingItems: [], luckBags: [] };
    setServerCache(CARDS_LITE_CACHE_KEY, payload, CARDS_LITE_CACHE_TTL_MS);
    return NextResponse.json({ ...payload, fromCache: false });
  } catch (err: any) {
    console.error('[GET /api/admin/cards-lite] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '讀取卡片總管失敗' }, { status: 500 });
  }
}
