import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

/**
 * 首頁漂浮背景卡面專用輕量 API：
 * 僅回傳高價值展示卡圖片代理 URL，完全不暴露 allCards 文件、isSold 狀態或卡池對應關係。
 */
export async function GET() {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: true, images: [] });
    }

    // 排除進行中卡池內未解封的隱藏 SP 卡，避免背景圖意外劇透隱藏大獎
    const [poolsSnap, cardsSnap] = await Promise.all([
      db.collection('cardPools').where('isActive', '==', true).get().catch(() => null),
      db
        .collection('allCards')
        .where('sellPrice', '>=', 10000)
        .select('sellPrice')
        .limit(40)
        .get()
        .catch(() => null),
    ]);

    const hiddenSpIds = new Set<string>();
    if (poolsSnap && !poolsSnap.empty) {
      poolsSnap.forEach((pDoc) => {
        const pd = pDoc.data() || {};
        if (pd.spRevealed) return;
        const tiers = (pd.cardTiers || {}) as Record<string, string>;
        for (const [cid, tier] of Object.entries(tiers)) {
          if (tier === 'SP') hiddenSpIds.add(cid);
        }
      });
    }

    const images: string[] = [];
    if (cardsSnap && !cardsSnap.empty) {
      cardsSnap.forEach((doc) => {
        if (hiddenSpIds.has(doc.id)) return;
        images.push(`/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(doc.id)}&side=front`);
      });
    }

    return NextResponse.json(
      { success: true, images },
      {
        headers: {
          'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (err) {
    console.error('[GET /api/home/floating-cards] error:', err);
    return NextResponse.json({ success: true, images: [] });
  }
}
