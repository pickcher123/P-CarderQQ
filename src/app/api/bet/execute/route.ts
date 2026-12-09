import { NextResponse } from 'next/server';
import { calculateMemberCashbackPPoints } from '@/lib/member-cashback';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUserRequest } from '@/lib/server-auth';
import { prepareFairRound, commitFairRound } from '@/lib/fair-server';
import type { LevelBenefit } from '@/types/system';

export const dynamic = 'force-dynamic';

const DEFAULT_LEVELS = [
  { level: '新手收藏家', threshold: 0 },
  { level: '進階收藏家', threshold: 15000 },
  { level: '資深收藏家', threshold: 50000 },
  { level: '卡牌大師', threshold: 100000 },
  { level: '殿堂級玩家', threshold: 500000 },
  { level: '傳奇收藏家', threshold: 1000000 },
  { level: 'P+卡神', threshold: 2000000 },
];

function calculateLevel(totalSpent: number, benefits?: LevelBenefit[]): string {
  const levels = benefits && benefits.length > 0 ? benefits : DEFAULT_LEVELS;
  const validLevelNames = DEFAULT_LEVELS.map((l) => l.level);
  const sorted = [...levels]
    .filter((l) => validLevelNames.includes(l.level))
    .sort((a, b) => b.threshold - a.threshold);
  const matched = sorted.find((l) => totalSpent >= l.threshold);
  return matched ? matched.level : DEFAULT_LEVELS[0].level;
}

