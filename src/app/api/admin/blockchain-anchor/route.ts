import { NextRequest, NextResponse } from 'next/server';
import admin from 'firebase-admin';
import { getAdminDb } from '@/firebase/admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import {
  buildMerkleTree,
  computeDrawLeafHash,
  getActiveAnchorChain,
  getAnchorChainMeta,
  type FairnessAnchorRecord,
} from '@/lib/merkle-anchor';
import {
  getAnchorWalletInfo,
  submitMerkleRootToBase,
} from '@/lib/base-anchor-server';

async function authorizeAdminOrCron(req: NextRequest): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const incomingSecret = req.headers.get('x-cron-secret')?.trim();
  if (cronSecret && incomingSecret && incomingSecret === cronSecret) {
    return { ok: true };
  }
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return { ok: false, response: auth.response };
  return { ok: true };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrCron(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    const chainKey = getActiveAnchorChain();
    const [wallet, recentTxSnap, batchesSnap] = await Promise.all([
      getAnchorWalletInfo(chainKey),
      db
        .collection('transactions')
        .orderBy('transactionDate', 'desc')
        .limit(200)
        .get(),
      db
        .collection('blockchainAnchors')
        .orderBy('anchoredAt', 'desc')
        .limit(15)
        .get(),
    ]);

    let pendingCount = 0;
    let anchoredRecentCount = 0;
    recentTxSnap.docs.forEach((docSnap: any) => {
      const d = docSnap.data() || {};
      const pf = d.provablyFair;
      if (!pf || (!pf.serverSeedHash && !pf.clientSeed)) return;
      if (d.fairnessAnchor?.txHash) {
        anchoredRecentCount += 1;
      } else {
        pendingCount += 1;
      }
    });

    const batches = batchesSnap.docs.map((d: any) => {
      const data = d.data() || {};
      return {
        id: d.id,
        chain: data.chain || chainKey,
        chainLabel: data.chainLabel || getAnchorChainMeta(chainKey).chainLabel,
        txHash: data.txHash || '',
        explorerUrl: data.explorerUrl || '',
        merkleRoot: data.merkleRoot || '',
        count: Number(data.count || 0),
        payloadText: data.payloadText || '',
        anchoredAt:
          typeof data.anchoredAt?.toDate === 'function'
            ? data.anchoredAt.toDate().toISOString()
            : String(data.anchoredAt || ''),
      };
    });

    return NextResponse.json({
      success: true,
      wallet,
      pendingCount,
      anchoredRecentCount,
      batches,
    });
  } catch (err: any) {
    console.error('[GET /api/admin/blockchain-anchor] Error:', err);
    return NextResponse.json(
      { error: err?.message || '讀取區塊鏈存證狀態失敗' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeAdminOrCron(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    // 撈出最近 200 筆帶有 provablyFair 且尚未上鏈的開獎交易
    const recentTxSnap = await db
      .collection('transactions')
      .orderBy('transactionDate', 'desc')
      .limit(200)
      .get();

    const candidates = recentTxSnap.docs
      .map((docSnap: any) => ({ id: docSnap.id, ref: docSnap.ref, data: docSnap.data() || {} }))
      .filter(({ data }: any) => {
        const pf = data.provablyFair;
        if (!pf || (!pf.serverSeedHash && !pf.clientSeed)) return false;
        return !data.fairnessAnchor?.txHash;
      });

    if (candidates.length === 0) {
      return NextResponse.json({
        success: true,
        anchored: false,
        message: '目前沒有待上鏈的新開獎紀錄。',
        count: 0,
      });
    }

    // 1. 計算每筆開獎紀錄的標準 Leaf Hash
    const leafHashes: string[] = [];
    for (const item of candidates) {
      const pf = item.data.provablyFair || {};
      const leaf = await computeDrawLeafHash({
        txId: item.id,
        serverSeedHash: pf.serverSeedHash,
        clientSeed: pf.clientSeed,
        nonce: pf.nonce,
      });
      leafHashes.push(leaf);
    }

    // 2. 建構 Merkle Tree
    const { merkleRoot, proofs } = await buildMerkleTree(leafHashes);
    const nowIso = new Date().toISOString();
    const batchId = `B${Date.now()}`;
    const chainKey = getActiveAnchorChain();

    // 3. 寫入 Base 公鏈（Base Sepolia 測試網或 Base 主網）
    const onChain = await submitMerkleRootToBase({
      batchId,
      merkleRoot,
      count: candidates.length,
      chainKey,
    });

    // 4. 寫入批次存證文件，並將每筆交易的 fairnessAnchor 回寫
    const batch = db.batch();
    const anchorDocRef = db.collection('blockchainAnchors').doc(batchId);
    batch.set(anchorDocRef, {
      batchId,
      chain: onChain.chain,
      chainLabel: onChain.chainLabel,
      txHash: onChain.txHash,
      explorerUrl: onChain.explorerUrl,
      merkleRoot,
      payloadText: onChain.payloadText,
      count: candidates.length,
      txIds: candidates.map((c: any) => c.id),
      anchoredAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    candidates.forEach((item: any, idx: number) => {
      const anchorRecord: FairnessAnchorRecord = {
        chain: onChain.chain,
        chainLabel: onChain.chainLabel,
        txHash: onChain.txHash,
        explorerUrl: onChain.explorerUrl,
        batchId,
        merkleRoot,
        leafHash: leafHashes[idx],
        merkleProof: proofs[idx],
        anchoredAt: nowIso,
        batchCount: candidates.length,
      };
      batch.update(item.ref, {
        fairnessAnchor: anchorRecord,
      });
    });

    await batch.commit();

    return NextResponse.json({
      success: true,
      anchored: true,
      batchId,
      count: candidates.length,
      merkleRoot,
      txHash: onChain.txHash,
      explorerUrl: onChain.explorerUrl,
      chain: onChain.chain,
      chainLabel: onChain.chainLabel,
    });
  } catch (err: any) {
    console.error('[POST /api/admin/blockchain-anchor] Error:', err);
    return NextResponse.json(
      { error: err?.message || '批次上鏈失敗，請確認錢包私鑰與 Gas 餘額' },
      { status: 500 }
    );
  }
}
