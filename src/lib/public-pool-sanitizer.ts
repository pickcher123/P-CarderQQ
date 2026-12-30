/**
 * 伺服器端公開卡池防透視遮罩工具 (Anti-Peek Public Pool Sanitizer)
 *
 * 設計原則（明池盲包）：
 * - 在卡池尚未完售（remainingPacks > 0）前，玩家可查看：
 *   1. 卡池原本包含哪些大獎（完整賞單卡面與名稱，嚴格排除未解封之隱藏 SP 卡）
 *   2. 各包色階級即時剩餘總數與機率 %（publicTierRemaining / publicRarityRemaining）
 *   3. 總剩餘包數、單抽價格、開賣/下架時間、120 秒保護鎖狀態
 * - 絕對不向瀏覽器輸出：
 *   1. 任何單一張卡片目前是剩 1 張還是 0 張（cards[].quantity 統一為 1）
 *   2. 未解封隱藏 SP 賞的真實 cardId / cardTiers key / cardRarities key / cardCosts key / cardCertNumbers key
 *   3. 未開出籤位之秘密對照表
 */

export interface PublicTierRemaining {
  A: number;
  SP: number;
  B: number;
  C: number;
  D: number;
}

export interface PublicRarityRemaining {
  legendary: number;
  rare: number;
  common: number;
}

export interface HiddenSpPublicPlaceholder {
  id: string;
  announcedValue: number;
  buybackPoints: number;
  spUnlockThresholdPct: number;
  spEarlyBirdBonusPPoints: number;
}

function serializeTimestamp(val: any): { seconds: number; nanoseconds: number } | null {
  if (!val) return null;
  if (typeof val.seconds === 'number' && Number.isFinite(val.seconds)) {
    return { seconds: val.seconds, nanoseconds: Number(val.nanoseconds || 0) };
  }
  if (typeof val._seconds === 'number' && Number.isFinite(val._seconds)) {
    return { seconds: val._seconds, nanoseconds: Number(val._nanoseconds || 0) };
  }
  if (typeof val.toMillis === 'function') {
    const ms = val.toMillis();
    return { seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1_000_000 };
  }
  const ms = Date.parse(String(val));
  if (Number.isFinite(ms)) {
    return { seconds: Math.floor(ms / 1000), nanoseconds: 0 };
  }
  return null;
}

