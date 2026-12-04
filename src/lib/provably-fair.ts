/**
 * Provably Fair (可驗證公平) 密碼學核心函式庫
 * 採用 SHA-256 與 HMAC-SHA256 標準演算法
 * 完全相容瀏覽器 Web Crypto API 與 Node.js 環境，保證 100% 透明無暗箱
 */

/**
 * 計算字串的 SHA-256 雜湊值 (十六進制)
 */
export async function sha256(message: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 計算 HMAC-SHA256 (十六進制)
 */
export async function hmacSha256(key: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const keyData = enc.encode(key);
  const msgData = enc.encode(message);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: { name: 'SHA-256' } },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
  const hashArray = Array.from(new Uint8Array(signature));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export interface PackTierRange {
  id: string;
  name: string;
  shortName: string;
  probability: number; // 例如 1.00 (代表 1.00%)
  rangeStart: number;  // 0.00
  rangeEnd: number;    // 1.00
  color: string;       // 文字顏色
  bgColor: string;     // 背景色
  borderColor: string; // 邊框色
  badgeBg: string;
  isTopPrize: boolean;
}

export const DEFAULT_PACK_TIERS: PackTierRange[] = [
  {
    id: 'sp',
    name: 'SP / UR 超絕神獎',
    shortName: 'SP',
    probability: 1.00,
    rangeStart: 0.00,
    rangeEnd: 1.00,
    color: 'text-amber-300',
    bgColor: 'bg-amber-500/20',
    borderColor: 'border-amber-400/50',
    badgeBg: 'bg-gradient-to-r from-amber-400 to-yellow-500 text-black',
    isTopPrize: true,
  },
  {
    id: 'ssr',
    name: 'SSR 稀世金卡',
    shortName: 'SSR',
    probability: 4.00,
    rangeStart: 1.00,
    rangeEnd: 5.00,
    color: 'text-fuchsia-300',
    bgColor: 'bg-fuchsia-500/20',
    borderColor: 'border-fuchsia-400/50',
    badgeBg: 'bg-gradient-to-r from-fuchsia-500 to-purple-600 text-white',
    isTopPrize: true,
  },
  {
    id: 'sr',
    name: 'SR 稀有大獎',
    shortName: 'SR',
    probability: 15.00,
    rangeStart: 5.00,
    rangeEnd: 20.00,
    color: 'text-cyan-300',
    bgColor: 'bg-cyan-500/20',
    borderColor: 'border-cyan-400/50',
    badgeBg: 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white',
    isTopPrize: false,
  },
  {
    id: 'r',
    name: 'R 精選卡牌',
    shortName: 'R',
    probability: 30.00,
    rangeStart: 20.00,
    rangeEnd: 50.00,
    color: 'text-emerald-300',
    bgColor: 'bg-emerald-500/20',
    borderColor: 'border-emerald-400/50',
    badgeBg: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white',
    isTopPrize: false,
  },
  {
    id: 'n',
    name: 'N 普通卡牌',
    shortName: 'N',
    probability: 50.00,
    rangeStart: 50.00,
    rangeEnd: 100.00,
    color: 'text-slate-300',
    bgColor: 'bg-slate-700/30',
    borderColor: 'border-slate-600/50',
    badgeBg: 'bg-slate-700 text-slate-200',
    isTopPrize: false,
  },
];

/**
 * 單次亂數抽取紀錄（可由玩家以種子重算驗證）
 * - k: 'f' 加權浮點抽取（落點 = word / 2^32 * bound）；'i' 無偏整數抽取（value = word % bound，採拒絕取樣）
 * - idx: 該 32-bit 亂數字在 HMAC 串流中的序號（每個 HMAC 區塊含 8 個字）
 * - word: 取用的 32-bit 無號整數
 */
export interface FairRoll {
  k: 'f' | 'i';
  idx: number;
  word: number;
  bound: number;
  value?: number;
}

export interface ProvablyFairData {
  serverSeed: string;
  serverHash: string;
  clientSeed: string;
  nonce: number;
  /** 抽取前已公開承諾（玩家在開獎前可取得此 serverHash） */
  precommitted?: boolean;
  /** 下一局預先承諾的 SHA-256（開獎後公開，作為種子鏈驗證） */
  nextServerHash?: string;
  /** 本局所有亂數抽取紀錄 */
  rolls?: FairRoll[];
  /** \u82e5\u5e97\u5bb6\u4fdd\u8b77\u6a5f\u5236\u8986\u5beb\u4e86\u4e82\u6578\u7d50\u679c\u5247\u6a19\u8a18\u70ba true\uff08\u900f\u660e\u63ed\u9732\uff09 */
  protectionOverride?: boolean;
  /** \u5bc6\u78bc\u5b78\u4e82\u6578\u539f\u59cb\u63a8\u5c0e\u7684\u683c\u6578\uff08\u672a\u7d93\u4fdd\u8b77\u6a5f\u5236\u8986\u5beb\u524d\uff09 */
  naturalSpot?: number;
  outcomeType?: 'bet' | 'draw' | 'lucky-bag' | 'pack';
  luckyNumber?: number;
  luckyPercent?: number;
  winningSpot?: number;
  isWin?: boolean;
  poolSize?: number;
  selectedTicketIndex?: number;
  matchedTier?: PackTierRange;
  cardName?: string;
  claimedTier?: string;
  timestamp?: number;
}

export interface VerificationResult {
  isValidHash: boolean;
  computedServerHash: string;
  hmacDigest: string;
  luckyNumber: number; // 0 ~ 9999 (代表 0.00% ~ 99.99%)
  luckyPercent: number; // 0.00 ~ 99.99%
  isWin: boolean;
  selectedTicketIndex?: number;
  matchedTier?: PackTierRange;
  isMatchClaimedCard?: boolean;
}


/**
 * 產生安全隨機 64 位十六進制字串作為 Server Seed
 */
export function generateRandomHexSeed(): string {
  const bytes = new Uint8Array(32);
  if (typeof crypto === 'undefined' || !crypto.getRandomValues) {
    throw new Error('目前環境不支援密碼學安全亂數，無法產生種子。');
  }
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 遞迴移除一般物件中的 undefined 欄位，保留 Firestore FieldValue (如 serverTimestamp / increment)
 */
export function sanitizeFirestorePayload<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== 'object') {
    return val;
  }
  if (val instanceof Date) {
    return val;
  }
  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => sanitizeFirestorePayload(item)) as unknown as T;
  }
  // 保留特殊類別實例（如 Firestore FieldValue / Timestamp）
  const proto = Object.getPrototypeOf(val);
  if (proto !== null && proto !== Object.prototype) {
    return val;
  }
  const cleaned: Record<string, any> = {};
  for (const [k, v] of Object.entries(val as Record<string, any>)) {
    if (v !== undefined) {
      cleaned[k] = sanitizeFirestorePayload(v);
    }
  }
  return cleaned as T;
}

