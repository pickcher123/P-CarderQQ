import { NextResponse } from 'next/server';
import { getAdminDb } from '@/firebase/admin';
import { getActiveAnchorChain, getAnchorChainMeta } from '@/lib/merkle-anchor';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getAdminDb();
    const chainKey = getActiveAnchorChain();
    const meta = getAnchorChainMeta(chainKey);

    if (!db) {
      return NextResponse.json({
        success: true,
        chain: meta.chain,
        chainLabel: meta.chainLabel,
        batches: [],
      });
    }

    const snap = await db
      .collection('blockchainAnchors')
      .orderBy('anchoredAt', 'desc')
      .limit(5)
      .get();

    const batches = snap.docs.map((d: any) => {
      const data = d.data() || {};
      return {
        id: d.id,
        chain: data.chain || meta.chain,
        chainLabel: data.chainLabel || meta.chainLabel,
        txHash: data.txHash || '',
        explorerUrl: data.explorerUrl || '',
        merkleRoot: data.merkleRoot || '',
        count: Number(data.count || 0),
        anchoredAt:
          typeof data.anchoredAt?.toDate === 'function'
            ? data.anchoredAt.toDate().toISOString()
            : String(data.anchoredAt || ''),
      };
    });

    return NextResponse.json({
      success: true,
      chain: meta.chain,
      chainLabel: meta.chainLabel,
      batches,
    });
  } catch (err: any) {
    console.error('[GET /api/fairness/anchors] Error:', err);
    return NextResponse.json(
      { success: false, error: 'Failed to load public anchors' },
      { status: 500 }
    );
  }
}
