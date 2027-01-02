import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { isValidDocId, verifyAdminRequest } from '@/lib/server-auth';
import { executeLuckBagDraw, refundLuckBag } from '@/lib/lucky-bags-server';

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

  let body: { luckBagId?: string; action?: 'draw' | 'refund' } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: '無效的請求格式' }, { status: 400 });
  }

  const luckBagId = typeof body.luckBagId === 'string' ? body.luckBagId.trim() : '';
  if (!isValidDocId(luckBagId)) {
    return NextResponse.json({ success: false, error: '無效的福袋編號' }, { status: 400 });
  }

  try {
    if (body.action === 'draw') {
      const result = await executeLuckBagDraw(db, luckBagId, auth.user.uid);
      return NextResponse.json({ success: true, action: 'draw', result });
    }
    if (body.action === 'refund') {
      const result = await refundLuckBag(db, luckBagId, auth.user.uid);
      return NextResponse.json({ success: true, action: 'refund', result });
    }
    return NextResponse.json({ success: false, error: '不支援的操作類型' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || '操作失敗' },
      { status: 400 }
    );
  }
}
