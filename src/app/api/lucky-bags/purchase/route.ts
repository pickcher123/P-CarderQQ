import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { isValidDocId, verifyUserRequest } from '@/lib/server-auth';
import { executeLuckBagDraw } from '@/lib/lucky-bags-server';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await verifyUserRequest(req);
  if (!auth.ok) return auth.response;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json(
      { success: false, error: '資料庫服務尚未就緒，請稍後再試' },
      { status: 503 }
    );
  }

  let body: { luckBagId?: string; spotNumbers?: number[] } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: '無效的請求格式' }, { status: 400 });
  }

  const luckBagId = typeof body.luckBagId === 'string' ? body.luckBagId.trim() : '';
  if (!isValidDocId(luckBagId)) {
    return NextResponse.json({ success: false, error: '無效的福袋編號' }, { status: 400 });
  }

  const rawSpots = Array.isArray(body.spotNumbers) ? body.spotNumbers : [];
  const uniqueSpots = Array.from(
    new Set(rawSpots.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 1))
  );
  if (uniqueSpots.length === 0) {
    return NextResponse.json({ success: false, error: '請至少選擇 1 個號碼格位' }, { status: 400 });
  }

  try {
    // 檢查全域功能開關
    const sysSnap = await db.collection('systemConfig').doc('main').get().catch(() => null);
    if (sysSnap?.exists && sysSnap.data()?.featureFlags?.isLuckyBagEnabled === false) {
      return NextResponse.json(
        { success: false, error: '滿團福袋目前維護中，暫停購買' },
        { status: 403 }
      );
    }

    const uid = auth.user.uid;
    const bagRef = db.collection('luckBags').doc(luckBagId);
    const userRef = db.collection('users').doc(uid);

    const txResult = await db.runTransaction(async (tx) => {
      const [bagSnap, userSnap, existingPurchasesSnap] = await Promise.all([
        tx.get(bagRef),
        tx.get(userRef),
        tx.get(bagRef.collection('luckBagPurchases')),
      ]);

      if (!bagSnap.exists) {
        throw new Error('找不到此滿團福袋');
      }
      const bag = bagSnap.data() || {};
      if (bag.status !== 'published') {
        throw new Error('此福袋目前未開放認購或已結束');
      }

      if (bag.expiresAt) {
        const expMs =
          typeof bag.expiresAt?.toMillis === 'function'
            ? bag.expiresAt.toMillis()
            : Date.parse(String(bag.expiresAt));
        if (Number.isFinite(expMs) && expMs <= Date.now()) {
          throw new Error('此團已超過募集期限，無法再認購');
        }
      }

      const totalParticipants = Math.max(1, Number(bag.totalParticipants || 1));
      for (const spot of uniqueSpots) {
        if (spot < 1 || spot > totalParticipants) {
          throw new Error(`號碼 #${spot} 超出有效範圍（1～${totalParticipants}）`);
        }
      }

      const takenSpots = new Set<number>();
      let userExistingCount = 0;
      existingPurchasesSnap.docs.forEach((d) => {
        const p = d.data() || {};
        if (Number.isFinite(p.spotNumber)) takenSpots.add(Number(p.spotNumber));
        if (p.userId === uid) userExistingCount++;
      });

      for (const spot of uniqueSpots) {
        if (takenSpots.has(spot)) {
          throw new Error(`號碼 #${spot} 剛剛已被其他玩家搶走，請改選其他號碼`);
        }
      }

      // 單人認購上限防包團（預設最多 40%，可於後台設定）
      const maxPerUser = Number(bag.maxSpotsPerUser || 0);
      if (maxPerUser > 0 && userExistingCount + uniqueSpots.length > maxPerUser) {
        throw new Error(
          `單一會員本團最多認購 ${maxPerUser} 格（您已認購 ${userExistingCount} 格）`
        );
      }

      if (!userSnap.exists) {
        throw new Error('找不到會員資料，請重新登入後再試');
      }
      const userData = userSnap.data() || {};
      const currency = bag.currency === 'p-point' ? 'p-point' : 'diamond';
      const pricePerSpot = Math.max(0, Number(bag.price || 0));
      const totalCost = pricePerSpot * uniqueSpots.length;

      if (currency === 'p-point') {
        const bal = Number(userData.bonusPoints || 0);
        if (bal < totalCost) {
          throw new Error(`P+ 紅利不足（需要 ${totalCost.toLocaleString()}，目前 ${bal.toLocaleString()}）`);
        }
        tx.update(userRef, { bonusPoints: FieldValue.increment(-totalCost) });
      } else {
        const bal = Number(userData.points ?? userData.diamondBalance ?? 0);
        if (bal < totalCost) {
          throw new Error(`鑽石餘額不足（需要 ${totalCost.toLocaleString()}，目前 ${bal.toLocaleString()}）`);
        }
        tx.update(userRef, {
          points: FieldValue.increment(-totalCost),
          diamondBalance: FieldValue.increment(-totalCost),
          totalSpent: FieldValue.increment(totalCost),
        });
      }

      const username =
        String(userData.username || userData.displayName || auth.user.email.split('@')[0] || '玩家').trim();

      for (const spot of uniqueSpots) {
        const pRef = bagRef.collection('luckBagPurchases').doc(`spot_${spot}`);
        tx.set(pRef, {
          userId: uid,
          username,
          memberCode: userData.memberCode || null,
          luckBagId,
          spotNumber: spot,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      const txRef = db.collection('transactions').doc();
      const purchaseDetail = `滿團福袋【${bag.name || luckBagId}】認購 ${uniqueSpots.length} 格（#${uniqueSpots.join(', #')}）`;
      tx.set(txRef, {
        userId: uid,
        type: 'lucky_bag_purchase',
        transactionType: 'Purchase',
        section: 'lucky-bag',
        amount: -totalCost,
        currency,
        luckBagId,
        spotNumbers: uniqueSpots,
        details: purchaseDetail,
        description: purchaseDetail,
        transactionDate: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });

      const newCount = takenSpots.size + uniqueSpots.length;
      const isNowFull = newCount >= totalParticipants;
      const closerBonusP = isNowFull ? Math.max(0, Number(bag.closerBonusP || 0)) : 0;

      tx.update(bagRef, { participantCount: newCount });

      if (closerBonusP > 0) {
        tx.update(userRef, { bonusPoints: FieldValue.increment(closerBonusP) });
        const bonusTxRef = db.collection('transactions').doc();
        const bonusDetail = `滿團福袋【${bag.name || luckBagId}】關門推手獎勵`;
        tx.set(bonusTxRef, {
          userId: uid,
          type: 'lucky_bag_closer_bonus',
          transactionType: 'Deposit',
          section: 'lucky-bag',
          amount: closerBonusP,
          currency: 'p-point',
          luckBagId,
          details: bonusDetail,
          description: bonusDetail,
          transactionDate: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      return {
        isNowFull,
        newCount,
        totalParticipants,
        closerBonusP,
        autoDrawOnFull: bag.autoDrawOnFull !== false,
      };
    });

    let drawResult: any = null;
    if (txResult.isNowFull && txResult.autoDrawOnFull) {
      try {
        drawResult = await executeLuckBagDraw(db, luckBagId, 'system-auto-full');
      } catch (drawErr) {
        console.error('[lucky-bags/purchase] auto draw error:', drawErr);
      }
    }

    return NextResponse.json({
      success: true,
      purchasedSpots: uniqueSpots,
      isNowFull: txResult.isNowFull,
      closerBonusP: txResult.closerBonusP,
      drawn: Boolean(drawResult),
      drawResult,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || '認購失敗，請稍後再試' },
      { status: 400 }
    );
  }
}
