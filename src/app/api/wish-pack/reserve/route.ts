import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

const LOCK_DURATION_MS = 10 * 60 * 1000; // 10 分鐘鎖定保護
const COOLDOWN_DURATION_MS = 30 * 60 * 1000; // 解鎖後 30 分鐘冷卻
const ENERGY_THRESHOLD_RATIO = 0.75; // 需達該卡價值的 75%

function toMillis(val: any): number | null {
  if (!val) return null;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;
    const uid = auth.user.uid;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json();
    const cardId = String(body.cardId || '').trim();
    if (!cardId) {
      return NextResponse.json({ success: false, error: '缺少卡片 ID' }, { status: 400 });
    }

    const nowMs = Date.now();
    const lockUntilMs = nowMs + LOCK_DURATION_MS;
    const cooldownUntilMs = lockUntilMs + COOLDOWN_DURATION_MS;

    const result = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const cardRef = db.collection('wish_catalog').doc(cardId);

      const [userSnap, cardSnap] = await Promise.all([tx.get(userRef), tx.get(cardRef)]);
      if (!userSnap.exists) throw new Error('找不到會員資料');
      if (!cardSnap.exists) throw new Error('找不到該張 A 賞卡片');

      const u = userSnap.data() || {};
      const c = cardSnap.data() || {};

      if (!c.isActive || Number(c.stock || 0) < 1) {
        throw new Error('此卡片已無庫存或已下架，無法鎖定。');
      }

      const cardValue = Number(c.value || 0);
      const requiredEnergy = Math.ceil(cardValue * ENERGY_THRESHOLD_RATIO);

      // 檢查有效許願能量
      const expMs = toMillis(u.wishEnergyExpiresAt);
      const rawEnergy = Number(u.wishEnergy || 0);
      const effectiveEnergy = rawEnergy > 0 && (expMs === null || expMs >= nowMs) ? rawEnergy : 0;

      if (effectiveEnergy < requiredEnergy) {
        throw new Error(
          `許願能量不足！鎖定此卡需達 75%（${requiredEnergy.toLocaleString()} 能量），您目前為 ${effectiveEnergy.toLocaleString()} 能量。`
        );
      }

      // 檢查是否已被他人鎖定
      const cardResUntil = toMillis(c.reservedUntil);
      if (cardResUntil && cardResUntil > nowMs && c.reservedByUid && c.reservedByUid !== uid) {
        const remainMin = Math.max(1, Math.ceil((cardResUntil - nowMs) / 60000));
        throw new Error(`此卡正由其他藏家衝刺鎖定中（剩餘約 ${remainMin} 分鐘）。`);
      }

      // 檢查是否已鎖定中（本人重複按）
      if (cardResUntil && cardResUntil > nowMs && c.reservedByUid === uid) {
        return {
          alreadyLockedByMe: true,
          reservedUntil: new Date(cardResUntil).toISOString(),
        };
      }

      // 檢查每人同時限鎖 1 張
      const userLockedCardId = String(u.wishReservedCardId || '');
      const userLockedUntil = toMillis(u.wishReservedUntil);
      if (userLockedCardId && userLockedCardId !== cardId && userLockedUntil && userLockedUntil > nowMs) {
        const remainMin = Math.max(1, Math.ceil((userLockedUntil - nowMs) / 60000));
        throw new Error(`您目前已鎖定其他 A 賞卡片（剩餘約 ${remainMin} 分鐘），每人同時限鎖 1 張。`);
      }

      // 檢查同一張卡 30 分鐘冷卻
      const cooldowns = (u.wishReserveCooldowns && typeof u.wishReserveCooldowns === 'object')
        ? u.wishReserveCooldowns
        : {};
      const cdUntil = toMillis(cooldowns[cardId]);
      if (cdUntil && cdUntil > nowMs) {
        const remainMin = Math.max(1, Math.ceil((cdUntil - nowMs) / 60000));
        throw new Error(`此卡片冷卻中，請於 ${remainMin} 分鐘後再鎖定。`);
      }

      tx.update(cardRef, {
        reservedByUid: uid,
        reservedUntil: Timestamp.fromMillis(lockUntilMs),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(userRef, {
        wishReservedCardId: cardId,
        wishReservedUntil: Timestamp.fromMillis(lockUntilMs),
        [`wishReserveCooldowns.${cardId}`]: Timestamp.fromMillis(cooldownUntilMs),
      });

      return {
        alreadyLockedByMe: false,
        reservedUntil: new Date(lockUntilMs).toISOString(),
      };
    });

    return NextResponse.json({
      success: true,
      cardId,
      reservedUntil: result.reservedUntil,
      alreadyLockedByMe: result.alreadyLockedByMe,
    });
  } catch (err: any) {
    console.error('[POST /api/wish-pack/reserve] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '鎖定卡片失敗' },
      { status: 400 }
    );
  }
}
