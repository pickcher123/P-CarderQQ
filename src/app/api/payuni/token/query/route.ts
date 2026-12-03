import { NextResponse, type NextRequest } from 'next/server';
import { verifyUserRequest } from '@/lib/server-auth';
import { getAdminDb } from '@/firebase/admin';
import { callPayUniTokenApi, getPayUniCreditTokenForUser } from '@/lib/payuni';

export interface SafeSavedCard {
  card6No: string;
  card4No: string;
  cardExpiredDT: string;
  creditTokenExpired?: string;
  creditTokenStatus?: string;
  cardBankName?: string;
}

/**
 * 查詢會員於 PAYUNi 已綁定之信用卡資訊（僅回傳遮罩卡號與效期，絕不外洩 CreditHash）
 * 對應 PAYUNi 文件：信用卡Token查詢(約定)(CREDIT) Ver 1.0 -> /api/credit_bind/query
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const userId = auth.user.uid;
    const creditToken = getPayUniCreditTokenForUser(userId);

    // 1. 優先向 PAYUNi 查詢即時綁定狀態
    try {
      const { status, decrypted } = await callPayUniTokenApi('/api/credit_bind/query', {
        CreditToken: creditToken,
        CreditTokenType: 1,
      });

      if (status === 'SUCCESS' && decrypted) {
        const rawList = Array.isArray(decrypted.Result)
          ? decrypted.Result
          : decrypted.Result && typeof decrypted.Result === 'object'
          ? Object.values(decrypted.Result)
          : [];

        const cards: SafeSavedCard[] = rawList
          .filter((item: any) => item && String(item.CreditTokenStatus ?? '1') === '1')
          .map((item: any) => ({
            card6No: String(item.Card6No || ''),
            card4No: String(item.Card4No || ''),
            cardExpiredDT: String(item.CardExpiredDT || ''),
            creditTokenExpired: String(item.CreditTokenExpired || ''),
            creditTokenStatus: String(item.CreditTokenStatus || '1'),
          }));

        return NextResponse.json({
          success: true,
          source: 'payuni',
          cards,
        });
      }
    } catch (apiErr) {
      // 若正式機尚未設定 Cloud NAT 固定 IP 或為純記憶卡號模式，平滑降級讀取 Firestore 紀錄
      console.warn('PAYUNi credit_bind/query fallback to Firestore:', apiErr);
    }

    // 2. Fallback：讀取 Firestore 上次儲值記憶的安全遮罩卡號資訊
    const db = getAdminDb();
    if (db) {
      const userSnap = await db.collection('users').doc(userId).get();
      const saved = userSnap.data()?.savedPayUniCard;
      if (saved && saved.card4No) {
        return NextResponse.json({
          success: true,
          source: 'firestore',
          cards: [
            {
              card6No: String(saved.card6No || ''),
              card4No: String(saved.card4No || ''),
              cardExpiredDT: String(saved.creditLife || ''),
              cardBankName: String(saved.cardBankName || ''),
            },
          ],
        });
      }
    }

    return NextResponse.json({ success: true, source: 'none', cards: [] });
  } catch (error) {
    console.error('PAYUNi Token Query Error:', error);
    return NextResponse.json(
      { error: '無法查詢已記憶的信用卡資訊，請稍後再試。' },
      { status: 500 }
    );
  }
}
