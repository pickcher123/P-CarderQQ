export interface DailyBingoPrizeTier {
  id: string;
  tierName: string;
  diamonds: number;
  count: number;
}

export interface DailyBingoConfig {
  enabled: boolean;
  totalNumbers: number;
  openHour: number;
  openMinute: number;
  drawHour: number;
  drawMinute: number;
  cutoffMinutesBeforeDraw: number;
  requireNameAndPhone: boolean;
  prizes: DailyBingoPrizeTier[];
}

export interface DailyBingoPickPublic {
  number: number;
  displayName: string;
  memberCode: string;
  pickedAtMs: number;
}

export interface DailyBingoWinnerRecord {
  number: number;
  tierId: string;
  tierName: string;
  diamonds: number;
  uid: string | null;
  displayName: string | null;
  memberCode: string | null;
}

export const DEFAULT_DAILY_BINGO_PRIZES: DailyBingoPrizeTier[] = [
  { id: 'grand', tierName: '頭獎', diamonds: 300, count: 1 },
  { id: 'second', tierName: '二獎', diamonds: 200, count: 2 },
  { id: 'third', tierName: '三獎', diamonds: 100, count: 4 },
  { id: 'fourth', tierName: '四獎', diamonds: 50, count: 8 },
];

export const DEFAULT_DAILY_BINGO_CONFIG: DailyBingoConfig = {
  enabled: true,
  totalNumbers: 200,
  openHour: 22,
  openMinute: 0,
  drawHour: 21,
  drawMinute: 0,
  cutoffMinutesBeforeDraw: 5,
  requireNameAndPhone: true,
  prizes: DEFAULT_DAILY_BINGO_PRIZES,
};

export function normalizeDailyBingoConfig(raw?: Partial<DailyBingoConfig> | null): DailyBingoConfig {
  const totalNumbers = Math.max(
    20,
    Math.min(500, Math.floor(Number(raw?.totalNumbers) || DEFAULT_DAILY_BINGO_CONFIG.totalNumbers))
  );
  const drawHour = Math.max(
    0,
    Math.min(
      23,
      raw?.drawHour !== undefined && raw?.drawHour !== null && Number.isFinite(Number(raw.drawHour))
        ? Math.floor(Number(raw.drawHour))
        : DEFAULT_DAILY_BINGO_CONFIG.drawHour
    )
  );
  const drawMinute = Math.max(
    0,
    Math.min(
      59,
      raw?.drawMinute !== undefined && raw?.drawMinute !== null && Number.isFinite(Number(raw.drawMinute))
        ? Math.floor(Number(raw.drawMinute))
        : DEFAULT_DAILY_BINGO_CONFIG.drawMinute
    )
  );
  let openHour = Math.max(
    0,
    Math.min(
      23,
      raw?.openHour !== undefined && raw?.openHour !== null && Number.isFinite(Number(raw.openHour))
        ? Math.floor(Number(raw.openHour))
        : DEFAULT_DAILY_BINGO_CONFIG.openHour
    )
  );
  let openMinute = Math.max(
    0,
    Math.min(
      59,
      raw?.openMinute !== undefined && raw?.openMinute !== null && Number.isFinite(Number(raw.openMinute))
        ? Math.floor(Number(raw.openMinute))
        : DEFAULT_DAILY_BINGO_CONFIG.openMinute
    )
  );
  // 支援同日開放（open < draw）與開獎後跨日開放（例如 21:00 開獎、22:00 開放明日搶號）；僅避免與開獎時刻完全重疊
  if (openHour * 60 + openMinute === drawHour * 60 + drawMinute) {
    openHour = (drawHour + 1) % 24;
    openMinute = drawMinute;
  }
  const cutoffMinutesBeforeDraw = Math.max(
    0,
    Math.min(
      60,
      raw?.cutoffMinutesBeforeDraw !== undefined &&
      raw?.cutoffMinutesBeforeDraw !== null &&
      Number.isFinite(Number(raw.cutoffMinutesBeforeDraw))
        ? Math.floor(Number(raw.cutoffMinutesBeforeDraw))
        : DEFAULT_DAILY_BINGO_CONFIG.cutoffMinutesBeforeDraw
    )
  );

  let prizes: DailyBingoPrizeTier[] = [];
  if (Array.isArray(raw?.prizes) && raw.prizes.length > 0) {
    prizes = raw.prizes
      .map((p, idx) => ({
        id: String(p?.id || `tier_${idx + 1}`).trim(),
        tierName: String(p?.tierName || `獎項 ${idx + 1}`).trim(),
        diamonds: Math.max(1, Math.floor(Number(p?.diamonds) || 0)),
        count: Math.max(1, Math.floor(Number(p?.count) || 1)),
      }))
      .filter((p) => p.diamonds > 0 && p.count > 0);
  }
  if (prizes.length === 0) {
    prizes = DEFAULT_DAILY_BINGO_PRIZES.map((p) => ({ ...p }));
  }

  // 確保總中獎名額不超過號碼總數
  let totalSlots = 0;
  prizes = prizes.map((p) => {
    const remaining = Math.max(0, totalNumbers - totalSlots);
    const clampedCount = Math.min(p.count, remaining);
    totalSlots += clampedCount;
    return { ...p, count: clampedCount };
  }).filter((p) => p.count > 0);

  return {
    enabled: raw?.enabled !== false,
    totalNumbers,
    openHour,
    openMinute,
    drawHour,
    drawMinute,
    cutoffMinutesBeforeDraw,
    requireNameAndPhone: raw?.requireNameAndPhone !== false,
    prizes,
  };
}

