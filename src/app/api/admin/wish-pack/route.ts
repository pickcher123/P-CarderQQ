import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';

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

    const [catalogSnap, sharedSnap, drawsSnap, energyUsersSnap, sysSnap, allCardsSnap] = await Promise.all([
      db.collection('wish_catalog').get(),
      db.collection('wish_shared_pools').get(),
      db.collection('wish_draws').orderBy('createdAt', 'desc').limit(300).get().catch(() => db.collection('wish_draws').limit(300).get()),
      db.collection('users').where('wishEnergy', '>', 0).get().catch(() => null),
      db.collection('systemConfig').doc('main').get().catch(() => null),
      db.collection('allCards')
        .select('name', 'title', 'category', 'sport', 'imageUrl', 'sellPrice', 'price', 'value', 'marketValue', 'isSold', 'status')
        .get()
        .catch(() => null),
    ]);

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

    const existingSourceIds = new Set(
      catalogSnap.docs
        .map((doc) => String((doc.data() as any)?.sourceCardId || ''))
        .filter(Boolean)
    );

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
              alreadyImported: existingSourceIds.has(doc.id),
            };
          })
          .filter((c) => !c.isSold && c.value <= 150000)
          .sort((a, b) => b.value - a.value)
      : [];

    const catalog = catalogSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        return {
          id: doc.id,
          title: String(d.title || ''),
          sport: String(d.sport || 'basketball'),
          imageUrl: sanitizeListImageUrl(d.imageUrl),
          backImageUrl: sanitizeListImageUrl(d.backImageUrl),
          value: Number(d.value || 0),
          stock: Number(d.stock || 0),
          buybackDiamonds: Number(d.buybackDiamonds || 0),
          isActive: Boolean(d.isActive),
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .sort((a, b) => b.value - a.value);

    const sharedPools = sharedSnap.docs
      .map((doc) => {
        const d = doc.data() || {};
        return {
          id: doc.id,
          priceTier: String(d.priceTier || 'mid'),
          rewardTier: String(d.rewardTier || 'D'),
          title: String(d.title || ''),
          imageUrl: sanitizeListImageUrl(d.imageUrl),
          backImageUrl: sanitizeListImageUrl(d.backImageUrl),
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

    const nowMs = Date.now();
    let activeEnergyLiability = 0;
    let activeEnergyHolders = 0;
    if (energyUsersSnap) {
      energyUsersSnap.docs.forEach((doc) => {
        const u = doc.data() || {};
        const energy = Number(u.wishEnergy || 0);
        const expIso = toIso(u.wishEnergyExpiresAt);
        const expMs = expIso ? new Date(expIso).getTime() : null;
        if (energy > 0 && (expMs === null || expMs >= nowMs)) {
          activeEnergyLiability += energy;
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

    // 1. 切換前台顯示開關 (systemConfig/main -> featureFlags.isWishPackEnabled)
    if (body.target === 'toggle_feature') {
      const enabled = Boolean(body.enabled);
      await db
        .collection('systemConfig')
        .doc('main')
        .set({ featureFlags: { isWishPackEnabled: enabled } }, { merge: true });
      return NextResponse.json({ success: true, isWishPackEnabled: enabled });
    }

    // 2. 從卡片總管 (allCards) 批次調用匯入至許願池 A 賞卡庫
    if (body.target === 'import_from_all_cards') {
      const cardIds: string[] = Array.isArray(body.cardIds)
        ? Array.from(new Set(body.cardIds.map((x: any) => String(x || '').trim()).filter(Boolean)))
        : [];
      if (cardIds.length === 0) {
        return NextResponse.json({ success: false, error: '請至少選擇 1 張卡片' }, { status: 400 });
      }

      const mapSport = (cat: string) => {
        const s = cat.toLowerCase();
        if (s.includes('籃') || s.includes('basket') || s.includes('nba')) return 'basketball';
        if (s.includes('棒') || s.includes('base') || s.includes('mlb')) return 'baseball';
        if (s.includes('足') || s.includes('soc') || s.includes('foot')) return 'soccer';
        if (s.includes('寶') || s.includes('poke') || s.includes('ptcg')) return 'pokemon';
        return 'other';
      };

      const batch = db.batch();
      let importedCount = 0;

      for (const cid of cardIds.slice(0, 50)) {
        const snap = await db.collection('allCards').doc(cid).get();
        if (!snap.exists) continue;
        const d = snap.data() || {};
        const rawNum = Number(String(d.sellPrice ?? d.price ?? d.value ?? d.marketValue ?? 0).replace(/[^0-9.]/g, ''));
        const value = Number.isFinite(rawNum) && rawNum > 0 ? Math.round(rawNum) : 1000;
        if (value > 150000) continue;

        const docRef = db.collection('wish_catalog').doc();
        batch.set(
          docRef,
          cleanFirestoreData({
            sourceCardId: cid,
            title: String(d.name || d.title || '未命名卡片'),
            sport: mapSport(String(d.category || d.sport || '')),
            imageUrl: sanitizeListImageUrl(d.imageUrl),
            backImageUrl: sanitizeListImageUrl(d.backImageUrl),
            value,
            stock: 1,
            buybackDiamonds: Math.round(value * 0.7),
            isActive: true,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          })
        );
        importedCount++;
      }

      if (importedCount === 0) {
        return NextResponse.json(
          { success: false, error: '所選卡片無有效估值（須介於 1 ～ 150,000）' },
          { status: 400 }
        );
      }

      await batch.commit();
      return NextResponse.json({ success: true, importedCount });
    }

    const target = body.target === 'shared' ? 'shared' : 'catalog';
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;

    if (target === 'catalog') {
      const title = String(body.title || '').trim();
      const value = Math.round(Number(body.value || 0));
      const stock = Math.max(0, Math.floor(Number(body.stock ?? 1)));
      if (!title) return NextResponse.json({ success: false, error: '請輸入卡片名稱' }, { status: 400 });
      if (!Number.isFinite(value) || value <= 0 || value > 150000) {
        return NextResponse.json({ success: false, error: '卡片估值須介於 1 ～ 150,000' }, { status: 400 });
      }

      const payload = cleanFirestoreData({
        title,
        sport: String(body.sport || 'basketball'),
        imageUrl: String(body.imageUrl || '').trim(),
        backImageUrl: String(body.backImageUrl || '').trim(),
        value,
        stock,
        buybackDiamonds: Math.max(0, Math.round(Number(body.buybackDiamonds ?? Math.round(value * 0.7)))),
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

      const payload = cleanFirestoreData({
        title,
        priceTier,
        rewardTier,
        imageUrl: String(body.imageUrl || '').trim(),
        backImageUrl: String(body.backImageUrl || '').trim(),
        value,
        buybackDiamonds: Math.max(0, Math.round(Number(body.buybackDiamonds ?? (rewardTier === 'D' ? 10 : Math.round(value * 0.7))))),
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
