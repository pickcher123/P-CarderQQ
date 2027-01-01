import { NextRequest, NextResponse } from 'next/server';
import firebaseConfigData from '@/../firebase-applet-config.json';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyCronOrAdminRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Cache-Control': 'no-store, max-age=0',
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

function parseFirestoreFields(fields: any): any {
  if (!fields) return {};
  const res: any = {};
  for (const key of Object.keys(fields)) {
    const val = fields[key];
    if ('stringValue' in val) res[key] = val.stringValue;
    else if ('integerValue' in val) res[key] = Number(val.integerValue);
    else if ('doubleValue' in val) res[key] = Number(val.doubleValue);
    else if ('booleanValue' in val) res[key] = val.booleanValue;
    else if ('timestampValue' in val) res[key] = { seconds: Math.floor(new Date(val.timestampValue).getTime() / 1000) };
    else if ('arrayValue' in val) {
      res[key] = (val.arrayValue.values || []).map((v: any) => {
        if ('mapValue' in v) return parseFirestoreFields(v.mapValue.fields);
        if ('stringValue' in v) return v.stringValue;
        if ('integerValue' in v) return Number(v.integerValue);
        return v;
      });
    } else if ('mapValue' in val) {
      res[key] = parseFirestoreFields(val.mapValue.fields);
    }
  }
  return res;
}

