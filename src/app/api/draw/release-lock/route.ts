import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * 允許當前鎖定卡池的玩家主動提前解除自己的 120 秒開獎保護鎖。
 * 透過後端 Admin SDK 驗證身分與 lockedBy，避免前端直連 cardPools 集合。
 */
export async function POST(req: Request) {
  try {
    const authResult = await verifyUserRequest(req);
    if (!authResult.ok) return authResult.response;
    const uid = authResult.user.uid;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const poolId = typeof body?.poolId === 'string' ? body.poolId.trim() : '';
    if (!poolId) {
      return NextResponse.json({ success: false, error: '缺少卡池 ID' }, { status: 400 });
    }

    const poolRef = db.collection('cardPools').doc(poolId);
    const snap = await poolRef.get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: '找不到卡池' }, { status: 404 });
    }

    const data = snap.data() || {};
    if (data.lockedBy === uid) {
      await poolRef.update({ lockedBy: null, lockedAt: null });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[POST /api/draw/release-lock] error:', err);
    return NextResponse.json({ success: false, error: '解除保護鎖失敗' }, { status: 500 });
  }
}
