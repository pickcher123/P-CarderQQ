import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { verifyAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    const [
      usersTotalSnap,
      usersAdminSnap,
      pendingOrdersSnap,
      cardsSnap,
    ] = await Promise.all([
      db.collection('users').count().get(),
      db.collection('users').where('role', '==', 'admin').count().get(),
      db.collection('shippingOrders').where('status', '==', 'pending').count().get(),
      db.collection('allCards').select('isSold', 'status', 'sellPrice', 'value', 'rewardTier', 'wishPackTier').get(),
    ]);

    let totalCards = 0;
    let cardsInStock = 0;
    let wishACardsCount = 0;

    for (const doc of cardsSnap.docs) {
      const d = doc.data() || {};
      totalCards += 1;
      const sold = d.isSold === true || d.status === 'sold';
      if (!sold) {
        cardsInStock += 1;
        const price = Number(d.sellPrice || d.value || 0);
        const tier = String(d.rewardTier || d.wishPackTier || '').toUpperCase();
        if (tier === 'A' || (!tier && price >= 5000)) {
          wishACardsCount += 1;
        }
      }
    }

    return NextResponse.json({
      success: true,
      stats: {
        totalUsers: usersTotalSnap.data().count || 0,
        adminUsers: usersAdminSnap.data().count || 0,
        totalCards,
        cardsInStock,
        pendingCount: pendingOrdersSnap.data().count || 0,
        wishCardsCount: wishACardsCount,
      },
    });
  } catch (err: any) {
    console.error('[GET /api/admin/dashboard-stats] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to load dashboard stats' },
      { status: 500 }
    );
  }
}
