import { NextResponse } from 'next/server';
import { calculateMemberCashbackPPoints } from '@/lib/member-cashback';
import { meetsVipLevel } from '@/lib/daily-wheel';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { drawFromPool, drawKujiTickets } from '@/lib/draw-utils';
import { prepareFairRound, commitFairRound } from '@/lib/fair-server';
import { cleanFirestoreData } from '@/lib/utils';
import { getBonusMultiplier } from '@/lib/bonus-event';
import { format } from 'date-fns';
import type { Card, CardPool } from '@/types/draw';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

const LOCK_DURATION = 120;

function isAdminCredentialError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    return (
        msg.includes('could not load the default credentials') ||
        msg.includes('unable to detect a project id') ||
        msg.includes('metadata') ||
        msg.includes('econnrefused') ||
        msg.includes('enotfound') ||
        msg.includes('service account') ||
        msg.includes('getaddrinfo')
    );
}

export async function POST(req: Request) {
    try {
        const authHeader = req.headers.get('authorization') || '';
        const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

        if (!idToken) {
            return NextResponse.json({ success: false, error: '請先登入帳戶後再進行抽卡。' }, { status: 401 });
        }

        const adminAuth = getAdminAuth();
        const adminDb = getAdminDb();

        if (!adminAuth || !adminDb) {
            return NextResponse.json(
                {
                    success: false,
                    code: 'ADMIN_UNAVAILABLE',
                    allowDevFallback: process.env.NODE_ENV !== 'production',
                    error: '後端資料庫尚未就緒，請稍後再試。',
                },
                { status: 503 }
            );
        }

        // 1. 密碼學驗證 Firebase ID Token（嚴格防偽造 UID）
        let decodedToken: any;
        try {
            decodedToken = await adminAuth.verifyIdToken(idToken);
        } catch (authErr: any) {
            if (isAdminCredentialError(authErr)) {
                return NextResponse.json(
                    {
                        success: false,
                        code: 'ADMIN_UNAVAILABLE',
                        allowDevFallback: process.env.NODE_ENV !== 'production',
                        error: '後端驗證服務尚未配置憑證。',
                    },
                    { status: 503 }
                );
            }
            return NextResponse.json({ success: false, error: '登入憑證已過期或無效，請重新登入後再試。' }, { status: 401 });
        }

        const uid: string = decodedToken.uid;
        const body = await req.json();
        const poolId = typeof body.poolId === 'string' ? body.poolId.trim() : '';
        const rawCount = Number(body.count ?? 1);
        if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 100) {
            return NextResponse.json({ success: false, error: '無效的抽取次數（須為 1～100 之整數）。' }, { status: 400 });
        }
        const count = rawCount;
        const useTicketMode = Boolean(body.useTicketMode);
        const useEventTicketMode = Boolean(body.useEventTicketMode);
        const numbersToDraw: number[] | undefined = Array.isArray(body.numbersToDraw)
            ? Array.from(
                new Set<number>(
                    body.numbersToDraw
                        .map((n: any) => Number(n))
                        .filter((n: number) => Number.isInteger(n) && n > 0)
                )
              ).slice(0, 100)
            : undefined;
        if (Array.isArray(body.numbersToDraw) && body.numbersToDraw.length > 0 && (!numbersToDraw || numbersToDraw.length === 0)) {
            return NextResponse.json({ success: false, error: '指定的號碼格式無效，請重新選號。' }, { status: 400 });
        }

        if (!poolId) {
            return NextResponse.json({ success: false, error: '缺少卡池 ID。' }, { status: 400 });
        }

        // 使用台灣時區 (UTC+8) 計算今日日期，確保每日限抽於台灣時間 00:00 準時重置
        const twNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
        const todayStr = `${twNow.getUTCFullYear()}-${String(twNow.getUTCMonth() + 1).padStart(2, '0')}-${String(twNow.getUTCDate()).padStart(2, '0')}`;

        // 2. 在伺服器端執行完整原子交易（扣款、抽獎計算、鎖定卡池、寫入收藏與日誌）
        const txResult = await adminDb.runTransaction(async (transaction: any) => {
            const userDocRef = adminDb.collection('users').doc(uid);
            const poolDocRef = adminDb.collection('cardPools').doc(poolId);
            const kujiSecretRef = poolDocRef.collection('private').doc('kujiSecret');
            const poolStatsRef = adminDb.collection('users').doc(uid).collection('poolStats').doc(poolId);
            const sysConfigRef = adminDb.collection('systemConfig').doc('main');

            const [userSnap, poolSnap, kujiSecretSnap, poolStatsSnap, sysSnap] = await Promise.all([
                transaction.get(userDocRef),
                transaction.get(poolDocRef),
                transaction.get(kujiSecretRef),
                transaction.get(poolStatsRef),
                transaction.get(sysConfigRef),
            ]);

            // 事前承諾（commit）種子：必須在任何寫入前讀取
            const fairRound = await prepareFairRound(transaction, adminDb, uid, {
                clientSeed: body.clientSeed,
                expectedServerHash: body.expectedServerHash,
            });

            if (!poolSnap.exists) {
                throw new Error('此卡池已下架或不存在。');
            }

            const poolData = { id: poolSnap.id, ...poolSnap.data() } as CardPool;
            // 若一番賞挑號池已有私有秘密籤表（僅限後端 Admin SDK 存取），以私有籤表為準避免前端透視未開出號碼
            const secretKujiTickets = kujiSecretSnap.exists ? (kujiSecretSnap.data() as any)?.tickets : null;
            if (Array.isArray(secretKujiTickets) && secretKujiTickets.length > 0) {
                poolData.kujiTickets = secretKujiTickets;
            }

            // 驗證全站抽卡維護開關
            const sysData = sysSnap.exists ? (sysSnap.data() as any) : null;
            if (sysData?.featureFlags?.isDrawEnabled === false) {
                throw new Error('抽卡系統維護升級中，請稍後再試。');
            }

            // 驗證卡池上架狀態、完售／提前結束狀態、預定開賣時間與結束時間（防止繞過前端提前或超時抽卡）
            const poolStatusStr = String((poolData as any).status || '').toLowerCase();
            if (poolData.isActive === false || poolStatusStr === 'draft') {
                throw new Error('此卡池尚未上架或已暫時下架。');
            }
            if (poolStatusStr === 'ended' || poolStatusStr === 'sold_out' || poolStatusStr === 'archived') {
                throw new Error('此卡池已完售結束，歡迎前往查看其他進行中卡池！');
            }
            const toEpochMs = (val: any): number | null => {
                if (!val) return null;
                if (typeof val.toMillis === 'function') return val.toMillis();
                if (typeof val.seconds === 'number') return val.seconds * 1000;
                const d = new Date(val);
                return Number.isNaN(d.getTime()) ? null : d.getTime();
            };
            const nowMs = Date.now();
            const startsAtMs = toEpochMs((poolData as any).startsAt);
            if (startsAtMs && nowMs < startsAtMs) {
                throw new Error('此卡池尚未到達預定開賣時間，請待倒數結束後再試。');
            }
            const expiresAtMs = toEpochMs((poolData as any).expiresAt);
            if (expiresAtMs && nowMs > expiresAtMs) {
                throw new Error('此卡池已超過開放時間。');
            }

            // 驗證 VIP 專屬卡池（嚴格限定單一等級，不可跳級也不可降級）與一般最低等級門檻
            // 僅信任受 firestore.rules 嚴格保護的 userLevel 欄位
            const rawUserDoc = userSnap.exists ? (userSnap.data() as any) : null;
            const currentUserLevel = String(rawUserDoc?.userLevel || '新手收藏家').trim();
            if (poolData.isVipOnly) {
                const targetVipLevel = String(poolData.minLevel || '進階收藏家').trim();
                if (currentUserLevel !== targetVipLevel) {
                    throw new Error(`此為「${targetVipLevel}」專屬 VIP 卡池，僅限該等級會員抽卡（不可跳級或降級），您目前為「${currentUserLevel}」。`);
                }
            } else if (poolData.minLevel && poolData.minLevel !== '新手收藏家') {
                if (!meetsVipLevel(currentUserLevel, poolData.minLevel)) {
                    throw new Error(`此卡池需達到「${poolData.minLevel}」以上等級方可開啟！`);
                }
            }

            const txCardsMap = new Map<string, Card>();
            const existingAllCardIds = new Set<string>();
            const referencedCardIds = new Set<string>();

            if (Array.isArray(poolData.cards)) {
                poolData.cards.forEach((c: any) => {
                    if (c?.cardId && (c.quantity === undefined || Number(c.quantity) > 0)) referencedCardIds.add(String(c.cardId));
                });
            }
            if (Array.isArray(poolData.kujiTickets)) {
                poolData.kujiTickets.forEach((t: any) => {
                    if (t?.cardId && !t.isDrawn) referencedCardIds.add(String(t.cardId));
                });
            }
            if (poolData.lastPrizeCardId && !(poolData as any).lastPrizeClaimed) {
                referencedCardIds.add(String(poolData.lastPrizeCardId));
            }

            if (referencedCardIds.size > 0) {
                const cardRefs = Array.from(referencedCardIds).map((cid) => adminDb.collection('allCards').doc(cid));
                const fetchedCardSnaps = await transaction.getAll(...cardRefs, {
                    fieldMask: ['name', 'sellPrice', 'price', 'value', 'marketValue', 'rarity', 'category', 'serialNumber', 'inventoryCode', 'isSold', 'status', 'isRecycled', 'buybackPoints', 'hasBackImage'],
                });
                fetchedCardSnaps.forEach((cSnap: any) => {
                    if (cSnap.exists) {
                        const raw = cSnap.data() || {};
                        existingAllCardIds.add(cSnap.id);
                        txCardsMap.set(cSnap.id, {
                            id: cSnap.id,
                            ...raw,
                            imageUrl: `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(cSnap.id)}&side=front`,
                            backImageUrl: raw.hasBackImage === false ? '' : `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(cSnap.id)}&side=back`,
                        } as Card);
                    }
                });
            }

            const userExisted = userSnap.exists && Boolean(userSnap.data());
            let userData = userSnap.data();
            if (!userExisted || !userData) {
                userData = {
                    id: uid,
                    points: 0,
                    bonusPoints: 0,
                    freeDrawTickets: 0,
                    eventPoolTickets: {},
                    role: 'user',
                    userLevel: '新手收藏家',
                    createdAt: FieldValue.serverTimestamp(),
                };
            }

            // 驗證 120 秒開獎保護鎖定
            if (poolData.hasProtection !== false && poolData.lockedAt && poolData.lockedBy && poolData.lockedBy !== uid) {
                const lockSecs = typeof (poolData.lockedAt as any).seconds === 'number'
                    ? (poolData.lockedAt as any).seconds
                    : (typeof (poolData.lockedAt as any).toMillis === 'function'
                        ? Math.floor((poolData.lockedAt as any).toMillis() / 1000)
                        : Math.floor(new Date(poolData.lockedAt as any).getTime() / 1000));
                const rawDiff = Math.floor(Date.now() / 1000 - lockSecs);
                if (rawDiff < LOCK_DURATION) {
                    const remaining = Math.min(LOCK_DURATION, Math.max(1, LOCK_DURATION - Math.max(0, rawDiff)));
                    throw new Error(`開獎保護中：其他玩家正在開獎，請稍等 ${remaining} 秒。`);
                }
            }

            // 驗證活動專屬限制（VIP / minLevel 已於前方統一以 userLevel 嚴格驗證）
            if (poolData.isEventPool && poolData.exclusiveTicketOnly && !useEventTicketMode) {
                throw new Error(`此卡池為專屬活動卡池，僅限使用管理員派發之【${poolData.eventTicketName || '專屬活動抽卡券'}】！`);
            }

            const isKujiPool = !!(poolData.enablePickNumber || (poolData.kujiTickets && poolData.kujiTickets.length > 0));
            const effectiveUseTicket = !useEventTicketMode && useTicketMode;
            const rawEffectiveNumbers = isKujiPool && numbersToDraw && numbersToDraw.length > 0 ? numbersToDraw : undefined;
            if (effectiveUseTicket && rawEffectiveNumbers && rawEffectiveNumbers.length > 1) {
                throw new Error('免費抽卡券每次僅限抽取 1 個號碼！');
            }
            const effectiveNumbersToDraw = effectiveUseTicket && rawEffectiveNumbers
                ? rawEffectiveNumbers.slice(0, 1)
                : rawEffectiveNumbers;
            const actualDrawCount = effectiveUseTicket ? 1 : (effectiveNumbersToDraw ? effectiveNumbersToDraw.length : count);

            // 檢查卡池剩餘庫存包數
            if (poolData.remainingPacks !== undefined && poolData.remainingPacks !== null) {
                if (poolData.remainingPacks <= 0) {
                    throw new Error('此卡池已全數售罄！');
                }
                if (poolData.remainingPacks < actualDrawCount) {
                    throw new Error(`卡池目前僅剩餘 ${poolData.remainingPacks} 包，無法抽取 ${actualDrawCount} 包！`);
                }
            }

            // 檢查每日限抽次數
            const poolStatsData = poolStatsSnap.exists ? poolStatsSnap.data() : { count: 0, totalCount: 0, lastDrawDate: '' };
            const todayCount = poolStatsData.lastDrawDate === todayStr ? (poolStatsData.count || 0) : 0;
            if (poolData.dailyLimit && poolData.dailyLimit > 0 && todayCount + actualDrawCount > poolData.dailyLimit) {
                throw new Error(`此卡池每日限抽 ${poolData.dailyLimit} 次，您今日已抽取 ${todayCount} 次。`);
            }

            // 檢查活動專屬每人最大抽取限制
            if (poolData.isEventPool && poolData.eventMaxDrawsPerUser && poolData.eventMaxDrawsPerUser > 0) {
                const userTotalDraws = (poolStatsData.totalCount || poolStatsData.count || 0);
                if (userTotalDraws + actualDrawCount > poolData.eventMaxDrawsPerUser) {
                    throw new Error(`此活動卡池每位玩家最多僅限抽取 ${poolData.eventMaxDrawsPerUser} 次，您目前已累積抽取 ${userTotalDraws} 次。`);
                }
            }

            // 計算與驗證費用／抽卡券
            const basePrice = Number(poolData.price ?? 0);
            const bundle3 = Number(poolData.price3Draws || 0);
            const bundle10 = Number(poolData.price10Draws || 0);
            if (!Number.isFinite(basePrice) || basePrice < 0 || !Number.isFinite(bundle3) || bundle3 < 0 || !Number.isFinite(bundle10) || bundle10 < 0) {
                throw new Error('卡池價格設定異常，請聯繫客服。');
            }
            const cost = (useEventTicketMode || effectiveUseTicket)
                ? 0
                : (actualDrawCount === 1
                    ? basePrice
                    : actualDrawCount === 3
                        ? (bundle3 || basePrice * 3)
                        : actualDrawCount === 10
                            ? (bundle10 || basePrice * 10)
                            : basePrice * actualDrawCount);
            if (!Number.isFinite(cost) || cost < 0) {
                throw new Error('卡池價格設定異常，請聯繫客服。');
            }

            const requestedPaymentCurrency = body.paymentCurrency === 'p-point' ? 'p-point' : 'diamond';
            const effectiveCurrency: 'diamond' | 'p-point' =
                poolData.currency === 'both'
                    ? requestedPaymentCurrency
                    : poolData.currency === 'p-point'
                    ? 'p-point'
                    : 'diamond';
            const currencyField = effectiveCurrency === 'p-point' ? 'bonusPoints' : 'points';
            const balance = Number(userData[currencyField] || 0);
            const tickets = Number(userData.freeDrawTickets || 0);
            const eventTicketsMap = userData.eventPoolTickets || {};
            const currentEventTickets = typeof eventTicketsMap[poolId] === 'number' ? eventTicketsMap[poolId] : 0;

            if (useEventTicketMode) {
                if (currentEventTickets < actualDrawCount) {
                    throw new Error(`【${poolData.eventTicketName || '活動專屬抽卡券'}】不足！您持有 ${currentEventTickets} 張，本次需消耗 ${actualDrawCount} 張。`);
                }
            } else if (effectiveUseTicket) {
                if (poolData.allowFreeDraw === false) {
                    throw new Error('此卡池目前未開放免費抽卡券兌換。');
                }
                if (tickets < 1) {
                    throw new Error('您的活動免費抽卡券不足，請先至領券中心領取！');
                }
            } else {
                if (balance < cost) {
                    throw new Error('點數不足，無法抽卡。');
                }
            }

            // 進行伺服器端抽卡計算（核心防作弊）
            let drawn: any[] = [];
            let updatedCards: any[] = [];
            let updatedPointPrizes: any[] = [];
            let updatedTickets: any[] | undefined = undefined;

            if (isKujiPool) {
                if (poolData.kujiTickets && poolData.kujiTickets.length > 0 && effectiveNumbersToDraw && effectiveNumbersToDraw.length > 0) {
                    for (const num of effectiveNumbersToDraw) {
                        const found = poolData.kujiTickets.find((t: any) => t.number === num);
                        if (!found) throw new Error(`號碼 #${num} 不存在於此卡池中。`);
                        if (found.isDrawn) throw new Error(`號碼 #${num} 剛剛已被其他玩家抽走，請重新挑選其他號碼！`);
                    }
                }
                const kujiRes = drawKujiTickets(poolData, effectiveNumbersToDraw, actualDrawCount, txCardsMap, fairRound.rng);
                drawn = kujiRes.drawn;
                updatedCards = kujiRes.updatedCards;
                updatedPointPrizes = kujiRes.updatedPointPrizes;
                updatedTickets = kujiRes.updatedTickets;
                if (effectiveNumbersToDraw && drawn.length !== effectiveNumbersToDraw.length) {
                    throw new Error('部分指定號碼已無法抽取，請重新選號後再試！');
                }
            } else {
                const normalRes = drawFromPool(poolData, actualDrawCount, txCardsMap, false, fairRound.rng);
                drawn = normalRes.drawn;
                updatedCards = normalRes.updatedCards;
                updatedPointPrizes = normalRes.updatedPointPrizes;
            }

            if (drawn.length === 0) {
                throw new Error('卡池目前已無獎項可供抽取。');
            }
            if (drawn.length < actualDrawCount) {
                throw new Error(`卡池目前可抽取獎項不足（僅剩 ${drawn.length} 份），請減少抽數後再試。`);
            }

            const packsConsumed = drawn.length;
            let claimLastPrize = false;

            // 從實際剩餘卡片與點數賞重算真實剩餘包數，避免 isSold 清理或異常 remainingPacks 導致幽靈包數或漏發最後賞
            const computedRemainingFromItems = updatedTickets
                ? updatedTickets.filter((t: any) => !t?.isDrawn && !t?.isSold).length
                : (updatedCards || []).reduce((sum: number, c: any) => sum + Math.max(0, Number(c?.quantity || 0)), 0) +
                  (updatedPointPrizes || []).reduce((sum: number, p: any) => sum + Math.max(0, Number(p?.quantity || 0)), 0);
            const rawPrevRemaining = typeof poolData.remainingPacks === 'number' && Number.isFinite(poolData.remainingPacks)
                ? poolData.remainingPacks
                : computedRemainingFromItems + packsConsumed;
            const nextRemainingPacks = Math.max(0, Math.min(rawPrevRemaining - packsConsumed, computedRemainingFromItems));

            // 檢查並派發最後賞 (Last One Prize)（確認未在其他管道被售出）
            if (
                nextRemainingPacks <= 0 &&
                poolData.lastPrizeCardId &&
                !(poolData as any).lastPrizeClaimed
            ) {
                const lpId = String(poolData.lastPrizeCardId);
                const lpDetails = txCardsMap.get(lpId);
                const lpAlreadySoldElsewhere = Boolean(
                    lpDetails &&
                    (lpDetails.isSold || (lpDetails as any).status === 'sold') &&
                    !(lpDetails as any).isRecycled
                );
                if (!lpAlreadySoldElsewhere) {
                    drawn.push({
                        id: lpId,
                        name: lpDetails?.name || '最後賞限定大獎',
                        imageUrl: lpDetails?.imageUrl || `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(lpId)}&side=front`,
                        backImageUrl: lpDetails?.backImageUrl || '',
                        serialNumber: '',
                        imageHint: lpDetails?.name || '最後賞限定大獎',
                        category: (lpDetails?.category && lpDetails.category !== '抽賞' && lpDetails.category !== 'all') ? lpDetails.category : '一般',
                        rarity: 'legendary',
                        sellPrice: lpDetails?.sellPrice || 0,
                        type: 'last-prize',
                        tierCode: 'LAST',
                    } as any);
                    claimLastPrize = true;
                }
            }

            // 計算卡池限時點數加倍倍率（pointMultiplier）
            const rawMultiplier = Number((poolData as any).pointMultiplier || 1);
            const multiplierExpiresAtMs = toEpochMs((poolData as any).pointMultiplierExpiresAt);
            const effectivePointMultiplier =
                Number.isFinite(rawMultiplier) && rawMultiplier > 1 && (!multiplierExpiresAtMs || nowMs < multiplierExpiresAtMs)
                    ? rawMultiplier
                    : 1;

            // 寫入收藏庫與原子鎖定已抽出實體卡
            const drawSource = useEventTicketMode ? 'event_ticket_draw' : (effectiveUseTicket ? 'promo_ticket_draw' : 'draw');
            const soldCardIdsToLock = new Set<string>();

            for (const prize of drawn) {
                const newUserCardRef = adminDb.collection('users').doc(uid).collection('userCards').doc();
                const serialNumber = `${crypto.randomInt(1000, 10000)}`;
                const isPointOrRandom = prize.type === 'points' || Boolean(prize.isPoints) || Boolean(prize.name?.includes('隨機球員'));
                const rawId = String(prize.id || '');
                const boostedPoints = isPointOrRandom
                    ? Math.round(Number(prize.points || 50) * effectivePointMultiplier)
                    : 0;
                if (isPointOrRandom && effectivePointMultiplier > 1) {
                    prize.points = boostedPoints;
                }

                const cardPayload: any = isPointOrRandom
                    ? {
                        cardId: rawId.startsWith('random-player-') ? rawId : `random-player-${rawId || 'points_50'}`,
                        name: prize.name || '隨機球員 普/特 卡',
                        userId: uid,
                        category: '抽賞',
                        rarity: prize.rarity || 'common',
                        isFoil: false,
                        isPoints: true,
                        points: boostedPoints,
                        source: drawSource,
                        poolId,
                        poolName: poolData.name || '',
                        serialNumber,
                        createdAt: FieldValue.serverTimestamp(),
                    }
                    : {
                        cardId: rawId,
                        name: prize.name || '典藏球員卡',
                        imageUrl: (typeof prize.imageUrl === 'string' && !prize.imageUrl.startsWith('data:'))
                            ? prize.imageUrl
                            : (rawId ? `/api/wish-pack/card-image?col=allCards&id=${encodeURIComponent(rawId)}&side=front` : ''),
                        backImageUrl: (typeof prize.backImageUrl === 'string' && !prize.backImageUrl.startsWith('data:'))
                            ? prize.backImageUrl
                            : '',
                        sellPrice: Number(prize.sellPrice || 0),
                        userId: uid,
                        category: (prize.category && !['抽賞', 'all', 'normal'].includes(prize.category)) ? prize.category : '一般',
                        rarity: prize.rarity || 'common',
                        isFoil: prize.rarity === 'legendary' || prize.type === 'last-prize',
                        isPoints: false,
                        source: drawSource,
                        poolId,
                        poolName: poolData.name || '',
                        serialNumber,
                        ...(prize.tierCode ? { tierCode: prize.tierCode } : (prize.type === 'last-prize' ? { tierCode: 'LAST' } : {})),
                        ...(poolData.isHybridBlindSpMode ? { isHybridBlindSpMode: true } : {}),
                        ...(prize.buybackPoints ? { buybackPoints: prize.buybackPoints } : {}),
                        createdAt: FieldValue.serverTimestamp(),
                    };

                if (prize.ticketNumber !== undefined && prize.ticketNumber !== null) {
                    cardPayload.ticketNumber = prize.ticketNumber;
                }

                transaction.set(newUserCardRef, cleanFirestoreData(cardPayload));
                prize.serialNumber = serialNumber;
                prize.userCardId = newUserCardRef.id;

                if (!isPointOrRandom && rawId && existingAllCardIds.has(rawId)) {
                    soldCardIdsToLock.add(rawId);
                }
            }

            const drawerName = String(userData?.username || userData?.displayName || '會員');
            soldCardIdsToLock.forEach((soldCardId) => {
                const cardRef = adminDb.collection('allCards').doc(soldCardId);
                transaction.update(cardRef, {
                    isSold: true,
                    status: 'sold',
                    soldVia: 'draw',
                    soldFromPoolId: poolId,
                    soldBy: uid,
                    soldByName: drawerName,
                    soldAt: FieldValue.serverTimestamp(),
                });
                transaction.set(cardRef.collection('history').doc(), {
                    type: 'player_won',
                    actorId: uid,
                    actorName: drawerName,
                    source: 'draw',
                    poolId,
                    poolName: poolData.name || poolId,
                    details: `玩家 ${drawerName} 於卡池「${poolData.name || poolId}」抽中此卡片`,
                    createdAt: FieldValue.serverTimestamp(),
                });
            });

            // 計算「開套破冰加碼 P+ 紅利」：在 SP 解鎖門檻前抽卡，依實際消費金額之百分比（或舊版固定點數）回饋 P+ 紅利
            const spUnlockPct =
                typeof (poolData as any).spUnlockProgressPct === 'number' && Number.isFinite((poolData as any).spUnlockProgressPct)
                    ? Math.max(0, Math.min(50, (poolData as any).spUnlockProgressPct))
                    : 20;
            const earlyBirdBonusPct = Math.max(0, Math.min(100, Number((poolData as any).spEarlyBirdBonusPct || 0)));
            const legacyEarlyBirdPerPack = Math.max(0, Math.round(Number((poolData as any).spEarlyBirdBonusPPoints || 0)));
            const totalPacksForEarlyBird = Math.max(1, Number(poolData.totalPacks || poolData.remainingPacks || 100));
            const prevRemainingForEarlyBird = typeof poolData.remainingPacks === 'number' && Number.isFinite(poolData.remainingPacks)
                ? poolData.remainingPacks
                : totalPacksForEarlyBird;
            const drawnBeforeThisPull = Math.max(0, totalPacksForEarlyBird - prevRemainingForEarlyBird);

            let earlyBirdEligiblePacks = 0;
            if (spUnlockPct > 0 && (earlyBirdBonusPct > 0 || legacyEarlyBirdPerPack > 0)) {
                for (let stepIdx = 0; stepIdx < packsConsumed; stepIdx++) {
                    const progressBeforePack = ((drawnBeforeThisPull + stepIdx) / totalPacksForEarlyBird) * 100;
                    if (progressBeforePack < spUnlockPct) {
                        earlyBirdEligiblePacks++;
                    }
                }
            }
            const drawBonusMult = getBonusMultiplier(sysSnap.exists ? (sysSnap.data() as any)?.bonusEvent : undefined, 'drawBonus');
            let totalEarlyBirdPPoints = 0;
            if (earlyBirdEligiblePacks > 0) {
                if (earlyBirdBonusPct > 0) {
                    // 依本次實際消費金額（含 3 抽／10 抽優惠價）按符合破冰抽數比例回饋紅利；免費券／活動券消費為 0 則不重複贈送
                    const effectiveSpend = !useEventTicketMode && !effectiveUseTicket ? Math.max(0, Number(cost || 0)) : 0;
                    const eligibleSpend = packsConsumed > 0 ? effectiveSpend * (earlyBirdEligiblePacks / packsConsumed) : 0;
                    totalEarlyBirdPPoints = Math.floor(eligibleSpend * (earlyBirdBonusPct / 100) * drawBonusMult);
                } else if (legacyEarlyBirdPerPack > 0 && !useEventTicketMode && !effectiveUseTicket) {
                    totalEarlyBirdPPoints = Math.floor(earlyBirdEligiblePacks * legacyEarlyBirdPerPack * drawBonusMult);
                }
            }

            // 扣除使用者資產（已在原子交易內讀取最新餘額，直接寫入精確數值避免任何 FieldValue 序列化風險）
            const updateFields: any = {};
            let memberCashbackPPoints = 0;
            let memberCashbackRate = 0;
            if (useEventTicketMode) {
                updateFields[`eventPoolTickets.${poolId}`] = Math.max(0, currentEventTickets - actualDrawCount);
                if (totalEarlyBirdPPoints > 0) {
                    updateFields.bonusPoints = Math.floor(Number(userData.bonusPoints || 0) + totalEarlyBirdPPoints);
                }
            } else if (effectiveUseTicket) {
                updateFields.freeDrawTickets = Math.max(0, tickets - 1);
                if (totalEarlyBirdPPoints > 0) {
                    updateFields.bonusPoints = Math.floor(Number(userData.bonusPoints || 0) + totalEarlyBirdPPoints);
                }
            } else if (effectiveCurrency === 'p-point') {
                updateFields.bonusPoints = Math.floor(Math.max(0, balance - cost) + totalEarlyBirdPPoints);
            } else {
                updateFields.points = Math.max(0, balance - cost);
                if (cost > 0) {
                    const nextSpent = Number(userData.totalSpent || 0) + cost;
                    updateFields.totalSpent = nextSpent;
                    const defaultLevels = [
                        { level: '新手收藏家', threshold: 0 },
                        { level: '進階收藏家', threshold: 15000 },
                        { level: '資深收藏家', threshold: 50000 },
                        { level: '卡牌大師', threshold: 100000 },
                        { level: '殿堂級玩家', threshold: 500000 },
                        { level: '傳奇收藏家', threshold: 1000000 },
                        { level: 'P+卡神', threshold: 2000000 },
                    ];
                    const sysData = sysSnap.exists ? (sysSnap.data() as any) : null;
                    const sysBenefits = sysData?.levelBenefits;
                    const validNames = defaultLevels.map((l) => l.level);
                    const levels = Array.isArray(sysBenefits) && sysBenefits.length > 0 ? sysBenefits : defaultLevels;
                    const matchedLevel = [...levels]
                        .filter((l: any) => validNames.includes(l.level))
                        .sort((a: any, b: any) => Number(b.threshold || 0) - Number(a.threshold || 0))
                        .find((l: any) => nextSpent >= Number(l.threshold || 0));
                    const nextLevel = matchedLevel ? matchedLevel.level : defaultLevels[0].level;
                    updateFields.userLevel = nextLevel;

                    const cb = calculateMemberCashbackPPoints(cost, nextLevel, sysData);
                    memberCashbackPPoints = cb.cashbackPoints;
                    memberCashbackRate = cb.cashbackRate;
                }
                const totalBonusGain = Math.floor(totalEarlyBirdPPoints + memberCashbackPPoints);
                if (totalBonusGain > 0) {
                    updateFields.bonusPoints = Math.floor(Number(userData.bonusPoints || 0) + totalBonusGain);
                }
                if (memberCashbackPPoints > 0) {
                    transaction.set(adminDb.collection('transactions').doc(), cleanFirestoreData({
                        userId: uid,
                        transactionType: 'Reward',
                        section: 'draw',
                        currency: 'p-point',
                        amount: memberCashbackPPoints,
                        details: `【會員消費回饋 ${memberCashbackRate}%】抽卡消費 ${cost.toLocaleString()} 鑽，回饋 +${memberCashbackPPoints.toLocaleString()} P+`,
                        poolId,
                        poolName: poolData.name || '',
                        serverVerified: true,
                        transactionDate: FieldValue.serverTimestamp(),
                    }));
                }
            }
            if (!userExisted) {
                transaction.set(userDocRef, cleanFirestoreData({ ...userData, ...updateFields }));
            } else {
                transaction.update(userDocRef, cleanFirestoreData(updateFields));
            }

            if (totalEarlyBirdPPoints > 0) {
                transaction.set(adminDb.collection('transactions').doc(), cleanFirestoreData({
                    userId: uid,
                    transactionType: 'Reward',
                    section: 'draw',
                    currency: 'p-point',
                    amount: totalEarlyBirdPPoints,
                    details: `【開套破冰加碼】在卡池 [${poolData.name}] 推進 SP 解鎖進度 (${earlyBirdEligiblePacks} 抽) 額外獲贈 +${totalEarlyBirdPPoints.toLocaleString()} P+`,
                    poolId,
                    poolName: poolData.name || '',
                    serverVerified: true,
                    transactionDate: FieldValue.serverTimestamp(),
                }));
            }

            // 更新卡池庫存與 120 秒保護鎖（使用已對齊實際庫存的 nextRemainingPacks）
            const poolUpdates: any = {
                remainingPacks: nextRemainingPacks,
                cards: updatedCards,
            };
            if (poolData.hasProtection !== false) {
                if (nextRemainingPacks > 0) {
                    poolUpdates.lockedBy = uid;
                    poolUpdates.lockedAt = FieldValue.serverTimestamp();
                } else {
                    poolUpdates.lockedBy = null;
                    poolUpdates.lockedAt = null;
                }
            }
            if (updatedPointPrizes && updatedPointPrizes.length > 0) {
                poolUpdates.pointPrizes = updatedPointPrizes;
            }
            let maskedPublicTickets: any[] | undefined = undefined;
            if (updatedTickets && updatedTickets.length > 0) {
                // 完整籤表僅存於私有子集合（firestore.rules 禁止前端讀取）；公開文件與 API 回傳皆僅保留已開出號碼之獎項，未開出號碼完全隱藏 cardId/pointPrizeId
                transaction.set(kujiSecretRef, cleanFirestoreData({ tickets: updatedTickets }), { merge: true });
                maskedPublicTickets = updatedTickets.map((t: any) =>
                    t?.isDrawn || t?.isSold
                        ? t
                        : { number: t.number, isDrawn: false }
                );
                poolUpdates.kujiTickets = maskedPublicTickets;
            }
            if (claimLastPrize) {
                poolUpdates.lastPrizeClaimed = true;
            }
            if (drawn.some((p: any) => p.tierCode === 'SP')) {
                poolUpdates.spRevealed = true;
            }
            transaction.update(poolDocRef, cleanFirestoreData(poolUpdates));

            // 明池盲開＋隱藏 SP 公開開獎紀錄
            if (poolData.isHybridBlindSpMode) {
                const totalPacksNum = Number(poolData.totalPacks || 100);
                const prevRemainingNum = Number(poolData.remainingPacks ?? totalPacksNum);
                const rawDisplayName = String(userData?.displayName || userData?.username || userData?.email || uid);
                const maskedUsername = rawDisplayName.length <= 2
                    ? `${rawDisplayName[0] || 'u'}***`
                    : `${rawDisplayName.slice(0, 2)}***${rawDisplayName.slice(-1)}`;
                drawn.forEach((p: any, idx: number) => {
                    const pullNumber = p.type === 'last-prize'
                        ? totalPacksNum
                        : Math.max(1, totalPacksNum - prevRemainingNum + idx + 1);
                    const publicLogRef = adminDb.collection('cardPools').doc(poolId).collection('drawLogs').doc();
                    transaction.set(publicLogRef, cleanFirestoreData({
                        poolId,
                        pullNumber,
                        userId: uid,
                        maskedUsername,
                        tierCode: p.type === 'last-prize' ? 'LAST' : (p.tierCode || (p.rarity === 'legendary' ? 'A' : p.rarity === 'rare' ? 'B' : 'D')),
                        prizeId: String(p.id || ''),
                        prizeName: p.name || '典藏卡包獎項',
                        userCardId: p.userCardId || null,
                        isOpened: true,
                        redeemedAsPoints: false,
                        createdAt: FieldValue.serverTimestamp(),
                    }));
                });
            }

            // 紀錄交易日誌與 Provably Fair（commit-reveal：公開本局 serverSeed、輪換下一局承諾、保存每次亂數紀錄）
            const pfRound = commitFairRound(transaction, fairRound, {
                outcomeType: 'pack',
                poolSize: poolData.totalPacks || 80,
            });

            const notablePrize = drawn.find((p: any) => (p.type === 'card' || p.type === 'last-prize') && (p.rarity === 'legendary' || p.rarity === 'rare')) || drawn[0];
            const primaryCardName = notablePrize?.name || (notablePrize as any)?.cardName || '卡牌';
            const prizeSummaryText = drawn.length === 1
                ? `獲得【${primaryCardName}】`
                : `獲得【${primaryCardName}】等共 ${drawn.length} 張卡牌`;

            const transactionRef = adminDb.collection('transactions').doc();
            transaction.set(transactionRef, cleanFirestoreData({
                userId: uid,
                transactionType: 'Draw',
                currency: useEventTicketMode ? 'event_ticket' : (effectiveUseTicket ? 'free_ticket' : effectiveCurrency),
                amount: (useEventTicketMode || effectiveUseTicket) ? 0 : -cost,
                details: useEventTicketMode
                    ? `在活動卡池 [${poolData.name}] 使用專屬抽卡券【${poolData.eventTicketName || '活動券'}】 (${actualDrawCount} 抽) - ${prizeSummaryText}`
                    : (effectiveUseTicket
                        ? `在卡池 [${poolData.name}] 使用活動免費抽卡券 (1抽) - ${prizeSummaryText}`
                        : `在卡池 [${poolData.name}] 抽卡 (${actualDrawCount} 抽) - ${prizeSummaryText}`),
                cardName: primaryCardName,
                prizeNames: drawn.map((p: any) => p.name || (p as any).cardName || '卡牌'),
                poolName: poolData.name || '',
                poolId,
                serverVerified: true,
                transactionDate: FieldValue.serverTimestamp(),
                section: 'draw',
                provablyFair: {
                    ...pfRound,
                    cardName: primaryCardName,
                },
            }));

            const logRef = adminDb.collection('drawnCardLogs').doc();
            transaction.set(logRef, cleanFirestoreData({
                userId: uid,
                poolId,
                agentId: (poolData as any).agentId || null,
                drawnAt: FieldValue.serverTimestamp(),
                cost,
                count: actualDrawCount,
                isTicket: effectiveUseTicket || useEventTicketMode,
                isEventTicket: useEventTicketMode,
                serverVerified: true,
                prizes: drawn.map((p: any) => ({ id: p.id, name: p.name, rarity: p.rarity, type: p.type })),
            }));

            const newCount = todayCount + packsConsumed;
            const newTotalCount = (poolStatsData.totalCount || poolStatsData.count || 0) + packsConsumed;
            transaction.set(poolStatsRef, cleanFirestoreData({
                count: newCount,
                totalCount: newTotalCount,
                lastDrawDate: todayStr,
            }), { merge: true });

            return {
                drawn,
                packsConsumed,
                claimLastPrize,
                updatedCards,
                updatedPointPrizes,
                updatedTickets: maskedPublicTickets,
                nextRemainingPacks,
                totalEarlyBirdPPoints,
                earlyBirdEligiblePacks,
                memberCashbackPPoints,
                memberCashbackRate,
                hasProtection: poolData.hasProtection !== false,
                isBlindBoxMode: Boolean(poolData.isBlindBoxMode),
                poolName: poolData.name || '',
                poolPrice: Number(poolData.price || 0),
                winnerName: userData?.username || decodedToken.name || '神秘藏家',
                fairness: pfRound,
            };
        });

        // 非同步發布中獎榮譽榜公告（進行中卡池由前台 API 自動封印為神秘金包防劇透，完售後自動解封卡面）
        {
            const bigHits = txResult.drawn.filter(
                (p: any) => (p.type === 'card' || p.type === 'last-prize') && (p.rarity === 'legendary' || p.rarity === 'rare')
            );
            if (bigHits.length > 0) {
                Promise.allSettled(
                    bigHits.map((hit: any) => {
                        const cardVal = Number(hit.sellPrice || hit.value || 0);
                        const singleP = Number(txResult.poolPrice || 0);
                        const mult = singleP > 0 && cardVal > 0 ? Number((cardVal / singleP).toFixed(1)) : undefined;
                        return adminDb.collection('announcements').add(
                            cleanFirestoreData({
                                username: txResult.winnerName,
                                action: hit.type === 'last-prize' ? '抱走了最後賞' : '抽中了',
                                prize: hit.name || '精選頂級球員卡',
                                prizeImageUrl: hit.imageUrl || '',
                                rarity: hit.rarity || 'legendary',
                                section: 'draw',
                                poolId,
                                poolName: txResult.poolName,
                                singlePrice: singleP > 0 ? singleP : undefined,
                                cardValue: cardVal > 0 ? cardVal : undefined,
                                multiplier: mult,
                                timestamp: FieldValue.serverTimestamp(),
                            })
                        );
                    })
                ).catch(() => {});
            }
        }

        return NextResponse.json({
            success: true,
            mode: 'server',
            drawn: txResult.drawn,
            packsConsumed: txResult.packsConsumed,
            claimLastPrize: txResult.claimLastPrize,
            // 嚴格不回傳含各張卡剩餘張數的原始 updatedCards，防止從抽卡封包反推剩餘大獎
            updatedTickets: txResult.updatedTickets,
            nextRemainingPacks: txResult.nextRemainingPacks,
            totalEarlyBirdPPoints: txResult.totalEarlyBirdPPoints,
            earlyBirdEligiblePacks: txResult.earlyBirdEligiblePacks,
            memberCashbackPPoints: txResult.memberCashbackPPoints || 0,
            memberCashbackRate: txResult.memberCashbackRate || 0,
            winnerName: txResult.winnerName,
            fairness: txResult.fairness,
        });
    } catch (err: any) {
        if (isAdminCredentialError(err)) {
            return NextResponse.json(
                {
                    success: false,
                    code: 'ADMIN_UNAVAILABLE',
                    allowDevFallback: process.env.NODE_ENV !== 'production',
                    error: '後端資料庫憑證尚未配置。',
                },
                { status: 503 }
            );
        }
        const message = err?.message || '抽卡過程發生錯誤，請稍後再試。';
        return NextResponse.json({ success: false, error: message }, { status: 400 });
    }
}