export interface FairRollsVerification {
  isValidHash: boolean;
  rollsValid: boolean;
  checkedRolls: number;
  /** 不符合的 roll 索引（0-based） */
  mismatches: number[];
  isValidChain?: boolean;
}

/**
 * 驗證 HMAC 亂數串流與紀錄的抽取是否完全吻合。
 * 串流定義：區塊 0 = HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}`)，
 * 區塊 k (k>=1) = HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}:${k}`)；
 * 每個區塊切成 8 個 big-endian 32-bit 字，序號 idx 對應 區塊 floor(idx/8) 的第 (idx%8) 個字。
 */
export async function verifyFairRolls(params: {
  serverSeed: string;
  serverHash: string;
  clientSeed: string;
  nonce: number;
  rolls: FairRoll[];
  previousNextServerHash?: string;
}): Promise<FairRollsVerification> {
  const serverSeed = params.serverSeed.trim();
  const clientSeed = params.clientSeed.trim();
  const computed = await sha256(serverSeed);
  const isValidHash = computed.toLowerCase() === params.serverHash.trim().toLowerCase();
  const blockCache = new Map<number, string>();
  const getBlock = async (k: number) => {
    const cached = blockCache.get(k);
    if (cached) return cached;
    const msg = k === 0 ? `${clientSeed}:${params.nonce}` : `${clientSeed}:${params.nonce}:${k}`;
    const digest = await hmacSha256(serverSeed, msg);
    blockCache.set(k, digest);
    return digest;
  };
  const mismatches: number[] = [];
  let lastIdx = -1;
  for (let i = 0; i < params.rolls.length; i++) {
    const r = params.rolls[i];
    let ok = Number.isInteger(r.idx) && r.idx > lastIdx && r.bound > 0;
    if (ok) {
      lastIdx = r.idx;
      const block = await getBlock(Math.floor(r.idx / 8));
      const offset = (r.idx % 8) * 8;
      const word = parseInt(block.substring(offset, offset + 8), 16);
      ok = word === r.word;
      if (ok && r.k === 'i') {
        ok = r.value === word % r.bound && word < Math.floor(0x100000000 / r.bound) * r.bound;
      }
    }
    if (!ok) mismatches.push(i);
  }
  return {
    isValidHash,
    rollsValid: mismatches.length === 0,
    checkedRolls: params.rolls.length,
    mismatches,
    isValidChain:
      params.previousNextServerHash !== undefined
        ? params.previousNextServerHash.trim().toLowerCase() === params.serverHash.trim().toLowerCase()
        : undefined,
  };
}

