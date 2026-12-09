import { NextResponse } from 'next/server';
import { calculateMemberCashbackPPoints } from '@/lib/member-cashback';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

const VIP_LEVELS = [
  { level: 'P+卡神', threshold: 2000000 },
  { level: '傳奇收藏家', threshold: 1000000 },
  { level: '殿堂級玩家', threshold: 500000 },
  { level: '卡牌大師', threshold: 100000 },
  { level: '資深收藏家', threshold: 50000 },
  { level: '進階收藏家', threshold: 15000 },
  { level: '新手收藏家', threshold: 0 },
];

function calculateLevel(totalSpent: number, customBenefits?: any[]): string {
  const validNames = new Set(VIP_LEVELS.map((l) => l.level));
  const source = Array.isArray(customBenefits) && customBenefits.length > 0
    ? customBenefits
        .filter((b: any) => b && validNames.has(b.level))
        .map((b: any) => ({ level: String(b.level), threshold: Number(b.threshold || 0) }))
        .sort((a, b) => b.threshold - a.threshold)
    : VIP_LEVELS;
  for (const tier of source) {
    if (totalSpent >= tier.threshold) return tier.level;
  }
  return '新手收藏家';
}

export async function POST(req: Request) {
  try {
    const authResult = await verifyUserRequest(req);
    if (!authResult.ok) {
      return authResult.response;
    }
    const uid = authResult.user.uid;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: '伺服器資料庫未初始化，請稍後再試' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const luckBagId = typeof body?.luckBagId === 'string' ? body.luckBagId.trim() : '';
    const rawSpots = Array.isArray(body?.spotNumbers) ? body.spotNumbers : [];

    if (!luckBagId) {
      return NextResponse.json({ error: '缺少福袋活動編號' }, { status: 400 });
    }

    const uniqueSpots = Array.from(
      new Set<number>(
        rawSpots
          .map((n: unknown) => Number(n))
          .filter((n: number) => Number.isInteger(n) && n > 0)
      )
    );
    if (uniqueSpots.length === 0 || uniqueSpots.length > 100) {
      return NextResponse.json({ error: '請選擇 1 至 100 個有效號碼' }, { status: 400 });
    }

    const bagRef = db.collection('luckBags').doc(luckBagId);
    const userRef = db.collection('users').doc(uid);
    const sysRef = db.collection('systemConfig').doc('main');

    const result = await db.runTransaction(async (tx) => {
      const [bagSnap, userSnap, sysSnap] = await Promise.all([
        tx.get(bagRef),
        tx.get(userRef),
        tx.get(sysRef),
      ]);

      const sysData = sysSnap.exists ? (sysSnap.data() as any) : {};
      if (sysData?.featureFlags?.isLuckyBagEnabled === false) {
        throw new Error('福袋功能目前維護中，暫停購買。');
      }

      if (!bagSnap.exists) {
        throw new Error('找不到此福袋活動。');
      }
      if (!userSnap.exists) {
        throw new Error('找不到會員帳號資料，請重新登入後再試。');
      }

      const bagData = bagSnap.data() as any;
      const bagStatus = String(bagData.status || '');
      if (
        bagData.isActive === false ||
        bagStatus === '已開獎' ||
        bagStatus === 'drawn' ||
        bagStatus === 'closed' ||
        bagStatus === 'draft' ||
        (bagStatus && bagStatus !== 'published')
      ) {
        throw new Error('此福袋活動已結束、已開獎或尚未開放。');
      }

      const maxParticipants = Number(bagData.totalParticipants || bagData.participants || bagData.totalSpots || 0);
      if (maxParticipants <= 0) {
        throw new Error('福袋總格數設定異常，請聯繫客服。');
      }
      for (const spot of uniqueSpots) {
        if (spot > maxParticipants) {
          throw new Error(`號碼 ${spot} 超出福袋總格數範圍（1～${maxParticipants}）。`);
        }
      }

      // 與前台及退款邏輯一致：未指定幣別時預設為 'p-point'
      const currency: 'diamond' | 'p-point' = bagData.currency === 'diamond' ? 'diamond' : 'p-point';
      const unitPrice = Number(bagData.price ?? 0);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error('福袋價格設定異常，請聯繫客服。');
      }
      const totalCost = uniqueSpots.length * unitPrice;
      if (!Number.isFinite(totalCost)) {
        throw new Error('福袋價格設定異常，請聯繫客服。');
      }

      const userData = userSnap.data() as any;
      const walletBalance = currency === 'diamond' ? Number(userData.points || 0) : Number(userData.bonusPoints || 0);
      if (walletBalance < totalCost) {
        throw new Error(currency === 'diamond' ? '鑽石餘額不足' : '紅利 P+ 點數餘額不足');
      }

      const purchasesCol = bagRef.collection('luckBagPurchases');
      const spotRefs = uniqueSpots.map((spot) => purchasesCol.doc(String(spot)));
      const spotSnaps = await tx.getAll(...spotRefs);

      for (let i = 0; i < spotSnaps.length; i++) {
        if (spotSnaps[i].exists) {
          throw new Error(`號碼 ${uniqueSpots[i]} 已經被其他玩家搶先選走了，請重新選擇`);
        }
      }

      for (let i = 0; i < uniqueSpots.length; i++) {
        tx.set(spotRefs[i], {
          userId: uid,
          username: userData.username || userData.displayName || '神秘藏友',
          luckBagId,
          spotNumber: uniqueSpots[i],
          unitPrice,
          currency,
          purchasedAt: FieldValue.serverTimestamp(),
        });
      }

      const walletField = currency === 'diamond' ? 'points' : 'bonusPoints';
      const userUpdates: Record<string, any> = {
        [walletField]: FieldValue.increment(-totalCost),
      };
      let cashbackPoints = 0;
      let cashbackRate = 0;
      if (currency === 'diamond' && totalCost > 0) {
        const nextLevel = calculateLevel(Number(userData.totalSpent || 0) + totalCost, sysData?.levelBenefits);
        userUpdates.totalSpent = FieldValue.increment(totalCost);
        userUpdates.userLevel = nextLevel;
        const cb = calculateMemberCashbackPPoints(totalCost, nextLevel, sysData);
        cashbackPoints = cb.cashbackPoints;
        cashbackRate = cb.cashbackRate;
        if (cashbackPoints > 0) {
          userUpdates.bonusPoints = FieldValue.increment(cashbackPoints);
        }
      }
      tx.update(userRef, userUpdates);

      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        userId: uid,
        transactionType: 'Purchase',
        section: 'lucky-bag',
        currency,
        amount: -totalCost,
        details: `購買福袋格: ${bagData.name || '幸運福袋'} (共 ${uniqueSpots.length} 格)`,
        transactionDate: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });

      if (cashbackPoints > 0) {
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'Reward',
          section: 'lucky-bag',
          currency: 'p-point',
          amount: cashbackPoints,
          details: `【會員消費回饋 ${cashbackRate}%】福袋消費 ${totalCost.toLocaleString()} 鑽，回饋 +${cashbackPoints.toLocaleString()} P+`,
          transactionDate: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      return { totalCost, currency, spotCount: uniqueSpots.length, cashbackPoints };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[API /lucky-bags/purchase] Error:', err);
    return NextResponse.json({ error: err?.message || '選號失敗，請稍後再試' }, { status: 400 });
  }
}
