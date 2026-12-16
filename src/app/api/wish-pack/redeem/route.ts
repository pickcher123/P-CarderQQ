import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';
import { extractAllCardFields } from '@/lib/wish-pack-sync';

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
    if (!cardId) {
      return NextResponse.json(
        { success: false, error: '請指定要兌換的卡片。' },
        { status: 400 }
      );
    }

    const txResult = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const cardRef = db.collection('wish_catalog').doc(cardId);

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

      // 即時連動卡片總管 (allCards) 取得最新名稱、價格、圖片與售出狀態
      const sourceCardId = typeof cardData.sourceCardId === 'string' ? cardData.sourceCardId.trim() : '';
      let liveTitle = String(cardData.title || '典藏卡片');
      let liveImageUrl = String(cardData.imageUrl || '');
      let liveBackImageUrl = String(cardData.backImageUrl || '');
      let liveSport = String(cardData.sport || '一般');
      let cardValue = Number(cardData.value || 0);
      let stock = Number(cardData.stock || 0);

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
        const err: any = new Error('此卡片剛剛已被其他玩家搶先兌換完畢！您的能量未扣除，請改換其他心儀卡片。');
        err.code = 'STOCK_EMPTY';
        throw err;
      }

      if (!Number.isFinite(cardValue) || cardValue <= 0) {
        throw new Error('卡片估值設定異常，請聯繫客服。');
      }

      const now = new Date();
      const rawEnergy = Number(userData.wishEnergy || 0);
      const expDate: Date | null =
        userData.wishEnergyExpiresAt && typeof userData.wishEnergyExpiresAt.toDate === 'function'
          ? userData.wishEnergyExpiresAt.toDate()
          : null;

      if (rawEnergy > 0 && expDate && expDate.getTime() < now.getTime()) {
        // 已過期，順便歸零
        tx.update(userRef, { wishEnergy: 0, wishEnergyExpiresAt: null });
        tx.set(db.collection('wish_energy_logs').doc(), {
          uid,
          type: 'expire',
          delta: -rawEnergy,
          balanceAfter: 0,
          note: '兌換時偵測能量已超過 90 天效期，系統自動歸零',
          createdAt: FieldValue.serverTimestamp(),
        });
        throw new Error('您的許願能量已超過 90 天有效期限並歸零。');
      }

      if (rawEnergy < cardValue) {
        throw new Error(
          `許願能量不足！兌換此卡需要 ${cardValue.toLocaleString()} 能量，您目前擁有 ${rawEnergy.toLocaleString()} 能量。`
        );
      }

      const nextEnergy = Math.round((rawEnergy - cardValue) * 100) / 100;
      const serialNumber = `${crypto.randomInt(1000, 10000)}`;
      const userCardRef = db.collection('users').doc(uid).collection('userCards').doc();

      // 1. 扣除能量
      tx.update(userRef, {
        wishEnergy: nextEnergy,
      });

      // 2. 扣除卡片庫存（並同步標記 allCards 售出）
      tx.update(cardRef, {
        stock: Math.max(0, stock - 1),
        title: liveTitle,
        value: cardValue,
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (sourceCardId && stock - 1 <= 0) {
        tx.update(db.collection('allCards').doc(sourceCardId), {
          isSold: true,
          status: 'sold',
          soldVia: 'wish-pack-redeem',
          soldBy: uid,
          soldAt: FieldValue.serverTimestamp(),
        });
      }

      // 3. 卡片寫入收藏庫
      tx.set(
        userCardRef,
        cleanFirestoreData({
          cardId: sourceCardId || cardId,
          name: liveTitle,
          imageUrl: liveImageUrl,
          backImageUrl: liveBackImageUrl,
          sellPrice: cardValue,
          buybackPoints: Number(cardData.buybackDiamonds || Math.round(cardValue * 0.7)),
          userId: uid,
          category: liveSport,
          rarity: 'legendary',
          tierCode: 'A',
          isFoil: true,
          isPoints: false,
          source: 'wish-pack-redeem',
          poolId: 'wish-pack',
          poolName: '許願能量保底兌換',
          serialNumber,
          createdAt: FieldValue.serverTimestamp(),
        })
      );

      // 4. 寫入能量異動帳本與交易紀錄
      tx.set(db.collection('wish_energy_logs').doc(), {
        uid,
        type: 'redeem',
        delta: -cardValue,
        balanceAfter: nextEnergy,
        redeemedCardId: cardId,
        redeemedCardTitle: String(cardData.title || ''),
        note: `使用許願能量兌換【${cardData.title || cardId}】`,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        db.collection('transactions').doc(),
        cleanFirestoreData({
          userId: uid,
          transactionType: 'Reward',
          section: 'wish-pack',
          currency: 'wish_energy',
          amount: -cardValue,
          details: `【許願能量保底兌換】消耗 ${cardValue.toLocaleString()} 能量，成功兌換【${cardData.title || cardId}】`,
          cardName: String(cardData.title || ''),
          poolId: 'wish-pack',
          poolName: '許願自組卡包',
          serverVerified: true,
          transactionDate: FieldValue.serverTimestamp(),
        })
      );

      return {
        userCardId: userCardRef.id,
        cardId,
        title: String(cardData.title || ''),
        imageUrl: String(cardData.imageUrl || ''),
        value: cardValue,
        wishEnergy: nextEnergy,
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
