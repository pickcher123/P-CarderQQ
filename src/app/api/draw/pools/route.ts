import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { sanitizePublicPool } from '@/lib/public-pool-sanitizer';

export const dynamic = 'force-dynamic';

/**
 * 公開防透視卡池清單／單一卡池 API
 * 透過 Admin SDK 讀取 cardPools，於伺服器端嚴格剝除個別卡片剩餘 quantity 與未解封 SP 卡 cardId，
 * 僅回傳公開賞單與各階級即時剩餘包數，防止瀏覽器開發者工具反查大獎是否已開出。
 */
export async function GET(req: NextRequest) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒' },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(req.url);
    const poolId = (searchParams.get('poolId') || '').trim();
    const categoryId = (searchParams.get('categoryId') || '').trim();
    const limitParam = Number(searchParams.get('limit') || 0);

    // 單一卡池查詢（供 /draw/open 即時檢視開獎保護鎖與剩餘抽數）
    if (poolId) {
      const snap = await db.collection('cardPools').doc(poolId).get();
      if (!snap.exists) {
        return NextResponse.json({ success: false, error: '找不到指定的卡池' }, { status: 404 });
      }
      const raw = (snap.data() || {}) as Record<string, any>;
      if (raw.isActive === false || raw.status === 'draft') {
        return NextResponse.json({ success: false, error: '此卡池已下架或尚未開放' }, { status: 404 });
      }

      // 查詢相關卡片是否已被標記 sold（僅供伺服器端精準計算階級剩餘總數，絕不回傳給前端）
      const cardIds = Array.isArray(raw.cards)
        ? Array.from(new Set(raw.cards.map((c: any) => String(c?.cardId || '')).filter(Boolean)))
        : [];
      const soldSet = new Set<string>();
      if (cardIds.length > 0) {
        for (let i = 0; i < cardIds.length; i += 200) {
          const refs = cardIds.slice(i, i + 200).map((cid) => db.collection('allCards').doc(cid));
          const cardSnaps = await db.getAll(...refs, { fieldMask: ['isSold', 'status'] });
          for (const cs of cardSnaps) {
            if (!cs.exists) continue;
            const d = cs.data() || {};
            if (d.isSold === true || String(d.status || '').toLowerCase() === 'sold') {
              soldSet.add(cs.id);
            }
          }
        }
      }

      const pool = sanitizePublicPool(snap.id, raw, soldSet);
      return NextResponse.json(
        { success: true, pool },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 清單查詢（上架中卡池）
    let q: FirebaseFirestore.Query = db.collection('cardPools').where('isActive', '==', true);
    if (categoryId) {
      q = q.where('categoryId', '==', categoryId);
    }

    const snap = await q.get();
    const rawDocs = snap.docs
      .map((d) => ({ id: d.id, data: (d.data() || {}) as Record<string, any> }))
      .filter((item) => item.data.status !== 'draft');

    // 批次檢查相關卡片的 isSold 狀態以精準計算伺服器端階級剩餘總數
    const allReferencedIds = new Set<string>();
    for (const item of rawDocs) {
      if (Array.isArray(item.data.cards)) {
        for (const c of item.data.cards) {
          if (c?.cardId && Number(c.quantity || 0) > 0) {
            allReferencedIds.add(String(c.cardId));
          }
        }
      }
    }

    const soldSet = new Set<string>();
    const idArr = Array.from(allReferencedIds);
    for (let i = 0; i < idArr.length; i += 200) {
      const refs = idArr.slice(i, i + 200).map((cid) => db.collection('allCards').doc(cid));
      const cardSnaps = await db.getAll(...refs, { fieldMask: ['isSold', 'status'] });
      for (const cs of cardSnaps) {
        if (!cs.exists) continue;
        const d = cs.data() || {};
        if (d.isSold === true || String(d.status || '').toLowerCase() === 'sold') {
          soldSet.add(cs.id);
        }
      }
    }

    let pools = rawDocs.map((item) => sanitizePublicPool(item.id, item.data, soldSet));
    if (limitParam > 0 && Number.isFinite(limitParam)) {
      pools = pools.slice(0, Math.min(100, Math.floor(limitParam)));
    }

    return NextResponse.json(
      { success: true, pools },
      {
        headers: {
          'Cache-Control': 'public, max-age=5, stale-while-revalidate=15',
        },
      }
    );
  } catch (err) {
    console.error('[GET /api/draw/pools] error:', err);
    return NextResponse.json(
      { success: false, error: '載入卡池資料失敗' },
      { status: 500 }
    );
  }
}
