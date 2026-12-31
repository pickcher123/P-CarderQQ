import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest, isValidDocId } from '@/lib/server-auth';
import { getTaiwanDateString } from '@/lib/daily-wheel';
import {
  WISH_LOCK_COST_DIAMONDS,
  getDailyFreeLockQuota,
} from '@/lib/wish-pack-math';
import { fetchActiveDrawPoolCardIds } from '@/lib/wish-pack-sync';

export const dynamic = 'force-dynamic';

const LOCK_DURATION_MS = 5 * 60 * 1000; // 5 分鐘鎖定保護
const COOLDOWN_DURATION_MS = 30 * 60 * 1000; // 解鎖後 30 分鐘冷卻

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
    const isSharedB = body.source === 'shared';
    if (!isValidDocId(cardId)) {
      return NextResponse.json({ success: false, error: '無效的卡片 ID' }, { status: 400 });
    }

    const nowMs = Date.now();
    const lockUntilMs = nowMs + LOCK_DURATION_MS;
    const cooldownUntilMs = lockUntilMs + COOLDOWN_DURATION_MS;
    const todayStr = getTaiwanDateString();

    const activeDrawPoolCardIds = await fetchActiveDrawPoolCardIds(db);

    const result = await db.runTransaction(async (tx) => {
      const userRef = db.collection('users').doc(uid);
      const cardRef = db.collection(isSharedB ? 'wish_shared_pools' : 'wish_catalog').doc(cardId);

      const [userSnap, cardSnap] = await Promise.all([tx.get(userRef), tx.get(cardRef)]);
      if (!userSnap.exists) throw new Error('找不到會員資料');
      if (!cardSnap.exists) throw new Error('找不到該張目標卡片');

      const u = userSnap.data() || {};
      const c = cardSnap.data() || {};

      if (isSharedB && c.rewardTier !== 'B' && c.rewardTier !== 'C') {
        throw new Error('共用池僅開放鎖定 B 賞或 C 賞目標卡片。');
      }

      // 無限供應品項 (stock === -1) 或已無庫存皆不可鎖定，避免惡意鎖住共用池常駐獎項
      if (!c.isActive || Number(c.stock ?? 0) < 1) {
        throw new Error('此卡片已無庫存、已下架或不支援單獨鎖定。');
      }

      // 若綁定卡片總管主檔，同步驗證 allCards 尚未售出，且未被活躍抽卡卡池佔用
      const sourceCardId = String(c.sourceCardId || '').trim();
      if (activeDrawPoolCardIds.has(cardId) || (sourceCardId && activeDrawPoolCardIds.has(sourceCardId))) {
        throw new Error('此卡片目前已上架於一番賞卡池，無法於許願池鎖定。');
      }
      if (sourceCardId) {
        const srcSnap = await tx.get(db.collection('allCards').doc(sourceCardId));
        const sd = srcSnap.exists ? (srcSnap.data() || {}) : null;
        if (!sd || sd.isSold === true || sd.status === 'sold') {
          throw new Error('此卡片已售出或下架，無法鎖定。');
        }
      }

      // 檢查是否已被他人鎖定
      const cardResUntil = toMillis(c.reservedUntil);
      if (cardResUntil && cardResUntil > nowMs && c.reservedByUid && c.reservedByUid !== uid) {
        const remainMin = Math.max(1, Math.ceil((cardResUntil - nowMs) / 60000));
        throw new Error(`此卡正由其他藏家鎖定保護中（剩餘約 ${remainMin} 分鐘）。`);
      }

      // 檢查是否已鎖定中（本人重複按）
      if (cardResUntil && cardResUntil > nowMs && c.reservedByUid === uid) {
        return {
          alreadyLockedByMe: true,
          reservedUntil: new Date(cardResUntil).toISOString(),
          usedFreeQuota: false,
          diamondsCharged: 0,
          dailyFreeQuota: getDailyFreeLockQuota(u.userLevel),
          freeRemainingToday: Math.max(
            0,
            getDailyFreeLockQuota(u.userLevel) - (u.wishLockFreeDate === todayStr ? Number(u.wishLockFreeUsedToday || 0) : 0)
          ),
          nextPoints: Number(u.points || 0),
        };
      }

      // 檢查每人同時限鎖 1 張
      const userLockedCardId = String(u.wishReservedCardId || '');
      const userLockedUntil = toMillis(u.wishReservedUntil);
      if (userLockedCardId && userLockedCardId !== cardId && userLockedUntil && userLockedUntil > nowMs) {
        const remainMin = Math.max(1, Math.ceil((userLockedUntil - nowMs) / 60000));
        throw new Error(`您目前已鎖定其他卡片（剩餘約 ${remainMin} 分鐘），每人同時限鎖 1 張。`);
      }

      // 檢查同一張卡 30 分鐘冷卻
      const cooldowns =
        u.wishReserveCooldowns && typeof u.wishReserveCooldowns === 'object'
          ? u.wishReserveCooldowns
          : {};
      const cdUntil = toMillis(cooldowns[cardId]);
      if (cdUntil && cdUntil > nowMs) {
        const remainMin = Math.max(1, Math.ceil((cdUntil - nowMs) / 60000));
        throw new Error(`此卡片冷卻中，請於 ${remainMin} 分鐘後再鎖定。`);
      }

      // 判定今日會員階級免費額度 or 扣除 100 鑽石
      const userLevel = String(u.userLevel || '新手收藏家');
      const dailyFreeQuota = getDailyFreeLockQuota(userLevel);
      const usedToday = u.wishLockFreeDate === todayStr ? Number(u.wishLockFreeUsedToday || 0) : 0;
      const hasFreeQuota = dailyFreeQuota > 0 && usedToday < dailyFreeQuota;

      const currentPoints = Number(u.points ?? 0);
      let nextPoints = currentPoints;
      let diamondsCharged = 0;
      let nextUsedToday = usedToday;

      if (hasFreeQuota) {
        nextUsedToday = usedToday + 1;
      } else {
        if (!Number.isFinite(currentPoints) || currentPoints < WISH_LOCK_COST_DIAMONDS) {
          throw new Error(
            `鑽石餘額不足！鎖定保護 5 分鐘需 ${WISH_LOCK_COST_DIAMONDS} 鑽石，您目前餘額為 ${Number.isFinite(currentPoints) ? currentPoints.toLocaleString() : '0'} 鑽石。`
          );
        }
        diamondsCharged = WISH_LOCK_COST_DIAMONDS;
        nextPoints = currentPoints - WISH_LOCK_COST_DIAMONDS;
      }

      tx.update(cardRef, {
        reservedByUid: uid,
        reservedUntil: Timestamp.fromMillis(lockUntilMs),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const userUpdates: Record<string, any> = {
        wishReservedCardId: cardId,
        wishReservedUntil: Timestamp.fromMillis(lockUntilMs),
        [`wishReserveCooldowns.${cardId}`]: Timestamp.fromMillis(cooldownUntilMs),
        wishLockFreeDate: todayStr,
        wishLockFreeUsedToday: nextUsedToday,
      };
      if (diamondsCharged > 0) {
        userUpdates.points = nextPoints;
      }
      tx.update(userRef, userUpdates);

      if (diamondsCharged > 0) {
        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'Draw',
          section: 'wish-pack-lock',
          currency: 'diamond',
          amount: -diamondsCharged,
          details: `許願池鎖定保護 5 分鐘（${String(c.title || '指定卡片')}）- 消耗 ${diamondsCharged} 鑽石`,
          cardName: String(c.title || ''),
          serverVerified: true,
          transactionDate: FieldValue.serverTimestamp(),
        });
      }

      return {
        alreadyLockedByMe: false,
        reservedUntil: new Date(lockUntilMs).toISOString(),
        usedFreeQuota: hasFreeQuota,
        diamondsCharged,
        dailyFreeQuota,
        freeRemainingToday: Math.max(0, dailyFreeQuota - nextUsedToday),
        nextPoints,
      };
    });

    return NextResponse.json({
      success: true,
      cardId,
      ...result,
    });
  } catch (err: any) {
    console.error('[POST /api/wish-pack/reserve] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '鎖定卡片失敗' },
      { status: 400 }
    );
  }
}
