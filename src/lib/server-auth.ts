import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** 嚴格驗證 Firestore 文件 ID（禁止 /、. 與空白，防止路徑穿越與欄位鍵注入） */
export function isValidDocId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

const SUPER_ADMIN_EMAILS = ['pickcher123@gmail.com'];

export interface VerifiedUser {
  uid: string;
  email: string;
  token: any;
}

export type AuthCheckResult =
  | { ok: true; user: VerifiedUser }
  | { ok: false; response: NextResponse };

/**
 * 驗證請求標頭中的 Firebase ID Token (`Authorization: Bearer <token>`)
 */
export async function verifyUserRequest(req: Request): Promise<AuthCheckResult> {
  const authHeader = req.headers.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!idToken) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: '未登入或缺少身分驗證憑證，請重新登入後再試。' },
        { status: 401 }
      ),
    };
  }

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: '伺服器驗證服務尚未就緒，請稍後再試。' },
        { status: 503 }
      ),
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    return {
      ok: true,
      user: {
        uid: decoded.uid,
        email: (decoded.email || '').toLowerCase().trim(),
        token: decoded,
      },
    };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: '身分驗證憑證無效或已過期，請重新登入。' },
        { status: 401 }
      ),
    };
  }
}

/**
 * 驗證請求者是否為合法管理員（與 firestore.rules `isVerifiedAdmin()` 邏輯完全一致）
 */
export async function verifyAdminRequest(req: Request): Promise<AuthCheckResult> {
  const userCheck = await verifyUserRequest(req);
  if (!userCheck.ok) return userCheck;

  const { uid, email, token } = userCheck.user;
  const isEmailVerified = Boolean(token?.email_verified === true);

  // 1. 超級管理員白名單（強制驗證 email_verified === true 防未驗證搶註）
  if (email && isEmailVerified && SUPER_ADMIN_EMAILS.includes(email)) {
    return userCheck;
  }

  const db = getAdminDb();
  if (!db) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: '資料庫服務尚未就緒，無法驗證管理員權限。' },
        { status: 503 }
      ),
    };
  }

  try {
    // 2. 僅信任不可由子管理員竄改的 admins/{uid} 或已驗證信箱之 admins/{email}
    //    不再信任 users/{uid}.role / isAdmin，防止子管理員越權提權或自行加管理員
    const checks = [
      db.collection('admins').doc(uid).get(),
      ...(email && isEmailVerified ? [db.collection('admins').doc(email).get()] : []),
    ];
    const [adminByUid, adminByEmail] = await Promise.all(checks);

    if (adminByUid?.exists || adminByEmail?.exists) {
      return userCheck;
    }
  } catch (err) {
    console.error('[verifyAdminRequest] Firestore lookup error:', err);
  }

  return {
    ok: false,
    response: NextResponse.json(
      { success: false, error: '權限不足：僅限管理員存取此操作。' },
      { status: 403 }
    ),
  };
}

/**
 * 驗證 Cron / Bot 內部排程金鑰（支援 CRON_SECRET 或合法管理員 Token）
 */
export async function verifyCronOrAdminRequest(req: Request): Promise<NextResponse | null> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerSecret = (req.headers.get('x-cron-secret') || '').trim();

  // 僅透過 Header (Authorization Bearer 或 x-cron-secret) 驗證 CRON_SECRET，拒絕 URL Query 洩漏金鑰
  if (cronSecret && (timingSafeEqualStr(bearer, cronSecret) || timingSafeEqualStr(headerSecret, cronSecret))) {
    return null;
  }

  // 若請求攜帶管理員 Firebase ID Token，也放行（方便後台手動觸發）
  if (bearer) {
    const adminCheck = await verifyAdminRequest(req);
    if (adminCheck.ok) return null;
  }

  return NextResponse.json(
    { success: false, error: '未授權的排程呼叫：請提供有效的 CRON_SECRET 或管理員憑證。' },
    { status: 401 }
  );
}