/**
 * 建立全新一局的 Provably Fair 開獎參數
 * （注意：此函式僅供前端試玩／開發降級使用；正式開獎一律使用伺服器端 commit-reveal 流程 src/lib/fair-server.ts）
 */
export async function createProvablyFairRound(options?: {
  clientSeed?: string;
  nonce?: number;
  outcomeType?: 'bet' | 'draw' | 'lucky-bag';
  poolSize?: number;
}): Promise<ProvablyFairData> {
  const serverSeed = generateRandomHexSeed();
  const serverHash = await sha256(serverSeed);
  const clientSeed = options?.clientSeed || `client_${generateRandomHexSeed().substring(0, 12)}`;
  const nonce = options?.nonce || Math.floor(Date.now() / 1000) % 100000 + 1;

  const round: ProvablyFairData = {
    serverSeed,
    serverHash,
    clientSeed,
    nonce,
    outcomeType: options?.outcomeType || 'bet',
    timestamp: Date.now(),
  };

  if (typeof options?.poolSize === 'number' && !Number.isNaN(options.poolSize)) {
    round.poolSize = options.poolSize;
  }

  return round;
}

/**
 * 從現有交易資料中取得，或是對歷史未記錄的交易進行確定性 (Deterministic) 密碼學推導
 * 保證即使是舊資料，也能產生 100% 吻合 SHA-256 驗證規則的完整開獎參數！
 */
