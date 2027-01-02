import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { isValidDocId, verifyAdminRequest } from '@/lib/server-auth';
import { finalizeLiveLuckBagDraw } from '@/lib/lucky-bags-server';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json(
      { success: false, error: '資料庫服務尚未就緒' },
      { status: 503 }
    );
  }

  let body: {
    luckBagId?: string;
    assignments?: Array<{ prizeKey: string; spotNumber: number }>;
  } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: '無效的請求格式' }, { status: 400 });
  }

  const luckBagId = typeof body.luckBagId === 'string' ? body.luckBagId.trim() : '';
  if (!isValidDocId(luckBagId)) {
    return NextResponse.json({ success: false, error: '無效的福袋編號' }, { status: 400 });
  }

  const assignments = Array.isArray(body.assignments) ? body.assignments : [];
  if (assignments.length === 0) {
    return NextResponse.json({ success: false, error: '缺少大轉盤開獎配對名單' }, { status: 400 });
  }

  try {
    const result = await finalizeLiveLuckBagDraw(db, luckBagId, assignments, auth.user.uid);
    return NextResponse.json({ success: true, result });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || '發放獎項失敗' },
      { status: 400 }
    );
  }
}
