import { NextRequest, NextResponse } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { sanitizePublicPool, type APrizeWinnerInfo } from '@/lib/public-pool-sanitizer';

export const dynamic = 'force-dynamic';

function maskWinnerName(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '神秘藏家';
  const chars = Array.from(s);
  if (chars.length <= 2) return `${chars[0]}*`;
  if (chars.length <= 4) return `${chars[0]}*${chars[chars.length - 1]}`;
  return `${chars[0]}${chars[1]}**${chars[chars.length - 1]}`;
}

function isRawPoolEnded(raw: Record<string, any>): boolean {
  const st = String(raw.status || '').toLowerCase();
  if (st === 'ended' || st === 'sold_out' || st === 'archived') return true;
  if (typeof raw.remainingPacks === 'number' && Number.isFinite(raw.remainingPacks) && raw.remainingPacks <= 0) {
    return true;
  }
  return false;
}

/**
 * 僅針對「已完售／已提前結束」的卡池查詢 A 賞（legendary / tierCode === 'A'）開獎得主。
 * 進行中的卡池絕不呼叫此函式，徹底杜絕任何大獎透視風險。
 */
async function fetchEndedPoolAPrizeWinners(
  db: Firestore,
  poolId: string,
  raw: Record<string, any>
): Promise<Record<string, APrizeWinnerInfo>> {
  const winners: Record<string, APrizeWinnerInfo> = {};
  const cardTiers = (raw.cardTiers || {}) as Record<string, string>;
  const cardRarities = (raw.cardRarities || {}) as Record<string, string>;
  const cards = Array.isArray(raw.cards) ? raw.cards : [];

  // 收集本卡池所有 A 賞卡片 ID（僅針對 A 賞標記）
  const aCardIds = new Set<string>();
  for (const c of cards) {
    const cid = String(c?.cardId || '').trim();
    if (!cid) continue;
    const tier = cardTiers[cid] || c?.tierCode;
    const rarity = cardRarities[cid];
    if (tier === 'A' || (!tier && rarity === 'legendary')) {
      aCardIds.add(cid);
    }
  }
  if (aCardIds.size === 0) return winners;

  // 1. 優先讀取 cardPools/{poolId}/drawLogs（GodPack 一番賞每抽皆有紀錄 prizeId 與 maskedUsername）
  try {
    const logsSnap = await db
      .collection('cardPools')
      .doc(poolId)
      .collection('drawLogs')
      .where('tierCode', '==', 'A')
      .select('prizeId', 'maskedUsername', 'userId')
      .get();

    for (const d of logsSnap.docs) {
      const ld = d.data() || {};
      const pid = String(ld.prizeId || '').trim();
      if (!pid || !aCardIds.has(pid) || winners[pid]) continue;
      const uname = String(ld.maskedUsername || '').trim();
      if (uname) {
        winners[pid] = { username: uname };
      }
    }
  } catch {
    // fallback below
  }

  // 2. 若仍有已抽出的 A 賞卡片尚未對到得主（例如一般抽卡池未寫 drawLogs），從 drawnCardLogs 補查並遮罩暱稱
  const missingDrawnACards = Array.from(aCardIds).filter((cid) => {
    if (winners[cid]) return false;
    const entry = cards.find((c: any) => String(c?.cardId || '') === cid);
    return entry && Number(entry.quantity ?? 1) <= 0;
  });

  if (missingDrawnACards.length > 0) {
    try {
      const missingSet = new Set(missingDrawnACards);
      const dclSnap = await db
        .collection('drawnCardLogs')
        .where('poolId', '==', poolId)
        .select('userId', 'prizes')
        .get();

      const cardWinnerUid = new Map<string, string>();
      for (const d of dclSnap.docs) {
        const ld = d.data() || {};
        const uid = String(ld.userId || '').trim();
        const prizes = Array.isArray(ld.prizes) ? ld.prizes : [];
        for (const p of prizes) {
          const pid = String(p?.id || '').trim();
          if (pid && missingSet.has(pid) && uid && !cardWinnerUid.has(pid)) {
            cardWinnerUid.set(pid, uid);
          }
        }
      }

      const uniqueUids = Array.from(new Set(cardWinnerUid.values()));
      const uidNameMap = new Map<string, string>();
      if (uniqueUids.length > 0) {
        const userSnaps = await db.getAll(...uniqueUids.map((u) => db.collection('users').doc(u)), {
          fieldMask: ['username', 'displayName'],
        });
        for (const us of userSnaps) {
          if (!us.exists) continue;
          const ud = us.data() || {};
          const rawName = String(ud.username || ud.displayName || '').trim();
          if (rawName) uidNameMap.set(us.id, maskWinnerName(rawName));
        }
      }

      for (const [cid, uid] of cardWinnerUid.entries()) {
        winners[cid] = { username: uidNameMap.get(uid) || '神秘藏家' };
      }
    } catch {
      // ignore fallback errors
    }
  }

  return winners;
}

