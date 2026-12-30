import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export interface HomeWishBigWin {
  id: string;
  username: string;
  prize: string;
  prizeImageUrl: string;
  tierCode: 'A' | 'B';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  difficultyLabel: string;
  singlePrice: number;
  cardValue: number;
  hitProbPct: number;
  multiplier: number;
  timestampMs: number;
  fairnessHash?: string;
}

export interface HomeGodPackBigWin {
  id: string;
  username: string;
  action: string;
  prize: string;
  prizeImageUrl: string;
  rarity: string;
  poolId?: string;
  poolName: string;
  singlePrice?: number;
  cardValue?: number;
  multiplier?: number;
  timestampMs: number;
  /** 卡池尚未完售時自動封印為神秘金包防劇透，完售後自動解封真實卡面 */
  isSealed: boolean;
  remainingPacks?: number;
  totalPacks?: number;
}

export interface WishPreviewTarget {
  id: string;
  title: string;
  imageUrl: string;
  value: number;
  sport: string;
  minSamplePrice: number;
  maxMultiplier: number;
  sampleProbPct: number;
}

function toTimestampMs(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return val > 1e12 ? val : val * 1000;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  if (typeof val._seconds === 'number') return val._seconds * 1000;
  return 0;
}

function maskDisplayName(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '神秘藏家';
  const chars = Array.from(s);
  if (chars.length <= 2) return `${chars[0]}*`;
  if (chars.length <= 4) return `${chars[0]}*${chars[chars.length - 1]}`;
  return `${chars[0]}${chars[1]}**${chars[chars.length - 1]}`;
}

function resolveDifficultyLabel(diff?: string): string {
  if (diff === 'advanced') return '直球對決';
  return '以小搏大';
}

