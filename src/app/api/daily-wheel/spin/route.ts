import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import {
  getTaiwanDateString,
  normalizeDailyWheelConfig,
  type DailyWheelConfig,
} from '@/lib/daily-wheel';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const uid = auth.user.uid;
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫尚未就緒，請稍後再試。' },
        { status: 503 }
      );
    }

    const configSnap = await db.doc('systemConfig/dailyWheel').get();
    const config = normalizeDailyWheelConfig(
      configSnap.exists ? (configSnap.data() as Partial<DailyWheelConfig>) : null
    );

    if (!config.enabled) {
      return NextResponse.json(
        { success: false, error: '每日轉盤目前暫停開放，敬請期待！' },
        { status: 400 }
      );
    }

    const segments = config.segments;
    const totalWeight = segments.reduce((sum, s) => sum + s.weight, 0);
    if (totalWeight <= 0) {
      return NextResponse.json(
        { success: false, error: '轉盤機率尚未正確設定。' },
        { status: 500 }
      );
    }

    const todayStr = getTaiwanDateString();
    const userRef = db.doc(`users/${uid}`);

    const result = await db.runTransaction(async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        throw new Error('USER_NOT_FOUND');
      }

      const userData = userSnap.data() || {};
      if (userData.lastDailyWheelDate === todayStr) {
        throw new Error('ALREADY_SPUN_TODAY');
      }

      // 伺服器端安全隨機權重抽獎
      const randFloat = crypto.randomBytes(4).readUInt32BE(0) / 0x100000000;
      let cursor = randFloat * totalWeight;
      let winningIndex = segments.length - 1;
      for (let i = 0; i < segments.length; i++) {
        cursor -= segments[i].weight;
        if (cursor <= 0) {
          winningIndex = i;
          break;
        }
      }

      const prize = segments[winningIndex];
      const updates: Record<string, any> = {
        lastDailyWheelDate: todayStr,
        lastDailyWheelPrize: prize.label,
        dailyWheelSpins: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (prize.amount > 0) {
        if (prize.rewardType === 'diamonds') {
          updates.points = FieldValue.increment(prize.amount);
        } else {
          updates.bonusPoints = FieldValue.increment(prize.amount);
          updates.totalBonusEarned = FieldValue.increment(prize.amount);
        }
      }

      tx.update(userRef, updates);

      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        userId: uid,
        transactionType: 'Reward',
        section: 'daily-wheel',
        amount: prize.amount,
        currency: prize.rewardType === 'diamonds' ? 'diamond' : 'p-point',
        details: `每日轉盤中獎：${prize.label}`,
        date: todayStr,
        serverVerified: true,
        transactionDate: FieldValue.serverTimestamp(),
      });

      // 寫入公開中獎輪播紀錄（遮罩會員名稱以保護隱私）
      const rawName = String(
        userData.displayName || userData.username || userData.email?.split('@')[0] || '會員'
      ).trim();
      const maskedName =
        rawName.length <= 1
          ? `${rawName || '會'}***`
          : rawName.length === 2
            ? `${rawName[0]}*`
            : `${rawName.slice(0, 2)}***${rawName.slice(-1)}`;

      const winnerLogRef = db.collection('dailyWheelWinners').doc();
      tx.set(winnerLogRef, {
        maskedName,
        prizeLabel: prize.label,
        rewardType: prize.rewardType,
        amount: prize.amount,
        date: todayStr,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { winningIndex, prize, todayStr };
    });

    return NextResponse.json({
      success: true,
      winningIndex: result.winningIndex,
      prize: result.prize,
      date: result.todayStr,
    });
  } catch (err: any) {
    if (err?.message === 'ALREADY_SPUN_TODAY') {
      return NextResponse.json(
        { success: false, error: '您今日已經轉過每日轉盤囉！明天 00:00 再來試手氣。' },
        { status: 400 }
      );
    }
    if (err?.message === 'USER_NOT_FOUND') {
      return NextResponse.json(
        { success: false, error: '找不到會員資料，請重新登入後再試。' },
        { status: 404 }
      );
    }
    console.error('[daily-wheel/spin] error:', err);
    return NextResponse.json(
      { success: false, error: '轉盤執行發生錯誤，請稍後再試。' },
      { status: 500 }
    );
  }
}
