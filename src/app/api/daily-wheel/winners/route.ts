import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export interface DailyWheelWinnerItem {
  id: string;
  maskedName: string;
  prizeLabel: string;
  rewardType: 'diamonds' | 'p-point';
  amount: number;
  date: string;
  createdAt: string | null;
}

export async function GET() {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: true, winners: [] });
    }

    const snap = await db
      .collection('dailyWheelWinners')
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get()
      .catch(() => db.collection('dailyWheelWinners').limit(20).get());

    const winners: DailyWheelWinnerItem[] = snap.docs.map((doc) => {
      const d = doc.data() || {};
      const createdAt =
        d.createdAt && typeof d.createdAt.toDate === 'function'
          ? d.createdAt.toDate().toISOString()
          : null;
      return {
        id: doc.id,
        maskedName: String(d.maskedName || '會員***'),
        prizeLabel: String(d.prizeLabel || '幸運獎勵'),
        rewardType: d.rewardType === 'diamonds' ? 'diamonds' : 'p-point',
        amount: Number(d.amount || 0),
        date: String(d.date || ''),
        createdAt,
      };
    });

    return NextResponse.json({ success: true, winners });
  } catch (err: any) {
    console.error('[GET /api/daily-wheel/winners] error:', err);
    return NextResponse.json({ success: true, winners: [] });
  }
}
