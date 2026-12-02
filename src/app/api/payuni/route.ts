// src/app/api/payuni/route.ts
import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import { getAdminDb } from '@/firebase/admin';
import admin from 'firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';

/**
 * Manually builds a URL-encoded query string from an object,
 * ensuring a fixed, non-alphabetical order of keys.
 */
function createQueryString(data: Record<string, any>): string {
    return Object.keys(data)
        .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(data[key])}`)
        .join('&');
}

/**
 * AES-GCM Encryption
 */
function encrypt(plaintext: string, key: string, iv: Buffer): string {
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  let cipherText = cipher.update(plaintext, "utf8", "base64");
  cipherText += cipher.final("base64");
  const tag = cipher.getAuthTag().toString("base64");
  return Buffer.from(`${cipherText}:::${tag}`).toString("hex").trim();
}

/**
 * PAYUNi SHA256 Signature
 */
function sha256(encryptStr: string, key: string, iv: string): string {
  const hash = crypto.createHash("sha256").update(`${key}${encryptStr}${iv}`);
  return hash.digest("hex").toUpperCase();
}

export async function POST(req: NextRequest) {
  try {
    // 改用原生 process.env 避免因 env.mjs 遺失導致建置失敗
    const hashKey = process.env.PAYUNI_HASH_KEY;
    const hashIV = process.env.PAYUNI_HASH_IV;
    const merchantId = process.env.PAYUNI_MERCHANT_ID;
    const apiUrl = process.env.PAYUNI_API_URL;
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl?.origin || '').trim().replace(/\/$/, '');

    if (!hashKey || !hashIV || !merchantId || !apiUrl) {
        throw new Error('Missing required PAYUNi environment variables.');
    }

    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const { orderDetails } = await req.json();
    const userId = auth.user.uid;

    const amt = Number(orderDetails?.amt);
    if (!orderDetails || !Number.isInteger(amt) || amt < 100 || amt > 500000 || !orderDetails.prodDesc || !orderDetails.email) {
      return NextResponse.json({ error: 'Invalid or missing order details' }, { status: 400 });
    }
    
    const returnUrl = process.env.PAYUNI_RETURN_URL || `${appUrl}/payment/result`;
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

    // Create a pending transaction record
    const transactionRef = db.collection('transactions').doc(merTradeNo);
    await transactionRef.set({
      userId: userId,
      transactionType: 'Deposit',
      section: 'deposit',
      amount: amt,
      status: 'pending',
      details: `PAYUNi deposit initiated - ${orderDetails.prodDesc}`,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      transactionDate: admin.firestore.FieldValue.serverTimestamp(),
    });

    const tradeInfoPayload: Record<string, any> = {
        MerID: merchantId,
        MerTradeNo: merTradeNo,
        TradeAmt: amt,
        Timestamp: timestamp,
        ReturnURL: returnUrl,
        NotifyURL: notifyUrl,
        UsrMail: orderDetails.email,
        ProdDesc: orderDetails.prodDesc,
    };
    
    const plaintext = createQueryString(tradeInfoPayload);
    const ivBuffer = Buffer.from(hashIV, 'utf8');

    const encryptInfo = encrypt(plaintext, hashKey, ivBuffer);
    const hashInfo = sha256(encryptInfo, hashKey, hashIV);
    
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
    const message = error instanceof Error ? error.message : 'Failed to create payment request';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
