import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';
import { fetchLiveAllCardsMap } from '@/lib/wish-pack-sync';
import {
  CONSIGNMENT_PLANS,
  type ConsignmentPlanType,
  type ConsignmentRecord,
  type ConsignmentStatus,
  type FlagshipRentCurrency,
} from '@/lib/consignment';

export const dynamic = 'force-dynamic';

const COLLECTION = 'consignment_cards';

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const snap = await db.collection(COLLECTION).get();
    const sourceIds = snap.docs
      .map((d) => String((d.data() as any)?.sourceCardId || '').trim())
      .filter(Boolean);
    const liveMap = await fetchLiveAllCardsMap(db, sourceIds);

    const items: ConsignmentRecord[] = snap.docs
      .map((doc) => {
        const d = (doc.data() || {}) as Record<string, any>;
        const sid = String(d.sourceCardId || '').trim();
        const live = sid ? liveMap.get(sid) : undefined;
        const planType: ConsignmentPlanType =
          d.planType === 'flagship_rent' ? 'flagship_rent' : 'standard_cycle';
        const rentCurrency: FlagshipRentCurrency =
          d.rentCurrency === 'diamonds' ? 'diamonds' : 'cash';
        const status: ConsignmentStatus = ['active', 'shipped_pending_payout', 'settled', 'returned'].includes(
          d.status
        )
          ? d.status
          : 'active';

        return {
          id: doc.id,
          sourceCardId: sid,
          cardTitle: (live && live.exists ? live.title : String(d.cardTitle || '未命名卡片')).trim(),
          cardImageUrl: sid
            ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(sid)}&side=front`
            : String(d.cardImageUrl || ''),
          sport: live && live.exists ? live.sport : String(d.sport || 'basketball'),
          rewardTier: (['A', 'B', 'C', 'D'].includes(d.rewardTier) ? d.rewardTier : 'A') as ConsignmentRecord['rewardTier'],
          ownerName: String(d.ownerName || '未填寫卡主').trim(),
          ownerContact: String(d.ownerContact || '').trim(),
          planType,
          agreedValue: Math.max(0, Math.round(Number(d.agreedValue || live?.value || 0))),
          payoutRate: Number.isFinite(Number(d.payoutRate)) ? Number(d.payoutRate) : 0.9,
          recycleBonusRate: Number.isFinite(Number(d.recycleBonusRate))
            ? Number(d.recycleBonusRate)
            : CONSIGNMENT_PLANS.standard_cycle.recycleBonusRate,
          recycleBonusCapRate: Number.isFinite(Number(d.recycleBonusCapRate))
            ? Number(d.recycleBonusCapRate)
            : CONSIGNMENT_PLANS.standard_cycle.recycleBonusCapRate,
          recycleCount: Math.max(0, Math.round(Number(d.recycleCount || 0))),
          rentCurrency,
          monthlyRentRate: Number.isFinite(Number(d.monthlyRentRate))
            ? Number(d.monthlyRentRate)
            : rentCurrency === 'diamonds'
            ? CONSIGNMENT_PLANS.flagship_rent.diamondMonthlyRate
            : CONSIGNMENT_PLANS.flagship_rent.cashMonthlyRate,
          maxRentMonths: Math.max(1, Math.round(Number(d.maxRentMonths || 3))),
          rentMonthsAccrued: Math.max(0, Math.round(Number(d.rentMonthsAccrued || 0))),
          status,
          note: String(d.note || '').trim(),
          liveAllCardValue: live && live.exists ? live.value : undefined,
          liveAllCardSold: live && live.exists ? live.isSold : undefined,
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
          settledAt: toIso(d.settledAt),
          lastRecycledAt: toIso(d.lastRecycledAt),
        };
      })
      .sort((a, b) => {
        const order: Record<ConsignmentStatus, number> = {
          shipped_pending_payout: 0,
          active: 1,
          settled: 2,
          returned: 3,
        };
        const od = order[a.status] - order[b.status];
        if (od !== 0) return od;
        return b.agreedValue - a.agreedValue;
      });

    return NextResponse.json({ success: true, items });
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
    const action = String(body?.action || 'create');

    if (action === 'create') {
      const sourceCardId = String(body?.sourceCardId || '').trim();
      const cardTitle = String(body?.cardTitle || '').trim();
      const ownerName = String(body?.ownerName || '').trim();
      const ownerContact = String(body?.ownerContact || '').trim();
      const planType: ConsignmentPlanType =
        body?.planType === 'flagship_rent' ? 'flagship_rent' : 'standard_cycle';
      const agreedValue = Math.max(0, Math.round(Number(body?.agreedValue || 0)));
      const rewardTier = (['A', 'B', 'C', 'D'].includes(body?.rewardTier)
        ? body.rewardTier
        : agreedValue >= 8000
        ? 'A'
        : agreedValue >= 3000
        ? 'B'
        : agreedValue >= 600
        ? 'C'
        : 'D') as ConsignmentRecord['rewardTier'];
      const rentCurrency: FlagshipRentCurrency =
        body?.rentCurrency === 'diamonds' ? 'diamonds' : 'cash';

      if (!ownerName) {
        return NextResponse.json({ success: false, error: '請填寫卡主名稱。' }, { status: 400 });
      }
      if (!cardTitle && !sourceCardId) {
        return NextResponse.json({ success: false, error: '請選擇卡片或輸入卡片名稱。' }, { status: 400 });
      }
      if (agreedValue <= 0) {
        return NextResponse.json({ success: false, error: '核定基準卡價必須大於 0。' }, { status: 400 });
      }

      // 防止同一張進行中卡片重複登記
      if (sourceCardId) {
        const dupSnap = await db
          .collection(COLLECTION)
          .where('sourceCardId', '==', sourceCardId)
          .where('status', '==', 'active')
          .limit(1)
          .get();
        if (!dupSnap.empty) {
          return NextResponse.json(
            { success: false, error: '此卡片目前已在「寄售中」清單內，請勿重複登記。' },
            { status: 409 }
          );
        }
      }

      const payoutRate = Number.isFinite(Number(body?.payoutRate))
        ? Math.max(0.5, Math.min(1, Number(body.payoutRate)))
        : 0.9;
      const monthlyRentRate =
        planType === 'flagship_rent'
          ? rentCurrency === 'diamonds'
            ? CONSIGNMENT_PLANS.flagship_rent.diamondMonthlyRate
            : CONSIGNMENT_PLANS.flagship_rent.cashMonthlyRate
          : 0;

      const docRef = db.collection(COLLECTION).doc();
      await docRef.set(
        cleanFirestoreData({
          sourceCardId,
          cardTitle: cardTitle || '未命名卡片',
          sport: String(body?.sport || 'basketball'),
          rewardTier,
          ownerName,
          ownerContact,
          planType,
          agreedValue,
          payoutRate,
          recycleBonusRate: CONSIGNMENT_PLANS.standard_cycle.recycleBonusRate,
          recycleBonusCapRate: CONSIGNMENT_PLANS.standard_cycle.recycleBonusCapRate,
          recycleCount: 0,
          rentCurrency,
          monthlyRentRate,
          maxRentMonths: CONSIGNMENT_PLANS.flagship_rent.maxRentMonths,
          rentMonthsAccrued: 0,
          status: 'active',
          note: String(body?.note || '').trim(),
          createdBy: auth.user.email || auth.user.uid,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        })
      );

      return NextResponse.json({ success: true, id: docRef.id });
    }

    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: '缺少寄售項目 ID' }, { status: 400 });
    }
    const ref = db.collection(COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: '找不到該寄售紀錄' }, { status: 404 });
    }
    const cur = (snap.data() || {}) as Record<string, any>;

    if (action === 'increment_recycle') {
      const delta = Number(body?.delta) === -1 ? -1 : 1;
      const nextCount = Math.max(0, Math.round(Number(cur.recycleCount || 0)) + delta);
      await ref.update({
        recycleCount: nextCount,
        ...(delta > 0 ? { lastRecycledAt: FieldValue.serverTimestamp() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, recycleCount: nextCount });
    }

    if (action === 'increment_rent_month') {
      const maxMonths = Math.max(1, Math.round(Number(cur.maxRentMonths || 3)));
      const delta = Number(body?.delta) === -1 ? -1 : 1;
      const nextMonths = Math.min(maxMonths, Math.max(0, Math.round(Number(cur.rentMonthsAccrued || 0)) + delta));
      await ref.update({
        rentMonthsAccrued: nextMonths,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, rentMonthsAccrued: nextMonths });
    }

    if (action === 'update_status') {
      const status = String(body?.status || '') as ConsignmentStatus;
      if (!['active', 'shipped_pending_payout', 'settled', 'returned'].includes(status)) {
        return NextResponse.json({ success: false, error: '無效的狀態' }, { status: 400 });
      }
      await ref.update({
        status,
        ...(status === 'settled' ? { settledAt: FieldValue.serverTimestamp() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, status });
    }

    if (action === 'update_note') {
      await ref.update({
        note: String(body?.note || '').trim(),
        ownerName: String(body?.ownerName || cur.ownerName || '').trim(),
        ownerContact: String(body?.ownerContact || '').trim(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'delete') {
      await ref.delete();
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: '不支援的操作類型' }, { status: 400 });
  } catch (err: any) {
    console.error('[POST /api/admin/consignment] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '操作失敗' }, { status: 500 });
  }
}
