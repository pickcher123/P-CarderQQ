import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest } from '@/lib/server-auth';
import { WISH_PACK_CONFIG, normalizeWishPackRtp } from '@/lib/wish-pack-math';

export const dynamic = 'force-dynamic';

type RiskLevel = 'safe' | 'warn' | 'danger';
type RangeKey = 'all' | '30d' | '7d' | 'month';

function toMs(val: any): number {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function getRangeCutoffMs(range: RangeKey): number {
  const now = new Date();
  if (range === '7d') return now.getTime() - 7 * 24 * 60 * 60 * 1000;
  if (range === '30d') return now.getTime() - 30 * 24 * 60 * 60 * 1000;
  if (range === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return start.getTime();
  }
  return 0;
}

function resolveCardCost(card: Record<string, any> | undefined): number {
  if (!card) return 0;
  // 若有明確進貨成本價優先取 sellPrice（本專案 allCards.sellPrice 即為後台原始成本／定價）
  const raw = Number(card.sellPrice ?? card.price ?? card.value ?? card.marketValue ?? 0);
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
}

function resolveRiskLevel(actualRtpPct: number, revenue: number): RiskLevel {
  if (revenue <= 0) return 'safe';
  if (actualRtpPct >= 95) return 'danger';
  if (actualRtpPct >= 80) return 'warn';
  return 'safe';
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyAdminRequest(req);
    if (!auth.ok) return auth.response;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫服務尚未就緒' }, { status: 503 });
    }

    const url = new URL(req.url);
    const rangeParam = (url.searchParams.get('range') || 'all') as RangeKey;
    const range: RangeKey = ['all', '30d', '7d', 'month'].includes(rangeParam) ? rangeParam : 'all';
    const excludeAdmins = url.searchParams.get('excludeAdmins') !== 'false';
    const cutoffMs = getRangeCutoffMs(range);

    // 並行以輕量 .select() 讀取，零 Base64 圖片傳輸
    const [
      allCardsSnap,
      poolsSnap,
      drawnLogsSnap,
      wishDrawsSnap,
      depositTxSnap,
      usersSnap,
      rtpSnap,
      adminsSnap,
    ] = await Promise.all([
      db
        .collection('allCards')
        .select('name', 'sellPrice', 'price', 'value', 'marketValue', 'costPrice', 'consignmentPlan', 'consignmentAgreedValue')
        .get(),
      db
        .collection('cardPools')
        .select(
          'name',
          'price',
          'totalPacks',
          'remainingPacks',
          'cards',
          'pointPrizes',
          'lastPrizeCardId',
          'lastPrizeClaimed',
          'isActive',
          'status',
          'isFeatured',
          'isVipOnly',
          'currency',
          'createdAt'
        )
        .get(),
      db
        .collection('drawnCardLogs')
        .orderBy('drawnAt', 'desc')
        .limit(8000)
        .get()
        .catch(() => db.collection('drawnCardLogs').limit(8000).get()),
      db
        .collection('wish_draws')
        .orderBy('createdAt', 'desc')
        .limit(8000)
        .get()
        .catch(() => db.collection('wish_draws').limit(8000).get()),
      db
        .collection('transactions')
        .orderBy('transactionDate', 'desc')
        .limit(10000)
        .get()
        .catch(() => db.collection('transactions').limit(10000).get()),
      db
        .collection('users')
        .select('username', 'displayName', 'email', 'userLevel', 'points', 'bonusPoints', 'totalSpent', 'role', 'isAdmin', 'is_admin')
        .get(),
      db.collection('systemConfig').doc('wishPackRtp').get().catch(() => null),
      db.collection('admins').get().catch(() => null),
    ]);

    // 1. 建立卡片原始成本對照表（allCards）
    const cardCostMap = new Map<string, number>();
    allCardsSnap.docs.forEach((doc) => {
      cardCostMap.set(doc.id, resolveCardCost(doc.data() as Record<string, any>));
    });

    // 2. 建立管理員清單與會員資料對照表
    const adminIdsOrEmails = new Set<string>(['pickcher123@gmail.com']);
    adminsSnap?.docs.forEach((d) => {
      adminIdsOrEmails.add(d.id.toLowerCase());
      const data = d.data() || {};
      if (data.uid) adminIdsOrEmails.add(String(data.uid).toLowerCase());
      if (data.email) adminIdsOrEmails.add(String(data.email).toLowerCase().trim());
    });

    interface UserInfo {
      uid: string;
      username: string;
      email: string;
      userLevel: string;
      points: number;
      bonusPoints: number;
      isAdmin: boolean;
    }
    const userMap = new Map<string, UserInfo>();
    usersSnap.docs.forEach((doc) => {
      const u = doc.data() || {};
      const email = String(u.email || '').toLowerCase().trim();
      const role = String(u.role || '').toLowerCase().trim();
      const isAdmin =
        u.isAdmin === true ||
        u.is_admin === true ||
        role === 'admin' ||
        role === 'superadmin' ||
        adminIdsOrEmails.has(doc.id.toLowerCase()) ||
        (Boolean(email) && adminIdsOrEmails.has(email));

      userMap.set(doc.id, {
        uid: doc.id,
        username: String(u.username || u.displayName || (email ? email.split('@')[0] : '未命名會員')),
        email,
        userLevel: String(u.userLevel || '新手收藏家'),
        points: Math.round(Number(u.points || 0)),
        bonusPoints: Math.round(Number(u.bonusPoints || 0)),
        isAdmin,
      });
    });

    const isExcludedUser = (uid: string): boolean => {
      if (!excludeAdmins) return false;
      const u = userMap.get(uid);
      return Boolean(u?.isAdmin);
    };

    // 3. Wish Pack 理論 RTP 與真實毛利率計算（依後台現行設定 + 1.10 對外加價）
    const rtpCfg = normalizeWishPackRtp(rtpSnap?.exists ? (rtpSnap.data() as any) : null);
    const markup = WISH_PACK_CONFIG.FRONTEND_PRICE_MARKUP; // 1.10
    const displayWishStandardRtp = rtpCfg.lambdaA + rtpCfg.lambdaB + rtpCfg.lambdaC + rtpCfg.lambdaD;
    const realWishStandardRtpPct = Math.round((displayWishStandardRtp / markup) * 1000) / 10;
    const realWishStandardMarginPct = Math.round((100 - realWishStandardRtpPct) * 10) / 10;

    const realWishAdvancedRtpPct = Math.round((WISH_PACK_CONFIG.ADVANCED_CUSTOM_RTP / markup) * 1000) / 10;
    const realWishAdvancedMarginPct = Math.round((100 - realWishAdvancedRtpPct) * 10) / 10;

    // 4. 玩家盈虧帳本（依 儲值金額 vs 抽中卡片真實價值 + 抽卡總消耗）
    interface PlayerRiskLedger {
      uid: string;
      username: string;
      email: string;
      userLevel: string;
      isAdmin: boolean;
      currentDiamonds: number;
      currentBonusPoints: number;
      totalDeposited: number;
      depositCount: number;
      totalDrawSpent: number;
      totalDraws: number;
      totalWonCardValue: number; // 抽中卡片原始真實價值總計（含點數卡面額）
      wishWonValue: number;
      godPackWonValue: number;
      wishSpent: number;
      godPackSpent: number;
      bestHitName: string;
      bestHitValue: number;
    }

    const playerLedgers = new Map<string, PlayerRiskLedger>();
    const getOrCreatePlayer = (uid: string): PlayerRiskLedger => {
      let entry = playerLedgers.get(uid);
      if (!entry) {
        const info = userMap.get(uid);
        entry = {
          uid,
          username: info?.username || `會員 ${uid.slice(0, 6)}`,
          email: info?.email || '',
          userLevel: info?.userLevel || '新手收藏家',
          isAdmin: Boolean(info?.isAdmin),
          currentDiamonds: info?.points || 0,
          currentBonusPoints: info?.bonusPoints || 0,
          totalDeposited: 0,
          depositCount: 0,
          totalDrawSpent: 0,
          totalDraws: 0,
          totalWonCardValue: 0,
          wishWonValue: 0,
          godPackWonValue: 0,
          wishSpent: 0,
          godPackSpent: 0,
          bestHitName: '',
          bestHitValue: 0,
        };
        playerLedgers.set(uid, entry);
      }
      return entry;
    };

    // 5. 彙整儲值紀錄（transactions: Deposit）
    let totalDepositedAll = 0;
    let totalDepositCount = 0;
    let totalBuybackDiamonds = 0;

    depositTxSnap.docs.forEach((doc) => {
      const tx = doc.data() || {};
      const ts = toMs(tx.transactionDate || tx.createdAt);
      if (cutoffMs > 0 && ts > 0 && ts < cutoffMs) return;

      const uid = String(tx.userId || '').trim();
      if (!uid || isExcludedUser(uid)) return;

      if (tx.transactionType === 'Deposit') {
        const status = String(tx.status || 'completed').toLowerCase();
        if (status !== 'completed') return;
        const section = String(tx.section || 'deposit');
        if (section !== 'deposit' && section !== 'admin') return;
        const amt = Math.max(0, Math.round(Number(tx.amount || 0)));
        if (amt <= 0) return;

        totalDepositedAll += amt;
        totalDepositCount += 1;
        const p = getOrCreatePlayer(uid);
        p.totalDeposited += amt;
        p.depositCount += 1;
      } else if (tx.transactionType === 'QuickSell' && tx.currency !== 'p-point') {
        const amt = Math.max(0, Math.round(Number(tx.amount || 0)));
        totalBuybackDiamonds += amt;
      }
    });

    // 6. 彙整 Wish Pack 許願卡包紀錄（依初級 / 中級 / 高級分區）
    const wishAreaStats: Record<
      'beginner' | 'intermediate' | 'advanced',
      {
        id: string;
        name: string;
        drawsCount: number;
        sessionsCount: number;
        revenue: number;
        issuedCost: number;
        theoreticalRtpPct: number;
        theoreticalMarginPct: number;
      }
    > = {
      beginner: {
        id: 'wish-beginner',
        name: '許願卡包・初級小資場',
        drawsCount: 0,
        sessionsCount: 0,
        revenue: 0,
        issuedCost: 0,
        theoreticalRtpPct: realWishStandardRtpPct,
        theoreticalMarginPct: realWishStandardMarginPct,
      },
      intermediate: {
        id: 'wish-intermediate',
        name: '許願卡包・中級經典場',
        drawsCount: 0,
        sessionsCount: 0,
        revenue: 0,
        issuedCost: 0,
        theoreticalRtpPct: realWishStandardRtpPct,
        theoreticalMarginPct: realWishStandardMarginPct,
      },
      advanced: {
        id: 'wish-advanced',
        name: '許願卡包・高級決戰場 (100%必中)',
        drawsCount: 0,
        sessionsCount: 0,
        revenue: 0,
        issuedCost: 0,
        theoreticalRtpPct: realWishAdvancedRtpPct,
        theoreticalMarginPct: realWishAdvancedMarginPct,
      },
    };

    wishDrawsSnap.docs.forEach((doc) => {
      const d = doc.data() || {};
      const ts = toMs(d.createdAt);
      if (cutoffMs > 0 && ts > 0 && ts < cutoffMs) return;

      const uid = String(d.uid || '').trim();
      if (!uid || isExcludedUser(uid)) return;

      const diff: 'beginner' | 'intermediate' | 'advanced' =
        d.difficulty === 'beginner' || d.difficulty === 'advanced' ? d.difficulty : 'intermediate';
      const cost = Math.max(0, Math.round(Number(d.totalCost || 0)));
      const drawCount = Math.max(1, Math.round(Number(d.drawCount || 1)));

      const results: any[] = Array.isArray(d.results) ? d.results : [];
      let drawIssuedCost = 0;
      const p = getOrCreatePlayer(uid);

      results.forEach((r) => {
        if (!r) return;
        let itemRealVal = 0;
        if (r.isPoints) {
          itemRealVal = Math.max(0, Math.round(Number(r.points || 0)));
        } else {
          const fromAllCards =
            (r.sourceCardId && cardCostMap.get(String(r.sourceCardId))) ||
            (r.cardId && cardCostMap.get(String(r.cardId))) ||
            0;
          if (fromAllCards > 0) {
            itemRealVal = fromAllCards;
          } else {
            // Wish Pack outcomes.value 為對外展示價（1.10x），反算原始成本價
            const rawVal = Number(r.value || 0);
            itemRealVal = rawVal > 0 ? Math.round(rawVal / markup) : 0;
          }
        }
        drawIssuedCost += itemRealVal;
        if (itemRealVal > p.bestHitValue) {
          p.bestHitValue = itemRealVal;
          p.bestHitName = String(r.title || '許願卡包卡片');
        }
      });

      const bucket = wishAreaStats[diff];
      bucket.sessionsCount += 1;
      bucket.drawsCount += drawCount;
      bucket.revenue += cost;
      bucket.issuedCost += drawIssuedCost;

      p.totalDrawSpent += cost;
      p.wishSpent += cost;
      p.totalDraws += drawCount;
      p.totalWonCardValue += drawIssuedCost;
      p.wishWonValue += drawIssuedCost;
    });

    // 7. 彙整 GodPack 一番賞紀錄（全區 + 每一個卡池獨立監控）
    interface PoolAcc {
      poolId: string;
      drawsCount: number;
      ticketDrawsCount: number;
      revenue: number;
      issuedCost: number;
    }
    const poolAccMap = new Map<string, PoolAcc>();
    const poolPointPriceMap = new Map<string, Map<string, number>>();

    poolsSnap.docs.forEach((doc) => {
      const p = doc.data() || {};
      const ptMap = new Map<string, number>();
      if (Array.isArray(p.pointPrizes)) {
        p.pointPrizes.forEach((pp: any) => {
          if (pp?.id) ptMap.set(String(pp.id), Math.max(0, Math.round(Number(pp.points || 0))));
          if (pp?.name) ptMap.set(String(pp.name), Math.max(0, Math.round(Number(pp.points || 0))));
        });
      }
      poolPointPriceMap.set(doc.id, ptMap);
    });

    let godPackTotalDraws = 0;
    let godPackTicketDraws = 0;
    let godPackTotalRevenue = 0;
    let godPackTotalIssuedCost = 0;

    drawnLogsSnap.docs.forEach((doc) => {
      const log = doc.data() || {};
      const ts = toMs(log.drawnAt);
      if (cutoffMs > 0 && ts > 0 && ts < cutoffMs) return;

      const uid = String(log.userId || '').trim();
      if (!uid || isExcludedUser(uid)) return;

      const poolId = String(log.poolId || 'unknown');
      const isTicket = Boolean(log.isTicket || log.isEventTicket);
      const cost = isTicket ? 0 : Math.max(0, Math.round(Number(log.cost || 0)));
      const drawCount = Math.max(1, Math.round(Number(log.count || 1)));

      const ptMap = poolPointPriceMap.get(poolId);
      const prizes: any[] = Array.isArray(log.prizes) ? log.prizes : [];
      let drawIssuedCost = 0;
      const player = getOrCreatePlayer(uid);

      prizes.forEach((pr) => {
        if (!pr) return;
        let val = 0;
        const pid = String(pr.id || '');
        const pName = String(pr.name || '');

        if (pr.type === 'points' || pName.includes('隨機球員') || pName.includes('點數')) {
          const matchedPt =
            Number(pr.points || 0) ||
            (ptMap && (ptMap.get(pid) || ptMap.get(pName))) ||
            0;
          if (matchedPt > 0) {
            val = Math.round(matchedPt);
          } else {
            const numMatch = pName.match(/(\d+)\s*(?:鑽|點|P)/);
            val = numMatch ? Math.min(5000, parseInt(numMatch[1], 10)) : 40;
          }
        } else {
          val = (pid && cardCostMap.get(pid)) || Math.max(0, Math.round(Number(pr.sellPrice || pr.value || 0)));
        }

        drawIssuedCost += val;
        if (val > player.bestHitValue) {
          player.bestHitValue = val;
          player.bestHitName = pName || '一番賞卡片';
        }
      });

      let acc = poolAccMap.get(poolId);
      if (!acc) {
        acc = { poolId, drawsCount: 0, ticketDrawsCount: 0, revenue: 0, issuedCost: 0 };
        poolAccMap.set(poolId, acc);
      }
      acc.drawsCount += drawCount;
      if (isTicket) acc.ticketDrawsCount += drawCount;
      acc.revenue += cost;
      acc.issuedCost += drawIssuedCost;

      godPackTotalDraws += drawCount;
      if (isTicket) godPackTicketDraws += drawCount;
      godPackTotalRevenue += cost;
      godPackTotalIssuedCost += drawIssuedCost;

      player.totalDrawSpent += cost;
      player.godPackSpent += cost;
      player.totalDraws += drawCount;
      player.totalWonCardValue += drawIssuedCost;
      player.godPackWonValue += drawIssuedCost;
    });

    // 8. 組裝每個 GodPack 卡池的「理論設計 RTP/毛利 vs 實際至今 RTP/毛利/收益」監控列表
    let godPackDesignRevenueSum = 0;
    let godPackDesignCostSum = 0;

    const poolMonitors = poolsSnap.docs
      .map((doc) => {
        const p = doc.data() || {};
        const acc = poolAccMap.get(doc.id) || {
          poolId: doc.id,
          drawsCount: 0,
          ticketDrawsCount: 0,
          revenue: 0,
          issuedCost: 0,
        };
        const unitPrice = Math.max(0, Math.round(Number(p.price || 0)));
        const totalPacks = Math.max(1, Math.round(Number(p.totalPacks || 0)));
        const remainingPacks =
          typeof p.remainingPacks === 'number' && Number.isFinite(p.remainingPacks)
            ? Math.max(0, Math.round(p.remainingPacks))
            : Math.max(0, totalPacks - acc.drawsCount);

        // 計算目前池內「剩餘未開出」的總成本價值
        let remainingPrizeCost = 0;
        if (Array.isArray(p.cards)) {
          p.cards.forEach((c: any) => {
            const qty = Math.max(0, Number(c?.quantity || 0));
            if (qty <= 0) return;
            const cVal = cardCostMap.get(String(c.cardId || '')) || Math.round(Number(c.sellPrice || 0));
            remainingPrizeCost += qty * cVal;
          });
        }
        if (Array.isArray(p.pointPrizes)) {
          p.pointPrizes.forEach((pp: any) => {
            const qty = Math.max(0, Number(pp?.quantity || 0));
            const pts = Math.max(0, Number(pp?.points || 0));
            remainingPrizeCost += qty * pts;
          });
        }
        if (p.lastPrizeCardId && !p.lastPrizeClaimed) {
          remainingPrizeCost += cardCostMap.get(String(p.lastPrizeCardId)) || 0;
        }

        const theoreticalTotalRevenue = totalPacks * unitPrice;
        // 整池總獎品成本 = 已開出成本（全期間）+ 池內剩餘成本（在 range === 'all' 時最精確）
        const theoreticalTotalCost =
          range === 'all' ? acc.issuedCost + remainingPrizeCost : remainingPrizeCost + acc.issuedCost;

        if (p.isActive !== false && theoreticalTotalRevenue > 0) {
          godPackDesignRevenueSum += theoreticalTotalRevenue;
          godPackDesignCostSum += theoreticalTotalCost;
        }

        const theoreticalRtpPct =
          theoreticalTotalRevenue > 0
            ? Math.round((theoreticalTotalCost / theoreticalTotalRevenue) * 1000) / 10
            : 0;
        const theoreticalMarginPct =
          theoreticalTotalRevenue > 0 ? Math.round((100 - theoreticalRtpPct) * 10) / 10 : 0;

        const actualProfit = acc.revenue - acc.issuedCost;
        const actualRtpPct =
          acc.revenue > 0 ? Math.round((acc.issuedCost / acc.revenue) * 1000) / 10 : 0;
        const actualMarginPct =
          acc.revenue > 0 ? Math.round((actualProfit / acc.revenue) * 1000) / 10 : 0;

        const riskLevel = resolveRiskLevel(actualRtpPct, acc.revenue);

        return {
          id: doc.id,
          name: String(p.name || '未命名卡池'),
          type: 'god-pack' as const,
          unitPrice,
          totalPacks,
          remainingPacks,
          drawnPacks: Math.max(0, totalPacks - remainingPacks),
          drawsInRange: acc.drawsCount,
          ticketDrawsInRange: acc.ticketDrawsCount,
          isActive: p.isActive !== false && String(p.status || '').toLowerCase() !== 'draft',
          isFeatured: Boolean(p.isFeatured),
          isVipOnly: Boolean(p.isVipOnly),
          currency: String(p.currency || 'diamond'),
          theoreticalTotalRevenue,
          theoreticalTotalCost,
          remainingPrizeCost,
          theoreticalRtpPct,
          theoreticalMarginPct,
          actualRevenue: acc.revenue,
          actualIssuedCost: acc.issuedCost,
          actualProfit,
          actualRtpPct,
          actualMarginPct,
          riskLevel,
        };
      })
      .sort((a, b) => {
        // 高風險優先，其次進行中、再依實際營收高至低
        const riskRank = { danger: 3, warn: 2, safe: 1 };
        if (riskRank[b.riskLevel] !== riskRank[a.riskLevel]) return riskRank[b.riskLevel] - riskRank[a.riskLevel];
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return b.actualRevenue - a.actualRevenue;
      });

    // 9. 組裝各遊戲大區監控摘要
    const godPackDesignRtpPct =
      godPackDesignRevenueSum > 0
        ? Math.round((godPackDesignCostSum / godPackDesignRevenueSum) * 1000) / 10
        : 0;
    const godPackDesignMarginPct =
      godPackDesignRevenueSum > 0 ? Math.round((100 - godPackDesignRtpPct) * 10) / 10 : 0;

    const buildAreaRow = (
      id: string,
      name: string,
      drawsCount: number,
      revenue: number,
      issuedCost: number,
      theoreticalRtpPct: number,
      theoreticalMarginPct: number
    ) => {
      const profit = revenue - issuedCost;
      const actualRtpPct = revenue > 0 ? Math.round((issuedCost / revenue) * 1000) / 10 : 0;
      const actualMarginPct = revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0;
      return {
        id,
        name,
        drawsCount,
        revenue,
        issuedCost,
        profit,
        actualRtpPct,
        actualMarginPct,
        theoreticalRtpPct,
        theoreticalMarginPct,
        riskLevel: resolveRiskLevel(actualRtpPct, revenue),
      };
    };

    const gameAreas = [
      buildAreaRow(
        wishAreaStats.beginner.id,
        wishAreaStats.beginner.name,
        wishAreaStats.beginner.drawsCount,
        wishAreaStats.beginner.revenue,
        wishAreaStats.beginner.issuedCost,
        wishAreaStats.beginner.theoreticalRtpPct,
        wishAreaStats.beginner.theoreticalMarginPct
      ),
      buildAreaRow(
        wishAreaStats.intermediate.id,
        wishAreaStats.intermediate.name,
        wishAreaStats.intermediate.drawsCount,
        wishAreaStats.intermediate.revenue,
        wishAreaStats.intermediate.issuedCost,
        wishAreaStats.intermediate.theoreticalRtpPct,
        wishAreaStats.intermediate.theoreticalMarginPct
      ),
      buildAreaRow(
        wishAreaStats.advanced.id,
        wishAreaStats.advanced.name,
        wishAreaStats.advanced.drawsCount,
        wishAreaStats.advanced.revenue,
        wishAreaStats.advanced.issuedCost,
        wishAreaStats.advanced.theoreticalRtpPct,
        wishAreaStats.advanced.theoreticalMarginPct
      ),
      buildAreaRow(
        'god-pack-all',
        'GodPack 一番賞（全池合計）',
        godPackTotalDraws,
        godPackTotalRevenue,
        godPackTotalIssuedCost,
        godPackDesignRtpPct,
        godPackDesignMarginPct
      ),
    ];

    // 10. 全站總覽 KPI
    const totalGameRevenue = gameAreas.reduce((s, a) => s + a.revenue, 0);
    const totalGameIssuedCost = gameAreas.reduce((s, a) => s + a.issuedCost, 0);
    const totalGameProfit = totalGameRevenue - totalGameIssuedCost;
    const totalDrawsAll = gameAreas.reduce((s, a) => s + a.drawsCount, 0);
    const overallActualRtpPct =
      totalGameRevenue > 0 ? Math.round((totalGameIssuedCost / totalGameRevenue) * 1000) / 10 : 0;
    const overallActualMarginPct =
      totalGameRevenue > 0 ? Math.round((totalGameProfit / totalGameRevenue) * 1000) / 10 : 0;
    const depositVsWonProfit = totalDepositedAll - totalGameIssuedCost;

    // 11. 玩家盈虧排行（預設依「抽中卡片總價值 - 累計儲值」，並同時附帶「抽中價值 - 抽卡總消耗」）
    const rankedPlayers = Array.from(playerLedgers.values())
      .filter((p) => p.totalDeposited > 0 || p.totalDrawSpent > 0 || p.totalWonCardValue > 0)
      .map((p) => {
        const netVsDeposit = p.totalWonCardValue - p.totalDeposited;
        const netVsSpent = p.totalWonCardValue - p.totalDrawSpent;
        const rtpVsDepositPct =
          p.totalDeposited > 0 ? Math.round((p.totalWonCardValue / p.totalDeposited) * 1000) / 10 : null;
        const rtpVsSpentPct =
          p.totalDrawSpent > 0 ? Math.round((p.totalWonCardValue / p.totalDrawSpent) * 1000) / 10 : null;
        return {
          ...p,
          netVsDeposit,
          netVsSpent,
          rtpVsDepositPct,
          rtpVsSpentPct,
        };
      });

    // 依儲值 vs 抽中價值排行（前三名賺最多 / 前三名虧最多，回傳前 10 供展開檢視）
    const topWinnersByDeposit = [...rankedPlayers]
      .sort((a, b) => b.netVsDeposit - a.netVsDeposit)
      .slice(0, 10);
    const topLosersByDeposit = [...rankedPlayers]
      .sort((a, b) => a.netVsDeposit - b.netVsDeposit)
      .slice(0, 10);

    // 依抽卡消耗 vs 抽中價值排行（輔助視角）
    const topWinnersBySpent = [...rankedPlayers]
      .sort((a, b) => b.netVsSpent - a.netVsSpent)
      .slice(0, 10);
    const topLosersBySpent = [...rankedPlayers]
      .sort((a, b) => a.netVsSpent - b.netVsSpent)
      .slice(0, 10);

    const dangerPoolCount =
      poolMonitors.filter((p) => p.riskLevel === 'danger').length +
      gameAreas.slice(0, 3).filter((a) => a.riskLevel === 'danger').length;
    const warnPoolCount =
      poolMonitors.filter((p) => p.riskLevel === 'warn').length +
      gameAreas.slice(0, 3).filter((a) => a.riskLevel === 'warn').length;

    return NextResponse.json({
      success: true,
      range,
      excludeAdmins,
      generatedAt: new Date().toISOString(),
      summary: {
        totalGameRevenue,
        totalGameIssuedCost,
        totalGameProfit,
        totalDrawsAll,
        overallActualRtpPct,
        overallActualMarginPct,
        totalDepositedAll,
        totalDepositCount,
        totalBuybackDiamonds,
        depositVsWonProfit,
        godPackTicketDraws,
        activePoolCount: poolMonitors.filter((p) => p.isActive).length,
        dangerPoolCount,
        warnPoolCount,
        trackedPlayersCount: rankedPlayers.length,
      },
      wishRtpConfig: {
        lambdaA: rtpCfg.lambdaA,
        lambdaB: rtpCfg.lambdaB,
        lambdaC: rtpCfg.lambdaC,
        lambdaD: rtpCfg.lambdaD,
        frontendMarkup: markup,
        realWishStandardRtpPct,
        realWishStandardMarginPct,
        realWishAdvancedRtpPct,
        realWishAdvancedMarginPct,
      },
      gameAreas,
      poolMonitors,
      topWinnersByDeposit,
      topLosersByDeposit,
      topWinnersBySpent,
      topLosersBySpent,
    });
  } catch (err: any) {
    console.error('[GET /api/admin/risk-control] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '讀取風險控管報表失敗' },
      { status: 500 }
    );
  }
}
