import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  normalizeDailyBingoConfig,
  resolveDailyBingoSchedule,
  shiftTaiwanDateStr,
  type DailyBingoConfig,
  type DailyBingoWinnerRecord,
} from '@/lib/daily-bingo';
import { pushLineMessages } from '@/lib/line';

export type DailyDrawNotifySlot = 'countdown' | 'result' | 'open';

export interface DailyDrawDigestPayload {
  slot: DailyDrawNotifySlot;
  roundDateStr: string;
  adminBubble: string;
  groupBubble: string;
  stats: {
    pickedCount: number;
    totalNumbers: number;
    remainingNumbers: number;
    vipChestOpenedToday: number;
    activePoolCount: number;
    matchedWinnersCount?: number;
    totalDiamondsIssued?: number;
  };
}

export interface SendOwnerDigestResult {
  sent: boolean;
  skippedReason?: string;
  digest: DailyDrawDigestPayload;
}

function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    'https://p-carder.com'
  ).replace(/\/+$/, '');
}

function formatPrizeSummaryLine(config: DailyBingoConfig): string {
  return config.prizes
    .map((p) => `${p.tierName} ${p.diamonds.toLocaleString()} 鑽×${p.count}`)
    .join('｜');
}

function padNum(n: number): string {
  return String(n).padStart(3, '0');
}

