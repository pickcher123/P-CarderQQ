import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyCronOrAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/**
 * 每日排程：許願能量 90 天滾動展延檢查
 * 1. 到期前 7 天內且尚未提醒：發送站內信促活提醒
 * 2. 已超過到期時間：自動歸零並寫入 wish_energy_logs (type: 'expire')
 */
export async function GET(req: Request) {
  try {
    const denied = await verifyCronOrAdminRequest(req);
    if (denied) return denied;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const now = new Date();
    const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const snap = await db.collection('users').where('wishEnergy', '>', 0).get();

    let expiredCount = 0;
    let expiredTotalEnergy = 0;
    let remindedCount = 0;

    for (const doc of snap.docs) {
      const u = doc.data() || {};
      const energy = Number(u.wishEnergy || 0);
      if (energy <= 0) continue;

      const expDate: Date | null =
        u.wishEnergyExpiresAt && typeof u.wishEnergyExpiresAt.toDate === 'function'
          ? u.wishEnergyExpiresAt.toDate()
          : null;
      if (!expDate) continue;

      if (expDate.getTime() < now.getTime()) {
        // 透過原子 Transaction 重新確認是否仍已過期，避免與玩家同毫秒抽卡展延發生競態覆寫
        const expiredEnergy = await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(doc.ref);
          if (!freshSnap.exists) return 0;
          const fresh = freshSnap.data() || {};
          const freshEnergy = Number(fresh.wishEnergy || 0);
          if (!Number.isFinite(freshEnergy) || freshEnergy <= 0) return 0;
          const freshExp: Date | null =
            fresh.wishEnergyExpiresAt && typeof fresh.wishEnergyExpiresAt.toDate === 'function'
              ? fresh.wishEnergyExpiresAt.toDate()
              : null;
          if (!freshExp || freshExp.getTime() >= Date.now()) return 0;

          tx.update(doc.ref, {
            wishEnergy: 0,
            wishEnergyExpiresAt: null,
            wishEnergyExpiryNotifiedAt: null,
          });
          tx.set(db.collection('wish_energy_logs').doc(), {
            uid: doc.id,
            type: 'expire',
            delta: -freshEnergy,
            balanceAfter: 0,
            note: '連續 90 天無許願抽卡紀錄，排程自動歸零過期能量',
            createdAt: FieldValue.serverTimestamp(),
          });
          return freshEnergy;
        });
        if (expiredEnergy > 0) {
          expiredCount++;
          expiredTotalEnergy += expiredEnergy;
        }
      } else if (
        expDate.getTime() <= sevenDaysLater.getTime() &&
        !u.wishEnergyExpiryNotifiedAt
      ) {
        // 到期前 7 天發送站內信促活提醒
        const daysLeft = Math.max(
          1,
          Math.ceil((expDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
        );
        const batch = db.batch();
        batch.set(db.collection('siteMessages').doc(), {
          recipientId: doc.id,
          recipientName: String(u.displayName || u.username || '會員'),
          senderId: 'system',
          senderName: 'P+Carder 系統通知',
          direction: 'admin_to_user',
          title: `您的 ${energy.toLocaleString()} 許願能量將於 ${daysLeft} 天後到期`,
          content: `提醒您，帳戶內目前持有 ${energy.toLocaleString()} 許願能量，將於 ${daysLeft} 天後到期歸零。只要在期限內於「許願卡包」進行任一筆抽卡（最低 100 鑽），全部能量將自動再展延 90 天！`,
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        batch.update(doc.ref, {
          wishEnergyExpiryNotifiedAt: Timestamp.fromDate(now),
        });
        await batch.commit();
        remindedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      checkedUsers: snap.size,
      remindedCount,
      expiredCount,
      expiredTotalEnergy: Math.round(expiredTotalEnergy * 100) / 100,
    });
  } catch (err: any) {
    console.error('[GET /api/cron/wish-energy-expiry] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '排程執行失敗' }, { status: 500 });
  }
}
