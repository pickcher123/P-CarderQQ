import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';
import { fetchActiveDrawPoolCardIds, fetchLiveAllCardsMap, mapAllCardSport } from '@/lib/wish-pack-sync';
import { computeStandardBuybackDiamonds, normalizeWishPackRtp } from '@/lib/wish-pack-math';

/** 同進程併發防重鎖：杜絕 2 個並發同步請求同時為同一 sourceCardId 建兩筆文件 */
const inFlightImportSourceIds = new Set<string>();

/** RTP 密碼錯誤速率限制（每管理員 5 分鐘內最多失敗 5 次） */
const rtpPasswordFailTracker = new Map<string, { count: number; resetAt: number }>();
const RTP_FAIL_WINDOW_MS = 5 * 60 * 1000;
const RTP_MAX_FAILS = 5;

function checkRtpRateLimit(uid: string): boolean {
  const now = Date.now();
  const entry = rtpPasswordFailTracker.get(uid);
  if (!entry || now > entry.resetAt) return true;
  return entry.count < RTP_MAX_FAILS;
}

function recordRtpFailure(uid: string): void {
  const now = Date.now();
  const entry = rtpPasswordFailTracker.get(uid);
  if (!entry || now > entry.resetAt) {
    rtpPasswordFailTracker.set(uid, { count: 1, resetAt: now + RTP_FAIL_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearRtpFailure(uid: string): void {
  rtpPasswordFailTracker.delete(uid);
}

function verifyRtpPassword(input: unknown): { ok: boolean; misconfigured?: boolean } {
  const expected = (process.env.WISH_PACK_RTP_PASSWORD || '').trim();
  if (!expected) {
    // 嚴格 Fail-Closed：未配置環境變數時絕不退回預設硬編碼密碼
    return { ok: false, misconfigured: true };
  }
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return { ok: false };
  const h1 = createHash('sha256').update(raw).digest();
  const h2 = createHash('sha256').update(expected).digest();
  return { ok: timingSafeEqual(h1, h2) };
}

export const dynamic = 'force-dynamic';

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

/** 過濾超大 base64 data URI，避免單一 API 回應超過 32MB 被截斷導致 JSON 解析失敗 */
function sanitizeListImageUrl(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (s.startsWith('data:') && s.length > 4096) return '';
  return s;
}

export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const includeCandidates = searchParams.get('includeCandidates') === '1';

    const [catalogSnap, sharedSnap, drawsSnap, energyUsersSnap, sysSnap, rtpSnap, allCardsSnap, poolsSnap, bettingSnap] = await Promise.all([
      db.collection('wish_catalog')
        .select('sourceCardId', 'title', 'sport', 'imageUrl', 'value', 'stock', 'buybackDiamonds', 'isActive', 'createdAt', 'updatedAt')
        .get(),
      db.collection('wish_shared_pools')
        .select('sourceCardId', 'priceTier', 'rewardTier', 'sport', 'title', 'imageUrl', 'value', 'buybackDiamonds', 'stock', 'isActive', 'isPoints', 'points', 'createdAt', 'updatedAt')
        .get(),
      db.collection('wish_draws').orderBy('createdAt', 'desc').limit(100).get().catch(() => db.collection('wish_draws').limit(100).get()),
      db.collection('users').where('bonusPoints', '>', 0).select('bonusPoints').get().catch(() => null),
      db.collection('systemConfig').doc('main').get().catch(() => null),
      db.collection('systemConfig').doc('wishPackRtp').get().catch(() => null),
      includeCandidates
        ? db.collection('allCards')
            .select('name', 'title', 'category', 'sport', 'imageUrl', 'sellPrice', 'price', 'value', 'marketValue', 'isSold', 'status')
            .get()
            .catch(() => null)
        : Promise.resolve(null),
      includeCandidates
        ? db.collection('cardPools').select('cards', 'kujiTickets', 'lastPrizeCardId', 'lastPrizeClaimed', 'status', 'remainingPacks').get().catch(() => null)
        : Promise.resolve(null),
      includeCandidates
        ? db.collection('betting-items').select('allCardIds', 'soldCardIds', 'status').get().catch(() => null)
        : Promise.resolve(null),
    ]);

    const rtpConfig = normalizeWishPackRtp(rtpSnap?.exists ? (rtpSnap.data() as any) : null);

    const parsePrice = (raw: unknown): number => {
      if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw) : 0;
      if (typeof raw === 'string') {
        const cleaned = raw.replace(/[^0-9.]/g, '');
        const n = Number(cleaned);
        return Number.isFinite(n) ? Math.round(n) : 0;
      }
      return 0;
    };

    const sysData = sysSnap?.exists ? (sysSnap.data() as any) : null;
    const isWishPackEnabled =
      typeof sysData?.featureFlags?.isWishPackEnabled === 'boolean'
        ? sysData.featureFlags.isWishPackEnabled
        : true;

    // 收集所有已被「其他卡池 / 拼卡 / 許願 A 賞 / 許願 BCD 賞」調用的卡片 ID，嚴格禁止重複調用
    const usedCardIds = new Set<string>();

    catalogSnap.docs.forEach((doc) => {
      const sid = String((doc.data() as any)?.sourceCardId || '');
      if (sid) usedCardIds.add(sid);
    });
    sharedSnap.docs.forEach((doc) => {
      const sid = String((doc.data() as any)?.sourceCardId || '');
      if (sid) usedCardIds.add(sid);
    });
    if (poolsSnap) {
      poolsSnap.docs.forEach((doc) => {
        const p = doc.data() || {};
        if (String(p.status || '').toLowerCase() === 'ended') return;
        if (Array.isArray(p.cards)) {
          p.cards.forEach((c: any) => {
            if (c?.cardId && (c.quantity === undefined || Number(c.quantity) > 0)) {
              usedCardIds.add(String(c.cardId));
            }
          });
        }
        if (Array.isArray(p.kujiTickets)) {
          p.kujiTickets.forEach((t: any) => {
            if (t?.cardId && !t.isDrawn) usedCardIds.add(String(t.cardId));
          });
        }
        if (p.lastPrizeCardId && !p.lastPrizeClaimed) {
          usedCardIds.add(String(p.lastPrizeCardId));
        }
      });
    }
    if (bettingSnap) {
      bettingSnap.docs.forEach((doc) => {
        const b = doc.data() || {};
        const soldSet = new Set(Array.isArray(b.soldCardIds) ? b.soldCardIds.map(String) : []);
        if (Array.isArray(b.allCardIds)) {
          b.allCardIds.forEach((cid: any) => {
            const s = String(cid || '');
            if (s && !soldSet.has(s)) usedCardIds.add(s);
          });
        }
      });
    }

    const availableAllCards = allCardsSnap
      ? allCardsSnap.docs
          .map((doc) => {
            const d = doc.data() || {};
            const isSold = Boolean(d.isSold) || String(d.status || '').toLowerCase() === 'sold';
            const val = parsePrice(d.sellPrice ?? d.price ?? d.value ?? d.marketValue ?? 0);
            return {
              id: doc.id,
              title: String(d.name || d.title || '未命名卡片'),
              category: String(d.category || d.sport || 'basketball'),
              imageUrl: sanitizeListImageUrl(d.imageUrl),
              backImageUrl: '',
              value: val,
              isSold,
              alreadyImported: usedCardIds.has(doc.id),
            };
          })
          .filter((c) => !c.isSold && !c.alreadyImported && c.value <= 300000)
          .sort((a, b) => b.value - a.value)
      : [];

    const adminSourceIds: string[] = [];
    catalogSnap.docs.forEach((doc) => {
      const sid = String((doc.data() as any)?.sourceCardId || '').trim();
      if (sid) adminSourceIds.push(sid);
    });
    sharedSnap.docs.forEach((doc) => {
      const sid = String((doc.data() as any)?.sourceCardId || '').trim();
      if (sid) adminSourceIds.push(sid);
    });
    const [liveAllCardsMap, activeDrawPoolCardIds] = await Promise.all([
      fetchLiveAllCardsMap(db, adminSourceIds),
      fetchActiveDrawPoolCardIds(db),
    ]);

    const seenAdminSourceIds = new Set<string>();
    const catalog = catalogSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const sid = String(d.sourceCardId || '').trim();
        const live = sid ? liveAllCardsMap.get(sid) : undefined;
        const resolvedValue = live && live.exists ? live.value : Number(d.value || 0);
        const rawDocStock = d.stock === undefined || d.stock === null ? 1 : Number(d.stock);
        const resolvedStock = live ? (live.isSold || !live.exists ? 0 : Math.max(0, rawDocStock)) : Math.max(0, rawDocStock);
        const occupiedByDrawPool = Boolean(sid && activeDrawPoolCardIds.has(sid));
        return {
          id: doc.id,
          sourceCardId: sid,
          title: live && live.exists ? live.title : String(d.title || ''),
          sport: live && live.exists ? live.sport : mapAllCardSport(d.sport, 'other'),
          imageUrl: sanitizeListImageUrl(live && live.exists ? live.imageUrl : d.imageUrl) || (sid ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sid)}&side=front` : ''),
          backImageUrl: sanitizeListImageUrl(live && live.exists ? live.backImageUrl : d.backImageUrl),
          value: resolvedValue,
          stock: resolvedStock,
          buybackDiamonds: live && live.exists ? computeStandardBuybackDiamonds(resolvedValue, 'A') : Number(d.buybackDiamonds || computeStandardBuybackDiamonds(resolvedValue, 'A')),
          isActive: Boolean(d.isActive),
          occupiedByDrawPool,
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .sort((a, b) => {
        // 排序讓有效且有庫存的排前面，去重時優先保留有效文件
        const aScore = a.isActive && a.stock > 0 ? 1 : 0;
        const bScore = b.isActive && b.stock > 0 ? 1 : 0;
        if (bScore !== aScore) return bScore - aScore;
        return b.value - a.value;
      })
      .filter((c) => {
        if (!c.sourceCardId) return true;
        if (seenAdminSourceIds.has(c.sourceCardId)) return false;
        seenAdminSourceIds.add(c.sourceCardId);
        return true;
      })
      .sort((a, b) => b.value - a.value);

    const sharedPools = sharedSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        const sid = String(d.sourceCardId || '').trim();
        const live = sid ? liveAllCardsMap.get(sid) : undefined;
        const resolvedValue = live && live.exists ? live.value : Number(d.value || 0);
        const resolvedStock = live ? (live.isSold || !live.exists ? 0 : Number(d.stock ?? 1)) : Number(d.stock ?? -1);
        const occupiedByDrawPool = Boolean(sid && activeDrawPoolCardIds.has(sid));
        return {
          id: doc.id,
          sourceCardId: sid,
          priceTier: String(d.priceTier || 'mid'),
          rewardTier: String(d.rewardTier || 'D'),
          sport: live && live.exists ? live.sport : mapAllCardSport(d.sport, 'other'),
          title: live && live.exists ? live.title : String(d.title || ''),
          imageUrl: sanitizeListImageUrl(live && live.exists ? live.imageUrl : d.imageUrl) || (sid ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sid)}&side=front` : ''),
          backImageUrl: sanitizeListImageUrl(live && live.exists ? live.backImageUrl : d.backImageUrl),
          value: resolvedValue,
          buybackDiamonds: live && live.exists ? computeStandardBuybackDiamonds(resolvedValue, d.rewardTier) : Number(d.buybackDiamonds || computeStandardBuybackDiamonds(resolvedValue, d.rewardTier)),
          stock: resolvedStock,
          isActive: Boolean(d.isActive),
          occupiedByDrawPool,
          isPoints: Boolean(d.isPoints),
          points: Number(d.points || 0),
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .sort((a, b) => {
        const aScore = a.isActive && (a.stock === -1 || a.stock > 0) ? 1 : 0;
        const bScore = b.isActive && (b.stock === -1 || b.stock > 0) ? 1 : 0;
        if (bScore !== aScore) return bScore - aScore;
        return b.value - a.value;
      })
      .filter((s) => {
        if (!s.sourceCardId || s.isPoints) return true;
        if (seenAdminSourceIds.has(s.sourceCardId)) return false;
        seenAdminSourceIds.add(s.sourceCardId);
        return true;
      })
      .sort((a, b) => b.value - a.value);

    let totalDraws = 0;
    let totalRevenue = 0;
    let totalIssuedValue = 0;
    const recentDraws = drawsSnap.docs.slice(0, 30).map((doc) => {
      const d = doc.data() || {};
      const results = Array.isArray(d.results) ? d.results : [];
      const issued = results.reduce((acc: number, r: any) => acc + Number(r?.value || 0), 0);
      return {
        id: doc.id,
        uid: String(d.uid || ''),
        singlePrice: Number(d.singlePrice || 0),
        drawCount: Number(d.drawCount || 0),
        totalCost: Number(d.totalCost || 0),
        totalEnergyGained: Number(d.totalEnergyGained || 0),
        issuedValue: issued,
        aHits: results.filter((r: any) => r?.tier === 'A').length,
        createdAt: toIso(d.createdAt),
      };
    });

    drawsSnap.docs.forEach((doc) => {
      const d = doc.data() || {};
      totalDraws += Number(d.drawCount || 0);
      totalRevenue += Number(d.totalCost || 0);
      const results = Array.isArray(d.results) ? d.results : [];
      totalIssuedValue += results.reduce((acc: number, r: any) => acc + Number(r?.value || 0), 0);
    });

    let activeEnergyLiability = 0;
    let activeEnergyHolders = 0;
    if (energyUsersSnap) {
      energyUsersSnap.docs.forEach((doc) => {
        const u = doc.data() || {};
        const bp = Number(u.bonusPoints || 0);
        if (bp > 0) {
          activeEnergyLiability += bp;
          activeEnergyHolders += 1;
        }
      });
    }

    const realizedMarginPct =
      totalRevenue > 0
        ? Math.round(((totalRevenue - totalIssuedValue) / totalRevenue) * 10000) / 100
        : 0;

    return NextResponse.json({
      success: true,
      isWishPackEnabled,
      rtpConfig,
      catalog,
      sharedPools,
      availableAllCards,
      stats: {
        totalDraws,
        totalRevenue,
        totalIssuedValue,
        realizedMarginPct,
        activeEnergyLiability: Math.round(activeEnergyLiability * 100) / 100,
        activeEnergyHolders,
      },
      recentDraws,
    });
  } catch (err: any) {
    console.error('[GET /api/admin/wish-pack] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '讀取失敗' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json();

    // 0. 驗證 RTP 保護密碼（解鎖面板用）
    if (body.target === 'verify_rtp_password') {
      if (!checkRtpRateLimit(auth.user.uid)) {
        return NextResponse.json({ success: false, error: '密碼錯誤次數過多，請 5 分鐘後再試' }, { status: 429 });
      }
      const pwCheck = verifyRtpPassword(body.password);
      if (pwCheck.misconfigured) {
        return NextResponse.json({ success: false, error: '伺服器尚未設定 WISH_PACK_RTP_PASSWORD 環境變數，請先完成設定' }, { status: 503 });
      }
      if (!pwCheck.ok) {
        recordRtpFailure(auth.user.uid);
        return NextResponse.json({ success: false, error: 'RTP 安全密碼錯誤，拒絕解鎖' }, { status: 403 });
      }
      clearRtpFailure(auth.user.uid);
      return NextResponse.json({ success: true });
    }

    // 0.5 更新許願池 RTP 設定（強制後端驗證密碼 + 安全上下限檢查）
    if (body.target === 'update_rtp') {
      if (!checkRtpRateLimit(auth.user.uid)) {
        return NextResponse.json({ success: false, error: '密碼錯誤次數過多，請 5 分鐘後再試' }, { status: 429 });
      }
      const pwCheck = verifyRtpPassword(body.password);
      if (pwCheck.misconfigured) {
        return NextResponse.json({ success: false, error: '伺服器尚未設定 WISH_PACK_RTP_PASSWORD 環境變數，無法修改' }, { status: 503 });
      }
      if (!pwCheck.ok) {
        recordRtpFailure(auth.user.uid);
        return NextResponse.json({ success: false, error: 'RTP 安全密碼錯誤，無法修改' }, { status: 403 });
      }
      clearRtpFailure(auth.user.uid);
      const nextRtp = normalizeWishPackRtp(body.rtp);
      const totalRtp =
        nextRtp.lambdaA + nextRtp.lambdaB + nextRtp.lambdaC + nextRtp.lambdaD + nextRtp.energyRate;
      if (totalRtp < 0.3 || totalRtp > 0.95) {
        return NextResponse.json(
          { success: false, error: `總 RTP（${(totalRtp * 100).toFixed(1)}%）必須介於 30% ～ 95% 之間` },
          { status: 400 }
        );
      }
      await db
        .collection('systemConfig')
        .doc('wishPackRtp')
        .set(
          {
            ...nextRtp,
            updatedBy: auth.user?.uid || 'admin',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      return NextResponse.json({ success: true, rtpConfig: nextRtp });
    }

    // 1. 切換前台顯示開關 (systemConfig/main -> featureFlags.isWishPackEnabled)
    if (body.target === 'toggle_feature') {
      const enabled = Boolean(body.enabled);
      await db
        .collection('systemConfig')
        .doc('main')
        .set({ featureFlags: { isWishPackEnabled: enabled } }, { merge: true });
      return NextResponse.json({ success: true, isWishPackEnabled: enabled });
    }

    // 1.5 切換隨機球員小卡（10/40 鑽）開關 (systemConfig/wishPackRtp -> enableRandomFillerCards)
    if (body.target === 'toggle_random_filler') {
      const enabled = Boolean(body.enabled);
      await db
        .collection('systemConfig')
        .doc('wishPackRtp')
        .set(
          {
            enableRandomFillerCards: enabled,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      return NextResponse.json({ success: true, enableRandomFillerCards: enabled });
    }

    // 1.5 當卡片被調用到其他池子（cardPools / betting-items）時，自動從許願池下架（避免重複開出）
    if (body.target === 'delist_assigned_cards') {
      const cardIds: string[] = Array.isArray(body.cardIds)
        ? Array.from(new Set(body.cardIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
        : [];
      if (cardIds.length === 0) {
        return NextResponse.json({ success: true, delistedCount: 0 });
      }
      const idSet = new Set(cardIds);
      const [catSnap, shSnap] = await Promise.all([
        db.collection('wish_catalog').select('sourceCardId', 'isActive', 'stock').get(),
        db.collection('wish_shared_pools').select('sourceCardId', 'isActive', 'stock').get(),
      ]);
      let batch = db.batch();
      let ops = 0;
      let delistedCount = 0;

      for (const snap of [...catSnap.docs, ...shSnap.docs]) {
        const d = snap.data() || {};
        const sid = String(d.sourceCardId || '').trim();
        if (!sid || !idSet.has(sid)) continue;
        if (!d.isActive && Number(d.stock || 0) === 0) continue;
        batch.update(snap.ref, {
          isActive: false,
          stock: 0,
          updatedAt: FieldValue.serverTimestamp(),
        });
        ops++;
        delistedCount++;
        if (ops >= 400) {
          await batch.commit();
          batch = db.batch();
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
      return NextResponse.json({ success: true, delistedCount });
    }

    // 1.6 清除許願卡包與每日轉盤測試數據（供後台「清除全站測試數據」透過 Admin SDK 安全呼叫）
    if (body.target === 'clear_test_data') {
      const clearCollection = async (colName: string) => {
        const snap = await db.collection(colName).select().get();
        let count = 0;
        for (let i = 0; i < snap.docs.length; i += 400) {
          const b = db.batch();
          snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
          await b.commit();
          count += Math.min(400, snap.docs.length - i);
        }
        return count;
      };

      const [drawsDeleted, logsDeleted, wheelDeleted] = await Promise.all([
        clearCollection('wish_draws'),
        clearCollection('wish_energy_logs'),
        clearCollection('dailyWheelWinners'),
      ]);

      // 同時解除許願池中所有測試殘留的鎖卡保護狀態
      const [catSnap, shSnap] = await Promise.all([
        db.collection('wish_catalog').select('reservedUntil').get(),
        db.collection('wish_shared_pools').select('reservedUntil').get(),
      ]);
      const lockedDocs = [...catSnap.docs, ...shSnap.docs].filter((d) => Boolean((d.data() as any)?.reservedUntil));
      for (let i = 0; i < lockedDocs.length; i += 400) {
        const b = db.batch();
        lockedDocs.slice(i, i + 400).forEach((d) => {
          b.update(d.ref, {
            reservedByUid: FieldValue.delete(),
            reservedUntil: FieldValue.delete(),
          });
        });
        await b.commit();
      }

      return NextResponse.json({
        success: true,
        deletedCount: drawsDeleted + logsDeleted + wheelDeleted,
        unlockedCards: lockedDocs.length,
      });
    }

    // 2.5 一鍵同步「卡片總管全部未分配卡片」至許願池（自動排除售出與他池佔用，自動分運動與 A/B/C/D 賞）
    if (body.target === 'sync_all_available') {
      const [catalogSnap, sharedSnap, allCardsSnap, poolsSnap, bettingSnap] = await Promise.all([
        db.collection('wish_catalog').select('sourceCardId').get(),
        db.collection('wish_shared_pools').select('sourceCardId').get(),
        db.collection('allCards')
          .select('name', 'title', 'category', 'sport', 'imageUrl', 'backImageUrl', 'sellPrice', 'price', 'value', 'marketValue', 'isSold', 'status')
          .get(),
        db.collection('cardPools').select('cards', 'kujiTickets', 'lastPrizeCardId', 'lastPrizeClaimed', 'status').get().catch(() => null),
        db.collection('betting-items').select('allCardIds', 'soldCardIds').get().catch(() => null),
      ]);

      const usedIds = new Set<string>();
      catalogSnap.docs.forEach((doc) => {
        const sid = String((doc.data() as any)?.sourceCardId || '');
        if (sid) usedIds.add(sid);
      });
      sharedSnap.docs.forEach((doc) => {
        const sid = String((doc.data() as any)?.sourceCardId || '');
        if (sid) usedIds.add(sid);
      });
      poolsSnap?.docs.forEach((doc) => {
        const p = doc.data() || {};
        if (String(p.status || '').toLowerCase() === 'ended') return;
        if (Array.isArray(p.cards)) p.cards.forEach((c: any) => { if (c?.cardId && (c.quantity === undefined || Number(c.quantity) > 0)) usedIds.add(String(c.cardId)); });
        if (Array.isArray(p.kujiTickets)) p.kujiTickets.forEach((t: any) => { if (t?.cardId && !t.isDrawn) usedIds.add(String(t.cardId)); });
        if (p.lastPrizeCardId && !p.lastPrizeClaimed) usedIds.add(String(p.lastPrizeCardId));
      });
      bettingSnap?.docs.forEach((doc) => {
        const b = doc.data() || {};
        const soldSet = new Set(Array.isArray(b.soldCardIds) ? b.soldCardIds.map(String) : []);
        if (Array.isArray(b.allCardIds)) b.allCardIds.forEach((cid: any) => { const s = String(cid || ''); if (s && !soldSet.has(s)) usedIds.add(s); });
      });

      const classifyAutoTier = (val: number): 'A' | 'B' | 'C' | 'D' => {
        if (val >= 8000) return 'A';
        if (val >= 3000) return 'B';
        if (val >= 600) return 'C';
        return 'D';
      };

      const breakdown = { A: 0, B: 0, C: 0, D: 0 };
      let importedCount = 0;
      let batch = db.batch();
      let opsInBatch = 0;
      const lockedIds: string[] = [];

      try {
        for (const doc of allCardsSnap.docs) {
          if (usedIds.has(doc.id) || inFlightImportSourceIds.has(doc.id)) continue;
          const d = doc.data() || {};
          const isSold = Boolean(d.isSold) || String(d.status || '').toLowerCase() === 'sold';
          if (isSold) continue;

          const rawNum = Number(String(d.sellPrice ?? d.price ?? d.value ?? d.marketValue ?? 0).replace(/[^0-9.]/g, ''));
          const value = Number.isFinite(rawNum) && rawNum > 0 ? Math.round(rawNum) : 0;
          if (value <= 0 || value > 300000) continue;

          inFlightImportSourceIds.add(doc.id);
          lockedIds.push(doc.id);

          const sport = mapAllCardSport(d.category || d.sport, 'other');
          const tier = classifyAutoTier(value);
          const deterministicDocId = `src_${doc.id}`;

          if (tier === 'A') {
            batch.set(
              db.collection('wish_catalog').doc(deterministicDocId),
              cleanFirestoreData({
                sourceCardId: doc.id,
                title: String(d.name || d.title || '未命名卡片'),
                sport,
                imageUrl: sanitizeListImageUrl(d.imageUrl),
                backImageUrl: sanitizeListImageUrl(d.backImageUrl),
                value,
                stock: 1,
                buybackDiamonds: computeStandardBuybackDiamonds(value, 'A'),
                isActive: true,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              })
            );
          } else {
            batch.set(
              db.collection('wish_shared_pools').doc(deterministicDocId),
              cleanFirestoreData({
                sourceCardId: doc.id,
                priceTier: 'mid',
                rewardTier: tier,
                sport,
                title: String(d.name || d.title || '未命名卡片'),
                imageUrl: sanitizeListImageUrl(d.imageUrl),
                backImageUrl: sanitizeListImageUrl(d.backImageUrl),
                value,
                stock: 1,
                buybackDiamonds: computeStandardBuybackDiamonds(value, tier),
                isActive: true,
                isPoints: false,
                points: 0,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              })
            );
          }

          usedIds.add(doc.id);
          breakdown[tier] += 1;
          importedCount += 1;
          opsInBatch += 1;

          if (opsInBatch >= 400) {
            await batch.commit();
            batch = db.batch();
            opsInBatch = 0;
          }
        }

        if (opsInBatch > 0) {
          await batch.commit();
        }
      } finally {
        lockedIds.forEach((cid) => inFlightImportSourceIds.delete(cid));
      }

      return NextResponse.json({ success: true, importedCount, breakdown });
    }

    // 2. 從卡片總管 (allCards) 批次調用匯入至許願池 A 賞 或 B/C/D 賞（支援任意筆數、自動去重防重複）
    if (body.target === 'import_from_all_cards') {
      const cardIds: string[] = Array.isArray(body.cardIds)
        ? Array.from(new Set(body.cardIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
        : [];
      if (cardIds.length === 0) {
        return NextResponse.json({ success: false, error: '請至少選擇 1 張卡片' }, { status: 400 });
      }

      const dest = body.dest === 'auto' ? 'auto' : body.dest === 'shared' ? 'shared' : 'catalog';
      const fixedRewardTier = ['B', 'C', 'D'].includes(body.rewardTier) ? body.rewardTier : 'B';
      const isAutoSync = Boolean(body.autoSync);

      // 先檢查哪些卡片已存在於許願卡池，或已被一般卡池／拼卡佔用，避免重複匯入與一卡多賣
      const [existingCatalogSnap, existingSharedSnap, poolsSnap, bettingSnap] = await Promise.all([
        db.collection('wish_catalog').select('sourceCardId').get(),
        db.collection('wish_shared_pools').select('sourceCardId').get(),
        db.collection('cardPools').select('cards', 'kujiTickets', 'lastPrizeCardId', 'lastPrizeClaimed', 'status', 'remainingPacks').get().catch(() => null),
        db.collection('betting-items').select('allCardIds', 'soldCardIds', 'status').get().catch(() => null),
      ]);
      const existingSourceIds = new Set<string>();
      existingCatalogSnap.docs.forEach((doc) => {
        const sid = String((doc.data() as any)?.sourceCardId || '');
        if (sid) existingSourceIds.add(sid);
      });
      existingSharedSnap.docs.forEach((doc) => {
        const sid = String((doc.data() as any)?.sourceCardId || '');
        if (sid) existingSourceIds.add(sid);
      });
      if (poolsSnap) {
        poolsSnap.docs.forEach((doc) => {
          const p = doc.data() as any;
          const isEnded = p?.status === 'ended' || p?.status === 'archived' || Number(p?.remainingPacks ?? 1) <= 0;
          if (isEnded) return;
          if (Array.isArray(p?.cards)) {
            p.cards.forEach((c: any) => {
              if (c?.cardId && Number(c?.quantity ?? 1) > 0) existingSourceIds.add(String(c.cardId));
            });
          }
          if (Array.isArray(p?.kujiTickets)) {
            p.kujiTickets.forEach((t: any) => {
              if (t?.cardId && !t?.isDrawn && !t?.isSold) existingSourceIds.add(String(t.cardId));
            });
          }
          if (p?.lastPrizeCardId && !p?.lastPrizeClaimed) existingSourceIds.add(String(p.lastPrizeCardId));
        });
      }
      if (bettingSnap) {
        bettingSnap.docs.forEach((doc) => {
          const b = doc.data() as any;
          if (b?.status === 'ended' || b?.status === 'archived') return;
          const soldSet = new Set<string>(Array.isArray(b?.soldCardIds) ? b.soldCardIds.map(String) : []);
          if (Array.isArray(b?.allCardIds)) {
            b.allCardIds.forEach((cid: any) => {
              const idStr = String(cid || '');
              if (idStr && !soldSet.has(idStr)) existingSourceIds.add(idStr);
            });
          }
        });
      }

      const classifyAutoTier = (val: number): 'A' | 'B' | 'C' | 'D' => {
        if (val >= 8000) return 'A';
        if (val >= 3000) return 'B';
        if (val >= 600) return 'C';
        return 'D';
      };

      // 批次讀取 allCards（取代迴圈內 N+1 逐筆查詢）＋ 併發鎖定避免重複建立
      const candidateIds = cardIds.filter((cid) => !existingSourceIds.has(cid) && !inFlightImportSourceIds.has(cid));
      candidateIds.forEach((cid) => inFlightImportSourceIds.add(cid));

      try {
        const fetchedSnaps: FirebaseFirestore.DocumentSnapshot[] = [];
        for (let i = 0; i < candidateIds.length; i += 200) {
          const chunkRefs = candidateIds.slice(i, i + 200).map((cid) => db.collection('allCards').doc(cid));
          if (chunkRefs.length > 0) {
            const chunkSnaps = await db.getAll(...chunkRefs);
            fetchedSnaps.push(...chunkSnaps);
          }
        }

        let batch = db.batch();
        let opsInBatch = 0;
        let importedCount = 0;
        const breakdown = { A: 0, B: 0, C: 0, D: 0 };

        for (const snap of fetchedSnaps) {
          if (!snap.exists) continue;
          const cid = snap.id;
          if (existingSourceIds.has(cid)) continue;
          const d = snap.data() || {};
          const isSold = Boolean(d.isSold) || String(d.status || '').toLowerCase() === 'sold';
          if (isSold) continue;

          const rawNum = Number(String(d.sellPrice ?? d.price ?? d.value ?? d.marketValue ?? 0).replace(/[^0-9.]/g, ''));
          const value = Number.isFinite(rawNum) && rawNum > 0 ? Math.round(rawNum) : 0;
          if (value <= 0 || value > 300000) continue;

          const targetTier: 'A' | 'B' | 'C' | 'D' =
            dest === 'auto'
              ? classifyAutoTier(value)
              : dest === 'shared'
              ? fixedRewardTier
              : 'A';
          const deterministicDocId = `src_${cid}`;
          const resolvedSport = mapAllCardSport(d.category || d.sport, 'other');

          if (targetTier !== 'A') {
            const docRef = db.collection('wish_shared_pools').doc(deterministicDocId);
            batch.set(
              docRef,
              cleanFirestoreData({
                sourceCardId: cid,
                priceTier: 'mid',
                rewardTier: targetTier,
                sport: resolvedSport,
                title: String(d.name || d.title || '未命名卡片'),
                imageUrl: sanitizeListImageUrl(d.imageUrl),
                backImageUrl: sanitizeListImageUrl(d.backImageUrl),
                value,
                stock: 1,
                buybackDiamonds: computeStandardBuybackDiamonds(value, targetTier),
                isActive: true,
                isPoints: false,
                points: 0,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              })
            );
          } else {
            const docRef = db.collection('wish_catalog').doc(deterministicDocId);
            batch.set(
              docRef,
              cleanFirestoreData({
                sourceCardId: cid,
                title: String(d.name || d.title || '未命名卡片'),
                sport: resolvedSport,
                imageUrl: sanitizeListImageUrl(d.imageUrl),
                backImageUrl: sanitizeListImageUrl(d.backImageUrl),
                value,
                stock: 1,
                buybackDiamonds: computeStandardBuybackDiamonds(value, 'A'),
                isActive: true,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              })
            );
          }

          existingSourceIds.add(cid);
          breakdown[targetTier] += 1;
          importedCount++;
          opsInBatch++;

          if (opsInBatch >= 400) {
            await batch.commit();
            batch = db.batch();
            opsInBatch = 0;
          }
        }

        if (importedCount === 0) {
          if (isAutoSync) {
            return NextResponse.json({ success: true, importedCount: 0, breakdown });
          }
          return NextResponse.json(
            { success: false, error: '所選卡片已存在許願池或無有效估值（須介於 1 ～ 300,000）' },
            { status: 400 }
          );
        }

        if (opsInBatch > 0) {
          await batch.commit();
        }
        return NextResponse.json({ success: true, importedCount, breakdown });
      } finally {
        candidateIds.forEach((cid) => inFlightImportSourceIds.delete(cid));
      }
    }

    const target = body.target === 'shared' ? 'shared' : 'catalog';
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;

    if (target === 'catalog') {
      const title = String(body.title || '').trim();
      const value = Math.round(Number(body.value || 0));
      const stock = Math.max(0, Math.floor(Number(body.stock ?? 1)));
      if (!title) return NextResponse.json({ success: false, error: '請輸入卡片名稱' }, { status: 400 });
      if (!Number.isFinite(value) || value <= 0 || value > 300000) {
        return NextResponse.json({ success: false, error: '卡片估值須介於 1 ～ 300,000' }, { status: 400 });
      }

      const incomingImg = String(body.imageUrl || '').trim();
      const incomingBackImg = String(body.backImageUrl || '').trim();
      const shouldWriteImg = !id || (Boolean(incomingImg) && !incomingImg.startsWith('/api/wish-pack/card-image'));
      const shouldWriteBackImg = !id || (Boolean(incomingBackImg) && !incomingBackImg.startsWith('/api/wish-pack/card-image'));

      const payload = cleanFirestoreData({
        title,
        sport: mapAllCardSport(body.sport, 'other'),
        ...(shouldWriteImg ? { imageUrl: incomingImg } : {}),
        ...(shouldWriteBackImg ? { backImageUrl: incomingBackImg } : {}),
        value,
        stock,
        buybackDiamonds: Math.max(0, Math.round(Number(body.buybackDiamonds ?? computeStandardBuybackDiamonds(value, 'A')))),
        isActive: body.isActive !== false,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (id) {
        await db.collection('wish_catalog').doc(id).set(payload, { merge: true });
        return NextResponse.json({ success: true, id });
      } else {
        const ref = await db.collection('wish_catalog').add({
          ...payload,
          createdAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ success: true, id: ref.id });
      }
    } else {
      const title = String(body.title || '').trim();
      const priceTier = ['light', 'mid', 'high'].includes(body.priceTier) ? body.priceTier : 'mid';
      const rewardTier = ['B', 'C', 'D'].includes(body.rewardTier) ? body.rewardTier : 'D';
      const value = Math.max(0, Math.round(Number(body.value || 0)));
      const stock = Number.isFinite(Number(body.stock)) ? Math.floor(Number(body.stock)) : -1;
      if (!title) return NextResponse.json({ success: false, error: '請輸入獎項名稱' }, { status: 400 });

      const incomingImg = String(body.imageUrl || '').trim();
      const incomingBackImg = String(body.backImageUrl || '').trim();
      const shouldWriteImg = !id || (Boolean(incomingImg) && !incomingImg.startsWith('/api/wish-pack/card-image'));
      const shouldWriteBackImg = !id || (Boolean(incomingBackImg) && !incomingBackImg.startsWith('/api/wish-pack/card-image'));

      const payload = cleanFirestoreData({
        title,
        priceTier,
        rewardTier,
        sport: mapAllCardSport(body.sport, 'other'),
        ...(shouldWriteImg ? { imageUrl: incomingImg } : {}),
        ...(shouldWriteBackImg ? { backImageUrl: incomingBackImg } : {}),
        value,
        buybackDiamonds: Math.max(0, Math.round(Number(body.buybackDiamonds ?? computeStandardBuybackDiamonds(value, rewardTier)))),
        stock,
        isActive: body.isActive !== false,
        isPoints: Boolean(body.isPoints),
        points: Math.max(0, Math.round(Number(body.points || 0))),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (id) {
        await db.collection('wish_shared_pools').doc(id).set(payload, { merge: true });
        return NextResponse.json({ success: true, id });
      } else {
        const ref = await db.collection('wish_shared_pools').add({
          ...payload,
          createdAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ success: true, id: ref.id });
      }
    }
  } catch (err: any) {
    console.error('[POST /api/admin/wish-pack] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '儲存失敗' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const target = searchParams.get('target') === 'shared' ? 'wish_shared_pools' : 'wish_catalog';
    const id = (searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ success: false, error: '缺少文件 ID' }, { status: 400 });

    await db.collection(target).doc(id).delete();
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[DELETE /api/admin/wish-pack] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '刪除失敗' }, { status: 500 });
  }
}