export async function GET() {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ wishPackWins: [], godPackWins: [], previewTargets: [] });
    }

    const [annSnap, wishDrawsSnap, poolsSnap] = await Promise.all([
      db.collection('announcements').orderBy('timestamp', 'desc').limit(60).get(),
      db.collection('wish_draws').orderBy('createdAt', 'desc').limit(40).get().catch(() => null),
      db.collection('cardPools').get().catch(() => null),
    ]);

    // 建立 GodPack 卡池存活與剩餘抽數對照表（用於防破梗：未完售卡池一律封印卡面）
    interface PoolStateInfo {
      id: string;
      name: string;
      isSealed: boolean;
      remainingPacks: number;
      totalPacks: number;
    }
    const poolStateById = new Map<string, PoolStateInfo>();
    const poolStateByName = new Map<string, PoolStateInfo>();

    if (poolsSnap && !poolsSnap.empty) {
      const nowSec = Math.floor(Date.now() / 1000);
      poolsSnap.forEach((pSnap) => {
        const pd = pSnap.data() || {};
        const rem =
          typeof pd.remainingPacks === 'number' && Number.isFinite(pd.remainingPacks)
            ? pd.remainingPacks
            : (Array.isArray(pd.cards)
                ? pd.cards.reduce((s: number, c: any) => s + Math.max(0, Number(c?.quantity || 0)), 0)
                : 0) +
              (Array.isArray(pd.pointPrizes)
                ? pd.pointPrizes.reduce((s: number, pt: any) => s + Math.max(0, Number(pt?.quantity || 0)), 0)
                : 0);
        const tot =
          typeof pd.totalPacks === 'number' && Number.isFinite(pd.totalPacks) && pd.totalPacks > 0
            ? pd.totalPacks
            : rem;
        const expSec =
          typeof pd.expiresAt?.seconds === 'number'
            ? pd.expiresAt.seconds
            : typeof pd.expiresAt?._seconds === 'number'
            ? pd.expiresAt._seconds
            : null;
        const isExpired = expSec !== null && expSec <= nowSec;
        const isEndedStatus =
          pd.isActive === false ||
          pd.status === 'ended' ||
          pd.status === 'sold_out' ||
          pd.status === 'archived' ||
          isExpired;
        const stillLive = !isEndedStatus && rem > 0;
        const info: PoolStateInfo = {
          id: pSnap.id,
          name: String(pd.name || '').trim(),
          isSealed: stillLive,
          remainingPacks: Math.max(0, rem),
          totalPacks: Math.max(0, tot),
        };
        poolStateById.set(info.id, info);
        if (info.name) {
          // 若同名卡池有多筆，只要有一筆仍在販售中即採保守策略維持封印
          const prev = poolStateByName.get(info.name);
          if (!prev || info.isSealed) {
            poolStateByName.set(info.name, info);
          }
        }
      });
    }

    const wishPackWins: HomeWishBigWin[] = [];
    const godPackWins: HomeGodPackBigWin[] = [];
    const seenWishKeys = new Set<string>();

    // 1. 解析 announcements 中的許願池大獎 & GodPack 一番賞大獎
    annSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const tsMs = toTimestampMs(d.timestamp);

      if (d.section === 'wish-pack') {
        const singlePrice = Number(d.singlePrice || 0);
        const cardValue = Number(d.cardValue || 0);
        const hitProbPct = Number(d.hitProbPct || 0);
        const multiplier =
          Number(d.multiplier || 0) ||
          (singlePrice > 0 && cardValue > 0 ? Number((cardValue / singlePrice).toFixed(1)) : 0);

        if (d.prize && singlePrice > 0 && cardValue > 0) {
          const dedupKey = `${d.username || ''}__${d.prize}__${Math.floor(tsMs / 60000)}`;
          seenWishKeys.add(dedupKey);
          wishPackWins.push({
            id: docSnap.id,
            username: maskDisplayName(d.username),
            prize: String(d.prize),
            prizeImageUrl: String(d.prizeImageUrl || ''),
            tierCode: d.tierCode === 'B' ? 'B' : 'A',
            difficulty: (d.difficulty === 'beginner' || d.difficulty === 'advanced'
              ? d.difficulty
              : 'intermediate') as HomeWishBigWin['difficulty'],
            difficultyLabel: String(d.difficultyLabel || resolveDifficultyLabel(d.difficulty)),
            singlePrice,
            cardValue,
            hitProbPct: hitProbPct > 0 ? hitProbPct : 1,
            multiplier: multiplier > 0 ? multiplier : 1,
            timestampMs: tsMs,
            fairnessHash: typeof d.fairnessHash === 'string' ? d.fairnessHash : undefined,
          });
        }
      } else if (
        (d.section === 'draw' || !d.section) &&
        (d.rarity === 'legendary' || d.rarity === 'rare') &&
        d.prize
      ) {
        const poolIdStr = typeof d.poolId === 'string' ? d.poolId.trim() : '';
        const poolNameStr = String(d.poolName || 'GodPack 一番賞').trim();
        const matchedPool =
          (poolIdStr ? poolStateById.get(poolIdStr) : undefined) ||
          poolStateByName.get(poolNameStr);
        const isSealed = Boolean(matchedPool?.isSealed);

        if (isSealed) {
          // 卡池仍在開抽中：伺服器端徹底隱藏卡圖、卡名與市價，防止從前端或網路封包偷看破梗
          godPackWins.push({
            id: docSnap.id,
            username: maskDisplayName(d.username),
            action: '開出神秘大獎',
            prize: '神秘大獎（完售後解封）',
            prizeImageUrl: '',
            rarity: String(d.rarity || 'legendary'),
            poolId: matchedPool?.id || poolIdStr || undefined,
            poolName: poolNameStr,
            timestampMs: tsMs,
            isSealed: true,
            remainingPacks: matchedPool?.remainingPacks,
            totalPacks: matchedPool?.totalPacks,
          });
        } else {
          const singlePrice = Number(d.singlePrice || 0);
          const cardValue = Number(d.cardValue || 0);
          const multiplier =
            Number(d.multiplier || 0) ||
            (singlePrice > 0 && cardValue > 0 ? Number((cardValue / singlePrice).toFixed(1)) : undefined);
          godPackWins.push({
            id: docSnap.id,
            username: maskDisplayName(d.username),
            action: String(d.action || '抽中了'),
            prize: String(d.prize),
            prizeImageUrl: String(d.prizeImageUrl || ''),
            rarity: String(d.rarity || 'legendary'),
            poolId: matchedPool?.id || poolIdStr || undefined,
            poolName: poolNameStr,
            singlePrice: singlePrice > 0 ? singlePrice : undefined,
            cardValue: cardValue > 0 ? cardValue : undefined,
            multiplier,
            timestampMs: tsMs,
            isSealed: false,
            remainingPacks: 0,
            totalPacks: matchedPool?.totalPacks,
          });
        }
      }
    });

    // 2. 若 announcements 中的許願大獎不足 12 筆，從歷史 wish_draws 自動補齊真實開獎紀錄
    if (wishPackWins.length < 12 && wishDrawsSnap && !wishDrawsSnap.empty) {
      const candidateDraws: Array<{
        drawId: string;
        uid: string;
        difficulty: 'beginner' | 'intermediate' | 'advanced';
        singlePrice: number;
        probA: number;
        probB: number;
        tsMs: number;
        fairnessHash?: string;
        outcome: any;
      }> = [];

      wishDrawsSnap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const singlePrice = Number(d.singlePrice || 0);
        const diff = (d.difficulty === 'beginner' || d.difficulty === 'advanced'
          ? d.difficulty
          : 'intermediate') as 'beginner' | 'intermediate' | 'advanced';
        const results = Array.isArray(d.results) ? d.results : [];
        const tsMs = toTimestampMs(d.createdAt);

        for (const o of results) {
          const val = Number(o?.value || 0);
          if (!o?.title || val <= 0 || singlePrice <= 0) continue;
          const qualifies =
            diff === 'advanced'
              ? val >= singlePrice * 1.3
              : diff === 'beginner'
              ? o.tier === 'B'
              : o.tier === 'A' || (o.tier === 'B' && val >= singlePrice * 2);
          if (!qualifies) continue;

          candidateDraws.push({
            drawId: docSnap.id,
            uid: String(d.uid || ''),
            difficulty: diff,
            singlePrice,
            probA: Number(d.probA || 0),
            probB: Number(d.probB || 0),
            tsMs,
            fairnessHash: d.provablyFair?.serverHash || d.provablyFair?.serverSeedHash,
            outcome: o,
          });
        }
      });

      if (candidateDraws.length > 0) {
        const uniqueUids = Array.from(new Set(candidateDraws.map((c) => c.uid).filter(Boolean))).slice(0, 20);
        const userNameMap = new Map<string, string>();
        if (uniqueUids.length > 0) {
          try {
            const userSnaps = await db.getAll(...uniqueUids.map((id) => db.collection('users').doc(id)));
            userSnaps.forEach((s) => {
              if (!s.exists) return;
              const u = s.data() || {};
              const name = String(u.username || u.displayName || '').trim();
              if (name) userNameMap.set(s.id, name);
            });
          } catch {
            // ignore
          }
        }

        for (const c of candidateDraws) {
          if (wishPackWins.length >= 12) break;
          const rawName = userNameMap.get(c.uid) || '神秘藏家';
          const dedupKey = `${rawName}__${c.outcome.title}__${Math.floor(c.tsMs / 60000)}`;
          if (seenWishKeys.has(dedupKey)) continue;
          seenWishKeys.add(dedupKey);

          const rawProb = c.outcome.tier === 'A' ? c.probA : c.probB;
          const hitProbPct =
            rawProb > 0
              ? Number(Math.max(0.01, Math.min(99.99, rawProb * 100)).toFixed(2))
              : Number(Math.min(90, Math.max(0.1, (c.singlePrice / c.outcome.value) * 80)).toFixed(2));
          const multiplier = Number((c.outcome.value / Math.max(1, c.singlePrice)).toFixed(1));

          wishPackWins.push({
            id: `wd_${c.drawId}_${c.outcome.drawIndex || 1}`,
            username: maskDisplayName(rawName),
            prize: String(c.outcome.title),
            prizeImageUrl: String(c.outcome.imageUrl || ''),
            tierCode: c.outcome.tier === 'B' ? 'B' : 'A',
            difficulty: c.difficulty,
            difficultyLabel: resolveDifficultyLabel(c.difficulty),
            singlePrice: c.singlePrice,
            cardValue: Number(c.outcome.value),
            hitProbPct,
            multiplier,
            timestampMs: c.tsMs,
            fairnessHash: c.fairnessHash,
          });
        }
      }
    }

    // 3. 若目前尚無任何真實許願大獎紀錄，載入 4 張真實在庫熱門 A 賞作為「首殺席位挑戰預覽」（絕不造假中獎人）
    let previewTargets: WishPreviewTarget[] = [];
    if (wishPackWins.length === 0) {
      try {
        const catSnap = await db
          .collection('wish_catalog')
          .where('isActive', '==', true)
          .limit(30)
          .get();

        const liveCards: Array<{ id: string; title: string; imageUrl: string; value: number; sport: string }> = [];
        catSnap.forEach((s) => {
          const d = s.data() || {};
          const stock = Number(d.stock ?? 0);
          const value = Number(d.value ?? 0);
          const imageUrl = String(d.imageUrl || '').trim();
          if (stock > 0 && value >= 5000 && imageUrl) {
            liveCards.push({
              id: s.id,
              title: String(d.title || '頂級許願大獎'),
              imageUrl,
              value,
              sport: String(d.sport || 'basketball'),
            });
          }
        });

        liveCards.sort((a, b) => b.value - a.value);
        previewTargets = liveCards.slice(0, 4).map((c) => {
          const samplePrice = Math.max(1000, Math.round((c.value * 0.015) / 50) * 50);
          const maxMultiplier = Number((c.value / samplePrice).toFixed(1));
          const sampleProbPct = Number(Math.max(0.2, Math.min(8, (samplePrice / c.value) * 70)).toFixed(2));
          return {
            ...c,
            minSamplePrice: samplePrice,
            maxMultiplier,
            sampleProbPct,
          };
        });
      } catch {
        // ignore
      }
    }

    wishPackWins.sort((a, b) => b.timestampMs - a.timestampMs);
    // 已解封的大獎（特別是 legendary A賞）優先置前，確保提前完售的大獎（如 Kobe）第一時間於首頁曝光
    godPackWins.sort((a, b) => {
      const aUnsealedLeg = !a.isSealed && a.rarity === 'legendary' ? 2 : !a.isSealed ? 1 : 0;
      const bUnsealedLeg = !b.isSealed && b.rarity === 'legendary' ? 2 : !b.isSealed ? 1 : 0;
      if (bUnsealedLeg !== aUnsealedLeg) return bUnsealedLeg - aUnsealedLeg;
      return b.timestampMs - a.timestampMs;
    });

    return NextResponse.json(
      {
        wishPackWins: wishPackWins.slice(0, 12),
        godPackWins: godPackWins.slice(0, 12),
        previewTargets,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=30',
        },
      }
    );
  } catch (err: any) {
    console.error('[GET /api/home/big-wins] error:', err);
    return NextResponse.json(
      { wishPackWins: [], godPackWins: [], previewTargets: [] },
      { status: 200 }
    );
  }
}
