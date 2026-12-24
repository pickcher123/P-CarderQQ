/**
 * 統一會員編號格式化與解析工具（前後台共用）
 * - 資料庫欄位：
 *   - memberNumber: number（永久遞增整數，如 1, 2, 3...，刪帳號亦不重用不跳號）
 *   - memberNo: string（標準顯示碼，如 "PC-0001"）
 */

export const MEMBER_CODE_PREFIX = 'PC-';
export const MEMBER_NUMBER_PAD_LENGTH = 4;

/** 判斷是否為合法正整數會員序號 */
export function isValidMemberNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val > 0;
}

/** 將序號格式化為後台／簡短格式：#0001（超過 9999 自動擴位 #10000） */
export function formatMemberHash(num?: number | null): string {
  if (!isValidMemberNumber(num)) return '-';
  return `#${String(num).padStart(MEMBER_NUMBER_PAD_LENGTH, '0')}`;
}

/** 將序號格式化為全站統一會員編號：PC-0001（超過 9999 自動擴位 PC-10000） */
export function formatMemberCode(num?: number | null): string {
  if (!isValidMemberNumber(num)) return '';
  return `${MEMBER_CODE_PREFIX}${String(num).padStart(MEMBER_NUMBER_PAD_LENGTH, '0')}`;
}

/** 從字串（如 "PC-0001"、"#0001"、"0001"、"12"）反解正整數序號 */
export function parseMemberNumberFromString(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = String(raw).trim().toUpperCase();
  const match = trimmed.match(/^(?:PC-|#)?0*([1-9]\d*)$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** 由會員資料物件安全取得永久整數序號 */
export function extractMemberNumber(
  data?: {
    memberNumber?: unknown;
    memberNo?: unknown;
    memberCode?: unknown;
  } | null
): number | null {
  if (!data) return null;
  if (isValidMemberNumber(data.memberNumber)) {
    return data.memberNumber;
  }
  if (typeof data.memberNumber === 'string') {
    const parsed = parseMemberNumberFromString(data.memberNumber);
    if (parsed) return parsed;
  }
  if (typeof data.memberNo === 'string') {
    const parsed = parseMemberNumberFromString(data.memberNo);
    if (parsed) return parsed;
  }
  if (typeof data.memberCode === 'string') {
    const parsed = parseMemberNumberFromString(data.memberCode);
    if (parsed) return parsed;
  }
  return null;
}

/** 由會員資料物件安全取得標準顯示編號（優先 memberNo，其次由 memberNumber 格式化） */
export function extractMemberCode(
  data?: {
    memberNumber?: unknown;
    memberNo?: unknown;
    memberCode?: unknown;
  } | null
): string {
  if (!data) return '';
  const num = extractMemberNumber(data);
  if (num) return formatMemberCode(num);
  const raw = String(data.memberNo || data.memberCode || '').trim().toUpperCase();
  return raw;
}