export async function buildOwnerDailyDrawDigest(
  slot: DailyDrawNotifySlot,
  opts?: {
    roundDateStr?: string;
    drawResult?: {
      dateStr: string;
      winners: DailyBingoWinnerRecord[];
      matchedWinnersCount: number;
      totalDiamondsIssued: number;
      drawSeedHash: string;
    };
  }
): Promise<DailyDrawDigestPayload> {
  const db = getAdminDb();
  const siteUrl = getSiteUrl();

  let config: DailyBingoConfig = normalizeDailyBingoConfig(null);
  if (db) {
    const cfgSnap = await db.doc('systemConfig/dailyBingo').get().catch(() => null);
    if (cfgSnap?.exists) {
      config = normalizeDailyBingoConfig(cfgSnap.data() as Partial<DailyBingoConfig>);
    }
  }

  const schedule = resolveDailyBingoSchedule(config);
  const { tw } = schedule;

  // 依據時段推算正確目標期別：
  // - countdown (20:00)：當下進行中的期別（通常為今日 D）
  // - result (21:00 開獎後)：若已過 22:00 跨入明日搶號，查開獎榜單預設回抓今日 D；否則用 roundDateStr
  // - open (22:00 開搶)：跨日模式在 22:00 後 roundDateStr 已是明日 D+1；若站長在 22:00 前先預覽，則以 D+1 預覽下一期
  let roundDateStr = opts?.roundDateStr?.trim() || '';
  if (!roundDateStr) {
    if (opts?.drawResult?.dateStr) {
      roundDateStr = opts.drawResult.dateStr;
    } else if (slot === 'result') {
      roundDateStr = tw.dateStr;
    } else if (slot === 'open') {
      roundDateStr =
        schedule.isOvernightOpen && tw.totalMinutes < config.openHour * 60 + config.openMinute
          ? shiftTaiwanDateStr(tw.dateStr, 1)
          : schedule.roundDateStr;
    } else {
      roundDateStr = schedule.roundDateStr;
    }
  }

  let pickedCount = 0;
  let totalNumbers = config.totalNumbers;
  let roundStatus = 'open';
  let winners: DailyBingoWinnerRecord[] = opts?.drawResult?.winners || [];
  let drawSeedHash = opts?.drawResult?.drawSeedHash || '';
  let vipChestOpenedToday = 0;
  let activePools: Array<{ name: string; remaining: number; total: number }> = [];

  if (db) {
    const [roundSnap, vipChestSnap, poolsSnap] = await Promise.all([
      db.collection('dailyBingoRounds').doc(roundDateStr).get().catch(() => null),
      db
        .collection('users')
        .where('lastVipChestDate', '==', tw.dateStr)
        .select('lastVipChestDate')
        .limit(500)
        .get()
        .catch(() => null),
      db
        .collection('cardPools')
        .where('isActive', '==', true)
        .select('name', 'remainingPacks', 'totalPacks', 'status')
        .limit(20)
        .get()
        .catch(() => null),
    ]);

    if (roundSnap?.exists) {
      const rd = roundSnap.data() || {};
      const picksMap = rd.picks && typeof rd.picks === 'object' ? rd.picks : {};
      pickedCount = Object.keys(picksMap).length;
      if (Number(rd.totalNumbers) > 0) totalNumbers = Number(rd.totalNumbers);
      if (rd.status) roundStatus = String(rd.status);
      if (winners.length === 0 && Array.isArray(rd.winners)) {
        winners = rd.winners as DailyBingoWinnerRecord[];
      }
      if (!drawSeedHash && typeof rd.drawSeedHash === 'string') {
        drawSeedHash = rd.drawSeedHash;
      }
    }

    vipChestOpenedToday = vipChestSnap?.size ?? 0;

    if (poolsSnap) {
      activePools = poolsSnap.docs
        .map((d) => {
          const data = d.data() || {};
          if (String(data.status || '').toLowerCase() === 'ended') return null;
          return {
            name: String(data.name || '精選卡池'),
            remaining: Number(data.remainingPacks ?? 0),
            total: Number(data.totalPacks ?? 0),
          };
        })
        .filter((p): p is { name: string; remaining: number; total: number } => Boolean(p))
        .sort((a, b) => a.remaining - b.remaining);
    }
  }

  const remainingNumbers = Math.max(0, totalNumbers - pickedCount);
  const prizeLine = formatPrizeSummaryLine(config);
  const totalPrizePool = config.prizes.reduce((sum, p) => sum + p.diamonds * p.count, 0);
  const totalPrizeSlots = config.prizes.reduce((sum, p) => sum + p.count, 0);
  const hotPoolLines =
    activePools.length > 0
      ? activePools
          .slice(0, 3)
          .map((p) => `  • ${p.name}：剩 ${p.remaining}${p.total > 0 ? `/${p.total}` : ''} 包`)
          .join('\n')
      : '  • 目前無進行中一番賞池（許願自組卡包 24H 開放）';

  // === SLOT 1: 20:00 倒數催票 ===
  if (slot === 'countdown') {
    const minutesToCutoff = Math.max(
      0,
      config.drawHour * 60 + config.drawMinute - config.cutoffMinutesBeforeDraw - tw.totalMinutes
    );
    const countdownHint =
      minutesToCutoff > 0 && minutesToCutoff <= 180
        ? `距離今晚 ${schedule.cutoffTimeLabel} 截單只剩最後 ${minutesToCutoff} 分鐘！`
        : `今晚 ${schedule.cutoffTimeLabel} 準時截單、${schedule.drawTimeLabel} 開獎！`;

    const adminBubble =
      `📊【站長內部快報｜20:00 倒數催票】\n` +
      `• 期別：${roundDateStr}\n` +
      `• 已搶號：${pickedCount} / ${totalNumbers} 人（尚餘 ${remainingNumbers} 號）\n` +
      `• 今日已開 VIP 寶箱：${vipChestOpenedToday} 位\n` +
      `• 進行中卡池（${activePools.length} 池）：\n${hotPoolLines}\n\n` +
      `👇 下一則氣泡為「純淨群組轉貼文案」，長按複製即可直接 PO 群組！`;

    const groupBubble =
      `⏰【P+Carder 每日免費 Bingo 最後倒數！】\n` +
      `${countdownHint}\n\n` +
      `🎯 本期已選：${pickedCount} / ${totalNumbers} 號（還有 ${remainingNumbers} 個幸運號碼可免費選！）\n` +
      `💎 今晚獎池（總值 ${totalPrizePool.toLocaleString()} 鑽）：\n` +
      `${prizeLine}\n` +
      `🎁 順便提醒：近 5 日儲值達標 VIP 會員，今日 23:59 前別忘了領取「VIP 每日免費寶箱」！\n\n` +
      `👉 立即免費搶號：${siteUrl}\n` +
      `※ 今晚 ${schedule.drawTimeLabel} 密碼學準時開獎，中獎鑽石自動入帳！`;

    return {
      slot,
      roundDateStr,
      adminBubble,
      groupBubble,
      stats: {
        pickedCount,
        totalNumbers,
        remainingNumbers,
        vipChestOpenedToday,
        activePoolCount: activePools.length,
      },
    };
  }

  // === SLOT 2: 21:00 開獎榜單自動推 ===
  if (slot === 'result') {
    const matchedWinners = winners.filter((w) => Boolean(w.uid));
    const matchedWinnersCount = opts?.drawResult?.matchedWinnersCount ?? matchedWinners.length;
    const totalDiamondsIssued =
      opts?.drawResult?.totalDiamondsIssued ??
      matchedWinners.reduce((sum, w) => sum + Number(w.diamonds || 0), 0);

    // 依獎項分組整理乾淨榜單
    const tierOrder = Array.from(new Set(winners.map((w) => `${w.tierName}|${w.diamonds}`)));
    const winnerLines: string[] = [];

    for (const key of tierOrder) {
      const [tierName, diamondsStr] = key.split('|');
      const tierWinners = winners.filter(
        (w) => w.tierName === tierName && String(w.diamonds) === diamondsStr
      );
      const hitEntries = tierWinners.filter((w) => Boolean(w.uid));
      const allNums = tierWinners.map((w) => `#${padNum(w.number)}`).join('、');

      if (hitEntries.length > 0) {
        const hitText = hitEntries
          .map(
            (w) =>
              `#${padNum(w.number)} ${w.displayName || '幸運藏家'}${w.memberCode ? ` (${w.memberCode})` : ''}`
          )
          .join('、');
        winnerLines.push(`🏆 ${tierName}（${Number(diamondsStr).toLocaleString()} 鑽）：${hitText}`);
      } else {
        winnerLines.push(`• ${tierName}（${Number(diamondsStr).toLocaleString()} 鑽）：開出 ${allNums}（無人選中）`);
      }
    }

    const adminBubble =
      `📣【站長內部快報｜21:00 開獎完成】\n` +
      `• 期別：${roundDateStr}（狀態：${roundStatus === 'drawn' || winners.length > 0 ? '已開獎' : '尚未開獎'}）\n` +
      `• 本期參與人數：${pickedCount} / ${totalNumbers}\n` +
      `• 中獎人數：${matchedWinnersCount} / ${totalPrizeSlots} 名額\n` +
      `• 本期實發鑽石：${totalDiamondsIssued.toLocaleString()} 鑽\n` +
      (drawSeedHash ? `• 公平雜湊：${drawSeedHash.slice(0, 16)}...\n` : '') +
      `• 下一期開放時間：今晚 ${schedule.openTimeLabel}\n\n` +
      `👇 下一則氣泡為「純淨群組轉貼開獎榜單」，長按複製即可直接 PO 群組！`;

    const groupBubble =
      winners.length > 0
        ? `🎉【P+Carder 每日免費 Bingo 開獎出爐！】\n` +
          `📅 期別：${roundDateStr}｜參與人數：${pickedCount} 人\n\n` +
          `${winnerLines.join('\n')}\n\n` +
          (matchedWinnersCount > 0
            ? `💎 本期共 ${matchedWinnersCount} 位幸運得主，合計派發 ${totalDiamondsIssued.toLocaleString()} 鑽石（已自動匯入帳戶！）\n`
            : `💎 本期開獎號碼尚未被選中，下一期中獎機會依然滿滿！\n`) +
          `🔥 今晚 ${schedule.openTimeLabel} 準時開放「明日免費 Bingo」搶號，記得搶佔幸運號碼！\n` +
          `👉 查看詳情：${siteUrl}`
        : `📣【P+Carder 每日免費 Bingo】\n` +
          `📅 期別：${roundDateStr} 尚未完成開獎，請於 ${schedule.drawTimeLabel} 後前往官網查看開獎結果！\n` +
          `👉 ${siteUrl}`;

    return {
      slot,
      roundDateStr,
      adminBubble,
      groupBubble,
      stats: {
        pickedCount,
        totalNumbers,
        remainingNumbers,
        vipChestOpenedToday,
        activePoolCount: activePools.length,
        matchedWinnersCount,
        totalDiamondsIssued,
      },
    };
  }

  // === SLOT 3: 22:00 新一期開搶 ===
  const adminBubble =
    `🚀【站長內部快報｜22:00 新一期開搶】\n` +
    `• 新一期別：${roundDateStr}\n` +
    `• 目前已搶：${pickedCount} / ${totalNumbers} 號（尚餘 ${remainingNumbers} 號）\n` +
    `• 今日已開 VIP 寶箱：${vipChestOpenedToday} 位\n` +
    `• 進行中卡池（${activePools.length} 池）：\n${hotPoolLines}\n\n` +
    `👇 下一則氣泡為「純淨群組轉貼開搶文案」，長按複製即可直接 PO 群組！`;

  const groupBubble =
    `🔥【P+Carder 新一期每日免費 Bingo 開搶啦！】\n` +
    `📅 期別：${roundDateStr}｜號碼區間：001 ～ ${padNum(totalNumbers)} 號\n` +
    `💎 本期獎項（總值 ${totalPrizePool.toLocaleString()} 鑽）：\n` +
    `${prizeLine}\n\n` +
    `✅ 登入會員完成實名手機設定，即可免費選 1 個幸運號碼！\n` +
    `⏰ 搶號截止：明日 ${schedule.cutoffTimeLabel}｜準時開獎：明日 ${schedule.drawTimeLabel}\n` +
    `🎁 同步提醒：VIP 每日免費寶箱每日 00:00 重置，達標會員記得天天領！\n\n` +
    `👉 搶頭香選幸運號：${siteUrl}`;

  return {
    slot,
    roundDateStr,
    adminBubble,
    groupBubble,
    stats: {
      pickedCount,
      totalNumbers,
      remainingNumbers,
      vipChestOpenedToday,
      activePoolCount: activePools.length,
    },
  };
}

