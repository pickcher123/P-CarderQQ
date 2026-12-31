import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import admin from 'firebase-admin';
import { getAdminDb } from '@/firebase/admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { fetchActiveDrawPoolCardIds } from '@/lib/wish-pack-sync';
import {
  VIP_CHEST_TIERS,
  VIP_CHEST_WINDOW_DAYS,
  getTaipeiDateKey,
  resolveUnlockedChestTier,
  type VipChestRewardOption,
} from '@/lib/vip-chest';

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts._seconds === 'number') return ts._seconds * 1000;
  const parsed = Date.parse(String(ts));
  return Number.isFinite(parsed) ? parsed : 0;
}

function pickWeightedReward(rewards: VipChestRewardOption[]): VipChestRewardOption {
  const totalWeight = rewards.reduce((sum, r) => sum + r.weight, 0);
  const roll = crypto.randomInt(0, totalWeight);
  let cursor = 0;
  for (const r of rewards) {
    cursor += r.weight;
    if (roll < cursor) return r;
  }
  return rewards[0];
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;
    const uid = auth.user.uid;

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
    }

    const nowMs = Date.now();
    const windowMs = VIP_CHEST_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const cutoffMs = nowMs - windowMs;
    const todayKey = getTaipeiDateKey(new Date(nowMs));

    // 先計算近 5 天累計儲值（已完成訂單）
    const txSnap = await db
      .collection('transactions')
      .where('userId', '==', uid)
      .where('transactionType', '==', 'Deposit')
      .get();

    let deposit5Days = 0;
    txSnap.docs.forEach((docSnap: any) => {
      const d = docSnap.data() || {};
      if (d.status !== 'completed') return;
      const ms = toMillis(d.transactionDate) || toMillis(d.createdAt) || toMillis(d.updatedAt);
      if (ms >= cutoffMs) {
        deposit5Days += Number(d.amount || 0);
      }
    });

    // 先讀取使用者確認 VIP 等級與今日是否已開
    const userRef = db.collection('users').doc(uid);
    const preUserSnap = await userRef.get();
    if (!preUserSnap.exists) {
      return NextResponse.json({ error: '找不到會員資料' }, { status: 404 });
    }
    const preUserData = preUserSnap.data() || {};
    const userLevel = String(preUserData.userLevel || '新手收藏家');

    if (String(preUserData.lastVipChestDate || '') === todayKey) {
      return NextResponse.json({ error: '今日已開啟過 VIP 寶箱，請明天 00:00 後再來！' }, { status: 409 });
    }

    const unlockedTierId = resolveUnlockedChestTier(userLevel, deposit5Days);
    if (!unlockedTierId) {
      return NextResponse.json(
        { error: '近 5 天累計儲值未達 NT$2,000，尚無法開啟每日寶箱' },
        { status: 400 }
      );
    }

    const tierConfig = VIP_CHEST_TIERS[unlockedTierId];
    const picked = pickWeightedReward(tierConfig.rewards);

    // 若抽中實體卡，先從 allCards 找一張符合賞別的未售出且未佔用卡片
    let candidateCardDoc: { id: string; data: any } | null = null;
    const activePoolCardIds = picked.type === 'physical_card' ? await fetchActiveDrawPoolCardIds(db) : new Set<string>();
    if (picked.type === 'physical_card') {
      const targetTier = picked.cardTier || 'C';
      const cardsSnap = await db
        .collection('allCards')
        .where('rewardTier', '==', targetTier)
        .limit(80)
        .get();

      const available = cardsSnap.docs
        .map((d: any) => ({ id: d.id, data: d.data() || {} }))
        .filter(({ id, data }: any) => {
          if (data.isSold === true || data.status === 'sold') return false;
          if (data.isAssignedToPool === true || data.poolId || activePoolCardIds.has(id)) return false;
          if (data.isPrivate === true || data.isPrivateVault === true) return false;
          if (unlockedTierId === 'legend') {
            const p = Number(data.sellPrice || data.value || 0);
            return p >= 1500 && p <= 4000;
          }
          return true;
        });

      // 絕不在無符合價位卡片時放寬價格上限，若無符合卡片直接改發保底鑽石
      if (available.length > 0) {
        const idx = crypto.randomInt(0, available.length);
        candidateCardDoc = available[idx];
      }
    }

    const finalReward = await db.runTransaction(async (t: any) => {
      const userSnap = await t.get(userRef);
      const userData = userSnap.data() || {};
      if (String(userData.lastVipChestDate || '') === todayKey) {
        throw new Error('ALREADY_OPENED_TODAY');
      }

      let awarded: Record<string, any> = {
        id: picked.id,
        tierId: unlockedTierId,
        tierName: tierConfig.name,
        type: picked.type,
        label: picked.label,
        rarityTag: picked.rarityTag,
        openedAt: new Date(nowMs).toISOString(),
      };

      const txRef = db.collection('transactions').doc();

      if (picked.type === 'p_points') {
        const pts = Number(picked.amount || 0);
        awarded.amount = pts;
        t.update(userRef, {
          bonusPoints: admin.firestore.FieldValue.increment(pts),
          lastVipChestDate: todayKey,
          lastVipChestReward: awarded,
        });
        t.set(txRef, {
          userId: uid,
          transactionType: 'VipChestReward',
          amount: pts,
          currency: 'p-point',
          status: 'completed',
          details: `VIP 每日寶箱（${tierConfig.name}）獲得 ${pts} P+ 紅利`,
          transactionDate: admin.firestore.FieldValue.serverTimestamp(),
        });
      } else if (picked.type === 'diamonds') {
        const diamonds = Number(picked.amount || 0);
        awarded.amount = diamonds;
        t.update(userRef, {
          points: admin.firestore.FieldValue.increment(diamonds),
          lastVipChestDate: todayKey,
          lastVipChestReward: awarded,
        });
        t.set(txRef, {
          userId: uid,
          transactionType: 'VipChestReward',
          amount: diamonds,
          currency: 'diamond',
          status: 'completed',
          details: `VIP 每日寶箱（${tierConfig.name}）獲得 ${diamonds} 鑽石`,
          transactionDate: admin.firestore.FieldValue.serverTimestamp(),
        });
      } else if (picked.type === 'topup_coupon') {
        const rate = Number(picked.couponRate || 5);
        const maxBonus = Number(picked.couponMaxBonus || 500);
        const hours = Number(picked.couponExpireHours || 24);
        const expiresAtDate = new Date(nowMs + hours * 60 * 60 * 1000);
        const couponRef = userRef.collection('coupons').doc();

        awarded.couponId = couponRef.id;
        awarded.bonusRate = rate;
        awarded.maxBonus = maxBonus;
        awarded.expiresAt = expiresAtDate.toISOString();

        t.set(couponRef, {
          label: `儲值 +${rate}% 加碼券`,
          bonusRate: rate,
          maxBonus,
          sourceTier: unlockedTierId,
          used: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          expiresAt: admin.firestore.Timestamp.fromDate(expiresAtDate),
        });
        t.update(userRef, {
          lastVipChestDate: todayKey,
          lastVipChestReward: awarded,
        });
      } else if (picked.type === 'physical_card') {
        let cardAwarded = false;
        if (candidateCardDoc) {
          const cardRef = db.collection('allCards').doc(candidateCardDoc.id);
          const freshCardSnap = await t.get(cardRef);
          const freshCard = freshCardSnap.data() || {};
          if (
            freshCardSnap.exists &&
            freshCard.isSold !== true &&
            freshCard.status !== 'sold' &&
            freshCard.isAssignedToPool !== true &&
            !freshCard.poolId &&
            freshCard.isPrivate !== true &&
            freshCard.isPrivateVault !== true &&
            !activePoolCardIds.has(candidateCardDoc.id)
          ) {
            cardAwarded = true;
            const sellPrice = Math.max(100, Math.round(Number(freshCard.sellPrice || freshCard.price || freshCard.value || picked.fallbackDiamonds || 500)));
            const buybackPoints = Math.round(sellPrice * 0.9);
            const userCardRef = userRef.collection('userCards').doc();

            t.update(cardRef, {
              isSold: true,
              isRecycled: false,
              status: 'sold',
              soldVia: 'vip_chest',
              soldToUserId: uid,
              soldAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            t.set(userCardRef, {
              cardId: candidateCardDoc.id,
              sourceCardId: candidateCardDoc.id,
              userId: uid,
              name: freshCard.name || '實體球員卡',
              imageUrl: freshCard.imageUrl || freshCard.frontImageUrl || '',
              backImageUrl: freshCard.backImageUrl || '',
              rarity: freshCard.rewardTier ? `${freshCard.rewardTier}賞` : 'B賞',
              tierCode: freshCard.rewardTier || picked.cardTier || 'B',
              category: freshCard.category || 'all',
              sellPrice,
              value: sellPrice,
              buybackPoints,
              buybackPrice: buybackPoints,
              isPoints: false,
              isFoil: true,
              source: 'vip_chest',
              inventoryCode: freshCard.inventoryCode || '',
              createdAt: admin.firestore.FieldValue.serverTimestamp(),
              acquiredAt: admin.firestore.FieldValue.serverTimestamp(),
              obtainedAt: admin.firestore.FieldValue.serverTimestamp(),
              status: 'in_collection',
            });

            awarded.card = {
              id: userCardRef.id,
              sourceCardId: candidateCardDoc.id,
              name: freshCard.name || '實體球員卡',
              imageUrl: freshCard.imageUrl || freshCard.frontImageUrl || '',
              tierCode: freshCard.rewardTier || picked.cardTier || 'B',
              value: sellPrice,
            };

            t.update(userRef, {
              lastVipChestDate: todayKey,
              lastVipChestReward: awarded,
            });
            t.set(txRef, {
              userId: uid,
              transactionType: 'VipChestReward',
              amount: sellPrice,
              currency: 'card',
              status: 'completed',
              details: `VIP 每日寶箱（${tierConfig.name}）抽中實體卡：${freshCard.name || '球員卡'}`,
              transactionDate: admin.firestore.FieldValue.serverTimestamp(),
            });
          }
        }

        // 若該賞別暫無可用庫存，自動改發等值保底鑽石
        if (!cardAwarded) {
          const fallback = Number(picked.fallbackDiamonds || 500);
          awarded.type = 'diamonds';
          awarded.amount = fallback;
          awarded.label = `${fallback.toLocaleString()} 鑽石（大獎保底）`;
          t.update(userRef, {
            points: admin.firestore.FieldValue.increment(fallback),
            lastVipChestDate: todayKey,
            lastVipChestReward: awarded,
          });
          t.set(txRef, {
            userId: uid,
            transactionType: 'VipChestReward',
            amount: fallback,
            currency: 'diamond',
            status: 'completed',
            details: `VIP 每日寶箱（${tierConfig.name}）大獎保底 ${fallback} 鑽石`,
            transactionDate: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      }

      return awarded;
    });

    return NextResponse.json({
      success: true,
      reward: finalReward,
    });
  } catch (err: any) {
    if (err?.message === 'ALREADY_OPENED_TODAY') {
      return NextResponse.json({ error: '今日已開啟過 VIP 寶箱，請明天 00:00 後再來！' }, { status: 409 });
    }
    console.error('[POST /api/vip-chest/open] Error:', err);
    return NextResponse.json(
      { error: err?.message || '開啟寶箱失敗，請稍後再試' },
      { status: 500 }
    );
  }
}
