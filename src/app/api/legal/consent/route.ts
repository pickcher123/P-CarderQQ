import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { CURRENT_TERMS_VERSION, type LegalConsentSource } from '@/lib/legal-consent';

export const dynamic = 'force-dynamic';

const VALID_SOURCES = new Set<LegalConsentSource>(['purchase', 'wish-pack', 'god-pack']);

/**
 * 記錄會員主動勾選同意《服務條款、無七日鑑賞期告知、退費規則與隱私權政策》之伺服器時間戳與稽核紀錄
 */
export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const version =
      typeof body?.version === 'string' && body.version.trim()
        ? body.version.trim().slice(0, 32)
        : CURRENT_TERMS_VERSION;
    const rawSource = String(body?.source || 'purchase') as LegalConsentSource;
    const source: LegalConsentSource = VALID_SOURCES.has(rawSource) ? rawSource : 'purchase';

    const forwardedFor = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '';
    const clientIp = forwardedFor.split(',')[0]?.trim().slice(0, 64) || 'unknown';
    const userAgent = (req.headers.get('user-agent') || '').slice(0, 240);

    const uid = auth.user.uid;
    const batch = db.batch();

    batch.set(
      db.collection('users').doc(uid),
      {
        termsAcceptedVersion: version,
        termsAcceptedAt: FieldValue.serverTimestamp(),
        termsAcceptedSource: source,
      },
      { merge: true }
    );

    batch.set(db.collection('legalConsentLogs').doc(), {
      userId: uid,
      email: auth.user.email || '',
      version,
      source,
      clientIp,
      userAgent,
      acceptedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return NextResponse.json({
      success: true,
      version,
      source,
    });
  } catch (err: any) {
    console.error('[POST /api/legal/consent] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '記錄同意條款失敗' },
      { status: 500 }
    );
  }
}
