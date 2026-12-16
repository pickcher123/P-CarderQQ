import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { prepareFairRound, commitFairRound } from '@/lib/fair-server';
import { cleanFirestoreData } from '@/lib/utils';
import { extractAllCardFields, fetchLiveAllCardsMap } from '@/lib/wish-pack-sync';
import {
  WISH_PACK_CONFIG,
  calculateWishPackByPrice,
  computeDPhysicalCardProb,
  computeSharedPoolAverages,
  getNextEnergyExpiryDate,
  normalizeWishPackRtp,
  pickWeightedACard,
  pickWeightedByInverseValue,
  validateSelectedCards,
} from '@/lib/wish-pack-math';
import type {
  WishCatalogCard,
  WishDrawOutcomeItem,
  WishSharedPoolItem,
} from '@/types/wish-pack';

export const dynamic = 'force-dynamic';

const ALLOWED_DRAW_COUNTS = new Set([1, 3, 10]);

function pickFallbackPrize(
  tier: 'B' | 'C' | 'D',
  singlePrice: number
): Omit<WishSharedPoolItem, 'id' | 'priceTier' | 'rewardTier' | 'isActive'> {
  if (tier === 'B') {
    const val = Math.round(singlePrice * 4);
    return {
      title: `許願 B 賞・精選鑑定／特卡（約 NT$${val.toLocaleString()}）`,
      imageUrl: '',
      value: val,
      buybackDiamonds: Math.round(val * 0.7),
      stock: -1,
    };
  }
  if (tier === 'C') {
    const val = Math.round(singlePrice * 1.25);
    return {
      title: `許願 C 賞・精選特卡（約 NT$${val.toLocaleString()}）`,
      imageUrl: '',
      value: val,
      buybackDiamonds: Math.round(val * 0.7),
      stock: -1,
    };
  }
  const dDiamondVal = singlePrice >= 500 ? 40 : 10;
  return {
    title: '隨機球員 普/特 卡',
    imageUrl: '',
    value: dDiamondVal,
    buybackDiamonds: dDiamondVal,
    stock: -1,
    isPoints: true,
    points: dDiamondVal,
  };
}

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
    const rawCardIds: string[] = Array.isArray(body.cardIds)
      ? Array.from(new Set(body.cardIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : [];
    const drawCount = Number(body.drawCount ?? 1);
    const requestedPrice = Math.round(Number(body.singlePrice ?? 0));

    if (!ALLOWED_DRAW_COUNTS.has(drawCount)) {
      return NextResponse.json(
        { success: false, error: '抽數僅支援 1 抽、3 抽或 10 抽。' },
        { status: 400 }
      );
    }
    if (
      rawCardIds.length < WISH_PACK_CONFIG.MIN_CARDS ||
      rawCardIds.length > WISH_PACK_CONFIG.MAX_CARDS
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `A 賞池須挑選 ${WISH_PACK_CONFIG.MIN_CARDS}～${WISH_PACK_CONFIG.MAX_CARDS} 張卡片。`,
        },
        { status: 400 }
      );
    }

    // 預先讀取共用池清單與 RTP 設定（避免 transaction 讀取過重）
    const [sharedSnap, rtpSnap] = await Promise.all([
      db.collection('wish_shared_pools').where('isActive', '==', true).get(),
      db.collection('systemConfig').doc('wishPackRtp').get().catch(() => null),
    ]);
    const rtpConfig = normalizeWishPackRtp(rtpSnap?.exists ? (rtpSnap.data() as any) : null);
    const sharedSourceIds = sharedSnap.docs
      .map((doc) => String((doc.data() as any)?.sourceCardId || '').trim())
      .filter(Boolean);
    const liveSharedMap = await fetchLiveAllCardsMap(db, sharedSourceIds);

    const allSharedItems: WishSharedPoolItem[] = sharedSnap.docs.map((doc) => {
      const d = doc.data() || {};
      const sid = String(d.sourceCardId || '').trim();
      const live = sid ? liveSharedMap.get(sid) : undefined;
      const resolvedValue = live && live.exists ? live.value : Number(d.value || 0);
      const resolvedStock = live ? (live.isSold || !live.exists ? 0 : Number(d.stock ?? 1)) : Number(d.stock ?? -1);
      return {
        id: doc.id,
        sourceCardId: sid || undefined,
        priceTier: d.priceTier || 'mid',
        rewardTier: d.rewardTier || 'D',
        sport: (live && live.exists ? live.sport : (d.sport || 'basketball')) as WishSharedPoolItem['sport'],
        title: live && live.exists ? live.title : String(d.title || '共用池獎項'),
        imageUrl: live && live.exists ? (live.imageUrl || String(d.imageUrl || '')) : String(d.imageUrl || ''),
        backImageUrl: live && live.exists ? (live.backImageUrl || d.backImageUrl || undefined) : (d.backImageUrl ? String(d.backImageUrl) : undefined),
        value: resolvedValue,
        buybackDiamonds: live && live.exists ? Math.round(resolvedValue * 0.7) : Number(d.buybackDiamonds || 0),
        stock: resolvedStock,
        isActive: Boolean(d.isActive),
        isPoints: Boolean(d.isPoints),
        points: Number(d.points || 0),
      };
    });

    const txResult = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const cardRefs = rawCardIds.map((id) => db.collection('wish_catalog').doc(id));

      // 1. 讀取會員、A 賞卡片與公平種子（所有讀取必須在寫入前完成）
      const [userSnap, fairRound, ...cardSnaps] = await Promise.all([
        tx.get(userRef),
        prepareFairRound(tx, db, uid, {
          clientSeed: body.clientSeed,
          expectedServerHash: body.expectedServerHash,
        }),
        ...cardRefs.map((ref) => tx.get(ref)),
      ]);

      if (!userSnap.exists) {
        throw new Error('找不到會員資料，請重新登入後再試。');
      }
      const userData = userSnap.data() || {};

      // 2. 驗證 A 賞卡片上架與庫存狀態（並於交易內即時讀取 allCards 最新價格與售出狀態）
      const selectedCards: WishCatalogCard[] = [];
      const stockMap = new Map<string, number>();

      // 先行批次讀取對應的 allCards 文件（仍在 transaction 讀取階段）
      const sourceIdsToFetch = cardSnaps.map((snap) =>
        snap.exists ? String((snap.data() as any)?.sourceCardId || '').trim() : ''
      );
      const sourceSnaps = await Promise.all(
        sourceIdsToFetch.map((sid) =>
          sid ? tx.get(db.collection('allCards').doc(sid)) : Promise.resolve(null)
        )
      );

      for (let idx = 0; idx < cardSnaps.length; idx++) {
        const snap = cardSnaps[idx];
        const srcSnap = sourceSnaps[idx];
        const sid = sourceIdsToFetch[idx];
        if (!snap.exists) {
          throw new Error('所選 A 賞卡片已下架或不存在，請重新選擇。');
        }
        const d = snap.data() || {};
        const live = sid
          ? extractAllCardFields(srcSnap && srcSnap.exists ? (srcSnap.data() as Record<string, any>) : undefined)
          : null;

        const liveTitle = live && live.exists ? live.title : String(d.title || '典藏卡片');
        const liveValue = live && live.exists ? live.value : Number(d.value || 0);
        const stock = live ? (live.isSold || !live.exists ? 0 : Math.max(1, Number(d.stock || 1))) : Number(d.stock || 0);

        if (!d.isActive || stock < 1) {
          throw new Error(`卡片「${liveTitle}」目前已售出或無庫存，請移除後再試。`);
        }
        const resUntilMs =
          d.reservedUntil && typeof d.reservedUntil.toMillis === 'function'
            ? d.reservedUntil.toMillis()
            : d.reservedUntil && typeof d.reservedUntil.toDate === 'function'
            ? d.reservedUntil.toDate().getTime()
            : null;
        if (resUntilMs && resUntilMs > Date.now() && d.reservedByUid && d.reservedByUid !== uid) {
          const remainMin = Math.max(1, Math.ceil((resUntilMs - Date.now()) / 60000));
          throw new Error(`卡片「${liveTitle}」正由其他藏家衝刺鎖定中（剩餘約 ${remainMin} 分鐘），請先移除後再抽。`);
        }
        const card: WishCatalogCard = {
          id: snap.id,
          sourceCardId: sid || undefined,
          title: liveTitle,
          sport: (live && live.exists ? live.sport : (d.sport || 'basketball')) as WishCatalogCard['sport'],
          imageUrl: live && live.exists ? (live.imageUrl || String(d.imageUrl || '')) : String(d.imageUrl || ''),
          backImageUrl: live && live.exists ? (live.backImageUrl || d.backImageUrl || undefined) : (d.backImageUrl ? String(d.backImageUrl) : undefined),
          value: liveValue,
          stock,
          buybackDiamonds: live && live.exists ? Math.round(liveValue * 0.7) : Number(d.buybackDiamonds || Math.round(liveValue * 0.7)),
          isActive: true,
        };
        selectedCards.push(card);
        stockMap.set(card.id, stock);
      }

      const validCheck = validateSelectedCards(selectedCards);
      if (!validCheck.ok) {
        throw new Error(validCheck.error || 'A 賞池設定不合法');
      }

      // 2.5 強制檢查 A 賞同運動分類，禁止混搭
      const lockedSport = selectedCards[0].sport;
      if (selectedCards.some((c) => c.sport !== lockedSport)) {
        throw new Error('專屬 A 賞池僅能挑選同一種運動分類，不可混搭！');
      }

      // 3. 依所選運動過濾 B/C/D 共用池 & 伺服器端重算合法單抽價與動態機率（絕不信任前端數值）
      const activeShared = allSharedItems.filter(
        (item) => (item.stock === -1 || item.stock > 0) && (item.sport || 'basketball') === lockedSport
      );
      const sharedAvg = computeSharedPoolAverages(activeShared);
      const calc = calculateWishPackByPrice(selectedCards, requestedPrice, sharedAvg, rtpConfig);
      if (requestedPrice < calc.minPrice || requestedPrice > calc.maxPrice) {
        throw new Error(
          `此組合的合法單抽金額為 NT$${calc.minPrice.toLocaleString()} ～ NT$${calc.maxPrice.toLocaleString()}。`
        );
      }

      const totalCost = calc.singlePrice * drawCount;
      const currentPoints = Number(userData.points || 0);
      if (currentPoints < totalCost) {
        throw new Error(
          `鑽石餘額不足！本次需 ${totalCost.toLocaleString()} 鑽，目前餘額 ${currentPoints.toLocaleString()} 鑽。`
        );
      }

      // 4. 處理既有許願能量是否已逾期
      const now = new Date();
      const rawEnergy = Number(userData.wishEnergy || 0);
      const prevExpDate: Date | null =
        userData.wishEnergyExpiresAt && typeof userData.wishEnergyExpiresAt.toDate === 'function'
          ? userData.wishEnergyExpiresAt.toDate()
          : null;

      let currentEnergy = Math.max(0, rawEnergy);
      let expiredEnergyAmount = 0;
      if (currentEnergy > 0 && prevExpDate && prevExpDate.getTime() < now.getTime()) {
        expiredEnergyAmount = currentEnergy;
        currentEnergy = 0;
      }

      // 5. 統一 B/C/D 共用池（不再依輕量/進階/頂級分檔，依賞別直接抽取）
      const bPool = activeShared.filter((i) => i.rewardTier === 'B');
      const cPool = activeShared.filter((i) => i.rewardTier === 'C');
      const dPool = activeShared.filter((i) => i.rewardTier === 'D');

      // 6. 執行 drawCount 次獨立抽卡
      const outcomes: WishDrawOutcomeItem[] = [];
      let totalEnergyGained = 0;
      const drawRef = db.collection('wish_draws').doc();
      const sharedStockDecrements = new Map<string, number>();

      for (let i = 0; i < drawCount; i++) {
        const uTier = fairRound.rng.float(1);
        const serialNumber = `${crypto.randomInt(1000, 10000)}`;
        const userCardRef = db.collection('users').doc(uid).collection('userCards').doc();

        // 可抽的 A 賞（排除同批連抽中已被抽乾庫存的卡）
        const availableACards = selectedCards.filter((c) => (stockMap.get(c.id) || 0) > 0);

        if (uTier < calc.probA && availableACards.length > 0) {
          const uCard = fairRound.rng.float(1);
          const wonCard = pickWeightedACard(availableACards, uCard);
          stockMap.set(wonCard.id, (stockMap.get(wonCard.id) || 1) - 1);

          tx.set(
            userCardRef,
            cleanFirestoreData({
              cardId: wonCard.id,
              name: wonCard.title,
              imageUrl: wonCard.imageUrl,
              backImageUrl: wonCard.backImageUrl || '',
              sellPrice: wonCard.value,
              buybackPoints: wonCard.buybackDiamonds || Math.round(wonCard.value * 0.7),
              userId: uid,
              category: wonCard.sport || '一般',
              rarity: 'legendary',
              tierCode: 'A',
              isFoil: true,
              isPoints: false,
              source: 'wish-pack',
              poolId: 'wish-pack',
              poolName: '許願自組卡包',
              serialNumber,
              createdAt: FieldValue.serverTimestamp(),
            })
          );

          outcomes.push({
            drawIndex: i + 1,
            tier: 'A',
            cardId: wonCard.id,
            userCardId: userCardRef.id,
            title: wonCard.title,
            imageUrl: wonCard.imageUrl,
            backImageUrl: wonCard.backImageUrl,
            value: wonCard.value,
            energyGained: 0,
            serialNumber,
          });
        } else {
          // 未中 A 賞 -> 判定 B / C / D 並累積許願能量
          const tier: 'B' | 'C' | 'D' =
            uTier < calc.probA + calc.probB
              ? 'B'
              : uTier < calc.probA + calc.probB + calc.probC
                ? 'C'
                : 'D';

          const pool = tier === 'B' ? bPool : tier === 'C' ? cPool : dPool;
          let picked: WishSharedPoolItem | null = null;
          if (tier === 'D') {
            // D 賞動態權重：單抽價越低，隨機球員普/特卡機率越高；抽中實體小卡時再依價值反比抽取（599 最低）
            const dPhysicalProb = computeDPhysicalCardProb(
              calc.singlePrice,
              calc.probD,
              sharedAvg.avgDValue,
              rtpConfig.lambdaD
            );
            const uD = fairRound.rng.float();
            if (pool.length > 0 && uD < dPhysicalProb) {
              picked = pickWeightedByInverseValue(pool, fairRound.rng.float());
              if (picked.stock > 0) {
                sharedStockDecrements.set(
                  picked.id,
                  (sharedStockDecrements.get(picked.id) || 0) + 1
                );
              }
            }
          } else if (pool.length > 0) {
            // B / C 賞全面採用價值反比權重抽取（單卡越貴機率越低，期望值精準鎖死調和均價）
            picked = pickWeightedByInverseValue(pool, fairRound.rng.float());
            if (picked.stock > 0) {
              sharedStockDecrements.set(
                picked.id,
                (sharedStockDecrements.get(picked.id) || 0) + 1
              );
            }
          }

          const prize = picked || pickFallbackPrize(tier, calc.singlePrice);
          const isDPoints = tier === 'D' && (prize.isPoints || !prize.imageUrl);

          tx.set(
            userCardRef,
            cleanFirestoreData({
              cardId: picked ? picked.id : `wish-${tier.toLowerCase()}-fallback`,
              name: prize.title,
              imageUrl: prize.imageUrl || '',
              backImageUrl: prize.backImageUrl || '',
              sellPrice: prize.value,
              buybackPoints: prize.buybackDiamonds ?? (tier === 'D' ? 10 : Math.round(prize.value * 0.7)),
              userId: uid,
              category: '抽賞',
              rarity: tier === 'B' ? 'rare' : tier === 'C' ? 'uncommon' : 'common',
              tierCode: tier,
              isFoil: tier === 'B',
              isPoints: Boolean(isDPoints),
              points: isDPoints ? (prize.points || 10) : 0,
              source: 'wish-pack',
              poolId: 'wish-pack',
              poolName: '許願自組卡包',
              serialNumber,
              createdAt: FieldValue.serverTimestamp(),
            })
          );

          totalEnergyGained = Math.round((totalEnergyGained + calc.energyPerMiss) * 100) / 100;

          outcomes.push({
            drawIndex: i + 1,
            tier,
            cardId: picked ? picked.id : `wish-${tier.toLowerCase()}-fallback`,
            userCardId: userCardRef.id,
            title: prize.title,
            imageUrl: prize.imageUrl || '',
            backImageUrl: prize.backImageUrl,
            value: prize.value,
            energyGained: calc.energyPerMiss,
            isPoints: Boolean(isDPoints),
            points: isDPoints ? (prize.points || 10) : 0,
            serialNumber,
          });
        }
      }

      // 7. 扣減 A 賞卡片庫存
      for (const card of selectedCards) {
        const nextStock = stockMap.get(card.id) ?? card.stock;
        if (nextStock !== card.stock) {
          tx.update(db.collection('wish_catalog').doc(card.id), {
            stock: Math.max(0, nextStock),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }

      // 8. 扣減有限庫存之共用池獎項
      sharedStockDecrements.forEach((dec, sharedId) => {
        tx.update(db.collection('wish_shared_pools').doc(sharedId), {
          stock: FieldValue.increment(-dec),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      // 9. 更新會員鑽石餘額、許願能量與 90 天滾動展延到期日
      const nextEnergy = Math.round((currentEnergy + totalEnergyGained) * 100) / 100;
      const nextExpiryDate = getNextEnergyExpiryDate(now);
      const nextPoints = currentPoints - totalCost;

      tx.update(
        userRef,
        cleanFirestoreData({
          points: nextPoints,
          totalSpent: Number(userData.totalSpent || 0) + totalCost,
          wishEnergy: nextEnergy,
          wishEnergyExpiresAt: Timestamp.fromDate(nextExpiryDate),
          wishEnergyExpiryNotifiedAt: null,
          wishSavedCardIds: rawCardIds,
        })
      );

      // 10. 寫入能量異動帳本（如有過期先記一筆 expire，再記 earn）
      if (expiredEnergyAmount > 0) {
        tx.set(db.collection('wish_energy_logs').doc(), {
          uid,
          type: 'expire',
          delta: -expiredEnergyAmount,
          balanceAfter: 0,
          note: '超過 90 天未抽卡，系統自動歸零過期能量',
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      if (totalEnergyGained > 0) {
        tx.set(db.collection('wish_energy_logs').doc(), {
          uid,
          type: 'earn',
          delta: totalEnergyGained,
          balanceAfter: nextEnergy,
          refDrawId: drawRef.id,
          note: `許願卡包 ${drawCount} 抽（單抽 ${calc.singlePrice} 鑽）累積能量`,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      // 11. 公開公平驗證提交 & 抽卡紀錄 & 交易紀錄
      const pfRound = commitFairRound(tx, fairRound, {
        outcomeType: 'pack',
        poolSize: selectedCards.length,
      });

      tx.set(
        drawRef,
        cleanFirestoreData({
          uid,
          selectedCardIds: rawCardIds,
          singlePrice: calc.singlePrice,
          drawCount,
          totalCost,
          priceTier: calc.priceTier,
          probA: calc.probA,
          totalEnergyGained,
          results: outcomes,
          provablyFair: pfRound,
          createdAt: FieldValue.serverTimestamp(),
        })
      );

      const primaryTitle =
        outcomes.find((o) => o.tier === 'A')?.title ||
        outcomes.find((o) => o.tier === 'B')?.title ||
        outcomes[0]?.title ||
        '許願卡包獎項';

      tx.set(
        db.collection('transactions').doc(),
        cleanFirestoreData({
          userId: uid,
          transactionType: 'Draw',
          section: 'wish-pack',
          currency: 'diamond',
          amount: -totalCost,
          details: `許願自組卡包 (${drawCount} 抽・單抽 ${calc.singlePrice} 鑽) - 獲得【${primaryTitle}】${
            drawCount > 1 ? `等共 ${drawCount} 張` : ''
          }${totalEnergyGained > 0 ? `・+${totalEnergyGained} 許願能量` : ''}`,
          cardName: primaryTitle,
          prizeNames: outcomes.map((o) => o.title),
          poolId: 'wish-pack',
          poolName: '許願自組卡包',
          serverVerified: true,
          provablyFair: pfRound,
          transactionDate: FieldValue.serverTimestamp(),
        })
      );

      return {
        drawId: drawRef.id,
        outcomes,
        totalCost,
        totalEnergyGained,
        nextPoints,
        wishEnergy: nextEnergy,
        wishEnergyExpiresAt: nextExpiryDate.toISOString(),
        provablyFair: pfRound,
      };
    });

    return NextResponse.json({
      success: true,
      ...txResult,
    });
  } catch (err: any) {
    console.error('[POST /api/wish-pack/draw] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '許願抽卡失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
