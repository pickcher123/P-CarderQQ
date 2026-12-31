import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUserRequest } from '@/lib/server-auth';
import {
  formatBingoMemberCode,
  isValidBingoPhone,
  maskBingoDisplayName,
  normalizeDailyBingoConfig,
  normalizeTaiwanPhone,
  resolveDailyBingoSchedule,
  type DailyBingoConfig,
} from '@/lib/daily-bingo';
import { extractMemberCode } from '@/lib/member-number';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const auth = await verifyUserRequest(req);
    if (!auth.ok) return auth.response;

    const uid = auth.user.uid;
    const db = getAdminDb();
    if (!db) {
      return NextResponse.json(
        { success: false, error: '資料庫尚未就緒，請稍後再試。' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const requestedNumber = Math.floor(Number(body?.number || 0));
    const inputRealName = typeof body?.realName === 'string' ? body.realName.trim() : '';
    const inputPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    if (inputRealName.length > 50 || inputPhone.length > 20) {
      return NextResponse.json(
        { success: false, error: '姓名或電話欄位長度超出限制，請確認後再試。' },
        { status: 400 }
      );
    }

    const configSnap = await db.doc('systemConfig/dailyBingo').get();
    const config: DailyBingoConfig = normalizeDailyBingoConfig(
      configSnap.exists ? (configSnap.data() as Partial<DailyBingoConfig>) : null
    );

    if (!config.enabled) {
      return NextResponse.json(
        { success: false, error: '每日 Bingo 目前暫停開放，敬請期待！' },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(requestedNumber) ||
      requestedNumber < 1 ||
      requestedNumber > config.totalNumbers
    ) {
      return NextResponse.json(
        { success: false, error: `請選擇 1 ～ ${config.totalNumbers} 之間的有效號碼。` },
        { status: 400 }
      );
    }

    const schedule = resolveDailyBingoSchedule(config);
    if (schedule.isBeforeOpen) {
      return NextResponse.json(
        {
          success: false,
          error: `每日 Bingo 將於今日 ${schedule.openTimeLabel} 準時開放選號，請稍候再來搶號！`,
        },
        { status: 400 }
      );
    }

    if (schedule.isPastCutoff) {
      return NextResponse.json(
        {
          success: false,
          error: `本期已截止選號（每晚 ${schedule.drawTimeLabel} 開獎），將於 ${schedule.openTimeLabel} 開放下一期搶號！`,
        },
        { status: 400 }
      );
    }

    const roundDateStr = schedule.roundDateStr;
    const roundRef = db.collection('dailyBingoRounds').doc(roundDateStr);
    const userRef = db.collection('users').doc(uid);

    const txResult = await db.runTransaction(async (tx) => {
      const [userSnap, roundSnap] = await Promise.all([tx.get(userRef), tx.get(roundRef)]);
      if (!userSnap.exists) {
        throw new Error('找不到您的會員資料，請重新登入後再試。');
      }

      const userData = userSnap.data() || {};
      const finalRealName = inputRealName || String(userData.realName || '').trim();
      const finalPhone = inputPhone || String(userData.phone || '').trim();

      if (config.requireNameAndPhone) {
        if (finalRealName.length < 2) {
          throw new Error('請先填寫真實姓名（至少 2 字）才能參加每日 Bingo 選號。');
        }
        if (!isValidBingoPhone(finalPhone)) {
          throw new Error('請先填寫正確手機／聯絡電話（例如 0912345678）才能選號。');
        }
      }

      const roundData = roundSnap.exists ? roundSnap.data() || {} : {};
      if (roundData.status === 'drawn') {
        throw new Error(`本期 Bingo 已開獎，將於 ${schedule.openTimeLabel} 開放下一期搶號！`);
      }

      const picks: Record<string, any> =
        roundData.picks && typeof roundData.picks === 'object' ? { ...roundData.picks } : {};
      const userPicks: Record<string, number> =
        roundData.userPicks && typeof roundData.userPicks === 'object' ? { ...roundData.userPicks } : {};
      const phoneHashes: Record<string, number> =
        roundData.phoneHashes && typeof roundData.phoneHashes === 'object'
          ? { ...roundData.phoneHashes }
          : {};

      if (typeof userPicks[uid] === 'number') {
        throw new Error(`您本期已選擇第 ${userPicks[uid]} 號，每人每期限選 1 號。`);
      }

      const normPhone = normalizeTaiwanPhone(finalPhone);
      const phoneHash = normPhone
        ? crypto.createHash('sha256').update(`bingo:${roundDateStr}:${normPhone}`).digest('hex').slice(0, 20)
        : '';

      if (phoneHash && typeof phoneHashes[phoneHash] === 'number') {
        throw new Error('此手機號碼本期已參加過每日 Bingo（同支電話每期限選 1 號）。');
      }

      const numKey = String(requestedNumber);
      if (picks[numKey]) {
        throw new Error(`第 ${requestedNumber} 號剛剛被其他藏家搶先選走了，請改選其他空號！`);
      }

      const rawDisplay =
        String(userData.username || '').trim() ||
        finalRealName ||
        String(userData.displayName || '').trim() ||
        '神秘藏家';
      const displayName = maskBingoDisplayName(rawDisplay);
      const memberCode = formatBingoMemberCode(uid, extractMemberCode(userData) || userData.memberNo || userData.memberCode);
      const pickedAtMs = Date.now();

      picks[numKey] = {
        uid,
        displayName,
        memberCode,
        phoneHash,
        pickedAtMs,
      };
      userPicks[uid] = requestedNumber;
      if (phoneHash) {
        phoneHashes[phoneHash] = requestedNumber;
      }

      const maxPickedNumber = Object.keys(picks).reduce((mx, k) => {
        const n = Number(k);
        return Number.isFinite(n) && n > mx ? n : mx;
      }, 0);
      const effectiveTotalNumbers = Math.max(config.totalNumbers, maxPickedNumber);

      tx.set(
        roundRef,
        {
          dateStr: roundDateStr,
          status: 'open',
          totalNumbers: effectiveTotalNumbers,
          prizesSnapshot: config.prizes,
          picks,
          userPicks,
          phoneHashes,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      // 若玩家剛在彈窗內補填姓名／電話，一併寫回會員基本資料
      const userPatch: Record<string, any> = {
        lastDailyBingoDate: roundDateStr,
        lastDailyBingoNumber: requestedNumber,
      };
      if (inputRealName && inputRealName !== userData.realName) {
        userPatch.realName = inputRealName;
      }
      if (inputPhone && inputPhone !== userData.phone) {
        userPatch.phone = inputPhone;
      }
      tx.update(userRef, userPatch);

      return {
        number: requestedNumber,
        displayName,
        memberCode,
        pickedAtMs,
        pickedCount: Object.keys(picks).length,
      };
    });

    return NextResponse.json({
      success: true,
      dateStr: roundDateStr,
      ...txResult,
    });
  } catch (err: any) {
    console.error('[POST /api/daily-bingo/pick] error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || '選號失敗，請稍後再試。' },
      { status: 400 }
    );
  }
}
