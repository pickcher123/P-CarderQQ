import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { normalizeWishPackRtp } from '@/lib/wish-pack-math';
import type { WishCatalogCard, WishSharedPoolItem, WishUserEnergyState } from '@/types/wish-pack';

export const dynamic = 'force-dynamic';

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function sanitizeCatalogImageUrl(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (s.startsWith('data:') && s.length > 16384) return '';
  return s;
}

export async function GET(req: Request) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒，請稍後再試。' },
        { status: 503 }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminAuth = getAdminAuth();
    let currentUid: string | null = null;
    if (idToken && adminAuth) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        currentUid = decoded.uid;
      } catch {
        // ignore invalid token
      }
    }

    const nowMsForReserve = Date.now();
    const [catalogSnap, sharedSnap, rtpSnap] = await Promise.all([
      db.collection('wish_catalog').where('isActive', '==', true).get(),
      db.collection('wish_shared_pools').where('isActive', '==', true).get(),
      db.collection('systemConfig').doc('wishPackRtp').get().catch(() => null),
    ]);
    const rtpConfig = normalizeWishPackRtp(rtpSnap?.exists ? (rtpSnap.data() as any) : null);

    const catalog: WishCatalogCard[] = catalogSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const resIso = toIso(d.reservedUntil);
        const resMs = resIso ? new Date(resIso).getTime() : null;
        const isActivelyReserved = Boolean(resMs && resMs > nowMsForReserve && d.reservedByUid);
        return {
          id: doc.id,
          sourceCardId: String(d.sourceCardId || ''),
          title: String(d.title || '未命名卡片'),
          sport: (d.sport || 'basketball') as WishCatalogCard['sport'],
          imageUrl: sanitizeCatalogImageUrl(d.imageUrl),
          backImageUrl: sanitizeCatalogImageUrl(d.backImageUrl) || undefined,
          value: Number(d.value || 0),
          stock: Number(d.stock || 0),
          buybackDiamonds: Number(d.buybackDiamonds || 0),
          isActive: Boolean(d.isActive),
          reservedUntil: isActivelyReserved ? resIso : null,
          reservedByMe: Boolean(isActivelyReserved && currentUid && d.reservedByUid === currentUid),
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .filter((c) => c.stock >= 1 && c.value > 0)
      .sort((a, b) => b.value - a.value);

    const tierOrder: Record<string, number> = { B: 0, C: 1, D: 2 };
    const sharedPools: WishSharedPoolItem[] = sharedSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        return {
          id: doc.id,
          sourceCardId: String(d.sourceCardId || ''),
          priceTier: (['light', 'mid', 'high'].includes(d.priceTier) ? d.priceTier : 'mid') as WishSharedPoolItem['priceTier'],
          rewardTier: (['B', 'C', 'D'].includes(d.rewardTier) ? d.rewardTier : 'D') as WishSharedPoolItem['rewardTier'],
          sport: (d.sport || 'basketball') as WishSharedPoolItem['sport'],
          title: String(d.title || '未命名獎項'),
          imageUrl: sanitizeCatalogImageUrl(d.imageUrl),
          backImageUrl: sanitizeCatalogImageUrl(d.backImageUrl) || undefined,
          value: Number(d.value || 0),
          buybackDiamonds: Number(d.buybackDiamonds || 0),
          stock: Number(d.stock ?? -1),
          isActive: Boolean(d.isActive),
          isPoints: Boolean(d.isPoints),
          points: Number(d.points || 0),
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .filter((s) => s.stock === -1 || s.stock >= 1)
      .sort((a, b) => {
        const td = (tierOrder[a.rewardTier] ?? 9) - (tierOrder[b.rewardTier] ?? 9);
        return td !== 0 ? td : b.value - a.value;
      });

    // 若請求附帶登入 Token，順便回傳會員的許願能量與已存選擇
    let userState: WishUserEnergyState | null = null;
    let userPoints: number | null = null;
    let userBonusPoints: number | null = null;

    if (currentUid) {
      try {
        const userSnap = await db.collection('users').doc(currentUid).get();
        if (userSnap.exists) {
          const u = userSnap.data() || {};
          const nowMs = Date.now();
          const expIso = toIso(u.wishEnergyExpiresAt);
          const expMs = expIso ? new Date(expIso).getTime() : null;
          const rawEnergy = Number(u.wishEnergy || 0);
          const isExpired = Boolean(rawEnergy > 0 && expMs !== null && expMs < nowMs);
          const effectiveEnergy = isExpired ? 0 : Math.max(0, rawEnergy);
          const daysRemaining =
            effectiveEnergy > 0 && expMs !== null
              ? Math.max(0, Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000)))
              : null;

          userPoints = Number(u.points || 0);
          userBonusPoints = Number(u.bonusPoints || 0);
          userState = {
            wishEnergy: effectiveEnergy,
            wishEnergyExpiresAt: effectiveEnergy > 0 ? expIso : null,
            isExpired,
            daysRemaining,
            wishSavedCardIds: Array.isArray(u.wishSavedCardIds)
              ? u.wishSavedCardIds.filter((id: any) => typeof id === 'string')
              : [],
          };
        }
      } catch {
        // Token 過期或無效時不阻擋卡庫瀏覽，僅回傳未登入狀態
      }
    }

    return NextResponse.json({
      success: true,
      catalog,
      sharedPools,
      rtpConfig,
      userState,
      userPoints,
      userBonusPoints,
    });
  } catch (err: any) {
    console.error('[GET /api/wish-pack/catalog] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '讀取許願卡庫失敗' },
      { status: 500 }
    );
  }
}
