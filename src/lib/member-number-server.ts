import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  extractMemberNumber,
  formatMemberCode,
  isValidMemberNumber,
} from '@/lib/member-number';

const COUNTER_COLLECTION = 'systemCounters';
const COUNTER_DOC_ID = 'memberNumber';

function toCreatedAtMs(val: any): number {
  if (!val) return Number.MAX_SAFE_INTEGER;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export interface EnsureMemberNumberResult {
  memberNumber: number;
  memberNo: string;
  newlyAssigned: boolean;
}

/**
 * 以 Firestore Transaction 為單一會員原子配發永久遞增會員編號（memberNumber + memberNo）。
 * - 若會員已有合法編號，不重複配號、不觸碰計數器（零鎖競爭）
 * - 若尚未配號，由 systemCounters/memberNumber 原子遞增配發，確保併發註冊絕不撞號、刪帳號不跳號
 */
export async function ensureUserMemberNumber(
  db: Firestore,
  uid: string
): Promise<EnsureMemberNumberResult | null> {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return null;

  const userRef = db.collection('users').doc(cleanUid);
  const counterRef = db.collection(COUNTER_COLLECTION).doc(COUNTER_DOC_ID);

  // 先檢查計數器是否尚未初始化；若尚未存在，先查現有最大 memberNumber 作為底線避免重複
  let fallbackMax = 0;
  const preCounterSnap = await counterRef.get();
  if (!preCounterSnap.exists || !isValidMemberNumber(preCounterSnap.data()?.lastMemberNumber)) {
    try {
      const maxSnap = await db
        .collection('users')
        .orderBy('memberNumber', 'desc')
        .limit(1)
        .get();
      if (!maxSnap.empty) {
        const topNum = extractMemberNumber(maxSnap.docs[0].data());
        if (topNum) fallbackMax = topNum;
      }
    } catch {
      // 尚未建立索引或集合為空時忽略
    }
  }

  return db.runTransaction(async (tx) => {
    const [userSnap, counterSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(counterRef),
    ]);

    if (!userSnap.exists) {
      return null;
    }

    const userData = (userSnap.data() || {}) as Record<string, any>;
    const existingNum = extractMemberNumber(userData);
    if (existingNum) {
      const standardCode = formatMemberCode(existingNum);
      if (userData.memberNumber !== existingNum || userData.memberNo !== standardCode) {
        tx.set(
          userRef,
          {
            memberNumber: existingNum,
            memberNo: standardCode,
          },
          { merge: true }
        );
      }
      return {
        memberNumber: existingNum,
        memberNo: standardCode,
        newlyAssigned: false,
      };
    }

    const counterLast = isValidMemberNumber(counterSnap.data()?.lastMemberNumber)
      ? Number(counterSnap.data()!.lastMemberNumber)
      : 0;
    const nextNumber = Math.max(counterLast, fallbackMax) + 1;
    const nextCode = formatMemberCode(nextNumber);

    tx.set(
      counterRef,
      {
        lastMemberNumber: nextNumber,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(
      userRef,
      {
        memberNumber: nextNumber,
        memberNo: nextCode,
        memberNumberAssignedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      memberNumber: nextNumber,
      memberNo: nextCode,
      newlyAssigned: true,
    };
  });
}

export interface BackfillMemberNumbersSummary {
  totalUsers: number;
  alreadyAssigned: number;
  newlyAssigned: number;
  normalizedFormat: number;
  lastMemberNumber: number;
}

/**
 * 冪等批次補寫全站現有會員的永久會員編號：
 * 1. 已擁有合法 memberNumber 的會員完全保留原編號不動（僅在 memberNo 格式不一致時補齊標準格式 PC-XXXX）
 * 2. 尚未擁有編號的會員，依註冊時間 createdAt 由舊到新（同時間以 UID 字母序）接續配發
 * 3. 同步更新 systemCounters/memberNumber.lastMemberNumber
 */
export async function backfillAllMemberNumbers(
  db: Firestore
): Promise<BackfillMemberNumbersSummary> {
  const counterRef = db.collection(COUNTER_COLLECTION).doc(COUNTER_DOC_ID);
  const [usersSnap, counterSnap] = await Promise.all([
    db.collection('users').get(),
    counterRef.get(),
  ]);

  let maxAssigned = isValidMemberNumber(counterSnap.data()?.lastMemberNumber)
    ? Number(counterSnap.data()!.lastMemberNumber)
    : 0;

  const assignedDocs: Array<{ id: string; num: number; needsNormalize: boolean }> = [];
  const unassignedDocs: Array<{ id: string; createdAtMs: number }> = [];

  for (const docSnap of usersSnap.docs) {
    const data = docSnap.data() || {};
    const existingNum = extractMemberNumber(data);
    if (existingNum) {
      if (existingNum > maxAssigned) maxAssigned = existingNum;
      const expectedCode = formatMemberCode(existingNum);
      const needsNormalize =
        data.memberNumber !== existingNum || data.memberNo !== expectedCode;
      assignedDocs.push({ id: docSnap.id, num: existingNum, needsNormalize });
    } else {
      unassignedDocs.push({
        id: docSnap.id,
        createdAtMs: toCreatedAtMs(data.createdAt),
      });
    }
  }

  // 依照最早註冊優先排序（與舊版後台 #0001 排序完全一致）
  unassignedDocs.sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });

  const pendingWrites: Array<{
    ref: FirebaseFirestore.DocumentReference;
    data: Record<string, any>;
  }> = [];

  let normalizedFormat = 0;
  for (const item of assignedDocs) {
    if (item.needsNormalize) {
      normalizedFormat++;
      pendingWrites.push({
        ref: db.collection('users').doc(item.id),
        data: {
          memberNumber: item.num,
          memberNo: formatMemberCode(item.num),
        },
      });
    }
  }

  let cursor = maxAssigned;
  for (const item of unassignedDocs) {
    cursor += 1;
    pendingWrites.push({
      ref: db.collection('users').doc(item.id),
      data: {
        memberNumber: cursor,
        memberNo: formatMemberCode(cursor),
        memberNumberAssignedAt: FieldValue.serverTimestamp(),
      },
    });
  }

  // 每批最多 400 筆寫入，避免超過 Firestore 單批 500 限制
  const BATCH_SIZE = 400;
  for (let i = 0; i < pendingWrites.length; i += BATCH_SIZE) {
    const chunk = pendingWrites.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    for (const w of chunk) {
      batch.set(w.ref, w.data, { merge: true });
    }
    await batch.commit();
  }

  // 最後更新計數器（確保永不回退）
  await db.runTransaction(async (tx) => {
    const freshCounter = await tx.get(counterRef);
    const current = isValidMemberNumber(freshCounter.data()?.lastMemberNumber)
      ? Number(freshCounter.data()!.lastMemberNumber)
      : 0;
    const finalLast = Math.max(current, cursor);
    tx.set(
      counterRef,
      {
        lastMemberNumber: finalLast,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  return {
    totalUsers: usersSnap.size,
    alreadyAssigned: assignedDocs.length,
    newlyAssigned: unassignedDocs.length,
    normalizedFormat,
    lastMemberNumber: cursor,
  };
}
