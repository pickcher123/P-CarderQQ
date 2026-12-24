import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const CONTRACTS_COL = 'consignment_contracts';

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

/**
 * GET /api/admin/consignment/contracts
 * 取得所有寄售電子合約紀錄（供後台依業務檢視簽約狀態、開啟檢視與列印 PDF）
 */
export async function GET(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const snap = await db.collection(CONTRACTS_COL).get();
    const contracts = snap.docs
      .map((doc) => {
        const d = (doc.data() || {}) as Record<string, any>;
        return {
          id: doc.id,
          signToken: String(d.signToken || doc.id),
          contractNo: String(d.contractNo || doc.id),
          agentId: String(d.agentId || ''),
          agentName: String(d.agentName || ''),
          status: d.status === 'signed' ? 'signed' : d.status === 'void' ? 'void' : 'pending',
          payoutCycle: String(d.payoutCycle || 'monthly'),
          transferFeePayer: String(d.transferFeePayer || 'platform'),
          returnShippingPayer: String(d.returnShippingPayer || 'owner'),
          jurisdictionCourt: String(d.jurisdictionCourt || '臺中'),
          partyBName: String(d.partyBName || ''),
          partyBIdNumber: String(d.partyBIdNumber || ''),
          partyBPhone: String(d.partyBPhone || ''),
          partyBLineId: String(d.partyBLineId || ''),
          partyBAddress: String(d.partyBAddress || ''),
          bankName: String(d.bankName || ''),
          bankBranch: String(d.bankBranch || ''),
          bankAccount: String(d.bankAccount || ''),
          bankAccountHolder: String(d.bankAccountHolder || ''),
          cardSnapshotCount: Array.isArray(d.cardsSnapshot) ? d.cardsSnapshot.length : 0,
          contentSha256: String(d.contentSha256 || ''),
          signedAt: toIso(d.signedAt),
          createdAt: toIso(d.createdAt),
        };
      })
      .sort((a, b) => {
        const ta = Date.parse(a.signedAt || a.createdAt || '') || 0;
        const tb = Date.parse(b.signedAt || b.createdAt || '') || 0;
        return tb - ta;
      });

    return NextResponse.json({ success: true, contracts });
  } catch (err: any) {
    console.error('[GET /api/admin/consignment/contracts] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '讀取合約列表失敗' }, { status: 500 });
  }
}

/**
 * POST /api/admin/consignment/contracts
 * 1) action = 'create_agent': 快速新增業務帳號（綁定用）
 * 2) action = 'create_contract': 為指定業務產生一份全新的線上／平板電子合約（自動快照該業務目前所有在架寄售卡明細）
 * 3) action = 'void_contract': 作廢合約
 */