/** 取得台灣時間（UTC+8）目前日期與時分秒 */
export function getTaiwanTimeParts(now: Date = new Date()): {
  dateStr: string;
  hour: number;
  minute: number;
  second: number;
  totalMinutes: number;
  timestampMs: number;
} {
  const twMs = now.getTime() + 8 * 60 * 60 * 1000;
  const tw = new Date(twMs);
  const yyyy = tw.getUTCFullYear();
  const mm = String(tw.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(tw.getUTCDate()).padStart(2, '0');
  const hour = tw.getUTCHours();
  const minute = tw.getUTCMinutes();
  const second = tw.getUTCSeconds();
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    hour,
    minute,
    second,
    totalMinutes: hour * 60 + minute,
    timestampMs: now.getTime(),
  };
}

/** 格式化顯示玩家名稱（適度遮罩兼顧辨識度與隱私） */
export function maskBingoDisplayName(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '神秘藏家';
  const chars = Array.from(s);
  if (chars.length <= 1) return `${chars[0]}*`;
  if (chars.length === 2) return `${chars[0]}*`;
  if (chars.length <= 4) return `${chars[0]}*${chars[chars.length - 1]}`;
  return `${chars[0]}${chars[1]}**${chars[chars.length - 1]}`;
}

/** 產生易讀的會員編號（例如 PC-7A3F2） */
export function formatBingoMemberCode(uid?: string | null, memberNo?: string | null): string {
  if (memberNo && String(memberNo).trim()) {
    return String(memberNo).trim().toUpperCase();
  }
  const clean = String(uid || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (!clean) return 'PC-GUEST';
  return `PC-${clean.slice(-5)}`;
}

/** 驗證台灣手機／電話格式並正規化數字（統一將 +886 / 886 前綴正規化為 0 開頭，杜絕重複參賽） */
export function normalizeTaiwanPhone(raw?: string | null): string {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('886') && digits.length >= 11) {
    digits = '0' + digits.slice(3);
  }
  return digits;
}

export function isValidBingoPhone(raw?: string | null): boolean {
  const digits = normalizeTaiwanPhone(raw);
  return digits.length >= 9 && digits.length <= 12;
}