async function fetchCardsByIdsRest(baseUrl: string, projectId: string, cardIds: string[]): Promise<Map<string, any>> {
  const map = new Map<string, any>();
  if (cardIds.length === 0) return map;

  // Firestore REST batchGet 每次最多 100 筆，精準抓取目標卡片不受 allCards 500 筆分頁上限截斷
  for (let i = 0; i < cardIds.length; i += 100) {
    const chunk = cardIds.slice(i, i + 100);
    const documents = chunk.map(
      (id) => `projects/${projectId}/databases/(default)/documents/allCards/${encodeURIComponent(id)}`
    );
    const res = await fetch(`${baseUrl}:batchGet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents }),
      cache: 'no-store',
    }).catch(() => null);

    if (!res || !res.ok) {
      // 單筆併發備援
      await Promise.all(
        chunk.map(async (id) => {
          const singleRes = await fetch(`${baseUrl}/allCards/${encodeURIComponent(id)}`, { cache: 'no-store' }).catch(() => null);
          if (!singleRes || !singleRes.ok) return;
          const docJson = await singleRes.json().catch(() => null);
          if (docJson?.fields) {
            map.set(id, { id, ...parseFirestoreFields(docJson.fields) });
          }
        })
      );
      continue;
    }

    const batchJson = await res.json().catch(() => []);
    if (Array.isArray(batchJson)) {
      for (const entry of batchJson) {
        if (entry?.found?.name && entry?.found?.fields) {
          const id = entry.found.name.split('/').pop();
          if (id) {
            map.set(id, { id, ...parseFirestoreFields(entry.found.fields) });
          }
        }
      }
    }
  }
  return map;
}

async function handleFetchPools(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const format = searchParams.get('format') || 'json';
    const requestedShowAll = searchParams.get('all') === 'true' || searchParams.get('includeDraft') === 'true';
    // 僅允許經授權的排程金鑰或管理員查看草稿／未上架卡池
    let showAll = false;
    if (requestedShowAll) {
      const authFailure = await verifyCronOrAdminRequest(req);
      showAll = authFailure === null;
    }

    const projectId = firebaseConfigData?.projectId || 'studio-8439816843-ca6d5';
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

    const nowSeconds = Math.floor(Date.now() / 1000);
    const adminDb = getAdminDb();

    // 1. 取得所有卡池資料（優先使用 Admin SDK，失敗時自動降級至 Firestore REST API）
    let rawPools: any[] = [];
    if (adminDb) {
      try {
        const poolsSnap = await adminDb.collection('cardPools').get();
        rawPools = poolsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch {
        rawPools = [];
      }
    }
    if (rawPools.length === 0) {
      const poolsRes = await fetch(`${baseUrl}/cardPools?pageSize=200`, { cache: 'no-store' }).catch(() => null);
      const poolsJson = poolsRes ? await poolsRes.json().catch(() => ({})) : {};
      const poolDocs = poolsJson.documents || [];
      rawPools = poolDocs.map((doc: any) => {
        const id = doc.name.split('/').pop();
        return { id, ...parseFirestoreFields(doc.fields) };
      });
    }

    const toEpochSeconds = (val: any): number => {
      if (!val) return 0;
      if (typeof val === 'number' && Number.isFinite(val)) return val > 1e12 ? Math.floor(val / 1000) : val;
      if (typeof val?.seconds === 'number') return val.seconds;
      if (typeof val?._seconds === 'number') return val._seconds;
      if (typeof val?.toDate === 'function') return Math.floor(val.toDate().getTime() / 1000);
      if (typeof val === 'string') {
        const ms = Date.parse(val);
        return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
      }
      return 0;
    };

    const filteredPools = rawPools.filter((pool: any) => {
      if (showAll) return true;
      if (pool.isActive === false || pool.status === 'draft' || pool.status === 'ended') return false;
      const remPacks = Number(pool.remainingPacks ?? 0);
      if (remPacks <= 0) return false;
      const startSec = toEpochSeconds(pool.startsAt);
      const expSec = toEpochSeconds(pool.expiresAt);
      const isStarted = !startSec || startSec <= nowSeconds;
      const isNotExpired = !expSec || expSec > nowSeconds;
      return isStarted && isNotExpired;
    });

    // 2. 只精準拉取在席卡池實際引用到的卡片 ID（徹底消除 allCards?pageSize=500 截斷導致顯示「稀有大獎卡」的 BUG）
    const neededCardIds = new Set<string>();
    for (const pool of filteredPools) {
      if (Array.isArray(pool.cards)) {
        for (const c of pool.cards) {
          if (c?.cardId && typeof c.cardId === 'string') {
            neededCardIds.add(c.cardId);
          }
        }
      }
      if (typeof pool.lastPrizeCardId === 'string' && pool.lastPrizeCardId) {
        neededCardIds.add(pool.lastPrizeCardId);
      }
    }

    const cardIdList = Array.from(neededCardIds);
    let allCardsMap = new Map<string, any>();

    if (cardIdList.length > 0) {
      if (adminDb) {
        try {
          for (let i = 0; i < cardIdList.length; i += 100) {
            const chunk = cardIdList.slice(i, i + 100);
            const refs = chunk.map((id) => adminDb.collection('allCards').doc(id));
            const snaps = await adminDb.getAll(...refs);
            for (const snap of snaps) {
              if (snap.exists) {
                allCardsMap.set(snap.id, { id: snap.id, ...snap.data() });
              }
            }
          }
        } catch {
          allCardsMap = await fetchCardsByIdsRest(baseUrl, projectId, cardIdList);
        }
      } else {
        allCardsMap = await fetchCardsByIdsRest(baseUrl, projectId, cardIdList);
      }
    }

    const report = filteredPools.map((pool: any) => {
        const tierCounts = {
          A: 0,   // A賞
          SP: 0,  // SP賞
          B: 0,   // B賞
          C: 0,   // C賞
          D: 0,   // D賞
        };

        // 僅統計各賞別剩餘包數，嚴格不公開任何個別卡片名稱或 cardId（防作弊／防盲開劇透）
        if (Array.isArray(pool.cards)) {
          pool.cards.forEach((c: any) => {
            if (!c?.cardId) return;
            const qty = Math.max(0, Number(c.quantity || 0));
            if (qty <= 0) return;
            const cardData = allCardsMap.get(c.cardId);
            if (cardData?.isSold) return;

            const explicitTier = pool.cardTiers?.[c.cardId];
            const rarity = pool.cardRarities?.[c.cardId];
            const resolvedTier: keyof typeof tierCounts =
              explicitTier && explicitTier in tierCounts
                ? explicitTier
                : rarity === 'legendary'
                  ? 'A'
                  : rarity === 'rare'
                    ? 'B'
                    : 'C';

            tierCounts[resolvedTier] += qty;
          });
        }

        if (Array.isArray(pool.pointPrizes)) {
          pool.pointPrizes.forEach((p: any) => {
            const qty = Math.max(0, Number(p?.quantity || 0));
            if (qty <= 0) return;
            const explicitTier = p?.tierCode;
            const resolvedTier: keyof typeof tierCounts =
              explicitTier && explicitTier in tierCounts
                ? explicitTier
                : p?.rarity === 'legendary'
                  ? 'A'
                  : p?.rarity === 'rare'
                    ? 'C'
                    : 'D';

            tierCounts[resolvedTier] += qty;
          });
        }

        const total = Math.max(1, Number(pool.totalPacks || 1));
        const remaining = Math.max(0, Number(pool.remainingPacks || 0));
        const ratio = total > 0 ? ((remaining / total) * 100).toFixed(1) + '%' : '0%';
        const topTierRemaining = tierCounts.A + tierCounts.SP;
        const topTierProb = remaining > 0 ? ((topTierRemaining / remaining) * 100).toFixed(2) + '%' : '0%';

        return {
          id: pool.id,
          name: pool.name || '精選卡池',
          category: pool.category || 'general',
          pricePerDraw: Number(pool.price || 0),
          stats: {
            totalPacks: total,
            remainingPacks: remaining,
            remainingRatio: ratio,
          },
          tierCounts: {
            A: tierCounts.A,
            SP: tierCounts.SP,
            B: tierCounts.B,
            C: tierCounts.C,
            D: tierCounts.D,
          },
          packCounts: {
            A: tierCounts.A,
            SP: tierCounts.SP,
            B: tierCounts.B,
            C: tierCounts.C,
            D: tierCounts.D,
          },
          probabilities: {
            topTierRemainingCount: topTierRemaining,
            topTierWinRate: topTierProb,
          },
          lastPrizeSet: !!pool.lastPrizeCardId,
        };
      });

    // 產生適合推播或機器人直接讀取的繁體中文摘要（僅報各賞別剩餘包數，不公開個別獎項）
    let formattedText = `🎰 【P+Carder 最新在席卡池情報】\n統計時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}\n目前開放卡池數量：${report.length} 個\n─────────────────\n`;

    if (report.length === 0) {
      formattedText += `目前暫無在席卡池，請留意最新上架公告！`;
    } else {
      report.forEach((p: any, idx: number) => {
        formattedText += `${idx + 1}. 【${p.name}】\n`;
        formattedText += `   💰 單抽：${p.pricePerDraw} 鑽\n`;
        formattedText += `   📦 剩餘：${p.stats.remainingPacks} / ${p.stats.totalPacks} 包 (剩餘率 ${p.stats.remainingRatio})\n`;
        formattedText += `   🎁 各賞別剩餘：\n`;
        formattedText += `      - A賞：${p.tierCounts.A} 包\n`;
        formattedText += `      - SP賞：${p.tierCounts.SP} 包\n`;
        formattedText += `      - B賞：${p.tierCounts.B} 包\n`;
        formattedText += `      - C賞：${p.tierCounts.C} 包\n`;
        formattedText += `      - D賞：${p.tierCounts.D} 包\n`;
        formattedText += `─────────────────\n`;
      });
    }

    if (format === 'text' || format === 'plain') {
      return new NextResponse(formattedText, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    return NextResponse.json(
      {
        success: true,
        code: 200,
        timestamp: new Date().toISOString(),
        activePoolsCount: report.length,
        count: report.length,
        data: report,
        pools: report, // 雙重相容 data 與 pools 命名
        textSummary: formattedText,
        message: `成功查詢 ${report.length} 個在席卡池`,
      },
      {
        status: 200,
        headers: CORS_HEADERS,
      }
    );
  } catch (error: any) {
    console.error('Bot API Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: '查詢卡池失敗，請稍後再試',
        activePoolsCount: 0,
        data: [],
        pools: [],
      },
      {
        status: 500,
        headers: CORS_HEADERS,
      }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleFetchPools(req);
}

export async function POST(req: NextRequest) {
  return handleFetchPools(req);
}
