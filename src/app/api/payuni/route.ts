// src/app/api/payuni/route.ts
import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import admin from 'firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';
import {
  createPayUniQueryString,
  encryptPayUni,
  signPayUni,
  getPayUniCreditTokenForUser,
} from '@/lib/payuni';

export async function POST(req: NextRequest) {
  try {
    // 改用原生 process.env 避免因 env.mjs 遺失導致建置失敗
    const hashKey = process.env.PAYUNI_HASH_KEY;
    const hashIV = process.env.PAYUNI_HASH_IV;
    const merchantId = process.env.PAYUNI_MERCHANT_ID;
    const apiUrl = process.env.PAYUNI_API_URL;
    const envOrigin = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
    const appUrl =
      envOrigin ||
      (process.env.NODE_ENV !== 'production' && req.nextUrl?.origin && !req.nextUrl.origin.includes('0.0.0.0')
        ? req.nextUrl.origin
        : 'https://p-carder.com');

    if (!hashKey || !hashIV || !merchantId || !apiUrl) {
        throw new Error('Missing required PAYUNi environment variables.');
    }

    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const { orderDetails } = await req.json();
    const userId = auth.user.uid;

    const amt = Number(orderDetails?.amt);
    const rememberCard = orderDetails?.rememberCard !== false;
    const rawCouponId = typeof orderDetails?.couponId === 'string' ? orderDetails.couponId.trim() : '';
    if (rawCouponId && !/^[a-zA-Z0-9_-]{1,128}$/.test(rawCouponId)) {
      return NextResponse.json({ error: 'Invalid couponId format' }, { status: 400 });
    }
    const couponId = rawCouponId || null;
    const prodDesc = typeof orderDetails?.prodDesc === 'string' ? orderDetails.prodDesc.trim().slice(0, 120) : '';
    const email = typeof orderDetails?.email === 'string' ? orderDetails.email.trim().slice(0, 120) : '';
    if (!orderDetails || !Number.isInteger(amt) || amt < 100 || amt > 500000 || !prodDesc || !email || !email.includes('@')) {
      return NextResponse.json({ error: 'Invalid or missing order details' }, { status: 400 });
    }
    
    const returnUrl = process.env.PAYUNI_RETURN_URL || `${appUrl}/api/payuni/return`;
    const notifyUrl = process.env.PAYUNI_NOTIFY_URL || `${appUrl}/api/payuni/notify`;
    if (!/^https?:\/\//i.test(returnUrl) || !/^https?:\/\//i.test(notifyUrl)) {
      console.error('PAYUNi Create Order: Invalid ReturnURL or NotifyURL', { returnUrl, notifyUrl });
      return NextResponse.json({ error: 'Payment callback URL is not properly configured' }, { status: 500 });
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable, please try again later' }, { status: 503 });
    }

    const timestamp = String(Math.floor(Date.now() / 1000));
    const randomSuffix = crypto.randomBytes(4).toString('hex');
    const merTradeNo = `pcarder_${timestamp}_${randomSuffix}`;

    const enableTradeInvoice =
      process.env.PAYUNI_TRADE_INVOICE !== '0' &&
      process.env.PAYUNI_TRADE_INVOICE?.toLowerCase() !== 'false';

    // Create a pending transaction record
    const transactionRef = db.collection('transactions').doc(merTradeNo);
    await transactionRef.set({
      userId: userId,
      transactionType: 'Deposit',
      section: 'deposit',
      amount: amt,
      status: 'pending',
      rememberCard,
      ...(couponId ? { couponId } : {}),
      details: `PAYUNi deposit initiated - ${prodDesc}`,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      transactionDate: admin.firestore.FieldValue.serverTimestamp(),
    });

    const tradeInfoPayload: Record<string, string | number> = {
        MerID: merchantId,
        MerTradeNo: merTradeNo,
        TradeAmt: amt,
        Timestamp: timestamp,
        ReturnURL: returnUrl,
        NotifyURL: notifyUrl,
        UsrMail: email,
        ProdDesc: prodDesc,
        ...(enableTradeInvoice ? { TradeInvoice: 1 } : {}),
        ...(rememberCard
          ? {
              CreditToken: getPayUniCreditTokenForUser(userId),
              CreditTokenType: 1,
            }
          : {}),
    };
    
    const plaintext = createPayUniQueryString(tradeInfoPayload);
    const ivBuffer = Buffer.from(hashIV, 'utf8');

    const encryptInfo = encryptPayUni(plaintext, hashKey, ivBuffer);
    const hashInfo = signPayUni(encryptInfo, hashKey, hashIV);
    
    return NextResponse.json({
      ApiUrl: apiUrl,
      MerID: merchantId,
      Version: '2.0',
      EncryptInfo: encryptInfo,
      HashInfo: hashInfo,
      merTradeNo,
    });
    
  } catch (error) {
    console.error('PAYUNi API Error:', error);
    return NextResponse.json({ error: '建立付款請求失敗，請稍後再試' }, { status: 500 });
  }
}
