import { NextRequest, NextResponse } from 'next/server';
import { verifyCronOrAdminRequest } from '@/lib/server-auth';
import {
  sendOwnerDailyDrawDigest,
  type DailyDrawNotifySlot,
} from '@/lib/daily-draw-owner-notify';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function parseSlot(raw?: string | null): DailyDrawNotifySlot {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'result' || s === 'draw' || s === 'winners') return 'result';
  if (s === 'open' || s === 'new' || s === 'next') return 'open';
  return 'countdown';
}

function parseBool(raw: unknown): boolean {
  if (raw === true || raw === 1) return true;
  const s = String(raw || '').trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'yes';
}

async function handleRequest(req: NextRequest) {
  try {
    const denied = await verifyCronOrAdminRequest(req);
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

    const slot = parseSlot(body?.slot ?? searchParams.get('slot'));
    const dryRun = parseBool(body?.dryRun ?? searchParams.get('dryRun'));
    const force = parseBool(body?.force ?? searchParams.get('force'));
    const rawDate = body?.dateStr ?? searchParams.get('dateStr');
    const roundDateStr =
      typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())
        ? rawDate.trim()
        : undefined;

    const authHeader = req.headers.get('authorization') || '';
    const triggeredBy = authHeader.startsWith('Bearer ') && !searchParams.get('key') ? 'admin' : 'cron';

    const outcome = await sendOwnerDailyDrawDigest(slot, {
      roundDateStr,
      dryRun,
      force,
      triggeredBy,
    });

    if (!dryRun && !outcome.sent && outcome.skippedReason === 'missing_line_owner_id') {
      return NextResponse.json(
        {
          success: false,
          error: '尚未設定 LINE_OWNER_ID 環境變數，無法發送管理員 LINE 推播。',
          ...outcome,
        },
        { status: 500 }
      );
    }

    if (!dryRun && !outcome.sent && outcome.skippedReason === 'line_push_failed') {
      return NextResponse.json(
        {
          success: false,
          error: 'LINE Push 發送失敗，請確認 LINE_CHANNEL_ACCESS_TOKEN 與 LINE_OWNER_ID 是否有效。',
          ...outcome,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      ...outcome,
    });
  } catch (err: any) {
    console.error('[API /api/bot/daily-draw-notify] Error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '發送每日抽獎站長提醒失敗' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleRequest(req);
}

export async function POST(req: NextRequest) {
  return handleRequest(req);
}
