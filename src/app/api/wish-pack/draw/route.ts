import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest, isValidDocId } from '@/lib/server-auth';
import { getMemberLevelRank } from '@/lib/daily-wheel';
import { prepareFairRound, commitFairRound } from '@/lib/fair-server';
import { cleanFirestoreData } from '@/lib/utils';
import { calculateMemberCashbackPPoints } from '@/lib/member-cashback';
import { extractAllCardFields, fetchActiveDrawPoolCardIds, fetchLiveAllCardsMap, mapAllCardSport } from '@/lib/wish-pack-sync';
import {
  WISH_PACK_CONFIG,
  WISH_PRICE_STEP,
  calculateAdvancedCustomPack,
  calculateBudgetBcdPack,
  calculateWishPackByPrice,
  computeDPhysicalCardProb,
  computeSharedPoolAverages,
  computeDisplayCardValue,
  computeStandardBuybackDiamonds,
  getWishDrawTotalCost,
  normalizeWishPackRtp,
  pickCardByCustomProbs,
  pickWeightedACard,
  pickWeightedByInverseValue,
  validateSelectedCards,
} from '@/lib/wish-pack-math';
import type {
  WishCatalogCard,
  WishDifficulty,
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
      buybackDiamonds: computeStandardBuybackDiamonds(val, 'B'),
      stock: -1,
    };
  }
  if (tier === 'C') {
    const val = Math.round(singlePrice * 1.25);
    return {
      title: `許願 C 賞・精選特卡（約 NT$${val.toLocaleString()}）`,
      imageUrl: '',
      value: val,
      buybackDiamonds: computeStandardBuybackDiamonds(val, 'C'),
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
    const difficulty: WishDifficulty =
      body.difficulty === 'beginner' || body.difficulty === 'advanced'
        ? body.difficulty
        : 'intermediate';

    // 全面支援 cardSpecs: [{ id, source: 'catalog'|'shared', probPct? }]，讓 A / B / C 賞在狙擊與必中對決皆可任意混搭
    const rawCardSpecs: Array<{ id: string; source: 'catalog' | 'shared'; probPct: number }> =
      Array.isArray(body.cardSpecs)
        ? body.cardSpecs
            .map((s: any) => ({
              id: String(s?.id || '').trim(),
              source: s?.source === 'shared' ? ('shared' as const) : ('catalog' as const),
              probPct: Math.round(Number(s?.probPct || 0)),
            }))
            .filter((s: any) => Boolean(s.id))
        : [];
    const uniqueCardSpecs = Array.from(
      new Map(rawCardSpecs.map((s) => [`${s.source}:${s.id}`, s])).values()
    );

    const rawCardIds: string[] =
      uniqueCardSpecs.length > 0
        ? uniqueCardSpecs.map((s) => s.id)
        : Array.isArray(body.cardIds)
        ? Array.from(new Set(body.cardIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
        : [];
    // 嚴格檢查卡片 ID 格式，防止 Firestore 路徑穿越
    if (rawCardIds.some((id) => !isValidDocId(id))) {
      return NextResponse.json(
        { success: false, error: '卡片 ID 格式無效。' },
        { status: 400 }
      );
    }
    // 嚴格防繞過：初級模式僅允許抽取共用池（B/C 賞），禁止透過 cardSpecs 指定 catalog (A 賞) 套取高命中公式
    if (difficulty === 'beginner' && uniqueCardSpecs.some((s) => s.source !== 'shared')) {
      return NextResponse.json(
        { success: false, error: '初級場僅限挑選 B 賞或 C 賞卡片，不可混入 A 賞。' },
        { status: 400 }
      );
    }
    const isBudgetBcdMode = false;
    const budgetSport = mapAllCardSport(body.budgetSport, 'basketball');
    const drawCount = Number(body.drawCount ?? 1);
    const requestedPrice = Math.round(Number(body.singlePrice ?? 0));
    if (difficulty !== 'advanced' && (!Number.isFinite(requestedPrice) || requestedPrice <= 0)) {
      return NextResponse.json(
        { success: false, error: '單抽金額格式無效。' },
        { status: 400 }
      );
    }

    if (difficulty === 'advanced' && drawCount !== 1) {
      return NextResponse.json(
        { success: false, error: '高級決戰場僅限單抽（1 抽）。' },
        { status: 400 }
      );
    }
    if (!ALLOWED_DRAW_COUNTS.has(drawCount)) {
      return NextResponse.json(
        { success: false, error: '抽數僅支援 1 抽、3 抽或 10 抽。' },
        { status: 400 }
      );
    }
    const maxAllowedCards =
      difficulty === 'beginner' ? WISH_PACK_CONFIG.BEGINNER_MAX_CARDS : WISH_PACK_CONFIG.MAX_CARDS;
    if (difficulty === 'beginner' && rawCardIds.length < 1) {
      return NextResponse.json(
        { success: false, error: '初級場請至少挑選 1 張 B 賞或 C 賞卡片。' },
        { status: 400 }
      );
    }
    if (difficulty === 'advanced' && uniqueCardSpecs.length < WISH_PACK_CONFIG.ADVANCED_MIN_CARDS) {
      return NextResponse.json(
        { success: false, error: `高級決戰場請至少選擇 ${WISH_PACK_CONFIG.ADVANCED_MIN_CARDS} 張卡片並配置 100% 機率。` },
        { status: 400 }
      );
    }
    if (difficulty === 'intermediate' && rawCardIds.length < 1) {
      return NextResponse.json(
        { success: false, error: '請至少選擇 1 張 A 賞卡片。' },
        { status: 400 }
      );
    }
    if (rawCardIds.length > maxAllowedCards) {
      return NextResponse.json(
        {
          success: false,
          error: `${difficulty === 'beginner' ? '初級場 B / C 賞' : '專屬目標池'}最多只能挑選 ${maxAllowedCards} 張卡片。`,
        },
        { status: 400 }
      );
    }

    // 預先讀取共用池清單、RTP 設定、全站會員等級回饋設定與活躍抽卡池佔用卡清單
    const [sharedSnap, rtpSnap, sysMainSnap, activeDrawPoolCardIds] = await Promise.all([
      db.collection('wish_shared_pools').where('isActive', '==', true).get(),
      db.collection('systemConfig').doc('wishPackRtp').get().catch(() => null),
      db.collection('systemConfig').doc('main').get().catch(() => null),
      fetchActiveDrawPoolCardIds(db),
    ]);
    const sysMainData = sysMainSnap?.exists ? (sysMainSnap.data() as any) : null;
    if (sysMainData?.featureFlags?.isDrawEnabled === false) {
      return NextResponse.json(
        { success: false, error: '抽卡系統維護升級中，請稍後再試。' },
        { status: 503 }
      );
    }
    const rtpConfig = normalizeWishPackRtp(rtpSnap?.exists ? (rtpSnap.data() as any) : null);
    const sharedSourceIds = sharedSnap.docs
      .map((doc) => String((doc.data() as any)?.sourceCardId || '').trim())
      .filter(Boolean);
    const liveSharedMap = await fetchLiveAllCardsMap(db, sharedSourceIds);

    const nowForReserve = Date.now();
    const allSharedItems: (WishSharedPoolItem & { reservedByUid?: string; rawCostValue?: number })[] = sharedSnap.docs.map((doc) => {
      const d = doc.data() || {};
      const sid = String(d.sourceCardId || '').trim();
      const live = sid ? liveSharedMap.get(sid) : undefined;
      const rawCostValue = live && live.exists ? live.value : Number(d.value || 0);
      const isPointsItem = Boolean(d.isPoints);
      const displayValue = isPointsItem ? rawCostValue : computeDisplayCardValue(rawCostValue);
      const resolvedStock = live ? (live.isSold || !live.exists ? 0 : Number(d.stock ?? 1)) : Number(d.stock ?? -1);
      const resMs =
        d.reservedUntil && typeof d.reservedUntil.toMillis === 'function'
          ? d.reservedUntil.toMillis()
          : d.reservedUntil && typeof d.reservedUntil.toDate === 'function'
          ? d.reservedUntil.toDate().getTime()
          : null;
      const isLockedByOther = Boolean(resMs && resMs > nowForReserve && d.reservedByUid && d.reservedByUid !== uid);
      const isOccupiedByDrawPool =
        !isPointsItem &&
        (activeDrawPoolCardIds.has(doc.id) || (sid ? activeDrawPoolCardIds.has(sid) : false));
      const resolvedSport = (live && live.exists ? live.sport : mapAllCardSport(d.sport, 'other')) as WishSharedPoolItem['sport'];
      const resolvedSubCat =
        resolvedSport === 'other'
          ? live && live.exists
            ? live.subCategory
            : undefined
          : undefined;
      return {
        id: doc.id,
        sourceCardId: sid || undefined,
        priceTier: d.priceTier || 'mid',
        rewardTier: d.rewardTier || 'D',
        sport: resolvedSport,
        ...(resolvedSubCat ? { subCategory: resolvedSubCat } : {}),
        title: live && live.exists ? live.title : String(d.title || '共用池獎項'),
        imageUrl: live && live.exists ? (live.imageUrl || String(d.imageUrl || '')) : String(d.imageUrl || ''),
        backImageUrl: (live && live.exists ? (live.backImageUrl || d.backImageUrl) : d.backImageUrl) || (sid ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sid)}&side=back` : undefined),
        value: displayValue,
        rawCostValue,
        buybackDiamonds: isPointsItem ? rawCostValue : computeStandardBuybackDiamonds(rawCostValue, d.rewardTier),
        stock: isLockedByOther || isOccupiedByDrawPool ? 0 : resolvedStock,
        isActive: Boolean(d.isActive),
        isPoints: Boolean(d.isPoints),
        points: Number(d.points || 0),
      };
    });

    const targetCollectionName = difficulty === 'beginner' ? 'wish_shared_pools' : 'wish_catalog';
    const difficultyLabel =
      difficulty === 'beginner' ? '初級小資場' : difficulty === 'advanced' ? '高級決戰場' : '中級經典場';

    const customProbMap: Record<string, number> = {};
    if (difficulty === 'advanced') {
      uniqueCardSpecs.forEach((s) => {
        customProbMap[s.id] = s.probPct;
      });
    }

    const txResult = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const cardMetaList: Array<{ id: string; col: 'wish_catalog' | 'wish_shared_pools' }> =
        uniqueCardSpecs.length > 0
          ? uniqueCardSpecs.map((s) => ({
              id: s.id,
              col: s.source === 'shared' ? 'wish_shared_pools' : 'wish_catalog',
            }))
          : rawCardIds.map((id) => ({
              id,
              col: targetCollectionName,
            }));
      const cardRefs = cardMetaList.map((m) => db.collection(m.col).doc(m.id));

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

      // 2. 驗證目標卡片上架與庫存狀態（並於交易內即時讀取 allCards 最新價格與售出狀態，嚴格依 sourceCardId 去重）
      const selectedCards: (WishCatalogCard & { rawCostValue?: number })[] = [];
      const stockMap = new Map<string, number>();
      const seenSelectedSourceIds = new Set<string>();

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
        const meta = cardMetaList[idx];
        const isFromShared = meta.col === 'wish_shared_pools';
        if (!snap.exists) {
          throw new Error(`所選${isFromShared ? '目標' : ' A 賞'}卡片已下架或不存在，請重新選擇。`);
        }
        const d = snap.data() || {};
        if (isFromShared) {
          if (d.rewardTier !== 'B' && d.rewardTier !== 'C') {
            throw new Error('共用池僅開放挑選 B 賞或 C 賞卡片加入目標池。');
          }
        }
        const cardTier: 'A' | 'B' | 'C' = isFromShared
          ? d.rewardTier === 'C'
            ? 'C'
            : 'B'
          : 'A';
        const live = sid
          ? extractAllCardFields(srcSnap && srcSnap.exists ? (srcSnap.data() as Record<string, any>) : undefined)
          : null;

        const liveTitle = live && live.exists ? live.title : String(d.title || '典藏卡片');
        const rawCostValue = live && live.exists ? live.value : Number(d.value || 0);
        const displayValue = computeDisplayCardValue(rawCostValue);
        const rawDocStock = d.stock === undefined || d.stock === null ? 1 : Number(d.stock);
        const stock = live ? (live.isSold || !live.exists ? 0 : Math.max(0, rawDocStock)) : Math.max(0, rawDocStock);

        if (!d.isActive || stock < 1) {
          throw new Error(`卡片「${liveTitle}」目前已售出或無庫存，請移除後再試。`);
        }
        if (activeDrawPoolCardIds.has(snap.id) || (sid && activeDrawPoolCardIds.has(sid))) {
          throw new Error(`卡片「${liveTitle}」目前已上架於一番賞卡池，不可於許願池重複抽取。`);
        }
        if (sid) {
          if (seenSelectedSourceIds.has(sid)) {
            throw new Error(`卡片「${liveTitle}」不可於同組配置中重複選取。`);
          }
          seenSelectedSourceIds.add(sid);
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
        const card: WishCatalogCard & { rawCostValue?: number } = {
          id: snap.id,
          sourceCardId: sid || undefined,
          sourceCollection: meta.col,
          rewardTier: cardTier,
          title: liveTitle,
          sport: (live && live.exists ? live.sport : mapAllCardSport(d.sport, 'other')) as WishCatalogCard['sport'],
          ...(live?.subCategory ? { subCategory: live.subCategory } : {}),
          imageUrl: live && live.exists ? (live.imageUrl || String(d.imageUrl || '')) : String(d.imageUrl || ''),
          backImageUrl: (live && live.exists ? (live.backImageUrl || d.backImageUrl) : d.backImageUrl) || (sid ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sid)}&side=back` : undefined),
          value: displayValue,
          rawCostValue,
          stock,
          buybackDiamonds: computeStandardBuybackDiamonds(rawCostValue, cardTier),
          isActive: true,
        };
        selectedCards.push(card);
        stockMap.set(card.id, stock);
      }

      if (!isBudgetBcdMode) {
        const validCheck = validateSelectedCards(selectedCards, difficulty);
        if (!validCheck.ok) {
          throw new Error(validCheck.error || '目標池設定不合法');
        }
      }

      // 2.5 強制檢查目標卡同主分類（籃球 / 足球 / 棒球 / 其他；「其他」內所有細類可自由混搭）
      const lockedSport = isBudgetBcdMode ? budgetSport : selectedCards[0].sport;
      if (!isBudgetBcdMode && selectedCards.some((c) => c.sport !== lockedSport)) {
        throw new Error('專屬目標池僅能挑選同一主分類（籃球／足球／棒球／其他），不可跨主分類混搭！');
      }

      // 3. 依所選主分類過濾 B/C/D 共用池 & 伺服器端重算合法單抽價與動態機率（絕不信任前端數值）
      const activeShared = allSharedItems.filter(
        (item) => (item.stock === -1 || item.stock > 0) && mapAllCardSport(item.sport, 'other') === lockedSport
      );
      const sharedAvg = computeSharedPoolAverages(activeShared);
      const calc =
        difficulty === 'advanced'
          ? calculateAdvancedCustomPack(selectedCards, customProbMap, WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP)
          : isBudgetBcdMode
          ? calculateBudgetBcdPack(requestedPrice, sharedAvg, rtpConfig)
          : calculateWishPackByPrice(selectedCards, requestedPrice, sharedAvg, rtpConfig, difficulty);
      if (difficulty !== 'advanced' && (requestedPrice < calc.minPrice || requestedPrice > calc.maxPrice)) {
        throw new Error(
          `此組合的合法單抽金額為 NT$${calc.minPrice.toLocaleString()} ～ NT$${calc.maxPrice.toLocaleString()}。`
        );
      }
      if (difficulty !== 'advanced' && requestedPrice % WISH_PRICE_STEP !== 0) {
        throw new Error(`單抽金額須為 ${WISH_PRICE_STEP} 鑽的倍數。`);
      }
      if (difficulty === 'advanced' && requestedPrice > 0 && Math.abs(requestedPrice - calc.singlePrice) > 1) {
        throw new Error(
          `卡片最新行情已調整（目前單抽 ${calc.singlePrice.toLocaleString()} 鑽），請確認最新金額後再點擊開抽。`
        );
      }

      const totalCost = getWishDrawTotalCost(calc.singlePrice, drawCount);
      const currentPoints = Number(userData.points ?? 0);
      if (!Number.isFinite(currentPoints) || !Number.isFinite(totalCost) || totalCost <= 0 || currentPoints < totalCost) {
        throw new Error(
          `鑽石餘額不足！本次需 ${totalCost.toLocaleString()} 鑽，目前餘額 ${Number.isFinite(currentPoints) ? currentPoints.toLocaleString() : '0'} 鑽。`
        );
      }

      // 4. 統一 B/C/D 共用池（同時依 doc.id 與 sourceCardId 排除已放入自選目標池的卡片，防止同批雙重抽中同一張實體卡）
      const selectedTargetIdSet = new Set(selectedCards.map((c) => c.id));
      const selectedTargetSourceSet = new Set(selectedCards.map((c) => c.sourceCardId).filter(Boolean));
      const isExcludedFromShared = (i: WishSharedPoolItem) =>
        selectedTargetIdSet.has(i.id) || (Boolean(i.sourceCardId) && selectedTargetSourceSet.has(i.sourceCardId));
      const bPool = activeShared.filter((i) => i.rewardTier === 'B' && !isExcludedFromShared(i));
      const cPool = activeShared.filter((i) => i.rewardTier === 'C' && !isExcludedFromShared(i));
      const dPool = activeShared.filter((i) => i.rewardTier === 'D' && !isExcludedFromShared(i));

      // 5. 先完成所有抽選演算（暫存待寫入卡片），再進行交易內共用池即時庫存驗證，嚴格遵守 Firestore 先讀後寫規則
      const outcomes: WishDrawOutcomeItem[] = [];
      const pendingUserCards: { ref: FirebaseFirestore.DocumentReference; data: Record<string, any> }[] = [];
      const pendingImageHydrations: { outcomeIdx: number; userCardId: string; sourceCardId: string }[] = [];
      let totalEnergyGained = 0;
      const drawRef = db.collection('wish_draws').doc();
      const sharedStockMap = new Map<string, number>();
      const sharedItemById = new Map<string, WishSharedPoolItem>();
      activeShared.forEach((item) => {
        sharedStockMap.set(item.id, item.stock);
        sharedItemById.set(item.id, item);
      });
      const sharedStockDecrements = new Map<string, number>();
      let stoppedEarlyReason: 'ALL_TARGET_WON' | null = null;

      for (let i = 0; i < drawCount; i++) {
        // 可抽的目標卡（初級為自選 B 賞；中/高級為自選 A 賞，排除同批連抽已被抽乾庫存的卡）
        const availableTargetCards = selectedCards.filter((c) => (stockMap.get(c.id) || 0) > 0);
        if (!isBudgetBcdMode && availableTargetCards.length === 0) {
          // 目標大獎已全部抱走：提前中斷剩餘抽數，未執行抽數絕不扣鑽（防止高級場剩餘抽數全變 D 賞被扣全額）
          stoppedEarlyReason = 'ALL_TARGET_WON';
          break;
        }

        const uTier = fairRound.rng.float(1);
        const serialNumber = `${crypto.randomInt(1000, 10000)}`;
        const userCardRef = db.collection('users').doc(uid).collection('userCards').doc();

        const targetProb = difficulty === 'beginner' ? calc.probB : calc.probA;

        if (difficulty === 'advanced') {
          // 必中對決：從池內自選實體卡（A / B / C 賞任意混搭）依玩家自訂機率表開獎
          const uCard = fairRound.rng.float(1);
          const wonCard = pickCardByCustomProbs(availableTargetCards, customProbMap, uCard);
          const wonTier: 'A' | 'B' | 'C' =
            wonCard.rewardTier === 'C' ? 'C' : wonCard.rewardTier === 'B' ? 'B' : 'A';
          stockMap.set(wonCard.id, (stockMap.get(wonCard.id) || 1) - 1);

          pendingUserCards.push({
            ref: userCardRef,
            data: cleanFirestoreData({
              cardId: wonCard.id,
              sourceCardId: wonCard.sourceCardId || undefined,
              name: wonCard.title,
              imageUrl: wonCard.imageUrl,
              backImageUrl: wonCard.backImageUrl || '',
              sellPrice: wonCard.rawCostValue ?? wonCard.value,
              buybackPoints: wonCard.buybackDiamonds || computeStandardBuybackDiamonds(wonCard.rawCostValue ?? wonCard.value, wonTier),
              userId: uid,
              category: wonCard.sport || '一般',
              rarity: wonTier === 'A' ? 'legendary' : 'rare',
              tierCode: wonTier,
              isFoil: true,
              isPoints: false,
              source: 'wish-pack',
              poolId: 'wish-pack',
              poolName: `許願自組卡包・${difficultyLabel}`,
              serialNumber,
              createdAt: FieldValue.serverTimestamp(),
            }),
          });

          outcomes.push({
            drawIndex: i + 1,
            tier: wonTier,
            cardId: wonCard.id,
            userCardId: userCardRef.id,
            title: wonCard.title,
            imageUrl: wonCard.imageUrl,
            backImageUrl: wonCard.backImageUrl,
            value: wonCard.value,
            energyGained: 0,
            serialNumber,
          });
        } else if (uTier < targetProb && availableTargetCards.length > 0) {
          const uCard = fairRound.rng.float(1);
          const wonCard = pickWeightedACard(availableTargetCards, uCard);
          const wonTierCode: 'A' | 'B' | 'C' = wonCard.rewardTier || (difficulty === 'beginner' ? 'B' : 'A');
          stockMap.set(wonCard.id, (stockMap.get(wonCard.id) || 1) - 1);

          pendingUserCards.push({
            ref: userCardRef,
            data: cleanFirestoreData({
              cardId: wonCard.id,
              sourceCardId: wonCard.sourceCardId || undefined,
              sourceCollection: wonCard.sourceCollection || targetCollectionName,
              name: wonCard.title,
              imageUrl: wonCard.imageUrl,
              backImageUrl: wonCard.backImageUrl || '',
              sellPrice: wonCard.rawCostValue ?? wonCard.value,
              buybackPoints: wonCard.buybackDiamonds || computeStandardBuybackDiamonds(wonCard.rawCostValue ?? wonCard.value, wonTierCode),
              userId: uid,
              category: wonCard.sport || '一般',
              rarity: wonTierCode === 'A' ? 'legendary' : wonTierCode === 'B' ? 'rare' : 'uncommon',
              tierCode: wonTierCode,
              isFoil: wonTierCode !== 'C',
              isPoints: false,
              source: 'wish-pack',
              poolId: 'wish-pack',
              poolName: `許願自組卡包・${difficultyLabel}`,
              serialNumber,
              createdAt: FieldValue.serverTimestamp(),
            }),
          });

          outcomes.push({
            drawIndex: i + 1,
            tier: wonTierCode,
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
          // 未中目標大獎 -> 依難度判定副獎：
          // - 初級：純留實體 D 賞保底（自選已涵蓋 B＋C，不重複開副獎 C 賞）
          // - 中級：B / C / D
          let tier: 'B' | 'C' | 'D';
          if (difficulty === 'beginner') {
            tier = 'D';
          } else {
            tier =
              uTier < calc.probA + calc.probB
                ? 'B'
                : uTier < calc.probA + calc.probB + calc.probC
                  ? 'C'
                  : 'D';
          }

          // 即時過濾同批連抽尚未被抽乾的共用池卡片（無限庫存 -1 或剩餘 > 0）；「其他」池若目標卡全屬同子分類，優先從同子分類抽選
          const rawPool = tier === 'B' ? bPool : tier === 'C' ? cPool : dPool;
          const basePool = rawPool.filter((item) => {
            const rem = sharedStockMap.get(item.id) ?? item.stock;
            return rem === -1 || rem > 0;
          });
          const targetSubCat =
            lockedSport === 'other' &&
            selectedCards.length > 0 &&
            selectedCards[0].subCategory &&
            selectedCards.every((c) => c.subCategory === selectedCards[0].subCategory)
              ? selectedCards[0].subCategory
              : undefined;
          const subMatchedPool = targetSubCat
            ? basePool.filter((item) => item.subCategory === targetSubCat)
            : [];
          const pool = subMatchedPool.length > 0 ? subMatchedPool : basePool;
          let picked: WishSharedPoolItem | null = null;
          if (tier === 'D') {
            // D 賞動態權重：單抽價越低，隨機球員普/特卡機率越高；抽中實體小卡時再依價值反比抽取（599 最低）
            const dLambda = rtpConfig.lambdaD;
            const dPhysicalProb = computeDPhysicalCardProb(
              calc.singlePrice,
              calc.probD,
              sharedAvg.avgDValue,
              dLambda,
              rtpConfig.enableRandomFillerCards !== false
            );
            const uD = fairRound.rng.float();
            if (pool.length > 0 && uD < dPhysicalProb) {
              picked = pickWeightedByInverseValue(pool, fairRound.rng.float());
              const curRem = sharedStockMap.get(picked.id) ?? picked.stock;
              if (curRem > 0) {
                sharedStockMap.set(picked.id, curRem - 1);
                sharedStockDecrements.set(
                  picked.id,
                  (sharedStockDecrements.get(picked.id) || 0) + 1
                );
              }
            }
          } else if (pool.length > 0) {
            // B / C 賞全面採用價值反比權重抽取（單卡越貴機率越低，期望值精準鎖死調和均價）
            picked = pickWeightedByInverseValue(pool, fairRound.rng.float());
            const curRem = sharedStockMap.get(picked.id) ?? picked.stock;
            if (curRem > 0) {
              sharedStockMap.set(picked.id, curRem - 1);
              sharedStockDecrements.set(
                picked.id,
                (sharedStockDecrements.get(picked.id) || 0) + 1
              );
            }
          }

          const prize = picked || pickFallbackPrize(tier, calc.singlePrice);
          const isDPoints = tier === 'D' && (!picked || Boolean(prize.isPoints));

          pendingUserCards.push({
            ref: userCardRef,
            data: cleanFirestoreData({
              cardId: picked ? picked.id : `wish-${tier.toLowerCase()}-fallback`,
              sourceCardId: picked?.sourceCardId || undefined,
              name: prize.title,
              imageUrl: prize.imageUrl || '',
              backImageUrl: prize.backImageUrl || '',
              sellPrice: (prize as any).rawCostValue ?? prize.value,
              buybackPoints: isDPoints ? (prize.points || 10) : (prize.buybackDiamonds ?? computeStandardBuybackDiamonds((prize as any).rawCostValue ?? prize.value, tier)),
              userId: uid,
              category: '抽賞',
              rarity: tier === 'B' ? 'rare' : tier === 'C' ? 'uncommon' : 'common',
              tierCode: tier,
              isFoil: tier === 'B',
              isPoints: Boolean(isDPoints),
              points: isDPoints ? (prize.points || 10) : 0,
              source: 'wish-pack',
              poolId: 'wish-pack',
              poolName: `許願自組卡包・${difficultyLabel}`,
              serialNumber,
              createdAt: FieldValue.serverTimestamp(),
            }),
          });

          totalEnergyGained = Math.round((totalEnergyGained + calc.energyPerMiss) * 100) / 100;

          const outIdx = outcomes.length;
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
          if (!isDPoints && picked?.sourceCardId && !prize.imageUrl) {
            pendingImageHydrations.push({
              outcomeIdx: outIdx,
              userCardId: userCardRef.id,
              sourceCardId: picked.sourceCardId,
            });
          }
        }
      }

      // 6. 交易內即時驗證所有被抽中之限量共用池卡片（嚴防併發 TOCTOU 一卡雙賣）
      const liveSharedStockMap = new Map<string, number>();
      if (sharedStockDecrements.size > 0) {
        const decIds = Array.from(sharedStockDecrements.keys());
        const sharedSnaps = await Promise.all(
          decIds.map((id) => tx.get(db.collection('wish_shared_pools').doc(id)))
        );
        const srcIdsToCheck: string[] = [];
        decIds.forEach((id, idx) => {
          const snap = sharedSnaps[idx];
          const dec = sharedStockDecrements.get(id) || 0;
          if (!snap.exists) {
            throw new Error('部分限量副獎剛被其他藏家抽走，請重新點擊開抽！');
          }
          const sd = snap.data() || {};
          const curStock = Number(sd.stock ?? 0);
          const sharedResUntilMs =
            sd.reservedUntil && typeof sd.reservedUntil.toMillis === 'function'
              ? sd.reservedUntil.toMillis()
              : sd.reservedUntil && typeof sd.reservedUntil.toDate === 'function'
              ? sd.reservedUntil.toDate().getTime()
              : null;
          if (sharedResUntilMs && sharedResUntilMs > Date.now() && sd.reservedByUid && sd.reservedByUid !== uid) {
            throw new Error('部分限量副獎剛被其他藏家衝刺鎖定中，請重新點擊開抽！');
          }
          if (!sd.isActive || (curStock !== -1 && curStock < dec)) {
            throw new Error('部分限量副獎剛被其他藏家抽走，請重新點擊開抽！');
          }
          liveSharedStockMap.set(id, curStock);
          const sid = String(sd.sourceCardId || '').trim();
          if (sid) srcIdsToCheck.push(sid);
        });
        if (srcIdsToCheck.length > 0) {
          const uniqueSrcIds = Array.from(new Set(srcIdsToCheck));
          const srcSnaps = await Promise.all(
            uniqueSrcIds.map((sid) => tx.get(db.collection('allCards').doc(sid)))
          );
          srcSnaps.forEach((s) => {
            const d = s.exists ? (s.data() || {}) : null;
            if (!d || d.isSold === true || d.status === 'sold') {
              throw new Error('部分限量副獎剛被其他藏家抽走，請重新點擊開抽！');
            }
          });
        }
      }

      // 6.1 若本輪抽完後所有目標卡庫存皆已歸零（包含單抽或最後一抽中 1 張庫存目標卡），亦標記 ALL_TARGET_WON 避免前端再抽報 400
      if (!isBudgetBcdMode && selectedCards.length > 0 && selectedCards.every((c) => (stockMap.get(c.id) || 0) <= 0)) {
        stoppedEarlyReason = 'ALL_TARGET_WON';
      }

      // 依實際執行抽數計算最終扣款（若提前抱走全部大獎，未執行抽數絕不扣款）
      const actualDrawCount = outcomes.length;
      const actualTotalCost = getWishDrawTotalCost(calc.singlePrice, actualDrawCount);

      // 6.5 正式寫入所有抽中卡片至玩家收藏庫
      for (const entry of pendingUserCards) {
        tx.set(entry.ref, entry.data);
      }

      // 7. 扣減目標卡片庫存（依各自所屬集合 wish_catalog / wish_shared_pools 精準寫回，並同步標記 allCards 售出）
      const wonTargetCardIds = new Set<string>();
      for (const card of selectedCards) {
        const nextStock = Math.max(0, stockMap.get(card.id) ?? card.stock);
        if (nextStock !== card.stock) {
          wonTargetCardIds.add(card.id);
          const colName = card.sourceCollection || targetCollectionName;
          tx.update(db.collection(colName).doc(card.id), {
            stock: nextStock,
            ...(nextStock <= 0 ? { reservedByUid: null, reservedUntil: null } : {}),
            updatedAt: FieldValue.serverTimestamp(),
          });
          if (card.sourceCardId) {
            tx.update(db.collection('allCards').doc(card.sourceCardId), {
              isSold: true,
              isRecycled: false,
              status: 'sold',
              soldVia: 'wish-pack',
              soldBy: uid,
              soldAt: FieldValue.serverTimestamp(),
            });
          }
        }
      }

      // 8. 扣減有限庫存之共用池獎項（採用交易內剛讀取的 liveStock，嚴防覆蓋與 -1 突變）
      sharedStockDecrements.forEach((dec, sharedId) => {
        const item = sharedItemById.get(sharedId);
        const liveStock = liveSharedStockMap.get(sharedId) ?? item?.stock ?? 0;
        if (!item || liveStock === -1) return;
        const nextStock = Math.max(0, liveStock - dec);
        tx.update(db.collection('wish_shared_pools').doc(sharedId), {
          stock: nextStock,
          ...(nextStock <= 0 ? { reservedByUid: null, reservedUntil: null } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (item.sourceCardId) {
          tx.update(db.collection('allCards').doc(item.sourceCardId), {
            isSold: true,
            isRecycled: false,
            status: 'sold',
            soldVia: 'wish-pack',
            soldBy: uid,
            soldAt: FieldValue.serverTimestamp(),
          });
        }
      });

      // 9. 更新會員鑽石餘額、會員等級與全站統一會員消費 P+ 回饋（完整包含進階收藏家，絕不降級）
      const nextSpent = Number(userData.totalSpent || 0) + actualTotalCost;
      const defaultLevels = [
        { level: '新手收藏家', threshold: 0 },
        { level: '進階收藏家', threshold: 15000 },
        { level: '資深收藏家', threshold: 50000 },
        { level: '卡牌大師', threshold: 100000 },
        { level: '殿堂級玩家', threshold: 500000 },
        { level: '傳奇收藏家', threshold: 1000000 },
        { level: 'P+卡神', threshold: 2000000 },
      ];
      const sysBenefits = sysMainData?.levelBenefits;
      const validNames = defaultLevels.map((l) => l.level);
      const levels = Array.isArray(sysBenefits) && sysBenefits.length > 0 ? sysBenefits : defaultLevels;
      const matchedLevel = [...levels]
        .filter((l: any) => validNames.includes(l.level))
        .sort((a: any, b: any) => Number(b.threshold || 0) - Number(a.threshold || 0))
        .find((l: any) => nextSpent >= Number(l.threshold || 0));
      const candidateLevel = matchedLevel ? matchedLevel.level : defaultLevels[0].level;
      const currentLevel = String(userData.userLevel || defaultLevels[0].level);
      const nextLevel =
        getMemberLevelRank(candidateLevel) >= getMemberLevelRank(currentLevel)
          ? candidateLevel
          : currentLevel;

      // 高級決戰場採 85% 超高返獎率，不另發會員 P+ 紅利（仍正常累計消費升級會員等級）
      const cb =
        difficulty === 'advanced'
          ? { cashbackPoints: 0, cashbackRate: 0 }
          : calculateMemberCashbackPPoints(actualTotalCost, nextLevel, sysMainData);
      const memberCashbackPPoints = cb.cashbackPoints;
      const memberCashbackRate = cb.cashbackRate;
      const finalBonusGained = Math.floor(totalEnergyGained + memberCashbackPPoints);

      const nextBonusPoints = Math.floor(Number(userData.bonusPoints || 0) + finalBonusGained);
      const nextPoints = currentPoints - actualTotalCost;

      // 若玩家剛抽走了自己鎖定中的卡片，立即解除使用者鎖定狀態以便鎖下一張
      const userReservedId = String(userData.wishReservedCardId || '');
      const shouldReleaseUserLock = Boolean(userReservedId && wonTargetCardIds.has(userReservedId));

      tx.update(
        userRef,
        cleanFirestoreData({
          points: nextPoints,
          totalSpent: nextSpent,
          userLevel: nextLevel,
          bonusPoints: nextBonusPoints,
          totalBonusEarned: Number(userData.totalBonusEarned || 0) + finalBonusGained,
          wishSavedCardIds: rawCardIds,
          ...(shouldReleaseUserLock ? { wishReservedCardId: null, wishReservedUntil: null } : {}),
        })
      );

      // 10. 寫入會員消費 P+ 紅利回饋紀錄
      if (memberCashbackPPoints > 0) {
        tx.set(
          db.collection('transactions').doc(),
          cleanFirestoreData({
            userId: uid,
            transactionType: 'Reward',
            section: 'wish-pack',
            currency: 'p-point',
            amount: memberCashbackPPoints,
            details: `【會員消費回饋 ${memberCashbackRate}%】許願卡包消費 ${actualTotalCost.toLocaleString()} 鑽，回饋 +${memberCashbackPPoints.toLocaleString()} P+`,
            poolId: 'wish-pack',
            poolName: `許願自組卡包・${difficultyLabel}`,
            serverVerified: true,
            transactionDate: FieldValue.serverTimestamp(),
          })
        );
      }
      if (finalBonusGained > 0) {
        tx.set(db.collection('wish_energy_logs').doc(), {
          uid,
          type: 'earn',
          delta: finalBonusGained,
          balanceAfter: nextBonusPoints,
          refDrawId: drawRef.id,
          note: `許願卡包 ${actualDrawCount} 抽（${nextLevel} 會員回饋 ${memberCashbackRate}%）回饋 P+ 紅利`,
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
          difficulty,
          selectedCardIds: rawCardIds,
          singlePrice: calc.singlePrice,
          drawCount: actualDrawCount,
          requestedDrawCount: drawCount,
          totalCost: actualTotalCost,
          stoppedEarlyReason,
          priceTier: calc.priceTier,
          probA: calc.probA,
          probB: calc.probB,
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

      const totalRawIssuedValue = pendingUserCards.reduce(
        (sum, item) => sum + (item.data.isPoints ? Number(item.data.points || 0) : Number(item.data.sellPrice || 0)),
        0
      );

      tx.set(
        db.collection('transactions').doc(),
        cleanFirestoreData({
          userId: uid,
          transactionType: 'Draw',
          section: 'wish-pack',
          currency: 'diamond',
          amount: -actualTotalCost,
          issuedValue: totalRawIssuedValue,
          details: `許願自組卡包・${difficultyLabel} (${actualDrawCount} 抽・單抽 ${calc.singlePrice} 鑽) - 獲得【${primaryTitle}】${
            actualDrawCount > 1 ? `等共 ${actualDrawCount} 張` : ''
          }${stoppedEarlyReason === 'ALL_TARGET_WON' ? '（目標大獎全數抱走提前結算）' : ''}`,
          cardName: primaryTitle,
          prizeNames: outcomes.map((o) => o.title),
          poolId: 'wish-pack',
          poolName: `許願自組卡包・${difficultyLabel}`,
          serverVerified: true,
          provablyFair: pfRound,
          transactionDate: FieldValue.serverTimestamp(),
        })
      );

      const cardProbRecord: Record<string, number> = {};
      if (difficulty === 'advanced') {
        selectedCards.forEach((c) => {
          const pct = Number(customProbMap[c.id] || 0);
          if (pct > 0) cardProbRecord[c.id] = pct / 100;
        });
      } else if (Array.isArray(calc.cards)) {
        calc.cards.forEach((cp) => {
          if (cp.cardId && cp.probability > 0) cardProbRecord[cp.cardId] = cp.probability;
        });
      }

      const winnerName =
        String(userData.username || userData.displayName || '').trim() || '神秘藏家';

      return {
        drawId: drawRef.id,
        outcomes,
        pendingImageHydrations,
        winnerName,
        singlePrice: calc.singlePrice,
        difficultyLabel,
        probA: calc.probA,
        probB: calc.probB,
        cardProbRecord,
        totalCost: actualTotalCost,
        actualDrawCount,
        stoppedEarlyReason,
        totalEnergyGained: finalBonusGained,
        nextPoints,
        wishEnergy: nextBonusPoints,
        bonusPoints: nextBonusPoints,
        wishEnergyExpiresAt: null,
        provablyFair: pfRound,
      };
    });

    // 針對抽中但圖片存在 allCards 的實體 B/C/D 賞卡片，即時補齊圖片並同步寫回收藏庫 userCards
    const {
      pendingImageHydrations,
      winnerName,
      singlePrice: finalSinglePrice,
      difficultyLabel: finalDifficultyLabel,
      probA: finalProbA,
      probB: finalProbB,
      cardProbRecord,
      ...publicResult
    } = txResult;
    if (pendingImageHydrations.length > 0) {
      try {
        const uniqueSrcIds = Array.from(new Set(pendingImageHydrations.map((h) => h.sourceCardId)));
        const srcSnaps = await db.getAll(...uniqueSrcIds.map((id) => db.collection('allCards').doc(id)));
        const imgBySrcId = new Map<string, { imageUrl: string; backImageUrl: string }>();
        srcSnaps.forEach((s) => {
          if (!s.exists) return;
          const d = s.data() || {};
          const img = typeof d.imageUrl === 'string' ? d.imageUrl.trim() : '';
          const back = typeof d.backImageUrl === 'string' ? d.backImageUrl.trim() : '';
          if (img || back) imgBySrcId.set(s.id, { imageUrl: img, backImageUrl: back });
        });

        const imgBatch = db.batch();
        let hasPatch = false;
        for (const h of pendingImageHydrations) {
          const found = imgBySrcId.get(h.sourceCardId);
          if (!found) continue;
          if (found.imageUrl) publicResult.outcomes[h.outcomeIdx].imageUrl = found.imageUrl;
          if (found.backImageUrl) publicResult.outcomes[h.outcomeIdx].backImageUrl = found.backImageUrl;
          imgBatch.update(
            db.collection('users').doc(uid).collection('userCards').doc(h.userCardId),
            cleanFirestoreData({
              imageUrl: found.imageUrl || '',
              backImageUrl: found.backImageUrl || '',
            })
          );
          hasPatch = true;
        }
        if (hasPatch) await imgBatch.commit();
      } catch (hydrateErr) {
        console.warn('[POST /api/wish-pack/draw] 補齊抽中卡片圖片失敗:', hydrateErr);
      }
    }

    // 非同步發布許願池大獎爆擊公告至榮耀榜（記錄命中機率與賠率倍數）
    try {
      const qualifyingWins = publicResult.outcomes.filter((o) => {
        if (!o || !o.title || !o.value || o.value <= 0) return false;
        if (difficulty === 'advanced') {
          return o.value >= finalSinglePrice * 1.3;
        }
        if (difficulty === 'beginner') {
          return o.tier === 'B' || (o.tier === 'C' && o.value >= finalSinglePrice * 2);
        }
        // 中級場：中 A 賞必登榜；中實體 B 賞且倍率 >= 2x 亦登榜
        return o.tier === 'A' || (o.tier === 'B' && o.value >= finalSinglePrice * 2);
      });

      if (qualifyingWins.length > 0) {
        await Promise.allSettled(
          qualifyingWins.map((hit) => {
            const rawProb =
              (hit.cardId && cardProbRecord[hit.cardId]) ||
              (hit.tier === 'A' ? finalProbA : finalProbB);
            const hitProbPct = Number(Math.max(0.01, Math.min(99.99, rawProb * 100)).toFixed(2));
            const multiplier = Number((hit.value / Math.max(1, finalSinglePrice)).toFixed(1));
            return db.collection('announcements').add(
              cleanFirestoreData({
                username: winnerName,
                action: '許願爆擊',
                prize: hit.title,
                prizeImageUrl: hit.imageUrl || '',
                rarity: hit.tier === 'A' ? 'legendary' : 'rare',
                tierCode: hit.tier,
                section: 'wish-pack',
                difficulty,
                difficultyLabel: finalDifficultyLabel,
                singlePrice: finalSinglePrice,
                cardValue: hit.value,
                hitProbPct,
                multiplier,
                poolName: `許願池・${finalDifficultyLabel}`,
                fairnessHash: publicResult.provablyFair?.serverHash || '',
                timestamp: FieldValue.serverTimestamp(),
              })
            );
          })
        );
      }
    } catch (announceErr) {
      console.warn('[POST /api/wish-pack/draw] 發布許願大獎公告失敗:', announceErr);
    }

    return NextResponse.json({
      success: true,
      ...publicResult,
    });
  } catch (err: any) {
    console.error('[POST /api/wish-pack/draw] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '許願抽卡失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
