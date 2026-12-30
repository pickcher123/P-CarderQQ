/**
 * 後台庫存對帳單一真相來源（Client / Server 共用）：
 * 確保「全部卡片資產庫 = 進行中一番賞卡池 + 自選卡池（排除一番賞佔用） + 未分配在庫卡」，
 * 徹底消除跨池重複計數與已結束舊卡池殘留計數。
 */

function toEpochSec(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 1e12 ? Math.floor(val / 1000) : Math.floor(val);
  }
  if (typeof val?.seconds === 'number' && Number.isFinite(val.seconds)) {
    return Math.floor(val.seconds);
  }
  if (typeof val?.toMillis === 'function') {
    return Math.floor(val.toMillis() / 1000);
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Math.floor(val.getTime() / 1000);
  }
  return null;
}

export function isCardUnsold(card: Record<string, any> | null | undefined): boolean {
  if (!card) return false;
  return !card.isSold && String(card.status || '').toLowerCase() !== 'sold';
}

export function getCardDisplayValue(card: Record<string, any> | null | undefined): number {
  if (!card) return 0;
  const raw = card.sellPrice ?? card.price ?? card.value ?? 0;
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/**
 * 收集目前「上架中、未結束、未過期、且尚有剩餘包數」之一番賞卡池所佔用的卡片 ID。
 * 判定規則與 `fetchActiveDrawPoolCardIds`（前台自選池防重引擎）保持 100% 一致。
 */
export function getActiveDrawPoolCardIds(
  cardPools: Array<Record<string, any>> | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): Set<string> {
  const occupied = new Set<string>();
  if (!Array.isArray(cardPools)) return occupied;

  for (const p of cardPools) {
    if (!p) continue;
    if (p.isActive === false) continue;
    const st = String(p.status || '').toLowerCase();
    if (st === 'draft' || st === 'ended' || st === 'sold_out' || st === 'archived') continue;

    const expSec = toEpochSec(p.expiresAt);
    if (expSec !== null && expSec <= nowSec) continue;

    const remaining =
      typeof p.remainingPacks === 'number' && Number.isFinite(p.remainingPacks)
        ? p.remainingPacks
        : Array.isArray(p.cards)
          ? p.cards.reduce((s: number, c: any) => s + Math.max(0, Number(c?.quantity || 0)), 0)
          : 0;
    if (remaining <= 0) continue;

    if (Array.isArray(p.cards)) {
      for (const entry of p.cards) {
        const cid = String(entry?.cardId || '').trim();
        if (cid) occupied.add(cid);
      }
    }
    if (Array.isArray(p.kujiTickets)) {
      for (const t of p.kujiTickets) {
        const cid = String(t?.cardId || '').trim();
        if (cid && !t.isDrawn) occupied.add(cid);
      }
    }
    const lastId = String(p.lastPrizeCardId || '').trim();
    if (lastId && !p.lastPrizeClaimed) {
      occupied.add(lastId);
    }
  }

  return occupied;
}
