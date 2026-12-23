export interface DailyBingoPrizeTier {
  id: string;
  tierName: string;
  diamonds: number;
  count: number;
}

export interface DailyBingoConfig {
  enabled: boolean;
  totalNumbers: number;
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
    Math.min(23, Number.isFinite(Number(raw?.drawHour)) ? Math.floor(Number(raw?.drawHour)) : 21)
  );
  const drawMinute = Math.max(
    0,
    Math.min(59, Number.isFinite(Number(raw?.drawMinute)) ? Math.floor(Number(raw?.drawMinute)) : 0)
  );
  const cutoffMinutesBeforeDraw = Math.max(
    0,
    Math.min(
      60,
      Number.isFinite(Number(raw?.cutoffMinutesBeforeDraw))
        ? Math.floor(Number(raw?.cutoffMinutesBeforeDraw))
        : 5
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

/** 驗證台灣手機／電話格式並正規化數字 */
export function normalizeTaiwanPhone(raw?: string | null): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function isValidBingoPhone(raw?: string | null): boolean {
  const digits = normalizeTaiwanPhone(raw);
  return digits.length >= 9 && digits.length <= 12;
}

export function formatDrawTimeLabel(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
