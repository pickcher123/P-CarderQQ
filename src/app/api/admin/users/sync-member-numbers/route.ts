import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { backfillAllMemberNumbers } from '@/lib/member-number-server';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/users/sync-member-numbers
 * 管理員一鍵補齊所有尚未擁有永久編號的會員（依註冊時間 createdAt 由舊到新接續配號）
 */
export async function POST(req: NextRequest) {
  try {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) return authCheck.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '伺服器資料庫連線尚未就緒，請稍後再試。' },
        { status: 503 }
      );
    }

    const summary = await backfillAllMemberNumbers(db);
    return NextResponse.json({
      success: true,
      ...summary,
    });
  } catch (err: any) {
    console.error('[sync-member-numbers] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '補齊會員編號失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
