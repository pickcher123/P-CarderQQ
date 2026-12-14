import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

/**
 * 每日排程：許願能量 90 天滾動展延檢查
 * 1. 到期前 7 天內且尚未提醒：發送站內信促活提醒
 * 2. 已超過到期時間：自動歸零並寫入 wish_energy_logs (type: 'expire')
 */
export async function GET(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get('authorization') || '';
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
    }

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
        // 逾期自動歸零
        const batch = db.batch();
        batch.update(doc.ref, {
          wishEnergy: 0,
          wishEnergyExpiresAt: null,
          wishEnergyExpiryNotifiedAt: null,
        });
        batch.set(db.collection('wish_energy_logs').doc(), {
          uid: doc.id,
          type: 'expire',
          delta: -energy,
          balanceAfter: 0,
          note: '連續 90 天無許願抽卡紀錄，排程自動歸零過期能量',
          createdAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();
        expiredCount++;
        expiredTotalEnergy += energy;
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
          content: `提醒您，帳戶內目前持有 ${energy.toLocaleString()} 許願能量，將於 ${daysLeft} 天後到期歸零。只要在期限內於「許願自組卡包」進行任一筆抽卡（最低 99 鑽），全部能量將自動再展延 90 天！`,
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
