import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { pushLineMessage } from '@/lib/line';
import { verifyCronOrAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const denied = await verifyCronOrAdminRequest(req);
    if (denied) return denied;

    const ownerId = process.env.LINE_OWNER_ID;
    if (!ownerId) {
      return NextResponse.json({ error: 'Owner ID not set' }, { status: 500 });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    const poolsSnapshot = await db.collection('cardPools').get();
    let message = '每日卡池狀態更新：\n';
    
    poolsSnapshot.forEach((doc: any) => {
      const data = doc.data();
      message += `- ${data.name || '未知卡池'}: 剩餘 ${data.remainingPacks || 0} 包\n`;
    });

    await pushLineMessage(ownerId, message);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API /api/bot/notify] Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