export async function POST(req: Request) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json();
    const action = String(body?.action || 'create_contract');

    if (action === 'create_agent') {
      const name = String(body?.name || '').trim();
      const contact = String(body?.contact || '').trim();
      if (!name) {
        return NextResponse.json({ success: false, error: '請輸入業務／合作卡主名稱' }, { status: 400 });
      }
      const ref = db.collection('agents').doc();
      await ref.set(
        cleanFirestoreData({
          name,
          contact,
          createdBy: auth.user.email || auth.user.uid,
          createdAt: FieldValue.serverTimestamp(),
        })
      );
      return NextResponse.json({ success: true, agent: { id: ref.id, name, contact } });
    }

    if (action === 'void_contract') {
      const contractId = String(body?.contractId || '').trim();
      if (!contractId) {
        return NextResponse.json({ success: false, error: '缺少合約編號' }, { status: 400 });
      }
      await db.collection(CONTRACTS_COL).doc(contractId).update({
        status: 'void',
        voidedAt: FieldValue.serverTimestamp(),
        voidedBy: auth.user.email || auth.user.uid,
      });
      return NextResponse.json({ success: true });
    }

    // action === 'create_contract'
    const agentId = String(body?.agentId || '').trim();
    if (!agentId) {
      return NextResponse.json({ success: false, error: '請先選擇要綁定簽約的業務' }, { status: 400 });
    }

    const [agentSnap, agentCardsSnap] = await Promise.all([
      db.collection('agents').doc(agentId).get(),
      db
        .collection('allCards')
        .where('agentId', '==', agentId)
        .select(
          'name',
          'title',
          'sellPrice',
          'price',
          'value',
          'consignmentPlan',
          'consignmentAgreedValue',
          'consignmentPayoutRate',
          'consignmentRentCurrency',
          'consignmentStatus',
          'consignmentNote',
          'inventoryCode',
          'certNumber'
        )
        .get(),
    ]);

    if (!agentSnap.exists) {
      return NextResponse.json({ success: false, error: '找不到指定的業務資料' }, { status: 404 });
    }
    const agentData = (agentSnap.data() || {}) as Record<string, any>;
    const agentName = String(agentData.name || agentId).trim();
    const agentDefaultRateRaw = Number(agentData.defaultConsignmentRate);
    const agentDefaultRate =
      Number.isFinite(agentDefaultRateRaw) && agentDefaultRateRaw > 0 && agentDefaultRateRaw <= 1
        ? agentDefaultRateRaw
        : 0.9;

    const cardsSnapshot = agentCardsSnap.docs
      .map((d) => {
        const c = (d.data() || {}) as Record<string, any>;
        if (c.consignmentPlan !== 'standard_cycle' && c.consignmentPlan !== 'flagship_rent') {
          return null;
        }
        if (c.consignmentStatus === 'settled' || c.consignmentStatus === 'returned') {
          return null;
        }
        const liveVal = Math.max(0, Math.round(Number(c.sellPrice ?? c.price ?? c.value ?? 0)));
        const agreedVal =
          Number(c.consignmentAgreedValue) > 0
            ? Math.round(Number(c.consignmentAgreedValue))
            : liveVal;
        const rewardTier = agreedVal >= 8000 ? 'A' : agreedVal >= 3000 ? 'B' : agreedVal >= 600 ? 'C' : 'D';
        const cardRateRaw = Number(c.consignmentPayoutRate);
        const payoutRate =
          Number.isFinite(cardRateRaw) && cardRateRaw > 0 && cardRateRaw <= 1
            ? cardRateRaw
            : agentDefaultRate;
        return {
          cardId: d.id,
          cardTitle: String(c.name || c.title || '未命名卡片').trim(),
          certNumber: String(c.certNumber || c.inventoryCode || '').trim(),
          rewardTier,
          agreedValue: agreedVal,
          planType: c.consignmentPlan as 'standard_cycle' | 'flagship_rent',
          rentCurrency: c.consignmentRentCurrency === 'diamonds' ? 'diamonds' : 'cash',
          payoutRate,
          payoutCash90: Math.round(agreedVal * payoutRate),
          note: String(c.consignmentNote || '').trim(),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.agreedValue - a.agreedValue);

    const signToken = crypto.randomBytes(16).toString('hex');
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const contractNo = `PC-${ymd}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const payoutCycle = body?.payoutCycle === 'weekly' ? 'weekly' : 'monthly';
    const transferFeePayer = body?.transferFeePayer === 'owner' ? 'owner' : 'platform';
    const returnShippingPayer = body?.returnShippingPayer === 'negotiated' ? 'negotiated' : 'owner';
    const jurisdictionCourt = String(body?.jurisdictionCourt || '臺中').trim() || '臺中';

    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000); // 簽約連結有效期限 72 小時
    const docRef = db.collection(CONTRACTS_COL).doc(signToken);
    await docRef.set(
      cleanFirestoreData({
        signToken,
        contractNo,
        agentId,
        agentName,
        status: 'pending',
        expiresAt,
        payoutCycle,
        transferFeePayer,
        returnShippingPayer,
        jurisdictionCourt,
        // 預帶此業務上次簽過的個人與匯款資訊（若有），讓續簽或追加卡片更省時
        partyBName: String(agentData.legalName || agentName).trim(),
        partyBIdNumber: String(agentData.idNumber || '').trim(),
        partyBPhone: String(agentData.phone || agentData.contact || '').trim(),
        partyBLineId: String(agentData.lineId || '').trim(),
        partyBAddress: String(agentData.address || '').trim(),
        bankName: String(agentData.bankName || '').trim(),
        bankBranch: String(agentData.bankBranch || '').trim(),
        bankAccount: String(agentData.bankAccount || '').trim(),
        bankAccountHolder: String(agentData.bankAccountHolder || agentData.legalName || '').trim(),
        cardsSnapshot,
        createdBy: auth.user.email || auth.user.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
    );

    return NextResponse.json({
      success: true,
      contractId: docRef.id,
      signToken,
      contractNo,
      signPath: `/consignment-sign/${signToken}`,
      cardsCount: cardsSnapshot.length,
    });
  } catch (err: any) {
    console.error('[POST /api/admin/consignment/contracts] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '建立電子合約失敗' }, { status: 500 });
  }
}
