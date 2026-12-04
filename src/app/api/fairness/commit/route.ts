import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { getFairCommitment } from '@/lib/fair-server';

export const dynamic = 'force-dynamic';

/**
 * 取得會員「下一局」的事前承諾（serverSeed 的 SHA-256）。
 * 玩家應在開獎前取得此雜湊；開獎後公開的 serverSeed 必須吻合此承諾。
 * 絕不回傳 serverSeed 本身。
 */
export async function GET(req: Request) {
  const auth = await verifyUserRequest(req);
  if (!auth.ok) return auth.response;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ success: false, error: '資料庫尚未就緒，請稍後再試。' }, { status: 503 });
  }

  try {
    const commitment = await getFairCommitment(db, auth.user.uid);
    return NextResponse.json({ success: true, ...commitment });
  } catch (err: any) {
    console.error('[API /fairness/commit] Error:', err);
    return NextResponse.json({ success: false, error: '無法取得公平驗證承諾，請稍後再試。' }, { status: 500 });
  }
}
