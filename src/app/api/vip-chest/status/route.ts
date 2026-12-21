import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';
import {
  VIP_CHEST_WINDOW_DAYS,
  getTaipeiDateKey,
  resolveTargetChestTierByVip,
  resolveUnlockedChestTier,
  type TopupCouponItem,
} from '@/lib/vip-chest';

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts._seconds === 'number') return ts._seconds * 1000;
  const parsed = Date.parse(String(ts));
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminAuth = getAdminAuth();
    const db = getAdminDb();
    if (!adminAuth || !db) {
      return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const uid = decoded.uid;

    const nowMs = Date.now();
    const windowMs = VIP_CHEST_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const cutoffMs = nowMs - windowMs;
    const todayKey = getTaipeiDateKey(new Date(nowMs));

    const [userSnap, txSnap, couponsSnap] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db
        .collection('transactions')
        .where('userId', '==', uid)
        .where('transactionType', '==', 'Deposit')
        .get(),
      db
        .collection('users')
        .doc(uid)
        .collection('coupons')
        .where('used', '==', false)
        .get(),
    ]);

    const userData = userSnap.data() || {};
    const userLevel = String(userData.userLevel || '新手收藏家');
    const lastOpenedDate = String(userData.lastVipChestDate || '');
    const openedToday = lastOpenedDate === todayKey;

    let deposit5Days = 0;
    let latestDepositMs = 0;
    txSnap.docs.forEach((docSnap: any) => {
      const d = docSnap.data() || {};
      if (d.status !== 'completed') return;
      const ms = toMillis(d.transactionDate) || toMillis(d.createdAt) || toMillis(d.updatedAt);
      if (ms >= cutoffMs) {
        deposit5Days += Number(d.amount || 0);
        if (ms > latestDepositMs) latestDepositMs = ms;
      }
    });

    const unlockedTier = resolveUnlockedChestTier(userLevel, deposit5Days);
    const targetTier = resolveTargetChestTierByVip(userLevel);
    const qualificationExpiresAt =
      latestDepositMs > 0 ? new Date(latestDepositMs + windowMs).toISOString() : null;

    const activeCoupons: TopupCouponItem[] = couponsSnap.docs
      .map((cDoc: any) => {
        const d = cDoc.data() || {};
        const expMs = toMillis(d.expiresAt);
        return {
          id: cDoc.id,
          label: String(d.label || `儲值 +${d.bonusRate || 0}% 加碼券`),
          bonusRate: Number(d.bonusRate || 0),
          maxBonus: Number(d.maxBonus || 0),
          expiresAt: expMs > 0 ? new Date(expMs).toISOString() : '',
          used: Boolean(d.used),
          sourceTier: d.sourceTier || 'silver',
          _expMs: expMs,
        };
      })
      .filter((c: any) => !c.used && c._expMs > nowMs && c.bonusRate > 0)
      .sort((a: any, b: any) => b.bonusRate - a.bonusRate || a._expMs - b._expMs)
      .map(({ _expMs, ...rest }: any) => rest);

    return NextResponse.json({
      success: true,
      todayKey,
      userLevel,
      deposit5Days,
      unlockedTier,
      targetTier,
      openedToday,
      lastReward: openedToday ? userData.lastVipChestReward || null : null,
      qualificationExpiresAt,
      activeCoupons,
    });
  } catch (err: any) {
    console.error('[GET /api/vip-chest/status] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to load VIP chest status' },
      { status: 500 }
    );
  }
}
