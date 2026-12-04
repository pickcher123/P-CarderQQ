'use server'

import { adminDb, adminAuth } from '@/lib/firebase-admin';
import * as admin from 'firebase-admin';
import { isSuperAdminEmail } from '@/hooks/use-is-admin';

// Firestore 單一 Transaction 寫入上限為 500 筆，保留安全餘裕
const MAX_WRITES_PER_TX = 450;

export async function resetLuckyBagParticipants(idToken: string, luckyBagId: string) {
  try {
    // 1. 以 Firebase ID Token 驗證真實身分（絕不信任前端傳入的 uid）
    if (!idToken || typeof idToken !== 'string') {
      throw new Error('未登入或缺少身分驗證憑證，請重新登入後再試。');
    }
    if (!luckyBagId || typeof luckyBagId !== 'string') {
      throw new Error('缺少福袋編號');
    }
    let decoded: { uid: string; email?: string };
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      throw new Error('身分驗證憑證無效或已過期，請重新登入。');
    }
    const email = (decoded.email || '').toLowerCase().trim();
    if (!isSuperAdminEmail(email)) {
      throw new Error('只有超級管理員可以執行此操作');
    }

    // 2. 全程於 Transaction 內讀取最新福袋與購買紀錄，避免與新購買產生競態
    const bagRef = adminDb.collection('luckBags').doc(luckyBagId);
    const purchasesRef = bagRef.collection('luckBagPurchases');

    const outcome = await adminDb.runTransaction(async (transaction: any) => {
      const bagSnap = await transaction.get(bagRef);
      if (!bagSnap.exists) throw new Error('福袋不存在');
      const bagData = bagSnap.data() as any;

      const bagStatus = String(bagData.status || '');
      if (bagStatus === '已開獎' || bagStatus === 'drawn') {
        throw new Error('此福袋已開獎，無法重置並退款，以免已中獎玩家資產異常。');
      }

      const purchasesSnap = await transaction.get(purchasesRef);

      if (purchasesSnap.empty) {
        transaction.update(bagRef, {
          status: 'draft',
          revealLottery: false,
          winners: {},
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return { empty: true as const };
      }

      const fallbackPrice = Number.isFinite(Number(bagData.price)) ? Math.max(0, Number(bagData.price)) : 0;
      const fallbackCurrency: 'diamond' | 'p-point' = bagData.currency === 'diamond' ? 'diamond' : 'p-point';

      // 依「使用者 + 幣別」統計退款，優先使用購買當下記錄的單價與幣別
      const refunds = new Map<string, { uid: string; currency: 'diamond' | 'p-point'; amount: number; slots: number[] }>();
      purchasesSnap.docs.forEach((doc: any) => {
        const data = doc.data();
        const uid = data.userId;
        if (!uid) return;
        const unitPrice = Number.isFinite(Number(data.unitPrice)) ? Math.max(0, Number(data.unitPrice)) : fallbackPrice;
        const currency: 'diamond' | 'p-point' =
          data.currency === 'diamond' || data.currency === 'p-point' ? data.currency : fallbackCurrency;
        const key = `${uid}__${currency}`;
        const entry: { uid: string; currency: 'diamond' | 'p-point'; amount: number; slots: number[] } =
          refunds.get(key) || { uid, currency, amount: 0, slots: [] };
        entry.amount += unitPrice;
        if (data.spotNumber !== undefined) entry.slots.push(data.spotNumber);
        refunds.set(key, entry);
      });

      const refundList = Array.from(refunds.values());
      const estimatedWrites = purchasesSnap.size + refundList.length * 2 + 1;
      if (estimatedWrites > MAX_WRITES_PER_TX) {
        throw new Error(`參與紀錄過多（約 ${estimatedWrites} 筆寫入），超過單次重置上限，請聯繫工程人員分批處理。`);
      }

      // 先完成所有讀取
      const uniqueUids = Array.from(new Set(refundList.map((r) => r.uid)));
      const userSnaps = await Promise.all(
        uniqueUids.map((uid) => transaction.get(adminDb.collection('users').doc(uid)))
      );
      const userExists = new Map<string, boolean>();
      userSnaps.forEach((snap: any, i: number) => userExists.set(uniqueUids[i], snap.exists));

      // 再執行所有寫入
      for (const refund of refundList) {
        if (!userExists.get(refund.uid) || refund.amount <= 0) continue;
        const walletField = refund.currency === 'diamond' ? 'points' : 'bonusPoints';
        transaction.update(adminDb.collection('users').doc(refund.uid), {
          [walletField]: admin.firestore.FieldValue.increment(refund.amount),
        });
        transaction.set(adminDb.collection('transactions').doc(), {
          userId: refund.uid,
          amount: refund.amount,
          currency: refund.currency,
          transactionType: 'Refund',
          section: 'lucky-bag',
          source: 'lucky-bag',
          metadata: {
            luckBagId: luckyBagId,
            message: `福袋活動重置退款 (${refund.currency === 'diamond' ? '鑽石' : 'P+卡幣'}, 共 ${refund.slots.length} 格)`,
            slots: refund.slots,
          },
          transactionDate: admin.firestore.FieldValue.serverTimestamp(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      purchasesSnap.docs.forEach((pDoc: any) => {
        transaction.delete(pDoc.ref);
      });

      transaction.update(bagRef, {
        status: 'draft',
        revealLottery: false,
        winners: {},
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return { empty: false as const };
    });

    return outcome.empty
      ? { success: true, message: '無參與者，福袋已直接重置為草稿狀態' }
      : { success: true };
  } catch (error: any) {
    console.error('Reset Lucky Bag Error:', error);
    return { success: false, error: error.message };
  }
}
