import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import {
  isValidBingoPhone,
  normalizeDailyBingoConfig,
  resolveDailyBingoSchedule,
  shiftTaiwanDateStr,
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

    const configSnap = await db.doc('systemConfig/dailyBingo').get();
    const config: DailyBingoConfig = normalizeDailyBingoConfig(
      configSnap.exists ? (configSnap.data() as Partial<DailyBingoConfig>) : null
    );

    const schedule = resolveDailyBingoSchedule(config);
    const { tw } = schedule;

    // 跨日開放補檢：若剛切入明日新盤（如 22:00 後），但今日 21:00 期別尚未開獎，自動補開並派獎
    if (config.enabled && schedule.catchupDrawDateStr) {
      try {
        const prevRef = db.collection('dailyBingoRounds').doc(schedule.catchupDrawDateStr);
        const prevSnap = await prevRef.get();
        const prevData = prevSnap.exists ? prevSnap.data() || {} : {};
        if (prevData.status !== 'drawn') {
          await executeDailyBingoDraw(db, schedule.catchupDrawDateStr, 'auto');
        }
      } catch (catchupErr) {
        console.warn('[GET /api/daily-bingo/status] 補開當日 Bingo 失敗:', catchupErr);
      }
    }

    const roundRef = db.collection('dailyBingoRounds').doc(schedule.roundDateStr);
    let roundSnap = await roundRef.get();
    let roundData = roundSnap.exists ? roundSnap.data() || {} : {};

    // 自動防漏開獎：台灣時間已到開獎時刻且本期尚未開獎，自動原子執行開獎與派發鑽石
    if (config.enabled && schedule.shouldAutoDrawActiveRound && roundData.status !== 'drawn') {
      try {
        await executeDailyBingoDraw(db, schedule.roundDateStr, 'auto');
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
    const status: 'upcoming' | 'open' | 'locked' | 'drawn' =
      roundData.status === 'drawn'
        ? 'drawn'
        : schedule.isBeforeOpen
        ? 'upcoming'
        : schedule.isPastCutoff
        ? 'locked'
        : 'open';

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

    // 查詢最近 3 期已開獎的歷史中獎號碼與中獎名單（以直讀近 14 日文件 ID 批次取得，零索引依賴且極速）
    let recentDraws: Array<{
      dateStr: string;
      totalNumbers: number;
      pickedCount: number;
      drawSeedHash: string | null;
      matchedWinnersCount: number;
      winners: typeof publicWinners;
    }> = [];
    try {
      const candidateRefs = Array.from({ length: 15 }, (_, idx) =>
        db.collection('dailyBingoRounds').doc(shiftTaiwanDateStr(schedule.roundDateStr, -idx))
      );
      const candidateSnaps = await db.getAll(...candidateRefs);
      const seenDates = new Set<string>();

      const pushDrawnDoc = (docSnap: FirebaseFirestore.DocumentSnapshot) => {
        if (!docSnap.exists || seenDates.has(docSnap.id)) return;
        const d = docSnap.data() || {};
        if (d.status !== 'drawn' || !Array.isArray(d.winners) || d.winners.length === 0) return;
        seenDates.add(docSnap.id);
        const list = (d.winners as DailyBingoWinnerRecord[]).map((w) => ({
          number: w.number,
          tierId: w.tierId,
          tierName: w.tierName,
          diamonds: w.diamonds,
          displayName: w.displayName || null,
          memberCode: w.memberCode || null,
          isMe: Boolean(currentUid && w.uid && w.uid === currentUid),
        }));
        const picksObj = d.picks && typeof d.picks === 'object' ? d.picks : {};
        recentDraws.push({
          dateStr: String(d.dateStr || docSnap.id),
          totalNumbers: Number(d.totalNumbers) || config.totalNumbers,
          pickedCount: Object.keys(picksObj).length,
          drawSeedHash: typeof d.drawSeedHash === 'string' ? d.drawSeedHash : null,
          matchedWinnersCount: list.filter((w) => Boolean(w.displayName)).length,
          winners: list,
        });
      };

      for (const snap of candidateSnaps) {
        if (recentDraws.length >= 3) break;
        pushDrawnDoc(snap);
      }

      // 若近 14 天內不足 3 期已開獎，回退查詢所有已開獎文件並依日期降冪補齊（單欄位等值查詢免複合索引）
      if (recentDraws.length < 3) {
        const fallbackSnap = await db
          .collection('dailyBingoRounds')
          .where('status', '==', 'drawn')
          .limit(30)
          .get();
        const sortedDocs = [...fallbackSnap.docs].sort((a, b) => b.id.localeCompare(a.id));
        for (const docSnap of sortedDocs) {
          if (recentDraws.length >= 3) break;
          pushDrawnDoc(docSnap);
        }
      }

      recentDraws.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
      recentDraws = recentDraws.slice(0, 3);
    } catch (histErr) {
      console.warn('[GET /api/daily-bingo/status] 讀取近三期開獎紀錄失敗:', histErr);
    }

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
      dateStr: schedule.roundDateStr,
      serverNowMs: tw.timestampMs,
      taiwanHour: tw.hour,
      taiwanMinute: tw.minute,
      isOvernightOpen: schedule.isOvernightOpen,
      nextOpenMinutesRemaining: schedule.nextOpenMinutesRemaining,
      config,
      status,
      totalNumbers: effectiveTotalNumbers,
      pickedCount: Object.keys(publicPicks).length,
      picks: publicPicks,
      winners: publicWinners,
      recentDraws,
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
