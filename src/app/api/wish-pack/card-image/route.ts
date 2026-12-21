import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

const ALLOWED_COLLECTIONS = new Set(['wish_catalog', 'wish_shared_pools', 'allCards']);

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const col = (searchParams.get('col') || '').trim();
    const id = (searchParams.get('id') || '').trim();
    const side = searchParams.get('side') === 'back' ? 'backImageUrl' : 'imageUrl';

    if (!ALLOWED_COLLECTIONS.has(col) || !id || id.includes('/')) {
      return new NextResponse('Bad Request', { status: 400 });
    }

    const db = getAdminDb();
    if (!db) {
      return new NextResponse('Service Unavailable', { status: 503 });
    }

    const docRef = db.collection(col).doc(id);
    const [snap] = await db.getAll(docRef, {
      fieldMask: col === 'allCards' ? [side] : [side, 'sourceCardId'],
    });
    if (!snap || !snap.exists) {
      return new NextResponse('Not Found', { status: 404 });
    }

    const data = snap.data() || {};
    let rawUrl = typeof data[side] === 'string' ? data[side].trim() : '';
    if (!rawUrl && col !== 'allCards' && typeof data.sourceCardId === 'string' && data.sourceCardId.trim()) {
      const [srcSnap] = await db.getAll(db.collection('allCards').doc(data.sourceCardId.trim()), {
        fieldMask: [side],
      });
      if (srcSnap && srcSnap.exists) {
        const srcData = srcSnap.data() || {};
        rawUrl = typeof srcData[side] === 'string' ? srcData[side].trim() : '';
      }
    }
    if (!rawUrl) {
      return new NextResponse('Not Found', { status: 404 });
    }

    // 若為外部圖片網址，直接重導向並加上長效快取標頭，減少重複轉址與 Firestore 讀取
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      return new NextResponse(null, {
        status: 302,
        headers: {
          Location: rawUrl,
          'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        },
      });
    }

    // 若為 Base64 data URI，解碼為二進位圖片並加上長效快取
    const match = rawUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return new NextResponse('Unsupported Image Format', { status: 415 });
    }

    const contentType = match[1];
    const buffer = Buffer.from(match[2], 'base64');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    });
  } catch (err) {
    console.error('[GET /api/wish-pack/card-image] error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