/**
 * 公開防透視卡池清單／單一卡池 API
 * 透過 Admin SDK 讀取 cardPools，於伺服器端嚴格剝除個別卡片剩餘 quantity 與未解封 SP 卡 cardId，
 * 僅回傳公開賞單與各階級即時剩餘包數，防止瀏覽器開發者工具反查大獎是否已開出。
 * 若卡池已完售或提前結束，額外安全附上 A 賞得主（遮罩暱稱）供前台展示。
 */
export async function GET(req: NextRequest) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒' },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(req.url);
    const poolId = (searchParams.get('poolId') || '').trim();
    const categoryId = (searchParams.get('categoryId') || '').trim();
    const limitParam = Number(searchParams.get('limit') || 0);

    // 單一卡池查詢（供 /draw/open 即時檢視開獎保護鎖與剩餘抽數）
    if (poolId) {
      const snap = await db.collection('cardPools').doc(poolId).get();
      if (!snap.exists) {
        return NextResponse.json({ success: false, error: '找不到指定的卡池' }, { status: 404 });
      }
      const raw = (snap.data() || {}) as Record<string, any>;
      if (raw.isActive === false || raw.status === 'draft') {
        return NextResponse.json({ success: false, error: '此卡池已下架或尚未開放' }, { status: 404 });
      }

      // 查詢相關卡片是否已被標記 sold（僅供伺服器端精準計算階級剩餘總數，絕不回傳給前端）
      const cardIds = Array.isArray(raw.cards)
        ? Array.from(new Set(raw.cards.map((c: any) => String(c?.cardId || '')).filter(Boolean)))
        : [];
      const soldSet = new Set<string>();
      if (cardIds.length > 0) {
        for (let i = 0; i < cardIds.length; i += 200) {
          const refs = cardIds.slice(i, i + 200).map((cid) => db.collection('allCards').doc(cid));
          const cardSnaps = await db.getAll(...refs, { fieldMask: ['isSold', 'status'] });
          for (const cs of cardSnaps) {
            if (!cs.exists) continue;
            const d = cs.data() || {};
            if (d.isSold === true || String(d.status || '').toLowerCase() === 'sold') {
              soldSet.add(cs.id);
            }
          }
        }
      }

      const aPrizeWinners = isRawPoolEnded(raw)
        ? await fetchEndedPoolAPrizeWinners(db, snap.id, raw)
        : undefined;
      const pool = sanitizePublicPool(snap.id, raw, soldSet, aPrizeWinners);
      return NextResponse.json(
        { success: true, pool },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    // 清單查詢（上架中卡池，包含已完售／已提前結束之公開卡池）
    let q: FirebaseFirestore.Query = db.collection('cardPools').where('isActive', '==', true);
    if (categoryId) {
      q = q.where('categoryId', '==', categoryId);
    }

    const snap = await q.get();
    const rawDocs = snap.docs
      .map((d) => ({ id: d.id, data: (d.data() || {}) as Record<string, any> }))
      .filter((item) => item.data.status !== 'draft' && item.data.status !== 'archived');

    // 批次檢查相關卡片的 isSold 狀態以精準計算伺服器端階級剩餘總數
    const allReferencedIds = new Set<string>();
    for (const item of rawDocs) {
      if (Array.isArray(item.data.cards)) {
        for (const c of item.data.cards) {
          if (c?.cardId && Number(c.quantity || 0) > 0) {
            allReferencedIds.add(String(c.cardId));
          }
        }
      }
    }

    const soldSet = new Set<string>();
    const idArr = Array.from(allReferencedIds);
    for (let i = 0; i < idArr.length; i += 200) {
      const refs = idArr.slice(i, i + 200).map((cid) => db.collection('allCards').doc(cid));
      const cardSnaps = await db.getAll(...refs, { fieldMask: ['isSold', 'status'] });
      for (const cs of cardSnaps) {
        if (!cs.exists) continue;
        const d = cs.data() || {};
        if (d.isSold === true || String(d.status || '').toLowerCase() === 'sold') {
          soldSet.add(cs.id);
        }
      }
    }

    // 僅為已完售／已結束的卡池批次查詢 A 賞得主
    const winnersByPoolId = new Map<string, Record<string, APrizeWinnerInfo>>();
    const endedItems = rawDocs.filter((item) => isRawPoolEnded(item.data));
    if (endedItems.length > 0) {
      const winnerEntries = await Promise.all(
        endedItems.map(async (item) => {
          const w = await fetchEndedPoolAPrizeWinners(db, item.id, item.data);
          return [item.id, w] as const;
        })
      );
      winnerEntries.forEach(([pid, w]) => winnersByPoolId.set(pid, w));
    }

    let pools = rawDocs.map((item) =>
      sanitizePublicPool(item.id, item.data, soldSet, winnersByPoolId.get(item.id))
    );
    if (limitParam > 0 && Number.isFinite(limitParam)) {
      pools = pools.slice(0, Math.min(100, Math.floor(limitParam)));
    }

    return NextResponse.json(
      { success: true, pools },
      {
        headers: {
          'Cache-Control': 'public, max-age=5, stale-while-revalidate=15',
        },
      }
    );
  } catch (err) {
    console.error('[GET /api/draw/pools] error:', err);
    return NextResponse.json(
      { success: false, error: '載入卡池資料失敗' },
      { status: 500 }
    );
  }
}