export async function sendOwnerDailyDrawDigest(
  slot: DailyDrawNotifySlot,
  opts?: {
    roundDateStr?: string;
    force?: boolean;
    dryRun?: boolean;
    triggeredBy?: 'cron' | 'auto_draw' | 'admin';
    drawResult?: {
      dateStr: string;
      winners: DailyBingoWinnerRecord[];
      matchedWinnersCount: number;
      totalDiamondsIssued: number;
      drawSeedHash: string;
    };
  }
): Promise<SendOwnerDigestResult> {
  const digest = await buildOwnerDailyDrawDigest(slot, {
    roundDateStr: opts?.roundDateStr,
    drawResult: opts?.drawResult,
  });

  if (opts?.dryRun) {
    return { sent: false, skippedReason: 'dry_run', digest };
  }

  const ownerId = process.env.LINE_OWNER_ID?.trim() || '';
  if (!ownerId) {
    return { sent: false, skippedReason: 'missing_line_owner_id', digest };
  }

  const db = getAdminDb();
  const lockDocId = `${digest.roundDateStr}_${slot}`;

  // 冪等防重發保護（除非管理員手動 force 測試）
  if (db && !opts?.force) {
    const lockRef = db.collection('dailyDrawNotifyLogs').doc(lockDocId);
    const acquired = await db
      .runTransaction(async (tx) => {
        const snap = await tx.get(lockRef);
        if (snap.exists && snap.data()?.status === 'sent') {
          return false;
        }
        tx.set(
          lockRef,
          {
            slot,
            roundDateStr: digest.roundDateStr,
            status: 'sending',
            triggeredBy: opts?.triggeredBy || 'cron',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        return true;
      })
      .catch(() => true);

    if (!acquired) {
      return { sent: false, skippedReason: 'already_sent_for_round', digest };
    }
  }

  const ok = await pushLineMessages(ownerId, [digest.adminBubble, digest.groupBubble]);

  if (db) {
    void db
      .collection('dailyDrawNotifyLogs')
      .doc(lockDocId)
      .set(
        {
          slot,
          roundDateStr: digest.roundDateStr,
          status: ok ? 'sent' : 'failed',
          triggeredBy: opts?.triggeredBy || 'cron',
          force: Boolean(opts?.force),
          stats: digest.stats,
          sentAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .catch(() => {});
  }

  return {
    sent: ok,
    skippedReason: ok ? undefined : 'line_push_failed',
    digest,
  };
}
