import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUserRequest } from '@/lib/server-auth';
import { getBonusMultiplier } from '@/lib/bonus-event';
import { computeStandardBuybackDiamonds } from '@/lib/wish-pack-math';

export const dynamic = 'force-dynamic';

const LEVEL_REBATE_RATES: Record<string, number> = {
  '新手收藏家': 0,
  '進階收藏家': 1,
  '資深收藏家': 1.5,
  '卡牌大師': 2,
  '殿堂級玩家': 4,
  '傳奇收藏家': 5,
  'P+卡神': 10,
};

function isRandomPlayerCardData(cardData: any, masterCard: any): boolean {
  const name = String(cardData?.name || masterCard?.name || '');
  const cardId = String(cardData?.cardId || '');
  const rarity = String(cardData?.rarity || '').toLowerCase();
  if (Boolean(cardData?.isPoints)) return true;
  if (cardId === 'random-player-card' || cardId.startsWith('random-player-') || cardId.startsWith('random_')) return true;
  if (name.includes('隨機球員')) return true;
  if (!masterCard && rarity === 'common' && cardData?.source === 'draw' && !cardData?.tierCode) {
    return name.includes('普') || name.includes('特');
  }
  return false;
}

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
    const mode = body.mode === 'random_count' ? 'random_count' : 'selected';
    const requestedIds: string[] = Array.isArray(body.userCardIds)
      ? Array.from(new Set(body.userCardIds.filter((id: any) => typeof id === 'string' && id.trim()).map((id: string) => id.trim())))
      : [];
    const requestedCount = Math.max(0, Math.min(100, Math.floor(Number(body.count || 0))));

    if (mode === 'selected' && requestedIds.length === 0) {
      return NextResponse.json({ success: false, error: '請先選擇要轉點的卡片。' }, { status: 400 });
    }
    if (mode === 'selected' && requestedIds.length > 50) {
      return NextResponse.json({ success: false, error: '單次最多可轉點 50 張卡片。' }, { status: 400 });
    }
    if (mode === 'random_count' && requestedCount <= 0) {
      return NextResponse.json({ success: false, error: '請輸入正確的普特卡轉點數量。' }, { status: 400 });
    }

    // 僅在回收具體卡片（selected 模式）時預讀 betting-items，避免隨機球員卡回收無意義全表掃描
    const bettingItemDocs = mode === 'selected'
      ? (await db.collection('betting-items').get()).docs
      : [];

    const result = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const sysConfigRef = db.collection('systemConfig').doc('main');
      const [userSnap, sysSnap] = await Promise.all([tx.get(userRef), tx.get(sysConfigRef)]);

      if (!userSnap.exists) {
        throw new Error('找不到會員資料。');
      }

      const userData = userSnap.data() || {};
      const sysData = sysSnap.exists ? (sysSnap.data() || {}) : {};
      const autoRelistBetting = sysData.bettingAutoRelistOnBuyBack !== false;
      const bonusMultiplier = getBonusMultiplier(sysData.bonusEvent, 'recycling');
      const userLevel = String(userData.userLevel || '新手收藏家');
      const customLevelBenefit = Array.isArray(sysData.levelBenefits)
        ? sysData.levelBenefits.find((b: any) => b?.level === userLevel)
        : null;
      const rebateRatePct =
        typeof customLevelBenefit?.cashbackRate === 'number' && Number.isFinite(customLevelBenefit.cashbackRate)
          ? customLevelBenefit.cashbackRate
          : typeof customLevelBenefit?.rebateRate === 'number' && Number.isFinite(customLevelBenefit.rebateRate)
            ? customLevelBenefit.rebateRate
            : (LEVEL_REBATE_RATES[userLevel] ?? 0);

      // 1. 取得要回收的 userCards 文件
      let targetUserCardSnaps: FirebaseFirestore.DocumentSnapshot[] = [];
      if (mode === 'selected') {
        const refs = requestedIds.map((id) => db.collection('users').doc(uid).collection('userCards').doc(id));
        const snaps = await Promise.all(refs.map((r) => tx.get(r)));
        targetUserCardSnaps = snaps.filter((s) => s.exists);
      } else {
        const allUserCardsSnap = await tx.get(db.collection('users').doc(uid).collection('userCards'));
        const randomDocs = allUserCardsSnap.docs.filter((d) => isRandomPlayerCardData(d.data(), null));
        targetUserCardSnaps = randomDocs.slice(0, requestedCount);
      }

      if (targetUserCardSnaps.length === 0) {
        throw new Error('所選卡片不存在或已完成轉點，請重新整理收藏庫。');
      }

      // 2. 預讀對應的 allCards 主檔以取得真實卡價（優先讀取 sourceCardId，兼容許願卡包與一番賞）
      const masterCardIds = Array.from(
        new Set(
          targetUserCardSnaps
            .map((s) => {
              const d = s.data();
              return (typeof d?.sourceCardId === 'string' && d.sourceCardId.trim()) ? d.sourceCardId.trim() : d?.cardId;
            })
            .filter(
              (cid): cid is string =>
                typeof cid === 'string' &&
                cid.trim().length > 0 &&
                cid !== 'random-player-card' &&
                !cid.startsWith('random-player-') &&
                !cid.startsWith('random_') &&
                !cid.startsWith('wish-')
            )
        )
      );
      const masterCardMap = new Map<string, any>();
      if (masterCardIds.length > 0) {
        const masterSnaps = await Promise.all(
          masterCardIds.map((cid) => tx.get(db.collection('allCards').doc(cid)))
        );
        masterSnaps.forEach((ms) => {
          if (ms.exists) masterCardMap.set(ms.id, ms.data());
        });
      }

      let totalDiamonds = 0;
      let totalPPoints = 0;
      const soldNames: string[] = [];
      const soldUserCardIds: string[] = [];
      const wishRelistRefs: { col: 'wish_catalog' | 'wish_shared_pools'; docId: string }[] = [];
      const releasedAllCardIds: string[] = [];
      // 合併對同一份 betting-items 文件的更新，避免每張卡重複寫入突破 Transaction 上限
      const bettingItemUpdates = new Map<
        string,
        { ref: FirebaseFirestore.DocumentReference; removeAll: Set<string>; removeSold: Set<string> }
      >();
      const queueBettingItemUpdate = (
        itemDoc: FirebaseFirestore.QueryDocumentSnapshot,
        cardId: string,
        opts: { removeAll?: boolean; removeSold?: boolean }
      ) => {
        let entry = bettingItemUpdates.get(itemDoc.id);
        if (!entry) {
          entry = { ref: itemDoc.ref, removeAll: new Set(), removeSold: new Set() };
          bettingItemUpdates.set(itemDoc.id, entry);
        }
        if (opts.removeAll) entry.removeAll.add(cardId);
        if (opts.removeSold) entry.removeSold.add(cardId);
      };

      const BETTING_SOURCES = new Set(['betting', 'bet', 'direct-buy']);

      for (const ucSnap of targetUserCardSnaps) {
        const uc = ucSnap.data() || {};
        if (uc.source === 'group-break') {
          continue; // 團拆限定卡不可轉點
        }
        if (uc.isRecycled || uc.redeemedAsPoints || uc.status === 'recycled') {
          continue; // 已回收卡片不可重複轉點
        }

        const resolvedMasterId =
          typeof uc.sourceCardId === 'string' && uc.sourceCardId.trim()
            ? uc.sourceCardId.trim()
            : typeof uc.cardId === 'string'
              ? uc.cardId.trim()
              : '';
        const master = resolvedMasterId ? masterCardMap.get(resolvedMasterId) : null;
        const isRandom = isRandomPlayerCardData(uc, master);

        let cardDiamonds = 0;
        let cardPPoints = 0;
        const rawPoints = Number(uc.points);

        if (Boolean(uc.isPoints) && Number.isFinite(rawPoints) && rawPoints > 50) {
          cardDiamonds = Math.max(0, Math.round(rawPoints));
          cardPPoints = 0;
        } else if (isRandom) {
          cardDiamonds =
            Number.isFinite(rawPoints) && rawPoints > 0 && rawPoints < 50
              ? Math.max(0, Math.round(rawPoints))
              : 40;
          cardPPoints = 0;
        } else {
          const masterPrice = Number(master?.sellPrice);
          const ucPrice = Number(uc.sellPrice);
          const basePrice =
            Number.isFinite(masterPrice) && masterPrice >= 0
              ? masterPrice
              : Number.isFinite(ucPrice) && ucPrice >= 0
                ? ucPrice
                : 10;
          const isWishPack = uc.source === 'wish-pack' || uc.source === 'wish-pack-redeem';
          const isGodPack = !isWishPack && Boolean(uc.isHybridBlindSpMode || uc.tierCode);
          const isBetting = typeof uc.source === 'string' && BETTING_SOURCES.has(uc.source);

          if (isWishPack) {
            // 許願卡包抽卡當下已依會員等級發放消費 P+ 回饋，全賞別回收統一依原始成本價 85 折鑽石，不重複發放 P+ 紅利
            cardDiamonds = Math.max(0, Math.round(basePrice * 0.85));
            cardPPoints = 0;
          } else if (isGodPack) {
            cardDiamonds = Math.max(0, Math.round(basePrice * 0.9));
            cardPPoints = Math.max(0, Math.round(basePrice * (rebateRatePct / 100) * (bonusMultiplier || 1)));
          } else if (isBetting) {
            cardDiamonds = Math.max(0, Math.round(basePrice * 0.9));
            cardPPoints = 0;
          } else {
            cardDiamonds = Math.max(0, Math.round(basePrice * 0.9));
            cardPPoints = 0;
          }
        }

        if (!Number.isFinite(cardDiamonds) || !Number.isFinite(cardPPoints)) {
          throw new Error('卡片估值資料異常，已中止轉點以保障資產安全。');
        }

        totalDiamonds += cardDiamonds;
        totalPPoints += cardPPoints;
        soldNames.push(String(master?.name || uc.name || '球員卡'));
        soldUserCardIds.push(ucSnap.id);

        // 刪除該張 userCard
        tx.delete(ucSnap.ref);

        // 若此卡為許願池抽出或紅利兌換的實體卡（非隨機普/特卡、非 fallback），排入許願池自動重新上架清單
        if (
          !isRandom &&
          (uc.source === 'wish-pack' || uc.source === 'wish-pack-redeem') &&
          typeof uc.cardId === 'string' &&
          uc.cardId.trim() &&
          !uc.cardId.startsWith('wish-')
        ) {
          const targetCol: 'wish_catalog' | 'wish_shared_pools' =
            uc.tierCode === 'A' ? 'wish_catalog' : 'wish_shared_pools';
          wishRelistRefs.push({ col: targetCol, docId: uc.cardId.trim() });
        }

        // 更新 allCards 狀態：買回後自動釋放為可自由調用，並保留買回記錄與履歷
        if (resolvedMasterId && master) {
          const masterCardRef = db.collection('allCards').doc(resolvedMasterId);
          const sellerName = String(userData?.username || userData?.displayName || '會員');
          const isBettingCard =
            (typeof uc.source === 'string' && BETTING_SOURCES.has(uc.source)) ||
            bettingItemDocs.some((d) => Array.isArray(d.data()?.allCardIds) && d.data().allCardIds.includes(resolvedMasterId));

          if (!(isBettingCard && autoRelistBetting)) {
            releasedAllCardIds.push(resolvedMasterId);
          }

          if (isBettingCard && autoRelistBetting) {
            tx.update(masterCardRef, {
              isSold: false,
              isRecycled: false,
              status: 'available',
              bettingSpinCount: 0,
              soldVia: FieldValue.delete(),
              buybackCount: FieldValue.increment(1),
              lastBuybackAt: FieldValue.serverTimestamp(),
              lastBuybackBy: uid,
              lastBuybackByName: sellerName,
              lastBuybackSource: 'betting-relist',
              lastBuybackDiamonds: cardDiamonds,
            });
            for (const itemDoc of bettingItemDocs) {
              const itemData = itemDoc.data();
              if (Array.isArray(itemData?.soldCardIds) && itemData.soldCardIds.includes(uc.cardId)) {
                queueBettingItemUpdate(itemDoc, uc.cardId, { removeSold: true });
              }
            }
          } else {
            tx.update(masterCardRef, {
              isSold: false,
              isRecycled: false,
              status: 'available',
              bettingSpinCount: 0,
              soldVia: FieldValue.delete(),
              buybackCount: FieldValue.increment(1),
              lastBuybackAt: FieldValue.serverTimestamp(),
              lastBuybackBy: uid,
              lastBuybackByName: sellerName,
              lastBuybackSource: uc.source || 'draw',
              lastBuybackDiamonds: cardDiamonds,
            });
            // 若為拼卡但關閉自動重上架，從拼卡清單中移除佔用，使其回到自由調用庫存
            if (isBettingCard) {
              for (const itemDoc of bettingItemDocs) {
                const itemData = itemDoc.data();
                const shouldRemoveAll = Array.isArray(itemData?.allCardIds) && itemData.allCardIds.includes(uc.cardId);
                const shouldRemoveSold = Array.isArray(itemData?.soldCardIds) && itemData.soldCardIds.includes(uc.cardId);
                if (shouldRemoveAll || shouldRemoveSold) {
                  queueBettingItemUpdate(itemDoc, uc.cardId, {
                    removeAll: shouldRemoveAll,
                    removeSold: shouldRemoveSold,
                  });
                }
              }
            }
          }

          // 寫入卡片賣回履歷
          tx.set(masterCardRef.collection('history').doc(), {
            type: 'player_recycle',
            actorId: uid,
            actorName: sellerName,
            source: uc.source || 'draw',
            diamonds: cardDiamonds,
            details: `玩家 ${sellerName} 將卡片賣回轉點，回收獲得 ${cardDiamonds.toLocaleString()} 鑽石（卡片已自動釋放回庫存）`,
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      }

      // 一次性套用合併後的 betting-items 更新
      for (const entry of bettingItemUpdates.values()) {
        const updates: Record<string, any> = {};
        if (entry.removeAll.size > 0) {
          updates.allCardIds = FieldValue.arrayRemove(...Array.from(entry.removeAll));
        }
        if (entry.removeSold.size > 0) {
          updates.soldCardIds = FieldValue.arrayRemove(...Array.from(entry.removeSold));
        }
        if (Object.keys(updates).length > 0) {
          tx.update(entry.ref, updates);
        }
      }

      if (soldUserCardIds.length === 0) {
        throw new Error('所選項目均為團拆限定，無法進行轉點。');
      }

      const finalDiamonds = Math.round(totalDiamonds);
      const finalPPoints = Math.round(totalPPoints);

      const userUpdates: Record<string, any> = {};
      if (finalDiamonds > 0) userUpdates.points = FieldValue.increment(finalDiamonds);
      if (finalPPoints > 0) userUpdates.bonusPoints = FieldValue.increment(finalPPoints);
      if (Object.keys(userUpdates).length > 0) {
        tx.update(userRef, userUpdates);
      }

      const summaryNames =
        mode === 'random_count'
          ? `隨機球員 普/特 卡 x ${soldUserCardIds.length}`
          : soldNames.slice(0, 10).join(', ') + (soldNames.length > 10 ? ` ...等 ${soldNames.length} 張` : '');

      if (finalDiamonds > 0) {
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'QuickSell',
          currency: 'diamond',
          amount: finalDiamonds,
          details:
            mode === 'random_count'
              ? `普特卡批量轉點 ${soldUserCardIds.length} 張 (獲得鑽石)。卡片內容: [${summaryNames}]`
              : `快速轉點 ${soldUserCardIds.length} 張卡片 (獲得鑽石)。卡片內容: [${summaryNames}]`,
          transactionDate: FieldValue.serverTimestamp(),
          section: 'admin',
        });
      }

      if (finalPPoints > 0) {
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'QuickSell',
          currency: 'p-point',
          amount: finalPPoints,
          details: `快速轉點 ${soldUserCardIds.length} 張卡片 (獲得紅利P點)。卡片內容: [${summaryNames}]`,
          transactionDate: FieldValue.serverTimestamp(),
          section: 'admin',
        });
      }

      return {
        diamonds: finalDiamonds,
        pPoints: finalPPoints,
        count: soldUserCardIds.length,
        soldUserCardIds,
        wishRelistRefs,
        releasedAllCardIds,
      };
    });

    // 賣回後自動重新上架回許願卡池（A / B / C / D 賞）：僅限未被其他進行中卡池調用的實體卡
    if (result.wishRelistRefs.length > 0 || result.releasedAllCardIds.length > 0) {
      try {
        const [poolsSnap, activeBettingSnap] = await Promise.all([
          db.collection('cardPools').select('cards', 'kujiTickets', 'lastPrizeCardId', 'lastPrizeClaimed', 'status').get().catch(() => null),
          db.collection('betting-items').select('allCardIds', 'soldCardIds').get().catch(() => null),
        ]);
        const occupiedInOtherPools = new Set<string>();
        poolsSnap?.docs.forEach((doc) => {
          const p = doc.data() || {};
          if (String(p.status || '').toLowerCase() === 'ended') return;
          if (Array.isArray(p.cards)) p.cards.forEach((c: any) => { if (c?.cardId && (c.quantity === undefined || Number(c.quantity) > 0)) occupiedInOtherPools.add(String(c.cardId)); });
          if (Array.isArray(p.kujiTickets)) p.kujiTickets.forEach((t: any) => { if (t?.cardId && !t.isDrawn) occupiedInOtherPools.add(String(t.cardId)); });
          if (p.lastPrizeCardId && !p.lastPrizeClaimed) occupiedInOtherPools.add(String(p.lastPrizeCardId));
        });
        activeBettingSnap?.docs.forEach((doc) => {
          const b = doc.data() || {};
          const soldSet = new Set(Array.isArray(b.soldCardIds) ? b.soldCardIds.map(String) : []);
          if (Array.isArray(b.allCardIds)) b.allCardIds.forEach((cid: any) => { const s = String(cid || ''); if (s && !soldSet.has(s)) occupiedInOtherPools.add(s); });
        });

        const relistBatch = db.batch();
        let relistOps = 0;

        // 1) 許願池抽出的卡賣回 -> 直接恢復該許願池卡片庫存與上架狀態，並同步釋放 allCards
        for (const item of result.wishRelistRefs) {
          const ref = db.collection(item.col).doc(item.docId);
          const snap = await ref.get();
          if (!snap.exists) continue;
          const d = snap.data() || {};
          const sid = typeof d.sourceCardId === 'string' ? d.sourceCardId.trim() : '';
          if (sid && occupiedInOtherPools.has(sid)) continue;

          const curStock = Number(d.stock ?? 0);
          relistBatch.update(ref, {
            stock: curStock === -1 ? -1 : Math.max(1, curStock + 1),
            isActive: true,
            updatedAt: FieldValue.serverTimestamp(),
          });
          relistOps++;

          if (sid) {
            // buybackCount 已於主 Transaction 內完成 +1，此處僅重置可售狀態，不重複累加
            relistBatch.update(db.collection('allCards').doc(sid), {
              isSold: false,
              isRecycled: false,
              status: 'available',
              soldVia: FieldValue.delete(),
              lastBuybackSource: 'wish-pack-relist',
            });
            relistOps++;
          }
        }

        // 2) 非許願池（如一番賞）抽出的卡賣回並釋放回 allCards -> 若未被他池佔用，自動重新上架／歸類進許願池 A/B/C/D 賞
        const uniqueReleased = Array.from(new Set(result.releasedAllCardIds)).filter((cid) => !occupiedInOtherPools.has(cid));
        if (uniqueReleased.length > 0) {
          const mapSport = (cat: string) => {
            const s = cat.toLowerCase();
            if (s.includes('籃') || s.includes('basket') || s.includes('nba')) return 'basketball';
            if (s.includes('棒') || s.includes('base') || s.includes('mlb')) return 'baseball';
            if (s.includes('足') || s.includes('soc') || s.includes('foot')) return 'soccer';
            if (s.includes('寶') || s.includes('poke') || s.includes('ptcg')) return 'pokemon';
            return 'other';
          };
          const sanitizeImg = (val: unknown) => {
            const s = typeof val === 'string' ? val.trim() : '';
            if (!s) return '';
            if (s.startsWith('data:') && s.length > 4096) return '';
            return s;
          };

          for (const cid of uniqueReleased) {
            const [catQ, shQ] = await Promise.all([
              db.collection('wish_catalog').where('sourceCardId', '==', cid).limit(1).get(),
              db.collection('wish_shared_pools').where('sourceCardId', '==', cid).limit(1).get(),
            ]);
            if (!catQ.empty) {
              relistBatch.update(catQ.docs[0].ref, {
                stock: 1,
                isActive: true,
                updatedAt: FieldValue.serverTimestamp(),
              });
              relistOps++;
            } else if (!shQ.empty) {
              relistBatch.update(shQ.docs[0].ref, {
                stock: 1,
                isActive: true,
                updatedAt: FieldValue.serverTimestamp(),
              });
              relistOps++;
            } else {
              const cardSnap = await db.collection('allCards').doc(cid).get();
              if (!cardSnap.exists) continue;
              const d = cardSnap.data() || {};
              const rawNum = Number(String(d.sellPrice ?? d.price ?? d.value ?? d.marketValue ?? 0).replace(/[^0-9.]/g, ''));
              const value = Number.isFinite(rawNum) && rawNum > 0 ? Math.round(rawNum) : 0;
              if (value <= 0 || value > 150000) continue;
              const sport = mapSport(String(d.category || d.sport || ''));
              const tier: 'A' | 'B' | 'C' | 'D' = value >= 8000 ? 'A' : value >= 3000 ? 'B' : value >= 600 ? 'C' : 'D';
              if (tier === 'A') {
                relistBatch.set(db.collection('wish_catalog').doc(), {
                  sourceCardId: cid,
                  title: String(d.name || d.title || '未命名卡片'),
                  sport,
                  imageUrl: sanitizeImg(d.imageUrl),
                  backImageUrl: sanitizeImg(d.backImageUrl),
                  value,
                  stock: 1,
                  buybackDiamonds: computeStandardBuybackDiamonds(value, 'A'),
                  isActive: true,
                  createdAt: FieldValue.serverTimestamp(),
                  updatedAt: FieldValue.serverTimestamp(),
                });
              } else {
                relistBatch.set(db.collection('wish_shared_pools').doc(), {
                  sourceCardId: cid,
                  priceTier: 'mid',
                  rewardTier: tier,
                  sport,
                  title: String(d.name || d.title || '未命名卡片'),
                  imageUrl: sanitizeImg(d.imageUrl),
                  backImageUrl: sanitizeImg(d.backImageUrl),
                  value,
                  stock: 1,
                  buybackDiamonds: computeStandardBuybackDiamonds(value, tier),
                  isActive: true,
                  isPoints: false,
                  points: 0,
                  createdAt: FieldValue.serverTimestamp(),
                  updatedAt: FieldValue.serverTimestamp(),
                });
              }
              relistOps++;
            }
          }
        }

        if (relistOps > 0) {
          await relistBatch.commit();
        }
      } catch (relistErr) {
        console.warn('[API /api/collection/recycle] 許願池自動重上架發生非致命錯誤:', relistErr);
      }
    }

    // 若被買回的實體卡屬於「合作寄售中」的卡片，自動累計回池循環次數（方案 A 循環 +2% 分紅依據）
    if (result.releasedAllCardIds && result.releasedAllCardIds.length > 0) {
      try {
        const uniqueReleased = Array.from(new Set(result.releasedAllCardIds));
        const consBatch = db.batch();
        let consOps = 0;
        for (let i = 0; i < uniqueReleased.length; i += 30) {
          const chunk = uniqueReleased.slice(i, i + 30);
          const consSnap = await db
            .collection('consignment_cards')
            .where('sourceCardId', 'in', chunk)
            .where('status', '==', 'active')
            .get();
          consSnap.docs.forEach((docSnap) => {
            consBatch.update(docSnap.ref, {
              recycleCount: FieldValue.increment(1),
              lastRecycledAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            consOps++;
          });
        }
        if (consOps > 0) {
          await consBatch.commit();
        }
      } catch (consErr) {
        console.warn('[API /api/collection/recycle] 寄售循環次數累計非致命錯誤:', consErr);
      }
    }

    return NextResponse.json({
      success: true,
      diamonds: result.diamonds,
      pPoints: result.pPoints,
      count: result.count,
      soldUserCardIds: result.soldUserCardIds,
    });
  } catch (error: any) {
    console.error('[API /api/collection/recycle] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '轉點失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
