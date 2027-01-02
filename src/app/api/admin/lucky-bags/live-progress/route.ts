import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { isValidDocId, verifyAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * 即時保存直播大轉盤每轉確定下來的名單（防止重整或意外關閉遺失進度）
 */
export async function POST(req: Request) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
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

  const rawAssignments = Array.isArray(body.assignments) ? body.assignments : [];
  const sanitized = rawAssignments
    .map((a) => ({
      prizeKey: String(a?.prizeKey || '').trim(),
      spotNumber: Math.floor(Number(a?.spotNumber)),
    }))
    .filter((a) => Boolean(a.prizeKey) && Number.isFinite(a.spotNumber) && a.spotNumber >= 1);

  try {
    const bagRef = db.collection('luckBags').doc(luckBagId);
    const snap = await bagRef.get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: '找不到此滿團福袋' }, { status: 404 });
    }
    const bag = snap.data() || {};
    if (bag.status === '已開獎' || bag.status === '已流團退款') {
      return NextResponse.json({ success: false, error: '此福袋已結案，無法修改進度' }, { status: 400 });
    }

    await bagRef.update({
      liveDrawDraft: sanitized,
      revealLottery: sanitized.length > 0,
      liveDrawUpdatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, savedCount: sanitized.length });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || '儲存轉盤進度失敗' },
      { status: 400 }
    );
  }
}
