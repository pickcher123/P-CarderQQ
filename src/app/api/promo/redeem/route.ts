import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUserRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

interface ServerPromoCodeDef {
  code: string;
  label: string;
  freePlays: number;
  description: string;
  source: string;
}

// 內建寫死序號已清空，所有兌換碼統一由後台 `/admin/coupons`（promoCodes 集合）控管
const SERVER_PROMO_CODES: Record<string, ServerPromoCodeDef> = {};

/** 兌換碼嘗試速率限制（每帳號每分鐘最多 10 次，防止暴力猜碼） */
const redeemRateMap = new Map<string, { count: number; resetAt: number }>();
const REDEEM_WINDOW_MS = 60 * 1000;
const REDEEM_MAX_ATTEMPTS = 10;

function checkRedeemRateLimit(key: string): boolean {
  const now = Date.now();
  if (redeemRateMap.size > 5000) {
    for (const [k, v] of redeemRateMap.entries()) {
      if (now > v.resetAt) redeemRateMap.delete(k);
    }
  }
  const entry = redeemRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    redeemRateMap.set(key, { count: 1, resetAt: now + REDEEM_WINDOW_MS });
    return true;
  }
  if (entry.count >= REDEEM_MAX_ATTEMPTS) return false;
  entry.count += 1;
  return true;
}

function generateUserInviteCode(userId: string): string {
  const cleanId = userId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `CARD-${cleanId.slice(0, 6).padEnd(6, '8')}`;
}

function parseExpiryMs(raw: any): number {
  if (!raw) return 0;
  if (typeof raw?.toMillis === 'function') return raw.toMillis();
  if (typeof raw?.seconds === 'number') return raw.seconds * 1000;
  if (typeof raw === 'string') {
    const rawStr = raw.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawStr)
      ? new Date(`${rawStr}T23:59:59+08:00`)
      : new Date(rawStr);
    if (!Number.isNaN(parsed.getTime())) return parsed.getTime();
  }
  return 0;
}

/**
 * GET /api/promo/redeem
 * 僅當後台於「優惠券與活動代碼管理」開啟「前台活動代碼快捷推薦」時，
 * 回傳目前有效中的公開優惠代碼清單，否則一律回傳空陣列以保護私密代碼。
 */
