import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { normalizeInventoryCode } from '@/lib/inventory-code-guard';

export const dynamic = 'force-dynamic';

/**
 * 輕量級全站已使用庫存編號查詢 API
 * - 透過 Firestore Admin SDK `.select('inventoryCode')` 僅讀取編號欄位
 * - 徹底取代前端整庫下載 `allCards` / `privateVaultCards`（含大量 Base64 圖檔），節省 99% 頻寬
 */
export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const [allSnap, privSnap] = await Promise.all([
      db.collection('allCards').select('inventoryCode').get(),
      db.collection('privateVaultCards').select('inventoryCode').get().catch(() => null),
    ]);

    const codes = new Set<string>();
    const privateCodes: string[] = [];

    allSnap.forEach((doc) => {
      const code = normalizeInventoryCode((doc.data() as any)?.inventoryCode);
      if (code) codes.add(code);
    });

    privSnap?.forEach((doc) => {
      const code = normalizeInventoryCode((doc.data() as any)?.inventoryCode);
      if (code) {
        codes.add(code);
        privateCodes.push(code);
      }
    });

    return NextResponse.json({
      success: true,
      codes: Array.from(codes),
      privateCodes,
      total: codes.size,
    });
  } catch (error: any) {
    console.error('[GET /api/admin/cards/used-codes] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '讀取庫存編號失敗' },
      { status: 500 }
    );
  }
}