export function computePoolTierAndRarityCounts(
  poolData: Record<string, any>,
  soldCardIds?: Set<string>
): {
  tierRemaining: PublicTierRemaining;
  tierTotal: PublicTierRemaining;
  rarityRemaining: PublicRarityRemaining;
  computedRemainingPacks: number;
} {
  const tierRemaining: PublicTierRemaining = { A: 0, SP: 0, B: 0, C: 0, D: 0 };
  const tierTotal: PublicTierRemaining = { A: 0, SP: 0, B: 0, C: 0, D: 0 };
  const rarityRemaining: PublicRarityRemaining = { legendary: 0, rare: 0, common: 0 };

  const cards = Array.isArray(poolData.cards) ? poolData.cards : [];
  const pointPrizes = Array.isArray(poolData.pointPrizes) ? poolData.pointPrizes : [];
  const cardTiers = (poolData.cardTiers || {}) as Record<string, string>;
  const cardRarities = (poolData.cardRarities || {}) as Record<string, string>;

  let sum = 0;

  for (const c of cards) {
    if (!c?.cardId) continue;
    const rawQty = Math.max(0, Number(c.quantity || 0));
    const initQty = Math.max(
      1,
      Number(c.initialQuantity ?? c.totalQuantity ?? rawQty) || 1
    );

    const rarity = (cardRarities[c.cardId] || 'common') as keyof PublicRarityRemaining;
    const explicitTier = cardTiers[c.cardId] || c.tierCode;
    const resolvedTier: keyof PublicTierRemaining =
      explicitTier && explicitTier in tierRemaining
        ? (explicitTier as keyof PublicTierRemaining)
        : rarity === 'legendary'
          ? 'A'
          : rarity === 'rare'
            ? 'B'
            : 'C';

    // 累計各賞別初始總包數（不含個別已抽/未抽狀態）
    tierTotal[resolvedTier] += initQty;

    if (rawQty <= 0) continue;
    if (soldCardIds?.has(String(c.cardId))) continue;

    if (rarity in rarityRemaining) {
      rarityRemaining[rarity] += rawQty;
    } else {
      rarityRemaining.common += rawQty;
    }

    tierRemaining[resolvedTier] += rawQty;
    sum += rawQty;
  }

  const pointPrizeTiers: Array<keyof PublicTierRemaining> = [];
  let hasExplicitPointInit = true;
  for (const p of pointPrizes) {
    const qty = Math.max(0, Number(p?.quantity || 0));
    const explicitInit = Number(p?.initialQuantity ?? p?.totalQuantity ?? 0);
    if (!Number.isFinite(explicitInit) || explicitInit <= 0) {
      hasExplicitPointInit = false;
    }
    const rarity = (p?.rarity || 'common') as keyof PublicRarityRemaining;
    const explicitTier = p?.tierCode;
    const resolvedTier: keyof PublicTierRemaining =
      explicitTier && explicitTier in tierRemaining
        ? (explicitTier as keyof PublicTierRemaining)
        : rarity === 'legendary'
          ? 'A'
          : rarity === 'rare'
            ? 'C'
            : 'D';

    pointPrizeTiers.push(resolvedTier);
    tierTotal[resolvedTier] += explicitInit > 0 ? Math.max(qty, explicitInit) : qty;

    if (qty <= 0) continue;
    if (rarity in rarityRemaining) {
      rarityRemaining[rarity] += qty;
    } else {
      rarityRemaining.common += qty;
    }

    tierRemaining[resolvedTier] += qty;
    sum += qty;
  }

  const storedRemaining =
    typeof poolData.remainingPacks === 'number' && Number.isFinite(poolData.remainingPacks)
      ? Math.max(0, poolData.remainingPacks)
      : sum;

  // 若舊卡池的 pointPrizes 未儲存 initialQuantity，依 totalPacks 反推差額補齊至保底包色（通常是星光包 D）
  const declaredTotalPacks = Number(poolData.totalPacks || 0);
  if (declaredTotalPacks > 0 && !hasExplicitPointInit) {
    const currentTotalSum = tierTotal.A + tierTotal.SP + tierTotal.B + tierTotal.C + tierTotal.D;
    const deficit = declaredTotalPacks - currentTotalSum;
    if (deficit > 0) {
      const targetTier: keyof PublicTierRemaining =
        pointPrizeTiers.includes('D')
          ? 'D'
          : pointPrizeTiers.length > 0
            ? pointPrizeTiers[pointPrizeTiers.length - 1]
            : 'D';
      tierTotal[targetTier] += deficit;
    }
  }

  // 保底確保每階總數不低於目前剩餘數
  (['A', 'SP', 'B', 'C', 'D'] as const).forEach((t) => {
    if (tierTotal[t] < tierRemaining[t]) {
      tierTotal[t] = tierRemaining[t];
    }
  });

  return {
    tierRemaining,
    tierTotal,
    rarityRemaining,
    computedRemainingPacks: storedRemaining,
  };
}

export interface APrizeWinnerInfo {
  username: string;
}

