import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { mapAllCardSport } from '@/lib/wish-pack-sync';
import {
  CONSIGNMENT_AUTO_SETTLE_DAYS,
  CONSIGNMENT_PLANS,
  type ConsignmentPlanType,
  type ConsignmentRecord,
  type ConsignmentStatus,
  type FlagshipRentCurrency,
} from '@/lib/consignment';

export const dynamic = 'force-dynamic';

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

/**
 * 合作寄售與分潤 API（直接以 allCards + agents 為唯一真相來源，免重複建立卡主與卡片資料）
 */
export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const [cardsSnap, agentsSnap] = await Promise.all([
      db
        .collection('allCards')
        .where('consignmentPlan', 'in', ['standard_cycle', 'flagship_rent'])
        .select(
          'name',
          'title',
          'sellPrice',
          'price',
          'value',
          'category',
          'sport',
          'isSold',
          'status',
          'agentId',
          'agentName',
          'buybackCount',
          'soldAt',
          'consignmentPlan',
          'consignmentAgreedValue',
          'consignmentPayoutRate',
          'consignmentRentCurrency',
          'consignmentMonthlyRentRate',
          'consignmentStatus',
          'consignmentRecycleCount',
          'consignmentRentMonths',
          'consignmentNote',
          'consignmentSettledAt',
          'lastConsignmentRecycledAt',
          'createdAt',
          'updatedAt'
        )
        .get(),
      db.collection('agents').get(),
    ]);

    const agents = agentsSnap.docs.map((doc) => {
      const d = (doc.data() || {}) as Record<string, any>;
      const rawDefRate = Number(d.defaultConsignmentRate);
      const defaultConsignmentRate =
        Number.isFinite(rawDefRate) && rawDefRate > 0 && rawDefRate <= 1
          ? rawDefRate
          : Number.isFinite(rawDefRate) && rawDefRate > 1 && rawDefRate <= 100
          ? Math.round(rawDefRate * 100) / 10000
          : 0.9;
      return {
        id: doc.id,
        name: String(d.name || doc.id).trim(),
        contact: String(d.contact || d.phone || d.lineId || '').trim(),
        defaultConsignmentRate,
      };
    });
    const agentMap = new Map(agents.map((a) => [a.id, a]));

    const items: ConsignmentRecord[] = cardsSnap.docs
      .map((doc) => {
        const d = (doc.data() || {}) as Record<string, any>;
        const liveVal = Math.max(0, Math.round(Number(d.sellPrice ?? d.price ?? d.value ?? 0)));
        const agreedVal =
          Number(d.consignmentAgreedValue) > 0
            ? Math.round(Number(d.consignmentAgreedValue))
            : liveVal;
        const planType: ConsignmentPlanType =
          d.consignmentPlan === 'flagship_rent' ? 'flagship_rent' : 'standard_cycle';
        const rentCurrency: FlagshipRentCurrency =
          d.consignmentRentCurrency === 'diamonds' ? 'diamonds' : 'cash';
        const status: ConsignmentStatus = ['active', 'shipped_pending_payout', 'settled', 'returned'].includes(
          d.consignmentStatus
        )
          ? d.consignmentStatus
          : 'active';
        const agentId = String(d.agentId || '').trim();
        const agentObj = agentId ? agentMap.get(agentId) : undefined;
        const ownerName = agentObj?.name || String(d.agentName || '').trim() || '未指定業務';
        const ownerContact = agentObj?.contact || '';
        const rewardTier: ConsignmentRecord['rewardTier'] =
          agreedVal >= 8000 ? 'A' : agreedVal >= 3000 ? 'B' : agreedVal >= 600 ? 'C' : 'D';
        const isSold = Boolean(d.isSold) || String(d.status || '').toLowerCase() === 'sold';
        const soldAtIso = toIso(d.soldAt);
        const soldAtMs = soldAtIso ? Date.parse(soldAtIso) : NaN;
        const daysSinceSold =
          isSold && Number.isFinite(soldAtMs)
            ? Math.max(0, Math.floor((Date.now() - soldAtMs) / (24 * 60 * 60 * 1000)))
            : null;
        const isSevenDayEligible = Boolean(
          isSold && status === 'active' && daysSinceSold !== null && daysSinceSold >= CONSIGNMENT_AUTO_SETTLE_DAYS
        );

        return {
          id: doc.id,
          sourceCardId: doc.id,
          cardTitle: String(d.name || d.title || '未命名卡片').trim(),
          cardImageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(doc.id)}&side=front`,
          sport: mapAllCardSport(d.category || d.sport),
          rewardTier,
          agentId: agentId || undefined,
          ownerName,
          ownerContact,
          planType,
          agreedValue: agreedVal,
          payoutRate: (() => {
            const rawCardRate = Number(d.consignmentPayoutRate);
            if (Number.isFinite(rawCardRate) && rawCardRate > 0 && rawCardRate <= 1) return rawCardRate;
            if (Number.isFinite(rawCardRate) && rawCardRate > 1 && rawCardRate <= 100) {
              return Math.round(rawCardRate * 100) / 10000;
            }
            return agentObj?.defaultConsignmentRate ?? 0.9;
          })(),
          recycleBonusRate: CONSIGNMENT_PLANS.standard_cycle.recycleBonusRate,
          recycleBonusCapRate: CONSIGNMENT_PLANS.standard_cycle.recycleBonusCapRate,
          recycleCount: Math.max(0, Math.round(Number(d.consignmentRecycleCount ?? 0))),
          rentCurrency,
          monthlyRentRate: (() => {
            if (planType !== 'flagship_rent') return 0;
            const rawRent = Number(d.consignmentMonthlyRentRate);
            if (Number.isFinite(rawRent) && rawRent >= 0 && rawRent <= 1) return rawRent;
            if (Number.isFinite(rawRent) && rawRent > 1 && rawRent <= 100) return Math.round(rawRent * 100) / 10000;
            return rentCurrency === 'diamonds'
              ? CONSIGNMENT_PLANS.flagship_rent.diamondMonthlyRate
              : CONSIGNMENT_PLANS.flagship_rent.cashMonthlyRate;
          })(),
          maxRentMonths: CONSIGNMENT_PLANS.flagship_rent.maxRentMonths,
          rentMonthsAccrued: Math.max(0, Math.round(Number(d.consignmentRentMonths ?? 0))),
          status,
          note: String(d.consignmentNote || '').trim(),
          liveAllCardValue: liveVal,
          liveAllCardSold: isSold,
          soldAt: soldAtIso,
          daysSinceSold,
          isSevenDayEligible,
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
          settledAt: toIso(d.consignmentSettledAt),
          lastRecycledAt: toIso(d.lastConsignmentRecycledAt),
        };
      })
      .sort((a, b) => {
        const rank = (r: ConsignmentRecord) => {
          if (r.status === 'shipped_pending_payout') return 0;
          if (r.isSevenDayEligible) return 1;
          if (r.status === 'active') return 2;
          if (r.status === 'settled') return 3;
          return 4;
        };
        const od = rank(a) - rank(b);
        if (od !== 0) return od;
        return b.agreedValue - a.agreedValue;
      });

    return NextResponse.json({ success: true, items, agents });
  } catch (err: any) {
    console.error('[GET /api/admin/consignment] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '載入寄售清單失敗' }, { status: 500 });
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
    const action = String(body?.action || '');
    const cardId = String(body?.id || body?.sourceCardId || '').trim();

    if (!cardId) {
      return NextResponse.json({ success: false, error: '缺少卡片 ID' }, { status: 400 });
    }

    const ref = db.collection('allCards').doc(cardId);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: '在卡片總管找不到該卡片' }, { status: 404 });
    }
    const cur = (snap.data() || {}) as Record<string, any>;

    if (action === 'bind_card' || action === 'create') {
      const agentId = String(body?.agentId || '').trim();
      const planType: ConsignmentPlanType =
        body?.planType === 'flagship_rent' ? 'flagship_rent' : 'standard_cycle';
      const rentCurrency: FlagshipRentCurrency =
        body?.rentCurrency === 'diamonds' ? 'diamonds' : 'cash';

      if (!agentId) {
        return NextResponse.json({ success: false, error: '請先選擇要綁定對帳的業務。' }, { status: 400 });
      }

      const agentSnap = await db.collection('agents').doc(agentId).get();
      const agentData = agentSnap.exists ? ((agentSnap.data() || {}) as Record<string, any>) : {};
      const agentName = agentSnap.exists
        ? String(agentData.name || agentId).trim()
        : String(body?.agentName || agentId).trim();

      const normalizePayoutRate = (v: unknown): number | null => {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) return null;
        if (n <= 1) return Math.round(n * 10000) / 10000;
        if (n <= 100) return Math.round(n * 100) / 10000;
        return null;
      };
      const resolvedPayoutRate =
        normalizePayoutRate(body?.payoutRate) ??
        normalizePayoutRate(cur.consignmentPayoutRate) ??
        normalizePayoutRate(agentData.defaultConsignmentRate) ??
        0.9;

      const curLiveVal = Math.max(0, Math.round(Number(cur.sellPrice ?? cur.price ?? cur.value ?? 0)));
      const lockedAgreedValue =
        Number(body?.agreedValue) > 0
          ? Math.round(Number(body.agreedValue))
          : Number(cur.consignmentAgreedValue) > 0
          ? Math.round(Number(cur.consignmentAgreedValue))
          : curLiveVal;

      const defaultRentRate =
        rentCurrency === 'diamonds'
          ? CONSIGNMENT_PLANS.flagship_rent.diamondMonthlyRate
          : CONSIGNMENT_PLANS.flagship_rent.cashMonthlyRate;
      const normalizeRentRate = (v: unknown): number | null => {
        if (v === undefined || v === null || v === '') return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0) return null;
        if (n <= 1) return Math.round(n * 10000) / 10000;
        if (n <= 100) return Math.round(n * 100) / 10000;
        return null;
      };
      const resolvedMonthlyRentRate =
        planType === 'flagship_rent'
          ? normalizeRentRate(body?.monthlyRentRate) ??
            normalizeRentRate(cur.consignmentMonthlyRentRate) ??
            defaultRentRate
          : null;

      const isFreshOrChangedPartner = !cur.consignmentPlan || String(cur.agentId || '') !== agentId;
      await ref.update({
        agentId,
        agentName,
        consignmentPlan: planType,
        consignmentAgreedValue: lockedAgreedValue,
        consignmentPayoutRate: resolvedPayoutRate,
        consignmentRentCurrency: planType === 'flagship_rent' ? rentCurrency : null,
        consignmentMonthlyRentRate: resolvedMonthlyRentRate,
        consignmentStatus: isFreshOrChangedPartner ? 'active' : (cur.consignmentStatus || 'active'),
        consignmentRecycleCount: isFreshOrChangedPartner
          ? 0
          : Number.isFinite(Number(cur.consignmentRecycleCount))
          ? Number(cur.consignmentRecycleCount)
          : 0,
        consignmentRentMonths: isFreshOrChangedPartner
          ? 0
          : Number.isFinite(Number(cur.consignmentRentMonths))
          ? Number(cur.consignmentRentMonths)
          : 0,
        ...(isFreshOrChangedPartner ? { consignmentSettledAt: null, lastConsignmentRecycledAt: null } : {}),
        consignmentNote: String(body?.note ?? cur.consignmentNote ?? '').trim(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return NextResponse.json({ success: true, id: cardId });
    }

    if (action === 'increment_recycle') {
      const delta = Number(body?.delta) === -1 ? -1 : 1;
      const nextCount = await db.runTransaction(async (tx) => {
        const latest = await tx.get(ref);
        const latestData = (latest.data() || {}) as Record<string, any>;
        const updated = Math.max(0, Math.round(Number(latestData.consignmentRecycleCount || 0)) + delta);
        tx.update(ref, {
          consignmentRecycleCount: updated,
          ...(delta > 0 ? { lastConsignmentRecycledAt: FieldValue.serverTimestamp() } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return updated;
      });
      return NextResponse.json({ success: true, recycleCount: nextCount });
    }

    if (action === 'increment_rent_month') {
      const maxMonths = CONSIGNMENT_PLANS.flagship_rent.maxRentMonths;
      const delta = Number(body?.delta) === -1 ? -1 : 1;
      const nextMonths = await db.runTransaction(async (tx) => {
        const latest = await tx.get(ref);
        const latestData = (latest.data() || {}) as Record<string, any>;
        const updated = Math.min(maxMonths, Math.max(0, Math.round(Number(latestData.consignmentRentMonths || 0)) + delta));
        tx.update(ref, {
          consignmentRentMonths: updated,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return updated;
      });
      return NextResponse.json({ success: true, rentMonthsAccrued: nextMonths });
    }

    if (action === 'update_status') {
      const status = String(body?.status || '') as ConsignmentStatus;
      if (!['active', 'shipped_pending_payout', 'settled', 'returned'].includes(status)) {
        return NextResponse.json({ success: false, error: '無效的狀態' }, { status: 400 });
      }
      await ref.update({
        consignmentStatus: status,
        ...(status === 'settled' ? { consignmentSettledAt: FieldValue.serverTimestamp() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, status });
    }

    if (action === 'update_payout_rate') {
      const raw = Number(body?.payoutRate);
      let nextRate: number | null = null;
      if (Number.isFinite(raw) && raw > 0 && raw <= 1) {
        nextRate = Math.round(raw * 10000) / 10000;
      } else if (Number.isFinite(raw) && raw > 1 && raw <= 100) {
        nextRate = Math.round(raw * 100) / 10000;
      }
      if (!nextRate) {
        return NextResponse.json({ success: false, error: '請輸入有效比例（1% ～ 100%）' }, { status: 400 });
      }
      await ref.update({
        consignmentPayoutRate: nextRate,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, payoutRate: nextRate });
    }

    if (action === 'update_rent_rate') {
      const raw = Number(body?.monthlyRentRate);
      let nextRate: number | null = null;
      if (Number.isFinite(raw) && raw >= 0 && raw <= 1) {
        nextRate = Math.round(raw * 10000) / 10000;
      } else if (Number.isFinite(raw) && raw > 1 && raw <= 100) {
        nextRate = Math.round(raw * 100) / 10000;
      }
      if (nextRate === null) {
        return NextResponse.json({ success: false, error: '請輸入有效月租比例（0% ～ 100%）' }, { status: 400 });
      }
      const nextCurrency: FlagshipRentCurrency | undefined =
        body?.rentCurrency === 'diamonds'
          ? 'diamonds'
          : body?.rentCurrency === 'cash'
          ? 'cash'
          : undefined;
      await ref.update({
        consignmentMonthlyRentRate: nextRate,
        ...(nextCurrency ? { consignmentRentCurrency: nextCurrency } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, monthlyRentRate: nextRate });
    }

    if (action === 'unbind' || action === 'delete') {
      // 僅解除寄售標記並重置計數器，絕不刪除卡片總管的卡片資產
      await ref.update({
        consignmentPlan: null,
        consignmentAgreedValue: null,
        consignmentPayoutRate: null,
        consignmentRentCurrency: null,
        consignmentMonthlyRentRate: null,
        consignmentStatus: null,
        consignmentNote: null,
        consignmentRecycleCount: 0,
        consignmentRentMonths: 0,
        consignmentSettledAt: null,
        lastConsignmentRecycledAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: '不支援的操作類型' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/admin/consignment] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '操作失敗' }, { status: 500 });
  }
}