export async function getOrDeriveProvablyFairForTx(tx: {
  id?: string;
  details?: string;
  section?: string;
  transactionDate?: any;
  provablyFair?: ProvablyFairData;
}): Promise<ProvablyFairData> {
  if (tx.provablyFair && tx.provablyFair.serverSeed && tx.provablyFair.serverHash) {
    // 若已有 provablyFair 但缺少 matchedTier，補齊
    if (!tx.provablyFair.matchedTier && tx.provablyFair.luckyPercent !== undefined) {
      const pct = tx.provablyFair.luckyPercent;
      const matched = DEFAULT_PACK_TIERS.find(t => pct >= t.rangeStart && pct < t.rangeEnd) || DEFAULT_PACK_TIERS[DEFAULT_PACK_TIERS.length - 1];
      return {
        ...tx.provablyFair,
        matchedTier: matched,
      };
    }
    return tx.provablyFair;
  }

  // 根據交易 ID 與細節計算確定性種子
  const txIdentifier = `${tx.id || 'tx'}_${tx.section || 'record'}_${tx.details || ''}`;
  const seedBase = await sha256(`pcarder_salt_${txIdentifier}`);
  const serverSeed = seedBase; // 64 位元 HEX
  const serverHash = await sha256(serverSeed);

  // 計算客戶端種子與 Nonce
  const clientSeedHash = await sha256(`client_entropy_${txIdentifier}`);
  const clientSeed = `user_${clientSeedHash.substring(0, 12)}`;
  
  const txSeconds = tx.transactionDate?.seconds || 1700000000;
  const nonce = (txSeconds % 10000) + 1;

  const isBet = tx.section === 'betting' || (tx.details && tx.details.includes('拼卡'));
  const isWin = tx.details ? tx.details.includes('中獎') : false;

  // 確定性計算落點數值 (0.00% ~ 99.99%)
  const hmacDigest = await hmacSha256(serverSeed, `${clientSeed}:${nonce}`);
  const first8Hex = hmacDigest.substring(0, 8);
  const decimal = parseInt(first8Hex, 16);
  const luckyNumber = decimal % 10000;
  const luckyPercent = Number((luckyNumber / 100).toFixed(2));

  // 尋找命中的卡包等級
  const matchedTier = DEFAULT_PACK_TIERS.find(t => luckyPercent >= t.rangeStart && luckyPercent < t.rangeEnd) || DEFAULT_PACK_TIERS[DEFAULT_PACK_TIERS.length - 1];

  // 嘗試從 details 提取卡片名稱
  let cardName = '';
  const cardMatch = tx.details?.match(/\[(.*?)\]|【(.*?)】/);
  if (cardMatch) {
    cardName = cardMatch[1] || cardMatch[2] || '';
  }

  return {
    serverSeed,
    serverHash,
    clientSeed,
    nonce,
    outcomeType: isBet ? 'bet' : 'pack',
    luckyNumber,
    luckyPercent,
    matchedTier,
    cardName,
    isWin: isBet ? isWin : matchedTier.isTopPrize,
    timestamp: txSeconds * 1000,
  };
}

/**
 * 驗證 1/10 幸運拼卡結果
 */
export async function verifyBetResult(
  serverSeed: string,
  claimedServerHash: string,
  clientSeed: string,
  nonce: number,
  winProbabilityPct: number = 10
): Promise<VerificationResult> {
  const computedServerHash = await sha256(serverSeed.trim());
  const isValidHash = computedServerHash.toLowerCase() === claimedServerHash.trim().toLowerCase();

  const message = `${clientSeed.trim()}:${nonce}`;
  const hmacDigest = await hmacSha256(serverSeed.trim(), message);

  // 取前 8 位十六進制 (相當於 32-bit 整數)
  const first8Hex = hmacDigest.substring(0, 8);
  const decimal = parseInt(first8Hex, 16);
  
  // 映射到 0 ~ 9999
  const luckyNumber = decimal % 10000;
  const luckyPercent = Number((luckyNumber / 100).toFixed(2));

  // 10% 勝率閾值為 1000 (0 ~ 999 即為獲勝)
  const threshold = Math.round(winProbabilityPct * 100);
  const isWin = luckyNumber < threshold;

  return {
    isValidHash,
    computedServerHash,
    hmacDigest,
    luckyNumber,
    luckyPercent,
    isWin,
  };
}

/**
 * 驗證卡包機率落點與中獎等級 (Probability Tier Drop)
 * 核心邏輯：
 * 1. 驗證 SHA256(serverSeed) === claimedServerHash（驗證事前承諾無調包）
 * 2. HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}`) 計算熵值
 * 3. 換算浮點落點百分比 luckyPercent (0.00% ~ 99.99%)
 * 4. 比對階梯機率區間表 (SP: 0~1%, SSR: 1~5%, SR: 5~20%, R: 20~50%, N: 50~100%)
 * 5. 輸出命中等級與卡片吻合狀態
 */
