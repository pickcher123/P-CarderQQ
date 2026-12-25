import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { generateKujiTickets } from '@/lib/draw-utils';
import { cleanFirestoreData } from '@/lib/utils';
import { invalidateServerCacheByPrefix } from '@/lib/server-cache';
import type { CardPool, KujiTicketItem } from '@/types/draw';

export const dynamic = 'force-dynamic';

function maskPublicKujiTickets(tickets: KujiTicketItem[]): KujiTicketItem[] {
  return tickets.map((t) => (t.isDrawn ? t : { number: t.number, isDrawn: false }));
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const poolId = typeof body.poolId === 'string' ? body.poolId.trim() : '';
    const action = body.action === 'reset' ? 'reset' : body.action === 'generate' ? 'generate' : '';

    if (!poolId || !action) {
      return NextResponse.json({ success: false, error: '缺少必要參數（poolId / action）' }, { status: 400 });
    }

    const poolRef = db.collection('cardPools').doc(poolId);
    const secretRef = poolRef.collection('private').doc('kujiSecret');

    if (action === 'generate') {
      const poolSnap = await poolRef.get();
      if (!poolSnap.exists) {
        return NextResponse.json({ success: false, error: '找不到指定卡池' }, { status: 404 });
      }
      const poolData = { id: poolSnap.id, ...(poolSnap.data() || {}) } as CardPool;
      const cards = Array.isArray(body.cards) ? body.cards : (poolData.cards || []);
      const pointPrizes = Array.isArray(body.pointPrizes) ? body.pointPrizes : (poolData.pointPrizes || []);

      const cardsTotal = cards.reduce((sum: number, c: any) => sum + Math.max(0, Number(c?.quantity || 0)), 0);
      const pointsTotal = pointPrizes.reduce((sum: number, p: any) => sum + Math.max(0, Number(p?.quantity || 0)), 0);
      const exactTotalPrizes = cardsTotal + pointsTotal;

      if (exactTotalPrizes <= 0) {
        return NextResponse.json({ success: false, error: '卡池中尚未配置任何卡牌或點數獎品，無法產生籤位。' }, { status: 400 });
      }

      const fullTickets = generateKujiTickets({ ...poolData, cards, pointPrizes }, exactTotalPrizes);
      const publicTickets = maskPublicKujiTickets(fullTickets);
      const remainingPacks = fullTickets.filter((t) => !t.isDrawn).length;

      const batch = db.batch();
      batch.set(secretRef, cleanFirestoreData({ tickets: fullTickets, updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.user.uid }), { merge: true });
      batch.update(poolRef, cleanFirestoreData({ cards, pointPrizes, kujiTickets: publicTickets, enablePickNumber: true, totalTicketsCount: exactTotalPrizes, totalPacks: exactTotalPrizes, remainingPacks }));
      await batch.commit();
      invalidateServerCacheByPrefix('admin:cards-lite:');

      return NextResponse.json({ success: true, action: 'generate', totalTicketsCount: exactTotalPrizes, remainingPacks, kujiTickets: publicTickets });
    }

    const [poolSnap, secretSnap] = await Promise.all([poolRef.get(), secretRef.get()]);
    if (!poolSnap.exists) {
      return NextResponse.json({ success: false, error: '找不到指定卡池' }, { status: 404 });
    }
    const poolData = (poolSnap.data() || {}) as any;
    const secretTickets: KujiTicketItem[] =
      secretSnap.exists && Array.isArray((secretSnap.data() as any)?.tickets)
        ? (secretSnap.data() as any).tickets
        : Array.isArray(poolData.kujiTickets)
        ? poolData.kujiTickets
        : [];

    if (secretTickets.length === 0) {
      return NextResponse.json({ success: false, error: '此卡池尚未生成籤表，請先重新產生番號籤表。' }, { status: 400 });
    }

    const ticketCardIds = Array.from(new Set(secretTickets.map((t) => (typeof t.cardId === 'string' ? t.cardId.trim() : '')).filter(Boolean)));
    const soldCardIdSet = new Set<string>();
    for (let i = 0; i < ticketCardIds.length; i += 200) {
      const refs = ticketCardIds.slice(i, i + 200).map((cid) => db.collection('allCards').doc(cid));
      const snaps = await db.getAll(...refs, { fieldMask: ['isSold', 'status', 'isRecycled'] });
      for (const s of snaps) {
        if (!s.exists) continue;
        const d = s.data() || {};
        if (!d.isRecycled && (d.isSold === true || d.status === 'sold')) soldCardIdSet.add(s.id);
      }
    }

    let lockedCardCount = 0;
    const resetFullTickets: KujiTicketItem[] = secretTickets.map((t) => {
      const isAlreadyWonPhysicalCard = Boolean(t.cardId && (t.isDrawn || soldCardIdSet.has(t.cardId)));
      if (isAlreadyWonPhysicalCard) {
        lockedCardCount += 1;
        return t;
      }
      const next: KujiTicketItem = { number: t.number, isDrawn: false };
      if (t.cardId) next.cardId = t.cardId;
      if (t.pointPrizeId) next.pointPrizeId = t.pointPrizeId;
      return next;
    });

    const publicTickets = maskPublicKujiTickets(resetFullTickets);
    const remainingPacks = resetFullTickets.filter((t) => !t.isDrawn).length;

    const batch = db.batch();
    batch.set(secretRef, cleanFirestoreData({ tickets: resetFullTickets, updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.user.uid }), { merge: true });
    batch.update(poolRef, cleanFirestoreData({ kujiTickets: publicTickets, remainingPacks }));
    await batch.commit();
    invalidateServerCacheByPrefix('admin:cards-lite:');

    return NextResponse.json({ success: true, action: 'reset', lockedCardCount, remainingPacks, kujiTickets: publicTickets });
  } catch (err: any) {
    console.error('[POST /api/admin/card-pools/kuji-tickets] error:', err);
    return NextResponse.json({ success: false, error: err?.message || '同步一番賞籤表失敗，請稍後再試' }, { status: 500 });
  }
}
