import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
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
    return NextResponse.json({
      success: true,
      contract: {
        id: snap.id,
        signToken: String(d.signToken || snap.id),
        contractNo: String(d.contractNo || snap.id),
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
        partyASignature: String(d.partyASignature || ''),
        partyBSignature: String(d.partyBSignature || ''),
        cardsSnapshot: Array.isArray(d.cardsSnapshot) ? d.cardsSnapshot : [],
        contentSha256: String(d.contentSha256 || ''),
        signerIp: String(d.signerIp || ''),
        signedAt: toIso(d.signedAt),
        createdAt: toIso(d.createdAt),
      },
    });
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

    const ref = db.collection(CONTRACTS_COL).doc(cleanToken);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: '找不到此電子合約' }, { status: 404 });
    }
    const cur = (snap.data() || {}) as Record<string, any>;
    if (cur.status === 'signed') {
      return NextResponse.json({ success: false, error: '此份電子合約已完成簽署，無法重複修改。' }, { status: 409 });
    }
    if (cur.status === 'void') {
      return NextResponse.json({ success: false, error: '此份電子合約已作廢，請聯繫 P+Carder 重新開立。' }, { status: 410 });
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
    const partyASignature = String(body?.partyASignature || '').trim();
    const agreedTerms = Boolean(body?.agreedTerms);

    if (!agreedTerms) {
      return NextResponse.json({ success: false, error: '請先勾選「我已詳細閱讀並同意本契約全部條款」。' }, { status: 400 });
    }
    if (!partyBName || !partyBPhone) {
      return NextResponse.json({ success: false, error: '請完整填寫乙方姓名（或商號）與聯絡電話。' }, { status: 400 });
    }
    if (!partyBSignature.startsWith('data:image/png;base64,') || partyBSignature.length < 300) {
      return NextResponse.json({ success: false, error: '請於乙方簽名欄手寫簽名後再送出。' }, { status: 400 });
    }
    if (partyBSignature.length > 250_000 || partyASignature.length > 250_000) {
      return NextResponse.json({ success: false, error: '簽名圖檔過大，請重新簽寫。' }, { status: 400 });
    }

    const forwardedFor = req.headers.get('x-forwarded-for') || '';
    const signerIp = forwardedFor.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
    const signerUserAgent = String(req.headers.get('user-agent') || '').slice(0, 300);
    const signedAtIso = new Date().toISOString();

    // 產生契約內容 SHA-256 防竄改指紋
    const hashPayload = JSON.stringify({
      contractNo: cur.contractNo,
      agentId: cur.agentId,
      payoutCycle: cur.payoutCycle,
      partyBName,
      partyBIdNumber,
      partyBPhone,
      bankName,
      bankAccount,
      cardsSnapshot: cur.cardsSnapshot || [],
      signedAtIso,
      sigDigest: crypto.createHash('sha256').update(partyBSignature).digest('hex'),
    });
    const contentSha256 = crypto.createHash('sha256').update(hashPayload).digest('hex');

    await ref.update(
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
        ...(partyASignature.startsWith('data:image/png;base64,') ? { partyASignature } : {}),
        contentSha256,
        signerIp,
        signerUserAgent,
        signedAt: FieldValue.serverTimestamp(),
        signedAtIso,
        updatedAt: FieldValue.serverTimestamp(),
      })
    );

    // 自動回寫綁定至對應業務文件（agents/{agentId}），讓後台業務對帳與續簽立即帶出簽約狀態與匯款資訊
    const agentId = String(cur.agentId || '').trim();
    if (agentId) {
      try {
        await db.collection('agents').doc(agentId).set(
          cleanFirestoreData({
            latestContractId: cleanToken,
            latestContractNo: cur.contractNo,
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
      } catch (e) {
        console.warn('[POST /api/consignment/sign] 回寫 agents 合約綁定非致命警告:', e);
      }
    }

    return NextResponse.json({
      success: true,
      contractNo: cur.contractNo,
      contentSha256,
      signedAt: signedAtIso,
    });
  } catch (err: any) {
    console.error('[POST /api/consignment/sign/[token]] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '簽署送出失敗' }, { status: 500 });
  }
}
