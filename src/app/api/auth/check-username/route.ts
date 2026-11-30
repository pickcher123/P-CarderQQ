import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const username = (searchParams.get('username') || '').trim();
    const excludeUid = (searchParams.get('excludeUid') || '').trim();

    if (!username) {
      return NextResponse.json({ available: true });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ available: true });
    }

    const snap = await db
      .collection('users')
      .where('username', '==', username)
      .limit(5)
      .get();

    const conflict = snap.docs.some((doc) => doc.id !== excludeUid);

    return NextResponse.json({ available: !conflict });
  } catch (error) {
    console.error('[check-username] Error:', error);
    return NextResponse.json({ available: true });
  }
}