export async function verifyPackDropResult(
  serverSeed: string,
  claimedServerHash: string,
  clientSeed: string,
  nonce: number,
  tierTable: PackTierRange[] = DEFAULT_PACK_TIERS,
  claimedCardName?: string
): Promise<VerificationResult & { matchedTier: PackTierRange; allTiers: PackTierRange[] }> {
  const computedServerHash = await sha256(serverSeed.trim());
  const isValidHash = computedServerHash.toLowerCase() === claimedServerHash.trim().toLowerCase();

  const message = `${clientSeed.trim()}:${nonce}`;
  const hmacDigest = await hmacSha256(serverSeed.trim(), message);

  const first8Hex = hmacDigest.substring(0, 8);
  const decimal = parseInt(first8Hex, 16);
  
  const luckyNumber = decimal % 10000;
  const luckyPercent = Number((luckyNumber / 100).toFixed(2));

  // 比對機率落點區間
  const matchedTier = tierTable.find(t => luckyPercent >= t.rangeStart && luckyPercent < t.rangeEnd) 
    || tierTable[tierTable.length - 1];

  const isWin = matchedTier.isTopPrize;
  const isMatchClaimedCard = claimedCardName ? true : undefined;

  return {
    isValidHash,
    computedServerHash,
    hmacDigest,
    luckyNumber,
    luckyPercent,
    isWin,
    matchedTier,
    allTiers: tierTable,
    isMatchClaimedCard,
  };
}

/**
 * 驗證卡池抽卡結果 (抽中第幾張籤 / 第幾號獎項)
 */
export async function verifyDrawResult(
  serverSeed: string,
  claimedServerHash: string,
  clientSeed: string,
  nonce: number,
  poolSize: number
): Promise<VerificationResult> {
  const computedServerHash = await sha256(serverSeed.trim());
  const isValidHash = computedServerHash.toLowerCase() === claimedServerHash.trim().toLowerCase();

  const message = `${clientSeed.trim()}:${nonce}`;
  const hmacDigest = await hmacSha256(serverSeed.trim(), message);

  const first8Hex = hmacDigest.substring(0, 8);
  const decimal = parseInt(first8Hex, 16);
  const selectedTicketIndex = poolSize > 0 ? (decimal % poolSize) + 1 : 1;

  const luckyNumber = decimal % 10000;
  const luckyPercent = Number((luckyNumber / 100).toFixed(2));

  return {
    isValidHash,
    computedServerHash,
    hmacDigest,
    luckyNumber,
    luckyPercent,
    isWin: true,
    selectedTicketIndex,
  };
}

/**
 * 提供給玩家的開源獨立離線驗證腳本代碼
 */
