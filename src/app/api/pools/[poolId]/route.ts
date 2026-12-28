import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { computePoolTierAndRarityCounts } from '@/lib/public-pool-sanitizer';

const TIER_SEALED_LABEL: Record<string, string> = {
  A: 'A賞大獎（完售後解封）',
  SP: 'SP賞隱藏大獎（完售後解封）',
  B: 'B賞獎項（完售後解封）',
  C: 'C賞獎項',
  D: 'D賞獎項',
  LAST: '最後賞大獎',
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ poolId: string }> }
) {
  try {
    const { poolId } = await params;
    const poolSnap = await adminDb.collection('cardPools').doc(poolId).get();
    if (!poolSnap.exists) {
      return NextResponse.json({ error: 'Pool not found' }, { status: 404 });
    }

    const poolData = { id: poolSnap.id, ...poolSnap.data() } as any;
    const isHybrid = Boolean(poolData.isHybridBlindSpMode);
    const spRevealed = Boolean(poolData.spRevealed);
    const cardTiers = (poolData.cardTiers || {}) as Record<string, string>;
    const { tierRemaining, computedRemainingPacks } = computePoolTierAndRarityCounts(poolData);
    const isPoolStillLive = computedRemainingPacks > 0;

    // 讀取公開開獎紀錄（最近 50 筆；卡池未完售前嚴格封印所有具體卡名，僅顯示開出包色）
    const logsSnap = await adminDb
      .collection('cardPools')
      .doc(poolId)
      .collection('drawLogs')
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const drawLogs = logsSnap.docs.map((d: any) => {
      const data = d.data();
      const tier = String(data.tierCode || 'D');
      const hidePrizeName = isPoolStillLive || (isHybrid && !spRevealed && tier === 'SP');
      return {
        id: d.id,
        pullNumber: data.pullNumber,
        maskedUsername: data.maskedUsername,
        tierCode: tier,
        prizeName: hidePrizeName ? (TIER_SEALED_LABEL[tier] || '神秘卡包獎項（完售後解封）') : data.prizeName,
        isOpened: Boolean(data.isOpened),
        redeemedAsPoints: Boolean(data.redeemedAsPoints),
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
      };
    });

    // 過濾卡片明細：若為明池盲開＋隱藏 SP 模式且 SP 尚未開出，絕不回傳 SP 卡的 card_name 與 image_url
    const cardIds = Array.from(
      new Set([
        ...(Array.isArray(poolData.cards) ? poolData.cards.map((c: any) => String(c.cardId || '')).filter(Boolean) : []),
        ...(poolData.lastPrizeCardId ? [String(poolData.lastPrizeCardId)] : []),
      ])
    );

    const prizes: any[] = [];
    if (cardIds.length > 0) {
      const snaps = await Promise.all(cardIds.map((cid) => adminDb.collection('allCards').doc(cid).get()));
      let hiddenSpSeq = 0;
      snaps.forEach((snap) => {
        if (!snap.exists) return;
        const c = snap.data()!;
        const tierCode = cardTiers[snap.id] || 'B';
        const stockEntry = (poolData.cards || []).find((x: any) => x.cardId === snap.id);
        const unitCost = poolData.cardCosts?.[snap.id] ?? c.sellPrice ?? 0;
        const buybackPoints = poolData.spBuybackPoints?.[snap.id] ?? Math.round(unitCost * 0.8);

        const spUnlockThresholdPct =
          typeof poolData.spUnlockProgressPct === 'number' && Number.isFinite(poolData.spUnlockProgressPct)
            ? Math.max(0, Math.min(50, poolData.spUnlockProgressPct))
            : 20;
        const isUndrawnSp = tierCode === 'SP' && (!spRevealed || (stockEntry?.quantity ?? 0) > 0);
        if (isUndrawnSp) {
          hiddenSpSeq += 1;
          prizes.push({
            id: `hidden-sp-${hiddenSpSeq}`,
            tierCode: 'SP',
            displayMode: 'hidden_sp',
            isHiddenSp: true,
            announcedValue: unitCost,
            guaranteedMarketValue: unitCost,
            buybackPoints,
            spUnlockThresholdPct,
            spEarlyBirdBonusPPoints: Math.max(0, Number(poolData.spEarlyBirdBonusPPoints || 0)),
            // 嚴格不公開未抽出 SP 賞之 cardId / cardName / imageUrl / certNumber 與個別 remainingQty
          });
        } else {
          prizes.push({
            id: snap.id,
            tierCode,
            cardName: c.name,
            imageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(snap.id)}&side=front`,
            certNumber: poolData.cardCertNumbers?.[snap.id] || c.serialNumber || '',
            // 未完售前隱藏個別卡片剩餘數量，改由 pool.tierRemaining 統一公開各包色剩餘總數
            ...(isPoolStillLive
              ? { isSealed: true }
              : {
                  remainingQty:
                    snap.id === poolData.lastPrizeCardId
                      ? poolData.lastPrizeClaimed
                        ? 0
                        : 1
                      : (stockEntry?.quantity ?? 0),
                }),
          });
        }
      });
    }

    return NextResponse.json({
      pool: {
        id: poolData.id,
        name: poolData.name,
        price: poolData.price,
        totalPacks: poolData.totalPacks,
        remainingPacks: computedRemainingPacks,
        tierRemaining,
        isBlindSanitized: isPoolStillLive,
        isHybridBlindSpMode: isHybrid,
        spRevealed,
        snipeAlertThreshold: poolData.snipeAlertThreshold ?? 15,
      },
      prizes,
      drawLogs,
    });
  } catch (error: any) {
    console.error('GET /api/pools/[poolId] error:', error);
    return NextResponse.json({ error: '載入卡池資訊失敗，請稍後再試' }, { status: 500 });
  }
}
