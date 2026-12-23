import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import {
  getTaiwanTimeParts,
  isValidBingoPhone,
  normalizeDailyBingoConfig,
  type DailyBingoConfig,
  type DailyBingoPickPublic,
  type DailyBingoWinnerRecord,
} from '@/lib/daily-bingo';
import { executeDailyBingoDraw, type BingoPickStored } from '@/lib/daily-bingo-server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ success: false, error: '資料庫尚未就緒' }, { status: 503 });
    }

    // 選擇性解析登入身分（未登入訪客也能瀏覽 1~200 號選號狀況與中獎榜）
    let currentUid: string | null = null;
    const authHeader = req.headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (bearer) {
      try {
        const adminAuth = getAdminAuth();
        if (adminAuth) {
          const decoded = await adminAuth.verifyIdToken(bearer);
          currentUid = decoded.uid;
        }
      } catch {
        // 忽略無效 token，改以訪客視角回應
      }
    }

    const tw = getTaiwanTimeParts();
    const configSnap = await db.doc('systemConfig/dailyBingo').get();
    const config: DailyBingoConfig = normalizeDailyBingoConfig(
      configSnap.exists ? (configSnap.data() as Partial<DailyBingoConfig>) : null
    );

    const drawTotalMinutes = config.drawHour * 60 + config.drawMinute;
    const cutoffTotalMinutes = Math.max(0, drawTotalMinutes - config.cutoffMinutesBeforeDraw);
    const isPastDrawTime = tw.totalMinutes >= drawTotalMinutes;
    const isPastCutoff = tw.totalMinutes >= cutoffTotalMinutes;

    const roundRef = db.collection('dailyBingoRounds').doc(tw.dateStr);
    let roundSnap = await roundRef.get();
    let roundData = roundSnap.exists ? roundSnap.data() || {} : {};

    // 自動防漏開獎：台灣時間已到開獎時刻且今日尚未開獎，自動原子執行開獎與派發鑽石
    if (config.enabled && isPastDrawTime && roundData.status !== 'drawn') {
      try {
        await executeDailyBingoDraw(db, tw.dateStr, 'auto');
        roundSnap = await roundRef.get();
        roundData = roundSnap.exists ? roundSnap.data() || {} : {};
      } catch (autoErr) {
        console.warn('[GET /api/daily-bingo/status] 自動觸發開獎失敗:', autoErr);
      }
    }

    const rawPicks: Record<string, BingoPickStored> =
      roundData.picks && typeof roundData.picks === 'object' ? roundData.picks : {};
    const publicPicks: Record<string, DailyBingoPickPublic> = {};
    for (const [numKey, item] of Object.entries(rawPicks)) {
      const n = Number(numKey);
      if (!Number.isFinite(n) || n <= 0) continue;
      publicPicks[numKey] = {
        number: n,
        displayName: String(item?.displayName || '神秘藏家'),
        memberCode: String(item?.memberCode || 'PC-MEMBER'),
        pickedAtMs: Number(item?.pickedAtMs || 0),
      };
    }

    const userPicksMap: Record<string, number> =
      roundData.userPicks && typeof roundData.userPicks === 'object' ? roundData.userPicks : {};
    const myNumber = currentUid && typeof userPicksMap[currentUid] === 'number'
      ? userPicksMap[currentUid]
      : null;

    let myRealName = '';
    let myPhone = '';
    if (currentUid) {
      const userSnap = await db.collection('users').doc(currentUid).get().catch(() => null);
      if (userSnap?.exists) {
        const u = userSnap.data() || {};
        myRealName = String(u.realName || '').trim();
        myPhone = String(u.phone || '').trim();
      }
    }

    const isProfileComplete = Boolean(myRealName.length >= 2 && isValidBingoPhone(myPhone));
    const status: 'open' | 'locked' | 'drawn' =
      roundData.status === 'drawn' ? 'drawn' : isPastCutoff ? 'locked' : 'open';

    const rawWinners: DailyBingoWinnerRecord[] = Array.isArray(roundData.winners)
      ? roundData.winners
      : [];
    // 僅回傳公開欄位（不暴露 uid）
    const publicWinners = rawWinners.map((w) => ({
      number: w.number,
      tierId: w.tierId,
      tierName: w.tierName,
      diamonds: w.diamonds,
      displayName: w.displayName || null,
      memberCode: w.memberCode || null,
      isMe: Boolean(currentUid && w.uid && w.uid === currentUid),
    }));

    const myWin = publicWinners.find((w) => w.isMe) || null;

    const maxPickedNumber = Object.keys(publicPicks).reduce((mx, k) => {
      const n = Number(k);
      return Number.isFinite(n) && n > mx ? n : mx;
    }, 0);
    // 未開獎前即時反映後台最新的號碼總數（但不小於今日已被選走的最大號碼，避免已選號消失）
    const effectiveTotalNumbers =
      status === 'drawn'
        ? Number(roundData.totalNumbers) || config.totalNumbers
        : Math.max(config.totalNumbers, maxPickedNumber);

    return NextResponse.json({
      success: true,
      dateStr: tw.dateStr,
      serverNowMs: tw.timestampMs,
      taiwanHour: tw.hour,
      taiwanMinute: tw.minute,
      config,
      status,
      totalNumbers: effectiveTotalNumbers,
      pickedCount: Object.keys(publicPicks).length,
      picks: publicPicks,
      winners: publicWinners,
      drawSeedHash: typeof roundData.drawSeedHash === 'string' ? roundData.drawSeedHash : null,
      myNumber,
      myWin,
      isProfileComplete,
      myRealName,
      myPhone,
    });
  } catch (err: any) {
    console.error('[GET /api/daily-bingo/status] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '讀取每日 Bingo 失敗' },
      { status: 500 }
    );
  }
}