export function formatDrawTimeLabel(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** 將 YYYY-MM-DD 往前或往後推移指定天數（純 UTC 計算不受時區影響） */
export function shiftTaiwanDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map((n) => Number(n));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export interface DailyBingoScheduleInfo {
  tw: ReturnType<typeof getTaiwanTimeParts>;
  isOvernightOpen: boolean;
  roundDateStr: string;
  catchupDrawDateStr: string | null;
  shouldAutoDrawActiveRound: boolean;
  isBeforeOpen: boolean;
  isPastCutoff: boolean;
  openTimeLabel: string;
  drawTimeLabel: string;
  cutoffTimeLabel: string;
  nextOpenMinutesRemaining: number;
}

/**
 * 依據台灣時間與後台設定解析目前進行中的 Bingo 期別與狀態：
 * - 跨日模式（例如 21:00 開獎、22:00 開放搶號）：
 *   - 00:00 ~ 20:54：當日（D）期別開放選號中
 *   - 20:55 ~ 20:59：當日（D）期別截單鎖盤
 *   - 21:00 ~ 21:59：當日（D）期別開獎並展示中獎名單（等待 22:00 開放明日搶號）
 *   - 22:00 ~ 23:59：自動切換至明日（D+1）期別開放搶號（同時補檢當日 D 是否已開獎）
 * - 同日模式（例如 12:00 開放、21:00 開獎）：
 *   - 00:00 ~ 11:59：當日（D）尚未開放
 *   - 12:00 ~ 20:54：當日（D）開放選號
 *   - 20:55 ~ 20:59：當日（D）截單鎖盤
 *   - 21:00 ~ 23:59：當日（D）開獎並展示名單
 */
export function resolveDailyBingoSchedule(
  config: DailyBingoConfig,
  now: Date = new Date()
): DailyBingoScheduleInfo {
  const tw = getTaiwanTimeParts(now);
  const openTotalMinutes = config.openHour * 60 + config.openMinute;
  const drawTotalMinutes = config.drawHour * 60 + config.drawMinute;
  const cutoffTotalMinutes = Math.max(0, drawTotalMinutes - config.cutoffMinutesBeforeDraw);
  const isOvernightOpen = openTotalMinutes > drawTotalMinutes;

  const openTimeLabel = formatDrawTimeLabel(config.openHour, config.openMinute);
  const drawTimeLabel = formatDrawTimeLabel(config.drawHour, config.drawMinute);
  const cutoffTimeLabel = formatDrawTimeLabel(
    Math.floor(cutoffTotalMinutes / 60),
    cutoffTotalMinutes % 60
  );

  if (isOvernightOpen) {
    if (tw.totalMinutes >= openTotalMinutes) {
      // 22:00 ~ 23:59：已進入明日（D+1）新期別開放搶號
      return {
        tw,
        isOvernightOpen: true,
        roundDateStr: shiftTaiwanDateStr(tw.dateStr, 1),
        catchupDrawDateStr: tw.dateStr,
        shouldAutoDrawActiveRound: false,
        isBeforeOpen: false,
        isPastCutoff: false,
        openTimeLabel,
        drawTimeLabel,
        cutoffTimeLabel,
        nextOpenMinutesRemaining: 0,
      };
    }

    const isInPostDrawWait = tw.totalMinutes >= drawTotalMinutes;
    const isPastCutoff = tw.totalMinutes >= cutoffTotalMinutes;
    return {
      tw,
      isOvernightOpen: true,
      roundDateStr: tw.dateStr,
      catchupDrawDateStr: null,
      shouldAutoDrawActiveRound: isInPostDrawWait,
      isBeforeOpen: false,
      isPastCutoff,
      openTimeLabel,
      drawTimeLabel,
      cutoffTimeLabel,
      nextOpenMinutesRemaining: isInPostDrawWait ? Math.max(0, openTotalMinutes - tw.totalMinutes) : 0,
    };
  }

  // 同日模式（open < draw）
  const isBeforeOpen = tw.totalMinutes < openTotalMinutes;
  const isPastDraw = tw.totalMinutes >= drawTotalMinutes;
  const isPastCutoff = tw.totalMinutes >= cutoffTotalMinutes;
  return {
    tw,
    isOvernightOpen: false,
    roundDateStr: tw.dateStr,
    catchupDrawDateStr: null,
    shouldAutoDrawActiveRound: isPastDraw,
    isBeforeOpen,
    isPastCutoff,
    openTimeLabel,
    drawTimeLabel,
    cutoffTimeLabel,
    nextOpenMinutesRemaining: isBeforeOpen ? Math.max(0, openTotalMinutes - tw.totalMinutes) : 0,
  };
}
