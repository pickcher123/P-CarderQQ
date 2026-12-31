import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest, isValidDocId } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

const ALLOWED_SHIPPING_METHODS = new Set(['7-11', '郵寄', '黑貓宅急便', '宅配', '面交自取']);

export async function POST(req: Request) {
  try {
    const authResult = await verifyUserRequest(req);
    if (!authResult.ok) {
      return authResult.response;
    }
    const uid = authResult.user.uid;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: '伺服器資料庫未初始化，請稍後再試' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const claimId = typeof body?.claimId === 'string' ? body.claimId.trim() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    const shippingMethod = typeof body?.shippingMethod === 'string' ? body.shippingMethod.trim() : '7-11';

    if (!isValidDocId(claimId)) {
      return NextResponse.json({ error: '無效的獎品兌換編號' }, { status: 400 });
    }
    if (!name || !phone || !address) {
      return NextResponse.json({ error: '請填寫完整的收件人姓名、電話與配送地址／門市' }, { status: 400 });
    }
    if (name.length > 64 || phone.length > 32 || address.length > 256) {
      return NextResponse.json({ error: '收件資訊欄位長度超出限制，請精簡後再試' }, { status: 400 });
    }
    if (!ALLOWED_SHIPPING_METHODS.has(shippingMethod)) {
      return NextResponse.json({ error: '無效的配送方式' }, { status: 400 });
    }

    const claimRef = db.collection('users').doc(uid).collection('wonPrizes').doc(claimId);

    const result = await db.runTransaction(async (tx) => {
      const claimSnap = await tx.get(claimRef);
      if (!claimSnap.exists) {
        throw new Error('找不到此中獎紀錄，請重新整理後再試。');
      }

      const claimData = claimSnap.data() as any;
      if ((claimData.status && claimData.status !== 'unclaimed') || claimData.shippingOrderId) {
        throw new Error('此獎品已經申請過出貨囉！');
      }

      const prizeName = String(claimData.itemName || '實體獎品');
      const orderRef = db.collection('shippingOrders').doc();

      tx.set(orderRef, {
        userId: uid,
        name,
        phone,
        email: authResult.user.email || '',
        address,
        cardCount: 1,
        cardIds: [],
        redemptionItem: `${prizeName} (命運轉盤中獎)`,
        wonPrizeClaimId: claimId,
        status: 'pending',
        shippingMethod,
        createdAt: FieldValue.serverTimestamp(),
        fee: 0,
      });

      tx.update(claimRef, {
        status: 'claimed',
        shippingOrderId: orderRef.id,
        claimedAt: FieldValue.serverTimestamp(),
      });

      return { orderId: orderRef.id, prizeName };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[API /shipping/claim-prize] Error:', err);
    return NextResponse.json({ error: err?.message || '提交失敗，請稍後重試' }, { status: 400 });
  }
}