type BetMode = 'spin' | 'direct_buy' | 'prize_spin' | 'prize_direct_buy';

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const uid = auth.user.uid;
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒，請稍後再試。' }, { status: 503 });
    }

    const body = await req.json();
    const rawMode = String(body.mode || 'spin');
    const mode: BetMode =
      rawMode === 'direct_buy' || rawMode === 'prize_spin' || rawMode === 'prize_direct_buy'
        ? rawMode
        : 'spin';

    const paymentCurrency: 'diamond' | 'p-point' =
      body.paymentCurrency === 'p-point' || body.paymentCurrency === 'pplus' ? 'p-point' : 'diamond';

    // === 實體獎品拼卡 / 獎品直購模式 ===
    if (mode === 'prize_spin' || mode === 'prize_direct_buy') {
      const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
      if (!itemId) {
        return NextResponse.json({ success: false, error: '缺少獎品 ID。' }, { status: 400 });
      }

      let selectedNumbers: number[] = [];
      if (mode === 'prize_spin') {
        const rawNums = Array.isArray(body.selectedNumbers) ? body.selectedNumbers : [];
        selectedNumbers = Array.from(
          new Set<number>(
            rawNums.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 10)
          )
        ).sort((a, b) => a - b);

        if (selectedNumbers.length === 0 || selectedNumbers.length > 9) {
          return NextResponse.json(
            { success: false, error: '請選擇 1 至 9 個幸運號碼（1~10）。' },
            { status: 400 }
          );
        }
      }

      const shipName = typeof body.shipping?.name === 'string' ? body.shipping.name.trim() : '';
      const shipPhone = typeof body.shipping?.phone === 'string' ? body.shipping.phone.trim() : '';
      const shipAddress = typeof body.shipping?.address === 'string' ? body.shipping.address.trim() : '';

      if (mode === 'prize_direct_buy' && (!shipName || !shipPhone || !shipAddress)) {
        return NextResponse.json(
          { success: false, error: '請填寫完整收件人姓名、電話與收件門市/地址。' },
          { status: 400 }
        );
      }

      const prizeTx = await db.runTransaction(async (tx) => {
        const itemRef = db.collection('redemptionItems').doc(itemId);
        const userRef = db.collection('users').doc(uid);
        const sysConfigRef = db.collection('systemConfig').doc('main');

        const [itemSnap, userSnap, sysSnap] = await Promise.all([
          tx.get(itemRef),
          tx.get(userRef),
          tx.get(sysConfigRef),
        ]);

        if (!itemSnap.exists) {
          throw new Error('找不到此獎品或已下架。');
        }
        if (!userSnap.exists) {
          throw new Error('找不到會員資料。');
        }

        const itemData = itemSnap.data() || {};
        const userData = userSnap.data() || {};
        const sysData = sysSnap.exists ? (sysSnap.data() || {}) : {};

        if (sysData?.featureFlags?.isBettingEnabled === false) {
          throw new Error('拼卡專區維護升級中，請稍後再試。');
        }
        if (itemData.isActive === false) {
          throw new Error('此獎品目前已下架。');
        }

        const itemPoints = Number(itemData.points || 0);
        if (itemPoints <= 0) {
          throw new Error('此獎品尚未設定兌換點數。');
        }

        const itemName = String(itemData.name || '實體獎品');
        const itemImageUrl = String(itemData.imageUrl || '');
        const winnerName = String(userData.username || userData.displayName || '神秘藏家');

        if (mode === 'prize_direct_buy') {
          const pplusBalance = Number(userData.bonusPoints || 0);
          if (pplusBalance < itemPoints) {
            throw new Error('紅利 P+ 點數不足。');
          }

          tx.update(userRef, {
            bonusPoints: FieldValue.increment(-itemPoints),
          });

          tx.set(db.collection('transactions').doc(), {
            userId: uid,
            targetId: itemId,
            transactionType: 'Purchase',
            section: 'betting',
            currency: 'p-point',
            amount: -itemPoints,
            details: `紅利兌換: ${itemName}`,
            transactionDate: FieldValue.serverTimestamp(),
          });

          const orderRef = db.collection('shippingOrders').doc();
          tx.set(orderRef, {
            userId: uid,
            name: shipName,
            phone: shipPhone,
            address: shipAddress,
            cardCount: 1,
            cardIds: [],
            orderType: 'prize_direct_buy',
            itemId,
            redemptionItem: itemName,
            refundBonusPoints: itemPoints,
            status: 'pending',
            shippingMethod: '7-11',
            createdAt: FieldValue.serverTimestamp(),
            fee: 0,
          });

          return {
            mode: 'prize_direct_buy' as const,
            itemName,
            orderId: orderRef.id,
            won: true,
            winnerName,
            itemImageUrl,
          };
        }

        // === prize_spin ===
        const pplusUnitPrice = Math.max(1, Math.round(itemPoints * 0.1));
        const diamondUnitPrice = Math.max(1, Math.ceil(pplusUnitPrice / 10));
        const unitPrice = paymentCurrency === 'p-point' ? pplusUnitPrice : diamondUnitPrice;
        const totalPrice = selectedNumbers.length * unitPrice;

        const walletField = paymentCurrency === 'p-point' ? 'bonusPoints' : 'points';
        const walletBalance = Number(userData[walletField] || 0);
        if (walletBalance < totalPrice) {
          throw new Error('錢包餘額不足，請調整格數或補充點數。');
        }

        // 事前承諾種子（commit）：必須在任何寫入前讀取；格數由 HMAC 亂數串流直接推導，玩家可獨立重算
        const betRound = await prepareFairRound(tx, db, uid, {
          clientSeed: body.clientSeed,
          expectedServerHash: body.expectedServerHash,
        });
        const luckyNumber = betRound.rng.int(10000); // 0 ~ 9999
        const winningSpot = Math.min(10, Math.floor(luckyNumber / 1000) + 1); // 1 ~ 10
        const didWin = selectedNumbers.includes(winningSpot);

        const userUpdates: Record<string, any> = {
          [walletField]: FieldValue.increment(-totalPrice),
        };
        let prizeCashbackPoints = 0;
        let prizeCashbackRate = 0;
        if (paymentCurrency === 'diamond') {
          const nextSpent = Number(userData.totalSpent || 0) + totalPrice;
          const nextLevel = calculateLevel(nextSpent, sysData.levelBenefits);
          userUpdates.totalSpent = FieldValue.increment(totalPrice);
          userUpdates.userLevel = nextLevel;
          const cb = calculateMemberCashbackPPoints(totalPrice, nextLevel, sysData);
          prizeCashbackPoints = cb.cashbackPoints;
          prizeCashbackRate = cb.cashbackRate;
          if (prizeCashbackPoints > 0) {
            userUpdates.bonusPoints = FieldValue.increment(prizeCashbackPoints);
          }
        }
        tx.update(userRef, userUpdates);

        if (prizeCashbackPoints > 0) {
          tx.set(db.collection('transactions').doc(), {
            userId: uid,
            targetId: itemId,
            transactionType: 'Reward',
            section: 'betting',
            currency: 'p-point',
            amount: prizeCashbackPoints,
            details: `【會員消費回饋 ${prizeCashbackRate}%】獎品轉盤消費 ${totalPrice.toLocaleString()} 鑽，回饋 +${prizeCashbackPoints.toLocaleString()} P+`,
            transactionDate: FieldValue.serverTimestamp(),
          });
        }

        const fullFairness = commitFairRound(tx, betRound, {
          outcomeType: 'bet',
          poolSize: 10,
          luckyNumber,
          luckyPercent: luckyNumber / 100,
          winningSpot,
          isWin: didWin,
        });

        const consolationPoints = (() => {
          const configured = Number((itemData as any)?.consolationCardPoints);
          return configured === 40 ? 40 : 10;
        })();

        const winText = didWin ? '獲得主獎' : `獲得保底隨機球員普/特卡(${consolationPoints}鑽)`;
        const currencyLabel = paymentCurrency === 'p-point' ? 'P+' : '鑽石';
        const detailString = `【獎品拼卡】${itemName} (${currencyLabel}) 選擇席位:[${selectedNumbers.join(',')}] 開出:[${winningSpot}] 結果:${winText}`;

        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          targetId: itemId,
          transactionType: 'Purchase',
          section: 'betting',
          currency: paymentCurrency,
          amount: -totalPrice,
          details: detailString,
          provablyFair: fullFairness,
          transactionDate: FieldValue.serverTimestamp(),
        });

        let claimId: string | undefined;
        let consolationCard: { name: string; points: number; serialNumber: string } | undefined;
        if (didWin) {
          const claimRef = db.collection('users').doc(uid).collection('wonPrizes').doc();
          claimId = claimRef.id;
          tx.set(claimRef, {
            userId: uid,
            itemId,
            itemName,
            itemImageUrl,
            pointsValue: itemPoints,
            winningSpot,
            selectedNumbers,
            status: 'unclaimed',
            wonAt: FieldValue.serverTimestamp(),
          });
        } else {
          // 無空門保底：未中主獎必得「隨機球員 普/特 卡」進入收藏庫（可實體出貨或站內回收）
          const consolationSerial = `BET-RND-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
          tx.set(db.collection('users').doc(uid).collection('userCards').doc(), {
            userId: uid,
            cardId: 'random-player-betting',
            name: '隨機球員 普/特 卡',
            category: '拼卡保底',
            rarity: 'common',
            isFoil: false,
            isPoints: true,
            points: consolationPoints,
            sellPrice: consolationPoints,
            source: 'betting',
            serialNumber: consolationSerial,
            createdAt: FieldValue.serverTimestamp(),
            acquiredAt: FieldValue.serverTimestamp(),
          });
          consolationCard = {
            name: '隨機球員 普/特 卡',
            points: consolationPoints,
            serialNumber: consolationSerial,
          };
        }

        return {
          mode: 'prize_spin' as const,
          won: didWin,
          spot: winningSpot,
          claimId,
          consolationCard,
          cashbackPoints: prizeCashbackPoints,
          cashbackRate: prizeCashbackRate,
          fairness: fullFairness,
          itemName,
          itemImageUrl,
          winnerName,
        };
      });

      if (prizeTx.mode === 'prize_spin' && prizeTx.won) {
        db.collection('announcements')
          .add({
            username: prizeTx.winnerName,
            action: '在獎品拼卡贏得了',
            prize: prizeTx.itemName,
            prizeImageUrl: prizeTx.itemImageUrl,
            rarity: 'legendary',
            section: 'betting',
            timestamp: FieldValue.serverTimestamp(),
          })
          .catch(() => {});
      }

      return NextResponse.json({ success: true, ...prizeTx });
    }

    // === 球員卡拼卡 / 球員卡直購模式 ===
    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    let categoryName = '';
    if (typeof body.categoryName === 'string') {
      try {
        categoryName = decodeURIComponent(body.categoryName.trim());
      } catch {
        categoryName = body.categoryName.trim();
      }
    }

    if (!cardId) {
      return NextResponse.json({ success: false, error: '缺少卡片 ID。' }, { status: 400 });
    }

    let selectedNumbers: number[] = [];
    if (mode === 'spin') {
      const rawNums = Array.isArray(body.selectedNumbers) ? body.selectedNumbers : [];
      selectedNumbers = Array.from(
        new Set<number>(rawNums.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 10))
      ).sort((a, b) => a - b);

      if (selectedNumbers.length === 0 || selectedNumbers.length > 9) {
        return NextResponse.json(
          { success: false, error: '請選擇 1 至 9 個幸運號碼（1~10）。' },
          { status: 400 }
        );
      }
    }

    const txResult = await db.runTransaction(async (tx) => {
      const cardRef = db.collection('allCards').doc(cardId);
      const userRef = db.collection('users').doc(uid);
      const sysConfigRef = db.collection('systemConfig').doc('main');
      const bettingItemsQuery = db.collection('betting-items').where('allCardIds', 'array-contains', cardId);

      const [cardSnap, userSnap, sysSnap, bettingItemsSnap] = await Promise.all([
        tx.get(cardRef),
        tx.get(userRef),
        tx.get(sysConfigRef),
        tx.get(bettingItemsQuery),
      ]);

      if (!cardSnap.exists) {
        throw new Error('找不到此卡片或已下架。');
      }
      if (!userSnap.exists) {
        throw new Error('找不到會員資料。');
      }

      const cardData = cardSnap.data() || {};
      const userData = userSnap.data() || {};
      const sysData = sysSnap.exists ? (sysSnap.data() || {}) : {};

      if (sysData?.featureFlags?.isBettingEnabled === false) {
        throw new Error('拼卡專區維護升級中，請稍後再試。');
      }

      const isMarkedSoldInBetting = bettingItemsSnap.docs.some(
        (d) => Array.isArray(d.data()?.soldCardIds) && d.data().soldCardIds.includes(cardId)
      );
      if (cardData.isSold || cardData.status === 'sold' || isMarkedSoldInBetting) {
        throw new Error('此卡片已被其他玩家抽出或已售出，請重新整理後再試。');
      }

      // 強制驗證此卡片確實已上架於啟用中的拼卡專區（防止越權直購抽卡池大獎、隱藏 SP 或未上架庫存卡）
      const hasActiveBettingListing = bettingItemsSnap.docs.some((d) => {
        const bData = d.data() || {};
        return bData.isActive !== false;
      });
      if (!hasActiveBettingListing) {
        throw new Error('此卡片尚未上架於拼卡專區，無法進行拼卡或直購。');
      }

      // 檢查是否被他人鎖定中
      if (cardData.lockedBy && cardData.lockedBy !== uid && cardData.lockedAt) {
        const lockedMs =
          typeof cardData.lockedAt.toMillis === 'function' ? cardData.lockedAt.toMillis() : 0;
        if (Date.now() - lockedMs < 25000) {
          throw new Error('此卡片正在被其他玩家挑戰中，請稍候 30 秒再試。');
        }
      }

      // 檢查等級門檻
      const levelNames = DEFAULT_LEVELS.map((l) => l.level);
      const userLevelIdx = Math.max(0, levelNames.indexOf(String(userData.userLevel || '新手收藏家')));
      const minLevelIdx = cardData.minLevel ? levelNames.indexOf(String(cardData.minLevel)) : 0;
      if (minLevelIdx > 0 && userLevelIdx < minLevelIdx) {
        throw new Error(`僅限「${cardData.minLevel}」以上會員參與。`);
      }

      const sellPrice = Number(cardData.sellPrice || 0);
      if (sellPrice <= 0) {
        throw new Error('此卡片尚未設定售價。');
      }

      const walletField = paymentCurrency === 'diamond' ? 'points' : 'bonusPoints';
      const walletBalance = Number(userData[walletField] || 0);
      const winnerName = String(userData.username || userData.displayName || '神秘藏家');
      const cardName = String(cardData.name || '典藏球員卡');
      const cardImageUrl = String(cardData.imageUrl || '');
      const cardBackImageUrl = String(cardData.backImageUrl || '');
      const serialNumber = `${crypto.randomInt(1000, 10000)}`;

      if (mode === 'direct_buy') {
        const finalPrice = paymentCurrency === 'diamond' ? sellPrice : sellPrice * 10;
        if (walletBalance < finalPrice) {
          throw new Error('點數餘額不足，請先儲值後再試。');
        }

        const userUpdates: Record<string, any> = {
          [walletField]: FieldValue.increment(-finalPrice),
        };
        let directCashbackPoints = 0;
        let directCashbackRate = 0;
        if (paymentCurrency === 'diamond') {
          const nextSpent = Number(userData.totalSpent || 0) + finalPrice;
          const nextLevel = calculateLevel(nextSpent, sysData.levelBenefits);
          userUpdates.totalSpent = FieldValue.increment(finalPrice);
          userUpdates.userLevel = nextLevel;
          const cb = calculateMemberCashbackPPoints(finalPrice, nextLevel, sysData);
          directCashbackPoints = cb.cashbackPoints;
          directCashbackRate = cb.cashbackRate;
          if (directCashbackPoints > 0) {
            userUpdates.bonusPoints = FieldValue.increment(directCashbackPoints);
          }
        }
        tx.update(userRef, userUpdates);

        if (directCashbackPoints > 0) {
          tx.set(db.collection('transactions').doc(), {
            userId: uid,
            targetId: cardId,
            transactionType: 'Reward',
            section: 'betting-direct',
            currency: 'p-point',
            amount: directCashbackPoints,
            details: `【會員消費回饋 ${directCashbackRate}%】直購消費 ${finalPrice.toLocaleString()} 鑽，回饋 +${directCashbackPoints.toLocaleString()} P+`,
            transactionDate: FieldValue.serverTimestamp(),
          });
        }

        tx.set(db.collection('users').doc(uid).collection('userCards').doc(), {
          userId: uid,
          cardId,
          name: cardName,
          imageUrl: cardImageUrl,
          backImageUrl: cardBackImageUrl,
          sellPrice,
          isPoints: false,
          isFoil: false,
          rarity: cardData.rarity || 'legendary',
          category: cardData.category || 'betting',
          source: 'direct-buy',
          serialNumber,
          createdAt: FieldValue.serverTimestamp(),
          acquiredAt: FieldValue.serverTimestamp(),
        });

        tx.update(cardRef, {
          isSold: true,
          status: 'sold',
          soldVia: 'direct-buy',
          soldBy: uid,
          soldByName: winnerName,
          soldAt: FieldValue.serverTimestamp(),
          lockedBy: null,
          lockedAt: null,
        });

        tx.set(cardRef.collection('history').doc(), {
          type: 'player_won',
          actorId: uid,
          actorName: winnerName,
          source: 'direct-buy',
          amount: finalPrice,
          currency: paymentCurrency,
          details: `玩家 ${winnerName} 直接購買獲得此卡片（花費 ${finalPrice.toLocaleString()} ${paymentCurrency === 'diamond' ? '鑽石' : 'P+'}）`,
          createdAt: FieldValue.serverTimestamp(),
        });

        if (!bettingItemsSnap.empty) {
          bettingItemsSnap.docs.forEach((bDoc) => {
            tx.update(bDoc.ref, { soldCardIds: FieldValue.arrayUnion(cardId) });
          });
        }

        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          targetId: cardId,
          transactionType: 'Purchase',
          section: 'betting-direct',
          currency: paymentCurrency,
          amount: -finalPrice,
          details: `【直接購買】${cardName}`,
          transactionDate: FieldValue.serverTimestamp(),
        });

        return {
          mode: 'direct_buy' as const,
          cardName,
          cardImageUrl,
          winnerName,
          won: true,
          cashbackPoints: directCashbackPoints,
          cashbackRate: directCashbackRate,
        };
      }

      // === 拼卡挑戰轉盤模式 (mode === 'spin') ===
      const diamondUnitPrice = Math.max(1, Math.round(sellPrice * 0.1));
      const unitPrice = paymentCurrency === 'diamond' ? diamondUnitPrice : diamondUnitPrice * 10;
      const totalPrice = selectedNumbers.length * unitPrice;

      if (walletBalance < totalPrice) {
        throw new Error('錢包餘額不足，請先儲值或調整格數。');
      }

      const prevSpinCount = Number(cardData.bettingSpinCount || 0);
      const nextSpinCount = prevSpinCount + 1;

      // 事前承諾種子（commit）：必須在任何寫入前讀取；格數由 HMAC 亂數串流直接推導，玩家可獨立重算
      const betRound = await prepareFairRound(tx, db, uid, {
        clientSeed: body.clientSeed,
        expectedServerHash: body.expectedServerHash,
      });
      const luckyNumber = betRound.rng.int(10000); // 0 ~ 9999
      // 開獎格數完全由密碼學亂數決定，不存在任何事後覆寫或人為介入
      const winningSpot = Math.min(10, Math.floor(luckyNumber / 1000) + 1); // 1 ~ 10
      const didWin = selectedNumbers.includes(winningSpot);

      const userUpdates: Record<string, any> = {
        [walletField]: FieldValue.increment(-totalPrice),
      };
      let spinCashbackPoints = 0;
      let spinCashbackRate = 0;
      if (paymentCurrency === 'diamond') {
        const nextSpent = Number(userData.totalSpent || 0) + totalPrice;
        const nextLevel = calculateLevel(nextSpent, sysData.levelBenefits);
        userUpdates.totalSpent = FieldValue.increment(totalPrice);
        userUpdates.userLevel = nextLevel;
        const cb = calculateMemberCashbackPPoints(totalPrice, nextLevel, sysData);
        spinCashbackPoints = cb.cashbackPoints;
        spinCashbackRate = cb.cashbackRate;
        if (spinCashbackPoints > 0) {
          userUpdates.bonusPoints = FieldValue.increment(spinCashbackPoints);
        }
      }
      tx.update(userRef, userUpdates);

      if (spinCashbackPoints > 0) {
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          targetId: cardId,
          transactionType: 'Reward',
          section: 'betting',
          currency: 'p-point',
          amount: spinCashbackPoints,
          details: `【會員消費回饋 ${spinCashbackRate}%】拼卡消費 ${totalPrice.toLocaleString()} 鑽，回饋 +${spinCashbackPoints.toLocaleString()} P+`,
          transactionDate: FieldValue.serverTimestamp(),
        });
      }

      const fullFairness = commitFairRound(tx, betRound, {
        outcomeType: 'bet',
        poolSize: 10,
        luckyNumber,
        luckyPercent: luckyNumber / 100,
        winningSpot,
        isWin: didWin,
      });

      const consolationPoints = (() => {
        const configured = Number((cardData as any)?.consolationCardPoints);
        return configured === 40 ? 40 : 10;
      })();

      const winText = didWin ? '獲得主卡' : `獲得保底隨機球員普/特卡(${consolationPoints}鑽)`;
      const currencyLabel = paymentCurrency === 'diamond' ? '鑽石' : 'P+';
      const detailString = `【拼卡】${cardName} (${currencyLabel}) 選擇席位:[${selectedNumbers.join(',')}] 開出:[${winningSpot}] 結果:${winText}`;

      tx.set(db.collection('transactions').doc(), {
        userId: uid,
        targetId: cardId,
        transactionType: 'Purchase',
        section: 'betting',
        currency: paymentCurrency,
        amount: -totalPrice,
        details: detailString,
        provablyFair: fullFairness,
        transactionDate: FieldValue.serverTimestamp(),
      });

      const cardUpdates: Record<string, any> = {
        lockedBy: null,
        lockedAt: null,
        bettingSpinCount: nextSpinCount,
      };

      let consolationCard: { name: string; points: number; serialNumber: string } | undefined;

      if (didWin) {
        tx.set(db.collection('users').doc(uid).collection('userCards').doc(), {
          userId: uid,
          cardId,
          name: cardName,
          imageUrl: cardImageUrl,
          backImageUrl: cardBackImageUrl,
          sellPrice,
          isPoints: false,
          isFoil: true,
          rarity: cardData.rarity || 'legendary',
          category: cardData.category || 'betting',
          source: 'betting',
          serialNumber,
          createdAt: FieldValue.serverTimestamp(),
          acquiredAt: FieldValue.serverTimestamp(),
        });

        cardUpdates.isSold = true;
        cardUpdates.status = 'sold';
        cardUpdates.soldVia = 'betting';
        cardUpdates.soldBy = uid;
        cardUpdates.soldByName = winnerName;
        cardUpdates.soldAt = FieldValue.serverTimestamp();

        tx.set(cardRef.collection('history').doc(), {
          type: 'player_won',
          actorId: uid,
          actorName: winnerName,
          source: 'betting',
          amount: totalPrice,
          currency: paymentCurrency,
          details: `玩家 ${winnerName} 拼卡轉盤命中 #${winningSpot} 獲得此卡片（參與 ${totalPrice.toLocaleString()} ${currencyLabel}）`,
          createdAt: FieldValue.serverTimestamp(),
        });

        if (!bettingItemsSnap.empty) {
          bettingItemsSnap.docs.forEach((bDoc) => {
            tx.update(bDoc.ref, { soldCardIds: FieldValue.arrayUnion(cardId) });
          });
        }
      } else {
        // 無空門保底：未中主卡必得「隨機球員 普/特 卡」進入收藏庫（可實體出貨或站內回收）
        const consolationSerial = `BET-RND-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        tx.set(db.collection('users').doc(uid).collection('userCards').doc(), {
          userId: uid,
          cardId: 'random-player-betting',
          name: '隨機球員 普/特 卡',
          category: '拼卡保底',
          rarity: 'common',
          isFoil: false,
          isPoints: true,
          points: consolationPoints,
          sellPrice: consolationPoints,
          source: 'betting',
          serialNumber: consolationSerial,
          createdAt: FieldValue.serverTimestamp(),
          acquiredAt: FieldValue.serverTimestamp(),
        });
        consolationCard = {
          name: '隨機球員 普/特 卡',
          points: consolationPoints,
          serialNumber: consolationSerial,
        };
      }

      tx.update(cardRef, cardUpdates);

      return {
        mode: 'spin' as const,
        won: didWin,
        spot: winningSpot,
        consolationCard,
        cashbackPoints: spinCashbackPoints,
        cashbackRate: spinCashbackRate,
        fairness: fullFairness,
        cardName,
        cardImageUrl,
        winnerName,
      };
    });

    // 非同步發布中獎榮譽榜公告
    if (txResult.mode === 'spin' && txResult.won) {
      db.collection('announcements')
        .add({
          username: txResult.winnerName,
          action: '拼卡命中了',
          prize: txResult.cardName,
          prizeImageUrl: txResult.cardImageUrl,
          rarity: 'legendary',
          section: 'betting',
          timestamp: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    return NextResponse.json({ success: true, ...txResult });
  } catch (error: any) {
    console.error('[API /api/bet/execute] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '操作失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
