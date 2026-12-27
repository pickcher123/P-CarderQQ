import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/firebase/admin';
import { verifyAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/** 取得台灣時間 (UTC+8) 今日 00:00:00 對應的 Date */
function getTaipeiTodayStart(): Date {
  const now = Date.now();
  const taipeiOffsetMs = 8 * 60 * 60 * 1000;
  const taipeiDate = new Date(now + taipeiOffsetMs);
  taipeiDate.setUTCHours(0, 0, 0, 0);
  return new Date(taipeiDate.getTime() - taipeiOffsetMs);
}

async function fetchBadgeCounts(db: FirebaseFirestore.Firestore) {
  const [pendingOrdersSnap, inboxMessagesSnap, alertsSnap] = await Promise.all([
    db.collection('shippingOrders').where('status', '==', 'pending').count().get(),
    db
      .collection('siteMessages')
      .where('direction', '==', 'user_to_admin')
      .select('isRead')
      .limit(300)
      .get()
      .catch(() => null),
    db
      .collection('alerts')
      .select('resolved', 'status')
      .limit(200)
      .get()
      .catch(() => null),
  ]);

  const pendingShipping = pendingOrdersSnap.data().count || 0;

  let unreadMessages = 0;
  if (inboxMessagesSnap) {
    for (const d of inboxMessagesSnap.docs) {
      if (!d.data()?.isRead) unreadMessages += 1;
    }
  }

  let unresolvedAlerts = 0;
  if (alertsSnap) {
    for (const d of alertsSnap.docs) {
      const data = d.data() || {};
      const isResolved =
        data.resolved === true ||
        String(data.status || '').toLowerCase() === 'resolved';
      if (!isResolved) unresolvedAlerts += 1;
    }
  }

  return { pendingShipping, unreadMessages, unresolvedAlerts };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    const scope = req.nextUrl.searchParams.get('scope');
    if (scope === 'badges') {
      const badges = await fetchBadgeCounts(db);
      return NextResponse.json({ success: true, badges });
    }

    const todayStartTs = Timestamp.fromDate(getTaipeiTodayStart());

    const [
      usersTotalSnap,
      usersAdminSnap,
      badges,
      cardsSnap,
      todayTxSnap,
      todayUsersSnap,
    ] = await Promise.all([
      db.collection('users').count().get(),
      db.collection('users').where('role', '==', 'admin').count().get(),
      fetchBadgeCounts(db),
      db.collection('allCards').select('isSold', 'status', 'sellPrice', 'value', 'rewardTier', 'wishPackTier').get(),
      db
        .collection('transactions')
        .where('transactionDate', '>=', todayStartTs)
        .select('transactionType', 'section', 'status', 'amount', 'currency')
        .limit(1500)
        .get()
        .catch(() => null),
      db
        .collection('users')
        .where('createdAt', '>=', todayStartTs)
        .count()
        .get()
        .catch(() => null),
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

    // 今日即時戰情統計（台灣時間今日 00:00 起）
    let todayDepositAmount = 0;
    let todayDepositCount = 0;
    let todayGameRevenue = 0;
    let todayDrawCount = 0;
    const gameSections = new Set(['wish-pack', 'wish-pack-lock', 'draw', 'lucky-bag', 'betting', 'group-break']);

    if (todayTxSnap) {
      for (const doc of todayTxSnap.docs) {
        const tx = doc.data() || {};
        const type = String(tx.transactionType || '');
        const section = String(tx.section || '');
        const status = String(tx.status || 'completed').toLowerCase();
        const amt = Number(tx.amount || 0);

        if (type === 'Deposit' && (section === 'deposit' || section === 'admin')) {
          if (status === 'completed' && tx.currency !== 'p-point' && amt > 0) {
            todayDepositAmount += amt;
            todayDepositCount += 1;
          }
        } else if (gameSections.has(section) && amt < 0) {
          todayDrawCount += 1;
          if (tx.currency !== 'p-point') {
            todayGameRevenue += Math.abs(amt);
          }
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
        pendingCount: badges.pendingShipping,
        unreadMessages: badges.unreadMessages,
        unresolvedAlerts: badges.unresolvedAlerts,
        wishCardsCount: wishACardsCount,
        today: {
          depositAmount: todayDepositAmount,
          depositCount: todayDepositCount,
          gameRevenue: todayGameRevenue,
          drawCount: todayDrawCount,
          newUsersCount: todayUsersSnap ? (todayUsersSnap.data().count || 0) : 0,
        },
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