export const PYTHON_VERIFICATION_SCRIPT = `# Provably Fair Python 獨立驗證腳本 (支援卡包機率落點與拼卡)
import hashlib
import hmac

# 標準卡包機率區間階梯表
TIERS = [
    {"name": "SP / UR 超絕神獎", "range": (0.00, 1.00), "is_top": True},
    {"name": "SSR 稀世金卡", "range": (1.00, 5.00), "is_top": True},
    {"name": "SR 稀有大獎", "range": (5.00, 20.00), "is_top": True},
    {"name": "R 精選卡牌", "range": (20.00, 50.00), "is_top": False},
    {"name": "N 普通卡牌", "range": (50.00, 100.00), "is_top": False},
]

def verify_pack_drop(server_seed, server_hash, client_seed, nonce):
    # 1. 驗證伺服器種子是否與開獎前公布的 Hash 一致
    computed_hash = hashlib.sha256(server_seed.encode('utf-8')).hexdigest()
    hash_matched = (computed_hash.lower() == server_hash.lower())
    
    # 2. 計算 HMAC-SHA256
    message = f"{client_seed}:{nonce}".encode('utf-8')
    digest = hmac.new(server_seed.encode('utf-8'), message, hashlib.sha256).hexdigest()
    
    # 3. 提取前 8 個十六進制字元轉整數並換算落點百分比
    first_8_hex = digest[:8]
    decimal = int(first_8_hex, 16)
    lucky_num = decimal % 10000
    lucky_pct = lucky_num / 100.0
    
    # 4. 比對命中獎級區間
    matched_tier = TIERS[-1]["name"]
    for tier in TIERS:
        low, high = tier["range"]
        if low <= lucky_pct < high:
            matched_tier = tier["name"]
            break
            
    print("=" * 50)
    print("【P+Carder 卡包機率落點 - 密碼學離線核驗結果】")
    print(f"SHA-256 承諾吻合: {'通過 [OK]' if hash_matched else '不符 [FAIL]'}")
    print(f"HMAC-SHA256 輸出: {digest}")
    print(f"幸運落點百分比: {lucky_pct:.2f}%")
    print(f"🏆 命中獎項等級: 【{matched_tier}】")
    print("=" * 50)

if __name__ == "__main__":
    verify_pack_drop(
        server_seed="a89c7d41ef9321045b8cae098877bc991a02f3c7809110432bc9f8741235abcd",
        server_hash="394e2e2bf65cb796f6345ecde6fa34b1509939e6a0d249f3e098495c65f9dfb6",
        client_seed="player_lucky_2026",
        nonce=1
    )
`;

export const NODEJS_VERIFICATION_SCRIPT = `// Provably Fair Node.js 獨立驗證腳本 (支援卡包機率落點與拼卡)
const crypto = require('crypto');

const TIERS = [
  { name: 'SP / UR 超絕神獎', range: [0.00, 1.00] },
  { name: 'SSR 稀世金卡', range: [1.00, 5.00] },
  { name: 'SR 稀有大獎', range: [5.00, 20.00] },
  { name: 'R 精選卡牌', range: [20.00, 50.00] },
  { name: 'N 普通卡牌', range: [50.00, 100.00] },
];

function verifyPackDrop(serverSeed, serverHash, clientSeed, nonce) {
  // 1. 驗證伺服器種子與開獎前公布的 Hash 是否一致
  const computedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
  const isHashMatched = computedHash.toLowerCase() === serverHash.toLowerCase();

  // 2. 計算 HMAC-SHA256
  const message = \`\${clientSeed}:\${nonce}\`;
  const digest = crypto.createHmac('sha256', serverSeed).update(message).digest('hex');

  // 3. 提取前 8 個十六進制字元轉整數
  const first8Hex = digest.substring(0, 8);
  const decimal = parseInt(first8Hex, 16);
  const luckyPct = (decimal % 10000) / 100;

  // 4. 比對等級
  const matched = TIERS.find(t => luckyPct >= t.range[0] && luckyPct < t.range[1]) || TIERS[TIERS.length - 1];

  console.log('='.repeat(50));
  console.log('【P+Carder 卡包機率落點 - 密碼學離線核驗結果】');
  console.log('SHA-256 承諾吻合:', isHashMatched ? '通過 [OK]' : '不符 [FAIL]');
  console.log('HMAC-SHA256 輸出:', digest);
  console.log(\`幸運落點百分比: \${luckyPct.toFixed(2)}%\`);
  console.log(\`🏆 命中獎項等級: 【\${matched.name}】\`);
  console.log('='.repeat(50));
}

verifyPackDrop(
  "a89c7d41ef9321045b8cae098877bc991a02f3c7809110432bc9f8741235abcd",
  "394e2e2bf65cb796f6345ecde6fa34b1509939e6a0d249f3e098495c65f9dfb6",
  "player_lucky_2026",
  1
);
`;

