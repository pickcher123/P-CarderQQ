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
    const breakId = typeof body?.breakId === 'string' ? body.breakId.trim() : '';
    const rawTeamIds = Array.isArray(body?.teamIds) ? body.teamIds : [];
    const rawSpotNumbers = Array.isArray(body?.spotNumbers) ? body.spotNumbers : [];

    if (!breakId) {
      return NextResponse.json({ error: '缺少團拆活動編號' }, { status: 400 });
    }

    const teamIdSet = new Set<string>(
      rawTeamIds.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
    );
    const spotNumSet = new Set<number>(
      rawSpotNumbers
        .map((n: unknown) => Number(n))
        .filter((n: number) => Number.isInteger(n) && n > 0)
    );

    const primaryBreakRef = db.collection('groupBreaks').doc(breakId);
    const legacyBreakRef = db.collection('group_breaks').doc(breakId);
    const userRef = db.collection('users').doc(uid);
    const sysRef = db.collection('systemConfig').doc('main');

    const result = await db.runTransaction(async (tx) => {
      const [primaryBreakSnap, legacyBreakSnap, userSnap, sysSnap] = await Promise.all([
        tx.get(primaryBreakRef),
        tx.get(legacyBreakRef),
        tx.get(userRef),
        tx.get(sysRef),
      ]);

      const sysData = sysSnap.exists ? (sysSnap.data() as any) : {};
      if (sysData?.featureFlags?.isGroupBreakEnabled === false) {
        throw new Error('團拆功能目前維護中，暫停購買。');
      }

      const breakRef = primaryBreakSnap.exists ? primaryBreakRef : legacyBreakRef;
      const breakSnap = primaryBreakSnap.exists ? primaryBreakSnap : legacyBreakSnap;

      if (!breakSnap.exists) {
        throw new Error('此團拆活動不存在。');
      }
      if (!userSnap.exists) {
        throw new Error('找不到使用者資料。');
      }

      const currentGroupBreak = breakSnap.data() as any;
      if (
        currentGroupBreak.status === 'draft' ||
        currentGroupBreak.status === 'completed' ||
        currentGroupBreak.status === 'cancelled'
      ) {
        throw new Error('此團拆活動尚未開放或已結束，無法購買。');
      }

      const isTeamBreak = currentGroupBreak.breakType === 'team';
      if (isTeamBreak && teamIdSet.size === 0) {
        throw new Error('請至少選擇 1 支隊伍。');
      }
      if (!isTeamBreak && spotNumSet.size === 0) {
        throw new Error('請至少選擇 1 個位置號碼。');
      }

      const currency: 'diamond' | 'p-point' = currentGroupBreak.currency === 'p-point' ? 'p-point' : 'diamond';
      const userData = userSnap.data() as any;
      const currentBuyerName = userData.username || userData.displayName || '藏友';

      let totalCost = 0;
      if (isTeamBreak) {
        const teams = Array.isArray(currentGroupBreak.teams) ? currentGroupBreak.teams : [];
        for (const teamId of teamIdSet) {
          const team = teams.find((t: any) => t.teamId === teamId);
          if (!team) throw new Error('選擇的隊伍不存在。');
          if (team.userId) throw new Error('部分隊伍已被選走，請重新整理後再試。');
          totalCost += Math.max(0, Number(team.price || 0));
        }

        const walletBalance = currency === 'diamond' ? Number(userData.points || 0) : Number(userData.bonusPoints || 0);
        if (walletBalance < totalCost) {
          throw new Error(`您的${currency === 'diamond' ? '鑽石' : 'P+紅利'}餘額不足，需要 ${totalCost} 點。`);
        }

        const updatedTeams = teams.map((t: any) =>
          teamIdSet.has(t.teamId) ? { ...t, userId: uid, userName: currentBuyerName } : t
        );
        tx.update(breakRef, { teams: updatedTeams });
      } else {
        const spots = Array.isArray(currentGroupBreak.spots) ? currentGroupBreak.spots : [];
        const pricePerSpot = Math.max(0, Number(currentGroupBreak.pricePerSpot || 0));
        for (const spotNumber of spotNumSet) {
          const spot = spots.find((s: any) => s.spotNumber === spotNumber);
          if (!spot) throw new Error(`號碼 #${spotNumber} 不存在。`);
          if (spot.userId) throw new Error('部分號碼已被選走，請重新整理後再試。');
        }
        totalCost = spotNumSet.size * pricePerSpot;

        const walletBalance = currency === 'diamond' ? Number(userData.points || 0) : Number(userData.bonusPoints || 0);
        if (walletBalance < totalCost) {
          throw new Error(`您的${currency === 'diamond' ? '鑽石' : 'P+紅利'}餘額不足，需要 ${totalCost} 點。`);
        }

        const updatedSpots = spots.map((s: any) =>
          spotNumSet.has(s.spotNumber) ? { ...s, userId: uid, userName: currentBuyerName } : s
        );
        tx.update(breakRef, { spots: updatedSpots });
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
        section: 'group-break',
        currency,
        amount: -totalCost,
        details: `購買 ${currentGroupBreak.title || '團拆活動'} 的位置/隊伍 (${currency})`,
        transactionDate: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });

      if (cashbackPoints > 0) {
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'Reward',
          section: 'group-break',
          currency: 'p-point',
          amount: cashbackPoints,
          details: `【會員消費回饋 ${cashbackRate}%】團拆消費 ${totalCost.toLocaleString()} 鑽，回饋 +${cashbackPoints.toLocaleString()} P+`,
          transactionDate: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      return { totalCost, currency, cashbackPoints };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[API /group-break/purchase] Error:', err);
    return NextResponse.json({ error: err?.message || '購買失敗，請稍後再試' }, { status: 400 });
  }
}
