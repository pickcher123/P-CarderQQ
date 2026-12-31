import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getServerCache, setServerCache } from '@/lib/server-cache';
import { isValidDocId } from '@/lib/server-auth';
import { fetchUnrevealedHiddenSpCardIds } from '@/lib/wish-pack-sync';

export const dynamic = 'force-dynamic';

const ALLOWED_COLLECTIONS = new Set(['wish_catalog', 'wish_shared_pools', 'allCards']);
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/avif']);
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;

function notFoundCached() {
  return new NextResponse('Not Found', {
    status: 404,
    headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const col = (searchParams.get('col') || '').trim();
    const id = (searchParams.get('id') || '').trim();
    const side = searchParams.get('side') === 'back' ? 'backImageUrl' : 'imageUrl';

    if (!ALLOWED_COLLECTIONS.has(col) || !isValidDocId(id)) {
      return new NextResponse('Bad Request', { status: 400 });
    }

    const db = getAdminDb();
    if (!db) {
      return new NextResponse('Service Unavailable', { status: 503 });
    }

    const negKey = `card-image:404:${col}:${id}:${side}`;
    if (getServerCache<boolean>(negKey)) {
      return notFoundCached();
    }

    const hiddenSpIds = await fetchUnrevealedHiddenSpCardIds(db);
    if (col === 'allCards' && hiddenSpIds.has(id)) {
      return notFoundCached();
    }

    const docRef = db.collection(col).doc(id);
    const [snap] = await db.getAll(docRef, {
      fieldMask: col === 'allCards' ? [side, 'isPrivate', 'isPrivateVault'] : [side, 'sourceCardId'],
    });
    if (!snap || !snap.exists) {
      setServerCache(negKey, true, NEGATIVE_CACHE_TTL_MS);
      return notFoundCached();
    }

    const data = snap.data() || {};
    if (col === 'allCards' && (data.isPrivate === true || data.isPrivateVault === true)) {
      return notFoundCached();
    }
    if (
      col !== 'allCards' &&
      typeof data.sourceCardId === 'string' &&
      data.sourceCardId.trim() &&
      hiddenSpIds.has(data.sourceCardId.trim())
    ) {
      return notFoundCached();
    }

    let rawUrl = typeof data[side] === 'string' ? data[side].trim() : '';
    if (!rawUrl && col !== 'allCards' && typeof data.sourceCardId === 'string' && isValidDocId(data.sourceCardId.trim())) {
      const [srcSnap] = await db.getAll(db.collection('allCards').doc(data.sourceCardId.trim()), {
        fieldMask: [side, 'isPrivate', 'isPrivateVault'],
      });
      if (srcSnap && srcSnap.exists) {
        const srcData = srcSnap.data() || {};
        if (srcData.isPrivate === true || srcData.isPrivateVault === true) {
          return notFoundCached();
        }
        rawUrl = typeof srcData[side] === 'string' ? srcData[side].trim() : '';
      }
    }
    if (!rawUrl) {
      setServerCache(negKey, true, NEGATIVE_CACHE_TTL_MS);
      return notFoundCached();
    }

    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      let safeRedirectUrl: URL;
      try {
        safeRedirectUrl = new URL(rawUrl);
        if (safeRedirectUrl.protocol !== 'http:' && safeRedirectUrl.protocol !== 'https:') {
          return new NextResponse('Unsupported Image URL', { status: 400 });
        }
      } catch {
        return new NextResponse('Unsupported Image URL', { status: 400 });
      }
      return new NextResponse(null, {
        status: 302,
        headers: {
          Location: safeRedirectUrl.toString(),
          'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const match = rawUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
    if (!match) {
      return new NextResponse('Unsupported Image Format', { status: 415 });
    }
    const contentType = match[1].toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
      return new NextResponse('Unsupported Image Format', { status: 415 });
    }
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType === 'image/jpg' ? 'image/jpeg' : contentType,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('[GET /api/wish-pack/card-image] error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
