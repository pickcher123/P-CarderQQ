import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
  normalizeDailyBingoConfig,
  type DailyBingoConfig,
  type DailyBingoWinnerRecord,
} from './daily-bingo';
import { sendOwnerDailyDrawDigest } from './daily-draw-owner-notify';

export interface BingoPickStored {
  uid: string;
  displayName: string;
  memberCode: string;
  phoneHash: string;
  pickedAtMs: number;
}

export interface ExecuteBingoDrawResult {
  alreadyDrawn: boolean;
  dateStr: string;
  winners: DailyBingoWinnerRecord[];
  matchedWinnersCount: number;
  totalDiamondsIssued: number;
  drawSeedHash: string;
}

/**
 * 以密碼學亂數（crypto.randomInt）執行指定日期的每日 Bingo 開獎並自動發放鑽石：
 * - 不論參加人數多少，皆從 1 ~ totalNumbers（預設 200）不重複抽出所有獎項名額
 * - 每個號碼機率固定為 1/200，沒人選到的號碼自然流局（uid = null）
 * - 全程於 Firestore Transaction 內鎖定狀態，保證冪等、絕不重複派獎
 */
export async function executeDailyBingoDraw(
  db: Firestore,
  dateStr: string,
  drawnBy: 'cron' | 'auto' | 'admin'
): Promise<ExecuteBingoDrawResult> {
  const configSnap = await db.doc('systemConfig/dailyBingo').get();
  const config: DailyBingoConfig = normalizeDailyBingoConfig(
    configSnap.exists ? (configSnap.data() as Partial<DailyBingoConfig>) : null
  );

  const roundRef = db.collection('dailyBingoRounds').doc(dateStr);

  // 產生密碼學開獎種子與 SHA-256 公平雜湊
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const drawSeedHash = crypto
    .createHash('sha256')
    .update(`${dateStr}:${serverSeed}:${config.totalNumbers}`)
    .digest('hex');

  const txResult = await db.runTransaction(async (tx) => {
    const roundSnap = await tx.get(roundRef);
    const roundData = roundSnap.exists ? (roundSnap.data() || {}) : {};

    if (roundData.status === 'drawn' && Array.isArray(roundData.winners)) {
      const existingWinners = roundData.winners as DailyBingoWinnerRecord[];
      return {
        alreadyDrawn: true,
        dateStr,
        winners: existingWinners,
        matchedWinnersCount: existingWinners.filter((w) => Boolean(w.uid)).length,
        totalDiamondsIssued: existingWinners.reduce((s, w) => s + (w.uid ? w.diamonds : 0), 0),
        drawSeedHash: String(roundData.drawSeedHash || ''),
      };
    }

    const picksMap: Record<string, BingoPickStored> =
      roundData.picks && typeof roundData.picks === 'object' ? roundData.picks : {};
    const maxPickedNumber = Object.keys(picksMap).reduce((mx, k) => {
      const n = Number(k);
      return Number.isFinite(n) && n > mx ? n : mx;
    }, 0);
    // 開獎時以最新後台號碼總數為準（且保證涵蓋所有已選走的最大號碼）
    const totalNumbers = Math.max(config.totalNumbers, maxPickedNumber);

    // 建立 1 ~ totalNumbers 號球池並以 CSPRNG Fisher-Yates 洗牌抽出所有獎項名額
    const totalNeeded = config.prizes.reduce((sum, p) => sum + p.count, 0);
    const pool = Array.from({ length: totalNumbers }, (_, idx) => idx + 1);
    const drawnNumbers: number[] = [];

    for (let i = 0; i < Math.min(totalNeeded, pool.length); i++) {
      const pickIdx = i + crypto.randomInt(pool.length - i);
      const tmp = pool[i];
      pool[i] = pool[pickIdx];
      pool[pickIdx] = tmp;
      drawnNumbers.push(pool[i]);
    }

    const winners: DailyBingoWinnerRecord[] = [];
    let cursor = 0;
    for (const tier of config.prizes) {
      for (let c = 0; c < tier.count && cursor < drawnNumbers.length; c++) {
        const winNum = drawnNumbers[cursor++];
        const picked = picksMap[String(winNum)] || null;
        winners.push({
          number: winNum,
          tierId: tier.id,
          tierName: tier.tierName,
          diamonds: tier.diamonds,
          uid: picked?.uid || null,
          displayName: picked?.displayName || null,
          memberCode: picked?.memberCode || null,
        });
      }
    }

    // 預先讀取所有中獎會員文件（遵守 Firestore 先讀後寫規範）
    const matchedWinners = winners.filter((w) => Boolean(w.uid));
    const uniqueWinnerUids = Array.from(new Set(matchedWinners.map((w) => w.uid!)));
    const userSnaps =
      uniqueWinnerUids.length > 0
        ? await Promise.all(uniqueWinnerUids.map((uid) => tx.get(db.collection('users').doc(uid))))
        : [];
    const existingUidSet = new Set<string>();
    userSnaps.forEach((s) => {
      if (s.exists) existingUidSet.add(s.id);
    });

    // 寫入本期開獎結果
    tx.set(
      roundRef,
      {
        dateStr,
        status: 'drawn',
        totalNumbers,
        prizesSnapshot: config.prizes,
        picks: picksMap,
        userPicks: roundData.userPicks || {},
        phoneHashes: roundData.phoneHashes || {},
        winners,
        drawSeedHash,
        drawnBy,
        drawnAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // 自動派發鑽石與建立交易紀錄
    let totalDiamondsIssued = 0;
    let validMatchedCount = 0;
    for (const w of matchedWinners) {
      if (!w.uid || !existingUidSet.has(w.uid)) continue;
      validMatchedCount++;
      totalDiamondsIssued += w.diamonds;

      const userRef = db.collection('users').doc(w.uid);
      tx.update(userRef, {
        points: FieldValue.increment(w.diamonds),
        lastDailyBingoWinDate: dateStr,
        lastDailyBingoWinDiamonds: w.diamonds,
      });

      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        userId: w.uid,
        transactionType: 'Reward',
        section: 'daily-bingo',
        currency: 'diamond',
        amount: w.diamonds,
        details: `每日 Bingo (${dateStr}) 第 ${w.number} 號中【${w.tierName}】獲得 ${w.diamonds.toLocaleString()} 鑽石`,
        serverVerified: true,
        bingoDate: dateStr,
        bingoNumber: w.number,
        bingoTier: w.tierName,
        drawSeedHash,
        transactionDate: FieldValue.serverTimestamp(),
      });
    }

    return {
      alreadyDrawn: false,
      dateStr,
      winners,
      matchedWinnersCount: validMatchedCount,
      totalDiamondsIssued,
      drawSeedHash,
    };
  });

  // 開獎成功後自動推送「21:00 開獎榜單雙氣泡」給 LINE 站長（失敗不影響開獎交易結果）
  if (!txResult.alreadyDrawn) {
    try {
      await sendOwnerDailyDrawDigest('result', {
        roundDateStr: dateStr,
        triggeredBy: 'auto_draw',
        drawResult: txResult,
      });
    } catch (notifyErr) {
      console.warn('[daily-bingo-server] Failed to auto-push LINE owner draw result:', notifyErr);
    }
  }

  return txResult;
}
