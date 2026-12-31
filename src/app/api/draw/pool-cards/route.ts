import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { isValidDocId } from '@/lib/server-auth';
import { fetchUnrevealedHiddenSpCardIds } from '@/lib/wish-pack-sync';

export const dynamic = 'force-dynamic';

/**
 * 輕量級卡池卡片批次查詢 API（取代前端 SDK 下載整份含 Base64 圖片的 allCards 文件）
 * - 使用 Firestore Admin SDK fieldMask 僅回傳文字／價格／屬性欄位
 * - 正反面圖片統一指向具備 24h 快取的 /api/wish-pack/card-image 端點，大幅瘦身 /draw 與 /draw/open 載入流量
 */
export async function POST(req: Request) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body?.cardIds) ? body.cardIds : [];
    const uniqueIds = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => isValidDocId(id))
      )
    ).slice(0, 400);

    if (uniqueIds.length === 0) {
      return NextResponse.json({ success: true, cards: [] });
    }

    const hiddenSpIds = await fetchUnrevealedHiddenSpCardIds(db);
    const allowedIds = uniqueIds.filter((id) => !hiddenSpIds.has(id));
    if (allowedIds.length === 0) {
      return NextResponse.json({ success: true, cards: [] });
    }

    const refs = allowedIds.map((id) => db.collection('allCards').doc(id));
    const snaps = await db.getAll(...refs, {
      fieldMask: [
        'name',
        'title',
        'sellPrice',
        'price',
        'value',
        'category',
        'rarity',
        'grade',
        'year',
        'brand',
        'player',
        'team',
        'imageHint',
        'isPrivate',
        'isPrivateVault',
      ],
    });

    const cards = snaps
      .filter((snap) => {
        if (!snap.exists) return false;
        const d = (snap.data() || {}) as Record<string, any>;
        if (d.isPrivate === true || d.isPrivateVault === true) return false;
        return true;
      })
      .map((snap) => {
        const d = (snap.data() || {}) as Record<string, any>;
        const encodedId = encodeURIComponent(snap.id);
        return {
          id: snap.id,
          name: String(d.name || d.title || ''),
          sellPrice: Number(d.sellPrice ?? d.price ?? d.value ?? 0) || 0,
          category: d.category || '',
          rarity: d.rarity || '',
          grade: d.grade || '',
          year: d.year || '',
          brand: d.brand || '',
          player: d.player || '',
          team: d.team || '',
          imageHint: String(d.imageHint || ''),
          // 嚴格不回傳 isSold / status，杜絕前端比對 allCards 反推一番賞大獎是否已被抽走
          imageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodedId}&side=front`,
          backImageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodedId}&side=back`,
        };
      });

    return NextResponse.json(
      { success: true, cards },
      {
        headers: {
          'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
        },
      }
    );
  } catch (err) {
    console.error('[POST /api/draw/pool-cards] error:', err);
    return NextResponse.json(
      { success: false, error: '讀取卡片資訊失敗' },
      { status: 500 }
    );
  }
}
