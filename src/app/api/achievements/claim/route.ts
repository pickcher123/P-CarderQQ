import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUserRequest } from '@/lib/server-auth';
import {
  computeAchievementMetrics,
  evaluateAchievements,
} from '@/lib/achievements-catalog';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const uid = auth.user.uid;
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒，請稍後再試。' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const claimAll = Boolean(body.claimAll);
    const achievementId = typeof body.achievementId === 'string' ? body.achievementId.trim() : '';

    if (!claimAll && !achievementId) {
      return NextResponse.json({ success: false, error: '請指定要領取的成就項目。' }, { status: 400 });
    }

    // 預讀使用者的收藏卡片與交易紀錄（用於伺服器端客觀驗證達成條件）
    const [cardsSnap, txSnap] = await Promise.all([
      db.collection('users').doc(uid).collection('userCards').get(),
      db.collection('transactions').where('userId', '==', uid).get(),
    ]);

    const userCards = cardsSnap.docs.map((d) => d.data());
    const transactions = txSnap.docs.map((d) => d.data());

    const result = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new Error('找不到會員資料。');
      }

      const userData = userSnap.data() || {};
      const alreadyClaimed: string[] = Array.isArray(userData.claimedAchievements)
        ? userData.claimedAchievements.map(String)
        : [];
      const claimedSet = new Set(alreadyClaimed);

      const metrics = computeAchievementMetrics({
        userProfile: userData,
        userCards,
        transactions,
      });
      const evaluated = evaluateAchievements(metrics);
      const totalUnlockedAP = evaluated
        .filter((a) => a.unlocked)
        .reduce((sum, a) => sum + a.points, 0);

      const candidates = claimAll
        ? evaluated.filter((a) => a.unlocked && !claimedSet.has(a.id))
        : evaluated.filter((a) => a.id === achievementId);

      if (!claimAll) {
        const target = candidates[0];
        if (!target) {
          throw new Error('找不到此成就項目。');
        }
        if (!target.unlocked) {
          throw new Error(`尚未達成「${target.title}」解鎖條件（目前 ${target.current.toLocaleString()} / ${target.target.toLocaleString()} ${target.unit}）。`);
        }
        if (claimedSet.has(target.id)) {
          throw new Error(`您已領取過「${target.title}」的獎勵。`);
        }
      }

      if (candidates.length === 0) {
        throw new Error('目前沒有可領取的成就獎勵。');
      }

      const newlyClaimedIds = candidates.map((c) => c.id);
      const totalRewardPPoints = candidates.reduce((sum, c) => sum + c.rewardPPoints, 0);
      const nextClaimedList = Array.from(new Set([...alreadyClaimed, ...newlyClaimedIds]));

      tx.update(userRef, {
        bonusPoints: FieldValue.increment(totalRewardPPoints),
        claimedAchievements: FieldValue.arrayUnion(...newlyClaimedIds),
        achievementPoints: totalUnlockedAP,
      });

      const summaryTitle =
        candidates.length === 1
          ? `【成就獎勵】解鎖「${candidates[0].title}」獲得 +${totalRewardPPoints.toLocaleString()} P+`
          : `【成就獎勵】一鍵領取 ${candidates.length} 項成就（${candidates.slice(0, 3).map((c) => c.title).join('、')}${candidates.length > 3 ? '等' : ''}）獲得 +${totalRewardPPoints.toLocaleString()} P+`;

      tx.set(db.collection('transactions').doc(), {
        userId: uid,
        transactionType: 'Reward',
        section: 'achievement',
        currency: 'p-point',
        amount: totalRewardPPoints,
        details: summaryTitle,
        achievementIds: newlyClaimedIds,
        transactionDate: FieldValue.serverTimestamp(),
      });

      return {
        claimedIds: newlyClaimedIds,
        claimedTitles: candidates.map((c) => c.title),
        totalRewardPPoints,
        claimedAchievements: nextClaimedList,
        achievementPoints: totalUnlockedAP,
      };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('[API /api/achievements/claim] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '領取成就獎勵失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
