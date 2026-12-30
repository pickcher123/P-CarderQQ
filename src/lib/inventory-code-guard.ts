import { collection, getDocs, query, where, type Firestore } from 'firebase/firestore';

export interface InventoryCodeEntryToCheck {
  code?: string | null;
  excludeDocId?: string;
  excludeCollection?: 'allCards' | 'privateVaultCards';
  label?: string;
}

export interface InventoryCodeConflict {
  code: string;
  kind: 'batch' | 'allCards' | 'privateVaultCards';
  conflictDocId?: string;
  conflictName: string;
  sourceLabel?: string;
}

export function normalizeInventoryCode(raw?: string | null): string {
  return String(raw || '').trim().toUpperCase();
}

export const INVENTORY_CODE_PAD_LENGTH = 4;

export const CATEGORY_TO_INVENTORY_PREFIX: Record<string, string> = {
  '籃球': 'BK',
  '棒球': 'BB',
  '足球': 'SC',
  '美足': 'FT',
  'Marvel': 'MR',
  'Disney': 'DS',
  '女優': 'AV',
  'TCG': 'TCG',
  '女孩卡': 'GL',
  '其他': 'OT',
};

/**
 * 依據卡片分類對應統一前綴：
 * 足球=SC、籃球=BK、棒球=BB、美足=FT、Marvel=MR、Disney=DS、女優=AV、TCG=TCG、女孩卡=GL、其他=OT
 */
export function resolveInventoryPrefix(category?: string | null): string {
  const raw = String(category || '').trim();
  if (!raw) return 'OT';
  if (CATEGORY_TO_INVENTORY_PREFIX[raw]) return CATEGORY_TO_INVENTORY_PREFIX[raw];
  const lower = raw.toLowerCase();
  if (/籃球|nba|basketball/.test(lower)) return 'BK';
  if (/棒球|mlb|npb|cpbl|baseball/.test(lower)) return 'BB';
  if (/美足|美式足球|nfl|american\s*football/.test(lower)) return 'FT';
  if (/足球|soccer|football|fifa|ucl/.test(lower)) return 'SC';
  if (/marvel|漫威|spider-?man|iron\s*man|avengers|x-?men/.test(lower)) return 'MR';
  if (/disney|迪士尼|pixar|皮克斯|lorcana/.test(lower)) return 'DS';
  if (/女優|av/.test(lower)) return 'AV';
  if (/tcg|寶可夢|pokemon|海賊王|one piece|遊戲王|yugioh|mtg/.test(lower)) return 'TCG';
  if (/女孩|啦啦隊|cheer/.test(lower)) return 'GL';
  return 'OT';
}

/** 判斷是否為系統自動編配的「分類前綴＋流水號」格式（例如 BK0001、SC0012、MR0001、FT0001、DS0001） */
export function isAutoSequentialInventoryCode(raw?: string | null): boolean {
  const code = normalizeInventoryCode(raw);
  if (!code) return false;
  return /^(BK|BB|SC|FT|MR|DS|AV|TCG|GL|OT)\d+$/.test(code);
}

/** 格式化為 4 碼補零流水號（如 BK0001～BK9999，滿萬自動順延 BK10000） */
export function formatSequentialInventoryCode(prefix: string, seq: number): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `${prefix}${String(safeSeq).padStart(INVENTORY_CODE_PAD_LENGTH, '0')}`;
}

/**
 * 依指定分類與既有全部編號（主卡庫＋私密卡庫＋同批），回傳下一個絕不重複的 4 碼流水號
 */
export function computeNextSequentialInventoryCode(
  category: string | null | undefined,
  existingCodes: Iterable<string>
): string {
  const prefix = resolveInventoryPrefix(category);
  const used = new Set<string>();
  const prefixRx = new RegExp(`^${prefix}(\\d+)$`);
  let maxSeq = 0;

  for (const raw of existingCodes) {
    const norm = normalizeInventoryCode(raw);
    if (!norm) continue;
    used.add(norm);
    const m = norm.match(prefixRx);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }

  let seq = maxSeq + 1;
  let candidate = formatSequentialInventoryCode(prefix, seq);
  while (used.has(candidate)) {
    seq += 1;
    candidate = formatSequentialInventoryCode(prefix, seq);
  }
  return candidate;
}

