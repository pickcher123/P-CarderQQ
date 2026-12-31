import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest, isValidDocId } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

const SHIPPING_FEE = 60;
const ALLOWED_SHIPPING_METHODS = new Set(['7-11', '郵寄', '黑貓宅急便', '宅配', '面交自取']);

function sanitizeOrderImageUrl(rawUrl: unknown, masterCardId: string, side: 'front' | 'back'): string {
  const s = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!s) return '';
  if (!s.startsWith('data:')) return s;
  const cleanId = String(masterCardId || '').trim();
  if (!cleanId || cleanId.startsWith('random-player-') || cleanId.startsWith('random_') || cleanId.startsWith('wish-')) {
    return '';
  }
  return `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(cleanId)}&side=${side}`;
}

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
    const rawCardIds: unknown = body?.userCardIds;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    const shippingMethod = typeof body?.shippingMethod === 'string' ? body.shippingMethod.trim() : '';
    const storeId = typeof body?.storeId === 'string' && body.storeId.trim() ? body.storeId.trim() : null;
    const storeName = typeof body?.storeName === 'string' && body.storeName.trim() ? body.storeName.trim() : null;

    if (!Array.isArray(rawCardIds) || rawCardIds.length === 0) {
      return NextResponse.json({ error: '請至少選擇 1 張欲出貨卡片' }, { status: 400 });
    }

    const uniqueUserCardIds = Array.from(
      new Set(
        rawCardIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => isValidDocId(id))
      )
    );
    if (uniqueUserCardIds.length === 0 || uniqueUserCardIds.length > 400 || uniqueUserCardIds.length !== new Set(rawCardIds.map((x) => (typeof x === 'string' ? x.trim() : ''))).size) {
      return NextResponse.json({ error: '單筆運單卡片編號無效或數量須介於 1 至 400 張之間' }, { status: 400 });
    }

    if (!name || !phone || !address) {
      return NextResponse.json({ error: '收件人姓名、電話與收件地址皆為必填' }, { status: 400 });
    }
    if (name.length > 64 || phone.length > 32 || address.length > 256 || (storeId && storeId.length > 32) || (storeName && storeName.length > 64)) {
      return NextResponse.json({ error: '收件資訊欄位長度超出限制，請精簡後再試' }, { status: 400 });
    }

    if (!ALLOWED_SHIPPING_METHODS.has(shippingMethod)) {
      return NextResponse.json({ error: '無效的配送方式' }, { status: 400 });
    }
    if (shippingMethod === '7-11' && (!storeId || !storeName)) {
      return NextResponse.json({ error: '選擇 7-11 取貨請務必提供門市代號與門市名稱' }, { status: 400 });
    }

    const userRef = db.collection('users').doc(uid);
    const sysRef = db.collection('systemConfig').doc('main');

    const result = await db.runTransaction(async (tx) => {
      const [userSnap, sysSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(sysRef),
      ]);

      if (!userSnap.exists) {
        throw new Error('找不到會員資料');
      }

      const userData = userSnap.data() as any;
      const sysData = sysSnap.exists ? (sysSnap.data() as any) : null;

      // 伺服器端權威讀取使用者實際持有的卡片（絕不信任前端傳入的 sellPrice / isPoints / points）
      const cardRefs = uniqueUserCardIds.map((docId) => userRef.collection('userCards').doc(docId));
      const cardSnaps = await tx.getAll(...cardRefs);

      // 若部分卡片尚未寫入 inventoryCode，出貨建單時自動批次從 allCards 補齊庫存編號，方便後台直接揀貨
      const missingMasterIds = Array.from(
        new Set(
          cardSnaps
            .map((s) => (s.exists ? (s.data() as any) : null))
            .filter((c) => c && !String(c.inventoryCode || '').trim())
            .map((c) =>
              typeof c.sourceCardId === 'string' && c.sourceCardId.trim()
                ? c.sourceCardId.trim()
                : String(c.cardId || '').trim()
            )
            .filter((id) => Boolean(id) && !id.startsWith('random-') && !id.startsWith('random_'))
        )
      );
      const masterCodeMap = new Map<string, string>();
      if (missingMasterIds.length > 0) {
        const masterRefs = missingMasterIds.map((id) => db.collection('allCards').doc(id));
        const masterSnaps = await tx.getAll(...masterRefs);
        masterSnaps.forEach((ms) => {
          if (ms.exists) {
            const code = String((ms.data() as any)?.inventoryCode || '').trim();
            if (code) masterCodeMap.set(ms.id, code);
          }
        });
      }

      const verifiedCards: any[] = [];
      for (const snap of cardSnaps) {
        if (!snap.exists) {
          throw new Error('部分選擇的卡片已不存在或已被出貨／轉點，請重新整理後再試。');
        }
        const c = snap.data() as any;
        if (c.isRecycled || c.redeemedAsPoints || c.status === 'recycled') {
          throw new Error('部分選擇的卡片已完成轉點，無法重複出貨，請重新整理後再試。');
        }
        const resolvedImageMasterId =
          typeof c.sourceCardId === 'string' && c.sourceCardId.trim()
            ? c.sourceCardId.trim()
            : String(c.cardId || '').trim();
        const resolvedInventoryCode =
          String(c.inventoryCode || '').trim() || masterCodeMap.get(resolvedImageMasterId) || '';
        verifiedCards.push({
          cardId: c.cardId || snap.id,
          ...(c.sourceCardId ? { sourceCardId: c.sourceCardId } : {}),
          ...(resolvedInventoryCode ? { inventoryCode: resolvedInventoryCode } : {}),
          name: c.name || '典藏球員卡',
          imageUrl: sanitizeOrderImageUrl(c.imageUrl, resolvedImageMasterId, 'front'),
          backImageUrl: sanitizeOrderImageUrl(c.backImageUrl, resolvedImageMasterId, 'back'),
          sellPrice: Number(c.sellPrice || 0),
          ...(typeof c.buybackPoints === 'number' ? { buybackPoints: c.buybackPoints } : {}),
          rarity: c.rarity || 'common',
          category: c.category || 'all',
          isFoil: Boolean(c.isFoil),
          ...(c.source ? { source: c.source } : {}),
          ...(c.tierCode ? { tierCode: c.tierCode } : {}),
          ...(c.isHybridBlindSpMode ? { isHybridBlindSpMode: true } : {}),
          ...(c.isPoints ? { isPoints: true, points: Number.isFinite(Number(c.points)) ? Number(c.points) : 50 } : {}),
          ...(c.serialNumber ? { serialNumber: c.serialNumber } : {}),
          ...(c.teamName ? { teamName: c.teamName } : {}),
          ...(c.breakTitle ? { breakTitle: c.breakTitle } : {}),
          ...(c.poolId ? { poolId: c.poolId } : {}),
          ...(c.poolName ? { poolName: c.poolName } : {}),
          ...(c.createdAt ? { createdAt: c.createdAt } : {}),
          ...(c.acquiredAt ? { acquiredAt: c.acquiredAt } : {}),
        });
      }

      // 伺服器端權威計算免運與手續費
      const levelBenefits = Array.isArray(sysData?.levelBenefits) ? sysData.levelBenefits : [];
      const userBenefit = levelBenefits.find((b: any) => b?.level === userData?.userLevel);
      const hasFreeShipping = Boolean(userBenefit?.freeShipping);
      const fee = (shippingMethod === '面交自取' || hasFreeShipping) ? 0 : SHIPPING_FEE;

      const currentPoints = Number(userData?.points ?? 0);
      if (fee > 0 && (!Number.isFinite(currentPoints) || currentPoints < fee)) {
        throw new Error(`點數不足，出貨手續費需要 ${fee} 鑽石。`);
      }

      const orderRef = db.collection('shippingOrders').doc();
      tx.set(orderRef, {
        userId: uid,
        name,
        phone,
        email: authResult.user.email || userData?.email || '',
        cardIds: verifiedCards,
        cardCount: verifiedCards.length,
        address,
        ...(shippingMethod === '7-11' ? { storeId, storeName } : {}),
        shippingMethod,
        status: 'pending',
        createdAt: FieldValue.serverTimestamp(),
        fee,
      });

      if (fee > 0) {
        tx.update(userRef, { points: FieldValue.increment(-fee) });
        const txRef = db.collection('transactions').doc();
        tx.set(txRef, {
          userId: uid,
          transactionType: 'Purchase',
          section: 'shipping',
          amount: -fee,
          details: `運單手續費 (${verifiedCards.length}張)`,
          transactionDate: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      for (const ref of cardRefs) {
        tx.delete(ref);
      }

      return { orderId: orderRef.id, fee, cardCount: verifiedCards.length };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[API /shipping/create] Error:', err);
    return NextResponse.json({ error: err?.message || '出貨申請失敗，請稍後再試' }, { status: 400 });
  }
}
