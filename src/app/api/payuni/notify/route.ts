// src/app/api/payuni/notify/route.ts
import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import querystring from 'node:querystring';
import { getAdminDb } from '@/firebase/admin';
import admin from 'firebase-admin';
import { getBonusMultiplier, isBonusEventActive } from '@/lib/bonus-event';

function decrypt(encryptStr: string, key: string, iv: Buffer): string {
  try {
    const hexDecoded = Buffer.from(encryptStr, 'hex').toString('utf8');
    const parts = hexDecoded.split(':::');
    if (parts.length !== 2) throw new Error("Invalid encrypted format.");
    const [encryptData, tag] = parts;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    let decipherText = decipher.update(encryptData, "base64", "utf8");
    decipherText += decipher.final("utf8");
    return decipherText;
  } catch (error) {
    console.error("AES-GCM decryption failed:", error);
    throw new Error("Failed to decrypt notification data.");
  }
}

function parseDecryptedPayload(decryptedString: string): Record<string, any> {
  const trimmed = decryptedString.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // fall through to querystring
    }
  }
  return querystring.parse(trimmed);
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const status = String(formData.get('Status') || '').trim().toUpperCase();
    const encryptInfo = String(formData.get('EncryptInfo') || '').trim();
    const hashInfo = String(formData.get('HashInfo') || '').trim().toUpperCase();

    if (status !== 'SUCCESS' || !encryptInfo) {
      console.warn('PAYUNi Notify: Ignored non-SUCCESS outer status or empty EncryptInfo', { status });
      return NextResponse.json({ status: 'success' });
    }

    const hashKey = process.env.PAYUNI_HASH_KEY;
    const hashIV = process.env.PAYUNI_HASH_IV;

    const db = getAdminDb();
    if (!hashKey || !hashIV || !db) {
        console.error('PAYUNi Notify: Missing credentials or database unavailable');
        return NextResponse.json({ status: 'error', message: 'Service unavailable' }, { status: 500 });
    }

    // 驗證 PAYUNi SHA256 HashInfo 簽章（防偽造通知）
    const expectedHash = crypto
      .createHash('sha256')
      .update(`${hashKey}${encryptInfo}${hashIV}`)
      .digest('hex')
      .toUpperCase();

    if (
      !hashInfo ||
      hashInfo.length !== expectedHash.length ||
      !crypto.timingSafeEqual(Buffer.from(hashInfo, 'utf8'), Buffer.from(expectedHash, 'utf8'))
    ) {
      console.error('PAYUNi Notify: Invalid HashInfo signature');
      return NextResponse.json({ status: 'error', message: 'Invalid signature' }, { status: 403 });
    }

    const ivBuffer = Buffer.from(hashIV, 'utf8');
    const decryptedString = decrypt(encryptInfo, hashKey, ivBuffer);
    const result = parseDecryptedPayload(decryptedString);

    const { TradeAmt, MerTradeNo, TradeNo, MerID } = result;
    const expectedMerchantId = process.env.PAYUNI_MERCHANT_ID?.trim();
    if (expectedMerchantId && String(MerID || '').trim() !== expectedMerchantId) {
      console.error('PAYUNi Notify: MerID missing or mismatch');
      return NextResponse.json({ status: 'error', message: 'Invalid merchant' }, { status: 403 });
    }

    const amount = Number(TradeAmt);
    const ourTradeId = String(MerTradeNo || '').trim();
    const payuniTradeId = String(TradeNo || '').trim();
    const tradeStatus = String(result.TradeStatus ?? '').trim();
    const paymentType = String(result.PaymentType ?? '').trim();
    const payuniMessage = String(result.Message || '').trim();
    const atmBankType = String(result.BankType || '').trim();
    const atmPayNo = String(result.PayNo || '').trim();
    const atmExpireDate = String(result.ExpireDate || '').trim();

    if (!ourTradeId) {
      console.warn('PAYUNi Notify: Missing MerTradeNo in decrypted payload');
      return NextResponse.json({ status: 'success' });
    }

    // TradeStatus === '0'（ATM 虛擬帳號 / 超商代碼取號成功，尚未付款）或 '8'（待確認）
    // 絕對不可將訂單標記為 failed，否則玩家實際轉帳入帳（TradeStatus === '1'）時會無法入帳！
    if (tradeStatus === '0' || tradeStatus === '8') {
      try {
        await db.runTransaction(async (t: any) => {
          const txRef = db.collection('transactions').doc(ourTradeId);
          const txDoc = await t.get(txRef);
          if (!txDoc.exists) return;
          const txData = txDoc.data();
          if (txData?.transactionType !== 'Deposit') return;
          if (txData?.status === 'completed' || txData?.creditedAt) return;

          t.update(txRef, {
            status: 'pending',
            paymentStatus: 'awaiting_payment',
            payuniTradeStatus: tradeStatus,
            ...(payuniTradeId ? { payuniTradeNo: payuniTradeId } : {}),
            ...(paymentType ? { paymentType } : {}),
            ...(atmBankType ? { atmBankType } : {}),
            ...(atmPayNo ? { atmPayNo } : {}),
            ...(atmExpireDate ? { atmExpireDate } : {}),
            ...(payuniMessage ? { payuniMessage } : {}),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        });
      } catch (err) {
        console.error(`PAYUNi Notify: Failed to update awaiting_payment state for ${ourTradeId}:`, err);
      }
      return NextResponse.json({ status: 'success' });
    }

    // 僅明確收到付款失敗（'2'）或付款取消／逾期（'3'）時，才將尚未完成入帳的訂單標記為 failed / cancelled
    if (tradeStatus !== '1' || !Number.isFinite(amount) || amount <= 0) {
      if (tradeStatus === '2' || tradeStatus === '3') {
        try {
          const failStatus = tradeStatus === '3' ? 'cancelled' : 'failed';
          await db.runTransaction(async (t: any) => {
            const txRef = db.collection('transactions').doc(ourTradeId);
            const txDoc = await t.get(txRef);
            if (!txDoc.exists) return;
            const txData = txDoc.data();
            if (txData?.transactionType !== 'Deposit') return;
            if (txData?.status === 'completed' || txData?.creditedAt) return;

            t.update(txRef, {
              status: failStatus,
              paymentStatus: failStatus,
              payuniTradeStatus: tradeStatus,
              ...(payuniTradeId ? { payuniTradeNo: payuniTradeId } : {}),
              ...(paymentType ? { paymentType } : {}),
              ...(payuniMessage ? { payuniMessage } : {}),
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
          });
        } catch (err) {
          console.error(`PAYUNi Notify: Failed to mark ${ourTradeId} as ${tradeStatus}:`, err);
        }
      } else {
        console.warn(`PAYUNi Notify: Unhandled TradeStatus=${tradeStatus} or invalid amount=${amount} for ${ourTradeId}`);
      }
      return NextResponse.json({ status: 'success' });
    }

    await db.runTransaction(async (t: any) => {
        const transactionRef = db.collection('transactions').doc(ourTradeId);
        const transactionDoc = await t.get(transactionRef);

        if (!transactionDoc.exists) return;
        const txData = transactionDoc.data();
        if (txData?.transactionType !== 'Deposit') return;
        // 雙重防重複入帳（已完成或已入帳者直接略過）；同時允許尚未入帳的 pending 或曾因舊版 ATM 取號 bug 誤標為 failed 的訂單在收到合法 TradeStatus=1 時自動補入帳
        if (txData?.status === 'completed' || txData?.creditedAt) return;
        if (txData?.status !== 'pending' && txData?.status !== 'failed') return;

        // 嚴格核對通知金額與原訂單金額一致（禁止金額 <= 0 繞過）
        const expectedAmount = Number(txData?.amount || 0);
        if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || expectedAmount !== amount) {
          console.error(`PAYUNi Notify: Amount mismatch for ${ourTradeId}: expected ${expectedAmount}, got ${amount}`);
          return;
        }

        const userId = transactionDoc.data()?.userId;
        if (!userId) return;
        const userRef = db.collection('users').doc(userId);
        
        let multiplier = 1;
        let vipDepositBonusRate = 0;
        let isFirstDepositEligible = false;
        try {
          const [sysDoc, userSnap] = await Promise.all([
            t.get(db.collection('systemConfig').doc('main')),
            t.get(userRef),
          ]);
          const sysData = sysDoc.data() as any;
          const userData = userSnap.data() as any;
          isFirstDepositEligible = Boolean(userSnap.exists && !userData?.claimedFirstDepositBonus);
          multiplier = getBonusMultiplier(sysData?.bonusEvent, 'purchase');
          const userLevel = String(userData?.userLevel || '新手收藏家');
          const benefit = Array.isArray(sysData?.levelBenefits)
            ? sysData.levelBenefits.find((b: any) => b?.level === userLevel)
            : null;
          if (typeof benefit?.depositBonus === 'number' && Number.isFinite(benefit.depositBonus) && benefit.depositBonus > 0) {
            vipDepositBonusRate = benefit.depositBonus;
          }
        } catch (e) {
          multiplier = 1; // 讀取失敗時保守降級為 1X，避免誤發加倍點數
        }

        let bonus = 0;
        if (amount >= 30000) bonus = Math.floor(amount * 0.06);
        else if (amount >= 10000) bonus = Math.floor(amount * 0.04);
        else if (amount >= 5000) bonus = Math.floor(amount * 0.02);

        if (bonus > 0 && multiplier > 1) {
          bonus = Math.floor(bonus * multiplier);
        }

        const vipBonus = vipDepositBonusRate > 0 ? Math.floor(amount * (vipDepositBonusRate / 100)) : 0;

        // 核銷 VIP 每日寶箱「儲值 +% 加碼券」（若有指定且未過期、未使用）
        let couponBonus = 0;
        let couponRateApplied = 0;
        const rawCouponId = typeof txData?.couponId === 'string' ? txData.couponId.trim() : '';
        const couponId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawCouponId) ? rawCouponId : '';
        if (couponId) {
          const couponRef = userRef.collection('coupons').doc(couponId);
          const couponSnap = await t.get(couponRef);
          if (couponSnap.exists) {
            const cData = couponSnap.data() || {};
            const expMs =
              typeof cData.expiresAt?.toMillis === 'function'
                ? cData.expiresAt.toMillis()
                : typeof cData.expiresAt?.seconds === 'number'
                ? cData.expiresAt.seconds * 1000
                : Date.parse(String(cData.expiresAt || ''));
            if (!cData.used && Number.isFinite(expMs) && expMs > Date.now()) {
              const rate = Number(cData.bonusRate || 0);
              const maxBonus = Number(cData.maxBonus || 0);
              if (rate > 0) {
                const raw = Math.floor(amount * (rate / 100));
                couponBonus = maxBonus > 0 ? Math.min(raw, maxBonus) : raw;
                couponRateApplied = rate;
                t.update(couponRef, {
                  used: true,
                  usedAt: admin.firestore.FieldValue.serverTimestamp(),
                  usedOrderId: ourTradeId,
                  awardedBonus: couponBonus,
                });
              }
            }
          }
        }

        const totalBonus = bonus + vipBonus + couponBonus;

        const card6No = String(result.Card6No || '').trim();
        const card4No = String(result.Card4No || '').trim();
        const cardBankName = String(result.AuthBankName || '').trim();
        const creditHash = String(result.CreditHash || '').trim();
        const creditLife = String(result.CreditLife || '').trim();

        const userUpdate: Record<string, any> = {
          points: admin.firestore.FieldValue.increment(amount + totalBonus),
        };

        // 首儲限定加碼：首次成功儲值不限金額，原子加贈免費抽卡券 ×1（每人限領一次）
        if (isFirstDepositEligible) {
          userUpdate.claimedFirstDepositBonus = true;
          userUpdate.firstDepositBonusAt = admin.firestore.FieldValue.serverTimestamp();
          userUpdate.freeDrawTickets = admin.firestore.FieldValue.increment(1);
        }

        // 僅在玩家勾選記住卡號且 PAYUNi 回傳卡號末 4 碼或 CreditHash 時更新安全顯示資訊
        if (txData?.rememberCard !== false && (card4No || creditHash)) {
          userUpdate.savedPayUniCard = {
            card6No,
            card4No,
            cardBankName,
            creditLife,
            hasCreditHash: Boolean(creditHash),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };
        }

        t.update(userRef, userUpdate);

        // 敏感的 CreditHash 僅存於後端私有子集合，絕不暴露給前端客戶端
        if (txData?.rememberCard !== false && creditHash) {
          const privateTokenRef = userRef.collection('privatePaymentTokens').doc('payuni');
          t.set(
            privateTokenRef,
            {
              creditHash,
              creditLife,
              card4No,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        const bonusParts: string[] = [];
        if (bonus > 0) bonusParts.push(`點數包${multiplier > 1 ? ` ${multiplier}X加倍` : ''}加贈 ${bonus} 點`);
        if (vipBonus > 0) bonusParts.push(`VIP ${vipDepositBonusRate}% 儲值加碼 ${vipBonus} 點`);
        if (couponBonus > 0) bonusParts.push(`寶箱 +${couponRateApplied}% 券加碼 ${couponBonus} 點`);
        if (isFirstDepositEligible) bonusParts.push('首儲限定加贈 免費抽卡券 ×1');

        t.update(transactionRef, {
            status: 'completed',
            paymentStatus: 'paid',
            payuniTradeStatus: '1',
            payuniTradeNo: payuniTradeId,
            ...(paymentType ? { paymentType } : {}),
            ...(card4No ? { card4No } : {}),
            creditedAt: admin.firestore.FieldValue.serverTimestamp(),
            details: `線上儲值 ${amount} 點${bonusParts.length > 0 ? ` (含${bonusParts.join(' + ')})` : ''}`,
            transactionDate: admin.firestore.FieldValue.serverTimestamp(),
        });
    });

    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error("PAYUNi Notify Error:", error);
    return NextResponse.json({ status: 'error', message: 'Internal processing error' }, { status: 500 });
  }
}
