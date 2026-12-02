import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { getBonusMultiplier } from '@/lib/bonus-event';

export const dynamic = 'force-dynamic';

function getTaiwanDateString(): string {
  const now = new Date();
  const tw = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const y = tw.getUTCFullYear();
  const m = String(tw.getUTCMonth() + 1).padStart(2, '0');
  const d = String(tw.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

    const todayStr = getTaiwanDateString();

    // 讀取系統設定與每日登入任務，於伺服器端權威計算簽到獎勵
    const [sysSnap, missionsSnap] = await Promise.all([
      db.collection('systemConfig').doc('main').get(),
      db.collection('dailyMissions').where('type', '==', 'login').limit(1).get(),
    ]);

    const sysData = sysSnap.exists ? (sysSnap.data() as any) : null;
    const loginMissionDoc = missionsSnap.empty ? null : missionsSnap.docs[0];
    const loginMissionData = loginMissionDoc ? (loginMissionDoc.data() as any) : null;

    const missionId = loginMissionDoc?.id || 'daily-login-checkin';
    const baseRewardPoints = Number(loginMissionData?.rewardPoints || 200);
    const bonusMultiplier = getBonusMultiplier(sysData?.bonusEvent, 'checkIn');
    const rewardPoints = Math.max(1, Math.round(baseRewardPoints * bonusMultiplier));

    const userRef = db.collection('users').doc(uid);
    const progressRef = userRef.collection('missionProgress').doc(missionId);

    await db.runTransaction(async (tx) => {
      const [userSnap, progressSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(progressRef),
      ]);

      if (!userSnap.exists) {
        throw new Error('找不到會員資料，請重新登入後再試。');
      }

      const userData = userSnap.data() as any;
      const progressData = progressSnap.exists ? (progressSnap.data() as any) : null;

      if (userData?.lastCheckInDate === todayStr || progressData?.lastCompleted === todayStr) {
        throw new Error('ALREADY_CHECKED_IN');
      }

      tx.update(userRef, {
        bonusPoints: FieldValue.increment(rewardPoints),
        totalBonusEarned: FieldValue.increment(rewardPoints),
        lastCheckInDate: todayStr,
      });

      if (!progressSnap.exists) {
        tx.set(progressRef, {
          progress: 1,
          lastCompleted: todayStr,
          userId: uid,
          updatedAt: new Date().toISOString(),
        });
      } else {
        tx.update(progressRef, {
          progress: FieldValue.increment(1),
          lastCompleted: todayStr,
          updatedAt: new Date().toISOString(),
        });
      }

      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        userId: uid,
        transactionType: 'Bonus',
        section: 'checkin',
        amount: rewardPoints,
        currency: 'p-point',
        details: `每日簽到獎勵${bonusMultiplier > 1 ? `（${bonusMultiplier}X 活動加倍）` : ''}`,
        transactionDate: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      rewardPoints,
      bonusMultiplier,
      date: todayStr,
    });
  } catch (err: any) {
    if (err?.message === 'ALREADY_CHECKED_IN') {
      return NextResponse.json({ error: '今日已完成簽到', alreadyClaimed: true }, { status: 409 });
    }
    console.error('[API /checkin] Error:', err);
    return NextResponse.json({ error: err?.message || '簽到失敗，請稍後再試' }, { status: 400 });
  }
}
