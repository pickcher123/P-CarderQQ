import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { getTaiwanDateString, meetsVipLevel } from '@/lib/daily-wheel';
import {
  normalizeVipDailyPoolConfig,
  type VipDailyPoolConfig,
} from '@/lib/vip-daily-pool';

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

    const configSnap = await db.doc('systemConfig/vipDailyPool').get();
    const config = normalizeVipDailyPoolConfig(
      configSnap.exists ? (configSnap.data() as Partial<VipDailyPoolConfig>) : null
    );

    if (!config.enabled) {
      return NextResponse.json(
        { success: false, error: 'VIP 每日免費卡池目前暫停開放，敬請期待！' },
        { status: 400 }
      );
    }

    const totalWeight = config.prizes.reduce((sum, p) => sum + p.weight, 0);
    if (totalWeight <= 0) {
      return NextResponse.json(
        { success: false, error: 'VIP 卡池機率尚未正確設定。' },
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
      const currentLevel = String(userData.level || '新手收藏家');

      if (!meetsVipLevel(currentLevel, config.minVipLevel)) {
        throw new Error(`LEVEL_TOO_LOW:${config.minVipLevel}`);
      }

      if (userData.lastVipPoolDate === todayStr) {
        throw new Error('ALREADY_DRAWN_TODAY');
      }

      // 伺服器端安全隨機權重抽獎（不限獎品數量，純依機率）
      const randFloat = crypto.randomBytes(4).readUInt32BE(0) / 0x100000000;
      let cursor = randFloat * totalWeight;
      let winningIndex = config.prizes.length - 1;
      for (let i = 0; i < config.prizes.length; i++) {
        cursor -= config.prizes[i].weight;
        if (cursor <= 0) {
          winningIndex = i;
          break;
        }
      }

      const prize = config.prizes[winningIndex];
      const updates: Record<string, any> = {
        lastVipPoolDate: todayStr,
        lastVipPoolPrize: prize.label,
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (prize.rewardType === 'diamonds' && prize.amount > 0) {
        updates.diamonds = FieldValue.increment(prize.amount);
      } else if (prize.rewardType === 'p_points' && prize.amount > 0) {
        updates.pPoints = FieldValue.increment(prize.amount);
      }

      tx.update(userRef, updates);

      // 若抽中實體好卡，直接寫入玩家收藏庫
      if (prize.rewardType === 'card') {
        const colRef = userRef.collection('collection').doc();
        tx.set(colRef, {
          name: prize.label,
          imageUrl: prize.cardImageUrl || '/og-cover.png?v=3',
          price: prize.amount,
          buybackPoints: prize.amount,
          rarity: 'special',
          source: 'vip-daily-pool',
          sourceName: config.title,
          obtainedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          status: 'owned',
        });
      }

      const txRef = userRef.collection('transactions').doc();
      tx.set(txRef, {
        type: 'vip_daily_pool',
        amount: prize.rewardType === 'empty' ? 0 : prize.amount,
        currency:
          prize.rewardType === 'diamonds'
            ? 'diamond'
            : prize.rewardType === 'p_points'
              ? 'p-point'
              : 'card',
        description:
          prize.rewardType === 'empty'
            ? `VIP 每日卡池：${prize.label}`
            : `VIP 每日卡池中獎：${prize.label}`,
        createdAt: FieldValue.serverTimestamp(),
        date: todayStr,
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
    const msg = String(err?.message || '');
    if (msg.startsWith('LEVEL_TOO_LOW:')) {
      const reqLevel = msg.split(':')[1] || '進階收藏家';
      return NextResponse.json(
        { success: false, error: `需達到「${reqLevel}」以上等級才能參與 VIP 每日免費抽！` },
        { status: 403 }
      );
    }
    if (msg === 'ALREADY_DRAWN_TODAY') {
      return NextResponse.json(
        { success: false, error: '您今日已抽過 VIP 免費卡池囉！明天 00:00 再來試手氣。' },
        { status: 400 }
      );
    }
    if (msg === 'USER_NOT_FOUND') {
      return NextResponse.json(
        { success: false, error: '找不到會員資料，請重新登入後再試。' },
        { status: 404 }
      );
    }
    console.error('[vip-pool/draw] error:', err);
    return NextResponse.json(
      { success: false, error: '抽獎執行發生錯誤，請稍後再試。' },
      { status: 500 }
    );
  }
}
