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
