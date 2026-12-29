import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { getServerCache, setServerCache } from '@/lib/server-cache';
import { extractMemberCode, extractMemberNumber, formatMemberHash } from '@/lib/member-number';

export const dynamic = 'force-dynamic';

const RECENT_WINDOW_MS = 30 * 60 * 1000;
const SERVER_CACHE_KEY = 'public:recent-login-meteors:v1';
const SERVER_CACHE_TTL_MS = 45 * 1000;
const MAX_PLAYERS = 30;

export interface RecentLoginMeteorPlayer {
  key: string;
  label: string;
  loggedInAtMs: number;
}

function toMs(val: any): number {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function maskPhoneOrId(raw: string): string {
  const digitsOnly = raw.replace(/[\s\-()]/g, '');
  // 若使用者名稱為手機號碼或長數字帳號，一律做隱私遮罩（例如 0920581023 -> 09**23）
  if (/^\+?\d{7,15}$/.test(digitsOnly)) {
    const chars = Array.from(digitsOnly);
    return `${chars.slice(0, 2).join('')}**${chars.slice(-2).join('')}`;
  }
  return raw;
}

function sanitizeMeteorLabel(data: Record<string, any> | null | undefined): string | null {
  if (!data) return null;
  const rawUsername = String(data.username || data.nickname || '').trim();
  if (rawUsername && !rawUsername.includes('@') && rawUsername.length <= 20) {
    return maskPhoneOrId(rawUsername);
  }
  const unifiedCode = extractMemberCode(data);
  if (unifiedCode && unifiedCode.length <= 16) {
    return unifiedCode;
  }
  const memberNum = extractMemberNumber(data);
  if (memberNum) {
    return formatMemberHash(memberNum);
  }
  return null;
}

export async function GET() {
  try {
    const cached = getServerCache<RecentLoginMeteorPlayer[]>(SERVER_CACHE_KEY);
    if (cached) {
      return NextResponse.json(
        { success: true, players: cached.value, windowMinutes: 30, fromCache: true },
        { headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=30' } }
      );
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: true, players: [], windowMinutes: 30 });
    }

    const nowMs = Date.now();
    const cutoffMs = nowMs - RECENT_WINDOW_MS;
    const cutoffTs = Timestamp.fromMillis(cutoffMs);

    const [logsSnap, activeUsersSnap] = await Promise.all([
      db.collection('userLoginLogs').where('createdAt', '>=', cutoffTs).orderBy('createdAt', 'desc').limit(80).get().catch(() => null),
      db.collection('users').where('lastActiveAt', '>=', cutoffTs).select('username', 'memberNo', 'memberNumber', 'lastActiveAt', 'lastLoginAt').limit(60).get().catch(() => null),
    ]);

    const byUid = new Map<string, { label: string; loggedInAtMs: number }>();

    if (activeUsersSnap) {
      for (const docSnap of activeUsersSnap.docs) {
        const d = (docSnap.data() || {}) as Record<string, any>;
        const tsMs = Math.max(toMs(d.lastActiveAt), toMs(d.lastLoginAt));
        if (tsMs < cutoffMs) continue;
        const label = sanitizeMeteorLabel(d);
        if (!label) continue;
        const prev = byUid.get(docSnap.id);
        if (!prev || tsMs > prev.loggedInAtMs) {
          byUid.set(docSnap.id, { label, loggedInAtMs: tsMs });
        }
      }
    }

    if (logsSnap) {
      for (const docSnap of logsSnap.docs) {
        const d = (docSnap.data() || {}) as Record<string, any>;
        if (d.isAdminBackendLogin === true || d.loginMethod === 'admin-backend') continue;
        const tsMs = Math.max(toMs(d.createdAt), toMs(d.loginTime));
        if (tsMs < cutoffMs) continue;
        const uid = String(d.userId || docSnap.id).trim();
        if (!uid) continue;
        const label = sanitizeMeteorLabel(d);
        if (!label) continue;
        const prev = byUid.get(uid);
        if (!prev || tsMs > prev.loggedInAtMs) {
          byUid.set(uid, { label: prev?.label || label, loggedInAtMs: tsMs });
        }
      }
    }

    const seenLabels = new Set<string>();
    const players: RecentLoginMeteorPlayer[] = [];
    const sorted = Array.from(byUid.values()).sort((a, b) => b.loggedInAtMs - a.loggedInAtMs);

    for (const item of sorted) {
      const norm = item.label.toLowerCase();
      if (seenLabels.has(norm)) continue;
      seenLabels.add(norm);
      players.push({
        key: `${norm}-${Math.floor(item.loggedInAtMs / 60000)}`,
        label: item.label,
        loggedInAtMs: item.loggedInAtMs,
      });
      if (players.length >= MAX_PLAYERS) break;
    }

    setServerCache(SERVER_CACHE_KEY, players, SERVER_CACHE_TTL_MS);

    return NextResponse.json(
      { success: true, players, windowMinutes: 30, fromCache: false },
      { headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=30' } }
    );
  } catch (err) {
    console.error('[GET /api/home/recent-logins] error:', err);
    return NextResponse.json({ success: true, players: [], windowMinutes: 30 });
  }
}
