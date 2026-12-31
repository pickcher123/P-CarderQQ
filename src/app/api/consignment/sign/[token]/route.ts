import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { cleanFirestoreData } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const CONTRACTS_COL = 'consignment_contracts';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Robots-Tag': 'noindex, nofollow',
};

function maskSensitive(raw: string, head = 2, tail = 3): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.length <= head + tail) return '*'.repeat(s.length);
  return `${s.slice(0, head)}${'*'.repeat(Math.max(3, s.length - head - tail))}${s.slice(-tail)}`;
}

function toMs(val: any): number {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (val instanceof Date) return val.getTime();
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIso(val: any): string | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return null;
}

/**
 * GET /api/consignment/sign/[token]
 * 透過安全隨機簽約 Token 讀取電子合約內容（平板現場簽約與遠端 LINE 簽約共用）
 */
export async function GET(
  _req: Request,
  context: { params: { token: string } }
) {
  try {
    const { token } = context.params;
    const cleanToken = String(token || '').trim();
    if (!cleanToken || cleanToken.length < 12 || cleanToken.includes('/')) {
      return NextResponse.json({ success: false, error: '無效的簽約連結' }, { status: 400 });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const snap = await db.collection(CONTRACTS_COL).doc(cleanToken).get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: '找不到此電子合約，請聯繫 P+Carder 重新產生簽約連結。' }, { status: 404 });
    }

    const d = (snap.data() || {}) as Record<string, any>;
    const status = d.status === 'signed' ? 'signed' : d.status === 'void' ? 'void' : 'pending';
    const expiresMs = toMs(d.expiresAt);
    const isExpired = status === 'pending' && expiresMs > 0 && Date.now() > expiresMs;
    const isVoid = status === 'void';
    const isSigned = status === 'signed';
    const hidePii = isVoid || isExpired;

    return NextResponse.json(
      {
        success: true,
        contract: {
          id: snap.id,
          signToken: String(d.signToken || snap.id),
          contractNo: String(d.contractNo || snap.id),
          agentId: String(d.agentId || ''),
          agentName: String(d.agentName || ''),
          status,
          isExpired,
          expiresAt: toIso(d.expiresAt),
          payoutCycle: String(d.payoutCycle || 'monthly'),
          transferFeePayer: String(d.transferFeePayer || 'platform'),
          returnShippingPayer: String(d.returnShippingPayer || 'owner'),
          jurisdictionCourt: String(d.jurisdictionCourt || '臺中'),
          partyBName: hidePii ? '' : String(d.partyBName || ''),
          partyBIdNumber: hidePii ? '' : isSigned ? maskSensitive(String(d.partyBIdNumber || ''), 2, 2) : String(d.partyBIdNumber || ''),
          partyBPhone: hidePii ? '' : isSigned ? maskSensitive(String(d.partyBPhone || ''), 4, 2) : String(d.partyBPhone || ''),
          partyBLineId: hidePii ? '' : isSigned ? maskSensitive(String(d.partyBLineId || ''), 2, 2) : String(d.partyBLineId || ''),
          partyBAddress: hidePii ? '' : isSigned ? maskSensitive(String(d.partyBAddress || ''), 3, 2) : String(d.partyBAddress || ''),
          bankName: hidePii ? '' : String(d.bankName || ''),
          bankBranch: hidePii ? '' : String(d.bankBranch || ''),
          bankAccount: hidePii ? '' : isSigned ? maskSensitive(String(d.bankAccount || ''), 3, 4) : String(d.bankAccount || ''),
          bankAccountHolder: hidePii ? '' : String(d.bankAccountHolder || ''),
          partyASignature: hidePii ? '' : String(d.partyASignature || ''),
          partyBSignature: hidePii ? '' : String(d.partyBSignature || ''),
          cardsSnapshot: hidePii ? [] : (Array.isArray(d.cardsSnapshot) ? d.cardsSnapshot : []),
          contentSha256: String(d.contentSha256 || ''),
          signerIp: hidePii ? '' : isSigned ? maskSensitive(String(d.signerIp || ''), 3, 2) : '',
          signedAt: toIso(d.signedAt),
          createdAt: toIso(d.createdAt),
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: any) {
    console.error('[GET /api/consignment/sign/[token]] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '讀取合約失敗' }, { status: 500 });
  }
}

/**
 * POST /api/consignment/sign/[token]
 * 送出平板／線上電子簽名，產生 SHA-256 防竄改指紋並自動回寫綁定至對應業務（agents/{agentId}）
 */
export async function POST(
  req: Request,
  context: { params: { token: string } }
) {
  try {
    const { token } = context.params;
    const cleanToken = String(token || '').trim();
    if (!cleanToken || cleanToken.length < 12 || cleanToken.includes('/')) {
      return NextResponse.json({ success: false, error: '無效的簽約連結' }, { status: 400 });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json();
    const partyBName = String(body?.partyBName || '').trim();
    const partyBIdNumber = String(body?.partyBIdNumber || '').trim();
    const partyBPhone = String(body?.partyBPhone || '').trim();
    const partyBLineId = String(body?.partyBLineId || '').trim();
    const partyBAddress = String(body?.partyBAddress || '').trim();
    const bankName = String(body?.bankName || '').trim();
    const bankBranch = String(body?.bankBranch || '').trim();
    const bankAccount = String(body?.bankAccount || '').trim();
    const bankAccountHolder = String(body?.bankAccountHolder || '').trim();
    const partyBSignature = String(body?.partyBSignature || '').trim();
    const rawPartyASig = String(body?.partyASignature || '').trim();
    const agreedTerms = Boolean(body?.agreedTerms);

    if (!agreedTerms) {
      return NextResponse.json({ success: false, error: '請先勾選「我已詳細閱讀並同意本契約全部條款」。' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (!partyBName || !partyBPhone) {
      return NextResponse.json({ success: false, error: '請完整填寫乙方姓名（或商號）與聯絡電話。' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (!partyBSignature.startsWith('data:image/png;base64,') || partyBSignature.length < 300) {
      return NextResponse.json({ success: false, error: '請於乙方簽名欄手寫簽名後再送出。' }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (partyBSignature.length > 250_000 || rawPartyASig.length > 250_000) {
      return NextResponse.json({ success: false, error: '簽名圖檔過大，請重新簽寫。' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    let verifiedPartyASignature = '';
    if (rawPartyASig.startsWith('data:image/png;base64,')) {
      const adminCheck = await verifyAdminRequest(req).catch(() => ({ ok: false as const }));
      if (adminCheck.ok) {
        verifiedPartyASignature = rawPartyASig;
      }
    }

    const forwardedFor = req.headers.get('x-forwarded-for') || '';
    const signerIp = forwardedFor.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
    const signerUserAgent = String(req.headers.get('user-agent') || '').slice(0, 300);
    const signedAtIso = new Date().toISOString();

    const ref = db.collection(CONTRACTS_COL).doc(cleanToken);
    let contentSha256 = '';
    let resolvedContractNo = cleanToken;

    const txOutcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return { errorStatus: 404, errorMsg: '找不到此電子合約' };
      }
      const cur = (snap.data() || {}) as Record<string, any>;
      if (cur.status === 'signed') {
        return { errorStatus: 409, errorMsg: '此份電子合約已完成簽署，無法重複修改。' };
      }
      if (cur.status === 'void') {
        return { errorStatus: 410, errorMsg: '此份電子合約已作廢，請聯繫 P+Carder 重新開立。' };
      }
      const expiresMs = toMs(cur.expiresAt);
      if (expiresMs > 0 && Date.now() > expiresMs) {
        return { errorStatus: 410, errorMsg: '此份電子合約簽署連結已逾期，請聯繫 P+Carder 重新開立。' };
      }

      resolvedContractNo = String(cur.contractNo || cleanToken);
      const finalPartyASig = verifiedPartyASignature || String(cur.partyASignature || '');

      const hashPayload = JSON.stringify({
        contractNo: resolvedContractNo,
        agentId: cur.agentId,
        payoutCycle: cur.payoutCycle,
        transferFeePayer: cur.transferFeePayer,
        returnShippingPayer: cur.returnShippingPayer,
        jurisdictionCourt: cur.jurisdictionCourt,
        partyBName,
        partyBIdNumber,
        partyBPhone,
        partyBAddress,
        bankName,
        bankBranch,
        bankAccount,
        bankAccountHolder,
        cardsSnapshot: cur.cardsSnapshot || [],
        signedAtIso,
        partyASigDigest: finalPartyASig ? crypto.createHash('sha256').update(finalPartyASig).digest('hex') : '',
        sigDigest: crypto.createHash('sha256').update(partyBSignature).digest('hex'),
      });
      contentSha256 = crypto.createHash('sha256').update(hashPayload).digest('hex');

      tx.update(
        ref,
        cleanFirestoreData({
          status: 'signed',
          partyBName,
          partyBIdNumber,
          partyBPhone,
          partyBLineId,
          partyBAddress,
          bankName,
          bankBranch,
          bankAccount,
          bankAccountHolder,
          partyBSignature,
          ...(finalPartyASig ? { partyASignature: finalPartyASig } : {}),
          contentSha256,
          signerIp,
          signerUserAgent,
          signedAt: FieldValue.serverTimestamp(),
          signedAtIso,
          updatedAt: FieldValue.serverTimestamp(),
        })
      );

      const agentId = String(cur.agentId || '').trim();
      if (agentId) {
        tx.set(
          db.collection('agents').doc(agentId),
          cleanFirestoreData({
            latestContractId: cleanToken,
            latestContractNo: resolvedContractNo,
            contractStatus: 'signed',
            contractSignedAt: FieldValue.serverTimestamp(),
            legalName: partyBName,
            idNumber: partyBIdNumber,
            phone: partyBPhone,
            contact: partyBPhone,
            lineId: partyBLineId,
            address: partyBAddress,
            bankName,
            bankBranch,
            bankAccount,
            bankAccountHolder,
            updatedAt: FieldValue.serverTimestamp(),
          }),
          { merge: true }
        );
      }

      return { errorStatus: 0, errorMsg: '' };
    });

    if (txOutcome.errorStatus) {
      return NextResponse.json(
        { success: false, error: txOutcome.errorMsg },
        { status: txOutcome.errorStatus, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        contractNo: resolvedContractNo,
        contentSha256,
        signedAt: signedAtIso,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: any) {
    console.error('[POST /api/consignment/sign/[token]] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '簽署送出失敗' }, { status: 500 });
  }
}
