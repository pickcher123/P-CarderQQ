import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest, isValidDocId } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';
import { computeDisplayCardValue, computeStandardBuybackDiamonds } from '@/lib/wish-pack-math';
import { extractAllCardFields, fetchActiveDrawPoolCardIds } from '@/lib/wish-pack-sync';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;
    const { uid } = auth.user;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒，請稍後再試。' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    const isSharedB = body.source === 'shared';
    if (!isValidDocId(cardId)) {
      return NextResponse.json(
        { success: false, error: '請指定有效的兌換卡片 ID。' },
        { status: 400 }
      );
    }

    const activeDrawPoolCardIds = await fetchActiveDrawPoolCardIds(db);

    const txResult = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const cardRef = db.collection(isSharedB ? 'wish_shared_pools' : 'wish_catalog').doc(cardId);

      const [userSnap, cardSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(cardRef),
      ]);

      if (!userSnap.exists) {
        throw new Error('找不到會員資料，請重新登入。');
      }
      if (!cardSnap.exists) {
        const err: any = new Error('該卡片已下架或不存在，請改換其他卡片。');
        err.code = 'STOCK_EMPTY';
        throw err;
      }

      const userData = userSnap.data() || {};
      const cardData = cardSnap.data() || {};
      if (isSharedB && cardData.rewardTier !== 'B' && cardData.rewardTier !== 'C') {
        throw new Error('僅支援使用紅利兌換 A 賞、B 賞或 C 賞卡片。');
      }
      const resolvedTier: 'A' | 'B' | 'C' = isSharedB
        ? cardData.rewardTier === 'C'
          ? 'C'
          : 'B'
        : 'A';

      // 即時連動卡片總管 (allCards) 取得最新名稱、價格、圖片與售出狀態
      const sourceCardId = typeof cardData.sourceCardId === 'string' ? cardData.sourceCardId.trim() : '';
      let liveTitle = String(cardData.title || '典藏卡片');
      let liveImageUrl = String(cardData.imageUrl || '');
      let liveBackImageUrl = String(cardData.backImageUrl || '');
      let liveSport = String(cardData.sport || '一般');
      let cardValue = Number(cardData.value || 0);
      let stock = Number(cardData.stock || 0);

      if (activeDrawPoolCardIds.has(cardId) || (sourceCardId && activeDrawPoolCardIds.has(sourceCardId))) {
        const err: any = new Error('此卡片目前已上架於一番賞卡池，無法於許願池兌換。');
        err.code = 'STOCK_EMPTY';
        throw err;
      }

      if (sourceCardId) {
        const srcSnap = await tx.get(db.collection('allCards').doc(sourceCardId));
        const live = extractAllCardFields(srcSnap.exists ? (srcSnap.data() as Record<string, any>) : undefined);
        if (!live.exists || live.isSold) {
          const err: any = new Error('此卡片剛剛已售出或下架！您的能量未扣除，請改換其他心儀卡片。');
          err.code = 'STOCK_EMPTY';
          throw err;
        }
        liveTitle = live.title;
        liveImageUrl = live.imageUrl || liveImageUrl;
        liveBackImageUrl = live.backImageUrl || liveBackImageUrl;
        liveSport = live.sport;
        cardValue = live.value;
      }

      if (!cardData.isActive || stock < 1) {
        const err: any = new Error('此卡片剛剛已被其他玩家搶先兌換完畢！您的紅利未扣除，請改換其他心儀卡片。');
        err.code = 'STOCK_EMPTY';
        throw err;
      }

      // 檢查是否正由其他玩家鎖定保護中
      const resUntilMs =
        cardData.reservedUntil && typeof cardData.reservedUntil.toMillis === 'function'
          ? cardData.reservedUntil.toMillis()
          : cardData.reservedUntil && typeof cardData.reservedUntil.toDate === 'function'
          ? cardData.reservedUntil.toDate().getTime()
          : null;
      if (resUntilMs && resUntilMs > Date.now() && cardData.reservedByUid && cardData.reservedByUid !== uid) {
        const remainMin = Math.max(1, Math.ceil((resUntilMs - Date.now()) / 60000));
        throw new Error(`此卡片正由其他藏家鎖定保護中（剩餘約 ${remainMin} 分鐘），目前無法兌換。`);
      }

      if (!Number.isFinite(cardValue) || cardValue <= 0) {
        throw new Error('卡片估值設定異常，請聯繫客服。');
      }

      const displayCardValue = computeDisplayCardValue(cardValue);
      const rawBonusPoints = Math.floor(Number(userData.bonusPoints ?? 0));
      if (!Number.isFinite(rawBonusPoints) || rawBonusPoints < displayCardValue) {
        throw new Error(
          `P+ 紅利點數不足！兌換此卡需要 ${displayCardValue.toLocaleString()} P+，您目前擁有 ${Number.isFinite(rawBonusPoints) ? rawBonusPoints.toLocaleString() : '0'} P+。`
        );
      }

      const nextBonusPoints = Math.max(0, Math.floor(rawBonusPoints - displayCardValue));
      const serialNumber = `${crypto.randomInt(1000, 10000)}`;
      const userCardRef = db.collection('users').doc(uid).collection('userCards').doc();

      // 1. 扣除 P+ 紅利點數（若正好兌換自己鎖定中的卡，立即釋放使用者鎖定狀態）
      const shouldReleaseUserLock = String(userData.wishReservedCardId || '') === cardId;
      tx.update(userRef, {
        bonusPoints: nextBonusPoints,
        ...(shouldReleaseUserLock ? { wishReservedCardId: null, wishReservedUntil: null } : {}),
      });

      // 2. 扣除卡片庫存（並同步標記 allCards 售出與清除鎖定）
      const nextStockAfterRedeem = Math.max(0, stock - 1);
      tx.update(cardRef, {
        stock: nextStockAfterRedeem,
        ...(nextStockAfterRedeem <= 0 ? { reservedByUid: null, reservedUntil: null } : {}),
        title: liveTitle,
        value: cardValue,
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (sourceCardId) {
        tx.update(db.collection('allCards').doc(sourceCardId), {
          isSold: true,
          isRecycled: false,
          status: 'sold',
          soldVia: 'wish-pack-redeem',
          soldBy: uid,
          soldAt: FieldValue.serverTimestamp(),
        });
      }

      // 3. 卡片寫入收藏庫（保留 sourceCardId 以便日後回收正確查主檔價與寫履歷）
      tx.set(
        userCardRef,
        cleanFirestoreData({
          cardId,
          sourceCardId: sourceCardId || undefined,
          name: liveTitle,
          imageUrl: liveImageUrl,
          backImageUrl: liveBackImageUrl,
          sellPrice: cardValue,
          buybackPoints: computeStandardBuybackDiamonds(cardValue, resolvedTier),
          userId: uid,
          category: liveSport,
          rarity: resolvedTier === 'A' ? 'legendary' : resolvedTier === 'B' ? 'rare' : 'uncommon',
          tierCode: resolvedTier,
          isFoil: resolvedTier !== 'C',
          isPoints: false,
          source: 'wish-pack-redeem',
          poolId: 'wish-pack',
          poolName: 'P+ 紅利直換典藏',
          serialNumber,
          createdAt: FieldValue.serverTimestamp(),
        })
      );

      // 4. 寫入 P+ 紅利異動帳本與交易紀錄
      tx.set(db.collection('wish_energy_logs').doc(), {
        uid,
        type: 'redeem',
        delta: -displayCardValue,
        balanceAfter: nextBonusPoints,
        redeemedCardId: cardId,
        redeemedCardTitle: liveTitle,
        note: `使用 P+ 紅利點數兌換【${liveTitle}】`,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        db.collection('transactions').doc(),
        cleanFirestoreData({
          userId: uid,
          transactionType: 'Reward',
          section: 'wish-pack',
          currency: 'p-point',
          amount: -displayCardValue,
          details: `【許願池 P+ 紅利兌換】消耗 ${displayCardValue.toLocaleString()} P+，成功兌換【${liveTitle}】`,
          cardName: liveTitle,
          poolId: 'wish-pack',
          poolName: '許願自組卡包',
          serverVerified: true,
          transactionDate: FieldValue.serverTimestamp(),
        })
      );

      return {
        userCardId: userCardRef.id,
        cardId,
        title: liveTitle,
        imageUrl: liveImageUrl,
        value: displayCardValue,
        wishEnergy: nextBonusPoints,
        bonusPoints: nextBonusPoints,
        serialNumber,
      };
    });

    return NextResponse.json({
      success: true,
      ...txResult,
    });
  } catch (err: any) {
    console.error('[POST /api/wish-pack/redeem] error:', err);
    const status = err?.code === 'STOCK_EMPTY' ? 409 : 400;
    return NextResponse.json(
      {
        success: false,
        code: err?.code || undefined,
        error: err?.message || '能量兌換失敗，請稍後再試。',
      },
      { status }
    );
  }
}
