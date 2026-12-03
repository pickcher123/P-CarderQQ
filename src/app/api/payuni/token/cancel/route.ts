import { NextResponse, type NextRequest } from 'next/server';
import admin from 'firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { getAdminDb } from '@/firebase/admin';
import { callPayUniTokenApi, getPayUniCreditTokenForUser } from '@/lib/payuni';

/**
 * 解除會員於 PAYUNi 記憶卡號／約定綁定之信用卡 Token
 * 對應 PAYUNi 文件：信用卡Token取消(約定/記憶卡號)(CREDIT) Ver 1.0 -> /api/credit_bind/cancel
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const userId = auth.user.uid;
    const creditToken = getPayUniCreditTokenForUser(userId);
    const db = getAdminDb();

    let storedCreditHash = '';
    if (db) {
      try {
        const privateSnap = await db
          .collection('users')
          .doc(userId)
          .collection('privatePaymentTokens')
          .doc('payuni')
          .get();
        if (privateSnap.exists) {
          storedCreditHash = String(privateSnap.data()?.creditHash || '').trim();
        }
      } catch (err) {
        console.warn('Failed reading privatePaymentTokens/payuni:', err);
      }
    }

    const cancelResults: Array<{ type: string; status: string; message?: string }> = [];

    // 1. 取消「記憶卡號」(UseTokenType=2, BindVal=CreditToken)
    try {
      const res = await callPayUniTokenApi('/api/credit_bind/cancel', {
        UseTokenType: 2,
        BindVal: creditToken,
        CreditTokenType: 1,
      });
      cancelResults.push({
        type: 'remember_card',
        status: res.status,
        message: res.decrypted?.Message,
      });
    } catch (err: any) {
      console.warn('PAYUNi cancel remember_card (UseTokenType=2) error:', err?.message || err);
      cancelResults.push({
        type: 'remember_card',
        status: 'ERROR',
        message: err?.message,
      });
    }

    // 2. 若有儲存約定綁定之 CreditHash，一併取消「綁定」(UseTokenType=1, BindVal=CreditHash)
    if (storedCreditHash) {
      try {
        const res = await callPayUniTokenApi('/api/credit_bind/cancel', {
          UseTokenType: 1,
          BindVal: storedCreditHash,
          CreditTokenType: 1,
        });
        cancelResults.push({
          type: 'bind_hash',
          status: res.status,
          message: res.decrypted?.Message,
        });
      } catch (err: any) {
        console.warn('PAYUNi cancel bind_hash (UseTokenType=1) error:', err?.message || err);
        cancelResults.push({
          type: 'bind_hash',
          status: 'ERROR',
          message: err?.message,
        });
      }
    }

    // 3. 清除本站 Firestore 記憶卡片顯示與私有 Token 紀錄
    if (db) {
      const batch = db.batch();
      batch.set(
        db.collection('users').doc(userId),
        {
          savedPayUniCard: admin.firestore.FieldValue.delete(),
        },
        { merge: true }
      );
      batch.delete(
        db.collection('users').doc(userId).collection('privatePaymentTokens').doc('payuni')
      );
      await batch.commit();
    }

    const anyPayUniSucceeded = cancelResults.some((r) => r.status === 'SUCCESS');

    return NextResponse.json({
      success: true,
      payuniSynced: anyPayUniSucceeded,
      message: anyPayUniSucceeded
        ? '已成功解除記憶卡號，下次結帳將不會自動帶入舊卡。'
        : '已清除本站記憶卡號紀錄。',
    });
  } catch (error) {
    console.error('PAYUNi Token Cancel Error:', error);
    return NextResponse.json(
      { error: '解除記憶卡號失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