export async function GET() {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: true, hints: [] });
    }

    const cfgSnap = await db.collection('systemConfig').doc('main').get();
    const cfg = cfgSnap.exists ? (cfgSnap.data() || {}) : {};
    const showHints = Boolean(cfg.showPromoCodeHints || cfg.featureFlags?.showPromoHints);
    if (!showHints) {
      return NextResponse.json({ success: true, hints: [] });
    }

    const nowMs = Date.now();
    const hints: Array<{
      code: string;
      label: string;
      rewardType: 'bonus' | 'diamonds' | 'ticket';
      amount: number;
    }> = [];
    const seen = new Set<string>();

    const couponsSnap = await db.collection('coupons').orderBy('createdAt', 'desc').limit(50).get().catch(() => db.collection('coupons').limit(50).get());
    couponsSnap.forEach((docSnap) => {
      const c = docSnap.data() || {};
      const code = String(c.code || '').trim().toUpperCase();
      if (!code || seen.has(code)) return;
      if (c.isActive === false || c.isPublic === false) return;
      const expMs = parseExpiryMs(c.expiresAt);
      if (expMs > 0 && expMs < nowMs) return;
      const usageLimit = Number(c.usageLimit || 0);
      const usageCount = Number(c.usageCount || 0);
      if (usageLimit > 0 && usageCount >= usageLimit) return;

      const rewardType: 'bonus' | 'diamonds' | 'ticket' =
        c.rewardType === 'diamonds' || c.rewardType === 'ticket' ? c.rewardType : 'bonus';
      const amount = Math.max(1, Math.floor(Number(c.discount || 0)));
      const defaultLabel =
        rewardType === 'diamonds'
          ? `贈送 ${amount.toLocaleString()} 鑽石`
          : rewardType === 'ticket'
          ? `贈送 ${amount} 張免費抽卡券`
          : `贈送 ${amount.toLocaleString()} P+ 紅利`;

      seen.add(code);
      hints.push({
        code,
        label: String(c.label || '').trim() || defaultLabel,
        rewardType,
        amount,
      });
    });

    return NextResponse.json({ success: true, hints });
  } catch (error) {
    console.error('[API GET /api/promo/redeem] Error:', error);
    return NextResponse.json({ success: true, hints: [] });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const uid = auth.user.uid;
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒，請稍後再試。' }, { status: 503 });
    }

    const body = await req.json();
    const action = String(body.action || 'redeem_code');

    // === 1. 領取新玩家首抽禮包（需先填妥基本資料，且每支電話號碼限領乙次） ===
    if (action === 'claim_welcome') {
      const result = await db.runTransaction(async (tx) => {
        const userRef = db.collection('users').doc(uid);
        const snap = await tx.get(userRef);
        if (!snap.exists) {
          throw new Error('找不到會員資料，請重新整理後再試。');
        }
        const data = snap.data() || {};
        if (data.claimedWelcomeTicket || (Array.isArray(data.claimedPromoCodes) && data.claimedPromoCodes.includes('WELCOME_PACK'))) {
          throw new Error('您已經領取過新玩家首抽禮包囉！');
        }

        const realName = String(data.realName || '').trim();
        const rawPhone = String(data.phone || '').trim();
        const address = String(data.address || '').trim();
        if (!realName || !rawPhone || !address) {
          throw new Error('請先至「個人中心 → 基本資料」填寫完整收件姓名、聯絡電話與收件地址，即可領取新玩家免費抽卡券！');
        }

        // 正規化電話號碼（移除空白、連字號，+886 / 886 轉為 0 開頭）
        let normalizedPhone = rawPhone.replace(/[^\d]/g, '');
        if (normalizedPhone.startsWith('886') && normalizedPhone.length >= 11) {
          normalizedPhone = '0' + normalizedPhone.slice(3);
        }
        if (normalizedPhone.length < 8 || normalizedPhone.length > 15) {
          throw new Error('請於「個人中心 → 基本資料」填寫有效的聯絡電話號碼後再領取。');
        }

        const phoneLockRef = db.collection('welcomePhoneClaims').doc(normalizedPhone);
        const phoneLockSnap = await tx.get(phoneLockRef);
        if (phoneLockSnap.exists) {
          throw new Error('此電話號碼已領取過新玩家免費抽卡券，每個電話號碼限領乙次。');
        }

        tx.set(phoneLockRef, {
          uid,
          phone: normalizedPhone,
          claimedAt: FieldValue.serverTimestamp(),
        });
        tx.update(userRef, {
          freeDrawTickets: FieldValue.increment(1),
          claimedWelcomeTicket: true,
          inviteCode: data.inviteCode || generateUserInviteCode(uid),
          claimedPromoCodes: FieldValue.arrayUnion('WELCOME_PACK'),
        });
        return {
          success: true,
          ticketsAdded: 1,
          message: '恭喜獲得新玩家專屬免費抽卡券 1 張！',
        };
      });
      return NextResponse.json(result);
    }

    // === 2. 加入官方社群領取免費抽卡券 (限領乙次) ===
    if (action === 'claim_community') {
      const communitySource = typeof body.source === 'string' && body.source.trim() ? body.source.trim() : '官方社群';
      const result = await db.runTransaction(async (tx) => {
        const userRef = db.collection('users').doc(uid);
        const snap = await tx.get(userRef);
        if (!snap.exists) {
          throw new Error('找不到會員資料，請重新整理後再試。');
        }
        const data = snap.data() || {};
        const already = Boolean(
          data.claimedCommunityTicket ||
          (Array.isArray(data.claimedPromoCodes) && data.claimedPromoCodes.includes('COMMUNITY_JOIN'))
        );
        if (already) {
          return {
            success: false,
            alreadyClaimed: true,
            ticketsAdded: 0,
            message: '您已經領取過社群專屬免費首抽券囉！歡迎在社群與卡友熱情交流！',
          };
        }

        tx.update(userRef, {
          freeDrawTickets: FieldValue.increment(1),
          claimedCommunityTicket: true,
          inviteCode: data.inviteCode || generateUserInviteCode(uid),
          claimedPromoCodes: FieldValue.arrayUnion('COMMUNITY_JOIN'),
        });
        return {
          success: true,
          alreadyClaimed: false,
          ticketsAdded: 1,
          message: `🎉 感謝加入${communitySource}！已為您發送免費首抽券 1 張！`,
        };
      });
      return NextResponse.json(result);
    }

    // === 3. 兌換隱藏／VIP 序號 ===
    if (action === 'redeem_code') {
      if (!checkRedeemRateLimit(`uid:${uid}`)) {
        return NextResponse.json(
          { success: false, error: '兌換嘗試次數過於頻繁，請 1 分鐘後再試。' },
          { status: 429 }
        );
      }
      const code = String(body.code || '').trim().toUpperCase();
      if (!code || code.length > 64 || code.includes('/')) {
        return NextResponse.json({ success: false, error: '請輸入有效的兌換碼' }, { status: 400 });
      }

      // 同時支援內建伺服器序號與 Firestore `promoCodes/{code}` 動態序號
      let promo: ServerPromoCodeDef | null = SERVER_PROMO_CODES[code] || null;
      let isDynamicPromoDoc = false;
      if (!promo) {
        const dynDoc = await db.collection('promoCodes').doc(code).get();
        if (dynDoc.exists) {
          const d = dynDoc.data() || {};
          if (d.isActive !== false && Number(d.freePlays) > 0) {
            isDynamicPromoDoc = true;
            promo = {
              code,
              label: String(d.label || `🎁 專屬兌換碼 ${code}`),
              freePlays: Math.min(20, Math.max(1, Math.floor(Number(d.freePlays)))),
              description: String(d.description || ''),
              source: String(d.source || '官方活動'),
            };
          }
        }
      }

      if (!promo) {
        // 同步檢查後台「優惠券管理 (coupons)」所發行的紅利優惠碼
        const couponSnap = await db.collection('coupons').where('code', '==', code).limit(1).get();
        if (!couponSnap.empty) {
          const couponDoc = couponSnap.docs[0];
          const couponRef = couponDoc.ref;

          const couponResult = await db.runTransaction(async (tx) => {
            const [freshCouponSnap, userSnap] = await Promise.all([
              tx.get(couponRef),
              tx.get(db.collection('users').doc(uid)),
            ]);
            if (!freshCouponSnap.exists) {
              throw new Error('此優惠券不存在或已刪除。');
            }
            if (!userSnap.exists) {
              throw new Error('找不到會員資料，請重新整理後再試。');
            }

            const cData = freshCouponSnap.data() || {};
            if (cData.isActive === false) {
              throw new Error('此優惠券目前已停用。');
            }
            if (cData.expiresAt) {
              let expMs = 0;
              if (typeof cData.expiresAt?.toMillis === 'function') {
                expMs = cData.expiresAt.toMillis();
              } else if (typeof cData.expiresAt?.seconds === 'number') {
                expMs = cData.expiresAt.seconds * 1000;
              } else if (typeof cData.expiresAt === 'string') {
                const rawStr = cData.expiresAt.trim();
                // 純日期 YYYY-MM-DD 視為台灣時間當日 23:59:59 到期
                const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawStr)
                  ? new Date(`${rawStr}T23:59:59+08:00`)
                  : new Date(rawStr);
                if (!Number.isNaN(parsed.getTime())) expMs = parsed.getTime();
              }
              if (expMs > 0 && expMs < Date.now()) {
                throw new Error('此優惠券已超過使用期限。');
              }
            }
            const usageLimit = Number(cData.usageLimit || 0);
            const usageCount = Number(cData.usageCount || 0);
            if (usageLimit > 0 && usageCount >= usageLimit) {
              throw new Error('此優惠券已全數兌換完畢！');
            }

            const uData = userSnap.data() || {};
            const claimedCodes: string[] = Array.isArray(uData.claimedPromoCodes) ? uData.claimedPromoCodes : [];
            if (claimedCodes.includes(code)) {
              throw new Error(`您已經兌換過「${code}」囉！每組代碼限使用乙次。`);
            }

            const minSpend = Number(cData.minSpend || 0);
            if (minSpend > 0 && Number(uData.totalSpent || 0) < minSpend) {
              throw new Error(`此優惠券需累計消費滿 ${minSpend.toLocaleString()} 鑽石才可兌換。`);
            }

            const rewardAmount = Math.max(1, Math.floor(Number(cData.discount || 0)));
            const rewardType: 'bonus' | 'diamonds' | 'ticket' =
              cData.rewardType === 'diamonds' || cData.rewardType === 'ticket' ? cData.rewardType : 'bonus';
            const customLabel = String(cData.label || '').trim();
            const label = customLabel || `優惠券【${code}】`;

            if (rewardType === 'diamonds') {
              tx.update(db.collection('users').doc(uid), {
                points: FieldValue.increment(rewardAmount),
                claimedPromoCodes: FieldValue.arrayUnion(code),
              });
              tx.update(couponRef, {
                usageCount: FieldValue.increment(1),
              });
              tx.set(db.collection('transactions').doc(), {
                userId: uid,
                transactionType: 'Bonus',
                section: 'promo',
                currency: 'diamond',
                amount: rewardAmount,
                details: `兌換優惠碼【${code}】：獲得 +${rewardAmount.toLocaleString()} 鑽石`,
                transactionDate: FieldValue.serverTimestamp(),
              });
              return {
                success: true,
                rewardType: 'diamonds',
                diamondsAdded: rewardAmount,
                label,
                message: `兌換成功！已獲得 +${rewardAmount.toLocaleString()} 鑽石！`,
              };
            }

            if (rewardType === 'ticket') {
              const safeTickets = Math.min(50, rewardAmount);
              tx.update(db.collection('users').doc(uid), {
                freeDrawTickets: FieldValue.increment(safeTickets),
                claimedPromoCodes: FieldValue.arrayUnion(code),
              });
              tx.update(couponRef, {
                usageCount: FieldValue.increment(1),
              });
              tx.set(db.collection('transactions').doc(), {
                userId: uid,
                transactionType: 'Issuance',
                section: 'promo',
                currency: 'ticket',
                amount: safeTickets,
                details: `兌換優惠碼【${code}】：獲得 +${safeTickets} 張免費抽卡券`,
                transactionDate: FieldValue.serverTimestamp(),
              });
              return {
                success: true,
                rewardType: 'ticket',
                ticketsAdded: safeTickets,
                label,
                message: `兌換成功！已獲得 ${safeTickets} 張免費抽卡券！`,
              };
            }

            tx.update(db.collection('users').doc(uid), {
              bonusPoints: FieldValue.increment(rewardAmount),
              totalBonusEarned: FieldValue.increment(rewardAmount),
              claimedPromoCodes: FieldValue.arrayUnion(code),
            });
            tx.update(couponRef, {
              usageCount: FieldValue.increment(1),
            });
            tx.set(db.collection('transactions').doc(), {
              userId: uid,
              transactionType: 'Bonus',
              section: 'promo',
              currency: 'p-point',
              amount: rewardAmount,
              details: `兌換優惠券【${code}】：獲得 +${rewardAmount.toLocaleString()} P+ 紅利點數`,
              transactionDate: FieldValue.serverTimestamp(),
            });

            return {
              success: true,
              rewardType: 'bonus',
              bonusPointsAdded: rewardAmount,
              label,
              message: `兌換成功！已獲得 +${rewardAmount.toLocaleString()} P+ 紅利點數！`,
            };
          });

          return NextResponse.json(couponResult);
        }

        return NextResponse.json(
          { success: false, error: '此兌換碼無效或已過期，請確認代碼是否輸入正確。' },
          { status: 404 }
        );
      }

      const activePromo = promo;
      const result = await db.runTransaction(async (tx) => {
        const userRef = db.collection('users').doc(uid);
        const dynPromoRef = isDynamicPromoDoc ? db.collection('promoCodes').doc(code) : null;
        const [snap, dynSnap] = await Promise.all([
          tx.get(userRef),
          dynPromoRef ? tx.get(dynPromoRef) : Promise.resolve(null),
        ]);
        if (!snap.exists) {
          throw new Error('找不到會員資料，請重新整理後再試。');
        }

        if (dynPromoRef) {
          if (!dynSnap || !dynSnap.exists) {
            throw new Error('此兌換碼不存在或已下架。');
          }
          const dData = dynSnap.data() || {};
          if (dData.isActive === false) {
            throw new Error('此兌換碼目前已停用。');
          }
          if (dData.expiresAt) {
            let expMs = 0;
            if (typeof dData.expiresAt?.toMillis === 'function') {
              expMs = dData.expiresAt.toMillis();
            } else if (typeof dData.expiresAt?.seconds === 'number') {
              expMs = dData.expiresAt.seconds * 1000;
            } else if (typeof dData.expiresAt === 'string') {
              const rawStr = dData.expiresAt.trim();
              const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawStr)
                ? new Date(`${rawStr}T23:59:59+08:00`)
                : new Date(rawStr);
              if (!Number.isNaN(parsed.getTime())) expMs = parsed.getTime();
            }
            if (expMs > 0 && expMs < Date.now()) {
              throw new Error('此兌換碼已超過使用期限。');
            }
          }
          const usageLimit = Number(dData.usageLimit || 0);
          const usageCount = Number(dData.usageCount || 0);
          if (usageLimit > 0 && usageCount >= usageLimit) {
            throw new Error('此兌換碼已全數兌換完畢！');
          }
        }

        const data = snap.data() || {};
        const claimedCodes: string[] = Array.isArray(data.claimedPromoCodes) ? data.claimedPromoCodes : [];
        if (claimedCodes.includes(code)) {
          throw new Error(`您已經兌換過「${code}」囉！每組兌換碼限使用乙次。`);
        }

        tx.update(userRef, {
          freeDrawTickets: FieldValue.increment(activePromo.freePlays),
          claimedPromoCodes: FieldValue.arrayUnion(code),
        });

        if (dynPromoRef) {
          tx.update(dynPromoRef, {
            usageCount: FieldValue.increment(1),
          });
        }

        tx.set(db.collection('transactions').doc(), {
          userId: uid,
          transactionType: 'Issuance',
          section: 'promo',
          currency: 'ticket',
          amount: activePromo.freePlays,
          details: `兌換專屬序號【${code}】：獲得 ${activePromo.freePlays} 張免費抽卡券`,
          transactionDate: FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          ticketsAdded: activePromo.freePlays,
          label: activePromo.label,
          message: `兌換成功！已獲得 ${activePromo.freePlays} 張免費抽卡券！`,
        };
      });

      return NextResponse.json(result);
    }

    // === 4. 安全同步本地暫存序號（僅允許伺服器白名單內的合法序號，禁止偽造張數） ===
    if (action === 'sync_codes') {
      const rawCodes: string[] = Array.isArray(body.codes)
        ? Array.from(new Set<string>(body.codes.map((c: unknown) => String(c || '').trim().toUpperCase()).filter(Boolean))).slice(0, 20)
        : [];

      if (rawCodes.length === 0) {
        return NextResponse.json({ success: true, ticketsAdded: 0 });
      }

      const result = await db.runTransaction(async (tx) => {
        const userRef = db.collection('users').doc(uid);
        const snap = await tx.get(userRef);
        if (!snap.exists) return { success: true, ticketsAdded: 0 };

        const data = snap.data() || {};
        const existingCodes: string[] = Array.isArray(data.claimedPromoCodes) ? data.claimedPromoCodes : [];
        let totalTickets = 0;
        const newCodes: string[] = [];
        let markCommunity = false;

        for (const c of rawCodes) {
          if (existingCodes.includes(c)) continue;
          if (c === 'COMMUNITY_JOIN') {
            if (!data.claimedCommunityTicket) {
              totalTickets += 1;
              newCodes.push('COMMUNITY_JOIN');
              markCommunity = true;
            }
          } else if (SERVER_PROMO_CODES[c]) {
            totalTickets += SERVER_PROMO_CODES[c].freePlays;
            newCodes.push(c);
          }
        }

        if (totalTickets <= 0) {
          return { success: true, ticketsAdded: 0 };
        }

        const updates: Record<string, any> = {
          freeDrawTickets: FieldValue.increment(totalTickets),
          claimedPromoCodes: FieldValue.arrayUnion(...newCodes),
        };
        if (markCommunity) updates.claimedCommunityTicket = true;
        tx.update(userRef, updates);

        return { success: true, ticketsAdded: totalTickets };
      });

      return NextResponse.json(result);
    }

    return NextResponse.json({ success: false, error: '無效的操作類型' }, { status: 400 });
  } catch (error: any) {
    console.error('[API /api/promo/redeem] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || '兌換失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