export function sanitizePublicPool(
  id: string,
  rawData: Record<string, any>,
  soldCardIds?: Set<string>,
  aPrizeWinners?: Record<string, APrizeWinnerInfo>
): Record<string, any> {
  const { tierRemaining, tierTotal, rarityRemaining, computedRemainingPacks } = computePoolTierAndRarityCounts(
    rawData,
    soldCardIds
  );

  const rawStatus = String(rawData.status || '').toLowerCase();
  const isEndedStatus = rawStatus === 'ended' || rawStatus === 'sold_out' || rawStatus === 'archived';
  const effectiveRemainingPacks = isEndedStatus ? 0 : computedRemainingPacks;
  const isSealedPool = !isEndedStatus && effectiveRemainingPacks > 0;
  const spRevealed = Boolean(rawData.spRevealed);
  const cardTiers = (rawData.cardTiers || {}) as Record<string, string>;
  const cardRarities = (rawData.cardRarities || {}) as Record<string, string>;
  const cardCosts = (rawData.cardCosts || {}) as Record<string, number>;
  const spBuybackPoints = (rawData.spBuybackPoints || {}) as Record<string, number>;
  const cardCertNumbers = (rawData.cardCertNumbers || {}) as Record<string, string>;

  const rawCards = Array.isArray(rawData.cards) ? rawData.cards : [];
  const publicCards: Array<{ cardId: string; quantity: number; tierCode?: string }> = [];
  const hiddenSpPlaceholders: HiddenSpPublicPlaceholder[] = [];
  const allowedCardIds = new Set<string>();

  const spUnlockThresholdPct =
    typeof rawData.spUnlockProgressPct === 'number' && Number.isFinite(rawData.spUnlockProgressPct)
      ? Math.max(0, Math.min(50, rawData.spUnlockProgressPct))
      : 20;

  let hiddenSeq = 0;
  for (const entry of rawCards) {
    if (!entry?.cardId) continue;
    const cid = String(entry.cardId);
    const tier = cardTiers[cid] || entry.tierCode;
    const realQty = Math.max(0, Number(entry.quantity ?? 0));
    const isUndrawnHiddenSp = tier === 'SP' && (!spRevealed || (isSealedPool && realQty > 0));

    if (isUndrawnHiddenSp) {
      hiddenSeq += 1;
      const announcedValue = Number(cardCosts[cid] ?? 0);
      hiddenSpPlaceholders.push({
        id: `hidden-sp-${hiddenSeq}`,
        announcedValue,
        buybackPoints: Number(spBuybackPoints[cid] ?? Math.round(announcedValue * 0.8)),
        spUnlockThresholdPct,
        spEarlyBirdBonusPPoints: Math.max(0, Number(rawData.spEarlyBirdBonusPPoints || 0)),
      });
      // 嚴格不把未解封 SP 卡的 cardId 放入 publicCards 或 allowedCardIds
      continue;
    }

    allowedCardIds.add(cid);
    publicCards.push({
      cardId: cid,
      // 進行中卡池絕不暴露個別卡片即時剩餘 0/1 狀態；已完售才回傳真實數量
      quantity: isSealedPool ? 1 : realQty,
      ...(tier ? { tierCode: tier } : {}),
    });
  }

  if (rawData.lastPrizeCardId) {
    allowedCardIds.add(String(rawData.lastPrizeCardId));
  }

  // 只保留公開卡片的對應 map 鍵值（徹底防止從 cardTiers / cardRarities 鍵名反查隱藏 SP cardId）
  const pickAllowedMap = <T,>(source: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(source)) {
      if (allowedCardIds.has(k)) {
        out[k] = v;
      }
    }
    return out;
  };

  // 普/特卡點數包非唯一大獎，仍可安全回傳階級與數量供賞單說明
  const rawPointPrizes = Array.isArray(rawData.pointPrizes) ? rawData.pointPrizes : [];
  const publicPointPrizes = rawPointPrizes.map((p: any, idx: number) => ({
    prizeId: String(p?.prizeId || `pp-${idx}`),
    points: Number(p?.points || 0),
    quantity: Math.max(0, Number(p?.quantity || 0)),
    rarity: p?.rarity || 'common',
    ...(p?.name ? { name: p.name } : {}),
    ...(p?.tierCode ? { tierCode: p.tierCode } : {}),
  }));

  return {
    id,
    name: String(rawData.name || ''),
    description: String(rawData.description || ''),
    price: Number(rawData.price || 0),
    ...(typeof rawData.price3Draws === 'number' ? { price3Draws: rawData.price3Draws } : {}),
    ...(typeof rawData.price10Draws === 'number' ? { price10Draws: rawData.price10Draws } : {}),
    totalPacks: Number(rawData.totalPacks || 0),
    remainingPacks: effectiveRemainingPacks,
    hasProtection: rawData.hasProtection !== false,
    isFeatured: Boolean(rawData.isFeatured),
    isActive: rawData.isActive !== false,
    ...(rawData.status ? { status: rawData.status } : {}),
    ...(rawData.endedEarly ? { endedEarly: true } : {}),
    ...(rawData.endedAt ? { endedAt: serializeTimestamp(rawData.endedAt) } : {}),
    ...(typeof rawData.order === 'number' ? { order: rawData.order } : {}),
    currency: rawData.currency || 'diamond',
    categoryId: rawData.categoryId || '',
    ...(rawData.imageUrl ? { imageUrl: rawData.imageUrl } : {}),
    ...(rawData.lastPrizeCardId ? { lastPrizeCardId: String(rawData.lastPrizeCardId) } : {}),
    lastPrizeClaimed: Boolean(rawData.lastPrizeClaimed),
    createdAt: serializeTimestamp(rawData.createdAt),
    featuredAt: serializeTimestamp(rawData.featuredAt),
    startsAt: serializeTimestamp(rawData.startsAt),
    expiresAt: serializeTimestamp(rawData.expiresAt),
    lockedBy: rawData.lockedBy || null,
    lockedAt: serializeTimestamp(rawData.lockedAt),
    ...(typeof rawData.dailyLimit === 'number' ? { dailyLimit: rawData.dailyLimit } : {}),
    ...(rawData.minLevel ? { minLevel: rawData.minLevel } : {}),
    isVipOnly: Boolean(rawData.isVipOnly),
    isAdult: Boolean(rawData.isAdult),
    allowFreeDraw: rawData.allowFreeDraw !== false,
    isEventPool: Boolean(rawData.isEventPool),
    exclusiveTicketOnly: Boolean(rawData.exclusiveTicketOnly),
    ...(rawData.eventTicketName ? { eventTicketName: rawData.eventTicketName } : {}),
    ...(rawData.eventRules ? { eventRules: rawData.eventRules } : {}),
    ...(typeof rawData.eventMaxDrawsPerUser === 'number' ? { eventMaxDrawsPerUser: rawData.eventMaxDrawsPerUser } : {}),
    isBlindBoxMode: Boolean(rawData.isBlindBoxMode),
    isHybridBlindSpMode: Boolean(rawData.isHybridBlindSpMode),
    spRevealed,
    ...(typeof rawData.snipeAlertThreshold === 'number' ? { snipeAlertThreshold: rawData.snipeAlertThreshold } : {}),
    ...(typeof rawData.spUnlockProgressPct === 'number' ? { spUnlockProgressPct: rawData.spUnlockProgressPct } : {}),
    ...(typeof rawData.spEarlyBirdBonusPct === 'number' ? { spEarlyBirdBonusPct: rawData.spEarlyBirdBonusPct } : {}),
    ...(typeof rawData.spEarlyBirdBonusPPoints === 'number' ? { spEarlyBirdBonusPPoints: rawData.spEarlyBirdBonusPPoints } : {}),
    ...(typeof rawData.pointMultiplier === 'number' ? { pointMultiplier: rawData.pointMultiplier } : {}),
    ...(rawData.pointMultiplierExpiresAt ? { pointMultiplierExpiresAt: serializeTimestamp(rawData.pointMultiplierExpiresAt) } : {}),
    cards: publicCards,
    pointPrizes: publicPointPrizes,
    cardTiers: pickAllowedMap(cardTiers),
    cardRarities: pickAllowedMap(cardRarities),
    cardCertNumbers: pickAllowedMap(cardCertNumbers),
    // 伺服器彙總後的安全階級剩餘與初始總數統計（供前台顯示「剩 X / Y 包」與即時配率 %，絕不洩漏單張卡片是否還在）
    publicTierRemaining: isEndedStatus ? { A: 0, SP: 0, B: 0, C: 0, D: 0 } : tierRemaining,
    publicTierTotal: tierTotal,
    publicRarityRemaining: isEndedStatus ? { legendary: 0, rare: 0, common: 0 } : rarityRemaining,
    hiddenSpPlaceholders,
    isBlindSanitized: isSealedPool,
    // 僅於卡池已完售或提前結束後才解封 A 賞得主標記；進行中卡池絕不回傳任何得主資訊
    ...(!isSealedPool && aPrizeWinners && Object.keys(aPrizeWinners).length > 0
      ? { aPrizeWinners }
      : {}),
  };
}
