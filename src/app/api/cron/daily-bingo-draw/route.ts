import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAdminRequest, timingSafeEqualStr } from '@/lib/server-auth';
import {
  normalizeDailyBingoConfig,
  resolveDailyBingoSchedule,
  type DailyBingoConfig,
} from '@/lib/daily-bingo';
import { executeDailyBingoDraw } from '@/lib/daily-bingo-server';

export const dynamic = 'force-dynamic';

async function handleDraw(req: NextRequest) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒' }, { status: 503 });
    }

    // 允許兩種授權方式：1) CRON_SECRET（Cloud Scheduler 排程） 2) 管理員 Firebase ID Token（後台手動開獎）
    const cronSecret = process.env.CRON_SECRET?.trim() || '';
    const authHeader = req.headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerSecret = req.headers.get('x-cron-secret')?.trim() || '';
    const isCronAuthorized = Boolean(
      cronSecret && (timingSafeEqualStr(bearer, cronSecret) || timingSafeEqualStr(headerSecret, cronSecret))
    );

    let drawnBy: 'cron' | 'admin' = 'cron';
    if (!isCronAuthorized) {
      const adminCheck = await verifyAdminRequest(req);
      if (!adminCheck.ok) return adminCheck.response;
      drawnBy = 'admin';
    }

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const force = Boolean(body?.force) && drawnBy === 'admin';

    const configSnap = await db.doc('systemConfig/dailyBingo').get();
    const config: DailyBingoConfig = normalizeDailyBingoConfig(
      configSnap.exists ? (configSnap.data() as Partial<DailyBingoConfig>) : null
    );

    const schedule = resolveDailyBingoSchedule(config);
    const { tw } = schedule;
    const defaultTargetDate = force
      ? schedule.roundDateStr
      : schedule.catchupDrawDateStr || schedule.roundDateStr;
    const targetDate =
      typeof body?.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateStr)
        ? body.dateStr
        : defaultTargetDate;

    const drawTotalMinutes = config.drawHour * 60 + config.drawMinute;
    if (!force && targetDate === tw.dateStr && tw.totalMinutes < drawTotalMinutes) {
      return NextResponse.json(
        {
          success: false,
          error: `尚未到達今日開獎時間（${String(config.drawHour).padStart(2, '0')}:${String(config.drawMinute).padStart(2, '0')}），若要提前測試請使用管理員強制開獎。`,
        },
        { status: 400 }
      );
    }

    const result = await executeDailyBingoDraw(db, targetDate, drawnBy);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    console.error('[daily-bingo-draw] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '執行每日 Bingo 開獎失敗' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleDraw(req);
}

export async function POST(req: NextRequest) {
  return handleDraw(req);
}
