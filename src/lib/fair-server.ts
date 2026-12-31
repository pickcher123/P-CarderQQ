import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import type { FairRng } from '@/lib/draw-utils';
import type { FairRoll, ProvablyFairData } from '@/lib/provably-fair';

/**
 * 伺服器端 Provably Fair（可驗證公平）commit-reveal 流程
 *
 * 1. 每位會員在 users/{uid}/fairness/state 持有一組「尚未公開」的 serverSeed，
 *    其 SHA-256（serverSeedHash）可在開獎前透過 GET /api/fairness/commit 取得 —— 這就是事前承諾。
 * 2. 開獎時，玩家可提供 clientSeed；所有亂數皆由
 *    HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}[:${block}]`) 串流產生，伺服器無法在看到 clientSeed 後挑選有利種子。
 * 3. 開獎後公開 serverSeed 並立即輪換（新 serverSeed、新承諾、nonce + 1），
 *    開獎紀錄同時保存「下一局承諾 nextServerHash」，形成可驗證的種子鏈。
 * 4. 每個被消耗的亂數（rolls）都寫入交易紀錄，玩家可獨立重算。
 *
 * 狀態文件由 firestore.rules 的預設拒絕規則保護：前端完全無法讀寫，僅 Admin SDK 可存取。
 */

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function randomSeed(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function sanitizeClientSeed(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^[A-Za-z0-9_.\-]{1,64}$/.test(trimmed)) return trimmed;
  }
  return `client_${crypto.randomBytes(6).toString('hex')}`;
}

export class HmacRng implements FairRng {
  readonly rolls: FairRoll[] = [];
  private cursor = 0;
  private readonly blocks = new Map<number, Buffer>();

  constructor(
    private readonly serverSeed: string,
    private readonly clientSeed: string,
    private readonly nonce: number
  ) {}

  private block(k: number): Buffer {
    const cached = this.blocks.get(k);
    if (cached) return cached;
    const msg = k === 0 ? `${this.clientSeed}:${this.nonce}` : `${this.clientSeed}:${this.nonce}:${k}`;
    const digest = crypto.createHmac('sha256', this.serverSeed).update(msg).digest();
    this.blocks.set(k, digest);
    return digest;
  }

  /** 取得下一個 32-bit 無號整數及其串流序號 */
  nextWord(): { idx: number; word: number } {
    const idx = this.cursor++;
    const word = this.block(Math.floor(idx / 8)).readUInt32BE((idx % 8) * 4);
    return { idx, word };
  }

  float(bound = 1): number {
    const { idx, word } = this.nextWord();
    this.rolls.push({ k: 'f', idx, word, bound });
    return (word / 0x100000000) * bound;
  }

  int(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    for (;;) {
      const { idx, word } = this.nextWord();
      if (word < limit) {
        const value = word % maxExclusive;
        this.rolls.push({ k: 'i', idx, word, bound: maxExclusive, value });
        return value;
      }
    }
  }
}

export interface FairRound {
  ref: FirebaseFirestore.DocumentReference;
  rng: HmacRng;
  serverSeed: string;
  serverHash: string;
  clientSeed: string;
  nonce: number;
  precommitted: boolean;
}

function stateRef(db: FirebaseFirestore.Firestore, uid: string) {
  return db.collection('users').doc(uid).collection('fairness').doc('state');
}

/**
 * 在 Transaction 內準備一局公平開獎（必須在任何寫入之前呼叫）。
 */
export async function prepareFairRound(
  tx: FirebaseFirestore.Transaction,
  db: FirebaseFirestore.Firestore,
  uid: string,
  opts: { clientSeed?: unknown; expectedServerHash?: unknown }
): Promise<FairRound> {
  const ref = stateRef(db, uid);
  const snap = await tx.get(ref);
  const data = snap.exists ? (snap.data() as any) : null;
  const precommitted = Boolean(data?.serverSeed && typeof data.serverSeed === 'string');
  const serverSeed: string = precommitted ? data.serverSeed : randomSeed();
  const serverHash = sha256Hex(serverSeed);
  const nonceRaw = Math.floor(Number(data?.nonce));
  const nonce = Number.isFinite(nonceRaw) && nonceRaw >= 1 ? nonceRaw : 1;

  const expected = typeof opts.expectedServerHash === 'string' ? opts.expectedServerHash.trim().toLowerCase() : '';
  if (expected && (!precommitted || expected !== serverHash)) {
    throw new Error('公平驗證承諾已更新（可能在其他裝置完成了一局），請重新送出。');
  }

  const clientSeed = sanitizeClientSeed(opts.clientSeed);
  return {
    ref,
    rng: new HmacRng(serverSeed, clientSeed, nonce),
    serverSeed,
    serverHash,
    clientSeed,
    nonce,
    precommitted,
  };
}

/**
 * 結算：輪換種子並回傳可寫入交易紀錄的公平資料。
 */
export function commitFairRound(
  tx: FirebaseFirestore.Transaction,
  round: FairRound,
  extra: Partial<ProvablyFairData> = {}
): ProvablyFairData {
  const nextSeed = randomSeed();
  const nextServerHash = sha256Hex(nextSeed);
  tx.set(round.ref, {
    serverSeed: nextSeed,
    serverSeedHash: nextServerHash,
    nonce: round.nonce + 1,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return {
    serverSeed: round.serverSeed,
    serverHash: round.serverHash,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    precommitted: round.precommitted,
    nextServerHash,
    rolls: round.rng.rolls,
    timestamp: Date.now(),
    ...extra,
  };
}

/**
 * 取得（必要時建立）會員目前的事前承諾，絕不回傳 serverSeed 本身。
 */
export async function getFairCommitment(
  db: FirebaseFirestore.Firestore,
  uid: string
): Promise<{ serverSeedHash: string; nonce: number }> {
  const ref = stateRef(db, uid);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? (snap.data() as any) : null;
    if (data?.serverSeed && typeof data.serverSeed === 'string') {
      return { serverSeedHash: sha256Hex(data.serverSeed), nonce: Math.max(1, Math.floor(Number(data.nonce) || 1)) };
    }
    const seed = randomSeed();
    const hash = sha256Hex(seed);
    tx.set(ref, {
      serverSeed: seed,
      serverSeedHash: hash,
      nonce: 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { serverSeedHash: hash, nonce: 1 };
  });
}
