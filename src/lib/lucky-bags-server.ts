import crypto from 'crypto';
import { FieldValue, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import type { LuckBagDrawResultEntry } from '@/lib/lucky-bags';

export interface LuckBagDrawResult {
  luckBagId: string;
  winners: {
    first?: number;
    second?: number;
    third?: number;
    others?: Record<string, number>;
  };
  liveDrawResults: LuckBagDrawResultEntry[];
  drawSeedHash: string;
  totalAwardedCount: number;
}

interface InternalPrizeSlot {
  key: 'first' | 'second' | 'third' | string;
  type: 'card' | 'points';
  cardId?: string;
  points?: number;
  tierLabel: string;
}

interface InternalPurchaseItem {
  id: string;
  userId: string;
  username?: string;
  spotNumber: number;
}

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildBagPrizePool(bag: Record<string, any>): InternalPrizeSlot[] {
  const prizePool: InternalPrizeSlot[] = [];
  if (bag.prizes?.first) {
    prizePool.push({ key: 'first', type: 'card', cardId: bag.prizes.first, tierLabel: '頭獎' });
  }
  if (bag.prizes?.second) {
    prizePool.push({ key: 'second', type: 'card', cardId: bag.prizes.second, tierLabel: '貳獎' });
  }
  if (bag.prizes?.third) {
    prizePool.push({ key: 'third', type: 'card', cardId: bag.prizes.third, tierLabel: '參獎' });
  }
  if (Array.isArray(bag.otherPrizes)) {
    let nextTierNum = 4;
    const cardOthers = bag.otherPrizes.filter((p: any) => p?.type !== 'points' && p?.cardId);
    const pointOthers = bag.otherPrizes.filter((p: any) => p?.type === 'points');

    cardOthers.forEach((p: any, idx: number) => {
      const key = p?.prizeId || `other_card_${idx + 1}`;
      prizePool.push({
        key,
        type: 'card',
        cardId: p.cardId,
        tierLabel: `${nextTierNum} 獎`,
      });
      nextTierNum++;
    });

    pointOthers.forEach((p: any, idx: number) => {
      const key = p?.prizeId || `other_pts_${idx + 1}`;
      const pts = Math.max(0, Number(p.points || 0));
      prizePool.push({
        key,
        type: 'points',
        points: pts,
        tierLabel: `${nextTierNum} 獎（保底 ${pts} 鑽）`,
      });
      nextTierNum++;
    });
  }
  return prizePool;
}

async function fetchBagPurchases(bagRef: DocumentReference): Promise<InternalPurchaseItem[]> {
  let purchasesSnap = await bagRef.collection('luckBagPurchases').get();
  if (purchasesSnap.empty) {
    purchasesSnap = await bagRef.collection('purchases').get();
  }
  return purchasesSnap.docs
    .map((d) => ({
      id: d.id,
      ...(d.data() as { userId: string; username?: string; spotNumber: number }),
    }))
    .filter((p) => Number.isFinite(p.spotNumber) && Boolean(p.userId));
}

async function fetchPrizeCardsMap(db: Firestore, prizePool: InternalPrizeSlot[]) {
  const cardIds = Array.from(
    new Set(prizePool.map((p) => p.cardId).filter((id): id is string => Boolean(id)))
  );
  const cardDocsMap = new Map<string, any>();
  for (let i = 0; i < cardIds.length; i += 100) {
    const chunk = cardIds.slice(i, i + 100);
    const refs = chunk.map((id) => db.collection('allCards').doc(id));
    const snaps = await db.getAll(...refs);
    for (const s of snaps) {
      if (s.exists) cardDocsMap.set(s.id, { id: s.id, ...s.data() });
    }
  }
  return cardDocsMap;
}

async function commitPrizeAssignments(
  db: Firestore,
  bagRef: DocumentReference,
  luckBagId: string,
  bag: Record<string, any>,
  pairs: Array<{ prize: InternalPrizeSlot; winner: InternalPurchaseItem }>,
  operatorUid: string,
  drawMethod: 'auto' | 'live-wheel'
): Promise<LuckBagDrawResult> {
  const cardDocsMap = await fetchPrizeCardsMap(
    db,
    pairs.map((p) => p.prize)
  );

  const serverSeed = crypto.randomBytes(32).toString('hex');
  const drawSeedHash = crypto
    .createHash('sha256')
    .update(
      `${luckBagId}|${drawMethod}|${serverSeed}|${pairs
        .map((p) => `${p.prize.key}:${p.winner.spotNumber}`)
        .join(',')}`
    )
    .digest('hex');

  const winners: LuckBagDrawResult['winners'] = { others: {} };
  const winnerDetails: Record<string, { spotNumber: number; username: string }> = {};
  const liveDrawResults: LuckBagDrawResultEntry[] = [];
  const batch = db.batch();
  let totalAwardedCount = 0;

  for (const { prize, winner } of pairs) {
    const winnerName = winner.username || '幸運藏家';

    if (prize.key === 'first') {
      winners.first = winner.spotNumber;
      winnerDetails.first = { spotNumber: winner.spotNumber, username: winnerName };
    } else if (prize.key === 'second') {
      winners.second = winner.spotNumber;
      winnerDetails.second = { spotNumber: winner.spotNumber, username: winnerName };
    } else if (prize.key === 'third') {
      winners.third = winner.spotNumber;
      winnerDetails.third = { spotNumber: winner.spotNumber, username: winnerName };
    } else if (winners.others) {
      winners.others[prize.key] = winner.spotNumber;
    }

    if (prize.type === 'points' && (prize.points || 0) > 0) {
      const pts = prize.points || 0;
      const userRef = db.collection('users').doc(winner.userId);
      batch.update(userRef, {
        points: FieldValue.increment(pts),
        diamondBalance: FieldValue.increment(pts),
      });
      const txRef = db.collection('transactions').doc();
      const prizeDetail = `滿團福袋【${bag.name || luckBagId}】#${winner.spotNumber} 中獎入帳`;
      batch.set(txRef, {
        userId: winner.userId,
        type: 'lucky_bag_prize',
        transactionType: 'Deposit',
        section: 'lucky-bag',
        amount: pts,
        currency: 'diamond',
        luckBagId,
        spotNumber: winner.spotNumber,
        details: prizeDetail,
        description: prizeDetail,
        transactionDate: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });
      liveDrawResults.push({
        prizeKey: prize.key,
        tierLabel: prize.tierLabel,
        prizeTitle: `${pts.toLocaleString()} 鑽石保底`,
        prizeType: 'points',
        points: pts,
        spotNumber: winner.spotNumber,
        userId: winner.userId,
        username: winnerName,
      });
      totalAwardedCount++;
    } else if (prize.cardId) {
      const cardData = cardDocsMap.get(prize.cardId) || {};
      const sellPrice = Number(cardData.sellPrice || 0);
      const cardName = cardData.name || '福袋精選球員卡';
      const imageUrl = cardData.imageUrl || '';
      const collRef = db.collection('users').doc(winner.userId).collection('userCards').doc();
      batch.set(collRef, {
        cardId: prize.cardId,
        sourceCardId: prize.cardId,
        name: cardName,
        imageUrl,
        backImageUrl: cardData.backImageUrl || '',
        sellPrice,
        buybackPoints: Math.round(sellPrice * 0.8),
        userId: winner.userId,
        category: cardData.category || 'basketball',
        rarity:
          prize.key === 'first'
            ? 'legendary'
            : prize.key === 'second' || prize.key === 'third'
            ? 'rare'
            : 'common',
        tierCode:
          prize.key === 'first'
            ? 'A'
            : prize.key === 'second'
            ? 'B'
            : prize.key === 'third'
            ? 'C'
            : 'D',
        isFoil: prize.key === 'first' || prize.key === 'second',
        isPoints: false,
        source: 'lucky-bag',
        poolId: luckBagId,
        poolName: bag.name || '滿團福袋',
        spotNumber: winner.spotNumber,
        tierLabel: prize.tierLabel,
        createdAt: FieldValue.serverTimestamp(),
      });
      const cardRef = db.collection('allCards').doc(prize.cardId);
      batch.set(cardRef, { isSold: true, soldAt: FieldValue.serverTimestamp() }, { merge: true });
      liveDrawResults.push({
        prizeKey: prize.key,
        tierLabel: prize.tierLabel,
        prizeTitle: cardName,
        prizeType: 'card',
        cardId: prize.cardId,
        imageUrl,
        spotNumber: winner.spotNumber,
        userId: winner.userId,
        username: winnerName,
      });
      totalAwardedCount++;
    }
  }

  batch.update(bagRef, {
    status: '已開獎',
    winners,
    winnerDetails,
    liveDrawResults,
    drawSeedHash,
    drawMethod,
    drawnAt: FieldValue.serverTimestamp(),
    drawnBy: operatorUid,
  });

  await batch.commit();

  return {
    luckBagId,
    winners,
    liveDrawResults,
    drawSeedHash,
    totalAwardedCount,
  };
}

/**
 * 滿團福袋密碼學自動洗牌開獎
 */
export async function executeLuckBagDraw(
  db: Firestore,
  luckBagId: string,
  operatorUid = 'system-auto'
): Promise<LuckBagDrawResult> {
  const bagRef = db.collection('luckBags').doc(luckBagId);
  const bagSnap = await bagRef.get();
  if (!bagSnap.exists) throw new Error('找不到此滿團福袋');

  const bag = bagSnap.data() || {};
  if (bag.status === '已開獎') throw new Error('此福袋已經開獎完成');
  if (bag.status === '已流團退款') throw new Error('此福袋已流團退款');

  const purchases = await fetchBagPurchases(bagRef);
  const totalParticipants = Math.max(1, Number(bag.totalParticipants || 1));
  if (purchases.length < totalParticipants) {
    throw new Error(`尚未滿團（目前 ${purchases.length} / ${totalParticipants} 格）`);
  }

  const prizePool = buildBagPrizePool(bag);
  const shuffledPurchases = cryptoShuffle(purchases);
  const pairs = prizePool
    .slice(0, shuffledPurchases.length)
    .map((prize, idx) => ({ prize, winner: shuffledPurchases[idx] }));

  return commitPrizeAssignments(db, bagRef, luckBagId, bag, pairs, operatorUid, 'auto');
}

/**
 * 直播大轉盤最終確認發放獎項（由管理員於直播結束確認名單後觸發）
 */
export async function finalizeLiveLuckBagDraw(
  db: Firestore,
  luckBagId: string,
  assignments: Array<{ prizeKey: string; spotNumber: number }>,
  operatorUid: string
): Promise<LuckBagDrawResult> {
  const bagRef = db.collection('luckBags').doc(luckBagId);
  const bagSnap = await bagRef.get();
  if (!bagSnap.exists) throw new Error('找不到此滿團福袋');

  const bag = bagSnap.data() || {};
  if (bag.status === '已開獎') throw new Error('此福袋已經開獎並發放完畢');
  if (bag.status === '已流團退款') throw new Error('此福袋已流團退款');

  const purchases = await fetchBagPurchases(bagRef);
  const totalParticipants = Math.max(1, Number(bag.totalParticipants || 1));
  if (purchases.length < totalParticipants) {
    throw new Error(`尚未滿團（目前 ${purchases.length} / ${totalParticipants} 格）`);
  }

  const prizePool = buildBagPrizePool(bag);
  const prizeByKey = new Map(prizePool.map((p) => [p.key, p]));
  const purchaseBySpot = new Map(purchases.map((p) => [p.spotNumber, p]));

  const usedSpots = new Set<number>();
  const usedPrizes = new Set<string>();
  const pairs: Array<{ prize: InternalPrizeSlot; winner: InternalPurchaseItem }> = [];

  for (const a of assignments) {
    const spotNum = Math.floor(Number(a.spotNumber));
    const prizeKey = String(a.prizeKey || '').trim();
    const prize = prizeByKey.get(prizeKey);
    const winner = purchaseBySpot.get(spotNum);
    if (!prize) throw new Error(`找不到獎項鍵值：${prizeKey}`);
    if (!winner) throw new Error(`找不到序號 #${spotNum} 的認購玩家`);
    if (usedSpots.has(spotNum)) throw new Error(`序號 #${spotNum} 不可重複中獎`);
    if (usedPrizes.has(prizeKey)) throw new Error(`獎項 ${prize.tierLabel} 不可重複指派`);
    usedSpots.add(spotNum);
    usedPrizes.add(prizeKey);
    pairs.push({ prize, winner });
  }

  if (pairs.length !== prizePool.length) {
    throw new Error(`開獎結果筆數（${pairs.length}）與總獎項數（${prizePool.length}）不符`);
  }

  // 依照頭獎 → 最後獎排序寫入 liveDrawResults
  const orderedPairs = prizePool
    .map((p) => pairs.find((x) => x.prize.key === p.key)!)
    .filter(Boolean);

  return commitPrizeAssignments(db, bagRef, luckBagId, bag, orderedPairs, operatorUid, 'live-wheel');
}

/**
 * 流團或管理員手動取消：全額退還所有已認購玩家的鑽石／P+ 點數
 */
export async function refundLuckBag(
  db: Firestore,
  luckBagId: string,
  operatorUid = 'admin'
): Promise<{ refundedCount: number; refundedTotal: number }> {
  const bagRef = db.collection('luckBags').doc(luckBagId);
  const bagSnap = await bagRef.get();
  if (!bagSnap.exists) throw new Error('找不到此滿團福袋');

  const bag = bagSnap.data() || {};
  if (bag.status === '已開獎') throw new Error('已開獎的福袋無法流團退款');
  if (bag.status === '已流團退款') throw new Error('此福袋已完成流團退款');

  const purchases = await fetchBagPurchases(bagRef);
  const pricePerSpot = Math.max(0, Number(bag.price || 0));
  const currency = bag.currency === 'p-point' ? 'p-point' : 'diamond';

  const userSpotsMap = new Map<string, number>();
  purchases.forEach((p) => {
    if (p.userId) {
      userSpotsMap.set(p.userId, (userSpotsMap.get(p.userId) || 0) + 1);
    }
  });

  const batch = db.batch();
  let refundedTotal = 0;

  for (const [uid, spotCount] of userSpotsMap.entries()) {
    const refundAmount = spotCount * pricePerSpot;
    if (refundAmount <= 0) continue;
    refundedTotal += refundAmount;

    const userRef = db.collection('users').doc(uid);
    if (currency === 'p-point') {
      batch.update(userRef, { bonusPoints: FieldValue.increment(refundAmount) });
    } else {
      batch.update(userRef, {
        points: FieldValue.increment(refundAmount),
        diamondBalance: FieldValue.increment(refundAmount),
      });
    }

    const txRef = db.collection('transactions').doc();
    const refundDetail = `滿團福袋【${bag.name || luckBagId}】未滿團流團全額退還（${spotCount} 格）`;
    batch.set(txRef, {
      userId: uid,
      type: 'lucky_bag_refund',
      transactionType: 'Refund',
      section: 'lucky-bag',
      amount: refundAmount,
      currency,
      luckBagId,
      spotCount,
      details: refundDetail,
      description: refundDetail,
      transactionDate: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  batch.update(bagRef, {
    status: '已流團退款',
    refundedAt: FieldValue.serverTimestamp(),
    refundedBy: operatorUid,
  });

  await batch.commit();

  return {
    refundedCount: purchases.length,
    refundedTotal,
  };
}
