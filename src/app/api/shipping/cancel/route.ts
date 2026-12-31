import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUserRequest, isValidDocId } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const uid = auth.user.uid;
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒，請稍後再試。' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    if (!isValidDocId(orderId)) {
      return NextResponse.json({ success: false, error: '無效的出貨單編號。' }, { status: 400 });
    }

    await db.runTransaction(async (tx) => {
      const orderRef = db.collection('shippingOrders').doc(orderId);
      const orderSnap = await tx.get(orderRef);

      if (!orderSnap.exists) {
        throw new Error('找不到該筆出貨單。');
      }

      const order = orderSnap.data() || {};
      if (order.userId !== uid) {
        throw new Error('無權限取消此筆出貨單。');
      }
      if (order.status !== 'pending') {
        throw new Error('此出貨單已進入處理流程或已取消，無法再次取消。');
      }

      const rawRefundBonus = Number(order.refundBonusPoints ?? 0);
      const refundBonusPoints = Number.isFinite(rawRefundBonus) && rawRefundBonus > 0 ? Math.round(rawRefundBonus) : 0;
      const wonPrizeClaimId = typeof order.wonPrizeClaimId === 'string' && isValidDocId(order.wonPrizeClaimId.trim()) ? order.wonPrizeClaimId.trim() : '';
      if (order.redemptionItem && refundBonusPoints <= 0 && !wonPrizeClaimId) {
        throw new Error('此紅利獎品兌換訂單無法自助取消，請聯繫官方客服協助處理。');
      }

      const wonPrizeRef = wonPrizeClaimId
        ? db.collection('users').doc(uid).collection('wonPrizes').doc(wonPrizeClaimId)
        : null;
      const wonPrizeSnap = wonPrizeRef ? await tx.get(wonPrizeRef) : null;

      tx.update(orderRef, {
        status: 'cancelled',
        cancelledAt: FieldValue.serverTimestamp(),
      });

      if (wonPrizeRef && wonPrizeSnap?.exists && wonPrizeSnap.data()?.shippingOrderId === orderId) {
        tx.update(wonPrizeRef, {
          status: 'unclaimed',
          shippingOrderId: FieldValue.delete(),
          claimedAt: FieldValue.delete(),
        });
      }

      if (refundBonusPoints > 0) {
        tx.update(db.collection('users').doc(uid), {
          bonusPoints: FieldValue.increment(refundBonusPoints),
        });
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'Refund',
          section: 'shipping',
          currency: 'p-point',
          amount: refundBonusPoints,
          details: `取消獎品兌換單 ${orderId} 退還紅利 P+ (${order.redemptionItem || ''})`,
          transactionDate: FieldValue.serverTimestamp(),
        });
      }

      const rawFee = Number(order.fee ?? 0);
      const fee = Number.isFinite(rawFee) && rawFee > 0 ? Math.round(rawFee) : 0;
      if (fee > 0) {
        tx.update(db.collection('users').doc(uid), {
          points: FieldValue.increment(fee),
        });
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'Refund',
          section: 'shipping',
          currency: 'diamond',
          amount: fee,
          details: `取消運單 ${orderId} 退款`,
          transactionDate: FieldValue.serverTimestamp(),
        });
      }

      const cardList = Array.isArray(order.cardIds) ? order.cardIds : [];
      for (const cardInfo of cardList) {
        if (!cardInfo) continue;
        const restoredPayload: Record<string, any> = {
          cardId: cardInfo.cardId || null,
          userId: uid,
          isFoil: Boolean(cardInfo.isFoil),
          rarity: cardInfo.rarity || 'common',
          category: cardInfo.category || 'all',
          restoredFromOrderId: orderId,
          createdAt: cardInfo.createdAt || FieldValue.serverTimestamp(),
          acquiredAt: cardInfo.acquiredAt || cardInfo.createdAt || FieldValue.serverTimestamp(),
        };
        if (cardInfo.sourceCardId) restoredPayload.sourceCardId = cardInfo.sourceCardId;
        if (cardInfo.inventoryCode) restoredPayload.inventoryCode = cardInfo.inventoryCode;
        if (cardInfo.name) restoredPayload.name = cardInfo.name;
        if (cardInfo.imageUrl) restoredPayload.imageUrl = cardInfo.imageUrl;
        if (cardInfo.backImageUrl) restoredPayload.backImageUrl = cardInfo.backImageUrl;
        if (typeof cardInfo.sellPrice === 'number') restoredPayload.sellPrice = cardInfo.sellPrice;
        if (typeof cardInfo.buybackPoints === 'number') restoredPayload.buybackPoints = cardInfo.buybackPoints;
        if (cardInfo.source) restoredPayload.source = cardInfo.source;
        if (cardInfo.tierCode) restoredPayload.tierCode = cardInfo.tierCode;
        if (cardInfo.isHybridBlindSpMode) restoredPayload.isHybridBlindSpMode = true;
        if (cardInfo.isPoints) {
          restoredPayload.isPoints = true;
          restoredPayload.points = Number.isFinite(Number(cardInfo.points)) ? Number(cardInfo.points) : 50;
        }
        if (cardInfo.serialNumber) restoredPayload.serialNumber = cardInfo.serialNumber;
        if (cardInfo.teamName) restoredPayload.teamName = cardInfo.teamName;
        if (cardInfo.breakTitle) restoredPayload.breakTitle = cardInfo.breakTitle;
        if (cardInfo.poolId) restoredPayload.poolId = cardInfo.poolId;
        if (cardInfo.poolName) restoredPayload.poolName = cardInfo.poolName;

        tx.set(db.collection('users').doc(uid).collection('userCards').doc(), restoredPayload);
      }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[API /api/shipping/cancel] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '取消訂單失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
