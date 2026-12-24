import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import { extractMemberCode, extractMemberNumber } from '@/lib/member-number';
import { ensureUserMemberNumber } from '@/lib/member-number-server';

export const dynamic = 'force-dynamic';

const AUTO_SESSION_COOLDOWN_MS = 30 * 60 * 1000; // 30 分鐘去重，避免重整 F5 洗版，同時精準捕捉每次真實回訪
const MANUAL_LOGIN_COOLDOWN_MS = 10 * 1000; // 10 秒防連點重複寫入
const ALLOWED_LOGIN_METHODS = new Set(['email', 'google', 'register', 'auto-session', 'line', 'apple', 'admin']);

function extractClientIp(req: NextRequest): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();

  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();

  return 'unknown';
}

function parseUserAgentInfo(ua: string): {
  device: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
} {
  const lower = ua.toLowerCase();

  let device: 'mobile' | 'tablet' | 'desktop' = 'desktop';
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    device = 'tablet';
  } else if (/iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|iemobile/i.test(lower)) {
    device = 'mobile';
  }

  let os = '未知系統';
  if (ua.includes('Windows NT 10.0') || ua.includes('Windows NT 11.0') || ua.includes('Windows')) {
    os = 'Windows';
  } else if (ua.includes('iPhone') || ua.includes('iPad') || ua.includes('iPod')) {
    os = 'iOS';
  } else if (ua.includes('Android')) {
    os = 'Android';
  } else if (ua.includes('Mac OS X') || ua.includes('Macintosh')) {
    os = 'macOS';
  } else if (ua.includes('CrOS')) {
    os = 'ChromeOS';
  } else if (ua.includes('Linux')) {
    os = 'Linux';
  }

  let browser = '標準瀏覽器';
  if (ua.includes('Line/')) {
    browser = 'LINE 內建瀏覽器';
  } else if (ua.includes('FBAN') || ua.includes('FBAV')) {
    browser = 'Facebook 瀏覽器';
  } else if (ua.includes('Instagram')) {
    browser = 'Instagram 瀏覽器';
  } else if (ua.includes('Edg/')) {
    browser = 'Microsoft Edge';
  } else if (ua.includes('OPR/') || ua.includes('Opera')) {
    browser = 'Opera';
  } else if (ua.includes('Chrome/') && !ua.includes('Edg/')) {
    browser = 'Google Chrome';
  } else if (ua.includes('Safari/') && !ua.includes('Chrome/')) {
    browser = 'Apple Safari';
  } else if (ua.includes('Firefox/')) {
    browser = 'Mozilla Firefox';
  }

  return { device, os, browser };
}

function toMs(val: any): number {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const ua = req.headers.get('user-agent') || '';
    const ip = extractClientIp(req);
    const { device, os, browser } = parseUserAgentInfo(ua);
    const rawMethod = String(body?.loginMethod || 'email').trim().toLowerCase();
    const loginMethod = ALLOWED_LOGIN_METHODS.has(rawMethod) ? rawMethod : 'email';
    const routePath = typeof body?.routePath === 'string' ? body.routePath.slice(0, 160) : '/';

    let persisted = false;
    let skippedReason: string | null = null;
    let assignedMemberNumber: number | null = null;
    let assignedMemberNo = '';

    // 若帶有使用者認證 Token 且要求後端直接存證（含自動保持登入回訪偵測），以 Admin SDK Transaction 精準寫入並防多開分頁併發重複洗版
    if (body?.persist === true && req.headers.get('authorization')?.startsWith('Bearer ')) {
      const auth = await verifyUserRequest(req);
      const db = getAdminDb();
      if (auth.ok && db) {
        const uid = auth.user.uid;
        const userRef = db.collection('users').doc(uid);
        const isAutoSession = loginMethod === 'auto-session';
        const cooldownMs = isAutoSession ? AUTO_SESSION_COOLDOWN_MS : MANUAL_LOGIN_COOLDOWN_MS;
        const nowMs = Date.now();
        const loginTimeIso = new Date(nowMs).toISOString();

        const txResult = await db.runTransaction(async (tx) => {
          const userSnap = await tx.get(userRef);
          const userData = (userSnap.exists ? userSnap.data() : {}) as Record<string, any>;
          const existingNum = extractMemberNumber(userData);
          const existingCode = extractMemberCode(userData);
          const lastLogMs = Math.max(
            toMs(userData.lastSessionLoggedAt),
            toMs(userData.lastLoginAt)
          );
          if (lastLogMs > 0 && nowMs - lastLogMs < cooldownMs) {
            tx.set(
              userRef,
              { lastActiveAt: FieldValue.serverTimestamp(), lastLoginIp: ip },
              { merge: true }
            );
            return {
              persisted: false,
              skippedReason: 'cooldown',
              memberNumber: existingNum,
              memberNo: existingCode,
              needsMemberNumber: !existingNum || !userData.memberNo,
            };
          }

          const username = String(
            userData.username || auth.user.token?.name || auth.user.email?.split('@')[0] || '會員'
          ).trim();
          const email = String(userData.email || auth.user.email || '').trim();
          const photoURL = userData.photoURL || auth.user.token?.picture || null;

          tx.set(db.collection('userLoginLogs').doc(), {
            userId: uid,
            email,
            username,
            photoURL,
            loginMethod,
            loginMethodName: isAutoSession ? '自動保持登入（回訪）' : loginMethod,
            routePath,
            ip,
            device,
            os,
            browser,
            userAgent: ua.slice(0, 300),
            status: 'success',
            loginTime: loginTimeIso,
            createdAt: FieldValue.serverTimestamp(),
          });

          tx.set(
            userRef,
            {
              lastLoginAt: FieldValue.serverTimestamp(),
              lastSessionLoggedAt: FieldValue.serverTimestamp(),
              lastActiveAt: FieldValue.serverTimestamp(),
              lastLoginIp: ip,
              lastLoginDevice: `${device} / ${os} / ${browser}`,
              lastLoginMethod: loginMethod,
            },
            { merge: true }
          );

          return {
            persisted: true,
            skippedReason: null,
            memberNumber: existingNum,
            memberNo: existingCode,
            needsMemberNumber: !existingNum || !userData.memberNo,
          };
        });

        persisted = txResult.persisted;
        skippedReason = txResult.skippedReason;
        assignedMemberNumber = txResult.memberNumber;
        assignedMemberNo = txResult.memberNo;

        // 確保每位註冊／登入會員都擁有永久不變的會員編號（僅在尚未配號時才觸碰計數器，零日常負擔）
        if (txResult.needsMemberNumber) {
          try {
            const ensured = await ensureUserMemberNumber(db, uid);
            if (ensured) {
              assignedMemberNumber = ensured.memberNumber;
              assignedMemberNo = ensured.memberNo;
            }
          } catch (err) {
            console.error('[record-login] ensureUserMemberNumber error:', err);
          }
        }
      }
    }

    return NextResponse.json({
      ok: true,
      persisted,
      skippedReason,
      memberNumber: assignedMemberNumber,
      memberNo: assignedMemberNo || null,
      logData: {
        userId: body?.userId || '',
        email: body?.email || '',
        loginMethod,
        ip,
        device,
        os,
        browser,
        userAgent: ua.slice(0, 300),
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        logData: {
          ip: '127.0.0.1',
          device: 'desktop',
          os: '未知系統',
          browser: '標準瀏覽器',
          userAgent: '',
        },
      },
      { status: 200 }
    );
  }
}