/**
 * 批次依分類自動分配絕不重複之 4 碼流水號（BK0001 / SC0001 / BB0001 / AV0001 / TCG0001 / GL0001 / OT0001）
 * - 保留使用者手填且未衝突的客製舊碼（如 1-1BO）
 * - 若原本為空白、與資料庫衝突、或系統自動碼與目前分類前綴不符，則自動重新取號
 */
export function computeNextSequentialInventoryCodes(
  items: Array<{ id: string; category?: string | null; inventoryCode?: string | null }>,
  existingCodes: Iterable<string>,
  options?: { forceReassignAutoCodes?: boolean }
): Map<string, string> {
  const used = new Set<string>();
  const maxByPrefix = new Map<string, number>();

  const register = (raw?: string | null) => {
    const norm = normalizeInventoryCode(raw);
    if (!norm) return;
    used.add(norm);
    const m = norm.match(/^(BK|BB|SC|FT|MR|DS|AV|TCG|GL|OT)(\d+)$/);
    if (m) {
      const p = m[1];
      const n = parseInt(m[2], 10);
      if (Number.isFinite(n)) {
        maxByPrefix.set(p, Math.max(maxByPrefix.get(p) || 0, n));
      }
    }
  };

  for (const c of existingCodes) register(c);

  const keptById = new Map<string, string>();
  const batchKept = new Set<string>();
  for (const item of items) {
    const norm = normalizeInventoryCode(item.inventoryCode);
    if (!norm) continue;
    const targetPrefix = resolveInventoryPrefix(item.category);
    const isAuto = isAutoSequentialInventoryCode(norm);
    const prefixMatches = new RegExp(`^${targetPrefix}\\d{${INVENTORY_CODE_PAD_LENGTH},}$`).test(norm);
    const shouldKeep =
      !used.has(norm) &&
      !batchKept.has(norm) &&
      (!isAuto || (!options?.forceReassignAutoCodes && prefixMatches));
    if (shouldKeep) {
      keptById.set(item.id, norm);
      batchKept.add(norm);
      register(norm);
    }
  }

  const result = new Map<string, string>();
  for (const item of items) {
    const kept = keptById.get(item.id);
    if (kept) {
      result.set(item.id, kept);
      continue;
    }
    const prefix = resolveInventoryPrefix(item.category);
    let seq = (maxByPrefix.get(prefix) || 0) + 1;
    let candidate = formatSequentialInventoryCode(prefix, seq);
    while (used.has(candidate)) {
      seq += 1;
      candidate = formatSequentialInventoryCode(prefix, seq);
    }
    used.add(candidate);
    maxByPrefix.set(prefix, seq);
    result.set(item.id, candidate);
  }

  return result;
}

/**
 * 在前端已知卡片清單中即時查找是否有重複的庫存編號（供輸入框即時紅字提示）
 */
export function findDuplicateInMemory(
  rawCode: string | null | undefined,
  cards: Array<{ id?: string; inventoryCode?: string | null; name?: string }> | null | undefined,
  excludeDocId?: string
): { id: string; name: string; code: string } | null {
  const code = normalizeInventoryCode(rawCode);
  if (!code || !cards || cards.length === 0) return null;
  for (const c of cards) {
    if (excludeDocId && c.id === excludeDocId) continue;
    if (normalizeInventoryCode(c.inventoryCode) === code) {
      return {
        id: c.id || '',
        name: String(c.name || '未命名卡片'),
        code,
      };
    }
  }
  return null;
}

/**
 * 寫入資料庫前強制防呆：
 * 1. 檢查同一批次內是否有兩個項目填了相同庫存編號
 * 2. 檢查前端已知快取（大小寫不敏感，防止舊資料有小寫漏網）
 * 3. 即時查詢 Firestore `allCards` 與 `privateVaultCards`，防止快取過期或多人同時建卡撞號
 */
