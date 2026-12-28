import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

/**
 * 公開防破梗中獎跑馬燈 API（取代前端直讀 announcements 原始集合）：
 * 凡屬尚未完售的 GodPack 一番賞卡池，伺服器端自動將獎項名稱與卡圖封印為「神秘金包大獎」，
 * 完售後自動解封真實大獎資訊。
 */
export async function GET(req: NextRequest) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: true, announcements: [] });
    }

    const { searchParams } = new URL(req.url);
    const limitNum = Math.min(80, Math.max(1, Number(searchParams.get('limit') || 30)));

    const [annSnap, poolsSnap] = await Promise.all([
      db.collection('announcements').orderBy('timestamp', 'desc').limit(limitNum).get(),
      db.collection('cardPools').where('isActive', '==', true).get().catch(() => null),
    ]);

    const livePoolIds = new Set<string>();
    const livePoolNames = new Set<string>();
    const nowSec = Math.floor(Date.now() / 1000);

    if (poolsSnap && !poolsSnap.empty) {
      poolsSnap.forEach((pSnap) => {
        const pd = pSnap.data() || {};
        const rem = Number(pd.remainingPacks ?? 0);
        const expSec =
          typeof pd.expiresAt?.seconds === 'number'
            ? pd.expiresAt.seconds
            : typeof pd.expiresAt?._seconds === 'number'
              ? pd.expiresAt._seconds
              : null;
        const isExpired = expSec !== null && expSec <= nowSec;
        if (rem > 0 && !isExpired && pd.status !== 'ended' && pd.status !== 'sold_out') {
          livePoolIds.add(pSnap.id);
          if (pd.name) livePoolNames.add(String(pd.name).trim());
        }
      });
    }

    const announcements = annSnap.docs.map((docSnap) => {
      const d = docSnap.data() || {};
      const ts = d.timestamp;
      const serializedTs =
        typeof ts?.seconds === 'number'
          ? { seconds: ts.seconds, nanoseconds: Number(ts.nanoseconds || 0) }
          : typeof ts?._seconds === 'number'
            ? { seconds: ts._seconds, nanoseconds: Number(ts._nanoseconds || 0) }
            : null;

      const isDrawSection = d.section === 'draw' || (!d.section && Boolean(d.poolId || d.poolName));
      const poolIdStr = typeof d.poolId === 'string' ? d.poolId.trim() : '';
      const poolNameStr = typeof d.poolName === 'string' ? d.poolName.trim() : '';
      const isLiveDrawPool =
        isDrawSection &&
        ((poolIdStr && livePoolIds.has(poolIdStr)) || (poolNameStr && livePoolNames.has(poolNameStr)));

      if (isLiveDrawPool) {
        return {
          id: docSnap.id,
          username: d.username || '神秘藏家',
          action: '開出神秘金包',
          prize: '神秘金包大獎（完售後解封）',
          prizeImageUrl: '',
          rarity: d.rarity || 'legendary',
          section: 'draw',
          poolId: poolIdStr || undefined,
          poolName: poolNameStr || 'GodPack 一番賞',
          isSealed: true,
          timestamp: serializedTs,
        };
      }

      return {
        id: docSnap.id,
        ...d,
        timestamp: serializedTs,
      };
    });

    return NextResponse.json(
      { success: true, announcements },
      {
        headers: {
          'Cache-Control': 'public, max-age=10, stale-while-revalidate=30',
        },
      }
    );
  } catch (err) {
    console.error('[GET /api/home/announcements] error:', err);
    return NextResponse.json({ success: true, announcements: [] });
  }
}