export async function findInventoryCodeConflicts(
  firestore: Firestore,
  entries: InventoryCodeEntryToCheck[],
  options?: {
    knownAllCards?: Array<{ id?: string; inventoryCode?: string | null; name?: string }>;
    knownPrivateCards?: Array<{ id?: string; inventoryCode?: string | null; name?: string }>;
  }
): Promise<InventoryCodeConflict[]> {
  const conflicts: InventoryCodeConflict[] = [];
  const normalizedEntries = entries
    .map((e) => ({
      ...e,
      normCode: normalizeInventoryCode(e.code),
      rawTrimmed: String(e.code || '').trim(),
    }))
    .filter((e) => Boolean(e.normCode));

  if (normalizedEntries.length === 0) return conflicts;

  // 1. 同一批內重複檢查
  const seenInBatch = new Map<string, string>();
  const batchDupCodes = new Set<string>();
  for (const entry of normalizedEntries) {
    const prevLabel = seenInBatch.get(entry.normCode);
    if (prevLabel !== undefined) {
      if (!batchDupCodes.has(entry.normCode)) {
        batchDupCodes.add(entry.normCode);
        conflicts.push({
          code: entry.normCode,
          kind: 'batch',
          conflictName: prevLabel || '同批另一張卡片',
          sourceLabel: entry.label,
        });
      }
    } else {
      seenInBatch.set(entry.normCode, entry.label || '同批卡片');
    }
  }

  // 2. 記憶體已知快取（大小寫不敏感）
  const foundDbKeys = new Set<string>();
  const pushDbConflict = (c: InventoryCodeConflict) => {
    const key = `${c.code}::${c.kind}::${c.conflictDocId || ''}`;
    if (foundDbKeys.has(key)) return;
    foundDbKeys.add(key);
    conflicts.push(c);
  };

  for (const entry of normalizedEntries) {
    if (options?.knownAllCards) {
      const hit = findDuplicateInMemory(
        entry.normCode,
        options.knownAllCards,
        entry.excludeCollection === 'allCards' ? entry.excludeDocId : undefined
      );
      if (hit) {
        pushDbConflict({
          code: entry.normCode,
          kind: 'allCards',
          conflictDocId: hit.id,
          conflictName: hit.name,
          sourceLabel: entry.label,
        });
      }
    }
    if (options?.knownPrivateCards) {
      const hit = findDuplicateInMemory(
        entry.normCode,
        options.knownPrivateCards,
        entry.excludeCollection === 'privateVaultCards' ? entry.excludeDocId : undefined
      );
      if (hit) {
        pushDbConflict({
          code: entry.normCode,
          kind: 'privateVaultCards',
          conflictDocId: hit.id,
          conflictName: hit.name,
          sourceLabel: entry.label,
        });
      }
    }
  }

  // 3. 即時查詢 Firestore `allCards` 與 `privateVaultCards`（支援大小寫變體）
  const queryVariants = Array.from(
    new Set(
      normalizedEntries.flatMap((e) => [e.normCode, e.rawTrimmed, e.normCode.toLowerCase()].filter(Boolean))
    )
  );

  const entryByNorm = new Map(normalizedEntries.map((e) => [e.normCode, e]));
  const collectionsToCheck: Array<'allCards' | 'privateVaultCards'> = ['allCards', 'privateVaultCards'];

  // Firestore `in` 單次上限 30
  for (let i = 0; i < queryVariants.length; i += 30) {
    const chunk = queryVariants.slice(i, i + 30);
    await Promise.all(
      collectionsToCheck.map(async (colName) => {
        try {
          const snap = await getDocs(
            query(collection(firestore, colName), where('inventoryCode', 'in', chunk))
          );
          snap.forEach((docSnap) => {
            const data = docSnap.data() || {};
            const docNorm = normalizeInventoryCode(data.inventoryCode);
            const matchedEntry = entryByNorm.get(docNorm);
            if (!matchedEntry) return;
            if (matchedEntry.excludeCollection === colName && matchedEntry.excludeDocId === docSnap.id) {
              return;
            }
            pushDbConflict({
              code: docNorm,
              kind: colName,
              conflictDocId: docSnap.id,
              conflictName: String(data.name || '未命名卡片'),
              sourceLabel: matchedEntry.label,
            });
          });
        } catch (err) {
          console.warn(`[inventory-code-guard] query ${colName} failed:`, err);
        }
      })
    );
  }

  return conflicts;
}

export function formatInventoryConflictSummary(conflicts: InventoryCodeConflict[]): string {
  if (conflicts.length === 0) return '';
  const lines = conflicts.slice(0, 5).map((c) => {
    if (c.kind === 'batch') {
      return `【${c.code}】同一批卡片內重複使用`;
    }
    const whereLabel = c.kind === 'privateVaultCards' ? '私密卡庫' : '主卡庫';
    return `【${c.code}】已被${whereLabel}「${c.conflictName.slice(0, 28)}」使用`;
  });
  if (conflicts.length > 5) {
    lines.push(`...另有 ${conflicts.length - 5} 筆重複編號`);
  }
  return lines.join('；');
}
